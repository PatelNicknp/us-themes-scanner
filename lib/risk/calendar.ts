import { plainDay } from "./desk";

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

export interface CalendarEvent {
  date: string;
  name: string;
  kind: string;
  source: string;
  typical: string | null;
}

export function mondayOf(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay();
  const delta = weekday === 0 ? -6 : 1 - weekday;
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

export type WeekSlot = "today" | "this" | "next" | "later";

export function weekSlot(date: string, today: string): WeekSlot {
  if (date === today) return "today";
  const start = mondayOf(today);
  const thisEnd = addDays(start, 6);
  const nextEnd = addDays(start, 13);
  if (date >= start && date <= thisEnd) return "this";
  if (date > thisEnd && date <= nextEnd) return "next";
  return "later";
}

export function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function inWindow(date: string, start: string, end: string): boolean {
  return date >= start && date <= end;
}

/** "November 2026 Dec. 10, 2026 08:30 AM" -> Dec 10. */
export function parseReleaseRows(text: string): { period: string; date: string }[] {
  const plain = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const out: { period: string; date: string }[] = [];
  const pattern = /([A-Za-z]+)\s+(\d{4})\s+([A-Za-z]{3})\.?\s+(\d{1,2}),\s+(\d{4})/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(plain))) {
    const month = MONTHS[match[3].toLowerCase()];
    if (!month) continue;
    const date = `${match[5]}-${String(month).padStart(2, "0")}-${match[4].padStart(2, "0")}`;
    out.push({ period: `${match[1]} ${match[2]}`, date });
  }
  return out;
}

/** "December 10 8:30 AM News Real Personal..." from the BEA schedule text. */
export function parseBeaRows(text: string): { date: string; name: string }[] {
  const plain = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const out: { date: string; name: string }[] = [];
  const pattern = /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})\s+\d{1,2}:\d{2}\s+AM\s+News\s+([^.]{8,80})/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(plain))) {
    const month = MONTHS[match[1].slice(0, 3).toLowerCase()];
    const year = plain.includes("Year 2026") ? 2026 : new Date().getUTCFullYear();
    if (!month) continue;
    out.push({
      date: `${year}-${String(month).padStart(2, "0")}-${match[2].padStart(2, "0")}`,
      name: match[3].trim(),
    });
  }
  return out;
}

export function thursdayClaims(start: string, end: string): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  let cursor = start;
  for (let i = 0; i < 21 && cursor <= end; i++) {
    const [year, month, day] = cursor.split("-").map(Number);
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    if (weekday === 4) {
      events.push({
        date: cursor,
        name: "Weekly jobless claims",
        kind: "claims",
        source: "Weekly Thursday release",
        typical: null,
      });
    }
    cursor = addDays(cursor, 1);
  }
  return events;
}

export function bigNewsDays(events: CalendarEvent[]): string[] {
  const counts = new Map<string, number>();
  for (const event of events) counts.set(event.date, (counts.get(event.date) ?? 0) + 1);
  return [...counts.entries()]
    .filter(([date, count]) => count >= 2 || events.some((event) => event.date === date && /fomc|cpi|jobs/i.test(event.kind)))
    .map(([date]) => date);
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Jobs report, November 2026" becomes "November jobs report". */
export function eventPhrase(kind: string, name: string): string {
  const month = name.match(new RegExp(`\\b(${MONTH_NAMES.join("|")})\\b`, "i"))?.[1];
  const titled = month ? month[0].toUpperCase() + month.slice(1).toLowerCase() : "";
  if (kind === "jobs") return titled ? `${titled} jobs report` : "Jobs report";
  if (kind === "cpi") return titled ? `${titled} CPI` : "CPI";
  if (kind === "fomc") return "Fed decision";
  if (kind === "claims") return "Jobless claims";
  return name.replace(/,\s*\d{4}/, "").trim();
}

/** The one heavy release to name in the this-week banner. */
export function thisWeekBanner(events: CalendarEvent[], today: string): string | null {
  const event = events
    .filter((item) => {
      const slot = weekSlot(item.date, today);
      return (slot === "this" || slot === "today") && /jobs|cpi|fomc/.test(item.kind);
    })
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!event) return null;
  const name = event.kind === "jobs" ? "jobs report" : event.kind === "cpi" ? "CPI" : "Fed decision";
  return `Big news this week: ${name} on ${plainDay(event.date)}.`;
}
