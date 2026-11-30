import { describe, expect, it } from "vitest";
import { parseNasdaqChart } from "../lib/nasdaq-chart";
import { etDateKey } from "../lib/schedule";
import { assignScans } from "../lib/assign";
import { formatAdr, formatCompact, formatPct } from "../lib/format";
import { healthLabel, movePeriodLabel } from "../lib/health";
import {
  breadth,
  completedDailyBars,
  ema,
  isPremarketGapper,
  metricsAsOf,
  passesFilters,
  sma,
  type Metrics,
} from "../lib/metrics";
import { themeFor } from "../lib/names";
import { classifyOpen } from "../lib/open-status";
import { present, scansOffNote } from "../lib/present";
import { analyzePullback } from "../lib/pullback";
import { reconstructPrior } from "../lib/reconstruct";
import {
  formatPacific,
  getUsSession,
  pickHistoryBaseline,
  shouldRunScheduled,
} from "../lib/schedule";
import { defaultSettings, parseSettings } from "../lib/settings";
import { buildThemes, themeHeat, themeTrend } from "../lib/themes";
import type { Bar, Run, Stock } from "../lib/types";
import { isCommonStock, selectCandidates, type UniverseRow } from "../lib/universe";
import { buildWatchlists } from "../lib/watchlists";

function bar(price: number, i: number, extra: Partial<Bar> = {}): Bar {
  return {
    t: 1_700_000_000 + i * 86_400,
    o: price,
    h: price * 1.03,
    l: price * 0.97,
    c: price,
    v: 3_000_000,
    ...extra,
  };
}

function rising(count: number, start = 40): Bar[] {
  const bars: Bar[] = [];
  for (let i = 0; i < count; i++) bars.push(bar(start + i * 0.4, i));
  return bars;
}

function stock(partial: Partial<Stock> & Pick<Stock, "symbol" | "theme">): Stock {
  return {
    name: partial.symbol,
    price: 100,
    prevClose: 96,
    changePct: 0.04,
    gapPct: 0.03,
    displayPct: 0.04,
    adrPct: 0.05,
    dollarVolume: 500_000_000,
    marketCap: 20_000_000_000,
    largeCap: true,
    scans: ["gainer"],
    pullback: null,
    spark: [1, 2, 3],
    ema9: [1, 2, 3],
    ema21: [1, 2, 3],
    avwap: [null, null, 3],
    ...partial,
  };
}

function run(stocks: Stock[], prior: Run["priorMembers"] = []): Run {
  return {
    kind: "premarket",
    example: false,
    ranAt: "2026-11-30T13:30:00.000Z",
    ranAtLabel: "Mon Nov 30, 5:30 AM PT",
    sessionDate: "2026-11-27",
    gapMode: "last-session",
    gapNote: "",
    source: "test",
    universeSize: 10,
    charted: 10,
    passedFilters: stocks.length,
    health: {
      label: "Healthy",
      spyPrice: 500,
      spyChangePct: 0.003,
      spyAbove21: true,
      qqqPrice: 400,
      qqqChangePct: 0.004,
      qqqAbove21: true,
      pctAbove50: 61,
      liquidCount: 100,
    },
    stocks,
    priorMembers: prior as Run["priorMembers"],
    trendSource: "reconstructed",
    openCheck: null,
    warnings: [],
  };
}

describe("nasdaq prices", () => {
  it("reads a daily chart, oldest first, on the right session date", () => {
    const chart = Array.from({ length: 70 }, (_, index) => ({
      z: {
        dateTime: index === 69 ? "11/27/2026" : `1/${index + 1}/2026`,
        open: "10",
        high: "11",
        low: "9",
        close: String(10 + index * 0.1),
        volume: "1,000,000",
      },
    }));
    const bars = parseNasdaqChart({ data: { chart } });
    expect(bars).not.toBeNull();
    expect(bars![0].c).toBeCloseTo(10);
    expect(bars!.at(-1)?.c).toBeCloseTo(16.9);
    expect(etDateKey(bars!.at(-1)!.t * 1000)).toBe("2026-11-27");
    expect(bars!.at(-1)?.v).toBe(1_000_000);
  });
});

describe("averages and filters", () => {
  it("computes SMA and EMA", () => {
    expect(sma([1, 2, 3, 4], 2)).toEqual([null, 1.5, 2.5, 3.5]);
    const series = ema([1, 2, 3, 4, 5], 3);
    expect(series[0]).toBeNull();
    expect(series[2]).toBeCloseTo(2);
    expect(series[3]).toBeCloseTo(3);
    expect(series[4]).toBeCloseTo(4);
  });

  it("keeps liquid stocks that are above the 50-day and move more than 4% a day", () => {
    const bars = rising(80, 30);
    const metrics = metricsAsOf("AAA", bars, bars.length - 1);
    expect(metrics).not.toBeNull();
    expect(passesFilters(metrics as Metrics)).toBe(true);

    const quiet = rising(80, 30).map((row) => ({ ...row, h: row.c * 1.005, l: row.c * 0.995 }));
    const slow = metricsAsOf("BBB", quiet, quiet.length - 1) as Metrics;
    expect(slow.adrPct).toBeLessThan(0.04);
    expect(passesFilters(slow)).toBe(false);
  });

  it("drops today's unfinished bar before the close", () => {
    const friday = Math.floor(Date.parse("2026-11-27T21:00:00Z") / 1000);
    const monday = Math.floor(Date.parse("2026-11-30T14:00:00Z") / 1000);
    const bars = [bar(10, 0, { t: friday }), bar(11, 1, { t: monday })];
    const done = completedDailyBars(bars, new Date("2026-11-30T14:00:00Z"));
    expect(done).toHaveLength(1);
    expect(done[0].t).toBe(friday);
  });

  it("measures how many liquid stocks are above the 50-day", () => {
    const above = { dollarVolume: 200_000_000, sma50: 10, above50: true } as Metrics;
    const below = { dollarVolume: 200_000_000, sma50: 10, above50: false } as Metrics;
    const thin = { dollarVolume: 1_000_000, sma50: 10, above50: true } as Metrics;
    expect(breadth([above, above, below, thin])).toEqual({ pct: (2 / 3) * 100, count: 3 });
  });
});

describe("the three scans", () => {
  function metrics(partial: Partial<Metrics> & Pick<Metrics, "symbol">): Metrics {
    return {
      price: 50,
      prevClose: 48,
      changePct: 0.01,
      gapPct: 0.01,
      monthPct: 0.01,
      adrPct: 0.06,
      dollarVolume: 200_000_000,
      above50: true,
      rvol: 1,
      sma50: 40,
      ema21: 45,
      ...partial,
    };
  }

  it("ranks yesterday's gainers, one-month leaders, and opening gaps", () => {
    const rows = [
      metrics({ symbol: "UP", changePct: 0.08, gapPct: 0.05, rvol: 2, monthPct: 0.3 }),
      metrics({ symbol: "MONTH", changePct: 0.005, gapPct: 0, rvol: 1, monthPct: 0.22 }),
      metrics({ symbol: "FLAT", changePct: 0.001, gapPct: 0.001, rvol: 1, monthPct: 0.01 }),
      metrics({ symbol: "SMALLGAP", changePct: 0.01, gapPct: 0.04, rvol: 1.05, monthPct: 0.02 }),
    ];
    const scans = assignScans(rows, null);
    expect(scans.get("UP")).toEqual(["gapper", "gainer", "leader"]);
    expect(scans.get("MONTH")).toEqual(["leader"]);
    expect(scans.has("FLAT")).toBe(false);
    expect(scans.has("SMALLGAP")).toBe(false);
  });

  it("uses premarket gaps when those prices exist", () => {
    const rows = [metrics({ symbol: "PRE", changePct: 0.01, gapPct: 0.01, rvol: 1 })];
    const scans = assignScans(rows, [
      { symbol: "PRE", gapPct: 0.035, premarketDollar: 4_000_000, averageDollar: 200_000_000 },
    ]);
    expect(scans.get("PRE")).toEqual(["gapper"]);
    expect(isPremarketGapper(0.03, 100_000, 100_000_000)).toBe(false);
    expect(isPremarketGapper(0.01, 8_000_000, 100_000_000)).toBe(false);
  });
});

describe("themes, trends, and watchlists", () => {
  it("scores heat from how many names showed up, with a bump when names repeat across scans", () => {
    expect(themeHeat(8, 8)).toBe(5);
    expect(themeHeat(6, 6)).toBe(4);
    expect(themeHeat(5, 5)).toBe(4);
    expect(themeHeat(4, 4)).toBe(3);
    expect(themeHeat(3, 6)).toBe(3);
    expect(themeHeat(3, 3)).toBe(2);
  });

  it("compares a theme with about a week ago", () => {
    expect(themeTrend(6, 3)).toBe("hotter");
    expect(themeTrend(4, 4)).toBe("steady");
    expect(themeTrend(3, 6)).toBe("cooling");
    expect(themeTrend(2, undefined)).toBe("hotter");
    expect(themeTrend(2, 1)).toBe("steady");
  });

  it("groups by theme and ignores a theme with only one stock", () => {
    const themes = buildThemes(
      [
        stock({ symbol: "NVDA", theme: "AI chips", scans: ["gapper", "leader"], dollarVolume: 9e9 }),
        stock({ symbol: "AVGO", theme: "AI chips", scans: ["leader"], dollarVolume: 2e9 }),
        stock({ symbol: "CCJ", theme: "Nuclear", scans: ["gainer"] }),
      ],
      [{ symbol: "OLD", theme: "AI chips", scans: ["leader"] }],
      new Set(["gapper", "gainer", "leader"]),
    );
    expect(themes.map((theme) => theme.name)).toEqual(["AI chips"]);
    expect(themes[0].count).toBe(2);
    expect(themes[0].tickers).toEqual(["NVDA", "AVGO"]);
    expect(themes[0].trend).toBe("steady");
  });

  it("drops a scan that is switched off and reranks", () => {
    const view = present(
      run([
        stock({ symbol: "NVDA", theme: "AI chips", scans: ["gapper", "leader"] }),
        stock({ symbol: "AVGO", theme: "AI chips", scans: ["gapper"] }),
        stock({ symbol: "AMD", theme: "AI chips", scans: ["leader"] }),
        stock({ symbol: "CCJ", theme: "Nuclear", scans: ["gapper"] }),
        stock({ symbol: "OKLO", theme: "Nuclear", scans: ["gapper"] }),
      ]),
      { ...defaultSettings, scanGappers: false },
    );
    expect(view.themes.map((theme) => theme.name)).toEqual(["AI chips"]);
    expect(view.themes[0].stocks.map((row) => row.symbol).sort()).toEqual(["AMD", "NVDA"]);
    expect(view.themes[0].stocks.find((row) => row.symbol === "NVDA")?.scans).toEqual(["leader"]);
    expect(scansOffNote(view.settings)).toMatch(/gappers/i);
    expect(scansOffNote(defaultSettings)).toBeNull();
  });

  it("splits leading, mediocre, and small caps", () => {
    const themes = buildThemes(
      [
        stock({ symbol: "BIG", theme: "Chips", marketCap: 80e9, largeCap: true, dollarVolume: 5e9, scans: ["leader"] }),
        stock({ symbol: "MID", theme: "Chips", marketCap: 12e9, largeCap: true, dollarVolume: 150e6, scans: ["gainer"] }),
        stock({ symbol: "SML", theme: "Chips", marketCap: 2e9, largeCap: false, dollarVolume: 120e6, scans: ["gainer"] }),
      ],
      [],
      new Set(["gapper", "gainer", "leader"]),
    );
    const lists = buildWatchlists(themes);
    expect(lists.leading.map((row) => row.symbol)).toEqual(["BIG"]);
    expect(lists.mediocre.map((row) => row.symbol)).toEqual(["MID"]);
    expect(lists.small.map((row) => row.symbol)).toEqual(["SML"]);
  });
});

describe("pullback badge and the open check", () => {
  it("marks a stock that ran too far as extended", () => {
    const bars: Bar[] = [];
    for (let i = 0; i < 40; i++) bars.push(bar(100, i, { h: 101, l: 99, o: 100, c: 100 }));
    for (let i = 0; i < 10; i++) {
      const price = 104 + i * 5;
      bars.push(bar(price, 40 + i, { o: price, h: price * 1.01, l: price * 0.99, c: price }));
    }
    expect(analyzePullback(bars).badge).toBe("extended");
  });

  it("marks a 3 to 7 day pullback sitting on the 9 EMA", () => {
    const closes: number[] = [];
    for (let i = 0; i < 40; i++) closes.push(50 * 1.012 ** i);
    const peak = closes[closes.length - 1];
    for (let i = 0; i < 5; i++) closes.push(peak * (1 - 0.008 * (i + 1)));
    let bars = closes.map((price, i) => bar(price, i));
    for (let n = 0; n < 6; n++) {
      const e9 = ema(
        bars.map((row) => row.c),
        9,
      ).at(-1) as number;
      const last = bars.length - 1;
      const peakIdx = last - 5;
      const peakHigh = e9 * 1.06;
      bars = bars.map((row, i) => {
        if (i === last) return { ...row, o: e9, h: e9 * 1.002, l: e9 * 0.998, c: e9 };
        if (i === peakIdx) return { ...row, h: peakHigh };
        if (i > peakIdx && row.h >= peakHigh) return { ...row, h: peakHigh * 0.98 };
        return row;
      });
    }
    expect(analyzePullback(bars).badge).toBe("near9");
  });

  it("says whether a gapper is holding or fading", () => {
    expect(classifyOpen(0.04, 0.035)).toBe("holding");
    expect(classifyOpen(0.04, 0.02)).toBe("mixed");
    expect(classifyOpen(0.04, 0.004)).toBe("fading");
    expect(classifyOpen(0.04, -0.005)).toBe("fading");
  });
});

describe("Pacific time across daylight saving", () => {
  it("treats both clock slots as 5:30 AM Pacific", () => {
    expect(formatPacific(new Date("2026-11-30T13:30:00Z"))).toBe("Mon Nov 30, 5:30 AM PT");
    expect(formatPacific(new Date("2026-07-15T12:30:00Z"))).toBe("Wed Jul 15, 5:30 AM PT");
    expect(shouldRunScheduled("morning", new Date("2026-11-30T13:30:00Z"))).toBe(true);
    expect(shouldRunScheduled("morning", new Date("2026-07-15T12:30:00Z"))).toBe(true);
    expect(shouldRunScheduled("morning", new Date("2026-07-15T13:30:00Z"))).toBe(false);
    expect(shouldRunScheduled("morning", new Date("2026-11-30T12:30:00Z"))).toBe(false);
    expect(shouldRunScheduled("morning", new Date("2026-11-29T13:30:00Z"))).toBe(false);
  });

  it("treats both clock slots as 6:45 AM Pacific for the open check", () => {
    expect(shouldRunScheduled("open-check", new Date("2026-07-15T13:45:00Z"))).toBe(true);
    expect(shouldRunScheduled("open-check", new Date("2026-11-30T14:45:00Z"))).toBe(true);
    expect(shouldRunScheduled("open-check", new Date("2026-07-15T14:45:00Z"))).toBe(false);
    expect(shouldRunScheduled("open-check", new Date("2026-11-30T13:45:00Z"))).toBe(false);
    expect(getUsSession(new Date("2026-11-30T13:30:00Z"))).toBe("premarket");
    expect(getUsSession(new Date("2026-11-30T14:45:00Z"))).toBe("regular");
    expect(getUsSession(new Date("2026-11-29T18:00:00Z"))).toBe("closed");
  });

  it("picks a saved run about five days back", () => {
    expect(pickHistoryBaseline(["2026-11-20", "2026-11-25", "2026-11-30"], "2026-11-30")).toBe("2026-11-25");
    expect(pickHistoryBaseline(["2026-11-28"], "2026-11-30")).toBeNull();
    expect(pickHistoryBaseline(["2026-11-20"], "2026-11-30")).toBe("2026-11-20");
  });
});

describe("labels, settings, and the stock list", () => {
  it("names the market", () => {
    expect(healthLabel(true, true, 61)).toBe("Healthy");
    expect(healthLabel(true, false, 55)).toBe("Mixed");
    expect(healthLabel(false, false, 70)).toBe("Weak");
    expect(healthLabel(true, true, 35)).toBe("Weak");
  });

  it("labels the one-day index move as today only on that session", () => {
    expect(movePeriodLabel("2026-11-30", "2026-11-30T13:30:00Z")).toBe("today");
    expect(movePeriodLabel("2026-11-27", "2026-11-30T06:24:00Z")).toBe("Nov 27");
  });

  it("formats prices the way the page shows them", () => {
    expect(formatPct(0.048)).toBe("+4.8%");
    expect(formatPct(-0.012)).toBe("-1.2%");
    expect(formatAdr(0.072)).toBe("7.2%");
    expect(formatCompact(18.4e9)).toBe("$18.4B");
    expect(formatCompact(360e9)).toBe("$360.0B");
  });

  it("keeps unknown settings on and ignores junk", () => {
    expect(parseSettings(null)).toEqual(defaultSettings);
    expect(parseSettings("{")).toEqual(defaultSettings);
    expect(parseSettings(JSON.stringify({ scanGappers: false })).scanGappers).toBe(false);
    expect(parseSettings(JSON.stringify({ scanGappers: false })).marketHealth).toBe(true);
  });

  it("maps known stories onto themes and skips funds and warrants", () => {
    expect(themeFor("NVDA", "Semiconductors")).toBe("AI chips");
    expect(themeFor("LMT", "Aerospace")).toBe("Defense");
    expect(themeFor("CCJ", "Other Metals and Minerals")).toBe("Nuclear");
    expect(themeFor("ZZZZ", "Biotechnology: Pharmaceutical Preparations")).toBe("Biotech");
    expect(isCommonStock("SOXL", "Direxion Daily Semiconductor Bull 3x Shares")).toBe(false);
    expect(isCommonStock("ABCW", "Example Warrant")).toBe(false);
    expect(isCommonStock("NVDA", "NVIDIA Corporation Common Stock")).toBe(true);
    const picked = selectCandidates([
      row("NVDA", "NVIDIA Corporation Common Stock", 150, 50_000_000, 3e12),
      row("SOXL", "Direxion Daily Semiconductor Bull 3x Shares", 30, 80_000_000, 5e9),
      row("PENNY", "Tiny Co Common Stock", 1.2, 90_000_000, 5e9),
    ]);
    expect(picked.map((item) => item.symbol)).toEqual(["NVDA"]);
  });

  it("can rebuild last week's list from older prices", () => {
    const themed = (symbol: string, jump: number) => {
      const bars = rising(80, 20);
      const last = bars.length - 1 - 5;
      bars[last] = {
        ...bars[last],
        o: bars[last - 1].c * 1.05,
        c: bars[last - 1].c * (1 + jump),
        h: bars[last - 1].c * (1 + jump) * 1.02,
        v: 8_000_000,
      };
      return { symbol, theme: "Widgets", bars };
    };
    const quiet = {
      symbol: "CCC",
      theme: "Widgets",
      bars: Array.from({ length: 80 }, (_, i) => bar(50, i)),
    };
    const prior = reconstructPrior([themed("AAA", 0.06), themed("BBB", 0.05), quiet]);
    const symbols = prior.map((member) => member.symbol).sort();
    expect(symbols).toContain("AAA");
    expect(symbols).toContain("BBB");
    expect(symbols).not.toContain("CCC");
  });
});

function row(symbol: string, name: string, price: number, volume: number, marketCap: number): UniverseRow {
  return {
    symbol,
    yahoo: symbol,
    name,
    industry: "Semiconductors",
    sector: "Technology",
    price,
    volume,
    marketCap,
    dollarVolume: price * volume,
  };
}
