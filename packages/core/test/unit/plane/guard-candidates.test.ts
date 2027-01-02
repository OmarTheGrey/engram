// Plane.guard with candidates (card GV40, ADR 0073 decision 18): bring your
// own retriever. An external retriever names item ids in its order; the guard
// returns the subset the read filter admits for the asker, in that order,
// each explained with the retriever's rank as its relevance, capped at k. An
// id the plane does not hold, or the asker may not read, is dropped without a
// sign, as an unknown id is (ADR 0047). The read event records how many ids
// were proposed and how many were admitted. Without candidates the guard is
// card GV1's, byte for byte. Through the real Plane on the fake adapter over
// SQLite, with and without the store's search and on the core pipeline.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { migrate } from "../../../src/db/migrate.ts";
import { GUARD_CANDIDATES_MAX, GUARD_K_MAX, type GuardResult } from "../../../src/plane/guard.ts";
import { readCounts, readGuard } from "../../../src/plane/read-reason.ts";
import { type Actor, createPlane, InvalidCallError, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { forEachBackend } from "../../db/backends.ts";
import { AT, fresh, id, item, testPolicy } from "./helpers.ts";

const owner: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:platform", "team:payments"],
  source: "user",
};
/** A team-level reader of team:platform: it reaches neither team:payments nor a person scope. */
const sara: Actor = { id: "person:sara", level: "team", memberships: ["team:platform"] };

const IN_A = id(1);
const IN_B = id(2);
/** In team:payments, which sara does not reach. */
const HIDDEN_TEAM = id(3);
/** In omar's person scope, which a team-level reader never reads. */
const HIDDEN_PERSON = id(4);
/** In team:platform, outside its validity window at AT: in reach, filtered. */
const STALE = id(5);
/** In omar's person scope, granted to sara for another class: reached, never admitted. */
const WRONG_CLASS = id(6);
/** In omar's person scope, granted to sara: admitted until omar withholds it. */
const GRANTED = id(7);
/** An id the log never held. */
const UNKNOWN = id(99);

function seedItems(): MemoryItem[] {
  return [
    item(1, { scope: "team:platform", content: "the deploy runbook lives in the wiki" }),
    // No word of the question: the retriever, not the plane's match, proposed it.
    item(2, { scope: "team:platform", content: "rollbacks need two approvals" }),
    item(3, { scope: "team:payments", content: "payments freeze until the audit" }),
    item(4, { scope: "person:omar", content: "omar's own salary note" }),
    item(5, {
      scope: "team:platform",
      content: "the old deploy runbook",
      valid_to: "2026-10-10T00:00:00Z",
    }),
    item(6, {
      scope: "person:omar",
      content: "omar's procedure for the deploy",
      grants: [{ to: sara.id, class: "episodic", mode: "read", expires: "2027-06-01T00:00:00Z" }],
    }),
    item(7, {
      scope: "person:omar",
      content: "omar's deploy checklist, shared with sara",
      grants: [{ to: sara.id, class: "semantic", mode: "read", expires: "2027-06-01T00:00:00Z" }],
    }),
  ];
}

type Env = ReturnType<typeof fresh>;

async function seeded(env: Env = fresh()): Promise<Env> {
  for (const it of seedItems()) {
    const { event } = await env.plane.write(owner, it, AT);
    expect(event.decision, `seed write of ${it.id}: ${event.reason}`).toBe("allow");
  }
  return env;
}

/** What a guard tells its asker: everything but the decision id, which is a fresh event's. */
function view(g: GuardResult) {
  return {
    items: g.items,
    explanations: g.explanations,
    filtered: g.filtered,
    complete: g.complete,
    reason: g.event?.reason,
    item_ids: g.event?.item_ids,
    policy_id: g.event?.policy_id,
  };
}

const ask = (env: Env, candidates: readonly string[], k?: number, actor: Actor = sara) =>
  env.plane.guard(actor, {
    question: "how do I deploy",
    candidates: [...candidates],
    at: AT,
    ...(k === undefined ? {} : { k }),
  });

describe("Plane.guard with candidates admits a subset, in the retriever's order", () => {
  test("of five ids, two out of reach and one unknown, it returns the two admitted ones in the given order, explained", async () => {
    const env = await seeded();
    const before = env.plane.events().length;
    const g = await ask(env, [IN_B, HIDDEN_TEAM, UNKNOWN, HIDDEN_PERSON, IN_A]);
    expect(g.items.map((i) => i.id)).toEqual([IN_B, IN_A]);
    expect(g.explanations.map((e) => [e.item_id, e.rank])).toEqual([
      [IN_B, 1],
      [IN_A, 2],
    ]);
    // The retriever's rank among the admitted ids is the relevance, and the whole score.
    expect(g.explanations.map((e) => e.score)).toEqual([
      { total: 1, components: { relevance: 1 } },
      { total: 0.5, components: { relevance: 0.5 } },
    ]);
    for (const e of g.explanations) expect(e.policy_id).toBe("test/read/team");
    expect(g.filtered).toBe(0);
    expect(g.complete).toBe(true);
    // One read event, whose explanation rows are what was returned.
    const appended = env.plane.events().slice(before);
    expect(appended).toHaveLength(1);
    expect(appended[0]).toMatchObject({ op: "read", actor: sara.id, item_ids: [IN_B, IN_A] });
    expect(g.decision_id).toBe(appended[0]?.id);
    expect(await env.plane.explain(sara, g.decision_id)).toEqual(g.explanations);
  });

  test("the retriever's order stands, whatever the plane's own match or the store's search would say", async () => {
    const env = await seeded();
    const searches = env.adapter.searches.length;
    const forward = await ask(env, [IN_A, IN_B]);
    const backward = await ask(env, [IN_B, IN_A]);
    expect(forward.items.map((i) => i.id)).toEqual([IN_A, IN_B]);
    expect(backward.items.map((i) => i.id)).toEqual([IN_B, IN_A]);
    // The store is never searched on this path.
    expect(env.adapter.searches.length).toBe(searches);
  });

  test("an id the plane does not hold and an id the asker may not read answer alike, alone and among admitted ones", async () => {
    const env = await seeded();
    for (const hidden of [HIDDEN_TEAM, HIDDEN_PERSON, WRONG_CLASS]) {
      expect(view(await ask(env, [hidden])), hidden).toEqual(view(await ask(env, [UNKNOWN])));
      expect(view(await ask(env, [IN_A, hidden, IN_B])), hidden).toEqual(
        view(await ask(env, [IN_A, UNKNOWN, IN_B])),
      );
    }
    const none = await ask(env, [HIDDEN_TEAM, HIDDEN_PERSON, WRONG_CLASS, UNKNOWN]);
    expect(none.items).toEqual([]);
    expect(none.explanations).toEqual([]);
    expect(none.filtered).toBe(0);
  });

  test("an item in reach that the filter removes is counted as filtered, as a read by id counts it", async () => {
    const env = await seeded();
    const g = await ask(env, [STALE, IN_A]);
    expect(g.items.map((i) => i.id)).toEqual([IN_A]);
    expect(g.filtered).toBe(1);
    const byId = await env.plane.readById(sara, STALE, { at: AT });
    expect(byId.filtered).toBe(1);
  });

  test("an item a withhold keeps from the asker answers as an unknown id", async () => {
    const env = await seeded();
    expect((await ask(env, [GRANTED, IN_B])).items.map((i) => i.id)).toEqual([GRANTED, IN_B]);
    const set = await env.plane.withhold(
      owner,
      { item_id: GRANTED, until: "2027-01-01T00:00:00Z" },
      AT,
    );
    expect(set.event.decision, set.event.reason).toBe("allow");
    expect(view(await ask(env, [GRANTED, IN_B]))).toEqual(view(await ask(env, [UNKNOWN, IN_B])));
    // Its owner still reads it.
    expect((await ask(env, [GRANTED], undefined, owner)).items.map((i) => i.id)).toEqual([GRANTED]);
  });

  test("k caps the admitted ids after ranking, and the read event records the count proposed and the count admitted", async () => {
    const env = await seeded();
    const g = await ask(env, [IN_B, HIDDEN_TEAM, UNKNOWN, HIDDEN_PERSON, IN_A], 1);
    expect(g.items.map((i) => i.id)).toEqual([IN_B]);
    // The relevance is the rank among every admitted id, before the cap.
    expect(g.explanations[0]?.score).toEqual({ total: 1, components: { relevance: 1 } });
    const logged = env.plane.events().find((e) => e.id === g.decision_id);
    expect(logged?.reason).toMatch(/; guard; 5 ids proposed, 2 admitted; cut to 1 of 2$/);
    expect(readGuard(logged as NonNullable<typeof logged>)).toEqual({
      cut: { k: 1, of: 2 },
      candidates: { proposed: 5, admitted: 2 },
    });
    // The counts parse as any read's: of the ids in reach, one returned, none filtered.
    expect(readCounts(logged as NonNullable<typeof logged>)).toMatchObject({
      returned: 1,
      candidates: 2,
      filtered: 0,
    });
    // The reader is shown the same clauses.
    expect(g.event.reason).toMatch(/; guard; 5 ids proposed, 2 admitted; cut to 1 of 2$/);
    const all = await ask(env, [IN_A, UNKNOWN]);
    expect(readGuard(all.event)).toEqual({
      cut: null,
      candidates: { proposed: 2, admitted: 1 },
    });
    expect(all.event.reason).toMatch(/; guard; 2 ids proposed, 1 admitted$/);
    const one = await ask(env, [UNKNOWN]);
    expect(one.event.reason).toMatch(/; guard; 1 id proposed, 0 admitted$/);
  });

  test("a repeated id counts once, at its first place", async () => {
    const env = await seeded();
    const g = await ask(env, [IN_B, IN_A, IN_B, IN_A]);
    expect(g.items.map((i) => i.id)).toEqual([IN_B, IN_A]);
    expect(readGuard(g.event)?.candidates).toEqual({ proposed: 2, admitted: 2 });
  });

  // Card GV52 (card GV40's final review, point 1): an item id is a UUID,
  // whose hex digits a retriever may have stored in either case.
  test("one id in two spellings counts once, and its upper-case spelling reaches the item", async () => {
    const env = await seeded();
    const hex = "01920000-0000-7000-8000-0000000000ab";
    const { event } = await env.plane.write(
      owner,
      { ...item(8, { scope: "team:platform", content: "the deploy calendar" }), id: hex },
      AT,
    );
    expect(event.decision, event.reason).toBe("allow");
    const g = await ask(env, [hex.toUpperCase(), IN_A, hex]);
    expect(g.items.map((i) => i.id)).toEqual([hex, IN_A]);
    expect(readGuard(g.event)?.candidates).toEqual({ proposed: 2, admitted: 2 });
    expect(view(await ask(env, [hex.toUpperCase()]))).toEqual(view(await ask(env, [hex])));
  });

  test("an empty list is an empty context with its one read event", async () => {
    const env = await seeded();
    const before = env.plane.events().length;
    const g = await ask(env, []);
    expect(g.items).toEqual([]);
    expect(env.plane.events().length - before).toBe(1);
    expect(readGuard(g.event)).toEqual({ cut: null, candidates: { proposed: 0, admitted: 0 } });
  });

  test("the same answer on the store's search, the plane's match and the core pipeline", async () => {
    const planes: (() => Promise<Env>)[] = [
      () => seeded(fresh()),
      () => seeded(fresh(undefined, { search: false })),
      async () => {
        const env = await seeded(fresh());
        const deps = { ...env.deps, retrieval: { pipeline: "core" as const } };
        return { ...env, deps, plane: createPlane(deps satisfies PlaneDeps) };
      },
    ];
    const seen: unknown[] = [];
    for (const make of planes) {
      const g = await ask(await make(), [IN_B, HIDDEN_TEAM, STALE, IN_A]);
      seen.push({ ...view(g), event: undefined });
    }
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[2]).toEqual(seen[0]);
  });
});

// Card GV52's fix pass (its review, blocking finding 1): the plane stores a
// caller's id as given, and Id accepts either case, so an item may be stored
// under an upper-case id. A candidate reaches it in either spelling, as a
// guard without candidates does; lower-casing the candidates alone lost it.
forEachBackend((backend) => {
  describe(`candidates match an item stored under an upper-case id (${backend.name})`, () => {
    test("either spelling reaches it, both count once, and a guard without candidates agrees", async () => {
      const db = backend.migrated();
      try {
        migrate(db);
        let n = 0;
        const deps: PlaneDeps = {
          db,
          adapter: createFakeAdapter(),
          policy: testPolicy(),
          newId: () => id(950_000 + ++n),
        };
        const plane = createPlane(deps);
        const upper = "01920000-0000-7000-8000-0000000000AB";
        const lower = upper.toLowerCase();
        const { event } = await plane.write(
          owner,
          { ...item(9, { scope: "team:platform", content: "the deploy rota" }), id: upper },
          AT,
        );
        expect(event.decision, event.reason).toBe("allow");
        expect((await plane.readById(sara, upper, { at: AT })).items.map((i) => i.id)).toEqual([
          upper,
        ]);
        const guard = (candidates: string[]) =>
          plane.guard(sara, { question: "deploy rota", candidates, at: AT });
        for (const spelling of [[upper], [lower], [upper, lower], [lower, upper]]) {
          const g = await guard(spelling);
          expect(
            g.items.map((i) => i.id),
            JSON.stringify(spelling),
          ).toEqual([upper]);
          expect(readGuard(g.event)?.candidates).toEqual({ proposed: 1, admitted: 1 });
        }
        const plain = await plane.guard(sara, { question: "deploy rota", at: AT });
        expect(plain.items.map((i) => i.id)).toContain(upper);
      } finally {
        db.close();
      }
    });

    // Card GV52's fix round 2 (its second review, blocking finding): two
    // items whose ids differ only in case are two items, and a proposal is
    // answered by one of them at most, so the guard never returns an id the
    // retriever did not propose and never admits more ids than were proposed.
    test("two items whose ids differ only in case: one item per proposal, its exact spelling first", async () => {
      const db = backend.migrated();
      try {
        migrate(db);
        let n = 0;
        const deps: PlaneDeps = {
          db,
          adapter: createFakeAdapter(),
          policy: testPolicy(),
          newId: () => id(960_000 + ++n),
        };
        const plane = createPlane(deps);
        const upper = "01920000-0000-7000-8000-0000000000AB";
        const lower = upper.toLowerCase();
        const mixed = "01920000-0000-7000-8000-0000000000aB";
        // A case twin in a scope sara does not reach, beside one she does.
        const hiddenUpper = "01920000-0000-7000-8000-0000000000CD";
        const shownLower = hiddenUpper.toLowerCase();
        for (const [n2, itemId, scope] of [
          [10, upper, "team:platform"],
          [11, lower, "team:platform"],
          [12, hiddenUpper, "team:payments"],
          [13, shownLower, "team:platform"],
        ] as const) {
          const { event } = await plane.write(
            owner,
            { ...item(n2, { scope, content: `the deploy rota ${n2}` }), id: itemId },
            AT,
          );
          expect(event.decision, event.reason).toBe("allow");
        }
        const guard = (candidates: string[]) =>
          plane.guard(sara, { question: "deploy rota", candidates, at: AT });
        for (const [candidates, want] of [
          [[lower], [lower]],
          [[upper], [upper]],
          // No exact spelling: the lower-case one answers.
          [[mixed], [lower]],
          // One id in two spellings counts once, at its first spelling.
          [[upper, lower], [upper]],
          [[lower, upper], [lower]],
          // The exact spelling out of reach answers as an unknown id would.
          [[hiddenUpper], [shownLower]],
        ] as const) {
          const g = await guard([...candidates]);
          expect(
            g.items.map((i) => i.id),
            JSON.stringify(candidates),
          ).toEqual([...want]);
          expect(readGuard(g.event), JSON.stringify(candidates)).toEqual({
            cut: null,
            candidates: { proposed: 1, admitted: 1 },
          });
        }
        // At the limit, with a cut: the reason still parses, admitted never above proposed.
        const many = [
          lower,
          ...Array.from({ length: GUARD_CANDIDATES_MAX - 1 }, (_, j) => id(970_000 + j)),
        ];
        const g = await plane.guard(sara, {
          question: "deploy rota",
          candidates: many,
          k: 1,
          at: AT,
        });
        expect(g.items.map((i) => i.id)).toEqual([lower]);
        expect(readGuard(g.event)).toEqual({
          cut: null,
          candidates: { proposed: GUARD_CANDIDATES_MAX, admitted: 1 },
        });
        expect(readCounts(g.event)).not.toBeNull();
      } finally {
        db.close();
      }
    });
  });
});

describe("Plane.guard without candidates is card GV1's guard", () => {
  test("its reason names no proposed ids and its scores are a read's", async () => {
    const env = await seeded();
    const g = await env.plane.guard(sara, { question: "deploy runbook", at: AT });
    expect(g.event.reason).not.toContain("proposed");
    expect(readGuard(g.event)).toEqual({ cut: null });
    expect(Object.keys(g.explanations[0]?.score.components ?? {})).toEqual([
      "relevance",
      "confidence",
      "recency",
    ]);
  });
});

describe("what Plane.guard refuses of candidates, before the log is touched", () => {
  test(`more than ${GUARD_CANDIDATES_MAX} ids`, async () => {
    const env = await seeded();
    expect(GUARD_CANDIDATES_MAX).toBe(200);
    expect(GUARD_CANDIDATES_MAX).toBeGreaterThanOrEqual(GUARD_K_MAX);
    const before = env.plane.events().length;
    const many = Array.from({ length: GUARD_CANDIDATES_MAX + 1 }, (_, n) => id(1000 + n));
    await expect(ask(env, many)).rejects.toThrow(InvalidCallError);
    await expect(ask(env, many)).rejects.toThrow(/at most 200/);
    expect(env.plane.events().length).toBe(before);
    // The limit itself is taken.
    const g = await ask(env, [...many.slice(0, GUARD_CANDIDATES_MAX - 1), IN_A]);
    expect(g.items.map((i) => i.id)).toEqual([IN_A]);
  });

  test("a list that is not one of item ids", async () => {
    const env = await seeded();
    const before = env.plane.events().length;
    for (const candidates of [
      "not a list",
      [IN_A, "not-an-id"],
      [IN_A, 7],
      [null],
    ] as unknown as string[][])
      await expect(
        env.plane.guard(sara, { question: "deploy", candidates, at: AT }),
        JSON.stringify(candidates),
      ).rejects.toThrow(InvalidCallError);
    expect(env.plane.events().length).toBe(before);
  });
});
