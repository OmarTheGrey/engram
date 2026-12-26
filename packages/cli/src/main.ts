#!/usr/bin/env node
// The `engram` binary. Node 24 runs this file directly (type stripping).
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

const { watched, watchHook } = await import("./hook-guard.ts");
const harness = watched(process.argv.slice(2));
if (harness !== undefined) {
  // Before anything of Engram is loaded: the time a hook has includes that (card GV65's review).
  const code = await watchHook(harness, {
    args: process.argv.slice(2),
    self: [...process.execArgv, process.argv[1] as string],
    stdin: process.stdin,
    stdout: process.stdout,
    stderr: process.stderr,
    cwd: process.cwd(),
    env: process.env,
  });
  process.exit(code);
}

const { existsSync } = await import("node:fs");
const { homedir } = await import("node:os");
const { join } = await import("node:path");
const { fileURLToPath } = await import("node:url");
const { run } = await import("./run.ts");
const { uuidv7 } = await import("./uuid.ts");

// The checkout this file runs from, for doctor's pin checks: packages/cli/src is three levels down.
const repo = fileURLToPath(new URL("../../..", import.meta.url));

// Stop a long-running command (serve, mcp) on Ctrl-C or a termination signal.
const stopping = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stopping.abort());

/** Runs this CLI again on its own: its stdout, or undefined when it has not ended after `ms`, left running. */
const apart = async (args: string[], input: string, cwd: string, ms: number) => {
  const { spawn } = await import("node:child_process");
  const child = spawn(
    process.execPath,
    [...process.execArgv, fileURLToPath(import.meta.url), ...args],
    {
      cwd,
      detached: true,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    },
  );
  return new Promise<string | undefined>((done) => {
    let out = "";
    const end = (said: string | undefined) => {
      clearTimeout(timer);
      child.stdout.destroy();
      child.unref();
      done(said);
    };
    const timer = setTimeout(() => end(undefined), ms);
    child.stdout.setEncoding("utf8").on("data", (d: string) => {
      out += d;
    });
    child.on("error", () => end(""));
    child.on("close", () => end(out));
    child.stdin.on("error", () => undefined);
    child.stdin.end(input);
  });
};

process.exitCode = await run(process.argv.slice(2), {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
  cwd: process.cwd(),
  home: homedir(),
  now: () => new Date().toISOString(),
  newId: () => uuidv7(),
  env: process.env,
  nodeVersion: process.versions.node,
  repo: existsSync(join(repo, "pnpm-workspace.yaml")) ? repo : undefined,
  stop: stopping.signal,
  stdin: process.stdin,
  stdout: process.stdout,
  apart,
});
