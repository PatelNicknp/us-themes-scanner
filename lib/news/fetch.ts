import { getText } from "../http";
import type { OutcomeStat } from "../history/types";
import { readMarketHistory } from "../storage";
import { buildNewsReport } from "./build";
import { parseFeed } from "./parse";
import type { NewsReport, NewsSource, RawHeadline } from "./types";

const FEEDS: { name: string; url: string }[] = [
  { name: "CNBC", url: "https://www.cnbc.com/id/100003114/device/rss/rss.html" },
  { name: "MarketWatch", url: "https://feeds.marketwatch.com/marketwatch/topstories/" },
  { name: "MarketWatch pulse", url: "https://feeds.marketwatch.com/marketwatch/marketpulse/" },
  {
    name: "Reuters",
    url: "https://news.google.com/rss/search?q=site:reuters.com+(stocks+OR+Fed+OR+inflation+OR+oil)+when:2d&hl=en-US&gl=US&ceid=US:en",
  },
  {
    name: "AP",
    url: "https://news.google.com/rss/search?q=source:AP+(stocks+OR+Fed+OR+inflation+OR+oil+OR+jobs)+when:2d&hl=en-US&gl=US&ceid=US:en",
  },
  {
    name: "Yahoo Finance",
    url: "https://news.google.com/rss/search?q=site:finance.yahoo.com+(stocks+OR+Fed+OR+earnings+OR+oil)+when:1d&hl=en-US&gl=US&ceid=US:en",
  },
  { name: "Federal Reserve", url: "https://www.federalreserve.gov/feeds/press_all.xml" },
  { name: "BEA", url: "https://apps.bea.gov/rss/rss.xml" },
  { name: "Treasury", url: "https://home.treasury.gov/rss.xml" },
];

const GDELT =
  "https://api.gdeltproject.org/api/v2/doc/doc?query=sourcecountry:US%20(economy%20OR%20fed%20OR%20inflation%20OR%20oil)&mode=artlist&maxrecords=25&format=json&timespan=48h";

const MEGA: { cik: string; name: string }[] = [
  { cik: "0000320193", name: "Apple" },
  { cik: "0000789019", name: "Microsoft" },
  { cik: "0001045810", name: "Nvidia" },
  { cik: "0001018724", name: "Amazon" },
  { cik: "0001652044", name: "Alphabet" },
  { cik: "0001326801", name: "Meta" },
];

async function oneFeed(name: string, url: string): Promise<{ source: NewsSource; items: RawHeadline[] }> {
  try {
    const xml = await getText(url, 1, 20_000);
    const items = parseFeed(xml, name);
    return { source: { name, ok: true, count: items.length, note: `${name} feed answered.` }, items };
  } catch (error) {
    const message = error instanceof Error ? error.message : "did not answer";
    return { source: { name, ok: false, count: 0, note: `${name} did not answer (${message}).` }, items: [] };
  }
}

async function gdelt(): Promise<{ source: NewsSource; items: RawHeadline[] }> {
  try {
    let text = "";
    try {
      text = await getText(GDELT, 1, 20_000);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      text = await getText(GDELT, 1, 20_000);
    }
    const json = JSON.parse(text) as { articles?: { url?: string; title?: string; seendate?: string; domain?: string }[] };
    const items: RawHeadline[] = [];
    for (const article of json.articles ?? []) {
      if (!article.title || !article.url) continue;
      const seen = article.seendate ?? "";
      const iso = /^\d{8}T\d{6}Z$/.test(seen)
        ? `${seen.slice(0, 4)}-${seen.slice(4, 6)}-${seen.slice(6, 8)}T${seen.slice(9, 11)}:${seen.slice(11, 13)}:${seen.slice(13, 15)}Z`
        : null;
      items.push({ title: article.title, url: article.url, source: article.domain || "GDELT", publishedAt: iso });
    }
    return { source: { name: "GDELT", ok: true, count: items.length, note: "GDELT US headlines answered." }, items };
  } catch (error) {
    const message = error instanceof Error ? error.message : "did not answer";
    return {
      source: { name: "GDELT", ok: false, count: 0, note: `GDELT did not answer (${message}). It rate-limits this network.` },
      items: [],
    };
  }
}

async function secFilings(): Promise<{ source: NewsSource; items: RawHeadline[] }> {
  const items: RawHeadline[] = [];
  try {
    for (const company of MEGA) {
      const res = await fetch(`https://data.sec.gov/submissions/CIK${company.cik}.json`, {
        headers: { "User-Agent": "USThemesScanner research@example.com", Accept: "application/json" },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        filings?: { recent?: { form?: string[]; filingDate?: string[]; accessionNumber?: string[]; primaryDocument?: string[] } };
      };
      const recent = json.filings?.recent;
      const forms = recent?.form ?? [];
      for (let i = 0; i < forms.length && i < 40; i++) {
        if (forms[i] !== "8-K") continue;
        const date = recent?.filingDate?.[i];
        if (!date) continue;
        const accession = (recent?.accessionNumber?.[i] ?? "").replace(/-/g, "");
        const doc = recent?.primaryDocument?.[i] ?? "";
        const cik = String(Number(company.cik));
        items.push({
          title: `${company.name} filed an 8-K`,
          url: `https://www.sec.gov/Archives/edgar/data/${cik}/${accession}/${doc}`,
          source: "SEC",
          publishedAt: `${date}T21:00:00.000Z`,
        });
      }
    }
    return {
      source: { name: "SEC 8-K", ok: true, count: items.length, note: "SEC company filings answered. Only 8-Ks are kept." },
      items,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "did not answer";
    return { source: { name: "SEC 8-K", ok: false, count: 0, note: `SEC 8-Ks did not answer (${message}).` }, items };
  }
}

export async function loadNews(now = new Date()): Promise<NewsReport> {
  const batches = [];
  for (const feed of FEEDS) batches.push(await oneFeed(feed.name, feed.url));
  batches.push(await gdelt());
  batches.push(await secFilings());
  const history = await readMarketHistory();
  const outcomes: OutcomeStat[] = history?.outcomes ?? [];
  const report = buildNewsReport(batches, outcomes, now, 48);
  if (!history) report.gaps.push("Market history is not saved yet, so headlines have no past-move guide.");
  report.gaps.push("Reuters, AP, and Yahoo do not offer a working RSS host from here. Their headlines come through Google News search.");
  report.gaps.push("The BLS news feed refused the request, so BLS releases are not in this list.");
  return report;
}
