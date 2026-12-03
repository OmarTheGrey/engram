// Card E8.7: lint findings as a projection over the log, and their three
// resolve actions. The projection is pure over events (a finding opens with
// its lint event, is restated by a later finding of its lint on its item and
// answered by a later allowed change to the item); what a viewer is shown is
// that projection over the events it may see, with its item only when the
// read filter returns it; each resolve action is one governed write of the
// item's next version. Real Plane over the fake adapter.
import { describe, expect, test } from "vitest";
import { strictContentHash } from "../../../src/content-hash.ts";
import { appendEvent } from "../../../src/events.ts";
import { itemById } from "../../../src/items.ts";
import {
  findingsOf,
  listFindings,
  resolveFinding,
  UnknownFindingError,
} from "../../../src/plane/findings.ts";
import { type Actor, createPlane, InvalidCallError } from "../../../src/plane.ts";
import type { MemoryEvent, Policy } from "../../../src/schema.ts";
import { AT, fresh, id, item, testPolicy } from "./helpers.ts";

const user = (name: string, memberships: string[]): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...memberships],
  source: "user",
});
const omar = user("omar", ["team:platform"]);
const ada = user("ada", ["team:platform"]);
const eve = user("eve", []);
/** omar's own agent: what it writes is recorded as kind model, naming no model. */
const omarAgent: Actor = { ...omar, source: "model" };

const later = (seconds: number) =>
  new Date(Date.parse(AT) + seconds * 1000).toISOString().replace(".000Z", "Z");

/** A synthetic event, every field but those given at a plain default. */
function event(seq: number, over: Partial<MemoryEvent>): MemoryEvent {
  return {
    id: id(seq),
    seq,
    ts: later(seq),
    op: "write",
    item_id: id(1),
    actor: "person:omar",
    scope_from: null,
    scope_to: "team:platform",
    decision: "allow",
    reason: "a reason",
    policy_id: "test/write/team",
    schema_version: 1,
    ...over,
  };
}
const lint = (seq: number, item: number, lintId: string, rest = "a message; evidence: e1; e2") =>
  event(seq, {
    op: "lint",
    item_id: id(item),
    reason: `${lintId} (warn): ${rest}`,
    policy_id: `test/lint/${lintId}`,
  });

describe("findingsOf: the projection", () => {
  test("a lint event opens a finding, with its lint id, severity, message and evidence from the reason", () => {
    expect(findingsOf([lint(1, 1, "duplicate")])).toEqual([
      {
        id: id(1),
        seq: 1,
        ts: later(1),
        lint_id: "duplicate",
        severity: "warn",
        message: "a message",
        evidence: "e1; e2",
        item_id: id(1),
        scope: "team:platform",
        linter: "person:omar",
        policy_id: "test/lint/duplicate",
        state: "open",
        closed_by: null,
        version: null,
      },
    ]);
  });

  test("a later allowed change to the item answers every finding open on it, whatever the op", () => {
    for (const op of ["write", "update", "promote", "retire", "evict"] as const) {
      const [a, b] = findingsOf([
        lint(1, 1, "duplicate"),
        lint(2, 1, "missing-provenance"),
        event(3, { op, item_id: id(1), actor: "person:ada", policy_id: "test/x" }),
      ]);
      expect([a?.state, b?.state]).toEqual(["answered", "answered"]);
      expect(a?.closed_by).toEqual({
        event_id: id(3),
        seq: 3,
        ts: later(3),
        op,
        actor: "person:ada",
        policy_id: "test/x",
      });
    }
  });

  test("a deny, an ask, a gate event, a read and a change to another item answer nothing", () => {
    const found = findingsOf([
      lint(1, 1, "duplicate"),
      event(2, { decision: "deny" }),
      event(3, { decision: "ask", op: "evict" }),
      event(4, { op: "gate", decision: "ask" }),
      event(5, { op: "read", item_id: null, scope_to: null }),
      event(6, { item_id: id(2) }),
    ]);
    expect(found.map((f) => f.state)).toEqual(["open"]);
  });

  test("a later finding of the same lint on the same item restates it; another lint's stays open", () => {
    const found = findingsOf([
      lint(1, 1, "duplicate"),
      lint(2, 1, "orphan"),
      lint(3, 1, "duplicate"),
    ]);
    expect(found.map((f) => [f.id, f.lint_id, f.state, f.closed_by?.event_id ?? null])).toEqual([
      [id(1), "duplicate", "restated", id(3)],
      [id(2), "orphan", "open", null],
      [id(3), "duplicate", "open", null],
    ]);
  });

  test("a finding after the change is open again: findings are about the version the lint read", () => {
    const found = findingsOf([lint(1, 1, "duplicate"), event(2, {}), lint(3, 1, "duplicate")]);
    expect(found.map((f) => f.state)).toEqual(["answered", "open"]);
  });

  test("a lint deny (no item) and an event with no lint policy id are no findings; seq order decides", () => {
    const found = findingsOf([
      event(5, {}),
      lint(4, 1, "duplicate"),
      event(1, {
        op: "lint",
        item_id: null,
        decision: "deny",
        policy_id: "engram/lint/membership",
      }),
      event(2, { op: "lint", item_id: id(1), policy_id: "test/elsewhere" }),
    ]);
    expect(found.map((f) => [f.seq, f.state])).toEqual([[4, "answered"]]);
  });

  test("a redacted reason keeps its lint id and severity; a reason without the head is all message", () => {
    const [redacted, bare] = findingsOf([
      lint(1, 1, "duplicate", "[REDACTED]"),
      event(2, { op: "lint", item_id: id(2), reason: "free text", policy_id: "test/lint/x" }),
    ]);
    expect(redacted).toMatchObject({ severity: "warn", message: "[REDACTED]", evidence: "" });
    expect(bare).toMatchObject({ lint_id: "x", severity: null, message: "free text" });
  });
});

/** A policy whose team scope takes episodic items, linting duplicates, missing provenance and class mismatches. */
function linting(over: Partial<Policy> = {}): Policy {
  const base = testPolicy();
  return {
    ...base,
    write: base.write.map((r) => ({ ...r, forbidden_classes: [] })),
    lints: { enabled: ["duplicate", "missing-provenance", "scope-class-mismatch"], thresholds: {} },
    ...over,
  };
}

/**
 * Three findings: in team:platform a duplicate (item 2 of item 1, its
 * validity ending at later(100)) and, after the policy forbids episodic team
 * items, a class mismatch (item 4, episodic); in person:omar missing
 * provenance (item 3, by omar's agent, since model content stays in a person
 * scope).
 */
async function seeded() {
  const before = linting();
  const { db, plane: first, deps } = fresh(before);
  const write = (n: number, over = {}, as = omar) =>
    first.write(as, item(n, { owner: "person:omar", ...over }), later(n));
  await write(1, { content: "deploys freeze on Fridays" });
  await write(2, { content: "deploys freeze on Fridays", valid_to: later(100) });
  await write(3, { scope: "person:omar" }, omarAgent);
  await write(4, { class: "episodic", content: "the freeze slipped once" });
  const after: Policy = {
    ...before,
    write: before.write.map((r) =>
      r.scope === "team" ? { ...r, forbidden_classes: ["episodic" as const] } : r,
    ),
  };
  const plane = createPlane({ ...deps, policy: after });
  const team = await plane.lint(omar, later(10), "team:platform");
  const own = await plane.lint(omar, later(10), "person:omar");
  const report = [...team.findings, ...own.findings];
  const on = { ...deps, policy: after };
  const findingOn = (n: number) => report.find((f) => f.item_id === id(n))?.id as string;
  return { db, plane, on, report, findingOn, policy: after };
}

describe("listFindings and resolveFinding on the real plane", () => {
  test("a member sees each open finding with its item; a non-member sees none", async () => {
    const { on, report } = await seeded();
    expect(report.map((f) => [f.lint_id, f.item_id])).toEqual([
      ["scope-class-mismatch", id(4)],
      ["duplicate", id(2)],
      ["missing-provenance", id(3)],
    ]);
    const shown = (actor: Actor) =>
      listFindings(on, actor, later(11)).map((f) => [f.lint_id, f.item_id, f.scope, f.item?.id]);
    expect(shown(omar)).toEqual([
      ["scope-class-mismatch", id(4), "team:platform", id(4)],
      ["duplicate", id(2), "team:platform", id(2)],
      ["missing-provenance", id(3), "person:omar", id(3)],
    ]);
    // ada is a member of the team, not of omar's person scope.
    expect(shown(ada)).toEqual([
      ["scope-class-mismatch", id(4), "team:platform", id(4)],
      ["duplicate", id(2), "team:platform", id(2)],
    ]);
    expect(listFindings(on, eve, later(11))).toEqual([]);
  });

  test("an item the read filter would not return is shown by id alone, its finding still open", async () => {
    const { on } = await seeded();
    // Item 2's validity ends at later(100): no event, so its finding stays open.
    const shown = listFindings(on, omar, later(200));
    expect(shown.find((f) => f.item_id === id(2))).toMatchObject({
      lint_id: "duplicate",
      item: null,
    });
    expect(shown.find((f) => f.item_id === id(3))?.item?.id).toBe(id(3));
  });

  test("retire writes the next version retired through the gate, and the finding is answered", async () => {
    const { on, plane, findingOn } = await seeded();
    const logged = plane.events().length;
    const done = await resolveFinding(on, ada, findingOn(2), { kind: "retire" }, later(20));
    expect(done).toMatchObject({ finding_id: findingOn(2), action: "retire" });
    expect(done.event).toMatchObject({
      op: "write",
      decision: "allow",
      item_id: id(2),
      actor: "person:ada",
      policy_id: "test/write/team",
    });
    expect(done.event.reason.length).toBeGreaterThan(0);
    // A retired version is not one the read filter returns: the answer withholds it (E8.7-1).
    expect(done.item).toBeNull();
    expect(done.event.item).toBeUndefined();
    expect(itemById(on.db, id(2))).toMatchObject({ version: 2, status: "retired" });
    expect(
      plane
        .events()
        .slice(logged)
        .map((e) => [e.op, e.decision, e.item_id]),
    ).toEqual([["write", "allow", id(2)]]);
    expect(listFindings(on, omar, later(21)).map((f) => f.item_id)).toEqual([id(4), id(3)]);
    // The next lint finds no duplicate: the retired version is not read.
    const again = await plane.lint(omar, later(22), "team:platform");
    expect(again.findings.map((f) => f.lint_id)).not.toContain("duplicate");
  });

  test("edit scope moves the item through the gate: only its owner may, and a deny leaves the finding open", async () => {
    const { on, findingOn } = await seeded();
    const action = { kind: "edit-scope" as const, scope: "person:omar" };
    const refused = await resolveFinding(on, ada, findingOn(4), action, later(20));
    expect(refused.event).toMatchObject({ decision: "deny", policy_id: "engram/write/membership" });
    expect(listFindings(on, ada, later(21)).map((f) => f.item_id)).toContain(id(4));
    const moved = await resolveFinding(on, omar, findingOn(4), action, later(22));
    expect(moved.event).toMatchObject({
      op: "write",
      decision: "allow",
      scope_to: "person:omar",
    });
    // The move's event names only person:omar, which ada does not see; her
    // finding is closed all the same, as her read no longer returns the item.
    expect(listFindings(on, ada, later(23)).some((f) => f.item_id === id(4))).toBe(false);
    expect(itemById(on.db, id(4))).toMatchObject({ scope: "person:omar", version: 2 });
    expect(listFindings(on, ada, later(23)).map((f) => f.item_id)).not.toContain(id(4));
    expect(listFindings(on, omar, later(23)).map((f) => f.item_id)).not.toContain(id(4));
  });

  test("add provenance sets the ref, the model and the hash of the item the ref names", async () => {
    const { on, findingOn } = await seeded();
    const done = await resolveFinding(
      on,
      omar,
      findingOn(3),
      { kind: "add-provenance", ref: `item:${id(1)}`, model: "openai/gpt-6.1-terra" },
      later(20),
    );
    expect(done.event).toMatchObject({ op: "write", decision: "allow" });
    // The agent's item stays model-kind, its provenance actor kept (E8.7-4).
    expect(itemById(on.db, id(3))?.provenance).toEqual({
      kind: "model",
      ref: `item:${id(1)}`,
      hash: strictContentHash("deploys freeze on Fridays"),
      actor: "person:omar",
      model: "openai/gpt-6.1-terra",
    });
    expect(listFindings(on, omar, later(21)).map((f) => f.item_id)).toEqual([id(4), id(2)]);
  });

  test("add provenance keeps the hash when the ref names no item the actor may read", async () => {
    const { on, findingOn } = await seeded();
    await resolveFinding(
      on,
      omar,
      findingOn(3),
      { kind: "add-provenance", ref: "doc/handbook" },
      later(20),
    );
    expect(itemById(on.db, id(3))?.provenance).toMatchObject({
      ref: "doc/handbook",
      hash: `sha256:${"0".repeat(64)}`,
    });
  });

  test("an id that is no open finding the actor may see is refused alike, before the log is touched", async () => {
    const { on, plane, findingOn } = await seeded();
    await resolveFinding(on, ada, findingOn(2), { kind: "retire" }, later(20));
    const logged = plane.events().length;
    const attempts: [Actor, string][] = [
      [ada, findingOn(2)], // answered
      [eve, findingOn(3)], // out of its sight
      [ada, findingOn(3)], // in a scope it is no member of
      [ada, id(777)], // unknown
      [ada, id(1)], // an item's id, not a finding's
    ];
    for (const [actor, findingId] of attempts) {
      const call = resolveFinding(on, actor, findingId, { kind: "retire" }, later(21));
      await expect(call).rejects.toThrow(UnknownFindingError);
      await expect(call).rejects.toThrow(`resolve: ${findingId} names no open finding`);
    }
    expect(plane.events()).toHaveLength(logged);
  });

  test("an invalid id, action, actor or time, and a move into the item's own scope, are refused", async () => {
    const { on, findingOn } = await seeded();
    const bad: [Actor, string, unknown, string][] = [
      [ada, "nope", { kind: "retire" }, later(20)],
      [ada, findingOn(4), { kind: "erase" }, later(20)],
      [ada, findingOn(4), { kind: "add-provenance", ref: "  " }, later(20)],
      [ada, findingOn(4), { kind: "edit-scope", scope: "nowhere" }, later(20)],
      [ada, findingOn(4), { kind: "edit-scope", scope: "team:platform" }, later(20)],
      [
        { ...ada, level: "galaxy" } as unknown as Actor,
        findingOn(4),
        { kind: "retire" },
        later(20),
      ],
      [ada, findingOn(4), { kind: "retire" }, "yesterday"],
    ];
    for (const [actor, findingId, action, at] of bad)
      await expect(resolveFinding(on, actor, findingId, action as never, at)).rejects.toThrow(
        InvalidCallError,
      );
  });
});

// Card E9.3, ADR 0055's amendment of 2026-12-03: a contradiction finding is
// about a pair, the flagged item and the earlier one its evidence names
// first; a change to either side answers it, and only a later finding on the
// same pair restates it.
describe("findingsOf: a conflict finding is about a pair (card E9.3)", () => {
  const conflict = (seq: number, item: number, other: number, lintId = "contradiction") =>
    lint(
      seq,
      item,
      lintId,
      `it contradicts ${id(other)}, an earlier active semantic item; evidence: contradicts ${id(other)}; model m, seed 1; reason: r`,
    );

  test("it names its other side and the version the lint read of each", () => {
    const [f] = findingsOf([
      event(1, { item_id: id(1), item: item(1) }),
      event(2, { item_id: id(2), item: item(2, { version: 3 }) }),
      conflict(3, 2, 1),
    ]);
    expect(f).toMatchObject({ item_id: id(2), version: 3, other_item_id: id(1), other_version: 1 });
    // Any other lint names no other side, whatever its evidence says.
    const [d] = findingsOf([lint(1, 1, "duplicate", `m; evidence: contradicts ${id(2)}`)]);
    expect(d).not.toHaveProperty("other_item_id");
  });

  test("an allowed change to the other side answers it, as one to its own item does", () => {
    for (const lintId of ["contradiction", "contradiction-nli"]) {
      const found = findingsOf([conflict(1, 2, 1, lintId), event(2, { item_id: id(1) })]);
      expect(found.map((f) => [f.state, f.closed_by?.event_id])).toEqual([["answered", id(2)]]);
    }
    // A deny on the other side answers nothing.
    const kept = findingsOf([conflict(1, 2, 1), event(2, { item_id: id(1), decision: "deny" })]);
    expect(kept.map((f) => f.state)).toEqual(["open"]);
  });

  test("a later finding on another pair of the same item does not restate it; one on the same pair does", () => {
    const found = findingsOf([conflict(1, 3, 1), conflict(2, 3, 2), conflict(3, 3, 1)]);
    expect(found.map((f) => [f.id, f.state, f.closed_by?.event_id ?? null])).toEqual([
      [id(1), "restated", id(3)],
      [id(2), "open", null],
      [id(3), "open", null],
    ]);
  });

  test("a run record of its lint over its scope clears it once, with each side indexed", () => {
    const run = event(2, {
      op: "lint",
      item_id: null,
      reason: "lint run over team:platform: contradiction",
      policy_id: "engram/lint/run",
    });
    const found = findingsOf([conflict(1, 2, 1), run, event(3, { item_id: id(1) })]);
    expect(found.map((f) => [f.state, f.closed_by?.event_id])).toEqual([["cleared", id(2)]]);
  });

  test("the open list keeps its shape: the other side is in the evidence, not a field", async () => {
    const env = fresh(testPolicy());
    for (const n of [1, 2]) await env.plane.write(omar, item(n), AT);
    const { seq: _seq, ...lintEvent } = conflict(0, 2, 1);
    appendEvent(env.db, { ...lintEvent, id: id(77), ts: AT });
    const [shown] = listFindings(env.deps, omar, AT);
    expect(shown).toMatchObject({ id: id(77), lint_id: "contradiction", item_id: id(2) });
    expect(shown?.evidence).toContain(`contradicts ${id(1)}`);
    expect(Object.keys(shown ?? {})).not.toContain("other_item_id");
    expect(Object.keys(shown ?? {})).not.toContain("other_version");
  });
});
