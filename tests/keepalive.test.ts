import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { pacificDateKey } from "../lib/schedule";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function sandbox(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "keepalive-"));
  mkdirSync(path.join(dir, "scripts"));
  mkdirSync(path.join(dir, "data"));
  symlinkSync(path.join(repo, "scripts", "keepalive.ts"), path.join(dir, "scripts", "keepalive.ts"));
  symlinkSync(path.join(repo, "node_modules"), path.join(dir, "node_modules"));
  symlinkSync(path.join(repo, "package.json"), path.join(dir, "package.json"));
  return dir;
}

function runKeepalive(dir: string): string {
  return execFileSync("npx", ["tsx", "scripts/keepalive.ts"], {
    cwd: dir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 60_000,
  });
}

describe("keepalive under tsx", () => {
  it("runs npx tsx scripts/keepalive.ts and records the Pacific day once", () => {
    const dir = sandbox();
    const file = path.join(dir, "data", "schedule-keepalive.json");
    try {
      writeFileSync(file, "{not json\n");
      const today = pacificDateKey(new Date());
      const first = runKeepalive(dir);
      expect(first).toContain(`Schedule keepalive set for ${today}.`);

      const saved = JSON.parse(readFileSync(file, "utf8")) as { day?: string; at?: string };
      expect(saved.day).toBe(today);
      expect(saved.at).toEqual(expect.any(String));
      expect(Number.isNaN(Date.parse(saved.at ?? ""))).toBe(false);
      const written = readFileSync(file);

      const second = runKeepalive(dir);
      expect(second).toContain(`Schedule keepalive is already set for ${today}.`);
      expect(readFileSync(file)).toEqual(written);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
