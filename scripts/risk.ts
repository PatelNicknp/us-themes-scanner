import { readLatest } from "../lib/storage";
import { refreshRisk } from "../lib/risk/run";
import { percentText } from "../lib/risk/words";

async function main() {
  const run = await readLatest();
  if (!run || run.example) {
    console.error("Run a real morning scan before the risk check.");
    process.exit(1);
  }
  const report = await refreshRisk(run, new Date());
  console.log(`Saved data/risk.json for ${report.asOf}. Weather: ${report.weather.label}.`);
  console.log(report.weather.reasons.join(" "));
  for (const row of report.betas.filter((item) => item.kind === "index")) {
    const loss = report.loss.find((item) => item.id === row.id);
    console.log(
      `${row.name}: market beta ${row.betas.market ?? "n/a"}, 1-day 95% loss ${loss ? percentText(loss.hist.d1_95 ?? 0) : "n/a"} (${row.months} months).`,
    );
  }
  if (report.warnings.length) console.log(report.warnings.join("\n"));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
