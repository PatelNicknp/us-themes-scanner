import { readCachedBars, writeCachedBars } from "../bar-cache";
import { mapPool } from "../http";
import { fetchNasdaqChart } from "../nasdaq-chart";
import type { Bar } from "../types";
import type { Point } from "./types";

function iso(unix: number): string {
  return new Date(unix * 1000).toISOString().slice(0, 10);
}

function tomorrow(): string {
  return new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
}

function mergeBars(groups: Bar[][]): Bar[] {
  const byTime = new Map<number, Bar>();
  for (const bars of groups) {
    for (const bar of bars) byTime.set(bar.t, bar);
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}

async function fetchRange(
  symbol: string,
  asset: "stocks" | "etf",
  from: string,
  to: string,
): Promise<Bar[] | null> {
  const bars = await fetchNasdaqChart(symbol, asset, new Date(), { from, to });
  if (!bars?.length) return null;
  const first = iso(bars[0].t);
  const last = iso(bars[bars.length - 1].t);
  if (first > to || last < from) return null;
  return bars.filter((bar) => {
    const date = iso(bar.t);
    return date >= from && date <= to;
  });
}

/** Daily closes. One long request first; older blocks only if that request was cut short. */
export async function fetchLongCloses(
  symbol: string,
  asset: "stocks" | "etf",
  fromYear: number,
): Promise<Point[] | null> {
  const cacheKey = `risk-${symbol}`;
  const cached = await readCachedBars(cacheKey);
  if (cached) return toPoints(cached);

  const from = `${fromYear}-01-01`;
  const to = tomorrow();
  const full = await fetchRange(symbol, asset, from, to);
  let bars = full ?? [];
  const earliest = bars[0] ? iso(bars[0].t) : "";
  if (!bars.length || earliest > `${fromYear + 2}-01-01`) {
    const older: Bar[][] = [];
    const stopYear = earliest ? Number(earliest.slice(0, 4)) - 1 : new Date().getUTCFullYear();
    for (let year = fromYear; year <= stopYear; year += 4) {
      const chunkTo = `${Math.min(year + 3, stopYear)}-12-31`;
      const chunk = await fetchRange(symbol, asset, `${year}-01-01`, chunkTo);
      if (chunk?.length) older.push(chunk);
    }
    bars = mergeBars([...older, bars]);
  }
  if (bars.length < 60) return null;
  await writeCachedBars(cacheKey, bars);
  return toPoints(bars);
}

function toPoints(bars: Bar[]): Point[] {
  return bars.map((bar) => ({ date: iso(bar.t), value: bar.c }));
}

export async function loadCloseMap(
  items: { symbol: string; asset: "stocks" | "etf"; fromYear: number }[],
): Promise<Record<string, Point[]>> {
  const rows = await mapPool(items, 4, async (item) => {
    try {
      const points = await fetchLongCloses(item.symbol, item.asset, item.fromYear);
      return [item.symbol, points] as const;
    } catch {
      return [item.symbol, null] as const;
    }
  });
  const out: Record<string, Point[]> = {};
  for (const [symbol, points] of rows) {
    if (points?.length) out[symbol] = points;
  }
  return out;
}
