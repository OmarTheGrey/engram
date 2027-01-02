// A heading of a pasted memory list, read from both ends of its line (card
// GV66): the text found is what the pattern it replaces found, that pattern
// kept here word for word as the oracle, on generated lines. That no pattern
// of the import grows faster than its text is scripts/test/patterns.test.ts's.
import fc from "fast-check";
import { expect, test } from "vitest";
import { BULLET, DATED, hashHeading, parseClaudeMemory } from "../src/import/claude.ts";

const HASH_HEADING = /^#{1,6}\s+(.+?)\s*#*\s*$/;
const line = fc
  .array(
    fc.constantFrom(
      "#",
      "#",
      "##",
      " ",
      " ",
      "  ",
      "\t",
      "a",
      "Work",
      "\r",
      "\u2028",
      "\u00a0",
      "-",
    ),
    {
      maxLength: 10,
    },
  )
  // As parseClaudeMemory hands it over.
  .map((p) => p.join("").trim());

test("a heading's text is what the pattern gave", () => {
  let headings = 0;
  fc.assert(
    fc.property(line, fc.boolean(), (s, opened) => {
      const l = opened ? `## ${s}`.trim() : s;
      const before = HASH_HEADING.exec(l)?.[1];
      if (before !== undefined) headings++;
      expect(hashHeading(l), JSON.stringify(l)).toBe(before);
    }),
    { seed: 66, numRuns: 60_000 },
  );
  expect(headings).toBeGreaterThan(10_000);
});

test("a line of very many spaces is read as any other", () => {
  const wide = `# Work${" ".repeat(100_000)}#${" ".repeat(100_000)}x`;
  const [entry] = parseClaudeMemory(`${wide}\n- likes tea`);
  expect(entry?.text).toBe("likes tea");
  expect(entry?.section).toBe(wide.slice(2));
});

test("a bullet and a dated line hold what they held", () => {
  const BULLET_BEFORE = /^(?:[-*+\u2022]|\d{1,3}[.)])\s+(.*)$/u;
  const DATED_BEFORE = /^\[([^\]]*)\]\s*(?:-|\u2013|\u2014|:)\s*(.+)$/u;
  const item = fc
    .array(
      fc.constantFrom(
        "-",
        "1.",
        "\u2022",
        "[",
        "]",
        "[a]",
        ":",
        " ",
        " ",
        "  ",
        "x",
        "\u2028",
        "\u2014",
      ),
      { maxLength: 9 },
    )
    // As parseClaudeMemory hands it over.
    .map((p) => p.join("").trim());
  const held = { bullets: 0, dated: 0 };
  fc.assert(
    fc.property(item, fc.constantFrom("", "- ", "[a]  - "), (rest, mark) => {
      const l = (mark + rest).trim();
      const [b, d] = [BULLET_BEFORE.exec(l), DATED_BEFORE.exec(l)];
      if (b !== null) held.bullets++;
      if (d !== null) held.dated++;
      expect(BULLET.exec(l)?.slice()).toEqual(b?.slice());
      expect(DATED.exec(l)?.slice()).toEqual(d?.slice());
    }),
    { seed: 66, numRuns: 40_000 },
  );
  expect(held.bullets).toBeGreaterThan(5_000);
  expect(held.dated).toBeGreaterThan(5_000);
});
