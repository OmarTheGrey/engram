// What engram doctor asks of git (card GV59c's review): its Letta probe is a
// process a call, and most must follow one another, so their number is most of
// the time doctor takes.
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, expect, it } from "vitest";
import { tempFolder } from "../../../scripts/test/temp.ts";
import { runCli, SOURCE } from "./processes.ts";

const dir = tempFolder("engram-doctor-cost-");
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

it("starts git eight times and git nothing of its own, and every probe still proves what it did", async () => {
  const counted = join(dir, "spawns.jsonl");
  const counter = pathToFileURL(fileURLToPath(new URL("./count-spawns.mjs", import.meta.url))).href;
  // Git writes here each command it runs, those it starts itself among them.
  const trace = join(dir, "git.txt").replaceAll("\\", "/");
  mkdirSync(join(dir, "home"));
  const r = await runCli(SOURCE, ["doctor"], {
    cwd: dir,
    home: join(dir, "home"),
    env: { NODE_OPTIONS: `--import ${counter}`, ENGRAM_TEST_COUNT: counted, GIT_TRACE: trace },
  });
  const git = readFileSync(counted, "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as string[])
    .filter(([command]) => command === "git")
    .map((words) =>
      words.slice(1).find((w) => w === "--version" || (!w.startsWith("-") && !w.includes("="))),
    );
  expect(git.toSorted()).toEqual(
    ["--version", "config", "init", "add", "commit", "log", "cat-file", "commit"].toSorted(),
  );
  // The first three stand on nothing, the write on them, and the three after
  // it on the write alone: the version's reader and the delete wait for no listing.
  expect(git.slice(3, 5)).toEqual(["add", "commit"]);
  expect(git.slice(5).toSorted()).toEqual(["cat-file", "commit", "log"]);
  // A commit has git start `git maintenance` after it, but not in this repository.
  const ran = readFileSync(trace, "utf8").match(
    /git\.c:\d+\s+trace: built-in: git (?:-c \S+ )*\S+/g,
  );
  expect(ran?.map((l) => l.split(" ").at(-1)).filter((c) => c === "maintenance")).toEqual([]);
  expect(ran).toHaveLength(8);
  const names = r.out.split("\n").map((l) => l.slice(5, 21).trim());
  for (const name of ["adapter files", "adapter mem0", "adapter letta", "adapter mcp-mem"])
    expect(names.filter((n) => n === name)).toHaveLength(1);
  expect(r.out).toMatch(
    /^ok {3}adapter letta {3}git version .*; a MemFS repository in a temporary folder: a write and a read round-trip through the plane, one commit, and a delete, offline$/m,
  );
  expect(r.out).toMatch(/^ok {3}adapter mem0 /m);
}, 60_000);
