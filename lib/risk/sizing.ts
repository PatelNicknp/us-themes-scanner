import type { HealthLabel } from "../types";
import type { Weather } from "./types";

/**
 * Research-only size map. Edit these numbers in one place.
 * Calm on the weather card is Clear here. Watch stays Watch. Stormy is Storm.
 * A Weak market-health reading steps the size down one notch.
 */
export const SIZE_TABLE = {
  full: { word: "Full", fraction: 1, riskPct: 1 },
  half: { word: "Half", fraction: 0.5, riskPct: 0.5 },
  quarter: { word: "Quarter", fraction: 0.25, riskPct: 0.25 },
  sit: { word: "Sit out", fraction: 0, riskPct: 0 },
} as const;

export interface SizePlan {
  word: "Full" | "Half" | "Quarter" | "Sit out";
  fraction: number;
  risk: string;
  steppedDown: boolean;
  weatherWord: string;
  line: string;
}

const ORDER = ["full", "half", "quarter", "sit"] as const;

export function sizeFor(weather: Weather["label"], health: HealthLabel | null): SizePlan {
  let index = weather === "Calm" ? 0 : weather === "Watch" ? 1 : 2;
  const weatherWord = index === 0 ? "Full" : index === 1 ? "Half" : "Quarter";
  const steppedDown = health === "Weak" && index < 3;
  if (steppedDown) index += 1;
  const row = SIZE_TABLE[ORDER[index]];
  const stepBit = steppedDown ? ` Weather is ${weather} (${weatherWord.toLowerCase()}), and weak market health steps it down one more.` : ` Weather is ${weather}.`;
  const risk = row.fraction === 0 ? "Sit the day out." : `risk about ${row.riskPct}% of your account per trade`;
  return {
    word: row.word,
    fraction: row.fraction,
    risk,
    steppedDown,
    weatherWord,
    line: `Size: ${row.word}${row.fraction ? ` (about ${Math.round(row.fraction * 100)}% of normal)` : ""}.${stepBit} ${risk}`,
  };
}
