"use client";

import { useMemo, useState } from "react";
import type { HistoryReport, OutcomeStat } from "@/lib/history/types";
import type { Move } from "@/lib/history/moves";
import type { Settings } from "@/lib/types";
import { plainDate, plainDay, plainSpan } from "@/lib/risk/desk";
import { percentText } from "@/lib/risk/words";
import { Fold, MoreRows } from "./fold";

export function HistoryPanel({ report, settings }: { report: HistoryReport | null; settings: Settings }) {
  if (!report) {
    return (
      <section className="rc-card" data-risk-section="history">
        <h2>Market history</h2>
        <p className="fold-summary">Market history has not been saved yet. It is built with the morning scan.</p>
      </section>
    );
  }
  const historyOn =
    settings.historyCoverage ||
    settings.historyMoves ||
    settings.historyEvents ||
    settings.historyPlaybook ||
    settings.historyChart ||
    settings.historyToday;
  const dailyOn = settings.historyDaily || settings.historyUpcoming;
  if (!historyOn && !dailyOn) return null;
  return (
    <>
      {historyOn ? (
        <Fold title="Market history" summary={historySummary(report)} section="history">
          {settings.historyToday ? <TodaySection report={report} /> : null}
          {settings.historyCoverage ? <CoverageSection report={report} /> : null}
          {settings.historyChart ? <ChartSection report={report} /> : null}
          {settings.historyMoves ? <MovesSection report={report} /> : null}
          {settings.historyEvents ? <EventsSection report={report} /> : null}
          {settings.historyPlaybook ? <PlaybookSection report={report} /> : null}
        </Fold>
      ) : null}
      {dailyOn ? (
        <Fold title="Daily event reactions" summary={dailySummary(report)} section="history-daily">
          {settings.historyDaily ? <DailySection report={report} /> : null}
          {settings.historyUpcoming ? <UpcomingSection report={report} /> : null}
        </Fold>
      ) : null}
    </>
  );
}

function historySummary(report: HistoryReport): string {
  const bears = report.moves.filter((move) => move.kind === "bear").length;
  const corrections = report.moves.filter((move) => move.kind === "correction").length;
  const crashes = report.moves.filter((move) => move.kind === "crash").length;
  return `${bears} bears, ${corrections} corrections, and ${crashes} crash days, plus ${report.events.length} named events.`;
}

function dailySummary(report: HistoryReport): string {
  const kinds = report.outcomes.filter((outcome) => outcome.n > 0).length;
  const next = report.upcoming[0];
  if (next) return `${kinds} kinds of past days. Next up: ${next.name} on ${plainDay(next.date)}.`;
  return `${kinds} kinds of past days, from Fed decisions to oil jumps.`;
}

function TodaySection({ report }: { report: HistoryReport }) {
  return (
    <div className="fold-block" data-risk-section="history-today">
      <h3>Why the market moved</h3>
      <p className="quiet">{report.today?.sentence ?? "No session is saved yet."}</p>
      <details className="words">
        <summary>What this means</summary>
        <p>This tags the latest session with events that fell on that day. A quiet day can still move. No tag means none of the listed events landed then.</p>
      </details>
    </div>
  );
}

function CoverageSection({ report }: { report: HistoryReport }) {
  return (
    <div className="fold-block" data-risk-section="history-coverage">
      <h3>What the history covers</h3>
      <p className="quiet">Free data only. A blank end date means that series did not download.</p>
      <MoreRows count={report.coverage.length} limit={6}>
        {(shown) => (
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
                {report.coverage.slice(0, shown).map((row) => (
                  <tr key={row.id}>
                    <td title={row.note}>
                      {row.name}
                      <span className="fine"> {row.source}</span>
                    </td>
                    <td>{row.start ? plainDate(row.start) : "n/a"}</td>
                    <td>{row.end ? plainDate(row.end) : "n/a"}</td>
                    <td>{row.frequency}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </MoreRows>
      {report.gaps.length ? (
        <ul className="reason-list">
          {report.gaps.map((gap) => (
            <li key={gap}>{gap}</li>
          ))}
        </ul>
      ) : null}
    </div>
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
    <div className="fold-block" data-risk-section="history-chart">
      <h3>Since 1871</h3>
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
    </div>
  );
}

function MovesSection({ report }: { report: HistoryReport }) {
  const [kind, setKind] = useState<Move["kind"] | "all">("bear");
  const [sort, setSort] = useState<"date" | "depth">("date");
  const rows = useMemo(() => {
    const list = report.moves.filter((move) => kind === "all" || move.kind === kind);
    return [...list].sort((a, b) => (sort === "depth" ? a.depth - b.depth : b.start.localeCompare(a.start)));
  }, [report.moves, kind, sort]);
  return (
    <div className="fold-block" data-risk-section="history-moves">
      <h3>Bears, corrections, bulls, and crash days</h3>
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
      <MoreRows count={rows.length} limit={6}>
        {(shown) => (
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
                {rows.slice(0, shown).map((move) => (
                  <tr key={`${move.kind}-${move.start}-${move.end}`}>
                    <td>{move.kind}</td>
                    <td>{plainDate(move.start)}</td>
                    <td>{plainDate(move.end)}</td>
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
        )}
      </MoreRows>
    </div>
  );
}

function EventsSection({ report }: { report: HistoryReport }) {
  const [category, setCategory] = useState<string>("all");
  const [sort, setSort] = useState<"date" | "move">("date");
  const categories = ["all", ...new Set(report.events.map((event) => event.category))];
  const rows = [...report.events]
    .filter((event) => category === "all" || event.category === category)
    .sort((a, b) => (sort === "move" ? (a.spx ?? 0) - (b.spx ?? 0) : b.start.localeCompare(a.start)));
  return (
    <div className="fold-block" data-risk-section="history-events">
      <h3>Named events</h3>
      <p className="quiet">The cause is from the cited source. The percent is calculated from prices. n/a means that market was not in the free data yet.</p>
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
      <MoreRows count={rows.length} limit={4}>
        {(shown) => (
          <div className="stack">
            {rows.slice(0, shown).map((event) => (
              <article key={event.id} className="card event-card">
                <p className="kicker">{event.category}</p>
                <h3>{event.name}</h3>
                <p>{event.cause}</p>
                <p className={event.spx != null && event.spx < 0 ? "down" : "up"}>
                  US stocks {event.spx == null ? "n/a" : percentText(event.spx, 1)}
                  {event.recoverySessions != null ? `, back in ${event.recoverySessions} sessions` : ""}
                </p>
                <p className="fine">
                  {plainSpan(event.start, event.end)}. {event.source}. <a href={event.url}>Source</a>
                </p>
                {event.assets.length ? (
                  <p className="quiet">
                    {event.assets
                      .filter((asset) => asset.ret != null)
                      .slice(0, 6)
                      .map((asset) => `${asset.name} ${formatAsset(asset.name, asset.ret)}`)
                      .join(" · ")}
                  </p>
                ) : (
                  <p className="quiet">Other markets in this file do not cover this window.</p>
                )}
              </article>
            ))}
          </div>
        )}
      </MoreRows>
    </div>
  );
}

function PlaybookSection({ report }: { report: HistoryReport }) {
  return (
    <div className="fold-block" data-risk-section="history-playbook">
      <h3>How the market usually reacts</h3>
      <p className="quiet">Median and worst US stock move for each kind of cause. Recovery is in sessions, and only when daily prices cover the event.</p>
      <MoreRows count={report.playbook.length} limit={5}>
        {(shown) => (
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
                {report.playbook.slice(0, shown).map((row) => (
                  <tr key={row.category}>
                    <td>{row.label}</td>
                    <td>{row.n}</td>
                    <td>{row.median == null ? "n/a" : percentText(row.median, 1)}</td>
                    <td>{row.worst == null ? "n/a" : percentText(row.worst, 1)}</td>
                    <td>{row.medianRecovery == null ? "n/a" : `${Math.round(row.medianRecovery)} sessions`}</td>
                    <td>{row.heldUp ?? "n/a"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </MoreRows>
    </div>
  );
}

function DailySection({ report }: { report: HistoryReport }) {
  const rows = report.outcomes.filter((outcome) => outcome.horizons.some((horizon) => horizon.n > 0));
  return (
    <div className="fold-block" data-risk-section="history-outcomes">
      <h3>How those days turned out</h3>
      <p className="quiet">
        Fed days use the New York Fed effective rate for the hike, cut, or hold, and the 2-year yield that day as the surprise. Oil days are a 5% move. CPI rows are the whole month, because the release calendar was not available. Hit rate is the share of times the S&P was up.
      </p>
      <MoreRows count={rows.length} limit={4}>
        {(shown) => (
          <>
            {rows.slice(0, shown).map((outcome) => (
              <OutcomeTable key={outcome.id} outcome={outcome} />
            ))}
          </>
        )}
      </MoreRows>
    </div>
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
                <td>{fmt(horizon.median)}</td>
                <td>{fmt(horizon.average)}</td>
                <td>{horizon.hitRate == null ? "n/a" : `${Math.round(horizon.hitRate * 100)}%`}</td>
                <td>{fmt(horizon.worst)}</td>
                <td>{fmt(horizon.best)}</td>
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
    <div className="fold-block" data-risk-section="history-upcoming">
      <h3>Next two weeks</h3>
      {report.upcoming.length ? (
        <MoreRows count={report.upcoming.length} limit={3}>
          {(shown) => (
            <>
              {report.upcoming.slice(0, shown).map((item) => (
                <article key={item.date + item.name} className="card">
                  <p className="kicker">{plainDay(item.date)}</p>
                  <h3>{item.name}</h3>
                  <p className="fine">{item.source}</p>
                  {item.lines.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </article>
              ))}
            </>
          )}
        </MoreRows>
      ) : (
        <div className="card empty">No Fed meeting is on the free calendar in the next two weeks. Other release calendars were not available.</div>
      )}
    </div>
  );
}

function formatAsset(name: string, value: number | null): string {
  if (value == null) return "n/a";
  if (name.includes("percentage points")) {
    const sign = value > 0 ? "+" : "";
    return `${sign}${value.toFixed(2)} pp`;
  }
  return percentText(value, 1);
}

function fmt(value: number | null): string {
  if (value == null) return "n/a";
  return percentText(value, 1);
}
