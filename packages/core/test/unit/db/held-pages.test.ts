// Card GV59d1: after an erasure no connection of the process keeps the pages
// it had read of the log. The second connection of a handle, the one a batch
// of guards is decided on, is not used by the offboarding, so without this it
// kept the erased words until its own next transaction. A real log on disk;
// what each connection is told is read from node:sqlite itself.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createFakeAdapter } from "@engram/adapters";
import { afterEach, expect, test } from "vitest";
import { releasePages } from "../../../src/db/held-pages.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { type Actor, createPlane, offboard } from "../../../src/plane.ts";
import { AT, id, item, testPolicy } from "../plane/helpers.ts";

const exec = DatabaseSync.prototype.exec;
afterEach(() => {
  DatabaseSync.prototype.exec = exec;
});

const OMAR: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar"],
  source: "user",
};
const HR: Actor = { ...OMAR, id: "person:hr", memberships: ["person:hr", "person:omar"] };

test("an offboarding has every connection of the process let go of its pages, once it has committed", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "engram-db-")), "log.sqlite");
  const before = releasePages();
  // Two handles of one log, each with the connection its snapshots read on.
  const db = openSqlite(path);
  const other = openSqlite(path);
  migrate(db);
  let n = 0;
  const deps = {
    db,
    adapter: createFakeAdapter({ search: false }),
    policy: testPolicy(),
    newId: () => id(900_000 + ++n),
    retrieval: { pipeline: "index" as const },
    commit: { batch: { max_wait_ms: 0, max_size: 4 } },
  };
  const plane = createPlane(deps);
  await plane.write(OMAR, item(1, { scope: OMAR.id, content: "quokka notes" }), AT);
  // Decided on the second connection, which so holds the item's page.
  expect((await plane.guard(OMAR, { question: "quokka", at: AT })).items.length).toBe(1);
  other.snapshot?.(() => other.prepare("SELECT body FROM items").all());
  expect(releasePages()).toBe(before + 4);

  const told: { connection: DatabaseSync; sql: string }[] = [];
  DatabaseSync.prototype.exec = function (this: DatabaseSync, sql: string) {
    told.push({ connection: this, sql });
    return exec.call(this, sql);
  };
  await offboard(deps, HR, { person: OMAR.id, roles: [] }, AT);
  const last = told.map((t) => t.sql).lastIndexOf("COMMIT");
  expect(last).toBeGreaterThan(0);
  const shrunk = told.slice(last + 1).filter((t) => t.sql === "PRAGMA shrink_memory");
  expect(new Set(shrunk.map((t) => t.connection)).size).toBe(before + 4);
  DatabaseSync.prototype.exec = exec;

  // The log reads on, with nothing of the item.
  expect((await plane.guard(OMAR, { question: "quokka", at: AT })).items).toEqual([]);
  // A closed handle's connections are told nothing.
  db.close();
  other.close();
  expect(releasePages()).toBe(before);
});
