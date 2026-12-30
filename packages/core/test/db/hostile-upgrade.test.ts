// Card GV72: a log that holds text a database's JSON reader refuses is
// upgraded as any other. The older migrations read whole stored bodies in SQL,
// so one item with half of a surrogate pair or U+0000 (Postgres), or nested
// past a thousand levels (SQLite), stopped every upgrade of its log, for good.
//
// A log is laid down as each older schema left it (migration 1; migration 3,
// schema version 0; migration 13, version 1; migration 16, version 1 with the
// indexed projection; and 16 with a labelled item of version 2), with every
// hostile text in every place a body holds one, among plain rows, and upgraded:
//
// 1. Every migration applies, and nothing of the way through is left behind.
// 2. Each stored body is what it was, byte for byte, or, past migration 4, with
//    the fields that migration writes and no other change.
// 3. A plain row beside them becomes exactly what it becomes in a log that
//    holds no such body.
// 4. The projection is the one the log's own events give (verifyProjection's
//    replay), so no owner or holder is cut short or left out.
// 5. The plane opens it: a member reads, guards and exports every item.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Db } from "../../src/db/db.ts";
import { MIGRATIONS, migrate } from "../../src/db/migrate.ts";
import { unreadableEscape } from "../../src/db/migrate-bodies.ts";
import { rebuild } from "../../src/events.ts";
import { verifyProjection } from "../../src/log/projection-verify.ts";
import { type Actor, createPlane } from "../../src/plane.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";
import { forEachBackend } from "./backends.ts";

const nested = (levels: number) => {
  let v: unknown = "amber";
  for (let i = 0; i < levels; i++) v = { a: v };
  return v as Record<string, unknown>;
};
const LONE = "\ud83d";
/** What an older plane took: each text where a body holds one, by what is odd about it. */
const ODD: [string, Record<string, unknown>][] = [
  ["half of a pair in content", { content: `amber ${LONE}` }],
  ["the other half", { content: `amber \ude00 tail` }],
  ["U+0000 in content", { content: "amber a\u0000b" }],
  ["both in a record", { content: { note: `amber ${LONE}`, [`k\u0000${LONE}`]: ["\u0000"] } }],
  ["1,200 levels", { content: { note: "amber", deep: nested(1200) } }],
  ["1,200 levels and half of a pair", { content: { note: `amber ${LONE}`, deep: nested(1200) } }],
  ["an owner with half of a pair", { owner: `person:a${LONE}`, content: "amber" }],
  ["an owner with U+0000", { owner: "person:w\u0000b", content: "amber" }],
  [
    "holders with either",
    {
      content: "amber",
      grants: [`person:g${LONE}`, "person:g\u0000h", `person:p${LONE}*`, "person:plain"].map(
        (to) => ({ to, class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" }),
      ),
    },
  ],
  ["a reference", { content: "amber", provenance: { ref: `doc/${LONE}\u0000` } }],
  ["a store key", { content: "amber", store_ref: { adapter: "fake", key: `k${LONE}` } }],
  ["what only looks like one", { content: "amber \\ud83d \\\\u0000" }],
  ["a whole pair", { content: "amber \u{1f600}" }],
];
const PLAIN = 2;
const COUNT = ODD.length + PLAIN;

const bodyOf = (n: number, over: Record<string, unknown>, version: number) => {
  const { provenance, ...rest } = over as { provenance?: object };
  const it = item(n, { scope: "team:x", owner: "person:w", ...rest } as never);
  return {
    ...it,
    store_ref: (over.store_ref as object) ?? { adapter: "fake", key: `key-${n}` },
    provenance: { ...it.provenance, ...provenance },
    schema_version: version,
  };
};

/** A log as migration `at` left it: an item a write made for each text, then plain ones, one retired, and a read of them all. */
function laidDown(db: Db, at: number, withOdd: boolean): string[] {
  migrate(
    db,
    MIGRATIONS.filter((m) => m.id <= at),
  );
  const version = at >= 4 ? 1 : 0;
  const over: Record<string, unknown>[] = [
    ...(withOdd ? ODD.map(([, o]) => o) : ODD.map(() => ({ content: "amber" }))),
    { content: "amber plain" },
    { content: "amber retired", status: "active" },
  ];
  const events: Record<string, unknown>[] = [];
  const event = (op: string, body: Record<string, unknown>) =>
    events.push({
      id: id(5000 + events.length),
      seq: events.length,
      ts: AT,
      op,
      item_id: null,
      actor: "person:w",
      scope_from: null,
      scope_to: null,
      decision: "allow",
      reason: withOdd ? `written ${LONE}\u0000` : "written",
      policy_id: "test/write/team",
      schema_version: version,
      ...body,
    });
  for (const [i, o] of over.entries())
    event("write", { item_id: id(i + 1), scope_to: "team:x", item: bodyOf(i + 1, o, version) });
  event("retire", { item_id: id(COUNT), scope_from: "team:x", policy_id: "test/retire" });
  const ids = over.map((_, i) => id(i + 1));
  event("read", version >= 1 ? { item_ids: ids } : {});
  const read = events.at(-1) as { id: string };

  const put = db.prepare(
    "INSERT INTO events (seq, id, op, item_id, actor, scope_from, scope_to, decision, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  for (const e of events) {
    const columns = [e.seq, e.id, e.op, e.item_id, e.actor, e.scope_from, e.scope_to, e.decision];
    put.run(...(columns as (string | number | null)[]), JSON.stringify(e));
  }
  for (const [i, o] of over.entries()) {
    const it = bodyOf(i + 1, o, version);
    const status = i + 1 === COUNT ? "retired" : "active";
    db.prepare("INSERT INTO items (id, status, body) VALUES (?, ?, ?)").run(
      it.id,
      status,
      JSON.stringify({ ...it, status }),
    );
    if (at >= 2) {
      const ref = it.store_ref as { adapter: string; key: string };
      db.prepare("UPDATE items SET store_adapter = ?, store_key = ?, seq = ? WHERE id = ?").run(
        ref.adapter,
        ref.key,
        i + 1 === COUNT ? COUNT : i,
        it.id,
      );
    }
  }
  if (at >= 3)
    for (const [i, one] of ids.entries())
      db.prepare("INSERT INTO explanations (read_id, rank, item_id, body) VALUES (?, ?, ?, ?)").run(
        read.id,
        i + 1,
        one,
        JSON.stringify({
          item_id: one,
          rank: i + 1,
          score: { total: 1, components: { relevance: 1 } },
          policy_id: withOdd ? `test/read ${LONE}` : "test/read",
          grants_used: [],
          validity: { at: AT, valid_from: AT, valid_to: null },
          schema_version: version,
        }),
      );
  return ids;
}

/** Migration 16's log: migration 13's, taken there by the migrations between, as an older log was. */
const laidTo = (db: Db, at: number, withOdd: boolean): string[] => {
  const ids = laidDown(db, Math.min(at, 13), withOdd);
  migrate(
    db,
    MIGRATIONS.filter((m) => m.id <= at),
  );
  return ids;
};

const bodies = (db: Db, table: string, key: string) =>
  db
    .prepare(`SELECT ${key} AS k, body FROM ${table} ORDER BY ${key}`)
    .all()
    .map((r) => [String(r.k), String(r.body)] as const);
type Rows = ReturnType<typeof bodies>;
const TABLES = [
  ["events", "seq"],
  ["items", "id"],
  ["explanations", "rank"],
] as const;
const stored = (db: Db, at: number) =>
  TABLES.filter(([t]) => at >= 3 || t !== "explanations").map(([t, k]) => bodies(db, t, k));

/** The projection's own rows: what the SQL copied from the bodies. */
const projected = (db: Db) =>
  [
    "SELECT id, status, store_adapter, store_key, seq, scope, owner, class, valid_from, valid_to, ttl_expires, content_digest, retired_by, sensitivity, category FROM items ORDER BY id",
    "SELECT item_id, pos, holder, class, expires FROM item_grants ORDER BY item_id, pos",
    "SELECT scope, class, status, sensitivity, category, n FROM item_counts ORDER BY scope, class, status",
    "SELECT item_id, n FROM read_counts ORDER BY item_id",
    "SELECT seq, event_id, max_ts, items, unkeyed FROM projection_head",
    "SELECT item_id, scope, sealed FROM item_text_rows ORDER BY item_id",
  ].map((sql) =>
    db
      .prepare(sql)
      .all()
      .map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? null]))),
  );

const READER: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["team:x"],
  source: "user",
};

test("the escapes no column holds are told from text that only looks like them", () => {
  for (const [text, odd] of [
    [LONE, true],
    ["\ude00", true],
    [`\ude00${LONE}`, true],
    ["\u0000", true],
    ["\\\u0000", true],
    ["\u{1f600}", false],
    ["\\ud83d", false],
    ["\\\\u0000", false],
    [`\\ud83d ${LONE}`, true],
    ["plain", false],
  ] as const)
    expect([text, unreadableEscape(JSON.stringify({ text }))]).toEqual([text, odd]);
  // A pair another writer escaped is a whole character.
  expect(unreadableEscape('"\\ud83d\\ude00"')).toBe(false);
  expect(unreadableEscape('"\\uD83D\\uDE00\\uD83D"')).toBe(true);
});

forEachBackend((backend) => {
  describe(`an older log with text a JSON reader refuses, on ${backend.name}`, () => {
    for (const at of [1, 3, 13, 16])
      test(`as migration ${at} left it: upgraded, each body as it was, read by the plane`, async () => {
        const db = backend.open();
        const ids = laidTo(db, at, true);
        const before = stored(db, at);
        if (at === 16) {
          // A labelled item, schema version 2, which migration 17 reads.
          const [k, body] = (before[1] as Rows)[0] as Rows[number];
          const labelled = JSON.stringify({
            ...JSON.parse(body),
            sensitivity: "private",
            category: "general",
            schema_version: 2,
          });
          db.prepare("UPDATE items SET body = ? WHERE id = ?").run(labelled, k);
          before[1]?.splice(0, 1, [k, labelled]);
        }
        const rest = MIGRATIONS.filter((m) => m.id > at).map((m) => m.id);
        expect(migrate(db)).toEqual(rest);

        // Each body: what was stored, with migration 4's fields alone.
        const versioned = (table: number, body: string) => {
          if (at >= 4) return body;
          const b = JSON.parse(body);
          b.schema_version = 1;
          if (b.item) b.item.schema_version = 1;
          if (table === 0 && b.op === "read") b.item_ids = at >= 3 ? ids : [];
          return b;
        };
        for (const [t, rows] of stored(db, at).entries())
          for (const [i, [k, body]] of rows.entries()) {
            const [was, text] = (before[t] as Rows)[i] as Rows[number];
            expect(k).toBe(was);
            const want = versioned(t, text);
            expect(typeof want === "string" ? body : JSON.parse(body)).toEqual(want);
          }
        expect(() => db.prepare("SELECT count(*) FROM bodies_aside").get()).toThrow();

        // A plain row is what it is in a log without them.
        const other = backend.open();
        laidTo(other, at, false);
        migrate(other);
        const last = (d: Db) => bodies(d, "items", "id").slice(-PLAIN);
        expect(last(db)).toEqual(last(other));

        // The columns, the grants, the counts and the index: a replay's, to a row.
        if (at < 16) {
          const upgraded = projected(db);
          // Before migration 4 a Postgres log's bodies are rewritten as jsonb, whose text a
          // rebuild does not write, odd ids or none.
          if (at >= 4 || db.dialect === "sqlite")
            expect(verifyProjection(db)).toMatchObject({ first: null, verdict: "OK" });
          rebuild(db);
          expect(upgraded).toEqual(projected(db));
        } else
          expect(
            db.prepare("SELECT sensitivity, category FROM items WHERE id = ?").get(id(1)),
          ).toMatchObject({ sensitivity: "private", category: "general" });

        let n = 0;
        const plane = createPlane({
          db,
          adapter: createFakeAdapter({ search: false }),
          policy: testPolicy(),
          newId: () => id(900_000 + ++n),
          retrieval: { pipeline: "index" },
        });
        const live = ids.slice(0, -1);
        const read = await plane.read(READER, { at: AT });
        expect(read.items.map((i) => i.id).sort()).toEqual(live);
        for (const [i, [, over]] of ODD.entries()) {
          const got = read.items.find((r) => r.id === id(i + 1));
          expect(got?.content).toEqual(over.content);
          if (over.owner !== undefined) expect(got?.owner).toBe(over.owner);
        }
        const guard = await plane.guard(READER, { question: "amber", k: 50, at: AT });
        expect(guard.items.map((i) => i.id).sort()).toEqual(live);
        // An owner whom only an item names takes that item with them.
        for (const [k, [, over]] of ODD.entries()) {
          if (over.owner === undefined) continue;
          const own: Actor = { ...READER, id: over.owner as string };
          const out = await plane.export(own, AT);
          expect(out.rows.map((r) => r.item.id)).toEqual([id(k + 1)]);
        }
        // No one is given another's item for a name cut short.
        for (const who of ["person:w", "person:a", "person:g", "person:p"]) {
          const alone: Actor = { ...READER, id: who, memberships: [] };
          expect((await plane.read(alone, { at: AT })).items).toEqual([]);
          expect((await plane.guard(alone, { question: "amber", at: AT })).items).toEqual([]);
        }
      }, 120_000);

    test("a body that is no JSON at all still stops the upgrade, and nothing of it is kept", () => {
      const db = backend.open();
      laidDown(db, 13, true);
      db.prepare("UPDATE items SET body = ? WHERE id = ?").run('{"id": "\\ud83d', id(1));
      expect(() => migrate(db)).toThrow();
      expect(() => db.prepare("SELECT count(*) FROM bodies_aside").get()).toThrow();
      expect(db.prepare("SELECT max(id) AS id FROM schema_migrations").get()?.id).toBe(13);
    });
  });
});
