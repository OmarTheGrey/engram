// What card B3's test files share: a temporary folder of each one's own, so
// that none counts another's Letta stores. Importing this makes it.
import { mkdtempSync, readdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";
import { LETTA_STORE_PREFIX } from "../src/stores.ts";

/** The temporary folder every test process shares, as this process found it. */
export const SHARED_TMP = tmpdir();

// The test file's own temporary folder. Node's tmpdir() reads TMPDIR on POSIX and
// TEMP or TMP on Windows on every call, so every Letta store the runner opens
// from there (stores.ts) lands in it, and the leftover checks below see this
// file's stores only, whatever other test processes open meanwhile. The
// variables are restored, and the folder removed, after the file.
const OWN_TMP = mkdtempSync(join(SHARED_TMP, "engram-b3-test-"));
const TMP_VARS = ["TMPDIR", "TEMP", "TMP"] as const;
const savedTmp = Object.fromEntries(TMP_VARS.map((k) => [k, process.env[k]]));
for (const k of TMP_VARS) process.env[k] = OWN_TMP;
afterAll(async () => {
  for (const k of TMP_VARS) {
    const v = savedTmp[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await rm(OWN_TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
});

/** The runner's Letta repositories now in the temporary folder. */
export const lettaFolders = () =>
  readdirSync(tmpdir()).filter((f) => f.startsWith(LETTA_STORE_PREFIX));
