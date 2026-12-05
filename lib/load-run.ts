import { featureFlags, readScannerConfig } from "./config";
import { exampleRun } from "./example";
import { defaultSettings } from "./settings";
import type { HistoryReport } from "./history/types";
import type { NewsReport } from "./news/types";
import type { RiskReport } from "./risk/types";
import { readLatest, readMarketHistory, readNews, readRisk, readStatus } from "./storage";
import type { FeatureFlags, Run, Settings, StatusFile } from "./types";

export async function loadRun(): Promise<Run> {
  return (await readLatest()) ?? exampleRun();
}

/** Switches are read in the browser. The static pages start from the defaults. */
export async function loadSettings(): Promise<Settings> {
  return { ...defaultSettings };
}

/** config.json switches. Read when the page is built, not from the settings cookie. */
export function loadFeatures(): FeatureFlags {
  return featureFlags(readScannerConfig());
}

export async function loadStatus(): Promise<StatusFile | null> {
  return readStatus();
}

export async function loadRisk(): Promise<RiskReport | null> {
  return readRisk();
}

export async function loadMarketHistory(): Promise<HistoryReport | null> {
  return readMarketHistory();
}

export async function loadNews(): Promise<NewsReport | null> {
  return readNews();
}
