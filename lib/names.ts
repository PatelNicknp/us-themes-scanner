/** Trader themes that a plain industry label gets wrong. The ticker wins over the industry. */
const TICKER_THEME: Record<string, string> = {
  NVDA: "AI chips",
  AVGO: "AI chips",
  TSM: "AI chips",
  AMD: "AI chips",
  MU: "AI chips",
  AMAT: "AI chips",
  LRCX: "AI chips",
  KLAC: "AI chips",
  ASML: "AI chips",
  ARM: "AI chips",
  MRVL: "AI chips",
  SMCI: "AI chips",
  SNPS: "AI chips",
  CDNS: "AI chips",
  ON: "AI chips",
  ALAB: "AI chips",
  CRDO: "AI chips",
  ANET: "AI networking",
  VRT: "AI power",
  ETN: "AI power",
  PWR: "AI power",
  CCJ: "Nuclear",
  SMR: "Nuclear",
  OKLO: "Nuclear",
  LEU: "Nuclear",
  UUUU: "Nuclear",
  BWXT: "Nuclear",
  UEC: "Nuclear",
  DNN: "Nuclear",
  NXE: "Nuclear",
  URG: "Nuclear",
  NNE: "Nuclear",
  VST: "Power",
  CEG: "Power",
  TLN: "Power",
  GEV: "Power",
  NRG: "Power",
  COIN: "Crypto",
  MSTR: "Crypto",
  MARA: "Crypto",
  RIOT: "Crypto",
  CLSK: "Crypto",
  CIFR: "Crypto",
  WULF: "Crypto",
  IREN: "Crypto",
  CORZ: "Crypto",
  HUT: "Crypto",
  BITF: "Crypto",
  BTDR: "Crypto",
  IONQ: "Quantum",
  RGTI: "Quantum",
  QBTS: "Quantum",
  QUBT: "Quantum",
  QMCO: "Quantum",
  RKLB: "Space",
  ASTS: "Space",
  LUNR: "Space",
  RDW: "Space",
  PL: "Space",
  BKSY: "Space",
  IRDM: "Space",
  SPCE: "Space",
  LMT: "Defense",
  RTX: "Defense",
  GD: "Defense",
  NOC: "Defense",
  LHX: "Defense",
  HII: "Defense",
  KTOS: "Defense",
  AXON: "Defense",
  AVAV: "Defense",
  LDOS: "Defense",
  TDG: "Defense",
  HWM: "Defense",
  HEI: "Defense",
  CW: "Defense",
  TXT: "Defense",
  BA: "Defense",
};

const SHORT_NAME: Record<string, string> = {
  NVDA: "NVIDIA",
  AVGO: "Broadcom",
  TSM: "TSMC",
  AMD: "AMD",
  MU: "Micron",
  AMAT: "Applied Materials",
  LRCX: "Lam Research",
  KLAC: "KLA",
  ASML: "ASML",
  ARM: "Arm",
  GOOGL: "Alphabet",
  GOOG: "Alphabet",
  META: "Meta",
  AMZN: "Amazon",
  MSFT: "Microsoft",
  AAPL: "Apple",
  TSLA: "Tesla",
  COIN: "Coinbase",
  MSTR: "Strategy",
  CCJ: "Cameco",
  LMT: "Lockheed Martin",
  RTX: "RTX",
  GD: "General Dynamics",
  NOC: "Northrop Grumman",
  BA: "Boeing",
  VRTX: "Vertex",
  REGN: "Regeneron",
  AMGN: "Amgen",
  IONQ: "IonQ",
  RKLB: "Rocket Lab",
  ASTS: "AST SpaceMobile",
  LUNR: "Intuitive Machines",
  PLTR: "Palantir",
  SMCI: "Super Micro",
  NFLX: "Netflix",
  HOOD: "Robinhood",
  CRWD: "CrowdStrike",
  SNOW: "Snowflake",
};

const INDUSTRY_RULES: { test: RegExp; theme: string }[] = [
  { test: /semiconductor/i, theme: "Chips" },
  { test: /biotechnology|pharmaceutical|in vitro|diagnostic/i, theme: "Biotech" },
  { test: /military|ordnance|defense/i, theme: "Defense" },
  { test: /aerospace/i, theme: "Aerospace" },
  { test: /software|programming|edp services|information technology/i, theme: "Software" },
  { test: /computer manufacturing|electronic components/i, theme: "Hardware" },
  { test: /electric utilit|power generation/i, theme: "Utilities" },
  { test: /oil|gas production|integrated oil|natural gas/i, theme: "Oil and gas" },
  { test: /auto manufacturing|motor vehicles/i, theme: "Autos" },
  { test: /major banks|commercial banks/i, theme: "Banks" },
  { test: /investment banker|investment manager|finance company/i, theme: "Brokers" },
  { test: /finance: consumer|consumer finance/i, theme: "Consumer finance" },
  { test: /real estate investment/i, theme: "REITs" },
  { test: /restaurant/i, theme: "Restaurants" },
  { test: /medical|hospital|health/i, theme: "Healthcare" },
  { test: /telecommunication/i, theme: "Telecom" },
  { test: /retail|catalog|department store/i, theme: "Retail" },
  { test: /metal|mining|gold|silver|copper/i, theme: "Metals" },
  { test: /airline|air freight/i, theme: "Airlines" },
  { test: /beverage|packaged food|food/i, theme: "Food" },
];

export function themeSymbols(): string[] {
  return Object.keys(TICKER_THEME);
}

export function themeFor(symbol: string, industry: string | null | undefined): string {
  const override = TICKER_THEME[symbol.toUpperCase()];
  if (override) return override;
  const text = industry?.trim() || "";
  if (text) {
    for (const rule of INDUSTRY_RULES) {
      if (rule.test.test(text)) return rule.theme;
    }
    const head = text.split(":")[0].split("/")[0].trim();
    if (head) return head.length > 32 ? `${head.slice(0, 30).trim()}…` : head;
  }
  return "Other";
}

export function shortName(symbol: string, raw: string): string {
  const mapped = SHORT_NAME[symbol.toUpperCase()];
  if (mapped) return mapped;
  let name = raw
    .replace(/\s+Common Stock.*$/i, "")
    .replace(/\s+Ordinary Shares.*$/i, "")
    .replace(/\s+American Depositary.*$/i, "")
    .replace(/\s+Class [A-C](?:\s+Common Stock)?.*$/i, "")
    .replace(/,?\s+(Inc\.?|Incorporated|Corp\.?|Corporation|Ltd\.?|Limited|PLC|N\.V\.|S\.A\.|AG|SE|LP|LLC)\.?$/i, "")
    .replace(/\s+\([^)]*\)$/, "")
    .trim();
  if (!name) return symbol;
  if (name.length > 28) name = `${name.slice(0, 26).trim()}…`;
  return name;
}
