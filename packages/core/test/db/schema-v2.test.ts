// Card GV9: schema version 2, the sensitivity label on items (a level and a
// category), on every backend. A chained version 1 log, as migration 16 left
// it, opens, takes migration 17 and verifies before and after; every stored
// event and item reads back byte for byte as stored, parsed as version 1 with
// no label, and its projection columns are empty (the default category is
// the policy's, resolved at read by card GV10). A version 2 item round-trips
// its label and its category, one with neither round-trips without them, and
// the projection columns hold what its body holds. A record is written at the
// lowest version that holds it, so every record written without a label is
// version 1, byte for byte as before (ADR 0002's amendment of card GV9).
//
// The version 1 log is checked against what the code before the card wrote:
// schema-v1-log.golden.json was recorded at 90d194299 (post-dogfood before
// card GV9) by the same seeded operations, with a checkpoint signed under the
// fixed test key and kept outside the log. This code makes the same log on
// each backend, which must equal the golden row for row and byte for byte
// (bodies, chain entries, head and salts), then has migration 17 taken back
// (its index and two columns dropped, its row deleted), so the log is the one
// that code left; the golden checkpoint, signed by that code, makes `log
// verify` OK before and after migration 17.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import { MIGRATIONS, migrate } from "../../src/db/migrate.ts";
import { allEvents, appendEvent, rebuild } from "../../src/events.ts";
import { keepChain } from "../../src/log/chain.ts";
import { verifyProjection } from "../../src/log/projection-verify.ts";
import { type StoredCheckpoint, verifyChain, writeCheckpoint } from "../../src/log/verify.ts";
import { createPlane, offboard } from "../../src/plane.ts";
import { receiptLimits } from "../../src/receipt.ts";
import { MemoryEvent, MemoryItem, type Policy } from "../../src/schema.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../helpers/chain.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";
import { forEachBackend } from "./backends.ts";

/** The version 1 log as the code before card GV9 left it (see the header). */
const GOLDEN = JSON.parse(
  readFileSync(new URL("./schema-v1-log.golden.json", import.meta.url), "utf8"),
) as {
  events: Record<string, string | null>[];
  items: Record<string, string | null>[];
  chain: Record<string, string | null>[];
  head: Record<string, string | null>[];
  salts: Record<string, string | null>[];
  held: StoredCheckpoint;
};

const OMAR: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:platform"],
  source: "user",
};
const LATER = "2026-10-26T12:00:00Z";

/** The migration that adds the label's projection columns. */
const LABEL_MIGRATION = 17;

function planeOn(db: Db) {
  let n = 0;
  return createPlane({
    db,
    adapter: createFakeAdapter(),
    policy: testPolicy(),
    newId: () => id(700_000 + ++n),
  });
}

/** Takes migration 17 back, so the log is as migration 16 left it. */
function asBeforeMigration17(db: Db): void {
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

/** Rows as the golden holds them: every column as text, null kept. */
const rows = (db: Db, sql: string) =>
  db
    .prepare(sql)
    .all()
    .map((r) =>
      Object.fromEntries(
        Object.entries(r).map(([k, v]) => [k, v === null || v === undefined ? null : String(v)]),
      ),
    );

/** The log's rows the golden pins. */
const dump = (db: Db) => ({
  events: rows(db, "SELECT seq, body FROM events ORDER BY seq"),
  items: rows(db, "SELECT id, body FROM items ORDER BY id"),
  chain: rows(db, "SELECT pos, kind, seq, data, hash FROM chain ORDER BY pos"),
  head: rows(db, "SELECT size, hash, seq FROM chain_head"),
  salts: rows(db, "SELECT seq, salt FROM chain_salts ORDER BY seq"),
});

const signer = fixedSigner();
const signed = (db: Db, held: StoredCheckpoint) =>
  verifyChain(db, { verify: ed25519Check, pin: signer.publicKey, held: [held] });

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
  test("a chained version 1 log takes migration 17, verifies OK before and after, and reads back byte for byte", async () => {
    const db = backend.open();
    await versionOneLog(db);
    const ours = writeCheckpoint(db, LATER, signer);
    // The log this code makes is the one the code before the card made.
    expect(dump(db)).toEqual({
      events: GOLDEN.events,
      items: GOLDEN.items,
      chain: GOLDEN.chain,
      head: GOLDEN.head,
      salts: GOLDEN.salts,
    });
    expect(ours).toEqual(GOLDEN.held);
    asBeforeMigration17(db);

    // OK under the checkpoint the earlier code signed, kept outside the log.
    const before = signed(db, GOLDEN.held);
    expect(before.first_break).toBeNull();
    expect(before.verdict, JSON.stringify(before.checks)).toBe("OK");
    const events = raw(db, "events", "seq");
    const items = raw(db, "items", "id");
    expect(events.length).toBeGreaterThanOrEqual(5);

    expect(migrate(db)).toEqual([LABEL_MIGRATION]);

    const after = signed(db, GOLDEN.held);
    expect(after.first_break).toBeNull();
    expect(after.verdict, JSON.stringify(after.checks)).toBe("OK");
    expect(after.counts).toEqual(before.counts);
    expect(dump(db)).toEqual({ ...dump(db), events: GOLDEN.events, items: GOLDEN.items });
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

  test("migration 17 fills the columns from labelled bodies already in the log, and adds the index", () => {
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
    asBeforeMigration17(db);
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
    // GV18's merge step: a later migration (18, the cuts) follows the label's.
    expect(MIGRATIONS.find((m) => m.id === LABEL_MIGRATION)?.name).toMatch(/card GV9/);
    db.close();
  });

  // GV9 review, blocking 1: a category is a key of the label index, whose
  // rows Postgres caps (a 9,000-character word threw at the index and was
  // recorded as a store failure, where SQLite stored it). The schema bounds
  // it, so both backends deny it at the gate as a schema refusal.
  test("an over-long category is a schema refusal at the gate on every backend, never a store failure", async () => {
    const db = backend.open();
    migrate(db);
    const plane = planeOn(db);
    for (const category of ["a".repeat(65), "a".repeat(9000)]) {
      const long = item(9, { schema_version: 2, category } as Partial<MemoryItem>);
      const { event } = await plane.write(OMAR, long, AT);
      expect(event.decision).toBe("deny");
      expect(event.policy_id).toBe("engram/write/schema");
    }
    expect(columns(db)).toEqual([]);
    const fits = item(9, { schema_version: 2, category: "a".repeat(64) } as Partial<MemoryItem>);
    expect((await plane.write(OMAR, fits, AT)).event.decision).toBe("allow");
    db.close();
  });

  // GV9 review, blocking 2: an erasure leaves no label of the erased person's
  // items in the log (a sensitive health memory is special-category data
  // about a named subject, GDPR Article 9), and the chain still verifies: a
  // label is a committed part when an item holds one.
  test("an offboarding erases an item's label from the log, the chain verifies OK, and survivors keep theirs", async () => {
    const db = backend.open();
    migrate(db);
    keepChain(db, seededKeeper(11));
    let n = 0;
    const deps = {
      db,
      adapter: createFakeAdapter(),
      policy: testPolicy(),
      newId: () => id(960_000 + ++n),
    };
    const plane = createPlane(deps);
    const dana: Actor = {
      id: "person:dana",
      level: "person",
      memberships: ["person:dana", "team:core"],
      source: "user",
    };
    const own = item(21, {
      scope: "person:dana",
      owner: "person:dana",
      content: "a health note",
      schema_version: 2,
      sensitivity: "sensitive",
      category: "health",
    } as Partial<MemoryItem>);
    const team = item(22, {
      scope: "team:core",
      owner: "person:dana",
      content: "a team plan",
      schema_version: 2,
      sensitivity: "private",
      category: "plans",
    } as Partial<MemoryItem>);
    expect((await plane.write(dana, own, AT)).event.decision).toBe("allow");
    expect((await plane.write(dana, team, AT)).event.decision).toBe("allow");
    const revised = { ...own, version: 2, content: "a health note, revised" } as MemoryItem;
    expect((await plane.write(dana, revised, AT)).event.decision).toBe("allow");

    const report = await offboard(deps, dana, { person: "person:dana", roles: [] }, LATER);
    expect(report.decision).toBe("allow");
    expect(report.erased.items).toContain(id(21));

    for (const e of allEvents(db).filter((x) => x.item_id === id(21) && x.item)) {
      expect(e.item && ("sensitivity" in e.item || "category" in e.item), `seq ${e.seq}`).toBe(
        false,
      );
    }
    const stored = rows(db, "SELECT body FROM events").map((r) => String(r.body));
    expect(stored.some((b) => b.includes(id(21)) && /"health"|"sensitive"/.test(b))).toBe(false);
    // The erased item's row, and so its columns, are gone; the survivor's stay.
    expect(columns(db)).toEqual([[id(22), "private", "plans"]]);

    const clean = verifyChain(db);
    expect(clean.first_break, JSON.stringify(clean.first_break)).toBeNull();
    const held = writeCheckpoint(db, LATER, signer);
    expect(signed(db, held).verdict).toBe("OK");
    expect(verifyProjection(db).verdict).toBe("OK");
    db.close();
  });

  // GV9 review, round 2, blocking 1: under shred the seal covers an item's
  // content only, so its label sits in clear in every body written before the
  // erasure, and a backup, a free page or a write-ahead log frame taken then
  // keeps it. The live log's redaction removes it; the report and the signed
  // receipt's account must say the label is not sealed, as they say of refs
  // and hashes (ADR 0051's amendment of card GV9).
  test("under shred the label is not sealed, and the report and the receipt say so", async () => {
    const db = backend.open();
    migrate(db);
    keepChain(db, seededKeeper(12));
    let n = 0;
    const deps = {
      db,
      adapter: createFakeAdapter(),
      policy: { ...testPolicy(), erasure: { mode: "shred" } } as Policy,
      newId: () => id(970_000 + ++n),
      keyProvider: fakeKeyProvider(),
    };
    const plane = createPlane(deps);
    const dana: Actor = {
      id: "person:dana",
      level: "person",
      memberships: ["person:dana"],
      source: "user",
    };
    const own = item(31, {
      scope: "person:dana",
      owner: "person:dana",
      content: "a health note",
      schema_version: 2,
      sensitivity: "sensitive",
      category: "health",
    } as Partial<MemoryItem>);
    expect((await plane.write(dana, own, AT)).event.decision).toBe("allow");
    // Before the erasure: the content is sealed, the label is in clear.
    const before = rows(db, "SELECT body FROM events").map((r) => String(r.body));
    expect(before.some((b) => b.includes("a health note"))).toBe(false);
    expect(before.some((b) => b.includes(id(31)) && b.includes('"health"'))).toBe(true);

    const report = await offboard(deps, dana, { person: "person:dana", roles: [] }, LATER);
    expect(report.decision).toBe("allow");
    // The live log no longer holds it.
    const after = rows(db, "SELECT body FROM events").map((r) => String(r.body));
    expect(after.some((b) => b.includes(id(31)) && /"health"|"sensitive"/.test(b))).toBe(false);
    // What copies taken before keep is said, the label named with the refs and hashes.
    const unsealed = report.not_reached.find((s) => s.startsWith("under shred"));
    expect(unsealed).toMatch(/provenance ref and hash, its label \(sensitivity and category/);
    // The receipt's limits are rebuilt by its verifier, so the line every
    // receipt carries keeps its words (GV9 review, round 4), and a separate
    // limit names the label only when the offboarding erased a labelled item.
    const log = [{ kind: "log" as const, name: "log" as const, backend: db.dialect }];
    const plain = receiptLimits(log, "shred", null);
    const account = plain.find((l) => l.what.includes("are not sealed"));
    expect(account?.what).toMatch(/^provenance refs and hashes, the content hashes /);
    expect(plain.filter((l) => /label/.test(l.what))).toEqual([]);
    const withLabel = receiptLimits(log, "shred", null, false, true);
    expect(withLabel.filter((l) => !plain.some((p) => p.what === l.what))).toEqual([
      {
        target: "log",
        what: expect.stringMatching(/labels \(sensitivity and category, card GV9\)/),
      },
    ]);
    db.close();
  });
});
