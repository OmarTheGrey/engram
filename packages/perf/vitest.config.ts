import { defineProject } from "vitest/config";
import { timeouts } from "../../vitest.shared.ts";

// Core's globalSetup starts one embedded Postgres for this project too (no Docker),
// so the world is prepared on it as well; ENGRAM_PG_URL and ENGRAM_PG=skip hold here.
export default defineProject({
  test: { ...timeouts, globalSetup: ["../core/test/db/global-setup.ts"] },
});
