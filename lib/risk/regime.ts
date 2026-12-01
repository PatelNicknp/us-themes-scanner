import { sma } from "../metrics";
import type { Point } from "./types";

export type VolRegime = "Calm" | "Normal" | "Rising" | "Panic";

export interface RegimeReading {
  label: VolRegime;
  vix: number;
  average63: number | null;
  ratio: number | null;
  percentile: number | null;
  line: string;
}

function percentile(values: number[], latest: number): number | null {
  if (values.length < 20) return null;
  const below = values.filter((value) => value <= latest).length;
  return below / values.length;
}

/**
 * Backwardation means the near VIX is above the 3-month VIX. That is the panic case.
 * Calm is a low VIX under its 63-day average, in contango.
 */
export function volatilityRegime(vix: Point[], vix3m: Point[]): RegimeReading | null {
  if (vix.length < 63) return null;
  const closes = vix.map((point) => point.value);
  const latest = closes[closes.length - 1];
  const average63 = sma(closes, 63).at(-1) ?? null;
  const year = closes.slice(-252);
  const rank = percentile(year, latest);
  let ratio: number | null = null;
  if (vix3m.length) {
    const other = new Map(vix3m.map((point) => [point.date, point.value]));
    for (let i = vix.length - 1; i >= 0; i--) {
      const match = other.get(vix[i].date);
      if (match && match > 0) {
        ratio = vix[i].value / match;
        break;
      }
    }
  }
  const backwardation = ratio != null && ratio > 1;
  let label: VolRegime = "Normal";
  if (backwardation || (rank != null && rank >= 0.9) || (average63 != null && latest > average63 * 1.35)) label = "Panic";
  else if (average63 != null && latest > average63 * 1.05) label = "Rising";
  else if (average63 != null && latest < average63 && (ratio == null || ratio < 1) && (rank == null || rank < 0.4)) label = "Calm";
  const ratioBit = ratio == null ? "The 3-month VIX did not download." : ratio > 1 ? "Near-term fear is higher than the 3-month VIX. That is panic." : "Traders expect calmer markets later than now, which is a normal sign.";
  return {
    label,
    vix: latest,
    average63,
    ratio,
    percentile: rank,
    line: `${label}. VIX ${latest.toFixed(1)}${average63 != null ? ` versus a 63-day average of ${average63.toFixed(1)}` : ""}. ${ratioBit}`,
  };
}
