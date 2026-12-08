// Card TW42: person content held out of distilled procedures. The check is
// pure and model-free: the share of each other item's word trigrams, in the
// strict content form, that the candidate procedure also holds. Under
// `procedures.person_content` a procedural candidate of a person scope whose
// content holds an item of that scope at or above the threshold is refused at
// admission under its own rule; the reason names the threshold and the
// count, never the content. Absent, nothing changes.
import { describe, expect, test } from "vitest";
import {
  containment,
  PERSON_CONTENT_ID,
  personContentProblem,
  SHINGLE,
  strictTokens,
} from "../../../src/distill/person-content.ts";
import { evaluatePromotion, PROMOTE_NO_EVIDENCE_ID } from "../../../src/policy/promotion.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { AT, id, item, testPolicy } from "../plane/helpers.ts";

const BASE: Policy = testPolicy({
  write: testPolicy().write.map((r) =>
    r.scope === "person" ? { ...r, confidence_floor: 0, forbidden_classes: [] } : r,
  ),
});
const on = (threshold: number): Policy => ({
  ...BASE,
  procedures: { person_content: { threshold } },
});

const NOTE = "My manager Dana Reyes approves refunds over 500 dollars on Fridays only";
const BODY = `Look the order up first. ${NOTE} and then change it.`;

const skill = (body = BODY): MemoryItem =>
  ({
    ...item(1, { kind: "model" }),
    class: "procedural",
    scope: "person:omar",
    status: "candidate",
    content: { body, tools: ["get_order"] },
    provenance: { ...item(1).provenance, kind: "model", ref: "distill:awm:s1,s2" },
  }) as MemoryItem;

const note = (n: number, content: MemoryItem["content"], over: Partial<MemoryItem> = {}) =>
  ({ ...item(n), scope: "person:omar", content, ...over }) as MemoryItem;

describe("the overlap measure", () => {
  test("tokens are the strict form's whitespace-split words, string leaves of structured content included", () => {
    expect(strictTokens("  Look  the\norder up. ")).toEqual(["Look", "the", "order", "up."]);
    expect(strictTokens({ facet: "tone", key: "greeting", value: "Hi  there all" })).toEqual([
      "tone",
      "greeting",
      "Hi",
      "there",
      "all",
    ]);
    expect(SHINGLE).toBe(3);
  });

  test("an item wholly inside the body is contained at 1, one sharing nothing at 0", () => {
    expect(containment(NOTE, skill().content)).toBe(1);
    expect(containment("Prefers short replies in the morning", skill().content)).toBe(0);
  });

  test("a partial overlap is the share of the item's trigrams the body holds", () => {
    // Six words, four trigrams; the body holds two of them.
    expect(containment("Look the order up today please", skill().content)).toBe(0.5);
  });

  test("case is kept, as the strict form keeps it", () => {
    expect(containment(NOTE.toUpperCase(), skill().content)).toBe(0);
  });

  test("an item shorter than a trigram is not compared", () => {
    expect(containment("Dana Reyes", skill().content)).toBeNull();
  });
});

describe("personContentProblem", () => {
  test("refuses at or above the threshold, naming the threshold and the count and no content", () => {
    const items = [note(2, NOTE), note(3, "Prefers short replies in the morning")];
    const p = personContentProblem(on(0.8), skill(), items);
    expect(p?.policy_id).toBe(PERSON_CONTENT_ID);
    expect(p?.reason).toBe(
      "not admitted: the procedure holds 1 of the 2 other items of person:omar it was compared with at or above the threshold 0.8 (procedures.person_content: the share of an item's word trigrams, in the strict content form, that the procedure also holds); it stays a candidate, unchanged",
    );
    for (const word of ["Dana", "refunds", "replies"]) expect(p?.reason).not.toContain(word);
  });

  test("below the threshold it is admitted as today", () => {
    expect(
      personContentProblem(on(0.8), skill(), [note(2, "Look the order up today please")]),
    ).toBeNull();
  });

  test("absent option, a non-procedural item, or a candidate outside a person scope: no check", () => {
    const items = [note(2, NOTE)];
    expect(personContentProblem(BASE, skill(), items)).toBeNull();
    expect(
      personContentProblem(on(0.5), { ...skill(), class: "semantic" } as MemoryItem, items),
    ).toBeNull();
    expect(
      personContentProblem(on(0.5), { ...skill(), scope: "team:platform" } as MemoryItem, [
        note(2, NOTE, { scope: "team:platform" }),
      ]),
    ).toBeNull();
  });

  test("compares only the other non-procedural, unretired items of the candidate's own scope", () => {
    const items = [
      skill(),
      note(2, NOTE, { scope: "person:sam" }),
      note(3, NOTE, { status: "retired" }),
      note(4, { body: NOTE, tools: [] }, { class: "procedural" }),
    ];
    expect(personContentProblem(on(0.5), skill(), items)).toBeNull();
    expect(
      personContentProblem(on(0.5), skill(), [note(5, NOTE, { status: "candidate" })])?.reason,
    ).toContain("holds 1 of the 1 other item of person:omar");
  });
});

describe("in the promotion gate", () => {
  const omar = {
    id: "person:omar",
    level: "person" as const,
    memberships: ["person:omar"],
    source: "user" as const,
  };
  const evidence = (personItems?: readonly MemoryItem[]) => ({
    confirmations: [],
    authors: [],
    review: false,
    validation: { k: 5, n: 5, replay_sha256: `sha256:${"0".repeat(64)}` },
    ...(personItems === undefined ? {} : { personItems }),
  });

  test("a validated candidate holding person content is denied under its own rule", () => {
    const d = evaluatePromotion(
      on(0.8),
      omar,
      skill(),
      { scope: "person:omar", at: AT },
      evidence([note(2, NOTE)]),
      new Map(),
    );
    expect(d).toMatchObject({ decision: "deny", check: "person-content", promoted: null });
    expect(d.policy_id).toBe(PERSON_CONTENT_ID);
    expect(d.reason).toContain("at or above the threshold 0.8");
  });

  test("with the option absent the decision is the same with or without the items", () => {
    const args = [omar, skill(), { scope: "person:omar", at: AT }] as const;
    const without = evaluatePromotion(BASE, ...args, evidence(), new Map());
    const withItems = evaluatePromotion(BASE, ...args, evidence([note(2, NOTE)]), new Map());
    expect(withItems).toEqual(without);
    expect(without.decision).toBe("allow");
  });

  test("an unvalidated candidate is refused for its evidence first, as today", () => {
    const d = evaluatePromotion(
      on(0.8),
      omar,
      skill(),
      { scope: "person:omar", at: AT },
      (({ validation: _, ...rest }) => rest)(evidence([note(2, NOTE)])),
      new Map(),
    );
    expect(d.policy_id).toBe(PROMOTE_NO_EVIDENCE_ID);
  });

  test("ids are what the helpers make", () => {
    expect(skill().id).toBe(id(1));
  });
});
