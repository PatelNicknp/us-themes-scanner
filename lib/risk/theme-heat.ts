import { ema } from "../metrics";
import type { Point } from "./types";

/** Martin Luk style stretch. Two of the three marks a theme Too hot. Edit these in one place. */
export const HEAT_CONFIG = {
  aboveEma21: 0.08,
  fiveDayGain: 0.12,
  relativeVolume: 1.8,
};

export interface ThemeHeat {
  theme: string;
  aboveEma: number | null;
  fiveDay: number | null;
  relativeVolume: number | null;
  tooHot: boolean;
}

function aligned(series: Point[][]): { date: string; value: number }[] {
  const maps = series.map((points) => new Map(points.map((point) => [point.date, point.value])));
  const dates = [...new Set(series.flat().map((point) => point.date))].sort();
  const out: { date: string; value: number }[] = [];
  for (const date of dates) {
    const values: number[] = [];
    for (const map of maps) {
      const value = map.get(date);
      if (value != null && value > 0) values.push(value);
    }
    if (values.length < Math.ceil(series.length / 2)) continue;
    out.push({ date, value: values.reduce((sum, value) => sum + value, 0) / values.length });
  }
  return out;
}

export function themeHeatReading(theme: string, members: Point[][], volumes: number[][]): ThemeHeat {
  const basket = aligned(members);
  const closes = basket.map((point) => point.value);
  const ema21 = ema(closes, 21);
  const lastEma = ema21[ema21.length - 1];
  const last = closes[closes.length - 1];
  const aboveEma = lastEma && last ? last / lastEma - 1 : null;
  const fiveDay = closes.length > 5 && closes[closes.length - 6] > 0 ? last / closes[closes.length - 6] - 1 : null;
  const rels: number[] = [];
  for (const series of volumes) {
    if (series.length < 21) continue;
    const recent = series[series.length - 1];
    const base = series.slice(-21, -1);
    const avg = base.reduce((sum, value) => sum + value, 0) / base.length;
    if (avg > 0) rels.push(recent / avg);
  }
  const relativeVolume = rels.length ? rels.reduce((sum, value) => sum + value, 0) / rels.length : null;
  const hits = [aboveEma != null && aboveEma >= HEAT_CONFIG.aboveEma21, fiveDay != null && fiveDay >= HEAT_CONFIG.fiveDayGain, relativeVolume != null && relativeVolume >= HEAT_CONFIG.relativeVolume].filter(Boolean).length;
  return { theme, aboveEma, fiveDay, relativeVolume, tooHot: hits >= 2 };
}
