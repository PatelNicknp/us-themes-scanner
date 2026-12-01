import { describe, expect, it } from "vitest";
import { breadthSnapshot } from "../lib/risk/breadth";
import { morningLines } from "../lib/risk/brief";
import { parseReleaseRows } from "../lib/risk/calendar";
import { readWeather } from "../lib/risk/build";
import { oddsFromFutures, oddsFromTwoYear } from "../lib/risk/fed-odds";
import { pickThemeLeaders } from "../lib/risk/leaders";
import { volatilityRegime } from "../lib/risk/regime";
import { sectorRotation } from "../lib/risk/rotation";
import { seasonality } from "../lib/risk/season";
import { sizeFor } from "../lib/risk/sizing";
import { HEAT_CONFIG, themeHeatReading } from "../lib/risk/theme-heat";
import { buildReadings } from "../lib/risk/track";
import { factorChip, scenarioEstimate, whatIfShock, FACTOR_COLUMNS, estimateLabel, weakCreditNote } from "../lib/risk/desk";
import { eventPhrase, thisWeekBanner } from "../lib/risk/calendar";
import { releaseDayLine } from "../lib/risk/reactions";
import { scenarioImpact } from "../lib/risk/math";
import { weekSlot } from "../lib/risk/calendar";

describe("wider theme groups", () => {
  it("keeps true software names and drops share-class twins and ad platforms", () => {
    const rows = [
      { symbol: "GOOGL", name: "Alphabet Class A", industry: "Internet", price: 170, dollarVolume: 5_000_000_000 },
      { symbol: "GOOG", name: "Alphabet Class C", industry: "Internet", price: 171, dollarVolume: 2_000_000_000 },
      { symbol: "META", name: "Meta", industry: "Computer Software", price: 500, dollarVolume: 8_000_000_000 },
      { symbol: "MSFT", name: "Microsoft", industry: "Computer Software", price: 400, dollarVolume: 9_000_000_000 },
      { symbol: "CRWD", name: "CrowdStrike", industry: "Computer Software", price: 300, dollarVolume: 2_000_000_000 },
      { symbol: "APP", name: "AppLovin", industry: "Computer Software", price: 80, dollarVolume: 1_000_000_000 },
      { symbol: "LLY", name: "Eli Lilly", industry: "Major Pharmaceuticals", price: 800, dollarVolume: 4_000_000_000 },
    ];
    const software = pickThemeLeaders("Software", rows, ["META", "GOOGL"]);
    expect(software.map((row) => row.symbol)).toEqual(expect.arrayContaining(["MSFT", "CRWD"]));
    expect(software.map((row) => row.symbol)).not.toEqual(expect.arrayContaining(["META", "GOOG", "GOOGL", "APP"]));
    const biotech = pickThemeLeaders("Biotech", rows, ["LLY"]);
    expect(biotech.map((row) => row.symbol)).not.toContain("LLY");
  });
});

describe("Fed odds", () => {
  it("splits January futures into a hike and a hold", () => {
    const odds = oddsFromFutures(95.93, 3.88, "Wed, Dec 9");
    expect(odds?.source).toBe("futures");
    expect(odds?.hike).toBeGreaterThan(0.7);
    expect(odds?.hold).toBeGreaterThan(0.2);
    expect(odds?.cut).toBe(0);
    expect(odds?.line).toMatch(/hike/);
    expect(odds?.detail).toMatch(/Not CME FedWatch|not CME FedWatch|CME FedWatch did not answer/);
  });

  it("labels the 2-year stand-in", () => {
    const odds = oddsFromTwoYear(4.74, 3.88, "Wed, Dec 9");
    expect(odds?.source).toBe("two-year");
    expect(odds?.line).toMatch(/2-year proxy/);
  });

  it("treats the Fed slider as a surprise versus the expected move", () => {
    const shock = whatIfShock({
      oilNow: 80,
      oilLevel: 80,
      cpiSurprisePp: 0,
      fedBps: 0,
      expectedFedBps: 19,
      y10Now: 4,
      y10Level: 4,
      gprExtraPoints: 0,
      vixNow: 20,
      vixLevel: 20,
    });
    expect(shock.fed).toBeCloseTo(-0.19, 2);
  });

  it("gives SPY a loss on the stressed example", () => {
    const shock = whatIfShock({
      oilNow: 83.75,
      oilLevel: 95,
      cpiSurprisePp: 0.3,
      fedBps: 0,
      expectedFedBps: 19,
      y10Now: 4.93,
      y10Level: 5.4,
      gprExtraPoints: 30,
      vixNow: 22,
      vixLevel: 25,
    });
    expect(shock.rates).toBeGreaterThan(0);
    const marketMove = scenarioImpact(
      { rates: -0.024, vix: -0.0075, oil: 0.03, gpr: -0.0002, inflation: -0.001, fed: 0.002 },
      shock,
    ).impact;
    const spy = scenarioEstimate({ market: 1 }, shock, marketMove, "index");
    expect(spy.impact).toBeLessThan(0);
  });
});

describe("factor signs", () => {
  it("shows a down arrow when stocks fall as the VIX or credit stress rises", () => {
    expect(FACTOR_COLUMNS.find((column) => column.key === "credit")?.label).toBe("Credit stress");
    expect(factorChip("vix", -0.01)?.arrow).toBe("↓");
    expect(factorChip("credit", -0.05)?.arrow).toBe("↓");
    expect(factorChip("vix", 0.01)?.arrow).toBe("↑");
    expect(factorChip("credit", 0.89, 0.22)?.word).toBe("Some");
    expect(factorChip("credit", 0.89, 0.22)?.arrow).toBe("↑");
    expect(weakCreditNote(0.89, 0.22)).toMatch(/This link is weak/);
    expect(weakCreditNote(-0.6, -0.5)).toBeNull();
  });

  it("uses the correlation sign for the credit arrow and the note", () => {
    const up = factorChip("credit", -0.89, 0.19);
    expect(up?.word).toBe("Some");
    expect(up?.arrow).toBe("↑");
    expect(weakCreditNote(-0.89, 0.19)).toMatch(/tended to rise/);
    const down = factorChip("credit", 0.89, -0.19);
    expect(down?.word).toBe("Some");
    expect(down?.arrow).toBe("↓");
    expect(weakCreditNote(0.89, -0.19)).toBeNull();
    expect(Boolean(weakCreditNote(0.89, 0.19))).toBe(up?.arrow === "↑");
    expect(Boolean(weakCreditNote(0.89, -0.19))).toBe(down?.arrow === "↑");
  });
});

describe("clean event names", () => {
  it("turns the jobs release into a short name and a this-week banner", () => {
    expect(eventPhrase("jobs", "Jobs report, November 2026")).toBe("November jobs report");
    const events = [
      { date: "2026-12-02", name: "CRM earnings", kind: "earnings", source: "", typical: null },
      { date: "2026-12-04", name: "Jobs report, November 2026", kind: "jobs", source: "", typical: null },
    ];
    expect(thisWeekBanner(events, "2026-11-30")).toBe("Big news this week: jobs report on Fri, Dec 4.");
  });
});

describe("release day reactions", () => {
  it("does not treat a CPI month return as a release-day move", () => {
    const outcomes = [
      {
        id: "cpi-close",
        type: "CPI",
        outcome: "CPI close to the recent pace",
        n: 582,
        horizons: [
          { id: "day" as const, label: "That day", sessions: 0, median: null, average: null, hitRate: null, worst: null, best: null, n: 0 },
          { id: "month" as const, label: "That month", sessions: 21, median: 0.0089, average: 0.01, hitRate: 0.61, worst: -0.2, best: 0.2, n: 582 },
        ],
        others: [],
      },
    ];
    expect(releaseDayLine("cpi", outcomes)).toBeNull();
    expect(releaseDayLine("jobs", outcomes)).toBeNull();
    expect(releaseDayLine("claims", outcomes)).toBeNull();
  });
});

describe("capped what-if label", () => {
  it("says or more when the estimate hits the cap", () => {
    expect(estimateLabel(-0.15, true)).toBe("-15% or more");
    expect(estimateLabel(0.15, true)).toBe("+15% or more");
    expect(estimateLabel(-0.064, false)).toBe("-6.4%");
  });
});

describe("calendar weeks", () => {
  it("puts Dec 9 in next week when today is Monday Nov 30", () => {
    expect(weekSlot("2026-12-03", "2026-11-30")).toBe("this");
    expect(weekSlot("2026-12-09", "2026-11-30")).toBe("next");
    expect(weekSlot("2026-12-10", "2026-11-30")).toBe("next");
  });
});

describe("event calendar", () => {
  it("reads a BLS release row", () => {
    const rows = parseReleaseRows("November 2026 Dec. 10, 2026 08:30 AM");
    expect(rows[0]).toEqual({ period: "November 2026", date: "2026-12-10" });
  });
});

describe("trade size", () => {
  it("uses a full size when the weather is calm and steps down when health is weak", () => {
    expect(sizeFor("Calm", "Healthy").word).toBe("Full");
    expect(sizeFor("Calm", "Healthy").fraction).toBe(1);
    expect(sizeFor("Watch", "Mixed").word).toBe("Half");
    expect(sizeFor("Calm", "Weak").word).toBe("Half");
    expect(sizeFor("Watch", "Weak").word).toBe("Quarter");
    expect(sizeFor("Stormy", "Weak").word).toBe("Sit out");
    expect(sizeFor("Stormy", "Healthy").word).toBe("Quarter");
    expect(sizeFor("Watch", "Weak").line).toBe(
      "Size: Quarter (about 25% of normal). Weather is Watch (half), and weak market health steps it down one more. Risk about 0.25% of your account per trade",
    );
  });
});

describe("track record", () => {
  it("records what SPY did after each weather day", () => {
    const spy = Array.from({ length: 30 }, (_, index) => ({ date: `2026-01-${String(index + 1).padStart(2, "0")}`, value: 100 + index }));
    const vix = spy.map((point, index) => ({ date: point.date, value: index < 10 ? 14 : 22 }));
    const flat = spy.map((point) => ({ date: point.date, value: 4 }));
    const oil = spy.map((point) => ({ date: point.date, value: 70 }));
    const dollar = spy.map((point) => ({ date: point.date, value: 100 }));
    const built = buildReadings({
      spy,
      vix,
      y10: flat,
      y2: flat.map((point) => ({ ...point, value: 3.5 })),
      oil,
      dollar,
      gpr: [],
      hy: [],
      asOf: "2026-01-20",
      health: "Mixed",
      whatIfToday: "example",
    });
    expect(built.readings.length).toBeGreaterThan(5);
    expect(built.buckets.some((bucket) => bucket.n > 0 && bucket.day1 != null)).toBe(true);
    expect(built.readings.at(-1)?.whatIf).toBe("example");
    expect(built.readings[0].whatIf).toMatch(/weather only/);
  });
});

function climb(start: number, days: number, step: number) {
  return Array.from({ length: days }, (_, index) => ({ date: `2024-01-${String((index % 28) + 1).padStart(2, "0")}`, value: start + index * step }));
}

describe("sector rotation", () => {
  it("flags a fund that is up this week after a down month", () => {
    const dates = Array.from({ length: 40 }, (_, index) => `2024-03-${String(index + 1).padStart(2, "0")}`);
    const spy = dates.map((date, index) => ({ date, value: 100 + index }));
    const xle = dates.map((date, index) => ({ date, value: index < 30 ? 100 - index : 70 + (index - 30) * 3 }));
    const rows = sectorRotation({ XLE: xle }, spy);
    expect(rows[0]?.symbol).toBe("XLE");
    expect(rows[0]?.week).toBeGreaterThan(0);
  });
});

describe("breadth", () => {
  it("warns when SPY is near a high and most stocks are under the 50-day", () => {
    const weak = Array.from({ length: 60 }, (_, index) => 100 - index * 0.2);
    const spy = Array.from({ length: 63 }, (_, index) => 100 + index);
    const shot = breadthSnapshot(Array.from({ length: 40 }, () => ({ closes: weak })), spy);
    expect(shot.above50).not.toBeNull();
    expect(shot.above50 as number).toBeLessThan(0.45);
    expect(shot.warning).toMatch(/Breadth warning/);
  });
});

describe("theme crowding", () => {
  it("tags a theme too hot when price and the 5-day gain are stretched", () => {
    const points = Array.from({ length: 40 }, (_, index) => ({
      date: new Date(Date.UTC(2024, 0, 1 + index)).toISOString().slice(0, 10),
      value: index < 34 ? 100 : 100 * 1.06 ** (index - 33),
    }));
    const volumes = Array.from({ length: 40 }, (_, index) => (index === 39 ? 300 : 100));
    const heat = themeHeatReading("Software", [points], [volumes]);
    expect(heat.aboveEma).toBeGreaterThan(HEAT_CONFIG.aboveEma21);
    expect(heat.tooHot).toBe(true);
  });
});

describe("volatility regime", () => {
  it("calls backwardation Panic and feeds that into the weather", () => {
    const vix = Array.from({ length: 80 }, (_, index) => ({ date: `2024-01-${String((index % 28) + 1).padStart(2, "0")}`, value: 15 + index * 0.05 }));
    const vix3m = vix.map((point) => ({ ...point, value: point.value * 0.8 }));
    const regime = volatilityRegime(vix, vix3m);
    expect(regime?.label).toBe("Panic");
    const weather = readWeather({
      vix: 16,
      vixMonth: 0,
      curve: 0.4,
      credit: null,
      creditMonth: null,
      oilMonth: 0,
      gpr: 100,
      gprMonth: 0,
      gprAverage: 100,
      dollarMonth: 0,
      regime: "Panic",
    });
    expect(weather.label).toBe("Stormy");
    expect(weather.reasons.join(" ")).toMatch(/Panic/);
  });
});

describe("seasonality", () => {
  it("uses daily history and labels the election cycle as a weak signal", () => {
    const points = Array.from({ length: 400 }, (_, index) => {
      const date = new Date(Date.UTC(2020, 0, 1 + index)).toISOString().slice(0, 10);
      return { date, value: 100 + index };
    });
    const reading = seasonality(points, "2020-06-15");
    expect(reading?.cycle).toBe("election year");
    expect(reading?.line).toMatch(/weak signal/);
    expect(reading?.monthN).toBeGreaterThan(0);
  });
});

describe("morning brief", () => {
  it("keeps at most seven lines", () => {
    expect(morningLines(["a", "b", null, "c", "d", "e", "f", "g", "h"])).toEqual(["a", "b", "c", "d", "e", "f", "g"]);
  });
});
