// Retention, fixes of the independent review of PR 4 (findings P4-1 to P4-12,
// card E2.4, ADR 0025's amendments). Each test reproduces the reviewer's
// probe and fails on the code it was written against.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { auditStatement } from "../../../src/audit/report.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { scopeDiff } from "../../../src/diff.ts";
import { currentItems } from "../../../src/events.ts";
import { keepChain } from "../../../src/log/chain.ts";
import { withholdLookup } from "../../../src/plane/withheld.ts";
import { type Actor, adoptStoreItems, createPlane, inWriteQueue } from "../../../src/plane.ts";
import { RETIRED_CONTENT_ID } from "../../../src/policy/evaluate.ts";
import { mayRetireByTtl } from "../../../src/policy/retention.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { visibleEvents } from "../../../src/visible.ts";
import { AT, fresh, id, item, testPolicy } from "./helpers.ts";

const omar: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:platform"],
};
const user: Actor = { ...omar, source: "user" };

type Rule = Policy["retention"][number];
const rule = (over: Partial<Rule>): Rule => ({
  scope: "person",
  class: "semantic",
  ttl: null,
  budget: null,
  eviction: "recency",
  ...over,
});

const ALL = ["user", "document", "tool", "model", "import", "compaction"] as const;
/** Every source admitted at every level, so only retention and retired content deny. */
const open = (retention: Rule[]) =>
  testPolicy({
    retention,
    write: (["person", "role", "team", "org"] as const).map((scope) => ({
      scope,
      allowed_sources: [...ALL],
      confidence_floor: 0,
      forbidden_classes: [],
      requires_review: false,
    })),
  });

const mine = (n: number, over: Partial<MemoryItem> = {}) =>
  item(n, { scope: "person:omar", ...over });
const statusOf = (db: Parameters<typeof currentItems>[0]) =>
  Object.fromEntries(currentItems(db).map((i) => [i.id, i.status]));

describe("P4-1: the write that just landed is never its own budget check's victim", () => {
  test("utility with every old item read: an old item goes, the new one stays and says so", async () => {
    const { plane, db } = fresh(open([rule({ budget: 2, eviction: "utility" })]));
    await plane.write(user, mine(1, { content: "alpha" }), AT);
    await plane.write(user, mine(2, { content: "beta" }), AT);
    await plane.read(omar, { text: "alpha", at: AT });
    await plane.read(omar, { text: "beta", at: AT });
    const third = await plane.write(user, mine(3, { content: "gamma" }), AT);
    // Both old items were read once; the tie falls to recency: item 1.
    expect(third.retention.map((e) => e.item_id)).toEqual([id(1)]);
    expect(statusOf(db)).toEqual({ [id(1)]: "retired", [id(2)]: "active", [id(3)]: "active" });
    expect(third.item?.status).toBe(statusOf(db)[id(3)]);
  });
});

describe("P4-2: expired items not yet swept hold no budget slot", () => {
  test("the write evicts nothing while an expired item is still active", async () => {
    const { plane, db } = fresh(open([rule({ budget: 2, eviction: "utility", ttl: 60 })]));
    // Item 1 is past its ttl at AT, and was read twice before; item 2 is live, read once.
    await plane.write(user, mine(1, { content: "alpha", valid_from: "2026-10-25T11:58:00Z" }), AT);
    await plane.write(user, mine(2, { content: "beta", valid_from: "2026-10-25T11:59:30Z" }), AT);
    for (const text of ["alpha", "alpha", "beta"])
      await plane.read(omar, { text, at: "2026-10-25T11:59:40Z" });
    const third = await plane.write(user, mine(3, { content: "gamma", valid_from: AT }), AT);
    expect(third.retention).toEqual([]);
    // Not retired on the write path either: the read-time exclusion stays visible.
    expect(statusOf(db)).toEqual({ [id(1)]: "active", [id(2)]: "active", [id(3)]: "active" });
  });
});

describe("P4-3: only a retire or evict event makes content retired", () => {
  test("an item written with status retired blocks nobody", async () => {
    const { plane } = fresh(open([]));
    const tool = { ...omar, source: "tool" as const };
    const planted = await plane.write(
      tool,
      item(1, { content: "Deploys freeze on Fridays", status: "retired" }),
      AT,
    );
    expect(planted.event.decision).toBe("allow");
    const other: Actor = { id: "person:sara", level: "team", memberships: ["team:platform"] };
    const later = await plane.write(
      { ...other, source: "tool" },
      item(2, { owner: "person:sara", content: "deploys freeze on fridays" }),
      AT,
    );
    expect(later.event.decision).toBe("allow");
  });

  test("an item retired by an eviction still blocks", async () => {
    const { plane } = fresh(open([rule({ budget: 1, scope: "team" })]));
    await plane.write(user, item(1, { content: "Deploys freeze on Fridays" }), AT);
    await plane.write(user, item(2, { content: "something else" }), AT);
    const restated = await plane.write(
      { ...omar, source: "tool" },
      item(3, { content: "deploys freeze on fridays" }),
      AT,
    );
    expect(restated.event.policy_id).toBe(RETIRED_CONTENT_ID);
  });
});

describe("P4-4: eviction reasons reveal nothing to a writer who cannot read the scope", () => {
  // testPolicy has no read-matrix row for role: a role-level member of
  // team:platform may write there and reads nothing of it.
  const blind: Actor = {
    id: "person:rita",
    level: "role",
    memberships: ["team:platform"],
    source: "user",
  };

  test.each(["recency", "utility"] as const)("%s", async (eviction) => {
    const { plane } = fresh(open([rule({ scope: "team", budget: 1, eviction })]));
    await plane.write(user, item(1), AT);
    const second = await plane.write(blind, item(2, { owner: "person:rita" }), AT);
    expect(second.retention).toHaveLength(1);
    const [evict] = second.retention;
    expect(evict?.reason).not.toContain(id(1));
    expect(evict?.reason).not.toMatch(/seq|reads returned|holds \d/);
    // A reader of the scope still gets the full reason.
    const third = await plane.write(user, item(3), AT);
    expect(third.retention[0]?.reason).toContain(id(2));
  });
});

describe("P4-6: one actor's clock cannot retire a shared scope by ttl", () => {
  const YEAR_AHEAD = "2027-10-25T12:00:00Z";
  const ttl = open([rule({ scope: "team", ttl: 86_400 }), rule({ ttl: 86_400 })]);

  test("a sweep a year ahead by a session (no user source) retires nothing in team scope", async () => {
    const { plane, db } = fresh(ttl);
    await plane.write(user, item(1, { valid_from: AT }), AT);
    for (const sweeper of [omar, { ...omar, source: "model" as const }]) {
      const report = await plane.retain(sweeper, "team:platform", YEAR_AHEAD);
      expect(report.expired).toEqual([]);
    }
    expect(statusOf(db)[id(1)]).toBe("active");
    // Reads exclude it all the same: nothing leaks.
    expect((await plane.read(omar, { at: YEAR_AHEAD })).items).toEqual([]);
  });

  test("the reviewer's probe in the far future: only a user may retire shared items by ttl", async () => {
    const { plane, db } = fresh(ttl);
    await plane.write(user, item(1, { valid_from: AT }), AT);
    const far = "9999-12-31T00:00:00Z";
    expect((await plane.retain(omar, "team:platform", far)).expired).toEqual([]);
    expect((await plane.retain(user, "team:platform", far)).expired).toEqual([id(1)]);
    expect(statusOf(db)[id(1)]).toBe("retired");
  });

  test("an actor's own person scope follows its own clock", async () => {
    const { plane } = fresh(ttl);
    await plane.write(user, mine(1, { valid_from: AT }), AT);
    expect((await plane.retain(omar, "person:omar", YEAR_AHEAD)).expired).toEqual([id(1)]);
  });
});

describe("P4-8: the write queue refuses to be entered from inside itself", () => {
  test("a nested call rejects, and the queue goes on", async () => {
    const { plane, db } = fresh(open([]));
    const nested = inWriteQueue(db, () => inWriteQueue(db, () => 1));
    await expect(nested).rejects.toThrow(/inside the write queue/);
    const after = await plane.write(user, mine(1), AT);
    expect(after.event.decision).toBe("allow");
  });
});

describe("P4-10: adoption reports the evictions its writes cause", () => {
  test("two store items into a budget of one", async () => {
    const store = createFakeAdapter();
    await store.write(mine(1));
    await store.write(mine(2));
    const db = openSqlite(":memory:");
    migrate(db);
    let n = 0;
    const deps = {
      db,
      adapter: store,
      policy: open([rule({ budget: 1 })]),
      newId: () => id(900_000 + ++n),
    };
    const owner: Actor = { id: "person:omar", level: "person", memberships: ["person:omar"] };
    const report = await adoptStoreItems(deps, owner, "person:omar", AT);
    expect(report.allowed).toBe(2);
    expect(report.evictions.map((e) => [e.op, e.item_id])).toEqual([["evict", id(1)]]);
  });
});

describe("P4-12: a manual overage is asked about once per state", () => {
  test("sweeps repeat no ask until something in the class changes", async () => {
    const { plane } = fresh(open([rule({ budget: 1, eviction: "manual" })]));
    await plane.write(user, mine(1), AT);
    const second = await plane.write(user, mine(2), AT);
    expect(second.retention.map((e) => e.decision)).toEqual(["ask"]);
    expect((await plane.retain(omar, "person:omar", AT)).events).toEqual([]);
    expect((await plane.retain(omar, "person:omar", AT)).events).toEqual([]);
    const third = await plane.write(user, mine(3), AT);
    expect(third.retention.map((e) => e.decision)).toEqual(["ask"]);
    expect(plane.events().filter((e) => e.decision === "ask")).toHaveLength(2);
  });
});

test("P4-1, plane-level: a write's result is the item as it stands after its slot", async () => {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const plane = createPlane({
    db,
    adapter: createFakeAdapter(),
    policy: open([rule({ budget: 1, eviction: "utility" })]),
    newId: () => id(900_000 + ++n),
  });
  await plane.write(user, mine(1, { content: "alpha" }), AT);
  await plane.read(omar, { text: "alpha", at: AT });
  const second = await plane.write(user, mine(2, { content: "beta" }), AT);
  expect(second.item?.status).toBe("active");
  expect(second.retention.map((e) => e.item_id)).toEqual([id(1)]);
});

// Verification of the fix pass (findings P4-13 to P4-16).

describe("P4-13: an item's own ttl cannot plant retired content", () => {
  test("the reviewer's ttl:1 plant: the restating write lands", async () => {
    const { plane } = fresh(open([]));
    const tool = { ...omar, source: "tool" as const };
    const planted = await plane.write(
      tool,
      item(1, { content: "Rotate keys monthly", ttl: 1 }),
      AT,
    );
    expect(planted.event.decision).toBe("allow");
    const swept = await plane.retain(user, "team:platform", "2026-10-25T12:00:05Z");
    expect(swept.expired).toEqual([id(1)]);
    const restated = await plane.write(
      tool,
      item(2, { content: "rotate keys monthly" }),
      "2026-10-25T12:00:06Z",
    );
    expect(restated.event.decision).toBe("allow");
  });

  test("a rule's ttl still makes content retired", async () => {
    const { plane } = fresh(open([rule({ scope: "team", ttl: 1 })]));
    await plane.write(user, item(1, { content: "Rotate keys monthly" }), AT);
    await plane.retain(user, "team:platform", "2026-10-25T12:00:05Z");
    const restated = await plane.write(
      { ...omar, source: "tool" },
      item(2, { content: "rotate keys monthly" }),
      "2026-10-25T12:00:06Z",
    );
    expect(restated.event.policy_id).toBe(RETIRED_CONTENT_ID);
  });
});

describe("P4-15: only a person scope is an actor's own", () => {
  test("an actor whose id is a shared scope retires nothing there by ttl", async () => {
    expect(mayRetireByTtl({ id: "team:platform", source: "model" }, "team:platform")).toBe(false);
    expect(mayRetireByTtl({ id: "org" }, "org")).toBe(false);
    expect(mayRetireByTtl({ id: "person:omar" }, "person:omar")).toBe(true);
    const { plane, db } = fresh(open([rule({ scope: "team", ttl: 60 })]));
    await plane.write(user, item(1, { valid_from: AT }), AT);
    const team: Actor = {
      id: "team:platform",
      level: "team",
      memberships: ["team:platform"],
      source: "model",
    };
    const report = await plane.retain(team, "team:platform", "9999-12-31T00:00:00Z");
    expect(report.expired).toEqual([]);
    expect(currentItems(db)[0]?.status).toBe("active");
  });
});

describe("P4-16: the nesting guard refuses only real nesting", () => {
  test("a callback that fires after its slot ended may queue", async () => {
    const { db } = fresh(open([]));
    let later: Promise<number> | undefined;
    await inWriteQueue(db, () => {
      later = new Promise<number>((resolve, reject) => {
        setTimeout(() => {
          inWriteQueue(db, () => 7).then(resolve, reject);
        }, 20);
      });
    });
    await expect(later).resolves.toBe(7);
  });

  test("a call awaited inside its slot is still refused", async () => {
    const { db } = fresh(open([]));
    await expect(
      inWriteQueue(db, async () => {
        await new Promise((r) => setTimeout(r, 5));
        return inWriteQueue(db, () => 1);
      }),
    ).rejects.toThrow(/inside the write queue/);
  });
});

// Card GV31's fourth fix pass: an eviction reason in a scope the writer may
// read counted every reader's reads and named seqs and ids; under the
// server's option (PlaneDeps.redactRetention) every reason is worded as for
// a scope the writer may not read, and in any mode a class holding an item
// withheld from the writer names none.
describe("GV31: eviction reasons that name nothing the writer may not know", () => {
  const team = (n: number, owner: Actor, content: string) =>
    item(n, { scope: "team:platform", owner: owner.id, content });
  const sam: Actor = {
    id: "person:sam",
    level: "person",
    memberships: ["person:sam", "team:platform"],
    source: "user",
  };
  const teamRule = rule({ scope: "team", budget: 2, eviction: "utility" });

  test("without the flag a readable scope's reason counts reads and names ids and seqs; with it, none", async () => {
    const plain = fresh(open([teamRule]));
    await plain.plane.write(user, team(1, user, "alpha"), AT);
    await plain.plane.write(user, team(2, user, "beta"), AT);
    const before = await plain.plane.write(user, team(3, user, "gamma"), AT);
    expect(before.retention[0]?.reason).toMatch(
      /holds 3 active semantic items.*reads returned it.*seq \d+.*item /,
    );
    const env = fresh(open([teamRule]));
    const shaped = createPlane({ ...env.deps, redactRetention: true });
    await shaped.write(user, team(1, user, "alpha"), AT);
    await shaped.write(user, team(2, user, "beta"), AT);
    const after = await shaped.write(user, team(3, user, "gamma"), AT);
    // The same victim, the decision unchanged; the words name nothing.
    expect(after.retention.map((e) => e.item_id)).toEqual(before.retention.map((e) => e.item_id));
    expect(after.retention[0]?.reason).toBe(
      "scope team:platform is over its semantic budget; an item was evicted by utility; retired, kept in the log and the store",
    );
  });

  test("a withheld item in the class is never named, nor counted, in the writer's reason; a log with no withhold is as before", async () => {
    // A withhold keeps an item of the person's own scope (card TW11) from every
    // other reader, a member of that scope among them, who writes there.
    const hr: Actor = {
      id: "person:hr",
      level: "person",
      memberships: ["person:sam"],
      source: "user",
    };
    const own = (n: number, owner: Actor, content: string) =>
      item(n, { scope: "person:sam", owner: owner.id, content });
    const run = async (withhold: boolean) => {
      const { plane } = fresh(open([rule({ budget: 2, eviction: "utility" })]));
      await plane.write(sam, own(1, sam, "sam's alpha"), AT);
      if (withhold)
        expect((await plane.withhold(sam, { item_id: id(1) }, AT)).event.decision).toBe("allow");
      await plane.write(hr, own(2, hr, "beta"), AT);
      // Sam reads alpha once, so utility retires hr's beta, an item hr may read.
      await plane.read(sam, { text: "alpha", at: AT });
      return (await plane.write(hr, own(3, hr, "gamma"), AT)).retention;
    };
    const held = await run(true);
    expect(held).toHaveLength(1);
    expect(held[0]?.item_id).toBe(id(2));
    const reason = held[0]?.reason ?? "";
    expect(reason).not.toContain(id(1));
    expect(reason).not.toMatch(/holds \d+ active/);
    expect(reason).toBe(
      "scope person:sam is over its semantic budget; an item was evicted by utility; retired, kept in the log and the store",
    );
    // With no withhold the reason is the full one, as before.
    expect((await run(false))[0]?.reason).toMatch(
      /^scope person:sam holds 3 active semantic items, budget 2; evicted the least read/,
    );
  });
});

// Card GV31's fifth fix pass: a withheld item is answered as never shared on
// every eviction surface, and a protect_trusted refusal names no count while
// one is in the scope or under the option.
describe("GV31: a withheld victim on every eviction surface", () => {
  const sam: Actor = {
    id: "person:sam",
    level: "person",
    memberships: ["person:sam"],
    source: "user",
  };
  const hr: Actor = {
    id: "person:hr",
    level: "person",
    memberships: ["person:sam"],
    source: "user",
  };
  const own = (n: number, owner: Actor, content: string) =>
    item(n, { scope: "person:sam", owner: owner.id, content });
  const hrView = (env: ReturnType<typeof fresh>) => ({
    policy: env.policy,
    at: AT,
    current: (k: string) => currentItems(env.db).find((i) => i.id === k),
    withheld: withholdLookup(env.db, AT, undefined),
  });
  const world = async (withhold: boolean) => {
    const env = fresh(open([rule({ budget: 2, eviction: "utility" })]));
    await env.plane.write(sam, own(1, sam, "sam's alpha"), AT);
    if (withhold) await env.plane.withhold(sam, { item_id: id(1) }, AT);
    await env.plane.write(hr, own(2, hr, "beta"), AT);
    return env;
  };

  test("a withheld victim is left out of the write's answer and the timeline; without a withhold it is there", async () => {
    for (const withhold of [true, false]) {
      const env = await world(withhold);
      const third = await env.plane.write(hr, own(3, hr, "gamma"), AT);
      // The victim is sam's alpha (least read, oldest) either way: the decision stands.
      expect(statusOf(env.db)[id(1)]).toBe("retired");
      expect(third.retention.map((e) => e.item_id)).toEqual(withhold ? [] : [id(1)]);
      const timeline = visibleEvents(hr, env.plane.events(), hrView(env));
      expect(timeline.some((e) => e.item_id === id(1))).toBe(!withhold);
      expect(timeline.some((e) => e.op === "evict")).toBe(!withhold);
    }
  });

  // The sixth check: a withhold set after the eviction drops that eviction
  // from hr's timeline too, whose stored reason names the victim's id.
  test("an eviction of an item withheld later is dropped from the timeline, reason and all", async () => {
    const env = await world(false);
    await env.plane.write(hr, own(3, hr, "gamma"), AT);
    const named = () =>
      visibleEvents(hr, env.plane.events(), hrView(env)).filter(
        (e) => e.item_id === id(1) || e.reason.includes(id(1)),
      );
    expect(named().length).toBeGreaterThan(0);
    expect((await env.plane.withhold(sam, { item_id: id(1) }, AT)).event.decision).toBe("allow");
    expect(named()).toEqual([]);
  });

  // The sixth check: hr's answers in the world with sam's withheld victim
  // equal hr's answers in the world where sam's item never existed.
  test("for hr, the world with a withheld victim is the world without it", async () => {
    const shape = async (exists: boolean) => {
      const env = fresh(open([rule({ budget: 2, eviction: "utility" })]));
      // A chained log, as a served one is, so its audit statement is given.
      let salts = 0;
      keepChain(env.db, { salt: () => Buffer.alloc(32, ++salts) });
      if (exists) {
        await env.plane.write(sam, own(1, sam, "sam's alpha"), AT);
        await env.plane.withhold(sam, { item_id: id(1) }, AT);
      }
      const w2 = await env.plane.write(hr, own(2, hr, "beta"), AT);
      const w3 = await env.plane.write(hr, own(3, hr, "gamma"), AT);
      const timeline = visibleEvents(hr, env.plane.events(), hrView(env)).map(
        (e) => `${e.op} ${e.decision} ${e.actor} ${e.item_id ?? "-"}`,
      );
      const audit = auditStatement(env.db, {
        from: "2026-01-01T00:00:00Z",
        to: "2027-01-01T00:00:00Z",
        at: AT,
        policy: env.policy,
        viewer: hr,
      }).predicate;
      return {
        retention: [w2.retention.length, w3.retention.length],
        timeline,
        counted: audit.events.counted,
        by_op: audit.by_op,
        by_decision: audit.by_decision,
      };
    };
    expect(await shape(true)).toEqual(await shape(false));
  });
  // The sixth check: a scope diff's side position is read from the events the
  // timeline shows, so a later event of a withheld item does not move it.
  test("a scope diff's side seq is the last event hr is shown, not a withheld item's", async () => {
    const env = await world(true);
    const { event } = await env.plane.write(
      sam,
      { ...own(1, sam, "sam's alpha, v2"), version: 2 },
      AT,
    );
    expect(event.decision, event.reason).toBe("allow");
    const shown = visibleEvents(hr, env.plane.events(), hrView(env)).map((e) => e.seq);
    const d = scopeDiff(env.db, env.policy, hr, { scope: "person:sam", from: { seq: -1 } }, AT);
    expect(d.answered).toBe(true);
    expect(d.to?.seq).toBe(Math.max(...shown));
    expect(d.to?.seq ?? Number.POSITIVE_INFINITY).toBeLessThan(event.seq);
  });
  test("a sweep lists no withheld id it retires, and lists it with no withhold", async () => {
    for (const withhold of [true, false]) {
      const env = fresh(open([rule({ ttl: 60 })]));
      // Past its ttl at AT; the sweep retires it.
      await env.plane.write(sam, own(1, sam, "sam's alpha"), AT);
      await env.plane.write(
        sam,
        item(4, {
          scope: "person:sam",
          owner: sam.id,
          content: "sam's old note",
          valid_from: "2026-10-25T11:58:00Z",
        }),
        AT,
      );
      if (withhold) await env.plane.withhold(sam, { item_id: id(4) }, AT);
      const swept = await env.plane.retain(hr, "person:sam", AT);
      expect(statusOf(env.db)[id(4)]).toBe("retired");
      expect(swept.expired.includes(id(4))).toBe(!withhold);
      expect(swept.events.some((e) => e.item_id === id(4))).toBe(!withhold);
    }
  });
  test("protect_trusted's refusal names no count while a withheld item is in the scope, nor under the option", async () => {
    const policy = (() => {
      const base = open([rule({ budget: 2, eviction: "utility" })]);
      return { ...base, trust: { ...(base.trust ?? {}), protect_trusted: "on" as const } };
    })();
    const model: Actor = { ...hr, source: "model" };
    const refusal = async (withhold: boolean, redactRetention: boolean) => {
      const env = fresh(policy);
      const plane = redactRetention
        ? createPlane({ ...env.deps, redactRetention: true })
        : env.plane;
      await plane.write(sam, own(1, sam, "sam's alpha"), AT);
      if (withhold) await plane.withhold(sam, { item_id: id(1) }, AT);
      await plane.write(hr, own(2, hr, "beta"), AT);
      return (await plane.write(model, own(3, hr, "a model's gamma"), AT)).event;
    };
    const counted = await refusal(false, false);
    expect(counted.decision).toBe("deny");
    expect(counted.reason).toMatch(/over its semantic budget of 2/);
    for (const [withhold, flag] of [
      [true, false],
      [false, true],
      [true, true],
    ] as const) {
      const e = await refusal(withhold, flag);
      expect(e.decision).toBe("deny");
      expect(e.reason).not.toMatch(/\d/);
    }
  });
});

describe("GV31: a withhold is judged at the log's access time", () => {
  test("a write dated inside a withhold that the log's clock has passed sees it ended, as a by-id read does", async () => {
    const sam: Actor = {
      id: "person:sam",
      level: "person",
      memberships: ["person:sam"],
      source: "user",
    };
    const hr: Actor = {
      id: "person:hr",
      level: "person",
      memberships: ["person:sam"],
      source: "user",
    };
    const own = (n: number, owner: Actor, content: string) =>
      item(n, { scope: "person:sam", owner: owner.id, content });
    const { plane, db } = fresh(open([rule({ budget: 2, eviction: "utility" })]));
    await plane.write(sam, own(1, sam, "sam's alpha"), AT);
    const until = "2026-10-25T13:00:00Z";
    expect((await plane.withhold(sam, { item_id: id(1), until }, AT)).event.decision).toBe("allow");
    // The log's clock moves past the withhold's end.
    await plane.write(
      sam,
      item(9, { scope: "person:sam", owner: sam.id, content: "later", class: "episodic" }),
      "2026-10-26T00:00:00Z",
    );
    // A by-id read at a time inside the window sees the item again (unlessHeld, at the access time).
    const { unlessHeld } = await import("../../../src/plane/withheld.ts");
    const sams = currentItems(db).find((i) => i.id === id(1));
    expect(unlessHeld(db, hr, sams, AT, undefined)?.id).toBe(id(1));
    // So does the budget's wording: the withhold has ended, and the victim is named.
    await plane.write(hr, own(2, hr, "beta"), AT);
    const third = await plane.write(hr, own(3, hr, "gamma"), AT);
    expect(third.retention[0]?.item_id).toBe(id(1));
    expect(third.retention[0]?.reason ?? "").toContain(id(1));
  });
});
