// Card GV59d6: the chain's canonical form and its hashes were made faster and
// say the same bytes as before (helpers/chain-before.ts, a frozen copy), for
// any JSON value and any text given as a hash. A log chained before the card
// must verify after it, and the other way round.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
  attestationDigest,
  chainCanonical,
  chainLink,
  commitment,
  cutDigest,
  leafHash,
  nodeHash,
} from "../../src/log/chain.ts";
import { seedFor } from "../generators.ts";
import { chainBefore } from "../helpers/chain-before.ts";

const RUNS = 3_000;
/** What `f` gives, or that it throws and why. */
const said = (f: () => string) => {
  try {
    return f();
  } catch (e) {
    return `throws ${(e as Error).name}: ${(e as Error).message}`;
  }
};
const holds = (name: string, property: fc.IProperty<never>) =>
  fc.assert(property as never, { seed: seedFor(name), numRuns: RUNS });

/** Any text, a surrogate with no pair and U+0000 among them. */
const arbText = fc
  .string({ unit: "binary", maxLength: 12 })
  .chain((s) => fc.constantFrom(s, `${s}\ud800`, `\udc00${s}`, `${s}\0`));
const arbKey = fc.oneof(
  fc.constantFrom("ts", "valid_from", "valid_to", "expires", "id", "item", "10", "9", "a", "B"),
  fc.constantFrom("__proto__", "constructor", "é", "\ud83d\ude00", "\uffff"),
  arbText,
);
const arbStamp = fc.constantFrom(
  ...["2026-01-02T03:04:05Z", "2026-01-02T03:04:05.10Z", "2026-01-02T03:04:05.1234567891Z"],
  ...["2026-01-02T03:04:05+02:00", "soon"],
);
const { value: arbValue } = fc.letrec((tie) => ({
  value: fc.oneof(
    { maxDepth: 4, depthSize: "medium" },
    fc.oneof(arbText, arbStamp, fc.double(), fc.integer(), fc.boolean()),
    fc.constantFrom(null, undefined, -0, 1e21, 5e-324, Number.NaN),
    fc.array(tie("value"), { maxLength: 4 }),
    fc
      .array(fc.tuple(arbKey, tie("value")), { maxLength: 6 })
      .map((members) => Object.fromEntries(members)),
    fc.constantFrom(1n, Symbol.for("x"), () => 1),
  ),
}));
const arbHex = fc.stringMatching(/^[0-9a-f]{64}$/);
/** A hash, or a text that stands where one should: short, long, upper case, not hex from some place on, or none. */
const arbHash = fc.oneof(
  { weight: 3, arbitrary: arbHex },
  arbHex.map((h) => h.toUpperCase()),
  arbHex.map((h) => h.slice(0, 63)),
  arbHex.map((h) => `${h}00`),
  fc.tuple(arbHex, fc.nat({ max: 63 })).map(([h, k]) => `${h.slice(0, k)}g${h.slice(k + 1)}`),
  arbHex.map((h) => `${h.slice(0, 63)}é`),
  fc.constantFrom("", "undefined"),
);

describe("the chain's bytes", () => {
  test("the canonical form is the one before the card, for any value", () => {
    holds(
      "canonical",
      fc.property(arbValue, (v) => {
        expect(said(() => chainCanonical(v))).toBe(said(() => chainBefore.chainCanonical(v)));
        expect(said(() => cutDigest("projection", v))).toBe(
          said(() => chainBefore.tagged("engram.projection.v1\n", v)),
        );
      }) as never,
    );
  });

  test("a leaf, a node and a link hash to what they did, for any text", () => {
    holds(
      "hashes",
      fc.property(arbText, arbHash, arbHash, (record, left, right) => {
        expect(leafHash(record)).toBe(chainBefore.leafHash(record));
        expect(nodeHash(left, right)).toBe(chainBefore.nodeHash(left, right));
        expect(chainLink(left, right)).toBe(chainBefore.chainLink(left, right));
        // Nothing of the call before is left in the next.
        expect(nodeHash(right, left)).toBe(chainBefore.nodeHash(right, left));
      }) as never,
    );
  });

  test("a commitment and an attestation's digest are what they were", () => {
    const arbSalt = fc.uint8Array({ minLength: 16, maxLength: 32 });
    holds(
      "digests",
      fc.property(arbSalt, arbText, arbText, (salt, value, actor) => {
        expect(commitment(salt, "content", { present: true, value })).toBe(
          chainBefore.commitment(salt, { part: "content", present: true, value }),
        );
        const row = {
          ...{ seq: 3, event_id: "e", surface: "http", method: "api key", actor },
          ...{ issuer: null, subject: value },
        };
        expect(attestationDigest(row)).toBe(chainBefore.tagged("engram.attestation.v1\n", row));
      }) as never,
    );
  });
});
