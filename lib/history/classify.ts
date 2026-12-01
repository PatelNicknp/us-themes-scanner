export type FedAction = "hike" | "cut" | "hold";
export type Surprise = "hawkish" | "dovish" | "as expected";

export interface FedCall {
  action: FedAction;
  /** Basis points, rounded to the nearest 25. Zero for a hold. */
  sizeBp: number;
  surprise: Surprise | null;
}

/**
 * The size comes from the effective fed funds rate around the meeting.
 * The surprise is the 2-year yield's move that day. Fed funds futures are not in the free data.
 * A 2-year move of 0.05 percentage points or more is treated as a surprise.
 */
export function classifyFed(before: number, after: number, twoYearChange: number | null): FedCall {
  const change = after - before;
  let action: FedAction = "hold";
  if (change >= 0.125) action = "hike";
  else if (change <= -0.125) action = "cut";
  const sizeBp = action === "hold" ? 0 : Math.round((Math.abs(change) * 100) / 25) * 25;
  let surprise: Surprise | null = null;
  if (twoYearChange != null && Number.isFinite(twoYearChange)) {
    if (twoYearChange >= 0.05) surprise = "hawkish";
    else if (twoYearChange <= -0.05) surprise = "dovish";
    else surprise = "as expected";
  }
  return { action, sizeBp, surprise };
}

export function fedOutcome(call: FedCall): string {
  const surprise = call.surprise ?? "surprise unknown";
  if (call.action === "hold") {
    if (surprise === "as expected") return "Fed holds, as the 2-year yield suggested";
    if (surprise === "hawkish") return "Fed holds, but the 2-year yield rises";
    if (surprise === "dovish") return "Fed holds, but the 2-year yield falls";
    return "Fed holds";
  }
  const verb = call.action === "hike" ? "hikes" : "cuts";
  const size = call.sizeBp > 0 ? ` ${call.sizeBp}bp` : "";
  if (surprise === "as expected") return `Fed ${verb}${size} as expected`;
  if (surprise === "hawkish") return `Fed ${verb}${size}, more hawkish than the 2-year yield expected`;
  if (surprise === "dovish") return `Fed ${verb}${size}, more dovish than the 2-year yield expected`;
  return `Fed ${verb}${size}`;
}

/** 2 USC 7: the Tuesday after the first Monday in November, in years divisible by 4. */
export function presidentialElection(year: number): string | null {
  if (year < 1788 || year % 4 !== 0) return null;
  const nov1 = new Date(Date.UTC(year, 10, 1));
  const dow = nov1.getUTCDay();
  const firstMonday = 1 + ((8 - dow) % 7);
  const day = firstMonday + 1;
  return `${year}-11-${String(day).padStart(2, "0")}`;
}

export function electionYears(first: number, last: number): string[] {
  const dates: string[] = [];
  const start = first % 4 === 0 ? first : first + ((4 - (first % 4)) % 4);
  for (let year = start; year <= last; year += 4) {
    const date = presidentialElection(year);
    if (date) dates.push(date);
  }
  return dates;
}

export function cpiBucket(surprisePp: number): string {
  if (surprisePp >= 0.2) return "CPI hotter than the recent pace by 0.2 percentage points or more";
  if (surprisePp <= -0.2) return "CPI cooler than the recent pace by 0.2 percentage points or more";
  return "CPI close to the recent pace";
}
