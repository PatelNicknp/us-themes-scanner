import type { Bar } from "./types";
import { etDateKey, getUsSession } from "./schedule";

export const MIN_DOLLAR_VOLUME = 100_000_000;
export const MIN_ADR = 0.04;
export const MIN_PRICE = 3;
export const LARGE_CAP = 10_000_000_000;
export const GAINER_LIMIT = 25;
export const LEADER_LIMIT = 25;
export const GAPPER_LIMIT = 40;
export const MIN_GAIN = 0.02;
export const MIN_MONTH = 0.08;
export const MIN_GAP = 0.02;
export const MIN_RVOL = 1.2;
export const ADR_HIGHLIGHT = 0.07;

export function sma(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period <= 0) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** Standard EMA. Seeded with an SMA. Values before the seed are null. */
export function ema(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  let seed = 0;
  for (let i = 0; i < period; i++) seed += values[i];
  let prev = seed / period;
  out[period - 1] = prev;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    prev = (values[i] - prev) * k + prev;
    out[i] = prev;
  }
  return out;
}

export interface Metrics {
  symbol: string;
  price: number;
  prevClose: number;
  changePct: number;
  gapPct: number;
  monthPct: number;
  adrPct: number;
  dollarVolume: number;
  above50: boolean;
  rvol: number;
  sma50: number | null;
  ema21: number | null;
}

/**
 * Drop today's partial daily bar before the close so "yesterday" stays yesterday.
 * After the close, and on weekends, the last bar is a finished session.
 */
export function completedDailyBars(bars: Bar[], now: Date): Bar[] {
  if (!bars.length) return bars;
  const last = bars[bars.length - 1];
  const today = etDateKey(now.getTime());
  const lastDay = etDateKey(last.t * 1000);
  if (lastDay !== today) return bars;
  const session = getUsSession(now);
  if (session === "premarket" || session === "regular") return bars.slice(0, -1);
  return bars;
}

export function metricsAsOf(symbol: string, bars: Bar[], end: number): Metrics | null {
  if (end < 50 || end >= bars.length) return null;
  const window = bars.slice(0, end + 1);
  const closes = window.map((b) => b.c);
  const sma50 = sma(closes, 50);
  const ema21 = ema(closes, 21);
  const sma50Last = sma50[sma50.length - 1];
  const ema21Last = ema21[ema21.length - 1];
  if (sma50Last == null) return null;
  const last = window[window.length - 1];
  const prev = window[window.length - 2];
  const monthAgo = window[window.length - 1 - 21];
  if (!prev || !monthAgo || prev.c <= 0 || last.c <= 0 || monthAgo.c <= 0) return null;

  const adrSlice = window.slice(-20);
  const adr =
    adrSlice.reduce((sum, bar) => sum + (bar.c > 0 ? (bar.h - bar.l) / bar.c : 0), 0) /
    adrSlice.length;
  const dollar =
    adrSlice.reduce((sum, bar) => sum + bar.c * bar.v, 0) / adrSlice.length;
  const volSlice = window.slice(-21, -1);
  const avgVol = volSlice.length
    ? volSlice.reduce((sum, bar) => sum + bar.v, 0) / volSlice.length
    : 0;

  return {
    symbol,
    price: last.c,
    prevClose: prev.c,
    changePct: last.c / prev.c - 1,
    gapPct: prev.c > 0 ? last.o / prev.c - 1 : 0,
    monthPct: last.c / monthAgo.c - 1,
    adrPct: adr,
    dollarVolume: dollar,
    above50: last.c > sma50Last,
    rvol: avgVol > 0 ? last.v / avgVol : 0,
    sma50: sma50Last,
    ema21: ema21Last,
  };
}

export function passesFilters(m: Metrics): boolean {
  return (
    m.price >= MIN_PRICE &&
    m.dollarVolume >= MIN_DOLLAR_VOLUME &&
    m.adrPct >= MIN_ADR &&
    m.above50 &&
    m.sma50 != null
  );
}

export function pickGainers(list: Metrics[]): Metrics[] {
  return list
    .filter((m) => m.changePct >= MIN_GAIN)
    .sort((a, b) => b.changePct - a.changePct)
    .slice(0, GAINER_LIMIT);
}

export function pickLeaders(list: Metrics[]): Metrics[] {
  return list
    .filter((m) => m.monthPct >= MIN_MONTH)
    .sort((a, b) => b.monthPct - a.monthPct)
    .slice(0, LEADER_LIMIT);
}

export function pickSessionGappers(list: Metrics[]): Metrics[] {
  return list
    .filter((m) => m.gapPct >= MIN_GAP && m.rvol >= MIN_RVOL)
    .sort((a, b) => b.gapPct - a.gapPct)
    .slice(0, GAPPER_LIMIT);
}

/** Premarket gap on strong volume. Dollar volume is shares times price during premarket. */
export function isPremarketGapper(
  gapPct: number,
  premarketDollar: number,
  averageDollar: number,
): boolean {
  const strong =
    premarketDollar >= 2_000_000 ||
    (averageDollar > 0 && premarketDollar >= averageDollar * 0.05);
  return gapPct >= MIN_GAP && strong;
}

export function breadth(list: Metrics[]): { pct: number; count: number } {
  const liquid = list.filter((m) => m.dollarVolume >= MIN_DOLLAR_VOLUME && m.sma50 != null);
  if (!liquid.length) return { pct: 0, count: 0 };
  const above = liquid.filter((m) => m.above50).length;
  return { pct: (above / liquid.length) * 100, count: liquid.length };
}
