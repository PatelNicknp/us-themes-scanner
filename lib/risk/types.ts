export const FACTOR_KEYS = [
  "market",
  "oil",
  "rates",
  "fed",
  "inflation",
  "dollar",
  "credit",
  "vix",
  "gpr",
] as const;

export type FactorKey = (typeof FACTOR_KEYS)[number];

export type BasketKind = "index" | "sector" | "theme";

export interface Point {
  date: string;
  value: number;
}

export interface BasketInput {
  id: string;
  name: string;
  kind: BasketKind;
  symbols: string[];
}

export interface MacroSeries {
  oil: Point[];
  cpi: Point[];
  fed: Point[];
  y10: Point[];
  y2: Point[];
  dollar: Point[];
  credit: Point[];
  /** High-yield option-adjusted spread, when the free file answered. */
  hy?: Point[];
  vix3m?: Point[];
  vix: Point[];
  gpr: Point[];
}

export interface RiskSource {
  name: string;
  detail: string;
}

export interface LiquidityInput {
  symbol: string;
  name: string;
  theme: string;
  dollarVolume: number;
}

export interface RiskInput {
  asOf: string;
  ranAt: string;
  prices: Record<string, Point[]>;
  macro: MacroSeries;
  baskets: BasketInput[];
  liquidity: LiquidityInput[];
  sources: RiskSource[];
  warnings: string[];
}

export interface BetaRow {
  id: string;
  name: string;
  kind: BasketKind;
  months: number;
  betas: Partial<Record<FactorKey, number>>;
  /** Absolute correlation for VIX and credit stress. The chip uses this, not the raw slope. */
  links?: Partial<Record<FactorKey, number>>;
}

export interface StressCell {
  id: string;
  name: string;
  kind: BasketKind;
  /** Decimal return over the window. Null when the group was not listed yet. */
  ret: number | null;
  /** Theme members that had prices for the whole stretch. */
  covered?: number;
  method?: "equal" | "median";
  outlier?: string | null;
}

export interface StressRow {
  id: string;
  name: string;
  start: string;
  end: string;
  blurb: string;
  cells: StressCell[];
}

export interface VarRow {
  id: string;
  name: string;
  kind: BasketKind;
  /** Daily returns used. */
  days: number;
  hist: HorizonLoss;
  model: HorizonLoss;
}

export interface HorizonLoss {
  d1_95: number | null;
  d1_99: number | null;
  es1_95: number | null;
  es1_99: number | null;
  d10_95: number | null;
  d10_99: number | null;
  es10_95: number | null;
  es10_99: number | null;
}

export interface CorrLabel {
  id: string;
  name: string;
  kind: BasketKind;
}

export interface LiquidityRow {
  symbol: string;
  name: string;
  theme: string;
  dollarVolume: number;
  /** Trading days to sell the typical position. */
  days: number;
}

export interface MacroCard {
  id: string;
  name: string;
  level: string;
  trend: string;
  tone: "relief" | "flat" | "risk" | "risk-strong" | "none";
}

export interface Weather {
  label: "Calm" | "Watch" | "Stormy";
  reasons: string[];
}

export interface RiskReport {
  asOf: string;
  ranAt: string;
  warnings: string[];
  sources: RiskSource[];
  factors: FactorKey[];
  betas: BetaRow[];
  stress: StressRow[];
  loss: VarRow[];
  correlation: {
    labels: CorrLabel[];
    /** Pairwise correlation, rounded. Null when the overlap is too short. */
    values: (number | null)[][];
  };
  crowding: string;
  liquidity: LiquidityRow[];
  macro: MacroCard[];
  weather: Weather;
  /** How the US market itself moves with oil, rates, VIX, and the other macro factors. */
  marketFactors: Partial<Record<FactorKey, number>>;
  leaders?: { theme: string; symbols: string[] }[];
  fedOdds?: import("./fed-odds").FedOdds | null;
  calendar?: import("./calendar").CalendarEvent[];
  calendarGaps?: string[];
  sizing?: import("./sizing").SizePlan;
  track?: { readings: import("./track").DayReading[]; buckets: import("./track").TrackBucket[]; note: string };
  rotation?: import("./rotation").RotationRow[];
  breadth?: import("./breadth").BreadthSnapshot;
  themeHeat?: import("./theme-heat").ThemeHeat[];
  regime?: import("./regime").RegimeReading | null;
  season?: import("./season").SeasonReading | null;
  positionDollars: number;
  participation: number;
}

export interface Shock {
  /** Decimal oil move. 0.2 = +20%. */
  oil: number;
  /** CPI surprise, in percentage points. */
  inflation: number;
  /** Fed funds move, in percentage points. 0.5 = 50 basis points. */
  fed: number;
  /** 10-year yield move, in percentage points. */
  rates: number;
  /** Geopolitical risk index, in points. */
  gpr: number;
  /** VIX, in points. */
  vix: number;
}
