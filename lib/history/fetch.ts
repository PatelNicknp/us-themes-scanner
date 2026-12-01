import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { getBuffer, getJson, getText, mapPool } from "../http";
import { cpiSurprises } from "../risk/math";
import { parseGprWorkbook } from "../risk/gpr";
import { fetchLongCloses } from "../risk/prices";
import type { Point } from "../risk/types";
import { dataDir } from "../storage";
import { buildThemes } from "../themes";
import { defaultSettings, enabledScans } from "../settings";
import type { Run } from "../types";
import { electionYears } from "./classify";
import { classifyFed, type FedCall } from "./classify";
import { readBiffWorkbook, readXlsxRows } from "./sheets";
import type { CatalogEvent, Coverage } from "./types";
import type { FedMeeting, HistoryInput } from "./report";
import eventsFile from "../../data/history/events.json";

const CACHE = path.join(dataDir, "cache");
const SHILLER = "http://www.econ.yale.edu/~shiller/data/ie_data.xls";
const EIA = "https://www.eia.gov/dnav/pet/hist_xls/RWTCm.xls";
const JST = "https://www.macrohistory.net/app/download/9834512569/JSTdatasetR6.xlsx?t=1763503850";
const GPR = "https://www.matteoiacoviello.com/gpr_files/data_gpr_export.xls";
const NBER = "https://data.nber.org/data/cycles/business_cycle_dates.json";
const FED_CAL = "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm";
const FED_YEAR = "https://www.federalreserve.gov/monetarypolicy/fomchistorical";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

async function cachedShiller(): Promise<{ price: Point[]; cpi: Point[]; rate: Point[] }> {
  const file = path.join(CACHE, "hist-shiller.json");
  try {
    const saved = JSON.parse(await readFile(file, "utf8")) as {
      fetchedAt?: string;
      price?: Point[];
      cpi?: Point[];
      rate?: Point[];
    };
    if (saved.fetchedAt && saved.price?.length && Date.now() - Date.parse(saved.fetchedAt) < 7 * 24 * 3600_000) {
      return { price: saved.price, cpi: saved.cpi ?? [], rate: saved.rate ?? [] };
    }
  } catch {
    // Download below.
  }
  const parsed = parseShiller(await getBuffer(SHILLER, 2, 40_000));
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, JSON.stringify({ fetchedAt: new Date().toISOString(), ...parsed }));
  return parsed;
}

async function cachedPoints(name: string, hours: number, load: () => Promise<Point[]>): Promise<Point[]> {
  const file = path.join(CACHE, `hist-${name}.json`);
  try {
    const saved = JSON.parse(await readFile(file, "utf8")) as { fetchedAt?: string; points?: Point[] };
    if (saved.fetchedAt && Array.isArray(saved.points) && Date.now() - Date.parse(saved.fetchedAt) < hours * 3600_000) {
      return saved.points;
    }
  } catch {
    // Download when the cache is missing or stale.
  }
  const points = await load();
  if (points.length) {
    await mkdir(CACHE, { recursive: true });
    await writeFile(file, JSON.stringify({ fetchedAt: new Date().toISOString(), points }));
  }
  return points;
}

async function yahooDaily(symbol: string, fromYear: number): Promise<Point[]> {
  const endYear = new Date().getUTCFullYear() + 1;
  const points: Point[] = [];
  for (let year = fromYear; year < endYear; year += 5) {
    const period1 = Math.floor(Date.UTC(year, 0, 1) / 1000);
    const period2 = Math.floor(Date.UTC(Math.min(year + 5, endYear), 0, 1) / 1000);
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${period1}&period2=${period2}&interval=1d&includePrePost=false`;
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0", Accept: "*/*" },
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        chart?: { result?: Array<{ timestamp?: number[]; indicators?: { quote?: Array<{ close?: Array<number | null> }> } }> };
      };
      const result = json.chart?.result?.[0];
      const times = result?.timestamp ?? [];
      const closes = result?.indicators?.quote?.[0]?.close ?? [];
      for (let i = 0; i < times.length; i++) {
        const value = closes[i];
        if (typeof value !== "number" || !(value > 0)) continue;
        points.push({ date: new Date(times[i] * 1000).toISOString().slice(0, 10), value });
      }
    } catch {
      continue;
    }
  }
  const map = new Map<string, Point>();
  for (const point of points) map.set(point.date, point);
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function shillerDate(raw: number): string | null {
  if (raw < 1800 || raw > 2100) return null;
  const year = Math.floor(raw + 1e-8);
  const hundredths = Math.round((raw - year) * 100);
  const month = hundredths >= 1 && hundredths <= 12 ? hundredths : Math.round((raw - year) * 12);
  if (month < 1 || month > 12) return null;
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

function rowsOf(sheet: Map<string, number>): Map<number, Map<number, number>> {
  const rows = new Map<number, Map<number, number>>();
  for (const [key, value] of sheet) {
    const [rowText, colText] = key.split(":");
    const row = Number(rowText);
    const col = Number(colText);
    const line = rows.get(row) ?? new Map();
    line.set(col, value);
    rows.set(row, line);
  }
  return rows;
}

export function parseShiller(buf: Buffer): { price: Point[]; cpi: Point[]; rate: Point[]; earnings: Point[] } {
  const sheets = readBiffWorkbook(buf);
  let best: Map<string, number> | null = null;
  let bestCount = 0;
  for (const sheet of sheets) {
    let count = 0;
    for (const [key, value] of sheet) {
      if (key.endsWith(":5") && value > 1800 && value < 2100) count += 1;
    }
    if (count > bestCount) {
      best = sheet;
      bestCount = count;
    }
  }
  const price: Point[] = [];
  const cpi: Point[] = [];
  const rate: Point[] = [];
  const earnings: Point[] = [];
  if (!best) return { price, cpi, rate, earnings };
  for (const line of rowsOf(best).values()) {
    const date = shillerDate(line.get(0) ?? line.get(5) ?? 0);
    const level = line.get(1);
    if (!date || level == null || !(level > 0)) continue;
    price.push({ date, value: level });
    const prices = line.get(4);
    const longRate = line.get(6);
    const earn = line.get(3);
    if (prices != null && prices > 0) cpi.push({ date, value: prices });
    if (longRate != null && longRate > 0) rate.push({ date, value: longRate });
    if (earn != null && earn > 0) earnings.push({ date, value: earn });
  }
  const sort = (rows: Point[]) => rows.sort((a, b) => a.date.localeCompare(b.date));
  return { price: sort(price), cpi: sort(cpi), rate: sort(rate), earnings: sort(earnings) };
}

export function parseEiaMonthly(buf: Buffer): Point[] {
  const sheets = readBiffWorkbook(buf);
  const points: Point[] = [];
  for (const sheet of sheets) {
    for (const line of rowsOf(sheet).values()) {
      const serial = line.get(0);
      const value = line.get(1);
      if (serial == null || value == null || serial < 20_000 || !(value > 0)) continue;
      const utc = Date.UTC(1899, 11, 30) + Math.round(serial) * 86_400_000;
      points.push({ date: new Date(utc).toISOString().slice(0, 10), value });
    }
  }
  const map = new Map<string, Point>();
  for (const point of points) map.set(point.date, point);
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function parseJstEquity(rows: (string | number | null)[][]): { id: string; name: string; points: Point[] }[] {
  const header = rows[0]?.map((cell) => (typeof cell === "string" ? cell : "")) ?? [];
  const col = (name: string) => header.indexOf(name);
  const yearCol = col("year");
  const isoCol = col("iso");
  const eqCol = col("eq_capgain");
  if (yearCol < 0 || isoCol < 0 || eqCol < 0) return [];
  const wanted: Record<string, string> = {
    USA: "US equity (JST)",
    GBR: "UK equity (JST)",
    FRA: "France equity (JST)",
    DEU: "Germany equity (JST)",
    JPN: "Japan equity (JST)",
  };
  const buckets = new Map<string, Point[]>();
  const sample: number[] = [];
  for (const row of rows.slice(1)) {
    const iso = row[isoCol];
    const year = row[yearCol];
    const gain = row[eqCol];
    if (typeof iso !== "string" || !wanted[iso]) continue;
    if (typeof year !== "number" || typeof gain !== "number" || !Number.isFinite(gain)) continue;
    sample.push(Math.abs(gain));
    const list = buckets.get(iso) ?? [];
    list.push({ date: `${year}-12-31`, value: gain });
    buckets.set(iso, list);
  }
  sample.sort((a, b) => a - b);
  const scale = sample.length && (sample[Math.floor(sample.length / 2)] ?? 0) > 2 ? 0.01 : 1;
  return Object.entries(wanted).map(([iso, name]) => ({
    id: `jst-${iso.toLowerCase()}`,
    name,
    points: (buckets.get(iso) ?? [])
      .map((point) => ({ ...point, value: point.value * scale }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  }));
}

function coverageOf(id: string, name: string, source: string, points: Point[], frequency: string, note: string): Coverage {
  return {
    id,
    name,
    source,
    start: points[0]?.date ?? null,
    end: points.at(-1)?.date ?? null,
    frequency,
    note,
  };
}

async function loadJson<T>(url: string): Promise<T | null> {
  try {
    return (await getJson(url, 2)) as T;
  } catch {
    return null;
  }
}

function parseFomcHtml(html: string, yearHint?: number): string[] {
  const dates = new Set<string>();
  for (const match of html.matchAll(/monetary(20\d{6})a\.htm/g)) {
    const raw = match[1];
    dates.add(`${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`);
  }
  const re = new RegExp(`(${MONTHS.join("|")})\\s+(\\d{1,2})(?:\\s*-\\s*(\\d{1,2}))?\\s+Meeting\\s*-\\s*(\\d{4})`, "g");
  for (const match of html.matchAll(re)) {
    addMeeting(dates, Number(match[4] || yearHint), match[1], match[3] || match[2]);
  }
  const sections = html.split(/(\d{4}) FOMC Meetings/);
  for (let i = 1; i < sections.length; i += 2) {
    const year = Number(sections[i]);
    const body = sections[i + 1] ?? "";
    const blocks = body.matchAll(
      new RegExp(`<strong>(${MONTHS.join("|")})</strong>[\\s\\S]{0,400}?fomc-meeting__date[\\s\\S]{0,120}?>([^<]+)<`, "g"),
    );
    for (const match of blocks) addMeeting(dates, year, match[1], match[2]);
  }
  return [...dates];
}

function addMeeting(dates: Set<string>, year: number, monthName: string, dayText: string) {
  const month = MONTHS.indexOf(monthName) + 1;
  const day = Number(dayText.replace("*", "").split("-").pop()?.trim());
  if (!year || !month || !day) return;
  dates.add(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
}

async function loadFomcDates(): Promise<string[]> {
  return cachedPoints("fomc-dates", 24, async () => {
    const dates = new Set<string>();
    try {
      const html = await getText(FED_CAL, 2, 25_000);
      for (const date of parseFomcHtml(html)) dates.add(date);
    } catch {
      // The year pages may still have the history.
    }
    const years: number[] = [];
    for (let year = 1994; year <= new Date().getUTCFullYear(); year++) years.push(year);
    const pages = await mapPool(years, 4, async (year) => {
      try {
        return await getText(`${FED_YEAR}${year}.htm`, 1, 20_000);
      } catch {
        return "";
      }
    });
    for (const html of pages) {
      for (const date of parseFomcHtml(html)) dates.add(date);
    }
    return [...dates].sort().map((date) => ({ date, value: 1 }));
  }).then((points) => points.map((point) => point.date));
}

async function loadNber(): Promise<{ start: string; end: string }[]> {
  const json = await loadJson<{ peak?: string; trough?: string }[]>(NBER);
  if (!json) return [];
  return json
    .filter((row) => row.peak && row.trough)
    .map((row) => ({ start: String(row.peak).slice(0, 10), end: String(row.trough).slice(0, 10) }));
}

async function loadBlsCpi(): Promise<Point[]> {
  const end = new Date().getUTCFullYear();
  const points: Point[] = [];
  for (let year = 1990; year <= end; year += 10) {
    try {
      const res = await fetch("https://api.bls.gov/publicAPI/v2/timeseries/data/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seriesid: ["CUUR0000SA0"],
          startyear: String(year),
          endyear: String(Math.min(year + 9, end)),
        }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        Results?: { series?: Array<{ data?: Array<{ year: string; period: string; value: string }> }> };
      };
      for (const row of json.Results?.series?.[0]?.data ?? []) {
        if (!/^M(0[1-9]|1[0-2])$/.test(row.period)) continue;
        const value = Number(row.value);
        if (!Number.isFinite(value)) continue;
        points.push({ date: `${row.year}-${row.period.slice(1)}-01`, value });
      }
    } catch {
      continue;
    }
  }
  const map = new Map<string, Point>();
  for (const point of points) map.set(point.date, point);
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

async function loadYields(): Promise<{ y2: Point[]; y10: Point[] }> {
  const end = new Date().getUTCFullYear();
  const years = Array.from({ length: end - 1990 + 1 }, (_, i) => 1990 + i);
  const batches = await mapPool(years, 6, async (year) => {
    try {
      const text = await getText(
        `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page&_format=csv`,
        1,
        20_000,
      );
      return text;
    } catch {
      return "";
    }
  });
  const y2: Point[] = [];
  const y10: Point[] = [];
  for (const text of batches) {
    const lines = text.split(/\r?\n/).filter(Boolean);
    const headerAt = lines.findIndex((line) => /10\s*yr/i.test(line));
    if (headerAt < 0) continue;
    const header = lines[headerAt].split(",").map((cell) => cell.replace(/"/g, "").trim());
    const c2 = header.findIndex((cell) => /2\s*yr/i.test(cell));
    const c10 = header.findIndex((cell) => /10\s*yr/i.test(cell));
    for (const line of lines.slice(headerAt + 1)) {
      const cells = line.split(",").map((cell) => cell.replace(/"/g, "").trim());
      const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(cells[0] ?? "");
      if (!match) continue;
      const date = `${match[3]}-${match[1].padStart(2, "0")}-${match[2].padStart(2, "0")}`;
      const a = Number(cells[c2]);
      const b = Number(cells[c10]);
      if (c2 >= 0 && Number.isFinite(a)) y2.push({ date, value: a });
      if (c10 >= 0 && Number.isFinite(b)) y10.push({ date, value: b });
    }
  }
  const dedupe = (rows: Point[]) => {
    const map = new Map<string, Point>();
    for (const row of rows) map.set(row.date, row);
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  };
  return { y2: dedupe(y2), y10: dedupe(y10) };
}

async function loadEffr(): Promise<Point[]> {
  const end = new Date().toISOString().slice(0, 10);
  const json = await loadJson<unknown>(
    `https://markets.newyorkfed.org/api/rates/unsecured/effr/search.json?startDate=2000-01-01&endDate=${end}`,
  );
  const points: Point[] = [];
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (typeof obj.effectiveDate === "string" && (typeof obj.percentRate === "number" || typeof obj.percentRate === "string")) {
      const value = Number(obj.percentRate);
      if (Number.isFinite(value)) points.push({ date: obj.effectiveDate.slice(0, 10), value });
    }
    for (const value of Object.values(obj)) if (value && typeof value === "object") visit(value);
  };
  visit(json);
  const map = new Map<string, Point>();
  for (const point of points) map.set(point.date, point);
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function near(points: Point[], date: string, direction: "before" | "after"): number | null {
  const [year, month, day] = date.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day);
  let best: Point | null = null;
  for (const point of points) {
    const [y, m, d] = point.date.split("-").map(Number);
    const time = Date.UTC(y, m - 1, d);
    const gap = (time - target) / 86_400_000;
    if (direction === "before" && gap < 0 && gap >= -6) best = point;
    if (direction === "after" && gap >= 0 && gap <= 6) best = point;
  }
  return best?.value ?? null;
}

function meetingsFrom(dates: string[], effr: Point[], y2: Point[]): FedMeeting[] {
  const out: FedMeeting[] = [];
  for (const date of dates) {
    const before = near(effr, date, "before");
    const after = near(effr, date, "after");
    if (before == null || after == null) continue;
    const twoBefore = near(y2, date, "before");
    const twoOn = near(y2, date, "after");
    const twoYear = twoBefore != null && twoOn != null ? twoOn - twoBefore : null;
    const call: FedCall = classifyFed(before, after, twoYear);
    out.push({ date, call });
  }
  return out;
}

const YAHOO: { id: string; name: string; symbol: string; from: number; note: string }[] = [
  { id: "dow", name: "Dow", symbol: "^DJI", from: 1992, note: "Yahoo daily Dow. No free daily file from 1896 answered." },
  { id: "ftse", name: "FTSE", symbol: "^FTSE", from: 1984, note: "Yahoo daily FTSE." },
  { id: "nikkei", name: "Nikkei", symbol: "^N225", from: 1980, note: "Yahoo daily Nikkei." },
  { id: "dax", name: "DAX", symbol: "^GDAXI", from: 1987, note: "Yahoo daily DAX." },
  { id: "cac", name: "CAC", symbol: "^FCHI", from: 1990, note: "Yahoo daily CAC." },
  { id: "hsi", name: "Hang Seng", symbol: "^HSI", from: 1986, note: "Yahoo daily Hang Seng." },
  { id: "shanghai", name: "Shanghai", symbol: "000001.SS", from: 1997, note: "Yahoo daily Shanghai composite." },
  { id: "sensex", name: "Sensex", symbol: "^BSESN", from: 1997, note: "Yahoo daily Sensex." },
  { id: "nifty", name: "Nifty", symbol: "^NSEI", from: 2007, note: "Yahoo daily Nifty." },
  { id: "gold", name: "Gold", symbol: "GC=F", from: 2000, note: "Yahoo gold futures. Not a spot series back to the 19th century." },
  { id: "dollar", name: "Dollar", symbol: "DX-Y.NYB", from: 1971, note: "ICE US dollar index." },
  { id: "qqq", name: "Nasdaq 100", symbol: "QQQ", from: 1999, note: "Yahoo daily QQQ." },
  { id: "iwm", name: "Small caps", symbol: "IWM", from: 2000, note: "Yahoo daily IWM." },
  { id: "efa", name: "EAFE", symbol: "EFA", from: 2001, note: "iShares EAFE, a free stand-in for MSCI EAFE." },
  { id: "eem", name: "Emerging markets", symbol: "EEM", from: 2003, note: "iShares emerging markets, a free stand-in for MSCI EM." },
  { id: "acwi", name: "World stocks", symbol: "ACWI", from: 2008, note: "iShares ACWI, a free stand-in for MSCI World. The index itself is not a free long file." },
];

const SECTORS: { symbol: string; name: string; from: number }[] = [
  { symbol: "XLK", name: "Technology", from: 1998 },
  { symbol: "XLF", name: "Financials", from: 1998 },
  { symbol: "XLV", name: "Health care", from: 1998 },
  { symbol: "XLY", name: "Consumer discretionary", from: 1998 },
  { symbol: "XLP", name: "Consumer staples", from: 1998 },
  { symbol: "XLE", name: "Energy", from: 1998 },
  { symbol: "XLI", name: "Industrials", from: 1998 },
  { symbol: "XLB", name: "Materials", from: 1998 },
  { symbol: "XLRE", name: "Real estate", from: 2015 },
  { symbol: "XLU", name: "Utilities", from: 1998 },
  { symbol: "XLC", name: "Communication services", from: 2018 },
];

export async function loadHistoryInput(run: Run | null, now = new Date()): Promise<HistoryInput> {
  const gaps: string[] = [];
  const coverage: Coverage[] = [];
  let shiller: Point[] = [];
  let shillerCpi: Point[] = [];
  let shillerRate: Point[] = [];
  try {
    const parsed = await cachedShiller();
    shiller = parsed.price;
    shillerCpi = parsed.cpi;
    shillerRate = parsed.rate;
  } catch {
    gaps.push("Shiller's workbook did not download on this pass. A cached copy is used if one exists.");
  }
  coverage.push(
    coverageOf("shiller", "US stock prices, monthly", "Robert Shiller, US stock data since 1871", shiller, "Monthly", "Price, dividends, earnings, CPI, and the long interest rate."),
  );
  if (shiller.length) {
    coverage.push(coverageOf("shiller-cpi", "US CPI in the Shiller file", "Robert Shiller", shillerCpi, "Monthly", "The long rate in the same file is the 10-year yield, not the fed funds rate."));
    coverage.push(coverageOf("shiller-rate", "Long interest rate", "Robert Shiller, GS10", shillerRate, "Monthly", "Monthly long rate from 1871. Daily Treasury yields take over in 1990."));
  }

  const spx = await cachedPoints("spx", 16, () => yahooDaily("^GSPC", 1927));
  coverage.push(coverageOf("spx", "S&P 500", "Yahoo Finance daily ^GSPC", spx, "Daily", "Daily closes from the first Yahoo session, December 1927."));
  if (!spx.length) gaps.push("Daily S&P prices did not download.");

  const yahooAssets = await mapPool(YAHOO, 3, async (item) => {
    const points = await cachedPoints(item.id, 16, () => yahooDaily(item.symbol, item.from));
    return { ...item, points };
  });
  for (const item of yahooAssets) {
    coverage.push(coverageOf(item.id, item.name, `Yahoo Finance ${item.symbol}`, item.points, "Daily", item.note));
    if (!item.points.length) gaps.push(`${item.name} daily prices did not download.`);
  }

  const sectorAssets = await mapPool(SECTORS, 3, async (item) => {
    const points = (await fetchLongCloses(item.symbol, "etf", item.from)) ?? [];
    return { id: item.symbol.toLowerCase(), name: item.name, points, mode: "return" as const };
  });
  for (const item of sectorAssets) {
    coverage.push(coverageOf(item.id, item.name, "Nasdaq daily sector ETF", item.points, "Daily", "Sector ETF. Real estate starts in 2015 and communication services in 2018."));
  }

  const themes = run ? buildThemes(run.stocks, run.priorMembers, enabledScans(defaultSettings)) : [];
  const themeAssets: HistoryInput["assets"] = [];
  for (const theme of themes) {
    const series = (
      await mapPool(theme.stocks, 3, async (stock) => (await fetchLongCloses(stock.symbol, "stocks", 2004)) ?? [])
    ).filter((points) => points.length > 40);
    if (series.length < 2) continue;
    const dates = [...new Set(series.flat().map((point) => point.date))].sort();
    const maps = series.map((points) => new Map(points.map((point) => [point.date, point.value])));
    const last = new Map<number, number>();
    let level = 100;
    const points: Point[] = [];
    for (const date of dates) {
      const rets: number[] = [];
      maps.forEach((map, index) => {
        const value = map.get(date);
        const prev = last.get(index);
        if (value != null && prev != null && prev > 0) rets.push(value / prev - 1);
        if (value != null) last.set(index, value);
      });
      if (rets.length < Math.ceil(series.length / 2)) continue;
      level *= 1 + rets.reduce((sum, value) => sum + value, 0) / rets.length;
      points.push({ date, value: level });
    }
    themeAssets.push({ id: `theme-${theme.id}`, name: `${theme.name} (today's basket)`, points, mode: "return" });
    coverage.push(
      coverageOf(
        `theme-${theme.id}`,
        `${theme.name}, today's members`,
        "Nasdaq daily prices",
        points,
        "Daily",
        "Equal weight of the stocks in the latest scan. It is not what the theme was in the past.",
      ),
    );
  }

  const eia = await cachedPoints("eia-oil", 24, async () => parseEiaMonthly(await getBuffer(EIA, 2, 30_000))).catch(() => []);
  const oilDaily = await cachedPoints("oil-daily", 16, () => yahooDaily("CL=F", 2000));
  coverage.push(coverageOf("eia", "WTI spot, monthly", "EIA Cushing WTI", eia, "Monthly", "Monthly spot from the mid-1980s. Annual prices back to the 1860s were not on a free page that answered."));
  coverage.push(coverageOf("oil-daily", "WTI futures", "Yahoo CL=F", oilDaily, "Daily", "Used for days oil moved 5% or more."));
  if (!eia.length) gaps.push("EIA monthly oil prices did not download.");
  gaps.push("BP and Energy Institute annual oil prices back to the 1860s did not download (the site refused the request).");
  gaps.push("A free daily Dow history from 1896 was not found. The Dow series here starts when Yahoo's daily file starts.");
  gaps.push("MSCI World, EAFE, and emerging markets are the ETF stand-ins, not the official indexes. Country equities before that are the Jorda-Schularick-Taylor annual series.");
  gaps.push("Fed funds futures are not in the free data. A Fed surprise is the 2-year yield's move that day.");
  gaps.push("BLS blocks its release calendar from here, so CPI, PPI, and jobs are not tagged on the release day. CPI is shown as the month of the index.");
  gaps.push("PCE, GDP, retail sales, ISM, jobless claims, Treasury auctions, and OPEC meetings had no free calendar that was easy to read. Those are left out.");
  gaps.push("Mega-cap earnings dates and beat-or-miss versus forecasts are not in the free data that answered.");
  gaps.push("October 2025 CPI is missing from the BLS file. The Civil War ended before the Shiller stock series starts, so it has no market reaction here.");

  let jst: { id: string; name: string; points: Point[] }[] = [];
  try {
    const rows = await cachedPoints("jst-marker", 24 * 14, async () => [{ date: "1970-01-01", value: 1 }]);
    void rows;
    const parsed = parseJstEquity(readXlsxRows(await getBuffer(JST, 2, 40_000)));
    jst = parsed;
  } catch {
    gaps.push("The Jorda-Schularick-Taylor macrohistory file did not download.");
  }
  for (const row of jst) {
    coverage.push(coverageOf(row.id, row.name, "Jorda, Schularick, and Taylor Macrohistory Database", row.points, "Annual", "Equity capital gain, annual, from 1870. This is not a daily index."));
  }

  let gpr: Point[] = [];
  try {
    gpr = await cachedPoints("gpr", 24, async () => parseGprWorkbook(await getBuffer(GPR, 2, 40_000)));
  } catch {
    gaps.push("The geopolitical risk workbook did not download.");
  }
  coverage.push(coverageOf("gpr", "Geopolitical risk", "Caldara and Iacoviello GPR", gpr, "Monthly", "Monthly index. Daily GPR is not in the public file."));

  const nber = await loadNber();
  if (!nber.length) gaps.push("NBER recession dates did not download.");
  else coverage.push({ id: "nber", name: "US recessions", source: "NBER business cycle dates", start: nber[0].start, end: nber.at(-1)?.end ?? null, frequency: "Monthly peaks and troughs", note: "Official peak-to-trough dates. They are not stock-market peaks." });

  const fomcDates = await loadFomcDates();
  const effr = await loadEffr();
  const yields = await loadYields();
  coverage.push(coverageOf("effr", "Effective fed funds", "New York Fed", effr, "Daily", "Used to label hikes, cuts, and holds from 2000."));
  coverage.push(coverageOf("y10", "10-year yield", "US Treasury daily yield curve", yields.y10, "Daily", "Daily par yield."));
  coverage.push(coverageOf("y2", "2-year yield", "US Treasury daily yield curve", yields.y2, "Daily", "The day's change is the stand-in for a Fed surprise."));
  const meetings = meetingsFrom(fomcDates, effr, yields.y2);
  if (!meetings.length) gaps.push("FOMC meetings could not be matched to the fed funds rate.");

  const bls = await loadBlsCpi();
  const cpi = shillerCpi.length ? mergeCpi(shillerCpi, bls) : bls;
  coverage.push(coverageOf("cpi", "CPI", "Shiller through the file's end, then BLS CPI-U", cpi, "Monthly", "Surprise is this month's change minus the prior 12-month average pace."));

  const assets: HistoryInput["assets"] = [
    ...yahooAssets.filter((item) => item.id !== "qqq" && item.id !== "iwm").map((item) => ({ id: item.id, name: item.name, points: item.points, mode: "return" as const })),
    ...yahooAssets.filter((item) => item.id === "qqq" || item.id === "iwm").map((item) => ({ id: item.id, name: item.name, points: item.points, mode: "return" as const })),
    ...sectorAssets,
    ...themeAssets,
    ...jst.map((item) => ({ id: item.id, name: item.name, points: annualToIndex(item.points), mode: "return" as const })),
    { id: "y10", name: "10-year yield, percentage points", points: yields.y10, mode: "change" },
    { id: "y2", name: "2-year yield, percentage points", points: yields.y2, mode: "change" },
  ];

  const lastSpxYear = Number((spx.at(-1)?.date ?? "2024").slice(0, 4));
  const upcoming = fomcDates
    .filter((date) => date >= now.toISOString().slice(0, 10))
    .map((date) => ({ date, name: "Fed decision", source: "Federal Reserve FOMC calendar" }));

  return {
    builtAt: now.toISOString(),
    today: now.toISOString().slice(0, 10),
    shiller,
    spx,
    assets,
    catalog: eventsFile.events as CatalogEvent[],
    meetings,
    oil: oilDaily.length ? oilDaily : eia,
    cpiSurprises: cpiSurprises(cpi).map((row) => ({ month: row.month, surprise: row.surprise })),
    gpr,
    elections: electionYears(1928, lastSpxYear),
    upcoming,
    coverage: coverage.filter((row) => row.start),
    gaps,
    recessions: nber,
  };
}

function mergeCpi(shiller: Point[], bls: Point[]): Point[] {
  const end = shiller.at(-1)?.date ?? "";
  const map = new Map<string, Point>();
  for (const point of shiller) map.set(point.date.slice(0, 7), point);
  for (const point of bls) {
    if (point.date > end) map.set(point.date.slice(0, 7), point);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function annualToIndex(returns: Point[]): Point[] {
  let level = 100;
  return returns.map((point) => {
    level *= 1 + point.value;
    return { date: point.date, value: level };
  });
}
