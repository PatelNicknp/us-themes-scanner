import type { Point } from "../risk/types";

export interface Summary {
  n: number;
  median: number | null;
  average: number | null;
  /** Share of cases with a positive return. */
  hitRate: number | null;
  worst: number | null;
  best: number | null;
}

export function summarize(values: number[]): Summary {
  const clean = values.filter((value) => Number.isFinite(value));
  if (!clean.length) return { n: 0, median: null, average: null, hitRate: null, worst: null, best: null };
  const sorted = [...clean].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const average = clean.reduce((sum, value) => sum + value, 0) / clean.length;
  const hits = clean.filter((value) => value > 0).length;
  return {
    n: clean.length,
    median,
    average,
    hitRate: hits / clean.length,
    worst: sorted[0],
    best: sorted[sorted.length - 1],
  };
}

/** First session on or after the date. */
export function onOrAfter(points: Point[], date: string): number {
  let lo = 0;
  let hi = points.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].date >= date) {
      ans = mid;
      hi = mid - 1;
    } else lo = mid + 1;
  }
  return ans;
}

export function lastOnOrBefore(points: Point[], date: string): number {
  let lo = 0;
  let hi = points.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].date <= date) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/**
 * horizon 0 is that session's own move (close versus the prior close).
 * A later horizon is the close N sessions after that day, versus that day's close.
 */
export function forwardReturn(points: Point[], date: string, horizon: number): number | null {
  const index = onOrAfter(points, date);
  if (index < 0) return null;
  if (horizon === 0) {
    if (index === 0 || !(points[index - 1].value > 0)) return null;
    return points[index].value / points[index - 1].value - 1;
  }
  const later = index + horizon;
  if (later >= points.length || !(points[index].value > 0)) return null;
  return points[later].value / points[index].value - 1;
}

/** Close on the start date to close on the end date, using the nearest sessions inside the window. */
export function spanReturn(points: Point[], start: string, end: string): number | null {
  const a = onOrAfter(points, start);
  const b = lastOnOrBefore(points, end);
  if (a < 0 || b < 0 || b <= a || !(points[a].value > 0)) return null;
  return points[b].value / points[a].value - 1;
}

/** Sessions from the low inside the window until the price is back at the window's start. */
export function recoverySessions(points: Point[], start: string, end: string): number | null {
  const a = onOrAfter(points, start);
  const b = lastOnOrBefore(points, end);
  if (a < 0 || b < a || !(points[a].value > 0)) return null;
  let trough = a;
  for (let i = a; i <= b; i++) {
    if (points[i].value < points[trough].value) trough = i;
  }
  for (let i = trough + 1; i < points.length; i++) {
    if (points[i].value >= points[a].value) return i - trough;
  }
  return null;
}

export function monthReturn(points: Point[], month: string): number | null {
  const inMonth = points.filter((point) => point.date.startsWith(month));
  if (inMonth.length < 1) return null;
  const before = lastOnOrBefore(points, `${month}-01`);
  const end = inMonth[inMonth.length - 1];
  const start = before >= 0 ? points[before] : null;
  if (!start || start.date >= end.date || !(start.value > 0)) {
    if (inMonth.length < 2 || !(inMonth[0].value > 0)) return null;
    return inMonth[inMonth.length - 1].value / inMonth[0].value - 1;
  }
  return end.value / start.value - 1;
}
