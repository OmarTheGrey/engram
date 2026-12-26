// Whether the Postgres driver installed here is the patched one (card GV21;
// patches/postgres@3.4.9.patch, applied by pnpm install): without the patch
// every answer is the same and each statement with parameters costs one more
// exchange with the server, about twelve times as many for a warm guard, which
// nothing else would say. `engram doctor` asks for a log on Postgres.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

/** The patched condition, as the patch writes it. */
const PATCHED = "q.prepare && parameters.length && !q.prepared";

/** True or false by the driver's own source; undefined when it cannot be found or read (a bundled build). */
export function postgresDriverPatched(): boolean | undefined {
  try {
    // `require` finds the CommonJS build, <package>/cjs/src/index.js; the worker loads <package>/src.
    const cjs = createRequire(import.meta.url).resolve("postgres");
    const source = join(dirname(cjs), "..", "..", "src", "connection.js");
    return readFileSync(source, "utf8").includes(PATCHED);
  } catch {
    return undefined;
  }
}
