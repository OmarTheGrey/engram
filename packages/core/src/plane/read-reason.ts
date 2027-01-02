// The read event's reason, written and parsed in one place (plan
// docs/tasks/gate-b-plan.md, decision 5; ADR 0027, decision 7). The read path
// (read.ts) writes its counts into the event's reason with formatReadReason;
// a surface that shows them (the inspector's explain view, card E8.6) gets
// them back with readCounts, so no surface parses the reason by hand. A
// property test round-trips every count through both.
//
// The categories: of the candidates (items in the reader's reach that match
// the query), `returned` were admitted; `filtered` were removed by the read
// filter, the sum of `outside_validity` (the validity window at the read
// time), `not_active` (a status other than active), `expired` (past their
// ttl before any sweep) and `excluded` (reached through a grant whose class
// or expiry fails); `out_of_reach` projected items were outside the reader's
// reach and never candidates (decision D5: the reader is not told this
// number, the event is). What the reader is shown of its read event, the
// event Plane.read returns, its timeline and its explain counts, carries
// `shownReadReason`'s form instead, whose last count clause says that items
// out of reach are not counted for it (card RD2: a count of what the reader
// cannot reach tells it how much the log holds); the log keeps the number
// for the operator's audit, dogfood and telemetry exports. On a plane built with the core retrieval pipeline
// and a read limit (ADR 0009, proposed amendment of 2026-11-02), `cut`
// admitted items ranked below the limit and were not returned (PR #25 review
// round 3, V-6); any other read's reason has no such clause, and its counts
// no `cut`. A read of one item by its id (Plane.readById, card E8.14) ends
// its reason with `; read by id <id>`, naming the id the reader asked for;
// its counts are those of any read, over at most one candidate. A twin's ask
// (card TW13, ADR 0068) ends its logged reason with `; asked of <person>`,
// naming the person asked about so the person's record of asks (card TW14)
// finds a refused ask too; shownReadReason drops that clause, so the asker
// is shown the same reason whether the person exists or not. A guard (card
// GV1, Plane.guard) ends its reason with `; guard`, then `; cut to <k> of
// <n>` when its cap cut the n admitted items to its first k; its counts are
// those of any read, `returned` being what the guard returned. A guard given
// an external retriever's candidates (card GV40) names, after `; guard`, how
// many distinct ids were proposed and how many the read filter admitted
// before the cap (`; <p> ids proposed, <a> admitted`); the proposed count is
// the asker's own input, so the reader is shown it too. A guard on the text
// index (card GV5) whose fetch left out a matching item in the asker's reach
// names the fetch's limit before any cap clause (`; fetch cut at <m>`): what
// it was offered is the first m in the fetch's order, not every match. A guard
// its deadline cut (card GV7) names, after any fetch clause and before any
// cap clause, how many admitted candidates it ranked of those it fetched
// (`; cut at deadline after <n> of <m> fetched`), counts only, never an item;
// its fetched count is the candidates'. A read or guard declaring a purpose
// (card GV10) ends its reason with `; purpose <p>`, the reader's own input,
// shown to it too; its counts never count an item above the reader's
// clearance, which is out of its reach. A guard naming an audience (card
// GV34) ends its reason, after any purpose clause, with `; audience <n>
// <digest>`: the distinct ids it named and a digest of them, never an id,
// shown to the asker as written; its counts never count an item a member
// of the audience may not read, which is out of the guard's reach. A viewer's
// read for view as (card GV24, plane/view-as.ts) ends its reason with
// `; viewing as <actor> (level <level>, member of <scopes>)`, and ` for
// purpose <p>` when the named actor's guard declared one: the viewer's own
// input, shown to it too, naming the actor whose guard was decided over the
// viewer's returned items and recorded nowhere, as the viewer described it,
// since nothing checks the description and the answer depends on it. No read
// has both, since view as names no audience. A plain read's
// reason has none of these clauses, byte for byte as before the cards.
import { z } from "zod";
import { shownStubReason } from "../log/chain.ts";
import { clauseIn, withoutClause } from "../policy/person-acts.ts";
import type { MemoryEvent, ScopeLevel } from "../schema.ts";

const count = z.int().nonnegative();

/** The counts a read event's reason carries (see the module comment). */
export const ReadCounts = z
  .strictObject({
    returned: count,
    candidates: count,
    filtered: count,
    outside_validity: count,
    not_active: count,
    expired: count,
    excluded: count,
    cut: count.optional().meta({
      description:
        "Admitted items the read limit cut: present only on a read by a plane with the core retrieval pipeline and a limit.",
    }),
    out_of_reach: count.optional().meta({
      description:
        "Projected items outside the reader's reach, never candidates: in the log's own record of a read only. A reader is never shown it (card RD2), so its explain counts have none.",
    }),
  })
  .meta({
    description:
      "The counts a read event's reason records: returned of candidates, the filtered total and its categories, the admitted items a read limit cut (when the plane has one), and, in the log's own record only, the projected items outside the reader's reach (never candidates).",
  });
export type ReadCounts = z.infer<typeof ReadCounts>;

/**
 * The reason a read event carries for `counts`; `filtered` is the sum of its
 * four categories, and the cut clause appears exactly when `cut` is given.
 * `validAt`, when the reader asked for validity windows at a time other than
 * the read's own (card RV5, finding RV-SRF-2), ends the reason with
 * `; validity windows judged at <time>`: the event's `ts` stays the read's
 * own time, and the schema has no field for the other (no schema change).
 * `byId`, on a read of one item by its id (card E8.14), ends it with
 * `; read by id <id>` after any validity clause. Counts with no
 * `out_of_reach` give the form a reader is shown (card RD2), its count
 * clause OUT_OF_REACH_WITHHELD, as shownReadReason makes it. `guard`, on a
 * guard's read (card GV1), ends it with `; guard`, and `; cut to <k> of <n>`
 * when its cap cut the admitted items; with candidates (card GV40), the
 * proposed and admitted counts between the two.
 */
export function formatReadReason(
  counts: ReadCounts,
  validAt?: string,
  byId?: string,
  narrowedBy?: string,
  askedOf?: string,
  guard?: GuardMark,
  purpose?: string,
  viewing?: Viewing,
): string {
  const c = counts;
  return (
    `returned ${c.returned} of ${c.candidates} candidates; ${c.filtered} filtered ` +
    `(${c.outside_validity} outside the validity window, ${c.not_active} not active, ` +
    `${c.expired} past their ttl, ` +
    `${c.excluded} by a grant's class or expiry); ` +
    (c.cut === undefined ? "" : `${c.cut} cut by the read limit; `) +
    (c.out_of_reach === undefined
      ? OUT_OF_REACH_WITHHELD
      : `${c.out_of_reach} projected ${c.out_of_reach === 1 ? "item" : "items"} outside the reader's reach ` +
        "were not candidates") +
    (validAt === undefined ? "" : `${VALID_AT_CLAUSE}${validAt}`) +
    (narrowedBy === undefined ? "" : `${NARROWED_CLAUSE}${narrowedBy}`) +
    (byId === undefined ? "" : `${BY_ID_CLAUSE}${byId}`) +
    (askedOf === undefined ? "" : `${ASKED_CLAUSE}${askedOf}`) +
    (guard === undefined
      ? ""
      : `${GUARD_CLAUSE}${
          guard.candidates === undefined
            ? ""
            : `; ${guard.candidates.proposed} ${guard.candidates.proposed === 1 ? "id" : "ids"} proposed, ${guard.candidates.admitted} admitted`
        }${guard.fetch === undefined ? "" : `${FETCH_CLAUSE}${guard.fetch.limit}`}${
          guard.deadline === undefined
            ? ""
            : `${DEADLINE_CLAUSE}${guard.deadline.ranked} of ${guard.deadline.fetched} fetched`
        }${guard.cut === null ? "" : `${CUT_CLAUSE}${guard.cut.k} of ${guard.cut.of}`}`) +
    (purpose === undefined ? "" : `${PURPOSE_CLAUSE}${purpose}`) +
    (guard?.audience === undefined
      ? ""
      : `${AUDIENCE_CLAUSE}${guard.audience.size} ${guard.audience.digest}`) +
    (viewing === undefined
      ? ""
      : `${VIEWING_CLAUSE}${viewing.actor} (level ${viewing.level}, member of ${viewing.memberships.length === 0 ? NO_SCOPE : viewing.memberships.join(", ")})${viewing.purpose === undefined ? "" : `${VIEWING_PURPOSE}${viewing.purpose}`}`)
  );
}

/**
 * What a viewer's read for view as records of the view (card GV24): the actor
 * whose guard was decided over the viewer's returned items, its level and
 * scopes as the viewer described them, and that guard's purpose when it
 * declared one.
 */
export interface Viewing {
  actor: string;
  level: ScopeLevel;
  /** Scopes (schema.ts Scope), distinct. */
  memberships: readonly string[];
  purpose?: string;
}

/**
 * The actor a viewer's read viewed as, its level and scopes as the viewer
 * described them, and that guard's purpose (null when it declared none), from
 * the read event's reason (card GV24); null for any other read, any other
 * event, and a reason the plane did not write.
 */
export function readViewedAs(event: Pick<MemoryEvent, "op" | "reason">): {
  actor: string;
  level: ScopeLevel;
  memberships: string[];
  purpose: string | null;
} | null {
  if (event.op !== "read" || parseReadReason(event.reason) === null) return null;
  const m = REASON.exec(withoutClause(event.reason));
  if (m?.[27] === undefined) return null;
  return {
    actor: m[27],
    level: m[28] as ScopeLevel,
    memberships: m[29] === NO_SCOPE ? [] : String(m[29]).split(", "),
    purpose: m[30] ?? null,
  };
}

/**
 * What a guard's read records of its cap (card GV1): `cut` is null when the
 * guard returned every item it ranked, else the cap `k` and the `of` items
 * ranked that it cut them from (k < of): all the admitted items unless a
 * deadline cut the rank (card GV7), when `of` is the ranked count and can be
 * fewer than `candidates.admitted` (card GV7's review, closed by card GV53).
 */
export interface GuardMark {
  cut: { k: number; of: number } | null;
  /**
   * On a guard given an external retriever's candidates (card GV40): the
   * distinct ids `proposed` and the `admitted` ones the read filter let
   * through, before the cap. Absent on a guard with the plane's own match.
   */
  candidates?: { proposed: number; admitted: number };
  /**
   * On a guard on the text index (card GV5) whose fetch left out a matching
   * item in the asker's reach: the fetch's limit, the most candidates it
   * offers. Absent when the fetch offered every match, and on any other guard.
   */
  fetch?: { limit: number };
  /**
   * On a guard its deadline cut (card GV7): `ranked` of the `fetched`
   * candidates were ranked before the time ran out, or the deadline lowered
   * the fetch's limit and the fetch left out a live match. Counts only,
   * never an item; absent on a guard the deadline did not cut.
   */
  deadline?: { ranked: number; fetched: number };
  /**
   * On a guard naming an audience (card GV34): how many distinct ids it
   * named, the asker left out, and a digest of them (plane/guard.ts
   * audienceDigest), never an id. Written last, after any purpose clause, as
   * `; audience <size> <digest>`. Absent on a guard with none.
   */
  audience?: { size: number; digest: string };
}

/**
 * Whether a read event is a guard's (Plane.guard, card GV1), and what its cap
 * cut, from its reason; null for a plain read, any other event, and a reason
 * the plane did not write.
 */
export function readGuard(event: Pick<MemoryEvent, "op" | "reason">): GuardMark | null {
  if (event.op !== "read" || parseReadReason(event.reason) === null) return null;
  const m = REASON.exec(withoutClause(event.reason));
  if (m?.[15] === undefined) return null;
  return {
    cut: m[22] === undefined ? null : { k: Number(m[22]), of: Number(m[23]) },
    ...(m[16] === undefined
      ? {}
      : { candidates: { proposed: Number(m[16]), admitted: Number(m[18]) } }),
    ...(m[19] === undefined ? {} : { fetch: { limit: Number(m[19]) } }),
    ...(m[20] === undefined ? {} : { deadline: { ranked: Number(m[20]), fetched: Number(m[21]) } }),
    ...(m[25] === undefined ? {} : { audience: { size: Number(m[25]), digest: m[26] as string } }),
  };
}

/**
 * What a narrowed read (ReadQuery.within, card TW6) was narrowed by, as its
 * reason names it ("scope", "scope and owner", "scope, owner and class",
 * and, narrowed to what the filter admits, "owner and admitted", card
 * TW13), else null: for any other read, any other event, and a reason the plane did
 * not write.
 */
export function readNarrowedBy(event: Pick<MemoryEvent, "op" | "reason">): string | null {
  if (event.op !== "read" || parseReadReason(event.reason) === null) return null;
  return REASON.exec(withoutClause(event.reason))?.[12] ?? null;
}

const VALID_AT_CLAUSE = "; validity windows judged at ";
const BY_ID_CLAUSE = "; read by id ";
const NARROWED_CLAUSE = "; narrowed by ";
const ASKED_CLAUSE = "; asked of ";
const GUARD_CLAUSE = "; guard";
const CUT_CLAUSE = "; cut to ";
const FETCH_CLAUSE = "; fetch cut at ";
const DEADLINE_CLAUSE = "; cut at deadline after ";
const PURPOSE_CLAUSE = "; purpose ";
const AUDIENCE_CLAUSE = "; audience ";
const VIEWING_CLAUSE = "; viewing as ";
const VIEWING_PURPOSE = " for purpose ";
const NO_SCOPE = "no scope";
/** The asked-of clause at a reason's end, as formatReadReason writes it. */
const ASKED_AT_END =
  /; asked of \S+?(?=; guard|; purpose [a-z][a-z0-9-]*(?:; audience [1-9]\d* \S+)?$|; audience [1-9]\d* \S+$|$)/;

/** What a reader is shown in place of the out-of-reach count (card RD2). */
export const OUT_OF_REACH_WITHHELD =
  "items outside the reader's reach are not counted for the reader";

const OUT_OF_REACH_COUNT =
  /(?<!\d)\d+ projected (?:item|items) outside the reader's reach were not candidates/;

const REASON =
  /^returned (\d+) of (\d+) candidates; (\d+) filtered \((\d+) outside the validity window, (\d+) not active, (\d+) past their ttl, (\d+) by a grant's class or expiry\); (?:(\d+) cut by the read limit; )?(?:(\d+) projected (item|items) outside the reader's reach were not candidates|items outside the reader's reach are not counted for the reader)(?:; validity windows judged at (\S+))?(?:; narrowed by ((?:scope|owner|class)(?:(?:, | and )(?:owner|class|admitted))*))?(?:; read by id (\S+))?(?:; asked of (\S+))?(; guard(?:; (\d+) (id|ids) proposed, (\d+) admitted)?(?:; fetch cut at ([1-9]\d*))?(?:; cut at deadline after (\d+) of (\d+) fetched)?(?:; cut to (\d+) of (\d+))?)?(?:; purpose ([a-z][a-z0-9]*(?:-[a-z0-9]+)*))?(?:; audience ([1-9]\d*) (sha256:[0-9a-f]{64}|hmac-sha256:[0-9a-f]{8}:[0-9a-f]{64}))?(?:; viewing as (\S+?) \(level (person|role|team|org), member of (no scope|[A-Za-z0-9._\-/:]+(?:, [A-Za-z0-9._\-/:]+)*)\)(?: for purpose ([a-z][a-z0-9]*(?:-[a-z0-9]+)*))?)?$/;

/**
 * A read event's reason as its reader is shown it (card RD2): formatReadReason's
 * count of the projected items outside the reader's reach replaced by
 * OUT_OF_REACH_WITHHELD, and a twin's ask's `; asked of <person>` clause
 * dropped (card TW13), every other clause as written. Any other text, an
 * older read's or another event's, is returned as it is but for that count.
 */
export function shownReadReason(reason: string): string {
  // Card GV18's third review: a rolled-up read's stub is shown without the
  // chain leaf it keeps, which commits to the out-of-reach count and the seq.
  const stub = shownStubReason(reason);
  if (stub !== null) return stub;
  // Card TW62's second review, finding A: a read made with a key an agent
  // made for its person ends with that key's clause, which stays shown.
  const c = clauseIn(reason);
  const body = c === null ? reason : reason.slice(0, c.at);
  const clause = c === null ? "" : reason.slice(c.at);
  return `${body.replace(OUT_OF_REACH_COUNT, OUT_OF_REACH_WITHHELD).replace(ASKED_AT_END, "")}${clause}`;
}

/**
 * The person a twin's ask was about (formatReadReason's `askedOf`, card
 * TW13), from the read event as the log keeps it, else null: for any other
 * read, any other event, a reason the plane did not write, and the form a
 * reader is shown, which has no such clause.
 */
export function readAskedOf(event: Pick<MemoryEvent, "op" | "reason">): string | null {
  if (event.op !== "read" || parseReadReason(event.reason) === null) return null;
  return REASON.exec(withoutClause(event.reason))?.[14] ?? null;
}

/**
 * The time a read judged validity windows at when the reader named one
 * (formatReadReason's `validAt`), else null: for any other read, any other
 * event, and a reason the plane did not write. A read event's `ts` is the
 * time everything else was judged at.
 */
export function readValidAt(event: Pick<MemoryEvent, "op" | "reason">): string | null {
  if (event.op !== "read" || parseReadReason(event.reason) === null) return null;
  return REASON.exec(withoutClause(event.reason))?.[11] ?? null;
}

/**
 * The purpose a read declared (formatReadReason's `purpose`, card GV10),
 * else null: for a read declaring none, any other event, and a reason the
 * plane did not write.
 */
export function readPurpose(event: Pick<MemoryEvent, "op" | "reason">): string | null {
  if (event.op !== "read" || parseReadReason(event.reason) === null) return null;
  return REASON.exec(withoutClause(event.reason))?.[24] ?? null;
}

/**
 * The id a read of one item by its id asked for (formatReadReason's `byId`,
 * card E8.14), else null: for any other read, any other event, and a reason
 * the plane did not write.
 */
export function readByIdTarget(event: Pick<MemoryEvent, "op" | "reason">): string | null {
  if (event.op !== "read" || parseReadReason(event.reason) === null) return null;
  return REASON.exec(withoutClause(event.reason))?.[13] ?? null;
}

/**
 * What a read's reason says beyond its counts, read once (card GV59g: a rollup
 * asks it of every read of a log): readAskedOf, readValidAt and readByIdTarget
 * of it, and whether it ends with an agent's act's clause (clauseIn); null
 * where parseReadReason gives null. `reason` is a read event's.
 */
export function readSaid(reason: string): {
  askedOf: string | null;
  validAt: string | null;
  byId: string | null;
  delegated: boolean;
} | null {
  const c = clauseIn(reason);
  const m = REASON.exec(c === null ? reason : reason.slice(0, c.at));
  if (m === null || countsOf(m) === null) return null;
  return {
    askedOf: m[14] ?? null,
    validAt: m[11] ?? null,
    byId: m[13] ?? null,
    delegated: c !== null,
  };
}

/**
 * The counts in a reason formatReadReason wrote, or null for any other text
 * (an older read event, or one whose filtered total is not its categories' sum).
 */
export function parseReadReason(reason: string): ReadCounts | null {
  // A minted key's read ends with its clause (card TW62's second review, A).
  const m = REASON.exec(withoutClause(reason));
  return m === null ? null : countsOf(m);
}

/** The counts REASON found, or null where they do not agree with one another. */
function countsOf(m: RegExpExecArray): ReadCounts | null {
  const [returned, candidates, filtered, outside_validity, not_active, expired, excluded] = m
    .slice(1, 8)
    .map(Number) as [number, number, number, number, number, number, number];
  const out = m[9] === undefined ? undefined : Number(m[9]);
  const counts: ReadCounts = {
    returned,
    candidates,
    filtered,
    outside_validity,
    not_active,
    expired,
    excluded,
    ...(m[8] === undefined ? {} : { cut: Number(m[8]) }),
    ...(out === undefined ? {} : { out_of_reach: out }),
  };
  if (filtered !== outside_validity + not_active + expired + excluded) return null;
  if (out !== undefined && m[10] !== (out === 1 ? "item" : "items")) return null;
  // A guard's cut (card GV1) is to what it returned, from more than that.
  if (m[22] !== undefined && (Number(m[22]) !== returned || Number(m[23]) <= returned)) return null;
  // A fetch's cut (card GV5) is never a guard over a retriever's ids, and
  // offers no more candidates than its limit.
  if (m[19] !== undefined && (m[16] !== undefined || candidates > Number(m[19]))) return null;
  // A guard's candidates (card GV40): its noun agrees with its count, and it
  // admitted no more than were proposed and exactly what it returned or cut.
  // Under a deadline's cut (card GV7) the admitted count is still the read
  // filter's, and what it returned or cut is what the deadline left ranked,
  // no more than it admitted.
  if (m[16] !== undefined) {
    const proposed = Number(m[16]);
    const admitted = Number(m[18]);
    if (m[17] !== (proposed === 1 ? "id" : "ids") || admitted > proposed) return null;
    const ranked = m[23] === undefined ? returned : Number(m[23]);
    if (m[20] === undefined ? admitted !== ranked : Number(m[20]) !== ranked || ranked > admitted)
      return null;
  }
  // A deadline's cut (card GV7) fetched exactly the candidates and ranked no
  // more than it fetched.
  if (m[20] !== undefined && (Number(m[21]) !== candidates || Number(m[20]) > candidates))
    return null;
  // An audience (card GV34) is a guard's alone.
  if (m[25] !== undefined && m[15] === undefined) return null;
  return counts;
}

/** The counts of a read event; null for any other event or a reason the plane did not write. */
export function readCounts(event: Pick<MemoryEvent, "op" | "reason">): ReadCounts | null {
  return event.op === "read" ? parseReadReason(event.reason) : null;
}

/**
 * The counts of a read event as its reader is shown them (card RD2): those
 * of shownReadReason's form, with no out-of-reach number; null as for readCounts.
 */
export function readerCounts(event: Pick<MemoryEvent, "op" | "reason">): ReadCounts | null {
  return readCounts({ op: event.op, reason: shownReadReason(event.reason) });
}
