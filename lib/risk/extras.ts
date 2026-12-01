import { readFile, writeFile } from "fs/promises";
import path from "path";
import { getJson, getText } from "../http";
import { dataDir } from "../storage";
import type { HealthLabel } from "../types";
import { addDays, inWindow, parseBeaRows, parseReleaseRows, thursdayClaims, type CalendarEvent } from "./calendar";
import { plainDay } from "./desk";
import { oddsFromFutures, oddsFromTwoYear, type FedOdds } from "./fed-odds";
import type { MacroSeries, Point, RiskReport } from "./types";
import { buildReadings } from "./track";
import { sizeFor } from "./sizing";

const BLS_CPI = "https://www.bls.gov/schedule/news_release/cpi.htm";
const BLS_JOBS = "https://www.bls.gov/schedule/news_release/empsit.htm";
const BEA = "https://www.bea.gov/news/schedule";

export async function loadFedOdds(midpoint: number | null, twoYear: number | null, meetingIso: string | null): Promise<FedOdds | null> {
  const meeting = meetingIso ? plainDay(meetingIso) : "the next meeting";
  try {
    const res = await fetch("https://query1.finance.yahoo.com/v8/finance/chart/ZQ%3DF?range=5d&interval=1d", {
      headers: { "User-Agent": "Mozilla/5.0", Accept: "*/*" },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as { chart?: { result?: { meta?: { regularMarketPrice?: number } }[] } };
    const price = json.chart?.result?.[0]?.meta?.regularMarketPrice;
    if (price && midpoint) {
      const odds = oddsFromFutures(price, midpoint, meeting);
      if (odds) return odds;
    }
  } catch {
    // The 2-year yield is the labeled stand-in.
  }
  if (twoYear && midpoint) return oddsFromTwoYear(twoYear, midpoint, meeting);
  return null;
}

async function page(url: string): Promise<string | null> {
  try {
    return await getText(url, 1, 20_000);
  } catch {
    return null;
  }
}

export async function loadCalendar(start: string, symbols: string[]): Promise<{ events: CalendarEvent[]; gaps: string[] }> {
  const end = addDays(start, 14);
  const gaps: string[] = [];
  const events: CalendarEvent[] = [];
  const [cpi, jobs, bea] = await Promise.all([page(BLS_CPI), page(BLS_JOBS), page(BEA)]);
  let cpiRows = parseReleaseRows(cpi ?? "");
  let jobsRows = parseReleaseRows(jobs ?? "");
  if (!cpiRows.length || !jobsRows.length) {
    try {
      const saved = JSON.parse(await readFile(path.join(dataDir, "calendars", "bls-2026.json"), "utf8")) as {
        cpi?: { period: string; date: string }[];
        jobs?: { period: string; date: string }[];
      };
      if (!cpiRows.length) cpiRows = saved.cpi ?? [];
      if (!jobsRows.length) jobsRows = saved.jobs ?? [];
      gaps.push("The live BLS pages did not answer, so jobs and CPI use the saved 2026 BLS schedule.");
    } catch {
      if (!cpi) gaps.push("The BLS CPI calendar did not download.");
      if (!jobs) gaps.push("The BLS jobs calendar did not download.");
    }
  }
  if (!bea) gaps.push("The BEA release schedule did not download.");
  for (const row of cpiRows) {
    if (!inWindow(row.date, start, end)) continue;
    events.push({ date: row.date, name: `CPI, ${row.period}`, kind: "cpi", source: "BLS CPI release schedule", typical: null });
  }
  for (const row of jobsRows) {
    if (!inWindow(row.date, start, end)) continue;
    events.push({ date: row.date, name: `Jobs report, ${row.period}`, kind: "jobs", source: "BLS employment situation schedule", typical: null });
  }
  for (const row of parseBeaRows(bea ?? "")) {
    if (!inWindow(row.date, start, end)) continue;
    if (!/pce|personal consumption|\bgdp\b|gross domestic/i.test(row.name)) continue;
    const kind = /pce|consumption/i.test(row.name) ? "pce" : "gdp";
    events.push({ date: row.date, name: row.name, kind, source: "BEA release schedule", typical: null });
  }
  events.push(...thursdayClaims(start, end));
  gaps.push("ISM and OPEC calendars did not answer, so those meetings are left off.");
  const wanted = new Set(symbols.map((symbol) => symbol.toUpperCase()));
  let earningsOk = false;
  for (let day = start; day <= end; day = addDays(day, 1)) {
    try {
      const json = (await getJson(`https://api.nasdaq.com/api/calendar/earnings?date=${day}`)) as {
        data?: { rows?: { symbol?: string }[] };
      };
      earningsOk = true;
      for (const row of json.data?.rows ?? []) {
        const symbol = (row.symbol || "").toUpperCase();
        if (!wanted.has(symbol)) continue;
        events.push({ date: day, name: `${symbol} earnings`, kind: "earnings", source: "Nasdaq earnings calendar", typical: null });
      }
    } catch {
      // Recorded once if every day fails.
    }
  }
  if (!earningsOk) gaps.push("The Nasdaq earnings calendar did not download.");
  events.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  return { events, gaps };
}

export function fillTrack(
  report: RiskReport,
  macro: MacroSeries,
  spy: Point[],
  health: HealthLabel | null,
  whatIfToday: string,
): void {
  const built = buildReadings({
    spy,
    vix: macro.vix,
    y10: macro.y10,
    y2: macro.y2,
    oil: macro.oil,
    dollar: macro.dollar,
    gpr: macro.gpr,
    hy: macro.hy ?? [],
    asOf: report.asOf,
    health,
    whatIfToday,
  });
  report.sizing = sizeFor(report.weather.label, health);
  report.track = {
    ...built,
    note: "Older rows replay the same weather rules on the saved VIX, yields, oil, dollar, and geopolitical index. Market health is only on the latest day. The what-if estimate starts with this run.",
  };
}

export async function writeRiskLog(report: RiskReport): Promise<void> {
  const file = path.join(dataDir, "risk-log.json");
  await writeFile(
    file,
    JSON.stringify({
      updated: report.ranAt,
      asOf: report.asOf,
      weather: report.weather.label,
      sizing: report.sizing ?? null,
      whatIf: report.track?.readings.at(-1)?.whatIf ?? null,
      readings: report.track?.readings ?? [],
      buckets: report.track?.buckets ?? [],
    }),
  );
}
