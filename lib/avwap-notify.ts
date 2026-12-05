import { avwapHitsForLeaders } from "./avwap";
import { ntfyTopic, switchOn } from "./config";
import { formatPct, formatPrice } from "./format";
import type { AvwapHit, AvwapSentFile, Bar, ScanKind } from "./types";

/** ntfy.sh topic names. Empty is handled before this check. */
const TOPIC_NAME = /^[A-Za-z0-9_-]{1,64}$/;
const SITE = "https://patelnicknp.github.io/us-themes-scanner-site/";

export function symbolsToSend(sent: AvwapSentFile | null, date: string, hits: { symbol: string }[]): string[] {
  const already = new Set(sent?.date === date ? sent.symbols : []);
  const out: string[] = [];
  for (const hit of hits) {
    if (!hit.symbol || already.has(hit.symbol) || out.includes(hit.symbol)) continue;
    out.push(hit.symbol);
  }
  return out;
}

export function markSent(sent: AvwapSentFile | null, date: string, symbols: string[]): AvwapSentFile {
  const prev = sent?.date === date ? sent.symbols : [];
  return { date, symbols: [...prev, ...symbols] };
}

function alertText(hit: AvwapHit): string {
  const days = hit.days === 1 ? "1 trading day" : `${hit.days} trading days`;
  return [
    `${hit.symbol} (${hit.name}) in ${hit.theme} is ${formatPct(hit.distancePct)} from its AVWAP at ${formatPrice(hit.avwap)}.`,
    `The pullback is ${days} from the swing high. Price ${formatPrice(hit.price)}.`,
    "Research only. This is not advice.",
  ].join(" ");
}

async function postAlert(fetchImpl: typeof fetch, topic: string, hit: AvwapHit): Promise<boolean> {
  try {
    const res = await fetchImpl(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
      method: "POST",
      headers: {
        Title: `AVWAP: ${hit.symbol}`,
        Priority: "high",
        Tags: "chart_with_downwards_trend",
        Click: SITE,
        "Content-Type": "text/plain; charset=utf-8",
      },
      body: alertText(hit),
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface ApplyAvwapOptions {
  cfg: Record<string, unknown>;
  stocks: { symbol: string; name: string; theme: string; scans: ScanKind[] }[];
  barsFor: (symbol: string) => Bar[] | undefined;
  date: string;
  readSent: () => Promise<AvwapSentFile | null>;
  writeSent: (file: AvwapSentFile) => Promise<void>;
  fetchImpl?: typeof fetch;
}

/**
 * Detect leader pullbacks and send a phone alert for names not already sent
 * on this Pacific date. An empty topic skips the send and does not warn.
 * The topic itself is never returned, so it stays out of the page.
 */
export async function applyAvwapFeature(options: ApplyAvwapOptions): Promise<{
  hits: AvwapHit[] | null;
  warnings: string[];
  sent: number;
}> {
  if (!switchOn(options.cfg, "avwapPullbacks")) {
    return { hits: null, warnings: [], sent: 0 };
  }

  const hits = avwapHitsForLeaders(
    options.stocks.map((stock) => ({
      ...stock,
      bars: options.barsFor(stock.symbol) ?? [],
    })),
  );
  const topic = ntfyTopic(options.cfg);
  if (!topic) {
    console.log(`AVWAP pullbacks: ${hits.length}. No phone topic set, so no alert was sent.`);
    return { hits, warnings: [], sent: 0 };
  }
  if (!TOPIC_NAME.test(topic)) {
    return {
      hits,
      warnings: [
        "The phone topic in config.json is not a valid ntfy name, so no alert was sent. Use letters, numbers, dashes, or underscores, up to 64 characters.",
      ],
      sent: 0,
    };
  }

  let sentFile: AvwapSentFile | null;
  try {
    sentFile = await options.readSent();
  } catch {
    return {
      hits,
      warnings: ["Could not read which phone alerts already went out today, so no alert was sent."],
      sent: 0,
    };
  }

  const pending = symbolsToSend(sentFile, options.date, hits);
  const fetchImpl = options.fetchImpl ?? fetch;
  const failed: string[] = [];
  const unsaved: string[] = [];
  let sent = 0;
  let current = sentFile;
  for (const symbol of pending) {
    const hit = hits.find((row) => row.symbol === symbol);
    if (!hit) continue;
    const ok = await postAlert(fetchImpl, topic, hit);
    if (!ok) {
      failed.push(symbol);
      continue;
    }
    current = markSent(current, options.date, [symbol]);
    try {
      await options.writeSent(current);
      sent += 1;
    } catch {
      unsaved.push(symbol);
      break;
    }
  }

  const warnings: string[] = [];
  if (failed.length) warnings.push(`Phone alerts did not send for ${failed.join(", ")}.`);
  if (unsaved.length) {
    warnings.push(`Phone alerts for ${unsaved.join(", ")} went out, but the sent list could not be saved.`);
  }
  console.log(`AVWAP pullbacks: ${hits.length}. Sent ${sent} new phone alert${sent === 1 ? "" : "s"}.`);
  return { hits, warnings, sent };
}
