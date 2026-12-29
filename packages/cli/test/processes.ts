// Runs the CLI as a process and counts what a start costs (card GV59c): the
// files each process loads and the processes a call starts, counted by a
// module loaded before the program (./count-files.mjs). Counts, not times:
// they are the same on every machine, however busy.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { REPO } from "../bin/built.mjs";

export const SOURCE = join(REPO, "packages/cli/src/start.ts");
const COUNTER = pathToFileURL(fileURLToPath(new URL("./count-files.mjs", import.meta.url))).href;

export interface Ran {
  code: number | null;
  out: string;
  err: string;
}

export interface RunOptions {
  cwd: string;
  home: string;
  input?: string;
  env?: Record<string, string>;
}

/** The environment of a run: a home of its own, and nothing of this machine's Engram. */
export function envOf(o: RunOptions): NodeJS.ProcessEnv {
  const { ENGRAM_DB_URL: _d, ENGRAM_SERVER_URL: _s, ENGRAM_TOKEN: _t, ...env } = process.env;
  return {
    ...env,
    HOME: o.home,
    USERPROFILE: o.home,
    CODEX_HOME: join(o.home, ".codex"),
    CLAUDE_PROJECT_DIR: o.cwd,
    ENGRAM_OFFLINE: "1",
    ...o.env,
  };
}

/** `node <entry> <args>`, to its end. */
export function runCli(entry: string, args: readonly string[], o: RunOptions): Promise<Ran> {
  const child = spawn(process.execPath, [entry, ...args], {
    cwd: o.cwd,
    env: envOf(o),
    windowsHide: true,
  });
  let out = "";
  let err = "";
  child.stdout.setEncoding("utf8").on("data", (d: string) => {
    out += d;
  });
  child.stderr.setEncoding("utf8").on("data", (d: string) => {
    err += d;
  });
  child.stdin.on("error", () => undefined);
  child.stdin.end(o.input ?? "");
  return new Promise((done) => child.on("close", (code) => done({ code, out, err })));
}

export interface Loaded {
  /** The process's words after its entry. */
  argv: string[];
  /** The files it loaded, by path from the checkout. */
  files: string[];
}

/**
 * The same, with what each process it started loaded; `counted` is a file of
 * the test's own. A process writes its line as it ends, and one may be left to
 * end by itself (a hook's, once it has said its record is made): `least` lines
 * are waited for.
 */
export async function countCli(
  entry: string,
  args: readonly string[],
  o: RunOptions,
  counted: string,
  least = 1,
): Promise<Ran & { processes: Loaded[] }> {
  rmSync(counted, { force: true });
  const ran = await runCli(entry, args, {
    ...o,
    env: { ...o.env, NODE_OPTIONS: `--import ${COUNTER}`, ENGRAM_TEST_COUNT: counted },
  });
  const read = () =>
    existsSync(counted) ? readFileSync(counted, "utf8").split("\n").filter(Boolean) : [];
  for (let i = 0; i < 200 && read().length < least; i++)
    await new Promise((later) => setTimeout(later, 50));
  const lines = read();
  const root = pathToFileURL(REPO).href;
  return {
    ...ran,
    processes: lines.map((l) => {
      const p = JSON.parse(l) as Loaded;
      return { argv: p.argv, files: p.files.map((f) => decodeURI(f.replace(`${root}/`, ""))) };
    }),
  };
}
