// The RFC 6962 Merkle Tree Hash over the chain's leaves (card E1.6, ADR
// 0038): the root a checkpoint carries, in the tree form C2SP's
// tlog-checkpoint names, so a later consistency proof can build on it.
//
// Ported from world-model-mcp (https://github.com/SaravananJaichandar/world-model-mcp,
// commit c46462dbf816f6b5b95b3fd021629d513c4d23e9, world_model_server/merkle.py,
// MIT): the empty root SHA-256(""), a one-leaf tree's root the leaf itself, the
// split at the largest power of two below the size, and an unpaired node
// promoted, never duplicated.
//
// Card GV18 (ADR 0038's amendment of 2026-12-23) adds what a file cut from
// the log needs to verify on its own, written from RFC 6962 section 2.1 and
// RFC 9162 section 2.1.4, with no code taken:
//   - the frontier of a tree: the roots of the perfect subtrees its size
//     decomposes into, largest first (a "compact range" from the left edge).
//     Folding it from the right gives the tree's root, and leaves appended to
//     it give the root of the larger tree, so a segment that carries the
//     frontier at its start and its own leaves recomputes the root its
//     checkpoint signs without any earlier leaf;
//   - consistency proofs between two sizes of one tree and their check, so
//     the checkpoints of successive cuts are shown to extend one another.
import { createHash } from "node:crypto";
import { nodeHash } from "./chain.ts";

/** MTH({}) = SHA-256(""), in hex. */
export const EMPTY_ROOT = createHash("sha256").update("").digest("hex");

function largestPowerOfTwoBelow(n: number): number {
  let k = 1;
  while (k * 2 < n) k *= 2;
  return k;
}

/** The Merkle Tree Hash of already hashed leaves (hex, RFC 6962 section 2.1). */
export function merkleRoot(leaves: readonly string[]): string {
  if (leaves.length === 0) return EMPTY_ROOT;
  if (leaves.length === 1) return leaves[0] as string;
  const k = largestPowerOfTwoBelow(leaves.length);
  return nodeHash(merkleRoot(leaves.slice(0, k)), merkleRoot(leaves.slice(k)));
}

/** A frontier: the roots of the perfect subtrees of a tree of `size` leaves, largest first. */
export interface Frontier {
  size: number;
  nodes: string[];
}

/** The sizes of the perfect subtrees `size` decomposes into, largest first (its binary digits). */
function subtreeSizes(size: number): number[] {
  const out: number[] = [];
  for (let bit = 2 ** Math.floor(Math.log2(Math.max(size, 1))); bit >= 1; bit /= 2)
    if (Math.floor(size / bit) % 2 === 1) out.push(bit);
  return out;
}

/** The frontier of the tree over `leaves`. */
export function frontierOf(leaves: readonly string[]): Frontier {
  const nodes: string[] = [];
  let at = 0;
  for (const s of leaves.length === 0 ? [] : subtreeSizes(leaves.length)) {
    nodes.push(merkleRoot(leaves.slice(at, at + s)));
    at += s;
  }
  return { size: leaves.length, nodes };
}

/** Whether `f` is a frontier a tree can have: as many nodes as its size has binary ones, each a hex hash. */
export function wellFormedFrontier(f: unknown): f is Frontier {
  if (typeof f !== "object" || f === null) return false;
  const { size, nodes } = f as Frontier;
  return (
    Number.isSafeInteger(size) &&
    size >= 0 &&
    Array.isArray(nodes) &&
    nodes.length === (size === 0 ? 0 : subtreeSizes(size).length) &&
    nodes.every((n) => typeof n === "string" && /^[0-9a-f]{64}$/.test(n))
  );
}

/** The root of the tree a frontier describes: its nodes folded from the right. */
export function frontierRoot(f: Frontier): string {
  if (f.nodes.length === 0) return EMPTY_ROOT;
  let root = f.nodes[f.nodes.length - 1] as string;
  for (let i = f.nodes.length - 2; i >= 0; i--) root = nodeHash(f.nodes[i] as string, root);
  return root;
}

/** The frontier after appending `leaves` to the tree `f` describes. */
export function extendFrontier(f: Frontier, leaves: readonly string[]): Frontier {
  // A stack of (size, root), largest first; each leaf pushed merges equal sizes.
  const sizes = f.size === 0 ? [] : subtreeSizes(f.size);
  const stack: { size: number; root: string }[] = f.nodes.map((root, i) => ({
    size: sizes[i] as number,
    root,
  }));
  for (const leaf of leaves) {
    let top = { size: 1, root: leaf };
    while (stack.length > 0 && (stack[stack.length - 1] as { size: number }).size === top.size) {
      const left = stack.pop() as { size: number; root: string };
      top = { size: left.size * 2, root: nodeHash(left.root, top.root) };
    }
    stack.push(top);
  }
  return { size: f.size + leaves.length, nodes: stack.map((s) => s.root) };
}

/**
 * A tree grown one leaf at a time, its root readable at any size (GV18's
 * review: a walk that recomputed merkleRoot over every leaf at each cut cost
 * entries times cuts). The stack is extendFrontier's, kept in place: a push
 * costs O(log n) amortised, a root O(log n), and the root equals merkleRoot
 * over the leaves pushed.
 */
export class TreeBuilder {
  private readonly stack: { size: number; root: string }[] = [];
  size = 0;

  push(leaf: string): void {
    let top = { size: 1, root: leaf };
    for (let last = this.stack.at(-1); last !== undefined && last.size === top.size; ) {
      this.stack.pop();
      top = { size: last.size * 2, root: nodeHash(last.root, top.root) };
      last = this.stack.at(-1);
    }
    this.stack.push(top);
    this.size++;
  }

  root(): string {
    if (this.stack.length === 0) return EMPTY_ROOT;
    let root = (this.stack.at(-1) as { root: string }).root;
    for (let i = this.stack.length - 2; i >= 0; i--)
      root = nodeHash((this.stack[i] as { root: string }).root, root);
    return root;
  }
}

/** The roots of the trees over the first `size` leaves, for each size asked, in one pass. */
export function rootsAt(leaves: readonly string[], sizes: Iterable<number>): Map<number, string> {
  const want = new Set(sizes);
  const out = new Map<number, string>();
  if (want.has(0)) out.set(0, EMPTY_ROOT);
  const tree = new TreeBuilder();
  for (const leaf of leaves) {
    tree.push(leaf);
    if (want.has(tree.size)) out.set(tree.size, tree.root());
  }
  return out;
}

/**
 * The consistency proof from the tree of the first `m` leaves to the tree of
 * all `leaves` (RFC 9162 section 2.1.4.1, SUBPROOF with b true).
 */
export function consistencyProof(leaves: readonly string[], m: number): string[] {
  const n = leaves.length;
  if (!Number.isSafeInteger(m) || m < 0 || m > n) throw new RangeError(`no tree of ${m} in ${n}`);
  if (m === 0 || m === n) return [];
  const sub = (k: number, d: readonly string[], b: boolean): string[] => {
    if (k === d.length) return b ? [] : [merkleRoot(d)];
    const split = largestPowerOfTwoBelow(d.length);
    if (k <= split) return [...sub(k, d.slice(0, split), b), merkleRoot(d.slice(split))];
    return [...sub(k - split, d.slice(split), false), merkleRoot(d.slice(0, split))];
  };
  return sub(m, leaves, true);
}

/**
 * Whether `proof` shows the tree of `m` leaves with root `rootM` is a prefix
 * of the tree of `n` leaves with root `rootN` (RFC 9162 section 2.1.4.2).
 */
export function verifyConsistency(
  m: number,
  n: number,
  rootM: string,
  rootN: string,
  proof: readonly string[],
): boolean {
  if (!Number.isSafeInteger(m) || !Number.isSafeInteger(n) || m < 0 || m > n) return false;
  if (m === n) return proof.length === 0 && rootM === rootN;
  if (m === 0) return proof.length === 0;
  const path = [...proof];
  // A first tree that is a whole perfect subtree contributes its own root.
  if ((m & (m - 1)) === 0) path.unshift(rootM);
  if (path.length === 0) return false;
  let fn = m - 1;
  let sn = n - 1;
  while (fn % 2 === 1) {
    fn = Math.floor(fn / 2);
    sn = Math.floor(sn / 2);
  }
  let fr = path[0] as string;
  let sr = path[0] as string;
  for (const c of path.slice(1)) {
    if (sn === 0) return false;
    if (fn % 2 === 1 || fn === sn) {
      fr = nodeHash(c, fr);
      sr = nodeHash(c, sr);
      while (fn % 2 === 0 && fn !== 0) {
        fn = Math.floor(fn / 2);
        sn = Math.floor(sn / 2);
      }
    } else {
      sr = nodeHash(sr, c);
    }
    fn = Math.floor(fn / 2);
    sn = Math.floor(sn / 2);
  }
  return sn === 0 && fr === rootM && sr === rootN;
}
