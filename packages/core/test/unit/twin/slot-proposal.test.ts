// Card TW7's pure parts: the cardinality data, a fact's slot, the value
// comparison, the proposal (append, update, abort) and Memobase's line form
// and its parse, ported; and the proposal a waiting candidate stands as.
import { describe, expect, test } from "vitest";
import type { MemoryItem } from "../../../src/schema.ts";
import { FACETS } from "../../../src/twin/facets.ts";
import {
  cardinalityOf,
  FACET_CARDINALITY,
  KEY_CARDINALITY,
  MERGE_SEPARATOR,
  mergeActionLine,
  parseMergeAction,
  proposeFact,
  sameValue,
  slotOf,
  waitingProposal,
} from "../../../src/twin/slots.ts";

const ID = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;

function fact(
  n: number,
  content: MemoryItem["content"],
  over: Partial<MemoryItem> = {},
): MemoryItem {
  return {
    id: ID(n),
    class: "semantic",
    scope: "person:dana",
    owner: "person:dana",
    content,
    provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: "person:dana" },
    confidence: 0.9,
    valid_from: `2026-10-0${n}T00:00:00Z`,
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
    ...over,
  } as MemoryItem;
}
const pref = (value: string | string[]) => ({
  facet: "preferences" as const,
  key: "meetings",
  value,
});
const skill = (value: string) => ({ facet: "expertise" as const, key: "work_skills", value });

describe("the cardinality data", () => {
  test("every facet has a default; a key's own entry overrides it", () => {
    expect(Object.keys(FACET_CARDINALITY).sort()).toEqual([...FACETS].sort());
    for (const [facet, keys] of Object.entries(KEY_CARDINALITY))
      for (const [key, c] of Object.entries(keys ?? {}))
        expect(cardinalityOf(facet as (typeof FACETS)[number], key)).toBe(c);
    expect(cardinalityOf("people", "manager")).toBe("single");
    expect(cardinalityOf("people", "collaborators")).toBe("list");
    expect(cardinalityOf("tone", "phrases")).toBe("list");
    expect(cardinalityOf("tone", "register")).toBe("single");
  });
});

describe("a fact's slot", () => {
  test("is its owner, scope, facet and key; anything else has none", () => {
    expect(slotOf(fact(1, pref("x")))).toEqual({
      person: "person:dana",
      scope: "person:dana",
      facet: "preferences",
      key: "meetings",
      cardinality: "single",
    });
    expect(slotOf(fact(1, "plain text"))).toBeNull();
    expect(slotOf(fact(1, pref("x"), { class: "episodic" }))).toBeNull();
    expect(slotOf(fact(1, { facet: "hobbies", key: "k", value: "v" }))).toBeNull();
  });

  test("values are the same statement only when equal but for whitespace", () => {
    expect(sameValue("async  only ", "async only")).toBe(true);
    expect(sameValue("Async only", "async only")).toBe(false);
    expect(sameValue(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameValue(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameValue("a", ["a"])).toBe(false);
  });
});

describe("Memobase's line form, ported", () => {
  test("APPEND and ABORT repeat the action; UPDATE carries the value on one line", () => {
    expect(mergeActionLine("append", "x")).toBe("- APPEND::APPEND");
    expect(mergeActionLine("abort", "x")).toBe("- ABORT::ABORT");
    expect(mergeActionLine("update", "no meetings\nbefore ten")).toBe(
      "- UPDATE::no meetings before ten",
    );
    expect(mergeActionLine("update", ["a", "b"])).toBe("- UPDATE::a; b");
    expect(MERGE_SEPARATOR).toBe("::");
  });

  test("the parse takes the first line starting with a dash, split in two on the separator", () => {
    expect(parseMergeAction("THOUGHT\n---\n- UPDATE::afternoons only")).toEqual({
      action: "update",
      memo: "afternoons only",
    });
    expect(parseMergeAction("- append::APPEND\n- ABORT::ABORT")).toEqual({
      action: "append",
      memo: "APPEND",
    });
    expect(parseMergeAction("no action here")).toBeNull();
    expect(parseMergeAction("- UPDATE::a::b")).toBeNull();
    expect(parseMergeAction("- DELETE::x")).toBeNull();
    expect(parseMergeAction("- UPDATE\tx", "\t")).toEqual({ action: "update", memo: "x" });
  });
});

describe("the proposal", () => {
  const ctx = { person: "person:dana", supersedes: true };

  test("abort when a held fact has the value; append into an empty slot", () => {
    const held = fact(1, pref("mornings"));
    const abort = proposeFact(pref("mornings"), [held], ctx);
    expect(abort.action).toBe("abort");
    expect(abort.same_as?.item_id).toBe(held.id);
    expect(abort.line).toBe("- ABORT::ABORT");
    const append = proposeFact(pref("mornings"), [], ctx);
    expect(append.action).toBe("append");
    expect(append.replaces).toEqual([]);
  });

  test("a single-valued slot is replaced whole, in start order, whatever is named", () => {
    const a = fact(2, pref("a"));
    const b = fact(1, pref("b"), { valid_to: "2026-10-05T00:00:00Z" });
    const p = proposeFact(pref("c"), [a, b], { ...ctx, replaces: [a] });
    expect(p.action).toBe("update");
    expect(p.replaces.map((r) => [r.item_id, r.value, r.kind])).toEqual([
      [b.id, "b", "user"],
      [a.id, "a", "user"],
    ]);
    expect(p.reason).toContain("supersedes");
  });

  test("a list-valued slot appends, and updates only what is named", () => {
    const ts = fact(1, skill("TypeScript"));
    const rust = fact(2, skill("Rust"));
    expect(proposeFact(skill("Go"), [ts, rust], ctx).action).toBe("append");
    const p = proposeFact(skill("Go"), [ts, rust], { ...ctx, replaces: [ts] });
    expect(p.action).toBe("update");
    expect(p.replaces.map((r) => r.item_id)).toEqual([ts.id]);
  });

  test("from anyone but the person, an update waits for the person", () => {
    const p = proposeFact(pref("c"), [fact(1, pref("a"))], { ...ctx, supersedes: false });
    expect(p.action).toBe("update");
    expect(p.reason).toContain("waits for person:dana");
  });

  test("identical content is abort only against what holds at the new fact's start", () => {
    const later = fact(5, pref("x"));
    expect(proposeFact(pref("x"), [later], { ...ctx, held: [] }).action).toBe("update");
  });
});

describe("a waiting candidate's proposal", () => {
  test("against the slot's returned facts: the lineage names what it replaces in a list", () => {
    const ts = fact(1, skill("TypeScript"));
    const rust = fact(2, skill("Rust"));
    const named = fact(3, skill("Go"), { status: "candidate", lineage: [ts.id] });
    expect(waitingProposal(named, [ts, rust])?.replaces.map((r) => r.item_id)).toEqual([ts.id]);
    const plain = fact(4, skill("Go"), { status: "candidate" });
    expect(waitingProposal(plain, [ts, rust])?.action).toBe("append");
  });

  test("a single-valued slot's candidate would replace every returned fact of its slot only", () => {
    const mine = fact(1, pref("a"));
    const other = fact(2, pref("b"), { scope: "role:lead" });
    const p = waitingProposal(fact(3, pref("c"), { status: "candidate" }), [mine, other]);
    expect(p?.action).toBe("update");
    expect(p?.replaces.map((r) => r.item_id)).toEqual([mine.id]);
    expect(p?.reason).toContain("waits for person:dana");
    expect(waitingProposal(fact(4, "text", { status: "candidate" }), [mine])).toBeNull();
  });
});
