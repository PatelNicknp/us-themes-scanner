import { buildThemes } from "./themes";
import { buildWatchlists } from "./watchlists";
import { enabledScans } from "./settings";
import type { Run, Settings, ThemeGroup, Watchlists } from "./types";

export interface ViewModel {
  run: Run;
  themes: ThemeGroup[];
  watchlists: Watchlists;
  settings: Settings;
  anyScanOn: boolean;
}

export function present(run: Run, settings: Settings): ViewModel {
  const enabled = enabledScans(settings);
  const themes = buildThemes(run.stocks, run.priorMembers, enabled);
  return {
    run,
    themes,
    watchlists: buildWatchlists(themes),
    settings,
    anyScanOn: enabled.size > 0,
  };
}

export function scansOffNote(settings: Settings): string | null {
  const off: string[] = [];
  if (!settings.scanGappers) off.push("pre-market gappers");
  if (!settings.scanGainers) off.push("yesterday's top gainers");
  if (!settings.scanLeaders) off.push("one-month leaders");
  if (!off.length) return null;
  if (off.length === 3) return "All three scans are turned off. Turn one on in Settings.";
  const list = off.length === 1 ? off[0] : `${off.slice(0, -1).join(", ")} and ${off[off.length - 1]}`;
  return `${capitalize(list)} ${off.length === 1 ? "is" : "are"} turned off. The list below uses the scans that are still on.`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
