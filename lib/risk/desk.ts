import type { FactorKey } from "./types";

/** One place to change the slider starting point. Nick has not locked this in. */
export const WHATIF_EXAMPLE = {
  oilDollars: 95,
  cpiSurprisePp: 0.3,
  fedBps: 0,
  tenYearPercent: 4.4,
  gprExtraPoints: 30,
  vixLevel: 25,
};

/** Shared stress bar scale: 80% drop fills the track. */
export const STRESS_SCALE = 0.8;

export function stressBarWidth(ret: number): number {
  if (!Number.isFinite(ret)) return 0;
  return Math.max(2, Math.min(100, (Math.abs(ret) / STRESS_SCALE) * 100));
}

export interface FactorChip {
  level: "low" | "some" | "high";
  arrow: "" | "↑" | "↓";
  word: "Low" | "Some" | "High";
}

const DISPLAY: FactorKey[] = ["rates", "oil", "inflation", "dollar", "credit", "vix"];

export const FACTOR_COLUMNS: { key: FactorKey; label: string }[] = [
  { key: "rates", label: "Rates" },
  { key: "oil", label: "Oil" },
  { key: "inflation", label: "Inflation" },
  { key: "dollar", label: "Dollar" },
  { key: "credit", label: "Credit" },
  { key: "vix", label: "VIX" },
];

function magnitude(key: FactorKey, beta: number): number {
  if (key === "oil" || key === "dollar" || key === "market") return Math.abs(beta);
  if (key === "vix" || key === "gpr") return Math.abs(beta) * 100;
  return Math.abs(beta) * 100;
}

function cuts(key: FactorKey): [number, number] {
  if (key === "oil" || key === "dollar" || key === "market") return [0.05, 0.2];
  if (key === "vix" || key === "gpr") return [0.15, 0.45];
  return [2, 8];
}

export function factorChip(key: FactorKey, beta: number | undefined): FactorChip | null {
  if (!DISPLAY.includes(key) || beta == null || !Number.isFinite(beta)) return null;
  const mag = magnitude(key, beta);
  const [low, high] = cuts(key);
  const level = mag < low ? "low" : mag < high ? "some" : "high";
  const arrow = level === "low" || Math.abs(beta) < 1e-6 ? "" : beta > 0 ? "↑" : "↓";
  const word = level === "low" ? "Low" : level === "some" ? "Some" : "High";
  return { level, arrow, word };
}

export function heatStyle(value: number): { background: string; color: string } {
  const t = Math.max(0, Math.min(1, value));
  const from = [244, 247, 248];
  const to = [15, 76, 92];
  const rgb = from.map((channel, i) => Math.round(channel + (to[i] - channel) * t));
  return {
    background: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`,
    color: t >= 0.58 ? "#FFFFFF" : "#111827",
  };
}

export function weatherMeans(label: "Calm" | "Watch" | "Stormy"): string {
  if (label === "Calm") return "Stress measures are quiet. That does not mean prices only go up.";
  if (label === "Stormy") return "Several stress measures are up together. Be extra careful today.";
  return "Things are not calm, but this is not a storm. Be a bit more careful today.";
}

export function liquidityRating(days: number): "Easy" | "OK" | "Tight" {
  if (days < 1) return "Easy";
  if (days < 3) return "OK";
  return "Tight";
}

export function crowdingPairs(
  labels: { id: string; name: string; kind?: string }[],
  values: (number | null)[][],
): string | null {
  const spy = labels.findIndex((label) => label.id === "spy" || /US market|SPY/i.test(label.name));
  const themes = labels
    .map((label, index) => ({ ...label, index }))
    .filter((label) => label.kind === "theme" || (!label.kind && label.index !== spy));
  const tight: string[] = [];
  for (let a = 0; a < themes.length; a++) {
    for (let b = a + 1; b < themes.length; b++) {
      const pair = values[themes[a].index]?.[themes[b].index];
      const aSpy = spy >= 0 ? values[themes[a].index]?.[spy] : null;
      const bSpy = spy >= 0 ? values[themes[b].index]?.[spy] : null;
      if (pair != null && pair >= 0.65 && (spy < 0 || ((aSpy ?? 0) >= 0.65 && (bSpy ?? 0) >= 0.65))) {
        tight.push(`${themes[a].name} and ${themes[b].name}`);
      }
    }
  }
  if (!tight.length) return null;
  return `Crowding warning: ${tight.join(", ")} often move together${spy >= 0 ? ", and with the US market" : ""}. If the market drops, those themes may drop at the same time.`;
}
