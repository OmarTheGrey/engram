// Card GV59d6: a replay holds its rows and writes them many at a time
// (projection-rows.ts RowsHeld). The rows it leaves are, column for column and
// table for table, the ones the replay before the card left
// (helpers/replay-before.ts, a frozen copy, one event and one statement at a
// time), over:
//
// - generated logs of writes, versions, retirements, erasures, grants, labels
//   and reads, some then edited by hand (an event gone from the middle or the
//   tail, a body changed, a read naming what is no id), at bounds small enough
//   that every few events what is held is written and read again;
// - a workspace's own logs: with a digest key, under shred with a key provider
//   and on a handle that opens nothing, after an offboarding erased a person,
//   and from the snapshot of a rollup or a seal with a tail after it.
//
// The text index's row numbers on SQLite and each of its words are compared
// too, and the order the items' rows were made in. A replay that fails leaves
// what the log held, as the one before does.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { keepDigestKey } from "../../src/crypto/digest-key.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import {
  appendEvent,
  ERASURE_ID,
  projectInto,
  type RebuildOptions,
  rebuild,
} from "../../src/events.ts";
import { keepChain } from "../../src/log/chain.ts";
import { rollupReads } from "../../src/log/rollup.ts";
import { sealSegment } from "../../src/log/segment.ts";
import { createPlane, offboard, type PlaneDeps } from "../../src/plane.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../../src/schema.ts";
import { forEachBackend, logEmptier } from "../db/backends.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import {
  arbEventInput,
  arbGrant,
  arbId,
  arbTimestamp,
  type EventInput,
  seedFor,
} from "../generators.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../helpers/chain.ts";
import { projectIntoBefore, rebuildBefore } from "../helpers/replay-before.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";

const RUNS = Number(process.env.ENGRAM_REPLAY_RUNS ?? 60);

/** Every row of the projection, as stored. */
function rowsOf(db: Db): Record<string, unknown[]> {
  const all = (sql: string) =>
    db
      .prepare(sql)
      .all()
      .map((r) => ({ ...r }));
  const sqlite = db.dialect === "sqlite";
  if (sqlite)
    db.exec(
      "CREATE VIRTUAL TABLE IF NOT EXISTS temp.words USING fts5vocab(main, item_text, 'instance')",
    );
  return {
    items: all("SELECT * FROM items ORDER BY id"),
    made: sqlite ? all("SELECT id FROM items ORDER BY rowid") : [],
    grants: all("SELECT * FROM item_grants ORDER BY item_id, pos"),
    counts: all("SELECT * FROM item_counts ORDER BY scope, class, status, sensitivity, category"),
    reads: all("SELECT * FROM read_counts ORDER BY item_id"),
    // Without the marks of cards GV59d2 and GV59d4, which the replay before does not know: the first's
    // tables are compared at each bound with an append's by unit/plane/approval-tables.test.ts, the
    // second's with the whole log by property/timeline-tables.test.ts.
    head: all("SELECT * FROM projection_head").map(
      ({ approvals: _, timeline: _t, ...head }) => head,
    ),
    epoch: all("SELECT k, seq FROM reach_epoch"),
    text: all("SELECT * FROM item_text_rows ORDER BY item_id"),
    words: all(
      sqlite
        ? 'SELECT term, doc, "offset" FROM temp.words ORDER BY term, doc'
        : "SELECT posting, item_id FROM item_text ORDER BY posting, item_id",
    ),
  };
}

/** What `replay` leaves of the projection, or that it failed, with the log's rows as they then are. */
function after(db: Db, replay: () => { from: string; replayed: number }) {
  let report: unknown;
  try {
    const { from, replayed } = replay();
    report = { from, replayed };
  } catch {
    report = "failed";
  }
  return { report, rows: rowsOf(db) };
}

/** The replay before the card, then the new one at each of `bounds`: the same rows and the same report. */
function same(db: Db, bounds: RebuildOptions["held"][], options: RebuildOptions = {}) {
  const want = after(db, () => rebuildBefore(db, options));
  for (const held of bounds)
    expect(
      after(db, () => rebuild(db, { ...options, ...(held ? { held } : {}) })),
      JSON.stringify(held ?? "as it is"),
    ).toEqual(want);
  return want;
}

const TINY = { events: 1, items: 1 };
const SMALL = { events: 3, items: 2, reads: 2 };
/** A page of many events, whose items' bodies are more than may be held: about three of them. */
const FEW_CHARS = { events: 20, chars: 2000 };

/** An event of the generated logs: those of arbEventInput, versions with grants and labels, erasures, and reads that return items. */
const arbEvent = (ids: readonly string[]): fc.Arbitrary<EventInput> => {
  const one = fc.constantFrom(...ids);
  const plain = arbEventInput(ids);
  const richer = fc
    .record({
      e: plain,
      grants: fc.array(arbGrant, { maxLength: 3 }),
      sensitivity: fc.constantFrom(undefined, "private" as const, "sensitive" as const),
      ttl: fc.constantFrom(null, 60, 86_400),
    })
    .map(({ e, grants, sensitivity, ttl }) =>
      e.item
        ? {
            ...e,
            item: {
              ...e.item,
              grants,
              ttl,
              ...(sensitivity ? { sensitivity, schema_version: 2 as const } : {}),
            } as MemoryItem,
          }
        : e,
    );
  const erase = fc.record({ id: arbId, ts: arbTimestamp, item_id: one }).map(
    (e) =>
      ({
        ...e,
        op: "retire",
        decision: "allow",
        actor: "person:omar",
        reason: "erased",
        policy_id: ERASURE_ID,
        scope_from: "person:omar",
        scope_to: null,
        schema_version: 1,
      }) as EventInput,
  );
  const read = fc
    .record({
      ...{ id: arbId, ts: arbTimestamp },
      item_ids: fc.array(one, { maxLength: 6 }),
      item_id: fc.option(one, { nil: null }),
    })
    .map(
      (e) =>
        ({
          ...e,
          op: "read",
          decision: "allow",
          actor: "person:omar",
          reason: "read",
          policy_id: "p/read",
          scope_from: null,
          scope_to: null,
          schema_version: 1,
        }) as unknown as EventInput,
    );
  return fc.oneof(
    { weight: 6, arbitrary: richer },
    { weight: 2, arbitrary: erase },
    { weight: 3, arbitrary: read },
  );
};

/** An edit of the log by hand, after which a replay projects what it finds. */
const EDITS = {
  none: () => {},
  gap: (db: Db, k: number) => db.prepare("DELETE FROM events WHERE seq = ?").run(k),
  tail: (db: Db, k: number) => db.prepare("DELETE FROM events WHERE seq > ?").run(k),
  head: (db: Db, k: number) => db.prepare("DELETE FROM events WHERE seq < ?").run(k),
  "an item of another id": (db: Db, k: number) =>
    body(db, k, (e) => e.item && { item: { ...e.item, id: id(9_999) } }),
  // The review of card GV59d6: refused by the replay that held its rows, projected by the one before.
  "an id that is a number": (db: Db, k: number) =>
    body(db, k, (e) => e.item_id !== null && { item_id: 7 }),
  "an item whose id is a number": (db: Db, k: number) =>
    body(db, k, (e) => e.item && { item_id: 7, item: { ...e.item, id: 7 } }),
  "no item": (db: Db, k: number) => body(db, k, (e) => e.item && { item: null }),
  "an item without grants": (db: Db, k: number) =>
    body(db, k, (e) => e.item && { item: { ...e.item, grants: undefined } }),
  "an item in no scope": (db: Db, k: number) =>
    body(db, k, (e) => e.item && { item: { ...e.item, scope: null } }),
  // Two scopes and two ids that differ by a surrogate with no pair: one text in SQL, two in JavaScript.
  "scopes SQL holds as one": (db: Db) =>
    each(db, (e, n) => {
      const scope = `team:${n % 2 ? LOW : HIGH}`;
      return e.item && { item: { ...e.item, scope, class: "semantic", status: "active" } };
    }),
  "ids SQL holds as one": (db: Db) =>
    each(db, (e, n) => {
      if (!e.item_id) return null;
      const to = `item ${n % 2 ? LOW : HIGH}`;
      return { item_id: to, ...(e.item ? { item: { ...e.item, id: to } } : {}) };
    }),
  "a read of what is no id": (db: Db, k: number) =>
    body(db, k, (e) => e.op === "read" && { item_ids: [7, null, true, id(1), "x", id(1)] }),
} as const;

const [HIGH, LOW] = ["\ud800", "\udc00"];
/** Every event's body changed by `change`, which is given how many were before it. */
function each(db: Db, change: (e: MemoryEvent, n: number) => object | null | undefined | false) {
  for (const [n, r] of db.prepare("SELECT seq FROM events ORDER BY seq").all().entries())
    db.transaction(() => {
      const seq = Number(r.seq);
      const { body: text } = db.prepare("SELECT body FROM events WHERE seq = ?").get(seq) as {
        body: string;
      };
      const e = JSON.parse(text) as MemoryEvent;
      const to = JSON.stringify({ ...e, ...(change(e, n) || {}) });
      db.prepare("UPDATE events SET body = ? WHERE seq = ?").run(to, seq);
    });
}

function body(db: Db, k: number, change: (e: MemoryEvent) => object | null | undefined | false) {
  for (const r of db.prepare("SELECT seq, body FROM events WHERE seq >= ? ORDER BY seq").all(k)) {
    const e = JSON.parse(String(r.body)) as MemoryEvent;
    const to = change(e);
    if (!to) continue;
    db.prepare("UPDATE events SET body = ? WHERE seq = ?").run(
      JSON.stringify({ ...e, ...to }),
      Number(r.seq),
    );
    return;
  }
}

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "role:lead", "team:core"],
  source: "user",
};
const LEE = { ...DANA, id: "person:lee", memberships: ["person:lee", "role:lead", "team:core"] };
const LATER = "2026-10-26T12:00:00Z";
const signer = fixedSigner();

/** A log a workspace makes: writes, versions, grants, reads, retention; then what `then` does. */
async function workspace(
  db: Db,
  mode: "redact" | "shred",
  then: (w: { deps: PlaneDeps; policy: Policy; cut(kind: "rollup" | "seal"): void }) => unknown,
) {
  migrate(db);
  keepChain(db, seededKeeper(7));
  const policy = {
    ...testPolicy({
      retention: [{ scope: "team", class: "semantic", ttl: null, budget: 3, eviction: "utility" }],
    }),
    ...(mode === "shred" ? { erasure: { mode } } : {}),
  } as Policy;
  let n = 0;
  const deps: PlaneDeps = {
    ...{ db, policy, adapter: createFakeAdapter(), newId: () => id(700_000 + ++n) },
    ...(mode === "shred" ? { keyProvider: fakeKeyProvider({ seed: "replay" }) } : {}),
  };
  keepDigestKey(db, {
    newKey: () => new Uint8Array(32).fill(9),
    ...(deps.keyProvider ? { provider: deps.keyProvider } : {}),
  });
  const plane = createPlane(deps);
  const act = async () => {
    for (let k = 0; k < 6; k++)
      for (const [actor, scope] of [
        [DANA, "person:dana"],
        [LEE, "person:lee"],
        [DANA, "team:core"],
        [LEE, "role:lead"],
      ] as const) {
        const peer = actor === DANA ? LEE.id : DANA.id;
        await plane.write(
          actor,
          item(++n, {
            ...{ scope, owner: actor.id, content: `note ${n % 5} release ΟΔΟΣ ${scope}` },
            provenance: {
              ...{ kind: "user", ref: "doc/1", actor: actor.id },
              hash: `sha256:${"ab".repeat(32)}`,
            },
            grants:
              scope.startsWith("person:") && k % 2 === 0
                ? [{ to: peer, class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" }]
                : [],
          } as Partial<MemoryItem>),
          AT,
        );
        await plane.read(actor, { at: AT, text: "release note" });
      }
    await plane.retain(DANA, "team:core", AT);
  };
  await act();
  const options = { at: AT, signer, verify: ed25519Check, write: () => undefined };
  await then({
    ...{ deps, policy },
    cut(kind) {
      if (kind === "seal") sealSegment(db, { ...options, policy });
      else rollupReads(db, options);
    },
  });
  await act();
}

const leave = (deps: PlaneDeps) =>
  offboard(
    deps,
    DANA,
    { person: DANA.id, roles: [{ scope: "role:lead", successor: LEE.id }] },
    LATER,
  );

forEachBackend((backend) => {
  describe("a replay's rows", () => {
    test("are those of the replay before the card over any log, edited ones among them", () => {
      const db = backend.open();
      migrate(db);
      const empty = logEmptier(db);
      const edits = Object.keys(EDITS) as (keyof typeof EDITS)[];
      const seen = new Map<string, number>();
      const name = "a replay's rows, held or not";
      fc.assert(
        fc.property(
          fc
            .uniqueArray(arbId, { minLength: 1, maxLength: 5 })
            .chain((ids) => fc.array(arbEvent(ids), { minLength: 1, maxLength: 40 })),
          fc.constantFrom(...edits),
          fc.nat({ max: 39 }),
          (events, edit, at) => {
            empty();
            events.forEach((e, i) => {
              appendEvent(db, { ...e, id: `${e.id.slice(0, 24)}${String(i).padStart(12, "0")}` });
            });
            if (edit === "none") {
              const kept = rowsOf(db);
              const { rows } = same(db, [undefined]);
              // An item erased and made again is made later in neither.
              expect(rows).toEqual(kept);
            }
            EDITS[edit](db, at % events.length);
            const { report } = same(db, [undefined, TINY, SMALL, FEW_CHARS]);
            const what = `${edit}${report === "failed" ? ", failed" : ""}`;
            seen.set(what, (seen.get(what) ?? 0) + 1);
          },
        ),
        { seed: seedFor(`${name} ${backend.name}`), numRuns: backend.runs(RUNS * 4) },
      );
      for (const e of edits)
        expect(
          [...seen.keys()].some((k) => k.startsWith(e)),
          `${e}: ${[...seen]}`,
        ).toBe(true);
      db.close();
    }, 300_000);

    test("are those of the replay before the card where SQL holds two texts as one", () => {
      const db = backend.open();
      migrate(db);
      for (let n = 0; n < 8; n++) {
        const it = item(n + 1, { scope: "team:core", content: `note ${n}` } as Partial<MemoryItem>);
        appendEvent(db, {
          ...{ id: id(500 + n), ts: AT, op: "write", decision: "allow", actor: "person:omar" },
          ...{ item_id: it.id, item: it, reason: "r", policy_id: "p/write", schema_version: 1 },
          ...{ scope_from: null, scope_to: "team:core" },
        } as EventInput);
      }
      EDITS["scopes SQL holds as one"](db);
      const { report, rows } = same(db, [undefined, TINY, SMALL, FEW_CHARS]);
      expect(report).toEqual({ from: "events", replayed: 8 });
      expect(rows.counts).toEqual([expect.objectContaining({ scope: "team:\ufffd", n: 8 })]);
      EDITS["ids SQL holds as one"](db);
      expect(same(db, [undefined, TINY, SMALL, FEW_CHARS]).rows.items).toHaveLength(1);
      db.close();
    }, 60_000);

    test.each([
      ["a digest key", "redact", () => {}],
      ["sealed content", "shred", () => {}],
      ["an erased person", "redact", (w) => leave(w.deps)],
      ["a shredded person", "shred", (w) => leave(w.deps)],
      ["a rollup's snapshot and a tail", "redact", (w) => w.cut("rollup")],
      ["a seal's snapshot and a tail", "shred", (w) => w.cut("seal")],
    ] as [string, "redact" | "shred", Parameters<typeof workspace>[2]][])(
      "are those of the replay before the card on a workspace's log: %s",
      async (what, mode, then) => {
        const [db, other] = backend.pair();
        await workspace(db, mode, then);
        const kept = rowsOf(db);
        const bounds = [undefined, TINY, SMALL, FEW_CHARS];
        const whole = same(db, bounds, { snapshots: false });
        // The projection an append kept is what a replay leaves, but for the order of its rows.
        expect({ ...whole.rows, made: [] }).toEqual({ ...kept, made: [] });
        const cut = same(db, bounds);
        expect(cut.report).toMatchObject({
          from: what.includes("snapshot") ? "snapshot" : "events",
        });
        // A handle that opens no key: its digests are left for one that does.
        const shut = same(other, bounds, { snapshots: false });
        const open = (r: unknown) => (r as { unkeyed: number }).unkeyed === 0;
        expect(open(shut.rows.head?.[0]), "a wrapped key does not open without its provider").toBe(
          mode === "redact",
        );
        same(other, bounds);
        same(db, bounds);

        // The copy a check makes (log/projection-verify.ts), of one log on the other.
        const [was, now] = [openSqlite(":memory:"), openSqlite(":memory:")];
        for (const c of [was, now]) migrate(c);
        const key = (kept.head as { digest_key: string }[])[0]?.digest_key ?? null;
        projectIntoBefore(was, db, key);
        projectInto(now, db, key);
        expect(rowsOf(now)).toEqual(rowsOf(was));
        for (const c of [was, now, other, db]) c.close();
      },
      120_000,
    );
  });
});
