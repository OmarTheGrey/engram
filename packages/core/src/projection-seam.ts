// Card GV3's oracle seam. The read and write paths reach the projection
// through the reads named here; the plane uses the indexed ones (items.ts,
// plane/write.ts, plane/read.ts) unless a handle has others registered.
// Only card GV3's oracle test registers any (test/helpers/projection.ts
// useProjectionReads): the reads the plane made before the card, every one a
// scan of the projection or the log, so the test compares the indexed path
// with the path as it was, not with code the two share (review of card GV3,
// finding 1). This module is not exported from the package (src/index.ts):
// nothing outside core's own tests can register a read.
import type { Actor } from "./actor.ts";
import type { Db } from "./db/db.ts";
import type { Heard } from "./policy/audience.ts";
import type { ClearSql } from "./policy/clearance.ts";
import type { RetentionUsage } from "./policy/retention.ts";
import type { Withheld } from "./policy/withhold.ts";
import type { MemoryItem, Policy } from "./schema.ts";

type MemoryClass = MemoryItem["class"];

/** A read's match of its query text: candidates in match order, and the share of terms of those the plane matched itself. */
export interface Match {
  order: string[];
  share: Map<string, number>;
  /**
   * The strict content hash of what the store matched, for each store hit in
   * a scope the reader may read (card GV49): the second look keeps a hit on
   * an item whose content at the snapshot an erasure redacted since when the
   * store matched what the item holds now.
   */
  hits?: ReadonlyMap<string, string>;
}

/**
 * What a read reaches, read before the store's search, outside the log's
 * lock. `items` are in id order. An item in a scope the reader may read may
 * hold only its columns (id, scope, owner, class, status) until a read asks
 * for it whole; an item reached only through a grant is whole.
 */
export interface Reach {
  items: readonly MemoryItem[];
  /** The content of each of `ids` as the projection held it at the snapshot (absent: not projected then). */
  contents(ids: readonly string[]): ReadonlyMap<string, MemoryItem["content"]>;
  /** The strict content hash (content-hash.ts) of a reached item at the snapshot. */
  hashOf(id: string): string | undefined;
  /**
   * Under the log's lock: what the reader reaches now, with `withheld` (card
   * TW11) out of it, and, for a guard naming an audience (card GV34), with
   * what `heard` keeps out of it.
   */
  now(withheld: Withheld | undefined, heard?: Heard): ReachNow;
}

/**
 * What a read reaches under the lock, by id, with no list built (card GV51):
 * what a guard on the text index asks of its pool, so its work under the lock
 * grows with what changed since the snapshot, not with the reach.
 */
export interface ReachLookup {
  /** The item under `id` in `live`, in the form `live` holds it; undefined if not reached. */
  get(id: string): MemoryItem | undefined;
  /** How many items `live` holds. */
  readonly size: number;
  /** The items of `live` whose scope is not among `scopes` (those a grant reaches). */
  outside(scopes: ReadonlySet<string>): readonly MemoryItem[];
}

/**
 * A lookup that holds no reach at all (card GV59d1, plane/hits.ts reachByHits):
 * a guard on the text index asks it about what its index gave, for what the
 * index cannot give, and for what it returns.
 */
export interface HitLookup extends ReachLookup {
  /** Those of `rows`, which the index gave and no withhold keeps, that are reached, each with its true owner. */
  among(rows: readonly MemoryItem[]): readonly MemoryItem[];
  /** Those of `ids` that are reached and not withheld, whole, in one statement. */
  some(ids: readonly string[]): readonly MemoryItem[];
  /**
   * What a guard matches over its content, whole, asking the index about
   * `scopes`: their sealed items, the asker's own above its clearance, and the
   * items granted outside them that may hold a word. `late`: with `examined`,
   * a deadline's bound, granted items were left unexamined.
   */
  byContent(
    scopes: readonly string[],
    examined: number | undefined,
  ): { items: readonly MemoryItem[]; late: boolean };
  /** The items of `items` not yet whole, whole, and what the ids their lineages name may be judged by. */
  returned(items: readonly MemoryItem[]): Returned;
}

/** HitLookup.returned's answer: `named` gives an id a lineage names, if it is reached and not withheld. */
export interface Returned {
  whole: ReadonlyMap<string, MemoryItem>;
  named(id: string): MemoryItem | undefined;
}

/**
 * What a guard on the text index asks the index about when it names an
 * audience (card GV34): the readable scopes every recipient reads, the
 * clearance every one of them holds, and the items in those scopes that a
 * recipient owns, above that clearance and admitted all the same, which are
 * matched over their content (their partitions hold others' items too).
 */
export interface HeardIndex {
  scopes: readonly string[];
  clear: ClearSql | undefined;
  own: readonly MemoryItem[];
}

/** What a read reaches under the log's lock. */
export interface ReachNow {
  /**
   * The items reached now and not withheld, in id order, in the form
   * Reach.items has. Card GV51: the indexed reach builds it when first asked.
   */
  readonly live: readonly MemoryItem[];
  /** The projected items outside `live`: the read event's out-of-reach count. */
  outOfReach: number;
  /**
   * `live` by id (card GV51), offered when nothing is withheld from the
   * reader; a caller that has it need never ask for `live`.
   */
  lookup?: ReachLookup;
  /** The lookup of a reach asked about a guard's hits alone (card GV59d1), which has no `live`. */
  hits?: HitLookup;
  /** For a guard naming an audience (card GV34), on the projection's indexes: what the text index is asked about. */
  index?: HeardIndex;
  /** The items under `ids` whole, as the projection holds them now. */
  whole(ids: readonly string[]): ReadonlyMap<string, MemoryItem>;
  /** The item under `id` whole as the projection holds it now, reached or not (a lineage may name one). */
  current(id: string): MemoryItem | undefined;
  /**
   * The snapshot's match restated against the projection now (read.ts): a
   * store hit or term share stands only for an item whose content is
   * unchanged since the snapshot; one whose content changed, or that is new,
   * is matched by the plane over its content now.
   */
  restate(searched: Match | undefined, text: string | undefined): Match | undefined;
}

/** The projection reads the read and write paths make (card GV3). */
export interface ProjectionReads {
  /** The reader's reach, read before the store's search. */
  reach(db: Db, policy: Policy, actor: Actor): Reach;
  /**
   * A read by id's reach under the log's lock: the item under `id` if reached
   * and not withheld. The oracle's (test/helpers/projection.ts) gives every
   * item reached in `live`, so a caller keeps the id it asked for (read.ts,
   * items.ts reachSome; card GV40's finding).
   */
  one(db: Db, policy: Policy, actor: Actor, id: string, withheld: Withheld | undefined): ReachNow;
  /**
   * The items a retention decision of `scope` (and `cls`, when named) reads,
   * with their recency and utility; the indexed read gives that scope's (and
   * class's) items in id order, or null when its counts show the decision
   * has nothing to do (items.ts scopeRetention).
   */
  retention(
    db: Db,
    scope: string,
    cls?: MemoryClass,
  ): { items: MemoryItem[]; usage: RetentionUsage } | null;
  /** The retired content of `scope` (plane/write.ts retiredContent). */
  retired(db: Db, scope: string): ReadonlyMap<string, string>;
  /** The log's head (plane/read.ts logHead): its highest ts, and whether it ever held a withhold. */
  head(db: Db): { max: string | undefined; withheld: boolean };
}

/** The reads registered per handle: by the oracle test only (test/helpers/projection.ts). */
export const PROJECTION_OVERRIDES = new WeakMap<Db, Partial<ProjectionReads>>();

/** The reads registered on `db`, if any. */
export function projectionOverride(db: Db): Partial<ProjectionReads> | undefined {
  return PROJECTION_OVERRIDES.get(db);
}
