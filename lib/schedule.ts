import type { SessionName } from "./types";

export interface PacificParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
}

/** Wall-clock parts in America/Los_Angeles. Daylight saving is handled by the timezone database. */
export function pacificParts(date: Date): PacificParts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const bag: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  let hour = Number(bag.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour,
    minute: Number(bag.minute),
    weekday: bag.weekday,
  };
}

export function pacificDateKey(date: Date): string {
  const p = pacificParts(date);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function etDateKey(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

/** "Mon Nov 30, 5:30 AM PT" */
export function formatPacific(date: Date): string {
  const p = pacificParts(date);
  const weekday = p.weekday;
  const month = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
  }).format(date);
  const hour12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  const ampm = p.hour < 12 ? "AM" : "PM";
  const minute = String(p.minute).padStart(2, "0");
  return `${weekday} ${month} ${p.day}, ${hour12}:${minute} ${ampm} PT`;
}

/**
 * US cash session in Pacific time.
 * Premarket 1:00–6:30 AM PT (4:00–9:30 AM ET).
 * Regular 6:30 AM–1:00 PM PT. After-hours until 5:00 PM PT.
 */
export function getUsSession(date: Date): SessionName {
  const p = pacificParts(date);
  if (p.weekday === "Sat" || p.weekday === "Sun") return "closed";
  const mins = p.hour * 60 + p.minute;
  if (mins >= 60 && mins < 6 * 60 + 30) return "premarket";
  if (mins >= 6 * 60 + 30 && mins < 13 * 60) return "regular";
  if (mins >= 13 * 60 && mins < 17 * 60) return "after";
  return "closed";
}

/** "2026-12-01-05" for 5:00–5:59 AM Pacific. Used so one hour is not scanned twice. */
export function pacificHourKey(date: Date): string {
  const p = pacificParts(date);
  return `${pacificDateKey(date)}-${String(p.hour).padStart(2, "0")}`;
}

/**
 * Weekday scans from 5:30 AM through 1:30 PM Pacific.
 * GitHub fires each hour twice, once for standard time and once for daylight time.
 * Only the half hour that is really :20–:40 Pacific runs, so the other clock is skipped
 * and a run cannot land on the 6:45 AM open check.
 */
export function shouldRunHourlyScan(date: Date): boolean {
  const p = pacificParts(date);
  if (p.weekday === "Sat" || p.weekday === "Sun") return false;
  if (p.hour < 5 || p.hour > 13) return false;
  return p.minute >= 20 && p.minute <= 40;
}

function pacificMinutes(date: Date): number | null {
  const p = pacificParts(date);
  if (p.weekday === "Sat" || p.weekday === "Sun") return null;
  return p.hour * 60 + p.minute;
}

/**
 * GitHub often starts a scheduled run long after its clock time.
 * Any weekday start from 5:15 AM through 2:00 PM Pacific may scan.
 * The caller skips a second scan in the same Pacific hour.
 */
export function shouldAcceptScheduledScan(date: Date): boolean {
  const mins = pacificMinutes(date);
  if (mins == null) return false;
  return mins >= 5 * 60 + 15 && mins <= 14 * 60;
}

/** The open check can ride any tick from 6:40 AM through 7:25 AM Pacific. */
export function shouldAcceptOpenCheck(date: Date): boolean {
  const mins = pacificMinutes(date);
  if (mins == null) return false;
  return mins >= 6 * 60 + 40 && mins <= 7 * 60 + 25;
}

/** True when a finished scan already covers this Pacific hour. Example data does not count. */
export function scanHourAlreadyDone(lastRanAt: string | undefined, now: Date, example = false): boolean {
  if (!lastRanAt || example) return false;
  const then = new Date(lastRanAt);
  if (Number.isNaN(then.getTime())) return false;
  return pacificHourKey(then) === pacificHourKey(now);
}

export type ScheduledKind = "morning" | "open-check";

/**
 * True when a cron tick should do the work.
 * Morning crons are 12:30 UTC (daylight time) and 13:30 UTC (standard time),
 * both of which are 5:30 AM Pacific. The window is wider so a late runner still counts,
 * and the other clock slot falls outside it.
 * Open-check crons are 13:45 UTC and 14:45 UTC, both 6:45 AM Pacific.
 */
export function shouldRunScheduled(kind: ScheduledKind, date: Date): boolean {
  const p = pacificParts(date);
  if (p.weekday === "Sat" || p.weekday === "Sun") return false;
  const mins = p.hour * 60 + p.minute;
  if (kind === "morning") return mins >= 5 * 60 + 10 && mins <= 6 * 60 + 20;
  return mins >= 6 * 60 + 35 && mins <= 7 * 60 + 25;
}

/** Pick a saved run closest to 5 days before today, inside a 3–10 day window. */
export function pickHistoryBaseline(dates: string[], today: string): string | null {
  const t = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(t)) return null;
  let best: { date: string; dist: number } | null = null;
  for (const date of dates) {
    const then = Date.parse(`${date}T00:00:00Z`);
    if (!Number.isFinite(then)) continue;
    const days = Math.round((t - then) / 86_400_000);
    if (days < 3 || days > 10) continue;
    const dist = Math.abs(days - 5);
    if (!best || dist < best.dist || (dist === best.dist && date > best.date)) {
      best = { date, dist };
    }
  }
  return best?.date ?? null;
}
