// Card GV51: a guard's work grows with what changed since the asker's reach
// was last resolved, not with the whole reach, at each of its three places,
// shown by counted work (elements of a row list touched, rows returned by
// the Db, lists built), never by a clock. On SQLite and embedded Postgres:
//
// 1. Under the lock (GV50 item 6): a reach served again with no change
//    touches no element of its row list (a counting proxy over the list),
//    and with one change touches only what a binary search for the change
//    touches; the lookup it offers answers as the list it stands for.
// 2. A guard on the text index builds no list of the reach under the lock; a
//    plain read builds one.
// 3. At resolve (GV50 proposal 2), with the carry on (setPrincipalCarry):
//    after a write the asker's snapshot is brought forward from its shell,
//    reading rows proportional to the change, and equals the reach read
//    whole; a shell holds no content; a rebuild, a log cut back below the
//    shell's head and a carry past its budget each read the reach whole
//    instead. With the carry off, the default, a write drops the snapshot,
//    and the miss costs the same whatever was written out of reach (card
//    GV8's timing parity), which a carry's would not.
// 4. Scope slices (GV50 proposal 3): a second asker of a shared scope builds
//    its snapshot without reading that scope's rows again.
//    Since card GV59d1 a guard on the text index resolves no reach
//    (guard-hits-work.test.ts), so 3 and 4 run on a plane without it, whose
//    guards and reads the snapshot still serves.
// 5. Over seeded sequences of writes, moves, grant changes, guards on the
//    text index and plain reads, a log with snapshots, a log without and a
//    log on card GV3's unindexed reads (no lookup, the pool listed) answer,
//    explain and record byte for byte alike.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { type Db, forwardSnapshot, type Statement } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { rebuild } from "../../../src/events.ts";
import {
  projectedTotal,
  reachFrom,
  reachRows,
  reachWork,
  readableScopes,
} from "../../../src/items.ts";
import {
  CARRY_EVENTS_MIN,
  principalStats,
  resolvePrincipal,
  setPrincipalCarry,
  setPrincipalSnapshots,
} from "../../../src/plane/principal.ts";
import { type Actor, createPlane, type Plane, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { UNINDEXED, useProjectionReads } from "../../helpers/projection.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const POLICY: Policy = testPolicy();

const READER: Actor = {
  id: "person:r",
  level: "person",
  memberships: ["person:r", "team:a"],
  source: "user",
};
const SECOND: Actor = {
  id: "person:s",
  level: "person",
  memberships: ["person:s", "team:a"],
  source: "user",
};
const WRITER: Actor = {
  id: "person:w",
  level: "person",
  memberships: ["person:w", "team:a", "team:b"],
  source: "user",
};
const GRANT = {
  to: READER.id,
  class: "semantic" as const,
  mode: "read" as const,
  expires: "2027-06-01T00:00:00Z",
};

const WORDS = ["release", "freeze", "budget", "rota", "deploy", "rollback", "incident", "cafe"];

/** A Db that counts the rows its statements return, by statement, while `on`. */
function counting(db: Db): { db: Db; rows: Map<string, number>; on: { v: boolean } } {
  const rows = new Map<string, number>();
  const on = { v: false };
  const add = (sql: string, n: number) => {
    if (on.v) rows.set(sql, (rows.get(sql) ?? 0) + n);
  };
  const wrap = (sql: string, s: Statement): Statement => ({
    run: (...p) => s.run(...p),
    get: (...p) => {
      const r = s.get(...p);
      add(sql, r === undefined ? 0 : 1);
      return r;
    },
    all: (...p) => {
      const r = s.all(...p);
      add(sql, r.length);
      return r;
    },
  });
  return {
    db: {
      dialect: db.dialect,
      exec: (sql) => db.exec(sql),
      transaction: (fn) => db.transaction(fn),
      ...forwardSnapshot(db),
      close: () => db.close(),
      prepare: (sql) => wrap(sql, db.prepare(sql)),
    },
    rows,
    on,
  };
}

const total = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);

interface Env {
  db: Db;
  plane: Plane;
}

function envOn(
  db: Db,
  options: { oracle?: boolean; snapshots?: boolean; carry?: boolean; index?: boolean } = {},
): Env {
  migrate(db);
  if (options.oracle === true) useProjectionReads(db, UNINDEXED);
  if (options.snapshots === false) setPrincipalSnapshots(db, false);
  if (options.carry === true) setPrincipalCarry(db, true);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy: POLICY,
    newId: () => id(900_000 + ++n),
    ...(options.index === false ? {} : { retrieval: { pipeline: "index" as const } }),
  };
  return { db, plane: createPlane(deps) };
}

/** `n` items in team:a, `granted` in team:b granted to the reader, `hidden` in team:b not. */
async function seed(env: Env, n: number, granted = 3, hidden = 3): Promise<void> {
  let k = 1;
  const add = async (scope: string, over: Partial<MemoryItem> = {}) => {
    const w = WORDS[k % WORDS.length] as string;
    const it = item(k, {
      scope,
      owner: WRITER.id,
      content: `${w} note ${k} ${WORDS[(k * 3) % WORDS.length]}`,
      valid_from: `2026-10-${String(1 + (k % 20)).padStart(2, "0")}T00:00:00Z`,
      ...over,
    } as Partial<MemoryItem>);
    k++;
    const { event } = await env.plane.write(WRITER, it, AT);
    expect(event.decision, event.reason).toBe("allow");
  };
  for (let i = 0; i < n; i++) await add("team:a");
  for (let i = 0; i < granted; i++) await add("team:b", { grants: [GRANT] });
  for (let i = 0; i < hidden; i++) await add("team:b");
}

const lastSeq = (db: Db) =>
  Number(db.prepare("SELECT coalesce(max(seq), -1) AS seq FROM events").get()?.seq ?? -1);

/** A list that counts every element read from it (an index read, as iteration and every array method make). */
function touching(rows: readonly MemoryItem[]): {
  list: readonly MemoryItem[];
  touched: { n: number };
} {
  const touched = { n: 0 };
  const list = new Proxy(rows as MemoryItem[], {
    get(target, p, receiver) {
      if (typeof p === "string" && /^[0-9]+$/.test(p)) touched.n++;
      return Reflect.get(target, p, receiver);
    },
  });
  return { list, touched };
}

/** A binary search's reads of a list of `n`: at most floor(log2 n) + 1. */
const searchReads = (n: number) => Math.floor(Math.log2(Math.max(1, n))) + 1;

forEachBackend((backend: Backend) => {
  describe(`card GV51 on ${backend.name}`, () => {
    test("under the lock, a reach served again with no change touches none of its rows, and one change only what finding it touches", async () => {
      const env = envOn(backend.migrated());
      await seed(env, 120);
      const rows = reachRows(env.db, POLICY, READER);
      const seq = lastSeq(env.db);
      const { list, touched } = touching(rows);
      // The first reach over the list computes what is kept beside it once.
      reachFrom(env.db, POLICY, READER, seq, list).now(undefined);
      touched.n = 0;
      const now = reachFrom(env.db, POLICY, READER, seq, list).now(undefined);
      const lookup = now.lookup;
      if (lookup === undefined) throw new Error("no lookup offered");
      expect(lookup.size).toBe(rows.length);
      expect(now.outOfReach).toBe(projectedTotal(env.db) - rows.length);
      const scopes = new Set(readableScopes(POLICY, READER));
      expect(lookup.outside(scopes)).toEqual(rows.filter((i) => !scopes.has(i.scope)));
      expect(touched.n, "served again, no change").toBe(0);
      const probe = rows[37] as MemoryItem;
      expect(lookup.get(probe.id)).toBe(probe);
      expect(lookup.get(id(999_999))).toBeUndefined();
      expect(touched.n).toBeLessThanOrEqual(2 * searchReads(rows.length));
      // One write after the snapshot: the change is laid over it.
      const fresh = item(5000, { scope: "team:a", owner: WRITER.id, content: "release freeze" });
      expect((await env.plane.write(WRITER, fresh, AT)).event.decision).toBe("allow");
      touched.n = 0;
      const after = reachFrom(env.db, POLICY, READER, seq, list).now(undefined);
      const changed = after.lookup;
      if (changed === undefined) throw new Error("no lookup offered");
      expect(changed.size).toBe(rows.length + 1);
      expect(changed.get(fresh.id)?.id).toBe(fresh.id);
      expect(touched.n, "one change").toBeLessThanOrEqual(2 * searchReads(rows.length));
      // The list it stands for, built when asked, holds the reach as read
      // whole (a changed item whole, as the lock's second look reads it).
      expect(after.live.map((i) => i.id)).toEqual(
        reachRows(env.db, POLICY, READER).map((i) => i.id),
      );
    });

    test("a guard on the text index builds no list of the reach under the lock; a plain read builds one", async () => {
      const env = envOn(backend.migrated());
      await seed(env, 80);
      const work = reachWork(env.db);
      await env.plane.guard(READER, { question: "release freeze", k: 5, at: AT });
      const before = work.materialised;
      const g = await env.plane.guard(READER, { question: "release freeze", k: 5, at: AT });
      expect(g.items.length).toBeGreaterThan(0);
      expect(work.materialised - before, "a guard").toBe(0);
      await env.plane.read(READER, { text: "release", at: AT });
      expect(work.materialised - before, "a plain read").toBeGreaterThan(0);
    });

    test("after a write the snapshot is brought forward, reading rows that grow with the change, and equals the reach read whole", async () => {
      const counted = counting(backend.migrated());
      const env = envOn(counted.db, { carry: true, index: false });
      await seed(env, 300);
      // The first guard reads the reach whole. The question matches nothing,
      // so the fetch and its candidates count no row: what is counted is the
      // resolve, the head and the record.
      counted.on.v = true;
      await env.plane.guard(READER, { question: "zebra", k: 5, at: AT });
      counted.on.v = false;
      const built = total(counted.rows);
      expect(principalStats(env.db)).toMatchObject({ builds: 1, carried: 0 });
      expect(built).toBeGreaterThan(300);
      // A write: the snapshot becomes a shell, which holds no content.
      const w = item(6000, { scope: "team:a", owner: WRITER.id, content: "budget rota" });
      expect((await env.plane.write(WRITER, w, AT)).event.decision).toBe("allow");
      expect(principalStats(env.db)).toMatchObject({ cached: 0, shells: 1 });
      counted.rows.clear();
      counted.on.v = true;
      await env.plane.guard(READER, { question: "zebra", k: 5, at: AT });
      counted.on.v = false;
      expect(principalStats(env.db)).toMatchObject({ builds: 1, carried: 1, cached: 1, shells: 0 });
      // Of the seeded items none holds both words; the written one does.
      const g = await env.plane.guard(READER, { question: "budget rota", k: 5, at: AT });
      expect(g.items.map((i) => i.id)).toContain(w.id);
      // The carry read the events since its head, the changed item, the
      // granted rows and the keys: a few dozen rows, not the reach.
      expect(total(counted.rows), JSON.stringify([...counted.rows])).toBeLessThan(40);
      // Served again, the carried snapshot is the reach as read whole.
      const again = resolvePrincipal(env.db, POLICY, READER);
      expect(again.served).toBeDefined();
      expect(JSON.stringify(again.reach.items)).toBe(
        JSON.stringify(reachRows(env.db, POLICY, READER)),
      );
    });

    test("with the carry off, the default, a write drops the snapshot and the next guard reads the reach whole, whatever was written out of reach", async () => {
      // Card GV8's timing parity: with the carry off, the miss after a write
      // out of the asker's reach costs the same whether one or five were
      // written; on, the carry reads each event, so it would not.
      const rowsAfter = async (hidden: number, carry: boolean) => {
        const counted = counting(backend.migrated());
        const env = envOn(counted.db, { carry, index: false });
        await seed(env, 50, 2, 2);
        await env.plane.guard(READER, { question: "zebra", k: 5, at: AT });
        for (let i = 0; i < hidden; i++)
          await env.plane.write(
            WRITER,
            item(9000 + i, { scope: "team:b", owner: WRITER.id, content: `hidden ${i}` }),
            AT,
          );
        expect(principalStats(env.db).shells).toBe(carry ? 1 : 0);
        counted.rows.clear();
        counted.on.v = true;
        await env.plane.guard(READER, { question: "zebra", k: 5, at: AT });
        counted.on.v = false;
        const stats = principalStats(env.db);
        expect(stats.carried, "carried").toBe(carry ? 1 : 0);
        env.db.close();
        return { rows: total(counted.rows), statements: counted.rows.size };
      };
      const one = await rowsAfter(1, false);
      const five = await rowsAfter(5, false);
      expect(five).toEqual(one);
      const carriedOne = await rowsAfter(1, true);
      const carriedFive = await rowsAfter(5, true);
      expect(carriedFive.rows).toBeGreaterThan(carriedOne.rows);
      // Four logs of 54 items each: on Postgres under load, past the default 30 s.
    }, 180_000);

    test("a second asker of a shared scope builds its snapshot without reading that scope again", async () => {
      const counted = counting(backend.migrated());
      const env = envOn(counted.db, { index: false });
      await seed(env, 200);
      await env.plane.guard(READER, { question: "deploy", k: 5, at: AT });
      counted.rows.clear();
      counted.on.v = true;
      const g = await env.plane.guard(SECOND, { question: "deploy", k: 5, at: AT });
      counted.on.v = false;
      expect(g.items.length).toBeGreaterThan(0);
      expect(principalStats(env.db)).toMatchObject({ builds: 2, shared: 1 });
      const scopeRows = [...counted.rows]
        .filter(([sql]) => /FROM items WHERE scope IN/.test(sql))
        .reduce((a, [, n]) => a + n, 0);
      // person:s holds nothing; team:a's 200 rows came from the slice.
      expect(scopeRows).toBe(0);
      const again = resolvePrincipal(env.db, POLICY, SECOND);
      expect(JSON.stringify(again.reach.items)).toBe(
        JSON.stringify(reachRows(env.db, POLICY, SECOND)),
      );
    });

    test("a rebuild and a log cut back below a shell's head read the reach whole", async () => {
      const [one, two] = backend.migratedPair();
      const a = envOn(one, { carry: true, index: false });
      migrate(two);
      await seed(a, 30);
      await a.plane.guard(READER, { question: "rota", k: 5, at: AT });
      // A rebuild on the handle keeps nothing.
      rebuild(one);
      expect(principalStats(one)).toMatchObject({ cached: 0, shells: 0 });
      await a.plane.guard(READER, { question: "rota", k: 5, at: AT });
      expect(principalStats(one)).toMatchObject({ builds: 2, carried: 0 });
      // A write makes a shell; the other handle cuts the log back below its
      // head and grows it again to past it, under other events.
      const head = lastSeq(one);
      await a.plane.write(WRITER, item(7000, { scope: "team:a", owner: WRITER.id }), AT);
      expect(principalStats(one).shells).toBe(1);
      two.exec(`DELETE FROM explanations`);
      two.exec(`DELETE FROM events WHERE seq >= ${head - 2}`);
      rebuild(two);
      const b = createPlane({
        db: two,
        adapter: createFakeAdapter(),
        policy: POLICY,
        newId: (() => {
          let n = 0;
          return () => id(950_000 + ++n);
        })(),
        retrieval: { pipeline: "index" },
      });
      for (let i = 0; i < 6; i++)
        await b.write(
          WRITER,
          item(8000 + i, { scope: "team:a", owner: WRITER.id, content: `rota cut ${i}` }),
          AT,
        );
      const builds = principalStats(one).builds;
      await a.plane.guard(READER, { question: "rota", k: 5, at: AT });
      expect(principalStats(one)).toMatchObject({ builds: builds + 1, carried: 0 });
      const again = resolvePrincipal(one, POLICY, READER);
      expect(JSON.stringify(again.reach.items)).toBe(
        JSON.stringify(reachRows(one, POLICY, READER)),
      );
    });

    test.runIf(backend.name === "sqlite")(
      "a carry past its budget reads the reach whole",
      async () => {
        const env = envOn(backend.migrated(), { carry: true, index: false });
        await seed(env, 10);
        await env.plane.guard(READER, { question: "rota", k: 5, at: AT });
        await env.plane.write(WRITER, item(7100, { scope: "team:a", owner: WRITER.id }), AT);
        // More events than the budget: another asker's reads.
        for (let i = 0; i <= CARRY_EVENTS_MIN; i++) await env.plane.read(SECOND, { at: AT });
        const before = principalStats(env.db);
        await env.plane.guard(READER, { question: "rota", k: 5, at: AT });
        expect(principalStats(env.db)).toMatchObject({
          builds: before.builds + 1,
          carried: before.carried,
        });
      },
      120_000,
    );

    test("guards and reads answer, explain and record byte for byte alike with snapshots, without, and on the unindexed reads", async () => {
      for (const s of [3, 11, 29]) {
        const logs = [
          envOn(backend.migrated(), { carry: true }),
          envOn(backend.migrated(), { snapshots: false }),
          envOn(backend.migrated(), { oracle: true }),
        ];
        for (const env of logs) await seed(env, 40, 4, 4);
        const rng = seeded(s);
        const pick = <T>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)] as T;
        const versions = new Map<number, number>();
        const answers: string[][] = logs.map(() => []);
        for (let step = 0; step < 40; step++) {
          const r = rng();
          let call: (p: Plane) => Promise<unknown>;
          if (r < 0.35) {
            // A write, a move between scopes, or a grant change of an item.
            const n = 1 + Math.floor(rng() * 50);
            const v = (versions.get(n) ?? 1) + 1;
            versions.set(n, v);
            const scope = pick(["team:a", "team:b", "person:w"]);
            const grants = rng() < 0.4 ? [GRANT] : [];
            const it = item(n, {
              scope,
              owner: WRITER.id,
              version: v,
              grants,
              content: `${pick(WORDS)} ${pick(WORDS)} step ${step}`,
            } as Partial<MemoryItem>);
            call = (p) => p.write(WRITER, it, AT);
          } else if (r < 0.8) {
            const who = pick([READER, SECOND]);
            const question = `${pick(WORDS)} ${pick(WORDS)}`;
            const k = 1 + Math.floor(rng() * 6);
            call = (p) => p.guard(who, { question, k, at: AT });
          } else {
            const who = pick([READER, SECOND]);
            const text = rng() < 0.5 ? pick(WORDS) : undefined;
            call = (p) => p.read(who, { ...(text === undefined ? {} : { text }), at: AT });
          }
          for (const [i, env] of logs.entries())
            (answers[i] as string[]).push(JSON.stringify(await call(env.plane)));
        }
        expect(answers[1], `seed ${s}: without snapshots`).toEqual(answers[0]);
        expect(answers[2], `seed ${s}: unindexed reads`).toEqual(answers[0]);
        const dump = (db: Db, sql: string) => JSON.stringify(db.prepare(sql).all());
        for (const sql of [
          "SELECT seq, id, body FROM events ORDER BY seq",
          "SELECT read_id, rank, item_id, body FROM explanations ORDER BY read_id, rank",
        ]) {
          const [x, y, z] = logs.map((env) => dump(env.db, sql));
          expect(y, `seed ${s}: ${sql}`).toBe(x);
          expect(z, `seed ${s}: ${sql}`).toBe(x);
        }
        expect(principalStats(logs[0]?.db as Db).carried, `seed ${s}: carried`).toBeGreaterThan(0);
        for (const env of logs) env.db.close();
      }
    }, 240_000);
  });
});

/** A seeded generator (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
