// Card GV3's review, finding 5: the projection a decision reads is not
// covered by the hash chain, so `engram log verify --projection` rebuilds it
// from the events into a temporary copy and names the first place the stored
// one differs. A tampered withhold flag (which makes reads skip every
// withhold), a tampered grant row, an item column, a read count, a missing
// row and a forged digest are each found; an untouched log is OK.
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { keepDigestKey } from "../../../src/crypto/digest-key.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { appendEvent } from "../../../src/events.ts";
import { verifyProjection } from "../../../src/log/projection-verify.ts";
import { postingsOf } from "../../../src/plane/text-index.ts";
import { createPlane } from "../../../src/plane.ts";
import { loadPreset } from "../../../src/policy/load.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { BACKENDS, type Backend, forEachBackend } from "../../db/backends.ts";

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

/**
 * The first posting that differs and how many are held, as the check found
 * them before card GV59d6: every posting of both sides in order, each asked
 * for by itself. The items are the log's own, which these tests leave alone.
 */
function postingsBefore(db: Db): { rows: number; first: object | null } {
  const want = new Map<string, Set<string>>();
  for (const r of db.prepare("SELECT body FROM items ORDER BY id").all()) {
    const it = JSON.parse(String(r.body)) as MemoryItem;
    for (const posting of postingsOf(it, it.content))
      want.set(posting, (want.get(posting) ?? new Set()).add(it.id));
  }
  const held = db.prepare("SELECT DISTINCT posting FROM item_text").all();
  let rows = 0;
  let first: { row: string } | null = null;
  const differs = (id: string, stored: string, rebuilt: string) => {
    if (first === null || id < first.row.slice("item_text ".length)) {
      const at = { table: "item_text", row: `item_text ${id}`, column: "postings" };
      first = { ...at, stored, rebuilt } as { row: string };
    }
  };
  for (const p of [...new Set([...held.map((r) => String(r.posting)), ...want.keys()])].sort()) {
    const listed = db.prepare("SELECT item_id FROM item_text WHERE posting = ?").all(p);
    const stored = new Set(listed.map((r) => String(r.item_id)));
    const rebuilt = want.get(p) ?? new Set<string>();
    rows += stored.size;
    for (const id of stored) if (!rebuilt.has(id)) differs(id, "a posting more", "none");
    for (const id of rebuilt) if (!stored.has(id)) differs(id, "a posting missing", "present");
  }
  return { rows, first };
}

const postgresBackend = BACKENDS.find((b) => b.name === "postgres");
test.skipIf(postgresBackend?.skip !== undefined)(
  "postgres: the postings read by the page name the difference each posting asked for alone named",
  async () => {
    const db = await populated(postgresBackend as Backend);
    // Words whose order by bytes is not their order in JavaScript, on items whose damage meets.
    const words = ["\u{10ffff}", "\uffee", "a", "zz"];
    const spots = [2, 4, 4, 9].flatMap((n) =>
      words.map((w) => [`${n % 3}x${w}`, uuid(n)] as const),
    );
    const put = "INSERT INTO item_text (posting, item_id) VALUES (?, ?) ON CONFLICT DO NOTHING";
    const damage: (() => void)[] = [
      ...spots.map(
        ([posting, id]) =>
          () =>
            void db.prepare(put).run(posting, id),
      ),
      ...[4, 2].map((n) => () => {
        db.prepare("DELETE FROM item_text WHERE item_id = ? AND posting LIKE '%xnote'").run(
          uuid(n),
        );
      }),
    ];
    const compared = () => {
      const { rows, first } = verifyProjection(db);
      expect({ rows: rows.item_text, first }).toEqual(postingsBefore(db));
      return first;
    };
    expect(compared()).toBeNull();
    for (const one of [...damage].reverse()) {
      one();
      expect(compared()).not.toBeNull();
    }
    db.close();
  },
  60_000,
);

// Card GV49 (the re-review of card GV3, point 4): the check read the events,
// then the projection, with no snapshot between, so another connection's
// append in between failed it falsely; and its copy, the events' bodies, lay
// in a temporary folder, left there by a process that died. Its fix pass (the
// review's second point): the check reads one snapshot of the log and holds
// no write lock, so a writer on the same log, the guard path's included, is
// never made to wait for it (on Postgres the log's advisory lock made every
// write wait for the whole rebuild). An append made while the check reads
// lands at once, the check is OK over the moment it read, and no folder of it
// is ever made: on each backend, and on SQLite through a read-only handle, as
// the CLI opens the log.

/** `db` with `then` run once, right after the check has read its first page of events. */
function afterEventsRead(db: Db, then: () => void): Db {
  let done = false;
  return {
    dialect: db.dialect,
    exec: (sql) => db.exec(sql),
    transaction: (fn) => db.transaction(fn),
    close: () => db.close(),
    prepare(sql) {
      const s = db.prepare(sql);
      if (!sql.startsWith("SELECT seq, item_id, decision, body FROM events WHERE seq >")) return s;
      return {
        run: (...p) => s.run(...p),
        get: (...p) => s.get(...p),
        all: (...p) => {
          const rows = s.all(...p);
          if (!done) {
            done = true;
            then();
          }
          return rows;
        },
      };
    },
  };
}

/** The other connection's append, as a second process would make it. */
const appendOn = (other: Db) =>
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

async function checkWhileAppending(mine: Db, reader: Db, other: Db) {
  let n = 0;
  const plane = createPlane({
    db: mine,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => uuid(1000 + ++n),
  });
  for (let i = 1; i <= 3; i++) await plane.write(DANA, item(i), AT);
  const folders = () => readdirSync(tmpdir()).filter((f) => f.startsWith("engram-projection-"));
  const before = new Set(folders());
  let appended: unknown;
  let failed: unknown;
  let madeFolders: string[] = [];
  const r = verifyProjection(
    afterEventsRead(reader, () => {
      madeFolders = folders().filter((f) => !before.has(f));
      try {
        appended = appendOn(other);
      } catch (e) {
        failed = e;
      }
    }),
  );
  return { r, appended, failed, madeFolders };
}

forEachBackend((backend: Backend) =>
  test(`${backend.name}: the check reads one snapshot, holds no write lock, and writes no copy to disk`, async () => {
    const [mine, other] = backend.pair();
    migrate(mine);
    migrate(other);
    // A writer that waited on a lock would fail at once rather than hang the test.
    other.exec(backend.name === "postgres" ? "SET lock_timeout = '2s'" : "PRAGMA busy_timeout = 0");
    const { r, appended, failed, madeFolders } = await checkWhileAppending(mine, mine, other);
    expect(failed).toBeUndefined();
    expect(appended).toBeDefined();
    expect(madeFolders).toEqual([]);
    expect(r.verdict).toBe("OK");
    // The next check reads the append too, and is OK.
    expect(verifyProjection(mine).verdict).toBe("OK");
    mine.close();
    other.close();
  }),
);

test("sqlite: through a read-only handle, as the CLI opens the log, an append lands while the check reads", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "engram-gv49-")), "plane.sqlite");
  const mine = openSqlite(path);
  migrate(mine);
  const other = openSqlite(path);
  other.exec("PRAGMA busy_timeout = 0");
  const reader = openSqlite(path, { readOnly: true });
  try {
    const { r, appended, failed } = await checkWhileAppending(mine, reader, other);
    expect(failed).toBeUndefined();
    expect(appended).toBeDefined();
    expect(r.verdict).toBe("OK");
    expect(verifyProjection(reader).verdict).toBe("OK");
  } finally {
    reader.close();
    other.close();
    mine.close();
  }
});
