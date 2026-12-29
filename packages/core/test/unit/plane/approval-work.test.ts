// Card GV59d2's counted budgets: what the approval queue and every act on it
// ask of the log, by statements run, rows returned and bodies parsed, never by
// a clock. On SQLite and embedded Postgres, over one set of requests in a log
// of two sizes ten times apart:
//
// 1. A list, one item's requests, a promotion, a refusal, a sweep, a batch's
//    plan and its act, and one item's timeline cost the same at both sizes.
// 2. A list costs a fixed number of statements, and a fixed number more for
//    each request its reader may decide; a request already closed costs its
//    item's events and no statement.
// 3. A batch act decides each request on its own, as it must, and reads what
//    it shares, the plan, once.
// 4. The planted regression: the same calls as they were before the card
//    (test/helpers/approvals-before) grow with the log at every one.
//
// The bulk lies in scopes no request is in, and then, active, in the very
// scope the requests are in, whose words a promotion's confirmations are
// counted among.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test, vi } from "vitest";
import { countingDb } from "../../../bench/count.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { appendEvent } from "../../../src/events.ts";
import { ingestRef } from "../../../src/ingest.ts";
import { acceptBatch, planBatch } from "../../../src/plane/approvals.ts";
import { formerKey } from "../../../src/plane/former-contents.ts";
import { itemEvents } from "../../../src/plane/item-events.ts";
import { type Actor, createPlane, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import * as before from "../../helpers/approvals-before/approvals.ts";
import { promote as promoteBefore } from "../../helpers/approvals-before/promote.ts";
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
    parseEvent: (...a: Parameters<typeof m.parseEvent>) => {
      work.parsed++;
      return m.parseEvent(...a);
    },
  };
});

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:x"],
  source: "user",
};
const ADA: Actor = {
  id: "person:ada",
  level: "person",
  memberships: ["person:ada", "team:x"],
  source: "user",
};
const POLICY = (() => {
  const base = testPolicy();
  return {
    ...base,
    write: base.write.map((r) => ({
      ...r,
      allowed_sources: [...r.allowed_sources, "import" as const],
      requires_review: true,
    })),
    approval: {
      routes: [
        { scope: "team", approvers: ["person:ada"], expires_after: 86_400 },
        { scope: "person", approvers: ["owner"], expires_after: 86_400 },
      ],
    },
  };
})();
const BATCH = "b1";

/** Appends `items` as allowed writes, and as many read events, as the plane would. */
function plant(db: Db, items: readonly MemoryItem[], reads: number, from: number): void {
  const base = { ts: "2026-10-25T11:00:00Z", schema_version: 1 as const, scope_from: null };
  db.transaction(() => {
    for (const [i, it] of items.entries())
      appendEvent(db, {
        ...base,
        id: id(from + i),
        op: "write",
        item_id: it.id,
        actor: it.owner,
        scope_to: it.scope,
        decision: "allow",
        reason: "planted",
        policy_id: "test/write/team",
        item: it,
      });
    for (let i = 0; i < reads; i++)
      appendEvent(db, {
        ...base,
        id: id(from + 500_000 + i),
        op: "read",
        item_id: null,
        actor: "person:w",
        scope_to: null,
        decision: "allow",
        reason: "planted",
        policy_id: "test/read/person",
        item_ids: [],
      });
  });
}

interface Shape {
  bulk: number;
  /** Requests waiting in the team, each ada's to decide. */
  waiting: number;
  /** Requests of the team already refused. */
  closed?: number;
  /** Put the bulk in the requests' own scope, active. */
  own?: boolean;
}

/** The requests, then the bulk: a log whose size is the only difference between two of them. */
async function world(backend: Backend, s: Shape) {
  const raw = backend.open();
  migrate(raw);
  const counter = countingDb(raw);
  let ids = 0;
  const deps: PlaneDeps = {
    db: counter.db,
    adapter: createFakeAdapter({ search: false }),
    policy: POLICY,
    newId: () => id(900_000 + ++ids),
  };
  const plane = createPlane(deps);
  const over = { owner: DANA.id };
  const held = async (it: MemoryItem, by: Actor) => {
    const { event } = await plane.write(by, it, AT);
    expect(event.decision, event.reason).toBe("allow");
  };
  for (let i = 1; i <= s.waiting; i++) await held(item(i, { ...over, scope: "team:x" }), DANA);
  for (let i = 1; i <= (s.closed ?? 0); i++) {
    await held(item(100 + i, { ...over, scope: "team:x" }), DANA);
    await plane.refuse(ADA, id(100 + i), "no", AT);
  }
  // Four staged rows of dana's own, in one batch.
  for (let i = 1; i <= 4; i++)
    await held(
      item(200 + i, {
        ...over,
        scope: DANA.id,
        kind: "import",
        provenance: {
          kind: "import",
          ref: ingestRef({ batch: BATCH, source: "pi", sha256: "a".repeat(64), locator: `l${i}` }),
          hash: `sha256:${"0".repeat(64)}`,
          actor: DANA.id,
        },
      }),
      { ...DANA, source: "import" },
    );
  plant(
    raw,
    Array.from({ length: s.bulk }, (_, i) =>
      item(10_000 + i, {
        owner: "person:w",
        scope: s.own === true ? "team:x" : i % 2 === 0 ? "team:far" : "person:w",
        status: s.own !== true && i % 3 === 0 ? "candidate" : "active",
      }),
    ),
    s.bulk,
    300_000,
  );
  // A handle looks once for the table of what items said before.
  formerKey(counter.db);
  const cost = async (call: () => unknown) => {
    counter.reset();
    work.parsed = 0;
    await call();
    const { statements, rows, transactions } = counter.counts();
    return { statements, rows, transactions, parsed: work.parsed };
  };
  return { raw, deps, plane, cost };
}
type World = Awaited<ReturnType<typeof world>>;

const planOf = (w: World, make = planBatch) => {
  const plan = make(w.deps, DANA, { batch: BATCH }, AT);
  expect(plan.will).toHaveLength(4);
  return plan;
};
const actOf = (plan: ReturnType<typeof planBatch>) => ({
  batch: BATCH,
  planned: plan.will.map((e) => ({ item_id: e.item_id, version: e.version, target: e.target })),
});

/** Every call the card holds to a budget, now and as it was. Each is run on a log of its own. */
const CALLS: Record<string, { now: (w: World) => unknown; was: (w: World) => unknown }> = {
  "the list": {
    now: (w) => w.plane.approvals(ADA, AT),
    was: (w) => before.approvals(w.deps, ADA, AT),
  },
  "one item's requests": {
    now: (w) => w.plane.approvals(ADA, AT, [id(1)]),
    was: (w) => before.approvals(w.deps, ADA, AT),
  },
  "an approval": {
    now: (w) => w.plane.promote(ADA, id(1), "team:x", AT, { review: true, reviewedVersion: 1 }),
    was: (w) =>
      promoteBefore(w.deps, ADA, id(1), "team:x", AT, { review: true, reviewedVersion: 1 }),
  },
  "a refusal": {
    now: (w) => w.plane.refuse(ADA, id(1), "no", AT),
    was: (w) => before.refuse(w.deps, ADA, id(1), "no", AT),
  },
  "a sweep that finds nothing due": {
    now: (w) => w.plane.expireRequests(ADA, "team:x", AT),
    was: (w) => before.expireRequests(w.deps, ADA, "team:x", AT),
  },
  "a batch's plan": {
    now: (w) => planOf(w),
    was: (w) => planOf(w, before.planBatch),
  },
  "a batch accepted": {
    now: (w) => {
      const plan = planOf(w);
      return acceptBatch(w.plane, w.deps, DANA, actOf(plan), AT, { plan });
    },
    was: (w) =>
      before.acceptBatch(
        { promote: async (...a) => promoteBefore(w.deps, ...a) },
        w.deps,
        DANA,
        actOf(planOf(w, before.planBatch)),
        AT,
      ),
  },
};

/** Each planted event is a round trip or more on Postgres, so its two sizes are smaller; ten times apart as well. */
const sizes = (backend: Backend) =>
  backend.name === "postgres" ? { SMALL: 50, LARGE: 500 } : { SMALL: 150, LARGE: 1_500 };
const SLOW = 120_000;

forEachBackend((backend) => {
  const { SMALL, LARGE } = sizes(backend);
  describe("the queue's cost does not grow with the log", () => {
    for (const [name, { now, was }] of Object.entries(CALLS))
      test(
        `${name} costs the same at ten times the log, and grew with it before`,
        async () => {
          const [small, large] = [
            await world(backend, { bulk: SMALL, waiting: 3, closed: 2 }),
            await world(backend, { bulk: LARGE, waiting: 3, closed: 2 }),
          ];
          const cheap = await small.cost(() => now(small));
          expect(await large.cost(() => now(large))).toEqual(cheap);
          // The planted regression, on the same shapes afresh.
          const [then, grown] = [
            await world(backend, { bulk: SMALL, waiting: 3, closed: 2 }),
            await world(backend, { bulk: LARGE, waiting: 3, closed: 2 }),
          ];
          const a = await then.cost(() => was(then));
          const b = await grown.cost(() => was(grown));
          expect(b.rows).toBeGreaterThan(a.rows + (LARGE - SMALL));
          expect(b.parsed).toBeGreaterThan(cheap.parsed);
        },
        SLOW,
      );

    for (const [name, { now }] of Object.entries(CALLS))
      test(`${name} costs the same however much its own scope holds`, async () => {
        const [small, large] = [
          await world(backend, { bulk: SMALL, waiting: 3, closed: 2, own: true }),
          await world(backend, { bulk: LARGE, waiting: 3, closed: 2, own: true }),
        ];
        const cheap = await small.cost(() => now(small));
        expect(await large.cost(() => now(large))).toEqual(cheap);
      });

    test("one item's timeline costs its own events", async () => {
      const [small, large] = [
        await world(backend, { bulk: SMALL, waiting: 1 }),
        await world(backend, { bulk: LARGE, waiting: 1 }),
      ];
      const cheap = await small.cost(() => itemEvents(small.deps, ADA, id(1), AT));
      expect(await large.cost(() => itemEvents(large.deps, ADA, id(1), AT))).toEqual(cheap);
      expect(itemEvents(small.deps, ADA, id(1), AT)).toHaveLength(1);
    });
  });

  test("a list costs a fixed step for each request its reader may decide, and no statement for a closed one", async () => {
    const at = async (waiting: number, closed: number) => {
      const w = await world(backend, { bulk: 20, waiting, closed });
      const cost = await w.cost(() => w.plane.approvals(ADA, AT));
      const list = await w.plane.approvals(ADA, AT);
      expect(list).toHaveLength(waiting + closed);
      expect(list.filter((r) => r.may_decide)).toHaveLength(waiting);
      return cost;
    };
    const [one, two, five] = [await at(1, 0), await at(2, 0), await at(5, 0)];
    const step = two.statements - one.statements;
    expect(five.statements).toBe(one.statements + 4 * step);
    expect(step).toBeLessThanOrEqual(8);
    const closed = await at(1, 6);
    expect(closed.statements).toBe(one.statements);
    // A closed request: its item's row found, its two events, and its item.
    expect(closed.rows - one.rows).toBeLessThanOrEqual(6 * 5);
  });

  test("an act given the plan does not make it again", async () => {
    const w = await world(backend, { bulk: 20, waiting: 0 });
    const v = await world(backend, { bulk: 20, waiting: 0 });
    const plan = planOf(w);
    const given = await w.cost(() => acceptBatch(w.plane, w.deps, DANA, actOf(plan), AT, { plan }));
    const alone = await v.cost(() => acceptBatch(v.plane, v.deps, DANA, actOf(planOf(v)), AT));
    const once = await world(backend, { bulk: 20, waiting: 0 });
    const made = await once.cost(() => planOf(once));
    // `alone` makes it twice: once here, once in the act.
    expect(alone.statements - given.statements).toBe(2 * made.statements);
    // A plan of another moment, filter or person is not taken for this one.
    const x = await world(backend, { bulk: 20, waiting: 0 });
    const stale = { ...planOf(x), at: "2026-10-25T12:00:01Z", will: [], cannot: [] };
    const [first, ...rest] = actOf(planOf(x)).planned;
    const done = await acceptBatch(
      x.plane,
      x.deps,
      DANA,
      { batch: BATCH, planned: [first as (typeof rest)[number]] },
      AT,
      { plan: stale },
    );
    expect(done.not_planned).toHaveLength(rest.length);
  });
});
