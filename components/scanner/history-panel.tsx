"use client";

import { useMemo, useState } from "react";
import type { HistoryReport, OutcomeStat } from "@/lib/history/types";
import type { Move } from "@/lib/history/moves";
import type { Settings } from "@/lib/types";
import { percentText } from "@/lib/risk/words";

export function HistoryPanel({ report, settings }: { report: HistoryReport | null; settings: Settings }) {
  if (!report) {
    return (
      <section className="rc-card" data-risk-section="history">
        <h2>Market history</h2>
        <div className="card empty">Market history has not been saved yet. It is built with the morning scan.</div>
      </section>
    );
  }
  const any =
    settings.historyCoverage ||
    settings.historyMoves ||
    settings.historyEvents ||
    settings.historyPlaybook ||
    settings.historyChart ||
    settings.historyDaily ||
    settings.historyUpcoming ||
    settings.historyToday;
  if (!any) return null;
  return (
    <>
      {settings.historyToday ? <TodaySection report={report} /> : null}
      {settings.historyCoverage ? <CoverageSection report={report} /> : null}
      {settings.historyChart ? <ChartSection report={report} /> : null}
      {settings.historyMoves ? <MovesSection report={report} /> : null}
      {settings.historyEvents ? <EventsSection report={report} /> : null}
      {settings.historyPlaybook ? <PlaybookSection report={report} /> : null}
      {settings.historyDaily ? <DailySection report={report} /> : null}
      {settings.historyUpcoming ? <UpcomingSection report={report} /> : null}
    </>
  );
}

function TodaySection({ report }: { report: HistoryReport }) {
  return (
    <section className="rc-card" data-risk-section="history-today">
      <h2>Why the market moved</h2>
      <p className="quiet">{report.today?.sentence ?? "No session is saved yet."}</p>
      <details className="words">
        <summary>What this means</summary>
        <p>This tags the latest session with events that fell on that day. A quiet day can still move. No tag means none of the listed events landed then.</p>
      </details>
    </section>
  );
}

function CoverageSection({ report }: { report: HistoryReport }) {
  return (
    <section className="rc-card" data-risk-section="history-coverage">
      <h2>What the history covers</h2>
      <p className="quiet">Free data only. A blank end date means that series did not download.</p>
      <div className="scroll">
        <table className="sheet">
          <thead>
            <tr>
              <th>Dataset</th>
              <th>From</th>
              <th>To</th>
              <th>How often</th>
            </tr>
          </thead>
          <tbody>
            {report.coverage.map((row) => (
              <tr key={row.id}>
                <td title={row.note}>
                  {row.name}
                  <span className="fine"> {row.source}</span>
                </td>
                <td>{row.start ?? "—"}</td>
                <td>{row.end ?? "—"}</td>
                <td>{row.frequency}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {report.gaps.length ? (
        <ul className="reason-list">
          {report.gaps.map((gap) => (
            <li key={gap}>{gap}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function ChartSection({ report }: { report: HistoryReport }) {
  const points = report.chart;
  if (points.length < 2) return null;
  const width = 800;
  const height = 220;
  const min = Math.min(...points.map((point) => point.value));
  const max = Math.max(...points.map((point) => point.value));
  const span = Math.max(1, max - min);
  const xOf = (date: string) => {
    const start = Date.parse(points[0].date);
    const end = Date.parse(points[points.length - 1].date);
    const t = Date.parse(date);
    return ((t - start) / Math.max(1, end - start)) * width;
  };
  const yOf = (value: number) => height - 16 - ((value - min) / span) * (height - 32);
  const line = points.map((point) => `${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`).join(" ");
  return (
    <section className="rc-card" data-risk-section="history-chart">
      <h2>Since 1871</h2>
      <p className="quiet">
        A growth line of monthly US stock prices. Shiller until daily S&P prices begin, then the S&P 500. Dots are named events. This is price, not a forecast.
      </p>
      <svg className="history-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="US stock prices since 1871">
        <polyline className="history-line" fill="none" points={line} />
        {report.markers.map((marker) => (
          <circle key={marker.date + marker.name} cx={xOf(marker.date)} cy={16} r={3} className="history-marker">
            <title>{marker.name}</title>
          </circle>
        ))}
      </svg>
    </section>
  );
}

function MovesSection({ report }: { report: HistoryReport }) {
  const [kind, setKind] = useState<Move["kind"] | "all">("bear");
  const [sort, setSort] = useState<"date" | "depth">("date");
  const rows = useMemo(() => {
    const list = report.moves.filter((move) => kind === "all" || move.kind === kind);
    return [...list].sort((a, b) => (sort === "depth" ? a.depth - b.depth : a.start.localeCompare(b.start)));
  }, [report.moves, kind, sort]);
  return (
    <section className="rc-card" data-risk-section="history-moves">
      <h2>Bears, corrections, bulls, and crash days</h2>
      <p className="quiet">
        A bear is a close 20% or more below a peak. A correction is 10% to just under 20%. A bull is a 20% rise off that low. A crash day is one session down 5% or more. Before December 1927 this uses Shiller monthly prices.
      </p>
      <div className="filter-row">
        {(["bear", "correction", "bull", "crash", "all"] as const).map((item) => (
          <button key={item} type="button" className={item === kind ? "filter on" : "filter"} onClick={() => setKind(item)}>
            {item}
          </button>
        ))}
        <button type="button" className="filter" onClick={() => setSort(sort === "date" ? "depth" : "date")}>
          Sort by {sort === "date" ? "size" : "date"}
        </button>
      </div>
      <div className="scroll">
        <table className="sheet">
          <thead>
            <tr>
              <th>Kind</th>
              <th>From</th>
              <th>To</th>
              <th>Size</th>
              <th>Length</th>
              <th>Recovery</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 80).map((move) => (
              <tr key={`${move.kind}-${move.start}-${move.end}`}>
                <td>{move.kind}</td>
                <td>{move.start}</td>
                <td>{move.end}</td>
                <td className={move.depth >= 0 ? "up" : "down"}>{percentText(move.depth, 1)}</td>
                <td>
                  {move.sessions} {move.unit === "month" ? "months" : "sessions"}
                </td>
                <td>{move.recoverySessions == null ? "Not yet" : `${move.recoverySessions} ${move.unit === "month" ? "months" : "sessions"}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 80 ? <p className="fine">Showing 80 of {rows.length}.</p> : null}
    </section>
  );
}

function EventsSection({ report }: { report: HistoryReport }) {
  const [category, setCategory] = useState<string>("all");
  const [sort, setSort] = useState<"date" | "move">("date");
  const categories = ["all", ...new Set(report.events.map((event) => event.category))];
  const rows = [...report.events]
    .filter((event) => category === "all" || event.category === category)
    .sort((a, b) => (sort === "move" ? (a.spx ?? 0) - (b.spx ?? 0) : a.start.localeCompare(b.start)));
  return (
    <section className="rc-card" data-risk-section="history-events">
      <h2>Named events</h2>
      <p className="quiet">The cause is from the cited source. The percent is calculated from prices. A dash means that market was not in the free data yet.</p>
      <div className="filter-row">
        {categories.map((item) => (
          <button key={item} type="button" className={item === category ? "filter on" : "filter"} onClick={() => setCategory(item)}>
            {item}
          </button>
        ))}
        <button type="button" className="filter" onClick={() => setSort(sort === "date" ? "move" : "date")}>
          Sort by {sort === "date" ? "S&P move" : "date"}
        </button>
      </div>
      <div className="stack">
        {rows.map((event) => (
          <article key={event.id} className="card event-card">
            <p className="kicker">{event.category}</p>
            <h3>{event.name}</h3>
            <p>{event.cause}</p>
            <p className={event.spx != null && event.spx < 0 ? "down" : "up"}>
              US stocks {event.spx == null ? "—" : percentText(event.spx, 1)}
              {event.recoverySessions != null ? `, back in ${event.recoverySessions} sessions` : ""}
            </p>
            <p className="fine">
              {event.start} to {event.end}. {event.source}.{" "}
              <a href={event.url}>Source</a>
            </p>
            {event.assets.length ? (
              <p className="quiet">
                {event.assets.slice(0, 8).map((asset) => `${asset.name} ${formatAsset(asset.name, asset.ret)}`).join(" · ")}
              </p>
            ) : (
              <p className="quiet">Other markets in this file do not cover this window.</p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

function PlaybookSection({ report }: { report: HistoryReport }) {
  return (
    <section className="rc-card" data-risk-section="history-playbook">
      <h2>How the market usually reacts</h2>
      <p className="quiet">Median and worst US stock move for each kind of cause. Recovery is in sessions, and only when daily prices cover the event.</p>
      <div className="scroll">
        <table className="sheet">
          <thead>
            <tr>
              <th>Cause</th>
              <th>Cases</th>
              <th>Median</th>
              <th>Worst</th>
              <th>Median recovery</th>
              <th>Held up best</th>
            </tr>
          </thead>
          <tbody>
            {report.playbook.map((row) => (
              <tr key={row.category}>
                <td>{row.label}</td>
                <td>{row.n}</td>
                <td>{row.median == null ? "—" : percentText(row.median, 1)}</td>
                <td>{row.worst == null ? "—" : percentText(row.worst, 1)}</td>
                <td>{row.medianRecovery == null ? "—" : `${Math.round(row.medianRecovery)} sessions`}</td>
                <td>{row.heldUp ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function DailySection({ report }: { report: HistoryReport }) {
  return (
    <section className="rc-card" data-risk-section="history-daily">
      <h2>Day by day</h2>
      <p className="quiet">
        Fed days use the New York Fed effective rate for the hike, cut, or hold, and the 2-year yield that day as the surprise. Oil days are a 5% move. CPI rows are the whole month, because the release calendar was not available. Hit rate is the share of times the S&P was up.
      </p>
      {report.outcomes.map((outcome) => (
        <OutcomeTable key={outcome.id} outcome={outcome} />
      ))}
    </section>
  );
}

function OutcomeTable({ outcome }: { outcome: OutcomeStat }) {
  const usable = outcome.horizons.filter((horizon) => horizon.n > 0);
  if (!usable.length) return null;
  return (
    <div className="card outcome-card">
      <h3>
        {outcome.outcome} <span className="fine">n={outcome.n}</span>
      </h3>
      <div className="scroll">
        <table className="sheet">
          <thead>
            <tr>
              <th>Window</th>
              <th>Median</th>
              <th>Average</th>
              <th>Up</th>
              <th>Worst</th>
              <th>Best</th>
            </tr>
          </thead>
          <tbody>
            {usable.map((horizon) => (
              <tr key={horizon.id}>
                <td>{horizon.label}</td>
                <td>{fmt(outcome, horizon.median)}</td>
                <td>{fmt(outcome, horizon.average)}</td>
                <td>{horizon.hitRate == null ? "—" : `${Math.round(horizon.hitRate * 100)}%`}</td>
                <td>{fmt(outcome, horizon.worst)}</td>
                <td>{fmt(outcome, horizon.best)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function UpcomingSection({ report }: { report: HistoryReport }) {
  return (
    <section className="rc-card" data-risk-section="history-upcoming">
      <h2>Next two weeks</h2>
      {report.upcoming.length ? (
        report.upcoming.map((item) => (
          <article key={item.date + item.name} className="card">
            <p className="kicker">{item.date}</p>
            <h3>{item.name}</h3>
            <p className="fine">{item.source}</p>
            {item.lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </article>
        ))
      ) : (
        <div className="card empty">No Fed meeting is on the free calendar in the next two weeks. Other release calendars were not available.</div>
      )}
    </section>
  );
}

function formatAsset(name: string, value: number | null): string {
  if (value == null) return "—";
  if (name.includes("percentage points")) {
    const sign = value > 0 ? "+" : "";
    return `${sign}${value.toFixed(2)} pp`;
  }
  return percentText(value, 1);
}

function fmt(_outcome: OutcomeStat, value: number | null): string {
  if (value == null) return "—";
  return percentText(value, 1);
}
