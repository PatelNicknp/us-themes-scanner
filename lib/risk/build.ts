import { riskMoveTone } from "./desk";
import { volatilityRegime } from "./regime";
import { EPISODES } from "./episodes";
import {
  TYPICAL_POSITION,
  PARTICIPATION,
  changeOver,
  compoundWindows,
  cpiSurprises,
  daysToExit,
  equalWeightReturns,
  historicalVarEs,
  lastInMonth,
  lookback,
  monteCarloVarEs,
  monthlyChanges,
  addMonths,
  monthKey,
  monthlyReturns,
  ols,
  simpleLink,
  pearson,
  percentChangeOver,
  returnsToLevels,
  themeStretchReturn,
  windowReturn,
} from "./math";
import type {
  BetaRow,
  BasketInput,
  FactorKey,
  HorizonLoss,
  MacroCard,
  Point,
  RiskInput,
  RiskReport,
  StressCell,
  StressRow,
  VarRow,
  Weather,
} from "./types";
import { FACTOR_KEYS } from "./types";

const WINDOW = 36;
const MIN_MONTHS = 24;
const VAR_DAYS = 756;
const CORR_DAYS = 60;
const DROP_ORDER: FactorKey[] = ["fed", "credit", "gpr", "dollar", "inflation", "vix", "oil", "rates"];

const CROWD_MIN: Partial<Record<FactorKey, number>> = {
  oil: 0.15,
  rates: 0.05,
  fed: 0.05,
  inflation: 0.04,
  dollar: 0.15,
  credit: 0.04,
  vix: 0.003,
  gpr: 0.0008,
};

const FACTOR_LABEL: Record<FactorKey, string> = {
  market: "the broad market",
  oil: "oil",
  rates: "the 10-year yield",
  fed: "the Fed's rate",
  inflation: "inflation surprises",
  dollar: "the dollar",
  credit: "credit spreads",
  vix: "the VIX",
  gpr: "geopolitical risk",
};

export interface WeatherInput {
  vix: number | null;
  vixMonth: number | null;
  curve: number | null;
  credit: number | null;
  creditMonth: number | null;
  oilMonth: number | null;
  gpr: number | null;
  gprMonth: number | null;
  gprAverage: number | null;
  dollarMonth: number | null;
  hy?: number | null;
  hyMonth?: number | null;
  regime?: "Calm" | "Normal" | "Rising" | "Panic" | null;
}

export function readWeather(input: WeatherInput): Weather {
  const known = [input.vix, input.curve, input.gpr, input.oilMonth, input.dollarMonth].some((value) => value != null);
  if (!known) {
    return {
      label: "Watch",
      reasons: ["Too many of the macro series are missing to call this calm."],
    };
  }
  const stormy: string[] = [];
  const watch: string[] = [];
  if (input.vix != null && input.vix >= 28) stormy.push(`The VIX is ${input.vix.toFixed(1)}, which is a high fear reading.`);
  if (input.vix != null && input.curve != null && input.vix >= 22 && input.curve < 0) {
    stormy.push("The yield curve is inverted and the VIX is already elevated.");
  }
  if (input.gpr != null && input.gprAverage != null && input.gpr > input.gprAverage * 1.75) {
    stormy.push(`Geopolitical risk is ${input.gpr.toFixed(0)}, far above its 10-year average of ${input.gprAverage.toFixed(0)}.`);
  }
  if (input.credit != null && input.credit >= 2.5) {
    stormy.push(`Credit spreads are ${input.credit.toFixed(2)} percentage points, which is stressed.`);
  }
  if (input.hy != null && input.hy >= 6) {
    stormy.push(`High-yield spreads are ${input.hy.toFixed(2)}%, which is stressed.`);
  }
  if (input.regime === "Panic") {
    stormy.push("The volatility regime is Panic. Near-term fear is elevated versus its recent average or the 3-month VIX.");
  }
  if (stormy.length) return { label: "Stormy", reasons: stormy };

  if (input.vix != null && input.vix >= 18) watch.push(`The VIX is ${input.vix.toFixed(1)}. That is above a quiet market.`);
  if (input.vixMonth != null && input.vixMonth >= 4) {
    watch.push(`The VIX rose ${input.vixMonth.toFixed(1)} points over the past month.`);
  }
  if (input.curve != null && input.curve < 0) {
    watch.push(`The 10-year yield is ${Math.abs(input.curve).toFixed(2)} percentage points below the 2-year.`);
  }
  if (input.oilMonth != null && input.oilMonth >= 0.12) {
    watch.push(`Oil is up ${(input.oilMonth * 100).toFixed(0)}% over the past month.`);
  }
  if (input.gprMonth != null && input.gprMonth >= 25) {
    watch.push(`The geopolitical risk index jumped ${input.gprMonth.toFixed(0)} points over the past month.`);
  }
  if (input.gpr != null && input.gprAverage != null && input.gpr > input.gprAverage * 1.25) {
    watch.push(`Geopolitical risk is ${input.gpr.toFixed(0)}, above its 10-year average of ${input.gprAverage.toFixed(0)}.`);
  }
  if (input.dollarMonth != null && input.dollarMonth >= 0.03) {
    watch.push(`The dollar is up ${(input.dollarMonth * 100).toFixed(1)}% over the past month.`);
  }
  if (input.creditMonth != null && input.creditMonth >= 0.3) {
    watch.push("Credit spreads widened by 0.30 percentage points or more over the past month.");
  }
  if (input.credit != null && input.credit >= 1.8) {
    watch.push(`Credit spreads are ${input.credit.toFixed(2)} percentage points, which is wide.`);
  }
  if (input.hy != null && input.hy >= 5) {
    watch.push(`High-yield spreads are ${input.hy.toFixed(2)}%, which is on the wide side.`);
  }
  if (input.regime === "Rising") {
    watch.push("The volatility regime is Rising. The VIX is above its 63-day average.");
  }
  if (watch.length) return { label: "Watch", reasons: watch };
  return { label: "Calm", reasons: ["None of the warning signs on this dashboard are flashing."] };
}

export function crowdingNote(themes: { name: string; betas: Partial<Record<FactorKey, number>> }[]): string {
  if (themes.length < 2) {
    return "The latest scan has fewer than two themes, so there is no crowding to compare.";
  }
  let best: { key: FactorKey; names: string[]; score: number } | null = null;
  for (const key of Object.keys(CROWD_MIN) as FactorKey[]) {
    const min = CROWD_MIN[key] ?? 0;
    const positive = themes.filter((theme) => (theme.betas[key] ?? 0) >= min);
    const negative = themes.filter((theme) => (theme.betas[key] ?? 0) <= -min);
    const group = positive.length >= negative.length ? positive : negative;
    if (group.length < 2) continue;
    const score = group.reduce((sum, theme) => sum + Math.abs(theme.betas[key] ?? 0), 0);
    if (!best || score > best.score) best = { key, names: group.map((theme) => theme.name), score };
  }
  if (best) {
    const list = joinNames(best.names);
    return `${list} share a large exposure to ${FACTOR_LABEL[best.key]}. When that force moves, those themes have tended to move together.`;
  }
  const market = themes.filter((theme) => (theme.betas.market ?? 0) >= 0.5);
  if (market.length >= 2) {
    return "Today's themes mostly move with the broad market. That is normal, and no second force stands out as crowded.";
  }
  return "No shared factor stands out among today's themes.";
}

function joinNames(names: string[]): string {
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function mapRows(rows: { month: string; value: number }[]): Map<string, number> {
  return new Map(rows.map((row) => [row.month, row.value]));
}

function std(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(Math.max(0, variance));
}

function fitBetas(
  target: Map<string, number>,
  panel: Map<FactorKey, Map<string, number>>,
  factors: FactorKey[],
): { betas: Partial<Record<FactorKey, number>>; months: number } | null {
  let active = factors.filter((key) => panel.has(key));
  while (active.length) {
    const months = [...target.keys()]
      .filter((month) => active.every((key) => panel.get(key)?.has(month)))
      .sort();
    const sample = months.slice(-WINDOW);
    const usable = active.filter((key) => std(sample.map((month) => panel.get(key)?.get(month) ?? 0)) > 1e-8);
    if (sample.length >= MIN_MONTHS && usable.length) {
      const y = sample.map((month) => target.get(month) ?? 0);
      const raw = sample.map((month) => usable.map((key) => panel.get(key)?.get(month) ?? 0));
      const scale = usable.map((_, index) => std(raw.map((row) => row[index])));
      const x = raw.map((row) => row.map((value, index) => (scale[index] > 1e-8 ? value / scale[index] : 0)));
      const fit = ols(y, x);
      if (fit) {
        const betas: Partial<Record<FactorKey, number>> = {};
        usable.forEach((key, index) => {
          betas[key] = round4(scale[index] > 1e-8 ? fit.beta[index] / scale[index] : 0);
        });
        return { betas, months: sample.length };
      }
    }
    const drop = DROP_ORDER.find((key) => active.includes(key));
    if (!drop) break;
    active = active.filter((key) => key !== drop);
  }
  return null;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function historyLoss(daily: number[], horizonDays: number, confidence: number): { varLoss: number; esLoss: number } | null {
  const sample = horizonDays === 1 ? daily : compoundWindows(daily, horizonDays);
  if (sample.length < 20) return null;
  return historicalVarEs(sample, confidence);
}

function modelLoss(daily: number[], horizonDays: number, confidence: number): { varLoss: number; esLoss: number } | null {
  if (daily.length < 60) return null;
  return monteCarloVarEs(daily, horizonDays, confidence);
}

function buildLoss(daily: number[]): HorizonLoss {
  const h95 = historyLoss(daily, 1, 0.95);
  const h99 = historyLoss(daily, 1, 0.99);
  const t95 = historyLoss(daily, 10, 0.95);
  const t99 = historyLoss(daily, 10, 0.99);
  return {
    d1_95: h95?.varLoss ?? null,
    es1_95: h95?.esLoss ?? null,
    d1_99: h99?.varLoss ?? null,
    es1_99: h99?.esLoss ?? null,
    d10_95: t95?.varLoss ?? null,
    es10_95: t95?.esLoss ?? null,
    d10_99: t99?.varLoss ?? null,
    es10_99: t99?.esLoss ?? null,
  };
}

function buildModel(daily: number[]): HorizonLoss {
  const h95 = modelLoss(daily, 1, 0.95);
  const h99 = modelLoss(daily, 1, 0.99);
  const t95 = modelLoss(daily, 10, 0.95);
  const t99 = modelLoss(daily, 10, 0.99);
  return {
    d1_95: h95?.varLoss ?? null,
    es1_95: h95?.esLoss ?? null,
    d1_99: h99?.varLoss ?? null,
    es1_99: h99?.esLoss ?? null,
    d10_95: t95?.varLoss ?? null,
    es10_95: t95?.esLoss ?? null,
    d10_99: t99?.varLoss ?? null,
    es10_99: t99?.esLoss ?? null,
  };
}

function closestPoint(points: Point[], target: string): Point | null {
  let best: Point | null = null;
  let bestGap = 99;
  const targetIndex = monthIndex(target);
  for (const point of points) {
    const gap = Math.abs(monthIndex(monthKey(point.date)) - targetIndex);
    if (gap < bestGap || (gap === bestGap && best && point.date > best.date)) {
      best = point;
      bestGap = gap;
    }
  }
  return best && bestGap <= 2 ? best : null;
}

function monthIndex(month: string): number {
  const [year, mon] = month.split("-").map(Number);
  return year * 12 + mon;
}

function monthSpan(month: string): { start: string; end: string } {
  const [year, mon] = month.split("-").map(Number);
  const end = new Date(Date.UTC(year, mon, 0)).toISOString().slice(0, 10);
  return { start: `${month}-01`, end };
}

function monthName(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, mon - 1, 1)),
  );
}

function toneOf(series: string, value: number | null, flat: number, strong: number): MacroCard["tone"] {
  return riskMoveTone(series, value, flat, strong);
}

function trendPhrase(value: number | null, kind: "percent" | "points" | "pp"): string {
  if (value == null) return "Not enough history for a one-month change.";
  const small = kind === "percent" ? 0.01 : kind === "points" ? 0.4 : 0.05;
  if (Math.abs(value) < small) return "Little changed over the past month.";
  if (kind === "percent") {
    return `${value > 0 ? "Up" : "Down"} ${Math.abs(value * 100).toFixed(1)}% over the past month.`;
  }
  if (kind === "points") {
    return `${value > 0 ? "Up" : "Down"} ${Math.abs(value).toFixed(1)} points over the past month.`;
  }
  return `${value > 0 ? "Up" : "Down"} ${Math.abs(value).toFixed(2)} percentage points over the past month.`;
}

function macroCards(input: RiskInput, surprises: { month: string; surprise: number }[]): MacroCard[] {
  const oil = input.macro.oil;
  const cpi = lastInMonth(input.macro.cpi);
  const fed = input.macro.fed;
  const y10 = input.macro.y10;
  const y2 = input.macro.y2;
  const dollar = input.macro.dollar;
  const credit = input.macro.credit;
  const vix = input.macro.vix;
  const gpr = lastInMonth(input.macro.gpr);
  const oilMonth = percentChangeOver(oil, 31);
  const cards: MacroCard[] = [];
  cards.push({
    id: "oil",
    name: "Oil",
    level: oil.length ? `$${oil[oil.length - 1].value.toFixed(2)}` : "Not available",
    trend: oil.length ? trendPhrase(oilMonth, "percent") : "This series did not download.",
    tone: toneOf("oil", oilMonth, 0.05, 0.12),
  });
  if (cpi.length >= 13) {
    const last = cpi[cpi.length - 1];
    const target = addMonths(monthKey(last.date), -12);
    const yearAgo = closestPoint(cpi, target);
    const yoy = yearAgo && yearAgo.value > 0 ? last.value / yearAgo.value - 1 : null;
    const latestSurprise = surprises[surprises.length - 1];
    const level =
      yoy == null
        ? `Index ${last.value.toFixed(1)}`
        : `${(yoy * 100).toFixed(1)}% over the past year`;
    cards.push({
      id: "cpi",
      name: "Inflation",
      level,
      trend: latestSurprise
        ? `Last surprise was ${latestSurprise.surprise > 0 ? "+" : ""}${latestSurprise.surprise.toFixed(2)} percentage points.`
        : "Not enough history for a surprise.",
      tone: toneOf("cpi", latestSurprise?.surprise ?? null, 0.05, 0.2),
    });
  } else {
    cards.push({
      id: "cpi",
      name: "Inflation",
      level: "Not available",
      trend: "This series did not download.",
      tone: "none",
    });
  }
  const fedChange = changeOver(fed, 31);
  cards.push({
    id: "fed",
    name: "Fed funds",
    level: fed.length ? `${fed[fed.length - 1].value.toFixed(2)}%` : "Not available",
    trend: fed.length ? trendPhrase(fedChange, "pp") : "This series did not download.",
    tone: toneOf("fed", fedChange, 0.05, 0.25),
  });
  if (y10.length && y2.length) {
    const spread = y10[y10.length - 1].value - y2[y2.length - 1].value;
    const y10Month = changeOver(y10, 31);
    const yieldLine = `10-year ${y10[y10.length - 1].value.toFixed(2)}%, 2-year ${y2[y2.length - 1].value.toFixed(2)}%`;
    const yieldMove =
      y10Month == null ? "" : ` 10-year yield is ${y10Month >= 0 ? "up" : "down"} ${Math.abs(y10Month).toFixed(2)} points over the past month.`;
    cards.push({
      id: "curve",
      name: "Yield curve",
      level: `${spread >= 0 ? "+" : ""}${spread.toFixed(2)} points`,
      trend: `${yieldLine}.${yieldMove}`,
      tone: toneOf("rates", y10Month, 0.1, 0.3),
    });
  } else {
    cards.push({
      id: "curve",
      name: "Yield curve",
      level: "Not available",
      trend: "This series did not download.",
      tone: "none",
    });
  }
  const creditMonth = changeOver(credit, 31);
  const hy = input.macro.hy ?? [];
  const hyMonth = changeOver(hy, 31);
  const proxy = !credit.length && hy.length > 0 && hy[hy.length - 1].value < 2.5;
  const igBit = credit.length ? `IG ${credit[credit.length - 1].value.toFixed(2)}%` : "";
  const hyBit = hy.length ? (proxy ? `IEF/HYG proxy ${hy[hy.length - 1].value.toFixed(2)}` : `HY ${hy[hy.length - 1].value.toFixed(2)}%`) : "";
  const creditLevel = [hyBit, igBit].filter(Boolean).join(", ");
  cards.push({
    id: "credit",
    name: "Credit spreads",
    level: creditLevel || "Not available",
    trend: hy.length ? trendPhrase(hyMonth, "pp") : credit.length ? trendPhrase(creditMonth, "pp") : "This series did not download.",
    tone: toneOf("credit", hy.length ? hyMonth : creditMonth, 0.05, 0.3),
  });
  const vixMonth = changeOver(vix, 31);
  cards.push({
    id: "vix",
    name: "VIX",
    level: vix.length ? vix[vix.length - 1].value.toFixed(1) : "Not available",
    trend: vix.length ? trendPhrase(vixMonth, "points") : "This series did not download.",
    tone: toneOf("vix", vixMonth, 1, 4),
  });
  const dollarMonth = percentChangeOver(dollar, 31);
  cards.push({
    id: "dollar",
    name: "Dollar",
    level: dollar.length ? dollar[dollar.length - 1].value.toFixed(2) : "Not available",
    trend: dollar.length ? trendPhrase(dollarMonth, "percent") : "This series did not download.",
    tone: toneOf("dollar", dollarMonth, 0.01, 0.03),
  });
  const gprChange = gpr.length >= 2 ? gpr[gpr.length - 1].value - gpr[gpr.length - 2].value : null;
  cards.push({
    id: "gpr",
    name: "Geopolitical risk",
    level: gpr.length ? gpr[gpr.length - 1].value.toFixed(0) : "Not available",
    trend: gpr.length ? trendPhrase(gprChange, "points") : "This series did not download.",
    tone: toneOf("gpr", gprChange, 5, 15),
  });
  return cards;
}

function alignSpread(y10: Point[], y2: Point[]): Point[] {
  const short = new Map(y2.map((point) => [point.date, point.value]));
  const out: Point[] = [];
  for (const point of y10) {
    const other = short.get(point.date);
    if (other == null) continue;
    out.push({ date: point.date, value: point.value - other });
  }
  return out;
}

function basketSeries(basket: BasketInput, prices: Record<string, Point[]>): { date: string; ret: number }[] | null {
  const series = basket.symbols.map((symbol) => prices[symbol]).filter((rows) => rows && rows.length >= 40);
  if (!series.length) return null;
  const returns = equalWeightReturns(series);
  return returns.length >= 40 ? returns : null;
}

export function buildRiskReport(input: RiskInput): RiskReport {
  const warnings = [...input.warnings];
  const prepared = input.baskets.map((basket) => ({
    basket,
    returns: basketSeries(basket, input.prices),
  }));
  for (const row of prepared) {
    if (!row.returns) warnings.push(`${row.basket.name} did not have enough price history.`);
  }

  const spy = monthlyReturns(input.prices.SPY ?? []);
  const surprises = cpiSurprises(input.macro.cpi);
  const panel = new Map<FactorKey, Map<string, number>>();
  const put = (key: FactorKey, rows: { month: string; value: number }[]) => {
    if (rows.length >= MIN_MONTHS) panel.set(key, mapRows(rows));
  };
  put("market", spy);
  put("oil", monthlyReturns(input.macro.oil));
  put("dollar", monthlyReturns(input.macro.dollar));
  put("rates", monthlyChanges(input.macro.y10));
  put("fed", monthlyChanges(input.macro.fed));
  put("credit", monthlyChanges(input.macro.hy?.length ? input.macro.hy : input.macro.credit));
  put("vix", monthlyChanges(input.macro.vix));
  put("gpr", monthlyChanges(input.macro.gpr));
  put(
    "inflation",
    surprises.map((row) => ({ month: row.month, value: row.surprise })),
  );
  const factors = FACTOR_KEYS.filter((key) => panel.has(key));
  const spyMonths = panel.get("market");
  const marketFactors = spyMonths
    ? fitBetas(spyMonths, panel, factors.filter((key) => key !== "market"))?.betas ?? {}
    : {};

  const betas: BetaRow[] = [];
  const levels = new Map<string, Point[]>();
  const daily = new Map<string, { date: string; ret: number }[]>();
  for (const row of prepared) {
    if (!row.returns) continue;
    daily.set(row.basket.id, row.returns);
    levels.set(row.basket.id, returnsToLevels(row.returns));
    const target = mapRows(monthlyReturns(returnsToLevels(row.returns)));
    const fit = fitBetas(target, panel, factors);
    const fitted = { ...(fit?.betas ?? {}) };
    const links: Partial<Record<FactorKey, number>> = {};
    for (const key of ["vix", "credit"] as const) {
      const factor = panel.get(key);
      if (!factor) continue;
      const months = [...target.keys()].filter((month) => factor.has(month)).sort().slice(-WINDOW);
      if (months.length < MIN_MONTHS) continue;
      const link = simpleLink(
        months.map((month) => target.get(month) ?? 0),
        months.map((month) => factor.get(month) ?? 0),
      );
      if (!link) continue;
      fitted[key] = round4(link.slope);
      links[key] = round4(link.r);
    }
    betas.push({
      id: row.basket.id,
      name: row.basket.name,
      kind: row.basket.kind,
      months: fit?.months ?? 0,
      betas: fitted,
      links,
    });
  }

  const usable = prepared.filter((row) => row.returns);
  const stressCell = (row: (typeof prepared)[number], start: string, end: string): StressCell => {
    if (row.basket.kind === "theme") {
      const stretch = themeStretchReturn(
        row.basket.symbols.map((symbol) => ({ symbol, points: input.prices[symbol] ?? [] })),
        start,
        end,
      );
      return {
        id: row.basket.id,
        name: row.basket.name,
        kind: row.basket.kind,
        ret: stretch.ret,
        covered: stretch.n,
        method: stretch.method ?? undefined,
        outlier: stretch.outlier,
      };
    }
    return {
      id: row.basket.id,
      name: row.basket.name,
      kind: row.basket.kind,
      ret: windowReturn(levels.get(row.basket.id) ?? [], start, end).ret,
    };
  };
  const stress: StressRow[] = EPISODES.map((episode) => ({
    id: episode.id,
    name: episode.name,
    start: episode.start,
    end: episode.end,
    blurb: episode.blurb,
    cells: usable.map((row) => stressCell(row, episode.start, episode.end)),
  }));
  const oilWindow = windowReturn(input.macro.oil, "1990-08-01", "1990-10-11").ret;
  const gulf = stress.find((row) => row.id === "gulf-1990");
  if (gulf && gulf.cells.every((cell) => cell.ret == null)) {
    if (oilWindow != null) {
      const direction = oilWindow >= 0 ? "up" : "down";
      gulf.blurb = `${gulf.blurb} Oil itself was ${direction} ${Math.abs(oilWindow * 100).toFixed(0)}% over that window.`;
    } else if (input.macro.oil.length) {
      gulf.blurb = `${gulf.blurb} The oil series on hand starts ${input.macro.oil[0].date}, after this window.`;
    }
  }

  const spyLevels = levels.get("spy") ?? [];
  const covered = surprises.filter((row) => {
    const span = monthSpan(row.month);
    return windowReturn(spyLevels, span.start, span.end).ret != null;
  });
  const recentCovered = covered.filter((row) => row.month >= "2008-01");
  const surprisePool = recentCovered.length >= 3 ? recentCovered : covered;
  const recentSurprises = [...surprisePool]
    .sort((a, b) => Math.abs(b.surprise) - Math.abs(a.surprise))
    .slice(0, 4)
    .sort((a, b) => a.month.localeCompare(b.month));
  for (const surprise of recentSurprises) {
    const span = monthSpan(surprise.month);
    const sign = surprise.surprise > 0 ? "+" : "";
    stress.push({
      id: `cpi-${surprise.month}`,
      name: `CPI surprise, ${monthName(surprise.month)}`,
      start: span.start,
      end: span.end,
      blurb: `The inflation number was ${sign}${surprise.surprise.toFixed(2)} percentage points away from the recent monthly pace. The return is for the month the number came out.`,
      cells: usable.map((row) => stressCell(row, span.start, span.end)),
    });
  }

  const loss: VarRow[] = usable.map((row) => {
    const sample = lookback(row.returns ?? [], VAR_DAYS).map((item) => item.ret);
    return {
      id: row.basket.id,
      name: row.basket.name,
      kind: row.basket.kind,
      days: sample.length,
      hist: buildLoss(sample),
      model: buildModel(sample),
    };
  });

  const corrLabels = usable.map((row) => ({
    id: row.basket.id,
    name: row.basket.name,
    kind: row.basket.kind,
  }));
  const corrReturns = usable.map((row) => lookback(row.returns ?? [], CORR_DAYS + 5));
  const values = corrLabels.map((_, left) =>
    corrLabels.map((__, right) => {
      if (left === right) return 1;
      const a = new Map(corrReturns[left].map((item) => [item.date, item.ret]));
      const b = corrReturns[right];
      const pairedL: number[] = [];
      const pairedR: number[] = [];
      for (const item of b) {
        const other = a.get(item.date);
        if (other == null) continue;
        pairedL.push(other);
        pairedR.push(item.ret);
      }
      const overlap = pairedL.slice(-CORR_DAYS);
      const other = pairedR.slice(-CORR_DAYS);
      if (overlap.length < 30) return null;
      const value = pearson(overlap, other);
      return value == null ? null : Math.round(value * 100) / 100;
    }),
  );

  const liquidity = input.liquidity
    .map((row) => {
      const days = daysToExit(row.dollarVolume);
      if (days == null) return null;
      return { ...row, days };
    })
    .filter((row): row is NonNullable<typeof row> => !!row)
    .sort((a, b) => b.days - a.days)
    .slice(0, 20);

  const gprMonthly = lastInMonth(input.macro.gpr);
  const gprRecent = gprMonthly.slice(-120);
  const gprAverage = gprRecent.length
    ? gprRecent.reduce((sum, point) => sum + point.value, 0) / gprRecent.length
    : null;
  const lastSpread = alignSpread(input.macro.y10, input.macro.y2);
  const weather = readWeather({
    vix: input.macro.vix.at(-1)?.value ?? null,
    vixMonth: changeOver(input.macro.vix, 31),
    curve: lastSpread.at(-1)?.value ?? null,
    credit: input.macro.credit.at(-1)?.value ?? null,
    creditMonth: changeOver(input.macro.credit, 31),
    oilMonth: percentChangeOver(input.macro.oil, 31),
    gpr: gprMonthly.at(-1)?.value ?? null,
    gprMonth: gprMonthly.length >= 2 ? gprMonthly[gprMonthly.length - 1].value - gprMonthly[gprMonthly.length - 2].value : null,
    gprAverage,
    dollarMonth: percentChangeOver(input.macro.dollar, 31),
    hy: input.macro.hy?.at(-1)?.value ?? null,
    hyMonth: changeOver(input.macro.hy ?? [], 31),
    regime: volatilityRegime(input.macro.vix, input.macro.vix3m ?? [])?.label ?? null,
  });

  const asOf =
    input.prices.SPY?.at(-1)?.date ||
    input.asOf;

  return {
    asOf,
    ranAt: input.ranAt,
    warnings,
    sources: input.sources,
    factors,
    betas,
    stress,
    loss,
    correlation: { labels: corrLabels, values },
    crowding: crowdingNote(betas.filter((row) => row.kind === "theme")),
    liquidity,
    macro: macroCards(input, surprises),
    weather,
    marketFactors,
    positionDollars: TYPICAL_POSITION,
    participation: PARTICIPATION,
  };
}
