import { describe, expect, it } from "vitest";
import type { OutcomeStat } from "../lib/history/types";
import { buildNewsReport } from "../lib/news/build";
import { dedupeHeadlines, parseFeed, withinHours } from "../lib/news/parse";
import { confidenceOf, directionOf, explainEffect, newsMood, tagHeadline } from "../lib/news/tag";

function outcome(partial: Partial<OutcomeStat> & Pick<OutcomeStat, "id" | "type" | "outcome" | "n">): OutcomeStat {
  return {
    horizons: [
      { id: "day", label: "That day", sessions: 0, median: 0.0035, average: 0.002, hitRate: 0.59, worst: -0.02, best: 0.03, n: partial.n },
    ],
    others: [
      {
        id: "xle",
        name: "Energy",
        horizons: [
          { id: "day", label: "That day", sessions: 0, median: 0.012, average: 0.01, hitRate: 0.7, worst: -0.01, best: 0.04, n: partial.n },
        ],
      },
    ],
    ...partial,
  };
}

describe("market news", () => {
  it("tags a headline by cause, sector, and theme", () => {
    const oil = tagHeadline("Oil prices surge as crude jumps");
    expect(oil.category).toBe("oil/energy");
    expect(oil.sectors).toContain("Energy");
    const fed = tagHeadline("Federal Reserve holds interest rates steady");
    expect(fed.category).toBe("Fed/rates");
    const chip = tagHeadline("Nvidia chip demand lifts AI shares");
    expect(chip.category).toBe("tech/AI");
    expect(chip.themes).toContain("AI chips");
  });

  it("turns a past oil-up day into a rough guide", () => {
    const effect = explainEffect("Oil prices surge", "oil/energy", ["Energy"], [], [
      outcome({ id: "oil-up", type: "Oil", outcome: "Oil up 5% or more in a day", n: 149 }),
    ]);
    expect(effect.direction).toBe("helps");
    expect(effect.confidence).toBe("high");
    expect(effect.sample).toBe(149);
    expect(effect.guide).toMatch(/S&P median \+0.35%/);
    expect(effect.guide).toMatch(/Energy \+1.20%/);
    expect(effect.guide).toMatch(/not a forecast/);
    expect(effect.sectors[0].direction).toBe("helps");
  });

  it("says when there is no sample", () => {
    const effect = explainEffect("Payrolls jump", "jobs", [], [], []);
    expect(effect.direction).toBe("unknown");
    expect(effect.confidence).toBe("thin");
    expect(effect.guide).toMatch(/No matching/);
  });

  it("keeps the last 48 hours and drops duplicates", () => {
    const now = new Date("2026-12-01T12:00:00.000Z");
    const xml = `
      <rss><channel>
        <item><title>Oil prices surge</title><link>https://cnbc.com/a</link><pubDate>Mon, 30 Nov 2026 18:00:00 GMT</pubDate></item>
        <item><title>Oil prices surge</title><link>https://mw.com/a</link><pubDate>Mon, 30 Nov 2026 12:00:00 GMT</pubDate></item>
        <item><title>Old payroll story</title><link>https://cnbc.com/old</link><pubDate>Tue, 24 Nov 2026 12:00:00 GMT</pubDate></item>
      </channel></rss>`;
    const parsed = parseFeed(xml, "CNBC");
    expect(parsed).toHaveLength(3);
    expect(withinHours(parsed[2].publishedAt, now, 48)).toBe(false);
    const report = buildNewsReport(
      [
        {
          source: { name: "CNBC", ok: true, count: 3, note: "ok" },
          items: parsed,
        },
      ],
      [outcome({ id: "oil-up", type: "Oil", outcome: "Oil up 5% or more in a day", n: 149 })],
      now,
    );
    expect(report.headlines).toHaveLength(1);
    const sports = buildNewsReport(
      [
        {
          source: { name: "AP", ok: true, count: 1, note: "ok" },
          items: [{ title: "Reds agree to a one-year deal", url: "https://apnews.com/sports", source: "AP News", publishedAt: "2026-11-30T18:00:00.000Z" }],
        },
      ],
      [],
      now,
    );
    expect(sports.headlines).toHaveLength(0);
    expect(report.headlines[0].category).toBe("oil/energy");
    expect(dedupeHeadlines(parsed)).toHaveLength(2);
  });

  it("calls the mood uneasy when more headlines hurt", () => {
    const hurts = explainEffect("Oil prices plunge", "oil/energy", [], [], [
      outcome({
        id: "oil-down",
        type: "Oil",
        outcome: "Oil down 5% or more in a day",
        n: 20,
        horizons: [
          { id: "day", label: "That day", sessions: 0, median: -0.004, average: -0.004, hitRate: 0.4, worst: -0.02, best: 0.01, n: 20 },
        ],
      }),
    ]);
    expect(directionOf(-0.004)).toBe("hurts");
    expect(confidenceOf(20)).toBe("medium");
    const mood = newsMood([{ effect: hurts }, { effect: hurts }, { effect: hurts }]);
    expect(mood.label).toBe("Uneasy");
    expect(mood.sentence).toMatch(/not a forecast/);
  });
});
