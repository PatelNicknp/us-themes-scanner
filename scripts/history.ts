import { readLatest } from "../lib/storage";
import { refreshHistory } from "../lib/history/run";

async function main() {
  const run = await readLatest();
  const report = await refreshHistory(run && !run.example ? run : null, new Date());
  const bears = report.moves.filter((move) => move.kind === "bear");
  const crashes = report.moves.filter((move) => move.kind === "crash");
  console.log(`Saved data/market-history.json. ${report.coverage.length} datasets, ${report.events.length} named events, ${bears.length} bears, ${crashes.length} crash days.`);
  for (const row of report.coverage) console.log(`- ${row.name}: ${row.start} to ${row.end} (${row.frequency})`);
  console.log("--- playbook");
  for (const row of report.playbook) {
    const median = row.median == null ? "n/a" : `${(row.median * 100).toFixed(1)}%`;
    console.log(`- ${row.label}: n=${row.n}, median ${median}, held up ${row.heldUp ?? "n/a"}`);
  }
  if (report.today) console.log(report.today.sentence);
  if (report.gaps.length) console.log(report.gaps.join("\n"));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
