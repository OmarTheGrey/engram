// A globalSetup of every test project (vitest.shared.ts, card GV59t), run once
// for a run however many projects it has.
//
// The run's temporary folder is <tmp>/engram-tests/<pid>-<six characters>. Every
// test file's folder is made in it (temp.ts) and it is removed when the run
// ends. A run that is killed removes nothing, so each run first removes the
// folders of runs whose process is gone: real folders of exactly that name, in
// <tmp>/engram-tests alone.
//
// On Windows the run's path names git itself before its wrapper, and no commit
// starts git's maintenance (git-path.ts).
import { lstatSync, mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { noAutoMaintenance, realGitFirst } from "./git-path.ts";
import { RUN_FOLDER_VAR, removeFolder, TMP_VARS } from "./temp.ts";

export const RUNS = "engram-tests";
const RUN_NAME = /^(\d+)-[A-Za-z0-9]{6}$/;

/** True while a process of this id is there. */
export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as { code?: string }).code === "EPERM";
  }
}

/** The folders under `runs` whose run is gone: named as a run's, no link, and no process of that id. */
export function deadRuns(runs: string, alive: (pid: number) => boolean = isAlive): string[] {
  return readdirSync(runs).filter((name) => {
    const pid = RUN_NAME.exec(name)?.[1];
    if (pid === undefined || alive(Number(pid))) return false;
    return lstatSync(join(runs, name), { throwIfNoEntry: false })?.isDirectory() === true;
  });
}

// One of each for all the projects of a run, each of which calls this setup: on
// globalThis, since each loads a module of its own.
interface Run {
  users: number;
  folder: string;
  /** Puts the variables back as they were. */
  restore(): void;
}
const KEY = Symbol.for("engram.test.run");
const holder = globalThis as { [KEY]?: Run | undefined };

async function begin(): Promise<Run> {
  const runs = join(tmpdir(), RUNS);
  mkdirSync(runs, { recursive: true });
  for (const name of deadRuns(runs)) {
    // One that something still holds is left for the next run.
    await removeFolder(join(runs, name), 0).catch(() => {});
  }
  const git = noAutoMaintenance(process.env);
  const names = [...TMP_VARS, RUN_FOLDER_VAR, "PATH", ...Object.keys(git)];
  const saved = names.map((k) => [k, process.env[k]] as const);
  const folder = mkdtempSync(join(runs, `${process.pid}-`));
  for (const k of [...TMP_VARS, RUN_FOLDER_VAR]) process.env[k] = folder;
  Object.assign(process.env, git);
  if (process.env.PATH !== undefined) process.env.PATH = realGitFirst(process.env.PATH);
  return {
    users: 0,
    folder,
    restore() {
      for (const [k, v] of saved) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    },
  };
}

export default async function setup(): Promise<() => Promise<void>> {
  holder[KEY] ??= await begin();
  const run = holder[KEY];
  run.users++;
  return async () => {
    if (--run.users > 0) return;
    holder[KEY] = undefined;
    run.restore();
    // What is still held then, by a process that outlived its test, goes with the
    // next run, as a killed run's folder does. Every test file's own is gone.
    await removeFolder(run.folder).catch((e: Error) =>
      console.warn(`[temp] ${run.folder} is left to the next run: ${e.message}`),
    );
  };
}
