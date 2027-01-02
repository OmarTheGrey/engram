// The two cuts of ends.ts (card GV66): each gives what the pattern it replaces
// gave, on generated text, and reads the text a number of times its length
// whatever the text is, counted in steps so a busy machine can make it
// neither pass nor fail.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { withoutEnd, withoutSpans } from "../../src/ends.ts";
import { instantKey, termComponents } from "../../src/plane/text-index.ts";

const RUNS = { seed: 66, numRuns: 20_000 };
const text = (...pieces: string[]) =>
  fc.array(fc.constantFrom(...pieces), { maxLength: 14 }).map((p) => p.join(""));

describe("they give what the patterns gave", () => {
  test("withoutEnd", () => {
    fc.assert(
      fc.property(text("=", "==", "a", ".", " ", "\n", "0", "\ud83d", "\udd12"), (s) => {
        expect(withoutEnd(s, "=")).toBe(s.replace(/=+$/, ""));
        expect(withoutEnd(s, ". ")).toBe(s.replace(/[. ]+$/, ""));
        expect(withoutEnd(s, "0")).toBe(s.replace(/0+$/, ""));
      }),
      RUNS,
    );
  });

  test("withoutSpans", () => {
    fc.assert(
      fc.property(text("<a>", "</a>", "<a", "</a", ">", "x", "\n", "\u2028", "$&"), (s) => {
        expect(withoutSpans(s, "<a>", "</a>")).toBe(s.replace(/<a>[\s\S]*?<\/a>/g, ""));
      }),
      RUNS,
    );
    // An end that a beginning overlaps is no end of it.
    expect(withoutSpans("aba.ba", "ab", "ba")).toBe("aba.ba".replace(/ab[\s\S]*?ba/g, ""));
  });

  test("a time's sort key, for as many digits as a caller writes", () => {
    const before = (ts: string) =>
      ts.slice(0, 19) + ts.slice(19).replace(/Z$/, "").replace(/0+$/, "").replace(/^\./, "");
    fc.assert(
      fc.property(text("0", "00", "1", "5"), (digits) => {
        for (const ts of [`2027-01-02T10:00:00.${digits}Z`, "2027-01-02T10:00:00Z"])
          expect(instantKey(ts)).toBe(before(ts));
      }),
      { ...RUNS, numRuns: 5_000 },
    );
  });

  test("a sealed item's word places, each word's first", () => {
    const words = fc.array(fc.constantFrom("a", "b", "c", "d", "__proto__"), { maxLength: 8 });
    fc.assert(
      fc.property(words, words, (matched, terms) => {
        const before: Record<string, number> = {};
        for (const t of matched) before[`term#${terms.indexOf(t) + 1}`] = 1 / terms.length;
        expect(termComponents(matched, terms, true)).toEqual(before);
      }),
      { ...RUNS, numRuns: 5_000 },
    );
  });
});

describe("the steps grow with the length and nothing else", () => {
  const counted = (run: (n: number, steps: { n: number }) => void) => {
    const count = (n: number) => {
      const steps = { n: 0 };
      run(n, steps);
      return steps.n;
    };
    const [small, large] = [count(4096), count(4 * 4096)];
    expect(large).toBeLessThanOrEqual(4.1 * small + 16);
    expect(large).toBeLessThanOrEqual(3 * 4 * 4096);
  };
  test.each([
    ["a run at the end", (n: number) => "=".repeat(n)],
    ["a run something follows", (n: number) => `${"=".repeat(n)}a`],
  ])("withoutEnd: %s", (_name, make) => {
    counted((n, steps) => withoutEnd(make(n), "=", steps));
  });
  test.each([
    ["beginnings nothing closes", (n: number) => "<a>".repeat(n / 3)],
    ["ends nothing began", (n: number) => "</a>".repeat(n / 4)],
    ["spans", (n: number) => "<a></a>".repeat(n / 7)],
    ["one beginning and a long text", (n: number) => `<a>${"x".repeat(n)}`],
  ])("withoutSpans: %s", (_name, make) => {
    counted((n, steps) => withoutSpans(make(n), "<a>", "</a>", steps));
  });
});
