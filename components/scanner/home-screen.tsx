"use client";

import Link from "next/link";
import { present, scansOffNote } from "@/lib/present";
import { anyRiskOn } from "@/lib/settings";
import type { RiskReport } from "@/lib/risk/types";
import type { Run, Settings, StatusFile } from "@/lib/types";
import { Footer, Header, StaleBanner } from "./chrome";
import { HealthStrip } from "./health-strip";
import { OpenPanel } from "./open-panel";
import { ThemeList } from "./theme-list";
import { useSettings } from "./use-settings";
import { Watchlist } from "./watchlist";

export function HomeScreen({
  run,
  initialSettings,
  status,
  risk,
}: {
  run: Run;
  initialSettings: Settings;
  status: StatusFile | null;
  risk: RiskReport | null;
}) {
  const { settings } = useSettings(initialSettings);
  const view = present(run, settings);
  const offNote = scansOffNote(settings);
  const showStale = !!status && !status.lastAttemptOk && !run.example;

  return (
    <main className="page">
      <Header run={run} />
      <StaleBanner failed={showStale} error={status?.lastError} when={run.ranAtLabel} />
      {run.warnings.length ? <p className="note">{run.warnings.join(" ")}</p> : null}
      {settings.marketHealth ? (
        <HealthStrip health={run.health} sessionDate={run.sessionDate} ranAt={run.ranAt} />
      ) : null}
      {anyRiskOn(settings) ? <RiskTeaser risk={risk} showWeather={settings.riskMacro} /> : null}

      <section className="block">
        <h2>Themes this morning</h2>
        <p className="quiet">
          Ranked by how many liquid, fast stocks showed up across the three scans. The scans are premarket
          gappers on volume, yesterday&apos;s top gainers, and the 1-month leaders. Heat is 1 (quiet) to 5 (very
          hot). Trend is versus last week.
        </p>
        {offNote && view.anyScanOn ? <p className="note">{offNote}</p> : null}
        {run.gapMode === "last-session" && !run.example ? <p className="note">{run.gapNote}</p> : null}
        {view.anyScanOn ? (
          <ThemeList themes={view.themes} showTrend={settings.trendArrows} />
        ) : (
          <div className="card empty">All three scans are turned off. Turn one on in Settings.</div>
        )}
      </section>

      {settings.openCheck ? <OpenPanel check={run.openCheck} /> : null}

      {settings.watchlists ? (
        <section className="block">
          <h2>Watchlists</h2>
          <p className="quiet">
            Leading names are the most liquid stocks in today&apos;s themes. Mediocre and Small caps are other
            lists you can open.
          </p>
          <Watchlist lists={view.watchlists} showPullback={settings.pullbackBadge} />
        </section>
      ) : null}

      <Footer example={run.example} />
    </main>
  );
}

function RiskTeaser({ risk, showWeather }: { risk: RiskReport | null; showWeather: boolean }) {
  const headline = showWeather && risk ? risk.weather.label : "Market, sectors, and themes";
  const detail =
    showWeather && risk
      ? risk.weather.reasons[0]
      : risk
        ? "Factor exposure, past shocks, loss estimates, and the macro dashboard."
        : "It runs with the morning scan and has not been saved yet.";
  return (
    <Link href="/risk" className="card risk-link" data-risk-section="teaser">
      <p className="kicker">Risk check</p>
      <h2 className={showWeather && risk ? weatherClass(risk.weather.label) : undefined}>{headline}</h2>
      <p className="quiet">{detail}</p>
    </Link>
  );
}

function weatherClass(label: RiskReport["weather"]["label"]): string {
  if (label === "Calm") return "weather-calm";
  if (label === "Stormy") return "weather-stormy";
  return "weather-watch";
}
