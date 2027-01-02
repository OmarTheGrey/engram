// Leaves nothing: what tempFolder() made goes when the file ends, a database
// left open in it closed first, and what a test made by hand it removed.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { closeAtEnd, tempFolder } from "../../../scripts/test/temp.ts";

const made = tempFolder("made-at-load-");
writeFileSync(join(made, "a.txt"), "a");

test("a folder of the helper's, a database open in it", () => {
  const db = closeAtEnd(new DatabaseSync(join(tempFolder("in-a-test-"), "log.sqlite")));
  db.exec("PRAGMA journal_mode = WAL; CREATE TABLE t (a)");
  expect(db.isOpen).toBe(true);
});

test("a folder made by hand and removed", () => {
  const dir = mkdtempSync(join(tmpdir(), "by-hand-"));
  rmSync(dir, { recursive: true });
});

test("a failing test's folder goes too", () => {
  mkdirSync(join(tempFolder("fails-"), "deep"));
  if (process.env.TEMP_GUARD_FAILS === "1") throw new Error("planted failure");
});
