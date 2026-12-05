import { readFileSync } from "fs";
import path from "path";
import type { FeatureFlags } from "./types";

/**
 * Same rule as the keeper: a missing switch stays on.
 * Only a JSON false turns that one switch off.
 */
export function switchOn(cfg: Record<string, unknown> | null | undefined, key: string): boolean {
  if (!cfg || !Object.prototype.hasOwnProperty.call(cfg, key)) return true;
  return cfg[key] !== false;
}

/** Blank, missing, or not a string means no phone alerts. */
export function ntfyTopic(cfg: Record<string, unknown> | null | undefined): string {
  const raw = cfg?.ntfyTopic;
  return typeof raw === "string" ? raw.trim() : "";
}

export function featureFlags(cfg: Record<string, unknown> | null | undefined): FeatureFlags {
  return {
    themeStrength: switchOn(cfg, "themeStrength"),
    avwapPullbacks: switchOn(cfg, "avwapPullbacks"),
  };
}

export function readScannerConfig(file = path.join(process.cwd(), "config.json")): Record<string, unknown> {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}
