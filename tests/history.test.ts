import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { classifyFed, cpiBucket, fedOutcome, presidentialElection } from "../lib/history/classify";
import { detectCrashes, detectDrawdowns } from "../lib/history/moves";
import { buildHistoryReport } from "../lib/history/report";
import { summarize } from "../lib/history/stats";
import { CAUSE_CATEGORIES } from "../lib/history/types";
import type { Point } from "../lib/risk/types";

function series(values: number[], start = "2020-01-01"): Point[] {
  return values.map((value, index) => {
    const date = new Date(Date.UTC(2020, 0, 1 + index)).toISOString().slice(0, 10);
    return { date: start === "2020-01-01" ? date : date, value };
  });
}

describe("market history", () => {
  it("finds a bear, a correction, a bull, and a crash day", () => {
    const points = series([100, 130, 110, 100, 90, 80, 100, 130, 160]);
    const moves = detectDrawdowns(points, "day", "test");
    const bear = moves.find((move) => move.kind === "bear");
    expect(bear?.depth).toBeCloseTo(80 / 130 - 1, 4);
    expect(bear?.recovery).toBe(points[7].date);
    const bull = moves.find((move) => move.kind === "bull");
    expect(bull && bull.depth).toBeGreaterThanOrEqual(0.2);

    const dip = series([100, 110, 96, 112]);
    const correction = detectDrawdowns(dip, "day", "test").find((move) => move.kind === "correction");
    expect(correction).toBeTruthy();
    expect(detectDrawdowns(dip, "day", "test").some((move) => move.kind === "bear")).toBe(false);

    const crashes = detectCrashes(series([100, 94, 100]), "test");
    expect(crashes).toHaveLength(1);
    expect(crashes[0].depth).toBeCloseTo(-0.06, 4);
    expect(crashes[0].recoverySessions).toBe(1);
  });

  it("summarizes a known sample and classifies a Fed day", () => {
    const stats = summarize([0.02, -0.04, 0.01, -0.01]);
    expect(stats.median).toBeCloseTo(0, 6);
    expect(stats.hitRate).toBe(0.5);
    expect(stats.worst).toBe(-0.04);
    const hike = classifyFed(4, 4.25, 0.02);
    expect(hike).toEqual({ action: "hike", sizeBp: 25, surprise: "as expected" });
    expect(fedOutcome(hike)).toBe("Fed hikes 25bp as expected");
    const hawk = classifyFed(4, 4.25, 0.08);
    expect(hawk.surprise).toBe("hawkish");
    expect(classifyFed(4, 4, -0.08).action).toBe("hold");
    expect(classifyFed(4, 4, -0.08).surprise).toBe("dovish");
    expect(cpiBucket(0.25)).toMatch(/hotter/);
    expect(cpiBucket(-0.3)).toMatch(/cooler/);
  });

  it("knows election day", () => {
    expect(presidentialElection(2024)).toBe("2024-11-05");
    expect(presidentialElection(2020)).toBe("2020-11-03");
    expect(presidentialElection(2016)).toBe("2016-11-08");
    expect(presidentialElection(2023)).toBeNull();
  });

  it("links an oil shock to a plain history line", () => {
    const spx = series([100, 100, 90, 80, 70, 90, 100, 110]);
    const report = buildHistoryReport({
      builtAt: "2026-12-01T00:00:00.000Z",
      today: "2026-12-01",
      shiller: [],
      spx,
      assets: [{ id: "xle", name: "Energy", points: series([100, 100, 110, 120, 130, 120, 110, 100]) }],
      catalog: [
        {
          id: "oil-1",
          name: "Oil shock",
          category: "oil",
          start: spx[1].date,
          end: spx[4].date,
          cause: "A test shock.",
          source: "Test",
          url: "https://example.com",
        },
      ],
      meetings: [],
      oil: [],
      cpiSurprises: [],
      gpr: [],
      elections: [],
      upcoming: [],
      coverage: [],
      gaps: [],
      recessions: [],
    });
    expect(report.events[0].spx).toBeLessThan(0);
    expect(report.links.oil).toMatch(/1 past oil shock/);
    expect(report.events[0].assets.find((asset) => asset.name === "Energy")?.ret).toBeGreaterThan(0);
  });

  it("keeps the catalog sourced and free of made-up returns", () => {
    const file = JSON.parse(readFileSync("data/history/events.json", "utf8")) as {
      events: { category: string; cause: string; url: string; source: string; start: string; end: string; ret?: number }[];
    };
    expect(file.events.length).toBeGreaterThan(20);
    for (const event of file.events) {
      expect(CAUSE_CATEGORIES).toContain(event.category);
      expect(event.cause.length).toBeGreaterThan(20);
      expect(event.url.startsWith("https://")).toBe(true);
      expect(event.source.length).toBeGreaterThan(3);
      expect(event.start <= event.end).toBe(true);
      expect(event.ret).toBeUndefined();
    }
  });
});
