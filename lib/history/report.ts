import { cpiBucket, fedOutcome, type FedCall } from "./classify";
import { detectCrashes, detectDrawdowns, type Move } from "./moves";
import { forwardReturn, lastOnOrBefore, monthReturn, onOrAfter, recoverySessions, spanReturn, summarize } from "./stats";
import type {
  AssetMove,
  CatalogEvent,
  CauseCategory,
  ChartPoint,
  Coverage,
  EventRow,
  HistoryReport,
  OutcomeStat,
  PlaybookRow,
  UpcomingItem,
} from "./types";
import type { Point } from "../risk/types";

export interface FedMeeting {
  date: string;
  call: FedCall;
}

export interface HistoryInput {
  builtAt: string;
  today: string;
  shiller: Point[];
  spx: Point[];
  assets: { id: string; name: string; points: Point[]; mode?: "return" | "change" }[];
  catalog: CatalogEvent[];
  meetings: FedMeeting[];
  oil: Point[];
  cpiSurprises: { month: string; surprise: number }[];
  gpr: Point[];
  elections: string[];
  upcoming: { date: string; name: string; source: string }[];
  coverage: Coverage[];
  gaps: string[];
  recessions: { start: string; end: string }[];
}

const HORIZONS = [
  { id: "day" as const, label: "That day", sessions: 0 },
  { id: "next" as const, label: "Next day", sessions: 1 },
  { id: "week" as const, label: "1 week", sessions: 5 },
  { id: "month" as const, label: "1 month", sessions: 21 },
];

const CATEGORY_LABEL: Record<CauseCategory, string> = {
  "war/geopolitics": "wars and geopolitical shocks",
  oil: "oil shocks",
  inflation: "inflation episodes",
  "Fed/rates": "Fed and rate episodes",
  "credit/banking": "credit and banking crises",
  "valuation bubble": "valuation busts",
  pandemic: "pandemics",
  "policy/tariff": "tariffs and policy shocks",
  other: "other major moves",
};

function marketFor(input: HistoryInput, start: string): { points: Point[]; unit: "day" | "month" } {
  if (input.spx.length && input.spx[0].date <= start) return { points: input.spx, unit: "day" };
  return { points: input.shiller, unit: "month" };
}

function eventRow(input: HistoryInput, event: CatalogEvent): EventRow {
  const market = marketFor(input, event.start);
  const spx = spanReturn(market.points, event.start, event.end);
  const recovery = recoverySessions(market.points, event.start, event.end);
  const assets: AssetMove[] = input.assets.map((asset) => ({
    id: asset.id,
    name: asset.name,
    ret: asset.mode === "change" ? spanChange(asset.points, event.start, event.end) : spanReturn(asset.points, event.start, event.end),
  }));
  return {
    id: event.id,
    name: event.name,
    category: event.category,
    start: event.start,
    end: event.end,
    cause: event.cause,
    source: event.source,
    url: event.url,
    spx,
    recoverySessions: market.unit === "day" ? recovery : null,
    assets: assets.filter((asset) => asset.ret != null),
  };
}

function playbook(rows: EventRow[]): PlaybookRow[] {
  const categories = [...new Set(rows.map((row) => row.category))];
  return categories.map((category) => {
    const group = rows.filter((row) => row.category === category && row.spx != null);
    const stats = summarize(group.map((row) => row.spx as number));
    const recoveries = group.map((row) => row.recoverySessions).filter((value): value is number => value != null);
    const names = new Map<string, number[]>();
    for (const row of group) {
      for (const asset of row.assets) {
        if (asset.ret == null || asset.name.includes("percentage points") || asset.name.includes("JST")) continue;
        const list = names.get(asset.name) ?? [];
        list.push(asset.ret);
        names.set(asset.name, list);
      }
    }
    let heldUp: string | null = null;
    let best = -Infinity;
    for (const [name, values] of names) {
      if (values.length < 2) continue;
      const median = summarize(values).median ?? -Infinity;
      if (median > best) {
        best = median;
        heldUp = name;
      }
    }
    return {
      category,
      label: CATEGORY_LABEL[category],
      n: stats.n,
      median: stats.median,
      worst: stats.worst,
      medianRecovery: recoveries.length ? summarize(recoveries).median : null,
      heldUp,
    };
  });
}

function horizonBlock(samples: number[][]): OutcomeStat["horizons"] {
  return HORIZONS.map((horizon, index) => {
    const stats = summarize(samples[index] ?? []);
    return { ...horizon, ...stats };
  });
}

function pointMove(points: Point[], date: string, horizon: number, mode: "return" | "change"): number | null {
  if (mode === "return") return forwardReturn(points, date, horizon);
  const index = onOrAfter(points, date);
  if (index < 0) return null;
  if (horizon === 0) {
    if (index === 0) return null;
    return points[index].value - points[index - 1].value;
  }
  const later = index + horizon;
  if (later >= points.length) return null;
  return points[later].value - points[index].value;
}

function spanChange(points: Point[], start: string, end: string): number | null {
  const a = onOrAfter(points, start);
  const b = lastOnOrBefore(points, end);
  if (a < 0 || b < 0 || b <= a) return null;
  return points[b].value - points[a].value;
}

function collect(dates: string[], points: Point[], mode: "return" | "change" = "return"): number[][] {
  return HORIZONS.map((horizon) =>
    dates
      .map((date) => pointMove(points, date, horizon.sessions, mode))
      .filter((value): value is number => value != null),
  );
}

function outcome(id: string, type: string, label: string, dates: string[], input: HistoryInput): OutcomeStat | null {
  const spx = collect(dates, input.spx);
  const n = spx[0]?.length ?? 0;
  if (n < 1) return null;
  const others = input.assets
    .map((asset) => {
      const samples = collect(dates, asset.points, asset.mode ?? "return");
      const count = samples[0]?.length ?? 0;
      if (count < 8) return null;
      return { id: asset.id, name: asset.name, horizons: horizonBlock(samples) };
    })
    .filter((row): row is NonNullable<typeof row> => !!row);
  return { id, type, outcome: label, n, horizons: horizonBlock(spx), others };
}

function monthOutcome(
  id: string,
  type: string,
  label: string,
  months: string[],
  points: Point[],
): OutcomeStat | null {
  const values = months.map((month) => monthReturn(points, month)).filter((value): value is number => value != null);
  const stats = summarize(values);
  if (!stats.n) return null;
  const empty = { median: null, average: null, hitRate: null, worst: null, best: null, n: 0 };
  return {
    id,
    type,
    outcome: label,
    n: stats.n,
    horizons: [
      { id: "day", label: "That day", sessions: 0, ...empty },
      { id: "next", label: "Next day", sessions: 1, ...empty },
      { id: "week", label: "1 week", sessions: 5, ...empty },
      { id: "month", label: "That month", sessions: 21, ...stats },
    ],
    others: [],
  };
}

function line(count: number, noun: string, median: number | null): string | null {
  if (!count || median == null) return null;
  const pct = `${Math.abs(median * 100).toFixed(1)}%`;
  const verb = median >= 0 ? "rose" : "fell";
  return `In ${count} past ${noun}, the US market ${verb} a median ${pct}.`;
}

function monthlyChart(shiller: Point[], spx: Point[]): ChartPoint[] {
  const monthly = (points: Point[]) => {
    const map = new Map<string, Point>();
    for (const point of points) {
      const key = point.date.slice(0, 7);
      const prev = map.get(key);
      if (!prev || point.date >= prev.date) map.set(key, point);
    }
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  };
  const early = monthly(shiller);
  const later = monthly(spx);
  const join = later[0]?.date.slice(0, 7);
  const head = join ? early.filter((point) => point.date.slice(0, 7) < join) : early;
  const stitched = [...head, ...later];
  const out: ChartPoint[] = [];
  let level = 100;
  for (let i = 1; i < stitched.length; i++) {
    const prev = stitched[i - 1].value;
    if (!(prev > 0)) continue;
    level *= stitched[i].value / prev;
    out.push({ date: stitched[i].date, value: Math.round(level * 100) / 100 });
  }
  return out;
}

function gprSpikeMonths(gpr: Point[]): string[] {
  const months: string[] = [];
  for (let i = 1; i < gpr.length; i++) {
    if (gpr[i].value - gpr[i - 1].value >= 20) months.push(gpr[i].date.slice(0, 7));
  }
  return months;
}

function oilShockDates(oil: Point[]): { up: string[]; down: string[] } {
  const up: string[] = [];
  const down: string[] = [];
  for (let i = 1; i < oil.length; i++) {
    if (!(oil[i - 1].value > 0)) continue;
    const ret = oil[i].value / oil[i - 1].value - 1;
    if (ret >= 0.05) up.push(oil[i].date);
    else if (ret <= -0.05) down.push(oil[i].date);
  }
  return { up, down };
}

export function buildHistoryReport(input: HistoryInput): HistoryReport {
  const dailyStart = input.spx[0]?.date ?? "9999";
  const monthly = input.shiller.filter((point) => point.date < dailyStart);
  const moves: Move[] = [
    ...detectDrawdowns(monthly, "month", "Shiller S&P composite, monthly"),
    ...detectDrawdowns(input.spx, "day", "S&P 500 daily"),
    ...detectCrashes(input.spx, "S&P 500 daily"),
  ];
  const events = input.catalog.map((event) => eventRow(input, event));
  const book = playbook(events);
  const byOutcome = new Map<string, string[]>();
  for (const meeting of input.meetings) {
    const label = fedOutcome(meeting.call);
    const list = byOutcome.get(label) ?? [];
    list.push(meeting.date);
    byOutcome.set(label, list);
  }
  const outcomes: OutcomeStat[] = [];
  for (const [label, dates] of byOutcome) {
    const row = outcome(`fed-${label}`, "Fed", label, dates, input);
    if (row) outcomes.push(row);
  }
  const oil = oilShockDates(input.oil);
  const oilUp = outcome("oil-up", "Oil", "Oil up 5% or more in a day", oil.up, input);
  const oilDown = outcome("oil-down", "Oil", "Oil down 5% or more in a day", oil.down, input);
  if (oilUp) outcomes.push(oilUp);
  if (oilDown) outcomes.push(oilDown);
  const election = outcome("election", "Election", "US presidential election day", input.elections, input);
  if (election) outcomes.push(election);
  const cpiGroups = new Map<string, string[]>();
  for (const row of input.cpiSurprises) {
    const label = cpiBucket(row.surprise);
    const list = cpiGroups.get(label) ?? [];
    list.push(row.month);
    cpiGroups.set(label, list);
  }
  for (const [label, months] of cpiGroups) {
    const row = monthOutcome(`cpi-${label}`, "CPI", label, months, input.spx.length ? input.spx : input.shiller);
    if (row) outcomes.push(row);
  }
  const gpr = monthOutcome(
    "gpr-spike",
    "Geopolitics",
    "Geopolitical risk index up 20 points or more in a month",
    gprSpikeMonths(input.gpr),
    input.spx.length ? input.spx : input.shiller,
  );
  if (gpr) outcomes.push(gpr);

  const find = (category: CauseCategory) => book.find((row) => row.category === category);
  const crashes = moves.filter((move) => move.kind === "crash");
  const crashMedian = summarize(crashes.map((move) => move.depth)).median;
  const links = {
    oil: line(find("oil")?.n ?? 0, "oil shocks", find("oil")?.median ?? null),
    inflation: line(find("inflation")?.n ?? 0, "inflation episodes", find("inflation")?.median ?? null),
    fed: line(find("Fed/rates")?.n ?? 0, "Fed and rate episodes", find("Fed/rates")?.median ?? null),
    rates: line(find("Fed/rates")?.n ?? 0, "Fed and rate episodes", find("Fed/rates")?.median ?? null),
    gpr: line(find("war/geopolitics")?.n ?? 0, "wars and geopolitical shocks", find("war/geopolitics")?.median ?? null),
    vix:
      crashes.length && crashMedian != null
        ? `On ${crashes.length} days the S&P fell 5% or more, the median drop was ${(crashMedian * 100).toFixed(1)}%.`
        : null,
    weather: null as string | null,
  };
  links.weather = links.vix ?? links.gpr;

  const upcoming = upcomingLines(input, outcomes);
  const today = todayNote(input, oil);

  return {
    builtAt: input.builtAt,
    coverage: input.coverage,
    gaps: input.gaps,
    moves,
    events,
    playbook: book,
    outcomes,
    upcoming,
    today,
    chart: monthlyChart(input.shiller, input.spx),
    markers: input.catalog.map((event) => ({ date: event.start, name: event.name, category: event.category })),
    recessions: input.recessions,
    links,
  };
}

function upcomingLines(input: HistoryInput, outcomes: OutcomeStat[]): UpcomingItem[] {
  const end = shiftDays(input.today, 14);
  return input.upcoming
    .filter((item) => item.date >= input.today && item.date <= end)
    .map((item) => ({
      date: item.date,
      name: item.name,
      source: item.source,
      lines: fedLines(outcomes),
    }));
}

function fedLines(outcomes: OutcomeStat[]): string[] {
  const wanted = [
    "Fed hikes 25bp as expected",
    "Fed hikes 25bp, more hawkish than the 2-year yield expected",
    "Fed cuts 25bp as expected",
    "Fed holds, as the 2-year yield suggested",
  ];
  const lines: string[] = [];
  for (const label of wanted) {
    const row = outcomes.find((item) => item.outcome === label);
    const next = row?.horizons.find((horizon) => horizon.id === "next");
    if (!row || !next || next.median == null) continue;
    const pct = `${next.median >= 0 ? "+" : ""}${(next.median * 100).toFixed(1)}%`;
    lines.push(`When it was "${label}", the S&P's median next day was ${pct} (n=${next.n}).`);
  }
  if (!lines.length) {
    lines.push("The free data does not include a forecast for this meeting. Past Fed days are in the reaction table.");
  }
  return lines;
}

function todayNote(input: HistoryInput, oil: { up: string[]; down: string[] }): HistoryReport["today"] {
  if (input.spx.length < 2) return null;
  const last = input.spx[input.spx.length - 1];
  const prev = input.spx[input.spx.length - 2];
  const ret = prev.value > 0 ? last.value / prev.value - 1 : null;
  const tags: string[] = [];
  if (input.meetings.some((meeting) => meeting.date === last.date)) tags.push("Fed decision");
  if (oil.up.includes(last.date)) tags.push("Oil up 5% or more");
  if (oil.down.includes(last.date)) tags.push("Oil down 5% or more");
  if (input.elections.includes(last.date)) tags.push("Election day");
  const catalog = input.catalog.filter((event) => last.date >= event.start && last.date <= event.end);
  for (const event of catalog) tags.push(event.name);
  const pct = ret == null ? "an unknown amount" : `${ret >= 0 ? "up" : "down"} ${Math.abs(ret * 100).toFixed(1)}%`;
  const sentence = tags.length
    ? `The S&P was ${pct}. On the calendar: ${tags.join(", ")}.`
    : `The S&P was ${pct}. No listed Fed decision, oil shock, or election fell on this session.`;
  return { date: last.date, spx: ret, sentence, tags };
}

function shiftDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export { CATEGORY_LABEL };
