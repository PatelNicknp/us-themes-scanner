import type { OutcomeStat } from "../history/types";
import type { NewsCategory, NewsConfidence, NewsDirection, NewsEffect, TaggedHeadline } from "./types";

const RULES: { category: NewsCategory; words: string[] }[] = [
  { category: "Fed/rates", words: ["federal reserve", "fomc", "powell", "interest rate", "rate cut", "rate hike", "basis point", "fed funds", "treasury yield"] },
  { category: "inflation", words: ["inflation", "cpi", "ppi", "pce", "consumer price", "price index"] },
  { category: "jobs", words: ["payroll", "jobless", "unemployment", "nonfarm", "hiring", "labor market", "jobs report"] },
  { category: "oil/energy", words: ["oil", "crude", "opec", "wti", "brent", "gasoline", "natural gas"] },
  { category: "war/geopolitics", words: ["war", "ukraine", "gaza", "israel", "iran", "missile", "sanction", "troops", "taiwan strait"] },
  { category: "tariffs/policy", words: ["tariff", "import tax", "trade war", "executive order", "white house"] },
  { category: "banking/credit", words: ["bank", "fdic", "credit", "default", "loan loss", "bond spread"] },
  { category: "earnings", words: ["earnings", "quarterly results", "guidance", "profit", "revenue", "8-k"] },
  { category: "tech/AI", words: ["artificial intelligence", "ai", "chip", "semiconductor", "nvidia", "software"] },
];

const SECTORS: { name: string; words: string[] }[] = [
  { name: "Technology", words: ["tech", "software", "chip", "semiconductor", "apple", "microsoft", "nvidia", "aapl", "msft", "nvda"] },
  { name: "Financials", words: ["bank", "jpmorgan", "goldman", "jpm"] },
  { name: "Health care", words: ["drug", "pharma", "fda", "biotech", "health"] },
  { name: "Consumer discretionary", words: ["retail", "amazon", "consumer spending", "amzn"] },
  { name: "Consumer staples", words: ["grocery", "staples", "walmart"] },
  { name: "Energy", words: ["oil", "crude", "exxon", "chevron", "xom", "cvx", "gasoline"] },
  { name: "Industrials", words: ["factory", "boeing", "industrial", "defense contractor"] },
  { name: "Materials", words: ["copper", "steel", "mining", "aluminum"] },
  { name: "Real estate", words: ["housing", "reit", "mortgage", "home sales"] },
  { name: "Utilities", words: ["utility", "power grid", "electricity"] },
  { name: "Communication services", words: ["meta", "google", "alphabet", "advertising", "telecom"] },
];

const THEMES: { name: string; words: string[] }[] = [
  { name: "Software", words: ["software", "cloud", "saas"] },
  { name: "Biotech", words: ["biotech", "drug trial", "fda"] },
  { name: "AI chips", words: ["nvidia", "semiconductor", "chip", "ai"] },
  { name: "Banks", words: ["bank", "jpmorgan", "goldman"] },
  { name: "Energy", words: ["oil", "crude", "exxon", "opec"] },
];

const OFFICIAL = ["federal reserve", "bea", "treasury", "sec"];

/** US market headlines only. Sports and non-US editions are left out. Official releases stay. */
export function relevantHeadline(title: string, source: string, url: string): boolean {
  const where = `${source} ${url}`.toLowerCase();
  if (/yahoo finance uk|finance.yahoo.co.uk|canada|singapore|sportsnet|yahoo sports/.test(where)) return false;
  if (OFFICIAL.some((name) => where.includes(name))) return true;
  const tags = tagHeadline(title);
  if (tags.category !== "other") return true;
  if (tags.sectors.length || tags.themes.length) return true;
  return false;
}

function hasWord(text: string, phrase: string): boolean {
  const body = phrase.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!body) return false;
  return new RegExp(`\\b${body}\\b`).test(text);
}

export function tagHeadline(title: string): { category: NewsCategory; sectors: string[]; themes: string[] } {
  const text = ` ${title.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  let best: NewsCategory = "other";
  let bestScore = 0;
  for (const rule of RULES) {
    const score = rule.words.filter((word) => hasWord(text, word)).length;
    if (score > bestScore) {
      best = rule.category;
      bestScore = score;
    }
  }
  const sectors = SECTORS.filter((row) => row.words.some((word) => hasWord(text, word))).map((row) => row.name);
  const themes = THEMES.filter((row) => row.words.some((word) => hasWord(text, word))).map((row) => row.name);
  return { category: best, sectors, themes };
}

export function directionOf(median: number | null): NewsDirection {
  if (median == null || !Number.isFinite(median)) return "unknown";
  if (median >= 0.001) return "helps";
  if (median <= -0.001) return "hurts";
  return "mixed";
}

export function confidenceOf(n: number): NewsConfidence {
  if (n >= 40) return "high";
  if (n >= 15) return "medium";
  if (n >= 8) return "low";
  return "thin";
}

function wantsDown(title: string): boolean {
  return /drop|fall|fell|slide|slid|plunge|lower|sink|cool|ease|cut |cuts |loss|decline|slump|tumble/.test(title.toLowerCase());
}

function wantsUp(title: string): boolean {
  return /surge|jump|soar|rise|rose|higher|rally|hot|hike|hikes|tight/.test(title.toLowerCase());
}

export function pickOutcome(category: NewsCategory, title: string, outcomes: OutcomeStat[]): OutcomeStat | null {
  const usable = outcomes.filter((row) => row.n >= 1);
  const by = (test: (row: OutcomeStat) => boolean) =>
    usable.filter(test).sort((a, b) => b.n - a.n)[0] ?? null;
  if (category === "Fed/rates") {
    if (wantsDown(title)) return by((row) => row.type === "Fed" && /cuts/i.test(row.outcome));
    if (wantsUp(title)) return by((row) => row.type === "Fed" && /hikes/i.test(row.outcome));
    return by((row) => row.type === "Fed" && /holds/i.test(row.outcome));
  }
  if (category === "inflation") {
    if (wantsUp(title)) return by((row) => row.type === "CPI" && /hotter/i.test(row.outcome));
    if (wantsDown(title)) return by((row) => row.type === "CPI" && /cooler/i.test(row.outcome));
    return by((row) => row.type === "CPI" && /close to/i.test(row.outcome));
  }
  if (category === "oil/energy") {
    if (wantsDown(title)) return by((row) => row.type === "Oil" && /down/i.test(row.outcome));
    return by((row) => row.type === "Oil" && /up/i.test(row.outcome));
  }
  if (category === "war/geopolitics") return by((row) => row.type === "Geopolitics");
  return null;
}

function horizonMedian(outcome: OutcomeStat, name?: string): { median: number | null; n: number } {
  if (!name) {
    const day = outcome.horizons.find((row) => row.n > 0);
    return { median: day?.median ?? null, n: day?.n ?? 0 };
  }
  const other = outcome.others.find((row) => row.name === name || row.name.startsWith(name));
  const day = other?.horizons.find((row) => row.n > 0);
  return { median: day?.median ?? null, n: day?.n ?? 0 };
}

function pct(value: number | null): string {
  if (value == null) return "n/a";
  return `${value >= 0 ? "+" : ""}${(value * 100).toFixed(2)}%`;
}

export function explainEffect(
  title: string,
  category: NewsCategory,
  sectors: string[],
  themes: string[],
  outcomes: OutcomeStat[],
): NewsEffect {
  const outcome = pickOutcome(category, title, outcomes);
  if (!outcome) {
    return {
      guide: `${category} news. No matching day-by-day sample is saved, so there is no past-move guide. Rough guide, not a forecast.`,
      direction: "unknown",
      confidence: "thin",
      sample: 0,
      spy: null,
      qqq: null,
      sectors: [],
      themes: [],
    };
  }
  const spy = horizonMedian(outcome);
  const qqq = horizonMedian(outcome, "Nasdaq 100");
  const sectorLines = sectors
    .map((name) => {
      const stat = horizonMedian(outcome, name);
      return { name, median: stat.median, direction: directionOf(stat.median) };
    })
    .filter((row) => row.median != null);
  const themeLines = themes
    .map((name) => {
      const stat = horizonMedian(outcome, name);
      return { name, median: stat.median, direction: directionOf(stat.median) };
    })
    .filter((row) => row.median != null);
  const bits = [`S&P median ${pct(spy.median)}`];
  for (const row of sectorLines.slice(0, 3)) bits.push(`${row.name} ${pct(row.median)}`);
  for (const row of themeLines.slice(0, 2)) {
    if (sectorLines.some((sector) => sector.name === row.name)) continue;
    bits.push(`${row.name} ${pct(row.median)}`);
  }
  const window = outcome.horizons.find((row) => row.n > 0)?.label.toLowerCase() ?? "that day";
  const neutralOil = category === "oil/energy" && !wantsUp(title) && !wantsDown(title);
  const guide = neutralOil
    ? `Oil news. The headline does not say whether oil rose or fell. On past days oil rose 5% or more, ${bits.join(", ")} (n=${spy.n}). Rough guide, not a forecast.`
    : `${category}: on past cases of "${outcome.outcome}", ${window}, ${bits.join(", ")} (n=${spy.n}). Rough guide, not a forecast.`;
  return {
    guide,
    direction: neutralOil ? "mixed" : directionOf(spy.median),
    confidence: confidenceOf(spy.n),
    sample: spy.n,
    spy: { name: "S&P", median: spy.median, direction: directionOf(spy.median) },
    qqq: qqq.median == null ? null : { name: "Nasdaq 100", median: qqq.median, direction: directionOf(qqq.median) },
    sectors: sectorLines,
    themes: themeLines,
  };
}

export function newsMood(headlines: Pick<TaggedHeadline, "effect">[]): { label: "Supportive" | "Mixed" | "Uneasy"; helps: number; hurts: number; mixed: number; sentence: string } {
  const helps = headlines.filter((row) => row.effect.direction === "helps").length;
  const hurts = headlines.filter((row) => row.effect.direction === "hurts").length;
  const mixed = headlines.filter((row) => row.effect.direction === "mixed" || row.effect.direction === "unknown").length;
  let label: "Supportive" | "Mixed" | "Uneasy" = "Mixed";
  if (hurts >= 3 && hurts > helps) label = "Uneasy";
  else if (helps >= 3 && helps > hurts) label = "Supportive";
  const sentence =
    headlines.length === 0
      ? "No fresh US headlines in the last two days, so the news mood is mixed."
      : `Today's news mood is ${label}. ${helps} ${helps === 1 ? "headline points" : "headlines point"} to a past pattern that helped stocks, ${hurts} to one that hurt, and ${mixed} are mixed or have no sample. Rough guide, not a forecast.`;
  return { label, helps, hurts, mixed, sentence };
}
