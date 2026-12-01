import type { FactorKey, Point, Shock } from "./types";

export const TYPICAL_POSITION = 100_000;
export const PARTICIPATION = 0.1;
export const MC_PATHS = 5000;
export const MC_SEED = 20261130;

export function ols(
  y: number[],
  x: number[][],
): { intercept: number; beta: number[] } | null {
  const n = y.length;
  const k = x[0]?.length ?? 0;
  if (n < k + 2 || x.length !== n) return null;
  const width = k + 1;
  const xtx = Array.from({ length: width }, () => Array(width).fill(0));
  const xty = Array(width).fill(0);
  for (let i = 0; i < n; i++) {
    const row = [1, ...x[i]];
    for (let a = 0; a < width; a++) {
      xty[a] += row[a] * y[i];
      for (let b = 0; b < width; b++) xtx[a][b] += row[a] * row[b];
    }
  }
  const coef = solveLinear(xtx, xty);
  if (!coef) return null;
  return { intercept: coef[0], beta: coef.slice(1) };
}

export function solveLinear(matrix: number[][], values: number[]): number[] | null {
  const n = matrix.length;
  if (values.length !== n || n === 0) return null;
  const m = matrix.map((row, i) => [...row, values[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(m[row][col]) > Math.abs(m[pivot][col])) pivot = row;
    }
    if (Math.abs(m[pivot][col]) < 1e-12) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    const scale = m[col][col];
    for (let c = col; c <= n; c++) m[col][c] /= scale;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = m[row][col];
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) m[row][c] -= factor * m[col][c];
    }
  }
  return m.map((row) => row[n]);
}

/** Loss figures are positive. A 0.02 result means a 2% loss. */
export function historicalVarEs(
  returns: number[],
  confidence: number,
): { varLoss: number; esLoss: number } | null {
  if (returns.length < 20 || confidence <= 0 || confidence >= 1) return null;
  const sorted = [...returns].sort((a, b) => a - b);
  const tailCount = Math.max(1, Math.floor(sorted.length * (1 - confidence)));
  const tail = sorted.slice(0, tailCount);
  const varRet = tail[tail.length - 1];
  const esRet = tail.reduce((sum, value) => sum + value, 0) / tail.length;
  return { varLoss: -varRet, esLoss: -esRet };
}

export function compoundWindows(returns: number[], horizon: number): number[] {
  const out: number[] = [];
  for (let i = 0; i + horizon <= returns.length; i++) {
    let level = 1;
    for (let k = 0; k < horizon; k++) level *= 1 + returns[i + k];
    out.push(level - 1);
  }
  return out;
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function standardNormal(rng: () => number): number {
  let u = 0;
  let v = 0;
  while (u <= 1e-12) u = rng();
  while (v <= 1e-12) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function monteCarloVarEs(
  daily: number[],
  horizon: number,
  confidence: number,
  paths = MC_PATHS,
  seed = MC_SEED,
): { varLoss: number; esLoss: number } | null {
  if (daily.length < 20 || horizon < 1) return null;
  const mean = daily.reduce((sum, value) => sum + value, 0) / daily.length;
  const variance =
    daily.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, daily.length - 1);
  const std = Math.sqrt(Math.max(0, variance));
  const rng = mulberry32(seed + horizon * 17 + Math.round(confidence * 1000));
  const simulated: number[] = [];
  for (let path = 0; path < paths; path++) {
    let level = 1;
    for (let day = 0; day < horizon; day++) {
      const shock = Math.max(-0.95, mean + std * standardNormal(rng));
      level *= 1 + shock;
    }
    simulated.push(level - 1);
  }
  return historicalVarEs(simulated, confidence);
}

export function pearson(left: number[], right: number[]): number | null {
  const n = Math.min(left.length, right.length);
  if (n < 5) return null;
  let sumL = 0;
  let sumR = 0;
  for (let i = 0; i < n; i++) {
    sumL += left[i];
    sumR += right[i];
  }
  const meanL = sumL / n;
  const meanR = sumR / n;
  let num = 0;
  let denL = 0;
  let denR = 0;
  for (let i = 0; i < n; i++) {
    const a = left[i] - meanL;
    const b = right[i] - meanR;
    num += a * b;
    denL += a * a;
    denR += b * b;
  }
  if (denL < 1e-18 || denR < 1e-18) return null;
  return num / Math.sqrt(denL * denR);
}

export interface StretchMember {
  symbol: string;
  ret: number;
}

export interface StretchResult {
  ret: number | null;
  /** Members with prices from the start of the stretch through the end. */
  n: number;
  members: number;
  method: "equal" | "median" | null;
  outlier: string | null;
}

/**
 * A member covers the stretch only when its history starts on or before the window
 * and still has a price at the end. The return is that member's own close-to-close move.
 */
export function memberStretchReturn(points: Point[], start: string, end: string): number | null {
  if (points.length < 2 || points[0].date > start || points[points.length - 1].date < end) return null;
  const inside = points.filter((point) => point.date >= start && point.date <= end);
  if (inside.length < 2 || !(inside[0].value > 0)) return null;
  return inside[inside.length - 1].value / inside[0].value - 1;
}

/**
 * Theme return for one past shock.
 * Keep the theme only when at least half of today's members, and at least 3 stocks, covered the whole stretch.
 * Equal-weight those stocks. If one stock is much further from the median than the next, use the median and name it.
 */
export function themeStretchReturn(
  members: { symbol: string; points: Point[] }[],
  start: string,
  end: string,
): StretchResult {
  const covered: StretchMember[] = [];
  for (const member of members) {
    const ret = memberStretchReturn(member.points, start, end);
    if (ret != null && Number.isFinite(ret)) covered.push({ symbol: member.symbol, ret });
  }
  const need = Math.max(3, Math.ceil(members.length / 2));
  if (covered.length < need) {
    return { ret: null, n: covered.length, members: members.length, method: null, outlier: null };
  }
  const ordered = [...covered].sort((a, b) => a.ret - b.ret);
  const mid = Math.floor(ordered.length / 2);
  const median = ordered.length % 2 === 0 ? (ordered[mid - 1].ret + ordered[mid].ret) / 2 : ordered[mid].ret;
  const byGap = covered
    .map((member) => ({ ...member, gap: Math.abs(member.ret - median) }))
    .sort((a, b) => b.gap - a.gap);
  const furthest = byGap[0];
  const nextGap = byGap[1]?.gap ?? 0;
  const dominates = furthest.gap >= 0.15 && furthest.gap >= nextGap * 2;
  if (dominates) {
    return { ret: median, n: covered.length, members: members.length, method: "median", outlier: furthest.symbol };
  }
  const average = covered.reduce((sum, member) => sum + member.ret, 0) / covered.length;
  return { ret: average, n: covered.length, members: members.length, method: "equal", outlier: null };
}

export function windowReturn(
  points: Point[],
  start: string,
  end: string,
): { ret: number | null; reason?: "late" | "short" } {
  if (points.length < 2) return { ret: null, reason: "short" };
  if (points[0].date > start) return { ret: null, reason: "late" };
  const inside = points.filter((point) => point.date >= start && point.date <= end);
  if (inside.length < 2 || !(inside[0].value > 0)) return { ret: null, reason: "short" };
  return { ret: inside[inside.length - 1].value / inside[0].value - 1 };
}

export function daysToExit(
  dollarVolume: number,
  position = TYPICAL_POSITION,
  participation = PARTICIPATION,
): number | null {
  if (!(dollarVolume > 0) || !(participation > 0) || !(position > 0)) return null;
  return position / (participation * dollarVolume);
}

/** One-factor slope and correlation. A negative VIX beta means the group falls when the VIX jumps. */
export function simpleLink(y: number[], x: number[]): { slope: number; r: number } | null {
  if (y.length !== x.length || y.length < 8) return null;
  const fit = ols(y, x.map((value) => [value]));
  if (!fit) return null;
  const n = y.length;
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / n;
  const my = mean(y);
  const mx = mean(x);
  let num = 0;
  let dy = 0;
  let dx = 0;
  for (let i = 0; i < n; i++) {
    const a = y[i] - my;
    const b = x[i] - mx;
    num += a * b;
    dy += a * a;
    dx += b * b;
  }
  const r = dy > 0 && dx > 0 ? num / Math.sqrt(dy * dx) : 0;
  return { slope: fit.beta[0], r };
}

export function simpleBeta(y: number[], x: number[]): number | null {
  return simpleLink(y, x)?.slope ?? null;
}

export function scenarioImpact(
  betas: Partial<Record<FactorKey, number>>,
  shock: Shock,
): { impact: number; missing: FactorKey[] } {
  const keys: (keyof Shock)[] = ["oil", "inflation", "fed", "rates", "gpr", "vix"];
  let impact = 0;
  const missing: FactorKey[] = [];
  for (const key of keys) {
    if (!shock[key]) continue;
    const beta = betas[key];
    if (typeof beta !== "number" || !Number.isFinite(beta)) {
      missing.push(key);
      continue;
    }
    impact += beta * shock[key];
  }
  return { impact, missing };
}

export function monthKey(date: string): string {
  return date.slice(0, 7);
}

export function addMonths(month: string, count: number): string {
  const [year, mon] = month.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, mon - 1 + count, 1));
  return shifted.toISOString().slice(0, 7);
}

export function lastInMonth(points: Point[]): Point[] {
  const map = new Map<string, Point>();
  for (const point of points) {
    if (!Number.isFinite(point.value)) continue;
    const key = monthKey(point.date);
    const prev = map.get(key);
    if (!prev || point.date >= prev.date) map.set(key, point);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function monthlyReturns(points: Point[]): { month: string; value: number }[] {
  const ends = lastInMonth(points);
  const out: { month: string; value: number }[] = [];
  for (let i = 1; i < ends.length; i++) {
    const prev = ends[i - 1].value;
    if (!(prev > 0)) continue;
    out.push({ month: monthKey(ends[i].date), value: ends[i].value / prev - 1 });
  }
  return out;
}

export function monthlyChanges(points: Point[]): { month: string; value: number }[] {
  const ends = lastInMonth(points);
  const out: { month: string; value: number }[] = [];
  for (let i = 1; i < ends.length; i++) {
    out.push({ month: monthKey(ends[i].date), value: ends[i].value - ends[i - 1].value });
  }
  return out;
}

/** CPI month-over-month surprise, in percentage points, dated on the release month. */
export function cpiSurprises(cpi: Point[]): { month: string; surprise: number; mom: number }[] {
  const ends = lastInMonth(cpi);
  const moms: { month: string; mom: number }[] = [];
  for (let i = 1; i < ends.length; i++) {
    const prev = ends[i - 1].value;
    if (!(prev > 0)) continue;
    moms.push({ month: monthKey(ends[i].date), mom: (ends[i].value / prev - 1) * 100 });
  }
  const out: { month: string; surprise: number; mom: number }[] = [];
  for (let i = 12; i < moms.length; i++) {
    let sum = 0;
    for (let k = i - 12; k < i; k++) sum += moms[k].mom;
    const surprise = moms[i].mom - sum / 12;
    out.push({ month: addMonths(moms[i].month, 1), surprise, mom: moms[i].mom });
  }
  return out;
}

export function dailyReturns(points: Point[]): { date: string; ret: number }[] {
  const out: { date: string; ret: number }[] = [];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1].value;
    if (!(prev > 0) || !Number.isFinite(points[i].value)) continue;
    out.push({ date: points[i].date, ret: points[i].value / prev - 1 });
  }
  return out;
}

export function returnsToLevels(returns: { date: string; ret: number }[]): Point[] {
  let level = 100;
  return returns.map((row) => {
    level *= 1 + row.ret;
    return { date: row.date, value: level };
  });
}

export function equalWeightReturns(series: Point[][]): { date: string; ret: number }[] {
  const daily = series.map(dailyReturns);
  const maps = daily.map((rows) => new Map(rows.map((row) => [row.date, row.ret])));
  const dates = [...new Set(daily.flat().map((row) => row.date))].sort();
  const out: { date: string; ret: number }[] = [];
  const need = series.length >= 2 ? Math.ceil(series.length / 2) : 1;
  for (const date of dates) {
    const rets: number[] = [];
    for (const map of maps) {
      const value = map.get(date);
      if (typeof value === "number" && Number.isFinite(value)) rets.push(value);
    }
    if (rets.length < need) continue;
    out.push({ date, ret: rets.reduce((sum, value) => sum + value, 0) / rets.length });
  }
  return out;
}

export function lookback<T extends { date: string }>(rows: T[], count: number): T[] {
  if (rows.length <= count) return rows;
  return rows.slice(rows.length - count);
}

export function changeOver(points: Point[], days: number): number | null {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  const target = Date.parse(`${last.date}T00:00:00Z`) - days * 86_400_000;
  let prior: Point | null = null;
  for (const point of points) {
    if (Date.parse(`${point.date}T00:00:00Z`) <= target) prior = point;
  }
  if (!prior || prior.date === last.date) return null;
  return last.value - prior.value;
}

export function percentChangeOver(points: Point[], days: number): number | null {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  const target = Date.parse(`${last.date}T00:00:00Z`) - days * 86_400_000;
  let prior: Point | null = null;
  for (const point of points) {
    if (Date.parse(`${point.date}T00:00:00Z`) <= target) prior = point;
  }
  if (!prior || !(prior.value > 0) || prior.date === last.date) return null;
  return last.value / prior.value - 1;
}
