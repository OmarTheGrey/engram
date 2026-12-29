// A checkout of the CLI's own for the tests that damage one (card GV59c's
// review): every file the built form is made from, copied with its time, the
// launcher, and the workspace's packages found by name. What the source needs
// from npm is not there, so a block is not recorded when it runs; it is a
// block all the same.
import { cpSync, existsSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { REPO } from "../bin/built.mjs";
import { type Made, placeCli } from "../scripts/bundle.ts";
import { type Ran, runCli } from "./processes.ts";

export interface Farm {
  root: string;
  cli: string;
  dist: string;
  /** Puts the file at `path` (from the checkout) back as it was copied. */
  restore(path: string): void;
  /** Asks the hook about a read of the store, and about a harmless call. */
  blocked(entry?: string, env?: Record<string, string>): Promise<Ran>;
  harmless(entry?: string, env?: Record<string, string>): Promise<Ran>;
}

const EXTRA = [
  "packages/cli/bin/engram.mjs",
  "packages/cli/bin/built.mjs",
  "packages/cli/src/main.ts",
];

export function farm(root: string, made: Made): Farm {
  const cli = join(root, "packages", "cli");
  const dist = join(cli, "dist");
  const restore = (path: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    cpSync(join(REPO, path), join(root, path), { preserveTimestamps: true });
  };
  const packages = new Set<string>();
  for (const [path] of made.built.inputs) {
    restore(path);
    const name = /^packages\/([^/]+)\//.exec(path)?.[1];
    if (name !== undefined) packages.add(name);
  }
  for (const path of EXTRA) restore(path);
  for (const p of packages)
    for (const name of ["core", "mcp", "server"]) {
      const at = join(root, "packages", p, "node_modules", "@engram");
      mkdirSync(at, { recursive: true });
      if (!existsSync(join(at, name)))
        symlinkSync(
          join(root, "packages", name),
          join(at, name),
          process.platform === "win32" ? "junction" : "dir",
        );
    }
  const home = join(root, "home");
  const cwd = join(home, "proj");
  const mem = join(root, "mem");
  for (const d of [cwd, mem]) mkdirSync(d, { recursive: true });
  writeFileSync(join(mem, "a.md"), "a memory");
  placeCli(dist, made);
  const ask =
    (command: string) =>
    (entry = "bin/engram.mjs", env: Record<string, string> = {}) =>
      runCli(
        join(cli, entry),
        ["hook", "claude-code", "--root", mem, "--db", join(root, "log", "e.db")],
        {
          cwd,
          home,
          env,
          input: JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd }),
        },
      );
  return {
    root,
    cli,
    dist,
    restore,
    blocked: ask(`cat ${mem.replaceAll("\\", "/")}/a.md`),
    harmless: ask("ls src"),
  };
}

/** The verdict of a hook's run as a harness reads it: a deny, or that the call goes on for whatever reason. */
export function verdict(r: Ran): string {
  if (r.code === 2) return "deny";
  if (r.code !== 0) return `exit ${r.code}, which lets the call go on: ${r.err.slice(0, 300)}`;
  if (r.out === "") return "goes on";
  try {
    return String(JSON.parse(r.out).hookSpecificOutput.permissionDecision);
  } catch {
    return `no answer a harness reads: ${r.out.slice(0, 300)}`;
  }
}

/** Runs `work` on each of `list`, one at a time on each of the farms. */
export async function shareOut<T>(
  farms: readonly Farm[],
  list: readonly T[],
  work: (farm: Farm, one: T) => Promise<void>,
): Promise<void> {
  const left = [...list];
  await Promise.all(
    farms.map(async (f) => {
      for (let one = left.shift(); one !== undefined; one = left.shift()) await work(f, one);
    }),
  );
}
