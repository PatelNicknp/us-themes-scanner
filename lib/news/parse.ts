import type { RawHeadline } from "./types";

function decode(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function field(block: string, name: string): string {
  const match = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "i").exec(block);
  return match ? decode(match[1]) : "";
}

function toIso(raw: string): string | null {
  if (!raw) return null;
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

/** Pull title, link, and date out of an RSS or Atom feed. */
export function parseFeed(xml: string, source: string): RawHeadline[] {
  const chunks = xml.split(/<item\b|<entry\b/i).slice(1);
  const items: RawHeadline[] = [];
  for (const chunk of chunks) {
    const title = field(chunk, "title");
    const atom = /<link\b[^>]*href="([^"]+)"/i.exec(chunk)?.[1] ?? "";
    const link = field(chunk, "link") || atom;
    const sourceUrl = /<source\b[^>]*url="([^"]+)"/i.exec(chunk)?.[1] ?? "";
    const sourceName = field(chunk, "source") || source;
    const homepage = /^https?:\/\/[^/?#]+\/?$/i.test(sourceUrl);
    const dated =
      field(chunk, "pubDate") ||
      field(chunk, "updated") ||
      field(chunk, "published") ||
      field(chunk, "dc:date") ||
      /datetime="([^"]+)"/i.exec(chunk)?.[1] ||
      "";
    if (!title || !(sourceUrl || link)) continue;
    items.push({
      title,
      url: sourceUrl && !homepage ? sourceUrl : link,
      source: sourceName || source,
      publishedAt: toIso(dated),
    });
  }
  return items;
}

export function withinHours(iso: string | null, now: Date, hours: number): boolean {
  if (!iso) return false;
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return false;
  const age = now.getTime() - time;
  return age >= -60 * 60 * 1000 && age <= hours * 60 * 60 * 1000;
}

export function dedupeHeadlines<T extends { title: string; publishedAt: string | null }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  const sorted = [...items].sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  for (const item of sorted) {
    const key = item.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .slice(0, 90);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}
