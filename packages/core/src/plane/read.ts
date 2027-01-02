// The read path (card E2.2, docs/architecture.md "Read path", ADR 0009). The
// plane owns the metadata: candidates are the projected items the reader can
// reach (a readable scope, or a grant whose `to` matches it), narrowed by the
// adapter's search when there is query text (or by term matching in the plane
// when the store has no search). Each candidate goes through the read filter
// (status, ttl, scope and matrix or grants, validity window at the query time); the
// admitted ones are ranked by named score components and explained; one read
// event is appended and the explanations are stored under its id, in the same
// transaction, so `explain(actor, readId)` returns exactly what the read
// returned, to that reader only.
//
// What a read reveals (decision D5): the items, explanations, scores, ranks
// and `filtered` count depend only on what the reader can reach. The store is
// searched only in the scopes the reader is a member of and may read; items
// reached only through a grant are matched by the plane over the projection
// (finding N1 of the second review: a store that caps its hits would let
// hidden items in a granted item's scope crowd it out). Relevance ranks among
// admitted items only, and items out of reach are never candidates. The read
// event, the audit record a harness keeps from the model, also counts them;
// the reader is shown it without that count (card RD2).
//
// A plane built with `retrieval: { pipeline: "core" }` (ADR 0009, proposed
// amendment of 2026-11-02; PR #25 review round 2, R1) does not search the
// store at all: its candidates are the reachable projected items matching
// the query by the core retrieval pipeline (plane/retrieve.ts, any query
// term), the read filter admits some, and the admitted ones are ranked by
// that pipeline and cut to its limit. Without the option the read is as
// above, unchanged.
//
// A read of one item by its id (Plane.readById, card E8.14) is the same read
// with one candidate at most: the projected item under that id, if the
// reader can reach it. The store is never searched and the core pipeline
// never runs; the read filter, the explanation, the read event and its
// explanation rows are the ones above, and the event's reason names the id
// asked for (`; read by id <id>`). An id out of the reader's reach answers
// exactly as an id the log never held (decision D5). So does an item reached
// only through a grant the read filter does not admit (a grant for another
// class, an expired grant, or an item not active, past its ttl or outside its
// validity window): a by-id read drops it before counting, where a read with
// text would count it as filtered (review finding E8.14-1, the lead's
// decision; ADR 0047, proposed). An item in a scope the reader may read is
// counted as any read counts it, since the reader may read that scope.
//
// A guard given an external retriever's candidates (card GV40, plane/guard.ts)
// is the by-id read over each proposed id at once: the store is never
// searched and the core pipeline never runs; each id is judged as a read by
// id judges it (an id out of reach, or reached only through a grant the
// filter does not admit, answers as one the log never held), and the
// admitted items keep the retriever's order, each scored by its rank among
// them alone (relevance 1 - r/n, its only component), so an id the reader
// may not read moves no score.
//
// A guard on the text index resolves no reach (card GV59d1): under the lock it
// asks the index about the partitions its asker may read and judges the hits
// (hits.ts reachByHits), so its work follows what its question matches and
// not what its asker reaches, and it keeps nothing between calls that a grant,
// a withhold, an erasure or a policy could leave stale. It reads whole only
// the items it returns.
import { type Actor, ExplainDeniedError, InvalidCallError, UnknownReadError } from "../actor.ts";
import { strictContentHash } from "../content-hash.ts";
import { sealableOn } from "../crypto/sealed.ts";
import { DbLockWaitError } from "../db/db.ts";
import { appendEvent, headAfter, noteHead, type ProjectionHead } from "../events.ts";
import {
  byCode,
  grantHolders,
  ownUncleared,
  partitionsIn,
  reachOf,
  reachOne,
  reachSome,
  reachWork,
  readableScopes,
  termShare,
} from "../items.ts";
import type { PlaneDeps, ReadQuery, ReadResult, ReadWithin } from "../plane.ts";
import { type AudienceReach, audienceReach, heardAt } from "../policy/audience.ts";
import {
  type ClearSql,
  clearanceFilter,
  clearPartition,
  clearSqlOf,
  eitherKept,
  purposeProblem,
} from "../policy/clearance.ts";
import { evaluateRead, type ReadCheck, readableScope, readRuleId } from "../policy/evaluate.ts";
import { retentionRule } from "../policy/retention.ts";
import { inForce, withheldFrom } from "../policy/withhold.ts";
import { type HitLookup, type Match, projectionOverride, type Reach } from "../projection-seam.ts";
import {
  type Explanation,
  Id,
  MemoryClass,
  type MemoryEvent,
  type MemoryItem,
  Scope,
  UNLABELLED_VERSION,
} from "../schema.ts";
import { idProblem, SoundId, storable } from "../text.ts";
import { addSeconds, compareTimestamps } from "../time.ts";
import { disclosedGrantsUsed, disclosedItem } from "../visible.ts";
import { isAsk } from "./ask-mark.ts";
import { grantsExamined, heldFromFetch, hitsStatements, reachByHits } from "./hits.ts";
import { itemOrigins } from "./origins.ts";
import { EVENTS_AFTER_SQL, guardReads, HEAD_ROW_SQL, notePartitions } from "./prefetch.ts";
import { confirmUnderLock, resolvePrincipal, StaleSnapshotError } from "./principal.ts";
import { formatReadReason, shownReadReason, type Viewing } from "./read-reason.ts";
import { matchesQuery, queryTerms, retrieve, scoreComponents } from "./retrieve.ts";
import { storeHits } from "./store-hits.ts";
import type { StoreView } from "./store-marks.ts";
import {
  type Fetched,
  type FetchedRow,
  type FetchFilter,
  type FetchTimes,
  fetchIndexed,
  fetchOrder,
  matchedTerms,
  partitionOf,
  sealedIn,
  TEXT_INDEX_FETCH_DEFAULT,
  termComponents,
  totalFromHits,
  wordTerms,
} from "./text-index.ts";
import { withholdRowsReached } from "./withhold-table.ts";
import { checkCall } from "./write.ts";

/** `items` with their content at the snapshot, those it held none for left out, in order. */
function withContents(reach: Reach, items: readonly MemoryItem[]) {
  const held = reach.contents(items.map((i) => i.id));
  return items.flatMap((i) =>
    held.has(i.id) ? [{ id: i.id, content: held.get(i.id) as MemoryItem["content"] }] : [],
  );
}

/**
 * The candidates matching the query text, in match order, with the share of
 * query terms each contains when the plane matched it itself; undefined when
 * the query has no terms. With store search the store is asked about
 * `scopes` only, the reader's readable member scopes, and orders those hits;
 * an item the reader reaches only through a grant is matched by the plane
 * over the projection, as on a store without search, so items the reader
 * cannot reach never compete with it for a capped hit list (finding N1).
 */
export async function matching(
  deps: PlaneDeps,
  reach: Reach,
  scopes: readonly string[],
  text: string | undefined,
  store?: { view?: StoreView | undefined; at: string },
): Promise<Match | undefined> {
  const { adapter } = deps;
  const query = text ?? "";
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return undefined;
  if (!adapter.search) {
    const share = termShare(withContents(reach, reach.items), terms);
    return { order: [...share.keys()], share };
  }
  const inScope = new Set(reach.items.filter((i) => scopes.includes(i.scope)).map((i) => i.id));
  // Card GV59d3: over a store that says what changed, its rule over the plane's
  // own copies (store-hits.ts); the same hits in the same order.
  const hits =
    scopes.length === 0
      ? []
      : adapter.survey === undefined
        ? await adapter.search(query, [...scopes])
        : await storeHits(deps, reach, scopes, inScope, query, store?.view, store?.at);
  // A hit whose store record no longer holds the projected content (an edit
  // adoption denied while the plane kept the version it approved; review fix
  // pass 2 of PR #58, N-1) matched text the plane never admitted: that item
  // is matched by the plane over its own content instead. Only the items the
  // store hit are read whole and hashed (card GV3), not every item reached.
  // The hits' contents at the snapshot, in one look.
  reach.contents(hits.filter((h) => inScope.has(h.id)).map((h) => h.id));
  // What the store matched, by its strict content hash, each in-scope hit in
  // the store's order (card GV49: the second look reads it, items.ts restate).
  const hitHash = new Map<string, string>();
  const diverged = new Set<string>();
  for (const h of hits) {
    if (!inScope.has(h.id)) continue;
    const hash = strictContentHash(h.content);
    if (!hitHash.has(h.id)) hitHash.set(h.id, hash);
    if (reach.hashOf(h.id) !== hash) diverged.add(h.id);
  }
  const share = termShare(
    withContents(
      reach,
      reach.items.filter((i) => !inScope.has(i.id) || diverged.has(i.id)),
    ),
    terms,
  );
  const order = [
    ...new Set(hits.map((i) => i.id).filter((id) => inScope.has(id) && !diverged.has(id))),
  ];
  return { order: [...order, ...share.keys()], share, hits: hitHash };
}

/**
 * Refuses a narrowing (ReadQuery.within, card TW6) no read can honour: it
 * names neither scopes nor an owner, or a scope, owner or class that is not
 * one, so a malformed call never reads more than it asked for.
 */
function checkWithin(within: unknown): void {
  const fail = (why: string) => {
    throw new InvalidCallError(`Plane.read: invalid within: ${why}`);
  };
  if (within === null || typeof within !== "object" || Array.isArray(within))
    fail("expected an object");
  const w = within as Record<string, unknown>;
  for (const k of Object.keys(w))
    if (!["scopes", "owner", "classes", "origins", "held", "admitted", "logOwner"].includes(k))
      fail(`unknown field ${k}`);
  if (w.scopes === undefined && w.owner === undefined) fail("give scopes, an owner, or both");
  if (
    w.scopes !== undefined &&
    (!Array.isArray(w.scopes) || w.scopes.some((x) => !Scope.safeParse(x).success))
  )
    fail("scopes must be a list of scopes");
  if (w.owner !== undefined && !SoundId.safeParse(w.owner).success)
    fail("owner must be a principal");
  if (
    w.classes !== undefined &&
    (!Array.isArray(w.classes) || w.classes.some((x) => !MemoryClass.safeParse(x).success))
  )
    fail("classes must be a list of classes");
  for (const k of ["origins", "held", "admitted", "logOwner"])
    if (w[k] !== undefined && typeof w[k] !== "boolean") fail(`${k} must be true or false`);
  // A held candidate is never admitted, so the two cannot be asked together.
  if (w.admitted === true && w.held === true) fail("admitted and held exclude each other");
  // The owner named in the log (card TW13) needs an owner to name.
  if (w.logOwner === true && w.owner === undefined) fail("logOwner needs an owner");
}

/** Whether an item is one a narrowed read keeps (ReadWithin). */
function withinMatches(within: ReadWithin, item: MemoryItem): boolean {
  const kept =
    (within.scopes?.includes(item.scope) ?? false) ||
    (within.owner !== undefined && item.owner === within.owner);
  return kept && (within.classes === undefined || within.classes.includes(item.class));
}

/** The reason's clause naming what a narrowed read was narrowed by, never a value. */
function withinWords(within: ReadWithin): string {
  const parts = [
    ...(within.scopes === undefined ? [] : ["scope"]),
    ...(within.owner === undefined ? [] : ["owner"]),
    ...(within.classes === undefined ? [] : ["class"]),
    ...(within.admitted === true ? ["admitted"] : []),
  ];
  return parts.length === 1
    ? (parts[0] as string)
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/**
 * Plane.readById (card E8.14): the read below restricted to the projected
 * item under `itemId`, with no query text. A malformed id is refused with
 * InvalidCallError before the log is touched, as a malformed actor or time is.
 */
export async function readOne(
  deps: PlaneDeps,
  actor: Actor,
  itemId: string,
  query: Omit<ReadQuery, "text">,
): Promise<ReadResult> {
  checkCall(actor, query?.at, "readById");
  if (!Id.safeParse(itemId).success)
    throw new InvalidCallError(
      `Plane.readById: invalid item id ${JSON.stringify(itemId)}; expected a UUIDv7`,
    );
  return filteredRead(
    deps,
    actor,
    {
      at: query.at,
      valid_at: query.valid_at,
      ...(query.purpose === undefined ? {} : { purpose: query.purpose }),
    },
    itemId,
  );
}

/**
 * Whether the item under a by-id read's id is a candidate (E8.14-1): it is in
 * a scope the reader may read, or the read filter admits it through a grant.
 */
function byIdCandidate(
  policy: PlaneDeps["policy"],
  actor: Actor,
  item: MemoryItem,
  at: string,
  validAt: string,
): boolean {
  return (
    readableScope(policy, actor, item.scope) ||
    evaluateRead(policy, actor, item, at, validAt).admitted
  );
}

/** The fetch's limit M of a plane built with the text index (card GV5), before any deadline. */
function fetchLimit(deps: PlaneDeps): number {
  const r = deps.retrieval;
  return r?.pipeline === "index" ? (r.fetch ?? TEXT_INDEX_FETCH_DEFAULT) : TEXT_INDEX_FETCH_DEFAULT;
}

/** More items than a log can hold, and small enough for either backend's LIMIT. */
const NO_FETCH_LIMIT = 2 ** 31 - 2;

/**
 * Card GV7: the fetch's limit M under a deadline, from the time left when
 * the fetch starts: DEADLINE_FETCH_PER_MS candidates for each millisecond
 * left, whole, at most the plane's own limit, 0 when no time is left. The
 * rate is proposed, for card GV2's cells to calibrate (a decision entry of
 * card GV7): at the default limit of 1,000 a deadline of 20 ms left fetches
 * in full, 10 ms half and 5 ms a quarter.
 */
export const DEADLINE_FETCH_PER_MS = 50;

export function deadlineFetchLimit(limit: number, leftMs: number): number {
  if (!(leftMs > 0)) return 0;
  return Math.min(limit, Math.floor(leftMs * DEADLINE_FETCH_PER_MS));
}

/**
 * Whether a rule's ttl (the policy's retention for the item's scope level
 * and class, from its valid_from) has run out at `at` (card GV7): the one
 * part of an item's liveness its columns do not hold. Its own ttl is a
 * column (ttl_expires), which the fetch judges itself.
 */
function ruleTtlPassed(policy: PlaneDeps["policy"], row: FetchedRow, at: string): boolean {
  const ttl = retentionRule(policy, row.scope, row.class as MemoryItem["class"])?.ttl ?? null;
  if (ttl === null) return false;
  const end = addSeconds(row.valid_from, ttl);
  return end !== null && compareTimestamps(end, at) <= 0;
}

/** What a guard's fetch on the text index offers (indexCandidates). */
interface IndexedCandidates {
  items: MemoryItem[];
  cut: boolean;
  /** Whether a deadline left granted items unexamined (card GV59d1), so that a match may have been. */
  late: boolean;
  hits: ReadonlyMap<string, number>;
}

/**
 * What a question with no indexed word offers a guard on the text index: no
 * candidate, and no cut, since it asked for nothing (card GV35's second
 * review). Card GV5 answered it with every item in reach, as a read without
 * terms answers; since card GV35 a guard is asked whole prompts nobody chose
 * to ask, and "why?" or "do it" then put the ten latest memories, on
 * anything, in the model's prompt, and read the whole reach past any
 * deadline to choose them.
 */
const NOTHING_ASKED: IndexedCandidates = { items: [], cut: false, late: false, hits: new Map() };

/**
 * A guard's candidates on a plane built with the text index (card GV5,
 * text-index.ts), under the log's lock, in id order: the items of `pool`
 * holding a word of the question, in the fetch's order (text-index.ts
 * fetchOrder: live first, then most words held, then the latest valid_from
 * as an instant, then id), the first `limit`; `cut` says whether a live
 * matching item of the pool was left out, which the guard's reason states.
 * Live is what the read filter admits (card GV7, card GV52's points): for an
 * item of a readable scope, active, within its own and its rule's ttl at
 * `times.at` and within its validity window at `times.validAt`, so an item
 * the filter will refuse takes no place of the cut; for an item the plane
 * matches (below), `admits`, the read filter itself, a grant's class and
 * expiry included.
 * The index is asked about the reader's readable member `scopes` only, so no posting
 * of an item in another scope is read; an item of the pool reached through a
 * grant outside those scopes, and one whose stored content is sealed (so the
 * index holds no word of it), is matched by the plane over its content and
 * ordered with the rest. An item the index returns that the pool does not
 * hold (one withheld from the reader, card TW11) is dropped after the fetch,
 * and so is the place a rule's ttl takes from an item the fetch's columns
 * call live: the fetch is asked again for as many more, until it has one
 * live item more than `limit`, has run out, or reaches an item its columns
 * call not live (after which none is live), so the candidates are the first
 * `limit` of the pool's own matches whatever another actor withholds. The
 * fetch asks for one more than `limit`, so a cut is known; a limit of 0 (a
 * deadline with no time left, card GV7) offers nothing and still knows. It is
 * never called for a question with no indexed word (common words or symbols
 * alone), which offers nothing (NOTHING_ASKED above).
 *
 * Card GV51: the pool is asked by id (`pool.some`), about the fetch's rows
 * (`pool.kept`) and for the items a grant reaches (`pool.outside`), never
 * listed, so with the pool of a guard's hits (hits.ts reachByHits, card
 * GV59d1) the work grows with the fetch, the granted and the sealed items, not
 * with the reach. The chosen items come in the pool's order, as before, an
 * item the index gave by the columns the filter and the rank read, and `hits`
 * gives each the number of distinct question words it holds (the fetch's
 * count, or the plane's own for an item matched over its content), which the
 * ranking adds.
 */
function indexCandidates(
  deps: Pick<PlaneDeps, "db" | "policy">,
  pool: Pool,
  scopes: readonly string[],
  words: readonly string[],
  limit: number,
  times: FetchTimes,
  wholeOf: (items: readonly MemoryItem[]) => MemoryItem[],
  admits: (item: MemoryItem) => boolean,
  clear?: ClearSql,
  own?: readonly MemoryItem[],
  examined?: number,
): IndexedCandidates {
  const { db, policy } = deps;
  // Card GV10: the index is asked about the partitions (scope, class and
  // stated label, text-index.ts partitionOf) the readable member scopes hold,
  // read from item_counts (keyed by label since migration 21: a seek, one row
  // per partition, never the reach), and under clearance only those whose
  // items are cleared for this reader as another's reader, the condition in
  // the statement, so a partition of items above its clearance is never read
  // and no row read tells of one. The asker's own items in a partition it is
  // not cleared for (sought by the owner index, the condition again in the
  // statement) are matched over their content instead, since that partition
  // holds others' items too. A guard naming an audience (card GV34) gives
  // them as `own`, every recipient's, with `scopes` and `clear` its own.
  const partitions = partitionsIn(db, scopes, clear).map(partitionOf).sort();
  // Card GV21: the next guard of these scopes prefetches its fetch by them.
  notePartitions(db, scopes, clear, partitions);
  const { items: beside, late } = pool.byContent(scopes, examined, clear, own);
  const byContent = new Map<string, MemoryItem>(beside.map((i) => [i.id, i] as const));
  const found = new Map<string, Fetched>();
  // What each find is judged and ranked by: an item matched over its content
  // whole, one the index gave by its columns.
  const offered = new Map<string, MemoryItem>();
  for (const i of wholeOf([...byContent.values()])) {
    const hits = matchedTerms(i.content, words).length;
    if (hits === 0) continue;
    found.set(i.id, { id: i.id, hits, live: admits(i), valid_from: i.valid_from });
    offered.set(i.id, i);
  }
  for (let m = limit + 1; ; ) {
    const got = fetchIndexed(db, partitions, words, m, times, pool.only);
    const kept = pool
      .kept(got)
      .map((g) => ({ ...g, live: g.live && !ruleTtlPassed(policy, g, times.at) }));
    const live = kept.filter((g) => g.live).length;
    // Past the last live match only the count of what the filter refuses is
    // left to fill, and what the pool does not hold takes no place of that
    // either (card GV59d1: it did, so `filtered` moved with items kept from
    // the asker when its matches passed the limit).
    if (got.length < m || live > limit || (got.at(-1)?.live !== true && kept.length >= limit)) {
      for (const g of kept) {
        found.set(g.id, g);
        if (!offered.has(g.id)) offered.set(g.id, g.item);
      }
      break;
    }
    m += got.length - live;
  }
  const ordered = [...found.values()].sort(fetchOrder);
  const chosen = ordered.slice(0, limit);
  // Live items come first, so the first one left out is live exactly when a
  // cut left out an item the read filter would admit; items it would refuse
  // beyond the limit are no cut (card GV5's final review, point 1; card GV7).
  return {
    items: pool.inOrder(
      chosen.map((f) => f.id),
      offered,
    ),
    cut: late || ordered[limit]?.live === true,
    late,
    hits: new Map(chosen.map((f) => [f.id, f.hits] as const)),
  };
}

/**
 * A guard's pool on the text index (card GV51): asked about the fetch's rows,
 * by id, for the items outside the readable scopes, and for chosen ids in its
 * own order; never listed whole.
 */
interface Pool {
  /** Those of the fetch's `rows` the pool holds, in their order. */
  kept(rows: readonly FetchedRow[]): readonly FetchedRow[];
  /** What the fetch keeps out, in its statement. */
  readonly only?: FetchFilter;
  /** The items to match over their content beside the index's, asked about `scopes`; whether a deadline's bound left any unexamined. */
  byContent(
    scopes: readonly string[],
    examined: number | undefined,
    clear: ClearSql | undefined,
    own: readonly MemoryItem[] | undefined,
  ): { items: readonly MemoryItem[]; late: boolean };
  /** The items under `ids` (each in the pool, each in `offered`), in the pool's order. */
  inOrder(ids: readonly string[], offered: ReadonlyMap<string, MemoryItem>): MemoryItem[];
}

/** A pool over a list: what indexCandidates read before card GV51, and still does over card GV3's oracle reads. */
function listPool(db: PlaneDeps["db"], items: readonly MemoryItem[]): Pool {
  let byId: Map<string, MemoryItem> | undefined;
  const map = () => {
    byId ??= new Map(items.map((i) => [i.id, i] as const));
    return byId;
  };
  return {
    kept: (rows) => rows.filter((r) => map().has(r.id)),
    byContent: (scopes, _examined, clear, own) => {
      const readable = new Set(scopes);
      const above = own ?? (clear === undefined ? [] : ownUncleared(db, clear, scopes));
      const ids = [...sealedIn(db, scopes), ...above.map((o) => o.id)];
      return {
        items: [
          ...items.filter((i) => !readable.has(i.scope)),
          ...ids.flatMap((id) => map().get(id) ?? []),
        ],
        late: false,
      };
    },
    inOrder: (ids) => {
      const chosen = new Set(ids);
      return items.filter((i) => chosen.has(i.id));
    },
  };
}

/**
 * A pool over a guard's hits (card GV51's, by card GV59d1's lookup): the reach
 * is in id order, which for the projection's ids is their code-unit order
 * (items.ts), so chosen ids sorted so are in the pool's order, and no list of
 * the reach is read or built.
 */
function hitPool(lookup: HitLookup, only: FetchFilter): Pool {
  return {
    only,
    kept: (rows) => {
      const reached = new Map(lookup.among(rows.map((r) => r.item)).map((i) => [i.id, i]));
      return rows.flatMap((r) => {
        const item = reached.get(r.id);
        return item === undefined ? [] : [{ ...r, item }];
      });
    },
    byContent: (scopes, examined) => lookup.byContent(scopes, examined),
    inOrder: (ids, offered) => [...ids].sort(byCode).flatMap((id) => offered.get(id) ?? []),
  };
}

/** The five stages of a read a guard times (card GV1, plan section 5), in order. */
export const READ_STAGES = ["resolve", "fetch", "filter", "rank", "record"] as const;
export type ReadStage = (typeof READ_STAGES)[number];

/**
 * What Plane.guard (card GV1, plane/guard.ts) asks of the read below; a plain
 * read passes none, and then runs exactly the statements it ran before the
 * card. `mark` is called at the end of each stage, in READ_STAGES order: the
 * reader's reach resolved, the candidates fetched, the read filter run, the
 * admitted items ranked and capped, and the read event and its explanation
 * rows committed. `cap`, when given, keeps the first `cap` ranked admitted
 * items, before the explanation rows are written, and the event's reason
 * then names the guard (formatReadReason's `guard`). `candidates` (card
 * GV40), distinct item ids in an external retriever's order, makes the read
 * one over those ids alone, ranked in that order (see the module comment);
 * the reason then names how many were proposed and admitted.
 */
export interface ReadHooks {
  mark?: (stage: ReadStage) => void;
  cap?: number;
  candidates?: readonly string[];
  /**
   * Card GV7: a guard's deadline, as the milliseconds it has left on the
   * plane's injected timer. Read before the lock (the wait's bound: none
   * left, or the lock not taken in time, throws DeadlineMissError and
   * records nothing), when the fetch starts (its limit on the text index,
   * deadlineFetchLimit) and before each admitted candidate is ranked (the
   * rank stops when none is left). The filter never reads it.
   */
  left?: () => number;
  /** Card GV7: told what the decision fetched and ranked, once it has ranked. */
  report?: (r: RankReport) => void;
  /**
   * Card GV34: a guard's audience (plane/guard.ts): its members, resolved
   * once before the lock (policy/audience.ts audienceReach) and applied to
   * the reach under it (items.ts), and its size and digest, which the read
   * event's reason records.
   */
  audience?: { actors: readonly Actor[]; size: number; digest: string };
  /**
   * Card GV7's why-not for a guard (explain-absent.ts): shown the decision's
   * candidates, each with the read filter's decision, and the ids it would
   * return, once it has ranked.
   */
  observe?: (o: DecisionView) => void;
  /**
   * Card GV24: the read is a viewer's for view as (plane/view-as.ts); its
   * reason names the actor viewed (formatReadReason's `viewing`). A read
   * passes it with no cap, so it stays a plain read in every other respect
   * but its match on a plane built with the text index, which is a guard's
   * without the guard's fetch limit (card GV67).
   */
  viewing?: Viewing;
  /**
   * Card GV24: the decision is view as's own, over items the viewer read
   * (`candidates`), for an actor the viewer described, and is recorded
   * nowhere (decideUnrecorded). These are the scopes of those items: only
   * their persons' withhold rows are read, never those of the scopes and
   * grants the described actor holds elsewhere, and its reach is not counted,
   * so the work says nothing of either (view-as-parity.test.ts).
   */
  viewedScopes?: readonly string[];
}

/**
 * What a decision decided, for an explanation of it (card GV7;
 * ReadHooks.observe). On the text index a candidate not returned is given by
 * its columns, with no content (card GV59d1).
 */
export interface DecisionView {
  candidates: readonly { item: MemoryItem; decision: ReturnType<typeof evaluateRead> }[];
  /** The admitted items ranked, in rank order, before the cap: under the core pipeline with a limit, those within it. */
  ranked: readonly string[];
  shown: readonly string[];
  indexed: boolean;
  words: readonly string[];
}

/**
 * What a guard's decision fetched and ranked (card GV7): `fetched`, the
 * candidates (the read event's count); `admitted`, those the read filter let
 * through; `ranked`, those of them ranked before the deadline (all without
 * one); `fetchCut`, whether the fetch on the text index left out a live
 * match, at the limit `fetchLimit` it used, lower than the plane's own
 * exactly when `byDeadline`.
 */
export interface RankReport {
  fetched: number;
  admitted: number;
  ranked: number;
  fetchCut: boolean;
  fetchLimit: number | null;
  byDeadline: boolean;
}

/**
 * Card GV7: a guard's deadline passed before it took the log's lock, or the
 * lock was not taken in the time left. Nothing was decided or recorded; the
 * guard answers an empty context (plane/guard.ts).
 */
export class DeadlineMissError extends Error {
  override readonly name = "DeadlineMissError";
}

export async function filteredRead(
  deps: PlaneDeps,
  actor: Actor,
  query: ReadQuery,
  only?: string,
  hooks?: ReadHooks,
): Promise<ReadResult> {
  try {
    return await readOnce(deps, actor, query, only, hooks, true);
  } catch (e) {
    // A principal snapshot refused under the lock (card GV4): the read's
    // transaction appended nothing; it runs again whole, its reach read
    // afresh and the store searched again, so a guard's marks are the second
    // attempt's and its resolve time includes the first (plane/guard.ts).
    if (!(e instanceof StaleSnapshotError)) throw e;
    return readOnce(deps, actor, query, only, hooks, false);
  }
}

async function readOnce(
  deps: PlaneDeps,
  actor: Actor,
  query: ReadQuery,
  only: string | undefined,
  hooks: ReadHooks | undefined,
  snapshots: boolean,
): Promise<ReadResult> {
  if (sendsAhead(deps, query, only, hooks)) return lockedGuard(deps, actor, query, hooks);
  const prepared = await prepareRead(deps, actor, query, only, hooks, snapshots);
  // Everything from here runs in one synchronous transaction, which holds
  // the log's write lock (see decideRead): the decision, then its record.
  // Card GV7: under a deadline the wait for that lock is bounded by the time
  // left; none left, or the lock not taken in it, decides and records nothing.
  const left = hooks?.left?.();
  if (left !== undefined && !(left > 0)) throw new DeadlineMissError();
  let result: ReadResult;
  try {
    result = deps.db.transaction(
      () => decideRead(deps, prepared).record(),
      left === undefined ? undefined : { waitMs: left },
    );
  } catch (e) {
    if (left !== undefined && e instanceof DbLockWaitError) throw new DeadlineMissError();
    throw e;
  }
  // The record stage ends when the transaction has committed (plan rule 5).
  hooks?.mark?.("record");
  return result;
}

/**
 * Card GV59d1: whether a read finds its candidates by the text index and asks
 * its reach only about them (hits.ts reachByHits): a guard with no
 * retriever's candidates, or a viewer's read for view as (card GV67), on a
 * plane built with the index. Under card GV3's oracle reads
 * (projection-seam.ts) such a guard lists its reach as they give it.
 */
function asksHits(
  deps: PlaneDeps,
  query: ReadQuery,
  only: string | undefined,
  hooks: ReadHooks | undefined,
): boolean {
  return (
    deps.retrieval?.pipeline === "index" &&
    only === undefined &&
    hooks?.candidates === undefined &&
    (hooks?.cap !== undefined || hooks?.viewing !== undefined) &&
    query.within === undefined &&
    projectionOverride(deps.db)?.reach === undefined
  );
}

/**
 * Card GV21: whether a guard on the text index sends the reads it will make
 * under the log's lock with the begin (lockedGuard, prefetch.ts): on a backend
 * that pays a round trip per statement (Db.prefetch). Such a guard searches no
 * store and reads nothing before the lock, so nothing of it needs the time
 * outside it; since card GV59d1 that holds of an asker's first guard too, and
 * of the one after a write. A plain read, a read by id, a guard over
 * candidates and one on another backend run as before.
 */
function sendsAhead(
  deps: PlaneDeps,
  query: ReadQuery,
  only: string | undefined,
  hooks: ReadHooks | undefined,
): boolean {
  return (
    deps.db.prefetch !== undefined &&
    hooks?.cap !== undefined &&
    asksHits(deps, query, only, hooks) &&
    query.valid_at === undefined &&
    purposeProblem(deps.policy, query.purpose) === null
  );
}

/** The access time a read would be judged at, guessed from the head this handle last read (card GV21). */
function guessedAccess(db: PlaneDeps["db"], requested: string): string {
  const max = heads.get(db)?.max;
  return max !== undefined && compareTimestamps(max, requested) > 0 ? max : requested;
}

/**
 * Card GV21: a guard whose reads are sent ahead (sendsAhead): the reads its
 * decision and its record make sent with the begin, then the read whole in
 * one transaction. The answer is the one readOnce gives: the same statements
 * decide it, only their round trips differ.
 */
function lockedGuard(
  deps: PlaneDeps,
  actor: Actor,
  query: ReadQuery,
  hooks: ReadHooks | undefined,
): ReadResult {
  const { db, policy } = deps;
  const left = hooks?.left?.();
  if (left !== undefined && !(left > 0)) throw new DeadlineMissError();
  const words = wordTerms(query.text ?? "");
  const clear = clearSqlOf(policy, actor, query.purpose);
  const guessed = guessedAccess(db, query.at);
  db.prefetch?.(
    guardReads(db, {
      scopes: readableScopes(policy, actor),
      clear,
      reach: hitsStatements(db, policy, actor, {
        at: guessed,
        words,
        clear,
        examined: left === undefined ? undefined : grantsExamined(left),
      }),
      only: heldFromFetch(db, actor.id, guessed, readableScopes(policy, actor)),
      words,
      limit: fetchLimit(deps) + 1,
      times: { at: guessed, validAt: query.at },
    }),
  );
  let result: ReadResult;
  try {
    result = db.transaction(
      () => decideRead(deps, prepareReadSync(deps, actor, query, undefined, hooks, true)).record(),
      left === undefined ? undefined : { waitMs: left },
    );
  } catch (e) {
    if (left !== undefined && e instanceof DbLockWaitError) throw new DeadlineMissError();
    throw e;
  }
  hooks?.mark?.("record");
  return result;
}

/**
 * Card GV7's why-not for a guard: the read's decision with `hooks` (a
 * guard's cap, and `observe`), under the log's lock, never recorded, so no
 * event is appended; a principal snapshot refused under the lock decides
 * again from a fresh reach, as filteredRead does.
 */
export async function decideUnrecorded(
  deps: PlaneDeps,
  actor: Actor,
  query: ReadQuery,
  hooks: ReadHooks,
): Promise<void> {
  for (const snapshots of [true, false]) {
    const prepared = await prepareRead(deps, actor, query, undefined, hooks, snapshots);
    try {
      deps.db.transaction(() => {
        decideRead(deps, prepared);
      });
      return;
    } catch (e) {
      if (!(e instanceof StaleSnapshotError) || !snapshots) throw e;
    }
  }
}

/**
 * A read made ready to decide (card GV6): its checked call, the reader's
 * reach from its principal snapshot, and the store's hits, all read before
 * the log's lock. decideRead takes it from there.
 */
export interface PreparedRead {
  readonly actor: Actor;
  readonly query: ReadQuery;
  readonly only: string | undefined;
  readonly hooks: ReadHooks | undefined;
  readonly requested: string;
  readonly validAt: string;
  readonly within: ReadWithin | undefined;
  readonly proposed: readonly string[] | undefined;
  readonly spellings: readonly string[];
  readonly resolved: ReturnType<typeof resolvePrincipal> | undefined;
  readonly reach: Reach | undefined;
  readonly scopes: readonly string[];
  readonly core: boolean;
  readonly indexed: boolean;
  /** Whether the reach is asked only about the index's hits, under the lock (asksHits, card GV59d1); `resolved` is then undefined. */
  readonly hits: boolean;
  readonly terms: ReturnType<typeof queryTerms>;
  readonly words: ReturnType<typeof wordTerms>;
  readonly searched: Awaited<ReturnType<typeof matching>> | undefined;
  /** The reader's clearance as the reach's statements apply it (card GV10); undefined without the filter. */
  readonly clear: ClearSql | undefined;
  /** A guard's audience, resolved (card GV34); undefined without one. */
  readonly audience: AudienceReach | undefined;
}

/**
 * A read decided and not yet recorded (card GV6): `at` is the access time it
 * was decided at, and `record` appends its read event and explanation rows
 * and returns what the reader is shown. Call `record` in a transaction, on a
 * log no event but reads has reached since the decision, and none of whose
 * reads moved `at` (plane/batch.ts checks both); readOnce calls it in the
 * transaction that decided.
 */
export interface DecidedRead {
  readonly at: string;
  readonly requested: string;
  record(): ReadResult;
}

/** The part of a read before the lock (card GV6: shared by the single read and the batch). */
export async function prepareRead(
  deps: PlaneDeps,
  actor: Actor,
  query: ReadQuery,
  only: string | undefined,
  hooks: ReadHooks | undefined,
  snapshots: boolean,
): Promise<PreparedRead> {
  const prepared = prepareReadSync(deps, actor, query, only, hooks, snapshots);
  const { core, indexed, reach, scopes } = prepared;
  if (core || indexed || reach === undefined) return prepared;
  const store = { view: query.store, at: query.at };
  return { ...prepared, searched: await matching(deps, reach, scopes, query.text, store) };
}

/**
 * The part of a read before the lock but the store's search (card GV21: a
 * guard on the text index, which searches no store, may run it under the
 * lock, lockedGuard).
 */
function prepareReadSync(
  deps: PlaneDeps,
  actor: Actor,
  query: ReadQuery,
  only: string | undefined,
  hooks: ReadHooks | undefined,
  snapshots: boolean,
): PreparedRead {
  const { db, policy } = deps;
  checkCall(actor, query?.at, only === undefined ? "read" : "readById");
  const requested = query.at;
  // The time validity windows are judged at (card RV5, findings RV-SRF-2
  // and RV-CORE-3): the reader's `valid_at` when it names one, else the time
  // it asked to read at. Access (status, ttl, grants), scoring and the
  // event's ts are judged at accessTime below, never before the log's head.
  if (query.valid_at !== undefined)
    checkCall(
      actor,
      query.valid_at,
      only === undefined ? "read (valid_at)" : "readById (valid_at)",
    );
  const validAt = query.valid_at ?? requested;
  const within = query.within;
  if (within !== undefined) checkWithin(within);
  // Card GV10: a purpose is one the policy lists, or the read is refused
  // before the log is touched.
  const purposeWrong = purposeProblem(policy, query.purpose);
  if (purposeWrong !== null)
    throw new InvalidCallError(
      `Plane.${hooks?.cap !== undefined ? "guard" : only === undefined ? "read" : "readById"}: invalid purpose: ${purposeWrong}`,
    );
  // A guard's candidates (card GV40), in the retriever's order.
  const proposed = hooks?.candidates;
  const byIds = only !== undefined || proposed !== undefined;
  // Matched by spelling (card GV52's fix pass and its fix round 2): each
  // proposal is sought in its given spelling, in lower case and in upper
  // case, keys of one primary-key seek, and is answered by one item at most:
  // the one stored under its exact spelling if the reader may read it, else
  // the lower-case one, else the upper-case one (chosen under the lock
  // below). Two items whose ids differ only in case are two items, so a
  // proposal never brings both, admitted never exceeds proposed, and an id
  // stored in mixed case is reached only by its own spelling.
  const spellings =
    proposed === undefined
      ? []
      : [...new Set(proposed.flatMap((p) => [p, p.toLowerCase(), p.toUpperCase()]))];
  // The items the reader reaches, by the projection's indexes (card GV3,
  // items.ts reachOf), as the log stood at its last event: an event after it
  // is one the lock's second look reads again. A by-id read, and a guard
  // over candidates, reads its items under the lock and needs no snapshot.
  // Card GV4: the reach comes from the reader's principal snapshot
  // (plane/principal.ts) while no event that can change reach has appended
  // since it was built, and is read and kept otherwise; under the lock its
  // key is checked again.
  // Card GV10: under clearance the reach's statements hold only what the
  // reader is cleared for, for the read's purpose (policy/clearance.ts
  // ClearSql), so its rows never move with items above that clearance.
  const clear = clearSqlOf(policy, actor, query.purpose);
  // Card GV34: what the audience's members read, and the lowest clearance
  // among the recipients, once per call and before the lock.
  const audience =
    hooks?.audience === undefined
      ? undefined
      : audienceReach(policy, actor, hooks.audience.actors, query.purpose, (n) => {
          reachWork(db).judged += n;
        });
  // Card GV7's review (its second finding): when the looks at reach taken
  // before the lock disagree (writes landing between them) the reach is read
  // under the log's lock, and a guard's deadline bounds that wait too; none
  // left, or the lock not taken in it, decides and records nothing, as for
  // the read's own lock below.
  // Card GV59d1: a guard on the text index resolves nothing here.
  const hits = asksHits(deps, query, only, hooks);
  const left = hooks?.left;
  let resolved: PreparedRead["resolved"];
  try {
    resolved =
      byIds || hits
        ? undefined
        : snapshots
          ? resolvePrincipal(db, policy, actor, clear, left, audience !== undefined)
          : {
              reach: reachOf(db, policy, actor, clear, left, audience !== undefined),
              scopes: readableScopes(policy, actor),
            };
  } catch (e) {
    if (left !== undefined && e instanceof DbLockWaitError) throw new DeadlineMissError();
    throw e;
  }
  const reach = resolved?.reach;
  // The readable scopes the actor belongs to: the store is never asked about
  // any other scope, not even one a grant reaches into (finding N1).
  const scopes = resolved?.scopes ?? readableScopes(policy, actor);
  if (!hits) hooks?.mark?.("resolve");
  // A by-id read, and a guard over candidates, neither searches the store
  // nor runs the core pipeline.
  const core = !byIds && deps.retrieval?.pipeline === "core";
  // Card GV5: a guard (a read with a cap) on a plane built with the text
  // index finds its candidates by it, under the lock below; a plain read,
  // with or without the option, is the read it always was, and a guard over
  // a retriever's candidates (card GV40) reads those ids alone. Card GV67: so
  // does a viewer's read for view as, which asks what a guard would be given
  // for the question, so it is matched as that guard is.
  const indexed =
    !byIds &&
    (hooks?.cap !== undefined || hooks?.viewing !== undefined) &&
    deps.retrieval?.pipeline === "index";
  const terms = queryTerms(query.text);
  const words = indexed ? wordTerms(query.text ?? "") : [];
  // The store's search, when the read makes one, is prepareRead's.
  const searched = undefined;
  return {
    actor,
    query,
    only,
    hooks,
    requested,
    validAt,
    within,
    proposed,
    spellings,
    resolved,
    reach,
    scopes,
    core,
    indexed,
    hits,
    terms,
    words,
    searched,
    clear,
    audience,
  };
}

/**
 * The read's decision, in a transaction or a read snapshot (card GV6): no
 * statement it runs writes; `record` writes.
 */
export function decideRead(deps: PlaneDeps, prepared: PreparedRead): DecidedRead {
  const { db, policy, newId } = deps;
  const {
    actor,
    query,
    only,
    hooks,
    requested,
    validAt,
    within,
    proposed,
    spellings,
    resolved,
    reach,
    scopes,
    core,
    indexed,
    hits,
    terms,
    words,
    searched,
    clear,
    audience,
  } = prepared;
  // Everything from here runs in one synchronous transaction, which holds
  // the log's write lock (BEGIN IMMEDIATE on SQLite, the advisory lock on
  // Postgres). A read is not in the write queue, and its snapshot is older
  // than the store search it awaited, so an offboarding, in this process or
  // another sharing the log, may have erased items since (reviews of PR #41,
  // cards E2.2 and E9.7), and a store that refused the delete may even have
  // had the record adopted again under the same id with new content. Under
  // the lock the projection is read again, whole, and the read filter,
  // scoring, ranking and the read limit run over that projection, never the
  // snapshot: an erasure and an adoption commit under the same lock, so the
  // result, the event and its explanation rows are those of the read run
  // serially after every write committed before the lock was taken, and no
  // erased content is returned, ranked against, counted or recorded. The
  // store search and the plane's term shares ran on the snapshot's content,
  // so a hit or share counts only for an item whose content is unchanged
  // since; an item whose content changed or that is new is matched by the
  // plane over its current content (final recheck of PR #41).
  //
  // Card GV3: the projection is read again under the lock only where it can
  // differ from the snapshot. Every change to an item is an event naming it,
  // appended under this lock (events.ts project), so the items the events
  // after the snapshot's last one name are read again, each kept as it
  // stands now, an erased one gone, and the rest of the snapshot stands as
  // read (items.ts reachOf). A hit or share stands only for an item whose
  // content is what it was at the snapshot, which for an item an event named
  // since is the content the log says it held then. The guarantee is the one
  // above: the read runs over the projection as every write committed before
  // the lock left it. A by-id read reads its one item under the lock, and
  // counts what the reader reaches from the projection's counts. An item in
  // a scope the reader may read is read whole only when the read needs it
  // whole: a store hit, a candidate, an item a narrowing or a held list asks
  // about (review of card GV3, its speed work).
  //
  // Card GV6: a batch of guards (plane/batch.ts) runs this decision inside a
  // read snapshot instead (Db.snapshot), outside the lock, and records it
  // under the lock only when no event but reads has appended since the
  // snapshot and none moved its access time; the guarantee above then holds
  // of the batch's record as it holds of a single read's.
  // A reach served from a principal snapshot stands only while its key
  // does (card GV4): checked first, before anything is decided or appended.
  if (resolved !== undefined) confirmUnderLock(db, resolved);
  // Under the log's lock: the head cannot move before this read is appended.
  const at = accessTime(db, requested);
  // An item a withhold in force keeps from this reader (card TW11) is out
  // of its reach, as an item never granted to it: not a candidate, not
  // counted as filtered, its id answered as unknown. With no withhold in
  // force `withheld` is undefined and `live` is what it always was. Only
  // the rows of the persons whose scope the reader's reach touches are
  // read (card GV8), never a withhold of an item out of its reach. Stated
  // and not claimed (card GV8's review): of a person reached only through
  // grants every facet row and the pause are read whatever they cover, so
  // rows read move with their number (at most WITHHOLD_LIMIT), and a
  // narrowed read reads its person's pause whether or not the reader
  // reaches anything of theirs (TW13's refusal is alike in words and
  // events, not in time).
  // Card GV24: view as reads the rows of the viewer's own items' scopes.
  const viewed = hooks?.viewedScopes;
  // Card GV59d1: a guard on the text index judges its asker's withholds in its
  // statements (hits.ts), so it reads no row of them, but for an audience's.
  const rows =
    !withholdMarked(db) || (hits && audience === undefined)
      ? []
      : viewed !== undefined
        ? withholdRowsReached(db, viewed, [], undefined)
        : withholdRowsReached(db, scopes, grantHolders(policy, actor), within?.owner);
  // Card GV10: an item above the reader's clearance for the read's purpose
  // (policy/clearance.ts) is out of its reach as a withheld item is, by one
  // predicate composed with the withhold's; under a policy without the
  // filter it is undefined and `withheld` is what it was.
  const ownersHold = rows.length === 0 ? undefined : withheldFrom(rows, at);
  const own = eitherKept(ownersHold, clearanceFilter(policy, actor, query.purpose));
  // Card GV34: a guard's audience keeps every item one of its members may
  // not read (by reach or a live grant, a withhold in force on that member,
  // or a clearance at the lowest among the recipients), as a withhold keeps
  // an item: out of the guard's reach. The reach applies it (items.ts
  // heardNow, reachSome) by the scopes every member reads and the grant
  // index, never item by item. Its withholds are the read's own rows: a
  // withhold covers an item of its person's own scope, so the rows of every
  // person whose items the asker reaches are already read. Undefined without
  // an audience, and the read is what it was.
  const heard = audience === undefined ? undefined : heardAt(audience, at, ownersHold);
  // What the read filter's callers below apply to an id a lineage names.
  const withheld = eitherKept(own, heard?.kept);
  // A narrowed read naming an owner (the twin's profile and its ask, cards
  // TW6 and TW13) is that person's twin answering: while the person's pause
  // is in force it gives any other reader nothing the person owns, in any
  // scope, so the asker meets the answer about a person the log never
  // held (card TW11's review, F2). Plain reads of shared scopes are not
  // the twin's and keep what a pause does not cover.
  const paused =
    within?.owner !== undefined &&
    within.owner !== actor.id &&
    rows.some((r) => r.target === "pause" && r.person === within.owner && inForce(r, at));
  const now = hits
    ? reachByHits(db, policy, actor, {
        at,
        words,
        clear,
        heard,
      })
    : reach !== undefined
      ? reach.now(own, heard)
      : proposed !== undefined
        ? reachSome(db, policy, actor, spellings, ownersHold, clear, heard, viewed === undefined)
        : reachOne(db, policy, actor, only as string, ownersHold, clear);
  // Card GV51: `live` is asked for only where the read needs it listed; a
  // guard on the text index asks about its hits (card GV59d1).
  const live = () => now.live;
  // The items out of reach, from the projection's count of every item
  // less what the reader reaches (card GV3): never a scan.
  // For a guard on the text index it is read once its sealed items are opened.
  const outOfReach = hits ? undefined : now.outOfReach;
  // Card GV59d1: the count of what the asker reaches is this guard's resolve
  // stage, with the wait for the lock.
  if (hits) hooks?.mark?.("resolve");
  const match = now.restate(searched, query.text);
  const hitRank = new Map(match?.order.map((id, r) => [id, r]));
  // Items as the read needs them whole (now.whole), a list in one look.
  const wholeOf = (items: readonly MemoryItem[]): MemoryItem[] => {
    const got = now.whole(items.filter((i) => i.content === undefined).map((i) => i.id));
    return items.map((i) => got.get(i.id) ?? i);
  };
  // A narrowed read (card TW6) keeps the items its narrowing matches and,
  // as a by-id read does, drops an item reached only through a grant the
  // read filter does not admit before anything is counted; narrowed to
  // what is admitted (card TW13, the twin's ask), it drops every item the
  // read filter does not admit, so nothing is counted but what it returns.
  // Absent, `pool` is `live` and the read is the one it always was. An
  // item held by its columns alone is in a scope the reader may read, so
  // byIdCandidate admits it without reading it whole.
  const narrowed = (): readonly MemoryItem[] =>
    within === undefined
      ? live()
      : (within.admitted === true
          ? wholeOf(
              live().filter(
                (i) => withinMatches(within, i) && !(paused && i.owner === within.owner),
              ),
            )
          : live()
        ).filter(
          (i) =>
            withinMatches(within, i) &&
            !(paused && i.owner === within.owner) &&
            (within.admitted === true
              ? evaluateRead(policy, actor, i, at, validAt).admitted
              : byIdCandidate(policy, actor, i, at, validAt)),
        );
  let listed: readonly MemoryItem[] | undefined;
  const pool = (): readonly MemoryItem[] => {
    listed ??= narrowed();
    return listed;
  };
  // Card GV5: a guard on the text index, its candidates by the index. Card
  // GV51: by the reach's lookup, so no list of the reach is built under the
  // lock; card GV59d1: nor read.
  // Card GV7: under a deadline the fetch's limit is the time left's
  // (deadlineFetchLimit), never more than the plane's own.
  // Card GV67's review: a viewer's read for view as has no limit. It is made
  // before the items the described actor cannot read are set aside, so a
  // limit filled by those would leave out, unsaid, the one its guard is given.
  const planeLimit = hooks?.viewing === undefined ? fetchLimit(deps) : NO_FETCH_LIMIT;
  const left = hooks?.left;
  const leftNow = indexed && left !== undefined ? left() : undefined;
  const limit = leftNow === undefined ? planeLimit : deadlineFetchLimit(planeLimit, leftNow);
  // Card GV59d1: and the granted items it matches (hits.ts grantsExamined).
  const examined = leftNow === undefined ? undefined : grantsExamined(leftNow);
  // Card GV10: under clearance, a partition is asked for only when its items
  // are cleared for this reader as another's reader (indexCandidates).
  // Card GV35's second review: a question with no indexed word asks for
  // nothing, so nothing is fetched and no item of the reach is matched.
  const fetched = !indexed
    ? undefined
    : words.length === 0
      ? NOTHING_ASKED
      : indexCandidates(
          deps,
          now.hits !== undefined
            ? hitPool(now.hits, heldFromFetch(db, actor.id, at, now.index?.scopes ?? scopes))
            : listPool(db, pool()),
          // Card GV34: with an audience, only the scopes every recipient reads
          // and the partitions every one is cleared for.
          now.index?.scopes ?? scopes,
          words,
          limit,
          { at, validAt },
          wholeOf,
          (i) => evaluateRead(policy, actor, i, at, validAt).admitted,
          now.index === undefined ? clear : now.index.clear,
          now.index?.own,
          examined,
        );
  // A guard's proposals, each answered by one item at most (above): its
  // exact spelling, else lower case, else upper case, among the items this
  // reader may ask for by id, so an exact spelling out of reach answers as
  // an unknown one would. `rankOf` is each chosen item's proposal's place.
  const rankOf = new Map<string, number>();
  if (proposed !== undefined) {
    const askable = new Map(
      pool()
        .filter((i) => byIdCandidate(policy, actor, i, at, validAt))
        .map((i) => [i.id, i] as const),
    );
    proposed.forEach((p, r) => {
      const chosen = [p, p.toLowerCase(), p.toUpperCase()].find((s) => askable.has(s));
      if (chosen !== undefined && !rankOf.has(chosen)) rankOf.set(chosen, r);
    });
  }
  // Card GV59d1: what the index gave is judged and ranked by the columns the
  // fetch read of it, and only an item the guard returns is read whole.
  const found = (hits ? (items: readonly MemoryItem[]) => [...items] : wholeOf)(
    only !== undefined
      ? pool().filter((i) => i.id === only && byIdCandidate(policy, actor, i, at, validAt))
      : proposed !== undefined
        ? pool().filter((i) => rankOf.has(i.id))
        : core
          ? wholeOf(pool()).filter((i) => matchesQuery(i, terms))
          : fetched !== undefined
            ? fetched.items
            : match
              ? pool().filter((i) => hitRank.has(i.id))
              : pool(),
  );
  // Card GV59d1: the statements let the reader's own items past its clearance
  // by an owner column, which holds a lone surrogate as U+FFFD and so may name
  // two principals; the record says whose the item is
  // (test/unit/plane/one-in-sql.test.ts).
  const clearedFor = clear === undefined ? undefined : new Set(clear.partitions);
  const candidates = found.filter(
    (i) => clearedFor === undefined || i.owner === actor.id || clearedFor.has(clearPartition(i)),
  );
  hooks?.mark?.("fetch");

  const counts: Record<ReadCheck, number> = {
    scope: 0,
    grant: 0,
    excluded: 0,
    "not-active": 0,
    expired: 0,
    "outside-validity": 0,
  };
  const passed = candidates.flatMap((item) => {
    const decision = evaluateRead(policy, actor, item, at, validAt);
    counts[decision.check]++;
    return decision.admitted ? [{ item, decision }] : [];
  });
  hooks?.mark?.("filter");
  // Relevance from the store's order ranks among the admitted store hits
  // only, so hits the reader may not see cannot lower it (finding R5-1); an
  // item the plane matched itself scores its share of the query terms.
  const byHit = passed
    .filter(({ item }) => !match?.share.has(item.id))
    .sort((a, b) => (hitRank.get(a.item.id) ?? 0) - (hitRank.get(b.item.id) ?? 0));
  const relevance = new Map<string, number>(match?.share);
  byHit.forEach(({ item }, r) => {
    relevance.set(item.id, 1 - r / byHit.length);
  });
  const decisionOf = new Map(passed.map(({ item, decision }) => [item.id, decision]));
  // Card GV7: under a deadline the rank stage stops when no time is left,
  // with what it has scored. It walks the admitted candidates in a fixed
  // order, candidate id (the order they arrive in, as the stable sort below
  // keeps ties), or a retriever's own order for a guard over candidates,
  // and reads the time before each. An item's score does not depend on the
  // deadline: the store's relevance and a retriever's rank are taken among
  // every admitted item, as without one. With no deadline every admitted
  // item is ranked and no time is read, so a plain read runs as before.
  const timeLeft = (): boolean => left === undefined || left() > 0;
  // A guard over candidates (card GV40): the retriever's order among the
  // admitted ids, each scored by its rank among them alone.
  const coreLimit = deps.retrieval?.pipeline === "core" ? deps.retrieval.limit : undefined;
  type Ranked = {
    item: MemoryItem;
    decision: ReturnType<typeof evaluateRead>;
    parts: Record<string, number>;
    total: number;
  };
  let walked = 0;
  let admitted: Ranked[];
  if (proposed !== undefined) {
    const inOrder = [...passed].sort(
      (a, b) => (rankOf.get(a.item.id) ?? 0) - (rankOf.get(b.item.id) ?? 0),
    );
    admitted = [];
    for (const [r, { item, decision }] of inOrder.entries()) {
      if (!timeLeft()) break;
      const relevance = 1 - r / inOrder.length;
      admitted.push({ item, decision, parts: { relevance }, total: relevance });
    }
    walked = admitted.length;
  } else if (core) {
    // The core pipeline over what the filter admitted (and the deadline
    // left): ranked, then cut.
    const kept: MemoryItem[] = [];
    for (const { item } of passed) {
      if (!timeLeft()) break;
      kept.push(item);
    }
    walked = kept.length;
    admitted = retrieve(kept, query.text, at, coreLimit).map(
      ({ item, components: parts, total }) => ({
        item,
        decision: decisionOf.get(item.id) as ReturnType<typeof evaluateRead>,
        parts,
        total,
      }),
    );
  } else {
    admitted = [];
    for (const { item, decision } of passed) {
      if (!timeLeft()) break;
      if (indexed) {
        // Card GV51: ranked by the hit counts, the total being the float
        // additions the sum of its components makes (text-index.ts
        // totalFromHits); the components are built for the items shown.
        const rest = scoreComponents(item, at, undefined);
        const hits = fetched?.hits.get(item.id) ?? 0;
        admitted.push({
          item,
          decision,
          parts: rest,
          total: totalFromHits(hits, words.length, rest),
        });
        continue;
      }
      const parts = scoreComponents(item, at, match ? relevance.get(item.id) : undefined);
      const total = Object.values(parts).reduce((a, b) => a + b, 0);
      admitted.push({ item, decision, parts, total });
    }
    walked = admitted.length;
  }
  // Candidates arrive ordered by id and the sort is stable, so ties keep id
  // order; the core pipeline's list, and a retriever's, is already in its order.
  if (!core && proposed === undefined) admitted.sort((a, b) => b.total - a.total);
  // A guard's cap (card GV1): its first `cap` ranked admitted items, cut
  // before any explanation row is written. A plain read has no cap, and
  // `shown` is `admitted` itself.
  const cap = hooks?.cap;
  const capped = cap === undefined ? admitted : admitted.slice(0, cap);
  // Card GV59d1: a guard on the text index reads whole what it returns, and in
  // the same statement what it may show of the ids their lineages name, so the
  // log is asked the same whichever of those are in reach, held or none.
  const returned = now.hits?.returned(capped.map((a) => a.item));
  const kept =
    returned === undefined
      ? capped
      : capped.map((a) => ({ ...a, item: returned.whole.get(a.item.id) ?? a.item }));
  // Card GV5: a word match's relevance term by term (text-index.ts
  // termComponents), each matched word one share of the question's; an item
  // whose content may be stored sealed is explained by the places of the
  // question's words it holds, never a word, since the explanation row
  // outlives a shredded key (its review). Card GV51: built for the shown only.
  const shown = indexed
    ? kept.map((a) => ({
        ...a,
        parts: {
          ...termComponents(
            matchedTerms(a.item.content, words),
            words,
            sealableOn(db, a.item.scope),
          ),
          ...a.parts,
        },
      }))
    : kept;
  const rankCut = walked < passed.length;
  const byDeadline = indexed && (limit < planeLimit || fetched?.late === true);
  hooks?.observe?.({
    candidates: candidates.map((item) => ({
      item,
      decision: evaluateRead(policy, actor, item, at, validAt),
    })),
    ranked: admitted.map((a) => a.item.id),
    shown: shown.map((a) => a.item.id),
    indexed,
    words,
  });
  hooks?.report?.({
    fetched: candidates.length,
    admitted: passed.length,
    ranked: walked,
    fetchCut: fetched?.cut === true,
    fetchLimit: indexed ? limit : null,
    byDeadline: byDeadline,
  });
  hooks?.mark?.("rank");

  // What the reader is shown of each item (card RD1, visible.ts): every
  // grant to its owner and only its own to anyone else, the grants used
  // numbered by the grants shown, and only the lineage ids it may ask for
  // by id (ADR 0047) at this read's times. The log keeps the items whole.
  // An id a lineage names is shown only for an item in the reader's reach
  // that no withhold keeps from it (visible.ts idShownTo), which is an item
  // of `live`; so a read that resolved its reach reads whole, by its id as
  // the projection holds it now (now.current), only an item of `live`, and
  // an id naming an item out of its reach costs it nothing, held or not
  // (card GV8). A read by id, and a guard over candidates, whose `live`
  // holds only the items asked for, asks for an id a lineage names by one
  // seek bounded by its reach (items.ts itemInReach), which returns no row
  // for an item out of it, held or not. Card GV51: membership of `live` is
  // asked of the reach's lookup where it offers one, so no list is built,
  // and of a set of `live` built when first asked otherwise.
  let liveIds: Set<string> | undefined;
  const inLive = (itemId: string): boolean => {
    if (now.lookup !== undefined) return now.lookup.get(itemId) !== undefined;
    liveIds ??= new Set(live().map((i) => i.id));
    return liveIds.has(itemId);
  };
  const view = {
    policy,
    at,
    validAt,
    current: (itemId: string) =>
      returned !== undefined
        ? returned.named(itemId)
        : reach === undefined || inLive(itemId)
          ? now.current(itemId)
          : undefined,
    ...(withheld === undefined ? {} : { withheld }),
  };
  const explanations: Explanation[] = shown.map(({ item, decision, parts, total }, i) => ({
    item_id: item.id,
    rank: i + 1,
    score: { total, components: parts },
    policy_id: decision.policy_id,
    grants_used: disclosedGrantsUsed(policy, actor, item, decision.grants_used),
    validity: { at: validAt, valid_from: item.valid_from, valid_to: item.valid_to },
    schema_version: 1 as const,
  }));
  // Reachable candidates the filter removed: outside the validity window,
  // not active, past their ttl (a lifecycle exclusion before any sweep, ADR
  // 0025), or reached through a grant whose class or expiry fails.
  const filtered =
    counts.excluded + counts["outside-validity"] + counts["not-active"] + counts.expired;
  // Under the core pipeline with a limit, the admitted items ranked below it
  // (of those the deadline left to rank).
  const limited = core && coreLimit !== undefined;
  // Card GV7: the deadline cut the call when it left an admitted candidate
  // unranked, or lowered the fetch's limit and the fetch then left out a live
  // match; the reason then says so, by counts alone.
  const deadlineCut = rankCut || (fetched?.cut === true && byDeadline);
  const reason = formatReadReason(
    {
      returned: shown.length,
      candidates: candidates.length,
      filtered,
      outside_validity: counts["outside-validity"],
      not_active: counts["not-active"],
      expired: counts.expired,
      excluded: counts.excluded,
      ...(limited ? { cut: walked - admitted.length } : {}),
      out_of_reach: outOfReach ?? now.outOfReach,
    },
    compareTimestamps(validAt, at) === 0 ? undefined : validAt,
    only,
    within === undefined ? undefined : withinWords(within),
    within?.logOwner === true ? within.owner : undefined,
    cap === undefined
      ? undefined
      : {
          cut: shown.length < admitted.length ? { k: shown.length, of: admitted.length } : null,
          // The read filter's count, never what the deadline left ranked (the
          // review's first finding): admission does not depend on the deadline.
          ...(proposed === undefined
            ? {}
            : { candidates: { proposed: proposed.length, admitted: passed.length } }),
          // A limit of 0 (no time left at the fetch) names no fetch's limit.
          ...(fetched?.cut === true && limit > 0 ? { fetch: { limit } } : {}),
          ...(deadlineCut ? { deadline: { ranked: walked, fetched: candidates.length } } : {}),
          // Card GV34: the audience's size and digest, never an id.
          ...(hooks?.audience === undefined
            ? {}
            : { audience: { size: hooks.audience.size, digest: hooks.audience.digest } }),
        },
    query.purpose,
    hooks?.viewing,
  );
  const record = (): ReadResult => {
    const appended = appendEvent(db, {
      id: newId(),
      ts: at,
      op: "read",
      item_id: null,
      actor: actor.id,
      scope_from: null,
      scope_to: null,
      decision: "allow",
      reason,
      policy_id: readRuleId(policy, actor),
      item_ids: shown.map((a) => a.item.id),
      schema_version: UNLABELLED_VERSION,
    });
    putExplanations(db, appended.id, explanations);
    // The reader is shown its read event without the out-of-reach count
    // (card RD2, read-reason.ts); the log keeps it.
    const result: ReadResult = {
      items: shown.map((a) => disclosedItem(actor, a.item, view)),
      explanations,
      filtered,
      event: { ...appended, reason: shownReadReason(appended.reason) },
    };
    // Asked for on a narrowed read only (card TW6): the returned items'
    // origins from the log, and the reader's own held candidates apart; with
    // both asked for, the held candidates' origins too (card TW9's review: a
    // model's held answer is a guess, never the person's own).
    const held =
      within?.held === true
        ? candidates.filter(
            (i) =>
              i.status === "candidate" &&
              i.owner === actor.id &&
              readableScope(policy, actor, i.scope) &&
              // Card TW16: a question asked of the reader waits in their
              // approval queue, answered or declined, never accepted; the
              // log's mark says so (asked only of an item carrying its ref).
              !isAsk(db, i),
          )
        : [];
    if (within?.origins === true)
      result.origins = itemOrigins(db, [...shown.map((a) => a.item), ...held]);
    if (within?.held === true) result.held = held.map((i) => disclosedItem(actor, i, view));
    return result;
  };
  return { at, requested, record };
}

/** Explanation rows one statement carries to Postgres. */
const EXPLANATIONS = 250;

/**
 * Writes a read's explanation rows. On Postgres many to a statement (card
 * GV59g): each is parsed, planned and answered by the server on its own, and a
 * guard's ten were most of what its commit sent.
 */
function putExplanations(db: PlaneDeps["db"], readId: string, rows: readonly Explanation[]): void {
  const insert = (n: number) =>
    db.prepare(
      `INSERT INTO explanations (read_id, rank, item_id, body) VALUES ${Array(n).fill("(?, ?, ?, ?)").join(", ")}`,
    );
  const row = (e: Explanation) => [readId, e.rank, e.item_id, JSON.stringify(e)];
  if (db.dialect !== "postgres") {
    const one = insert(1);
    for (const e of rows) one.run(...row(e));
    return;
  }
  for (let at = 0; at < rows.length; at += EXPLANATIONS) {
    const some = rows.slice(at, at + EXPLANATIONS);
    insert(some.length).run(...some.flatMap(row));
  }
}

/**
 * The time an access decision is judged at (card RV5, finding RV-CORE-3;
 * ADR 0005 and ADR 0027, amendments proposed by RV5): `at`, unless the log
 * already holds an event with a later ts, in which case the latest ts the
 * log holds (its head). A grant's expiry or a ttl the log has passed cannot
 * be reopened by naming an earlier time, and no read event's ts is earlier
 * than any ts before it. The time a caller names is history at most, which a
 * read takes as its `valid_at`.
 *
 * The head is the highest ts, compared as instants, not the ts of the
 * highest seq (review fix pass of PR #59, RV5-2): an event appended with an
 * earlier ts, a write at a backdated clock say, does not move it back.
 */
export function accessTime(db: PlaneDeps["db"], at: string): string {
  const head = logHead(db);
  return head !== undefined && compareTimestamps(head, at) > 0 ? head : at;
}

/**
 * What a handle last read of its log's head: the highest ts, and whether any
 * event was an allowed withhold or pause (card TW11), after which the read
 * filter reads the withhold rows.
 */
interface HeadMark {
  max: string | undefined;
  withheld: boolean;
}
const heads = new WeakMap<PlaneDeps["db"], HeadMark>();

/**
 * The highest ts in the log, or undefined for an empty log. The events table
 * has no ts column (a schema change, AGENTS.md rule 5), so the projection
 * keeps the head in one row, `projection_head`, written in the transaction of
 * every append (card GV3, events.ts project): the last event, the highest ts
 * compared as instants and whether an allowed withhold or pause was ever
 * appended. One row is read, and the events after the one it names, which an
 * append through appendEvent never leaves; a row naming an event the log no
 * longer holds at its seq (a log cut back by hand) is not trusted, and the
 * log is read from the start, as a cold handle read it before the card.
 * Events are only ever appended and their ts never rewritten (an erasure
 * redacts content, not ts).
 */
export function logHead(db: PlaneDeps["db"]): string | undefined {
  const o = projectionOverride(db)?.head;
  const mark = o ? o(db) : indexedHead(db);
  heads.set(db, mark);
  return mark.max;
}

function indexedHead(db: PlaneDeps["db"]): HeadMark {
  const row = db.prepare(HEAD_ROW_SQL).get();
  const trusted =
    row !== undefined && (Number(row.seq) === -1 || String(row.at_seq) === String(row.event_id));
  let head: ProjectionHead = trusted
    ? {
        seq: Number(row.seq),
        id: String(row.event_id),
        max: row.max_ts === null || row.max_ts === undefined ? undefined : String(row.max_ts),
        withheld: Number(row.withheld) === 1,
        items: 0,
        key: null,
        unkeyed: 0,
      }
    : { seq: -1, id: "", max: undefined, withheld: false, items: 0, key: null, unkeyed: 0 };
  const rows = db.prepare(EVENTS_AFTER_SQL).all(head.seq);
  for (const r of rows) head = headAfter(head, JSON.parse(String(r.body)) as MemoryEvent);
  // Card GV21: the head this handle saw, the next guard's guess (prefetch.ts).
  if (head.seq >= 0) noteHead(db, head.seq);
  return { max: head.max, withheld: head.withheld };
}

/**
 * Whether the log, as this handle last read its head (logHead, which
 * accessTime calls), ever held an allowed withhold or pause (card TW11). A
 * row of the withhold table is set only in the transaction that appends
 * such an event, so false means the table holds no row, and the read filter
 * reads none: a log that never held one runs exactly the statements it ran
 * before the card. Read after logHead under the log's lock, it is current.
 * So a read's statements carry one bit of the log as a whole, whether anyone
 * ever withheld anything, never which item or whose (card GV8, stated); from
 * then on a read seeks the rows of the persons its reach touches alone.
 */
export function withholdMarked(db: PlaneDeps["db"]): boolean {
  return heads.get(db)?.withheld === true;
}

/**
 * The explanations stored for the read event `readId`, in rank order, for
 * the actor who made that read only (decision D5); another actor is refused
 * with ExplainDeniedError, which answers as UnknownReadError does (card RD2).
 */
export function storedExplanations(deps: PlaneDeps, actor: Actor, readId: string): Explanation[] {
  const { db } = deps;
  // Card GV72: an id no event could have is an unknown one, on Postgres too,
  // which takes no parameter with U+0000; and whose the read is, the event
  // itself says, since a column may keep another's id as this one.
  if (typeof readId !== "string" || !storable(readId)) throw new UnknownReadError(readId);
  const row = db.prepare("SELECT op, actor, body FROM events WHERE id = ?").get(readId);
  if (row?.op !== "read") throw new UnknownReadError(readId);
  const reader = (JSON.parse(String(row.body)) as MemoryEvent).actor;
  if (row.actor !== actor?.id || reader !== actor.id || idProblem(reader) !== null)
    throw new ExplainDeniedError(readId);
  return db
    .prepare("SELECT body FROM explanations WHERE read_id = ? ORDER BY rank")
    .all(readId)
    .map((r) => JSON.parse(String(r.body)) as Explanation);
}
