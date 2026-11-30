import { getJson } from "./http";
import { parseNumber, toYahooSymbol, type UniverseRow } from "./universe";

interface NasdaqPayload {
  data?: { rows?: Array<Record<string, string>> };
}

export async function fetchNasdaqUniverse(): Promise<UniverseRow[]> {
  const url =
    "https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=25&offset=0&download=true";
  const json = (await getJson(url)) as NasdaqPayload;
  const rows = json.data?.rows;
  if (!rows?.length) throw new Error("The stock list came back empty.");
  const out: UniverseRow[] = [];
  for (const row of rows) {
    const symbol = (row.symbol || "").toUpperCase().trim();
    const name = row.name || symbol;
    const price = parseNumber(row.lastsale) ?? 0;
    const volume = parseNumber(row.volume) ?? 0;
    const marketCap = parseNumber(row.marketCap) ?? 0;
    if (!symbol || price <= 0) continue;
    out.push({
      symbol,
      yahoo: toYahooSymbol(symbol),
      name,
      industry: row.industry || "",
      sector: row.sector || "",
      price,
      volume,
      marketCap,
      dollarVolume: price * volume,
    });
  }
  return out;
}
