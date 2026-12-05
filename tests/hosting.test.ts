import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import config, { siteBasePath } from "../next.config";
import { exampleRun } from "../lib/example";
import { loadSettings } from "../lib/load-run";
import { themePageParams } from "../lib/static-site";

const root = process.cwd();

function read(rel: string): string {
  return readFileSync(path.join(root, rel), "utf8");
}

describe("static hosting", () => {
  it("exports the site under the GitHub Pages project path", () => {
    expect(siteBasePath).toBe("/us-themes-scanner-site");
    expect(config.output).toBe("export");
    expect(config.basePath).toBe("/us-themes-scanner-site");
    expect(config.assetPrefix).toBe("/us-themes-scanner-site");
    expect(config.trailingSlash).toBe(true);
  });

  it("reads switches in the browser, starting from the defaults", async () => {
    const settings = await loadSettings();
    expect(settings.scanGappers).toBe(true);
    expect(settings["feature.risk_news"]).toBe(true);
    expect(settings.historyChart).toBe(true);
  });

  it("builds one static page per theme in the saved scan", () => {
    const params = themePageParams();
    expect(params.length).toBeGreaterThan(0);
    const ids = new Set(params.map((item) => item.id));
    expect(ids.size).toBe(params.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
    const exampleIds = themePageParams(exampleRun()).map((item) => item.id);
    expect(exampleIds).toContain("ai-chips");
  });

  it("has no server routes and no Origin workflow copy", () => {
    expect(existsSync(path.join(root, "app/api/scan/route.ts"))).toBe(false);
    expect(existsSync(path.join(root, ".depot/workflows/morning-scan.yml"))).toBe(false);
    for (const file of ["app/page.tsx", "app/risk/page.tsx", "app/settings/page.tsx", "app/theme/[id]/page.tsx"]) {
      expect(read(file)).not.toContain("force-dynamic");
    }
    expect(read("components/scanner/settings-screen.tsx")).not.toContain("/api/scan");
    expect(read("components/scanner/risk-desk.tsx")).toContain('<Link href="/risk"');
    expect(read("components/scanner/risk-desk.tsx")).not.toContain('<a href="/risk"');
    expect(read("lib/load-run.ts")).not.toContain("cookies");
    expect(existsSync(path.join(root, "fonts/roboto-latin.woff2"))).toBe(true);
    expect(read("app/layout.tsx")).toContain("fonts/roboto-latin.woff2");
    expect(read("app/layout.tsx")).not.toContain("next/font/google");
  });

  it("schedules both Pacific clocks and publishes from each workflow", () => {
    const morning = read(".github/workflows/morning-scan.yml");
    const deploy = read(".github/workflows/deploy-site.yml");
    for (const cron of [
      '"20 12 * * 1-5"',
      '"20 13 * * 1-5"',
      '"20 21 * * 1-5"',
      '"50 13 * * 1-5"',
      '"50 14 * * 1-5"',
      '"20 18 * * 0"',
    ]) {
      expect(morning).toContain(cron);
    }
    expect(morning).not.toContain("5,20,35,50");
    expect(morning).toContain("\n          - scheduled\n");
    expect(morning).toContain("inputs.kind == 'scheduled'");
    expect(morning).toContain("python3 keeper.py ensure-keeper");
    expect(morning).toContain("actions: write");
    expect(read("config.json")).toContain('"keeper": true');
    expect(read("config.json")).toContain('"watchdog": true');
    expect(read("config.json")).toContain('"themeStrength": true');
    expect(read("config.json")).toContain('"avwapPullbacks": true');
    expect(read("config.json")).toContain('"ntfyTopic": ""');
    expect(read(".github/workflows/keeper.yml")).toContain("themes-scan-keeper");
    expect(read(".github/workflows/keeper.yml")).toContain("python3 -u keeper.py keeper");
    expect(read(".github/workflows/watchdog.yml")).toContain('"7,37 * * * *"');
    expect(read(".github/workflows/watchdog.yml")).toContain('"22,52 * * * *"');
    expect(read(".github/workflows/watchdog.yml")).toContain("python3 -u keeper.py watchdog");
    expect(morning).toContain("scripts/keepalive.ts");
    expect(morning).toContain("workflow_dispatch");
    expect(morning).toContain("scripts/scan.ts --scheduled");
    expect(morning).toContain("scripts/open-check.ts --scheduled");
    expect(morning).toContain("bash scripts/publish-site.sh");
    expect(morning).toContain("group: themes-scanner");
    expect(morning).toContain("cancel-in-progress: false");
    expect(deploy).toContain("workflow_dispatch");
    expect(deploy).toContain("branches: [main]");
    expect(deploy).toContain("npm run build");
    expect(deploy).toContain("bash scripts/publish-site.sh");
    expect(deploy).toContain("group: themes-scanner");
    expect(deploy).not.toContain("scripts/scan.ts");
    expect(deploy).not.toContain("scripts/open-check.ts");
    expect(read("scripts/publish-site.sh")).toContain("SITE_DEPLOY_TOKEN");
    expect(read("scripts/publish-site.sh")).toContain(".nojekyll");
    expect(read("scripts/publish-site.sh")).toContain("push --force");
    expect(read("scripts/publish-site.sh")).toContain("PatelNicknp/us-themes-scanner-site");
  });

  it("refuses to publish without a token, a build, or when source is in the export", () => {
    const script = path.join(root, "scripts/publish-site.sh");
    const env = { ...process.env };
    delete env.SITE_DEPLOY_TOKEN;
    const missingToken = spawnSync("bash", [script], { env, encoding: "utf8" });
    expect(missingToken.status).toBe(1);
    expect(missingToken.stderr).toContain("SITE_DEPLOY_TOKEN");

    const empty = mkdtempSync(path.join(tmpdir(), "themes-out-"));
    const missingBuild = spawnSync("bash", [script], {
      env: { ...process.env, SITE_DEPLOY_TOKEN: "test-token", OUT_DIR: empty },
      encoding: "utf8",
    });
    expect(missingBuild.status).toBe(1);
    expect(missingBuild.stderr).toContain("npm run build");

    const source = mkdtempSync(path.join(tmpdir(), "themes-out-"));
    writeFileSync(path.join(source, "index.html"), "<!doctype html>");
    writeFileSync(path.join(source, "package.json"), "{}");
    const refused = spawnSync("bash", [script], {
      env: { ...process.env, SITE_DEPLOY_TOKEN: "test-token", OUT_DIR: source },
      encoding: "utf8",
    });
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("Refusing to publish");

    const ready = mkdtempSync(path.join(tmpdir(), "themes-out-"));
    writeFileSync(path.join(ready, "index.html"), "<!doctype html>");
    mkdirSync(path.join(ready, "risk"));
    const dry = spawnSync("bash", [script], {
      env: { ...process.env, SITE_DEPLOY_TOKEN: "test-token", OUT_DIR: ready, DRY_RUN: "1" },
      encoding: "utf8",
    });
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain("us-themes-scanner-site");
    expect(existsSync(path.join(ready, ".nojekyll"))).toBe(true);
    rmSync(empty, { recursive: true, force: true });
    rmSync(source, { recursive: true, force: true });
    rmSync(ready, { recursive: true, force: true });
  });
});
