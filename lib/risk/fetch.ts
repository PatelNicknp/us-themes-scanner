import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { getBuffer, getJson, getText } from "../http";
import { dataDir } from "../storage";
import { parseGprWorkbook } from "./gpr";
import type { MacroSeries, Point, RiskSource } from "./types";

const GPR_URL = "https://www.matteoiacoviello.com/gpr_files/data_gpr_export.xls";
const VIX_URL = "https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv";
const TREASURY = "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv";
const FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=";
const BLS = "https://api.bls.gov/publicAPI/v2/timeseries/data/";
const NYFED = "https://markets.newyorkfed.org/api/rates/unsecured/effr/search.json";

export interface MacroBundle {
  macro: MacroSeries;
  sources: RiskSource[];
  warnings: string[];
}

function emptyMacro(): MacroSeries {
  return { oil: [], cpi: [], fed: [], y10: [], y2: [], dollar: [], credit: [], vix: [], gpr: [] };
}

function parseLooseCsv(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, "")));
}

function parseDate(value: string): string | null {
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!us) return null;
  return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
}

function columnPoints(rows: string[][], dateCol: number, valueCol: number): Point[] {
  const points: Point[] = [];
  for (const row of rows) {
    const date = parseDate(row[dateCol] ?? "");
    const raw = row[valueCol];
    if (!date || !raw || raw === "." || raw.toUpperCase() === "N/A") continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    points.push({ date, value });
  }
  points.sort((a, b) => a.date.localeCompare(b.date));
  return points;
}

function parseFred(text: string): Point[] {
  const rows = parseLooseCsv(text);
  const header = rows.findIndex((row) => row.some((cell) => /date/i.test(cell)));
  if (header < 0) return [];
  const valueCol = Math.max(1, rows[header].length - 1);
  return columnPoints(rows.slice(header + 1), 0, valueCol);
}

async function fred(id: string, timeout = 20_000): Promise<Point[] | null> {
  try {
    const text = await getText(`${FRED}${id}`, 2, timeout);
    const points = parseFred(text);
    return points.length >= 24 ? points : null;
  } catch {
    return null;
  }
}

async function yahooChunk(symbol: string, fromYear: number, toYear: number): Promise<Point[]> {
  const period1 = Math.floor(Date.UTC(fromYear, 0, 1) / 1000);
  const period2 = Math.floor(Date.UTC(toYear, 0, 1) / 1000);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${period1}&period2=${period2}&interval=1d&includePrePost=false`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0", Accept: "*/*" },
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) return [];
  const json = (await res.json()) as {
    chart?: { result?: Array<{ timestamp?: number[]; indicators?: { quote?: Array<{ close?: Array<number | null> }> } }> };
  };
  const result = json.chart?.result?.[0];
  const times = result?.timestamp;
  const closes = result?.indicators?.quote?.[0]?.close;
  if (!times || !closes) return [];
  const points: Point[] = [];
  for (let i = 0; i < times.length; i++) {
    const value = closes[i];
    if (typeof value !== "number" || !(value > 0)) continue;
    points.push({ date: new Date(times[i] * 1000).toISOString().slice(0, 10), value });
  }
  return points;
}

/** Daily closes. A single max-range request comes back monthly, so this walks five-year blocks. */
async function yahooCloses(symbol: string, fromYear: number): Promise<Point[] | null> {
  const endYear = new Date().getUTCFullYear() + 1;
  const points: Point[] = [];
  try {
    for (let year = fromYear; year < endYear; year += 5) {
      const chunk = await yahooChunk(symbol, year, Math.min(year + 5, endYear));
      points.push(...chunk);
    }
  } catch {
    return points.length >= 200 ? dedupePoints(points) : null;
  }
  const merged = dedupePoints(points);
  return merged.length >= 200 ? merged : null;
}

function dedupePoints(points: Point[]): Point[] {
  const map = new Map<string, Point>();
  for (const point of points) map.set(point.date, point);
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function parseVix(text: string): Point[] {
  const rows = parseLooseCsv(text);
  const header = rows.findIndex((row) => row.some((cell) => /close/i.test(cell)));
  if (header < 0) return [];
  const close = rows[header].findIndex((cell) => /^close$/i.test(cell));
  return columnPoints(rows.slice(header + 1), 0, close < 0 ? rows[header].length - 1 : close);
}

async function treasuryYear(year: number): Promise<{ y2: Point[]; y10: Point[] }> {
  const url = `${TREASURY}/${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page&_format=csv`;
  const text = await getText(url, 2, 20_000);
  const rows = parseLooseCsv(text);
  const headerAt = rows.findIndex((row) => row.some((cell) => /10\s*yr/i.test(cell) || /10-year/i.test(cell)));
  if (headerAt < 0) return { y2: [], y10: [] };
  const header = rows[headerAt];
  const col = (pattern: RegExp) => header.findIndex((cell) => pattern.test(cell));
  const y2 = col(/2\s*yr|2-year/i);
  const y10 = col(/10\s*yr|10-year/i);
  const body = rows.slice(headerAt + 1);
  return {
    y2: y2 >= 0 ? columnPoints(body, 0, y2) : [],
    y10: y10 >= 0 ? columnPoints(body, 0, y10) : [],
  };
}

async function treasury(): Promise<{ y2: Point[]; y10: Point[] }> {
  const end = new Date().getUTCFullYear();
  const years = Array.from({ length: end - 1990 + 1 }, (_, i) => 1990 + i);
  const batches: { y2: Point[]; y10: Point[] }[] = [];
  for (let i = 0; i < years.length; i += 6) {
    const slice = years.slice(i, i + 6);
    const part = await Promise.all(
      slice.map(async (year) => {
        try {
          return await treasuryYear(year);
        } catch {
          return { y2: [], y10: [] };
        }
      }),
    );
    batches.push(...part);
  }
  const merge = (rows: Point[]) => {
    const map = new Map<string, Point>();
    for (const row of rows) map.set(row.date, row);
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  };
  return {
    y2: merge(batches.flatMap((row) => row.y2)),
    y10: merge(batches.flatMap((row) => row.y10)),
  };
}

function collectRates(json: unknown): Point[] {
  const points: Point[] = [];
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    if ("percentRate" in obj || "percentPercentile1" in obj) {
      const date = obj.effectiveDate ?? obj.date;
      const rate = obj.percentRate;
      if (typeof date === "string") {
        const value = typeof rate === "number" ? rate : Number(rate);
        if (Number.isFinite(value)) points.push({ date: date.slice(0, 10), value });
      }
    }
    for (const value of Object.values(obj)) {
      if (value && typeof value === "object") visit(value);
    }
  };
  visit(json);
  const map = new Map<string, Point>();
  for (const point of points) map.set(point.date, point);
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

async function fedFunds(): Promise<Point[] | null> {
  const start = "2000-01-01";
  const end = new Date().toISOString().slice(0, 10);
  try {
    const json = await getJson(`${NYFED}?startDate=${start}&endDate=${end}`, 2);
    const points = collectRates(json);
    return points.length >= 24 ? points : null;
  } catch {
    return null;
  }
}

async function cpiWindow(start: number, end: number): Promise<Point[]> {
  const res = await fetch(BLS, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ seriesid: ["CUUR0000SA0"], startyear: String(start), endyear: String(end) }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) return [];
  const json = (await res.json()) as {
    status?: string;
    Results?: { series?: Array<{ data?: Array<{ year: string; period: string; value: string }> }> };
  };
  if (json.status && json.status !== "REQUEST_SUCCEEDED") return [];
  const data = json.Results?.series?.[0]?.data ?? [];
  const points: Point[] = [];
  for (const row of data) {
    if (!/^M(0[1-9]|1[0-2])$/.test(row.period)) continue;
    const value = Number(row.value);
    if (!Number.isFinite(value)) continue;
    points.push({ date: `${row.year}-${row.period.slice(1)}-01`, value });
  }
  return points;
}

/** BLS serves about ten years per request without a key, so the history is stitched. */
async function cpi(): Promise<Point[] | null> {
  const end = new Date().getUTCFullYear();
  const points: Point[] = [];
  try {
    for (let year = 1990; year <= end; year += 10) {
      points.push(...(await cpiWindow(year, Math.min(year + 9, end))));
    }
  } catch {
    // Keep whatever decades already arrived.
  }
  const merged = dedupePoints(points);
  const last = merged.at(-1)?.date ?? "";
  if (merged.length < 24 || last < `${end - 2}-01-01`) return null;
  return merged;
}

async function gpr(): Promise<Point[] | null> {
  const file = path.join(dataDir, "cache", "gpr.json");
  try {
    const cached = JSON.parse(await readFile(file, "utf8")) as { fetchedAt?: string; points?: Point[] };
    if (cached.fetchedAt && Array.isArray(cached.points) && cached.points.length > 24) {
      if (Date.now() - Date.parse(cached.fetchedAt) < 16 * 60 * 60 * 1000) return cached.points;
    }
  } catch {
    // A missing cache just means we download.
  }
  try {
    const buf = await getBuffer(GPR_URL, 2, 40_000);
    const points = parseGprWorkbook(buf);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify({ fetchedAt: new Date().toISOString(), points }));
    return points;
  } catch {
    try {
      const cached = JSON.parse(await readFile(file, "utf8")) as { points?: Point[] };
      if (Array.isArray(cached.points) && cached.points.length > 24) return cached.points;
    } catch {
      return null;
    }
    return null;
  }
}

export async function loadMacro(): Promise<MacroBundle> {
  const macro = emptyMacro();
  const sources: RiskSource[] = [];
  const warnings: string[] = [];
  const [oilFred, cpiFred, fedFred, y10Fred, y2Fred, dollarFred, creditFred, hyFred, vixFred, oilYahoo, dollarYahoo, vixCsv, yields, funds, pricesCpi, risk] =
    await Promise.all([
      fred("DCOILWTICO"),
      fred("CPIAUCSL"),
      fred("DFF"),
      fred("DGS10"),
      fred("DGS2"),
      fred("DTWEXBGS"),
      fred("BAMLC0A0CM", 30_000),
      fred("BAMLH0A0HYM2", 30_000),
      fred("VIXCLS"),
      yahooCloses("CL=F", 2000),
      yahooCloses("DX-Y.NYB", 1990),
      getText(VIX_URL, 2, 25_000).then(parseVix).catch(() => [] as Point[]),
      treasury(),
      fedFunds(),
      cpi(),
      gpr(),
    ]);

  if (oilFred) {
    macro.oil = oilFred;
    sources.push({ name: "Oil", detail: "FRED WTI spot price, series DCOILWTICO." });
  } else if (oilYahoo) {
    macro.oil = oilYahoo;
    sources.push({ name: "Oil", detail: "WTI futures (CL), because the FRED spot series did not answer." });
    warnings.push("FRED did not answer, so oil uses WTI futures instead of the spot price.");
  } else {
    warnings.push("Oil prices did not download.");
  }

  if (cpiFred) {
    macro.cpi = cpiFred;
    sources.push({ name: "Inflation", detail: "FRED CPI, series CPIAUCSL." });
  } else if (pricesCpi) {
    macro.cpi = pricesCpi;
    sources.push({
      name: "Inflation",
      detail: "BLS CPI-U, all items, not seasonally adjusted (CUUR0000SA0). The surprise is this month's change minus the average of the prior 12 months, and the factor uses the month the number was released.",
    });
  } else {
    warnings.push("Inflation history did not download.");
  }

  if (fedFred) {
    macro.fed = fedFred;
    sources.push({ name: "Fed funds", detail: "FRED effective federal funds rate, series DFF." });
  } else if (funds) {
    macro.fed = funds;
    sources.push({ name: "Fed funds", detail: "New York Fed effective federal funds rate." });
  } else {
    warnings.push("The fed funds rate did not download.");
  }

  if (y10Fred && y2Fred) {
    macro.y10 = y10Fred;
    macro.y2 = y2Fred;
    sources.push({ name: "Yields", detail: "FRED 10-year and 2-year Treasury yields, series DGS10 and DGS2." });
  } else if (yields.y10.length && yields.y2.length) {
    macro.y10 = yields.y10;
    macro.y2 = yields.y2;
    sources.push({ name: "Yields", detail: "US Treasury daily par yield curve, 10-year and 2-year." });
  } else {
    warnings.push("Treasury yields did not download.");
  }

  if (dollarFred) {
    macro.dollar = dollarFred;
    sources.push({ name: "Dollar", detail: "FRED broad dollar index, series DTWEXBGS." });
  } else if (dollarYahoo) {
    macro.dollar = dollarYahoo;
    sources.push({ name: "Dollar", detail: "ICE US dollar index, because the FRED broad dollar did not answer." });
    warnings.push("FRED did not answer, so the dollar is the ICE index instead of the broad Fed index.");
  } else {
    warnings.push("The dollar index did not download.");
  }

  if (creditFred) {
    macro.credit = creditFred;
    sources.push({ name: "Credit spreads", detail: "FRED ICE BofA US corporate option-adjusted spread, series BAMLC0A0CM, from the public fredgraph file." });
  }
  if (hyFred) {
    macro.hy = hyFred;
    sources.push({ name: "High-yield spreads", detail: "FRED ICE BofA US high yield option-adjusted spread, series BAMLH0A0HYM2, from the public fredgraph file." });
  }
  if (!creditFred && !hyFred) {
    const [hyg, ief] = await Promise.all([yahooCloses("HYG", 2007), yahooCloses("IEF", 2002)]);
    if (hyg && ief) {
      const iefMap = new Map(ief.map((point) => [point.date, point.value]));
      const ratio = hyg
        .filter((point) => iefMap.get(point.date) && point.value > 0)
        .map((point) => ({ date: point.date, value: (iefMap.get(point.date) as number) / point.value }));
      if (ratio.length >= 24) {
        macro.hy = ratio;
        sources.push({
          name: "Credit spreads",
          detail: "Proxy: IEF divided by HYG, because the FRED high-yield and investment-grade files did not answer. This is not an option-adjusted spread.",
        });
        warnings.push("Credit spreads use an IEF/HYG proxy. It is not the ICE BofA spread.");
      }
    }
    if (!macro.hy?.length && !macro.credit.length) {
      warnings.push("Credit spreads did not download. The free FRED files and the bond-ETF proxy did not answer.");
    }
  }

  if (vixFred) {
    macro.vix = vixFred;
    sources.push({ name: "VIX", detail: "FRED VIX close, series VIXCLS." });
  } else if (vixCsv.length) {
    macro.vix = vixCsv;
    sources.push({ name: "VIX", detail: "CBOE VIX daily close." });
  } else {
    warnings.push("The VIX did not download.");
  }

  if (risk) {
    macro.gpr = risk;
    sources.push({ name: "Geopolitical risk", detail: "Caldara–Iacoviello geopolitical risk index, monthly." });
  } else {
    warnings.push("The geopolitical risk index did not download.");
  }

  const vix3m = await yahooCloses("^VIX3M", 2006);
  if (vix3m) {
    macro.vix3m = vix3m;
    sources.push({ name: "3-month VIX", detail: "Yahoo Finance ^VIX3M. Used for the volatility term structure." });
  } else {
    warnings.push("The 3-month VIX did not download, so backwardation cannot be checked.");
  }

  if (!oilFred && !cpiFred && !fedFred && !y10Fred && !dollarFred && !creditFred && !vixFred) {
    warnings.unshift("FRED did not answer from this network, so the macro series use the free source behind each FRED series where one exists.");
  }

  sources.push({
    name: "Prices",
    detail: "Nasdaq daily closes for SPY, QQQ, IWM, the 11 sector ETFs, and the stocks in the latest themes. Theme baskets are an equal weight of those stocks.",
  });
  return { macro, sources, warnings };
}
