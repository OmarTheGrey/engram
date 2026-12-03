// Card E9.6: the procedure queue and the check of a presented replay
// (plane/procedures.ts), on the real Plane over the fake adapter. The queue
// lists the procedural items a member may read, with the counts and replay
// sha256 each presentation's reason records, and gives the procedure's text
// to a user-sourced member only; an outsider sees nothing. The check derives
// the counts from the outcomes, names the events that judged the same
// replay, and gives the gate's decision promote would give, appending
// nothing. In a scope that requires review the owner's presentation asks and
// opens a request, and a reviewer presents through the approval route.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { strictContentHash } from "../../../src/content-hash.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import {
  REPLAY_SEEDS,
  REPLAY_THRESHOLD,
  type ReplayEvidence,
  replayDigest,
} from "../../../src/distill/validate.ts";
import { admitProcedure, checkProcedure, procedureQueue } from "../../../src/plane/procedures.ts";
import { type Actor, createPlane, InvalidCallError, type PlaneDeps } from "../../../src/plane.ts";
import {
  APPROVAL_ROUTE_ID,
  PROMOTE_MEMBERSHIP_ID,
  PROMOTE_NO_EVIDENCE_ID,
  recordInReason,
  recordText,
} from "../../../src/policy/promotion.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const user = (name: string, memberships: string[]): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...memberships],
  source: "user",
});
const omar = user("omar", ["team:platform"]);
const ada = user("ada", ["team:platform", "role:lead"]);
const bob = user("bob", ["team:platform"]);
const eve = user("eve", []);
/** omar's agent: a member, acting with source model. */
const agent: Actor = { ...omar, source: "model" };

const SESSIONS = new Map([
  ["s1", "t1"],
  ["s2", "t2"],
]);
const BODY =
  "# Look the order up first\n\nLook the order up first. Use when a task changes an order.\n\n## Steps\n\n1. Read the order.\n";
const CONTENT = { body: BODY, tools: ["get_order"] };

const skill = (n: number, scope: string) =>
  ({
    ...item(n, { kind: "user" }),
    class: "procedural",
    scope,
    status: "candidate",
    content: CONTENT,
    provenance: { ...item(n).provenance, kind: "user", ref: "distill:awm:s1,s2" },
  }) as MemoryItem;

const replay = (n: number, passes: number, base = 0): ReplayEvidence => ({
  item_id: id(n),
  content_hash: strictContentHash(CONTENT),
  induced_from: ["t1", "t2"],
  threshold: REPLAY_THRESHOLD,
  outcomes: ["t3", "t4", "t5", "t6", "t7"].flatMap((task, i) =>
    REPLAY_SEEDS.map((seed) => ({
      task,
      seed,
      without: i < base ? 1 : 0,
      with: i < passes ? 1 : 0,
    })),
  ),
});

function workspace(policy: Policy = testPolicy()) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy,
    newId: () => id(900_000 + ++n),
    distillTasks: SESSIONS,
  };
  return { deps, plane: createPlane(deps) };
}

describe("recordInReason reads back what recordText writes", () => {
  test("the counts, the baseline and the replay's sha256", () => {
    const sha = `sha256:${"a".repeat(64)}`;
    const reason = `the validation record ${recordText({ k: 2, n: 5, threshold: 2 / 3, baseline: 1 })} does not meet 4 of 5; replay ${sha}`;
    expect(recordInReason(reason)).toEqual({ k: 2, n: 5, baseline: 1, replay_sha256: sha });
  });
  test("a reason naming only the replay, and one naming neither", () => {
    const sha = `sha256:${"b".repeat(64)}`;
    expect(recordInReason(`not promoted: the replay was run for item x; replay ${sha}`)).toEqual({
      k: null,
      n: null,
      baseline: null,
      replay_sha256: sha,
    });
    expect(recordInReason("item x is retired")).toBeNull();
  });
});

describe("the procedure queue", () => {
  test("lists a user-sourced member's procedures with the counts each presentation recorded", async () => {
    const { deps, plane } = workspace();
    await plane.write(omar, skill(1, "team:platform"), AT);
    await plane.write(omar, skill(2, "team:platform"), AT);
    await plane.write(omar, item(3), AT);
    const failing = replay(2, 2, 1);
    const denied = await plane.promote(omar, id(2), "team:platform", AT, { replay: failing });
    expect(denied.event.policy_id).toBe(PROMOTE_NO_EVIDENCE_ID);
    const before = plane.events().length;

    const queue = await procedureQueue(deps, omar, AT);
    expect(queue.map((e) => [e.item.id, e.item.status, e.review])).toEqual([
      [id(1), "candidate", false],
      [id(2), "candidate", false],
    ]);
    const [first, second] = queue;
    expect(first?.name).toBe("look-the-order-up-first");
    expect(first?.skill_md).toContain("# Look the order up first");
    expect(first?.induction).toEqual({
      method: "awm",
      sessions: [
        { id: "s1", task: "t1" },
        { id: "s2", task: "t2" },
      ],
    });
    expect(first?.presentations).toEqual([]);
    expect(second?.presentations).toHaveLength(1);
    expect(second?.presentations[0]).toMatchObject({
      event_id: denied.event.id,
      op: "promote",
      decision: "deny",
      policy_id: PROMOTE_NO_EVIDENCE_ID,
      kind: "admission",
      record: { k: 2, n: 5, baseline: 1, replay_sha256: replayDigest(failing) },
    });
    expect(first?.scan).toEqual({ mode: "off", findings: null, holds: false });
    expect(first?.drift).toEqual({ settings: null, last: null });
    // A projection: nothing is appended.
    expect(plane.events()).toHaveLength(before);

    // A reviewer who does not own it presents as a reviewer.
    expect((await procedureQueue(deps, ada, AT)).map((e) => e.review)).toEqual([true, true]);
    // An outsider sees nothing.
    expect(await procedureQueue(deps, eve, AT)).toEqual([]);
  });

  test("an agent member is given nothing the timeline withholds from it: no entry, no distill ref, session or task (E9.6-2)", async () => {
    const { deps, plane } = workspace();
    await plane.write(omar, skill(1, "team:platform"), AT);
    const seen = JSON.stringify(await procedureQueue(deps, agent, AT));
    expect(seen).toBe("[]");
    for (const secret of ["distill:", "s1", "t1", "Look the order up", id(1)])
      expect(seen).not.toContain(secret);
    // The timeline shows the agent the candidate's write event with no item.
    const timeline = plane.events().filter((e) => e.item_id === id(1));
    expect(timeline.length).toBeGreaterThan(0);
  });

  test("the scan's verdict and the drift settings come from the policy", async () => {
    const base = testPolicy();
    const { deps, plane } = workspace({
      ...base,
      lints: {
        enabled: [],
        thresholds: { "replay-drift.success-floor": 0.7, "replay-drift.min-trials": 10 },
      },
      procedures: { safety_scan: "hold", drift: { environment_change: "on" } },
    });
    await plane.write(omar, skill(1, "team:platform"), AT);
    const [entry] = await procedureQueue(deps, omar, AT);
    expect(entry?.scan).toEqual({ mode: "hold", findings: [], holds: false });
  });

  test("a drift retirement is a drift presentation and the entry's last drift event (E9.6-8)", async () => {
    const base = testPolicy();
    const { deps, plane } = workspace({
      ...base,
      lints: {
        enabled: [],
        thresholds: { "replay-drift.success-floor": 0.7, "replay-drift.min-trials": 10 },
      },
      procedures: { drift: { environment_change: "on" } },
    });
    await plane.write(omar, skill(1, "team:platform"), AT);
    const admitted = await plane.promote(omar, id(1), "team:platform", AT, {
      replay: replay(1, 5),
    });
    expect(admitted.decision).toBe("allow");
    const drifted = await plane.revalidate(omar, id(1), AT, {
      replay: replay(1, 0),
      environment: { validated: `sha256:${"a".repeat(64)}`, current: `sha256:${"b".repeat(64)}` },
    });
    expect(drifted.outcome).toBe("retired");
    const [entry] = await procedureQueue(deps, omar, AT);
    expect(entry?.item.status).toBe("retired");
    expect(entry?.presentations.map((p) => [p.op, p.decision, p.kind])).toEqual([
      ["promote", "allow", "admission"],
      ["retire", "allow", "drift"],
    ]);
    expect(entry?.drift.last).toMatchObject({
      event_id: drifted.event.id,
      op: "retire",
      decision: "allow",
      policy_id: "test/drift/environment-changed",
    });
    expect(entry?.drift.settings).toMatchObject({ environment_change: true, period: null });
  });
});

describe("the check of a presented replay", () => {
  test("derives the counts, gives the gate's decision promote then gives, and appends nothing", async () => {
    const { deps, plane } = workspace();
    await plane.write(omar, skill(1, "team:platform"), AT);
    const passing = replay(1, 4, 2);
    const before = plane.events().length;
    const check = checkProcedure(deps, omar, id(1), passing, AT);
    expect(plane.events()).toHaveLength(before);
    expect(check).toMatchObject({
      item_id: id(1),
      replay_sha256: replayDigest(passing),
      judged_by: [],
      rule: { replay_k: 4, replay_n: 5, threshold: REPLAY_THRESHOLD },
      record: { k: 4, n: 5, baseline: 2 },
      decision: { decision: "allow", policy_id: "test/promotion/procedural" },
    });
    expect(check.tasks.map((t) => [t.task, t.passed])).toEqual([
      ["t3", true],
      ["t4", true],
      ["t5", true],
      ["t6", true],
      ["t7", false],
    ]);
    expect(check.outcomes).toHaveLength(15);
    const promoted = await plane.promote(omar, id(1), "team:platform", AT, { replay: passing });
    expect([promoted.event.decision, promoted.event.policy_id, promoted.event.reason]).toEqual([
      check.decision.decision,
      check.decision.policy_id,
      check.decision.reason,
    ]);
  });

  test("names the events that judged the same replay", async () => {
    const { deps, plane } = workspace();
    await plane.write(omar, skill(1, "team:platform"), AT);
    const failing = replay(1, 1);
    const denied = await plane.promote(omar, id(1), "team:platform", AT, { replay: failing });
    expect(checkProcedure(deps, omar, id(1), failing, AT).judged_by).toEqual([denied.event.id]);
    expect(checkProcedure(deps, omar, id(1), replay(1, 4), AT).judged_by).toEqual([]);
  });

  test("an item the actor cannot access answers as an unknown id; a malformed replay is refused", async () => {
    const { deps, plane } = workspace();
    await plane.write(omar, skill(1, "team:platform"), AT);
    const hidden = checkProcedure(deps, eve, id(1), replay(1, 4), AT);
    const missing = checkProcedure(deps, eve, id(77), { ...replay(1, 4), item_id: id(77) }, AT);
    expect(hidden.decision).toEqual({
      decision: "deny",
      policy_id: PROMOTE_MEMBERSHIP_ID,
      reason: `item ${id(1)} is not one person:eve can access, so it cannot promote it`,
    });
    expect(missing.decision.reason.replace(id(77), id(1))).toBe(hidden.decision.reason);
    expect(hidden.judged_by).toEqual([]);
    expect(() =>
      checkProcedure(deps, omar, id(1), { ...replay(1, 4), threshold: 0.5 }, AT),
    ).toThrow(InvalidCallError);
    expect(() => checkProcedure(deps, omar, "not-an-id", replay(1, 4), AT)).toThrow(
      InvalidCallError,
    );
  });
});

describe("admitProcedure admits in place only (E9.6-1)", () => {
  test("a widening is refused before the log is touched; an admission in place reaches the gate", async () => {
    const { deps, plane } = workspace();
    await plane.write(omar, skill(1, "person:omar"), AT);
    const before = plane.events().length;
    await expect(
      admitProcedure(deps, plane, omar, id(1), "team:platform", AT, { replay: replay(1, 4) }),
    ).rejects.toThrow(InvalidCallError);
    expect(plane.events()).toHaveLength(before);
    const admitted = await admitProcedure(deps, plane, omar, id(1), "person:omar", AT, {
      replay: replay(1, 4),
    });
    expect(admitted.event).toMatchObject({
      op: "promote",
      decision: "allow",
      scope_to: "person:omar",
    });
  });

  test("an item the actor cannot reach answers as an unknown id, whatever scope it names", async () => {
    const { deps, plane } = workspace();
    await plane.write(omar, skill(1, "team:platform"), AT);
    const hidden = await admitProcedure(deps, plane, eve, id(1), "person:eve", AT, {
      replay: replay(1, 4),
    });
    const missing = await admitProcedure(deps, plane, eve, id(77), "person:eve", AT, {
      replay: { ...replay(1, 4), item_id: id(77) },
    });
    expect(hidden.event.policy_id).toBe(PROMOTE_MEMBERSHIP_ID);
    expect(hidden.event.reason.replace(id(1), "x")).toBe(missing.event.reason.replace(id(77), "x"));
  });
});

describe("admission respects the approval route (card E8.8, ADR 0053)", () => {
  const routedPolicy = (): Policy => {
    const base = testPolicy();
    return {
      ...base,
      write: base.write.map((r) => ({
        ...r,
        requires_review: r.scope === "team" || r.scope === "org",
      })),
      approval: { routes: [{ scope: "team", approvers: ["role:lead"] }] },
    };
  };

  test("the owner's presentation asks and opens a request; a reviewer off the route is refused, one on it admits", async () => {
    const { deps, plane } = workspace(routedPolicy());
    await plane.write(omar, skill(1, "team:platform"), AT);
    const passing = replay(1, 4);
    const asked = await plane.promote(omar, id(1), "team:platform", AT, { replay: passing });
    expect(asked.event).toMatchObject({ op: "gate", decision: "ask" });
    const [entry] = await procedureQueue(deps, ada, AT);
    expect(entry?.request).toMatchObject({
      item_id: id(1),
      state: "pending",
      approvers: ["role:lead"],
    });
    expect(entry?.review).toBe(true);
    // The ask says the evidence was met, and records neither the counts nor the replay's sha256.
    expect(entry?.presentations.map((p) => [p.op, p.decision, p.record])).toEqual([
      ["gate", "ask", null],
    ]);

    expect(checkProcedure(deps, bob, id(1), passing, AT, { review: true }).decision.policy_id).toBe(
      APPROVAL_ROUTE_ID,
    );
    const refused = await plane.promote(bob, id(1), "team:platform", AT, {
      replay: passing,
      review: true,
    });
    expect(refused.event.policy_id).toBe(APPROVAL_ROUTE_ID);
    const admitted = await plane.promote(ada, id(1), "team:platform", AT, {
      replay: passing,
      review: true,
    });
    expect(admitted.event).toMatchObject({ op: "promote", decision: "allow" });
    const [after] = await procedureQueue(deps, ada, AT);
    expect(after?.item.status).toBe("active");
    expect(after?.request?.state).toBe("approved");
  });
});
