import type { FactorKey, Shock } from "./types";

export function percentText(decimal: number, digits = 1): string {
  const value = decimal * 100;
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

export function lossText(decimal: number | null, digits = 1): string {
  if (decimal == null || !Number.isFinite(decimal)) return "—";
  return `${(decimal * 100).toFixed(digits)}%`;
}

export function signedPoints(value: number, digits = 1, unit = "points"): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)} ${unit}`;
}

export function money(value: number): string {
  if (value >= 1e9) return `$${(value / 1e9).toFixed(value >= 10e9 ? 0 : 1)} billion`;
  if (value >= 1e6) return `$${Math.round(value / 1e6)} million`;
  return `$${Math.round(value).toLocaleString("en-US")}`;
}

export function formatDays(days: number): string {
  if (days < 1) return "under a day";
  if (days < 10) return `${days.toFixed(1)} days`;
  return `${Math.round(days)} days`;
}

const FACTOR_NAME: Record<FactorKey, string> = {
  market: "the US market",
  oil: "oil",
  rates: "the 10-year yield",
  fed: "the Fed's rate",
  inflation: "an inflation surprise",
  dollar: "the dollar",
  credit: "credit spreads",
  vix: "the VIX",
  gpr: "the geopolitical index",
};

function shownSize(key: FactorKey, beta: number): number {
  if (key === "market" || key === "oil" || key === "dollar") return Math.abs(beta);
  return Math.abs(beta * 100);
}

function movePhrase(key: FactorKey, beta: number): string {
  if (key === "market" || key === "oil" || key === "dollar") {
    return `${beta.toFixed(2)}% when ${FACTOR_NAME[key]} moves 1%`;
  }
  if (key === "vix") return `${(beta * 100).toFixed(2)}% when the VIX rises 1 point`;
  if (key === "gpr") return `${(beta * 100).toFixed(2)}% when the geopolitical index rises 1 point`;
  return `${(beta * 100).toFixed(1)}% when ${FACTOR_NAME[key]} rises 1 percentage point`;
}

export function betaSentence(name: string, betas: Partial<Record<FactorKey, number>>): string {
  const market = betas.market;
  const others = (Object.keys(betas) as FactorKey[])
    .filter((key) => key !== "market" && typeof betas[key] === "number")
    .sort((a, b) => Math.abs(betas[b] ?? 0) - Math.abs(betas[a] ?? 0));
  if (typeof market !== "number" && !others.length) {
    return `${name} does not have enough history for a factor reading.`;
  }
  const parts: string[] = [];
  if (typeof market === "number") parts.push(movePhrase("market", market));
  const second = others[0];
  if (second && shownSize(second, betas[second] as number) >= 0.05) parts.push(movePhrase(second, betas[second] as number));
  const joined = parts.length === 2 ? `${parts[0]}, and about ${parts[1]}` : `about ${parts[0]}`;
  return `${name} has moved about ${joined}.`;
}

export function shockSummary(shock: Shock): string | null {
  const bits: string[] = [];
  if (shock.oil) bits.push(`oil ${percentText(shock.oil, 0)}`);
  if (shock.inflation) bits.push(`inflation surprise ${signedPoints(shock.inflation, 2, "percentage points")}`);
  if (shock.fed) bits.push(`Fed ${signedPoints(shock.fed * 100, 0, "basis points")}`);
  if (shock.rates) bits.push(`10-year ${signedPoints(shock.rates * 100, 0, "basis points")}`);
  if (shock.gpr) bits.push(`geopolitical index ${signedPoints(shock.gpr, 0, "points")}`);
  if (shock.vix) bits.push(`VIX ${signedPoints(shock.vix, 0, "points")}`);
  if (!bits.length) return null;
  return bits.join(", ");
}
