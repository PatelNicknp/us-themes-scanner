import { cookies } from "next/headers";
import { exampleRun } from "./example";
import { parseSettings, SETTINGS_COOKIE } from "./settings";
import type { RiskReport } from "./risk/types";
import { readLatest, readRisk, readStatus } from "./storage";
import type { Run, Settings, StatusFile } from "./types";

export async function loadRun(): Promise<Run> {
  return (await readLatest()) ?? exampleRun();
}

export async function loadSettings(): Promise<Settings> {
  const jar = await cookies();
  return parseSettings(jar.get(SETTINGS_COOKIE)?.value);
}

export async function loadStatus(): Promise<StatusFile | null> {
  return readStatus();
}

export async function loadRisk(): Promise<RiskReport | null> {
  return readRisk();
}
