import { scenarioImpact } from "./math";
import type { FactorKey, Shock } from "./types";

/** Estimates outside this band are clipped, and the row says "capped". */
export const ESTIMATE_CAP = 0.15;

/** Themes missing from every shock get one card note. Themes missing from only some shocks stay on those events. */
export function themeOmissions(
  events: { cells: { name: string; kind: string; ret: number | null }[] }[],
): { always: string[]; byEvent: string[][] } {
  const names = new Set<string>();
  for (const event of events) {
    for (const cell of event.cells) {
      if (cell.kind === "theme") names.add(cell.name);
    }
  }
  const always: string[] = [];
  const partial = new Set<string>();
  for (const name of names) {
    let shown = 0;
    let missing = 0;
    for (const event of events) {
      const cell = event.cells.find((item) => item.kind === "theme" && item.name === name);
      if (!cell) continue;
      if (cell.ret == null) missing += 1;
      else shown += 1;
    }
    if (shown === 0 && missing > 0) always.push(name);
    else if (shown > 0 && missing > 0) partial.add(name);
  }
  const byEvent = events.map((event) =>
    event.cells
      .filter((cell) => cell.kind === "theme" && cell.ret == null && partial.has(cell.name))
      .map((cell) => cell.name),
  );
  return { always, byEvent };
}

export const PAST_SHOCKS: { id: string; name: string }[] = [
  { id: "gfc-2008", name: "2008 financial crisis" },
  { id: "covid-2020", name: "COVID crash" },
  { id: "fed-hikes-2022", name: "2022 rate hikes" },
  { id: "ukraine-2022", name: "2022 Ukraine oil spike" },
  { id: "svb-2023", name: "SVB scare" },
  { id: "yen-2024", name: "2024 yen unwind" },
  { id: "tariff-2025", name: "2025 tariffs" },
];

/** One place to change the slider starting point. Nick has not locked this in. */
export const WHATIF_EXAMPLE = {
  oilDollars: 95,
  cpiSurprisePp: 0.3,
  fedBps: 0,
  tenYearPercent: 5.4,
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
  { key: "credit", label: "Credit stress" },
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

export function factorChip(key: FactorKey, beta: number | undefined, link?: number | null): FactorChip | null {
  if (!DISPLAY.includes(key) || beta == null || !Number.isFinite(beta)) return null;
  const linked = link != null && Number.isFinite(link) && (key === "vix" || key === "credit");
  const signed = linked ? link : beta;
  const mag = linked ? Math.abs(link) : magnitude(key, beta);
  const [low, high] = linked ? [0.08, 0.4] : cuts(key);
  const level = mag < low ? "low" : mag < high ? "some" : "high";
  const arrow = level === "low" || Math.abs(signed) < 1e-6 ? "" : signed > 0 ? "↑" : "↓";
  const word = level === "low" ? "Low" : level === "some" ? "Some" : "High";
  return { level, arrow, word };
}

/** Shown under Biotech when credit stress points up and the correlation is not strong. */
export function weakCreditNote(beta: number | undefined, link?: number | null): string | null {
  const chip = factorChip("credit", beta, link);
  if (!chip || chip.arrow !== "↑" || chip.word === "High") return null;
  return "Biotech has tended to rise when bond stress rose. This link is weak.";
}

export function estimateLabel(impact: number, capped: boolean): string {
  if (capped) return impact >= 0 ? "+15% or more" : "-15% or more";
  const sign = impact > 0 ? "+" : "";
  return `${sign}${(impact * 100).toFixed(1)}%`;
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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dateParts(iso: string): { y: number; m: number; d: number } | null {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

/** "Oct 9, 2007" */
export function plainDate(iso: string): string {
  const parts = dateParts(iso);
  if (!parts) return iso;
  return `${MONTHS[parts.m - 1]} ${parts.d}, ${parts.y}`;
}

/** "Wed, Dec 9" */
export function plainDay(iso: string): string {
  const parts = dateParts(iso);
  if (!parts) return iso;
  const weekday = WEEKDAYS[new Date(Date.UTC(parts.y, parts.m - 1, parts.d)).getUTCDay()];
  return `${weekday}, ${MONTHS[parts.m - 1]} ${parts.d}`;
}

/** "Nov 5 to Nov 6, 2024" or "Oct 9, 2007 to Mar 9, 2009" */
export function plainSpan(start: string, end: string): string {
  const a = dateParts(start);
  const b = dateParts(end);
  if (!a || !b) return `${start} to ${end}`;
  if (a.y === b.y) return `${MONTHS[a.m - 1]} ${a.d} to ${MONTHS[b.m - 1]} ${b.d}, ${a.y}`;
  return `${MONTHS[a.m - 1]} ${a.d}, ${a.y} to ${MONTHS[b.m - 1]} ${b.d}, ${b.y}`;
}

/** The 10-year yield in a label such as "10-year 4.93%, 2-year 4.74%". */
export function tenYearPercent(text: string): number | null {
  const match = text.match(/10-year\s+(-?\d+(?:\.\d+)?)\s*%/i);
  return match ? Number(match[1]) : null;
}

export interface WhatIfLevels {
  oilNow: number;
  oilLevel: number;
  cpiSurprisePp: number;
  fedBps: number;
  /** Market-implied move in basis points. The Fed shock is the slider minus this. */
  expectedFedBps?: number;
  y10Now: number;
  y10Level: number;
  gprExtraPoints: number;
  vixNow: number;
  vixLevel: number;
}

/**
 * Slider levels become the shock units the betas were fit on.
 * Oil is a fraction. CPI, the Fed, and the 10-year are percentage points.
 * Fed basis points are divided by 100. VIX and world news risk are index points.
 */
export function whatIfShock(levels: WhatIfLevels): Shock {
  return {
    oil: levels.oilNow > 0 ? levels.oilLevel / levels.oilNow - 1 : 0,
    inflation: levels.cpiSurprisePp,
    fed: (levels.fedBps - (levels.expectedFedBps ?? 0)) / 100,
    rates: levels.y10Level - levels.y10Now,
    gpr: levels.gprExtraPoints,
    vix: levels.vixLevel - levels.vixNow,
  };
}

export function clampEstimate(impact: number): { impact: number; capped: boolean } {
  if (!Number.isFinite(impact)) return { impact: 0, capped: false };
  if (impact > ESTIMATE_CAP) return { impact: ESTIMATE_CAP, capped: true };
  if (impact < -ESTIMATE_CAP) return { impact: -ESTIMATE_CAP, capped: true };
  return { impact, capped: false };
}

/**
 * Indexes follow the market beta times the macro-implied market move.
 * Their leftover factor betas are noisy once the market is already in the fit, and they can flip SPY, QQQ, and small caps apart.
 * Sectors and themes keep that leftover, then add the market piece.
 */
export function scenarioEstimate(
  betas: Partial<Record<FactorKey, number>>,
  shock: Shock,
  marketMove: number,
  kind: "index" | "other" = "other",
): { impact: number; capped: boolean } {
  const residual = kind === "index" ? 0 : scenarioImpact(betas, shock).impact;
  const marketBeta = betas.market ?? (kind === "index" ? 1 : 0);
  return clampEstimate(residual + marketBeta * marketMove);
}

export type RiskTone = "relief" | "flat" | "risk" | "risk-strong" | "none";

const UP_ADDS_RISK = new Set(["oil", "vix", "gpr", "credit", "fed", "cpi", "rates", "curve", "dollar"]);

/** Amber or red when the change adds risk, green when it lowers risk, gray when it is small. */
export function riskMoveTone(series: string, change: number | null, flat: number, strong: number): RiskTone {
  if (change == null || !Number.isFinite(change)) return "none";
  if (Math.abs(change) < Math.abs(flat)) return "flat";
  const addsRisk = UP_ADDS_RISK.has(series) ? change > 0 : change < 0;
  if (!addsRisk) return "relief";
  return Math.abs(change) >= Math.abs(strong) ? "risk-strong" : "risk";
}

/** Pull a signed change out of a tile sentence. Percents come back as fractions. */
export function signedFromPhrase(text: string): number | null {
  if (/little changed/i.test(text)) return 0;
  const percent = text.match(/([+-]?\d+(?:\.\d+)?)\s*%/);
  if (percent) {
    const magnitude = Math.abs(Number(percent[1]));
    const negative = /down/i.test(text) || percent[1].startsWith("-");
    return (negative ? -magnitude : magnitude) / 100;
  }
  const points = text.match(/([+-]?\d+(?:\.\d+)?)\s+(?:percentage\s+)?points/i);
  if (points) {
    const magnitude = Math.abs(Number(points[1]));
    const negative = /down/i.test(text) || points[1].startsWith("-");
    return negative ? -magnitude : magnitude;
  }
  return null;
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
