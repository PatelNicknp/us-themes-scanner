import { sma } from "../metrics";

export interface BreadthStock {
  closes: number[];
}

export interface BreadthSnapshot {
  above50: number | null;
  above200: number | null;
  highs: number;
  lows: number;
  countedYear: number;
  advancers: number;
  decliners: number;
  sample: number;
  spyNearHigh: boolean;
  warning: string | null;
}

function lastAbove(closes: number[], period: number): boolean | null {
  if (closes.length < period) return null;
  const line = sma(closes, period);
  const avg = line[line.length - 1];
  if (avg == null) return null;
  return closes[closes.length - 1] > avg;
}

/** Highs and lows use a full year of closes when the file has it. */
export function breadthSnapshot(stocks: BreadthStock[], spy: number[]): BreadthSnapshot {
  let above50n = 0;
  let above50d = 0;
  let above200n = 0;
  let above200d = 0;
  let highs = 0;
  let lows = 0;
  let countedYear = 0;
  let advancers = 0;
  let decliners = 0;
  for (const stock of stocks) {
    const closes = stock.closes.filter((value) => value > 0);
    if (closes.length < 2) continue;
    const above50 = lastAbove(closes, 50);
    if (above50 != null) {
      above50d += 1;
      if (above50) above50n += 1;
    }
    const above200 = lastAbove(closes, 200);
    if (above200 != null) {
      above200d += 1;
      if (above200) above200n += 1;
    }
    if (closes.length >= 252) {
      countedYear += 1;
      const year = closes.slice(-252);
      const last = year[year.length - 1];
      const peak = Math.max(...year);
      const trough = Math.min(...year);
      if (last >= peak) highs += 1;
      if (last <= trough) lows += 1;
    }
    const change = closes[closes.length - 1] / closes[closes.length - 2] - 1;
    if (change > 0) advancers += 1;
    else if (change < 0) decliners += 1;
  }
  const spyCloses = spy.filter((value) => value > 0);
  const lookback = spyCloses.slice(-63);
  const spyNearHigh = lookback.length >= 20 && spyCloses[spyCloses.length - 1] >= Math.max(...lookback) * 0.98;
  const above50 = above50d ? above50n / above50d : null;
  const above200 = above200d ? above200n / above200d : null;
  const weakBreadth = (above50 != null && above50 < 0.45) || (countedYear >= 30 && highs < lows);
  const warning =
    spyNearHigh && weakBreadth
      ? "Breadth warning: SPY is near a recent high, but fewer stocks are keeping up. That split has often come before a pullback."
      : null;
  return {
    above50,
    above200,
    highs,
    lows,
    countedYear,
    advancers,
    decliners,
    sample: Math.max(above50d, stocks.length),
    spyNearHigh,
    warning,
  };
}
