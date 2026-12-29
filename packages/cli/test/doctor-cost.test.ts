// What engram doctor asks of git (card GV59c's review): its Letta probe is a
// process a call, and most must follow one another, so their number is most of
// the time doctor takes.
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, expect, it } from "vitest";
import { runCli, SOURCE } from "./processes.ts";

const dir = mkdtempSync(join(tmpdir(), "engram-doctor-cost-"));
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

it("starts git eight times, and every probe still proves what it did, its line in its place", async () => {
  const counted = join(dir, "spawns.jsonl");
  const counter = pathToFileURL(fileURLToPath(new URL("./count-spawns.mjs", import.meta.url))).href;
  mkdirSync(join(dir, "home"));
  const r = await runCli(SOURCE, ["doctor"], {
    cwd: dir,
    home: join(dir, "home"),
    env: { NODE_OPTIONS: `--import ${counter}`, ENGRAM_TEST_COUNT: counted },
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
  // Each stands on the one before it, but for the first three.
  expect(git.slice(3)).toEqual(["add", "commit", "log", "cat-file", "commit"]);
  const names = r.out.split("\n").map((l) => l.slice(5, 21).trim());
  const at = names.indexOf("adapter files");
  expect(names.slice(at, at + 4)).toEqual([
    "adapter files",
    "adapter mem0",
    "adapter letta",
    "adapter mcp-mem",
  ]);
  expect(r.out).toMatch(
    /^ok {3}adapter letta {3}git version .*; a MemFS repository in a temporary folder: a write and a read round-trip through the plane, one commit, and a delete, offline$/m,
  );
  expect(r.out).toMatch(/^ok {3}adapter mem0 /m);
}, 60_000);
