// Plane.guard (card GV1, ADR 0072 decisions 1, 2, 9 and 11; ADR 0073
// decisions 3, 6 and 7): one governed call ahead of the model. It is
// Plane.read with a name, a cap and a clock: the first k of the admitted,
// ranked items a read with the same text and time returns, their
// explanations (and explanation rows for those only), a decision id (the id
// of the read event it appended), the time spent in each of the five stages
// from an injected timer, and `complete`, always true until card GV7. Through
// the real Plane on the fake adapter over SQLite, with and without the
// store's search, and on the core retrieval pipeline.
import { describe, expect, test } from "vitest";
import { GUARD_K_DEFAULT, GUARD_K_MAX, GUARD_STAGES } from "../../../src/plane/guard.ts";
import { readCounts, readGuard } from "../../../src/plane/read-reason.ts";
import {
  type Actor,
  createPlane,
  InvalidCallError,
  NotImplementedYet,
  type PlaneDeps,
} from "../../../src/plane.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { AT, fresh, id, item } from "./helpers.ts";

const owner: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:platform", "team:payments"],
};
const sara: Actor = { id: "person:sara", level: "team", memberships: ["team:platform"] };
/** A member of nothing the seed holds. */
const lena: Actor = { id: "person:lena", level: "team", memberships: ["team:legal"] };

/**
 * Fifteen items about the release freeze in team:platform (two outside their
 * validity window, so filtered), three in team:payments sara cannot reach,
 * and two that do not match the question.
 */
function seedItems(): MemoryItem[] {
  const out: MemoryItem[] = [];
  for (let n = 1; n <= 15; n++)
    out.push(
      item(n, {
        scope: "team:platform",
        content: `release freeze note ${n}${n % 3 === 0 ? " freeze again" : ""}`,
        confidence: 0.5 + (n % 5) / 10,
        valid_from: `2026-10-${String(1 + (n % 9)).padStart(2, "0")}T00:00:00Z`,
        ...(n === 4 || n === 9 ? { valid_to: "2026-10-20T00:00:00Z" } : {}),
      }),
    );
  for (let n = 16; n <= 18; n++)
    out.push(item(n, { scope: "team:payments", content: `release freeze payments ${n}` }));
  out.push(item(19, { scope: "team:platform", content: "lunch on friday" }));
  out.push(item(20, { scope: "team:platform", content: "the build is green" }));
  return out;
}

type Env = ReturnType<typeof fresh>;

async function seeded(env: Env): Promise<Env> {
  for (const it of seedItems()) {
    const { event } = await env.plane.write(owner, it, AT);
    expect(event.decision, `seed write of ${it.id}`).toBe("allow");
  }
  return env;
}

/** The planes a guard is compared on: the store's search, the plane's match, the core pipeline. */
const PLANES: [string, () => Promise<Env>][] = [
  ["the fake store with search", () => seeded(fresh())],
  ["the fake store without search", () => seeded(fresh(undefined, { search: false }))],
  [
    "the core retrieval pipeline",
    async () => {
      const env = await seeded(fresh());
      let n = 0;
      const deps = {
        ...env.deps,
        newId: () => id(700_000 + ++n),
        retrieval: { pipeline: "core" as const },
      };
      return { ...env, deps, plane: createPlane(deps satisfies PlaneDeps) };
    },
  ],
];

/** A timer that moves on by 1.5 each time it is read, as performance.now would, but fixed. */
function fakeTimer() {
  let t = 1000;
  const reads: number[] = [];
  const timer = () => {
    t += 1.5;
    reads.push(t);
    return t;
  };
  return { timer, reads };
}

const rowsOf = (env: Env, readId: string) =>
  env.db
    .prepare("SELECT item_id FROM explanations WHERE read_id = ? ORDER BY rank")
    .all(readId)
    .map((r) => String(r.item_id));

describe("Plane.guard returns the first k of what Plane.read returns", () => {
  for (const [name, make] of PLANES) {
    test(`on ${name}: the same items, explanations, ranks and filtered count, cut to k`, async () => {
      const env = await make();
      const read = await env.plane.read(sara, { text: "release freeze", at: AT });
      expect(read.items.length, "the seed admits more than the cap").toBeGreaterThan(5);
      for (const k of [1, 3, 5]) {
        const guarded = await env.plane.guard(sara, { question: "release freeze", k, at: AT });
        expect(guarded.items).toEqual(read.items.slice(0, k));
        expect(guarded.explanations).toEqual(read.explanations.slice(0, k));
        expect(guarded.explanations.map((e) => e.rank)).toEqual(
          Array.from({ length: k }, (_, i) => i + 1),
        );
        expect(guarded.filtered).toBe(read.filtered);
        expect(guarded.complete).toBe(true);
      }
    });
  }

  test("k defaults to 10, and k above the admitted count returns all of them", async () => {
    const env = await seeded(fresh());
    const read = await env.plane.read(sara, { text: "release freeze", at: AT });
    expect(read.items.length).toBe(13);
    const byDefault = await env.plane.guard(sara, { question: "release freeze", at: AT });
    expect(GUARD_K_DEFAULT).toBe(10);
    expect(byDefault.items).toEqual(read.items.slice(0, 10));
    const all = await env.plane.guard(sara, { question: "release freeze", k: 50, at: AT });
    expect(all.items).toEqual(read.items);
    expect(all.explanations).toEqual(read.explanations);
    expect(readGuard(all.event)).toEqual({ cut: null });
  });

  test("its decision id is a read event whose explanation rows are exactly the returned items", async () => {
    const env = await seeded(fresh());
    const before = env.plane.events().length;
    const guarded = await env.plane.guard(sara, { question: "release freeze", k: 3, at: AT });
    const appended = env.plane.events().slice(before);
    expect(appended).toHaveLength(1);
    const [event] = appended as [(typeof appended)[number]];
    expect(guarded.decision_id).toBe(event.id);
    expect(guarded.event.id).toBe(event.id);
    expect(event).toMatchObject({
      op: "read",
      decision: "allow",
      actor: sara.id,
      ts: AT,
      item_ids: guarded.items.map((i) => i.id),
    });
    expect(rowsOf(env, guarded.decision_id)).toEqual(guarded.items.map((i) => i.id));
    expect(await env.plane.explain(sara, guarded.decision_id)).toEqual(guarded.explanations);
    // The reason names the guard and the cut; its counts parse as any read's.
    expect(event.reason).toMatch(/; guard; cut to 3 of 13$/);
    expect(readGuard(event)).toEqual({ cut: { k: 3, of: 13 } });
    expect(readCounts(event)).toMatchObject({ returned: 3, candidates: 15, filtered: 2 });
    expect(readCounts(guarded.event)).toMatchObject({ returned: 3, candidates: 15, filtered: 2 });
    // A plain read names no guard.
    const read = await env.plane.read(sara, { text: "release freeze", at: AT });
    expect(readGuard(read.event)).toBeNull();
    expect(read.event.reason).not.toContain("guard");
  });

  test("an actor who reaches nothing gets an empty context and one read event, shaped as a question that matches nothing", async () => {
    const env = await seeded(fresh());
    const before = env.plane.events().length;
    const nothing = await env.plane.guard(lena, { question: "release freeze", at: AT });
    const unmatched = await env.plane.guard(sara, { question: "quarterly budget", at: AT });
    expect(env.plane.events().length - before).toBe(2);
    const view = (g: typeof nothing) => ({
      items: g.items,
      explanations: g.explanations,
      filtered: g.filtered,
      timings: g.timings,
      complete: g.complete,
      reason: g.event.reason,
      item_ids: g.event.item_ids,
    });
    expect(view(nothing)).toEqual({
      items: [],
      explanations: [],
      filtered: 0,
      timings: null,
      complete: true,
      reason: expect.stringMatching(/^returned 0 of 0 candidates.*; guard$/),
      item_ids: [],
    });
    expect(view(unmatched)).toEqual(view(nothing));
  });
});

describe("Plane.guard's stage timings", () => {
  test("are five non-negative numbers, in stage order, whose sum is at most the whole call", async () => {
    const env = await seeded(fresh());
    const { timer, reads } = fakeTimer();
    const plane = createPlane({ ...env.deps, timer });
    const start = timer();
    const guarded = await plane.guard(sara, { question: "release freeze", k: 4, at: AT });
    const whole = timer() - start;
    expect(GUARD_STAGES).toEqual(["resolve", "fetch", "filter", "rank", "record"]);
    expect(Object.keys(guarded.timings ?? {})).toEqual([...GUARD_STAGES]);
    const values = Object.values(guarded.timings ?? {});
    expect(values).toHaveLength(5);
    for (const v of values) expect(v).toBeGreaterThanOrEqual(0);
    // The guard read the timer at its start and at each of the five boundaries.
    expect(reads.length).toBe(1 + 6 + 1);
    expect(values.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(whole);
    expect(values.every((v) => v === 1.5)).toBe(true);
  });

  test("are null when no timer is injected", async () => {
    const env = await seeded(fresh());
    const guarded = await env.plane.guard(sara, { question: "release freeze", at: AT });
    expect(guarded.timings).toBeNull();
  });

  test("a plain read never reads the timer", async () => {
    const env = await seeded(fresh());
    const { timer, reads } = fakeTimer();
    await createPlane({ ...env.deps, timer }).read(sara, { text: "release freeze", at: AT });
    expect(reads).toEqual([]);
  });
});

describe("what Plane.guard refuses, before the log is touched", () => {
  test("k outside 1 to 100, or not an integer", async () => {
    const env = await seeded(fresh());
    const before = env.plane.events().length;
    expect(GUARD_K_MAX).toBe(100);
    for (const k of [0, -1, 101, 2.5, Number.NaN, "3" as unknown as number])
      await expect(
        env.plane.guard(sara, { question: "release freeze", k, at: AT }),
        String(k),
      ).rejects.toThrow(InvalidCallError);
    expect(env.plane.events().length).toBe(before);
    for (const k of [1, 100])
      expect((await env.plane.guard(sara, { question: "freeze", k, at: AT })).complete).toBe(true);
  });

  test("a question that is not text with a word in it", async () => {
    const env = await seeded(fresh());
    const before = env.plane.events().length;
    for (const question of ["", "   ", 7 as unknown as string, undefined as unknown as string])
      await expect(
        env.plane.guard(sara, { question, at: AT }),
        JSON.stringify(question),
      ).rejects.toThrow(InvalidCallError);
    expect(env.plane.events().length).toBe(before);
  });

  test("an audience of ids, not actors (card GV34); a purpose the policy does not list (card GV10): refused", async () => {
    const env = await seeded(fresh());
    const before = env.plane.events().length;
    // Card GV34 built the audience: core takes actors, which a served surface
    // resolves from the ids it is given (packages/server/src/auth.ts).
    const call = env.plane.guard(sara, {
      question: "release freeze",
      at: AT,
      audience: ["person:sara", "person:omar"],
    } as never);
    await expect(call).rejects.toThrow(InvalidCallError);
    await expect(call).rejects.not.toThrow(NotImplementedYet);
    // Card GV10: the policy lists no purposes, so a guard declares none.
    await expect(
      env.plane.guard(sara, { question: "release freeze", at: AT, purpose: "incident-review" }),
    ).rejects.toThrow(InvalidCallError);
    expect(env.plane.events().length).toBe(before);
  });

  // Card GV7 lifted the deadline's refusal: a deadline outside 0 to a minute,
  // or one on a plane with no timer (core reads no clock), is refused.
  test("a deadline that is not a time, above a minute, or on a plane with no timer (card GV7)", async () => {
    const env = await seeded(fresh());
    const before = env.plane.events().length;
    for (const deadline_ms of [-1, 60_001, Number.NaN, "20"])
      await expect(
        env.plane.guard(sara, { question: "release freeze", at: AT, deadline_ms } as never),
        String(deadline_ms),
      ).rejects.toThrow(/deadline_ms must be a time/);
    await expect(
      env.plane.guard(sara, { question: "release freeze", at: AT, deadline_ms: 20 }),
    ).rejects.toThrow(/needs the plane's injected timer/);
    expect(env.plane.events().length).toBe(before);
  });

  test("a malformed actor or time, as Plane.read refuses them", async () => {
    const env = await seeded(fresh());
    await expect(
      env.plane.guard({ id: "nobody" } as Actor, { question: "freeze", at: AT }),
    ).rejects.toThrow(InvalidCallError);
    await expect(env.plane.guard(sara, { question: "freeze", at: "yesterday" })).rejects.toThrow(
      InvalidCallError,
    );
  });
});
