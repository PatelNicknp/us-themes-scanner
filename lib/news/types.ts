export const NEWS_CATEGORIES = [
  "Fed/rates",
  "inflation",
  "jobs",
  "oil/energy",
  "war/geopolitics",
  "tariffs/policy",
  "banking/credit",
  "earnings",
  "tech/AI",
  "other",
] as const;

export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

export type NewsDirection = "helps" | "hurts" | "mixed" | "unknown";

export type NewsConfidence = "high" | "medium" | "low" | "thin";

export interface RawHeadline {
  title: string;
  url: string;
  source: string;
  publishedAt: string | null;
}

export interface EffectLine {
  name: string;
  median: number | null;
  direction: NewsDirection;
}

export interface NewsEffect {
  /** Plain sentence. Always says this is a rough guide. */
  guide: string;
  direction: NewsDirection;
  confidence: NewsConfidence;
  sample: number;
  spy: EffectLine | null;
  qqq: EffectLine | null;
  sectors: EffectLine[];
  themes: EffectLine[];
}

export interface TaggedHeadline {
  id: string;
  title: string;
  url: string;
  source: string;
  publishedAt: string;
  category: NewsCategory;
  sectors: string[];
  themes: string[];
  effect: NewsEffect;
}

export interface NewsSource {
  name: string;
  ok: boolean;
  count: number;
  note: string;
}

export interface NewsMood {
  label: "Supportive" | "Mixed" | "Uneasy";
  sentence: string;
  helps: number;
  hurts: number;
  mixed: number;
}

export interface NewsReport {
  builtAt: string;
  windowHours: number;
  mood: NewsMood;
  sources: NewsSource[];
  gaps: string[];
  headlines: TaggedHeadline[];
}
