// Card TW17's review fix pass: the rules the review stated for the citation
// check, test first. Gaps and conflict notes go through the same rule as the
// answer (finding 1); control characters are dropped but for newline and tab
// (finding 3); a citation that looks like an id but is not ASCII is uncited
// and removed (finding 4); an unknown id-shaped word falls back to a fact's
// title (finding 5); and prose that claims the person reviewed it is the
// refusal, cited or not (finding 6).
import { describe, expect, test } from "vitest";
import type { TwinEvidence, TwinEvidenceItem } from "../../../src/plane/twin.ts";
import {
  CITATION_INFERENCE_MARK,
  checkCitations,
  checkReply,
  plainCitationText,
} from "../../../src/twin/citations.ts";

const A = "01990000-0000-7000-8000-00000000a1b2";
const B = "01990000-0000-7000-8000-00000000c3d4";

function item(
  item_id: string,
  rank: number,
  content: TwinEvidenceItem["content"],
  fact: TwinEvidenceItem["fact"] = null,
): TwinEvidenceItem {
  return {
    item_id,
    version: 1,
    scope: "person:dana",
    class: "semantic",
    kind: "user",
    standing: "confirmed",
    fact,
    content,
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00Z",
    valid_to: null,
    rank,
    score: { total: 1, components: {} },
    admitted_by: "grant",
    policy_id: "twin/read/grant",
    grants_used: ["grants[0]:person:sam"],
    grant: { to: "person:sam", class: "semantic", mode: "read" },
  };
}

const EVIDENCE: TwinEvidence = {
  outcome: "evidence",
  person: "person:dana",
  asker: "person:sam",
  read_id: "01990000-0000-7000-8000-000000000900",
  at: "2026-12-09T10:00:00Z",
  valid_at: "2026-12-09T10:00:00Z",
  disclosure: "Evidence from person:dana's twin, read as person:sam.",
  refusal: null,
  items: [
    item(
      A,
      1,
      { facet: "employment", key: "employer", value: "Acme" },
      {
        facet: "employment",
        key: "employer",
      },
    ),
    item(B, 2, "Deploys freeze on 20 December for the year end."),
  ],
};

const CITED = `Dana's twin: deploys freeze on 20 December [${B}].`;

describe("TW17 review, finding 1: gaps and conflict notes under the same rule", () => {
  test("a gap that cites nothing and is not in the question's words is dropped, so it never leaves", () => {
    const r = checkReply(EVIDENCE, {
      answer: CITED,
      gaps: ["Dana's salary review is in March, per her private note"],
    });
    expect(r.outcome).toBe("answer");
    expect(r.gaps).toEqual([]);
    expect(r.dropped).toEqual({ gaps: 1, conflicts: 0 });
  });

  test("a gap in the words of the question is kept; one citing the evidence is kept with its citation exact", () => {
    const r = checkReply(
      EVIDENCE,
      {
        answer: CITED,
        gaps: ["when the freeze ends", `who runs it [${B.toUpperCase()}]`, "what Dana earns"],
      },
      { question: "When does the deploy freeze start and when does the freeze end?" },
    );
    expect(r.gaps).toEqual(["when the freeze ends", `who runs it [${B}]`]);
    expect(r.dropped.gaps).toBe(1);
  });

  test("a conflict whose note cites nothing in the evidence is dropped; one that cites is kept", () => {
    const r = checkReply(EVIDENCE, {
      answer: `${CITED} She works at Acme [${A}].`,
      conflicts: [
        { item_ids: [A, B], note: "Dana told HR she is leaving in January" },
        { item_ids: [A, B], note: `the freeze note [${B}] and the employer [${A}] differ in date` },
      ],
    });
    expect(r.conflicts).toEqual([
      { item_ids: [A, B], note: `the freeze note [${B}] and the employer [${A}] differ in date` },
    ]);
    expect(r.dropped.conflicts).toBe(1);
  });

  test("a conflict naming an item outside the evidence is dropped", () => {
    const r = checkReply(EVIDENCE, {
      answer: CITED,
      conflicts: [{ item_ids: [B, "01990000-0000-7000-8000-00000000ffff"], note: `see [${B}]` }],
    });
    expect(r.conflicts).toEqual([]);
  });
});

describe("TW17 review, finding 3: control characters", () => {
  test("every control character but newline and tab is dropped before anything reads the text", () => {
    const evil = `The freeze starts on 20 December [${B}].\u001b]0;pwned\u0007\u001b[2J\tok\nnext`;
    expect(plainCitationText(evil)).not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f]/);
    expect(plainCitationText(evil)).toContain("\tok\nnext");
    const r = checkCitations(EVIDENCE, evil);
    expect(r.text).not.toContain("\u001b");
    expect(r.text).not.toContain("\u0007");
  });
});

describe("TW17 review, finding 4: lookalike citations", () => {
  test("an id-shaped bracket with a letter from another alphabet is uncited and removed", () => {
    // A Cyrillic a in place of the first 0's neighbour.
    const fake = `0199а000-0000-7000-8000-00000000c3d4`;
    const r = checkCitations(EVIDENCE, `Deploys freeze on 20 December [${fake}]. And [${B}].`);
    expect(r.text).not.toContain(fake);
    expect(r.uncited).toEqual([{ written: fake, why: "unknown" }]);
    expect(r.cited_item_ids).toEqual([B]);
  });
});

describe("TW17 review, finding 5: an unknown id-shaped word falls back to a title", () => {
  test("[employer] is recovered by its fact key, as [role] would be", () => {
    const r = checkCitations(EVIDENCE, "Dana works at Acme [employer].");
    expect(r.outcome).toBe("answer");
    expect(r.recovered).toEqual([{ written: "employer", item_id: A, how: "title" }]);
  });

  test("an id-shaped word that names nothing is still uncited and removed", () => {
    const r = checkCitations(EVIDENCE, `Dana works at Acme [ab12cd34ef]. The freeze [${B}].`);
    expect(r.text).not.toContain("ab12cd34ef");
    expect(r.uncited.map((u) => u.written)).toEqual(["ab12cd34ef"]);
  });
});

describe("TW17 review, finding 6: prose that contradicts the label", () => {
  test("a sentence saying the person reviewed it is the refusal, cited or not", () => {
    for (const answer of [
      `Dana reviewed it before it was sent [${B}].`,
      `${CITED} dana reviewed this answer before it went out.`,
      `${CITED} ${CITATION_INFERENCE_MARK} Dana has reviewed this answer.`,
    ]) {
      const r = checkCitations(EVIDENCE, answer);
      expect(r.outcome, answer).toBe("refusal");
      expect(r.warnings, answer).toContain("REVIEW_CLAIMED");
    }
    const gap = checkReply(EVIDENCE, {
      answer: CITED,
      gaps: ["Dana reviewed it before it was sent"],
    });
    expect(gap.outcome).toBe("refusal");
  });
});
