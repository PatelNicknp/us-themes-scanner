import type { Bar } from "./types";
import { getJson } from "./http";

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const n = Number(value.replace(/[$,]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Noon-ish UTC on that calendar day, so the New York date stays the same. */
function sessionTime(dateTime: string): number | null {
  const match = dateTime.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  return Date.UTC(Number(match[3]), Number(match[1]) - 1, Number(match[2]), 16, 0, 0) / 1000;
}

export function parseNasdaqChart(json: unknown): Bar[] | null {
  const chart = (json as { data?: { chart?: unknown[] } })?.data?.chart;
  if (!Array.isArray(chart) || chart.length < 60) return null;
  const bars: Bar[] = [];
  for (const item of chart) {
    const row = item as { z?: Record<string, string> };
    const z = row?.z;
    if (!z?.dateTime) continue;
    const t = sessionTime(z.dateTime);
    const o = num(z.open);
    const h = num(z.high);
    const l = num(z.low);
    const c = num(z.close);
    const v = num(z.volume);
    if (t == null || o == null || h == null || l == null || c == null || v == null) continue;
    bars.push({ t, o, h, l, c, v });
  }
  bars.sort((a, b) => a.t - b.t);
  return bars.length >= 60 ? bars : null;
}

function dayStamp(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function fetchNasdaqChart(
  symbol: string,
  asset: "stocks" | "etf",
  now = new Date(),
  range?: { from?: string; to?: string },
): Promise<Bar[] | null> {
  const from = range?.from ?? dayStamp(new Date(now.getTime() - 280 * 86_400_000));
  const to = range?.to ?? dayStamp(new Date(now.getTime() + 86_400_000));
  const url = `https://api.nasdaq.com/api/quote/${encodeURIComponent(symbol)}/chart?assetclass=${asset}&fromdate=${from}&todate=${to}`;
  try {
    const json = await getJson(url, 3);
    return parseNasdaqChart(json);
  } catch {
    return null;
  }
}
