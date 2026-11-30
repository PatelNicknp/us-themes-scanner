import { runOpenCheck } from "../lib/run-open-check";

const scheduled = process.argv.includes("--scheduled");

runOpenCheck({ scheduled })
  .then((result) => {
    console.log(result.summary);
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
