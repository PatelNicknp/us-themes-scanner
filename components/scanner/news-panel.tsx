"use client";

import type { NewsReport } from "@/lib/news/types";
import type { Settings } from "@/lib/types";

export function NewsPanel({ report, settings }: { report: NewsReport | null; settings: Settings }) {
  if (!settings["feature.risk_news"]) return null;
  if (!report) {
    return (
      <section className="rc-card" data-risk-section="news">
        <h2>Market news and how it affects</h2>
        <div className="card empty">News has not been saved yet. It refreshes with the morning scan.</div>
      </section>
    );
  }
  return (
    <section className="rc-card" data-risk-section="news">
      <h2>Market news and how it affects</h2>
      <p className={`weather ${report.mood.label === "Uneasy" ? "weather-stormy" : report.mood.label === "Supportive" ? "weather-calm" : "weather-watch"}`}>
        {report.mood.label}
      </p>
      <p className="quiet">{report.mood.sentence}</p>
      <p className="quiet">US headlines from the last {report.windowHours} hours. Each line is a rough guide from past days, not a forecast.</p>
      {report.headlines.length ? (
        <div className="stack">
          {report.headlines.map((item) => (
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
              <details className="words">
                <summary>What this means</summary>
                <p>
                  Helps means that kind of day was up more often than not in the saved sample. Hurts means it was down. Mixed means the past move was about flat, or the headline did not say which way. A thin sample is only a handful of days.
                </p>
              </details>
              <p className="fine">
                <a href={item.url}>Source</a>
              </p>
            </article>
          ))}
        </div>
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
    </section>
  );
}
