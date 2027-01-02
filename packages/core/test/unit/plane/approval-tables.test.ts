// redaction and under erasure.mode shred:
//
// - `approval_events` finds, on random logs, the list a scan of every event
//   gives, whatever wrote the events: this schema version's, a version 0 log's
//   rewritten body, a cut's rolled-up and sealed segments, an erasure's
//   redacted ones, and text a database's JSON reader refuses;
// - `former_contents` gives, for every item of those logs, the confirmations
//   and the duplicate the scan of the scope's writes gives;
// - both are functions of the events: a replay makes the same rows, and so
//   does the fill of a log from before them, a page at a time, stopped
//   anywhere and begun again, with the scans answering meanwhile;
// - no former content of an erased item is left, nor of sealed words of an
//   offboarded person, and no digest equals a plain hash of what was said;
// - `log verify --projection` names a row missing, added or changed;
// - what another process writes is counted at once;
// - what a writer that does not know the tables puts in the log, one event or
//   many, between those of one that does, on two handles, is in the very next
//   answer, which then goes over the log; so is what a log cut back, restored
//   or rebuilt holds; and the fill brings the tables level again;
// - a write that changes no words and opens no request runs no statement on
//   either, and none costs a Postgres write a round trip.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { strictContentHash } from "../../../src/content-hash.ts";
import { keepDigestKey } from "../../../src/crypto/digest-key.ts";
import type { Db, Param } from "../../../src/db/db.ts";
import { MIGRATIONS, migrate, migrationText } from "../../../src/db/migrate.ts";
import { postgresWire } from "../../../src/db/postgres.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { allEvents, appendEvent, currentItems, rebuild } from "../../../src/events.ts";
import { itemById } from "../../../src/items.ts";
import { keepChain } from "../../../src/log/chain.ts";
import { verifyProjection } from "../../../src/log/projection-verify.ts";
import { rollupReads } from "../../../src/log/rollup.ts";
import { sealSegment } from "../../../src/log/segment.ts";
import {
  approvalsReady,
  onApprovalsBehind,
  refillApprovals,
} from "../../../src/plane/approval-events.ts";
import { fillApprovals } from "../../../src/plane/approval-fill.ts";
import { approvalQueue } from "../../../src/plane/approvals.ts";
import { duplicateIn, Evidence, writesByScan } from "../../../src/plane/evidence.ts";
import { formerKey } from "../../../src/plane/former-contents.ts";
import { offboard } from "../../../src/plane/offboard.ts";
import { requestsIn } from "../../../src/plane/request-events.ts";
import { createPlane, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../../../src/schema.ts";
import {
  type Backend,
  forEachBackend,
  freshSchema,
  openInSchema,
  postgresUrl,
} from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import { seedFor } from "../../generators.ts";
import { promote as promoteBefore } from "../../helpers/approvals-before/promote.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../../helpers/chain.ts";
import { writtenBefore } from "../../helpers/older-log.ts";
import { actor, POLICY } from "./former-policy.ts";
import { AT, id, item } from "./helpers.ts";

/** The migration, by its name: its number is written in db/migrate.ts alone. */
const MIGRATION = MIGRATIONS.find((m) =>
  m.name.includes("former contents"),
) as (typeof MIGRATIONS)[number];
const RUNS = 60;
const SCOPES = ["team:platform", "team:other", "person:dana"] as const;
const CONTENTS: MemoryItem["content"][] = [
  "the window is Tuesday",
  "the  window is\tTuesday",
  "the\uFEFFwindow is Tuesday",
  "The window is Tuesday",
  "two approvals",
];

interface World {
  db: Db;
  deps: PlaneDeps;
  policy: Policy;
}
/** A world whose store can be told to refuse every deletion. */
interface Store extends World {
  down: { store: boolean };
}
function open(
  backend: Backend,
  shred: boolean,
  keyed: boolean,
  migrations = MIGRATIONS,
  db: Db = backend.open(),
  from = 900_000,
  keys = shred ? fakeKeyProvider({ seed: "gv59d2-former" }) : undefined,
): Store {
  migrate(db, migrations);
  if (keyed) keepDigestKey(db, { newKey: () => new Uint8Array(32).fill(7) });
  const policy: Policy = shred ? { ...POLICY, erasure: { mode: "shred" } } : POLICY;
  let n = 0;
  const down = { store: false };
  const inner = createFakeAdapter();
  const deps: PlaneDeps = {
    db,
    adapter: Object.assign(Object.create(inner) as typeof inner, {
      delete: async (ref: Parameters<typeof inner.delete>[0]) => {
        if (down.store) throw new Error("the store is down");
        return inner.delete(ref);
      },
      deleteIf: async (...a: Parameters<NonNullable<typeof inner.deleteIf>>) => {
        if (down.store) throw new Error("the store is down");
        return (inner as Required<typeof inner>).deleteIf(...a);
      },
    }),
    policy,
    newId: () => id(from + ++n),
    ...(keys === undefined ? {} : { keyProvider: keys }),
  };
  // A handle seals and opens with the provider its plane was made with.
  createPlane(deps);
  return { down, db, deps, policy };
}

type Op =
  | {
      k: "write";
      n: number;
      who: string;
      scope: number;
      content: number;
      bump: boolean;
      episodic: boolean;
    }
  | { k: "promote"; n: number; who: string; org: boolean }
  | { k: "refuse"; n: number; who: string }
  | { k: "offboard"; fail: boolean }
  | { k: "read" };
const n = fc.integer({ min: 1, max: 7 });
const who = fc.constantFrom("ada", "bob", "dana", "omar");
const arbOp: fc.Arbitrary<Op> = fc.oneof(
  {
    weight: 10,
    arbitrary: fc.record({
      k: fc.constant("write" as const),
      n,
      who,
      scope: fc.integer({ min: 0, max: SCOPES.length - 1 }),
      content: fc.integer({ min: 0, max: CONTENTS.length - 1 }),
      bump: fc.boolean(),
      episodic: fc.boolean(),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({ k: fc.constant("promote" as const), n, who, org: fc.boolean() }),
  },
  { weight: 2, arbitrary: fc.record({ k: fc.constant("refuse" as const), n, who }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant("offboard" as const), fail: fc.boolean() }) },
  { weight: 1, arbitrary: fc.constant({ k: "read" as const }) },
);
const arbOps = fc.array(arbOp, { minLength: 6, maxLength: 30 });

async function play({ db, deps, down }: Store, ops: readonly Op[]): Promise<void> {
  const plane = createPlane(deps);
  for (const o of ops) {
    const was = "n" in o ? itemById(db, id(o.n)) : undefined;
    if (o.k === "write") {
      const scope = SCOPES[o.scope] as string;
      const by = actor(
        scope === "person:dana" ? "dana" : (was?.owner ?? `person:${o.who}`).slice(7),
      );
      await plane.write(
        by,
        {
          ...item(o.n),
          scope,
          owner: was?.owner ?? by.id,
          class: o.episodic ? "episodic" : "semantic",
          content: CONTENTS[o.content],
          version: was === undefined ? 1 : was.version + (o.bump ? 1 : 0),
          provenance: { ...item(o.n).provenance, actor: by.id },
        } as MemoryItem,
        AT,
      );
    } else if (o.k === "promote")
      await plane.promote(actor(o.who), id(o.n), o.org ? "org" : (was?.scope ?? "org"), AT, {
        review: true,
      });
    else if (o.k === "refuse") await plane.refuse(actor(o.who), id(o.n), "no", AT);
    else if (o.k === "read") await plane.read(actor("ada"), { text: "window", at: AT });
    else {
      down.store = o.fail;
      await offboard(deps, actor("dana"), { person: "person:dana", roles: [] }, AT).catch(() => {});
      down.store = false;
    }
  }
}

const rows = (db: Db) =>
  db
    .prepare(
      "SELECT seq, own, item_id, scope, digest, sealed FROM former_contents ORDER BY seq, own",
    )
    .all()
    .map((r) => ({
      seq: Number(r.seq),
      own: Number(r.own),
      item_id: String(r.item_id),
      scope: String(r.scope),
      digest: r.digest === null || r.digest === undefined ? null : String(r.digest),
      sealed: Number(r.sealed),
    }));

/**
 * What `act` does, done by an Engram that does not know the tables: the log and
 * the rest of its projection as it leaves them, the tables and their mark as
 * they were.
 */
async function asOlder(db: Db, act: () => Promise<unknown>): Promise<void> {
  const tables = {
    approval_events: "kind, key, seq, item_id",
    former_contents: "seq, own, item_id, scope, digest, sealed",
    approval_fill: "k, item_id, seq, upto",
  };
  const mark = () =>
    db.prepare("SELECT approvals FROM projection_head WHERE k = 0").get()?.approvals;
  const was = mark() ?? null;
  const kept = Object.entries(tables).map(
    ([t, c]) => [t, c, db.prepare(`SELECT ${c} FROM ${t}`).all()] as const,
  );
  await act();
  db.transaction(() => {
    for (const [t, c, held] of kept) {
      db.exec(`DELETE FROM ${t}`);
      const columns = c.split(", ");
      const put = db.prepare(
        `INSERT INTO ${t} (${c}) VALUES (${columns.map(() => "?").join(", ")})`,
      );
      for (const r of held) put.run(...columns.map((x) => (r[x] ?? null) as Param));
    }
    db.prepare("UPDATE projection_head SET approvals = ? WHERE k = 0").run(was as Param);
  });
}

/** `db`, telling `on` of each statement before it runs. */
function hooked(db: Db, on: (sql: string) => void): Db {
  return {
    ...db,
    dialect: db.dialect,
    exec: (sql) => {
      on(sql);
      return db.exec(sql);
    },
    transaction: (fn, options) => db.transaction(fn, options),
    close: () => {},
    prepare: (sql) => {
      const s = db.prepare(sql);
      const told =
        <A extends unknown[], R>(run: (...a: A) => R) =>
        (...a: A) => {
          on(sql);
          return run(...a);
        };
      return {
        run: told((...p: Param[]) => s.run(...p)),
        get: told((...p: Param[]) => s.get(...p)),
        all: told((...p: Param[]) => s.all(...p)),
      };
    },
  };
}

/** Empties the tables as the migration leaves them, its note `last` events short of the log's end. */
function emptied(db: Db, last = 0): void {
  db.transaction(() => {
    refillApprovals(db);
    db.prepare("UPDATE approval_fill SET upto = upto - ?").run(last);
  });
}

/** Where the queue's events stand, as kept. */
const places = (db: Db) =>
  db
    .prepare("SELECT kind, key, seq, item_id FROM approval_events ORDER BY kind, key, seq")
    .all()
    .map((r) => [String(r.kind), String(r.key), Number(r.seq), String(r.item_id)]);

/** Each item's confirmations and duplicate, as asked now and as a scan of the scope's writes says. */
function compared({ db, deps }: World): { former: number } {
  let former = 0;
  const items = currentItems(db);
  const status = new Map(items.map((i) => [i.id, i.status]));
  for (const i of items) {
    const evidence = new Evidence(deps, AT);
    const scan = (writesByScan(db, i.scope).get(strictContentHash(i.content)) ?? [])
      .map((w) => ({ ...w, status: status.get(w.item_id) ?? "retired" }))
      .filter((w) => w.status === "active" || w.item_id === i.id);
    const asked = evidence
      .confirmations(i)
      .filter((w) => w.status === "active" || w.item_id === i.id);
    expect(asked, `item ${i.id}`).toEqual(scan);
    for (const w of scan) {
      const now = items.find((x) => x.id === w.item_id) as MemoryItem;
      if (now.scope !== i.scope || strictContentHash(now.content) !== strictContentHash(i.content))
        former++;
    }
    for (const scope of [...SCOPES, "org"])
      expect(evidence.duplicate(i, scope, "semantic")).toBe(duplicateIn(db, i, scope, "semantic"));
  }
  return { former };
}

/** The list by the index, against the queue of every event. */
function listed({ db, policy }: World, later = AT): number {
  const all = approvalQueue(policy, allEvents(db), later);
  let found = 0;
  for (const scope of [...SCOPES, "org"]) {
    const want = all.filter((r) => r.scope === scope);
    expect(requestsIn(db, policy, { scopes: [scope] }, later).requests).toEqual(want);
    expect(
      requestsIn(db, policy, { scopes: [scope], standing: true }, later).requests.filter(
        (r) => r.state === "pending",
      ),
    ).toEqual(want.filter((r) => r.state === "pending"));
    found += want.length;
  }
  return found;
}

/** A log as it was before the migration, which is then applied to it. */
function migratedNow(db: Db): void {
  db.exec("DROP TABLE approval_events");
  db.exec("DROP TABLE former_contents");
  db.exec("DROP TABLE approval_fill");
  db.exec("ALTER TABLE projection_head DROP COLUMN approvals");
  db.prepare("DELETE FROM schema_migrations WHERE id = ?").run(MIGRATION.id);
  expect(migrate(db)).toEqual([MIGRATION.id]);
}

forEachBackend((backend) => {
  for (const shred of [false, true])
    describe(shred ? "under shred" : "under redaction", () => {
      const NAME = `the list, the confirmations and the duplicates are the scans', and the rows a replay's (${shred})`;
      test(NAME, async () => {
        const seen = { former: 0, requests: 0, rows: 0, places: 0, erased: 0 };
        await fc.assert(
          fc.asyncProperty(arbOps, fc.boolean(), async (ops, keyed) => {
            const w = open(backend, shred, keyed);
            try {
              await play(w, ops);
              expect(formerKey(w.db)).not.toBeUndefined();
              seen.former += compared(w).former;
              seen.requests += listed(w);
              const live = rows(w.db);
              seen.rows += live.length;
              // Nothing of an erased item, nor of sealed words nobody can open now.
              const gone = new Set(
                allEvents(w.db).flatMap((e) =>
                  e.policy_id === "engram/offboard/erase" ? [e.item_id as string] : [],
                ),
              );
              seen.erased += gone.size;
              for (const r of live) {
                if (itemById(w.db, r.item_id) === undefined) expect(gone).not.toContain(r.item_id);
                if (keyed) expect(r.digest).toMatch(/^hmac-sha256:/);
              }
              const plain = CONTENTS.flatMap((c) => {
                const strict = strictContentHash(c);
                return [strict, `sha256:${createHash("sha256").update(strict).digest("hex")}`];
              });
              for (const r of live) expect(plain).not.toContain(r.digest);
              const verified = verifyProjection(w.db);
              expect(verified.first, JSON.stringify(verified.first)).toBeNull();
              const kept = places(w.db);
              seen.places += kept.length;
              rebuild(w.db);
              expect(rows(w.db)).toEqual(live);
              expect(places(w.db)).toEqual(kept);
            } finally {
              w.db.close();
            }
          }),
          { numRuns: backend.runs(RUNS), seed: seedFor(NAME) },
        );
        for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(0);
      }, 600_000);

      const FILL = `a log from before the table is filled a page at a time, stopped and begun again (${shred})`;
      test(FILL, async () => {
        let stopped = 0;
        await fc.assert(
          fc.asyncProperty(
            arbOps,
            arbOps,
            fc.boolean(),
            fc.integer({ min: 1, max: 5 }),
            fc.integer({ min: 0, max: 4 }),
            async (ops, more, keyed, size, pages) => {
              const w = open(backend, shred, keyed);
              try {
                await play(w, ops);
                migratedNow(w.db);
                // Stopped after some pages: the scan answers, as before the table.
                const first = fillApprovals(w.db, { pages, rows: size });
                if (!first.done) stopped++;
                expect(approvalsReady(w.db)).toBe(first.done);
                expect(formerKey(w.db) === undefined).toBe(!first.done);
                compared(w);
                listed(w);
                // The log goes on, an erasure with it, before the rest is filled.
                await play(w, more);
                expect(verifyProjection(w.db).first).toBeNull();
                expect(fillApprovals(w.db, { rows: size }).done).toBe(true);
                compared(w);
                const filled = rows(w.db);
                const kept = places(w.db);
                expect(verifyProjection(w.db).first).toBeNull();
                rebuild(w.db);
                expect(rows(w.db)).toEqual(filled);
                expect(places(w.db)).toEqual(kept);
              } finally {
                w.db.close();
              }
            },
          ),
          { numRuns: backend.runs(RUNS), seed: seedFor(FILL) },
        );
        expect(stopped).toBeGreaterThan(5);
      }, 600_000);
    });

  for (const shred of [false, true]) {
    const OLDER = `a writer that does not know the tables is seen by the next answer${shred ? ", under shred" : ""}`;
    test(OLDER, async () => {
      const seen = { behind: 0, level: 0, stayed: 0, erased: 0 };
      const arbTurns = fc.array(
        fc.record({
          older: fc.boolean(),
          second: fc.boolean(),
          ops: fc.array(arbOp, { minLength: 1, maxLength: 6 }),
          pages: fc.integer({ min: 0, max: 3 }),
        }),
        { minLength: 2, maxLength: 7 },
      );
      await fc.assert(
        fc.asyncProperty(arbTurns, fc.boolean(), async (turns, keyed) => {
          const [a, b] = backend.pair();
          const first = open(backend, shred, keyed, MIGRATIONS, a);
          const keys = first.deps.keyProvider as ReturnType<typeof fakeKeyProvider> | undefined;
          const worlds = [
            first,
            open(backend, shred, false, MIGRATIONS, b, 950_000, keys),
          ] as const;
          try {
            for (const t of turns) {
              const w = worlds[t.second ? 1 : 0];
              const [was, events] = [approvalsReady(first.db), allEvents(first.db).length];
              if (t.older) await asOlder(w.db, () => play(w, t.ops));
              else await play(w, t.ops);
              const wrote = allEvents(first.db).length > events;
              // Level only where it was, and nothing was written around it.
              expect(approvalsReady(first.db)).toBe(was && !(t.older && wrote));
              if (wrote && !approvalsReady(first.db)) seen[t.older ? "behind" : "stayed"]++;
              for (const x of worlds) {
                compared(x);
                listed(x);
              }
              if (t.pages > 0) fillApprovals(w.db, { pages: t.pages, rows: 3 });
              if (approvalsReady(first.db)) seen.level++;
              compared(first);
              listed(first);
            }
            expect(fillApprovals(worlds[1].db, { rows: 4 }).done).toBe(true);
            expect(approvalsReady(first.db)).toBe(true);
            compared(first);
            listed(first);
            const [kept, said] = [places(first.db), rows(first.db)];
            expect(verifyProjection(first.db).first).toBeNull();
            // As a replay holds them, whatever it holds at a time (projection-rows.ts).
            for (const held of [
              undefined,
              { events: 1, items: 1 },
              { events: 3, items: 2, reads: 2 },
            ]) {
              rebuild(first.db, held === undefined ? {} : { held });
              expect(approvalsReady(first.db)).toBe(true);
              expect(places(first.db)).toEqual(kept);
              expect(rows(first.db)).toEqual(said);
            }
            if (allEvents(first.db).some((e) => e.policy_id === "engram/offboard/erase"))
              seen.erased++;
          } finally {
            a.close();
            b.close();
          }
        }),
        { numRuns: backend.runs(RUNS), seed: seedFor(OLDER), endOnFailure: true },
      );
      for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(0);
    }, 600_000);
  }

  test("one event written around the tables is in the next answer, and no append after it hides it", async () => {
    const w = open(backend, false, true);
    const plane = createPlane(w.deps);
    const dana = actor("dana");
    const hold = (k: number) =>
      plane.write(dana, item(k, { scope: dana.id, owner: dana.id, content: `held ${k}` }), AT);
    const waiting = async () => (await plane.approvals(dana, AT)).map((r) => r.item_id);
    await hold(1);
    expect(approvalsReady(w.db)).toBe(true);
    let told = 0;
    const end = onApprovalsBehind(w.db, () => told++);
    await asOlder(w.db, () => hold(2));
    expect(told).toBe(0);
    expect(await waiting()).toEqual([id(1), id(2)]);
    expect(told).toBeGreaterThan(0);
    // The mark stays where it was under later appends that keep their own rows.
    await hold(3);
    await plane.read(dana, { at: AT });
    expect(approvalsReady(w.db)).toBe(false);
    expect(await waiting()).toEqual([id(1), id(2), id(3)]);
    expect(places(w.db).map((p) => p[3])).toEqual([id(1), id(3)]);
    expect(fillApprovals(w.db)).toEqual({ done: true, pages: 1 });
    expect(await waiting()).toEqual([id(1), id(2), id(3)]);
    expect(places(w.db).map((p) => p[3])).toEqual([id(1), id(2), id(3)]);
    end();
    await hold(4);
    expect(approvalsReady(w.db)).toBe(true);
  });

  test("a log cut back, restored or with its projection made elsewhere is gone over again", async () => {
    const w = open(backend, false, true);
    const plane = createPlane(w.deps);
    const dana = actor("dana");
    const hold = (k: number, content = `held ${k}`, version = 1) =>
      plane.write(dana, item(k, { scope: dana.id, owner: dana.id, content, version }), AT);
    for (const k of [1, 2, 3]) await hold(k);
    // The tables and the log's later events lost together: an older copy of the
    // events put back beside newer tables, then written to by the older Engram
    // up to the very length it had.
    const kept = { places: places(w.db), rows: rows(w.db) };
    const last = allEvents(w.db).at(-1) as MemoryEvent;
    const cut = () => {
      w.db.prepare("DELETE FROM events WHERE seq = ?").run(last.seq);
      w.db.prepare("DELETE FROM items WHERE id = ?").run(last.item_id);
      w.db.exec("DELETE FROM projection_head WHERE k = 1");
    };
    cut();
    expect(approvalsReady(w.db)).toBe(false);
    listed(w);
    await asOlder(w.db, () => hold(7));
    expect(allEvents(w.db)).toHaveLength(3);
    expect(places(w.db)).toEqual(kept.places);
    expect(approvalsReady(w.db)).toBe(false);
    expect((await plane.approvals(dana, AT)).map((r) => r.item_id)).toEqual([id(1), id(2), id(7)]);
    expect(fillApprovals(w.db, { rows: 2 }).done).toBe(true);
    expect(places(w.db).map((p) => p[3])).toEqual([id(1), id(2), id(7)]);
    listed(w);
    compared(w);
    // A log whose head row is gone is gone over, and its fill ends without one; the next append writes it.
    w.db.exec("DELETE FROM projection_head WHERE k = 0");
    expect(fillApprovals(w.db)).toEqual({ done: false, pages: 0 });
    listed(w);
    rebuild(w.db);
    expect(approvalsReady(w.db)).toBe(true);
    // A rebuild by the older Engram: a new head, which says nothing of the tables.
    await hold(1, "said anew", 2);
    w.db.exec("UPDATE projection_head SET approvals = NULL");
    expect(approvalsReady(w.db)).toBe(false);
    listed(w);
    compared(w);
    expect(fillApprovals(w.db, { rows: 2 }).done).toBe(true);
    compared(w);
    const filled = [places(w.db), rows(w.db)];
    rebuild(w.db);
    expect([places(w.db), rows(w.db)]).toEqual(filled);
    expect(verifyProjection(w.db).first).toBeNull();
  });

  test.runIf(backend.name === "sqlite")(
    "a backup taken before, restored and written to by either Engram, answers as its events do",
    async () => {
      const dir = mkdtempSync(join(tmpdir(), "engram-restored-"));
      const [path, backup] = [join(dir, "log.sqlite"), join(dir, "backup.sqlite")];
      const on = (at: string, from: number) =>
        open(backend, false, true, MIGRATIONS, openSqlite(at), from);
      const w = on(path, 900_000);
      const dana = actor("dana");
      const hold = (x: World, k: number) =>
        createPlane(x.deps).write(dana, item(k, { scope: dana.id, owner: dana.id }), AT);
      await hold(w, 1);
      w.db.exec(`VACUUM INTO '${backup.replaceAll("\\", "/")}'`);
      await hold(w, 2);
      w.db.close();
      const back = on(backup, 950_000);
      expect(approvalsReady(back.db)).toBe(true);
      expect(listed(back)).toBe(1);
      await hold(back, 3);
      expect(approvalsReady(back.db)).toBe(true);
      expect(listed(back)).toBe(2);
      await asOlder(back.db, () => hold(back, 4));
      expect(approvalsReady(back.db)).toBe(false);
      expect(listed(back)).toBe(3);
      expect(fillApprovals(back.db).done).toBe(true);
      expect(listed(back)).toBe(3);
      back.db.close();
    },
  );

  test("an offboarding whose store fails keeps the key, and what was said under it counts as the log says", async () => {
    for (const filled of [false, true]) {
      const w = open(backend, true, true);
      const plane = createPlane(w.deps);
      const dana = actor("dana");
      const say = (k: number, scope: string, version = 1) =>
        plane.write(
          dana,
          item(k, { scope, owner: dana.id, content: "the window is Tuesday", version }),
          AT,
        );
      await say(5, dana.id);
      await say(5, "team:platform", 2);
      await say(1, dana.id);
      await plane.promote(dana, id(1), dana.id, AT, { review: true });
      w.down.store = true;
      const partial = await offboard(w.deps, dana, { person: dana.id, roles: [] }, AT);
      expect(partial.reason).not.toContain("shredded");
      if (filled) {
        emptied(w.db);
        expect(fillApprovals(w.db, { rows: 2 }).done).toBe(true);
      }
      expect(approvalsReady(w.db)).toBe(true);
      const kept = itemById(w.db, id(1)) as MemoryItem;
      const said = new Evidence(w.deps, AT).confirmations(kept).map((c) => c.item_id);
      expect(said).toEqual(
        (writesByScan(w.db, dana.id).get(strictContentHash(kept.content)) ?? []).map(
          (c) => c.item_id,
        ),
      );
      expect(said).toContain(id(1));
      expect(rows(w.db).some((r) => r.sealed === 1 && r.item_id === id(5))).toBe(true);
      // Once the store answers, the key goes and what was sealed under it with it.
      w.down.store = false;
      const whole = await offboard(w.deps, dana, { person: dana.id, roles: [] }, AT);
      expect(whole.reason).toContain("shredded");
      expect(rows(w.db).filter((r) => r.sealed === 1)).toEqual([]);
      const now = rows(w.db);
      emptied(w.db);
      expect(fillApprovals(w.db, { rows: 2 }).done).toBe(true);
      expect(rows(w.db)).toEqual(now);
      expect(verifyProjection(w.db).first).toBeNull();
    }
  });

  test("a list or a decision another process empties the tables under is read again from the log", async () => {
    const [a, b] = backend.pair();
    const w = open(backend, false, true, MIGRATIONS, a);
    const other = open(backend, false, false, MIGRATIONS, b, 950_000);
    const dana = actor("dana");
    for (let k = 1; k <= 4; k++)
      await createPlane(w.deps).write(
        dana,
        item(k, { scope: dana.id, owner: dana.id, content: "the same words" }),
        AT,
      );
    await createPlane(w.deps).write(
      dana,
      item(4, { scope: dana.id, owner: dana.id, content: "other words", version: 2 }),
      AT,
    );
    let emptyIt = false;
    let emptiedUnder = 0;
    const seen = hooked(a, (sql) => {
      if (
        !emptyIt ||
        !/FROM approval_events WHERE|JOIN approval_events a|FROM former_contents/.test(sql)
      )
        return;
      emptyIt = false;
      emptiedUnder++;
      other.db.transaction(() => refillApprovals(other.db));
    });
    const deps = { ...w.deps, db: seen };
    const list = () => requestsIn(seen, w.policy, { scopes: [dana.id] }, AT).requests;
    const said = () => new Evidence(deps, AT).confirmations(itemById(a, id(1)) as MemoryItem);
    const active = () => said().filter((c) => c.status === "active" || c.item_id === id(1));
    for (const ask of [list, active]) {
      const want = ask();
      expect(want.length).toBeGreaterThan(0);
      emptyIt = true;
      expect(ask()).toEqual(want);
      expect(approvalsReady(a)).toBe(false);
      expect(fillApprovals(b).done).toBe(true);
    }
    expect(emptiedUnder).toBe(2);
  });

  test("nor is one lost that a rebuild from a snapshot empties and a fill completes between two statements of it", async () => {
    const [a, b] = backend.pair();
    migrate(a);
    keepChain(a, seededKeeper(3));
    const w = open(backend, false, false, MIGRATIONS, a);
    const other = open(backend, false, false, MIGRATIONS, b, 950_000);
    const dana = actor("dana");
    const say = (k: number, content: string, version = 1) =>
      createPlane(w.deps).write(
        dana,
        item(k, { scope: dana.id, owner: dana.id, content, version }),
        AT,
      );
    for (const k of [1, 2]) await say(k, "the same words");
    await say(2, "other words", 2);
    await createPlane(w.deps).read(dana, { at: AT });
    const cut = { at: AT, signer: fixedSigner(), verify: ed25519Check, write: () => {} };
    expect(rollupReads(a, cut).n).not.toBeNull();
    let step = 0;
    const seen = hooked(a, (sql) => {
      if (
        step === 1 &&
        /FROM approval_events WHERE|JOIN approval_events a|FROM former_contents/.test(sql)
      ) {
        step = 2;
        expect(rebuild(other.db).from).toBe("snapshot");
        expect(approvalsReady(other.db)).toBe(false);
      } else if (step === 2) {
        step = 3;
        expect(fillApprovals(other.db).done).toBe(true);
      }
    });
    const list = () => requestsIn(seen, w.policy, { scopes: [dana.id] }, AT).requests;
    const said = () =>
      new Evidence({ ...w.deps, db: seen }, AT)
        .confirmations(itemById(a, id(1)) as MemoryItem)
        .filter((c) => c.status === "active" || c.item_id === id(1));
    for (const ask of [list, said]) {
      const want = ask();
      expect(want.length).toBeGreaterThan(0);
      step = 1;
      expect(ask()).toEqual(want);
      expect(step).toBe(3);
      expect(approvalsReady(a)).toBe(true);
    }
  });

  test("a stop at any statement of an append or of a page leaves nothing half done, and the next one goes on", async () => {
    const w = open(backend, true, true);
    const plane = createPlane(w.deps);
    const dana = actor("dana");
    const put = (k: number, version: number, scope: string, db = w.db) =>
      createPlane({ ...w.deps, db }).write(
        dana,
        item(k, { scope, owner: dana.id, content: `words ${k} ${version}`, version }),
        AT,
      );
    for (let k = 1; k <= 3; k++)
      for (const version of [1, 2])
        for (const [n, scope] of [
          [k, dana.id],
          [k + 10, "team:platform"],
        ] as const)
          await put(n, version, scope);
    await plane.promote(dana, id(1), dana.id, AT, { review: true });
    const dump = () => [places(w.db), rows(w.db), allEvents(w.db).length] as const;
    const stopping = (at: number) => {
      let n = 0;
      let armed = false;
      const db = hooked(w.db, () => {
        // No statement after it runs either: the process is gone.
        if (armed && ++n >= at) throw new Error("stopped");
      });
      createPlane({ ...w.deps, db });
      armed = true;
      return db;
    };
    // An append: a held rewrite, which writes both tables, stopped inside its transaction.
    const before = dump();
    let stops = 0;
    for (let at = 1; ; at++) {
      const bad = stopping(at);
      let done = false;
      try {
        w.db.transaction(() => {
          appendEvent(bad, {
            id: id(980_000),
            ts: AT,
            op: "write",
            item_id: id(2),
            actor: dana.id,
            scope_from: null,
            scope_to: dana.id,
            decision: "allow",
            reason: "planted",
            policy_id: "test/write",
            item: item(2, { scope: dana.id, owner: dana.id, content: "a third", version: 3 }),
            schema_version: 1,
          });
          done = true;
          throw new Error("taken back");
        });
      } catch {
        stops++;
      }
      expect(dump(), `append stopped at ${at}`).toEqual(before);
      expect(approvalsReady(w.db)).toBe(true);
      if (done) break;
    }
    expect(stops).toBeGreaterThan(5);
    // A page of the fill, by item and in the log's order.
    let stoppedPages = 0;
    for (let at = 1; ; at++) {
      emptied(w.db, 5);
      let stopped = false;
      try {
        fillApprovals(stopping(at), { rows: 3 });
      } catch {
        stopped = true;
        stoppedPages++;
      }
      expect(fillApprovals(w.db, { rows: 4 }).done).toBe(true);
      expect(dump(), `page stopped at ${at}`).toEqual(before);
      if (!stopped) break;
    }
    expect(stoppedPages).toBeGreaterThan(20);
  }, 300_000);

  test("two processes fill one log at once, while thousands of rows are imported into it", async () => {
    const [a, b] = backend.pair();
    const w = open(backend, false, true, MIGRATIONS, a);
    open(backend, false, false, MIGRATIONS, b, 950_000);
    const dana = actor("dana");
    const held = (from: number, to: number, version: number) =>
      a.transaction(() => {
        for (let k = from; k < to; k++)
          appendEvent(a, {
            id: id(500_000 + version * 10_000 + k),
            ts: AT,
            op: "write",
            item_id: id(k),
            actor: "import:person:dana",
            scope_from: null,
            scope_to: dana.id,
            decision: "allow",
            reason: "imported",
            policy_id: "test/write",
            item: item(k, {
              scope: dana.id,
              owner: dana.id,
              content: `row ${k} ${version}`,
              version,
              status: "candidate",
            }),
            schema_version: 1,
          });
      });
    held(1, 1_001, 1);
    emptied(a);
    let turns = 0;
    for (let k = 1_001; ; turns++) {
      const one = fillApprovals(turns % 2 === 0 ? a : b, { pages: 1, rows: 100 });
      if (k < 3_001) {
        held(k, k + 250, 1);
        held(k, k + 50, 2);
        k += 250;
      } else if (one.done) break;
      expect(turns).toBeLessThan(200);
    }
    const kept = [places(a), rows(a)];
    expect(kept.map((x) => x?.length)).toEqual([3_400, 400]);
    expect(listed(w)).toBe(3_400);
    rebuild(a);
    expect([places(a), rows(a)]).toEqual(kept);
  }, 300_000);

  test("a log an older Engram filled is migrated after stops at each part of it, and filled after others", async () => {
    const w = open(
      backend,
      false,
      true,
      MIGRATIONS.filter((m) => m.id < MIGRATION.id),
    );
    const plane = createPlane(w.deps);
    const dana = actor("dana");
    for (let k = 1; k <= 6; k++) {
      await plane.write(dana, item(k, { scope: dana.id, owner: dana.id, content: `a ${k}` }), AT);
      await plane.write(
        dana,
        item(k, { scope: dana.id, owner: dana.id, content: `b ${k}`, version: 2 }),
        AT,
      );
    }
    const want = await plane.approvals(dana, AT);
    const parts = migrationText(MIGRATION, w.db.dialect)
      .split(";")
      .filter((x) => x.trim() !== "");
    for (let k = 1; k <= parts.length; k++) {
      expect(() =>
        w.db.transaction(() => {
          for (const p of parts.slice(0, k)) w.db.exec(p);
          throw new Error("stopped");
        }),
      ).toThrow("stopped");
      expect(await plane.approvals(dana, AT)).toEqual(want);
    }
    const since = MIGRATIONS.filter((m) => m.id >= MIGRATION.id).map((m) => m.id);
    expect(migrate(w.db)).toEqual(since);
    for (let done = false; !done; done = fillApprovals(w.db, { pages: 1, rows: 5 }).done)
      expect(await plane.approvals(dana, AT)).toEqual(want);
    expect(await plane.approvals(dana, AT)).toEqual(want);
    listed(w);
    compared(w);
    expect(verifyProjection(w.db).first).toBeNull();
  });

  test("an event an edited log holds that is no object stops neither the fill nor an answer by the tables", async () => {
    for (const body of ["null", "5", '"text"', "[]", "{"]) {
      const w = open(backend, false, true);
      const plane = createPlane(w.deps);
      const dana = actor("dana");
      for (const k of [1, 2])
        await plane.write(dana, item(k, { scope: dana.id, owner: dana.id }), AT);
      w.db.prepare("UPDATE events SET body = ? WHERE seq = 0").run(body);
      // By item, then in the log's order.
      for (const last of [0, 2]) {
        emptied(w.db, last);
        expect(fillApprovals(w.db, { rows: 1 }).done, body).toBe(true);
        expect(places(w.db).map((p) => p[3])).toEqual([id(2)]);
      }
    }
  });

  test("requests whose events a cut rolled up or sealed are found as before", async () => {
    const db = backend.open();
    migrate(db);
    keepChain(db, seededKeeper(3));
    const provider = fakeKeyProvider({ seed: "gv59d2-cuts" });
    const policy: Policy = { ...POLICY, erasure: { mode: "shred" } };
    let ids = 0;
    const deps: PlaneDeps = {
      db,
      adapter: createFakeAdapter(),
      policy,
      newId: () => id(900_000 + ++ids),
      keyProvider: provider,
    };
    const w = { db, deps, policy };
    const plane = createPlane(deps);
    const dana = actor("dana");
    const held = (k: number) =>
      plane.write(dana, item(k, { scope: dana.id, owner: dana.id, content: `held ${k}` }), AT);
    for (let k = 1; k <= 4; k++) {
      await held(k);
      await plane.read(dana, { at: AT });
    }
    await plane.promote(dana, id(1), dana.id, AT, { review: true });
    await plane.refuse(dana, id(2), "no", AT);
    const cut = { at: AT, signer: fixedSigner(), verify: ed25519Check, write: () => {} };
    const before = requestsIn(db, policy, { scopes: [dana.id] }, AT).requests;
    expect(before.map((r) => r.state)).toEqual(["approved", "denied", "pending", "pending"]);
    expect(rollupReads(db, cut).n).not.toBeNull();
    expect(sealSegment(db, { ...cut, policy }).n).not.toBeNull();
    expect(requestsIn(db, policy, { scopes: [dana.id] }, AT).requests).toEqual(before);
    listed(w);
    // And one that opens after the cut, on an item sealed in it.
    await held(5);
    await plane.promote(dana, id(1), "org", AT);
    listed(w);
    compared(w);
  });

  test("a request is found by a body a version 0 log's migration rewrote", async () => {
    const w = open(backend, false, false);
    const plane = createPlane(w.deps);
    const dana = actor("dana");
    await plane.write(dana, item(1, { scope: dana.id, owner: dana.id }), AT);
    const [e] = allEvents(w.db);
    // As jsonb::text writes it: a space after each colon and comma (migration 4 on Postgres).
    const spaced = JSON.stringify(e).replaceAll('":', '": ').replaceAll(',"', ', "');
    expect(spaced).toContain('"status": "candidate"');
    w.db.prepare("UPDATE events SET body = ? WHERE seq = 0").run(spaced);
    expect(listed(w)).toBe(1);
  });

  test("no word a person may write stops the migration, the fill, the list or an approval", async () => {
    // A surrogate without its pair, the character zero, and what looks like an escape and is none.
    const ODD = [
      "\ud83d",
      "\udc00 alone",
      "a\u0000b",
      "C:\\users\\u0000",
      "\\",
      '\\"status":"candidate"',
      "\\\ud83d",
    ];
    const w = open(backend, false, true);
    const plane = createPlane(w.deps);
    const dana = actor("dana");
    const own = { scope: dana.id, owner: dana.id };
    // Deeper than SQLite's own reader goes: a record nested 1,005 times.
    let deep: unknown = "end";
    for (let k = 0; k < 1_005; k++) deep = { in: deep };
    // Which only a log older than card GV72 holds: the write gate refuses it now.
    const sunk = { deep } as MemoryItem["content"];
    for (const it of [
      item(1, { ...own, content: sunk }),
      item(2, { ...own, content: sunk, lineage: [id(1)] }),
      item(3, { ...own, content: sunk }),
    ])
      writtenBefore(w.db, w.deps.newId, { ...it, status: "candidate" }, dana.id);
    await plane.promote(dana, id(2), dana.id, AT, { review: true });
    for (const [i, odd] of ODD.entries()) {
      const base = 10 * (i + 1);
      await plane.write(dana, item(base, { ...own, content: `note ${odd}` }), AT);
      await plane.write(dana, item(base + 1, { ...own, content: odd }), AT);
      await plane.write(dana, item(base + 1, { ...own, content: `${odd} again`, version: 2 }), AT);
      await plane.write(
        dana,
        item(base + 2, { ...own, provenance: { ...item(1).provenance, ref: `doc/${odd}` } }),
        AT,
      );
      await plane.write(dana, item(base + 3, { ...own, lineage: [id(base)] }), AT);
      await plane.refuse(dana, id(base + 2), `no: ${odd}`, AT);
      await plane.promote(dana, id(base + 3), dana.id, AT, { review: true });
    }
    const asked = async () => ({
      list: await plane.approvals(dana, AT),
      one: await plane.approvals(dana, AT, [id(10)]),
      sunk: await plane.approvals(dana, AT, [id(1), id(3)]),
      others: await plane.approvals(actor("ada"), AT),
    });
    const before = await asked();
    expect(before.list.filter((r) => r.state === "pending").length).toBeGreaterThan(5);
    // Each promoted item names the first of its set, whose request that closed.
    expect(before.one).toMatchObject([{ state: "approved" }]);
    expect(before.sunk).toMatchObject([{ state: "approved" }, { state: "pending" }]);
    expect(before.others).toEqual([]);
    compared(w);
    listed(w);
    const kept = rows(w.db);
    migratedNow(w.db);
    expect(await asked()).toEqual(before);
    expect(fillApprovals(w.db, { rows: 3 }).done).toBe(true);
    expect(rows(w.db)).toEqual(kept);
    expect(await asked()).toEqual(before);
    compared(w);
    listed(w);
    expect(verifyProjection(w.db).first).toBeNull();
    const act = await plane.promote(dana, id(11), dana.id, AT, { review: true });
    expect(act.event.decision, act.event.reason).toBe("allow");
  });

  test("log verify --projection names a row missing, added or changed", async () => {
    const w = open(backend, false, true);
    const plane = createPlane(w.deps);
    const ada = actor("ada");
    const say = (k: number, content: string, version: number) =>
      plane.write(ada, item(k, { owner: ada.id, content, version }), AT);
    await say(1, "one", 1);
    await say(1, "two", 2);
    await say(2, "a\uFEFFb", 1);
    const [first, second] = rows(w.db);
    expect(rows(w.db)).toHaveLength(2);
    expect(verifyProjection(w.db)).toMatchObject({ verdict: "OK", rows: { former_contents: 2 } });
    // The queue's places: a held write of ada's own, one row, taken away, moved and doubled.
    await plane.write(ada, item(3, { owner: ada.id, scope: ada.id, content: "held" }), AT);
    const [place] = places(w.db);
    expect(places(w.db)).toHaveLength(1);
    for (const sql of [
      "DELETE FROM approval_events",
      "UPDATE approval_events SET key = 'team:other'",
      `INSERT INTO approval_events (kind, key, seq, item_id) VALUES ('from', '${id(1)}', 0, '${id(2)}')`,
    ]) {
      w.db.exec(sql);
      const v = verifyProjection(w.db);
      expect([v.verdict, v.first?.table]).toEqual(["DIFFERS", "approval_events"]);
      w.db.exec("DELETE FROM approval_events");
      w.db
        .prepare("INSERT INTO approval_events (kind, key, seq, item_id) VALUES (?, ?, ?, ?)")
        .run(...(place as [string, string, number, string]));
      expect(verifyProjection(w.db).verdict).toBe("OK");
    }
    const tampered = (sql: string, column: string) => {
      const kept = rows(w.db);
      w.db.exec(sql);
      const v = verifyProjection(w.db);
      expect(v.verdict).toBe("DIFFERS");
      expect(v.first).toMatchObject({ table: "former_contents", column });
      w.db.exec("DELETE FROM former_contents");
      for (const r of kept)
        w.db
          .prepare(
            "INSERT INTO former_contents (seq, own, item_id, scope, digest, sealed) VALUES (?, ?, ?, ?, ?, ?)",
          )
          .run(r.seq, r.own, r.item_id, r.scope, r.digest, r.sealed);
      expect(verifyProjection(w.db).verdict).toBe("OK");
    };
    tampered(`DELETE FROM former_contents WHERE seq = ${first?.seq}`, "row");
    tampered(`DELETE FROM former_contents WHERE seq = ${second?.seq}`, "row");
    tampered(
      `INSERT INTO former_contents (seq, own, item_id, scope, digest, sealed) VALUES (0, 0, '${id(1)}', 'team:platform', NULL, 0)`,
      "row",
    );
    tampered(`UPDATE former_contents SET scope = 'team:other' WHERE seq = ${first?.seq}`, "scope");
    tampered(
      `UPDATE former_contents SET digest = '${second?.digest}' WHERE seq = ${first?.seq}`,
      "digest",
    );
  });

  test("what an evicted item once said confirms as it did before the table, and an erasure leaves none of it", async () => {
    const said = async (gone: "active" | "evict" | "retire") => {
      const w = open(backend, false, true);
      const plane = createPlane(w.deps);
      const say = (k: number, name: string, over: Partial<MemoryItem> = {}) =>
        plane.write(
          actor(name),
          item(k, {
            owner: `person:${name}`,
            class: "episodic",
            content: "the window is Tuesday",
            provenance: { ...item(k).provenance, actor: `person:${name}` },
            ...over,
          } as Partial<MemoryItem>),
          AT,
        );
      await say(1, "ada");
      await say(2, "bob");
      await say(3, "omar");
      // Bob's item says something else now, and is then taken out of use.
      await say(2, "bob", { content: "something else", version: 2 });
      if (gone !== "active")
        appendEvent(w.db, {
          id: id(800_001),
          ts: AT,
          op: gone,
          item_id: id(2),
          actor: "person:bob",
          scope_from: "team:platform",
          scope_to: null,
          decision: "allow",
          reason: "over budget",
          policy_id: "test/retention/team",
          schema_version: 1,
        });
      return w;
    };
    for (const [gone, n] of [
      ["active", 3],
      ["evict", 2],
      ["retire", 2],
    ] as const) {
      const [is, was] = [await said(gone), await said(gone)];
      expect(
        rows(is.db).map((r) => r.item_id),
        gone,
      ).toEqual([id(2)]);
      const now = await createPlane(is.deps).promote(actor("ada"), id(1), "team:platform", AT);
      const then = await promoteBefore(was.deps, actor("ada"), id(1), "team:platform", AT);
      expect(JSON.stringify(now), gone).toBe(JSON.stringify(then));
      expect(now.event.reason, gone).toContain(`${n} `);
      expect(now.event.decision, gone).toBe(n === 3 ? "allow" : "deny");
      compared(is);
    }
    // Dana's own item, rewritten and then erased with her scope.
    const w = open(backend, false, true);
    const plane = createPlane(w.deps);
    const dana = actor("dana");
    const own = { scope: dana.id, owner: dana.id };
    await plane.write(dana, item(1, { ...own, content: "one" }), AT);
    await plane.write(dana, item(1, { ...own, content: "two", version: 2 }), AT);
    expect(rows(w.db)).toHaveLength(1);
    await offboard(w.deps, dana, { person: dana.id, roles: [] }, AT);
    expect(rows(w.db)).toEqual([]);
  });

  test("a log keyed after it was written holds no plain digest of what was said, and is filled again", async () => {
    const w = open(backend, false, false);
    const plane = createPlane(w.deps);
    const ada = actor("ada");
    await plane.write(ada, item(1, { owner: ada.id, content: "one" }), AT);
    await plane.write(ada, item(1, { owner: ada.id, content: "two", version: 2 }), AT);
    expect(rows(w.db)[0]?.digest).toMatch(/^sha256:/);
    keepDigestKey(w.db, { newKey: () => new Uint8Array(32).fill(9) });
    expect(rows(w.db)).toEqual([]);
    expect(formerKey(w.db)).toBeUndefined();
    compared(w);
    fillApprovals(w.db);
    expect(rows(w.db)[0]?.digest).toMatch(/^hmac-sha256:/);
    compared(w);
  });

  test("what another process rewrites or refuses is counted at once", async () => {
    const child = async (...what: string[]) => {
      const file = fileURLToPath(new URL("../../db/former-writer.ts", import.meta.url));
      const { stdout } = await promisify(execFile)(process.execPath, [file, ...where, ...what]);
      expect(stdout.trim()).toMatch(/^allow /);
    };
    const schema = freshSchema();
    const path = join(mkdtempSync(join(tmpdir(), "engram-former-")), "log.sqlite");
    const where =
      backend.name === "sqlite" ? ["sqlite", path] : ["postgres", postgresUrl() as string, schema];
    const db =
      backend.name === "sqlite" ? openSqlite(path) : openInSchema(postgresUrl() as string, schema);
    try {
      migrate(db);
      let ids = 0;
      const deps: PlaneDeps = {
        db,
        adapter: createFakeAdapter(),
        policy: POLICY,
        newId: () => id(900_000 + ++ids),
      };
      const plane = createPlane(deps);
      const say = (k: number, name: string, over: Partial<MemoryItem> = {}) => {
        const by = actor(name);
        return plane.write(
          by,
          item(k, {
            owner: by.id,
            class: "episodic",
            content: "the window is Tuesday",
            provenance: { ...item(k).provenance, actor: by.id },
            ...over,
          } as Partial<MemoryItem>),
          AT,
        );
      };
      for (const [k, name] of [
        [1, "ada"],
        [2, "bob"],
        [3, "omar"],
      ] as const)
        await say(k, name);
      const count = () =>
        new Evidence(deps, AT).confirmations(itemById(db, id(1)) as MemoryItem).length;
      expect(count()).toBe(3);
      // Rewritten elsewhere, bob's old words still count, by today's rule; the item says others now.
      await child("rewrite", "2");
      expect(itemById(db, id(2))?.content).toBe("something else");
      expect(count()).toBe(3);
      compared({ db, deps, policy: POLICY });
      const promoted = await plane.promote(actor("ada"), id(1), "team:platform", AT);
      expect(promoted.event.reason).toContain("3 confirmations");
      // A request refused elsewhere closes the version here, with nothing kept that says otherwise.
      const dana = actor("dana");
      await say(9, "ada", { scope: "person:ada", class: "semantic" });
      expect(await plane.approvals(actor("ada"), AT)).toMatchObject([{ state: "pending" }]);
      await child("refuse", "9");
      expect(await plane.approvals(actor("ada"), AT)).toMatchObject([{ state: "denied" }]);
      expect(await plane.approvals(dana, AT)).toEqual([]);
    } finally {
      db.close();
    }
  }, 60_000);

  test("a write that changes no words runs no statement on it, and a rewrite waits for none", async () => {
    const raw =
      backend.name === "postgres"
        ? openInSchema(postgresUrl() as string, freshSchema())
        : backend.open();
    migrate(raw);
    const ran: string[] = [];
    const db: Db = {
      ...raw,
      dialect: raw.dialect,
      exec: (sql) => raw.exec(sql),
      transaction: (fn, options) => raw.transaction(fn, options),
      close: () => raw.close(),
      prepare: (sql) => {
        ran.push(sql);
        return raw.prepare(sql);
      },
    };
    let ids = 0;
    const plane = createPlane({
      db,
      adapter: createFakeAdapter(),
      policy: POLICY,
      newId: () => id(900_000 + ++ids),
    });
    const ada = actor("ada");
    const write = async (k: number, over: Partial<MemoryItem>) => {
      ran.length = 0;
      const trips = postgresWire(raw)?.roundTrips ?? 0;
      const { event } = await plane.write(ada, item(k, { owner: ada.id, ...over }), AT);
      expect(event.decision, event.reason).toBe("allow");
      const kept = ran.filter((s) => /former_contents|approval_/.test(s));
      return { kept, trips: (postgresWire(raw)?.roundTrips ?? 0) - trips };
    };
    await write(1, { content: "one" });
    await write(1, { content: "two", version: 2 });
    expect((await write(2, { content: "one" })).kept).toEqual([]);
    const same = await write(1, { content: "two", version: 3, confidence: 0.8 });
    expect(same.kept).toEqual([]);
    const other = await write(1, { content: "three", version: 4 });
    expect(other.kept).toHaveLength(1);
    expect(other.trips).toBe(same.trips);
    raw.close();
  });

  test("the list and the confirmations seek their indexes, before and after statistics", async () => {
    const w = open(backend, false, false);
    const plane = createPlane(w.deps);
    const ada = actor("ada");
    for (let k = 1; k <= 400; k++) {
      await plane.write(
        ada,
        item(k, {
          owner: ada.id,
          content: `note ${k}`,
          scope: k % 40 === 0 ? ada.id : "team:platform",
        }),
        AT,
      );
      if (k % 2 === 0)
        await plane.write(ada, item(k, { owner: ada.id, content: `again ${k}`, version: 2 }), AT);
    }
    // More of the table than a planner reads whole for want of anything better.
    const many = Array.from({ length: 5_000 }, (_, k) => ({ s: 100_000 + k, d: `d${k}` }));
    w.db
      .prepare(
        w.db.dialect === "sqlite"
          ? "INSERT INTO former_contents SELECT json_extract(value, '$.s'), 0, 'x', 'team:other', json_extract(value, '$.d'), 0 FROM json_each(?)"
          : "INSERT INTO former_contents SELECT CAST(v ->> 's' AS bigint), 0, 'x', 'team:other', v ->> 'd', 0 FROM jsonb_array_elements(CAST(? AS text)::jsonb) AS t(v)",
      )
      .run(JSON.stringify(many));
    const far = many.map(({ s }) => ({ s, k: `team:far${s % 50}` }));
    w.db
      .prepare(
        w.db.dialect === "sqlite"
          ? "INSERT INTO approval_events SELECT 'open', json_extract(value, '$.k'), json_extract(value, '$.s'), 'x' FROM json_each(?)"
          : "INSERT INTO approval_events SELECT 'open', v ->> 'k', CAST(v ->> 's' AS bigint), 'x' FROM jsonb_array_elements(CAST(? AS text)::jsonb) AS t(v)",
      )
      .run(JSON.stringify(far));
    const asked: { sql: string; params: Param[] }[] = [];
    const seen: Db = {
      dialect: w.db.dialect,
      exec: (sql) => w.db.exec(sql),
      transaction: (fn, options) => w.db.transaction(fn, options),
      close: () => {},
      prepare: (sql) => {
        const s = w.db.prepare(sql);
        const note = (params: Param[]) => asked.push({ sql, params });
        return {
          run: (...p) => {
            note(p);
            return s.run(...p);
          },
          get: (...p) => {
            note(p);
            return s.get(...p);
          },
          all: (...p) => {
            note(p);
            return s.all(...p);
          },
        };
      },
    };
    requestsIn(seen, w.policy, { scopes: [ada.id, "team:platform"] }, AT);
    const evidence = new Evidence({ ...w.deps, db: seen }, AT);
    const one = itemById(w.db, id(1)) as MemoryItem;
    evidence.confirmations(one);
    evidence.authors(one);
    evidence.duplicate(one, "team:platform", "semantic");
    const plan = ({ sql, params }: (typeof asked)[number]) =>
      w.db
        .prepare(`${w.db.dialect === "sqlite" ? "EXPLAIN QUERY PLAN" : "EXPLAIN"} ${sql}`)
        .all(...params)
        .map((r) => String(r.detail ?? r["QUERY PLAN"]));
    for (const when of ["before", "after"]) {
      if (when === "after") w.db.exec("ANALYZE");
      const plans = asked
        .filter((a) => /\bFROM\b/.test(a.sql) && !/pg_tables|sqlite_master/.test(a.sql))
        .map((a) => ({ sql: a.sql, plan: plan(a) }));
      for (const p of plans)
        for (const line of p.plan)
          expect(line, `${when} statistics: ${p.sql}\n${p.plan.join("\n")}`).not.toMatch(
            /Seq Scan on (events|items|former_contents|approval_events)\b|^SCAN (e|p|i|a|events|items|former_contents|approval_events)\b/,
          );
      const text = plans.flatMap((p) => p.plan).join("\n");

      expect(text).toMatch(/approval_events_pkey|approval_events|SEARCH a USING PRIMARY KEY/);
      expect(text).toContain("former_contents_digest");
    }
  });
});
