import { writeNews } from "../storage";
import { loadNews } from "./fetch";
import type { NewsReport } from "./types";

export async function refreshNews(now = new Date()): Promise<NewsReport> {
  const report = await loadNews(now);
  if (!report.headlines.length && report.sources.every((source) => !source.ok)) {
    throw new Error("News feeds did not answer, so the saved news was left as it was.");
  }
  await writeNews(report);
  return report;
}
