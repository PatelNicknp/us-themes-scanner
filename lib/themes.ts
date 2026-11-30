import type { PriorMember, ScanKind, Stock, ThemeGroup, Trend } from "./types";

export function themeId(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Heat is 1 (quiet) to 5 (very hot). More stocks raise it.
 * Names that show up in more than one scan raise it again, which is the point of the method.
 */
export function themeHeat(distinct: number, memberships: number): 1 | 2 | 3 | 4 | 5 {
  let heat: number;
  if (distinct >= 7) heat = 5;
  else if (distinct >= 5) heat = 4;
  else if (distinct >= 4) heat = 3;
  else if (distinct >= 3) heat = 2;
  else heat = 1;
  const average = memberships / Math.max(1, distinct);
  if (average >= 1.5 && heat < 5) heat += 1;
  return heat as 1 | 2 | 3 | 4 | 5;
}

export function themeTrend(current: number, prior: number | undefined): Trend {
  const prev = prior ?? 0;
  const diff = current - prev;
  if (diff >= 2) return "hotter";
  if (prev >= 2 && current >= prev * 1.5 && diff >= 1) return "hotter";
  if (diff <= -2) return "cooling";
  if (prev >= 3 && current / prev <= 0.6) return "cooling";
  return "steady";
}

export function priorCounts(prior: PriorMember[], enabled: Set<ScanKind>): Map<string, number> {
  const sets = new Map<string, Set<string>>();
  for (const member of prior) {
    if (!member.scans.some((scan) => enabled.has(scan))) continue;
    const set = sets.get(member.theme) ?? new Set<string>();
    set.add(member.symbol);
    sets.set(member.theme, set);
  }
  const counts = new Map<string, number>();
  for (const [theme, set] of sets) counts.set(theme, set.size);
  return counts;
}

export function buildThemes(
  stocks: Stock[],
  prior: PriorMember[],
  enabled: Set<ScanKind>,
): ThemeGroup[] {
  const byTheme = new Map<string, Stock[]>();
  for (const stock of stocks) {
    const scans = stock.scans.filter((scan) => enabled.has(scan));
    if (!scans.length) continue;
    const next = scans.length === stock.scans.length ? stock : { ...stock, scans };
    const list = byTheme.get(stock.theme) ?? [];
    list.push(next);
    byTheme.set(stock.theme, list);
  }

  const counts = priorCounts(prior, enabled);
  const themes: ThemeGroup[] = [];
  for (const [name, list] of byTheme) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => {
      if (b.scans.length !== a.scans.length) return b.scans.length - a.scans.length;
      return b.dollarVolume - a.dollarVolume;
    });
    const memberships = sorted.reduce((sum, stock) => sum + stock.scans.length, 0);
    themes.push({
      id: themeId(name),
      name,
      count: sorted.length,
      heat: themeHeat(sorted.length, memberships),
      trend: themeTrend(sorted.length, counts.get(name)),
      tickers: sorted.slice(0, 3).map((stock) => stock.symbol),
      stocks: sorted,
    });
  }

  themes.sort((a, b) => b.count - a.count || b.heat - a.heat || a.name.localeCompare(b.name));
  return themes;
}
