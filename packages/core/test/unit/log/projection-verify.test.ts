// Card GV3's review, finding 5: the projection a decision reads is not
// covered by the hash chain, so `engram log verify --projection` rebuilds it
// from the events into a temporary copy and names the first place the stored
// one differs. A tampered withhold flag (which makes reads skip every
// withhold), a tampered grant row, an item column, a read count, a missing
// row and a forged digest are each found; an untouched log is OK.
import { readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { keepDigestKey } from "../../../src/crypto/digest-key.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { appendEvent } from "../../../src/events.ts";
import { verifyProjection } from "../../../src/log/projection-verify.ts";
import { createPlane } from "../../../src/plane.ts";
import { loadPreset } from "../../../src/policy/load.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { type Backend, forEachBackend, sqliteBackend } from "../../db/backends.ts";

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};
const uuid = (n: number) => `01970000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const AT = "2026-11-01T09:00:00Z";

function item(n: number, over: Partial<MemoryItem> = {}): MemoryItem {
  return {
    id: uuid(n),
    class: "semantic",
    scope: DANA.id,
    owner: DANA.id,
    content: `note ${n}`,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
    ...over,
  } as MemoryItem;
}

/** A log of a dozen items (one granted to Sam, one withheld) and reads of them. */
async function populated(backend: Backend): Promise<Db> {
  const db = backend.open();
  migrate(db);
  const digest = keepDigestKey(db, { newKey: () => new Uint8Array(32).fill(3) });
  let n = 0;
  const plane = createPlane({
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => uuid(1000 + ++n),
    digest,
  });
  for (let i = 1; i <= 12; i++) await plane.write(DANA, item(i), AT);
  await plane.changeGrants(
    DANA,
    uuid(2),
    { add: [{ to: SAM.id, class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" }] },
    AT,
  );
  await plane.withhold(DANA, { item_id: uuid(3), until: "2027-01-01T00:00:00Z" }, AT);
  await plane.read(DANA, { text: "note", at: AT });
  await plane.read(SAM, { at: AT });
  return db;
}

forEachBackend((backend: Backend) => {
  test("an untouched log's projection is what its events rebuild", async () => {
    const db = await populated(backend);
    const r = verifyProjection(db);
    expect(r.first).toBeNull();
    expect(r.verdict).toBe("OK");
    expect(r.rows.items).toBe(12);
    expect(r.rows.item_grants).toBe(1);
    expect(r.unchecked_digests).toBe(0);
    db.close();
  });

  const tampers: [string, string, Partial<{ table: string; column: string }>][] = [
    [
      "the withhold flag cleared, which makes reads skip every withhold",
      "UPDATE projection_head SET withheld = 0 WHERE k = 0",
      { table: "projection_head", column: "withheld" },
    ],
    [
      "a grant row pointed at another holder",
      "UPDATE item_grants SET holder = 'person:eve'",
      { table: "item_grants", column: "holder" },
    ],
    ["a grant row deleted", "DELETE FROM item_grants", { table: "item_grants", column: "row" }],
    [
      "an item's scope column moved",
      `UPDATE items SET scope = 'team:x' WHERE id = '${uuid(5)}'`,
      { table: "items", column: "scope" },
    ],
    [
      "a retire rule forged",
      `UPDATE items SET retired_by = 'engram/forged' WHERE id = '${uuid(6)}'`,
      { table: "items", column: "retired_by" },
    ],
    [
      "a read count raised",
      "UPDATE read_counts SET n = n + 5",
      { table: "read_counts", column: "n" },
    ],
    [
      "a content digest forged",
      `UPDATE items SET content_digest = 'sha256:00' WHERE id = '${uuid(7)}'`,
      { table: "items", column: "content_digest" },
    ],
    [
      "an item count lowered",
      "UPDATE item_counts SET n = n - 1",
      { table: "item_counts", column: "n" },
    ],
    [
      "the total of items changed",
      "UPDATE projection_head SET items = items + 1 WHERE k = 0",
      { table: "projection_head", column: "items" },
    ],
    [
      // Card GV4: an epoch set back could let a handle serve a stale principal snapshot.
      "the reach epoch set back",
      "UPDATE reach_epoch SET seq = seq - 1 WHERE k = 0",
      { table: "reach_epoch", column: "seq" },
    ],
  ];
  // Card GV5's review: the text index a guard on it reads is a projection too.
  tampers.push(
    [
      "an item's text row marked sealed, so a guard matches it over the projection instead",
      `UPDATE item_text_rows SET sealed = 1 WHERE item_id = '${uuid(5)}'`,
      { table: "item_text_rows", column: "sealed" },
    ],
    [
      "an item's text row deleted",
      `DELETE FROM item_text_rows WHERE item_id = '${uuid(8)}'`,
      { table: "item_text_rows", column: "row" },
    ],
  );
  for (const [what, sql, where] of tampers)
    test(`finds ${what}`, async () => {
      const db = await populated(backend);
      db.exec(sql);
      const r = verifyProjection(db);
      expect(r.verdict).toBe("DIFFERS");
      expect(r.first).toMatchObject(where);
      // Never a content: a body or digest is named, not shown.
      expect(JSON.stringify(r)).not.toContain("note 7");
      db.close();
    });

  test("finds an item's postings deleted from the text index, which hides it from a guard on the index, naming the item and never a word", async () => {
    const db = await populated(backend);
    expect(verifyProjection(db).rows.item_text).toBeGreaterThan(0);
    db.exec(
      db.dialect === "sqlite"
        ? `DELETE FROM item_text WHERE rowid = (SELECT n FROM item_text_rows WHERE item_id = '${uuid(9)}')`
        : `DELETE FROM item_text WHERE item_id = '${uuid(9)}'`,
    );
    const r = verifyProjection(db);
    expect(r.verdict).toBe("DIFFERS");
    expect(r.first).toMatchObject({
      table: "item_text",
      row: `item_text ${uuid(9)}`,
      column: "postings",
    });
    expect(JSON.stringify(r)).not.toContain("xnote");
    expect(JSON.stringify(r)).not.toContain("note 9");
    db.close();
  });

  test("finds a posting added to the text index for an item that does not hold the word", async () => {
    const db = await populated(backend);
    const forged = `${Buffer.from(DANA.id, "utf8").toString("hex")}xsalary`;
    if (db.dialect === "sqlite") {
      // A contentless table takes a row's words whole: delete and insert again.
      const n = Number(
        db.prepare("SELECT n FROM item_text_rows WHERE item_id = ?").get(uuid(4))?.n,
      );
      db.prepare("DELETE FROM item_text WHERE rowid = ?").run(n);
      const own = ["note", "4"].map((w) => `${Buffer.from(DANA.id, "utf8").toString("hex")}x${w}`);
      db.prepare("INSERT INTO item_text (rowid, terms) VALUES (?, ?)").run(
        n,
        [...own, forged].join(" "),
      );
    } else
      db.prepare("INSERT INTO item_text (posting, item_id) VALUES (?, ?)").run(forged, uuid(4));
    const r = verifyProjection(db);
    expect(r.verdict).toBe("DIFFERS");
    expect(r.first).toMatchObject({ table: "item_text", row: `item_text ${uuid(4)}` });
    expect(JSON.stringify(r)).not.toContain("salary");
    db.close();
  });
});

// Card GV49 (the re-review of card GV3, point 4): the check read the events,
// then the projection, with no lock between, so another connection's append
// in between failed it falsely; and its copy, the events' bodies, lay in a
// temporary folder, left there by a process that died. On SQLite (whose
// second connection gives up at once here, rather than wait on the lock as
// Postgres would): an append tried while the check reads waits for it, the
// check is OK, and no folder of it is ever made.
test("sqlite: the check reads one moment of the log, holding its lock, and writes no copy to disk", async () => {
  const [mine, other] = sqliteBackend.pair();
  migrate(mine);
  migrate(other);
  let n = 0;
  const plane = createPlane({
    db: mine,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => uuid(1000 + ++n),
  });
  for (let i = 1; i <= 3; i++) await plane.write(DANA, item(i), AT);
  other.exec("PRAGMA busy_timeout = 0");
  const late = createPlane({
    db: other,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => uuid(2000 + ++n),
  });
  const folders = () => readdirSync(tmpdir()).filter((f) => f.startsWith("engram-projection-"));
  const before = new Set(folders());
  let tried = false;
  let refused: unknown;
  let madeFolders: string[] = [];
  // The other connection appends right after the check has read the events.
  const hooked: Db = {
    ...mine,
    dialect: mine.dialect,
    exec: (sql) => mine.exec(sql),
    transaction: (fn) => mine.transaction(fn),
    close: () => mine.close(),
    prepare(sql) {
      const s = mine.prepare(sql);
      if (!sql.startsWith("SELECT seq, id, op, item_id")) return s;
      return {
        ...s,
        run: (...p) => s.run(...p),
        get: (...p) => s.get(...p),
        all: (...p) => {
          const rows = s.all(...p);
          if (!tried) {
            tried = true;
            madeFolders = folders().filter((f) => !before.has(f));
            try {
              other.transaction(() =>
                appendEvent(other, {
                  id: uuid(3000),
                  ts: AT,
                  op: "write",
                  item_id: uuid(99),
                  actor: DANA.id,
                  scope_from: null,
                  scope_to: DANA.id,
                  decision: "allow",
                  reason: "an append by another connection",
                  policy_id: "test/write",
                  item: item(99),
                  schema_version: 1,
                }),
              );
            } catch (e) {
              refused = e;
            }
          }
          return rows;
        },
      };
    },
  };
  const r = verifyProjection(hooked);
  expect(tried).toBe(true);
  expect(String(refused)).toMatch(/locked|busy/i);
  expect(madeFolders).toEqual([]);
  expect(r.verdict).toBe("OK");
  // Once the check is done, the other connection writes again.
  expect((await late.write(DANA, item(4), AT)).event.decision).toBe("allow");
  mine.close();
  other.close();
});
