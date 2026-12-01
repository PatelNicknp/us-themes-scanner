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
  "feature.risk_weather": true,
  "feature.risk_factors": true,
  "feature.risk_stress": true,
  "feature.risk_whatif": true,
  "feature.risk_var": true,
  "feature.risk_correlation": true,
  "feature.risk_liquidity": true,
  "feature.risk_main_summary": true,
  "feature.risk_news": true,
  historyCoverage: true,
  historyMoves: true,
  historyEvents: true,
  historyPlaybook: true,
  historyChart: true,
  historyDaily: true,
  historyUpcoming: true,
  historyToday: true,
};

export function anyRiskOn(settings: Settings): boolean {
  return (
    settings["feature.risk_weather"] ||
    settings["feature.risk_factors"] ||
    settings["feature.risk_stress"] ||
    settings["feature.risk_whatif"] ||
    settings["feature.risk_var"] ||
    settings["feature.risk_correlation"] ||
    settings["feature.risk_liquidity"] ||
    settings["feature.risk_main_summary"] ||
    settings["feature.risk_news"] ||
    settings.historyCoverage ||
    settings.historyMoves ||
    settings.historyEvents ||
    settings.historyPlaybook ||
    settings.historyChart ||
    settings.historyDaily ||
    settings.historyUpcoming ||
    settings.historyToday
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
    key: "feature.risk_weather",
    group: "Risk check",
    title: "Risk weather",
    body: "The Calm, Watch, or Stormy summary and the market tiles.",
  },
  {
    key: "feature.risk_factors",
    group: "Risk check",
    title: "What they move with",
    body: "How sectors and themes usually move with rates, oil, and more.",
  },
  {
    key: "feature.risk_stress",
    group: "Risk check",
    title: "Past shocks",
    body: "How SPY, QQQ, and the themes held up in past bad stretches.",
  },
  {
    key: "feature.risk_whatif",
    group: "Risk check",
    title: "What-if guesses",
    body: "Sliders that sketch a rough move if oil, rates, or fear jump.",
  },
  {
    key: "feature.risk_var",
    group: "Risk check",
    title: "Bad-day risk",
    body: "A plain look at a 1-in-20 bad day, and a worse one.",
  },
  {
    key: "feature.risk_correlation",
    group: "Risk check",
    title: "Do they move together",
    body: "A heatmap of today's themes and SPY, plus a crowding note.",
  },
  {
    key: "feature.risk_liquidity",
    group: "Risk check",
    title: "Easy to get in and out",
    body: "Dollar volume and a simple rating for each theme.",
  },
  {
    key: "feature.risk_main_summary",
    group: "Risk check",
    title: "Risk check on the main page",
    body: "The compact Watch, Calm, or Stormy summary at the top of the main page.",
  },
  {
    key: "feature.risk_news",
    group: "Risk check",
    title: "Market news and how it affects",
    body: "US headlines from the last two days, tagged by cause, with a rough guide from past reactions.",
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
];
