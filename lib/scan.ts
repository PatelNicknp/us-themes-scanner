import type { Bar, MarketHealth, PriorMember, Run, Stock } from "./types";
import { assignScans, type PremarketHit } from "./assign";
import { healthLabel } from "./health";
import { mapPool } from "./http";
import { breadth, completedDailyBars, LARGE_CAP, metricsAsOf, passesFilters, type Metrics } from "./metrics";
import { readCachedBars, writeCachedBars } from "./bar-cache";
import { fetchNasdaqUniverse } from "./nasdaq";
import { fetchNasdaqChart } from "./nasdaq-chart";
import { shortName, themeFor, themeSymbols } from "./names";
import { applyAvwapFeature } from "./avwap-notify";
import { readScannerConfig } from "./config";
import { analyzePullback } from "./pullback";
import { reconstructPrior } from "./reconstruct";
import {
  etDateKey,
  formatPacific,
  getUsSession,
  pacificDateKey,
  scanHourAlreadyDone,
  shouldAcceptScheduledScan,
} from "./schedule";
import { pickHistoryBaseline } from "./schedule";
import { refreshHistory } from "./history/run";
import { refreshNews } from "./news/run";
import { refreshRisk } from "./risk/run";
import { readAvwapSent, readHistory, readLatest, readStatus, writeAvwapSent, writeHistory, writeLatest, writeStatus } from "./storage";
import { fetchPremarket, indexFromBars } from "./yahoo";
import { isCommonStock, selectCandidates, type UniverseRow } from "./universe";

export interface JobOptions {
  scheduled?: boolean;
  now?: Date;
}

export interface JobResult {
  skipped: boolean;
  summary: string;
  run?: Run;
}

interface Prepared {
  row: UniverseRow;
  metrics: Metrics;
  displayBars: Bar[];
  completed: Bar[];
}

function failMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The scan failed.";
}

function sessionLabel(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return "the last session";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function chooseCandidates(universe: UniverseRow[]): UniverseRow[] {
  const ranked = selectCandidates(universe, 240);
  const listed = new Map(
    universe
      .filter((row) => isCommonStock(row.symbol, row.name) && row.price >= 3)
      .map((row) => [row.symbol, row]),
  );
  const chosen: UniverseRow[] = [];
  const seen = new Set<string>();
  for (const symbol of themeSymbols()) {
    const row = listed.get(symbol);
    if (!row || seen.has(row.symbol)) continue;
    seen.add(row.symbol);
    chosen.push(row);
  }
  for (const row of ranked) {
    if (seen.has(row.symbol)) continue;
    seen.add(row.symbol);
    chosen.push(row);
    if (chosen.length >= 320) break;
  }
  return chosen;
}

async function loadBars(symbol: string, asset: "stocks" | "etf", now: Date): Promise<Bar[] | null> {
  const cached = await readCachedBars(symbol);
  if (cached) return cached;
  const bars = await fetchNasdaqChart(symbol, asset, now);
  if (bars) await writeCachedBars(symbol, bars);
  return bars;
}

export async function runMorningScan(options: JobOptions = {}): Promise<JobResult> {
  const now = options.now ?? new Date();
  if (options.scheduled && !shouldAcceptScheduledScan(now)) {
    return {
      skipped: true,
      summary: "Outside 5:15 AM to 2:00 PM Pacific, so this scheduled scan did nothing.",
    };
  }

  const existing = await readLatest();
  if (options.scheduled && existing && scanHourAlreadyDone(existing.ranAt, now, existing.example)) {
    return { skipped: true, summary: "This hour's scan already ran." };
  }

  try {
    const run = await buildRun(now);
    await writeLatest(run);
    await writeHistory({
      date: pacificDateKey(now),
      ranAt: run.ranAt,
      members: run.stocks.map((stock) => ({
        symbol: stock.symbol,
        theme: stock.theme,
        scans: stock.scans,
      })),
    });
    await writeStatus({
      lastAttemptAt: run.ranAt,
      lastAttemptLabel: run.ranAtLabel,
      lastAttemptKind: "morning",
      lastAttemptOk: true,
      lastSuccessAt: run.ranAt,
      lastSuccessLabel: run.ranAtLabel,
    });
    const names = run.stocks.length;
    let riskNote = " Risk check updated.";
    try {
      await refreshRisk(run, now);
    } catch (error) {
      run.warnings.push(`The risk check did not refresh: ${failMessage(error)}`);
      await writeLatest(run);
      riskNote = " Risk check did not update.";
    }
    try {
      await refreshHistory(run, now);
      riskNote += " Market history updated.";
    } catch (error) {
      run.warnings.push(`Market history did not refresh: ${failMessage(error)}`);
      await writeLatest(run);
      riskNote += " Market history did not update.";
    }
    try {
      await refreshNews(now);
      riskNote += " News updated.";
    } catch (error) {
      run.warnings.push(`News did not refresh: ${failMessage(error)}`);
      await writeLatest(run);
      riskNote += " News did not update.";
    }
    return {
      skipped: false,
      run,
      summary: `Morning scan finished. Checked ${run.charted} stocks, ${run.passedFilters} passed the filters, and ${names} showed up in a scan.${riskNote}`,
    };
  } catch (error) {
    const previous = await readStatus();
    const latest = await readLatest();
    await writeStatus({
      lastAttemptAt: now.toISOString(),
      lastAttemptLabel: formatPacific(now),
      lastAttemptKind: "morning",
      lastAttemptOk: false,
      lastError: failMessage(error),
      lastSuccessAt: latest && !latest.example ? latest.ranAt : previous?.lastSuccessAt,
      lastSuccessLabel: latest && !latest.example ? latest.ranAtLabel : previous?.lastSuccessLabel,
    });
    throw error;
  }
}

async function buildRun(now: Date): Promise<Run> {
  const warnings: string[] = [];
  console.log("Downloading the US stock list...");
  const universe = await fetchNasdaqUniverse();
  const candidates = chooseCandidates(universe);
  console.log(`Checking ${candidates.length} liquid stocks...`);
  if (candidates.length < 50) {
    throw new Error("The stock list was too short to trust. Kept the last good run.");
  }

  let failed = 0;
  let finished = 0;
  const downloaded = await mapPool(candidates, 5, async (row) => {
    const bars = await loadBars(row.symbol, "stocks", now);
    finished += 1;
    if (finished % 40 === 0) console.log(`Prices so far: ${finished} of ${candidates.length}`);
    if (!bars) {
      failed += 1;
      return null;
    }
    return { row, bars };
  });
  const charted = downloaded.filter(Boolean).length;
  console.log(`Got prices for ${charted} stocks.`);
  if (charted < 80) {
    throw new Error(
      `Only ${charted} of ${candidates.length} price histories downloaded. Kept the last good run.`,
    );
  }
  if (failed > 0) {
    warnings.push(
      `${failed} ${failed === 1 ? "symbol" : "symbols"} did not download and ${failed === 1 ? "was" : "were"} skipped.`,
    );
  }

  const prepared: Prepared[] = [];
  for (const item of downloaded) {
    if (!item) continue;
    const completed = completedDailyBars(item.bars, now);
    const metrics = metricsAsOf(item.row.symbol, completed, completed.length - 1);
    if (!metrics) continue;
    const partial = item.bars.length > completed.length ? item.bars[item.bars.length - 1] : null;
    if (partial && metrics.sma50 != null) {
      metrics.price = partial.c;
      metrics.above50 = partial.c > metrics.sma50;
    }
    prepared.push({
      row: item.row,
      metrics,
      completed,
      displayBars: partial ? [...completed, partial] : completed,
    });
  }

  const filtered = prepared.filter((item) => passesFilters(item.metrics));
  const session = getUsSession(now);
  let premarketHits: PremarketHit[] | null = null;
  const premarketPrice = new Map<string, number>();

  if (session === "premarket" || session === "regular") {
    let quoted = 0;
    const hits: PremarketHit[] = [];
    await mapPool(filtered, 10, async (item) => {
      const quote = await fetchPremarket(item.row.yahoo);
      if (!quote || item.metrics.prevClose <= 0) return;
      quoted += 1;
      const gapPct = quote.price / item.metrics.prevClose - 1;
      premarketPrice.set(item.row.symbol, quote.price);
      hits.push({
        symbol: item.row.symbol,
        gapPct,
        premarketDollar: quote.dollar,
        averageDollar: item.metrics.dollarVolume,
      });
    });
    if (quoted >= 8) premarketHits = hits;
    else warnings.push("Premarket prices were thin, so gappers use the last session's opening gap.");
  }

  const gapMode = premarketHits ? "premarket" : "last-session";
  const assigned = assignScans(
    filtered.map((item) => item.metrics),
    premarketHits,
  );

  const stocks: Stock[] = [];
  for (const item of filtered) {
    const scans = assigned.get(item.row.symbol);
    if (!scans?.length) continue;
    const view = analyzePullback(item.displayBars);
    const livePremarket = premarketPrice.get(item.row.symbol);
    const usePremarket = scans.includes("gapper") && livePremarket != null && gapMode === "premarket";
    const price = usePremarket ? (livePremarket as number) : item.metrics.price;
    const gapPct = usePremarket
      ? (livePremarket as number) / item.metrics.prevClose - 1
      : item.metrics.gapPct;
    stocks.push({
      symbol: item.row.symbol,
      name: shortName(item.row.symbol, item.row.name),
      theme: themeFor(item.row.symbol, item.row.industry),
      price,
      prevClose: item.metrics.prevClose,
      changePct: item.metrics.changePct,
      gapPct,
      displayPct: scans.includes("gapper") ? gapPct : item.metrics.changePct,
      adrPct: item.metrics.adrPct,
      dollarVolume: item.metrics.dollarVolume,
      marketCap: item.row.marketCap > 0 ? item.row.marketCap : null,
      largeCap: item.row.marketCap >= LARGE_CAP,
      scans,
      pullback: view.badge,
      spark: view.spark,
      ema9: view.ema9,
      ema21: view.ema21,
      avwap: view.avwap,
    });
  }

  const history = await readHistory();
  const today = pacificDateKey(now);
  const baseline = pickHistoryBaseline(
    history.map((file) => file.date),
    today,
  );
  let priorMembers: PriorMember[] = [];
  let trendSource: Run["trendSource"] = "reconstructed";
  if (baseline) {
    const file = history.find((entry) => entry.date === baseline);
    if (file?.members?.length) {
      priorMembers = file.members;
      trendSource = "history";
    }
  }
  if (trendSource === "reconstructed") {
    priorMembers = reconstructPrior(
      prepared.map((item) => ({
        symbol: item.row.symbol,
        theme: themeFor(item.row.symbol, item.row.industry),
        bars: item.completed,
      })),
    );
  }

  const [spyBars, qqqBars] = await Promise.all([
    loadBars("SPY", "etf", now),
    loadBars("QQQ", "etf", now),
  ]);
  const spySnap = spyBars ? indexFromBars(completedDailyBars(spyBars, now)) : null;
  const qqqSnap = qqqBars ? indexFromBars(completedDailyBars(qqqBars, now)) : null;
  if (!spySnap || !qqqSnap) warnings.push("SPY or QQQ did not download, so market health is incomplete.");
  const wide = breadth(prepared.map((item) => item.metrics));
  const health: MarketHealth = {
    label:
      spySnap && qqqSnap
        ? healthLabel(spySnap.above21, qqqSnap.above21, wide.pct)
        : wide.pct < 40
          ? "Weak"
          : wide.pct >= 55
            ? "Healthy"
            : "Mixed",
    spyPrice: spySnap?.price ?? 0,
    spyChangePct: spySnap?.changePct ?? 0,
    spyAbove21: spySnap?.above21 ?? false,
    qqqPrice: qqqSnap?.price ?? 0,
    qqqChangePct: qqqSnap?.changePct ?? 0,
    qqqAbove21: qqqSnap?.above21 ?? false,
    pctAbove50: wide.pct,
    liquidCount: wide.count,
  };

  const barsBySymbol = new Map<string, Bar[]>();
  for (const item of prepared) barsBySymbol.set(item.row.symbol, item.displayBars);
  let avwapPullbacks: Run["avwapPullbacks"] = null;
  try {
    const avwap = await applyAvwapFeature({
      cfg: readScannerConfig(),
      stocks,
      barsFor: (symbol) => barsBySymbol.get(symbol),
      date: pacificDateKey(now),
      readSent: readAvwapSent,
      writeSent: writeAvwapSent,
    });
    avwapPullbacks = avwap.hits;
    warnings.push(...avwap.warnings);
  } catch (error) {
    warnings.push(`AVWAP pullbacks did not finish: ${failMessage(error)}`);
  }

  const sample = prepared[0]?.completed.at(-1);
  const sessionDate = sample ? etDateKey(sample.t * 1000) : etDateKey(now.getTime());
  const ranAt = now.toISOString();

  return {
    kind: "premarket",
    example: false,
    ranAt,
    ranAtLabel: formatPacific(now),
    sessionDate,
    gapMode,
    gapNote:
      gapMode === "premarket"
        ? "Gappers are stocks up before the open on strong volume."
        : `Premarket was closed, so gappers are stocks that opened up on volume on ${sessionLabel(sessionDate)}.`,
    source: "Nasdaq stock list and Nasdaq daily prices. Free public data, delayed.",
    universeSize: universe.length,
    charted,
    passedFilters: filtered.length,
    health,
    stocks,
    priorMembers,
    trendSource,
    openCheck: null,
    warnings,
    avwapPullbacks,
  };
}
