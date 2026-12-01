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

/** One share class only. The more heavily traded class stays. */
const SHARE_TWINS = [
  ["GOOG", "GOOGL"],
  ["BRK.A", "BRK.B"],
  ["BF.A", "BF.B"],
  ["HEI.A", "HEI"],
];

/**
 * Fast software, in the spirit of IGV. Not ad platforms, games, or duplicate share classes.
 * Fast biotech, in the spirit of XBI. Not big pharma, medtech, or lab tools.
 */
export const SOFTWARE_LEADERS = [
  "MSFT", "ORCL", "CRM", "ADBE", "INTU", "NOW", "PANW", "CRWD", "SNPS", "CDNS", "FTNT", "WDAY", "ADSK", "DDOG", "NET", "ZS", "SNOW", "PLTR", "TEAM", "HUBS", "MDB", "PATH", "ANSS", "GWRE", "PAYC",
] as const;

/** Mid and small cap biotech. Large-cap drugmakers (VRTX, REGN, GILD, BIIB) and diagnostics stay off. */
export const BIOTECH_LEADERS = [
  "MRNA", "INSM", "ALNY", "BMRN", "NBIX", "EXEL", "INCY", "SRPT", "IONS", "UTHR", "HALO", "ARGX", "RARE", "KRYS", "CYTK", "RVMD", "VKTX", "CRSP", "BEAM", "NTLA", "MDGL", "PTCT", "LEGN", "IMVT", "FOLD", "ROIV", "RYTM", "APLS",
] as const;

const THEME_LISTS: Record<string, Set<string>> = {
  Software: new Set(SOFTWARE_LEADERS),
  Biotech: new Set(BIOTECH_LEADERS),
};

export function dedupeShareClasses(rows: LeaderRow[]): LeaderRow[] {
  const bySymbol = new Map(rows.map((row) => [row.symbol, row]));
  const drop = new Set<string>();
  for (const pair of SHARE_TWINS) {
    const present = pair.map((symbol) => bySymbol.get(symbol)).filter((row): row is LeaderRow => !!row);
    if (present.length < 2) continue;
    present.sort((a, b) => b.dollarVolume - a.dollarVolume);
    for (const extra of present.slice(1)) drop.add(extra.symbol);
  }
  return rows.filter((row) => !drop.has(row.symbol));
}

export interface LeaderRow {
  symbol: string;
  name: string;
  industry: string;
  price: number;
  dollarVolume: number;
}

export function pickThemeLeaders(theme: string, rows: LeaderRow[], mustInclude: string[] = []): LeaderRow[] {
  const list = THEME_LISTS[theme];
  const eligible = dedupeShareClasses(rows).filter((row) => {
    if (!(row.price > LEADER_RULES.minPrice)) return false;
    if (!(row.dollarVolume >= LEADER_RULES.minDollarVolume)) return false;
    if (SKIP.test(row.name)) return false;
    if (list) return list.has(row.symbol);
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
