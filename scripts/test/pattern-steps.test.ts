// The matcher that counts a pattern's steps (card GV63) finds what the engine
// finds, so its counts are of the same search; and it tells a pattern whose
// work grows with the square of the text from one that grows with the text.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { Counted, growth, literals } from "../pattern-steps.ts";

const PATTERNS = [
  /a*b/g,
  /(a|ab)(c|bcd)(d*)/g,
  /^\s*(?:[-*+]\s+)?(\d{1,3})$/gm,
  /(?:<|&#0*60;)[\s\u200b]*\/?[\s\u200b]*(engram)/gi,
  /\b(?:ignore|skip)\s+(?:(?:all|any)\s+(?:of\s+)?)?rules?\b/gi,
  /(?<=[.!?])\s+(?!\[(?!x\]))/g,
  /(?<!a)b+?/g,
  /(["'])(.*?)\1/g,
  /[^[\]\n]{1,3}\]/g,
  /\p{L}+(?=\P{L}|$)/gu,
  /(?<name>x|y)+z?\k<name>/g,
  /(?:)|a/g,
  /(a*)*b/g,
  /x(?i:engram|r(?-i:u)les)+/g,
];
const text = fc
  .array(
    fc.constantFrom(
      ..." ab.cd\n-x!?[]'\"/<1230y",
      "engram",
      "&#60;",
      "rules",
      "skip",
      "ignore ",
      "all ",
      "\u200b",
      "\u00e9",
      "\u{1f512}",
    ),
    { maxLength: 12 },
  )
  .map((p) => p.join(""));

describe("the counting matcher", () => {
  test.each(PATTERNS.map((re) => [String(re), re] as const))(
    "finds what the engine finds: %s",
    (_name, re) => {
      const counted = new Counted(re);
      fc.assert(
        fc.property(text, (s) => {
          const engine = [...s.matchAll(re)].map((m) => [m.index, m.index + m[0].length]);
          expect(counted.all(s, { n: 0, most: 1e7 })).toEqual(engine);
        }),
        { seed: 63, numRuns: 1500 },
      );
    },
  );

  test("tells the square from the line", () => {
    const ratio = (re: RegExp) => {
      const g = growth(re);
      if (typeof g === "string") throw new Error(g);
      return g.ratio;
    };
    // The tag's own pattern before this card, and a run of spaces before a line's end.
    expect(ratio(/<([\s\u200b]*\/?[\s\u200b]*)(engram)/gi)).toBeGreaterThan(14);
    expect(ratio(/\s+$/)).toBeGreaterThan(14);
    expect(ratio(/\[[^[\]\n]{1,800}\]/g)).toBeLessThan(5);
    expect(ratio(/\bsk-[A-Za-z0-9]{20}\b/g)).toBeLessThan(5);
  });

  test("reads the patterns wherever a value may stand, and no string, template or element", () => {
    const source = [
      "if (a) { return 1; } else return s.search(/foo\\s*\\n/);",
      "/* why */ const b = /b+$/;",
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the source of a template, as text
      'const c = `a/${x ? s.replace(/c}/g, "/") : "}"}/v1/`;',
      "const d = { path: \"a/b/c\", of: 'x', re: /[/'\"]d/ };",
      "const e = n / 2 / m; // f = /f/;",
      "/**",
      " * g = /g/;",
      " */",
      "const h = <p>{i} <b /> j</p>;",
      "const k = o.in / 2 / 3;",
    ].join("\n");
    expect(literals(source).map((l) => [l.line, String(l.re)])).toEqual([
      [1, "/foo\\s*\\n/"],
      [2, "/b+$/"],
      [3, "/c}/g"],
      [4, "/[/'\"]d/"],
    ]);
  });

  test("reads the patterns of a source and no division or comment", () => {
    const source = "const a = /x\\/[/]y/gi;\n// b = /no/;\nconst c = a / b / 2;\nf(/z/u, 1);";
    expect(literals(source).map((l) => [l.line, String(l.re)])).toEqual([
      [1, "/x\\/[/]y/gi"],
      [4, "/z/u"],
    ]);
  });
});
