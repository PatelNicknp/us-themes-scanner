import type { OpenCheck, OpenCheckRow } from "./types";
import { mapPool } from "./http";
import { classifyOpen } from "./open-status";
import { etDateKey, formatPacific, getUsSession, pacificDateKey, shouldRunScheduled } from "./schedule";
import { readLatest, readStatus, writeLatest, writeStatus } from "./storage";
import { toYahooSymbol } from "./universe";
import { fetchDaily } from "./yahoo";
import type { JobOptions, JobResult } from "./scan";

function failMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The open check failed.";
}

export async function runOpenCheck(options: JobOptions = {}): Promise<JobResult> {
  const now = options.now ?? new Date();
  if (options.scheduled && !shouldRunScheduled("open-check", now)) {
    return {
      skipped: true,
      summary: "Outside the 6:45 AM Pacific window, so the scheduled open check did nothing.",
    };
  }

  const latest = await readLatest();
  if (!latest || latest.example) {
    throw new Error("There is no morning scan to check yet. Run the morning scan first.");
  }
  if (
    options.scheduled &&
    latest.openCheck?.available &&
    pacificDateKey(new Date(latest.openCheck.ranAt)) === pacificDateKey(now)
  ) {
    return { skipped: true, summary: "The open check already ran today." };
  }

  try {
    const openCheck = await buildOpenCheck(latest.stocks, latest.gapMode, now);
    const run = { ...latest, openCheck };
    await writeLatest(run);
    const previous = await readStatus();
    await writeStatus({
      lastAttemptAt: openCheck.ranAt,
      lastAttemptLabel: openCheck.ranAtLabel,
      lastAttemptKind: "open-check",
      lastAttemptOk: true,
      lastSuccessAt: previous?.lastSuccessAt ?? latest.ranAt,
      lastSuccessLabel: previous?.lastSuccessLabel ?? latest.ranAtLabel,
    });
    const holding = openCheck.rows.filter((row) => row.status === "holding").length;
    const fading = openCheck.rows.filter((row) => row.status === "fading").length;
    const summary = openCheck.available
      ? `Open check finished. ${holding} holding, ${fading} fading.`
      : openCheck.note;
    return { skipped: false, summary, run };
  } catch (error) {
    const previous = await readStatus();
    await writeStatus({
      lastAttemptAt: now.toISOString(),
      lastAttemptLabel: formatPacific(now),
      lastAttemptKind: "open-check",
      lastAttemptOk: false,
      lastError: failMessage(error),
      lastSuccessAt: previous?.lastSuccessAt ?? latest.ranAt,
      lastSuccessLabel: previous?.lastSuccessLabel ?? latest.ranAtLabel,
    });
    throw error;
  }
}

async function buildOpenCheck(
  stocks: { symbol: string; name: string; theme: string; scans: string[]; gapPct: number; prevClose: number }[],
  gapMode: "premarket" | "last-session",
  now: Date,
): Promise<OpenCheck> {
  const ranAt = now.toISOString();
  const ranAtLabel = formatPacific(now);
  const gappers = stocks.filter((stock) => stock.scans.includes("gapper"));

  if (gapMode !== "premarket") {
    return {
      ranAt,
      ranAtLabel,
      available: false,
      note: "The last morning run did not have live premarket prices, because premarket was closed. This check waits for a weekday morning run.",
      rows: [],
    };
  }

  const session = getUsSession(now);
  if (session === "closed" || session === "premarket") {
    return {
      ranAt,
      ranAtLabel,
      available: false,
      note: "The market is not open yet. This check runs around 6:45 AM Pacific, a little after the 6:30 AM open.",
      rows: [],
    };
  }
  if (!gappers.length) {
    return {
      ranAt,
      ranAtLabel,
      available: true,
      note: "No premarket gappers made the list this morning, so there is nothing to compare.",
      rows: [],
    };
  }

  const today = etDateKey(now.getTime());
  const rows: OpenCheckRow[] = [];
  let missed = 0;
  await mapPool(gappers, 8, async (stock) => {
    const daily = await fetchDaily(toYahooSymbol(stock.symbol));
    const last = daily?.bars.at(-1);
    if (!last || etDateKey(last.t * 1000) !== today || stock.prevClose <= 0) {
      missed += 1;
      return;
    }
    const nowPct = last.c / stock.prevClose - 1;
    rows.push({
      symbol: stock.symbol,
      name: stock.name,
      theme: stock.theme,
      premarketPct: stock.gapPct,
      nowPct,
      price: last.c,
      status: classifyOpen(stock.gapPct, nowPct),
    });
  });

  if (!rows.length) {
    throw new Error("Could not download prices for the morning gappers. Kept the last good run.");
  }

  const order = { holding: 0, mixed: 1, fading: 2 };
  rows.sort((a, b) => order[a.status] - order[b.status] || b.nowPct - a.nowPct);
  const late = session === "after" ? " This is later than 7:00 AM Pacific, so these are afternoon prices." : "";
  const missNote = missed ? ` ${missed} ${missed === 1 ? "name" : "names"} did not update.` : "";
  return {
    ranAt,
    ranAtLabel,
    available: true,
    note: `Compared with the premarket price from the morning run.${late}${missNote}`,
    rows,
  };
}
