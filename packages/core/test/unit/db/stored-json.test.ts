// Card GV59d1: a field of stored JSON text is read in SQL whatever the text
// holds (src/db/stored-json.ts). On SQLite and embedded Postgres, over strings
// made of backslashes, quotes, `u`, digits, controls and surrogates, lone and
// paired, in the field read, in its neighbours and in their keys:
//
// 1. No statement fails, where the database's own reader does (planted).
// 2. A field is found equal to a fixed value exactly when it is one.
// 3. A value sought through the same form is never lost, and on SQLite every
//    field is read as it is.
// 4. A number and an id's lineage come out as they are, and so does all of
//    this for text nested deeper than SQLite's reader goes.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
  fixedValue,
  numberOf,
  shallow,
  storedField,
  storedForm,
  storedJson,
  storedNumber,
} from "../../../src/db/stored-json.ts";
import { FACETS } from "../../../src/twin/facets.ts";
import { forEachBackend } from "../../db/backends.ts";
import { seedFor } from "../../generators.ts";

const HIGH = "\ud83d";
const LOW = "\ude00";
const HOSTILE = [
  HIGH,
  LOW,
  "\u0000",
  `${HIGH}${LOW}`,
  "\\ud83d",
  "\\u0000",
  "\\\\",
  '\\"',
  "\u0001",
];
const arbText = fc
  .array(
    fc.constantFrom(...'\\\\\\""uu00d83~/n'.split(""), ...HOSTILE, "projects", "é", "\n", "\u2028"),
    { maxLength: 12 },
  )
  .map((parts) => parts.join(""));
const arbFacet = fc.oneof(
  arbText,
  fc.constantFrom(...FACETS),
  arbText.map((t) => `projects${t}`),
);
const ID = "01980000-0000-7000-8000-00000000000";
const arbBody = fc.record({
  facet: arbFacet,
  key: arbText,
  other: arbText,
  confidence: fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
  lineage: fc.array(fc.integer({ min: 0, max: 9 }), { maxLength: 3 }),
  deep: fc.integer({ min: 0, max: 9 }).map((n) => n === 0),
  twice: fc.boolean(),
});
type Body = typeof arbBody extends fc.Arbitrary<infer T> ? T : never;

/** Nested past SQLite's thousand levels, and within what a schema's own check takes. */
const nested = (inner: unknown) => {
  let v = inner;
  for (let i = 0; i < 1200; i++) v = { a: v };
  return v;
};
const textOf = (b: Body) =>
  JSON.stringify({
    id: ID,
    content: {
      [`k${b.key}`]: b.other,
      facet: b.facet,
      value: b.deep ? nested(b.other) : b.other,
      ...(b.twice ? { confidence: 0.25, lineage: [b.other] } : {}),
    },
    confidence: b.confidence,
    lineage: b.lineage.map((n) => `${ID}${n}`),
  });

test("a fixed value holds nothing the form changes, as every facet does", () => {
  for (const f of FACETS) expect(fixedValue(f)).toBe(true);
  // A pair is stored as the character it is.
  expect(fixedValue(`${HIGH}${LOW}`)).toBe(true);
  for (const v of [HIGH, LOW, "\u0000", "\\", '"', "\n", "~"])
    expect(fixedValue(`a${v}b`), v).toBe(false);
});

test("what JavaScript reads of a text is the fields statements take, and null of no object", () => {
  expect(shallow('{"confidence":0.5,"lineage":[],"content":{"facet":"tone","x":1}}')).toBe(
    '{"confidence":0.5,"lineage":[],"content":{"facet":"tone"}}',
  );
  expect(shallow('{"confidence":1,"content":"text"}')).toBe('{"confidence":1,"content":{}}');
  expect(shallow('{"content":{"facet":3}}')).toBe('{"content":{}}');
  // An item's own words of a fixed form, whatever stands between them.
  expect(
    shallow(
      '{"id":"i","class":"semantic","scope":"team:x","owner":"person:dana","sensitivity":"normal","category":"pay","version":2}',
    ),
  ).toBe(
    '{"content":{},"version":2,"id":"i","scope":"team:x","owner":"person:dana","class":"semantic","sensitivity":"normal","category":"pay"}',
  );
  // An event's: its reason, rule and time, and of its item what is taken of one, whose it is and what it names as its source.
  expect(
    shallow(
      '{"op":"write","reason":"r","policy_id":"p","ts":"t","item":{"id":"i","scope":"team:x","owner":"person:ada","version":2,"content":{"facet":"tone","x":[[1]]},"provenance":{"ref":"doc","hash":"h"},"grants":[{"to":"person:eve"}]}}',
    ),
  ).toBe(
    '{"content":{},"reason":"r","policy_id":"p","ts":"t","item":{"content":{"facet":"tone"},"grants":[{"to":"person:eve"}],"version":2,"id":"i","scope":"team:x","owner":"person:ada","provenance":{"ref":"doc"}}}',
  );
  for (const t of ["", "{", "null", "3"]) expect(shallow(t)).toBeNull();
});

test("the number at the head of a text is read, spaced as Postgres writes JSON too, and nothing else is one", () => {
  expect(['0.9,"valid_from"', " 1}", "1e-7,", "0.1234567890123456"].map(numberOf)).toEqual([
    0.9, 1, 1e-7, 0.1234567890123456,
  ]);
  for (const t of [null, "", '"0.9"', "x"]) expect(numberOf(t)).toBeNaN();
});

forEachBackend((backend) => {
  describe(`stored JSON read in SQL, on ${backend.name}`, () => {
    test("planted: the database's own reader fails on what the plane accepts", () => {
      const db = backend.open();
      const own =
        db.dialect === "postgres"
          ? "SELECT CAST(CAST(? AS json) -> 'confidence' AS text) AS c"
          : "SELECT ? -> '$.confidence' AS c";
      const failing =
        db.dialect === "postgres"
          ? [HIGH, LOW, "\u0000"].map((v) => JSON.stringify({ content: v, confidence: 1 }))
          : [JSON.stringify({ content: { v: nested(1) }, confidence: 1 })];
      for (const text of failing) {
        expect(() => db.prepare(own).get(text)).toThrow();
        const safe = `SELECT ${storedField(db, "t.x", "confidence")} AS c FROM (SELECT CAST(? AS text) AS x) t`;
        expect(db.prepare(safe).get(text)).toEqual({ c: "1" });
      }
    });

    const name = "every field is read whatever its text and its neighbours hold";
    test(name, () => {
      const db = backend.open();
      const read = db.prepare(
        `SELECT ${storedField(db, "t.x", "content", "facet")} AS facet, ${storedField(db, "t.x", "confidence")} AS confidence, ${storedNumber(db, "t.x", "confidence")} AS number FROM (SELECT CAST(? AS text) AS x) t`,
      );
      const lineage = db.prepare(
        db.dialect === "postgres"
          ? `SELECT l.value AS id FROM (SELECT CAST(? AS text) AS x) t CROSS JOIN LATERAL json_array_elements_text(${storedJson(db, "t.x")} -> 'lineage') AS l(value)`
          : `SELECT l.value AS id FROM (SELECT ? AS x) t, json_each(${storedJson(db, "t.x")}, '$.lineage') l`,
      );
      let changed = 0;
      let fixed = 0;
      let deep = 0;
      fc.assert(
        fc.property(arbBody, (b) => {
          const text = textOf(b);
          const row = read.get(text) as { facet: string; confidence: string; number: string };
          const stored = JSON.stringify(b.facet);
          // Never lost: what is sought goes through the form the field does.
          expect(row.facet).toBe(storedForm(db, stored));
          if (db.dialect === "sqlite") expect(row.facet).toBe(stored);
          // Equal to a fixed value exactly when it is that value.
          for (const f of FACETS) expect(row.facet === `"${f}"`).toBe(b.facet === f);
          expect(Number(row.confidence)).toBe(b.confidence);
          expect(numberOf(row.number)).toBe(b.confidence);
          expect(lineage.all(text).map((r) => r.id)).toEqual(b.lineage.map((n) => `${ID}${n}`));
          if (row.facet !== stored) changed++;
          if ((FACETS as readonly string[]).includes(b.facet)) fixed++;
          if (b.deep) deep++;
        }),
        { numRuns: backend.runs(1500), seed: seedFor(`${backend.name} ${name}`) },
      );
      expect(fixed).toBeGreaterThan(0);
      expect(deep).toBeGreaterThan(0);
      if (db.dialect === "postgres") expect(changed).toBeGreaterThan(0);
    });
  });
});
