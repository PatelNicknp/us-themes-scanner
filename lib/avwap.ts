import type { AvwapHit, Bar, ScanKind } from "./types";

/** Close has to finish inside this band around the anchored VWAP. 1%. */
export const AVWAP_TOLERANCE = 0.01;
/** A swing high must stick up above this many bars on each side. */
export const PIVOT_WING = 2;
export const MIN_PULLBACK_DAYS = 3;
export const MAX_PULLBACK_DAYS = 7;
/** Ignore swing highs older than this many trading days. */
export const SWING_LOOKBACK = 20;
/** Close must be at least this far under the swing high, and not a collapse. */
export const MIN_OFF_HIGH = 0.01;
export const MAX_OFF_HIGH = 0.18;

/**
 * Leaders only. Anchored VWAP from the most recent swing high.
 * The 9 EMA and the 21 EMA are not used.
 *
 * Swing high: the most recent daily bar, within the last 20 sessions,
 * whose high is strictly above the two bars before it and the two bars
 * after it. If that high is not 3 to 7 trading days ago, there is no alert.
 * An older high is not used in its place.
 *
 * AVWAP: from that bar through today, typical price (high + low + close) / 3,
 * weighted by volume. The close must be between 1% and 18% below the swing
 * high, and within 1% of the AVWAP. A wick through the line that closes
 * back inside the band counts. A close that finishes outside the band does
 * not, even if the low touched the line.
 */
export function findSwingHighIndex(bars: Bar[]): number | null {
  const last = bars.length - 1;
  if (last < PIVOT_WING * 2) return null;
  const newest = last - PIVOT_WING;
  const earliest = Math.max(PIVOT_WING, last - SWING_LOOKBACK);
  for (let i = newest; i >= earliest; i--) {
    const high = bars[i].h;
    if (!(high > 0) || !Number.isFinite(high)) continue;
    let swing = true;
    for (let k = 1; k <= PIVOT_WING; k++) {
      if (!(high > bars[i - k].h) || !(high > bars[i + k].h)) {
        swing = false;
        break;
      }
    }
    if (swing) return i;
  }
  return null;
}

export function anchoredVwap(bars: Bar[], from: number): number | null {
  let priceVolume = 0;
  let volume = 0;
  for (let i = from; i < bars.length; i++) {
    const bar = bars[i];
    if (!(bar.v > 0)) continue;
    const typical = (bar.h + bar.l + bar.c) / 3;
    if (!Number.isFinite(typical)) continue;
    priceVolume += typical * bar.v;
    volume += bar.v;
  }
  return volume > 0 ? priceVolume / volume : null;
}

export function detectAvwapPullback(bars: Bar[]): Pick<AvwapHit, "price" | "avwap" | "distancePct" | "days"> | null {
  const highIdx = findSwingHighIndex(bars);
  if (highIdx == null) return null;
  const last = bars.length - 1;
  const days = last - highIdx;
  if (days < MIN_PULLBACK_DAYS || days > MAX_PULLBACK_DAYS) return null;
  const close = bars[last].c;
  const high = bars[highIdx].h;
  if (!(close > 0) || !(high > 0)) return null;
  const offHigh = (high - close) / high;
  if (offHigh < MIN_OFF_HIGH || offHigh > MAX_OFF_HIGH) return null;
  const avwap = anchoredVwap(bars, highIdx);
  if (avwap == null || !(avwap > 0)) return null;
  const distancePct = (close - avwap) / avwap;
  if (Math.abs(distancePct) > AVWAP_TOLERANCE) return null;
  return { price: close, avwap, distancePct, days };
}

export function avwapHitsForLeaders(
  rows: { symbol: string; name: string; theme: string; scans: ScanKind[]; bars: Bar[] }[],
): AvwapHit[] {
  const hits: AvwapHit[] = [];
  for (const row of rows) {
    if (!row.scans.includes("leader")) continue;
    const found = detectAvwapPullback(row.bars);
    if (!found) continue;
    hits.push({
      symbol: row.symbol,
      name: row.name,
      theme: row.theme,
      price: found.price,
      avwap: found.avwap,
      distancePct: found.distancePct,
      days: found.days,
    });
  }
  hits.sort((a, b) => Math.abs(a.distancePct) - Math.abs(b.distancePct) || a.symbol.localeCompare(b.symbol));
  return hits;
}
