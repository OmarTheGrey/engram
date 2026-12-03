// Run by durable.test.ts in a child process (card RN2): records every module
// specifier the process resolves, runs RN1's config through runConfig with
// ENGRAM_RUNNER as the parent set it, and prints whether Pi Durable was
// loaded. Not a test file itself.
import { registerHooks } from "node:module";

const resolved: string[] = [];
registerHooks({
  resolve(specifier, context, next) {
    resolved.push(specifier);
    return next(specifier, context);
  },
});

const [config, out] = process.argv.slice(2) as [string, string];
const { readRunnerConfig } = await import("../src/config.ts");
const { RunJournal, runFingerprint } = await import("../src/journal.ts");
const { EVENTS_FILE, runConfig } = await import("../src/run.ts");
const loaded = readRunnerConfig(config);
const journal = RunJournal.open(out, {
  identity: { config: loaded.name, fingerprint: runFingerprint(loaded) },
  resume: false,
  sidecar: EVENTS_FILE,
});
try {
  const result = await runConfig(loaded, { offline: true, journal });
  console.log(
    JSON.stringify({
      sessions: result.sessions,
      durable: result.durable !== undefined,
      piDurable: resolved.filter((s) => s.includes("pi-durable")).length,
    }),
  );
} finally {
  journal.close();
}
