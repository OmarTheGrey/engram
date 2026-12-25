// Card GV34's first review: what an audience costs a guard, by counted work
// (statements run, rows returned, bodies parsed, members judged), never by a
// clock. On SQLite and embedded Postgres:
//
// 1. A guard over one candidate id does the same work with an audience
//    whatever the asker's reach holds: the out-of-reach count comes from the
//    projection's counts over the scopes every recipient reads and from the
//    grant index, never from the reach's rows. With no withhold, with one in
//    force, and under clearance.
// 2. A guard on the text index does the same work whatever a scope one member
//    does not read holds: that scope's partitions are never asked, and of its
//    items only those granted to a member are read.
// 3. A member is judged once when the audience is resolved, and again only on
//    an item outside the scopes everyone reads that a grant could admit, not
//    once per item: an audience of a thousand is judged about a thousand
//    times, whatever the reach holds.
// 4. The answer is the predicate's own: over seeded logs, audiences,
//    withholds and policies, on every retrieval path and over a retriever's
//    candidates, the plane answers, explains and records byte for byte what
//    it does on card GV3's unindexed reads, where the audience is judged item
//    by item over the whole reach; and what it returns is exactly what the
//    asker is given alone less what the oracle's `audienceAdmits` or a
//    withhold keeps from a member (nothing lost, nothing added).
import { createFakeAdapter } from "@engram/adapters";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { countingDb, type QueryCounts } from "../../../bench/count.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { appendEvent } from "../../../src/events.ts";
import { reachWork } from "../../../src/items.ts";
import { audienceAdmits } from "../../../src/oracle.ts";
import { type Actor, createPlane, type Plane, type PlaneDeps } from "../../../src/plane.ts";
import type { Grant, MemoryItem, Policy } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { UNINDEXED, useProjectionReads } from "../../helpers/projection.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const work = vi.hoisted(() => ({ parsed: 0 }));
vi.mock("../../../src/crypto/sealed.ts", async (original) => {
  const m = await original<typeof import("../../../src/crypto/sealed.ts")>();
  return {
    ...m,
    parseItem: (...a: Parameters<typeof m.parseItem>) => {
      work.parsed++;
      return m.parseItem(...a);
    },
  };
});
beforeEach(() => {
  work.parsed = 0;
});

const TEAMS = ["team:t0", "team:t1", "team:t2", "team:t3"] as const;
const LIVE = "2027-06-01T00:00:00Z";
const WRITER = "person:w";

const person = (name: string, memberships: readonly string[]): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...memberships],
  source: "user",
});
/** Reads every team. */
const ASKER = person("asker", TEAMS);
/** Reads team:t0 alone, and one item of team:t1 by a grant. */
const ONE = person("one", ["team:t0"]);
/** Reads every team, as the asker does. */
const ALL = person("all", TEAMS);

const CLEARED: Policy = testPolicy({
  id: "cleared",
  sensitivity: {
    categories: ["general", "pay"],
    clearance: [
      { reader: "person", reach: { general: "private", pay: "private" } },
      { member: "person:one", reach: { general: "normal" } },
    ],
  },
});

const read = (to: string, over: Partial<Grant> = {}): Grant => ({
  to,
  class: "semantic",
  mode: "read",
  expires: LIVE,
  ...over,
});

/** Plants `items` in the log as allowed writes, in one transaction. */
function plant(db: Db, items: readonly MemoryItem[]): void {
  db.transaction(() => {
    for (const it of items)
      appendEvent(db, {
        id: id(800_000 + Number(it.id.slice(-6))),
        ts: "2026-10-02T00:00:00Z",
        op: "write",
        item_id: it.id,
        actor: it.owner,
        scope_from: null,
        scope_to: it.scope,
        decision: "allow",
        reason: "planted",
        policy_id: "test/write/team",
        item: it,
        schema_version: it.schema_version,
      });
  });
}

/** team:t0 holds four items, every other team `n`; one of team:t1's is granted to ONE. */
function reachOf(n: number): MemoryItem[] {
  const out: MemoryItem[] = [];
  let k = 1;
  for (const scope of TEAMS)
    for (let i = 0; i < (scope === "team:t0" ? 4 : n); i++) {
      const granted = scope === "team:t1" && i === 0;
      out.push(
        item(k++, {
          scope,
          owner: WRITER,
          content: `release note ${i} of ${scope}`,
          grants: granted ? [read(ONE.id)] : [],
        }),
      );
    }
  return out;
}

interface Log {
  plane: Plane;
  indexed: Plane;
  counter: ReturnType<typeof countingDb>;
}

function openLog(
  backend: Backend,
  items: readonly MemoryItem[],
  policy: Policy = testPolicy(),
): Log {
  const raw = backend.open();
  migrate(raw);
  plant(raw, items);
  const counter = countingDb(raw);
  let n = 0;
  const deps: PlaneDeps = {
    db: counter.db,
    adapter: createFakeAdapter(),
    policy,
    newId: () => id(900_000 + ++n),
  };
  return {
    counter,
    plane: createPlane(deps),
    indexed: createPlane({ ...deps, retrieval: { pipeline: "index" } }),
  };
}

interface Work {
  counts: QueryCounts;
  parsed: number;
  judged: number;
}

/** What `fn` cost, after the same call run once before it (so a principal snapshot is warm). */
async function costOf(log: Log, fn: () => Promise<unknown>): Promise<Work> {
  await fn();
  const judged = reachWork(log.counter.db).judged;
  log.counter.reset();
  work.parsed = 0;
  await fn();
  return {
    counts: log.counter.counts(),
    parsed: work.parsed,
    judged: reachWork(log.counter.db).judged - judged,
  };
}

const audiences: readonly [string, readonly Actor[]][] = [
  ["a member who reads one team", [ONE]],
  ["a member who reads every team", [ALL]],
  ["both", [ONE, ALL]],
];

forEachBackend((backend: Backend) => {
  describe("an audience's work does not grow with the asker's reach (card GV34)", () => {
    for (const [label, policy] of [
      ["the plain policy", testPolicy()],
      ["clearance", CLEARED],
    ] as const)
      for (const withheld of [false, true])
        test(`a guard over one candidate, under ${label}${withheld ? ", a withhold in force" : ""}`, async () => {
          const costs: Work[][] = [];
          for (const n of [5, 60]) {
            const log = openLog(backend, reachOf(n), policy);
            if (withheld) {
              // The asker's own item, granted to ONE and withheld from it.
              const mine = item(700, {
                scope: ASKER.id,
                owner: ASKER.id,
                content: "release note of my own",
                grants: [read(ONE.id)],
              });
              plant(log.counter.db, [mine]);
              const set = await log.plane.withhold(ASKER, { item_id: mine.id }, AT);
              expect(set.decision, set.event.reason).toBe("allow");
            }
            const row: Work[] = [];
            for (const [, audience] of audiences)
              row.push(
                await costOf(log, () =>
                  log.plane.guard(ASKER, {
                    question: "release",
                    candidates: [id(1)],
                    at: AT,
                    audience,
                  }),
                ),
              );
            costs.push(row);
          }
          for (const [i, [name]] of audiences.entries())
            expect(costs[1]?.[i], `${name}: the work with sixty items a team`).toEqual(
              costs[0]?.[i],
            );
          // One team's member: the candidate, the one item granted to it and
          // the rows a guard reads whatever it is asked, not a scope's items.
          expect(costs[1]?.[0]?.counts.rows).toBeLessThan(20);
        });

    for (const [label, policy] of [
      ["the plain policy", testPolicy()],
      ["clearance", CLEARED],
    ] as const)
      test(`a guard on the text index, of items in a scope a member does not read, under ${label}`, async () => {
        const costs: Work[] = [];
        for (const n of [5, 60]) {
          const log = openLog(backend, reachOf(n), policy);
          const ask = () =>
            log.indexed.guard(ASKER, {
              question: "release note",
              k: 20,
              at: AT,
              audience: [ONE, ALL],
            });
          costs.push(await costOf(log, ask));
          // team:t0's four and the one granted.
          expect((await ask()).items.length).toBe(5);
        }
        expect(costs[1]).toEqual(costs[0]);
      });

    test("a thousand members are judged about once each, whatever the reach holds", async () => {
      const members = Array.from({ length: 1000 }, (_, i) => person(`m${i}`, ["team:t0"]));
      const costs: Record<"candidate" | "index", number>[] = [];
      for (const n of [5, 60]) {
        const log = openLog(backend, reachOf(n));
        const candidate = await costOf(log, () =>
          log.plane.guard(ASKER, {
            question: "release",
            candidates: [id(1)],
            at: AT,
            audience: members,
          }),
        );
        const index = await costOf(log, () =>
          log.indexed.guard(ASKER, { question: "release", at: AT, audience: members }),
        );
        costs.push({ candidate: candidate.judged, index: index.judged });
      }
      expect(costs[1]).toEqual(costs[0]);
      expect(costs[1]?.candidate).toBeGreaterThanOrEqual(1000);
      expect(costs[1]?.candidate).toBeLessThanOrEqual(1100);
      expect(costs[1]?.index).toBeLessThanOrEqual(1100);
    });
  });

  describe("an audience resolved once answers as one judged item by item (card GV34)", () => {
    test("on every retrieval path and over candidates, over seeded logs, audiences and withholds", async () => {
      let excluded = 0;
      let returned = 0;
      let byGrant = 0;
      let kept = 0;
      // Seeds 44 and 49 draw a recipient whose clearance alone lowers the
      // rest's and an item withheld in a scope every member reads.
      const drawn =
        backend.name === "sqlite"
          ? Array.from({ length: 60 }, (_, i) => i + 1)
          : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 44, 49];
      const seeds = drawn.length;
      for (const s of drawn) {
        const c = caseOf(s);
        const logs = [
          await caseLog(backend, c, false, false),
          await caseLog(backend, c, true, false),
          await caseLog(backend, c, false, true),
        ];
        const at = `seed ${s}`;
        const answers = [];
        for (const log of logs) answers.push(await asked(log.planes, c));
        expect(answers[1], `${at}: the unindexed reads`).toEqual(answers[0]);
        const dumps = logs.map((l) => dump(l.db));
        expect(dumps[1], `${at}: what the log recorded`).toEqual(dumps[0]);
        // Batched, the same answers (the ids of a batch's events differ).
        const bare = (rs: Awaited<ReturnType<typeof asked>>) =>
          rs.map(({ event: _e, ...rest }) => rest);
        expect(bare(answers[2] as never), `${at}: batched`).toEqual(bare(answers[0] as never));
        // Exactly what the asker is given alone, less what a member may not read.
        const recipients = [ASKER, ...c.audience];
        const withheldFrom = (i: MemoryItem) =>
          c.withheld === i.id && recipients.some((r) => r.id !== i.owner);
        for (const [i, a] of (answers[0] ?? []).entries()) {
          const alone = c.items.filter((it) => a.alone.includes(it.id));
          const expected = alone.filter(
            (it) => audienceAdmits(c.policy, recipients, it, AT, c.purpose) && !withheldFrom(it),
          );
          expect([...a.items].sort(), `${at}, call ${i}`).toEqual(expected.map((it) => it.id));
          excluded += alone.length - expected.length;
          returned += expected.length;
          kept += alone.filter(withheldFrom).length;
          byGrant += expected.filter((it) =>
            c.audience.some((m) => !m.memberships.includes(it.scope)),
          ).length;
        }
        for (const l of logs) l.db.close();
      }
      // Vacuity guards.
      expect(excluded, "items an audience excluded").toBeGreaterThan(seeds);
      expect(returned, "items returned to an audience").toBeGreaterThan(seeds);
      expect(byGrant, "items a member reads by a grant alone").toBeGreaterThan(seeds / 4);
      expect(kept, "items a withhold kept from a member").toBeGreaterThan(0);
    }, 600_000);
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

interface Case {
  policy: Policy;
  purpose: string | undefined;
  items: MemoryItem[];
  audience: Actor[];
  /** An item of the asker's own scope its owner withholds, or undefined. */
  withheld: string | undefined;
  k: number;
}

/** Teams the asker reads, and one it does not (team:x), whose items it reaches by grants alone. */
const SCOPES = [...TEAMS, "team:x", ASKER.id, "person:m1"] as const;

function caseOf(seed: number): Case {
  const rng = seeded(seed * 7919);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)] as T;
  const some = <T>(xs: readonly T[], p: number) => xs.filter(() => rng() < p);
  const cleared = rng() < 0.5;
  const policy = cleared
    ? testPolicy({
        id: "drawn",
        purposes: { list: ["payroll"] },
        sensitivity: {
          categories: ["general", "pay"],
          clearance: [
            {
              reader: "person",
              reach: { general: pick(["normal", "sensitive"]), pay: "private" },
            },
            { reader: "team", reach: { general: "private" } },
            { member: "team:t1", reach: { general: "sensitive", pay: "sensitive" } },
            { member: "team:t2", purpose: "payroll", reach: { pay: "sensitive" } },
            { reader: "person", purpose: "payroll", reach: { pay: "normal", general: "normal" } },
          ],
        },
      })
    : testPolicy({ id: "drawn" });
  const audience: Actor[] = [];
  const members = 1 + Math.floor(rng() * 3);
  for (let i = 0; i < members; i++) {
    const teams = rng() < 0.3 ? [...TEAMS, "team:x"] : some([...TEAMS, "team:x"], 0.6);
    // Now and then the second actor of one id, its key's other memberships.
    const name = i > 0 && rng() < 0.2 ? "m0" : `m${i}`;
    const m = person(name, [...teams, ...(rng() < 0.15 ? [ASKER.id] : [])]);
    audience.push(rng() < 0.25 ? { ...m, level: "team" } : m);
  }
  const items: MemoryItem[] = [];
  const total = 12 + Math.floor(rng() * 20);
  for (let n = 1; n <= total; n++) {
    const scope = pick(SCOPES);
    const owner = scope.startsWith("person:")
      ? scope
      : pick([WRITER, WRITER, ASKER.id, "person:m0", "person:m1"]);
    const cls = pick(["semantic", "semantic", "episodic"] as const);
    const grants: Grant[] = [];
    if (scope === "team:x" || scope === "person:m1" ? rng() < 0.8 : rng() < 0.1)
      grants.push(read(ASKER.id, { class: cls }));
    for (const to of ["person:m0", "person:m1", "person:m*", "person:*", "person:m2"])
      if (rng() < 0.25)
        grants.push(
          read(to, {
            class: rng() < 0.85 ? cls : "procedural",
            expires: rng() < 0.85 ? LIVE : "2026-10-20T00:00:00Z",
          }),
        );
    const label = cleared
      ? {
          ...(rng() < 0.7
            ? { sensitivity: pick(["public", "normal", "private", "sensitive"] as const) }
            : {}),
          ...(rng() < 0.5 ? { category: pick(["general", "pay", "travel"]) } : {}),
        }
      : {};
    items.push(
      item(n, {
        scope,
        owner,
        class: cls,
        content: `release ${pick(["freeze", "budget", "rota"])} note ${n}`,
        grants,
        status: rng() < 0.85 ? "active" : "retired",
        valid_from: `2026-10-${String(1 + (n % 20)).padStart(2, "0")}T00:00:00Z`,
        ...(rng() < 0.1
          ? { valid_to: "2026-10-10T00:00:00Z", valid_from: "2026-10-01T00:00:00Z" }
          : {}),
        ...label,
        schema_version: Object.keys(label).length > 0 ? 2 : 1,
      } as Partial<MemoryItem>),
    );
  }
  const mine = items.filter((i) => i.scope === ASKER.id && i.owner === ASKER.id);
  return {
    policy,
    purpose: cleared && rng() < 0.4 ? "payroll" : undefined,
    items,
    audience,
    withheld: mine.length > 0 && rng() < 0.6 ? pick(mine).id : undefined,
    k: 100,
  };
}

/** The case's log, its planes one per retrieval path; `oracle` on card GV3's unindexed reads. */
async function caseLog(backend: Backend, c: Case, oracle: boolean, batched: boolean) {
  const db = backend.open();
  migrate(db);
  plant(db, c.items);
  const adapter = createFakeAdapter();
  for (const it of c.items) await adapter.write(it);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter,
    policy: c.policy,
    newId: () => id(900_000 + ++n),
    ...(batched ? { commit: { batch: { max_wait_ms: 0, max_size: 4 } } } : {}),
  };
  const planes = {
    default: createPlane(deps),
    core: createPlane({ ...deps, retrieval: { pipeline: "core" } }),
    index: createPlane({ ...deps, retrieval: { pipeline: "index" } }),
  };
  if (c.withheld !== undefined) {
    const set = await planes.default.withhold(ASKER, { item_id: c.withheld }, AT);
    expect(set.decision, set.event.reason).toBe("allow");
  }
  if (oracle) useProjectionReads(db, UNINDEXED);
  return { db, planes };
}

/** The guards of a case, each with what the asker is given alone. */
async function asked(planes: Record<"default" | "core" | "index", Plane>, c: Case) {
  const base = {
    question: "release",
    k: c.k,
    at: AT,
    ...(c.purpose === undefined ? {} : { purpose: c.purpose }),
  };
  const candidates = c.items.map((i) => i.id).reverse();
  const out = [];
  for (const [path, query] of [
    ["default", base],
    ["core", base],
    ["index", base],
    ["default", { ...base, candidates }],
    // Stopwords alone: every item of the pool is a candidate.
    ["index", { ...base, question: "the of" }],
  ] as const) {
    const alone = await planes[path].guard(ASKER, query);
    const g = await planes[path].guard(ASKER, { ...query, audience: c.audience });
    out.push({
      alone: alone.items.map((i) => i.id),
      items: g.items.map((i) => i.id),
      shown: g.items,
      explanations: g.explanations,
      filtered: g.filtered,
      event: g.event,
    });
  }
  return out;
}

const dump = (db: Db) =>
  [
    "SELECT seq, id, body FROM events ORDER BY seq",
    "SELECT read_id, rank, item_id, body FROM explanations ORDER BY read_id, rank",
  ].map((sql) =>
    db
      .prepare(sql)
      .all()
      .map((r) => JSON.stringify(r)),
  );
