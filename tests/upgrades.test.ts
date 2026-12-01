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
import { whatIfShock } from "../lib/risk/desk";

describe("wider theme groups", () => {
  it("keeps liquid names that fit the theme and drops the rest", () => {
    const rows = [
      { symbol: "AAA", name: "Aaa Software Inc", industry: "Computer Software", price: 40, dollarVolume: 80_000_000 },
      { symbol: "BBB", name: "Bbb Software Inc", industry: "Computer Software", price: 8, dollarVolume: 90_000_000 },
      { symbol: "CCC", name: "Ccc Software Inc", industry: "Computer Software", price: 22, dollarVolume: 5_000_000 },
      { symbol: "DDD", name: "Ddd Warrant", industry: "Computer Software", price: 30, dollarVolume: 50_000_000 },
      { symbol: "EEE", name: "Eee Bank", industry: "Major Banks", price: 50, dollarVolume: 100_000_000 },
      ...Array.from({ length: 16 }, (_, index) => ({
        symbol: `S${index}`,
        name: `Soft ${index} Inc`,
        industry: "Computer Software",
        price: 20,
        dollarVolume: 30_000_000 + index,
      })),
    ];
    const picked = pickThemeLeaders("Software", rows, ["AAA"]);
    expect(picked[0].symbol).toBe("AAA");
    expect(picked).toHaveLength(15);
    expect(picked.some((row) => row.symbol === "BBB" || row.symbol === "CCC" || row.symbol === "DDD" || row.symbol === "EEE")).toBe(false);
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
});

describe("event calendar", () => {
  it("reads a BLS release row", () => {
    const rows = parseReleaseRows("November 2026 Dec. 10, 2026 08:30 AM");
    expect(rows[0]).toEqual({ period: "November 2026", date: "2026-12-10" });
  });
});

describe("trade size", () => {
  it("uses a full size when the weather is calm and steps down when health is weak", () => {
    expect(sizeFor("Calm", "Healthy").word).toBe("Clear");
    expect(sizeFor("Calm", "Healthy").fraction).toBe(1);
    expect(sizeFor("Watch", "Mixed").fraction).toBe(0.5);
    expect(sizeFor("Calm", "Weak").word).toBe("Watch");
    expect(sizeFor("Stormy", "Weak").word).toBe("Storm");
    expect(sizeFor("Stormy", "Healthy").fraction).toBe(0.25);
    expect(sizeFor("Watch", null).line).toMatch(/not advice/i);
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
