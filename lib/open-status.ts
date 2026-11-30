import type { OpenStatus } from "./types";

/**
 * Holding: still up, and still keeping most of the premarket gain.
 * Fading: back to flat, red, or most of the gap is gone.
 * Mixed: still green, but a chunk of the gap has been given back.
 */
export function classifyOpen(premarketGapPct: number, nowPct: number): OpenStatus {
  if (!(premarketGapPct > 0)) return "fading";
  const kept = nowPct / premarketGapPct;
  if (nowPct <= 0 || kept < 0.35) return "fading";
  if (kept >= 0.6) return "holding";
  return "mixed";
}
