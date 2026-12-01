import type { HealthLabel } from "../types";
import { readWeather, type WeatherInput } from "./build";
import type { Point, Weather } from "./types";
import { sizeFor, type SizePlan } from "./sizing";

export interface DayReading {
  date: string;
  weather: Weather["label"];
  sizing: SizePlan["word"];
  whatIf: string;
  backfill: boolean;
}

export interface TrackBucket {
  label: Weather["label"];
  n: number;
  day1: number | null;
  day5: number | null;
  day20: number | null;
}

function lastOn(points: Point[], date: string): number | null {
  let value: number | null = null;
  for (const point of points) {
    if (point.date > date) break;
    value = point.value;
  }
  return value;
}

function changeTo(points: Point[], date: string, days: number): number | null {
  const last = lastOn(points, date);
  if (last == null) return null;
  const [year, month, day] = date.split("-").map(Number);
  const prior = new Date(Date.UTC(year, month - 1, day - days)).toISOString().slice(0, 10);
  const before = lastOn(points, prior);
  if (before == null) return null;
  return last - before;
}

function pctTo(points: Point[], date: string, days: number): number | null {
  const last = lastOn(points, date);
  const [year, month, day] = date.split("-").map(Number);
  const prior = new Date(Date.UTC(year, month - 1, day - days)).toISOString().slice(0, 10);
  const before = lastOn(points, prior);
  if (last == null || before == null || !(before > 0)) return null;
  return last / before - 1;
}

function forward(points: Point[], date: string, sessions: number): number | null {
  const start = points.findIndex((point) => point.date >= date);
  if (start < 0 || start + sessions >= points.length || !(points[start].value > 0)) return null;
  return points[start + sessions].value / points[start].value - 1;
}

export function buildReadings(input: {
  spy: Point[];
  vix: Point[];
  y10: Point[];
  y2: Point[];
  oil: Point[];
  dollar: Point[];
  gpr: Point[];
  hy: Point[];
  asOf: string;
  health: HealthLabel | null;
  whatIfToday: string;
}): { readings: DayReading[]; buckets: TrackBucket[] } {
  const dates = input.vix.map((point) => point.date).filter((date) => date <= input.asOf).slice(-120);
  const readings: DayReading[] = [];
  const grouped = new Map<Weather["label"], number[][]>();
  for (const label of ["Calm", "Watch", "Stormy"] as const) grouped.set(label, [[], [], []]);
  for (const date of dates) {
    const vix = lastOn(input.vix, date);
    const y10 = lastOn(input.y10, date);
    const y2 = lastOn(input.y2, date);
    const gpr = lastOn(input.gpr, date);
    const gprSlice = input.gpr.filter((point) => point.date <= date).slice(-120);
    const gprAverage = gprSlice.length ? gprSlice.reduce((sum, point) => sum + point.value, 0) / gprSlice.length : null;
    const weatherInput: WeatherInput = {
      vix,
      vixMonth: changeTo(input.vix, date, 31),
      curve: y10 != null && y2 != null ? y10 - y2 : null,
      credit: null,
      creditMonth: null,
      oilMonth: pctTo(input.oil, date, 31),
      gpr,
      gprMonth: changeTo(input.gpr, date, 31),
      gprAverage,
      dollarMonth: pctTo(input.dollar, date, 31),
    };
    const hy = lastOn(input.hy, date);
    if (hy != null && hy >= 6) weatherInput.credit = hy;
    const weather = readWeather(weatherInput);
    const isToday = date === input.asOf || date === dates[dates.length - 1];
    const sizing = sizeFor(weather.label, isToday ? input.health : null);
    readings.push({
      date,
      weather: weather.label,
      sizing: sizing.word,
      whatIf: isToday ? input.whatIfToday : "The what-if estimate starts with the latest run. Older rows are the weather only.",
      backfill: !isToday,
    });
    const bucket = grouped.get(weather.label);
    if (!bucket) continue;
    const d1 = forward(input.spy, date, 1);
    const d5 = forward(input.spy, date, 5);
    const d20 = forward(input.spy, date, 20);
    if (d1 != null) bucket[0].push(d1);
    if (d5 != null) bucket[1].push(d5);
    if (d20 != null) bucket[2].push(d20);
  }
  const median = (values: number[]) => {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };
  const buckets: TrackBucket[] = (["Calm", "Watch", "Stormy"] as const).map((label) => {
    const rows = grouped.get(label) ?? [[], [], []];
    return { label, n: rows[0].length, day1: median(rows[0]), day5: median(rows[1]), day20: median(rows[2]) };
  });
  return { readings, buckets };
}
