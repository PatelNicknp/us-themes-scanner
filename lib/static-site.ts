import { readFileSync } from "fs";
import { exampleRun } from "./example";
import { present } from "./present";
import { defaultSettings } from "./settings";
import { latestPath } from "./storage";
import type { Run } from "./types";

/** The saved scan, or the labeled example when no scan has been written yet. */
export function readRunSync(): Run {
  try {
    const run = JSON.parse(readFileSync(latestPath, "utf8")) as Run;
    if (!run || !Array.isArray(run.stocks)) return exampleRun();
    return run;
  } catch {
    return exampleRun();
  }
}

/**
 * One static page per theme the home page can link to with the switches on.
 * The export is built from the saved scan, so these paths exist with no server.
 */
export function themePageParams(run: Run = readRunSync()): { id: string }[] {
  return present(run, defaultSettings).themes.map((theme) => ({ id: theme.id }));
}
