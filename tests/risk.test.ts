import { existsSync, readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { buildRiskReport, crowdingNote, readWeather } from "../lib/risk/build";
import { excelSerialToIso, parseGprWorkbook, readBiffNumbers } from "../lib/risk/gpr";
import {
  cpiSurprises,
  daysToExit,
  historicalVarEs,
  monteCarloVarEs,
  ols,
  pearson,
  scenarioImpact,
  themeStretchReturn,
  windowReturn,
} from "../lib/risk/math";
import type { Point, RiskInput } from "../lib/risk/types";
import {
  clampEstimate,
  factorChip,
  plainDay,
  plainSpan,
  riskMoveTone,
  scenarioEstimate,
  stressBarWidth,
  tenYearPercent,
  themeOmissions,
  whatIfShock,
} from "../lib/risk/desk";
import { parseSettings } from "../lib/settings";

function monthEnd(index: number): string {
  return new Date(Date.UTC(2018, index + 1, 0)).toISOString().slice(0, 10);
}

function fromReturns(returns: number[]): Point[] {
  let price = 100;
  const points: Point[] = [{ date: monthEnd(0), value: price }];
  returns.forEach((value, index) => {
    price *= 1 + value;
    points.push({ date: monthEnd(index + 1), value: price });
  });
  return points;
}

function fromChanges(changes: number[], start = 2): Point[] {
  let level = start;
  const points: Point[] = [{ date: monthEnd(0), value: level }];
  changes.forEach((value, index) => {
    level += value;
    points.push({ date: monthEnd(index + 1), value: level });
  });
  return points;
}

function emptyMacro(): RiskInput["macro"] {
  return { oil: [], cpi: [], fed: [], y10: [], y2: [], dollar: [], credit: [], vix: [], gpr: [] };
}

describe("risk math", () => {
  it("recovers a known regression", () => {
    const y: number[] = [];
    const x: number[][] = [];
    for (let i = 0; i < 40; i++) {
      const a = Math.sin(i);
      const b = (i % 5) - 2;
      x.push([a, b]);
      y.push(0.5 + 2 * a - 1 * b);
    }
    const fit = ols(y, x);
    expect(fit).not.toBeNull();
    expect(fit?.intercept).toBeCloseTo(0.5, 6);
    expect(fit?.beta[0]).toBeCloseTo(2, 6);
    expect(fit?.beta[1]).toBeCloseTo(-1, 6);
  });

  it("measures the historical tail", () => {
    const returns = [...Array(95).fill(0.01), -0.05, -0.06, -0.07, -0.08, -0.09];
    const tail = historicalVarEs(returns, 0.95);
    expect(tail?.varLoss).toBeCloseTo(0.05, 6);
    expect(tail?.esLoss).toBeCloseTo((0.05 + 0.06 + 0.07 + 0.08 + 0.09) / 5, 6);
    const wider = historicalVarEs(returns, 0.99);
    expect(wider && tail && wider.varLoss >= tail.varLoss).toBe(true);
  });

  it("repeats a seeded model draw", () => {
    const daily = Array.from({ length: 80 }, (_, i) => Math.sin(i) * 0.01);
    const first = monteCarloVarEs(daily, 10, 0.95, 400, 7);
    const second = monteCarloVarEs(daily, 10, 0.95, 400, 7);
    expect(first?.varLoss).toBeCloseTo(second?.varLoss ?? -1, 8);
    const oneDay = monteCarloVarEs(daily, 1, 0.95, 400, 7);
    expect(first && oneDay && first.varLoss > oneDay.varLoss).toBe(true);
  });

  it("correlates identical series and rejects a flat one", () => {
    expect(pearson([1, 2, 3, 4, 5], [2, 4, 6, 8, 10])).toBeCloseTo(1, 6);
    expect(pearson([1, 2, 3, 4, 5], [5, 4, 3, 2, 1])).toBeCloseTo(-1, 6);
    expect(pearson([1, 1, 1, 1, 1], [1, 2, 3, 4, 5])).toBeNull();
  });

  it("reads a window return and a late start", () => {
    const points = [
      { date: "2020-02-19", value: 100 },
      { date: "2020-03-02", value: 90 },
      { date: "2020-03-23", value: 70 },
    ];
    expect(windowReturn(points, "2020-02-19", "2020-03-23").ret).toBeCloseTo(-0.3, 6);
    expect(windowReturn(points, "2019-01-01", "2020-03-23").reason).toBe("late");
  });

  it("turns dollar volume into days to exit", () => {
    expect(daysToExit(1_000_000)).toBeCloseTo(1, 6);
    expect(daysToExit(0)).toBeNull();
  });

  it("applies a slider only where a factor exists", () => {
    const hit = scenarioImpact({ oil: 0.5, rates: -0.2 }, { oil: 0.2, inflation: 0, fed: 0, rates: 0.5, gpr: 0, vix: 0 });
    expect(hit.impact).toBeCloseTo(0.5 * 0.2 + -0.2 * 0.5, 6);
    expect(hit.missing).toEqual([]);
    const partial = scenarioImpact({ oil: 0.5 }, { oil: 0, inflation: 0, fed: 0.25, rates: 0, gpr: 0, vix: 0 });
    expect(partial.missing).toEqual(["fed"]);
    expect(partial.impact).toBe(0);
  });

  it("lags the CPI surprise to the release month", () => {
    let level = 100;
    const cpi: Point[] = [];
    for (let i = 0; i < 24; i++) {
      level *= 1 + (i === 18 ? 0.008 : 0.002);
      cpi.push({ date: monthEnd(i), value: level });
    }
    const surprises = cpiSurprises(cpi);
    const spike = surprises.reduce((best, row) => (row.surprise > best.surprise ? row : best));
    expect(spike.surprise).toBeCloseTo(0.6, 1);
    expect(spike.month).toBe(monthEnd(19).slice(0, 7));
  });
});

describe("risk report", () => {
  it("recovers betas, a stress loss, and a crowding note", () => {
    const n = 48;
    const market = Array.from({ length: n }, (_, i) => 0.01 * Math.sin(i / 2));
    const oil = Array.from({ length: n }, (_, i) => 0.02 * ((i % 5) - 2));
    const rates = Array.from({ length: n }, (_, i) => 0.15 * ((i % 4) - 1.5));
    const mix = market.map((value, i) => 1.2 * value + 0.4 * oil[i] - 0.2 * rates[i]);
    const crowded = market.map((value, i) => 0.8 * value + 0.5 * oil[i]);
    const input: RiskInput = {
      asOf: "2022-01-31",
      ranAt: "2022-02-01T00:00:00.000Z",
      prices: {
        SPY: fromReturns(market),
        XLE: fromReturns(mix),
        AAA: fromReturns(crowded),
        BBB: fromReturns(crowded),
        CCC: fromReturns(crowded),
        DDD: fromReturns(crowded),
      },
      macro: { ...emptyMacro(), oil: fromReturns(oil), y10: fromChanges(rates, 3) },
      baskets: [
        { id: "spy", name: "US market", kind: "index", symbols: ["SPY"] },
        { id: "xle", name: "Energy", kind: "sector", symbols: ["XLE"] },
        { id: "software", name: "Software", kind: "theme", symbols: ["AAA", "BBB"] },
        { id: "biotech", name: "Biotech", kind: "theme", symbols: ["CCC", "DDD"] },
      ],
      liquidity: [{ symbol: "AAA", name: "Aaa", theme: "Software", dollarVolume: 50_000_000 }],
      sources: [],
      warnings: [],
    };
    const report = buildRiskReport(input);
    const energy = report.betas.find((row) => row.id === "xle");
    expect(energy?.betas.market).toBeCloseTo(1.2, 2);
    expect(energy?.betas.oil).toBeCloseTo(0.4, 2);
    expect(energy?.betas.rates).toBeCloseTo(-0.2, 2);
    const spy = report.betas.find((row) => row.id === "spy");
    expect(spy?.betas.market).toBeCloseTo(1, 2);
    expect(report.crowding).toMatch(/Software and Biotech/);
    expect(report.crowding).toMatch(/oil/);
    expect(report.liquidity[0].days).toBeCloseTo(100_000 / (0.1 * 50_000_000), 6);
    expect(report.loss.find((row) => row.id === "spy")?.hist.d1_95).not.toBeNull();
  });

  it("names the weather from the VIX and an inverted curve", () => {
    expect(readWeather({ vix: 30, vixMonth: 0, curve: 0.4, credit: null, creditMonth: null, oilMonth: 0, gpr: 100, gprMonth: 0, gprAverage: 100, dollarMonth: 0 }).label).toBe("Stormy");
    expect(readWeather({ vix: 19, vixMonth: 0, curve: 0.4, credit: null, creditMonth: null, oilMonth: 0, gpr: 100, gprMonth: 0, gprAverage: 100, dollarMonth: 0 }).label).toBe("Watch");
    expect(readWeather({ vix: 13, vixMonth: 0, curve: 0.5, credit: 1, creditMonth: 0, oilMonth: 0, gpr: 100, gprMonth: 0, gprAverage: 100, dollarMonth: 0 }).label).toBe("Calm");
    const calm = { vix: 13, vixMonth: 0, curve: 0.5, oilMonth: 0, gpr: 100, gprMonth: 0, gprAverage: 100, dollarMonth: 0 };
    const missingCredit = readWeather({ ...calm, credit: null, creditMonth: null });
    expect(missingCredit.label).toBe("Calm");
    expect(missingCredit.reasons.join(" ")).not.toMatch(/credit/i);
    expect(readWeather({ ...calm, credit: 3, creditMonth: 0.4 }).label).toBe("Stormy");
    expect(crowdingNote([{ name: "Software", betas: { market: 1 } }])).toMatch(/fewer than two/);
  });
});

describe("geopolitical workbook", () => {
  it("reads a BIFF number and an Excel date", () => {
    expect(excelSerialToIso(44927)).toBe("2023-01-01");
    const payload = Buffer.alloc(14);
    payload.writeUInt16LE(4, 0);
    payload.writeUInt16LE(1, 2);
    payload.writeDoubleLE(150.5, 6);
    const header = Buffer.alloc(4);
    header.writeUInt16LE(0x0203, 0);
    header.writeUInt16LE(14, 2);
    const cells = readBiffNumbers(Buffer.concat([header, payload]));
    expect(cells.get("4:1")).toBeCloseTo(150.5, 4);
  });

  it("reads the downloaded GPR file when it is on disk", () => {
    if (!existsSync("/tmp/gpr.xls")) return;
    const points = parseGprWorkbook(readFileSync("/tmp/gpr.xls"));
    expect(points.length).toBeGreaterThan(200);
    expect(points[points.length - 1].value).toBeGreaterThan(50);
    expect(points[points.length - 1].date.startsWith("20")).toBe(true);
  });
});

describe("theme stretch", () => {
  const ends = (start: string, end: string, from: number, to: number) => [
    { date: start, value: from },
    { date: end, value: to },
  ];

  it("uses the median when one member skews the stretch", () => {
    const result = themeStretchReturn(
      [
        { symbol: "AAA", points: ends("2020-02-19", "2020-03-23", 100, 90) },
        { symbol: "BBB", points: ends("2020-02-19", "2020-03-23", 100, 97) },
        { symbol: "CCC", points: ends("2020-02-19", "2020-03-23", 100, 140) },
        { symbol: "DDD", points: [] },
        { symbol: "EEE", points: ends("2021-04-15", "2021-06-01", 50, 40) },
      ],
      "2020-02-19",
      "2020-03-23",
    );
    expect(result.n).toBe(3);
    expect(result.method).toBe("median");
    expect(result.outlier).toBe("CCC");
    expect(result.ret).toBeCloseTo(-0.03, 4);
    expect(result.ret).not.toBeCloseTo((-0.1 + -0.03 + 0.4) / 3, 2);
  });

  it("leaves the theme off when fewer than 3 members covered the stretch", () => {
    const result = themeStretchReturn(
      [
        { symbol: "INSM", points: ends("2008-09-15", "2009-03-09", 5.88, 9) },
        { symbol: "MRNA", points: ends("2018-12-07", "2020-03-23", 20, 26) },
      ],
      "2008-09-15",
      "2009-03-09",
    );
    expect(result.ret).toBeNull();
    expect(result.n).toBe(1);
  });

  it("notes a theme once when it is left off every shock", () => {
    const cell = (name: string, ret: number | null) => ({ name, kind: "theme", ret });
    const notes = themeOmissions([
      { cells: [cell("Software", null), cell("Biotech", null)] },
      { cells: [cell("Software", -0.03), cell("Biotech", null)] },
      { cells: [cell("Software", -0.2), cell("Biotech", null)] },
    ]);
    expect(notes.always).toEqual(["Biotech"]);
    expect(notes.byEvent).toEqual([["Software"], [], []]);
  });
});

describe("risk desk", () => {
  it("uses one 80% scale for stress bars", () => {
    expect(stressBarWidth(-0.8)).toBe(100);
    expect(stressBarWidth(-0.4)).toBeCloseTo(50, 5);
    expect(stressBarWidth(0.086)).toBeCloseTo(10.75, 1);
    expect(factorChip("oil", 0.42)?.level).toBe("high");
    expect(factorChip("oil", 0.42)?.arrow).toBe("↑");
    expect(factorChip("credit", undefined)).toBeNull();
  });

  it("reads the 10-year yield and not the word 10-year", () => {
    expect(tenYearPercent("10-year 4.93%, 2-year 4.74%")).toBeCloseTo(4.93, 2);
    expect(tenYearPercent("+0.19 points. 10-year 4.93%, 2-year 4.74%")).toBeCloseTo(4.93, 2);
    const shock = whatIfShock({
      oilNow: 83.38,
      oilLevel: 95,
      cpiSurprisePp: 0.3,
      fedBps: 0,
      y10Now: 4.93,
      y10Level: 4.4,
      gprExtraPoints: 30,
      vixNow: 22,
      vixLevel: 25,
    });
    expect(shock.rates).toBeCloseTo(4.4 - 4.93, 4);
    expect(shock.rates).toBeGreaterThan(-1);
    expect(shock.oil).toBeCloseTo(95 / 83.38 - 1, 4);
    expect(shock.fed).toBe(0);
    expect(shock.vix).toBeCloseTo(3, 4);
    expect(shock.inflation).toBeCloseTo(0.3, 4);
    expect(shock.gpr).toBe(30);
  });

  it("keeps the example what-if sane and in the same direction for the indexes", () => {
    const shock = whatIfShock({
      oilNow: 78.4,
      oilLevel: 95,
      cpiSurprisePp: 0.3,
      fedBps: 0,
      y10Now: 4.1,
      y10Level: 4.4,
      gprExtraPoints: 30,
      vixNow: 19.8,
      vixLevel: 25,
    });
    const marketBetas = { vix: -0.008, oil: -0.12, rates: -0.03, gpr: -0.0004, inflation: -0.02 };
    const marketMove = scenarioImpact(marketBetas, shock).impact;
    const spy = scenarioEstimate({ market: 1 }, shock, marketMove, "index");
    const qqq = scenarioEstimate({ market: 1.2, oil: -0.05 }, shock, marketMove, "index");
    const iwm = scenarioEstimate({ market: 1.1, oil: 2 }, shock, marketMove, "index");
    expect(spy.impact).toBeLessThan(0);
    expect(qqq.impact).toBeLessThan(0);
    expect(iwm.impact).toBeLessThan(0);
    expect(spy.impact).toBeGreaterThanOrEqual(-0.15);
    expect(qqq.impact).toBeGreaterThanOrEqual(-0.15);
    expect(iwm.impact).toBeGreaterThanOrEqual(-0.15);
    expect(clampEstimate(1.21)).toEqual({ impact: 0.15, capped: true });
    expect(clampEstimate(-0.4)).toEqual({ impact: -0.15, capped: true });
  });

  it("colors a change by whether it adds risk", () => {
    expect(riskMoveTone("vix", 2.5, 1, 4)).toBe("risk");
    expect(riskMoveTone("gpr", -5.4, 5, 15)).toBe("relief");
    expect(riskMoveTone("oil", -0.199, 0.05, 0.12)).toBe("relief");
    expect(riskMoveTone("oil", 0.15, 0.05, 0.12)).toBe("risk-strong");
    expect(riskMoveTone("rates", 0.02, 0.1, 0.3)).toBe("flat");
    expect(plainSpan("2024-11-05", "2024-11-06")).toBe("Nov 5 to Nov 6, 2024");
    expect(plainDay("2026-12-09")).toBe("Wed, Dec 9");
  });
});

describe("settings", () => {
  it("keeps the risk switches on when an older cookie omits them", () => {
    const settings = parseSettings(JSON.stringify({ scanGappers: false }));
    expect(settings.scanGappers).toBe(false);
    expect(settings["feature.risk_factors"]).toBe(true);
    expect(settings["feature.risk_weather"]).toBe(true);
    expect(settings["feature.risk_main_summary"]).toBe(true);
  });
});
