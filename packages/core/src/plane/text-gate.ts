// The write gate's rule on an item's text (card GV72, ADR 0079): an item names
// its principals by sound ids, and its content is nested no deeper than every
// reader of the log goes (../text.ts says why, and what is kept as written).
// Judged before the schema, whose own check of a value nested some thousands
// of levels deep runs out of stack, and before anything is read of the item
// the id names, so the refusal tells a writer nothing of it.
import { createHash } from "node:crypto";
import type { MemoryItem } from "../schema.ts";
import { CONTENT_NESTING_MAX, idProblem, nestedDeeper, storable } from "../text.ts";
import { canonical } from "./commit.ts";

/** One thing about an item's text the gate refuses. */
export interface TextFinding {
  /** Where it stands and what is wrong with it, never what it says. */
  problem: string;
  /** Whether `held`, the version the plane holds of the item, carries the same there. */
  carriedBy(held: MemoryItem): boolean;
}

const part = (value: unknown, key: string): unknown =>
  value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;

/** Runs `fn`, or gives `otherwise` where the value it walks is nested deeper than the stack. */
export function withinStack<T>(fn: () => T, otherwise: T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof RangeError) return otherwise;
    throw e;
  }
}

/**
 * What the gate refuses in `input`'s text, an item no schema has checked;
 * empty for nearly every one. An adopted record is judged on what adoption
 * keeps of it: its owner, its place in the store and its content. The plane
 * sets its author itself, and keeps a grant only when its own item has it.
 */
export function textFindings(input: unknown, adopting: boolean): TextFinding[] {
  const out: TextFinding[] = [];
  const id = (where: string, value: unknown, carriedBy: TextFinding["carriedBy"]) => {
    const problem = typeof value === "string" ? idProblem(value) : null;
    if (problem !== null) out.push({ problem: `${where} ${problem}`, carriedBy });
  };
  id("owner", part(input, "owner"), (held) => held.owner === part(input, "owner"));
  if (adopting) {
    // A place in a store is no one's name: it need only be kept as it is, and
    // a file's name may hold U+FFFD.
    const ref = part(input, "store_ref");
    for (const key of ["adapter", "key"] as const) {
      const place = part(ref, key);
      if (typeof place === "string" && !storable(place))
        id(`store_ref.${key}`, place, (held) => held.store_ref?.[key] === place);
    }
  } else {
    const author = part(part(input, "provenance"), "actor");
    id("provenance.actor", author, (held) => held.provenance.actor === author);
    const grants = part(input, "grants");
    if (Array.isArray(grants))
      for (const [i, grant] of grants.entries()) {
        const said = withinStack(() => canonical(grant), undefined);
        id(`grants[${i}].to`, part(grant, "to"), (held) =>
          held.grants.some((g) => canonical(g) === said),
        );
      }
  }
  const content = part(input, "content");
  if (nestedDeeper(content, CONTENT_NESTING_MAX))
    out.push({
      problem: `content is nested more than ${CONTENT_NESTING_MAX} levels deep`,
      carriedBy: (held) => withinStack(() => canonical(held.content) === canonical(content), false),
    });
  return out;
}

/** The reason of the refusal: where each finding stands and the way through, none of the text. */
export const textReason = (findings: readonly TextFinding[]): string =>
  `the item is refused for its text: ${findings.map((f) => f.problem).join("; ")}; an id is whole characters without U+0000 or U+FFFD, and content is nested at most ${CONTENT_NESTING_MAX} levels deep (content, references and notes keep any character)`;

/** Deeper than any item a plane ever held, whose own check of one ran out of stack sooner, and well within what its hashes follow. */
const FOLLOWED_MAX = 2_000;

/**
 * `record` as adoption and its marks compare and hash it (card GV72): itself, or, when
 * its content is nested deeper than FOLLOWED_MAX, the record with the digest
 * of that content in its place, which is no other's content.
 */
export function followed(record: MemoryItem): MemoryItem {
  const { content } = record;
  if (!nestedDeeper(content, FOLLOWED_MAX)) return record;
  // Each value in turn, outermost first, so no depth runs this out of stack.
  const digest = createHash("sha256");
  let level: unknown[] = [content];
  while (level.length > 0) {
    const inner: unknown[] = [];
    for (const v of level) {
      const nested = v !== null && typeof v === "object";
      const entries = nested ? Object.entries(v) : [];
      digest.update(
        JSON.stringify(nested ? [Array.isArray(v), entries.map(([k]) => k)] : (v ?? null)),
      );
      inner.push(...entries.map(([, x]) => x));
    }
    level = inner;
  }
  return { ...record, content: `nested content sha256:${digest.digest("hex")}` } as MemoryItem;
}
