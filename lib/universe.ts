export interface UniverseRow {
  symbol: string;
  yahoo: string;
  name: string;
  industry: string;
  sector: string;
  price: number;
  volume: number;
  marketCap: number;
  dollarVolume: number;
}

const ETF_RE =
  /\b(ETF|ETN|ETFs)\b|ProShares|Direxion|iShares|VanEck|SPDR|WisdomTree|Global X|UltraPro|UltraShort|Index Fund|Bull 3X|Bear 3X|2x Shares|3x Shares|Leveraged|Shares of Beneficial/i;

const BAD_RE =
  /warrant|preferred|debenture|notes due|\brights\b|\bunits\b|acquisition corp|blank check|depositary shares|\bunit\b/i;

const ETF_SYMBOLS = new Set([
  "SPY", "QQQ", "IWM", "DIA", "MDY", "VTI", "VOO", "VEA", "VWO", "EEM", "EFA", "IEMG",
  "AGG", "BND", "TLT", "IEF", "HYG", "LQD", "GLD", "SLV", "USO", "UNG",
  "TQQQ", "SQQQ", "SOXL", "SOXS", "UPRO", "SPXU", "TECL", "TECS", "FAS", "FAZ",
  "LABU", "LABD", "TNA", "TZA", "UVXY", "SVXY", "VXX", "BITO", "BITX",
  "SMH", "XBI", "XLF", "XLK", "XLE", "XLV", "XLI", "XLY", "XLP", "XLB", "XLU", "XLRE",
  "ARKK", "ARKW", "ARKG", "KWEB", "BOTZ", "ROBO",
]);

export function parseNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[$,%\s]/g, "").replace(/,/g, "");
  if (!cleaned || cleaned === "N/A" || cleaned === "NA") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function toYahooSymbol(symbol: string): string {
  return symbol.toUpperCase().replace(/\./g, "-");
}

export function isCommonStock(symbol: string, name: string): boolean {
  const sym = symbol.toUpperCase();
  if (!/^[A-Z]{1,5}(\.[A-Z])?$/.test(sym)) return false;
  if (ETF_SYMBOLS.has(sym)) return false;
  if (ETF_RE.test(name) || BAD_RE.test(name)) return false;
  return true;
}

/** Keep liquid, listed names. Cap the list so a morning run stays short. */
export function selectCandidates(rows: UniverseRow[], cap = 1500): UniverseRow[] {
  const ranked = rows.filter((row) => {
    if (!isCommonStock(row.symbol, row.name)) return false;
    if (row.price < 5) return false;
    if (row.marketCap >= 2_000_000_000) return true;
    if (row.dollarVolume >= 25_000_000) return true;
    return false;
  });
  ranked.sort((a, b) => score(b) - score(a));
  return ranked.slice(0, cap);
}

function score(row: UniverseRow): number {
  return row.dollarVolume + Math.min(row.marketCap, 80_000_000_000) * 0.004;
}
