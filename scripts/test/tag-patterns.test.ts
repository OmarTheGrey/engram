// No pattern of the memory tag's own reads a caller's or a model's text in more
// work than its length (card GV63): each one in tag.ts and openers.ts is grown
// on the text that costs it most, in steps counted by scripts/pattern-steps.ts.
// The patterns the scan replaced grew 16 times from n to 4n; were they put
// back, openers.test.ts would still find their output right, and this would not.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { growth, literals } from "../pattern-steps.ts";

/** A line grows 4 times from n to 4n, a square 16. */
const LINE = 5;
const ratio = (re: RegExp) => {
  const g = growth(re);
  if (typeof g === "string") throw new Error(`${re}: ${g}`);
  return g.ratio;
};

test.each(["tag.ts", "openers.ts"])("every pattern in %s grows with its text alone", (file) => {
  const source = readFileSync(new URL(`../../packages/tag/src/${file}`, import.meta.url), "utf8");
  // One built from parts would be missed below.
  expect(source).not.toContain("new RegExp");
  const found = literals(source);
  expect(found.length).toBeGreaterThan(0);
  for (const { line, re } of found) expect(ratio(re), `${file}:${line} ${re}`).toBeLessThan(LINE);
});

test("the pattern the scan replaced would fail this", () => {
  const before =
    /[<\uff1c\ufe64\u2039\u3008\u27e8\u2329]([\s\u00ad\u200b-\u200f\u2060\ufeff]*\/?[\s\u00ad\u200b-\u200f\u2060\ufeff]*)(engram)/gi;
  expect(ratio(before)).toBeGreaterThan(14);
});
