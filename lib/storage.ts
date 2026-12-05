import { mkdir, readdir, readFile, rename, unlink, writeFile } from "fs/promises";
import path from "path";
import type { HistoryReport } from "./history/types";
import type { NewsReport } from "./news/types";
import type { RiskReport } from "./risk/types";
import type { AvwapSentFile, HistoryFile, Run, StatusFile } from "./types";

export const dataDir = path.join(process.cwd(), "data");
export const historyDir = path.join(dataDir, "history");
export const latestPath = path.join(dataDir, "latest.json");
export const riskPath = path.join(dataDir, "risk.json");
export const marketHistoryPath = path.join(dataDir, "market-history.json");
export const newsPath = path.join(dataDir, "news.json");
export const statusPath = path.join(dataDir, "status.json");
export const avwapSentPath = path.join(dataDir, "avwap-sent.json");

async function writeJson(file: string, data: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(data));
  await rename(tmp, file);
}

export async function readLatest(): Promise<Run | null> {
  try {
    const text = await readFile(latestPath, "utf8");
    const run = JSON.parse(text) as Run;
    if (!run || !Array.isArray(run.stocks)) return null;
    return run;
  } catch {
    return null;
  }
}

export async function readStatus(): Promise<StatusFile | null> {
  try {
    return JSON.parse(await readFile(statusPath, "utf8")) as StatusFile;
  } catch {
    return null;
  }
}

export async function writeStatus(status: StatusFile) {
  await writeJson(statusPath, status);
}

export async function writeLatest(run: Run) {
  await writeJson(latestPath, run);
}

export async function readRisk(): Promise<RiskReport | null> {
  try {
    const report = JSON.parse(await readFile(riskPath, "utf8")) as RiskReport;
    if (!report || !Array.isArray(report.betas) || !report.weather) return null;
    return report;
  } catch {
    return null;
  }
}

export async function writeRisk(report: RiskReport) {
  await writeJson(riskPath, report);
}

export async function readMarketHistory(): Promise<HistoryReport | null> {
  try {
    const report = JSON.parse(await readFile(marketHistoryPath, "utf8")) as HistoryReport;
    if (!report || !Array.isArray(report.moves) || !Array.isArray(report.coverage)) return null;
    return report;
  } catch {
    return null;
  }
}

export async function writeMarketHistory(report: HistoryReport) {
  await writeJson(marketHistoryPath, report);
}

export async function readNews(): Promise<NewsReport | null> {
  try {
    const report = JSON.parse(await readFile(newsPath, "utf8")) as NewsReport;
    if (!report || !Array.isArray(report.headlines) || !report.mood) return null;
    return report;
  } catch {
    return null;
  }
}

export async function writeNews(report: NewsReport) {
  await writeJson(newsPath, report);
}

export async function readAvwapSent(): Promise<AvwapSentFile | null> {
  try {
    const file = JSON.parse(await readFile(avwapSentPath, "utf8")) as AvwapSentFile;
    if (!file || typeof file.date !== "string" || !Array.isArray(file.symbols)) return null;
    return {
      date: file.date,
      symbols: file.symbols.filter((symbol) => typeof symbol === "string"),
    };
  } catch {
    return null;
  }
}

export async function writeAvwapSent(file: AvwapSentFile) {
  await writeJson(avwapSentPath, { date: file.date, symbols: file.symbols });
}

export async function writeHistory(file: HistoryFile) {
  await writeJson(path.join(historyDir, `${file.date}.json`), file);
  const names = (await readdir(historyDir)).filter((name) => name.endsWith(".json")).sort();
  const extra = names.slice(0, Math.max(0, names.length - 30));
  await Promise.all(extra.map((name) => unlink(path.join(historyDir, name)).catch(() => undefined)));
}

export async function readHistory(): Promise<HistoryFile[]> {
  try {
    const names = (await readdir(historyDir)).filter((name) => name.endsWith(".json"));
    const files = await Promise.all(
      names.map(async (name) => {
        try {
          return JSON.parse(await readFile(path.join(historyDir, name), "utf8")) as HistoryFile;
        } catch {
          return null;
        }
      }),
    );
    return files.filter((file): file is HistoryFile => !!file && Array.isArray(file.members));
  } catch {
    return [];
  }
}
