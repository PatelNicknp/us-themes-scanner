import type { OutcomeStat } from "../history/types";

/**
 * A line for the calendar. CPI in the history file is the S&P's return over a whole month,
 * dated on the month after the index month, so it is not a release-day reaction.
 * Jobs and claims have no release-day sample. Fed days are real decision dates.
 */
export function releaseDayLine(kind: string, outcomes: OutcomeStat[]): string | null {
  if (kind !== "fomc") return null;
  const row = outcomes.find((item) => /fed/i.test(item.type) && /holds, as the 2-year/i.test(item.outcome));
  const day = row?.horizons.find((item) => item.id === "day" && item.n > 0 && item.median != null);
  if (!row || !day || day.median == null) return null;
  if (Math.abs(day.median) < 0.005) return `In ${day.n} past Fed days, the S&P's middle move was about 0%.`;
  return `In ${day.n} past Fed days, the S&P moved about ${Math.abs(day.median * 100).toFixed(1)}% either way.`;
}
