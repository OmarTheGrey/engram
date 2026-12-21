// The real module graph of the converter, as Node itself resolves it (card PC18's second fix
// pass; research/tests/test_freeze.py reads it). Each argument is a module, imported in turn
// with a resolve hook that records every file Node links. The script runs with `--help` as its
// only argument, so a command module prints its usage and writes nothing. The last line of
// stdout is a JSON array of every file path resolved, installed packages included; the test
// keeps those inside the repository.
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const entries = process.argv.slice(2);
const seen = new Set();
registerHooks({
  resolve(specifier, context, nextResolve) {
    const resolved = nextResolve(specifier, context);
    if (resolved.url.startsWith("file:")) seen.add(fileURLToPath(resolved.url));
    return resolved;
  },
});
process.argv = [process.argv[0], "import-graph", "--help"];
for (const entry of entries) {
  const url = pathToFileURL(resolve(entry)).href;
  seen.add(fileURLToPath(url));
  await import(url);
}
process.exitCode = 0;
console.log(JSON.stringify([...seen].sort()));
