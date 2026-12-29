// The guard call (card GV1; ADR 0072 decisions 1, 2, 9 and 11; ADR 0073
// decisions 3, 6 and 7; docs/tasks/govern-plan.md section 5): one governed
// call ahead of the model. A guard is Plane.read with a name, a cap and a
// clock. It reads as the asker, over the read path of read.ts unchanged, and
// appends one read event, committed before the context leaves (plan rule 5):
//
// - the cap: the first `k` (default 10, at most 100) of the admitted, ranked
//   items a read with the same text and time returns, with their
//   explanations, cut after ranking and before the explanation rows are
//   written, so the log holds rows only for what the guard returned;
// - the decision id: the id of that read event, whose reason ends `; guard`
//   (and `; cut to <k> of <n>` when the cap cut), so readCounts, the
//   dogfood report and the inspector read a guard as any read;
// - the clock: the time spent in each of the five stages (resolve, fetch,
//   filter, rank, record), from the timer the boundary injects
//   (PlaneDeps.timer, as newId is injected; core reads no clock), or null
//   when none is;
// - `complete` and `cut` (card GV7): whether the call ran every stage in
//   full, and where and why it did not (the deadline below, or a fetch on
//   the text index that left out a live match at the plane's own limit).
//
// On a plane with the text index (the product's default, card GV67) the asker's
// reach is asked only about what the index gives, under the log's lock, and
// nothing is kept between guards (card GV59d1, ADR 0076; hits.ts
// reachByHits), so a guard is one attempt. Its resolve stage is then the wait
// for the lock and the count of what the asker reaches (on Postgres, the
// exchange that carries every read it sends ahead, its fetch among them), and
// its fetch stage the index's matches and the asker's granted items. Its work
// grows with what the question matches (to the fetch's limit) and with the
// items granted to the asker outside its scopes, never with what its scopes
// hold. An item kept from the asker, by its reach, its clearance or a
// withhold, adds no statement, no row and no body, since each statement leaves
// it out; what is left of that is stated in ADR 0076 and below.
//
// Otherwise the resolve stage reads the asker's principal snapshot (card GV4,
// plane/principal.ts): its reach, kept per actor and policy until an event
// that can change reach appends, checked again under the lock; a guard and a
// read by the same asker share it, and the guard's answer is the one it gave
// before the card. A snapshot refused under the lock (plane/read.ts
// filteredRead) runs the read again whole, its store search included: each
// stage's mark is then the second attempt's, and the resolve stage's time,
// counted from the guard's start, includes the refused attempt.
//
// On a plane built with `commit: { batch }` (card GV6, plane/batch.ts) the
// guards that arrive together are decided on one read snapshot outside the
// lock and committed in one transaction; each guard's answer is the one this
// path gives it run serially, and none is answered before its read event has
// committed. The stage marks are then the batch's: resolve and fetch, filter
// and rank as each guard's decision passed them, record at the commit.
//
// A purpose (card GV10) selects the asker's clearance for it, which the
// purpose's reach caps (policy/clearance.ts); an item above it is out of the
// asker's reach, its partition of the text index never read. A purpose the
// policy does not list is refused.
//
// The audience (card GV34; ADR 0073 decisions 13, 17 and 30): a channel, a
// meeting or a spoken answer names who will see or hear it, as actors (a
// served surface resolves them from the credentials it holds; core is given
// actors). The guard then admits an item only when the asker and every
// member may read it: by a readable scope or a live grant, with no withhold
// keeping it from that member, and cleared for it, in its category, at the
// lowest clearance among them for the guard's purpose (policy/audience.ts).
// An item the audience excludes is out of the guard's reach
// as a withheld one is: not a candidate, not counted in `filtered`, taking no
// place of the text index's fetch, its id not shown in a lineage; so the
// answer is the same whether it exists or not. The audience only narrows:
// the asker's own read is the ceiling. A member with the asker's id is the
// asker, left out; an empty audience, or one naming only the asker, is card
// GV1's guard byte for byte. The read event's reason ends with `; audience
// <n> <digest>`: the number of distinct ids and a digest of them, sorted (an
// HMAC-SHA256 under the log's digest key, `hmac-sha256:<key id>:<hex>`, or
// the plain `sha256:<hex>` on a plane with none), never an id, so a reader
// of the log learns the audience's size and can tell two guards' audiences
// apart, and, under the key, cannot confirm a guessed one.
//
// What an audience costs. The members are judged once per call, before the
// log's lock: the scopes every one of them reads and the lowest clearance
// among the recipients. The text index is then asked only about those scopes
// and the partitions every recipient is cleared for, and what the asker's
// reach holds elsewhere is never read: of it only the items a member is
// granted are, sought by the grant index (items.ts grantedToAudience), each
// judged against the members who do not read its scope. Two more statements
// run, that seek and a sum of the projection's counts for what is reached
// (heardCount), with a count of the asker's grants where every member reads a
// scope the asker does not, and a seek of a recipient's own items where its
// clearance alone lowers the audience's: each an index seek
// (guard-plans.test.ts). What the work grows with is the items of the
// asker's reach, outside the scopes every member reads, that a witness is
// granted: a row for each grant of one that names a witness, by its columns
// and grants over candidates, whole elsewhere, since the item may be
// returned. Nothing else of the reach is read, so a guard over one candidate
// reads as many rows however many items the asker reaches that are not
// shared with the audience, and one on the text index as many whatever else a
// scope a member does not read holds; and no member is judged again for such
// an item: who its grants name is counted by binary searches
// (policy/audience.ts coverOf; audience-work.test.ts). A withhold in force
// costs what it costs any read. The statements, rows returned, bodies parsed
// and hashes do not move with an item outside the asker's reach (card GV8's claim, the timing-parity arm); the index entries
// the database visits do, with the grants held on such items by the few
// members the seek is made for (policy/audience.ts witnesses), stated and
// not closed, as for an item above clearance.
//
// The deadline (card GV7; ADR 0073 decision 5): `deadline_ms`, on the
// injected timer from the call's start (core reads no clock, so a plane with
// no timer refuses one), bounds the whole call but the filter. Before the
// lock: the time left bounds the wait for the log's lock (Db.transaction's
// waitMs: a busy timeout on SQLite, a lock_timeout on Postgres, never longer
// than the backend's own wait), and so does it bound the read of the
// asker's reach under the lock that the principal snapshot and card GV3's
// reach fall back to when their looks before it disagree under write churn
// (the review's second finding: every outermost transaction of the call
// waits at most the time left); none left, or the lock not taken in it,
// returns an empty context with the rule GUARD_DEADLINE_ID, no event and no
// decision id, counted by the server's statistics and recorded nowhere else
// (ADR 0073 decision 9: no record held only in memory). Under the lock: on
// the text index the fetch's limit is the time left's (deadlineFetchLimit,
// the recall knob); the read filter runs on every fetched candidate, its
// reach, grant, class, status, ttl and validity checks whatever the time;
// the rank walks the admitted candidates in a fixed order (candidate id, or
// a retriever's order) and stops when no time is left, with what it has
// scored. So admission does not depend on the deadline (the thirteenth
// invariant, test/property/deadline.test.ts); which admitted items are
// fetched, ranked and returned may. A cut call answers `complete: false`,
// says where in `cut` and its read event's reason ends its guard clauses
// with `; cut at deadline after <n> of <m> fetched`, counts only. Not
// covered: the final sync of the read event's commit (card GV6's durability
// mode) and a store's own search on a plane without the text index; the
// served route allows a stated tolerance (5 ms, proposed) for them. A guard
// with a deadline takes the single path even under the batch option, whose
// wait its deadline could not bound.
//
// On a plane built with `retrieval: { pipeline: "index" }` (card GV5) the
// fetch stage asks the plane's text index (text-index.ts) instead of the
// store: a stated word match over the partitions of the asker's readable
// scopes, never another's, active items first, then by matched words, cut at
// the fetch limit (the reason says when it cut), each returned item's
// relevance one `term:<word>` component per matched word (`term#<n>`, the
// word's place in the question, for an item whose content may be sealed). The
// candidates then pass the read filter as any read's do; Plane.read keeps its
// substring match. A question with no indexed word (common words or symbols
// alone, such as "why?") offers no candidate there, whole and recorded, and
// reads no row of the reach (card GV35's second review). The fetch seeks
// each distinct word of the question in each partition, a cost the deadline
// does not bound (it lowers the fetch's row limit alone; card GV56). The guard runs no adoption
// and no sweep: a surface that wants a store's own memories adopts them
// apart (the server's opener, in the background; card GV1's route).
//
// Bring your own retriever (card GV40; ADR 0073 decision 18): with
// `candidates`, up to GUARD_CANDIDATES_MAX item ids an external retriever
// proposes in its order, the guard matches nothing itself. It returns the
// subset the read filter admits for the asker, in the retriever's order, each
// explained with its rank among the admitted ids as its relevance (1 - r/n,
// its only score component), capped at k. Each id names one item at most,
// the one stored under its exact spelling, else under its lower-case one,
// else under its upper-case one, among the items the asker may ask for by id
// (card GV52's fix round 2), and that item is judged as a read by id of its
// own spelling judges it: an id the plane does not hold, one out of reach, one withheld
// from the asker and one reached only through a grant the filter does not
// admit are dropped alike, without a sign (ADR 0047); an item in reach that
// the filter removes is counted in `filtered`. A repeated id counts once, at
// its first place. The read event's reason records the distinct ids proposed
// and the ids admitted before the cap. The question is still required (it is
// what the model will be asked) and is matched against nothing.
//
// What does not hold on that path, stated rather than claimed: timing
// parity (card GV8) and noninterference (card GV31) of the composed system.
// The plane's answer to one list of ids depends only on what the asker may
// read, but the list does not: the external retriever has seen hidden items,
// and the number of ids it returns, and which, depend on them; and the guard
// reads and opens the row of every held id before judging its reach, so its
// time grows with the hidden ids proposed. The retriever must run inside the
// organisation's own trust boundary, since what it returns reveals hidden
// items to whoever runs it.
import { createHash, createHmac } from "node:crypto";
import { type Actor, ActorShape, InvalidCallError } from "../actor.ts";
import type { DigestKey } from "../crypto/digest-key.ts";
import { DbConnectionLostError } from "../db/db.ts";
import type { PlaneDeps, ReadResult } from "../plane.ts";
import { Id } from "../schema.ts";
import { batchedRead } from "./batch.ts";
import {
  DeadlineMissError,
  filteredRead,
  type RankReport,
  READ_STAGES,
  type ReadStage,
} from "./read.ts";
import { checkCall } from "./write.ts";

/** The cap a guard applies when it names none (card GV1; proposed, ADR 0073 decision 6). */
export const GUARD_K_DEFAULT = 10;
/** The largest cap a guard takes. */
export const GUARD_K_MAX = 100;
/**
 * The most item ids an external retriever may propose to one guard (card
 * GV40): twice the largest cap, so a retriever may oversample twentyfold at
 * the default cap and twofold at the largest, and the fetch stays one bounded
 * statement of key seeks.
 */
export const GUARD_CANDIDATES_MAX = 200;
/**
 * The most distinct actor ids an audience may name (card GV34): a large
 * channel's members. The limit is on ids, never on the actors they resolve
 * to: an id a server holds several credentials for is several actors, and a
 * limit on those would refuse an audience the caller cannot shorten and tell
 * it how many credentials the server holds (the second review). Repeats of one
 * actor are dropped; the distinct actors, as many as the operator's
 * credentials hold for those ids, are each looked at once per call and once
 * more for each scope they read (policy/audience.ts), never once per item.
 */
export const GUARD_AUDIENCE_MAX = 1000;
/**
 * The longest deadline a guard takes, in milliseconds (card GV7): a minute,
 * longer than either backend waits for the log's lock by itself, so a
 * deadline never lengthens that wait.
 */
export const GUARD_DEADLINE_MAX_MS = 60_000;
/** The rule of a guard its deadline cut (card GV7): at the lock, the fetch or the rank. */
export const GUARD_DEADLINE_ID = "engram/guard/deadline";
/** The rule of a guard whose fetch on the text index left out a live match at the plane's own limit (card GV7). */
export const GUARD_FETCH_LIMIT_ID = "engram/guard/fetch-limit";
/**
 * The rule of a guard whose connection to the log's database was lost in the
 * middle of the call (card GV21): an empty context, nothing released. Nothing
 * of its transaction committed, unless its commit was on its way when the
 * connection went: the log may then hold the read event of an answer no one
 * got. The next call connects again.
 */
export const GUARD_CONNECTION_LOST_ID = "engram/guard/connection-lost";
/** The rule of an admitted item a guard's cap left out (card GV7's why-not, explain-absent.ts). */
export const GUARD_CAP_ID = "engram/guard/cap";
/**
 * The rule of a guard a served surface's admission control refused before
 * the plane was called (card GV22): its queue of guards was full, or the
 * guard waited past its bound before its turn. Nothing decided or recorded.
 */
export const GUARD_OVERLOADED_ID = "engram/guard/overloaded";
/** The rule of a guard refused because its actor was past its rate or held its share of the queue (card GV22). Nothing decided or recorded. */
export const GUARD_RATE_ID = "engram/guard/rate";
/** The guard's five stages, in order (plan section 5). */
export const GUARD_STAGES = READ_STAGES;
export type GuardStage = ReadStage;

/** What a guard is asked (Plane.guard). */
export interface GuardQuery {
  /** The question the model is about to be asked; matched as Plane.read matches its text, or by words on a plane with the text index (card GV5). */
  question: string;
  /** How many of the admitted, ranked items to return: 1 to 100, default 10. */
  k?: number;
  /** Why the context is wanted: one of the policy's purposes.list (card GV10), selecting the asker's clearance for it. */
  purpose?: string;
  /**
   * Who will see or hear the answer (card GV34), at most GUARD_AUDIENCE_MAX
   * distinct ids, an id given as several actors being all of them: an item is
   * admitted only when the asker and every one of them may read it, at the
   * lowest clearance among them. A member with the asker's id is left out;
   * absent or empty, the guard is card GV1's.
   */
  audience?: readonly Actor[];
  /**
   * The time the whole call may take, in milliseconds from its start on the
   * plane's injected timer (card GV7): 0 to GUARD_DEADLINE_MAX_MS. It bounds
   * every wait for the log's lock, the fetch's limit on the text index and the
   * rank; never the filter. Refused on a plane with no timer.
   */
  deadline_ms?: number;
  /**
   * Item ids an external retriever proposes, in its order, at most
   * GUARD_CANDIDATES_MAX (card GV40): the guard returns the subset the read
   * filter admits, in that order, and matches the question against nothing.
   * Absent, the guard is card GV1's.
   */
  candidates?: readonly string[];
  /** The guard's time: its event's ts and the time access is judged at; injected, never read from a clock. */
  at: string;
}

/** The time each stage took, in the injected timer's unit (milliseconds for performance.now). */
export type GuardTimings = Record<GuardStage, number>;

/**
 * Where and why a guard did not run every stage in full (card GV7). `rule`
 * is GUARD_DEADLINE_ID when its deadline cut it, GUARD_FETCH_LIMIT_ID when
 * the fetch on the text index left out a live match at the plane's own
 * limit. `stage`: `lock`, the deadline passed before the log's lock was
 * taken (nothing decided or recorded); `fetch`, the fetch left out a live
 * match; `rank`, the rank stopped at the deadline with admitted candidates
 * unranked (it wins over a fetch's cut). `fetched` is the candidates the
 * filter judged, every one of them; `ranked`, the admitted ones ranked.
 */
export interface GuardCut {
  rule:
    | typeof GUARD_DEADLINE_ID
    | typeof GUARD_FETCH_LIMIT_ID
    | typeof GUARD_CONNECTION_LOST_ID
    | typeof GUARD_OVERLOADED_ID
    | typeof GUARD_RATE_ID;
  /** `admission` (card GV22): refused before the plane was called; never set by Plane.guard itself. */
  stage: "lock" | "fetch" | "rank" | "admission";
  fetched: number;
  ranked: number;
}

/**
 * What a served surface answers for a guard its admission control refused
 * (card GV22; plan rule 4): an empty context with the refusal's rule, no
 * event, no decision id, no timings. The plane was not called, so nothing was
 * decided and nothing is recorded; the server's statistics count it (card
 * GV23), never the log (ADR 0073 decision 9). Admission refuses whole calls,
 * never part of a check.
 */
export function refusedGuard(rule: typeof GUARD_OVERLOADED_ID | typeof GUARD_RATE_ID): GuardResult {
  return {
    items: [],
    explanations: [],
    filtered: 0,
    event: null,
    decision_id: null,
    policy_id: rule,
    timings: null,
    complete: false,
    cut: { rule, stage: "admission", fetched: 0, ranked: 0 },
  };
}

/**
 * What a guard returns. `items` and `explanations` are the first k of a
 * read's. `filtered` is the read's count, not a count of what the guard
 * returns: the items in the asker's reach (a scope it may read as a member,
 * or a grant naming it) that match the question and that the read filter
 * removed, being outside their validity window, not active, past their ttl
 * before any sweep, or reached through a grant whose class or expiry fails.
 * It never counts an item outside the asker's reach, nor one a withhold keeps
 * from the asker (card TW11), nor the admitted items the cap cut (the log's
 * record states those in its reason); so it can move with an item the asker
 * reaches but is not returned, and never with one it cannot reach (card
 * GV1's fix pass, finding 2). `event` is the read event as its reader is shown
 * it, for a surface that records it (pi's session); the served response
 * carries `decision_id` and no event, so no counter of what others appended
 * (ADR 0073, decision 3). `timings` stay here, for the operator's in-process
 * caller and the decision export's spans: no served answer carries them
 * (finding 1). Since card GV8 the plane's statements, rows, bodies parsed and
 * hashes on a guard without candidates do not depend on items outside the
 * asker's reach (test/property/timing-parity.test.ts, and at the route), but
 * what is outside that claim keeps them the operator's: a store's own search,
 * the database's own work, two bits of the log as a whole, whether a
 * reach-changing event appended since the asker's last resolve on the handle
 * (card GV4's epoch) and whether the log ever held a withhold (card
 * TW11's mark), and, once the log is marked, a person's own withhold state: of a
 * person the asker reaches only through grants, every facet withhold and the
 * pause are read on every read whatever they cover (a granted item's facet
 * lies in its content), so rows read move with their number (at most
 * WITHHOLD_LIMIT), and whether that person holds any row in force adds, on a
 * read by id or a guard over candidates, a count over that person's items in
 * the asker's reach (card GV8's review; the property's stated arm bounds the
 * number). Hidden writes landing between resolve and the lock are read whole
 * under the lock (the events after the resolved head), so the claim is
 * parity in the number of hidden items, not in hidden activity during that
 * window. None of the four holds of a guard on the text index without an
 * audience (card GV59d1, test/property/hidden-work.test.ts), which keeps
 * nothing, reads no withhold and resolves nothing before the lock. What such a
 * guard still shows by its work, and to whom (ADR 0076): to a member of
 * another person's scope, or one granted that person's items, on a log that
 * seals (erasure.mode shred), how many sealed items of theirs could be kept by
 * a facet they withhold, a row and a body each, since only opened content
 * tells its facet; and to a member of a scope, one row for each class, status
 * and label held there by items kept from it alone. Naming an audience, it
 * reads the withholds as any read does, and counts among the items of a person
 * whose scope every member reads. Returning any of these would be a disclosure change under card
 * GV31's classes, not this card's.
 * A guard whose deadline passed before it took the log's lock (card GV7)
 * decided and recorded nothing: no items, `event` and `decision_id` null,
 * `policy_id` GUARD_DEADLINE_ID, `cut` its stage `lock`. So did a guard whose
 * connection to the log's database was lost in the middle of the call (card
 * GV21): `policy_id` and `cut.rule` GUARD_CONNECTION_LOST_ID, `cut` its stage
 * `lock`, since it released nothing.
 */
export interface GuardResult {
  items: ReadResult["items"];
  explanations: ReadResult["explanations"];
  filtered: number;
  event: ReadResult["event"] | null;
  /** The id of the read event the guard appended; null when it appended none (a deadline missed at the lock). */
  decision_id: string | null;
  /** The read rule the guard was decided under, as its event records it; GUARD_DEADLINE_ID when nothing was decided. */
  policy_id: string;
  /** The time spent in each stage; null when the plane has no timer. */
  timings: GuardTimings | null;
  /** Whether the guard ran every stage in full: false exactly when `cut` is not null (card GV7). */
  complete: boolean;
  /** Where and why it did not, or null (card GV7). */
  cut: GuardCut | null;
}

/** A guard that decided (every guard without a deadline): its event and decision id are set. */
export interface DecidedGuard extends GuardResult {
  event: ReadResult["event"];
  decision_id: string;
}

/** An audience as a guard records and applies it (card GV34). */
export interface GuardAudience {
  /** The members, the asker left out, each distinct actor once. */
  actors: readonly Actor[];
  /** How many distinct ids they hold. */
  size: number;
  /** A digest of those ids, sorted (audienceDigest). */
  digest: string;
}

const AUDIENCE_TAG = "engram.audience-digest.v1\u0000";

/**
 * The digest a guard's read event records of its audience's distinct `ids`
 * (card GV34): over the ids sorted and joined by newlines, behind a tag of
 * its own, an HMAC-SHA256 under `key` (`hmac-sha256:<key id>:<hex>`), so a
 * reader of the log cannot confirm a guessed audience by hashing guesses, or
 * the plain `sha256:<hex>` without one. Equal for one set of ids whatever
 * their order or repeats.
 */
export function audienceDigest(key: DigestKey | undefined, ids: Iterable<string>): string {
  const input = `${AUDIENCE_TAG}${[...new Set(ids)].sort().join("\n")}`;
  if (key === undefined) return `sha256:${createHash("sha256").update(input).digest("hex")}`;
  return `hmac-sha256:${key.id}:${createHmac("sha256", key.key).update(input).digest("hex")}`;
}

/**
 * The audience a guard was given (card GV34), checked: a list of actors, each
 * one a call's actor could be, holding at most GUARD_AUDIENCE_MAX distinct
 * ids. An actor given twice (one id, level and set of memberships) is one.
 * Members with the asker's id are left out; undefined when none is left, so
 * the guard is card GV1's. The digest is taken only then, under the log's
 * digest key.
 */
function audienceOf(
  value: unknown,
  asker: Actor,
  key: () => DigestKey | undefined,
): GuardAudience | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value))
    throw new InvalidCallError("Plane.guard: audience must be a list of actors");
  for (const [n, member] of value.entries()) {
    const a = ActorShape.safeParse(member);
    if (!a.success)
      throw new InvalidCallError(
        `Plane.guard: audience member ${n} is not an actor: ${a.error.issues.map((i) => `${i.path.join(".") || "actor"}: ${i.message}`).join("; ")}`,
      );
  }
  const given = new Set((value as Actor[]).map((m) => m.id)).size;
  if (given > GUARD_AUDIENCE_MAX)
    throw new InvalidCallError(
      `Plane.guard: audience names ${given} distinct actor ids; a guard takes at most ${GUARD_AUDIENCE_MAX}`,
    );
  const distinct = new Map<string, Actor>();
  for (const m of value as Actor[]) {
    if (m.id === asker.id) continue;
    const key = JSON.stringify([m.id, m.level, [...new Set(m.memberships)].sort()]);
    if (!distinct.has(key)) distinct.set(key, m);
  }
  const actors = [...distinct.values()];
  if (actors.length === 0) return undefined;
  const ids = new Set(actors.map((m) => m.id));
  return { actors, size: ids.size, digest: audienceDigest(key(), ids) };
}

/**
 * The candidates a guard was given (card GV40), distinct, in first-seen
 * order; undefined when none were. A value that is not a list of at most
 * GUARD_CANDIDATES_MAX item ids is refused with InvalidCallError. An item id
 * is a UUID, whose hex digits RFC 9562 reads in either case, and the plane
 * keeps a caller's id as given, so an item may be stored in either case: one
 * id in two spellings counts once (its first spelling kept), and the read
 * answers each with one item at most: the one stored under its exact
 * spelling, else its lower-case one, else its upper-case one, among those
 * the reader may ask for by id (plane/read.ts; card GV52, its fix pass and
 * its fix round 2).
 */
function candidatesOf(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value))
    throw new InvalidCallError("Plane.guard: candidates must be a list of item ids");
  if (value.length > GUARD_CANDIDATES_MAX)
    throw new InvalidCallError(
      `Plane.guard: candidates holds ${value.length} ids; a retriever may propose at most ${GUARD_CANDIDATES_MAX}`,
    );
  for (const [n, id] of value.entries())
    if (typeof id !== "string" || !Id.safeParse(id).success)
      throw new InvalidCallError(
        `Plane.guard: candidate ${n} is ${JSON.stringify(id)}; expected an item id (a UUIDv7)`,
      );
  const seen = new Set<string>();
  return (value as string[]).filter((id) => {
    const key = id.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** A deadline as given, checked (card GV7): undefined for none. */
function deadlineOf(value: unknown, timer: (() => number) | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > GUARD_DEADLINE_MAX_MS
  )
    throw new InvalidCallError(
      `Plane.guard: deadline_ms must be a time in milliseconds from 0 to ${GUARD_DEADLINE_MAX_MS}, not ${JSON.stringify(value)}`,
    );
  if (timer === undefined)
    throw new InvalidCallError(
      "Plane.guard: a deadline needs the plane's injected timer (PlaneDeps.timer), since core reads no clock",
    );
  return value;
}

/**
 * Where a decided guard was cut (card GV7), from what its decision fetched
 * and ranked: the rank's stop first, then the fetch's cut, by the deadline
 * when it lowered the fetch's limit; null when it ran in full.
 */
function cutOf(r: RankReport | undefined): GuardCut | null {
  if (r === undefined) return null;
  const counts = { fetched: r.fetched, ranked: r.ranked };
  if (r.ranked < r.admitted) return { rule: GUARD_DEADLINE_ID, stage: "rank", ...counts };
  if (r.fetchCut)
    return {
      rule: r.byDeadline ? GUARD_DEADLINE_ID : GUARD_FETCH_LIMIT_ID,
      stage: "fetch",
      ...counts,
    };
  return null;
}

/**
 * Plane.guard (see the module comment). A malformed actor, time, question,
 * cap, candidate list, deadline or audience, or a purpose the policy does
 * not list, is refused with InvalidCallError before the log is touched.
 */
export async function guard(
  deps: PlaneDeps,
  actor: Actor,
  query: GuardQuery,
): Promise<GuardResult> {
  const timer = deps.timer;
  const start = timer?.();
  checkCall(actor, query?.at, "guard");
  const { question } = query;
  if (typeof question !== "string" || question.trim() === "")
    throw new InvalidCallError("Plane.guard: the question must be text with at least one word");
  const k = query.k ?? GUARD_K_DEFAULT;
  if (typeof k !== "number" || !Number.isInteger(k) || k < 1 || k > GUARD_K_MAX)
    throw new InvalidCallError(
      `Plane.guard: k must be an integer from 1 to ${GUARD_K_MAX}, not ${JSON.stringify(query.k)}`,
    );
  const candidates = candidatesOf(query.candidates);
  const deadline = deadlineOf(query.deadline_ms, timer);
  const r = deps.retrieval;
  if (
    r?.pipeline === "index" &&
    r.fetch !== undefined &&
    (typeof r.fetch !== "number" || !Number.isInteger(r.fetch) || r.fetch < 1)
  )
    throw new InvalidCallError(
      `Plane.guard: the text index's fetch limit must be a whole number of at least 1, not ${JSON.stringify(r.fetch)}`,
    );
  // Card GV34: checked last, so its digest, the one part read from the log's
  // keyring, is taken only for a call every other check let through.
  const audience = audienceOf(query.audience, actor, () => deps.digest?.current);
  const marks: Partial<Record<GuardStage, number>> = {};
  let report: RankReport | undefined;
  // Card GV7: the time left, on the injected timer, from the call's start.
  const left =
    deadline === undefined || timer === undefined || start === undefined
      ? undefined
      : () => deadline - (timer() - start);
  const hooks = {
    cap: k,
    ...(candidates === undefined ? {} : { candidates }),
    ...(timer === undefined
      ? {}
      : {
          mark: (stage: GuardStage) => {
            marks[stage] = timer();
          },
        }),
    // What the decision fetched and ranked, for `complete` and `cut`.
    report: (rr: RankReport) => {
      report = rr;
    },
    ...(left === undefined ? {} : { left }),
    ...(audience === undefined ? {} : { audience }),
  };
  const readQuery = {
    text: question,
    at: query.at,
    ...(query.purpose === undefined ? {} : { purpose: query.purpose }),
  };
  let read: ReadResult;
  try {
    // Card GV6: under the batch option the guard is decided with the others
    // that arrive with it, on one read snapshot, and answered only once the
    // batch's read events have committed (plane/batch.ts). Card GV7: a guard
    // with a deadline takes the single path, whose wait for the lock its
    // deadline bounds.
    read =
      deps.commit?.batch !== undefined && left === undefined
        ? await batchedRead(deps, actor, readQuery, hooks)
        : await filteredRead(deps, actor, readQuery, undefined, hooks);
  } catch (e) {
    // Card GV21: the connection lost in the middle of the call fails closed,
    // an empty context with its rule, whether or not a commit on its way was
    // applied (DbConnectionLostError.in_doubt); the next call connects again
    // (db/postgres.ts).
    if (e instanceof DbConnectionLostError)
      return {
        items: [],
        explanations: [],
        filtered: 0,
        event: null,
        decision_id: null,
        policy_id: GUARD_CONNECTION_LOST_ID,
        timings: start === undefined ? null : timingsOf(start, marks),
        complete: false,
        cut: { rule: GUARD_CONNECTION_LOST_ID, stage: "lock", fetched: 0, ranked: 0 },
      };
    if (!(e instanceof DeadlineMissError)) throw e;
    // Card GV7: the deadline passed before the lock was taken, or the lock
    // was not taken in the time left. An empty context with the deadline's
    // rule; nothing decided, nothing recorded (ADR 0073, decision 9).
    return {
      items: [],
      explanations: [],
      filtered: 0,
      event: null,
      decision_id: null,
      policy_id: GUARD_DEADLINE_ID,
      timings: start === undefined ? null : timingsOf(start, marks),
      complete: false,
      cut: { rule: GUARD_DEADLINE_ID, stage: "lock", fetched: 0, ranked: 0 },
    };
  }
  // A guard on the text index reports its fetch's cut with or without a
  // deadline (card GV52's point for card GV7: `complete` says it too).
  const cut = cutOf(report);
  return {
    items: read.items,
    explanations: read.explanations,
    filtered: read.filtered,
    event: read.event,
    decision_id: read.event.id,
    policy_id: read.event.policy_id,
    timings: start === undefined ? null : timingsOf(start, marks),
    complete: cut === null,
    cut,
  };
}

/** Each stage's time: from the end of the one before (the call's start for the first) to its own end. */
function timingsOf(start: number, marks: Partial<Record<GuardStage, number>>): GuardTimings {
  let previous = start;
  const out = {} as GuardTimings;
  for (const stage of GUARD_STAGES) {
    const end = marks[stage] ?? previous;
    out[stage] = Math.max(0, end - previous);
    previous = end;
  }
  return out;
}
