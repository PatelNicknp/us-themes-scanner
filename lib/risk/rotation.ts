import type { Point } from "./types";

export const ROTATION_ETFS = ["XLK", "XLF", "XLE", "XLV", "XLY", "XLP", "XLI", "XLB", "XLU", "XLRE", "XLC", "SMH", "XBI"] as const;

const NAMES: Record<string, string> = {
  XLK: "Technology",
  XLF: "Financials",
  XLE: "Energy",
  XLV: "Health care",
  XLY: "Consumer discretionary",
  XLP: "Consumer staples",
  XLI: "Industrials",
  XLB: "Materials",
  XLU: "Utilities",
  XLRE: "Real estate",
  XLC: "Communication",
  SMH: "Semiconductors",
  XBI: "Biotech ETF",
};

export interface RotationRow {
  symbol: string;
  name: string;
  week: number;
  month: number;
  lead: boolean;
}

function alignedReturn(etf: Point[], spy: Point[], sessions: number): number | null {
  const spyMap = new Map(spy.map((point) => [point.date, point.value]));
  const pairs: { etf: number; spy: number }[] = [];
  for (const point of etf) {
    const other = spyMap.get(point.date);
    if (other != null && point.value > 0 && other > 0) pairs.push({ etf: point.value, spy: other });
  }
  if (pairs.length <= sessions) return null;
  const last = pairs[pairs.length - 1];
  const prev = pairs[pairs.length - 1 - sessions];
  return last.etf / prev.etf - 1 - (last.spy / prev.spy - 1);
}

/** Relative strength versus SPY. A new lead is up this week after a flat or down month. */
export function sectorRotation(series: Record<string, Point[]>, spy: Point[]): RotationRow[] {
  const rows: RotationRow[] = [];
  for (const symbol of ROTATION_ETFS) {
    const points = series[symbol];
    if (!points?.length) continue;
    const week = alignedReturn(points, spy, 5);
    const month = alignedReturn(points, spy, 21);
    if (week == null || month == null) continue;
    rows.push({
      symbol,
      name: NAMES[symbol] ?? symbol,
      week,
      month,
      lead: week > 0.01 && month <= 0,
    });
  }
  return rows.sort((a, b) => b.week - a.week);
}
