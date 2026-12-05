/** Trading days. The month window is the same 21 days the leader scan uses. */
export const WEEK_DAYS = 5;
export const MONTH_DAYS = 21;

/**
 * Heating up or cooling off compares the last week with a typical week of
 * the past month (the month's move times 5/21). Comparing the raw week
 * with the raw month would call almost every steady climb "cooling",
 * because a month is a longer window. Inside this band, call it steady.
 */
export const PACE_BAND = 0.01;

export type ThemePhase = "heating" | "steady" | "cooling";

export interface ThemeStrengthRow {
  id: string;
  name: string;
  /** Stocks that had both a 1-week and a 1-month close. */
  count: number;
  /** Median move. 0.05 means +5%. */
  weekPct: number;
  monthPct: number;
  phase: ThemePhase;
}

export function windowReturn(closes: number[], days: number): number | null {
  if (days <= 0 || closes.length <= days) return null;
  const last = closes[closes.length - 1];
  const then = closes[closes.length - 1 - days];
  if (!(last > 0) || !(then > 0) || !Number.isFinite(last) || !Number.isFinite(then)) return null;
  return last / then - 1;
}

/** The middle value. An even count uses the average of the two middle values. */
export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function themePhase(weekPct: number, monthPct: number): ThemePhase {
  const typicalWeek = monthPct * (WEEK_DAYS / MONTH_DAYS);
  const gap = weekPct - typicalWeek;
  if (gap >= PACE_BAND) return "heating";
  if (gap <= -PACE_BAND) return "cooling";
  return "steady";
}

/**
 * Rank the themes the scanner already grouped. The percent is the median
 * stock, so one huge winner does not decide the rank. Strongest 1-week
 * median first.
 */
export function rankThemeStrength(
  themes: { id: string; name: string; stocks: { spark: number[] }[] }[],
): ThemeStrengthRow[] {
  const rows: ThemeStrengthRow[] = [];
  for (const theme of themes) {
    const week: number[] = [];
    const month: number[] = [];
    for (const stock of theme.stocks) {
      const weekPct = windowReturn(stock.spark, WEEK_DAYS);
      const monthPct = windowReturn(stock.spark, MONTH_DAYS);
      if (weekPct == null || monthPct == null) continue;
      week.push(weekPct);
      month.push(monthPct);
    }
    const weekPct = median(week);
    const monthPct = median(month);
    if (weekPct == null || monthPct == null) continue;
    rows.push({
      id: theme.id,
      name: theme.name,
      count: week.length,
      weekPct,
      monthPct,
      phase: themePhase(weekPct, monthPct),
    });
  }
  rows.sort((a, b) => b.weekPct - a.weekPct || b.monthPct - a.monthPct || a.name.localeCompare(b.name));
  return rows;
}
