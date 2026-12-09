// Card TW42: person content held out of distilled procedures. The check is
// pure and model-free: the share of each other item's word trigrams, in the
// strict content form, that the candidate procedure also holds. Under
// `procedures.person_content` a procedural candidate of a person scope whose
// content holds an item of that scope at or above the threshold is refused at
// admission under its own rule; the reason names the threshold and the
// count, never the content. Absent, nothing changes.
import { describe, expect, test } from "vitest";
import {
  comparedWith,
  containment,
  fold,
  leafWords,
  overlapWords,
  PERSON_CONTENT_ID,
  personContentProblem,
  SHINGLE,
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
  test("words are each leaf's folded words, string leaves of structured content in key order", () => {
    expect(overlapWords("  Look  the\norder up. ")).toEqual(["look", "the", "order", "up"]);
    expect(leafWords({ facet: "tone", key: "greeting", value: "Hi  there all" })).toEqual([
      ["tone"],
      ["greeting"],
      ["hi", "there", "all"],
    ]);
    expect(SHINGLE).toBe(3);
  });

  test("folding: width, look-alike letters, case, accents and invisible characters (card TW42's review fix pass)", () => {
    expect(fold("Ｄａｎａ")).toBe("dana");
    // Cyrillic а, е, о, р and с, and Greek ο and ρ, read as the Latin letters they imitate.
    expect(fold("D\u0430n\u0430 R\u0435y\u0435s \u0440\u043e\u0441k \u03bf\u03c1")).toBe(
      "dana reyes pock op",
    );
    expect(fold("RÉFUNDS")).toBe("refunds");
    expect(fold("re\u200bfu\u00adnds\u2060")).toBe("refunds");
    // Punctuation and symbols read as a break (split) or as nothing (joined).
    expect(overlapWords("Dana-Reyes, re-funds $500", "split")).toEqual([
      "dana",
      "reyes",
      "re",
      "funds",
      "500",
    ]);
    expect(overlapWords("Dana-Reyes, re-funds $500", "joined")).toEqual([
      "danareyes",
      "refunds",
      "500",
    ]);
  });

  test("an item wholly inside the body is contained at 1, one sharing nothing at 0", () => {
    expect(containment(NOTE, skill().content)).toBe(1);
    expect(containment("Prefers short replies in the morning", skill().content)).toBe(0);
  });

  test("a partial overlap is the share of the item's trigrams the body holds", () => {
    // Six words, four trigrams; the body holds two of them.
    expect(containment("Look the order up today please", skill().content)).toBe(0.5);
  });

  // The reviewer's laundering table (card TW42's review): each way of carrying
  // the note into the body that the strict form let through is held now.
  const launder = (to: string) =>
    containment(NOTE, skill(`Look the order up first. ${to} and then change it.`).content);
  const words = NOTE.split(" ");
  test.each([
    ["verbatim", NOTE],
    ["lower-cased", NOTE.toLowerCase()],
    ["upper-cased", NOTE.toUpperCase()],
    ["commas between the words", words.join(", ")],
    ["hyphens between the words", words.join("-")],
    [
      "hyphens inside the words",
      words.map((w) => (w.length > 3 ? `${w.slice(0, 2)}-${w.slice(2)}` : w)).join(" "),
    ],
    [
      "a zero-width space inside each word",
      words.map((w) => `${w.slice(0, 1)}\u200b${w.slice(1)}`).join(" "),
    ],
    [
      "Cyrillic look-alikes",
      NOTE.replaceAll("a", "\u0430").replaceAll("e", "\u0435").replaceAll("o", "\u043e"),
    ],
    [
      "fullwidth letters",
      NOTE.replace(/[!-~]/g, (c) => String.fromCodePoint((c.codePointAt(0) ?? 0) + 0xfee0)),
    ],
    ["accents added", NOTE.replaceAll("a", "\u00e1").replaceAll("e", "\u00e9")],
  ])("laundered by %s, the note is held whole", (_how, text) => {
    expect(launder(text)).toBe(1);
  });

  test("what folding does not reach: a reordering, a paraphrase, a half", () => {
    expect(launder(words.slice(6).concat(words.slice(0, 6)).join(" "))).toBeCloseTo(8 / 10, 5);
    expect(launder([...words].reverse().join(" "))).toBe(0);
    expect(
      launder("Refunds above five hundred need my boss's sign off at the end of the week"),
    ).toBe(0);
    expect(launder(words.slice(0, 7).join(" "))).toBeCloseTo(5 / 10, 5);
  });

  test("a twin fact's labels do not dilute its value: trigrams are taken within a leaf", () => {
    const fact = { facet: "preferences", key: "refunds", value: words.slice(2, 8).join(" ") };
    expect(containment(fact, skill().content)).toBe(1);
    // A fact whose value is shorter than a trigram is shingled across its leaves.
    expect(
      containment(
        { facet: "people", key: "manager", value: "Dana Reyes" },
        skill(`ask the manager Dana Reyes first`).content,
      ),
    ).toBe(0.5);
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
      "not admitted: the procedure holds 1 of the 2 other items of person:omar it was compared with at or above the threshold 0.8 (procedures.person_content: the share of an item's word trigrams, read with case, width, look-alike letters, accents, invisible characters and punctuation folded, that the procedure also holds); it stays a candidate, unchanged",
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

  // Card TW42's review: a colleague's question (card TW16) is an external
  // candidate in the person scope, the colleague its provenance actor; the
  // person never said it, so it does not block their procedure.
  test("external content someone else put in the person scope is not compared; the person's own is", () => {
    const asked = (actor: string) =>
      note(6, NOTE, {
        status: "candidate",
        class: "episodic",
        provenance: { ...item(6).provenance, kind: "external", ref: "engram-ask", actor },
      });
    expect(comparedWith(skill(), asked("person:sam"))).toBe(false);
    expect(personContentProblem(on(0.5), skill(), [asked("person:sam")])).toBeNull();
    expect(comparedWith(skill(), asked("person:omar"))).toBe(true);
    expect(personContentProblem(on(0.5), skill(), [asked("person:omar")])?.policy_id).toBe(
      PERSON_CONTENT_ID,
    );
    // A model's note in the person scope (the person's own agent) is compared.
    const model = note(7, NOTE, {
      provenance: { ...item(7).provenance, kind: "model", actor: "person:omar" },
    });
    expect(comparedWith(skill(), model)).toBe(true);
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
