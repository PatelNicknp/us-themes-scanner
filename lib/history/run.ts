import { buildHistoryReport } from "./report";
import { loadHistoryInput } from "./fetch";
import { writeMarketHistory } from "../storage";
import type { Run } from "../types";
import type { HistoryReport } from "./types";

export async function refreshHistory(run: Run | null, now = new Date()): Promise<HistoryReport> {
  const input = await loadHistoryInput(run, now);
  const report = buildHistoryReport(input);
  if (!report.chart.length && !report.moves.length) {
    throw new Error("Market history did not download, so the saved history was left as it was.");
  }
  await writeMarketHistory(report);
  return report;
}
