"use client";

import { useMemo, useState } from "react";
import { scenarioImpact } from "@/lib/risk/math";
import type { FactorKey, HorizonLoss, RiskReport, Shock } from "@/lib/risk/types";
import { FACTOR_KEYS } from "@/lib/risk/types";
import { anyRiskOn } from "@/lib/settings";
import type { Run, Settings } from "@/lib/types";
import type { HistoryReport } from "@/lib/history/types";
import type { NewsReport } from "@/lib/news/types";
import { HistoryPanel } from "./history-panel";
import { NewsPanel } from "./news-panel";
import { betaSentence, formatDays, lossText, money, percentText, shockSummary } from "@/lib/risk/words";
import { Button } from "@/components/ui/button";
import { Footer, Header } from "./chrome";
import { useSettings } from "./use-settings";

const ZERO: Shock = { oil: 0, inflation: 0, fed: 0, rates: 0, gpr: 0, vix: 0 };

const FACTOR_HEAD: Record<FactorKey, string> = {
  market: "Market",
  oil: "Oil",
  rates: "10-year",
  fed: "Fed",
  inflation: "Inflation",
  dollar: "Dollar",
  credit: "Credit",
  vix: "VIX",
  gpr: "GPR",
};

export function RiskScreen({
  run,
  initialSettings,
  report,
  history = null,
  news = null,
}: {
  run: Run;
  initialSettings: Settings;
  report: RiskReport | null;
  history?: HistoryReport | null;
  news?: NewsReport | null;
}) {
  const { settings } = useSettings(initialSettings);
  const on = anyRiskOn(settings);

  return (
    <main className="page" data-page="risk">
      <Header
        run={run}
        lede="How the US market, the sectors, and today's themes have moved with the big forces."
      />
      {!report ? (
        <div className="card empty">
          The risk check has not been saved yet. It is built at the end of the morning scan.
        </div>
      ) : !on ? (
        <div className="card empty">Every risk check is turned off. Turn one on in Settings.</div>
      ) : (
        <RiskBody report={report} settings={settings} history={history} news={news} />
      )}
      {report ? null : <HistoryPanel report={history} settings={settings} />}
      {report ? null : <NewsPanel report={news} settings={settings} />}
      <Footer example={run.example} />
    </main>
  );
}

function RiskBody({
  report,
  settings,
  history,
  news,
}: {
  report: RiskReport;
  settings: Settings;
  history: HistoryReport | null;
  news: NewsReport | null;
}) {
  const factors = FACTOR_KEYS.filter((key) => report.factors.includes(key));
  return (
    <>
      {report.warnings.length ? <p className="note">{report.warnings.join(" ")}</p> : null}
      <p className="quiet">Prices through {pretty(report.asOf)}. US stocks only. Research, not a forecast.</p>

      {settings.riskMacro ? (
        <MacroSection report={report} historyNote={history?.links.weather ?? null} newsNote={news?.mood.sentence ?? null} />
      ) : null}
      {settings.riskFactors ? <FactorSection report={report} factors={factors} /> : null}
      {settings.riskStress ? <StressSection report={report} /> : null}
      {settings.riskScenarios ? <ScenarioSection report={report} history={history} /> : null}
      {settings.riskVar ? <LossSection report={report} /> : null}
      {settings.riskCorrelation ? <CorrSection report={report} /> : null}
      {settings.riskLiquidity ? <LiquiditySection report={report} /> : null}

      <HistoryPanel report={history} settings={settings} />
      <NewsPanel report={news} settings={settings} />

      <details className="words">
        <summary>Where these numbers come from</summary>
        {report.sources.map((source) => (
          <p key={source.name}>
            <b>{source.name}.</b> {source.detail}
          </p>
        ))}
      </details>
    </>
  );
}

function MacroSection({
  report,
  historyNote,
  newsNote,
}: {
  report: RiskReport;
  historyNote: string | null;
  newsNote: string | null;
}) {
  return (
    <section className="block" data-risk-section="macro">
      <h2>Macro dashboard</h2>
      <p className={`weather ${weatherClass(report.weather.label)}`}>{report.weather.label}</p>
      <ul className="reason-list">
        {report.weather.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
        {historyNote ? <li>{historyNote}</li> : null}
        {newsNote ? <li>{newsNote}</li> : null}
      </ul>
      <div className="macro-grid">
        {report.macro.map((card) => (
          <article key={card.id} className="card macro-card">
            <p className="kicker">{card.name}</p>
            <p className={`macro-level ${card.tone === "up" ? "up" : card.tone === "down" ? "down" : ""}`}>{card.level}</p>
            <p className="quiet">{card.trend}</p>
          </article>
        ))}
      </div>
      <details className="words">
        <summary>What this means</summary>
        <p>
          Calm means none of the warning signs are flashing. Watch means one of them is. Stormy means several
          are flashing at once, or one of them is extreme. It describes the backdrop. It does not say what to buy.
        </p>
      </details>
    </section>
  );
}

function FactorSection({ report, factors }: { report: RiskReport; factors: FactorKey[] }) {
  return (
    <section className="block" data-risk-section="factors">
      <h2>Factor exposure</h2>
      <p className="quiet">
        A 36-month fit of monthly moves. Market, oil, and the dollar are the percent move when that series moves
        1%. The 10-year, the Fed, inflation, and credit are the percent move when that series rises 1 percentage
        point. The VIX and GPR are the percent move when that index rises 1 point.
      </p>
      <div className="scroll">
        <table className="sheet">
          <thead>
            <tr>
              <th>Group</th>
              {factors.map((key) => (
                <th key={key}>{FACTOR_HEAD[key]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.betas.map((row) => (
              <tr key={row.id}>
                <td>
                  {row.name}
                  <span className="fine"> {row.months ? `${row.months} mo` : ""}</span>
                </td>
                {factors.map((key) => (
                  <td key={key} className={betaClass(row.betas[key])}>
                    {betaCell(key, row.betas[key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="stack">
        {report.betas
          .filter((row) => row.kind !== "sector")
          .map((row) => (
            <p key={row.id} className="quiet">
              {betaSentence(row.name, row.betas)}
            </p>
          ))}
      </div>
      <details className="words">
        <summary>What this means</summary>
        <p>
          These are how the group has moved in the past when each force moved, with the other forces held in the
          math. Two forces that rise together share the credit, so a single column is not a promise. A blank cell
          means that series was missing or the history was too short.
        </p>
      </details>
    </section>
  );
}

function StressSection({ report }: { report: RiskReport }) {
  const names = report.stress[0]?.cells ?? [];
  return (
    <section className="block" data-risk-section="stress">
      <h2>Past stress</h2>
      <p className="quiet">Close-to-close return over each window. A dash means the fund was not listed yet, or the history does not cover it.</p>
      <div className="scroll">
        <table className="sheet">
          <thead>
            <tr>
              <th>Episode</th>
              {names.map((cell) => (
                <th key={cell.id} title={cell.name}>
                  {short(cell.name)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.stress.map((row) => (
              <tr key={row.id}>
                <td title={row.blurb}>
                  {row.name}
                  <span className="fine"> {pretty(row.start)}</span>
                </td>
                {row.cells.map((cell) => (
                  <td key={cell.id} className={cell.ret == null ? "" : cell.ret >= 0 ? "up" : "down"}>
                    {cell.ret == null ? "—" : percentText(cell.ret, 1)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="words">
        <summary>What this means</summary>
        <p>
          This is what already happened, not a prediction of the next shock. The CPI rows are the largest inflation
          surprises, and the return is the month the number was published.
        </p>
      </details>
    </section>
  );
}

function ScenarioSection({ report, history }: { report: RiskReport; history: HistoryReport | null }) {
  const [shock, setShock] = useState<Shock>(ZERO);
  const summary = shockSummary(shock);
  const rows = useMemo(
    () =>
      report.betas.map((row) => {
        const result = scenarioImpact(row.betas, shock);
        return { ...row, impact: result.impact, missing: result.missing };
      }),
    [report.betas, shock],
  );
  const set = (key: keyof Shock, value: number) => setShock((current) => ({ ...current, [key]: value }));
  return (
    <section className="block" data-risk-section="scenarios">
      <h2>What if</h2>
      <p className="quiet">The estimate is the factor fit times the move you pick. It is a straight-line sketch.</p>
      <div className="card slider-card">
        <Slider label="Oil" min={-30} max={30} step={1} value={shock.oil * 100} suffix="%" onChange={(value) => set("oil", value / 100)} />
        <Slider
          label="CPI surprise"
          min={-0.5}
          max={0.5}
          step={0.05}
          value={shock.inflation}
          suffix=" pp"
          digits={2}
          onChange={(value) => set("inflation", value)}
        />
        <Slider label="Fed" min={-50} max={100} step={5} value={shock.fed * 100} suffix=" bps" onChange={(value) => set("fed", value / 100)} />
        <Slider
          label="10-year yield"
          min={-50}
          max={100}
          step={5}
          value={shock.rates * 100}
          suffix=" bps"
          onChange={(value) => set("rates", value / 100)}
        />
        <Slider label="Geopolitical risk" min={-40} max={80} step={5} value={shock.gpr} suffix=" pts" onChange={(value) => set("gpr", value)} />
        <Slider label="VIX" min={-10} max={30} step={1} value={shock.vix} suffix=" pts" onChange={(value) => set("vix", value)} />
        <Button type="button" variant="outline" size="sm" onClick={() => setShock(ZERO)}>
          Reset sliders
        </Button>
        {history ? (
          <div className="stack">
            {shock.oil && history.links.oil ? <p className="quiet">{history.links.oil}</p> : null}
            {shock.inflation && history.links.inflation ? <p className="quiet">{history.links.inflation}</p> : null}
            {(shock.fed || shock.rates) && history.links.fed ? <p className="quiet">{history.links.fed}</p> : null}
            {shock.gpr && history.links.gpr ? <p className="quiet">{history.links.gpr}</p> : null}
            {shock.vix && history.links.vix ? <p className="quiet">{history.links.vix}</p> : null}
          </div>
        ) : null}
      </div>
      {summary ? <p className="note">Sketch for {summary}.</p> : <p className="quiet">Move a slider to see the estimate.</p>}
      <div className="scroll">
        <table className="sheet">
          <thead>
            <tr>
              <th>Group</th>
              <th>Estimated move</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td className={row.impact > 0.0005 ? "up" : row.impact < -0.0005 ? "down" : ""}>
                  {percentText(row.impact, 1)}
                  {row.missing.length ? <span className="fine"> partial</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="words">
        <summary>What this means</summary>
        <p>
          Partial means one of the sliders you moved has no factor for that group, so that part is left out. The
          number is not a price target. Markets do not move in a straight line, and the fit is from past months.
        </p>
      </details>
    </section>
  );
}

function LossSection({ report }: { report: RiskReport }) {
  return (
    <section className="block" data-risk-section="loss">
      <h2>Loss estimates</h2>
      <p className="quiet">
        Built from the last {report.loss[0]?.days ?? 0} trading days. The percent is a loss, so 2% means down 2%.
        The average bad day is the average of the days that were at least that bad.
      </p>
      <h3>From past days</h3>
      <LossTable rows={report.loss} pick={(row) => row.hist} />
      <h3>From a simple model</h3>
      <p className="quiet">Each day is drawn from the recent average and swing, 5,000 times, with a fixed seed.</p>
      <LossTable rows={report.loss} pick={(row) => row.model} />
      <details className="words">
        <summary>What this means</summary>
        <p>
          A 95% one-day loss means only about 1 past day in 20 was worse. The 99% line is the rarer tail. The
          10-day lines use overlapping 10-day stretches, so neighboring stretches share days. The model is a
          sketch. It assumes tomorrow looks like the recent average, which is the part that fails in a crisis.
        </p>
      </details>
    </section>
  );
}

function LossTable({ rows, pick }: { rows: RiskReport["loss"]; pick: (row: RiskReport["loss"][number]) => HorizonLoss }) {
  return (
    <div className="scroll">
      <table className="sheet">
        <thead>
          <tr>
            <th>Group</th>
            <th>1-day 95%</th>
            <th>Avg bad day</th>
            <th>1-day 99%</th>
            <th>Avg bad day</th>
            <th>10-day 95%</th>
            <th>Avg bad 10 days</th>
            <th>10-day 99%</th>
            <th>Avg bad 10 days</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const loss = pick(row);
            return (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td>{lossText(loss.d1_95)}</td>
                <td>{lossText(loss.es1_95)}</td>
                <td>{lossText(loss.d1_99)}</td>
                <td>{lossText(loss.es1_99)}</td>
                <td>{lossText(loss.d10_95)}</td>
                <td>{lossText(loss.es10_95)}</td>
                <td>{lossText(loss.d10_99)}</td>
                <td>{lossText(loss.es10_99)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CorrSection({ report }: { report: RiskReport }) {
  const { labels, values } = report.correlation;
  return (
    <section className="block" data-risk-section="correlation">
      <h2>Correlation and crowding</h2>
      <p className="quiet">{report.crowding}</p>
      <p className="quiet">Last 60 trading days. 1 means they moved together. Negative means they moved apart.</p>
      <div className="scroll">
        <table className="sheet corr-sheet">
          <thead>
            <tr>
              <th />
              {labels.map((label) => (
                <th key={label.id} title={label.name}>
                  {short(label.name)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {labels.map((label, row) => (
              <tr key={label.id}>
                <td title={label.name}>{short(label.name)}</td>
                {values[row].map((value, col) => (
                  <td key={labels[col].id} style={{ background: corrColor(value) }} title={label.name + " and " + labels[col].name}>
                    {value == null ? "—" : value.toFixed(2)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="words">
        <summary>What this means</summary>
        <p>
          A high number means the two groups rose and fell together recently. Crowding is when the themes in
          the latest scan also share a large bet on the same force, such as oil. Sharing the broad market is normal.
        </p>
      </details>
    </section>
  );
}

function LiquiditySection({ report }: { report: RiskReport }) {
  return (
    <section className="block" data-risk-section="liquidity">
      <h2>Liquidity</h2>
      <p className="quiet">
        A typical position is {money(report.positionDollars)}. Days to exit assumes you sell no more than{" "}
        {Math.round(report.participation * 100)}% of a normal day of dollar volume. Slowest names first.
      </p>
      {report.liquidity.length ? (
        <div className="stack">
          {report.liquidity.map((row) => (
            <article key={row.symbol} className="card liquid-row">
              <div>
                <b>
                  {row.symbol} · {row.name}
                </b>
                <p className="quiet">
                  {row.theme} · about {money(row.dollarVolume)} a day
                </p>
              </div>
              <p className="liquid-days">{formatDays(row.days)}</p>
            </article>
          ))}
        </div>
      ) : (
        <div className="card empty">The latest themes have no volume figure yet.</div>
      )}
      <details className="words">
        <summary>What this means</summary>
        <p>
          Under a day means the name trades so much that a {money(report.positionDollars)} sale is a small slice of
          a normal day. A larger number means you would need more sessions to get out without being a big part of
          the volume. This is the same typical size for every name. It is not a personal account.
        </p>
      </details>
    </section>
  );
}

function Slider({
  label,
  min,
  max,
  step,
  value,
  suffix,
  digits = 0,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  suffix: string;
  digits?: number;
  onChange: (value: number) => void;
}) {
  const shown = `${value > 0 ? "+" : ""}${value.toFixed(digits)}${suffix}`;
  return (
    <label className="slider-row">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={shown}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="slider-value">{shown}</span>
    </label>
  );
}

function betaCell(key: FactorKey, beta: number | undefined): string {
  if (typeof beta !== "number" || !Number.isFinite(beta)) return "—";
  if (key === "market" || key === "oil" || key === "dollar") return beta.toFixed(2);
  if (key === "vix" || key === "gpr") return (beta * 100).toFixed(2);
  return (beta * 100).toFixed(1);
}

function betaClass(beta: number | undefined): string {
  if (typeof beta !== "number" || !Number.isFinite(beta) || Math.abs(beta) < 1e-6) return "";
  return beta > 0 ? "up" : "down";
}

function corrColor(value: number | null): string {
  if (value == null) return "transparent";
  if (value >= 0) return `rgba(224, 138, 44, ${0.08 + Math.min(1, value) * 0.72})`;
  return `rgba(59, 111, 212, ${0.08 + Math.min(1, -value) * 0.72})`;
}

function weatherClass(label: RiskReport["weather"]["label"]): string {
  if (label === "Calm") return "weather-calm";
  if (label === "Stormy") return "weather-stormy";
  return "weather-watch";
}

function short(name: string): string {
  if (name.length <= 14) return name;
  return `${name.slice(0, 13)}…`;
}

function pretty(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}
