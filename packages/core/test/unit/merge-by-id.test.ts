// Card GV53 (card GV51's final review, point 1): a build's member scopes'
// columns merged in one pass of pairs, not folded one list at a time. Over
// random lists in id order sharing no id, the merge is their union in id
// order, the same as the fold it replaces.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { mergeAllById, mergeById } from "../../src/items.ts";
import type { MemoryItem } from "../../src/schema.ts";
import { seedFor } from "../generators.ts";

const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const itemOf = (n: number) => ({ id: ID(n) }) as unknown as MemoryItem;

describe("mergeAllById", () => {
  test("is the union of lists in id order, as folding mergeById over them is", () => {
    const name = "gv53 merge all by id";
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 0, max: 500 }), { maxLength: 60 }),
        fc.integer({ min: 0, max: 9 }),
        fc.integer({ min: 0, max: 1_000 }),
        (ids, lists, salt) => {
          // Deal the ids to `lists` lists (some empty), each sorted.
          const dealt: number[][] = Array.from({ length: lists }, () => []);
          for (const [i, n] of ids.entries()) dealt[(i * 7 + salt) % Math.max(1, lists)]?.push(n);
          const sorted = dealt.map((l) => [...l].sort((a, b) => a - b).map(itemOf));
          const folded = sorted.reduce<MemoryItem[]>((acc, l) => mergeById(acc, l), []);
          const merged = mergeAllById(sorted);
          const expected = lists === 0 ? [] : [...ids].sort((a, b) => a - b).map((n) => ID(n));
          expect(merged.map((i) => i.id)).toEqual(expected);
          expect(merged.map((i) => i.id)).toEqual(folded.map((i) => i.id));
        },
      ),
      { numRuns: 200, seed: seedFor(name) },
    );
  });

  test("returns a new list, never one of its inputs", () => {
    const only = [itemOf(1), itemOf(2)];
    const out = mergeAllById([[], only, []]);
    expect(out).toEqual(only);
    expect(out).not.toBe(only);
    expect(mergeAllById([])).toEqual([]);
  });
});
