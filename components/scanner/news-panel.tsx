"use client";

import type { NewsReport } from "@/lib/news/types";
import type { Settings } from "@/lib/types";
import { Fold, MoreRows } from "./fold";

export function NewsPanel({ report, settings }: { report: NewsReport | null; settings: Settings }) {
  if (!settings["feature.risk_news"]) return null;
  if (!report) {
    return (
      <section className="rc-card" data-risk-section="news">
        <h2>Market news</h2>
        <p className="fold-summary">News has not been saved yet. It refreshes with the morning scan.</p>
      </section>
    );
  }
  const summary = `${report.mood.label}. ${report.headlines.length} headlines in the last ${report.windowHours} hours.`;
  return (
    <Fold title="Market news" summary={summary} section="news">
      <p className={`weather ${report.mood.label === "Uneasy" ? "weather-stormy" : report.mood.label === "Supportive" ? "weather-calm" : "weather-watch"}`}>
        {report.mood.label}
      </p>
      <p className="quiet">{report.mood.sentence}</p>
      <p className="means">
        <strong>What this means:</strong> Helps means that kind of day was up more often than not in the saved sample. Hurts means it was down. Mixed means the past move was about flat, or the headline did not say which way.
      </p>
      {report.headlines.length ? (
        <MoreRows count={report.headlines.length} limit={5}>
          {(shown) => (
            <div className="stack">
              {report.headlines.slice(0, shown).map((item) => (
                <article key={item.id} className="card event-card">
                  <p className="kicker">
                    {item.source} · {item.category}
                  </p>
                  <h3>{item.title}</h3>
                  <p>{item.effect.guide}</p>
                  <p className="quiet">
                    Direction {item.effect.direction}. Confidence {item.effect.confidence}
                    {item.sectors.length ? `. Sectors: ${item.sectors.join(", ")}` : ""}
                    {item.themes.length ? `. Themes: ${item.themes.join(", ")}` : ""}
                  </p>
                  <p className="fine">
                    <a href={item.url}>Source</a>
                  </p>
                </article>
              ))}
            </div>
          )}
        </MoreRows>
      ) : (
        <div className="card empty">No headline from the last two days made it through.</div>
      )}
      {report.gaps.length ? (
        <ul className="reason-list">
          {report.gaps.map((gap) => (
            <li key={gap}>{gap}</li>
          ))}
        </ul>
      ) : null}
    </Fold>
  );
}
