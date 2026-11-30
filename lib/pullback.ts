import type { Bar, PullbackBadge } from "./types";
import { ema } from "./metrics";

const SPARK = 64;
const NEAR = 0.015;

export interface PullbackView {
  badge: PullbackBadge | null;
  spark: number[];
  ema9: (number | null)[];
  ema21: (number | null)[];
  avwap: (number | null)[];
}

function near(price: number, level: number | null): boolean {
  if (level == null || level <= 0 || price <= 0) return false;
  return Math.abs(price - level) / level <= NEAR;
}

/**
 * A pullback badge means the stock peaked 3 to 7 sessions ago and has come
 * back to the 9 EMA, the 21 EMA, or the volume-weighted average since that peak.
 * Extended means it is still at the highs and well above both averages.
 */
export function analyzePullback(bars: Bar[]): PullbackView {
  const empty: PullbackView = { badge: null, spark: [], ema9: [], ema21: [], avwap: [] };
  if (bars.length < 30) return empty;

  const closes = bars.map((b) => b.c);
  const ema9All = ema(closes, 9);
  const ema21All = ema(closes, 21);
  const last = bars.length - 1;
  const close = bars[last].c;
  const e9 = ema9All[last];
  const e21 = ema21All[last];

  let highIdx = last;
  const look = Math.max(0, last - 14);
  for (let i = look; i <= last; i++) {
    if (bars[i].h > bars[highIdx].h) highIdx = i;
  }
  const daysSinceHigh = last - highIdx;
  const high = bars[highIdx].h;
  const offHigh = high > 0 ? (high - close) / high : 0;

  const avwapAll: (number | null)[] = bars.map(() => null);
  let pv = 0;
  let vv = 0;
  for (let i = highIdx; i <= last; i++) {
    const typical = (bars[i].h + bars[i].l + bars[i].c) / 3;
    pv += typical * bars[i].v;
    vv += bars[i].v;
    avwapAll[i] = vv > 0 ? pv / vv : null;
  }
  const avwap = avwapAll[last];

  const inWindow = daysSinceHigh >= 3 && daysSinceHigh <= 7 && offHigh >= 0.015 && offHigh <= 0.18;
  let badge: PullbackBadge | null = null;
  if (inWindow && near(close, e9)) badge = "near9";
  else if (inWindow && near(close, e21)) badge = "near21";
  else if (inWindow && near(close, avwap)) badge = "nearAvwap";

  const extended =
    e9 != null &&
    e21 != null &&
    close > e9 * 1.04 &&
    close > e21 * 1.06 &&
    offHigh < 0.02 &&
    daysSinceHigh <= 2;
  if (!badge && extended) badge = "extended";

  const start = Math.max(0, bars.length - SPARK);
  return {
    badge,
    spark: closes.slice(start),
    ema9: ema9All.slice(start),
    ema21: ema21All.slice(start),
    avwap: avwapAll.slice(start),
  };
}
