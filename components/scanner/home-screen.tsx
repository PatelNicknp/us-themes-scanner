"use client";

import { present, scansOffNote } from "@/lib/present";
import type { NewsReport } from "@/lib/news/types";
import type { RiskReport } from "@/lib/risk/types";
import type { FeatureFlags, Run, Settings, StatusFile } from "@/lib/types";
import { Footer, Header, PageNav, StaleBanner } from "./chrome";
import { RiskSummaryCard } from "./risk-desk";
import { MorningBrief } from "./risk-upgrades";
import { AvwapPanel } from "./avwap-panel";
import { HealthStrip } from "./health-strip";
import { OpenPanel } from "./open-panel";
import { ThemeList } from "./theme-list";
import { ThemeStrengthTable } from "./theme-strength";
import { useSettings } from "./use-settings";
import { Watchlist } from "./watchlist";

export function HomeScreen({
  run,
  initialSettings,
  status,
  risk,
  news = null,
  features,
}: {
  run: Run;
  initialSettings: Settings;
  status: StatusFile | null;
  risk: RiskReport | null;
  news?: NewsReport | null;
  features: FeatureFlags;
}) {
  const { settings } = useSettings(initialSettings);
  const view = present(run, settings);
  const offNote = scansOffNote(settings);
  const showStale = !!status && !status.lastAttemptOk && !run.example;

  return (
    <main className="page desk">
      <Header run={run} />
      <PageNav current="themes" />
      {risk ? (
        <MorningBrief
          report={risk}
          settings={settings}
          themes={view.themes.map((theme) => theme.name)}
          headline={news?.headlines[0]?.title ?? null}
        />
      ) : null}
      <StaleBanner failed={showStale} error={status?.lastError} when={run.ranAtLabel} />
      {run.warnings.length ? <p className="note">{run.warnings.join(" ")}</p> : null}
      {settings.marketHealth ? (
        <HealthStrip health={run.health} sessionDate={run.sessionDate} ranAt={run.ranAt} />
      ) : null}
      {settings["feature.risk_main_summary"] && risk ? <RiskSummaryCard report={risk} /> : null}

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

      {features.themeStrength ? <ThemeStrengthTable themes={view.themes} /> : null}
      {features.avwapPullbacks ? <AvwapPanel hits={run.avwapPullbacks} example={run.example} /> : null}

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
