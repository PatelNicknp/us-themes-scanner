import type { Move } from "./moves";

export const CAUSE_CATEGORIES = [
  "war/geopolitics",
  "oil",
  "inflation",
  "Fed/rates",
  "credit/banking",
  "valuation bubble",
  "pandemic",
  "policy/tariff",
  "other",
] as const;

export type CauseCategory = (typeof CAUSE_CATEGORIES)[number];

export interface CatalogEvent {
  id: string;
  name: string;
  category: CauseCategory;
  start: string;
  end: string;
  cause: string;
  source: string;
  url: string;
}

export interface Coverage {
  id: string;
  name: string;
  source: string;
  start: string | null;
  end: string | null;
  frequency: string;
  note: string;
}

export interface AssetMove {
  id: string;
  name: string;
  ret: number | null;
}

export interface EventRow {
  id: string;
  name: string;
  category: CauseCategory;
  start: string;
  end: string;
  cause: string;
  source: string;
  url: string;
  spx: number | null;
  recoverySessions: number | null;
  assets: AssetMove[];
}

export interface PlaybookRow {
  category: CauseCategory;
  label: string;
  n: number;
  median: number | null;
  worst: number | null;
  medianRecovery: number | null;
  heldUp: string | null;
}

export interface HorizonStat {
  id: "day" | "next" | "week" | "month";
  label: string;
  sessions: number;
  median: number | null;
  average: number | null;
  hitRate: number | null;
  worst: number | null;
  best: number | null;
  n: number;
}

export interface OutcomeStat {
  id: string;
  type: string;
  outcome: string;
  n: number;
  horizons: HorizonStat[];
  /** Other assets, same horizons, only when at least 8 cases exist. */
  others: { id: string; name: string; horizons: HorizonStat[] }[];
}

export interface UpcomingItem {
  date: string;
  name: string;
  source: string;
  lines: string[];
}

export interface TodayNote {
  date: string;
  spx: number | null;
  sentence: string;
  tags: string[];
}

export interface ChartPoint {
  date: string;
  value: number;
}

export interface HistoryReport {
  builtAt: string;
  coverage: Coverage[];
  gaps: string[];
  moves: Move[];
  events: EventRow[];
  playbook: PlaybookRow[];
  outcomes: OutcomeStat[];
  upcoming: UpcomingItem[];
  today: TodayNote | null;
  chart: ChartPoint[];
  markers: { date: string; name: string; category: CauseCategory }[];
  recessions: { start: string; end: string }[];
  /** Plain lines for the what-if sliders and the risk weather. */
  links: {
    oil: string | null;
    inflation: string | null;
    fed: string | null;
    rates: string | null;
    gpr: string | null;
    vix: string | null;
    weather: string | null;
  };
}
