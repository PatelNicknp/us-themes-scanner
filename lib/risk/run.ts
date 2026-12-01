import { defaultSettings, enabledScans } from "../settings";
import { writeRisk } from "../storage";
import { buildThemes } from "../themes";
import type { Run } from "../types";
import { buildRiskReport } from "./build";
import { loadMacro } from "./fetch";
import { loadCloseMap } from "./prices";
import type { BasketInput, RiskReport } from "./types";

const INDEXES: { symbol: string; name: string }[] = [
  { symbol: "SPY", name: "US market" },
  { symbol: "QQQ", name: "Nasdaq 100" },
  { symbol: "IWM", name: "Small caps" },
];

const SECTORS: { symbol: string; name: string; fromYear: number }[] = [
  { symbol: "XLK", name: "Technology", fromYear: 1998 },
  { symbol: "XLF", name: "Financials", fromYear: 1998 },
  { symbol: "XLV", name: "Health care", fromYear: 1998 },
  { symbol: "XLY", name: "Consumer discretionary", fromYear: 1998 },
  { symbol: "XLP", name: "Consumer staples", fromYear: 1998 },
  { symbol: "XLE", name: "Energy", fromYear: 1998 },
  { symbol: "XLI", name: "Industrials", fromYear: 1998 },
  { symbol: "XLB", name: "Materials", fromYear: 1998 },
  { symbol: "XLRE", name: "Real estate", fromYear: 2015 },
  { symbol: "XLU", name: "Utilities", fromYear: 1998 },
  { symbol: "XLC", name: "Communication services", fromYear: 2018 },
];

export async function refreshRisk(run: Run, now = new Date()): Promise<RiskReport> {
  const themes = buildThemes(run.stocks, run.priorMembers, enabledScans(defaultSettings));
  const baskets: BasketInput[] = [
    ...INDEXES.map((row) => ({ id: row.symbol.toLowerCase(), name: row.name, kind: "index" as const, symbols: [row.symbol] })),
    ...SECTORS.map((row) => ({ id: row.symbol.toLowerCase(), name: row.name, kind: "sector" as const, symbols: [row.symbol] })),
    ...themes.map((theme) => ({
      id: theme.id,
      name: theme.name,
      kind: "theme" as const,
      symbols: theme.stocks.map((stock) => stock.symbol),
    })),
  ];
  const jobs: { symbol: string; asset: "stocks" | "etf"; fromYear: number }[] = [];
  const seen = new Set<string>();
  const add = (symbol: string, asset: "stocks" | "etf", fromYear: number) => {
    if (seen.has(symbol)) return;
    seen.add(symbol);
    jobs.push({ symbol, asset, fromYear });
  };
  for (const row of INDEXES) add(row.symbol, "etf", 1993);
  for (const row of SECTORS) add(row.symbol, "etf", row.fromYear);
  for (const theme of themes) {
    for (const stock of theme.stocks) add(stock.symbol, "stocks", 2004);
  }

  console.log(`Risk check: downloading ${jobs.length} price histories and the macro series.`);
  const [prices, macro] = await Promise.all([loadCloseMap(jobs), loadMacro()]);
  const warnings = [...macro.warnings];
  if (run.example) {
    warnings.push("Theme groups are from the example scan. Prices are real where a download worked.");
  }
  if (!themes.length) warnings.push("The latest scan has no theme with two or more stocks.");

  const report = buildRiskReport({
    asOf: run.sessionDate,
    ranAt: now.toISOString(),
    prices,
    macro: macro.macro,
    baskets,
    liquidity: themes.flatMap((theme) =>
      theme.stocks.map((stock) => ({
        symbol: stock.symbol,
        name: stock.name,
        theme: stock.theme,
        dollarVolume: stock.dollarVolume,
      })),
    ),
    sources: macro.sources,
    warnings,
  });

  const market = report.betas.find((row) => row.id === "spy");
  if (!market || market.months < 24) {
    throw new Error("Market prices did not download, so the saved risk check was left as it was.");
  }
  await writeRisk(report);
  return report;
}
