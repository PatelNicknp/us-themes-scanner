import type { HealthLabel } from "../types";
import type { Weather } from "./types";

/**
 * Research-only size map. Edit these numbers in one place.
 * Calm on the weather card is Clear here. Watch stays Watch. Stormy is Storm.
 * A Weak market-health reading steps the size down one notch.
 */
export const SIZE_TABLE = {
  calm: { word: "Clear", fraction: 1, risk: "about 1% of the account at risk" },
  watch: { word: "Watch", fraction: 0.5, risk: "about 0.5% of the account at risk" },
  stormy: { word: "Storm", fraction: 0.25, risk: "about 0.25% of the account, or sit out" },
} as const;

export interface SizePlan {
  word: "Clear" | "Watch" | "Storm";
  fraction: number;
  risk: string;
  steppedDown: boolean;
  line: string;
}

const ORDER = ["calm", "watch", "stormy"] as const;

export function sizeFor(weather: Weather["label"], health: HealthLabel | null): SizePlan {
  let index = weather === "Calm" ? 0 : weather === "Watch" ? 1 : 2;
  const steppedDown = health === "Weak" && index < 2;
  if (steppedDown) index += 1;
  const row = SIZE_TABLE[ORDER[index]];
  const healthBit = health ? ` Market health is ${health}.` : "";
  const stepBit = steppedDown ? " Weak health steps the size down one notch." : "";
  return {
    word: row.word,
    fraction: row.fraction,
    risk: row.risk,
    steppedDown,
    line: `${row.word}: use about ${Math.round(row.fraction * 100)}% of a normal position, with ${row.risk}.${healthBit}${stepBit} Research only. This is not advice.`,
  };
}
