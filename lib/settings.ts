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
};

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
];
