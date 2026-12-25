// Card GV22 (ADR 0072 decisions 4, 5 and 6; ADR 0073 decisions 9 and 15;
// the plan's rules 3, 4 and 5): an overloaded guard never admits more. Every
// proof is counted on an injected timer, never on the wall clock:
//
// - a saturated batch (card GV6): many guards at once from several askers,
//   more than a batch holds, some with a deadline the timer runs out (card
//   GV7); no answer returns an item the same call refuses unloaded at the same
//   projection (a guard over the answer's own ids, card GV40, one at a time
//   on a quiet twin), and a cut answer is a subset of what is admitted, never
//   more;
// - the log locked past the time left: the guard answers an empty context
//   with the deadline's rule, appends nothing, and appends nothing later,
//   once the lock frees (no record held in memory, plan rule 5);
// - an admission refusal (refusedGuard, the server's admission control):
//   the empty context with its rule, decided and recorded nowhere.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import {
  type Db,
  DbLockWaitError,
  forwardSnapshot,
  type TransactionOptions,
} from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { allEvents } from "../../../src/events.ts";
import {
  type Actor,
  createPlane,
  GUARD_DEADLINE_ID,
  GUARD_OVERLOADED_ID,
  GUARD_RATE_ID,
  type GuardQuery,
  type Plane,
  type PlaneDeps,
  refusedGuard,
} from "../../../src/plane.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const owner: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:platform", "team:payments"],
};
const sara: Actor = { id: "person:sara", level: "team", memberships: ["team:platform"] };
const lena: Actor = { id: "person:lena", level: "team", memberships: ["team:legal"] };
const ASKERS = [owner, sara, lena];

/** Items in reach of some askers and out of reach of others, one past its validity, one granted. */
function population(): MemoryItem[] {
  const out: MemoryItem[] = [];
  for (let n = 1; n <= 30; n++)
    out.push(
      item(n, {
        scope: n % 3 === 0 ? "team:payments" : "team:platform",
        content: `release freeze note ${n}`,
        confidence: 0.5 + (n % 5) / 10,
        ...(n === 4 ? { valid_to: "2026-10-20T00:00:00Z" } : {}),
      }),
    );
  out.push(
    item(40, {
      scope: "team:payments",
      content: "release freeze granted to lena",
      grants: [
        { to: "person:lena", class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" },
      ],
    }),
  );
  return out;
}

/**
 * A log over `db`, seeded, and a timer the test moves: each outermost
 * transaction moves it by `cost`, so a saturated server spends its guards'
 * deadlines; `locked` makes a transaction with a bounded wait fail as a lock
 * not taken in the time left, the timer moved by that time.
 */
async function log(raw: Db, batch?: { max_wait_ms: number; max_size: number }) {
  migrate(raw);
  let t = 0;
  const clock = { cost: 0, locked: false };
  let depth = 0;
  const db: Db = {
    dialect: raw.dialect,
    exec: (sql) => raw.exec(sql),
    prepare: (sql) => raw.prepare(sql),
    transaction<T>(fn: () => T, o?: TransactionOptions): T {
      if (depth === 0) {
        if (clock.locked && o?.waitMs !== undefined) {
          t += o.waitMs;
          throw new DbLockWaitError("the log's lock was not taken in the time left");
        }
        t += clock.cost;
      }
      depth++;
      try {
        return raw.transaction(fn, o);
      } finally {
        depth--;
      }
    },
    ...forwardSnapshot(raw),
    close: () => raw.close(),
  };
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy: testPolicy(),
    newId: () => id(900_000 + ++n),
    timer: () => t,
  };
  const plane = createPlane(deps);
  for (const it of population()) {
    const { event } = await plane.write(owner, it, AT);
    expect(event.decision, `seed write of ${it.id}`).toBe("allow");
  }
  const loaded = batch === undefined ? plane : createPlane({ ...deps, commit: { batch } });
  return { db, deps, plane, loaded, clock };
}

/** What the same call admits unloaded at the same projection: a guard over the answer's own ids, alone. */
async function admittedUnloaded(quiet: Plane, actor: Actor, q: GuardQuery, ids: string[]) {
  if (ids.length === 0) return new Set<string>();
  const r = await quiet.guard(actor, {
    question: q.question,
    at: q.at,
    candidates: ids,
    k: 100,
  });
  return new Set(r.items.map((i) => i.id));
}

describe("card GV22: an overloaded guard never admits more", () => {
  test("a saturated batch: no answer returns an item the unloaded call refuses", async () => {
    const loaded = await log(openSqlite(":memory:"), { max_wait_ms: 5, max_size: 4 });
    const quiet = await log(openSqlite(":memory:"));
    // Every transaction costs 3 on the timer, so a deadline of 4 runs out
    // under the load and the cut answers come from the single path.
    loaded.clock.cost = 3;
    const calls: [Actor, GuardQuery][] = [];
    for (let i = 0; i < 48; i++) {
      const actor = ASKERS[i % ASKERS.length] as Actor;
      calls.push([
        actor,
        {
          question: i % 2 === 0 ? "release freeze" : "freeze note",
          at: AT,
          k: 1 + (i % 7),
          ...(i % 4 === 3 ? { deadline_ms: 4 } : {}),
        },
      ]);
    }
    const answers = await Promise.all(calls.map(([a, q]) => loaded.loaded.guard(a, q)));
    let returned = 0;
    let cut = 0;
    for (const [i, r] of answers.entries()) {
      const [actor, q] = calls[i] as [Actor, GuardQuery];
      const ids = r.items.map((x) => x.id);
      const admitted = await admittedUnloaded(quiet.plane, actor, q, ids);
      for (const x of ids) expect(admitted.has(x), `${actor.id} got ${x} under load`).toBe(true);
      // And the whole unloaded answer admits at least what the loaded one returned.
      const unloaded = await quiet.plane.guard(actor, { ...q, k: 100, deadline_ms: undefined });
      const all = new Set(unloaded.items.map((x) => x.id));
      for (const x of ids) expect(all.has(x)).toBe(true);
      returned += ids.length;
      if (!r.complete) cut++;
    }
    // Not vacuous: items were returned, some answers were cut by the deadline,
    // and lena reached only her grant.
    expect(returned).toBeGreaterThan(20);
    expect(cut).toBeGreaterThan(0);
    for (const [i, r] of answers.entries())
      if (calls[i]?.[0] === lena) for (const x of r.items) expect(x.id).toBe(id(40));
  });

  test("the log locked past the time left: an empty context with its reason, and nothing appended later", async () => {
    const l = await log(openSqlite(":memory:"));
    const before = allEvents(l.db).length;
    l.clock.locked = true;
    const r = await l.plane.guard(sara, { question: "release freeze", at: AT, deadline_ms: 20 });
    expect(r).toMatchObject({
      items: [],
      explanations: [],
      filtered: 0,
      event: null,
      decision_id: null,
      policy_id: GUARD_DEADLINE_ID,
      complete: false,
      cut: { rule: GUARD_DEADLINE_ID, stage: "lock", fetched: 0, ranked: 0 },
    });
    expect(allEvents(l.db).length).toBe(before);
    // The lock frees; time passes; nothing held in memory is appended.
    l.clock.locked = false;
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
    await l.plane.read(owner, { text: "nothing matches this", at: AT });
    const after = allEvents(l.db);
    expect(after.length).toBe(before + 1);
    expect(after.at(-1)?.actor).toBe(owner.id);
  });

  test("an admission refusal is the empty context with its rule, decided and recorded nowhere", () => {
    for (const rule of [GUARD_OVERLOADED_ID, GUARD_RATE_ID] as const) {
      expect(refusedGuard(rule)).toEqual({
        items: [],
        explanations: [],
        filtered: 0,
        event: null,
        decision_id: null,
        policy_id: rule,
        timings: null,
        complete: false,
        cut: { rule, stage: "admission", fetched: 0, ranked: 0 },
      });
    }
    expect(GUARD_OVERLOADED_ID).toBe("engram/guard/overloaded");
    expect(GUARD_RATE_ID).toBe("engram/guard/rate");
  });
});
