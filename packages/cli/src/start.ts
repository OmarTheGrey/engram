// The `engram` program, from its first line: what ../bin/engram.mjs runs, as
// it is here (Node 24 strips the types) or as it was built from here
// (../scripts/bundle.ts).
// Sets process.exitCode rather than calling process.exit, so output is
// flushed before the process ends.
//
// The event log is on node:sqlite, which warns that it is experimental on
// every start; that one warning is dropped so stderr carries only the CLI's
// own messages. Every other warning passes through. The command table is
// imported after the filter is in place, since loading core loads node:sqlite.
const emitWarning = process.emitWarning.bind(process);
process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
  const text = typeof warning === "string" ? warning : warning.message;
  const type = typeof rest[0] === "string" ? rest[0] : (warning as Error).name;
  if (type === "ExperimentalWarning" && text.includes("SQLite")) return;
  (emitWarning as (...a: unknown[]) => void)(warning, ...rest);
}) as typeof process.emitWarning;

/** Tells ../bin/engram.mjs that the program has begun, and that a hook has its answer: until then silence is a failure. */
const say = (ran: "started" | "answered") => {
  (globalThis as unknown as Record<symbol, string>)[Symbol.for("engram.ran")] = ran;
};

const { homedir } = await import("node:os");
const { watched, watchHook } = await import("./hook-guard.ts");
const harness = watched(process.argv.slice(2));
if (harness !== undefined) {
  // Before the rest of Engram is loaded: the time a hook has includes that (card GV65's review).
  // A check that cannot be loaded finds nothing harmless: the full hook, watched, then answers.
  const short = await import("./hook-short.ts").catch(() => undefined);
  const w = {
    args: process.argv.slice(2),
    self: [...process.execArgv, process.argv[1] as string],
    stdin: process.stdin,
    stdout: process.stdout,
    stderr: process.stderr,
    cwd: process.cwd(),
    env: process.env,
    answers: () => say("answered"),
  };
  say("started");
  const code = await (short?.runHook === undefined
    ? watchHook(harness, w)
    : short.runHook(harness, w, homedir()));
  say("answered");
  process.exit(code);
}

const { existsSync } = await import("node:fs");
const { join } = await import("node:path");
const { fileURLToPath } = await import("node:url");
const { builtForm } = await import("../bin/built.mjs");
// The process a hook starts to decide a call needs none of the other
// commands' names and flags; what it is not given rightly is run's to say.
const args = process.argv.slice(2);
const deciding =
  args[0] === "hook" &&
  (args[1] === "decide" || args[1] === "late") &&
  !args.includes("--help") &&
  !args.includes("-h");
const { run } = deciding ? await import("./hook-run.ts") : await import("./run.ts");
const { uuidv7 } = await import("./uuid.ts");

// The checkout this file runs from, for doctor's pin checks: packages/cli/src is three levels down.
const repo = fileURLToPath(new URL("../../..", import.meta.url));

// Stop a long-running command (serve, mcp) on Ctrl-C or a termination signal.
const stopping = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stopping.abort());

say("started");
process.exitCode = await run(args, {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
  cwd: process.cwd(),
  home: homedir(),
  now: () => new Date().toISOString(),
  newId: () => uuidv7(),
  env: process.env,
  nodeVersion: process.versions.node,
  repo: existsSync(join(repo, "pnpm-workspace.yaml")) ? repo : undefined,
  // Doctor reads every built file, which a start does not.
  built: () => builtForm("all", undefined, true),
  stop: stopping.signal,
  stdin: process.stdin,
  stdout: process.stdout,
});
