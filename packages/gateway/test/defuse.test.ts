// The gateway's own scan for memory tag openers (card GV36's review, B1): the
// same output as packages/tag's functions on generated text, and work that
// grows with the text's length, counted in steps so a busy machine cannot
// make it pass or fail.
import { neutraliseAcross, neutraliseEntities } from "@engram/tag";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { defuse } from "../src/defuse.ts";

/** Pieces that make openers, near misses and everything around them. */
const piece = fc.constantFrom(
  ..."<\uff1c\ufe64\u2039\u3008\u27e8\u2329/&;#x0 \n\u200b\ufeff\u00ad",
  "engram",
  "ENGRAM",
  "eNgRaM",
  "engra",
  "engramengram",
  "&#60;",
  "&#x3c;",
  "&#0060;",
  "&#X03C;",
  "&#x60;",
  "&#3c;",
  "&lt;",
  "word",
  "\u212a",
  "\u0130",
);
const text = fc.array(piece, { maxLength: 14 }).map((p) => p.join(""));

describe("defuse", () => {
  it("gives what neutraliseEntities gives for one text", () => {
    fc.assert(
      fc.property(text, (s) => {
        expect(defuse([s])).toEqual([neutraliseEntities(s)]);
      }),
      { seed: 36, numRuns: 5000 },
    );
  });

  it("gives what neutraliseAcross gives for texts read as one", () => {
    fc.assert(
      fc.property(fc.array(text, { minLength: 1, maxLength: 5 }), (parts) => {
        expect(defuse(parts)).toEqual(neutraliseAcross(parts));
      }),
      { seed: 36, numRuns: 5000 },
    );
  });

  it("finds an opener split further apart than neutraliseAcross looks", () => {
    const gap = " ".repeat(500);
    expect(defuse([`a <${gap}`, gap, "/engram:memory>"])).toEqual([
      `a &lt;${gap}`,
      gap,
      "/engram:memory>",
    ]);
  });

  // Each shape at a size and at eight times it: the steps grow eightfold, never sixty-fourfold.
  it.each([
    ["one opener and spaces", (n: number) => [`<${" ".repeat(n)}x`]],
    ["spaces before the word", (n: number) => [`${" ".repeat(n)}engram`]],
    ["many words after spaces", (n: number) => [" engram".repeat(n / 7)]],
    ["many openers", (n: number) => ["< ".repeat(n / 2)]],
    ["slashes", (n: number) => [`<${"/ ".repeat(n / 2)}engram`]],
    ["a reference with zeros", (n: number) => [`&#${"0".repeat(n)}60;engram`]],
    ["zeros and no reference", (n: number) => [`${"0".repeat(n)}60;engram`]],
    ["many parts", (n: number) => Array.from({ length: n / 4 }, () => "a<b ")],
    ["many empty parts", (n: number) => Array.from({ length: n }, () => "")],
    ["an opener in every part", (n: number) => Array.from({ length: n / 8 }, () => "engram <")],
  ])("takes steps in proportion to the length: %s", (_name, make) => {
    const count = (n: number) => {
      const steps = { n: 0 };
      defuse(make(n), steps);
      return steps.n;
    };
    const small = count(4096);
    const large = count(8 * 4096);
    expect(large).toBeLessThanOrEqual(8.1 * small + 16);
    expect(large).toBeLessThanOrEqual(3 * 8 * 4096);
  });
});
