import { LARGE_CAP } from "./metrics";
import type { Stock, ThemeGroup, Watchlists } from "./types";

function score(stock: Stock): number {
  return stock.dollarVolume * (stock.scans.length >= 2 ? 1.75 : 1);
}

/**
 * Leading: the most liquid large names in today's themes.
 * Mediocre: the other large names.
 * Small caps: theme names under $10B.
 */
export function buildWatchlists(themes: ThemeGroup[]): Watchlists {
  const seen = new Set<string>();
  const stocks: Stock[] = [];
  for (const theme of themes) {
    for (const stock of theme.stocks) {
      if (seen.has(stock.symbol)) continue;
      seen.add(stock.symbol);
      stocks.push(stock);
    }
  }

  const small = stocks
    .filter((stock) => stock.marketCap != null && stock.marketCap < LARGE_CAP)
    .sort((a, b) => score(b) - score(a));
  const big = stocks
    .filter((stock) => stock.marketCap != null && stock.marketCap >= LARGE_CAP)
    .sort((a, b) => score(b) - score(a));

  const cut = big.length === 0 ? 0 : Math.ceil(big.length / 2);
  return {
    leading: big.slice(0, cut).slice(0, 24),
    mediocre: big.slice(cut).slice(0, 24),
    small: small.slice(0, 24),
  };
}
