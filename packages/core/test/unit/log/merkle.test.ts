// The RFC 6962 tree helpers card GV18 added (log/merkle.ts), against
// merkleRoot, the one root every checkpoint carries: the frontier and its
// extension, the consistency proof, and (GV18's review) the tree kept while
// walking, whose root at every size must be merkleRoot's over the same leaves.
import { createHash } from "node:crypto";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
  CompactRange,
  consistencyFrom,
  consistencyProof,
  EMPTY_ROOT,
  extendFrontier,
  frontierOf,
  frontierRoot,
  merkleRoot,
  rootsAt,
  TreeBuilder,
  verifyConsistency,
} from "../../../src/log/merkle.ts";
import { seedFor } from "../../generators.ts";

const leafOf = (n: number) => createHash("sha256").update(`leaf ${n}`).digest("hex");
const leaves = (n: number) => Array.from({ length: n }, (_, i) => leafOf(i));

describe("the tree helpers (card GV18)", () => {
  test("the tree kept while walking has merkleRoot's root at every size, and rootsAt agrees", () => {
    const all = leaves(70);
    const tree = new TreeBuilder();
    expect(tree.root()).toBe(EMPTY_ROOT);
    for (let n = 1; n <= all.length; n++) {
      tree.push(all[n - 1] as string);
      expect(tree.size).toBe(n);
      expect(tree.root(), `size ${n}`).toBe(merkleRoot(all.slice(0, n)));
    }
    const sizes = [0, 1, 2, 3, 17, 64, 70, 71];
    const roots = rootsAt(all, sizes);
    for (const n of sizes.filter((s) => s <= all.length))
      expect(roots.get(n), `size ${n}`).toBe(merkleRoot(all.slice(0, n)));
    expect(roots.has(71)).toBe(false);
  });

  test("a frontier extended and folded, and a consistency proof, agree with merkleRoot", () => {
    fc.assert(
      fc.property(fc.nat({ max: 80 }), fc.nat({ max: 80 }), (a, b) => {
        const [m, n] = a <= b ? [a, b] : [b, a];
        const all = leaves(n);
        const front = frontierOf(all.slice(0, m));
        expect(frontierRoot(front)).toBe(merkleRoot(all.slice(0, m)));
        expect(frontierRoot(extendFrontier(front, all.slice(m)))).toBe(merkleRoot(all));
        expect(
          verifyConsistency(
            m,
            n,
            merkleRoot(all.slice(0, m)),
            merkleRoot(all),
            consistencyProof(all, m),
          ),
        ).toBe(true);
      }),
      { seed: seedFor("merkle helpers"), numRuns: 60 },
    );
  });

  test("a walk's frontier and compact range give frontierOf and consistencyProof, holding a few hashes (card GV68)", () => {
    const all = leaves(140);
    const tree = new TreeBuilder();
    for (let m = 0; m <= all.length; m++) {
      if (m > 0) tree.push(all[m - 1] as string);
      const first = tree.frontier();
      expect(first).toEqual(frontierOf(all.slice(0, m)));
      const grown = TreeBuilder.from(first);
      const since = new CompactRange(m);
      for (let n = m; n <= all.length; n++) {
        if (n > m) {
          grown.push(all[n - 1] as string);
          since.push(all[n - 1] as string);
        }
        expect(consistencyFrom(first, since), `${m} to ${n}`).toEqual(
          consistencyProof(all.slice(0, n), m),
        );
        expect(since.nodes.length).toBeLessThanOrEqual(2 * Math.ceil(Math.log2(n - m + 2)));
      }
      expect(grown.root()).toBe(merkleRoot(all));
    }
    expect(() => consistencyFrom({ size: 2, nodes: [leafOf(0)] }, new CompactRange(3))).toThrow(
      RangeError,
    );
  });
});
