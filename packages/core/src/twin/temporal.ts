// Temporal helpers for the twin (card TW46, ADR 0063 decision 5, ADR 0065
// decision 2): pure functions that propose and never write. No store, no
// clock, no model, no randomness beyond a fixed seed. Nothing in the read or
// write path calls them; cards TW7, TW25 and TW26 do.
//
// - proposeFactContradictions: between dated profile facts of one slot
//   (TW7's person, scope, facet and key) with different values, a close of
//   the older at the newer's start only when their windows overlap, by card L6's proposals
//   (lint/supersession.ts proposeSupersession), so a fact that starts later
//   goes to review and nothing is expired silently. A list-valued slot keeps
//   several facts open side by side, so dates alone propose nothing there.
// - statedTimeBounds: a plan or a promise keeps the time it was stated, and
//   a soft deadline ("by Friday") is not read as an end date.
// - proposeNearDuplicates: near-duplicate short names by MinHash (32
//   permutations, bands of 4, Jaccard 0.9), each match a proposal for a
//   person's review, never a merge.
//
// Absorbed (ADR 0037, ADR 0064; docs/absorbed.md): ported from Graphiti
// (https://github.com/getzep/graphiti, commit
// 736cc2a1bf96a375242c94d2642b5ecb1b1fe1e2, Apache-2.0, copyright 2024 Zep
// Software, Inc.; LICENSE read at the commit, which has no NOTICE file):
//
// - graphiti_core/utils/maintenance/edge_operations.py,
//   `resolve_edge_contradictions` and `_apply_temporal_invalidation`: the
//   overlap rule, already ported by card L6 at 9b8a4630 and reused here over
//   a slot. Graphiti's own departure cases (it ends the new edge when a
//   candidate starts later) are L6's reviews.
// - graphiti_core/utils/maintenance/temporal_edge_utils.py,
//   `normalize_future_temporal_bounds`: its three patterns and its rule.
//   Changed: timestamps are the contract's UTC strings, compared exactly
//   (time.ts), and one that is not (an offset, a bare date) leaves the
//   window unchanged with a reason where Graphiti converts it; a window the
//   rule would end before it starts is left unchanged with a reason (Graphiti
//   returns it); a typographic apostrophe counts as one in "I'll"; the
//   answer says what it changed and why.
// - graphiti_core/utils/maintenance/dedup_helpers.py: the exact and fuzzy
//   normal forms, the character entropy gate (at least 6 characters or 2
//   words, entropy at least 1.5 bits), 3-gram shingles, the signature of 32
//   minima, bands of 4 and the 0.9 Jaccard threshold, exact matching before
//   the gate, and the candidate index built once (_build_candidate_indexes).
//   Changed: both forms are NFKC first, with the typographic apostrophes
//   (U+2018, U+2019, U+02BC) read as "'"; the fuzzy form keeps every Unicode
//   letter, mark and digit where Graphiti keeps a to z and 0 to 9 only, so an
//   Arabic or accented name is matched rather than emptied, and leaves out
//   Arabic's optional vowel marks and the tatweel; a blank name matches
//   nothing; each shingle is hashed once, by SHAKE256 over a fixed seed and
//   the shingle, its 256 bytes read as the 32 permutations' 64-bit values
//   (Graphiti hashes each permutation apart with 8-byte BLAKE2b, which
//   node:crypto does not offer at that size); a tie in Jaccard goes to the
//   lowest id; an id given twice is indexed once, and a query may name its
//   own id to leave it out; several exact matches propose each for review
//   where Graphiti asks a model; a match is proposed, never merged. The
//   Jaccard is card L5's (lint/near-duplicate.ts), the same function; L5's
//   own MinHash (32-bit, its own parameters) is a different index and is not
//   shared. Graphiti's unit tests of these helpers are ported as tests.
import { createHash } from "node:crypto";
import { z } from "zod";
import { jaccard } from "../lint/near-duplicate.ts";
import { proposeSupersession, type SupersessionProposal } from "../lint/supersession.ts";
import type { MemoryItem } from "../schema.ts";
import { compareTimestamps, normalTimestamp } from "../time.ts";
import { checkProfileFact } from "./facets.ts";
import { sameSlot, sameValue, slotOf } from "./slots.ts";

/** A UTC ISO 8601 timestamp with a Z, as the contract writes one (schema.ts). */
type Timestamp = string;

// ------------------------------------------------------- contradiction

/** What the contradiction helper reads of an item: a MemoryItem has every field. */
export type DatedFact = Pick<
  MemoryItem,
  "id" | "status" | "valid_from" | "valid_to" | "class" | "content" | "owner" | "scope"
>;

const factValue = (item: DatedFact) => {
  const checked = checkProfileFact(item.content);
  return checked.ok ? checked.fact.value : undefined;
};

/**
 * Card L6's proposals for `next` against the facts of its own slot among
 * `existing`: a close at `next.valid_from` for an older fact whose window
 * overlaps it, a review for the cases a person should judge (a fact that
 * starts later or at the same instant, one that outlasts a bounded `next`, a
 * `next` not active), nothing for a fact whose window is disjoint. Facts of
 * other slots, items that are not profile facts, every fact of a list-valued
 * slot, and a fact stating the same value as `next` (a restatement, which
 * card TW7 writes nothing for) get no proposal. The proposals are a
 * SupersessionPlan's (supersede.ts); a close is applied only by a governed
 * write (`closedVersion`), never here.
 */
export function proposeFactContradictions(
  next: DatedFact,
  existing: readonly DatedFact[],
): SupersessionProposal[] {
  const slot = slotOf(next);
  if (slot === null || slot.cardinality === "list") return [];
  const value = factValue(next);
  const same = existing.filter((c) => {
    const s = slotOf(c);
    if (s === null || !sameSlot(s, slot)) return false;
    const v = factValue(c);
    return value === undefined || v === undefined || !sameValue(v, value);
  });
  return proposeSupersession(next, same);
}

// ------------------------------------------------------- stated time

const FUTURE_ASSERTION =
  /\b(will|shall|is going to|are going to|going to|plans? to|planned to|planning to|intends? to|intended to|expects? to|expected to|promises? to|promised to|scheduled to|is scheduled to|are scheduled to|set to|aims? to|aimed to|committed to)\b|\b[a-z]+['’]ll\b/i;

const isUtc = (ts: string): boolean => {
  try {
    normalTimestamp(ts);
    return true;
  } catch {
    return false;
  }
};
const DEADLINE = /\b(by|before|no later than|deadline|due by|due on)\b/i;
const ONGOING_STATE_END =
  /\b(until|through|thru|expires?|expired|ends?|ended|ending|stops?|stopped|ceases?|ceased|no longer)\b/i;

/** What statedTimeBounds answers: the window to record, and why. */
export interface StatedBounds {
  valid_from: Timestamp | null;
  valid_to: Timestamp | null;
  /** The text states a plan, a promise or a schedule. */
  future: boolean;
  /** A soft deadline was proposed as an end date and is dropped. */
  deadline_dropped: boolean;
  reason: string;
}

/**
 * The window a stated fact keeps (Graphiti's normalize_future_temporal_bounds).
 * For a plan, a promise or a schedule stated at `stated_at`, the fact holds
 * from the statement: a `valid_from` that is missing or later is set to
 * `stated_at` (the future date stays in the text). A later `valid_to` is
 * dropped when the text names a deadline ("by", "before", "due on") and no
 * ongoing state's end ("until", "expires", "no longer"), since a deadline is
 * when the plan should be done, not when the fact stops being true. Anything
 * else, or no `stated_at`, is returned unchanged. So is a window with a
 * timestamp that is not UTC with a Z (an extracted date with an offset is
 * the caller's to convert), and a window the rule would end at or before
 * its start: each with a reason saying so, never a throw.
 */
export function statedTimeBounds(input: {
  text: string;
  stated_at: Timestamp | null;
  valid_from: Timestamp | null;
  valid_to: Timestamp | null;
}): StatedBounds {
  const { text, stated_at } = input;
  const future = FUTURE_ASSERTION.test(text);
  const unchanged = (reason: string): StatedBounds => ({
    valid_from: input.valid_from,
    valid_to: input.valid_to,
    future,
    deadline_dropped: false,
    reason,
  });
  if (stated_at === null || !future)
    return unchanged(
      future
        ? "no statement time is known, so the window is unchanged"
        : "the text states no plan or promise, so the window is unchanged",
    );
  const odd = [stated_at, input.valid_from, input.valid_to].find((t) => t !== null && !isUtc(t));
  if (odd !== undefined)
    return unchanged(
      `${JSON.stringify(odd)} is not a UTC timestamp with a Z, so the window is unchanged`,
    );
  const moved = input.valid_from === null || compareTimestamps(input.valid_from, stated_at) > 0;
  const valid_from = moved ? stated_at : input.valid_from;
  const deadline_dropped =
    input.valid_to !== null &&
    compareTimestamps(input.valid_to, stated_at) > 0 &&
    DEADLINE.test(text) &&
    !ONGOING_STATE_END.test(text);
  const valid_to = deadline_dropped ? null : input.valid_to;
  if (valid_to !== null && compareTimestamps(valid_to, valid_from as Timestamp) <= 0)
    return unchanged(
      moved
        ? `moving the start to when it was stated, ${stated_at}, would leave it ending at or before it starts (${valid_to}), so the window is unchanged for a person to judge`
        : `the start is kept (${valid_from}), and the window is ending at or before it starts (${valid_to}), so it is unchanged for a person to judge`,
    );
  const parts = [
    moved
      ? `a plan or promise holds from when it was stated, ${stated_at}`
      : "the plan's start is kept",
  ];
  if (deadline_dropped) parts.push("its deadline is not an end date, so valid_to is left open");
  return { valid_from, valid_to, future, deadline_dropped, reason: parts.join("; ") };
}

// ------------------------------------------------------- near-duplicates

/** Graphiti's parameters, and the constant every permutation's hash is seeded from. */
export const MINHASH = {
  permutations: 32,
  band: 4,
  threshold: 0.9,
  minLength: 6,
  minTokens: 2,
  minEntropy: 1.5,
  seed: "tw46-minhash-v2",
} as const;

/**
 * A name's exact normal form (Graphiti's _normalize_string_exact): NFKC, the
 * typographic apostrophes as "'", lower case, whitespace collapsed.
 */
export const normalExactName = (name: string) =>
  name
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/**
 * Arabic's optional marks: the harakat, tanwin, shadda and sukun
 * (U+064B to U+065F), the superscript alef (U+0670) and the tatweel (U+0640).
 * A name is written with them or without them alike, so the fuzzy form
 * leaves them out; the exact form keeps them.
 */
const ARABIC_OPTIONAL = /[\u064B-\u065F\u0670\u0640]/g;

/**
 * A name's fuzzy normal form (Graphiti's _normalize_name_for_fuzzy): the
 * exact form without Arabic's optional marks, anything but a letter, a mark,
 * a digit or "'" made a space, whitespace collapsed.
 */
export const normalFuzzyName = (name: string) =>
  normalExactName(name)
    .replace(ARABIC_OPTIONAL, "")
    .replace(/[^\p{L}\p{M}\p{N}' ]/gu, " ")
    .trim()
    .replace(/\s+/g, " ");

/** Shannon entropy in bits over the characters (code points) of a name, spaces left out. */
export function nameEntropy(normal: string): number {
  const chars = Array.from(normal.replace(/ /g, ""));
  if (chars.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const c of chars) counts.set(c, (counts.get(c) ?? 0) + 1);
  let h = 0;
  for (const n of counts.values()) {
    const p = n / chars.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/** Whether a fuzzy normal form is specific enough to match fuzzily (Graphiti's _has_high_entropy). */
export function specificName(normal: string): boolean {
  const tokens = normal.split(" ").filter((t) => t !== "").length;
  if (Array.from(normal).length < MINHASH.minLength && tokens < MINHASH.minTokens) return false;
  return nameEntropy(normal) >= MINHASH.minEntropy;
}

/** The 3-gram shingles of a name's fuzzy normal form, spaces removed. */
export function nameShingles(name: string): Set<string> {
  const cleaned = Array.from(normalFuzzyName(name).replace(/ /g, ""));
  if (cleaned.length < 2) return new Set(cleaned.length === 0 ? [] : [cleaned.join("")]);
  const out = new Set<string>();
  for (let i = 0; i + 3 <= cleaned.length; i++) out.add(cleaned.slice(i, i + 3).join(""));
  return out;
}

/** A shingle's 32 permutation values: one SHAKE256 digest of 256 bytes, read as 64-bit words. */
const permutationHashes = (shingle: string): Buffer =>
  createHash("shake256", { outputLength: MINHASH.permutations * 8 })
    .update(`${MINHASH.seed}:${shingle}`)
    .digest();

/** The signature: per permutation, the least hash over the shingles; empty for no shingles. */
export function minhashSignature(shingles: ReadonlySet<string>): bigint[] {
  if (shingles.size === 0) return [];
  const least: bigint[] = [];
  for (const s of shingles) {
    const digest = permutationHashes(s);
    for (let p = 0; p < MINHASH.permutations; p++) {
      const h = digest.readBigUInt64BE(p * 8);
      const cur = least[p];
      if (cur === undefined || h < cur) least[p] = h;
    }
  }
  return least;
}

const bandKeys = (signature: readonly bigint[]): string[] => {
  const keys: string[] = [];
  for (let i = 0; i + MINHASH.band <= signature.length; i += MINHASH.band)
    keys.push(`${i / MINHASH.band}:${signature.slice(i, i + MINHASH.band).join(",")}`);
  return keys;
};

/** One proposal that two names may name one thing: a person decides. */
export const DuplicateProposal = z.strictObject({
  item_id: z.string(),
  action: z.literal("review"),
  match: z.enum(["exact", "fuzzy"]),
  jaccard: z.number().min(0).max(1),
  reason: z.string(),
});
export type DuplicateProposal = z.infer<typeof DuplicateProposal>;

/** What proposeNearDuplicates answers: how it decided, and its proposals by item id. */
export interface NearDuplicates {
  /**
   * exact: one candidate with the same name after case and spacing; ambiguous:
   * several; low_entropy: the name is too short or repetitive to match
   * fuzzily; fuzzy: a candidate at or above the threshold; none: no match.
   */
  outcome: "exact" | "ambiguous" | "low_entropy" | "fuzzy" | "none";
  proposals: DuplicateProposal[];
}

/** The candidates' names, prepared once for many checks (Graphiti's DedupCandidateIndexes). */
export interface NameIndex {
  /** Ids by exact normal form, each list in id order; a blank name is left out. */
  readonly exact: ReadonlyMap<string, readonly string[]>;
  /** Each candidate's shingles, by id. */
  readonly shingles: ReadonlyMap<string, ReadonlySet<string>>;
  /** Ids by band key, each list in id order. */
  readonly buckets: ReadonlyMap<string, readonly string[]>;
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const append = (map: Map<string, string[]>, key: string, id: string) => {
  const list = map.get(key);
  if (list === undefined) map.set(key, [id]);
  else list.push(id);
};

/**
 * Build the index of `candidates` once, to check many names against it. An
 * id given more than once is indexed once, under its first name in the
 * order given.
 */
export function buildNameIndex(candidates: readonly { id: string; name: string }[]): NameIndex {
  const exact = new Map<string, string[]>();
  const shingles = new Map<string, ReadonlySet<string>>();
  const buckets = new Map<string, string[]>();
  const seen = new Set<string>();
  // A stable sort, so the first of an id's names in the order given is kept.
  for (const c of [...candidates].sort(byId)) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    const normal = normalExactName(c.name);
    if (normal === "") continue;
    append(exact, normal, c.id);
    const own = nameShingles(c.name);
    shingles.set(c.id, own);
    for (const key of bandKeys(minhashSignature(own))) append(buckets, key, c.id);
  }
  return { exact, shingles, buckets };
}

/**
 * The candidates whose name may be `name`'s (Graphiti's
 * _resolve_with_similarity): exact matches first, for any name; then, for a
 * specific enough name, the candidates sharing a band of its signature, the
 * one with the highest Jaccard (the lowest id on a tie) proposed when at or
 * above 0.9. A blank name matches nothing. Every proposal is a review.
 * `candidates` may be a list or an index buildNameIndex built from one.
 * `options.self_id`, the id of the item whose name is checked, is never
 * proposed, so an item checked against an index holding it does not match
 * itself.
 */
export function proposeNearDuplicates(
  name: string,
  candidates: readonly { id: string; name: string }[] | NameIndex,
  options: { self_id?: string } = {},
): NearDuplicates {
  const index = Array.isArray(candidates) ? buildNameIndex(candidates) : (candidates as NameIndex);
  const other = (id: string) => id !== options.self_id;
  const exact = normalExactName(name);
  if (exact === "") return { outcome: "none", proposals: [] };
  const same = (index.exact.get(exact) ?? []).filter(other);
  if (same.length > 0)
    return {
      outcome: same.length === 1 ? "exact" : "ambiguous",
      proposals: same.map((id) => ({
        item_id: id,
        action: "review",
        match: "exact",
        jaccard: 1,
        reason:
          same.length === 1
            ? `${id} has the same name after case and spacing`
            : `${same.length} items have the same name after case and spacing; a person picks one`,
      })),
    };
  if (!specificName(normalFuzzyName(name))) return { outcome: "low_entropy", proposals: [] };

  const shingles = nameShingles(name);
  const near = new Set<string>();
  for (const key of bandKeys(minhashSignature(shingles)))
    for (const id of index.buckets.get(key) ?? []) if (other(id)) near.add(id);
  let best: { id: string; score: number } | undefined;
  for (const id of [...near].sort()) {
    const score = jaccard(shingles, index.shingles.get(id) ?? new Set());
    if (best === undefined || score > best.score) best = { id, score };
  }
  if (best === undefined || best.score < MINHASH.threshold)
    return { outcome: "none", proposals: [] };
  return {
    outcome: "fuzzy",
    proposals: [
      {
        item_id: best.id,
        action: "review",
        match: "fuzzy",
        jaccard: best.score,
        reason: `${best.id}'s name shares ${Math.round(best.score * 100)}% of its 3-grams, at or above ${MINHASH.threshold * 100}%`,
      },
    ],
  };
}
