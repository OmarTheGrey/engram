// Card GV59t: a test run leaves nothing in the machine's temporary folder, and a
// test file that leaves anything fails (scripts/test/temp.ts, each-run.global.ts,
// each-file.setup.ts); and a file that shares its worker with others starts as
// in a worker of its own (fresh.ts). Shown on real vitest runs of the fixture
// project in fixtures/ci/temp-guard/, each in a temporary folder of its own.
import { execFile, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { deadRuns, RUNS } from "./each-run.global.ts";
import { noAutoMaintenance, realGitFirst } from "./git-path.ts";
import { ownTemp } from "./own-temp.ts";
import { RUN_FOLDER_VAR, removeFolder, TMP_VARS, tempFolder } from "./temp.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const project = join(root, "fixtures", "ci", "temp-guard");

/** Runs the fixture project's named files with `temp` as the machine's temporary folder. */
function run(temp: string, files: string[], env: Record<string, string> = {}) {
  const outer: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0", ...env };
  for (const k of TMP_VARS) outer[k] = temp;
  delete outer[RUN_FOLDER_VAR];
  // The run's own number of workers, whatever this one was given.
  delete outer.VITEST_MAX_WORKERS;
  return new Promise<{ code: number; output: string }>((done) => {
    execFile(
      process.execPath,
      [
        join(root, "node_modules", "vitest", "vitest.mjs"),
        "run",
        "--config",
        join(project, "vitest.config.ts"),
        ...files,
      ],
      { cwd: project, env: outer },
      (error, stdout, stderr) =>
        done({
          code: error ? Number((error as { code?: unknown }).code ?? 1) : 0,
          output: `${stdout}${stderr}`,
        }),
    );
  });
}

/** What a run left: the folder runs keep theirs in, empty, and what Node keeps for itself. */
const left = (temp: string) =>
  readdirSync(temp, { recursive: true })
    .map(String)
    .filter((n) => n !== RUNS && !n.startsWith("node-compile-cache"));

describe("a test run's temporary folders", () => {
  test("are gone when it ends, a database left open and a failed test included", async () => {
    const temp = tempFolder("guard-");
    const passed = await run(temp, ["removes.fixture.ts"]);
    expect(passed.code, passed.output).toBe(0);
    expect(left(temp)).toEqual([]);
    const failed = await run(temp, ["removes.fixture.ts"], { TEMP_GUARD_FAILS: "1" });
    expect(failed.code).toBe(1);
    expect(failed.output).toContain("planted failure");
    expect(failed.output).not.toContain("in the temporary folder");
    expect(left(temp)).toEqual([]);
  }, 120_000);

  test("left by hand or by a process a test starts fail the file by name, and are removed all the same", async () => {
    const temp = tempFolder("guard-");
    const { code, output } = await run(temp, ["leaves.fixture.ts"]);
    expect(code, output).toBe(1);
    expect(output).toMatch(/Tests\s+2 passed/);
    expect(output).toMatch(
      /left 2 in the temporary folder: left-by-a-child-\w+, left-by-hand-\w+;/,
    );
    expect(left(temp)).toEqual([]);
  }, 120_000);

  test("of a run that was killed are removed by the next, and nothing else is", async () => {
    const temp = tempFolder("guard-");
    const runs = join(temp, RUNS);
    // No process has this id: Windows gives multiples of four, and Linux's largest is lower.
    const dead = "4194307";
    mkdirSync(join(runs, `${dead}-AbC123`, "f-1"), { recursive: true });
    const kept = [`${process.pid}-AbC123`, `${dead}-AbC12`, `x${dead}-AbC123`, "notes"];
    for (const name of kept) mkdirSync(join(runs, name));
    writeFileSync(join(runs, `${dead}-aFile1`), "");
    const target = join(temp, "elsewhere");
    mkdirSync(target);
    symlinkSync(target, join(runs, `${dead}-link01`), "junction");
    expect(deadRuns(runs)).toEqual([`${dead}-AbC123`]);
    const { code, output } = await run(temp, ["state-2.fixture.ts"]);
    expect(code, output).toBe(0);
    expect(readdirSync(runs).sort()).toEqual([...kept, `${dead}-aFile1`, `${dead}-link01`].sort());
    expect(existsSync(target)).toBe(true);
  }, 120_000);
});

describe("a worker's next file", () => {
  test("meets nothing of the one before: a helper's state, the environment, the folder, a replaced module", async () => {
    const temp = tempFolder("guard-");
    // The second file also fails when it is not second in one worker.
    const files = ["state-1.fixture.ts", "state-2.fixture.ts"];
    const { code, output } = await run(temp, files, { TEMP_GUARD_TWO: "1" });
    expect(code, output).toBe(0);
    expect(output).toMatch(/Test Files\s+2 passed/);
  }, 120_000);
});

describe("the helpers", () => {
  test("ownTemp is the temporary folder until the test ends, and is empty", () => {
    const shared = tmpdir();
    const temp = ownTemp();
    expect(tmpdir()).toBe(temp);
    expect(temp).not.toBe(shared);
    expect(readdirSync(temp)).toEqual([]);
  });

  test("and the folder is the file's again after it", () => {
    expect(tmpdir()).toMatch(/[\\/]f-\w{6}$/);
  });

  test("removeFolder removes a folder whose database was never closed once nothing refers to it", async () => {
    const dir = tempFolder();
    (() => new DatabaseSync(join(dir, "left.db")).exec("CREATE TABLE t (x)"))();
    await removeFolder(dir, 2_000);
    expect(existsSync(dir)).toBe(false);
  });

  test("git starts no maintenance in a run, and keeps the settings its environment had", () => {
    const said = spawnSync("git", ["config", "--get", "maintenance.auto"], { encoding: "utf8" });
    expect(said.stdout.trim()).toBe("false");
    expect(noAutoMaintenance({ GIT_CONFIG_COUNT: "2" })).toEqual({
      GIT_CONFIG_COUNT: "3",
      GIT_CONFIG_KEY_2: "maintenance.auto",
      GIT_CONFIG_VALUE_2: "false",
    });
  });

  test("the run's path names git itself before its wrapper, on Windows alone", () => {
    const cmd = join("C:", "Git", "cmd");
    const real = join("C:", "Git", "mingw64", "bin");
    const path = [join("C:", "tools"), cmd, join("C:", "other", "cmd")].join(delimiter);
    const there = (file: string) => file.startsWith(cmd) || file.startsWith(real);
    expect(realGitFirst(path, "win32", there).split(delimiter)).toEqual([
      join("C:", "tools"),
      real,
      cmd,
      join("C:", "other", "cmd"),
    ]);
    expect(realGitFirst(path, "win32", (f) => f.startsWith(cmd))).toBe(path);
    expect(realGitFirst(path, "linux", there)).toBe(path);
  });
});
