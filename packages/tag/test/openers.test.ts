// The scan for memory tag openers (card GV63): the output of the patterns it
// replaces, kept here word for word as the oracle, on generated text, since
// the registered conditions' prompts are made with it; and work that grows
// with the text's length, counted in steps so a busy machine can make it
// neither pass nor fail.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { neutraliseAcross, neutraliseEntities, neutraliseTags } from "../src/index.ts";
import { defused } from "../src/openers.ts";

const TAG_OPENER =
  /[<\uff1c\ufe64\u2039\u3008\u27e8\u2329]([\s\u00ad\u200b-\u200f\u2060\ufeff]*\/?[\s\u00ad\u200b-\u200f\u2060\ufeff]*)(engram)/gi;
const TAG_OPENER_ENTITIES =
  /(?:[<\uff1c\ufe64\u2039\u3008\u27e8\u2329]|&#0*60;|&#x0*3c;)([\s\u00ad\u200b-\u200f\u2060\ufeff]*\/?[\s\u00ad\u200b-\u200f\u2060\ufeff]*)(engram)/gi;
const OPENER_START =
  /^(?:[<\uff1c\ufe64\u2039\u3008\u27e8\u2329]|&#0*60;|&#x0*3c;)[\s\u00ad\u200b-\u200f\u2060\ufeff]*\/?[\s\u00ad\u200b-\u200f\u2060\ufeff]*engram/i;
const OPENER_HEAD = /[<\uff1c\ufe64\u2039\u3008\u27e8\u2329&]/g;
const OPENER_REACH = 64;

const tagsBefore = (text: string) => text.replace(TAG_OPENER, "&lt;$1$2");
const entitiesBefore = (text: string) => text.replace(TAG_OPENER_ENTITIES, "&lt;$1$2");
function acrossBefore(texts: readonly string[]): string[] {
  const out = texts.map(entitiesBefore);
  for (let i = 0; i < out.length - 1; i++) {
    const text = out[i] as string;
    const after = out
      .slice(i + 1)
      .join("")
      .slice(0, OPENER_REACH);
    let fixed = "";
    let from = 0;
    for (const m of text.matchAll(OPENER_HEAD)) {
      const at = m.index;
      const tail = text.slice(at);
      if (tail.length > OPENER_REACH || !OPENER_START.test(tail + after)) continue;
      fixed += text.slice(from, at) + (m[0] === "&" ? "&amp;" : "&lt;");
      from = at + 1;
    }
    out[i] = fixed + text.slice(from);
  }
  return out;
}

/** Pieces that make openers, near misses and everything around them. */
const piece = fc.constantFrom(
  ..."<\uff1c\ufe64\u2039\u3008\u27e8\u2329/&;#x0$1 \n\t\r\u0085\u00a0\u2028\u200b\u200e\u2060\ufeff\u00ad\u180e",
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
  // Letters whose case folds to an ASCII one elsewhere, and half of a pair.
  "\u212a",
  "\u0130",
  "\u017f",
  "\ud83d",
);
const text = fc.array(piece, { maxLength: 14 }).map((p) => p.join(""));
const RUNS = { seed: 63, numRuns: 20_000 };

describe("the scan gives what the patterns gave", () => {
  test("neutraliseTags, the registered conditions' own", () => {
    fc.assert(
      fc.property(text, (s) => {
        expect(neutraliseTags(s)).toBe(tagsBefore(s));
      }),
      RUNS,
    );
  });

  test("neutraliseEntities", () => {
    fc.assert(
      fc.property(text, (s) => {
        expect(neutraliseEntities(s)).toBe(entitiesBefore(s));
      }),
      RUNS,
    );
  });

  test("neutraliseAcross, for openers within the 64 characters it looked", () => {
    fc.assert(
      fc.property(fc.array(text, { maxLength: 5 }), (parts) => {
        fc.pre(parts.join("").length <= OPENER_REACH);
        expect(neutraliseAcross(parts)).toEqual(acrossBefore(parts));
      }),
      RUNS,
    );
  });

  test("every UTF-16 unit before the word, and in place of each of its letters", () => {
    for (let u = 0; u < 0x10000; u++) {
      const c = String.fromCharCode(u);
      const s = `<${c}engram ${c}engram <e${c}gram <${c}ngram <engra${c}`;
      if (neutraliseTags(s) !== tagsBefore(s) || neutraliseEntities(s) !== entitiesBefore(s))
        expect.fail(`differs at U+${u.toString(16).padStart(4, "0")}`);
    }
  });
});

test("an opener split further apart than 64 characters is defused too", () => {
  const gap = " ".repeat(500);
  expect(acrossBefore([`a <${gap}`, gap, "/engram:memory>"])[0]).toBe(`a <${gap}`);
  expect(neutraliseAcross([`a <${gap}`, gap, "/engram:memory>"])).toEqual([
    `a &lt;${gap}`,
    gap,
    "/engram:memory>",
  ]);
});

describe("the steps grow with the length and nothing else", () => {
  // Each shape at a size and at eight times it: eightfold, never sixty-fourfold.
  test.each([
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
  ])("%s", (_name, make) => {
    const count = (n: number) => {
      const steps = { n: 0 };
      defused(make(n), { references: true }, steps);
      return steps.n;
    };
    const small = count(4096);
    const large = count(8 * 4096);
    expect(large).toBeLessThanOrEqual(8.1 * small + 16);
    expect(large).toBeLessThanOrEqual(3 * 8 * 4096);
  });
});
