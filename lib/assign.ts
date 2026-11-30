import type { ScanKind } from "./types";
import {
  GAPPER_LIMIT,
  isPremarketGapper,
  pickGainers,
  pickLeaders,
  pickSessionGappers,
  type Metrics,
} from "./metrics";

export interface PremarketHit {
  symbol: string;
  gapPct: number;
  premarketDollar: number;
  averageDollar: number;
}

/** null premarket means the premarket session was not available, so use opening gaps. */
export function assignScans(
  filtered: Metrics[],
  premarket: PremarketHit[] | null,
): Map<string, ScanKind[]> {
  const gainers = new Set(pickGainers(filtered).map((row) => row.symbol));
  const leaders = new Set(pickLeaders(filtered).map((row) => row.symbol));
  const gappers = new Set<string>();
  if (premarket) {
    const hits = premarket
      .filter((row) => isPremarketGapper(row.gapPct, row.premarketDollar, row.averageDollar))
      .sort((a, b) => b.gapPct - a.gapPct)
      .slice(0, GAPPER_LIMIT);
    for (const hit of hits) gappers.add(hit.symbol);
  } else {
    for (const row of pickSessionGappers(filtered)) gappers.add(row.symbol);
  }

  const map = new Map<string, ScanKind[]>();
  for (const row of filtered) {
    const scans: ScanKind[] = [];
    if (gappers.has(row.symbol)) scans.push("gapper");
    if (gainers.has(row.symbol)) scans.push("gainer");
    if (leaders.has(row.symbol)) scans.push("leader");
    if (scans.length) map.set(row.symbol, scans);
  }
  return map;
}
