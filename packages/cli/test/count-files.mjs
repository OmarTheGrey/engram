// Loaded before the program by ./processes.ts: writes the files a process
// loaded, as it ends, a line a process.
import { appendFileSync } from "node:fs";
import { registerHooks } from "node:module";

const files = [];
registerHooks({
  load(url, context, next) {
    if (url.startsWith("file:")) files.push(url);
    return next(url, context);
  },
});
process.on("exit", () => {
  const line = JSON.stringify({ argv: process.argv.slice(2), files });
  appendFileSync(process.env.ENGRAM_TEST_COUNT, `${line}\n`);
});
