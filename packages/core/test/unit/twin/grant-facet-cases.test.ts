// Card TW12 beyond its acceptance test: the facet grant's plan and act over
// the cases its card and its brief name. Each item is judged by exactly the
// checks a single grant change runs, each change is its own event, the act's
// summary says what it skipped and why without naming anything the actor may
// not see, and card TW7's keyed slots never pass a grant to a replacement
// unchecked. Real Plane over the fake adapter under the twin profile.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { type Actor, InvalidCallError } from "../../../src/actor.ts";
import { itemById } from "../../../src/items.ts";
import type { Plane } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { Grant, MemoryItem } from "../../../src/schema.ts";
import { FACET_GRANT_MAX, grantFacet, planFacetGrant } from "../../../src/twin/grant-facet.ts";
import { writeFact } from "../../../src/twin/slots.ts";
import { fresh } from "../plane/helpers.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);

const OCT = "2026-10-01T09:00:00Z";
const NOV = "2026-11-01T09:00:00Z";
const DEC = "2026-12-06T10:00:00Z";
const LATER = "2026-12-06T11:00:00Z";

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "role:lead"],
  source: "user",
};
const AGENT: Actor = { ...DANA, source: "model" };
const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};
const KIM: Actor = {
  id: "person:kim",
  level: "person",
  memberships: ["person:kim", "role:lead"],
  source: "user",
};
const TO_SAM: Grant = {
  to: SAM.id,
  class: "semantic",
  mode: "read",
  expires: "2027-03-01T00:00:00Z",
};

const fact = (facet: "expertise" | "employment" | "preferences", key: string, value: string) => ({
  facet,
  key,
  value,
});

const landed = (r: {
  item: MemoryItem | null;
  event: { decision: string; reason: string } | null;
}) => {
  expect(r.event?.decision, r.event?.reason).toBe("allow");
  return r.item as MemoryItem;
};

const plannedOf = (plan: ReturnType<typeof planFacetGrant>) =>
  plan.will.map(({ item_id, version }) => ({ item_id, version }));

const samReads = async (plane: Plane, at = LATER) =>
  (await plane.read(SAM, { at })).items.map((i) => i.id).sort();

async function twoFacts() {
  const env = fresh(TWIN);
  const a = landed(await writeFact(env.deps, DANA, { fact: fact("expertise", "a", "alpha") }, OCT));
  const b = landed(await writeFact(env.deps, DANA, { fact: fact("expertise", "b", "beta") }, OCT));
  return { ...env, a, b };
}

describe("the plan: the plane's own answer per item", () => {
  test("an item that held its agent's words, rewritten in Dana's own, cannot be granted (engram/grant/held-untrusted)", async () => {
    const { deps, plane } = fresh(TWIN);
    const guess = landed(
      await writeFact(deps, AGENT, { fact: fact("expertise", "domain", "billing") }, OCT),
    );
    const mine = await plane.write(
      DANA,
      {
        ...guess,
        content: fact("expertise", "domain", "billing and payments"),
        version: guess.version + 1,
        store_ref: null,
      } as MemoryItem,
      NOV,
    );
    expect(mine.item?.provenance.kind, mine.event.reason).toBe("user");
    const plan = planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, DEC);
    expect(plan.will).toEqual([]);
    expect(plan.cannot.map((e) => [e.item_id, e.policy_id])).toEqual([
      [guess.id, "engram/grant/held-untrusted"],
    ]);
    // A lone grant change says the same.
    const lone = await plane.changeGrants(DANA, guess.id, { add: [TO_SAM] }, DEC);
    expect(lone.event.policy_id).toBe("engram/grant/held-untrusted");
  });

  test("lists only the actor's own facts of the facet, in scopes it reads as a member; never another's, another facet or a retired one", async () => {
    const { deps, plane } = fresh(TWIN);
    const mine = landed(
      await writeFact(deps, DANA, { fact: fact("expertise", "a", "alpha") }, OCT),
    );
    const inRole = landed(
      await writeFact(
        deps,
        DANA,
        { fact: fact("expertise", "b", "beta"), scope: "role:lead" },
        OCT,
      ),
    );
    landed(await writeFact(deps, DANA, { fact: fact("preferences", "c", "gamma") }, OCT));
    landed(await writeFact(deps, KIM, { fact: fact("expertise", "d", "delta") }, OCT));
    landed(
      await writeFact(
        deps,
        KIM,
        { fact: fact("expertise", "e", "epsilon"), scope: "role:lead" },
        OCT,
      ),
    );
    const gone = landed(await writeFact(deps, DANA, { fact: fact("expertise", "f", "phi") }, OCT));
    const retired = await plane.write(
      DANA,
      { ...gone, status: "retired", version: gone.version + 1, store_ref: null } as MemoryItem,
      NOV,
    );
    expect(retired.event.decision, retired.event.reason).toBe("allow");
    const plan = planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, DEC);
    expect([...plan.will, ...plan.cannot].map((e) => e.item_id).sort()).toEqual(
      [mine.id, inRole.id].sort(),
    );
    // In the plan's order: scope, then key.
    expect(plan.will.map((e) => e.scope)).toEqual([DANA.id, "role:lead"]);
    // Kim's plan of the same facet names only Kim's.
    const kims = planFacetGrant(deps, KIM, { facet: "expertise", add: [TO_SAM] }, DEC);
    expect([...kims.will, ...kims.cannot].every((e) => e.key === "d" || e.key === "e")).toBe(true);
  });

  test("an agent's plan, under the agent's own source, cannot grant anything (engram/grant/source)", async () => {
    const { deps, a, b } = await twoFacts();
    const plan = planFacetGrant(deps, AGENT, { facet: "expertise", add: [TO_SAM] }, DEC);
    expect(plan.will).toEqual([]);
    expect(plan.cannot.map((e) => e.item_id).sort()).toEqual([a.id, b.id].sort());
    expect(plan.counts.by_rule).toEqual({ "engram/grant/source": 2 });
  });

  test("the digest names the plan: the same with nothing changed, another once an item moves on", async () => {
    const { deps, plane, a } = await twoFacts();
    const one = planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, DEC);
    const two = planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, LATER);
    expect(two.digest).toBe(one.digest);
    const other = planFacetGrant(
      deps,
      DANA,
      { facet: "expertise", add: [{ ...TO_SAM, to: KIM.id }] },
      DEC,
    );
    expect(other.digest).not.toBe(one.digest);
    await plane.write(
      DANA,
      {
        ...a,
        content: fact("expertise", "a", "alpha two"),
        version: 2,
        store_ref: null,
      } as MemoryItem,
      DEC,
    );
    expect(
      planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, LATER).digest,
    ).not.toBe(one.digest);
  });

  test("refuses an invalid call before reading the log", async () => {
    const { deps } = await twoFacts();
    expect(() => planFacetGrant(deps, DANA, { facet: "expertise" } as never, DEC)).toThrow(
      InvalidCallError,
    );
    expect(() =>
      planFacetGrant(deps, DANA, { facet: "hobbies", add: [TO_SAM] } as never, DEC),
    ).toThrow(InvalidCallError);
    expect(() =>
      planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, "yesterday"),
    ).toThrow(InvalidCallError);
  });
});

describe("the act: one event per planned item, the rest reported", () => {
  test("removes by facet as it grants: the same plan, each removal its own event", async () => {
    const { deps, plane, a, b } = await twoFacts();
    const plan = planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, DEC);
    await grantFacet(
      plane,
      deps,
      DANA,
      { facet: "expertise", add: [TO_SAM], planned: plannedOf(plan) },
      DEC,
    );
    expect(await samReads(plane)).toEqual([a.id, b.id].sort());
    const undo = planFacetGrant(deps, DANA, { facet: "expertise", remove: [TO_SAM] }, LATER);
    expect(undo.will.map((e) => e.item_id).sort()).toEqual([a.id, b.id].sort());
    const log = plane.events().length;
    const done = await grantFacet(
      plane,
      deps,
      DANA,
      { facet: "expertise", remove: [TO_SAM], planned: plannedOf(undo) },
      LATER,
    );
    expect(done.counts.granted).toBe(2);
    const events = plane.events().slice(log);
    expect(events.map((e) => [e.op, e.decision, e.policy_id])).toEqual([
      ["update", "allow", "engram/grant/change"],
      ["update", "allow", "engram/grant/change"],
    ]);
    expect(await samReads(plane)).toEqual([]);
  });

  test("an agent's act is refused item by item, each its own deny event, and the summary counts them by rule", async () => {
    const { deps, plane, a, b } = await twoFacts();
    const log = plane.events().length;
    const done = await grantFacet(
      plane,
      deps,
      AGENT,
      {
        facet: "expertise",
        add: [TO_SAM],
        planned: [
          { item_id: a.id, version: a.version },
          { item_id: b.id, version: b.version },
        ],
      },
      DEC,
    );
    const events = plane.events().slice(log);
    expect(events).toHaveLength(2);
    for (const e of events)
      expect([e.decision, e.policy_id]).toEqual(["deny", "engram/grant/source"]);
    expect(done.counts).toMatchObject({
      granted: 0,
      refused: 2,
      refused_by_rule: { "engram/grant/source": 2 },
    });
    expect(await samReads(plane)).toEqual([]);
  });

  test("a colleague's act on Dana's ids is refused as for unknown ids: no scope, no owner named", async () => {
    const { deps, plane, a } = await twoFacts();
    const unknown = "01999999-0000-7000-8000-000000000001";
    const done = await grantFacet(
      plane,
      deps,
      KIM,
      {
        facet: "expertise",
        add: [TO_SAM],
        planned: [
          { item_id: a.id, version: a.version },
          { item_id: unknown, version: 1 },
        ],
      },
      DEC,
    );
    expect(done.entries.map((e) => e.policy_id)).toEqual([
      "engram/grant/owner",
      "engram/grant/owner",
    ]);
    const [hidden, missing] = done.entries;
    expect(hidden?.reason?.replace(a.id, "<id>")).toBe(missing?.reason?.replace(unknown, "<id>"));
    for (const e of done.entries) {
      expect(e.reason).not.toContain(DANA.id);
      expect(e.reason).not.toContain("alpha");
    }
    const events = plane.events().slice(-2);
    for (const e of events) expect([e.scope_from, e.scope_to]).toEqual([null, null]);
    // Kim's summary of what was skipped is Kim's own facet, which holds nothing.
    expect(done.skipped).toEqual([]);
    expect(done.not_planned).toEqual([]);
  });

  test("a fact filed after the plan is not granted, and the summary names it as not planned", async () => {
    const { deps, plane, a, b } = await twoFacts();
    const plan = planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, DEC);
    const late = landed(
      await writeFact(deps, DANA, { fact: fact("expertise", "c", "gamma") }, DEC),
    );
    const done = await grantFacet(
      plane,
      deps,
      DANA,
      { facet: "expertise", add: [TO_SAM], planned: plannedOf(plan) },
      LATER,
    );
    expect(done.not_planned.map((e) => e.item_id)).toEqual([late.id]);
    expect(done.counts.not_planned).toBe(1);
    expect(await samReads(plane)).toEqual([a.id, b.id].sort());
    expect(itemById(deps.db, late.id)?.grants).toEqual([]);
  });

  test("a store failure stops the act at that item: one granted, one failed, the rest not attempted", async () => {
    const env = fresh(TWIN);
    const { deps, plane, adapter } = env;
    const facts: MemoryItem[] = [];
    for (const [k, v] of [
      ["a", "alpha"],
      ["b", "beta"],
      ["c", "gamma"],
    ] as const)
      facts.push(landed(await writeFact(deps, DANA, { fact: fact("expertise", k, v) }, OCT)));
    const plan = planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, DEC);
    expect(plan.will).toHaveLength(3);
    let writes = 0;
    adapter.fault = async (it, store) => {
      if (++writes === 2) throw new Error("the disk is full");
      return store.write(it);
    };
    const log = plane.events().length;
    const done = await grantFacet(
      plane,
      deps,
      DANA,
      { facet: "expertise", add: [TO_SAM], planned: plannedOf(plan) },
      DEC,
    );
    expect(done.entries.map((e) => e.outcome)).toEqual(["granted", "failed", "not_attempted"]);
    expect(done.stopped).toContain("the disk is full");
    expect(done.counts).toMatchObject({ granted: 1, failed: 1, not_attempted: 1 });
    // The failure is one deny event of the plane's own; nothing for the item not attempted.
    expect(
      plane
        .events()
        .slice(log)
        .map((e) => [e.decision, e.policy_id]),
    ).toEqual([
      ["allow", "engram/grant/change"],
      ["deny", "engram/write/store-failure"],
    ]);
    // Planning again finds what landed unchanged, and the rest still to grant.
    adapter.fault = null;
    const again = planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, LATER);
    expect(again.will).toHaveLength(2);
    expect(again.counts.by_rule).toEqual({ "engram/grant/unchanged": 1 });
  });

  test("refuses a forged, repeated, empty or oversized plan before anything is written", async () => {
    const { deps, plane, a } = await twoFacts();
    const pref = landed(await writeFact(deps, DANA, { fact: fact("preferences", "x", "ex") }, OCT));
    const log = plane.events().length;
    const act = (planned: { item_id: string; version: number }[]) =>
      grantFacet(plane, deps, DANA, { facet: "expertise", add: [TO_SAM], planned }, DEC);
    await expect(act([{ item_id: pref.id, version: pref.version }])).rejects.toThrow(
      /no fact of facet expertise/,
    );
    await expect(
      act([
        { item_id: a.id, version: a.version },
        { item_id: a.id, version: a.version },
      ]),
    ).rejects.toThrow(/planned twice/);
    await expect(act([])).rejects.toThrow(InvalidCallError);
    await expect(
      act(
        Array.from({ length: FACET_GRANT_MAX + 1 }, (_, i) => ({
          item_id: `01990000-0000-7000-8000-${String(i).padStart(12, "0")}`,
          version: 1,
        })),
      ),
    ).rejects.toThrow(InvalidCallError);
    expect(plane.events()).toHaveLength(log);
  });
});

describe("card TW7's keyed slots: a replacement carries no grant unchecked", () => {
  test("a granted one-valued fact replaced by Dana's own write: the new value is not granted until a new act, which the gate judges", async () => {
    const { deps, plane } = fresh(TWIN);
    const title = landed(
      await writeFact(deps, DANA, { fact: fact("employment", "title", "engineer") }, OCT),
    );
    const plan = planFacetGrant(deps, DANA, { facet: "employment", add: [TO_SAM] }, NOV);
    const done = await grantFacet(
      plane,
      deps,
      DANA,
      { facet: "employment", add: [TO_SAM], planned: plannedOf(plan) },
      NOV,
    );
    expect(done.counts.granted).toBe(1);
    expect(await samReads(plane, NOV)).toEqual([title.id]);

    const replaced = await writeFact(
      deps,
      DANA,
      { fact: fact("employment", "title", "staff engineer") },
      DEC,
    );
    const next = landed(replaced);
    expect(next.grants).toEqual([]);
    expect(replaced.grants_not_carried.map((g) => g.item_id)).toEqual([title.id]);
    // The old value is closed, the new one ungranted: Sam reads nothing of the slot now.
    expect(await samReads(plane, LATER)).toEqual([]);

    // A new plan lists the new value as Dana's to grant; the closed one is
    // no longer the facet as it stands (card TW12's review, finding 1)...
    const again = planFacetGrant(deps, DANA, { facet: "employment", add: [TO_SAM] }, LATER);
    expect(again.will.map((e) => e.item_id)).toEqual([next.id]);
    expect(again.cannot).toEqual([]);
    // ...and, asked for closed facts too, it is listed closed, as granted already.
    const closed = planFacetGrant(
      deps,
      DANA,
      { facet: "employment", add: [TO_SAM], include_closed: true },
      LATER,
    );
    expect(closed.cannot.map((e) => [e.item_id, e.policy_id, e.closed])).toEqual([
      [title.id, "engram/grant/unchanged", true],
    ]);
    const log = plane.events().length;
    await grantFacet(
      plane,
      deps,
      DANA,
      { facet: "employment", add: [TO_SAM], planned: plannedOf(again) },
      LATER,
    );
    expect(
      plane
        .events()
        .slice(log)
        .map((e) => [e.item_id, e.policy_id]),
    ).toEqual([[next.id, "engram/grant/change"]]);
    expect(await samReads(plane, LATER)).toEqual([next.id]);
  });

  test("the agent's proposal for a granted slot waits as a candidate the facet act cannot grant", async () => {
    const { deps, plane } = fresh(TWIN);
    const title = landed(
      await writeFact(deps, DANA, { fact: fact("employment", "title", "engineer") }, OCT),
    );
    const plan = planFacetGrant(deps, DANA, { facet: "employment", add: [TO_SAM] }, NOV);
    await grantFacet(
      plane,
      deps,
      DANA,
      { facet: "employment", add: [TO_SAM], planned: plannedOf(plan) },
      NOV,
    );
    const proposed = await writeFact(
      deps,
      AGENT,
      { fact: fact("employment", "title", "principal engineer") },
      DEC,
    );
    const waiting = proposed.item as MemoryItem;
    expect(waiting.status).toBe("candidate");
    expect(waiting.grants).toEqual([]);
    const again = planFacetGrant(deps, DANA, { facet: "employment", add: [TO_SAM] }, LATER);
    expect(again.will).toEqual([]);
    expect(Object.fromEntries(again.cannot.map((e) => [e.item_id, e.policy_id]))).toEqual({
      [title.id]: "engram/grant/unchanged",
      [waiting.id]: "engram/write/grant",
    });
    expect(await samReads(plane, LATER)).toEqual([title.id]);
  });
});

describe("card TW12's review: closed facts, revoking a holder, another actor's plan", () => {
  test("the review's probe: a replaced title is closed; by default only the current value is granted, with include_closed both, the closed one marked", async () => {
    const run = async (includeClosed: boolean) => {
      const { deps, plane } = fresh(TWIN);
      const old = landed(
        await writeFact(deps, DANA, { fact: fact("employment", "title", "engineer") }, OCT),
      );
      const now = landed(
        await writeFact(deps, DANA, { fact: fact("employment", "title", "staff engineer") }, NOV),
      );
      const request = {
        facet: "employment" as const,
        add: [TO_SAM],
        ...(includeClosed ? { include_closed: true } : {}),
      };
      const plan = planFacetGrant(deps, DANA, request, DEC);
      const log = plane.events().length;
      await grantFacet(plane, deps, DANA, { ...request, planned: plannedOf(plan) }, DEC);
      const granted = plane
        .events()
        .slice(log)
        .filter((e) => e.decision === "allow")
        .map((e) => e.item_id);
      return { old, now, plan, granted };
    };
    const current = await run(false);
    expect(current.plan.include_closed).toBe(false);
    expect(current.plan.will.map((e) => [e.item_id, e.closed])).toEqual([[current.now.id, false]]);
    expect(current.granted).toEqual([current.now.id]);
    const both = await run(true);
    expect(both.plan.include_closed).toBe(true);
    expect(both.plan.will.map((e) => [e.item_id, e.closed])).toEqual([
      [both.old.id, true],
      [both.now.id, false],
    ]);
    expect(both.plan.will[0]?.valid_to).toBe(NOV);
    expect(both.granted.sort()).toEqual([both.old.id, both.now.id].sort());
    expect(both.plan.digest).not.toBe(current.plan.digest);
  });

  test("revoke removes every grant to a holder from each fact, whatever its expiry, class or mode, each its own event", async () => {
    const { deps, plane, a, b } = await twoFacts();
    const c = landed(await writeFact(deps, DANA, { fact: fact("expertise", "c", "gamma") }, OCT));
    // Different grants to Sam on a and b; a grant to Kim on b stays.
    const toKim: Grant = { ...TO_SAM, to: KIM.id };
    for (const [it, gs] of [
      [a, [TO_SAM]],
      [b, [{ ...TO_SAM, expires: "2027-01-15T00:00:00Z", mode: "read_write" as const }, toKim]],
    ] as const) {
      const r = await plane.changeGrants(DANA, it.id, { add: [...gs] }, NOV);
      expect(r.decision, r.event.reason).toBe("allow");
    }
    expect(await samReads(plane)).toEqual([a.id, b.id].sort());
    const request = { facet: "expertise" as const, revoke: SAM.id };
    const plan = planFacetGrant(deps, DANA, request, DEC);
    expect(plan.revoke).toBe(SAM.id);
    expect(plan.will.map((e) => e.item_id).sort()).toEqual([a.id, b.id].sort());
    expect(plan.cannot.map((e) => [e.item_id, e.policy_id])).toEqual([
      [c.id, "engram/grant/unchanged"],
    ]);
    const log = plane.events().length;
    const done = await grantFacet(plane, deps, DANA, { ...request, planned: plannedOf(plan) }, DEC);
    expect(done.counts).toMatchObject({ granted: 2, refused: 0 });
    expect(
      plane
        .events()
        .slice(log)
        .map((e) => [e.op, e.decision, e.policy_id]),
    ).toEqual([
      ["update", "allow", "engram/grant/change"],
      ["update", "allow", "engram/grant/change"],
    ]);
    expect(await samReads(plane)).toEqual([]);
    expect(itemById(deps.db, b.id)?.grants).toEqual([toKim]);
    // Revoke is given alone.
    expect(() =>
      planFacetGrant(deps, DANA, { facet: "expertise", revoke: SAM.id, add: [TO_SAM] }, DEC),
    ).toThrow(/given alone/);
  });

  test("a plan made as Dana, acted on as Kim, grants nothing: each fact refused as for an unknown id", async () => {
    const { deps, plane, a, b } = await twoFacts();
    const plan = planFacetGrant(deps, DANA, { facet: "expertise", add: [TO_SAM] }, DEC);
    const done = await grantFacet(
      plane,
      deps,
      KIM,
      { facet: "expertise", add: [TO_SAM], planned: plannedOf(plan) },
      DEC,
    );
    expect(done.entries.map((e) => [e.item_id, e.outcome, e.policy_id])).toEqual(
      [a.id, b.id]
        .sort()
        .map((id) => [id, "refused", "engram/grant/owner"])
        .sort(),
    );
    expect(await samReads(plane)).toEqual([]);
  });
});
