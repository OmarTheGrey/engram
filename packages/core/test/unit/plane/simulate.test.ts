// The policy simulator (card E8.9) on the real plane modules: a workload is
// replayed under the plane's policy and a candidate, each on a scratch log
// and store, and the report carries decisions, the utility proxy (items reads
// returned) and evictions per policy, and the steps that differ. The plane's
// own log and store are never touched, and the same workload gives the same
// report.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  GUARD_CANDIDATES_MAX,
  GUARD_DEADLINE_MAX_MS,
  GUARD_K_MAX,
} from "../../../src/plane/guard.ts";
import { checkWorkload, replayWorkload, runWorkload } from "../../../src/plane/simulate.ts";
import { type Actor, InvalidCallError } from "../../../src/plane.ts";
import { CLEARANCE_ID, purposeProblem } from "../../../src/policy/clearance.ts";
import { loadPreset } from "../../../src/policy/load.ts";
import type { Policy } from "../../../src/schema.ts";
import { type Workload, WorkloadStep } from "../../../src/simulate.ts";
import { AT, fresh, id, item, testPolicy } from "./helpers.ts";

const FIXTURE = new URL("../../../../../fixtures/workloads/e8-9-two-presets.json", import.meta.url);
const twoPresets = (): Workload => JSON.parse(readFileSync(FIXTURE, "utf8")) as Workload;

const omar: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar"],
  source: "user",
};

type Rule = Policy["retention"][number];
const withBudget = (budget: number | null, eviction: Rule["eviction"]) =>
  testPolicy({
    id: `budget-${budget}-${eviction}`,
    retention: [{ scope: "person", class: "semantic", ttl: null, budget, eviction }],
  });

const at = (minute: number) => `2026-10-25T12:${String(minute).padStart(2, "0")}:00Z`;
const write = (n: number, minute: number, content = `fact number ${n}`) => ({
  op: "write" as const,
  as: "omar",
  at: at(minute),
  item: item(n, { scope: "person:omar", content }),
});
const read = (minute: number, text: string) => ({
  op: "read" as const,
  as: "omar",
  at: at(minute),
  text,
});

describe("acceptance (card E8.9): the fixture workload under two presets", () => {
  test("medium against strict: strict's floors deny three writes, its ttl expires one, and recall falls", async () => {
    const { plane } = fresh(loadPreset("medium"));
    const report = await plane.simulate(twoPresets(), loadPreset("strict"));
    expect(report.model_calls).toBe(0);
    expect([report.baseline.policy_id, report.candidate.policy_id]).toEqual([
      "preset.medium",
      "preset.strict",
    ]);
    expect(report.baseline.totals).toEqual({ allow: 10, deny: 0, ask: 0 });
    expect(report.candidate.totals).toEqual({ allow: 7, deny: 3, ask: 0 });
    expect(report.baseline.utility).toEqual({
      reads: 3,
      returned: 5,
      reads_with_recall: 2,
      mean_returned: 5 / 3,
    });
    expect(report.candidate.utility).toEqual({
      reads: 3,
      returned: 1,
      reads_with_recall: 1,
      mean_returned: 1 / 3,
    });
    expect(report.baseline.evictions).toEqual({ evicted: 0, expired: 0, asked: 0 });
    expect(report.candidate.evictions).toEqual({ evicted: 0, expired: 1, asked: 0 });
    expect(report.changed.map((c) => [c.step, c.op, c.candidate.policy_id])).toEqual([
      [1, "write", "preset.strict/write/team"],
      [2, "write", "preset.strict/write/org"],
      [4, "write", "preset.strict/write/person"],
      [6, "read", "preset.strict/read/person"],
      [8, "retain", "preset.strict/retention/person/episodic"],
      [9, "read", "preset.strict/read/person"],
    ]);
  });

  test("a preset against itself changes nothing", async () => {
    const { plane } = fresh(loadPreset("strict"));
    const report = await plane.simulate(twoPresets(), loadPreset("strict"));
    expect(report.changed).toEqual([]);
    expect(report.candidate).toEqual(report.baseline);
  });

  test("the same workload gives the same report", async () => {
    const { plane } = fresh(loadPreset("medium"));
    const once = await plane.simulate(twoPresets(), loadPreset("permissive"));
    expect(await plane.simulate(twoPresets(), loadPreset("permissive"))).toEqual(once);
  });

  test("the plane's own log and store are never read or written", async () => {
    const { plane, adapter } = fresh(loadPreset("medium"));
    await plane.write(omar, item(90, { scope: "person:omar", content: "held for real" }), AT);
    const before = plane.events();
    const report = await plane.simulate(
      { id: "w", actors: { omar }, steps: [read(1, "held real")] },
      loadPreset("strict"),
    );
    expect(report.baseline.utility.returned, "the real item is not in the replay").toBe(0);
    expect(plane.events()).toEqual(before);
    expect(await adapter.list("person:omar")).toHaveLength(1);
  });
});

describe("evictions are decided again under each policy", () => {
  test("recency: a budget of two evicts the oldest on the third write, and no budget evicts nothing", async () => {
    const workload: Workload = {
      id: "w",
      actors: { omar },
      steps: [write(1, 1), write(2, 2), write(3, 3)],
    };
    const tight = await runWorkload(workload, withBudget(2, "recency"));
    expect(tight.outcomes[2]?.evicted).toEqual([id(1)]);
    expect(tight.evictions.evicted).toBe(1);
    expect(tight.active).toEqual({ "person:omar": 2 });
    const open = await runWorkload(workload, withBudget(null, "recency"));
    expect(open.evictions.evicted).toBe(0);
    expect(open.active).toEqual({ "person:omar": 3 });
  });

  test("utility: the replayed reads decide which item is least used (ADR 0025, P4-5)", async () => {
    const workload: Workload = {
      id: "w",
      actors: { omar },
      steps: [
        write(1, 1, "alpha tea"),
        write(2, 2, "beta coffee"),
        read(3, "alpha"),
        read(4, "beta"),
        read(5, "alpha"),
        write(3, 6, "gamma water"),
      ],
    };
    const run = await runWorkload(workload, withBudget(2, "utility"));
    // Item 2 was returned once and item 1 twice; the new item is protected.
    expect(run.outcomes[5]?.evicted).toEqual([id(2)]);
    expect(run.utility).toEqual({ reads: 3, returned: 3, reads_with_recall: 3, mean_returned: 1 });
  });

  test("manual: an overage asks once and evicts nothing", async () => {
    const workload: Workload = {
      id: "w",
      actors: { omar },
      steps: [write(1, 1), write(2, 2)],
    };
    const run = await runWorkload(workload, withBudget(1, "manual"));
    expect(run.evictions).toEqual({ evicted: 0, expired: 0, asked: 1 });
    expect(run.totals).toEqual({ allow: 2, deny: 0, ask: 0 });
  });
});

describe("steps", () => {
  test("a write whose item fails the schema replays as the plane's schema denial", async () => {
    const run = await runWorkload(
      { id: "w", actors: { omar }, steps: [{ op: "write", as: "omar", at: AT, item: { id: 1 } }] },
      testPolicy(),
    );
    expect(run.outcomes[0]).toMatchObject({ decision: "deny", policy_id: "engram/write/schema" });
  });

  test("a promotion is judged by the candidate's review rule", async () => {
    const reviewer: Actor = {
      id: "person:lea",
      level: "person",
      memberships: ["person:omar", "org"],
      source: "user",
    };
    const workload: Workload = {
      id: "w",
      actors: { omar: { ...omar, memberships: ["person:omar", "org"] }, lea: reviewer },
      steps: [
        write(1, 1),
        { op: "promote", as: "omar", at: at(2), item_id: id(1), to_scope: "org" },
      ],
    };
    const run = await runWorkload(workload, testPolicy());
    // testPolicy's org rule requires review, and omar is not reviewing: ask.
    expect(run.outcomes[1]).toMatchObject({ op: "promote", decision: "ask", item_id: id(1) });
  });

  test("a promoted item has the same id under both policies, so an earlier eviction does not mark a later read changed", async () => {
    const member: Actor = { ...omar, memberships: ["person:omar", "team:x", "org"] };
    const workload: Workload = {
      id: "w",
      actors: {
        omar: member,
        lea: { ...member, id: "person:lea", memberships: ["person:omar", "org"] },
      },
      steps: [
        { op: "write", as: "omar", at: at(1), item: item(1, { scope: "team:x" }) },
        { op: "write", as: "omar", at: at(2), item: item(2, { scope: "team:x" }) },
        { ...write(3, 3, "alpha tea"), as: "omar" },
        { op: "promote", as: "lea", at: at(4), item_id: id(3), to_scope: "org", review: true },
        { ...read(5, "alpha"), as: "omar" },
      ],
    };
    const { plane } = fresh(testPolicy());
    const tight = testPolicy({
      id: "tight",
      retention: [{ scope: "team", class: "semantic", ttl: null, budget: 1, eviction: "recency" }],
    });
    const report = await plane.simulate(workload, tight);
    // The candidate's budget evicts item 1 on the second write, one event more.
    expect(report.candidate.outcomes[1]?.evicted).toEqual([id(1)]);
    expect(report.baseline.outcomes[3]?.decision).toBe("allow");
    expect(report.candidate.outcomes[3]?.decision).toBe("allow");
    const promoted = report.baseline.outcomes[4]?.returned;
    expect(promoted).toHaveLength(1);
    expect(report.candidate.outcomes[4]?.returned).toEqual(promoted);
    expect(report.changed.map((c) => c.step)).toEqual([1]);
  });

  test("a blocked bypass replays as its bypass_blocked event under any policy (card PX2)", async () => {
    const workload: Workload = {
      id: "w",
      actors: { omar },
      steps: [
        { op: "bypass", as: "omar", at: AT, bypass: { command: "mem0 add x", store: "mem0" } },
      ],
    };
    const { run, events } = await replayWorkload(workload, testPolicy());
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ op: "bypass_blocked", decision: "deny", actor: omar.id });
    expect(run.outcomes[0]?.policy_id).toBe(events[0]?.policy_id);
    const other = await runWorkload(workload, loadPreset("strict"));
    expect(other.outcomes[0]?.decision).toBe("deny");
  });

  test("replayWorkload returns the events of its scratch log, in order", async () => {
    const { run, events } = await replayWorkload(
      { id: "w", actors: { omar }, steps: [write(1, 1), read(2, "fact")] },
      testPolicy(),
    );
    expect(events.map((e) => [e.seq, e.op])).toEqual([
      [0, "write"],
      [1, "read"],
    ]);
    expect(events[1]?.item_ids).toEqual(run.outcomes[1]?.returned);
    expect(events[0]?.item?.store_ref?.adapter).toBe("simulation");
  });

  test("card GV35: a guard step replays as the guard's read event, its cap and candidates kept, its deadline not", async () => {
    const workload: Workload = {
      id: "w",
      actors: { omar },
      steps: [
        write(1, 1, "alpha tea"),
        write(2, 2, "alpha coffee"),
        { op: "guard", as: "omar", at: at(3), question: "alpha", k: 1, deadline_ms: 50 },
        {
          op: "guard",
          as: "omar",
          at: at(4),
          question: "anything",
          candidates: [id(2), id(9)],
        },
      ],
    };
    const { run, events } = await replayWorkload(workload, testPolicy());
    const guards = events.filter((e) => e.op === "read");
    expect(guards).toHaveLength(2);
    expect(guards[0]?.reason).toMatch(/; guard; cut to 1 of 2$/);
    expect(guards[1]?.reason).toMatch(/; guard; 2 ids proposed, 1 admitted$/);
    // A guard is a read in the report: its outcome counts in the utility proxy.
    expect(run.outcomes.slice(2).map((o) => [o.op, o.returned.length])).toEqual([
      ["read", 1],
      ["read", 1],
    ]);
    expect(run.outcomes[3]?.returned).toEqual([id(2)]);
    expect(run.utility.reads).toBe(2);
  });

  test("card GV35: a guard step made on the text index replays on it, whatever the plane's own setting", async () => {
    // The index asks for the question's words but its stopwords; the scratch
    // store's match, the plane's own, takes "is" for a word like any other.
    const question = "is there tea?";
    const guard = { op: "guard" as const, as: "omar", at: at(2), question };
    const steps: Workload["steps"] = [
      write(1, 0, "alpha tea"),
      write(2, 1, "coffee is late"),
      { ...guard, retrieval: "index" },
      guard,
    ];
    const run = await runWorkload({ id: "w", actors: { omar }, steps }, testPolicy());
    expect(run.outcomes[2]?.returned).toEqual([id(1)]);
    expect(run.outcomes[3]?.returned).toContain(id(2));
  });

  test("card GV35: a guard step with no indexed word returns nothing in the replay, as the guard did", async () => {
    const steps: Workload["steps"] = [
      write(1, 0, "alpha tea"),
      { op: "guard", as: "omar", at: at(1), question: "why?", retrieval: "index" },
    ];
    const run = await runWorkload({ id: "w", actors: { omar }, steps }, testPolicy());
    expect(run.outcomes[1]).toMatchObject({ op: "read", decision: "allow", returned: [] });
  });

  // The first review's blocking finding: Plane.guard throws for a purpose its
  // policy does not list, which failed the whole report.
  test("card GV35: a purpose the candidate does not list denies that step, never the report", async () => {
    const { plane } = fresh(testPolicy({ id: "listed", purposes: { list: ["support"] } }));
    const steps: Workload["steps"] = [
      write(1, 1, "alpha tea"),
      { op: "guard", as: "omar", at: at(2), question: "alpha", purpose: "support" },
      { ...read(3, "alpha"), purpose: "support" },
      read(4, "alpha"),
    ];
    const report = await plane.simulate({ id: "w", actors: { omar }, steps }, testPolicy());
    expect(report.baseline.outcomes.map((o) => [o.op, o.decision, o.returned])).toEqual([
      ["write", "allow", []],
      ["read", "allow", [id(1)]],
      ["read", "allow", [id(1)]],
      ["read", "allow", [id(1)]],
    ]);
    // The guard and the read made for the purpose: denied in the words the
    // plane refuses them with, nothing returned; the read naming none stands.
    expect(report.changed.map((c) => [c.step, c.op])).toEqual([
      [1, "read"],
      [2, "read"],
    ]);
    for (const c of report.changed)
      expect(c.candidate).toMatchObject({
        decision: "deny",
        policy_id: CLEARANCE_ID,
        returned: [],
        reason: purposeProblem(testPolicy(), "support"),
      });
    expect(report.candidate.totals).toEqual({ allow: 2, deny: 2, ask: 0 });
    expect(report.candidate.utility).toMatchObject({ reads: 3, returned: 1 });
  });

  test("card GV35: a purpose both policies list selects each policy's own clearance in the replay", async () => {
    // The candidate reaches general items at normal for support, sensitive otherwise.
    const purposes = { list: ["support"] };
    const cleared = testPolicy({
      id: "cleared",
      purposes,
      sensitivity: {
        categories: ["general"],
        clearance: [
          { reader: "person", reach: { general: "sensitive" } },
          { reader: "person", purpose: "support", reach: { general: "normal" } },
        ],
      },
    });
    const { plane } = fresh(testPolicy({ id: "open", purposes }));
    const writer: Actor = { ...omar, memberships: ["person:omar", "team:x"] };
    const eve: Actor = { id: "person:eve", level: "person", memberships: ["team:x"] };
    const steps: Workload["steps"] = [
      {
        op: "write",
        as: "omar",
        at: at(1),
        item: {
          ...item(1, { scope: "team:x", owner: omar.id, content: "alpha pay" }),
          sensitivity: "sensitive",
          category: "general",
          schema_version: 2,
        },
      },
      { op: "guard", as: "eve", at: at(2), question: "alpha", purpose: "support" },
      { op: "read", as: "eve", at: at(3), text: "alpha", purpose: "support" },
      { op: "read", as: "eve", at: at(4), text: "alpha" },
    ];
    const report = await plane.simulate({ id: "w", actors: { omar: writer, eve }, steps }, cleared);
    expect(report.baseline.outcomes.map((o) => [o.decision, o.returned.length])).toEqual([
      ["allow", 0],
      ["allow", 1],
      ["allow", 1],
      ["allow", 1],
    ]);
    // The purpose is kept: dropping it would return the item for support too.
    expect(report.candidate.outcomes.map((o) => [o.decision, o.returned.length])).toEqual([
      ["allow", 0],
      ["allow", 0],
      ["allow", 0],
      ["allow", 1],
    ]);
  });

  test("card GV35: a guard step's limits are Plane.guard's", () => {
    const step = { op: "guard", as: "omar", at: AT, question: "x" };
    const parse = (extra: object) => WorkloadStep.safeParse({ ...step, ...extra }).success;
    expect([parse({ k: GUARD_K_MAX }), parse({ k: GUARD_K_MAX + 1 })]).toEqual([true, false]);
    expect([
      parse({ deadline_ms: GUARD_DEADLINE_MAX_MS }),
      parse({ deadline_ms: GUARD_DEADLINE_MAX_MS + 1 }),
    ]).toEqual([true, false]);
    const ids = (n: number) => Array.from({ length: n }, (_, i) => id(i + 1));
    expect([
      parse({ candidates: ids(GUARD_CANDIDATES_MAX) }),
      parse({ candidates: ids(GUARD_CANDIDATES_MAX + 1) }),
    ]).toEqual([true, false]);
  });

  test("card GV35: a guard step without a word or with a cap out of range is refused before anything runs", () => {
    for (const step of [
      { op: "guard", as: "omar", at: AT, question: "" },
      { op: "guard", as: "omar", at: AT, question: "x", k: 0 },
      { op: "guard", as: "omar", at: AT, question: "x", deadline_ms: -1 },
    ])
      expect(() => checkWorkload({ id: "w", actors: { omar }, steps: [step] })).toThrow(
        /invalid workload/,
      );
  });

  test("a sweep by a non-member is denied as on the plane", async () => {
    const run = await runWorkload(
      { id: "w", actors: { omar }, steps: [{ op: "retain", as: "omar", at: AT, scope: "team:x" }] },
      testPolicy(),
    );
    expect(run.outcomes[0]).toMatchObject({
      decision: "deny",
      policy_id: "engram/retention/membership",
    });
  });
});

describe("an invalid workload is refused before anything runs", () => {
  test("a step naming no actor", async () => {
    const { plane } = fresh(testPolicy());
    await expect(
      plane.simulate({ id: "w", actors: {}, steps: [read(1, "x")] }, testPolicy()),
    ).rejects.toThrow(InvalidCallError);
  });

  test("a promotion naming no item id, or a sweep of no scope, is refused before anything runs", async () => {
    const { plane } = fresh(testPolicy());
    for (const step of [
      { op: "promote", as: "omar", at: AT, item_id: "not-an-id", to_scope: "org" },
      { op: "promote", as: "omar", at: AT, item_id: id(1), to_scope: "everyone" },
      { op: "retain", as: "omar", at: AT, scope: "everyone" },
    ])
      await expect(
        plane.simulate(
          { id: "w", actors: { omar }, steps: [step] } as unknown as Workload,
          testPolicy(),
        ),
      ).rejects.toThrow(/invalid workload/);
  });

  test("a bypass with an empty command or store is refused naming the step (post-merge review)", () => {
    for (const bypass of [
      { command: "", store: "mem0" },
      { command: "mem0 add x", store: "" },
    ]) {
      const workload = {
        id: "w",
        actors: { omar },
        steps: [read(1, "x"), { op: "bypass", as: "omar", at: AT, bypass }],
      };
      expect(() => checkWorkload(workload)).toThrow(InvalidCallError);
      expect(() => checkWorkload(workload)).toThrow(
        bypass.command === "" ? /steps\.1\.bypass\.command/ : /steps\.1\.bypass\.store/,
      );
    }
  });

  test("a malformed step", async () => {
    const { plane } = fresh(testPolicy());
    const bad = { id: "w", actors: { omar }, steps: [{ op: "forget", as: "omar", at: AT }] };
    await expect(plane.simulate(bad as unknown as Workload, testPolicy())).rejects.toThrow(
      /invalid workload/,
    );
  });
});
