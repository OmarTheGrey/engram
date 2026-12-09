// Card TW17's acceptance test for the citation check (ADR 0063, decision 7):
// checkCitations passes an answer whose every cited id is in the evidence,
// turns an answer with no citation, or with only ids outside the evidence,
// into the refusal, and marks each sentence no cited item supports as
// inference. Citation recovery after GBrain's cite-render.ts (garrytan/gbrain
// at c880fe22, MIT): a loosely written citation (an id in another case, a
// partial id, a quoted title) is recovered to an evidence id only when
// exactly one evidence item matches; an ambiguous or unknown one counts as
// uncited, and an answer whose only citations are unrecoverable is the
// refusal. Pure: no log, no plane, no model.
import { describe, expect, test } from "vitest";
import type { TwinEvidence, TwinEvidenceItem } from "../../../src/plane/twin.ts";
import {
  CITATION_INFERENCE_MARK,
  checkCitations,
  citationIds,
} from "../../../src/twin/citations.ts";

const A = "01990000-0000-7000-8000-00000000a1b2";
const B = "01990000-0000-7000-8000-00000000c3d4";
const C = "01990000-0000-7000-8000-00000000c3e5";
const OUTSIDE = "01990000-0000-7000-8000-00000000ffff";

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
      { facet: "projects", key: "deploy routine", value: "Friday release train" },
      {
        facet: "projects",
        key: "deploy routine",
      },
    ),
    item(B, 2, "Deploys freeze on 20 December for the year end."),
    item(C, 3, "The staging cluster is rebuilt every Monday."),
  ],
};

const REFUSED: TwinEvidence = {
  ...EVIDENCE,
  outcome: "refused",
  refusal: "person:dana's twin has nothing it may tell person:sam about this.",
  items: [],
};

describe("TW17: checkCitations", () => {
  test("an answer whose every cited id is in the evidence passes, with the ids in rank order", () => {
    const check = checkCitations(
      EVIDENCE,
      `Dana's twin: deploys freeze on 20 December [${B}]. The routine is the Friday release train [${A}].`,
    );
    expect(check.outcome).toBe("answer");
    expect(check.cited_item_ids).toEqual([A, B]);
    expect(check.recovered).toEqual([]);
    expect(check.uncited).toEqual([]);
    expect(check.inference).toEqual([]);
    expect(citationIds(check.text)).toEqual([B, A]);
  });

  test("an answer with no citation is the refusal", () => {
    const check = checkCitations(EVIDENCE, "Dana deploys on Fridays and freezes in December.");
    expect(check.outcome).toBe("refusal");
    expect(check.cited_item_ids).toEqual([]);
    expect(check.reason).toMatch(/cites nothing/);
  });

  test("an answer citing only an id outside the evidence is the refusal, and the id is uncited", () => {
    const check = checkCitations(EVIDENCE, `Dana is on leave next week [${OUTSIDE}].`);
    expect(check.outcome).toBe("refusal");
    expect(check.uncited).toEqual([{ written: OUTSIDE, why: "unknown" }]);
    expect(check.text).not.toContain(OUTSIDE);
  });

  test("an id outside the evidence is removed beside a kept one", () => {
    const check = checkCitations(EVIDENCE, `Deploys freeze on 20 December [${B}, ${OUTSIDE}].`);
    expect(check.outcome).toBe("answer");
    expect(check.cited_item_ids).toEqual([B]);
    expect(check.text).toBe(`Deploys freeze on 20 December [${B}].`);
  });

  test("a sentence no cited item supports is marked as inference; it never makes the answer", () => {
    const check = checkCitations(
      EVIDENCE,
      `Deploys freeze on 20 December [${B}]. So she will probably be relaxed in January.`,
    );
    expect(check.outcome).toBe("answer");
    expect(check.inference).toEqual(["So she will probably be relaxed in January."]);
    expect(check.text).toBe(
      `Deploys freeze on 20 December [${B}]. ${CITATION_INFERENCE_MARK} So she will probably be relaxed in January.`,
    );
    // Citations only in inference sentences do not make an answer.
    const only = checkCitations(
      EVIDENCE,
      `${CITATION_INFERENCE_MARK} She may like Fridays [${A}].`,
    );
    expect(only.outcome).toBe("refusal");
  });

  test("a refused packet is always the refusal, whatever the text cites", () => {
    const check = checkCitations(REFUSED, `Deploys freeze on 20 December [${B}].`);
    expect(check.outcome).toBe("refusal");
    expect(check.cited_item_ids).toEqual([]);
  });

  test("a bracketed word that is no citation is left as written", () => {
    const check = checkCitations(EVIDENCE, `The freeze [sic] starts on 20 December [${B}].`);
    expect(check.outcome).toBe("answer");
    expect(check.text).toContain("[sic]");
  });
});

describe("TW17: citation recovery, after GBrain's cite-render (a single match only)", () => {
  test("an id written in another case is recovered", () => {
    const check = checkCitations(EVIDENCE, `Deploys freeze on 20 December [${B.toUpperCase()}].`);
    expect(check.outcome).toBe("answer");
    expect(check.cited_item_ids).toEqual([B]);
    expect(check.recovered).toEqual([{ written: B.toUpperCase(), item_id: B, how: "case" }]);
    expect(check.text).toBe(`Deploys freeze on 20 December [${B}].`);
  });

  test("a partial id matching one evidence id is recovered; one matching two is ambiguous", () => {
    const one = checkCitations(EVIDENCE, "Deploys freeze on 20 December [c3d4].");
    // Four characters are too few to be an id: the bracket is left as text.
    expect(one.outcome).toBe("refusal");
    const tail = checkCitations(EVIDENCE, "Deploys freeze on 20 December [00000000c3d4].");
    expect(tail.outcome).toBe("answer");
    expect(tail.recovered).toEqual([{ written: "00000000c3d4", item_id: B, how: "partial" }]);
    expect(tail.text).toBe(`Deploys freeze on 20 December [${B}].`);
    const both = checkCitations(EVIDENCE, "Staging is rebuilt on Mondays [00000000c3].");
    expect(both.outcome).toBe("refusal");
    expect(both.uncited).toEqual([{ written: "00000000c3", why: "ambiguous" }]);
    // A prefix every evidence id shares names none of them.
    const prefix = checkCitations(EVIDENCE, "Staging is rebuilt on Mondays [01990000-0000].");
    expect(prefix.outcome).toBe("refusal");
    expect(prefix.uncited).toEqual([{ written: "01990000-0000", why: "ambiguous" }]);
  });

  test("a quoted title is recovered by a profile fact's key, or by one item's words", () => {
    const key = checkCitations(
      EVIDENCE,
      'Her routine is the Friday release train ["deploy routine"].',
    );
    expect(key.outcome).toBe("answer");
    expect(key.recovered).toEqual([{ written: '"deploy routine"', item_id: A, how: "title" }]);
    const words = checkCitations(
      EVIDENCE,
      "Staging is rebuilt weekly [“staging cluster is rebuilt”].",
    );
    expect(words.outcome).toBe("answer");
    expect(words.cited_item_ids).toEqual([C]);
    // Two items hold "deploy": the routine's fact and the freeze note.
    const ambiguous = checkCitations(EVIDENCE, 'Something happens ["deploy"].');
    expect(ambiguous.outcome).toBe("refusal");
    expect(ambiguous.uncited.map((u) => u.why)).toEqual(["ambiguous"]);
    const unknown = checkCitations(EVIDENCE, 'Dana likes tea ["tea preference"].');
    expect(unknown.outcome).toBe("refusal");
    expect(unknown.uncited).toEqual([{ written: '"tea preference"', why: "unknown" }]);
  });

  test("an answer whose only citations are unrecoverable is the refusal", () => {
    const check = checkCitations(
      EVIDENCE,
      `Dana is away [${OUTSIDE}]. She prefers mornings ["morning person"]. Staging [00000000c3].`,
    );
    expect(check.outcome).toBe("refusal");
    expect(check.uncited.map((u) => u.why)).toEqual(["unknown", "unknown", "ambiguous"]);
  });

  test("the structured citations list counts for nothing by itself, and a difference is a warning", () => {
    const check = checkCitations(EVIDENCE, "Deploys freeze in December.", [B]);
    expect(check.outcome).toBe("refusal");
    expect(check.warnings).toContain(`STRUCTURED_NOT_INLINE:${B}`);
    const extra = checkCitations(EVIDENCE, `Deploys freeze in December [${B}].`, [B, A]);
    expect(extra.outcome).toBe("answer");
    expect(extra.warnings).toEqual([`STRUCTURED_NOT_INLINE:${A}`]);
    const missing = checkCitations(EVIDENCE, `Deploys freeze in December [${B}].`, []);
    expect(missing.warnings).toEqual([`INLINE_NOT_IN_STRUCTURED:${B}`]);
  });

  test("a disguised bracket or id is made plain before it is read", () => {
    // Fullwidth brackets and a zero-width space inside the id.
    const disguised = `Deploys freeze on 20 December ［${B.slice(0, 10)}​${B.slice(10)}］.`;
    const check = checkCitations(EVIDENCE, disguised);
    expect(check.outcome).toBe("answer");
    expect(check.cited_item_ids).toEqual([B]);
  });
});
