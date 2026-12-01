"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { HistoryReport } from "@/lib/history/types";
import {
  FACTOR_COLUMNS,
  PAST_SHOCKS,
  WHATIF_EXAMPLE,
  estimateLabel,
  weakCreditNote,
  crowdingPairs,
  factorChip,
  heatStyle,
  liquidityRating,
  plainSpan,
  riskMoveTone,
  themeOmissions,
  scenarioEstimate,
  signedFromPhrase,
  stressBarWidth,
  tenYearPercent,
  weatherMeans,
  whatIfShock,
  type RiskTone,
} from "@/lib/risk/desk";
import { scenarioImpact } from "@/lib/risk/math";
import type { BetaRow, FactorKey, MacroCard, RiskReport, Shock, StressCell } from "@/lib/risk/types";
import { percentText } from "@/lib/risk/words";
import type { Settings } from "@/lib/types";
import { Fold, MoreRows } from "./fold";
import { UpgradeCards } from "./risk-upgrades";

const FACTOR_LABEL: Record<string, string> = {
  rates: "Rates",
  oil: "Oil",
  inflation: "Inflation",
  dollar: "Dollar",
  credit: "Credit stress",
  vix: "VIX",
};

function cardOf(report: RiskReport, id: string): MacroCard | undefined {
  return report.macro.find((card) => card.id === id);
}

function firstNumber(text: string): number | null {
  const match = text.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function toneClass(tone: string): string {
  if (tone === "relief") return "relief";
  if (tone === "risk-strong") return "risk-strong";
  if (tone === "risk") return "risk";
  return "flat";
}

const TONE_CUTS: Record<string, [number, number]> = {
  oil: [0.05, 0.12],
  dollar: [0.01, 0.03],
  vix: [1, 4],
  gpr: [5, 15],
  fed: [0.05, 0.25],
  credit: [0.05, 0.3],
  cpi: [0.05, 0.2],
  rates: [0.1, 0.3],
};

function tileTone(id: string, card: MacroCard): RiskTone {
  if (id === "curve") {
    const move = card.trend.match(/10-year yield is (up|down)\s+(\d+(?:\.\d+)?)/i);
    if (!move) return "flat";
    const change = (move[1].toLowerCase() === "down" ? -1 : 1) * Number(move[2]);
    return riskMoveTone("rates", change, 0.1, 0.3);
  }
  const change = signedFromPhrase(card.trend);
  const [flat, strong] = TONE_CUTS[id] ?? [0.05, 0.2];
  return riskMoveTone(id, change, flat, strong);
}

function tileValue(id: string, card: MacroCard): { value: string; detail: string } {
  if (id === "credit") {
    const number = card.level.match(/[\d.]+/)?.[0];
    const change = signedFromPhrase(card.trend);
    const word = change != null && change >= 0.05 ? "High stress" : change != null && change >= 0.02 ? "Rising" : "Normal";
    const detail = /proxy|IEF/i.test(card.level)
      ? `Treasury to junk bond price ratio, ${number ?? ""}`
      : card.level;
    return { value: word, detail };
  }
  if (id === "cpi") {
    const match = card.level.match(/(\d+(?:\.\d+)?)%/);
    return { value: match ? `${match[1]}% over the past year` : card.level, detail: card.trend };
  }
  if (id === "curve") {
    const text = `${card.level} ${card.trend}`;
    const y10 = tenYearPercent(text);
    const y2 = text.match(/2-year\s+(\d+(?:\.\d+)?)%/i);
    const spread = card.level.match(/^([+-]?\d+(?:\.\d+)?)\s+points/i) ?? text.match(/spread is\s+([+-]?\d+(?:\.\d+)?)/i);
    const value = spread ? `${Number(spread[1]) >= 0 ? "+" : ""}${Number(spread[1]).toFixed(2)} points` : card.level;
    const detail = y10 != null && y2 ? `10-year ${y10.toFixed(2)}%, 2-year ${Number(y2[1]).toFixed(2)}%` : card.trend;
    return { value, detail };
  }
  return { value: card.level, detail: card.trend };
}

function rankKind(kind: string): number {
  if (kind === "index") return 0;
  if (kind === "theme") return 1;
  return 2;
}

function heatShort(name: string): string {
  if (/US market|^SPY$/i.test(name)) return "SPY";
  if (/Nasdaq/i.test(name)) return "QQQ";
  if (/Small|^IWM$/i.test(name)) return "IWM";
  if (/software/i.test(name)) return "Soft.";
  if (/biotech/i.test(name)) return "Bio.";
  if (name.length <= 6) return name;
  return `${name.slice(0, 5)}.`;
}

function cardName(name: string): string {
  if (/US market|^SPY$/i.test(name)) return "SPY (US market)";
  if (/Nasdaq|^QQQ$/i.test(name)) return "QQQ (Nasdaq 100)";
  if (/Small caps|^IWM$/i.test(name)) return "IWM (Small caps)";
  return name;
}

function recoveryText(ret: number, sessions: number | null | undefined): string {
  if (Math.abs(ret) < 0.005) return "About flat";
  if (ret > 0) return "Was up in this stretch";
  if (sessions == null) return sessions === null ? "Not back yet" : "";
  return `${sessions} sessions to get back`;
}

function moveTone(ret: number): string {
  if (Math.abs(ret) < 0.005) return "flat";
  return ret > 0 ? "up" : "dn";
}

export function RiskSummaryCard({ report }: { report: RiskReport }) {
  const word = report.weather.label.toLowerCase();
  const reason = report.weather.reasons[0] ?? "A few stress measures are worth a look.";
  return (
    <Link href="/risk" className={`risk-summary ${word}`}>
      <span className={`rs-word ${word}`}>{report.weather.label}</span>
      <div className="rs-body">
        <div className="rs-k">Risk check</div>
        <div className="rs-why">{reason}</div>
        <div className="rs-means">What this means: {weatherMeans(report.weather.label)}</div>
      </div>
      <span className="chev" aria-hidden="true">›</span>
    </Link>
  );
}

export function RiskDesk({
  report,
  history,
  settings,
}: {
  report: RiskReport;
  history: HistoryReport | null;
  settings: Settings;
}) {
  const on =
    settings["feature.risk_weather"] ||
    settings["feature.risk_factors"] ||
    settings["feature.risk_stress"] ||
    settings["feature.risk_whatif"] ||
    settings["feature.risk_var"] ||
    settings["feature.risk_correlation"] ||
    settings["feature.risk_liquidity"];
  return (
    <>
      {on ? null : <p className="cards-off">All Risk check cards are turned off in Settings.</p>}
      {settings["feature.risk_weather"] ? <WeatherCard report={report} settings={settings} /> : null}
      <UpgradeCards report={report} history={history} settings={settings} group="open" />
      {settings["feature.risk_theme_block"] ? (
        <div className="pair-cols">
          <Fold title="Theme risk" summary="How these groups move, past shocks, and a what-if." section="theme-risk">
            {settings["feature.risk_factors"] ? <FactorCard report={report} settings={settings} /> : null}
            {settings["feature.risk_stress"] ? <StressCard report={report} history={history} /> : null}
            {settings["feature.risk_whatif"] ? <WhatIfCard report={report} settings={settings} /> : null}
            {settings["feature.risk_var"] ? <BadDayCard report={report} /> : null}
            {settings["feature.risk_correlation"] ? <HeatCard report={report} /> : null}
            {settings["feature.risk_liquidity"] ? <LiquidityCard report={report} settings={settings} /> : null}
            <UpgradeCards report={report} history={history} settings={settings} group="themes" />
          </Fold>
          {settings["feature.risk_mood_block"] ? (
            <Fold title="Market mood" summary="Flows, breadth, heat, volatility, and how past weather turned out." section="market-mood">
              <UpgradeCards report={report} history={history} settings={settings} group="mood" />
            </Fold>
          ) : null}
        </div>
      ) : settings["feature.risk_mood_block"] ? (
        <Fold title="Market mood" summary="Flows, breadth, heat, volatility, and how past weather turned out." section="market-mood">
          <UpgradeCards report={report} history={history} settings={settings} group="mood" />
        </Fold>
      ) : null}
    </>
  );
}

function WeatherCard({ report, settings }: { report: RiskReport; settings: Settings }) {
  const word = report.weather.label.toLowerCase();
  const creditMissing = !settings["feature.risk_credit"] || !cardOf(report, "credit") || cardOf(report, "credit")?.level === "Not available";
  const tiles = [
    ["oil", "Oil", "WTI, dollars a barrel"],
    ["cpi", "CPI", "Inflation"],
    ["fed", "Fed funds", "Policy rate"],
    ["curve", "Yield curve", "10-year minus 2-year"],
    ["credit", "Credit", ""],
    ["vix", "VIX", "Stock market fear gauge"],
    ["dollar", "US dollar", "Dollar index"],
    ["gpr", "World news risk", "Geopolitical risk index"],
  ] as const;
  return (
    <section className="rc-card">
      <h2>Risk weather</h2>
      <div className={`weather-hero ${word}`}>
        <div className="weather-word">{report.weather.label}</div>
        <p className="weather-lead">{report.weather.reasons[0] ?? "Checking the stress measures."}</p>
      </div>
      <p className="means">
        <strong>What this means:</strong> {weatherMeans(report.weather.label)}
      </p>
      <ul className="reasons">
        {report.weather.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <div className="tiles">
        {tiles.filter(([id]) => id !== "credit" || settings["feature.risk_credit"]).map(([id, name, hint]) => {
          const card = cardOf(report, id);
          const missing = !card || card.level === "Not available";
          return (
            <div className="tile" key={id}>
              <div className="tk">{name}</div>
              {hint ? <div className="thint">{hint}</div> : null}
              {missing ? (
                <>
                  <div className="missing">No figure yet</div>
                  {id === "credit" ? <div className="tile-miss">Data did not download this run</div> : null}
                </>
              ) : (
                <>
                  <div className="tv">{tileValue(id, card).value}</div>
                  <div className="tch">
                    <span className={toneClass(tileTone(id, card))}>{tileValue(id, card).detail}</span>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
      <p className="source">
        Oil: WTI futures. Inflation: BLS. Fed funds: New York Fed. Yields: US Treasury. VIX: Cboe. Dollar: ICE dollar index. World news risk: Caldara and Iacoviello.
        {creditMissing ? " Credit spreads did not download, so they are left out of the weather call." : ""} Figures are delayed, and CPI is from the last official report.
      </p>
    </section>
  );
}

function FactorCard({ report, settings }: { report: RiskReport; settings: Settings }) {
  const [more, setMore] = useState(false);
  const creditMissing = !settings["feature.risk_credit"] || !cardOf(report, "credit") || cardOf(report, "credit")?.level === "Not available";
  const columns = creditMissing ? FACTOR_COLUMNS.filter((col) => col.key !== "credit") : FACTOR_COLUMNS;
  const indexes = report.betas.filter((row) => row.kind === "index");
  const sectors = report.betas.filter((row) => row.kind === "sector");
  const themes = report.betas.filter((row) => row.kind === "theme");
  const hidden = Math.max(0, sectors.length - 4) + Math.max(0, themes.length - 4);
  const groups: { label: string; rows: BetaRow[] }[] = [
    { label: "Market", rows: indexes },
    { label: "Sectors", rows: more ? sectors : sectors.slice(0, 4) },
    { label: "Today's themes", rows: more ? themes : themes.slice(0, 4) },
  ];
  return (
    <section className="rc-card">
      <h2>What they move with</h2>
      <p className="means">
        <strong>What this means:</strong> High means this group usually moves a lot when that thing jumps. An up arrow
        means they often move the same way. A down arrow means they often move the opposite way.
      </p>
      <table className="factor-table">
        <thead>
          <tr>
            <th className="name" />
            {columns.map((col) => (
              <th key={col.key}>{col.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.flatMap((group) =>
            group.rows.length
              ? [
                  <tr className="group" key={group.label}>
                    <td colSpan={columns.length + 1}>{group.label}</td>
                  </tr>,
                  ...group.rows.flatMap((row) => {
                    const note = row.id === "biotech" ? weakCreditNote(row.betas.credit, row.links?.credit) : null;
                    return [
                      <tr key={row.id}>
                        <td className="name">{cardName(row.name)}</td>
                        {columns.map((col) => (
                          <td key={col.key}>
                            <Chip beta={row.betas[col.key]} factor={col.key} link={row.links?.[col.key]} />
                          </td>
                        ))}
                      </tr>,
                      note ? (
                        <tr key={`${row.id}-note`}>
                          <td className="weak-link" colSpan={columns.length + 1}>
                            {note}
                          </td>
                        </tr>
                      ) : null,
                    ];
                  }),
                ]
              : [],
          )}
        </tbody>
      </table>
      <div className="factor-stack">
        {groups.map((group) =>
          group.rows.length ? (
            <div key={group.label}>
              <div className="f-group-label">{group.label}</div>
              {group.rows.map((row) => (
                <div className="frow" key={row.id}>
                  <div className="frow-name">{cardName(row.name)}</div>
                  <div className="frow-chips">
                    {columns.map((col) => (
                      <Chip key={col.key} beta={row.betas[col.key]} factor={col.key} link={row.links?.[col.key]} named />
                    ))}
                  </div>
                  {row.id === "biotech" && weakCreditNote(row.betas.credit, row.links?.credit) ? (
                    <p className="weak-link">{weakCreditNote(row.betas.credit, row.links?.credit)}</p>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null,
        )}
      </div>
      {report.betas.some((row) => row.kind === "theme") ? null : (
        <p className="source">No themes passed the filters this morning, so there is no theme risk to show.</p>
      )}
      {hidden > 0 ? (
        <button type="button" className="more-btn" onClick={() => setMore((value) => !value)}>
          {more ? "Show less" : "Show more"}
        </button>
      ) : null}
      {creditMissing ? <p className="source">Credit spreads did not download this run, so that column is left off.</p> : null}
      <p className="source">Estimated from how these groups moved with free public data over the last 36 months.</p>
    </section>
  );
}

function Chip({ beta, factor, link, named = false }: { beta: number | undefined; factor: FactorKey; link?: number; named?: boolean }) {
  const chip = factorChip(factor, beta, link);
  if (!chip) return <span className="fchip low">{named ? `${FACTOR_LABEL[factor]} ` : ""}-</span>;
  return (
    <span className={`fchip ${chip.level}`}>
      {named ? <span className="fname">{FACTOR_LABEL[factor]}</span> : null}
      {chip.word}
      {chip.arrow ? <span className="arr">{chip.arrow}</span> : null}
    </span>
  );
}

function StressCard({ report, history }: { report: RiskReport; history: HistoryReport | null }) {
  const byId = new Map((report.stress ?? []).map((row) => [row.id, row]));
  const events = PAST_SHOCKS.map((item) => {
    const row = byId.get(item.id);
    return row ? { ...item, row } : null;
  }).filter((item): item is { id: string; name: string; row: RiskReport["stress"][number] } => item != null);
  const omissions = themeOmissions(events.map((event) => event.row));
  if (!events.length) {
    return (
      <section className="rc-card">
        <h2>How they held up in past shocks</h2>
        <div className="note-bar">This card could not load. Free data was late or missing.</div>
      </section>
    );
  }
  return (
    <section className="rc-card">
      <h2>How they held up in past shocks</h2>
      <p className="means">
        <strong>What this means:</strong> This is how these groups fell in past bad stretches, and how long they took to
        get back. Past results are not a promise of the future.
      </p>
      <p className="scale-note">All bars use the same scale, from 0 to an 80% move, so you can compare one shock to another.</p>
      {events.map((event, index) => (
        <ShockEvent key={event.id} event={event} history={history} missing={omissions.byEvent[index] ?? []} />
      ))}
      {omissions.always.length ? (
        <p className="source">
          Some themes are left off a past shock when fewer than half of today&apos;s stocks in that theme (or fewer than 3) were trading then.
        </p>
      ) : null}
      <p className="source">
        Peak to trough moves from the free US price files. Recovery is how many sessions SPY took to get back to its old high, when that is in the file.
      </p>
    </section>
  );
}

function shockRows(cells: StressCell[], spyRecovery: number | null | undefined) {
  const wanted = cells.filter((cell) => {
    if (cell.ret == null) return false;
    if (cell.kind === "theme") return true;
    return /US market|^SPY$|Nasdaq/i.test(cell.name);
  });
  const rank = (cell: StressCell) => (/US market|^SPY$/i.test(cell.name) ? 0 : /Nasdaq/i.test(cell.name) ? 1 : 2);
  return [...wanted].sort((a, b) => rank(a) - rank(b)).map((cell) => ({
    ...cell,
    name: cardName(cell.name),
    recovery: /US market|^SPY$/i.test(cell.name) ? spyRecovery : undefined,
  }));
}

function ShockEvent({
  event,
  history,
  missing,
}: {
  event: { id: string; name: string; row: RiskReport["stress"][number] };
  history: HistoryReport | null;
  missing: string[];
}) {
  const saved = history?.events.find((item) => item.id === event.id);
  const spyRecovery = saved ? saved.recoverySessions : undefined;
  const bars = shockRows(event.row.cells, spyRecovery);
  return (
    <article className="shock">
      <div className="shock-head">
        <div className="shock-name">{event.name}</div>
        <div className="shock-dates">{plainSpan(event.row.start, event.row.end)}</div>
      </div>
      {bars.map((bar) => (
        <div key={bar.id}>
          <Bar name={bar.name} ret={bar.ret} recovery={bar.recovery} />
          {bar.kind === "theme" && bar.covered ? (
            <p className="bar-note">
              Based on {bar.covered} stocks
              {bar.method === "median" && bar.outlier
                ? `. ${bar.outlier} moved much more than the rest, so this is the median.`
                : ", equal weight."}
            </p>
          ) : null}
        </div>
      ))}
      {missing.map((name) => (
        <p className="source" key={name}>
          {name}: too few of today&apos;s stocks were trading then
        </p>
      ))}
    </article>
  );
}

function Bar({ name, ret, recovery }: { name: string; ret: number | null; recovery: number | null | undefined }) {
  if (ret == null) return null;
  return (
    <div className="bar-row">
      <div className="bar-name">{name}</div>
      <div className="bar-track">
        <div className={`bar-fill ${moveTone(ret)}`} style={{ width: `${stressBarWidth(ret)}%` }} />
      </div>
      <div className={`bar-pct ${moveTone(ret)}`}>{Math.abs(ret) < 0.005 ? "About flat" : percentText(ret, 1)}</div>
      <div className="bar-rec">{recoveryText(ret, recovery)}</div>
    </div>
  );
}

function WhatIfCard({ report, settings }: { report: RiskReport; settings: Settings }) {
  const curveText = `${cardOf(report, "curve")?.level ?? ""} ${cardOf(report, "curve")?.trend ?? ""}`;
  const oilNow = firstNumber(cardOf(report, "oil")?.level ?? "");
  const vixNow = firstNumber(cardOf(report, "vix")?.level ?? "");
  const y10Now = tenYearPercent(curveText);
  const today = {
    oil: oilNow ?? WHATIF_EXAMPLE.oilDollars,
    cpi: 0,
    fed: 0,
    y10: y10Now ?? WHATIF_EXAMPLE.tenYearPercent,
    gpr: 0,
    vix: vixNow ?? WHATIF_EXAMPLE.vixLevel,
  };
  const start = {
    oil: WHATIF_EXAMPLE.oilDollars,
    cpi: WHATIF_EXAMPLE.cpiSurprisePp,
    fed: WHATIF_EXAMPLE.fedBps,
    y10: Math.max(y10Now ?? WHATIF_EXAMPLE.tenYearPercent, WHATIF_EXAMPLE.tenYearPercent),
    gpr: WHATIF_EXAMPLE.gprExtraPoints,
    vix: WHATIF_EXAMPLE.vixLevel,
  };
  const [level, setLevel] = useState(start);
  const shock: Shock = useMemo(
    () =>
      whatIfShock({
        oilNow: today.oil,
        oilLevel: level.oil,
        cpiSurprisePp: level.cpi,
        fedBps: level.fed,
        expectedFedBps: settings["feature.risk_fed_odds"] ? report.fedOdds?.expectedBps ?? 0 : 0,
        y10Now: today.y10,
        y10Level: level.y10,
        gprExtraPoints: level.gpr,
        vixNow: today.vix,
        vixLevel: level.vix,
      }),
    [level, today.oil, today.y10, today.vix],
  );
  const marketMove = scenarioImpact(report.marketFactors ?? {}, shock).impact;
  const rows = [...report.betas]
    .sort((a, b) => rankKind(a.kind) - rankKind(b.kind))
    .map((row) => ({ ...row, ...scenarioEstimate(row.betas, shock, marketMove, row.kind === "index" ? "index" : "other") }));
  const world =
    level.gpr >= 20 ? "Spike" : level.gpr >= 8 ? "Elevated" : "Steady";
  return (
    <section className="rc-card">
      <h2>What if something jumps?</h2>
      <p className="means">
        <strong>What this means:</strong> Move a slider to see a rough guess of how these groups might react. This is a
        simple sketch, not a forecast.
      </p>
      <div className="note-bar">
        Example what-if, not a forecast. Oil at ${level.oil.toFixed(0)}, CPI {level.cpi >= 0 ? "+" : ""}
        {level.cpi.toFixed(1)} points, Fed {level.fed === 0 ? "no change" : `${(level.fed / 100).toFixed(2)} points`}, the 10-year at{" "}
        {level.y10.toFixed(2)}%, world news {world}, VIX {level.vix.toFixed(0)}.
      </div>
      <div className="slider-grid">
        <Slider name="Oil" min={50} max={120} step={1} value={level.oil} shown={`$${level.oil.toFixed(0)}`} now={`Now $${today.oil.toFixed(2)}`} onChange={(value) => setLevel({ ...level, oil: value })} />
        <Slider name="CPI surprise" min={-0.6} max={0.6} step={0.1} value={level.cpi} shown={`${level.cpi >= 0 ? "+" : ""}${level.cpi.toFixed(1)} pts`} now="Now: as expected is 0" onChange={(value) => setLevel({ ...level, cpi: value })} />
        <Slider name="Fed move" min={-50} max={50} step={5} value={level.fed} shown={level.fed === 0 ? "no change" : `${(level.fed / 100).toFixed(2)} points`} now={settings["feature.risk_fed_odds"] && report.fedOdds ? `Market expects ${report.fedOdds.expectedBps >= 0 ? "+" : ""}${(report.fedOdds.expectedBps / 100).toFixed(2)} points` : "Now: no change"} onChange={(value) => setLevel({ ...level, fed: value })} />
        <Slider name="10-year yield" min={3} max={5.5} step={0.05} value={level.y10} shown={`${level.y10.toFixed(2)}%`} now={`Now ${today.y10.toFixed(2)}%`} onChange={(value) => setLevel({ ...level, y10: value })} />
        <Slider name="World news risk" min={0} max={40} step={5} value={level.gpr} shown={world} now="Now: no extra spike" onChange={(value) => setLevel({ ...level, gpr: value })} />
        <Slider name="VIX" min={12} max={40} step={1} value={level.vix} shown={level.vix.toFixed(0)} now={`Now ${today.vix.toFixed(1)}`} onChange={(value) => setLevel({ ...level, vix: value })} />
      </div>
      <button type="button" className="reset-btn" onClick={() => setLevel(today)}>
        Reset to today
      </button>
      <div className="est-head">
        <h3>Estimated move</h3>
        <span className="tag-rough">Rough estimate</span>
      </div>
      <MoreRows count={rows.length} limit={5}>
        {(shown) =>
          rows.slice(0, shown).map((row) => (
            <div className="bar-row" key={row.id}>
              <div className="bar-name">{cardName(row.name)}</div>
              <div className="bar-track">
                <div className={`bar-fill ${row.impact >= 0 ? "up" : "dn"}`} style={{ width: `${stressBarWidth(row.impact)}%` }} />
              </div>
          <div className={`bar-pct ${row.impact >= 0 ? "up" : "dn"}`}>{estimateLabel(row.impact, row.capped)}</div>
          <div className="bar-rec" />
            </div>
          ))
        }
      </MoreRows>
      <p className="source">Rough linear sketch using the factor links above. Not a model of the whole market.</p>
    </section>
  );
}

function Slider({
  name,
  min,
  max,
  step,
  value,
  shown,
  now,
  onChange,
}: {
  name: string;
  min: number;
  max: number;
  step: number;
  value: number;
  shown: string;
  now: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="slider">
      <div className="slider-top">
        <span className="slider-name">{name}</span>
        <span className="slider-val">{shown}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={name} onChange={(event) => onChange(Number(event.target.value))} />
      <div className="slider-now">{now}</div>
    </label>
  );
}

function BadDayCard({ report }: { report: RiskReport }) {
  const rows = report.loss
    .filter((row) => row.kind === "index" || row.kind === "theme" || row.kind === "sector")
    .sort((a, b) => rankKind(a.kind) - rankKind(b.kind));
  return (
    <section className="rc-card">
      <h2>Bad-day risk</h2>
      <p className="means">
        <strong>What this means:</strong> This is a simple estimate from recent ups and downs. It is not a promise, and
        it does not say what will happen tomorrow.
      </p>
      <MoreRows count={rows.length} limit={4}>
        {(shown) =>
          rows.slice(0, shown).map((row) => {
            const bad = row.hist.d1_95;
            const worse = row.hist.es1_95;
            return (
              <article className="badday" key={row.id}>
                <div className="badday-name">{cardName(row.name)}</div>
                <p className="plain">
                  On a bad day (1 in 20), it could drop about {bad == null ? "an unknown amount" : `${(bad * 100).toFixed(1)}%`}. On
                  the worst of those days, about {worse == null ? "an unknown amount" : `${(worse * 100).toFixed(1)}%`}.
                </p>
              </article>
            );
          })
        }
      </MoreRows>
      <p className="source">From recent daily moves in delayed prices, about the last three years.</p>
    </section>
  );
}

function HeatCard({ report }: { report: RiskReport }) {
  const [more, setMore] = useState(false);
  const full = report.correlation;
  const hasSectors = full.labels.some((label) => label.kind === "sector");
  const keep = full.labels
    .map((label, index) => (more || label.kind !== "sector" ? index : -1))
    .filter((index) => index >= 0);
  const labels = keep.map((index) => full.labels[index]);
  const values = keep.map((index) => keep.map((col) => full.values[index][col]));
  const warning = crowdingPairs(full.labels, full.values);
  return (
    <section className="rc-card">
      <h2>Do they move together?</h2>
      <p className="means">
        <strong>What this means:</strong> Darker teal means these two usually rise and fall together. If many boxes are
        dark, a shock can hit several themes at once.
      </p>
      {warning ? <div className="note-bar">{warning}</div> : null}
      <div className="heat-wrap">
        <table className="heat-table">
          <thead>
            <tr>
              <th className="lab" />
              {labels.map((label) => (
                <th key={label.id}>
                  {heatShort(label.name)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {labels.map((label, row) => (
              <tr key={label.id}>
                <td className="lab">
                  {heatShort(label.name)}
                </td>
                {values[row].map((value, col) => {
                  const style = value == null ? undefined : heatStyle(value);
                  return (
                    <td key={labels[col].id} className="heat-cell" style={style}>
                      {value == null ? "-" : value.toFixed(2)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="heat-legend">
        <span>Move apart</span>
        <div className="heat-scale">
          <span style={{ background: "#f4f7f8" }} />
          <span style={{ background: "#d2e4e8" }} />
          <span style={{ background: "#8bb4bc" }} />
          <span style={{ background: "#3d7a86" }} />
          <span style={{ background: "#0f4c5c" }} />
        </div>
        <span>Move together</span>
      </div>
      <p className="heat-key">{labels.map((label) => `${heatShort(label.name)} = ${label.name}`).join(", ")}</p>
      {hasSectors ? (
        <button type="button" className="more-btn" onClick={() => setMore((value) => !value)}>
          {more ? "Show less" : "Show more"}
        </button>
      ) : null}
      <p className="source">From daily prices over the last 60 sessions. {report.crowding}</p>
    </section>
  );
}

function LiquidityCard({ report, settings }: { report: RiskReport; settings: Settings }) {
  const byTheme = new Map<string, { volume: number; days: number }>();
  for (const row of report.liquidity) {
    const prev = byTheme.get(row.theme) ?? { volume: 0, days: 0 };
    byTheme.set(row.theme, { volume: prev.volume + row.dollarVolume, days: Math.max(prev.days, row.days) });
  }
  const rows = [...byTheme.entries()];
  return (
    <section className="rc-card">
      <h2>Easy to get in and out?</h2>
      <p className="means">
        <strong>What this means:</strong> This looks at how much is traded. It is for the theme as a group, not for one
        stock. Tight means a $100,000 sale would take longer than a couple of days at 10% of normal daily volume.
      </p>
      {rows.length ? (
        <>
          <div className="liq-head">
            <div>Theme</div>
            <div>Dollar volume</div>
            <div>Getting in and out</div>
          </div>
          {rows.map(([name, row]) => {
            const rating = liquidityRating(row.days);
            const vol = row.volume >= 1e9 ? `$${(row.volume / 1e9).toFixed(1)}B a day` : `$${Math.round(row.volume / 1e6)}M a day`;
            return (
              <div className="liq-row" key={name}>
                <div className="liq-name">{name}</div>
                <div className="liq-vol">{vol}</div>
                <div className="liq-meta">{vol}</div>
                <div>
                  <span className={`rate ${rating.toLowerCase()}`}>{rating}</span>
                </div>
              </div>
            );
          })}
        </>
      ) : (
        <p className="source">No themes passed the filters this morning, so there is no theme risk to show.</p>
      )}
      <p className="source">Dollar volume from the morning scan. A typical buy-sell spread is not in the free data, so that column is left blank.</p>
    </section>
  );
}
