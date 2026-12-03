// Card E8.7's review fix pass (review-e8-7, findings E8.7-1 to E8.7-5): the
// resolve answer withholds what the read filter withholds; a later run of a
// lint over a scope clears what it no longer reports; a resolve built before
// a queued write lands is refused in its slot; a resolve keeps the item's
// provenance actor and the less trusted kind; and the branches the mutation
// sweep found untested. Real Plane over the fake adapter.
import { describe, expect, test } from "vitest";
import { strictContentHash } from "../../../src/content-hash.ts";
import { itemById } from "../../../src/items.ts";
import {
  FINDING_STALE_ID,
  findingsOf,
  listFindings,
  resolveFinding,
} from "../../../src/plane/findings.ts";
import { LINT_RUN_ID } from "../../../src/plane/lint.ts";
import { type Actor, createPlane } from "../../../src/plane.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../../../src/schema.ts";
import { reply, scriptedLintModel } from "../../fakes/lint-model.ts";
import { AT, fresh, id, item, testPolicy } from "./helpers.ts";

const user = (name: string, memberships: string[]): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...memberships],
  source: "user",
});
const omar = user("omar", ["team:platform"]);
const ada = user("ada", ["team:platform"]);
const bob = user("bob", ["team:platform"]);
const omarAgent: Actor = { ...omar, source: "model" };

const later = (seconds: number) =>
  new Date(Date.parse(AT) + seconds * 1000).toISOString().replace(".000Z", "Z");
const LIVE = "2027-06-01T00:00:00Z";

/** Every scope takes episodic items; four lints on. */
function linting(): Policy {
  const base = testPolicy();
  return {
    ...base,
    write: base.write.map((r) => ({ ...r, forbidden_classes: [] })),
    lints: {
      enabled: ["expired-validity", "duplicate", "missing-provenance", "scope-class-mismatch"],
      thresholds: {},
    },
  };
}

function workspace(policy = linting()) {
  const t = fresh(policy);
  const on = { ...t.deps, policy };
  const write = async (as: Actor, n: number, over: Partial<MemoryItem>, at = later(n)) => {
    const w = await t.plane.write(as, item(n, { owner: as.id, ...over }), at);
    expect(w.event.decision, w.event.reason).toBe("allow");
    return w;
  };
  const lint = async (as: Actor, at: string, scope: string, recordRun = true) =>
    (await t.plane.lint(as, at, scope, { recordRun })).findings;
  return { ...t, on, write, lint };
}

describe("E8.7-1: the answer applies the read filter's item rule", () => {
  test("an item past its ttl: listed by id, and a resolve's answer carries none of its content", async () => {
    const w = workspace();
    await w.write(
      omar,
      1,
      { content: "SECRET retained text", valid_from: later(0), ttl: 50 },
      later(1),
    );
    const [finding] = await w.lint(ada, later(60), "team:platform");
    expect(finding).toMatchObject({ lint_id: "expired-validity", item_id: id(1) });
    expect(listFindings(w.on, ada, later(61))[0]?.item).toBeNull();
    for (const action of [
      { kind: "add-provenance" as const, ref: "doc/x" },
      { kind: "retire" as const },
    ]) {
      const v = workspace();
      await v.write(
        omar,
        1,
        { content: "SECRET retained text", valid_from: later(0), ttl: 50 },
        later(1),
      );
      const [f] = await v.lint(ada, later(60), "team:platform");
      const done = await resolveFinding(v.on, ada, f?.id as string, action, later(61));
      expect(done.event.decision).toBe("allow");
      expect(done.item).toBeNull();
      expect(done.event.item).toBeUndefined();
      expect(JSON.stringify(done)).not.toContain("SECRET");
    }
  });

  test("the listed item and the answer's item narrow grants and lineage as every answer does", async () => {
    const w = workspace();
    await w.write(bob, 1, { scope: "person:bob", content: "bob's own note" });
    const grants = [
      { to: "person:ada", class: "semantic" as const, mode: "read" as const, expires: LIVE },
      { to: "person:carl", class: "semantic" as const, mode: "read" as const, expires: LIVE },
    ];
    await w.write(omar, 2, { content: "same text" });
    await w.write(omar, 3, { content: "same text", grants, lineage: [id(1)] });
    const [dup] = await w.lint(omar, later(10), "team:platform");
    expect(dup?.item_id).toBe(id(3));
    // ada, a member and a grantee, is shown only the grant naming her.
    expect(listFindings(w.on, ada, later(11))[0]?.item?.grants.map((g) => g.to)).toEqual([
      "person:ada",
    ]);
    // omar, the owner, may not read bob's person scope: the lineage id is dropped from his answer.
    const done = await resolveFinding(
      w.on,
      omar,
      dup?.id as string,
      { kind: "add-provenance", ref: "doc/y" },
      later(12),
    );
    expect(done.event.decision).toBe("allow");
    expect(itemById(w.db, id(3))?.lineage).toEqual([id(1)]);
    expect(done.item?.lineage).toEqual([]);
    expect(done.event.item?.lineage).toEqual([]);
    expect(done.item?.grants).toHaveLength(2);
  });
});

describe("E8.7-2: a later run of a lint over a scope clears what it no longer reports", () => {
  test("a duplicate whose original was retired is cleared by the next clean run", async () => {
    const w = workspace();
    await w.write(omar, 1, { content: "same text" });
    await w.write(omar, 2, { content: "same text" });
    const [dup] = await w.lint(ada, later(10), "team:platform");
    expect(dup?.item_id).toBe(id(2));
    const original = itemById(w.db, id(1)) as MemoryItem;
    await w.plane.write(omar, { ...original, version: 2, status: "retired" }, later(11));
    // Before the run the finding is still open: nothing about item 2 changed.
    expect(listFindings(w.on, ada, later(12)).map((f) => f.item_id)).toEqual([id(2)]);
    expect(await w.lint(ada, later(13), "team:platform")).toEqual([]);
    expect(listFindings(w.on, ada, later(14))).toEqual([]);
    const [state] = findingsOf(w.plane.events()).filter((f) => f.id === dup?.id);
    expect(state).toMatchObject({ state: "cleared", closed_by: { policy_id: LINT_RUN_ID } });
  });

  test("a class mismatch the relaxed policy no longer finds is cleared", async () => {
    const before = linting();
    const w = workspace(before);
    await w.write(omar, 1, { class: "episodic", content: "an episode" });
    const strict: Policy = {
      ...before,
      write: before.write.map((r) =>
        r.scope === "team" ? { ...r, forbidden_classes: ["episodic" as const] } : r,
      ),
    };
    const tight = createPlane({ ...w.deps, policy: strict });
    await tight.lint(ada, later(10), "team:platform", { recordRun: true });
    expect(listFindings({ ...w.deps, policy: strict }, ada, later(11))).toHaveLength(1);
    await w.lint(ada, later(12), "team:platform");
    expect(listFindings(w.on, ada, later(13))).toEqual([]);
  });

  test("a run that reports it again keeps one open finding, the run's own", async () => {
    const w = workspace();
    await w.write(omar, 1, { content: "same text" });
    await w.write(omar, 2, { content: "same text" });
    const [first] = await w.lint(ada, later(10), "team:platform");
    const [again] = await w.lint(ada, later(11), "team:platform");
    expect(listFindings(w.on, ada, later(12)).map((f) => f.id)).toEqual([again?.id]);
    expect(again?.id).not.toBe(first?.id);
  });

  test("the record precedes the run's findings, names the scope and the lints, and only on request", async () => {
    const w = workspace();
    await w.write(omar, 1, { content: "same text" });
    await w.write(omar, 2, { content: "same text" });
    const report = await w.plane.lint(ada, later(10), "team:platform", { recordRun: true });
    expect(report.events.map((e) => [e.op, e.item_id, e.policy_id])).toEqual([
      ["lint", id(2), "test/lint/duplicate"],
    ]);
    expect(report.run).toMatchObject({ op: "lint", item_id: null, policy_id: LINT_RUN_ID });
    expect(report.run?.seq).toBe((report.events[0]?.seq ?? 0) - 1);
    expect(report.run?.reason).toBe(
      "lint run over team:platform: expired-validity, duplicate, missing-provenance, scope-class-mismatch",
    );
    expect(report.findings).toHaveLength(1);
    const plain = await w.plane.lint(ada, later(11), "team:platform");
    expect(plain.events.map((e) => e.policy_id)).toEqual(["test/lint/duplicate"]);
    expect(plain.run).toBeUndefined();
    await expect(
      w.plane.lint(ada, later(12), "team:platform", { recordRun: "yes" as never }),
    ).rejects.toThrow(/invalid recordRun/);
  });

  test("a run over another scope, or of other lints, clears nothing (projection)", () => {
    const ev = (seq: number, over: Partial<MemoryEvent>): MemoryEvent => ({
      id: id(seq),
      seq,
      ts: later(seq),
      op: "lint",
      item_id: id(1),
      actor: "person:ada",
      scope_from: null,
      scope_to: "team:platform",
      decision: "allow",
      reason: "duplicate (warn): x; evidence: y",
      policy_id: "test/lint/duplicate",
      schema_version: 1,
      ...over,
    });
    const run = (seq: number, scope: string, ids: string) =>
      ev(seq, {
        item_id: null,
        scope_to: scope,
        policy_id: LINT_RUN_ID,
        reason: `lint run over ${scope}: ${ids}`,
      });
    const states = findingsOf([
      ev(1, {}),
      run(2, "team:other", "duplicate"),
      run(3, "team:platform", "orphan, missing-provenance"),
      run(4, "team:platform", "none"),
    ]).map((f) => f.state);
    expect(states).toEqual(["open"]);
    expect(findingsOf([ev(1, {}), run(2, "team:platform", "orphan, duplicate")])[0]?.state).toBe(
      "cleared",
    );
  });
});

describe("E8.7-3: a resolve is decided in its own write-queue slot", () => {
  test("a write queued before it lands first; the resolve is one stale deny and the write stands", async () => {
    const w = workspace();
    await w.write(omar, 1, { content: "same text" });
    await w.write(omar, 2, { content: "same text" });
    const [dup] = await w.lint(ada, later(10), "team:platform");
    const held = itemById(w.db, id(2)) as MemoryItem;
    const edit = w.plane.write(
      omar,
      { ...held, version: 2, content: "omar's corrected text" } as MemoryItem,
      later(20),
    );
    const resolve = resolveFinding(
      w.on,
      ada,
      dup?.id as string,
      { kind: "add-provenance", ref: "doc/x" },
      later(20),
    );
    expect((await edit).event.decision).toBe("allow");
    const done = await resolve;
    expect(done.event).toMatchObject({
      op: "write",
      decision: "deny",
      policy_id: FINDING_STALE_ID,
      actor: "person:ada",
      item_id: id(2),
    });
    expect(done.event.reason).toContain(`finding ${dup?.id} was closed (answered)`);
    expect(itemById(w.db, id(2))).toMatchObject({
      version: 2,
      content: "omar's corrected text",
      provenance: { actor: "person:omar" },
    });
  });
});

describe("E8.7-4: a resolve records the less trusted kind and keeps the provenance actor", () => {
  async function agentItem() {
    const w = workspace();
    await w.write(omarAgent, 1, { scope: "person:omar", content: "an agent's note" });
    const [missing] = await w.lint(omar, later(10), "person:omar");
    expect(missing?.lint_id).toBe("missing-provenance");
    return { w, findingId: missing?.id as string };
  }

  test("add provenance on a model item keeps it model: with no model named, the lint finds it again", async () => {
    const { w, findingId } = await agentItem();
    const done = await resolveFinding(
      w.on,
      omar,
      findingId,
      { kind: "add-provenance", ref: "doc/notes" },
      later(20),
    );
    expect(done.event.decision).toBe("allow");
    expect(itemById(w.db, id(1))?.provenance).toMatchObject({
      kind: "model",
      actor: "person:omar",
      ref: "doc/notes",
    });
    expect((await w.lint(omar, later(21), "person:omar")).map((f) => f.lint_id)).toEqual([
      "missing-provenance",
    ]);
  });

  test("naming the model answers the lint, the item still model-kind", async () => {
    const { w, findingId } = await agentItem();
    await resolveFinding(
      w.on,
      omar,
      findingId,
      { kind: "add-provenance", ref: "doc/notes", model: "openai/gpt-6.1-terra" },
      later(20),
    );
    expect(itemById(w.db, id(1))?.provenance).toMatchObject({
      kind: "model",
      model: "openai/gpt-6.1-terra",
    });
    expect(await w.lint(omar, later(21), "person:omar")).toEqual([]);
  });

  test("a move of model content out of the person scope meets source isolation; the finding stays", async () => {
    const { w, findingId } = await agentItem();
    const done = await resolveFinding(
      w.on,
      omar,
      findingId,
      { kind: "edit-scope", scope: "team:platform" },
      later(20),
    );
    expect(done.event).toMatchObject({
      decision: "deny",
      policy_id: "engram/write/source-isolation",
    });
    expect(itemById(w.db, id(1))?.scope).toBe("person:omar");
    expect(listFindings(w.on, omar, later(21)).map((f) => f.id)).toEqual([findingId]);
  });

  test("a non-owner's resolve keeps the item's provenance actor", async () => {
    const w = workspace();
    await w.write(omar, 1, { content: "same text" });
    await w.write(omar, 2, { content: "same text" });
    const [dup] = await w.lint(ada, later(10), "team:platform");
    await resolveFinding(w.on, ada, dup?.id as string, { kind: "retire" }, later(20));
    expect(itemById(w.db, id(2))).toMatchObject({
      status: "retired",
      provenance: { kind: "user", actor: "person:omar" },
    });
    const retired = w.plane.events().at(-1);
    expect(retired).toMatchObject({ actor: "person:ada", decision: "allow" });
  });
});

describe("E8.7-5: the branches the mutation sweep found untested", () => {
  async function agentItem() {
    const w = workspace();
    await w.write(omarAgent, 1, { scope: "person:omar", content: "an agent's note" });
    await w.write(bob, 2, { scope: "person:bob", content: "bob's private note" });
    await w.write(omar, 3, { content: "expired", valid_from: later(0), ttl: 5 }, later(1));
    const [missing] = await w.lint(omar, later(10), "person:omar");
    return { w, findingId: missing?.id as string };
  }
  const ZERO = `sha256:${"0".repeat(64)}`;

  test("a ref naming an item the actor may not read keeps the hash: another's person scope, or past its ttl", async () => {
    for (const ref of [`item:${id(2)}`, id(3)]) {
      const { w, findingId } = await agentItem();
      const done = await resolveFinding(
        w.on,
        omar,
        findingId,
        { kind: "add-provenance", ref },
        later(20),
      );
      expect(done.event.decision).toBe("allow");
      expect(itemById(w.db, id(1))?.provenance).toMatchObject({ ref, hash: ZERO });
      expect(JSON.stringify(done)).not.toContain(strictContentHash("bob's private note"));
    }
  });

  test("a session entry id is recorded, and the version is stored under the adapter's own ref", async () => {
    const { w, findingId } = await agentItem();
    const before = itemById(w.db, id(1)) as MemoryItem;
    await resolveFinding(
      w.on,
      omar,
      findingId,
      { kind: "add-provenance", ref: "doc/notes", session_entry_id: "entry-7" },
      later(20),
    );
    const after = itemById(w.db, id(1)) as MemoryItem;
    expect(after.provenance.session_entry_id).toBe("entry-7");
    expect(after.version).toBe(before.version + 1);
    expect(after.store_ref).not.toBeNull();
    expect(w.adapter.writes).toBe(4);
  });
});

describe("verification of the fix pass (verify-e8-7, V-1 to V-3)", () => {
  test("V-1: a stale deny raced by the owner's move is recorded under the finding's scope, not the destination", async () => {
    const w = workspace();
    await w.write(omar, 1, { content: "same text" });
    await w.write(omar, 2, { content: "same text" });
    const [dup] = await w.lint(ada, later(10), "team:platform");
    const held = itemById(w.db, id(2)) as MemoryItem;
    const move = w.plane.write(
      omar,
      { ...held, version: 2, scope: "person:omar" } as MemoryItem,
      later(20),
    );
    const resolve = resolveFinding(w.on, ada, dup?.id as string, { kind: "retire" }, later(20));
    expect((await move).event.decision).toBe("allow");
    const done = await resolve;
    expect(done.event).toMatchObject({
      decision: "deny",
      policy_id: FINDING_STALE_ID,
      scope_to: "team:platform",
    });
    expect(JSON.stringify(done)).not.toContain("person:omar");
  });

  test("V-2: a run record names no model lint when no lint model ran", async () => {
    const policy: Policy = {
      ...linting(),
      lints: { enabled: ["duplicate", "contradiction", "unsupported-claim"], thresholds: {} },
    };
    const w = workspace(policy);
    const report = await w.plane.lint(ada, later(10), "team:platform", { recordRun: true });
    expect(report.run?.reason).toBe("lint run over team:platform: duplicate");
  });

  test("V-2: add provenance is judged at the less trusted kind: a model item where the policy no longer takes model is refused", async () => {
    const w = workspace();
    await w.write(omarAgent, 1, { scope: "person:omar", content: "an agent's note" });
    const [missing] = await w.lint(omar, later(10), "person:omar");
    const strict: Policy = {
      ...linting(),
      write: linting().write.map((r) =>
        r.scope === "person"
          ? { ...r, allowed_sources: ["user" as const, "document" as const] }
          : r,
      ),
    };
    const done = await resolveFinding(
      { ...w.deps, policy: strict },
      omar,
      missing?.id as string,
      { kind: "add-provenance", ref: "doc/notes", model: "openai/gpt-6.1-terra" },
      later(20),
    );
    expect(done.event).toMatchObject({ decision: "deny", policy_id: "test/write/person" });
    expect(itemById(w.db, id(1))?.version).toBe(1);
  });

  test("V-2: a user's retire of an agent's item records it model-kind, never more trusted", async () => {
    const w = workspace();
    await w.write(omarAgent, 1, { scope: "person:omar", content: "an agent's note" });
    const [missing] = await w.lint(omar, later(10), "person:omar");
    const done = await resolveFinding(
      w.on,
      omar,
      missing?.id as string,
      { kind: "retire" },
      later(20),
    );
    expect(done.event.decision).toBe("allow");
    expect(itemById(w.db, id(1))).toMatchObject({
      status: "retired",
      provenance: { kind: "model", actor: "person:omar" },
    });
  });

  test("V-3: a model lint whose reply judged nothing leaves its earlier finding open; a judged pass clears it", async () => {
    const policy: Policy = {
      ...linting(),
      lints: { enabled: ["contradiction"], thresholds: {} },
    };
    let answer = reply("contradiction", "different days");
    const model = scriptedLintModel(() => answer);
    const base = workspace(policy);
    const plane = createPlane({
      ...base.deps,
      lintModel: { call: model.call, model: "scripted/lint", seed: 1 },
    });
    await base.write(omar, 1, { content: "The release freeze starts on Friday." });
    await base.write(omar, 2, { content: "The release freeze starts on Monday." });
    const lint = (at: string) => plane.lint(ada, at, "team:platform", { recordRun: true });
    const first = await lint(later(10));
    expect(first.findings.map((f) => f.lint_id)).toEqual(["contradiction"]);
    answer = "not json";
    const refused = await lint(later(11));
    expect(refused.findings).toEqual([]);
    expect(refused.run?.reason).toBe("lint run over team:platform: none");
    expect(listFindings(base.on, ada, later(12)).map((f) => f.id)).toEqual([first.findings[0]?.id]);
    answer = reply("consistent");
    const passed = await lint(later(13));
    expect(passed.run?.reason).toBe("lint run over team:platform: contradiction");
    expect(listFindings(base.on, ada, later(14))).toEqual([]);
  });
});
