import { describe, expect, it } from "vitest";
import { featureFlags, ntfyTopic, readScannerConfig, switchOn } from "../lib/config";
import {
  median,
  rankThemeStrength,
  themePhase,
  windowReturn,
  WEEK_DAYS,
  MONTH_DAYS,
} from "../lib/theme-strength";

/** 22 closes. Index 0 is 21 sessions back, index 16 is 5 sessions back, index 21 is now. */
function series(monthBase: number, weekBase: number, now: number): number[] {
  const closes = Array.from({ length: MONTH_DAYS + 1 }, () => monthBase);
  closes[closes.length - 1 - WEEK_DAYS] = weekBase;
  closes[closes.length - 1] = now;
  return closes;
}

describe("theme strength", () => {
  it("uses the middle stock, not the average", () => {
    expect(median([])).toBeNull();
    expect(median([0.4])).toBeCloseTo(0.4);
    expect(median([0.1, 0.4, 0.1])).toBeCloseTo(0.1);
    expect(median([0.1, 0.2, 0.3, 0.8])).toBeCloseTo(0.25);

    const rows = rankThemeStrength([
      {
        id: "ai-chips",
        name: "AI chips",
        stocks: [
          { spark: series(100, 100, 110) },
          { spark: series(100, 100, 110) },
          { spark: series(100, 100, 140) },
        ],
      },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].count).toBe(3);
    expect(rows[0].weekPct).toBeCloseTo(0.1);
    expect(rows[0].monthPct).toBeCloseTo(0.1);
    expect(rows[0].weekPct).not.toBeCloseTo(0.2);
  });

  it("ranks the strongest week first", () => {
    const rows = rankThemeStrength([
      { id: "defense", name: "Defense", stocks: [{ spark: series(100, 100, 102) }, { spark: series(100, 100, 102) }] },
      { id: "nuclear", name: "Nuclear", stocks: [{ spark: series(100, 100, 108) }, { spark: series(100, 100, 106) }] },
    ]);
    expect(rows.map((row) => row.name)).toEqual(["Nuclear", "Defense"]);
    expect(rows[0].weekPct).toBeCloseTo(0.07);
  });

  it("calls a week heating up when it beats a typical week of the month", () => {
    // +8% this week and +21% this month. The raw week is smaller, but a
    // typical week of that month is +5%, so this week is heating up.
    expect(0.08).toBeLessThan(0.21);
    expect(themePhase(0.08, 0.21)).toBe("heating");
    expect(themePhase(0.02, 0.21)).toBe("cooling");
    expect(themePhase(0.055, 0.21)).toBe("steady");

    const now = 121;
    const rows = rankThemeStrength([
      {
        id: "nuclear",
        name: "Nuclear",
        stocks: [{ spark: series(100, now / 1.08, now) }, { spark: series(100, now / 1.08, now) }],
      },
    ]);
    expect(rows[0].weekPct).toBeCloseTo(0.08);
    expect(rows[0].monthPct).toBeCloseTo(0.21);
    expect(rows[0].phase).toBe("heating");
  });

  it("skips a stock that does not have a month of closes", () => {
    expect(windowReturn([10, 11], WEEK_DAYS)).toBeNull();
    expect(windowReturn([10, 0, 1, 1, 1, 1, 6], WEEK_DAYS)).toBeNull();
    expect(windowReturn([10, 10, 10, 10, 10, 11], WEEK_DAYS)).toBeCloseTo(0.1);

    const rows = rankThemeStrength([
      {
        id: "space",
        name: "Space",
        stocks: [{ spark: [1, 2, 3] }, { spark: series(50, 50, 55) }],
      },
      { id: "empty", name: "Empty", stocks: [{ spark: [1, 2, 3] }] },
    ]);
    expect(rows.map((row) => row.name)).toEqual(["Space"]);
    expect(rows[0].count).toBe(1);
    expect(rows[0].weekPct).toBeCloseTo(0.1);
  });
});

describe("config switches", () => {
  it("keeps a missing switch on and turns off only the one set to false", () => {
    expect(switchOn({}, "themeStrength")).toBe(true);
    expect(switchOn({ themeStrength: true }, "themeStrength")).toBe(true);
    expect(switchOn({ themeStrength: false }, "themeStrength")).toBe(false);
    expect(switchOn({ themeStrength: false }, "avwapPullbacks")).toBe(true);
    expect(switchOn({ avwapPullbacks: false }, "themeStrength")).toBe(true);
    expect(featureFlags({ themeStrength: false }).avwapPullbacks).toBe(true);
    expect(featureFlags({ avwapPullbacks: false }).themeStrength).toBe(true);
    expect(ntfyTopic({})).toBe("");
    expect(ntfyTopic({ ntfyTopic: "  nick-avwap  " })).toBe("nick-avwap");
    expect(ntfyTopic({ ntfyTopic: 12 })).toBe("");

    const saved = readScannerConfig();
    expect(saved.keeper).toBe(true);
    expect(saved.watchdog).toBe(true);
    expect(saved.themeStrength).toBe(true);
    expect(saved.avwapPullbacks).toBe(true);
    expect(saved.ntfyTopic).toBe("");
  });
});
