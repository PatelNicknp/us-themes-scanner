import { refreshNews } from "../lib/news/run";

async function main() {
  const report = await refreshNews(new Date());
  console.log(`Saved data/news.json. Mood: ${report.mood.label}. Headlines: ${report.headlines.length}.`);
  console.log(report.mood.sentence);
  for (const source of report.sources) console.log(`- ${source.name}: ${source.ok ? "ok" : "failed"} ${source.count}. ${source.note}`);
  for (const item of report.headlines.slice(0, 8)) {
    console.log(`* [${item.category}] ${item.title}`);
    console.log(`  ${item.effect.guide}`);
  }
  if (report.gaps.length) console.log(report.gaps.join("\n"));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
