import type { PriorMember, Run, ScanKind, Stock } from "./types";
import { ema } from "./metrics";

function chart(seed: number, drift: number) {
  const spark: number[] = [];
  let value = seed;
  for (let i = 0; i < 56; i++) {
    value = value * (1 + drift) + Math.sin(i / 4.5) * seed * 0.012;
    spark.push(Math.round(value * 100) / 100);
  }
  const avwap = spark.map((point, index) => (index < 40 ? null : point * 0.985));
  return { spark, ema9: ema(spark, 9), ema21: ema(spark, 21), avwap };
}

function stock(partial: {
  symbol: string;
  name: string;
  theme: string;
  price: number;
  displayPct: number;
  adrPct: number;
  dollarVolume: number;
  marketCap: number;
  scans: ScanKind[];
  pullback: Stock["pullback"];
  drift?: number;
}): Stock {
  const lines = chart(partial.price * 0.86, partial.drift ?? 0.004);
  const largeCap = partial.marketCap >= 10_000_000_000;
  return {
    symbol: partial.symbol,
    name: partial.name,
    theme: partial.theme,
    price: partial.price,
    prevClose: partial.price / (1 + partial.displayPct),
    changePct: partial.displayPct,
    gapPct: partial.displayPct,
    displayPct: partial.displayPct,
    adrPct: partial.adrPct,
    dollarVolume: partial.dollarVolume,
    marketCap: partial.marketCap,
    largeCap,
    scans: partial.scans,
    pullback: partial.pullback,
    ...lines,
  };
}

function prior(theme: string, count: number): PriorMember[] {
  return Array.from({ length: count }, (_, index) => ({
    symbol: `OLD${theme.replace(/\s/g, "")}${index}`,
    theme,
    scans: ["leader"],
  }));
}

/** Shown only when a real scan has not been saved yet. */
export function exampleRun(): Run {
  const stocks: Stock[] = [
    stock({ symbol: "NVDA", name: "NVIDIA", theme: "AI chips", price: 184.2, displayPct: 0.048, adrPct: 0.052, dollarVolume: 18.4e9, marketCap: 360e9, scans: ["gapper", "leader"], pullback: "near9" }),
    stock({ symbol: "AVGO", name: "Broadcom", theme: "AI chips", price: 172.4, displayPct: 0.021, adrPct: 0.046, dollarVolume: 6.2e9, marketCap: 140e9, scans: ["gainer", "leader"], pullback: "near21" }),
    stock({ symbol: "TSM", name: "TSMC", theme: "AI chips", price: 198.15, displayPct: 0.014, adrPct: 0.041, dollarVolume: 4.1e9, marketCap: 170e9, scans: ["leader"], pullback: "nearAvwap" }),
    stock({ symbol: "AMD", name: "AMD", theme: "AI chips", price: 142.8, displayPct: 0.062, adrPct: 0.058, dollarVolume: 5.8e9, marketCap: 230e9, scans: ["gapper", "gainer"], pullback: "extended" }),
    stock({ symbol: "MU", name: "Micron", theme: "AI chips", price: 128.5, displayPct: 0.054, adrPct: 0.061, dollarVolume: 3.6e9, marketCap: 140e9, scans: ["gapper"], pullback: "near9" }),
    stock({ symbol: "AMAT", name: "Applied Materials", theme: "AI chips", price: 214.3, displayPct: 0.008, adrPct: 0.043, dollarVolume: 2.1e9, marketCap: 160e9, scans: ["leader"], pullback: "near21" }),
    stock({ symbol: "LRCX", name: "Lam Research", theme: "AI chips", price: 108.9, displayPct: 0.032, adrPct: 0.049, dollarVolume: 1.8e9, marketCap: 140e9, scans: ["gainer"], pullback: "nearAvwap" }),
    stock({ symbol: "KLAC", name: "KLA", theme: "AI chips", price: 796.4, displayPct: 0.011, adrPct: 0.042, dollarVolume: 1.4e9, marketCap: 105e9, scans: ["leader"], pullback: "near9" }),
    stock({ symbol: "CCJ", name: "Cameco", theme: "Nuclear", price: 62.4, displayPct: 0.041, adrPct: 0.055, dollarVolume: 900e6, marketCap: 27e9, scans: ["gapper", "leader"], pullback: "near21" }),
    stock({ symbol: "SMR", name: "NuScale", theme: "Nuclear", price: 18.4, displayPct: 0.063, adrPct: 0.082, dollarVolume: 420e6, marketCap: 4.2e9, scans: ["gapper", "gainer"], pullback: "near9" }),
    stock({ symbol: "OKLO", name: "Oklo", theme: "Nuclear", price: 22.1, displayPct: 0.037, adrPct: 0.091, dollarVolume: 380e6, marketCap: 3.1e9, scans: ["gainer", "leader"], pullback: "extended" }),
    stock({ symbol: "LEU", name: "Centrus", theme: "Nuclear", price: 48.2, displayPct: 0.028, adrPct: 0.074, dollarVolume: 210e6, marketCap: 1.6e9, scans: ["leader"], pullback: null }),
    stock({ symbol: "BWXT", name: "BWX Technologies", theme: "Nuclear", price: 112.4, displayPct: 0.016, adrPct: 0.044, dollarVolume: 180e6, marketCap: 10.2e9, scans: ["gainer"], pullback: "near21" }),
    stock({ symbol: "UEC", name: "Uranium Energy", theme: "Nuclear", price: 9.4, displayPct: 0.052, adrPct: 0.068, dollarVolume: 160e6, marketCap: 3.4e9, scans: ["gapper"], pullback: "near9" }),
    stock({ symbol: "COIN", name: "Coinbase", theme: "Crypto", price: 248.6, displayPct: 0.036, adrPct: 0.071, dollarVolume: 2.4e9, marketCap: 62e9, scans: ["gapper", "leader"], pullback: "near9" }),
    stock({ symbol: "MSTR", name: "Strategy", theme: "Crypto", price: 312.2, displayPct: 0.029, adrPct: 0.078, dollarVolume: 1.6e9, marketCap: 70e9, scans: ["gainer"], pullback: "extended" }),
    stock({ symbol: "MARA", name: "MARA", theme: "Crypto", price: 16.8, displayPct: 0.044, adrPct: 0.086, dollarVolume: 700e6, marketCap: 5.4e9, scans: ["gapper", "leader"], pullback: "near21" }),
    stock({ symbol: "RIOT", name: "Riot", theme: "Crypto", price: 12.4, displayPct: 0.031, adrPct: 0.08, dollarVolume: 320e6, marketCap: 3.8e9, scans: ["gainer"], pullback: null }),
    stock({ symbol: "CLSK", name: "CleanSpark", theme: "Crypto", price: 11.2, displayPct: 0.022, adrPct: 0.077, dollarVolume: 180e6, marketCap: 2.6e9, scans: ["leader"], pullback: "nearAvwap" }),
    stock({ symbol: "LMT", name: "Lockheed Martin", theme: "Defense", price: 512.8, displayPct: 0.009, adrPct: 0.041, dollarVolume: 1.1e9, marketCap: 120e9, scans: ["leader"], pullback: "nearAvwap" }),
    stock({ symbol: "RTX", name: "RTX", theme: "Defense", price: 118.4, displayPct: 0.012, adrPct: 0.043, dollarVolume: 900e6, marketCap: 150e9, scans: ["gainer"], pullback: "near21" }),
    stock({ symbol: "GD", name: "General Dynamics", theme: "Defense", price: 286.5, displayPct: 0.015, adrPct: 0.04, dollarVolume: 420e6, marketCap: 78e9, scans: ["leader"], pullback: null }),
    stock({ symbol: "NOC", name: "Northrop Grumman", theme: "Defense", price: 498.2, displayPct: 0.007, adrPct: 0.042, dollarVolume: 300e6, marketCap: 72e9, scans: ["gainer"], pullback: "near9" }),
    stock({ symbol: "VRTX", name: "Vertex", theme: "Biotech", price: 462.1, displayPct: 0.006, adrPct: 0.045, dollarVolume: 700e6, marketCap: 118e9, scans: ["leader"], pullback: "near21" }),
    stock({ symbol: "REGN", name: "Regeneron", theme: "Biotech", price: 712.4, displayPct: -0.004, adrPct: 0.048, dollarVolume: 600e6, marketCap: 78e9, scans: ["leader"], pullback: "near9" }),
    stock({ symbol: "AMGN", name: "Amgen", theme: "Biotech", price: 312.6, displayPct: 0.003, adrPct: 0.041, dollarVolume: 500e6, marketCap: 168e9, scans: ["gainer"], pullback: null }),
    stock({ symbol: "MRNA", name: "Moderna", theme: "Biotech", price: 42.8, displayPct: 0.018, adrPct: 0.066, dollarVolume: 280e6, marketCap: 16e9, scans: ["gapper"], pullback: "near21" }),
    stock({ symbol: "IONQ", name: "IonQ", theme: "Quantum", price: 42.6, displayPct: 0.058, adrPct: 0.09, dollarVolume: 500e6, marketCap: 9e9, scans: ["gapper", "leader"], pullback: "near9" }),
    stock({ symbol: "RGTI", name: "Rigetti", theme: "Quantum", price: 28.4, displayPct: 0.047, adrPct: 0.11, dollarVolume: 240e6, marketCap: 4e9, scans: ["gapper", "gainer"], pullback: "extended" }),
    stock({ symbol: "QBTS", name: "D-Wave", theme: "Quantum", price: 24.1, displayPct: 0.039, adrPct: 0.102, dollarVolume: 180e6, marketCap: 3.2e9, scans: ["leader"], pullback: "near21" }),
    stock({ symbol: "RKLB", name: "Rocket Lab", theme: "Space", price: 18.6, displayPct: 0.021, adrPct: 0.072, dollarVolume: 320e6, marketCap: 8e9, scans: ["gainer"], pullback: null }),
    stock({ symbol: "ASTS", name: "AST SpaceMobile", theme: "Space", price: 26.4, displayPct: 0.034, adrPct: 0.088, dollarVolume: 260e6, marketCap: 7e9, scans: ["leader"], pullback: "near9" }),
    stock({ symbol: "LUNR", name: "Intuitive Machines", theme: "Space", price: 9.8, displayPct: 0.012, adrPct: 0.084, dollarVolume: 140e6, marketCap: 1.4e9, scans: ["gainer"], pullback: "nearAvwap" }),
  ];

  return {
    kind: "premarket",
    example: true,
    ranAt: "2026-11-30T13:30:00.000Z",
    ranAtLabel: "Mon Nov 30, 5:30 AM PT",
    sessionDate: "2026-11-27",
    gapMode: "last-session",
    gapNote: "This is example data, so you can see the layout before a real scan.",
    source: "Example data, not live prices.",
    universeSize: 0,
    charted: 0,
    passedFilters: stocks.length,
    health: {
      label: "Healthy",
      spyPrice: 602.4,
      spyChangePct: 0.0032,
      spyAbove21: true,
      qqqPrice: 528.1,
      qqqChangePct: 0.0048,
      qqqAbove21: true,
      pctAbove50: 61,
      liquidCount: 420,
    },
    stocks,
    priorMembers: [
      ...prior("AI chips", 5),
      ...prior("Nuclear", 3),
      ...prior("Crypto", 5),
      ...prior("Defense", 4),
      ...prior("Biotech", 7),
      ...prior("Quantum", 1),
      ...prior("Space", 6),
    ],
    trendSource: "history",
    openCheck: {
      ranAt: "2026-11-30T14:50:00.000Z",
      ranAtLabel: "Mon Nov 30, 6:50 AM PT",
      available: true,
      note: "Example only. A real check compares the morning gappers after the open.",
      rows: [
        { symbol: "NVDA", name: "NVIDIA", theme: "AI chips", premarketPct: 0.048, nowPct: 0.041, price: 183.1, status: "holding" },
        { symbol: "MU", name: "Micron", theme: "AI chips", premarketPct: 0.054, nowPct: 0.049, price: 127.9, status: "holding" },
        { symbol: "COIN", name: "Coinbase", theme: "Crypto", premarketPct: 0.036, nowPct: 0.012, price: 242.4, status: "mixed" },
        { symbol: "SMR", name: "NuScale", theme: "Nuclear", premarketPct: 0.063, nowPct: -0.008, price: 17.2, status: "fading" },
      ],
    },
    warnings: [],
    avwapPullbacks: [
      {
        symbol: "TSM",
        name: "TSMC",
        theme: "AI chips",
        price: 198.15,
        avwap: 197.4,
        distancePct: 198.15 / 197.4 - 1,
        days: 4,
      },
      {
        symbol: "LMT",
        name: "Lockheed Martin",
        theme: "Defense",
        price: 512.8,
        avwap: 515.1,
        distancePct: 512.8 / 515.1 - 1,
        days: 5,
      },
    ],
  };
}
