// The citation check in work that grows with the reply (card GV66): the claim
// of a review is found where the pattern it replaces found it, that pattern
// kept here word for word as the oracle; a bracket splits as it did; and the
// evidence's words are folded once for a whole reply, and again when an
// item's content is another.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
  type CitationEvidence,
  checkCitations,
  checkReply,
  citationIds,
  claimsReview,
} from "../../../src/twin/citations.ts";

const REVIEW_CLAIM =
  /\b(?:reviewed|approved)\s+(?:it|this|this answer|the answer)\b[^.!?\n]*?\b(?:before|prior to)\b|\b(?:has|have|had)\s+(?:reviewed|approved)\s+(?:it|this)\b/i;

const word = fc.constantFrom(
  ...["reviewed", "Approved", "reviewed it", "approved this", "it", "this", "answer", "the answer"],
  ...["this answer", "before", "BEFORE", "prior to", "prior", "to", "has", "had", "have", "x", ""],
  ...["\u017f", "\u212a", "_", "-"],
);
/** What stands between two words: most often a space, or the two would rarely read as prose. */
const between = fc.constantFrom(
  ...[" ", " ", " ", " ", " ", "  ", "\n", "\t", "\u00a0", "\u2028", ".", "! ", "?", ",", ""],
);
const words = fc
  .array(fc.tuple(word, between), { maxLength: 9 })
  .map((p) => p.map(([w, gap]) => w + gap).join(""));

describe("the claim of a review", () => {
  test("is found where the pattern found it", () => {
    let claimed = 0;
    fc.assert(
      fc.property(words, (s) => {
        const before = REVIEW_CLAIM.test(s);
        if (before) claimed++;
        expect(claimsReview(s)).toBe(before);
      }),
      { seed: 66, numRuns: 60_000 },
    );
    // The texts hold claims, or the two would agree on nothing.
    expect(claimed).toBeGreaterThan(1000);
  });

  test.each([
    ["approved it ", false],
    ["approved it\nbefore", false],
    ["approved\nit before", true],
    ["Dana approved this answer, and the rest, before it went", true],
    ["reviewed it. Before", false],
    ["beforehand she approved it", false],
  ])("%j", (s, is) => {
    expect(claimsReview(s)).toBe(is);
    expect(REVIEW_CLAIM.test(s)).toBe(is);
  });
});

const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
/** Evidence whose first item counts how often its content is read. */
function evidence(content: string) {
  const reads = { n: 0, content };
  const item = {
    item_id: ID(1),
    fact: null,
    get content() {
      reads.n++;
      return reads.content;
    },
  };
  return { reads, evidence: { outcome: "evidence", items: [item] } as CitationEvidence };
}

describe("a reply of many citations", () => {
  test("a quoted phrase is found in an item's words as before, each phrase and each item read once", () => {
    const e = evidence("The  Freeze starts on 20 December");
    const answer = Array.from({ length: 400 }, (_, i) => `It starts ["freeze starts"] ${i}.`);
    const check = checkCitations(e.evidence, answer.join(" "));
    expect(check.outcome).toBe("answer");
    expect(check.recovered).toHaveLength(400);
    expect(check.recovered[0]).toEqual({
      written: '"freeze starts"',
      item_id: ID(1),
      how: "title",
    });
    const many = e.reads.n;
    checkCitations(e.evidence, answer.slice(0, 100).join(" "));
    // Four times the citations, four times the glances at whether the content is the same one.
    expect(many).toBeLessThanOrEqual(4.2 * (e.reads.n - many) + 8);
  });

  test("an item whose content is another is read again", () => {
    const e = evidence("The freeze starts on 20 December");
    expect(checkCitations(e.evidence, 'So it is ["freeze starts"].').outcome).toBe("answer");
    e.reads.content = "Staging is rebuilt on Mondays";
    expect(checkCitations(e.evidence, 'So it is ["freeze starts"].').outcome).toBe("refusal");
    expect(checkCitations(e.evidence, 'So it is ["rebuilt on"].').outcome).toBe("answer");
  });

  test("a whole reply's gaps and notes read it once too", () => {
    const e = evidence("The freeze starts on 20 December");
    const note = '["freeze starts"]';
    const check = checkReply(e.evidence, {
      answer: `It starts ${note}.`,
      gaps: [note, `When ${note}`],
      conflicts: [{ item_ids: [ID(1)], note }],
    });
    expect(check.gaps).toEqual([`[${ID(1)}]`, `When [${ID(1)}]`]);
    expect(check.conflicts).toEqual([{ item_ids: [ID(1)], note: `[${ID(1)}]` }]);
  });

  test("the ids of a text, each once, in the order written", () => {
    const ids = Array.from({ length: 3000 }, (_, i) => ID(i % 2000));
    expect(citationIds(ids.map((id) => `[${id}]`).join(" "))).toEqual(ids.slice(0, 2000));
    expect(citationIds(`[${ID(1)} ,  ${ID(2)};${ID(3)}]`)).toEqual([ID(1), ID(2), ID(3)]);
  });
});

test("a bracket splits at its commas and semicolons as the pattern split it", () => {
  const inner = fc
    .array(fc.constantFrom(..."ab,; \t\u00a0", ", ", " ;"), { maxLength: 12 })
    .map((p) => p.join(""));
  const parts = (all: string[]) => all.map((p) => p.trim()).filter((p) => p !== "");
  fc.assert(
    fc.property(inner, (s) => {
      expect(parts(s.split(/[,;]/))).toEqual(parts(s.split(/\s*[,;]\s*/)));
    }),
    { seed: 66, numRuns: 20_000 },
  );
});
