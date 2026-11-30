import type { Bar, PriorMember } from "./types";
import { assignScans } from "./assign";
import { metricsAsOf, passesFilters } from "./metrics";

export interface ReconstructInput {
  symbol: string;
  theme: string;
  bars: Bar[];
}

/** Replay the three scans five sessions back, using only prices that existed then. */
export function reconstructPrior(items: ReconstructInput[], lookback = 5): PriorMember[] {
  const metrics = [];
  const themes = new Map<string, string>();
  for (const item of items) {
    const end = item.bars.length - 1 - lookback;
    const row = metricsAsOf(item.symbol, item.bars, end);
    if (!row || !passesFilters(row)) continue;
    metrics.push(row);
    themes.set(item.symbol, item.theme);
  }
  const assigned = assignScans(metrics, null);
  const members: PriorMember[] = [];
  for (const [symbol, scans] of assigned) {
    members.push({ symbol, theme: themes.get(symbol) || "Other", scans });
  }
  return members;
}
