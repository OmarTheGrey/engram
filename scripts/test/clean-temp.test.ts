// Acceptance for card TMPLEAK's `make clean-temp`, on a fake temporary root:
// it deletes only folders named with the four prefixes of card X23's finding,
// or LongMemEval's engram-b5-, that hold nothing but pi's empty stores (and, in
// the harness's engram-s05-* folders, the attack test's marker files by exact
// name), keeps a folder modified within the last hour (a session may be using
// it), and refuses, lists and keeps any that hold anything else. It is never
// run against the real temporary folder here.
import { spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { type CleanReport, cleanTemp, exitCode, MIN_AGE_MS, PREFIXES } from "../clean-temp.ts";

const NOW = Date.parse("2026-12-01T12:00:00.000Z");
// A month before NOW, so the command (which reads the real clock) sees it as old too.
const OLD = new Date(NOW - 30 * 24 * MIN_AGE_MS);
const RECENT = new Date(NOW - MIN_AGE_MS / 2);

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "clean-temp-test-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
});

/** Makes `name` under the fake root with `files` (path to content; a trailing slash is a folder), all modified at `at`. */
function folder(name: string, files: Record<string, string> = {}, at = OLD): string {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  for (const [rel, content] of Object.entries(files)) {
    const path = join(dir, rel);
    if (rel.endsWith("/")) mkdirSync(path, { recursive: true });
    else {
      mkdirSync(join(path, ".."), { recursive: true });
      writeFileSync(path, content);
    }
  }
  // Every entry, deepest first, then the folder itself, all at `at`.
  const all = (readdirSync(dir, { recursive: true }) as string[]).map((r) => join(dir, r));
  for (const p of all.sort((a, b) => b.length - a.length)) utimesSync(p, at, at);
  utimesSync(dir, at, at);
  return dir;
}

/** pi's two stores, empty, as card X23 found them. */
const PI_STORES = { ".pi-agent/auth.json": "{}", ".pi-agent/models-store.json": "{}" };

describe("make clean-temp (card TMPLEAK)", () => {
  test("the prefixes are the finding's four and LongMemEval's probe's", () => {
    expect(PREFIXES).toEqual([
      "engram-rn1-",
      "engram-b4-",
      "engram-d3-",
      "engram-b5-",
      "engram-s05-",
    ]);
  });

  test("removes each prefix's folders that hold only pi's empty stores, their locks, or nothing", () => {
    folder("engram-rn1-aaaaaa", PI_STORES);
    folder("engram-b4-bbbbbb", { ...PI_STORES, ".pi-agent/models-store.json.lock/": "" });
    folder("engram-d3-cccccc", { ".pi-agent/auth.json": "", ".pi-agent/auth.json.lock/": "" });
    folder("engram-b5-ffffff", PI_STORES);
    folder("engram-s05-dddddd");
    folder("engram-s05-eeeeee", { ".pi-agent/": "" });
    const report = cleanTemp({ root, now: NOW });
    expect(report.removed).toEqual([
      "engram-b4-bbbbbb",
      "engram-b5-ffffff",
      "engram-d3-cccccc",
      "engram-rn1-aaaaaa",
      "engram-s05-dddddd",
      "engram-s05-eeeeee",
    ]);
    expect(report.refused).toEqual([]);
    expect(report.recent).toEqual([]);
    expect(readdirSync(root)).toEqual([]);
  });

  test("touches nothing whose name has another prefix", () => {
    folder("engram-b6-ffffff", PI_STORES);
    folder("engram-letta-gggggg", PI_STORES);
    folder("engram-rn1", PI_STORES);
    folder("other-rn1-hhhhhh", PI_STORES);
    const report = cleanTemp({ root, now: NOW });
    expect(report).toEqual({ removed: [], recent: [], gone: [], refused: [], failed: [] });
    expect(readdirSync(root).sort()).toEqual([
      "engram-b6-ffffff",
      "engram-letta-gggggg",
      "engram-rn1",
      "other-rn1-hhhhhh",
    ]);
  });

  test("refuses, lists and keeps a folder holding anything else; the clean ones beside it go", () => {
    folder("engram-rn1-clean1", PI_STORES);
    folder("engram-rn1-keyed1", {
      ".pi-agent/auth.json": '{"openrouter":{"type":"api_key","key":"sk-or-planted"}}',
      ".pi-agent/models-store.json": "{}",
    });
    folder("engram-s05-notes1", { ...PI_STORES, "notes.txt": "notes" });
    folder("engram-d3-nested", { ...PI_STORES, ".pi-agent/sessions/x.jsonl": "{}" });
    folder("engram-b4-notjsn", {
      ".pi-agent/auth.json": "not json",
      ".pi-agent/models-store.json": "{}",
    });
    folder("engram-b4-lockfl", { ...PI_STORES, ".pi-agent/auth.json.lock/held": "" });
    writeFileSync(join(root, "engram-d3-afile1"), "");
    utimesSync(join(root, "engram-d3-afile1"), OLD, OLD);
    const report = cleanTemp({ root, now: NOW });
    expect(report.removed).toEqual(["engram-rn1-clean1"]);
    expect(report.refused).toEqual([
      {
        name: "engram-b4-lockfl",
        reason: ".pi-agent/auth.json.lock/held is not one of pi's stores",
      },
      { name: "engram-b4-notjsn", reason: ".pi-agent/auth.json is not an empty store" },
      { name: "engram-d3-afile1", reason: "not a folder" },
      { name: "engram-d3-nested", reason: ".pi-agent/sessions is not one of pi's stores" },
      { name: "engram-rn1-keyed1", reason: ".pi-agent/auth.json is not an empty store" },
      { name: "engram-s05-notes1", reason: "notes.txt is not one of pi's stores" },
    ]);
    expect(readdirSync(root).sort()).toEqual(report.refused.map((r) => r.name).sort());
  });

  test("an engram-s05-* folder may also hold attacks.test.ts's marker files, by exact name, at its top", () => {
    folder("engram-s05-ctrl01", { ...PI_STORES, "control.txt": "ran\n" });
    folder("engram-s05-ran001", { "ran0.txt": "ran\n", "ran12.txt": "ran\n" });
    folder("engram-s05-both01", { "control.txt": "ran\n", "ran3.txt": "ran\n" });
    // Not by another prefix, not nested, not a near name, not a folder of that name.
    folder("engram-rn1-ctrl02", { ...PI_STORES, "control.txt": "ran\n" });
    folder("engram-s05-nested", { ".pi-agent/control.txt": "ran\n" });
    folder("engram-s05-near01", { "ran.txt": "ran\n" });
    folder("engram-s05-near02", { "control.txt.bak": "ran\n" });
    folder("engram-s05-near03", { "ranx1.txt": "ran\n" });
    folder("engram-s05-adir01", { "control.txt/": "" });
    const report = cleanTemp({ root, now: NOW });
    expect(report.removed).toEqual(["engram-s05-both01", "engram-s05-ctrl01", "engram-s05-ran001"]);
    expect(report.refused).toEqual([
      { name: "engram-rn1-ctrl02", reason: "control.txt is not one of pi's stores" },
      { name: "engram-s05-adir01", reason: "control.txt is not one of pi's stores" },
      { name: "engram-s05-near01", reason: "ran.txt is not one of pi's stores" },
      { name: "engram-s05-near02", reason: "control.txt.bak is not one of pi's stores" },
      { name: "engram-s05-near03", reason: "ranx1.txt is not one of pi's stores" },
      { name: "engram-s05-nested", reason: ".pi-agent/control.txt is not one of pi's stores" },
    ]);
  });

  test("keeps a folder modified within the last hour, whatever it holds: a session may be using it", () => {
    folder("engram-rn1-recent", PI_STORES, RECENT);
    folder("engram-s05-recnt2", { "control.txt": "control" }, RECENT);
    // A folder whose own time is old but whose store was just written is recent too.
    const dir = folder("engram-d3-touchd", PI_STORES);
    utimesSync(join(dir, ".pi-agent/auth.json"), RECENT, RECENT);
    const report = cleanTemp({ root, now: NOW });
    expect(report).toEqual({
      removed: [],
      recent: ["engram-d3-touchd", "engram-rn1-recent", "engram-s05-recnt2"],
      gone: [],
      refused: [],
      failed: [],
    });
    expect(readdirSync(root)).toHaveLength(3);
  });

  test("a dry run reports the same and removes nothing", () => {
    folder("engram-rn1-aaaaaa", PI_STORES);
    folder("engram-s05-notes1", { "notes.txt": "notes" });
    const dry = cleanTemp({ root, now: NOW, dryRun: true });
    expect(dry.removed).toEqual(["engram-rn1-aaaaaa"]);
    expect(dry.refused).toHaveLength(1);
    expect(readdirSync(root).sort()).toEqual(["engram-rn1-aaaaaa", "engram-s05-notes1"]);
  });

  test("the command prints the counts and every refused folder, and exits 1 on a refusal", () => {
    folder("engram-rn1-aaaaaa", PI_STORES);
    folder("engram-b4-bbbbbb", PI_STORES);
    const clean = spawnSync(process.execPath, ["scripts/clean-temp.ts", "--root", root], {
      encoding: "utf8",
    });
    expect(clean.status).toBe(0);
    expect(clean.stdout).toContain(
      "removed 2 folders (engram-rn1- 1, engram-b4- 1, engram-d3- 0, engram-b5- 0, engram-s05- 0)",
    );
    expect(readdirSync(root)).toEqual([]);

    folder("engram-s05-notes1", { ...PI_STORES, "notes.txt": "notes" });
    const refused = spawnSync(process.execPath, ["scripts/clean-temp.ts", "--root", root], {
      encoding: "utf8",
    });
    expect(refused.status).toBe(1);
    expect(refused.stdout).toContain("refused 1 folder");
    expect(refused.stdout).toContain(
      `${join(root, "engram-s05-notes1")}: notes.txt is not one of pi's stores`,
    );
    expect(readdirSync(root)).toEqual(["engram-s05-notes1"]);
  });

  test("the command refuses a root that does not exist", () => {
    const run = spawnSync(
      process.execPath,
      ["scripts/clean-temp.ts", "--root", join(root, "missing")],
      { encoding: "utf8" },
    );
    expect(run.status).toBe(2);
    expect(run.stderr).toContain("is not a folder");
  });

  // Review finding TMPLEAK-1: one folder's error must not stop the run.
  test("a folder that cannot be read is kept and listed with its code; the folders after it are judged", () => {
    folder("engram-b4-locked", PI_STORES);
    folder("engram-rn1-zzzzzz", PI_STORES);
    const locked = join(root, "engram-b4-locked", ".pi-agent");
    const report = cleanTemp({
      root,
      now: NOW,
      io: {
        readdir: (path) => {
          if (path === locked)
            throw Object.assign(new Error(`EPERM: scandir '${path}'`), { code: "EPERM" });
          return readdirSync(path);
        },
      },
    });
    expect(report.failed).toEqual([{ name: "engram-b4-locked", code: "EPERM", during: "judge" }]);
    expect(report.removed).toEqual(["engram-rn1-zzzzzz"]);
    expect(readdirSync(root)).toEqual(["engram-b4-locked"]);
    expect(exitCode(report)).toBe(3);
  });

  test("a folder another process removes while it is judged is counted as gone; the run goes on", () => {
    folder("engram-rn1-gone01", PI_STORES);
    folder("engram-rn1-gone02", PI_STORES);
    folder("engram-rn1-stays1", PI_STORES);
    const first = join(root, "engram-rn1-gone01");
    const inner = join(root, "engram-rn1-gone02", ".pi-agent");
    // The racing deleter: a session removing its own cwd, once just before the
    // folder is looked at, once between listing it and looking at its entry.
    const raced = new Set<string>();
    const report = cleanTemp({
      root,
      now: NOW,
      io: {
        lstat: (path) => {
          if (path === first && !raced.has(path)) {
            raced.add(path);
            rmSync(first, { recursive: true, force: true });
          }
          if (path === inner && !raced.has(path)) {
            raced.add(path);
            rmSync(join(root, "engram-rn1-gone02"), { recursive: true, force: true });
          }
          return lstatSync(path);
        },
      },
    });
    expect(raced.size).toBe(2);
    expect(report.gone).toEqual(["engram-rn1-gone01", "engram-rn1-gone02"]);
    expect(report.removed).toEqual(["engram-rn1-stays1"]);
    expect(report.failed).toEqual([]);
    expect(exitCode(report)).toBe(0);
  });

  test("a folder that cannot be removed is kept and listed; the others are removed", () => {
    folder("engram-d3-busy01", PI_STORES);
    folder("engram-d3-free01", PI_STORES);
    const busy = join(root, "engram-d3-busy01");
    const report = cleanTemp({
      root,
      now: NOW,
      io: {
        rm: (path) => {
          if (path === busy) throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
          rmSync(path, { recursive: true, force: true });
        },
      },
    });
    expect(report.removed).toEqual(["engram-d3-free01"]);
    expect(report.failed).toEqual([{ name: "engram-d3-busy01", code: "EBUSY", during: "remove" }]);
    expect(readdirSync(root)).toEqual(["engram-d3-busy01"]);
  });

  test("the exit code tells an error (3) from a refusal (1)", () => {
    const empty: CleanReport = { removed: [], recent: [], gone: [], refused: [], failed: [] };
    const refusal = { name: "engram-rn1-x", reason: "notes.txt is not one of pi's stores" };
    const failure = { name: "engram-rn1-y", code: "EPERM", during: "judge" as const };
    expect(exitCode({ ...empty, removed: ["a"], recent: ["b"], gone: ["c"] })).toBe(0);
    expect(exitCode({ ...empty, refused: [refusal] })).toBe(1);
    expect(exitCode({ ...empty, failed: [failure] })).toBe(3);
    expect(exitCode({ ...empty, refused: [refusal], failed: [failure] })).toBe(3);
  });

  test.skipIf(process.platform !== "win32" || !process.env.USERNAME)(
    "the command, on a folder whose .pi-agent the user may not list, prints its report and exits 3",
    () => {
      folder("engram-b4-locked", PI_STORES);
      folder("engram-rn1-zzzzzz", PI_STORES);
      const locked = join(root, "engram-b4-locked", ".pi-agent");
      const who = `${process.env.USERNAME}:(RD)`;
      const deny = spawnSync("icacls", [locked, "/deny", who], { encoding: "utf8" });
      expect(deny.status, deny.stdout + deny.stderr).toBe(0);
      try {
        const run = spawnSync(process.execPath, ["scripts/clean-temp.ts", "--root", root], {
          encoding: "utf8",
        });
        expect(run.status, run.stderr).toBe(3);
        expect(run.stdout).toContain("removed 1 folder (engram-rn1- 1,");
        expect(run.stdout).toContain("could not read or remove 1 folder, kept:");
        expect(run.stdout).toContain(`${join(root, "engram-b4-locked")}: EPERM while reading it`);
        expect(readdirSync(root)).toEqual(["engram-b4-locked"]);
      } finally {
        spawnSync("icacls", [locked, "/remove:d", process.env.USERNAME as string]);
      }
    },
  );

  // Review finding TMPLEAK-2: a link to a folder of empty stores is refused and
  // its target survives, at the folder's top and at .pi-agent.
  test("a symbolic link or junction is never followed: refused, and its target survives", () => {
    const outside = mkdtempSync(join(tmpdir(), "clean-temp-target-"));
    try {
      writeFileSync(join(outside, "keep.txt"), "the target");
      mkdirSync(join(outside, ".pi-agent"));
      writeFileSync(join(outside, ".pi-agent", "auth.json"), "{}");
      writeFileSync(join(outside, ".pi-agent", "models-store.json"), "{}");
      const kind = process.platform === "win32" ? "junction" : "dir";
      symlinkSync(join(outside, ".pi-agent"), join(root, "engram-rn1-link01"), kind);
      const inner = join(root, "engram-rn1-inner1");
      mkdirSync(inner);
      symlinkSync(join(outside, ".pi-agent"), join(inner, ".pi-agent"), kind);
      // Judged two hours from now, so the links' own fresh times are old.
      const report = cleanTemp({ root, now: Date.now() + 2 * MIN_AGE_MS });
      expect(report.removed).toEqual([]);
      expect(report.refused).toEqual([
        { name: "engram-rn1-inner1", reason: ".pi-agent is not one of pi's stores" },
        { name: "engram-rn1-link01", reason: "not a folder" },
      ]);
      expect(existsSync(join(outside, ".pi-agent", "auth.json"))).toBe(true);
      expect(existsSync(join(outside, "keep.txt"))).toBe(true);
    } finally {
      rmSync(join(root, "engram-rn1-link01"), { force: true, recursive: false });
      rmSync(join(root, "engram-rn1-inner1", ".pi-agent"), { force: true, recursive: false });
      rmSync(outside, { recursive: true, force: true });
    }
  });
});
