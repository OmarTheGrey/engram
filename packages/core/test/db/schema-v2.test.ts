// Card GV9: schema version 2, the sensitivity label on items (a level and a
// category), on every backend. A chained version 1 log, as migration 14 left
// it, opens, takes migration 15 and verifies before and after; every stored
// event and item reads back byte for byte as stored, parsed as version 1 with
// no label, and its projection columns are empty (the default category is
// the policy's, resolved at read by card GV10). A version 2 item round-trips
// its label and its category, one with neither round-trips without them, and
// the projection columns hold what its body holds. A record is written at the
// lowest version that holds it, so every record written without a label is
// version 1, byte for byte as before (ADR 0002's amendment of card GV9).
//
// The version 1 log is made by this code and then has migration 15 taken
// back (its index and two columns dropped, its row deleted): a record
// without a label is written byte for byte as the code before the card wrote
// it, which the second test holds, so the log is the one that code left.
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import { MIGRATIONS, migrate } from "../../src/db/migrate.ts";
import { appendEvent, rebuild } from "../../src/events.ts";
import { keepChain } from "../../src/log/chain.ts";
import { verifyProjection } from "../../src/log/projection-verify.ts";
import { verifyChain } from "../../src/log/verify.ts";
import { createPlane } from "../../src/plane.ts";
import { MemoryEvent, MemoryItem } from "../../src/schema.ts";
import { seededKeeper } from "../helpers/chain.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";
import { forEachBackend } from "./backends.ts";

const OMAR: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:platform"],
  source: "user",
};
const LATER = "2026-10-26T12:00:00Z";

/** The migration that adds the label's projection columns. */
const LABEL_MIGRATION = 15;

function planeOn(db: Db) {
  let n = 0;
  return createPlane({
    db,
    adapter: createFakeAdapter(),
    policy: testPolicy(),
    newId: () => id(700_000 + ++n),
  });
}

/** Takes migration 15 back, so the log is as migration 14 left it. */
function asBeforeMigration15(db: Db): void {
  db.exec("DROP INDEX items_label");
  db.exec("ALTER TABLE items DROP COLUMN sensitivity");
  db.exec("ALTER TABLE items DROP COLUMN category");
  db.prepare("DELETE FROM schema_migrations WHERE id = ?").run(LABEL_MIGRATION);
}

const raw = (db: Db, table: string, key: string) =>
  db
    .prepare(`SELECT ${key} AS k, body FROM ${table} ORDER BY ${key}`)
    .all()
    .map((r) => [String(r.k), String(r.body)] as const);

const columns = (db: Db) =>
  db
    .prepare("SELECT id, sensitivity, category FROM items ORDER BY id")
    .all()
    .map((r) => [String(r.id), r.sensitivity ?? null, r.category ?? null]);

/** A version 1 log with a chain: writes, a new version, a grant, a read and a retirement. */
async function versionOneLog(db: Db) {
  migrate(db);
  keepChain(db, seededKeeper(9));
  const plane = planeOn(db);
  const one = item(1);
  expect((await plane.write(OMAR, one, AT)).event.decision).toBe("allow");
  const granted = item(2, {
    grants: [
      { to: "person:dana", class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" },
    ],
  });
  expect((await plane.write(OMAR, granted, AT)).event.decision).toBe("allow");
  const second = { ...one, version: 2, content: "fact number 1, revised" } as MemoryItem;
  expect((await plane.write(OMAR, second, AT)).event.decision).toBe("allow");
  await plane.read(OMAR, { text: "fact", at: AT });
  expect((await plane.write(OMAR, { ...granted, status: "retired" }, AT)).event.decision).toBe(
    "allow",
  );
}

forEachBackend((backend) => {
  test("a chained version 1 log takes migration 15, verifies before and after, and reads back byte for byte", async () => {
    const db = backend.open();
    await versionOneLog(db);
    asBeforeMigration15(db);

    const before = verifyChain(db);
    expect(before.first_break).toBeNull();
    expect(before.verdict).toBe("UNSIGNED");
    const events = raw(db, "events", "seq");
    const items = raw(db, "items", "id");
    expect(events.length).toBeGreaterThanOrEqual(5);

    expect(migrate(db)).toEqual([LABEL_MIGRATION]);

    const after = verifyChain(db);
    expect(after.first_break).toBeNull();
    expect(after.verdict).toBe("UNSIGNED");
    expect(after.counts).toEqual(before.counts);
    // No stored body is rewritten: the chain commits to the stored bodies.
    expect(raw(db, "events", "seq")).toEqual(events);
    expect(raw(db, "items", "id")).toEqual(items);
    for (const [, body] of events) {
      const e = MemoryEvent.parse(JSON.parse(body));
      expect(e.schema_version).toBe(1);
      if (e.item) {
        expect(e.item.schema_version).toBe(1);
        expect("sensitivity" in e.item || "category" in e.item).toBe(false);
      }
    }
    for (const [, body] of items) {
      const it = MemoryItem.parse(JSON.parse(body));
      expect(it.schema_version).toBe(1);
      expect("sensitivity" in it || "category" in it).toBe(false);
    }
    // A version 1 item's columns are empty: its default is the policy's, at read.
    expect(columns(db).map(([, s, c]) => [s, c])).toEqual(items.map(() => [null, null]));
    expect(verifyProjection(db).verdict).toBe("OK");
    db.close();
  });

  test("a record without a label is written at version 1, byte for byte as before", async () => {
    const db = backend.open();
    migrate(db);
    const plane = planeOn(db);
    const { event } = await plane.write(OMAR, item(3), AT);
    expect(event.schema_version).toBe(1);
    expect(event.item?.schema_version).toBe(1);
    const stored = String(
      db.prepare("SELECT body FROM events WHERE seq = ?").get(event.seq)?.body ?? "",
    );
    // The key order and fields of a version 1 event as the code before the card wrote it.
    expect(Object.keys(JSON.parse(stored))).toEqual([
      "id",
      "seq",
      "ts",
      "op",
      "item_id",
      "actor",
      "scope_from",
      "scope_to",
      "decision",
      "reason",
      "policy_id",
      "item",
      "schema_version",
    ]);
    expect(stored).not.toMatch(/sensitivity|category/);
    db.close();
  });

  test("a version 2 item round-trips its label and its category, and one with neither round-trips without them", async () => {
    const db = backend.open();
    migrate(db);
    keepChain(db, seededKeeper(10));
    const plane = planeOn(db);
    const labelled = item(4, {
      schema_version: 2,
      sensitivity: "sensitive",
      category: "pay",
    } as Partial<MemoryItem>);
    const bare = item(5, { schema_version: 2 } as Partial<MemoryItem>);
    const levelOnly = item(6, { schema_version: 2, sensitivity: "private" } as Partial<MemoryItem>);
    for (const it of [labelled, bare, levelOnly]) {
      const { event } = await plane.write(OMAR, it, AT);
      expect(event.decision).toBe("allow");
      // The event carrying a version 2 item is version 2.
      expect(event.schema_version).toBe(2);
      expect(event.item?.schema_version).toBe(2);
    }
    const back = async (n: number) => (await plane.readById(OMAR, id(n), { at: LATER })).items[0];
    expect(await back(4)).toMatchObject({
      schema_version: 2,
      sensitivity: "sensitive",
      category: "pay",
    });
    const five = await back(5);
    expect(five?.schema_version).toBe(2);
    expect(five && ("sensitivity" in five || "category" in five)).toBe(false);
    const six = await back(6);
    expect(six).toMatchObject({ sensitivity: "private" });
    expect(six && "category" in six).toBe(false);
    // The projection columns hold what each body holds.
    expect(columns(db)).toEqual([
      [id(4), "sensitive", "pay"],
      [id(5), null, null],
      [id(6), "private", null],
    ]);
    expect(verifyChain(db).first_break).toBeNull();
    expect(verifyProjection(db).verdict).toBe("OK");
    // A rebuild from the events recomputes them.
    db.exec("UPDATE items SET sensitivity = NULL, category = NULL");
    rebuild(db);
    expect(columns(db)[0]).toEqual([id(4), "sensitive", "pay"]);
    db.close();
  });

  test("the projection check reads the label's columns: a changed level or category is a difference", async () => {
    const db = backend.open();
    migrate(db);
    const plane = planeOn(db);
    const labelled = item(7, {
      schema_version: 2,
      sensitivity: "sensitive",
      category: "health",
    } as Partial<MemoryItem>);
    await plane.write(OMAR, labelled, AT);
    db.prepare("UPDATE items SET sensitivity = 'public' WHERE id = ?").run(id(7));
    const level = verifyProjection(db);
    expect(level.verdict).toBe("DIFFERS");
    expect(level.first).toMatchObject({ table: "items", column: "sensitivity" });
    db.prepare("UPDATE items SET sensitivity = 'sensitive', category = 'general' WHERE id = ?").run(
      id(7),
    );
    expect(verifyProjection(db).first).toMatchObject({ table: "items", column: "category" });
    db.close();
  });

  test("migration 15 fills the columns from labelled bodies already in the log, and adds the index", () => {
    const db = backend.open();
    migrate(db);
    // An event appended directly: the version is raised to the item's label.
    const labelled = item(8, { sensitivity: "private", category: "plans" } as Partial<MemoryItem>);
    const event = appendEvent(db, {
      id: id(800),
      ts: AT,
      op: "write",
      item_id: id(8),
      actor: OMAR.id,
      scope_from: null,
      scope_to: "team:platform",
      decision: "allow",
      reason: "a labelled write",
      policy_id: "test/write/team",
      item: labelled,
      schema_version: 1,
    });
    expect(event.schema_version).toBe(2);
    expect(event.item?.schema_version).toBe(2);
    asBeforeMigration15(db);
    expect(migrate(db)).toEqual([LABEL_MIGRATION]);
    expect(columns(db)).toEqual([[id(8), "private", "plans"]]);
    const indexed =
      db.dialect === "postgres"
        ? db
            .prepare(
              "SELECT count(*)::int AS n FROM pg_indexes WHERE indexname = 'items_label' AND schemaname = current_schema()",
            )
            .get()
        : db
            .prepare(
              "SELECT count(*) AS n FROM sqlite_master WHERE type = 'index' AND name = 'items_label'",
            )
            .get();
    expect(Number(indexed?.n)).toBe(1);
    expect(MIGRATIONS.at(-1)?.id).toBe(LABEL_MIGRATION);
    db.close();
  });
});
