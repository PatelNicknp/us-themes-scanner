import type { Point } from "./types";

export interface SeasonReading {
  weekMedian: number | null;
  weekUp: number | null;
  weekN: number;
  monthMedian: number | null;
  monthUp: number | null;
  monthN: number;
  cycle: string;
  line: string;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function weekOfYear(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  const start = Date.UTC(year, 0, 1);
  const current = Date.UTC(year, month - 1, day);
  return Math.floor((current - start) / 86_400_000 / 7) + 1;
}

function cycleName(year: number): string {
  const slot = year % 4;
  if (slot === 0) return "election year";
  if (slot === 1) return "year after the election";
  if (slot === 2) return "midterm year";
  return "year before the election";
}

/** Week and month returns from daily S&P closes. A weak signal, not a forecast. */
export function seasonality(points: Point[], asOf: string): SeasonReading | null {
  if (points.length < 252) return null;
  const week = weekOfYear(asOf);
  const month = Number(asOf.slice(5, 7));
  const year = Number(asOf.slice(0, 4));
  const weekReturns: number[] = [];
  const monthReturns: number[] = [];
  const seenWeek = new Set<number>();
  for (let i = 0; i + 5 < points.length; i++) {
    if (points[i].date > asOf) break;
    const pointYear = Number(points[i].date.slice(0, 4));
    if (weekOfYear(points[i].date) !== week || !(points[i].value > 0) || seenWeek.has(pointYear)) continue;
    seenWeek.add(pointYear);
    weekReturns.push(points[i + 5].value / points[i].value - 1);
  }
  let monthStart = 0;
  for (let i = 1; i < points.length; i++) {
    if (points[i].date > asOf) break;
    const prevMonth = Number(points[i - 1].date.slice(5, 7));
    const thisMonth = Number(points[i].date.slice(5, 7));
    if (thisMonth !== prevMonth) monthStart = i;
    if (thisMonth === month && (i + 1 === points.length || Number(points[i + 1].date.slice(5, 7)) !== month || points[i].date >= asOf)) {
      if (points[monthStart].value > 0 && i > monthStart) monthReturns.push(points[i].value / points[monthStart].value - 1);
    }
  }
  const weekUp = weekReturns.length ? weekReturns.filter((value) => value > 0).length / weekReturns.length : null;
  const monthUp = monthReturns.length ? monthReturns.filter((value) => value > 0).length / monthReturns.length : null;
  const weekMedian = median(weekReturns);
  const monthMedian = median(monthReturns);
  return {
    weekMedian,
    weekUp,
    weekN: weekReturns.length,
    monthMedian,
    monthUp,
    monthN: monthReturns.length,
    cycle: cycleName(year),
    line: "This is a weak signal. A typical week is not a reason to buy or sell.",
  };
}
