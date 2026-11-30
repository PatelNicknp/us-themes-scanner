import type { HealthLabel } from "./types";

export function healthLabel(spyAbove: boolean, qqqAbove: boolean, pctAbove50: number): HealthLabel {
  if (spyAbove && qqqAbove && pctAbove50 >= 50) return "Healthy";
  if ((!spyAbove && !qqqAbove) || pctAbove50 < 40) return "Weak";
  return "Mixed";
}

export function breadthCaption(pct: number): string {
  if (pct >= 50) return "More than half are above the line";
  return "Fewer than half are above the line";
}
