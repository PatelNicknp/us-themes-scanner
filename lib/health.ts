import { pacificDateKey } from "./schedule";
import type { HealthLabel } from "./types";

export function healthLabel(spyAbove: boolean, qqqAbove: boolean, pctAbove50: number): HealthLabel {
  if (spyAbove && qqqAbove && pctAbove50 >= 50) return "Healthy";
  if ((!spyAbove && !qqqAbove) || pctAbove50 < 40) return "Weak";
  return "Mixed";
}

export function breadthCaption(pct: number): string {
  if (pct >= 50) return "More than half are above the line";
  return "Fewer than half are above the line";
}

/** The SPY/QQQ percent is one session's move. Say "today" only when that session is the run's Pacific day. */
export function movePeriodLabel(sessionDate: string, ranAtIso: string): string {
  const ranAt = new Date(ranAtIso);
  if (sessionDate && !Number.isNaN(ranAt.getTime()) && sessionDate === pacificDateKey(ranAt)) {
    return "today";
  }
  const [year, month, day] = sessionDate.split("-").map(Number);
  if (!year || !month || !day) return "on the day";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}
