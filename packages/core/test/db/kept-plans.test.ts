// Card GV59d5 (ADR 0024's amendment of 2026-12-29): on Postgres the reads a
// guard sends with its transaction's begin are kept by the session with their
// plans, under names (src/db/postgres.ts). What is held here, on embedded
// Postgres:
//
// 1. Nothing else is named: not a write, not a read inside the transaction but
//    the one the begin announced (card GV59g: what the guard returns), not one
//    outside it. The names are few and bounded, whatever is asked.
// 2. A name is one text: a digest of it, on every session, and the rows it
//    answers with are those of the search path of now.
// 3. A session that is not the one the name was given on (a pooler nobody
//    declared, DISCARD ALL, a name another client gave) or whose tables have
//    other columns since answers with an error: the guard is undone and asked
//    again unnamed, once, for good on that handle. The caller sees one answer
//    and the log one decision, both what a handle that never names gives. A
//    lost connection starts a session with no names, and a migration that
//    leaves the columns asked for alone is no error at all. The one read named
//    later is undone alone, by its savepoint.
// 4. A declared pooler is never sent a name. Any other error is thrown as
//    before, once, and leaves the other names of its batch as they were.
// 5. Every read a guard sends ahead is kept, the fetch among them, and none
//    visits a row its asker's own scopes do not hold.
import { createFakeAdapter } from "@engram/adapters";
import postgres from "postgres";
import { afterEach, describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { type Db, DbConnectionLostError, DbLockWaitError } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import {
  NAMES_MAX,
  openPostgres,
  type PostgresOptions,
  postgresWire,
  rewritePlaceholders,
  statementName,
} from "../../src/db/postgres.ts";
import { PROJECTED_TOTAL_SQL, scopesCount } from "../../src/items.ts";
import { keepChain } from "../../src/log/chain.ts";
import type { GuardResult } from "../../src/plane/guard.ts";
import { createPlane, type Plane } from "../../src/plane.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";
import { testPolicy } from "../unit/plane/helpers.ts";
import { freshSchema, openInSchema, postgresUrl } from "./backends.ts";

const url = postgresUrl();
const AT = "2026-12-25T09:00:00Z";
const ASKER: Actor = {
  id: "person:asker",
  level: "person",
  memberships: ["person:asker", "team:x", "team:y"],
  source: "user",
};
const SALT = { salt: () => new Uint8Array(32).fill(7) };
const POLICY = testPolicy();
const CLEARED: Policy = testPolicy({
  sensitivity: {
    categories: ["general"],
    clearance: [{ reader: "person", reach: { general: "private" } }],
  },
});

const opened: Db[] = [];
const keep = (db: Db) => {
  opened.push(db);
  return db;
};
afterEach(() => {
  for (const db of opened.splice(0))
    try {
      db.close();
    } catch {
      // closed by the test
    }
});

function note(n: number, scope: string, content: string, granted = false): MemoryItem {
  return {
    id: `01a10000-0000-7000-8000-${String(n).padStart(12, "0")}`,
    class: "semantic",
    scope,
    owner: "person:writer",
    content,
    provenance: {
      kind: "user",
      ref: "gv59d5",
      hash: `sha256:${"0".repeat(64)}`,
      actor: "person:writer",
    },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: granted
      ? [{ to: ASKER.id, class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" }]
      : [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  };
}

const planeOver = (db: Db, policy = POLICY, from = 0): Plane => {
  let n = from;
  return createPlane({
    db,
    adapter: createFakeAdapter({ search: false }),
    policy,
    newId: () => `01a20000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
    retrieval: { pipeline: "index" },
  });
};

/** A log of thirty notes, and a handle over it opened as `options` say, its plane beside it. */
async function log(options: PostgresOptions = {}) {
  const schema = freshSchema();
  const first = openInSchema(url as string, schema);
  migrate(first);
  keepChain(first, SALT);
  const writer = planeOver(first, POLICY, 500_000);
  for (let i = 0; i < 30; i++) {
    const scope = i % 5 === 0 ? "team:far" : i % 2 === 0 ? "team:x" : "team:y";
    const it = note(i, scope, i % 3 === 0 ? `amber note ${i}` : `other note ${i}`, i % 10 === 0);
    const by: Actor = {
      id: it.owner,
      level: "person",
      memberships: [it.owner, scope],
      source: "user",
    };
    const { event } = await writer.write(by, it, AT);
    if (event.decision !== "allow") throw new Error(event.reason);
  }
  first.close();
  const db = keep(openPostgres(url as string, { ...options, schema }));
  // As a served log's handle does, so the chain's reads are among a guard's.
  keepChain(db, SALT);
  return { db, schema, plane: planeOver(db) };
}

const ask = (plane: Plane, question = "amber", actor = ASKER) =>
  plane.guard(actor, { question, k: 4, at: AT });
const wire = (db: Db) => postgresWire(db) as NonNullable<ReturnType<typeof postgresWire>>;
/** What the session of `db` keeps: each name and its text. */
const held = (db: Db) =>
  db
    .prepare("SELECT name, statement FROM pg_prepared_statements ORDER BY name")
    .all()
    .map((r) => ({ name: String(r.name), statement: String(r.statement) }));
const texts = (of: { statement: string }[]) => of.map((h) => h.statement).sort();
/** `db`, noting the text of every read sent ahead of a transaction. */
const watched = (db: Db, sent: Set<string>): Db => {
  const over: Db = {
    ...db,
    prefetch: (reads) => {
      for (const r of reads) sent.add(rewritePlaceholders(r.sql));
      db.prefetch?.(reads);
    },
  };
  keepChain(over, SALT);
  return over;
};
const guards = (db: Db) =>
  db
    .prepare("SELECT body FROM events WHERE op = 'read' ORDER BY seq")
    .all()
    .map((r) => String(r.body));
const shown = (g: GuardResult) => ({ ...g, timings: null });

/** The answers and the events `n` guards give on a handle that never names: what every other must give. */
async function plainly(n: number, between: (db: Db, i: number) => void = () => {}) {
  const { db, plane } = await log({ pooler: "transaction" });
  const answers: unknown[] = [];
  for (let i = 0; i < n; i++) {
    between(db, i);
    answers.push(shown(await ask(plane)));
  }
  expect(wire(db)).toMatchObject({ plansKept: 0, unnamed: true });
  return { answers, events: guards(db) };
}

interface PlanNode {
  "Relation Name"?: string;
  "Actual Rows": number;
  "Actual Loops": number;
  "Rows Removed by Filter"?: number;
  Plans?: PlanNode[];
}
/** How many rows of `table` a plan that ran visited, those its filters then left out included. */
const visited = (node: PlanNode | undefined, table: string): number =>
  node === undefined
    ? 0
    : (node["Relation Name"] === table
        ? (node["Actual Rows"] + (node["Rows Removed by Filter"] ?? 0)) * node["Actual Loops"]
        : 0) + (node.Plans ?? []).reduce((n, p) => n + visited(p, table), 0);

describe.skipIf(url === undefined)("the plans a guard's reads keep on Postgres", () => {
  test("a guard's reads sent with its begin are kept, and nothing else the handle runs is", async () => {
    const { db } = await log();
    const sent = new Set<string>();
    const plane = planeOver(watched(db, sent));
    const answers = [];
    for (let i = 0; i < 4; i++) answers.push(shown(await ask(plane)));
    const names = held(db);
    // Each read it sent ahead or announced, and no other: the fetch, which costs
    // the most, the reach's, the record's and that of what the guard returns.
    expect(texts(names)).toEqual([...sent].sort());
    for (const part of [
      ...["FROM item_text WHERE", "by_grant AS", "item_counts", "chain_head"],
      "1 AS named",
    ])
      expect(texts(names).filter((t) => t.includes(part)).length, part).toBeGreaterThan(0);
    for (const { name, statement } of names) {
      expect(name).toBe(statementName(statement));
      expect(statement).toMatch(/^\s*(SELECT|WITH)/);
    }
    expect(wire(db).plansKept).toBeGreaterThan(names.length);
    expect(wire(db).unnamed).toBe(false);

    // Reads and writes by themselves, a transaction's own, and a read marked
    // so that is sent once a transaction is under way.
    db.prepare("SELECT ? AS a").get("x");
    await plane.write(
      { ...ASKER, id: "person:writer", memberships: ["person:writer", "team:x"] },
      note(900, "team:x", "late"),
      AT,
    );
    db.transaction(() => {
      const read = { sql: "SELECT CAST(? AS text) AS late", params: ["y"], reads: [] };
      db.prefetch?.([{ ...read, kept: true }]);
      expect(db.prepare(read.sql).get("y")).toEqual({ late: "y" });
    });
    // A read with the begin that no one marked, and one with a typed parameter.
    const typed = new Uint8Array([1]);
    db.prefetch?.([
      { sql: "SELECT CAST(? AS text) AS unmarked", params: ["y"], reads: [] },
      { sql: "SELECT CAST(? AS bytea) AS typed", params: [typed], reads: [], kept: true },
    ]);
    db.transaction(() =>
      expect(db.prepare("SELECT CAST(? AS bytea) AS typed").get(typed)).toEqual({ typed }),
    );
    expect(held(db)).toEqual(names);
    const same = await plainly(4);
    expect(answers).toEqual(same.answers);
    expect(guards(db)).toEqual(same.events);
  });

  test("the texts are few whatever is asked, and a session is asked for no more than its bound", async () => {
    const { db } = await log();
    const count = () => held(db).length;
    const words = Array.from({ length: 20 }, (_, i) => `word${i}`);
    const sent = new Set<string>();
    for (const [policy, most] of [
      [POLICY, 14 + 17],
      [CLEARED, NAMES_MAX],
    ] as const) {
      const plane = planeOver(watched(db, sent), policy, policy === POLICY ? 0 : 100_000);
      for (let n = 0; n <= words.length; n++)
        for (const scopes of [["team:x"], ["team:x", "team:y"], ["team:x", "team:y", "team:z"]]) {
          const actor = { ...ASKER, memberships: [ASKER.id, ...scopes] };
          await ask(plane, ["amber", ...words.slice(0, n)].join(" "), actor);
          await ask(plane, ["amber", ...words.slice(0, n)].join(" "), actor);
        }
      expect(count()).toBeLessThanOrEqual(most);
      // There is room for every read of a policy without clearance.
      if (policy === POLICY) {
        expect(sent.size).toBeGreaterThan(20);
        expect(texts(held(db))).toEqual([...sent].sort());
      } else expect(count()).toBe(Math.min(sent.size, NAMES_MAX));
    }
    // Past the bound a read is unnamed and answers as ever.
    for (let i = 0; i < NAMES_MAX; i++) {
      const read = { sql: `SELECT CAST(? AS text) AS more${i}`, params: ["y"], reads: [] };
      db.prefetch?.([{ ...read, kept: true }]);
      db.transaction(() => expect(db.prepare(read.sql).get("y")).toEqual({ [`more${i}`]: "y" }));
    }
    expect(count()).toBe(NAMES_MAX);
    expect(wire(db).unnamed).toBe(false);
  });

  test("a name is one text, and answers with the search path of now", async () => {
    const name = statementName("SELECT 1");
    expect(name).toMatch(/^engram_[0-9a-f]{56}$/);
    expect(Buffer.byteLength(name)).toBe(63);
    expect(statementName("SELECT 1 ")).not.toBe(name);
    // One session, two logs: the statement kept over the first reads the second.
    const a = await log();
    const b = await log();
    b.db.exec("DELETE FROM projection_head");
    const total = (db: Db) => {
      db.prefetch?.([{ sql: PROJECTED_TOTAL_SQL, params: [], reads: [], kept: true }]);
      return db.transaction(() => db.prepare(PROJECTED_TOTAL_SQL).get());
    };
    expect(total(a.db)).toEqual({ items: 30 });
    a.db.exec(`SET search_path TO ${b.schema}`);
    expect(total(a.db)).toBeUndefined();
    a.db.exec(`SET search_path TO ${a.schema}`);
    expect(total(a.db)).toEqual({ items: 30 });
    expect(wire(a.db)).toMatchObject({ plansKept: 2, unnamed: false });
  });

  // Each of these leaves the session without the names, or with others, while
  // the handle believes it has them.
  const LOST: [string, PostgresOptions, (db: Db, i: number) => void][] = [
    ["behind a pooler nobody declared", { pooler: "undeclared" }, () => {}],
    ["after DISCARD ALL", {}, (db, i) => i === 2 && db.exec("DISCARD ALL")],
    [
      "when another client of the session gave one of the names",
      {},
      (db, i) => {
        if (i === 0)
          db.exec(`PREPARE ${statementName(PROJECTED_TOTAL_SQL)} AS ${PROJECTED_TOTAL_SQL}`);
      },
    ],
    [
      "after a table's column a kept read returns changed its type",
      {},
      (db, i) => {
        if (i !== 2) return;
        const schema = String(db.prepare("SELECT current_schema() AS s").get()?.s);
        const other = openPostgres(url as string, { schema });
        other.exec("ALTER TABLE projection_head ALTER COLUMN items TYPE numeric");
        other.close();
      },
    ],
  ];
  for (const [when, options, between] of LOST)
    test(`${when}, a guard is asked again unnamed: one answer, one decision`, async () => {
      const { db, plane } = await log(options);
      const answers: unknown[] = [];
      const trips: number[] = [];
      for (let i = 0; i < 6; i++) {
        between(db, i);
        const before = wire(db).roundTrips;
        answers.push(shown(await ask(plane)));
        trips.push(wire(db).roundTrips - before);
      }
      expect(wire(db).unnamed).toBe(true);
      const same = await plainly(6);
      expect(answers).toEqual(same.answers);
      expect(guards(db)).toEqual(same.events);
      // The rollback and the begin sent again, once in the handle's life (its
      // first guard has read no head, so it sends nothing ahead).
      expect(trips.slice(1).filter((t) => t > 3)).toEqual([5]);
      expect(trips.slice(-2)).toEqual([3, 3]);
    });

  // Card GV59g: the read of what a guard returns is named after its begin, whose
  // names the session all has, so only this one can be found gone there.
  const RETURNED =
    "SELECT name, statement FROM pg_prepared_statements WHERE statement LIKE '%1 AS named%'";
  const GONE: [string, number, (db: Db, other: { name: string; text: string }) => void][] = [
    ["is not the session's any more", 3, (db, { name }) => db.exec(`DEALLOCATE ${name}`)],
    [
      "was given it by another client",
      // Before this handle has sent it: its first guard has no head to send anything after.
      1,
      (db, { name, text }) => db.exec(`PREPARE ${name} AS ${text}`),
    ],
  ];
  for (const [when, at, lose] of GONE)
    test(`the name of what a guard returns ${when}: that read alone is undone, and the guard is one decision`, async () => {
      const first = await log();
      for (let i = 0; i < 2; i++) await ask(first.plane);
      const row = first.db.prepare(RETURNED).get();
      const returned = { name: String(row?.name), text: String(row?.statement) };
      expect(returned.name).toBe(statementName(returned.text));

      const { db, plane } = await log();
      const answers: unknown[] = [];
      const trips: number[] = [];
      for (let i = 0; i < 6; i++) {
        if (i === at) lose(db, returned);
        const before = wire(db).roundTrips;
        answers.push(shown(await ask(plane)));
        trips.push(wire(db).roundTrips - before);
      }
      expect(wire(db).unnamed).toBe(true);
      const same = await plainly(6);
      expect(answers).toEqual(same.answers);
      expect(guards(db)).toEqual(same.events);
      // One exchange more, which goes back to the savepoint and asks again; what
      // the begin brought ahead is asked again by the record, once in the handle's life.
      expect(
        trips.slice(at + 1).every((t) => t === 3),
        trips.join(),
      ).toBe(true);
      expect(trips[at]).toBeGreaterThan(3);
    });

  test("a lost connection: the next session has no names, is given them, and answers alike", async () => {
    const { db, schema, plane } = await log();
    for (let i = 0; i < 3; i++) await ask(plane);
    const before = held(db);
    const killer = keep(openPostgres(url as string, { schema }));
    const pid = Number(db.prepare("SELECT pg_backend_pid() AS pid").get()?.pid);
    killer.prepare("SELECT pg_terminate_backend(?) AS ok").get(pid);
    const answers: unknown[] = [];
    for (let i = 0; answers.length < 3 && i < 20; i++) {
      const g = await ask(plane).catch((e) => {
        if (!(e instanceof DbConnectionLostError)) throw e;
        return undefined;
      });
      if (g?.event) answers.push(shown(g).items);
    }
    expect(answers).toHaveLength(3);
    expect(new Set(answers.map((a) => JSON.stringify(a))).size).toBe(1);
    expect(Number(db.prepare("SELECT pg_backend_pid() AS pid").get()?.pid)).not.toBe(pid);
    expect(held(db)).toEqual(before);
    expect(wire(db).unnamed).toBe(false);
  });

  test("a migration by another process between two guards, which leaves the columns asked for alone, is no error", async () => {
    const between = (db: Db, i: number) => {
      if (i !== 3) return;
      const schema = String(db.prepare("SELECT current_schema() AS s").get()?.s);
      const other = openPostgres(url as string, { schema });
      other.exec(
        "ALTER TABLE items ADD COLUMN later text; ALTER TABLE item_counts ADD COLUMN later text; CREATE INDEX items_later ON items (later)",
      );
      other.close();
    };
    const { db, plane } = await log();
    const answers: unknown[] = [];
    for (let i = 0; i < 6; i++) {
      between(db, i);
      answers.push(shown(await ask(plane)));
    }
    expect(wire(db).unnamed).toBe(false);
    const same = await plainly(6, between);
    expect(answers).toEqual(same.answers);
    expect(guards(db)).toEqual(same.events);
  });

  test("any other failure of the begin is thrown as before, once, and the names stay", async () => {
    const { db, schema, plane } = await log();
    await ask(plane);
    await ask(plane);
    const holder = keep(openPostgres(url as string, { schema }));
    const before = wire(db).roundTrips;
    holder.transaction(() => {
      db.prefetch?.([{ sql: PROJECTED_TOTAL_SQL, params: [], reads: [], kept: true }]);
      expect(() => db.transaction(() => {}, { waitMs: 50 })).toThrow(DbLockWaitError);
    });
    // The begin that failed and its rollback, and no other.
    expect(wire(db).roundTrips - before).toBe(2);
    // A read that fails by itself, with the begin.
    const bad = { sql: "SELECT CAST(? AS integer) AS n", params: ["no"], reads: [] };
    db.prefetch?.([{ ...bad, kept: true }]);
    expect(() => db.transaction(() => {})).toThrow(/invalid input syntax/);
    // Its name is in doubt, so it is not used again; the read runs unnamed.
    db.prefetch?.([{ ...bad, params: ["7"], kept: true }]);
    expect(db.transaction(() => db.prepare(bad.sql).get("7"))).toEqual({ n: 7 });
    expect((await ask(plane)).items).toHaveLength(4);
    expect(wire(db).unnamed).toBe(false);
  });

  test("one read of a batch fails: those before it keep their names, those after it are given theirs, and the next guards run by them", async () => {
    const { db, plane } = await log();
    await ask(plane);
    const first = { sql: "SELECT CAST(? AS text) AS sound", params: ["y"], reads: [] };
    const bad = { sql: "SELECT CAST(? AS integer) AS n", params: ["no"], reads: [] };
    const last = { sql: "SELECT CAST(? AS text) AS after", params: ["y"], reads: [] };
    db.prefetch?.([first, bad, last].map((r) => ({ ...r, kept: true })));
    expect(() => db.transaction(() => {})).toThrow(/invalid input syntax/);
    // A name taken for new that the session has is refused (42P05), and would
    // cost the handle its names for good.
    db.prefetch?.([first, last].map((r) => ({ ...r, kept: true })));
    db.transaction(() => {
      expect(db.prepare(first.sql).get("y")).toEqual({ sound: "y" });
      expect(db.prepare(last.sql).get("y")).toEqual({ after: "y" });
    });
    const kept = texts(held(db));
    expect(kept).toContain(rewritePlaceholders(first.sql));
    expect(kept).toContain(rewritePlaceholders(last.sql));
    for (let i = 0; i < 2; i++) expect((await ask(plane)).items).toHaveLength(4);
    expect(wire(db).unnamed).toBe(false);
    expect(wire(db).plansKept).toBeGreaterThan(0);
  });

  test("a name in doubt counts towards the bound: a session never holds more", async () => {
    const { db } = await log();
    const bad = (i: number) => `SELECT CAST(? AS integer) AS bad${i}`;
    for (let i = 0; i < 10; i++) {
      db.prefetch?.([{ sql: bad(i), params: ["no"], reads: [], kept: true }]);
      expect(() => db.transaction(() => {})).toThrow(/invalid input syntax/);
    }
    for (let i = 0; i < NAMES_MAX; i++) {
      db.prefetch?.([
        { sql: `SELECT CAST(? AS text) AS more${i}`, params: ["y"], reads: [], kept: true },
      ]);
      db.transaction(() => {});
    }
    expect(held(db).length).toBeLessThanOrEqual(NAMES_MAX);
    // One that is known, and then fails, is in doubt and not known: counted once.
    expect(held(db).length).toBeGreaterThanOrEqual(NAMES_MAX - 10);
    expect(wire(db).unnamed).toBe(false);
  });

  test("a name lost while another waits for the lock: the begin sent again waits only for what is left", async () => {
    const { db, schema, plane } = await log();
    await ask(plane);
    await ask(plane);
    db.exec("DISCARD ALL");
    const WAIT = 4000;
    // Two clients whose statements are on their way before this thread stops:
    // one holds the lock a while, so the begin queues, and one queues behind
    // the begin and then holds it past the begin's whole wait.
    const clients = [0, 1].map(() => postgres(url as string, { max: 1, onnotice: () => {} }));
    const lock = `BEGIN; SET LOCAL search_path TO ${schema}; SELECT pg_advisory_xact_lock(hashtext('engram.log'), hashtext(coalesce(current_schema(), '')))`;
    try {
      for (const c of clients) await c.unsafe("SELECT 1").simple();
      const [holder, next] = clients as [postgres.Sql, postgres.Sql];
      const done = [
        holder.unsafe(`${lock}; SELECT pg_sleep(1.5); COMMIT`).simple().execute(),
        next.unsafe(`SELECT pg_sleep(0.8); ${lock}; SELECT pg_sleep(6); COMMIT`).simple().execute(),
      ];
      await new Promise((r) => setTimeout(r, 200));
      db.prefetch?.([{ sql: PROJECTED_TOTAL_SQL, params: [], reads: [], kept: true }]);
      let said = "";
      try {
        db.transaction(() => {}, { waitMs: WAIT });
      } catch (e) {
        expect(e).toBeInstanceOf(DbLockWaitError);
        said = (e as Error).message;
      }
      // The first begin took the lock and lost its name; the second did not
      // take it, and says how long it was given.
      expect(wire(db).unnamed).toBe(true);
      const given = Number(/within ([\d.]+) ms/.exec(said)?.[1]);
      expect(given, said).toBeGreaterThan(0);
      expect(given, said).toBeLessThan(WAIT);
      await Promise.all(done);
    } finally {
      for (const c of clients) await c.end({ timeout: 1 });
    }
    expect((await ask(plane)).items).toHaveLength(4);
  }, 60_000);

  // The kept text of the count under clearance seeks the asker's own items a
  // scope at a time. Sought by their owner alone, no answer and no row
  // returned changes, and it visits every item the asker owns anywhere.
  test("the count of what an asker reaches visits its own items in its scopes, and none it owns elsewhere", async () => {
    const { db } = await log();
    const writer = planeOver(db, POLICY, 800_000);
    const own = { ...ASKER, memberships: [ASKER.id, "team:x", "team:y", "team:away"] };
    for (let i = 0; i < 60; i++) {
      const at = i < 3 ? "team:x" : "team:away";
      const it = { ...note(2000 + i, at, `own note ${i}`), owner: ASKER.id };
      expect((await writer.write(own, it, AT)).event.decision).toBe("allow");
    }
    const clear = { owner: ASKER.id, partitions: ["team|semantic||"] };
    const count = scopesCount(db, ["team:x", "team:y"], clear);
    for (const analysed of [false, true]) {
      if (analysed) db.exec("ANALYZE items");
      // On a table this small a scan is the cheaper, whatever the text.
      const [row] = db.transaction(() => {
        db.exec("SET LOCAL enable_seqscan = off");
        return db
          .prepare(`EXPLAIN (ANALYZE, FORMAT JSON) SELECT ${count.sql} AS n`)
          .all(...count.params);
      });
      const said = row?.["QUERY PLAN"];
      const plan = (typeof said === "string" ? JSON.parse(said) : said) as { Plan: PlanNode }[];
      // Three of its items lie there and fifty-seven do not (a loop's rows are given rounded).
      const rows = visited(plan[0]?.Plan, "items");
      expect(rows).toBeGreaterThanOrEqual(3);
      expect(rows).toBeLessThan(6);
    }
  });

  test("a declared pooler is never sent a name", async () => {
    const { db, plane } = await log({ pooler: "transaction" });
    let most = 0;
    const seen = () =>
      db.transaction(() => {
        most = Math.max(most, held(db).length);
      });
    for (let i = 0; i < 3; i++) {
      await ask(plane);
      db.prefetch?.([{ sql: PROJECTED_TOTAL_SQL, params: [], reads: [], kept: true }]);
      seen();
    }
    expect(most).toBe(0);
    expect(wire(db).plansKept).toBe(0);
    expect(rewritePlaceholders(PROJECTED_TOTAL_SQL)).toBe(PROJECTED_TOTAL_SQL);
  });
});
