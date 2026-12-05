import { describe, expect, it } from "vitest";
import { avwapHitsForLeaders, detectAvwapPullback, findSwingHighIndex } from "../lib/avwap";
import { applyAvwapFeature, markSent, symbolsToSend } from "../lib/avwap-notify";
import { ema } from "../lib/metrics";
import type { AvwapSentFile, Bar, ScanKind } from "../lib/types";

function barAt(i: number, high: number, low: number, close: number, volume = 1000): Bar {
  return {
    t: 1_700_000_000 + i * 86_400,
    o: close,
    h: high,
    l: low,
    c: close,
    v: volume,
  };
}

function base(count: number): Bar[] {
  return Array.from({ length: count }, (_, i) => barAt(i, 40, 38, 39));
}

/** Swing high at index 12, four pullback days, last bar set by the caller. */
function pullbackBars(last: { h: number; l: number; c: number }): Bar[] {
  const bars = base(17);
  bars[12] = barAt(12, 100, 90, 96);
  bars[13] = barAt(13, 90, 88, 89);
  bars[14] = barAt(14, 88, 86, 87);
  bars[15] = barAt(15, 86, 84, 85);
  bars[16] = barAt(16, last.h, last.l, last.c);
  return bars;
}

function leader(symbol: string, scans: ScanKind[] = ["leader"]) {
  return { symbol, name: symbol, theme: "AI chips", scans };
}

function memory() {
  let file: AvwapSentFile | null = null;
  return {
    read: async () => file,
    write: async (next: AvwapSentFile) => {
      file = next;
    },
    snapshot: () => file,
  };
}

function fakeFetch(status = 200) {
  const calls: { url: string; body: string; title: string }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    calls.push({
      url: String(input),
      body: String(init?.body ?? ""),
      title: headers.get("Title") ?? "",
    });
    return new Response("ok", { status });
  };
  return { calls, fetchImpl };
}

describe("AVWAP pullback", () => {
  it("flags a 4-day pullback that closed on the anchored VWAP", () => {
    const bars = pullbackBars({ h: 89.08, l: 89.08, c: 89.08 });
    const typical = [
      (100 + 90 + 96) / 3,
      (90 + 88 + 89) / 3,
      (88 + 86 + 87) / 3,
      (86 + 84 + 85) / 3,
      89.08,
    ];
    const avwap = typical.reduce((sum, price) => sum + price, 0) / typical.length;
    const hit = detectAvwapPullback(bars);
    expect(findSwingHighIndex(bars)).toBe(12);
    expect(hit).not.toBeNull();
    expect(hit?.days).toBe(4);
    expect(hit?.price).toBe(89.08);
    expect(hit?.avwap).toBeCloseTo(avwap, 6);
    expect(Math.abs(hit?.distancePct ?? 1)).toBeLessThanOrEqual(0.01);

    const e9 = ema(bars.map((row) => row.c), 9).at(-1) as number;
    expect(Math.abs(89.08 - e9) / e9).toBeGreaterThan(0.015);
  });

  it("uses the most recent swing high, not an older higher one", () => {
    const bars = pullbackBars({ h: 89.08, l: 89.08, c: 89.08 });
    bars[6] = barAt(6, 130, 120, 125);
    expect(findSwingHighIndex(bars)).toBe(12);
    expect(detectAvwapPullback(bars)?.days).toBe(4);
  });

  it("does not flag a pullback that is too short, too long, or outside the band", () => {
    const soon = base(17);
    soon[14] = barAt(14, 100, 90, 96);
    expect(findSwingHighIndex(soon)).toBe(14);
    expect(detectAvwapPullback(soon)).toBeNull();

    const late = base(17);
    late[8] = barAt(8, 100, 90, 96);
    expect(findSwingHighIndex(late)).toBe(8);
    expect(detectAvwapPullback(late)).toBeNull();

    expect(detectAvwapPullback(pullbackBars({ h: 95, l: 95, c: 95 }))).toBeNull();
    expect(detectAvwapPullback(pullbackBars({ h: 87, l: 87, c: 87 }))).toBeNull();
    expect(detectAvwapPullback(pullbackBars({ h: 99.2, l: 99.2, c: 99.2 }))).toBeNull();
    expect(detectAvwapPullback(pullbackBars({ h: 80, l: 80, c: 80 }))).toBeNull();

    const flat = base(17);
    expect(findSwingHighIndex(flat)).toBeNull();
  });

  it("counts a wick that closes back inside the band, and ignores one that does not", () => {
    const held = pullbackBars({ h: 90, l: 88, c: 89.08 });
    const hit = detectAvwapPullback(held);
    expect(hit).not.toBeNull();
    expect(held[16].l).toBeLessThan(hit?.avwap ?? 0);
    expect(Math.abs(hit?.distancePct ?? 1)).toBeLessThanOrEqual(0.01);

    const left = pullbackBars({ h: 97, l: 80, c: 96 });
    const typical = [(100 + 90 + 96) / 3, (90 + 88 + 89) / 3, (88 + 86 + 87) / 3, (86 + 84 + 85) / 3, (97 + 80 + 96) / 3];
    const avwap = typical.reduce((sum, price) => sum + price, 0) / typical.length;
    expect(left[16].l).toBeLessThan(avwap);
    expect(Math.abs(96 - avwap) / avwap).toBeGreaterThan(0.01);
    expect(detectAvwapPullback(left)).toBeNull();
  });

  it("keeps leaders only and sorts the closest first", () => {
    const on = pullbackBars({ h: 89.08, l: 89.08, c: 89.08 });
    const near = pullbackBars({ h: 88.2, l: 88.2, c: 88.2 });
    const dry = pullbackBars({ h: 89.08, l: 89.08, c: 89.08 }).map((row, index) =>
      index >= 12 ? { ...row, v: 0 } : row,
    );
    expect(detectAvwapPullback(dry)).toBeNull();

    const hits = avwapHitsForLeaders([
      { ...leader("FAR", ["gainer"]), bars: on },
      { ...leader("NEAR"), bars: near },
      { ...leader("ON", ["leader", "gapper"]), bars: on },
      { ...leader("DRY"), bars: dry },
    ]);
    expect(hits.map((row) => row.symbol)).toEqual(["ON", "NEAR"]);
    expect(Math.abs(hits[0].distancePct)).toBeLessThan(Math.abs(hits[1].distancePct));
  });
});

describe("ntfy alerts", () => {
  const bars = pullbackBars({ h: 89.08, l: 89.08, c: 89.08 });
  const date = "2026-12-05";

  async function run(partial: {
    cfg?: Record<string, unknown>;
    symbols?: string[];
    date?: string;
    status?: number;
    readSent?: () => Promise<AvwapSentFile | null>;
    writeSent?: (file: AvwapSentFile) => Promise<void>;
    fetchImpl?: typeof fetch;
  }) {
    const store = memory();
    const net = fakeFetch(partial.status ?? 200);
    const symbols = partial.symbols ?? ["NVDA"];
    const result = await applyAvwapFeature({
      cfg: partial.cfg ?? { avwapPullbacks: true, ntfyTopic: "nick-avwap-7k2" },
      stocks: symbols.map((symbol) => leader(symbol)),
      barsFor: () => bars,
      date: partial.date ?? date,
      readSent: partial.readSent ?? store.read,
      writeSent: partial.writeSent ?? store.write,
      fetchImpl: partial.fetchImpl ?? net.fetchImpl,
    });
    return { result, store, calls: net.calls };
  }

  it("skips quietly when the topic is empty and stays off when the switch is off", async () => {
    const quiet = await run({ cfg: { avwapPullbacks: true, ntfyTopic: "   " } });
    expect(quiet.result.hits).toHaveLength(1);
    expect(quiet.result.sent).toBe(0);
    expect(quiet.result.warnings).toEqual([]);
    expect(quiet.calls).toHaveLength(0);

    const off = await run({ cfg: { avwapPullbacks: false, ntfyTopic: "nick-avwap-7k2" } });
    expect(off.result.hits).toBeNull();
    expect(off.result.sent).toBe(0);
    expect(off.calls).toHaveLength(0);
  });

  it("sends each new leader once per Pacific day", async () => {
    const store = memory();
    const net = fakeFetch();
    const first = await applyAvwapFeature({
      cfg: { ntfyTopic: "nick-avwap-7k2" },
      stocks: [leader("NVDA")],
      barsFor: () => bars,
      date,
      readSent: store.read,
      writeSent: store.write,
      fetchImpl: net.fetchImpl,
    });
    expect(first.sent).toBe(1);
    expect(first.warnings).toEqual([]);
    expect(net.calls).toHaveLength(1);
    expect(net.calls[0].url).toBe("https://ntfy.sh/nick-avwap-7k2");
    expect(net.calls[0].title).toBe("AVWAP: NVDA");
    expect(net.calls[0].body).toContain("Research only");
    expect(net.calls[0].body).not.toContain("nick-avwap");
    expect(store.snapshot()).toEqual({ date, symbols: ["NVDA"] });

    const again = await applyAvwapFeature({
      cfg: { ntfyTopic: "nick-avwap-7k2" },
      stocks: [leader("NVDA"), leader("AMD")],
      barsFor: () => bars,
      date,
      readSent: store.read,
      writeSent: store.write,
      fetchImpl: net.fetchImpl,
    });
    expect(again.sent).toBe(1);
    expect(net.calls.map((call) => call.title)).toEqual(["AVWAP: NVDA", "AVWAP: AMD"]);
    expect(store.snapshot()?.symbols).toEqual(["NVDA", "AMD"]);

    const nextDay = await applyAvwapFeature({
      cfg: { ntfyTopic: "nick-avwap-7k2" },
      stocks: [leader("NVDA")],
      barsFor: () => bars,
      date: "2026-12-06",
      readSent: store.read,
      writeSent: store.write,
      fetchImpl: net.fetchImpl,
    });
    expect(nextDay.sent).toBe(1);
    expect(store.snapshot()).toEqual({ date: "2026-12-06", symbols: ["NVDA"] });
  });

  it("does not remember a stock when the push fails", async () => {
    const failed = await run({ status: 503 });
    expect(failed.result.sent).toBe(0);
    expect(failed.result.hits).toHaveLength(1);
    expect(failed.result.warnings[0]).toContain("NVDA");
    expect(failed.store.snapshot()).toBeNull();
    expect(failed.calls).toHaveLength(1);
  });

  it("does not send when the topic name is invalid or the sent list cannot be read", async () => {
    const bad = await run({ cfg: { ntfyTopic: "has spaces" } });
    expect(bad.result.hits).toHaveLength(1);
    expect(bad.result.sent).toBe(0);
    expect(bad.result.warnings[0]).toMatch(/not a valid/);
    expect(bad.calls).toHaveLength(0);

    const unread = await run({
      readSent: async () => {
        throw new Error("disk");
      },
    });
    expect(unread.result.sent).toBe(0);
    expect(unread.result.warnings[0]).toMatch(/already went out/);
    expect(unread.calls).toHaveLength(0);
  });

  it("stops sending after an alert that went out but could not be saved", async () => {
    const net = fakeFetch();
    let writes = 0;
    const result = await applyAvwapFeature({
      cfg: { ntfyTopic: "nick-avwap-7k2" },
      stocks: [leader("NVDA"), leader("AMD")],
      barsFor: () => bars,
      date,
      readSent: async () => null,
      writeSent: async () => {
        writes += 1;
        throw new Error("disk");
      },
      fetchImpl: net.fetchImpl,
    });
    expect(writes).toBe(1);
    expect(result.sent).toBe(0);
    expect(net.calls).toHaveLength(1);
    expect(net.calls[0].title).toBe("AVWAP: AMD");
    expect(result.warnings[0]).toMatch(/could not be saved/);
  });

  it("keeps the same-day list and drops yesterday when the date changes", () => {
    const sent: AvwapSentFile = { date, symbols: ["NVDA"] };
    expect(symbolsToSend(sent, date, [{ symbol: "NVDA" }, { symbol: "NVDA" }, { symbol: "AMD" }])).toEqual(["AMD"]);
    expect(symbolsToSend(sent, "2026-12-06", [{ symbol: "NVDA" }])).toEqual(["NVDA"]);
    expect(symbolsToSend(sent, date, [{ symbol: "" }])).toEqual([]);
    expect(markSent(sent, "2026-12-06", ["AMD"])).toEqual({ date: "2026-12-06", symbols: ["AMD"] });
    expect(markSent(sent, date, ["AMD"]).symbols).toEqual(["NVDA", "AMD"]);
  });
});
