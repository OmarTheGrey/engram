import { defineProject } from "vitest/config";
import { timeouts } from "../../vitest.shared.ts";

// Core's globalSetup starts one embedded Postgres for this project too (no
// Docker), so card GV31's noninterference property runs on Postgres as well
// as SQLite; it honours ENGRAM_PG_URL, ENGRAM_PG=skip and CI as in
// packages/core. Imported by relative path: a test helper, not core's surface.
export default defineProject({
  test: { ...timeouts, globalSetup: ["../core/test/db/global-setup.ts"] },
});
