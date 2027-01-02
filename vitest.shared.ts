import { fileURLToPath } from "node:url";

// Settings every test project shares; each project's config spreads this
// object into its `test` block.
//
// Timeouts. Vitest's 5 s default fails tests that start a process, open
// SQLite or load a package for the first time when the machine is busy (a
// worker alone took about 6.5 s to start on 2026-10-29), so a timeout there
// says nothing about the code. A test that hangs still fails.
//
// Setup files. The offline guard (card E0.7, scripts/test/offline-guard.ts):
// under ENGRAM_OFFLINE=1, which CI sets, any fetch, socket or DNS call from a
// test to a host other than the loopback fails at once with a clear message.
// The path is absolute, so it resolves from every project's root.
//
// Temporary folders (card GV59t, scripts/test/temp.ts). globalSetup gives a run
// one folder and each-file.setup.ts each test file a folder in it, named in TMPDIR,
// TEMP and TMP, removed when the file ends; a file that leaves anything there
// fails. A project with a globalSetup of its own lists `globalSetup` first.
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export const globalSetup = [here("./scripts/test/each-run.global.ts")];

// Isolation (card GV59t, scripts/test/fresh.ts). A worker runs many files and
// keeps the source it has loaded; each-file.setup.ts gives every file fresh
// test helpers, a fresh environment and, where it replaces a module, every
// module fresh. A file that cannot share a worker says so by being run alone.
export const timeouts = {
  isolate: false,
  testTimeout: 30_000,
  hookTimeout: 60_000,
  setupFiles: [
    here("./scripts/test/offline-guard.setup.ts"),
    here("./scripts/test/each-file.setup.ts"),
  ],
  globalSetup,
};
