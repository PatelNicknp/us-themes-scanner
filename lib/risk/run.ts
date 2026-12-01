import { fetchNasdaqUniverse } from "../nasdaq";
import { defaultSettings, enabledScans } from "../settings";
import { dataDir, readMarketHistory, writeRisk } from "../storage";
import { buildThemes } from "../themes";
import type { Run } from "../types";
import { buildRiskReport } from "./build";
import { readdir, readFile } from "fs/promises";
import path from "path";
import { readCachedBars } from "../bar-cache";
import { fillTrack, loadCalendar, loadFedOdds, writeRiskLog } from "./extras";
import { breadthSnapshot } from "./breadth";
import { volatilityRegime } from "./regime";
import { sectorRotation } from "./rotation";
import { seasonality } from "./season";
import { themeHeatReading } from "./theme-heat";
import { loadMacro } from "./fetch";
import { BIOTECH_LEADERS, pickThemeLeaders, SOFTWARE_LEADERS } from "./leaders";
import { loadCloseMap } from "./prices";
import type { BasketInput, RiskReport } from "./types";

const INDEXES: { symbol: string; name: string }[] = [
  { symbol: "SPY", name: "US market" },
  { symbol: "QQQ", name: "Nasdaq 100" },
  { symbol: "IWM", name: "Small caps" },
];

const SECTORS: { symbol: string; name: string; fromYear: number }[] = [
  { symbol: "XLK", name: "Technology", fromYear: 1998 },
  { symbol: "XLF", name: "Financials", fromYear: 1998 },
  { symbol: "XLV", name: "Health care", fromYear: 1998 },
  { symbol: "XLY", name: "Consumer discretionary", fromYear: 1998 },
  { symbol: "XLP", name: "Consumer staples", fromYear: 1998 },
  { symbol: "XLE", name: "Energy", fromYear: 1998 },
  { symbol: "XLI", name: "Industrials", fromYear: 1998 },
  { symbol: "XLB", name: "Materials", fromYear: 1998 },
  { symbol: "XLRE", name: "Real estate", fromYear: 2015 },
  { symbol: "XLU", name: "Utilities", fromYear: 1998 },
  { symbol: "XLC", name: "Communication services", fromYear: 2018 },
];

export async function refreshRisk(run: Run, now = new Date()): Promise<RiskReport> {
  const themes = buildThemes(run.stocks, run.priorMembers, enabledScans(defaultSettings));
  let universe: { symbol: string; name: string; industry: string; price: number; dollarVolume: number }[] = [];
  try {
    universe = await fetchNasdaqUniverse();
  } catch {
    universe = [];
  }
  const leaders = themes.map((theme) => {
    const scanSymbols = theme.stocks.map((stock) => stock.symbol);
    const picked = pickThemeLeaders(theme.name, universe, scanSymbols);
    const allow = theme.name === "Software" ? new Set<string>(SOFTWARE_LEADERS) : theme.name === "Biotech" ? new Set<string>(BIOTECH_LEADERS) : null;
    const symbols = picked.length ? picked.map((row) => row.symbol) : scanSymbols.filter((symbol) => !allow || allow.has(symbol));
    return { theme: theme.name, id: theme.id, symbols };
  });
  const baskets: BasketInput[] = [
    ...INDEXES.map((row) => ({ id: row.symbol.toLowerCase(), name: row.name, kind: "index" as const, symbols: [row.symbol] })),
    ...SECTORS.map((row) => ({ id: row.symbol.toLowerCase(), name: row.name, kind: "sector" as const, symbols: [row.symbol] })),
    ...leaders.map((theme) => ({
      id: theme.id,
      name: theme.theme,
      kind: "theme" as const,
      symbols: theme.symbols,
    })),
  ];
  const jobs: { symbol: string; asset: "stocks" | "etf"; fromYear: number }[] = [];
  const seen = new Set<string>();
  const add = (symbol: string, asset: "stocks" | "etf", fromYear: number) => {
    if (seen.has(symbol)) return;
    seen.add(symbol);
    jobs.push({ symbol, asset, fromYear });
  };
  for (const row of INDEXES) add(row.symbol, "etf", 1993);
  for (const row of SECTORS) add(row.symbol, "etf", row.fromYear);
  add("SMH", "etf", 2000);
  add("XBI", "etf", 2006);
  for (const theme of leaders) {
    for (const symbol of theme.symbols) add(symbol, "stocks", 2004);
  }

  console.log(`Risk check: downloading ${jobs.length} price histories and the macro series.`);
  const [prices, macro] = await Promise.all([loadCloseMap(jobs), loadMacro()]);
  const warnings = [...macro.warnings];
  if (run.example) {
    warnings.push("Theme groups are from the example scan. Prices are real where a download worked.");
  }
  if (!themes.length) warnings.push("The latest scan has no theme with two or more stocks.");

  const report = buildRiskReport({
    asOf: run.sessionDate,
    ranAt: now.toISOString(),
    prices,
    macro: macro.macro,
    baskets,
    liquidity: leaders.flatMap((theme) =>
      theme.symbols.map((symbol) => {
        const fromScan = run.stocks.find((stock) => stock.symbol === symbol);
        const fromList = universe.find((row) => row.symbol === symbol);
        return {
          symbol,
          name: fromScan?.name ?? fromList?.name ?? symbol,
          theme: theme.theme,
          dollarVolume: fromScan?.dollarVolume ?? fromList?.dollarVolume ?? 0,
        };
      }),
    ),
    sources: macro.sources,
    warnings,
  });

  const market = report.betas.find((row) => row.id === "spy");
  if (!market || market.months < 24) {
    throw new Error("Market prices did not download, so the saved risk check was left as it was.");
  }
  if (!universe.length) report.warnings.push("The stock list did not download, so theme groups stayed on the names in today's scan.");
  report.leaders = leaders.map((theme) => ({ theme: theme.theme, symbols: theme.symbols }));
  const history = await readMarketHistory().catch(() => null);
  const meeting = history?.upcoming.find((item) => /fed/i.test(item.name))?.date ?? null;
  const midpoint = macro.macro.fed.at(-1)?.value ?? null;
  const twoYear = macro.macro.y2.at(-1)?.value ?? null;
  report.fedOdds = await loadFedOdds(midpoint, twoYear, meeting);
  const calendar = await loadCalendar(report.asOf, leaders.flatMap((theme) => theme.symbols));
  report.calendar = calendar.events;
  if (meeting && !report.calendar.some((event) => event.kind === "fomc")) {
    report.calendar.push({ date: meeting, name: "Fed decision", kind: "fomc", source: "Federal Reserve FOMC calendar", typical: null });
    report.calendar.sort((a, b) => a.date.localeCompare(b.date));
  }
  report.calendarGaps = calendar.gaps;
  const spyMove = report.betas.find((row) => row.id === "spy");
  report.rotation = sectorRotation(prices, prices.SPY ?? []);
  report.regime = volatilityRegime(macro.macro.vix, macro.macro.vix3m ?? []);
  report.themeHeat = await Promise.all(
    leaders.map(async (theme) =>
      themeHeatReading(
        theme.theme,
        theme.symbols.map((symbol) => prices[symbol] ?? []),
        await Promise.all(theme.symbols.map(async (symbol) => ((await readCachedBars(`risk-${symbol}`)) ?? []).map((bar) => bar.v))),
      ),
    ),
  );
  report.breadth = await breadthFromCache(prices.SPY?.map((point) => point.value) ?? []);
  try {
    const saved = JSON.parse(await readFile(path.join(dataDir, "cache", "hist-spx.json"), "utf8")) as { points?: { date: string; value: number }[] };
    report.season = seasonality(saved.points ?? [], report.asOf);
  } catch {
    report.season = seasonality(prices.SPY ?? [], report.asOf);
  }
  fillTrack(
    report,
    macro.macro,
    prices.SPY ?? [],
    run.health?.label ?? null,
    spyMove ? `Latest what-if uses the example sliders. SPY market beta ${spyMove.betas.market ?? "n/a"}.` : "What-if estimate was not saved.",
  );
  await writeRisk(report);
  await writeRiskLog(report);
  return report;
}

async function breadthFromCache(spy: number[]) {
  const dir = path.join(dataDir, "cache");
  const names = await readdir(dir).catch(() => [] as string[]);
  const stocks: { closes: number[] }[] = [];
  for (const name of names) {
    if (!name.startsWith("risk-") || !name.endsWith(".json")) continue;
    try {
      const saved = JSON.parse(await readFile(path.join(dir, name), "utf8")) as { bars?: { c?: number }[] };
      const closes = (saved.bars ?? []).map((bar) => bar.c).filter((value): value is number => typeof value === "number" && value > 0);
      if (closes.length >= 260) stocks.push({ closes });
    } catch {
      // Skip a bad cache file.
    }
  }
  return breadthSnapshot(stocks, spy);
}
