export type ScanKind = "gapper" | "gainer" | "leader";

export type Trend = "hotter" | "steady" | "cooling";

export type PullbackBadge = "near9" | "near21" | "nearAvwap" | "extended";

export type OpenStatus = "holding" | "fading" | "mixed";

export type HealthLabel = "Healthy" | "Mixed" | "Weak";

export type SessionName = "premarket" | "regular" | "after" | "closed";

export interface Bar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface Stock {
  symbol: string;
  name: string;
  theme: string;
  price: number;
  prevClose: number;
  /** Last completed session, close to close. Decimal, 0.048 = 4.8%. */
  changePct: number;
  /** Opening gap of the last session, or the premarket gap when that is the source. */
  gapPct: number;
  /** Number shown in the Gap column. */
  displayPct: number;
  /** Average daily range. Decimal. */
  adrPct: number;
  /** Average daily dollar volume. */
  dollarVolume: number;
  marketCap: number | null;
  largeCap: boolean;
  scans: ScanKind[];
  pullback: PullbackBadge | null;
  spark: number[];
  ema9: (number | null)[];
  ema21: (number | null)[];
  avwap: (number | null)[];
}

export interface ThemeGroup {
  id: string;
  name: string;
  count: number;
  heat: 1 | 2 | 3 | 4 | 5;
  trend: Trend;
  tickers: string[];
  stocks: Stock[];
}

export interface MarketHealth {
  label: HealthLabel;
  spyPrice: number;
  spyChangePct: number;
  spyAbove21: boolean;
  qqqPrice: number;
  qqqChangePct: number;
  qqqAbove21: boolean;
  /** 0–100. Share of liquid stocks whose price is above the 50-day average. */
  pctAbove50: number;
  liquidCount: number;
}

export interface Watchlists {
  leading: Stock[];
  mediocre: Stock[];
  small: Stock[];
}

export interface OpenCheckRow {
  symbol: string;
  name: string;
  theme: string;
  premarketPct: number;
  nowPct: number;
  price: number;
  status: OpenStatus;
}

export interface OpenCheck {
  ranAt: string;
  ranAtLabel: string;
  available: boolean;
  note: string;
  rows: OpenCheckRow[];
}

/** A one-month leader pulled back onto the anchored VWAP. */
export interface AvwapHit {
  symbol: string;
  name: string;
  theme: string;
  price: number;
  avwap: number;
  /** (price - avwap) / avwap. Positive means the close is above the AVWAP. */
  distancePct: number;
  /** Trading days since the swing high. */
  days: number;
}

/** Symbols already sent to the phone on one Pacific date. */
export interface AvwapSentFile {
  date: string;
  symbols: string[];
}

/** config.json switches for the two page features. Missing stays on. */
export interface FeatureFlags {
  themeStrength: boolean;
  avwapPullbacks: boolean;
}

export interface PriorMember {
  symbol: string;
  theme: string;
  scans: ScanKind[];
}

export interface Run {
  kind: "premarket";
  example: boolean;
  ranAt: string;
  ranAtLabel: string;
  /** Trading session the daily prices come from, YYYY-MM-DD in New York. */
  sessionDate: string;
  gapMode: "premarket" | "last-session";
  gapNote: string;
  source: string;
  universeSize: number;
  charted: number;
  passedFilters: number;
  health: MarketHealth;
  stocks: Stock[];
  priorMembers: PriorMember[];
  /** Where the hotter / steady / cooling comparison came from. */
  trendSource: "history" | "reconstructed";
  openCheck: OpenCheck | null;
  warnings: string[];
  /**
   * Leaders at the anchored VWAP. Null when that switch is off.
   * Missing on scans saved before the feature existed.
   */
  avwapPullbacks?: AvwapHit[] | null;
}

export interface Settings {
  scanGappers: boolean;
  scanGainers: boolean;
  scanLeaders: boolean;
  openCheck: boolean;
  trendArrows: boolean;
  pullbackBadge: boolean;
  watchlists: boolean;
  marketHealth: boolean;
  "feature.risk_weather": boolean;
  "feature.risk_factors": boolean;
  "feature.risk_stress": boolean;
  "feature.risk_whatif": boolean;
  "feature.risk_var": boolean;
  "feature.risk_correlation": boolean;
  "feature.risk_liquidity": boolean;
  "feature.risk_main_summary": boolean;
  "feature.risk_news": boolean;
  "feature.risk_leaders": boolean;
  "feature.risk_fed_odds": boolean;
  "feature.risk_calendar": boolean;
  "feature.risk_credit": boolean;
  "feature.risk_sizing": boolean;
  "feature.risk_track": boolean;
  "feature.risk_rotation": boolean;
  "feature.risk_breadth": boolean;
  "feature.risk_crowding": boolean;
  "feature.risk_brief": boolean;
  "feature.risk_regime": boolean;
  "feature.risk_season": boolean;
  "feature.risk_theme_block": boolean;
  "feature.risk_mood_block": boolean;
  historyCoverage: boolean;
  historyMoves: boolean;
  historyEvents: boolean;
  historyPlaybook: boolean;
  historyChart: boolean;
  historyDaily: boolean;
  historyUpcoming: boolean;
  historyToday: boolean;
}

export interface StatusFile {
  lastAttemptAt: string;
  lastAttemptLabel: string;
  lastAttemptKind: "morning" | "open-check";
  lastAttemptOk: boolean;
  lastError?: string;
  lastSuccessAt?: string;
  lastSuccessLabel?: string;
}

export interface HistoryFile {
  date: string;
  ranAt: string;
  members: PriorMember[];
}
