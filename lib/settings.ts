import type { ScanKind, Settings } from "./types";

export const defaultSettings: Settings = {
  scanGappers: true,
  scanGainers: true,
  scanLeaders: true,
  openCheck: true,
  trendArrows: true,
  pullbackBadge: true,
  watchlists: true,
  marketHealth: true,
  riskFactors: true,
  riskStress: true,
  riskScenarios: true,
  riskVar: true,
  riskCorrelation: true,
  riskLiquidity: true,
  riskMacro: true,
  historyCoverage: true,
  historyMoves: true,
  historyEvents: true,
  historyPlaybook: true,
  historyChart: true,
  historyDaily: true,
  historyUpcoming: true,
  historyToday: true,
  riskNews: true,
};

export function anyRiskOn(settings: Settings): boolean {
  return (
    settings.riskFactors ||
    settings.riskStress ||
    settings.riskScenarios ||
    settings.riskVar ||
    settings.riskCorrelation ||
    settings.riskLiquidity ||
    settings.riskMacro ||
    settings.historyCoverage ||
    settings.historyMoves ||
    settings.historyEvents ||
    settings.historyPlaybook ||
    settings.historyChart ||
    settings.historyDaily ||
    settings.historyUpcoming ||
    settings.historyToday ||
    settings.riskNews
  );
}

export const SETTINGS_COOKIE = "scanner-settings";

const KEYS = Object.keys(defaultSettings) as (keyof Settings)[];

export function parseSettings(raw: string | undefined | null): Settings {
  if (!raw) return { ...defaultSettings };
  try {
    const text = raw.includes("%") ? decodeURIComponent(raw) : raw;
    const obj = JSON.parse(text) as Partial<Settings>;
    const out = { ...defaultSettings };
    for (const key of KEYS) {
      if (typeof obj[key] === "boolean") out[key] = obj[key];
    }
    return out;
  } catch {
    return { ...defaultSettings };
  }
}

export function enabledScans(settings: Settings): Set<ScanKind> {
  const enabled = new Set<ScanKind>();
  if (settings.scanGappers) enabled.add("gapper");
  if (settings.scanGainers) enabled.add("gainer");
  if (settings.scanLeaders) enabled.add("leader");
  return enabled;
}

export const SWITCHES: { key: keyof Settings; group: string; title: string; body: string }[] = [
  {
    key: "scanGappers",
    group: "The three morning scans",
    title: "Pre-market gappers",
    body: "Stocks that are up before the open, on strong volume.",
  },
  {
    key: "scanGainers",
    group: "The three morning scans",
    title: "Yesterday's top gainers",
    body: "The biggest winners from the last session.",
  },
  {
    key: "scanLeaders",
    group: "The three morning scans",
    title: "One-month leaders",
    body: "Stocks that have led over roughly the past month.",
  },
  {
    key: "openCheck",
    group: "After the open, and the extras",
    title: "After-the-open check",
    body: "Which of the morning gappers are holding their gains, and which are fading.",
  },
  {
    key: "trendArrows",
    group: "After the open, and the extras",
    title: "Trend arrows",
    body: "Hotter, steady, or cooling compared with about a week ago.",
  },
  {
    key: "pullbackBadge",
    group: "After the open, and the extras",
    title: "Pullback badges",
    body: "Shows when a stock has pulled back for a few days and is near its 9 or 21 EMA.",
  },
  {
    key: "watchlists",
    group: "After the open, and the extras",
    title: "Watchlists",
    body: "The Leading, Mediocre, and Small caps lists.",
  },
  {
    key: "marketHealth",
    group: "After the open, and the extras",
    title: "Market health",
    body: "SPY, QQQ, and how many liquid stocks are above the 50-day line.",
  },
  {
    key: "riskFactors",
    group: "Risk check",
    title: "Factor exposure",
    body: "How much the market, each sector, and today's themes have moved with oil, rates, inflation, the dollar, credit, the VIX, the Fed, and geopolitical risk.",
  },
  {
    key: "riskStress",
    group: "Risk check",
    title: "Past stress",
    body: "What those same groups did in past shocks, from 2008 through the April 2025 tariff week.",
  },
  {
    key: "riskScenarios",
    group: "Risk check",
    title: "What-if sliders",
    body: "A rough estimate if oil, inflation, the Fed, the 10-year, geopolitical risk, or the VIX jumps.",
  },
  {
    key: "riskVar",
    group: "Risk check",
    title: "Loss estimates",
    body: "A 1-day and 10-day loss that was only broken on the worst days, plus a simple model sketch.",
  },
  {
    key: "riskCorrelation",
    group: "Risk check",
    title: "Correlation and crowding",
    body: "Which groups have been moving together, and when today's themes share one force.",
  },
  {
    key: "riskLiquidity",
    group: "Risk check",
    title: "Liquidity",
    body: "How many days a typical position would take to sell in each name from today's themes.",
  },
  {
    key: "riskMacro",
    group: "Risk check",
    title: "Macro dashboard",
    body: "Oil, inflation, the Fed, the yield curve, credit, the VIX, the dollar, and geopolitical risk, plus a Calm, Watch, or Stormy reading.",
  },
  {
    key: "historyCoverage",
    group: "Market history",
    title: "What data we have",
    body: "Which years each free dataset covers, and what has no free source.",
  },
  {
    key: "historyMoves",
    group: "Market history",
    title: "Bears, corrections, and crash days",
    body: "Every 20% bear, 10% correction, 5% crash day, and 20% bull in the S&P history.",
  },
  {
    key: "historyChart",
    group: "Market history",
    title: "Long chart",
    body: "A chart from 1871 with the named events marked.",
  },
  {
    key: "historyEvents",
    group: "Market history",
    title: "Event catalog",
    body: "The cause of each named move, in plain words, with the source.",
  },
  {
    key: "historyPlaybook",
    group: "Market history",
    title: "How the market usually reacts",
    body: "The median and worst move for each kind of cause, and what held up.",
  },
  {
    key: "historyDaily",
    group: "Market history",
    title: "Day-by-day reactions",
    body: "How the market moved on Fed days, oil-shock days, elections, and CPI months.",
  },
  {
    key: "historyUpcoming",
    group: "Market history",
    title: "Upcoming",
    body: "Scheduled events in the next two weeks, and how similar days have gone.",
  },
  {
    key: "historyToday",
    group: "Market history",
    title: "Why the market moved",
    body: "Tags the latest session with the events that landed on that day.",
  },
  {
    key: "riskNews",
    group: "Risk check",
    title: "Market news and how it affects",
    body: "US headlines from the last two days, tagged by cause, with a rough guide from past reactions. feature.risk_news",
  },
];
