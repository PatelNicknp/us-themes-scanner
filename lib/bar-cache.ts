import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import type { Bar } from "./types";
import { dataDir } from "./storage";

const cacheDir = path.join(dataDir, "cache");
const MAX_AGE_MS = 16 * 60 * 60 * 1000;

interface Cached {
  fetchedAt: string;
  bars: Bar[];
}

export async function readCachedBars(symbol: string): Promise<Bar[] | null> {
  try {
    const cached = JSON.parse(await readFile(path.join(cacheDir, `${symbol}.json`), "utf8")) as Cached;
    if (!cached?.fetchedAt || !Array.isArray(cached.bars) || cached.bars.length < 60) return null;
    if (Date.now() - Date.parse(cached.fetchedAt) > MAX_AGE_MS) return null;
    return cached.bars;
  } catch {
    return null;
  }
}

export async function writeCachedBars(symbol: string, bars: Bar[]) {
  await mkdir(cacheDir, { recursive: true });
  const payload: Cached = { fetchedAt: new Date().toISOString(), bars };
  await writeFile(path.join(cacheDir, `${symbol}.json`), JSON.stringify(payload));
}
