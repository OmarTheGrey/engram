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
// The resolve stage reads the asker's principal snapshot (card GV4,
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
// policy does not list is refused. An audience is refused, naming the card
// that builds it (GV34), until it lands: a caller never gets a guard that
// silently ignores what it asked for.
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
// reads nothing of the reach (card GV35's second review). The fetch seeks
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
import { type Actor, InvalidCallError } from "../actor.ts";
import type { PlaneDeps, ReadResult } from "../plane.ts";
import { NotImplementedYet } from "../plane.ts";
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
 * The longest deadline a guard takes, in milliseconds (card GV7): a minute,
 * longer than either backend waits for the log's lock by itself, so a
 * deadline never lengthens that wait.
 */
export const GUARD_DEADLINE_MAX_MS = 60_000;
/** The rule of a guard its deadline cut (card GV7): at the lock, the fetch or the rank. */
export const GUARD_DEADLINE_ID = "engram/guard/deadline";
/** The rule of a guard whose fetch on the text index left out a live match at the plane's own limit (card GV7). */
export const GUARD_FETCH_LIMIT_ID = "engram/guard/fetch-limit";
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
  /** Who will see or hear the answer; refused until card GV34 lands. */
  audience?: readonly string[];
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
 * (card GV4's epoch) and whether the log ever held a withhold (card TW11's
 * mark), and, once the log is marked, a person's own withhold state: of a
 * person the asker reaches only through grants, every facet withhold and the
 * pause are read on every read whatever they cover (a granted item's facet
 * lies in its content), so rows read move with their number (at most
 * WITHHOLD_LIMIT), and whether that person holds any row in force adds, on a
 * read by id or a guard over candidates, a count over that person's items in
 * the asker's reach (card GV8's review; the property's stated arm bounds the
 * number). Hidden writes landing between resolve and the lock are read whole
 * under the lock (the events after the resolved head), so the claim is
 * parity in the number of hidden items, not in hidden activity during that
 * window. Returning any of these would be a disclosure change under card
 * GV31's classes, not this card's.
 * A guard whose deadline passed before it took the log's lock (card GV7)
 * decided and recorded nothing: no items, `event` and `decision_id` null,
 * `policy_id` GUARD_DEADLINE_ID, `cut` its stage `lock`.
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

/** The parts of a guard not yet built, each with its card, in the order they are checked. */
const NOT_YET: readonly { field: "audience"; card: string }[] = [
  { field: "audience", card: "GV34" },
];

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
 * cap, candidate list or deadline, or a purpose the policy does not list, is
 * refused with InvalidCallError, and an audience with NotImplementedYet naming
 * its card, before the log is touched.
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
  for (const { field, card } of NOT_YET)
    if (query[field] !== undefined) throw new NotImplementedYet(`guard (${field})`, card);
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
