"use client";

import type { HistoryReport } from "@/lib/history/types";
import { plainDate, plainDay } from "@/lib/risk/desk";
import { bigNewsDays, weekSlot } from "@/lib/risk/calendar";
import type { RiskReport } from "@/lib/risk/types";
import { morningLines } from "@/lib/risk/brief";
import { percentText } from "@/lib/risk/words";
import type { Settings } from "@/lib/types";

const GROUPED_KINDS = new Set(["claims", "fomc", "cpi", "jobs"]);

function groupedEvents(events: { date: string; name: string; kind: string }[]) {
  const map = new Map<string, { kind: string; title: string; dates: string[] }>();
  const singles: { kind: string; title: string; dates: string[] }[] = [];
  for (const event of events) {
    if (!GROUPED_KINDS.has(event.kind)) {
      singles.push({ kind: `${event.kind}-${event.date}-${event.name}`, title: event.name, dates: [event.date] });
      continue;
    }
    const title =
      event.kind === "claims" ? "Jobless claims" : event.kind === "fomc" ? "Fed decision" : event.kind === "cpi" ? "CPI" : "Jobs report";
    const row = map.get(event.kind) ?? { kind: event.kind, title, dates: [] as string[] };
    if (!row.dates.includes(event.date)) row.dates.push(event.date);
    map.set(event.kind, row);
  }
  return [...map.values(), ...singles].sort((a, b) => a.dates[0].localeCompare(b.dates[0]));
}

function weekWord(date: string, today: string): string {
  const slot = weekSlot(date, today);
  if (slot === "next") return "next week";
  if (slot === "later") return "later";
  return "this week";
}

function typicalMove(kind: string, history: HistoryReport | null): string | null {
  if (!history) return null;
  const row =
    kind === "cpi"
      ? history.outcomes.find((item) => /cpi/i.test(item.id) || /cpi/i.test(item.type))
      : kind === "fomc"
        ? history.outcomes.find((item) => /fed/i.test(item.type) && /hold|as expected/i.test(item.outcome))
        : null;
  const horizon = row?.horizons.find((item) => item.median != null && item.n > 0);
  if (!row || !horizon || horizon.median == null) return null;
  if (kind === "fomc") return `In ${horizon.n} past Fed days, the S&P's middle move was about ${percentText(horizon.median, 0).replace("%", "") === "0" || Math.abs(horizon.median) < 0.005 ? "0%" : percentText(horizon.median, 1)}.`;
  return `In ${horizon.n} past cases, the S&P's middle move was ${percentText(horizon.median, 1)}.`;
}

export function MorningBrief({
  report,
  settings,
  themes,
  headline,
}: {
  report: RiskReport;
  settings: Settings;
  themes: string[];
  headline: string | null;
}) {
  if (!settings["feature.risk_brief"]) return null;
  const events = report.calendar ?? [];
  const failed = (report.calendarGaps ?? []).some((gap) => /did not|didn.t|not answer/i.test(gap));
  const upcoming = [...events].filter((event) => event.date >= report.asOf).sort((a, b) => a.date.localeCompare(b.date));
  const next = upcoming.find((event) => /jobs|cpi|fomc/.test(event.kind)) ?? upcoming[0];
  const hot = (report.themeHeat ?? []).filter((row) => row.tooHot).map((row) => row.theme);
  const cleanHeadline = headline?.replace(/\s+[—–]\s+/g, ": ") ?? null;
  const lines = morningLines([
    `Weather: ${report.weather.label}.${report.regime && settings["feature.risk_regime"] ? ` Volatility is ${report.regime.label}.` : ""} ${report.weather.reasons[0] ?? ""}`,
    settings["feature.risk_sizing"] && report.sizing ? report.sizing.line : null,
    settings["feature.risk_calendar"]
      ? next
        ? `Next big event: ${next.name} ${plainDay(next.date)} (${weekWord(next.date, report.asOf)}).${failed ? " Some calendars didn't load." : ""}`
        : failed
          ? "Next big event: Some calendars didn't load."
          : "Next big event: nothing scheduled in the next two weeks."
      : null,
    `Themes: ${themes.slice(0, 3).join(", ") || "none"}.${settings["feature.risk_crowding"] && hot.length ? ` Too hot: ${hot.join(", ")}.` : ""}`,
    settings["feature.risk_breadth"] && report.breadth
      ? report.breadth.warning ??
        `Breadth: ${report.breadth.advancers} up, ${report.breadth.decliners} down. ${report.breadth.above50 == null ? "" : `${Math.round(report.breadth.above50 * 100)}% above the 50-day.`}`
      : null,
    settings["feature.risk_news"] && cleanHeadline ? cleanHeadline : null,
  ]);
  if (!lines.length) return null;
  return (
    <section className="rc-card">
      <h2>Morning brief</h2>
      {lines.slice(0, 5).map((line) => {
        const split = line.indexOf(":");
        if (split < 0 || split > 24) return <p className="plain" key={line}>{line}</p>;
        return (
          <p className="plain" key={line}>
            <strong>{line.slice(0, split)}</strong>
            {line.slice(split)}
          </p>
        );
      })}
      <p className="source">Research only. This is not advice.</p>
    </section>
  );
}

export function UpgradeCards({
  report,
  history,
  settings,
  group,
}: {
  report: RiskReport;
  history: HistoryReport | null;
  settings: Settings;
  group: "open" | "themes" | "mood";
}) {
  const heavy = bigNewsDays(report.calendar ?? []);
  return (
    <>
      {group === "themes" && settings["feature.risk_leaders"] && report.leaders?.length ? (
        <section className="rc-card">
          <h2>Who is in each theme</h2>
          <p className="means">
            <strong>What this means:</strong> Each group is the liquid US leaders that fit the theme, not only the names that showed up this morning. Price over $10, at least $20 million traded today, up to 15 names.
          </p>
          {report.leaders.map((group) => (
            <p key={group.theme}>
              <strong>{group.theme}</strong> ({group.symbols.length}): {group.symbols.join(", ")}
            </p>
          ))}
          <p className="source">Past shocks use these groups. A theme is left off a shock when fewer than half, or fewer than 3, were trading then.</p>
        </section>
      ) : null}
      {group === "mood" && settings["feature.risk_fed_odds"] ? (
        <section className="rc-card">
          <h2>Next Fed meeting</h2>
          {report.fedOdds ? (
            <>
              <p className="plain">
                Fed meets {report.fedOdds.meeting}.{" "}
                {report.fedOdds.hike >= 0.6
                  ? `Markets see about a ${Math.round(report.fedOdds.hike * 4)} in 4 chance of a 0.25 rate rise.`
                  : report.fedOdds.line}
              </p>
              <p className="means">
                <strong>What this means:</strong> Setting the slider to no change means the Fed is easier than the market expects.
              </p>
              <p className="source">{report.fedOdds.detail}</p>
            </>
          ) : (
            <div className="note-bar">This card could not load. Free data was late or missing.</div>
          )}
        </section>
      ) : null}
      {group === "open" && settings["feature.risk_calendar"] ? (
        <section className="rc-card">
          <h2>Next two weeks</h2>
          <p className="means">
            <strong>What this means:</strong> These are scheduled US releases and earnings for the theme leaders. A heavy day can move the whole market, not just one stock.
          </p>
          {heavy.some((date) => weekSlot(date, report.asOf) === "this" || weekSlot(date, report.asOf) === "today") ? (
            <div className="note-bar">Big news this week.</div>
          ) : null}
          {groupedEvents(report.calendar ?? []).map((row) => (
            <article key={row.kind} className="badday">
              <div className="badday-name">{row.title}</div>
              <p className="plain">
                {row.dates.map((date) => `${plainDate(date)} (${weekWord(date, report.asOf)})`).join(", ")}
              </p>
              {typicalMove(row.kind, history) ? <p className="plain">{typicalMove(row.kind, history)}</p> : null}
            </article>
          ))}
          {(report.calendarGaps ?? []).length ? <p className="plain">Some calendars didn&apos;t load.</p> : null}
        </section>
      ) : null}
      {group === "open" && settings["feature.risk_sizing"] && report.sizing ? (
        <section className="rc-card">
          <h2>How big a position</h2>
          <p className="plain">{report.sizing.line}</p>
          <p className="means">
            <strong>What this means:</strong> Full, Half, Quarter, or Sit out. Tight stops stay tight. This does not look at your holdings.
          </p>
          <p className="source">Research only. This is not advice.</p>
        </section>
      ) : null}
      {group === "mood" && settings["feature.risk_track"] && report.track ? (
        <section className="rc-card">
          <h2>How it did</h2>
          <p className="means">
            <strong>What this means:</strong> This is the median S&P move after days with that weather. It is a look back, not a promise for tomorrow.
          </p>
          {report.track.buckets.map((bucket) => (
            <article key={bucket.label} className="badday">
              <div className="badday-name">{bucket.label}</div>
              <p className="plain">
                {bucket.n < 20 ? "Too few days to trust. " : `${bucket.n} days. `}
                After 1 day {bucket.day1 == null ? "-" : percentText(bucket.day1, 1)}, after 5 days {bucket.day5 == null ? "-" : percentText(bucket.day5, 1)}, after 20 days{" "}
                {bucket.day20 == null ? "-" : percentText(bucket.day20, 1)}.
              </p>
            </article>
          ))}
          <p className="source">Older rows use the same weather rules on saved market data. The what-if sketch starts with this run.</p>
        </section>
      ) : null}
      {group === "mood" && settings["feature.risk_rotation"] && report.rotation?.length ? (
        <section className="rc-card">
          <h2>Money moving</h2>
          <p className="means">
            <strong>What this means:</strong> These funds are ahead of or behind SPY. A new lead is up this week after a flat or down month. That can be an early theme, not a promise.
          </p>
          <p>
            <strong>Money moving in: </strong>
            {report.rotation.filter((row) => row.week > 0).slice(0, 4).map((row) => `${row.name} ${percentText(row.week, 1)} week`).join(", ") || "none"}
          </p>
          <p>
            <strong>Money moving out: </strong>
            {report.rotation.filter((row) => row.week < 0).slice(-4).map((row) => `${row.name} ${percentText(row.week, 1)} week`).join(", ") || "none"}
          </p>
          <p className="source">
            One month is shown with the week. {report.rotation.filter((row) => row.lead).map((row) => `${row.name} ${percentText(row.month, 1)} month`).join(", ") || "No new leads this week."}
          </p>
        </section>
      ) : null}
      {group === "mood" && settings["feature.risk_breadth"] && report.breadth ? (
        <section className="rc-card">
          <h2>Breadth</h2>
          <p className="means">
            <strong>What this means:</strong> A rising index with fewer stocks joining in is a warning.
          </p>
          {report.breadth.warning ? <div className="note-bar">{report.breadth.warning}</div> : null}
          <p className="plain">
            {report.breadth.advancers} up, {report.breadth.decliners} down.
            {report.breadth.above50 == null ? "" : ` ${Math.round(report.breadth.above50 * 100)}% above the 50-day.`}
            {report.breadth.above200 == null ? "" : ` ${Math.round(report.breadth.above200 * 100)}% above the 200-day.`}
            {report.breadth.countedYear > 0 ? ` ${report.breadth.highs} at a 52-week high, ${report.breadth.lows} at a low, out of ${report.breadth.countedYear} names with a full year.` : ""}
          </p>
        </section>
      ) : null}
      {group === "themes" && settings["feature.risk_crowding"] && report.themeHeat?.length ? (
        <section className="rc-card">
          <h2>Too hot?</h2>
          <p className="means">
            <strong>What this means:</strong> Too hot means the theme is stretched. Pullbacks are more likely.
          </p>
          {report.themeHeat.map((row) => (
            <p className="plain" key={row.theme}>
              <strong>{row.theme}</strong>{" "}
              {row.tooHot ? <span className="rate tight">Too hot</span> : <span className="rate ok">Not stretched</span>}
              {row.aboveEma == null ? "" : ` ${percentText(row.aboveEma, 1)} vs the 21-day line.`}
              {row.fiveDay == null ? "" : ` ${percentText(row.fiveDay, 1)} in 5 days.`}
              {row.relativeVolume == null ? "" : ` Volume ${row.relativeVolume.toFixed(1)} times normal.`}
            </p>
          ))}
        </section>
      ) : null}
      {group === "mood" && settings["feature.risk_regime"] && report.regime ? (
        <section className="rc-card">
          <h2>Volatility regime</h2>
          <p className="weather-lead">{report.regime.line}</p>
          <p className="means">
            <strong>What this means:</strong> Panic can push the weather to Stormy. Rising keeps it on Watch. Calm does not by itself make the market safe.
          </p>
          <p className="source">
            {report.regime.percentile == null ? "" : `VIX percentile ${Math.round(report.regime.percentile * 100)} over about a year. `}
            This reading is also used in the weather call.
          </p>
        </section>
      ) : null}
      {group === "mood" && settings["feature.risk_season"] && report.season ? (
        <section className="rc-card">
          <h2>This time of year</h2>
          <p className="means">
            <strong>What this means:</strong> {report.season.line} This is a {report.season.cycle}.
          </p>
          <p className="plain">
            This week: {report.season.weekMedian == null ? "-" : percentText(report.season.weekMedian, 1)} median,{" "}
            {report.season.weekUp == null ? "-" : `${Math.round(report.season.weekUp * 100)}% up`} across {report.season.weekN} years. This month:{" "}
            {report.season.monthMedian == null ? "-" : percentText(report.season.monthMedian, 1)} median,{" "}
            {report.season.monthUp == null ? "-" : `${Math.round(report.season.monthUp * 100)}% up`} across {report.season.monthN} years.
          </p>
          <p className="source">Daily S&P closes since 1927.</p>
        </section>
      ) : null}
    </>
  );
}
