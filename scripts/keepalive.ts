import { readFile, writeFile } from "fs/promises";
import { pacificDateKey } from "../lib/schedule";

const file = "data/schedule-keepalive.json";
const today = pacificDateKey(new Date());

async function main() {
  let saved: string | null = null;
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as { day?: string };
    saved = typeof parsed.day === "string" ? parsed.day : null;
  } catch {
    saved = null;
  }

  if (saved === today) {
    console.log(`Schedule keepalive is already set for ${today}.`);
  } else {
    await writeFile(file, `${JSON.stringify({ day: today, at: new Date().toISOString() })}\n`);
    console.log(`Schedule keepalive set for ${today}.`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
