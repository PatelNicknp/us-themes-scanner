import { runMorningScan } from "../lib/scan";

const scheduled = process.argv.includes("--scheduled");

runMorningScan({ scheduled })
  .then((result) => {
    console.log(result.summary);
    if (result.run) {
      const themes = new Map<string, number>();
      for (const stock of result.run.stocks) {
        themes.set(stock.theme, (themes.get(stock.theme) ?? 0) + 1);
      }
      const top = [...themes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
      if (top.length) {
        console.log(top.map(([name, count]) => `${name} (${count})`).join(", "));
      }
      console.log(result.run.gapNote);
    }
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
