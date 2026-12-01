import type { OutcomeStat } from "../history/types";
import { explainEffect, newsMood, relevantHeadline, tagHeadline } from "./tag";
import { dedupeHeadlines, withinHours } from "./parse";
import type { NewsReport, NewsSource, RawHeadline } from "./types";

export function buildNewsReport(
  batches: { source: NewsSource; items: RawHeadline[] }[],
  outcomes: OutcomeStat[],
  now: Date,
  hours = 48,
): NewsReport {
  const fresh = batches.flatMap((batch) =>
    batch.items
      .filter((item) => withinHours(item.publishedAt, now, hours))
      .map((item) => ({ ...item, source: item.source || batch.source.name })),
  );
  const unique = dedupeHeadlines(fresh).filter((item) => relevantHeadline(item.title, item.source, item.url)).slice(0, 40);
  const headlines = unique.map((item) => {
    const tags = tagHeadline(item.title);
    return {
      id: item.url,
      title: item.title,
      url: item.url,
      source: item.source,
      publishedAt: item.publishedAt ?? now.toISOString(),
      category: tags.category,
      sectors: tags.sectors,
      themes: tags.themes,
      effect: explainEffect(item.title, tags.category, tags.sectors, tags.themes, outcomes),
    };
  });
  const mood = newsMood(headlines);
  const gaps = batches.filter((batch) => !batch.source.ok).map((batch) => batch.source.note);
  if (!headlines.length) gaps.push("No US headline in the last 48 hours survived the date filter.");
  return {
    builtAt: now.toISOString(),
    windowHours: hours,
    mood,
    sources: batches.map((batch) => batch.source),
    gaps,
    headlines,
  };
}
