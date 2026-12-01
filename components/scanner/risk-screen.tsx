"use client";

import type { HistoryReport } from "@/lib/history/types";
import type { NewsReport } from "@/lib/news/types";
import type { RiskReport } from "@/lib/risk/types";
import type { Run, Settings } from "@/lib/types";
import { Footer, Header, PageNav } from "./chrome";
import { HistoryPanel } from "./history-panel";
import { NewsPanel } from "./news-panel";
import { MorningBrief } from "./risk-upgrades";
import { RiskDesk } from "./risk-desk";
import { useSettings } from "./use-settings";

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
  return (
    <main className="page desk">
      <Header run={run} lede="US stocks, grouped by theme before the open" />
      <PageNav current="risk" />
      {report ? (
        <MorningBrief
          report={report}
          settings={settings}
          themes={report.leaders?.map((group) => group.theme) ?? []}
          headline={news?.headlines[0]?.title ?? null}
        />
      ) : null}
      <div className="rc-intro">
        <div className="title-row">
          <h1>Risk check</h1>
          {run.example ? <span className="tag-example">Example data</span> : null}
        </div>
        <p className="rc-lead">A look at market, sector, and theme risk for this US list. This does not cover your own holdings.</p>
      </div>
      {report ? (
        <RiskDesk report={report} history={history} settings={settings} />
      ) : (
        <div className="note-bar">This card could not load. Free data was late or missing.</div>
      )}
      <HistoryPanel report={history} settings={settings} />
      <NewsPanel report={news} settings={settings} />
      <Footer example={run.example} />
    </main>
  );
}
