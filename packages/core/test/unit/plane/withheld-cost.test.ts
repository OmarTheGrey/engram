// Card GV49 (the re-review of card GV3, point 2): a withhold in force made
// every read load the whole of the reader's reach, every body, to decide what
// it keeps back (`live` read whole, O(reach)). Only a facet row reads an
// item's content, and only of an item its person owns in their own scope, so
// a read now loads those bodies alone: an item withhold or a pause costs no
// body, a facet withhold its person's own items. What is kept back is the
// same, which the TW11 suites and the invariants hold.
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import type { Db, Statement } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { appendEvent } from "../../../src/events.ts";
import { createPlane } from "../../../src/plane.ts";
import { loadPreset } from "../../../src/policy/load.ts";
import type { MemoryItem } from "../../../src/schema.ts";

const AT = "2026-11-02T09:00:00Z";
const TEAM = 200;
const uuid = (n: number) => `01970000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const OWNER: Actor = {
  id: "person:p0",
  level: "person",
  memberships: ["person:p0", "team:t0"],
  source: "user",
};
const READER: Actor = {
  id: "person:p1",
  level: "person",
  memberships: ["person:p1", "team:t0"],
  source: "user",
};

function item(n: number, scope: string, owner: string, over: Partial<MemoryItem> = {}): MemoryItem {
  return {
    id: uuid(n),
    class: "semantic",
    scope,
    owner,
    content: `note ${n} about the launch`,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: owner },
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

/** A Db counting the item bodies read by id lists (the reach's whole loads). */
function counting(db: Db) {
  let bodies = 0;
  const wrapped: Db = {
    dialect: db.dialect,
    exec: (sql) => db.exec(sql),
    transaction: (fn) => db.transaction(fn),
    close: () => db.close(),
    prepare(sql): Statement {
      const s = db.prepare(sql);
      const byIds = /FROM items WHERE id IN \(SELECT value FROM json_each/.test(sql);
      return {
        run: (...p) => s.run(...p),
        get: (...p) => s.get(...p),
        all: (...p) => {
          const rows = s.all(...p);
          if (byIds) bodies += rows.length;
          return rows;
        },
      };
    },
  };
  return { db: wrapped, bodies: () => bodies, reset: () => (bodies = 0) };
}

async function seeded() {
  const raw = openSqlite(":memory:");
  migrate(raw);
  raw.transaction(() => {
    let seq = 0;
    const write = (it: MemoryItem) =>
      appendEvent(raw, {
        id: uuid(1_000_000 + seq++),
        ts: "2026-11-01T09:00:00Z",
        op: "write",
        item_id: it.id,
        actor: it.owner,
        scope_from: null,
        scope_to: it.scope,
        decision: "allow",
        reason: "seeded",
        policy_id: "seed/write",
        item: it,
        schema_version: 1,
      });
    for (let i = 0; i < TEAM; i++) write(item(i, "team:t0", i % 2 === 0 ? OWNER.id : READER.id));
    // The owner's own items, each granted to the reader.
    for (let i = 0; i < 5; i++)
      write(
        item(TEAM + i, OWNER.id, OWNER.id, {
          grants: [{ to: READER.id, class: "semantic", mode: "read" }],
        }),
      );
    write(
      item(TEAM + 5, OWNER.id, OWNER.id, {
        content: { facet: "projects", key: "current", value: "the launch" },
        grants: [{ to: READER.id, class: "semantic", mode: "read" }],
      }),
    );
  });
  const c = counting(raw);
  let n = 0;
  const plane = createPlane({
    db: c.db,
    adapter: createFakeAdapter({ search: false }),
    policy: loadPreset("medium"),
    newId: () => uuid(5_000_000 + ++n),
  });
  return { plane, c };
}

test("an item withhold in force costs a by-id read no body of the reach, and keeps the item back", async () => {
  const { plane, c } = await seeded();
  expect((await plane.withhold(OWNER, { item_id: uuid(TEAM) }, AT)).event.decision).toBe("allow");
  c.reset();
  const got = await plane.readById(READER, uuid(1), { at: AT });
  expect(got.items.map((i) => i.id)).toEqual([uuid(1)]);
  // Before card GV49 every item the reader reaches was read whole: 205 bodies.
  expect(c.bodies()).toBe(0);
  // The withheld item is out of reach: an unknown id.
  expect((await plane.readById(READER, uuid(TEAM), { at: AT })).items).toEqual([]);
});

test("a facet withhold in force reads no team item whole, and keeps back the facet's item alone", async () => {
  const { plane, c } = await seeded();
  expect((await plane.withhold(OWNER, { facet: "projects" }, AT)).event.decision).toBe("allow");
  c.reset();
  await plane.readById(READER, uuid(1), { at: AT });
  // The owner's own items reach the reader through grants, so they come
  // whole with the reach; no team item is read whole.
  expect(c.bodies()).toBe(0);
  expect((await plane.readById(READER, uuid(TEAM + 5), { at: AT })).items).toEqual([]);
  expect((await plane.readById(READER, uuid(TEAM), { at: AT })).items).toHaveLength(1);
});

test("a read with a text under an item withhold loads the candidates, not the reach", async () => {
  const { plane, c } = await seeded();
  await plane.withhold(OWNER, { item_id: uuid(TEAM + 1) }, AT);
  c.reset();
  const got = await plane.read(READER, { text: "note 7 about", at: AT });
  expect(got.items.map((i) => i.id)).toContain(uuid(7));
  expect(got.items.map((i) => i.id)).not.toContain(uuid(TEAM + 1));
  // Without a store search every item is matched by its content, so each is
  // read once (the contents at the snapshot); the withhold adds none.
  const withWithhold = c.bodies();
  const { plane: bare, c: c2 } = await seeded();
  c2.reset();
  await bare.read(READER, { text: "note 7 about", at: AT });
  expect(withWithhold).toBe(c2.bodies());
});
