import type { Bar } from "./types";
import { getJson } from "./http";
import { ema } from "./metrics";

export interface DailyChart {
  bars: Bar[];
  name: string;
}

export interface PremarketQuote {
  price: number;
  dollar: number;
  volume: number;
}

interface YahooChart {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: { quote?: Array<Record<string, Array<number | null>>> };
      meta?: {
        shortName?: string;
        longName?: string;
        instrumentType?: string;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        currentTradingPeriod?: { pre?: { start?: number; end?: number } };
      };
    } | null> | null;
  };
}

function barsFrom(json: unknown): { bars: Bar[]; meta: NonNullable<NonNullable<YahooChart["chart"]>["result"]>[number] } | null {
  const result = (json as YahooChart).chart?.result?.[0];
  if (!result?.timestamp || !result.indicators?.quote?.[0]) return null;
  const quote = result.indicators.quote[0];
  const bars: Bar[] = [];
  for (let i = 0; i < result.timestamp.length; i++) {
    const o = quote.open?.[i];
    const h = quote.high?.[i];
    const l = quote.low?.[i];
    const c = quote.close?.[i];
    const v = quote.volume?.[i];
    if (
      typeof o !== "number" ||
      typeof h !== "number" ||
      typeof l !== "number" ||
      typeof c !== "number" ||
      typeof v !== "number"
    ) {
      continue;
    }
    if (c <= 0 || h <= 0 || l <= 0) continue;
    bars.push({ t: result.timestamp[i], o, h, l, c, v });
  }
  if (bars.length < 5) return null;
  return { bars, meta: result };
}

export async function fetchDaily(symbol: string): Promise<DailyChart | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=6mo&interval=1d&includePrePost=false&events=div%7Csplit`;
  try {
    const json = await getJson(url, 2);
    const parsed = barsFrom(json);
    if (!parsed) return null;
    const meta = parsed.meta?.meta;
    return {
      bars: parsed.bars,
      name: meta?.longName || meta?.shortName || symbol,
    };
  } catch {
    return null;
  }
}

export async function fetchPremarket(symbol: string): Promise<PremarketQuote | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=2m&includePrePost=true`;
  try {
    const json = await getJson(url, 2);
    const parsed = barsFrom(json);
    if (!parsed) return null;
    const pre = parsed.meta?.meta?.currentTradingPeriod?.pre;
    if (!pre?.start || !pre?.end) return null;
    const bars = parsed.bars.filter((bar) => bar.t >= pre.start! && bar.t < pre.end!);
    if (!bars.length) return null;
    const last = bars[bars.length - 1];
    const dollar = bars.reduce((sum, bar) => sum + bar.c * bar.v, 0);
    const volume = bars.reduce((sum, bar) => sum + bar.v, 0);
    return { price: last.c, dollar, volume };
  } catch {
    return null;
  }
}

export function indexFromBars(bars: Bar[]): { price: number; changePct: number; above21: boolean } | null {
  if (bars.length < 30) return null;
  const last = bars[bars.length - 1];
  const prev = bars[bars.length - 2];
  if (!prev || prev.c <= 0) return null;
  const average = ema(
    bars.map((bar) => bar.c),
    21,
  ).at(-1);
  if (average == null) return null;
  return {
    price: last.c,
    changePct: last.c / prev.c - 1,
    above21: last.c > average,
  };
}
