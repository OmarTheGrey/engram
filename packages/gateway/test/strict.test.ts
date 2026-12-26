// Strict mode's filter alone (card GV36), over replies built sentence by
// sentence, some citing what was released and some not, ended and spaced every
// way a model writes: however the reply is cut into pieces the text shown is
// the same, no word of a sentence that cites nothing released is ever in it,
// not even before the end is known, and a cited sentence is shown whole.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { evidenceOf, MAX_SENTENCE, STRICT_REFUSAL, strictFilter } from "../src/index.ts";

const A = "01930000-0000-7000-8000-000000000501";
const B = "01930000-0000-7000-8000-000000000502";
const FAKE = "01930000-0000-7000-8000-00000000dead";
const evidence = evidenceOf({
  evidence: [
    { item_id: A, content: "the freeze starts monday", fact: null },
    { item_id: B, content: "notes", fact: null },
  ],
});

/** What a filter shows of `pieces`, and each prefix of it as it grew. */
function shown(pieces: readonly string[], whole = true) {
  const f = strictFilter(evidence);
  let text = "";
  for (const p of pieces) text += f.push(p);
  text += f.end(whole);
  return { text, ...f.report() };
}

const END = [".", "!", "?", "...", "\u2026", "?!", '."', ".)", ".**"];
const GAP = [" ", "  ", "\n", "\n\n", "\r\n", "\t"];

/** A sentence that cites nothing released; its words carry `zz`. */
const uncited = fc.tuple(
  fc.constantFrom(
    "zz the code is 4417",
    "zz [see note]",
    `zz pay rises [${FAKE}]`,
    "zz [inference] so",
    "- zz an item",
    "2. zz a number",
    "zz (aside. More zz)",
    `[inference] zz said [${A}]`,
    "zz 3.5 of it",
  ),
  fc.constantFrom(...END),
);
/** One that does; its words carry `ok`. */
const cited = fc.oneof(
  fc
    .tuple(fc.constantFrom("ok it starts", "1. ok first", "- ok a dash"), fc.constantFrom(A, B))
    .map(([s, id]) => `${s} [${id}].`),
  fc.constantFrom(A, B).map((id) => `ok after the stop. [${id}]`),
);
const reply = fc.array(
  fc.tuple(
    fc.oneof(
      uncited.map(([s, e]) => ({ text: `${s}${e}`, ok: false })),
      cited.map((text) => ({ text, ok: true })),
    ),
    fc.constantFrom(...GAP),
  ),
  { minLength: 1, maxLength: 8 },
);
const cuts = fc.array(fc.integer({ min: 1, max: 12 }), { minLength: 1, maxLength: 30 });

function cut(text: string, sizes: readonly number[]): string[] {
  const out: string[] = [];
  for (let at = 0, i = 0; at < text.length; i++) {
    const size = sizes[i % sizes.length] as number;
    out.push(text.slice(at, at + size));
    at += size;
  }
  return out;
}

describe("the strict filter", () => {
  it("shows the same text however the reply was cut, and never a word of an uncited sentence", () => {
    fc.assert(
      fc.property(reply, cuts, fc.boolean(), (sentences, sizes, whole) => {
        const text = sentences.map(([s, gap]) => s.text + gap).join("");
        const once = shown([text], whole);
        const pieces = shown(cut(text, sizes), whole);
        expect(pieces).toEqual(once);
        expect(once.text).not.toContain("zz");
        expect(once.text).not.toContain(FAKE);
        // Every cited sentence that certainly ended is shown.
        const ok = sentences.filter(([s]) => s.ok).length;
        const count = once.text.split("ok ").length - 1;
        if (whole) expect(count).toBe(ok);
        else expect(count).toBeLessThanOrEqual(ok);
        // Never two refusals with nothing between them.
        expect(once.text).not.toMatch(new RegExp(`${STRICT_REFUSAL}\\s*${STRICT_REFUSAL}`));
      }),
      { seed: 36, numRuns: 2000 },
    );
  });

  it("does not let an uncited sentence ride on the citation of the one before it", () => {
    expect(shown([`ok it is five. [${A}] zz the code is 4417. More.`]).text).toBe(
      `ok it is five. [${A}] ${STRICT_REFUSAL}`,
    );
  });

  it("refuses a sentence core would split though this filter did not", () => {
    // U+2024 becomes a full stop once core makes the text plain.
    expect(shown([`zz the code is 4417\u2024 ok it starts [${A}].`]).text).toBe(STRICT_REFUSAL);
  });

  it("holds no more than one sentence's length, and refuses a longer one with its citation", () => {
    const long = `zz ${"word ".repeat(MAX_SENTENCE / 4)}`;
    const f = strictFilter(evidence);
    let out = "";
    for (const p of cut(`${long}[${A}]. ok it starts [${A}]. `, [97])) out += f.push(p);
    out += f.end(true);
    expect(out.trim()).toBe(`${STRICT_REFUSAL} ok it starts [${A}].`);
  });

  it("gives the refusal for an empty reply, and for one of nothing but space", () => {
    expect(shown([]).text).toBe(STRICT_REFUSAL);
    expect(shown([" \n "]).text.trim()).toBe(STRICT_REFUSAL);
  });
});
