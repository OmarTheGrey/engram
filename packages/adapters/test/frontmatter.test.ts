// Card GV59d3: the plain reader of Engram's own frontmatter (src/frontmatter.ts)
// against the YAML library, which stays the judge: over what Engram's
// serialisers write, over values built to be awkward, and over that text
// damaged a line or a character at a time, it answers the library's value or
// answers nothing, never something else.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { parse, stringify } from "yaml";
import { plainFrontmatter, readFrontmatter } from "../src/frontmatter.ts";

const library = (text: string): { value: unknown } | "refused" => {
  try {
    return { value: parse(text) };
  } catch {
    return "refused";
  }
};
/** What the plain reader says must be what the library says; silence is always right. */
function agrees(text: string): boolean {
  const plain = plainFrontmatter(text);
  if (plain === undefined) return false;
  expect(library(text), JSON.stringify(text)).toEqual({ value: plain });
  return true;
}

const awkward = fc.constantFrom(
  ...["null", "Null", "~", "true", "True", "yes", "no", "on", "0", "-0", "007", "1e3", "0x1F"],
  ...["0o17", "1.50", ".5", "5.", "+1", "-1", ".inf", ".nan", "1_000", "12:30:45", "2026-01-01"],
  ...["2026-10-25T12:00:00Z", "a: b", "a #b", "a#b", "#a", "- a", "a:", ":a", "a:b", "'a'"],
  ...['"a"', "[a]", "{a}", "&a", "*a", "!a", "|", ">", "%a", "@a", "`a", "?a", "? a", "=", "<<"],
  ...["", " ", " a", "a ", "a  b", "a\tb", "a\nb", "a\\b", "é", "日本", "a\u00a0b", "\u2028", "😀"],
  ...["---", "...", "__proto__", "constructor", "9007199254740993", "1".repeat(20), "0.1", "1.0"],
);
const text = fc.oneof(awkward, fc.string({ maxLength: 12 }), fc.string({ unit: "binary" }));
const leaf = fc.oneof(
  text,
  fc.integer(),
  fc.double({ noNaN: true, noDefaultInfinity: true }),
  fc.boolean(),
  fc.constant(null),
);
const key = fc.oneof(
  { weight: 8, arbitrary: fc.stringMatching(/^[a-z_]{1,8}$/) },
  { weight: 1, arbitrary: awkward },
);
const value = fc.letrec((tie) => ({
  any: fc.oneof(
    { depthSize: "small" },
    leaf,
    fc.array(tie("any"), { maxLength: 3 }),
    fc.dictionary(key, tie("any"), { maxKeys: 4 }),
  ),
})).any;
const document = fc.dictionary(key, value, { minKeys: 1, maxKeys: 6 });

/** Mostly what people write, so most of an item is the plain reader's own. */
const words = fc.oneof(
  {
    weight: 6,
    arbitrary: fc
      .array(fc.constantFrom("release", "freeze", "on", "Friday,", "é", "(v2)", "10:30", "50%"), {
        minLength: 1,
        maxLength: 5,
      })
      .map((w) => w.join(" ")),
  },
  { weight: 1, arbitrary: text },
);

/** An item's frontmatter, as both serialisers write one. */
const written = fc
  .record({
    name: words,
    id: fc.uuid({ version: 7 }),
    confidence: fc.oneof(
      { weight: 4, arbitrary: fc.integer({ min: 0, max: 100 }).map((n) => n / 100) },
      { weight: 1, arbitrary: fc.double({ min: 0, max: 1, noNaN: true }) },
    ),
    grants: fc.array(
      fc.record({ to: fc.constantFrom("person:sam", "team:*"), mode: fc.constant("read") }),
      { maxLength: 3 },
    ),
    lineage: fc.array(fc.uuid({ version: 7 }), { maxLength: 3 }),
    ttl: fc.option(fc.nat()),
    tools: fc.oneof(
      { weight: 3, arbitrary: fc.array(words, { maxLength: 2 }) },
      { weight: 1, arbitrary: fc.array(value, { maxLength: 2 }) },
    ),
  })
  .map((r) => ({
    name: r.name,
    description: `semantic memory in person:dana, version 1`,
    metadata: { type: "user" },
    engram: {
      id: r.id,
      scope: "person:dana",
      provenance: { kind: "user", ref: "doc/1#a", hash: `sha256:${"0".repeat(64)}` },
      confidence: r.confidence,
      valid_from: "2026-10-01T00:00:00.123Z",
      valid_to: null,
      ttl: r.ttl,
      grants: r.grants,
      lineage: r.lineage,
      tools: r.tools,
      content_format: "text",
    },
  }));

const yamlOf = (v: unknown) => stringify(v, { lineWidth: 0 });

describe("the plain frontmatter reader", () => {
  test("reads an ordinary item's frontmatter itself", () => {
    const front = yamlOf({
      name: "release freeze starts on Friday",
      description: "semantic memory in person:dana, version 1",
      metadata: { type: "user" },
      engram: {
        id: "01920000-0000-7000-8000-000000000001",
        class: "semantic",
        scope: "person:dana",
        owner: "person:dana",
        provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: "a:b" },
        confidence: 0.9,
        valid_from: "2026-10-01T00:00:00Z",
        valid_to: null,
        ttl: 3600,
        grants: [{ to: "person:sam", class: "semantic", mode: "read" }],
        lineage: ["01920000-0000-7000-8000-000000000002"],
        version: 2,
        status: "active",
        schema_version: 1,
        content_format: "text",
      },
    });
    expect(agrees(front)).toBe(true);
    expect(agrees(front.trimEnd())).toBe(true);
  });

  test("agrees with the library, or is silent, over what the serialisers write", () => {
    let read = 0;
    fc.assert(
      fc.property(written, (v) => {
        if (agrees(yamlOf(v))) read++;
      }),
      { numRuns: 3_000, seed: 59_301 },
    );
    expect(read).toBeGreaterThan(300);
  });

  test("agrees with the library, or is silent, over any document and any style of it", () => {
    let read = 0;
    fc.assert(
      fc.property(document, fc.integer({ min: 1, max: 4 }), fc.boolean(), (v, indent, seq) => {
        if (agrees(stringify(v, { lineWidth: 0, indent, indentSeq: seq }))) read++;
        agrees(stringify(v));
      }),
      { numRuns: 4_000, seed: 59_302 },
    );
    expect(read).toBeGreaterThan(300);
  });

  test("agrees with the library, or is silent, over that text damaged", () => {
    const damage = fc.array(
      fc.record({
        at: fc.nat(),
        put: fc.constantFrom("", " ", "  ", "\n", "\t", ":", ": ", "#", " #", "- ", '"', "'", "\\"),
        cut: fc.integer({ min: 0, max: 3 }),
      }),
      { minLength: 1, maxLength: 3 },
    );
    let read = 0;
    fc.assert(
      fc.property(fc.oneof(written, document), damage, (v, hits) => {
        let t = yamlOf(v);
        for (const { at, put, cut } of hits) {
          const i = at % (t.length + 1);
          t = t.slice(0, i) + put + t.slice(i + cut);
        }
        if (agrees(t)) read++;
      }),
      { numRuns: 6_000, seed: 59_303 },
    );
    expect(read).toBeGreaterThan(300);
  });

  test("what it leaves is the library's, its refusals included", () => {
    expect(readFrontmatter("")).toBeNull();
    expect(readFrontmatter("a: 'it''s'\n")).toEqual({ a: "it's" });
    expect(() => readFrontmatter("a: 1\na: 2\n")).toThrow();
    expect(() => readFrontmatter("a: [1\n")).toThrow();
  });
});
