import { themeFor } from "../names";

/**
 * How a theme basket grows past the few names that showed up in today's scan.
 * A name gets in only when all of these are true:
 * - the existing theme rules say it belongs (ticker list first, then industry words)
 * - last price is over $10
 * - today's dollar volume is at least $20 million
 * - the name is not a warrant, right, unit, preferred, fund, or blank-check stock
 * The most traded names come first, up to 15. Scan names that pass the same rules stay in the group.
 */
export const LEADER_RULES = {
  minPrice: 10,
  minDollarVolume: 20_000_000,
  maxNames: 15,
};

const SKIP = /warrant|rights|\bunits\b|preferred|acquisition corp|blank check|\betf\b|\bfund\b/i;

export interface LeaderRow {
  symbol: string;
  name: string;
  industry: string;
  price: number;
  dollarVolume: number;
}

export function pickThemeLeaders(theme: string, rows: LeaderRow[], mustInclude: string[] = []): LeaderRow[] {
  const eligible = rows.filter((row) => {
    if (!(row.price > LEADER_RULES.minPrice)) return false;
    if (!(row.dollarVolume >= LEADER_RULES.minDollarVolume)) return false;
    if (SKIP.test(row.name)) return false;
    return themeFor(row.symbol, row.industry) === theme;
  });
  const ranked = [...eligible].sort((a, b) => b.dollarVolume - a.dollarVolume || a.symbol.localeCompare(b.symbol));
  const chosen: LeaderRow[] = [];
  const seen = new Set<string>();
  const take = (row: LeaderRow | undefined) => {
    if (!row || seen.has(row.symbol) || chosen.length >= LEADER_RULES.maxNames) return;
    seen.add(row.symbol);
    chosen.push(row);
  };
  for (const symbol of mustInclude) take(ranked.find((row) => row.symbol === symbol));
  for (const row of ranked) take(row);
  return chosen;
}
