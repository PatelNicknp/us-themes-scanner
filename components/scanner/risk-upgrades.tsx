"use client";

import type { HistoryReport } from "@/lib/history/types";
import { plainDate, plainDay } from "@/lib/risk/desk";
import { bigNewsDays } from "@/lib/risk/calendar";
import type { RiskReport } from "@/lib/risk/types";
import { morningLines } from "@/lib/risk/brief";
import { percentText } from "@/lib/risk/words";
import type { Settings } from "@/lib/types";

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
  return `In ${horizon.n} past cases, the S&P median was ${percentText(horizon.median, 1)} ${horizon.label}.`;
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
  const today = (report.calendar ?? []).filter((event) => event.date === report.asOf).map((event) => event.name);
  const week = (report.calendar ?? []).filter((event) => event.date > report.asOf).slice(0, 3).map((event) => event.name);
  const hot = (report.themeHeat ?? []).filter((row) => row.tooHot).map((row) => row.theme);
  const lines = morningLines([
    `Weather is ${report.weather.label}.${report.regime && settings["feature.risk_regime"] ? ` Volatility is ${report.regime.label}.` : ""} ${report.weather.reasons[0] ?? ""}`,
    settings["feature.risk_fed_odds"] ? report.fedOdds?.line : null,
    settings["feature.risk_calendar"] ? `Today: ${today.join(", ") || "no major release"}. This week: ${week.join(", ") || "quiet so far"}.` : null,
    `Themes: ${themes.slice(0, 3).join(", ") || "none"}.${settings["feature.risk_crowding"] && hot.length ? ` Too hot: ${hot.join(", ")}.` : ""}`,
    settings["feature.risk_breadth"] && report.breadth
      ? report.breadth.warning ??
        `${report.breadth.advancers} stocks up and ${report.breadth.decliners} down. ${report.breadth.above50 == null ? "50-day figure missing" : `${Math.round(report.breadth.above50 * 100)}% above the 50-day`}.`
      : null,
    settings["feature.risk_sizing"] ? report.sizing?.line : null,
    settings["feature.risk_news"] && headline ? headline : null,
  ]);
  if (!lines.length) return null;
  return (
    <section className="rc-card">
      <h2>Morning brief</h2>
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      <p className="source">Research only. This is not advice.</p>
    </section>
  );
}

export function UpgradeCards({
  report,
  history,
  settings,
}: {
  report: RiskReport;
  history: HistoryReport | null;
  settings: Settings;
}) {
  const heavy = bigNewsDays(report.calendar ?? []);
  return (
    <>
      {settings["feature.risk_leaders"] && report.leaders?.length ? (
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
      {settings["feature.risk_fed_odds"] ? (
        <section className="rc-card">
          <h2>Next Fed meeting</h2>
          {report.fedOdds ? (
            <>
              <p className="weather-lead">{report.fedOdds.line}</p>
              <p className="means">
                <strong>What this means:</strong> The what-if Fed slider is the surprise versus this expected move ({report.fedOdds.expectedBps >= 0 ? "+" : ""}
                {report.fedOdds.expectedBps} bp). A slider on no change is easier or tighter than the market, not a promise.
              </p>
              <p className="source">{report.fedOdds.detail}</p>
            </>
          ) : (
            <div className="note-bar">This card could not load. Free data was late or missing.</div>
          )}
        </section>
      ) : null}
      {settings["feature.risk_calendar"] ? (
        <section className="rc-card">
          <h2>Next two weeks</h2>
          <p className="means">
            <strong>What this means:</strong> These are scheduled US releases and earnings for the theme leaders. A heavy day can move the whole market, not just one stock.
          </p>
          {heavy.length ? <div className="note-bar">Big news this week: {heavy.map((date) => plainDate(date)).join(", ")}.</div> : null}
          {(report.calendar ?? []).slice(0, 8).map((event) => (
            <article key={`${event.date}-${event.name}`} className="badday">
              <div className="badday-name">
                {plainDay(event.date)} · {event.name}
              </div>
              <p className="source">
                {event.source}
                {typicalMove(event.kind, history) ? ` ${typicalMove(event.kind, history)}` : " No saved day-by-day sample for this kind of event."}
              </p>
            </article>
          ))}
          {(report.calendar?.length ?? 0) > 8 ? <p className="source">Showing 8 of {report.calendar?.length}.</p> : null}
          {report.calendarGaps?.map((gap) => (
            <p className="source" key={gap}>
              {gap}
            </p>
          ))}
        </section>
      ) : null}
      {settings["feature.risk_sizing"] && report.sizing ? (
        <section className="rc-card">
          <h2>How big a position</h2>
          <p className="weather-lead">{report.sizing.line}</p>
          <p className="means">
            <strong>What this means:</strong> Clear is a normal size, Watch is about half, and Storm is about a quarter or a day to sit out. Tight stops stay tight. This does not look at your holdings.
          </p>
          <p className="source">The size steps live in one config. Research only. This is not advice.</p>
        </section>
      ) : null}
      {settings["feature.risk_track"] && report.track ? (
        <section className="rc-card">
          <h2>How it did</h2>
          <p className="means">
            <strong>What this means:</strong> This is the median S&P move after days with that weather. It is a look back, not a promise for tomorrow.
          </p>
          {report.track.buckets.map((bucket) => (
            <article key={bucket.label} className="badday">
              <div className="badday-name">{bucket.label}</div>
              <p>
                {bucket.n} days. After 1 day {bucket.day1 == null ? "n/a" : percentText(bucket.day1, 1)}, after 5 days{" "}
                {bucket.day5 == null ? "n/a" : percentText(bucket.day5, 1)}, after 20 days {bucket.day20 == null ? "n/a" : percentText(bucket.day20, 1)}.
              </p>
            </article>
          ))}
          <p className="source">{report.track.note}</p>
        </section>
      ) : null}
      {settings["feature.risk_rotation"] && report.rotation?.length ? (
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
      {settings["feature.risk_breadth"] && report.breadth ? (
        <section className="rc-card">
          <h2>Breadth</h2>
          <p className="means">
            <strong>What this means:</strong> A rising index with fewer stocks joining in is a warning. The counts use the daily files the scanner already saved.
          </p>
          {report.breadth.warning ? <div className="note-bar">{report.breadth.warning}</div> : null}
          <p>
            {report.breadth.advancers} up, {report.breadth.decliners} down.{" "}
            {report.breadth.above50 == null ? "50-day figure missing." : `${Math.round(report.breadth.above50 * 100)}% above the 50-day.`}{" "}
            {report.breadth.above200 == null ? "200-day figure missing." : `${Math.round(report.breadth.above200 * 100)}% above the 200-day.`}{" "}
            {report.breadth.countedYear} names have a full year: {report.breadth.highs} at a high, {report.breadth.lows} at a low.
          </p>
        </section>
      ) : null}
      {settings["feature.risk_crowding"] && report.themeHeat?.length ? (
        <section className="rc-card">
          <h2>Too hot?</h2>
          <p className="means">
            <strong>What this means:</strong> Too hot means the theme is stretched. Pullbacks are more likely. The cutoffs live in one config.
          </p>
          {report.themeHeat.map((row) => (
            <p key={row.theme}>
              <strong>{row.theme}</strong>
              {row.tooHot ? " Too hot." : " Not stretched."}
              {row.aboveEma == null ? "" : ` ${percentText(row.aboveEma, 1)} vs the 21-day line.`}
              {row.fiveDay == null ? "" : ` ${percentText(row.fiveDay, 1)} in 5 days.`}
              {row.relativeVolume == null ? "" : ` Volume ${row.relativeVolume.toFixed(1)} times normal.`}
            </p>
          ))}
        </section>
      ) : null}
      {settings["feature.risk_regime"] && report.regime ? (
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
      {settings["feature.risk_season"] && report.season ? (
        <section className="rc-card">
          <h2>This time of year</h2>
          <p className="means">
            <strong>What this means:</strong> {report.season.line} {report.season.cycle.charAt(0).toUpperCase() + report.season.cycle.slice(1)}.
          </p>
          <p>
            This week: {report.season.weekMedian == null ? "n/a" : percentText(report.season.weekMedian, 1)} median,{" "}
            {report.season.weekUp == null ? "n/a" : `${Math.round(report.season.weekUp * 100)}% up`} ({report.season.weekN} weeks). This month:{" "}
            {report.season.monthMedian == null ? "n/a" : percentText(report.season.monthMedian, 1)} median,{" "}
            {report.season.monthUp == null ? "n/a" : `${Math.round(report.season.monthUp * 100)}% up`} ({report.season.monthN} months).
          </p>
          <p className="source">Daily S&P closes since 1927, when that file is present.</p>
        </section>
      ) : null}
    </>
  );
}
