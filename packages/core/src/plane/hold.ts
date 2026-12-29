// Hold for the owner before an answer leaves (card TW18; ADR 0063,
// decisions 7 and 9, and the Twin plan's section 8; ADR 0053 as cards TW16
// and TW18 amend it). A person marks a facet, an asker, or every answer of
// their twin review-first; an answer such a mark covers is recorded as a
// held candidate instead of given (twin-answer.ts twinAnswerHold), which
// opens one request in the person's approval queue; the person releases,
// edits or declines it; the asker then receives the answer, never the item.
//
// The marks (markReviewFirst, clearReviewFirst, reviewMarks). Plane-owned
// metadata in a side table (migration 13, hold-table.ts; ADR 0038's
// pattern), registered for erasure (side-tables.ts), each set or clear one
// gate event naming no item and no scope, so only the person's own principal
// sees it, the asker a mark names included. Set by the person from their own
// person context, as user: the person, or an agent under their delegated
// authority (the authority actor, the person with source user), each act of
// an agent's then leaving the person a notice; never by the agent's content
// actor (`engram/hold/source`). A mark is set only under a policy whose
// approval route for the person's scope names its owner (else
// `engram/approval/off` or `engram/approval/route`): no one else could
// release what it holds. Another person's mark, and an id the log never
// held, are refused alike (`engram/hold/unknown`).
//
// The release (releaseHeldAnswer). A close that is not a promotion (ADR
// 0053's decision 3 as card TW18 amends it): one write through the write gate
// (plannedWrite) of the held record's next version, retired, so it is never
// read, promoted or granted, holding the text as it is delivered: the
// checked prose, checked again against the ask's evidence as it stands now
// (every cited item still the person's, active, unchanged, not withheld from
// the asker, its grant still held; else `engram/hold/evidence` and nothing
// is delivered), rendered by the injected renderer with the review's own
// event, whose id the write takes, so the label says the person reviewed it
// and the stamp names the release. Its event's reason carries
// HELD_RELEASE_WORDS, which only this path writes; the approval queue reads
// the request closed as `released`, the owner's record (card TW14) lists the
// answer as told, and the asker's delivery (twinDeliveries) is a projection
// over such events addressed to that asker: a copy of the text, never the
// item, never a grant. The version keeps the kind of the words reviewed: the
// twin's words stay `model`; the person's own edit is theirs, `user`; and an
// agent's act under delegated authority records no word above `model`.
//
// The edit (editHeldAnswer). The person's own superseding version: new prose
// checked by card TW17's citation check against the ask's evidence as it
// stands (an answer that cites nothing is refused, `engram/hold/uncited`,
// and nothing changes), rendered, and written through the write gate as the
// held record's next version, still a candidate, which closes the request
// as `edited` and opens the next; then released. Written as user by the
// person, as `model` by an agent under delegated authority. The version
// keeps model content in its history, so it is never granted
// (`engram/grant/held-untrusted`).
//
// The decline is Plane.refuse (approvals.ts): one retire under
// `engram/approval/refused`; the asker is given the one refusal, never the
// person's reason. An expiry is the sweep's (Plane.expireRequests) and gives
// the asker the one refusal too. Neither delivers anything.
//
// Who decides: the owner alone, where the route names `owner` (ADR 0053's
// decision 7, widened by card TW18 for a held answer and nothing else); any
// other actor is refused as for an id the log never held
// (`engram/hold/unknown`), the event naming no scope. An agent under the
// owner's delegated authority may make every act (the lead's rule of
// 2026-12-09); the surface states the delegation (never a request body), the
// MCP tool shows the plan and binds it with a confirm token, the event is
// attested `delegated`, and one notice on card TW62's list (ADR 0071)
// stands for the person until card TW62's notice list marks it seen. A
// version pin (`reviewedVersion`) refuses an act on a version that moved on
// (`engram/approval/stale`).
import { createHash } from "node:crypto";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { allEvents, appendEvent } from "../events.ts";
import { itemById } from "../items.ts";
import type { PlaneDeps } from "../plane.ts";
import {
  clause,
  type Delegation,
  delegationProblem,
  type HeldEditReply,
  planRefusal,
  plans,
} from "../policy/person-acts.ts";
import { leastTrusted } from "../policy/promotion.ts";
import { inReasonContext } from "../reason-context.ts";
import { Id, type MemoryEvent, type MemoryItem } from "../schema.ts";
import { idProblem } from "../text.ts";
import { type CitationCheck, checkReply } from "../twin/citations.ts";
import { Facet } from "../twin/facets.ts";
import {
  HELD_EDIT_WORDS,
  HELD_RELEASE_WORDS,
  type HeldMark,
  HOLD_EVIDENCE_ID,
  HOLD_MARK_ID,
  HOLD_SOURCE_ID,
  HOLD_UNCITED_ID,
  HOLD_UNKNOWN_ID,
  HOLD_UNMARK_ID,
  holdOpening,
  holdSourceReason,
  recordOf,
  releaseIn,
  type TwinAnswerRecord,
} from "./answer-record.ts";
import {
  APPROVAL_EXPIRED_ID,
  APPROVAL_NO_REQUEST_ID,
  APPROVAL_OFF_ID,
  APPROVAL_STALE_ID,
  type ApprovalRequest,
  approvalQueue,
  askRouteProblem,
} from "./approvals.ts";
import {
  askerWords,
  deleteReviewMark,
  insertReviewMark,
  type ReviewMarkRow,
  reviewMarkById,
  reviewMarkRows,
} from "./hold-table.ts";
import { inWriteQueue } from "./queue.ts";
import { requestsIn, requestsOn } from "./request-events.ts";
import {
  agreed,
  askOf,
  evidenceOfAsk,
  heldReplyOf,
  type RenderedTwinAnswer,
  type TwinAnswerRenderer,
  type TwinReplyInput,
  TwinReplyShape,
} from "./twin-answer.ts";
import { checkWrite, type PlannedRefusal, type PlannedWrite, plannedWrite } from "./write.ts";

export {
  HELD_EDIT_WORDS,
  HELD_RELEASE_WORDS,
  HOLD_EVIDENCE_ID,
  HOLD_MARK_ID,
  HOLD_PROMOTE_ID,
  HOLD_RULE_IDS,
  HOLD_SOURCE_ID,
  HOLD_UNCITED_ID,
  HOLD_UNKNOWN_ID,
  HOLD_UNMARK_ID,
  HOLD_WRITE_ID,
} from "./answer-record.ts";
export { REVIEW_MARK_TABLE } from "./hold-table.ts";

/** What a review-first mark holds back: a facet's, one asker's, or every answer. */
export type ReviewTarget = { facet: Facet } | { asker: string } | { all: true };

/** The longest asker id a mark names. */
export const HOLD_ASKER_MAX = 200;

/** A review-first mark as its person is shown it. */
export interface ReviewMark {
  id: string;
  person: string;
  target: "facet" | "asker" | "all";
  facet: string | null;
  asker: string | null;
  set_at: string;
  set_seq: number;
  /** An agent set it under the person's delegated authority. */
  agent: boolean;
  /** Core's words for clearing it, which a surface's confirm step shows and binds. */
  plan: string;
}

/** What a mark's set or clear did. */
export interface MarkResult {
  decision: "allow" | "deny";
  /** The mark set, or cleared; null on a deny. */
  mark: ReviewMark | null;
  /** The act's event; for a mark already set, the event that set it. */
  event: MemoryEvent;
  /** The mark was already set: nothing was appended. */
  unchanged: boolean;
  /** The notice an act under delegated authority raised on card TW62's list (its first event); null otherwise. */
  notice: string | null;
  message: string;
}

/** The person's marks. */
export interface ReviewMarkList {
  /** False when the actor is not a person in their own context; then the list is empty. */
  answered: boolean;
  person: string;
  marks: ReviewMark[];
}

/** How a hold act is made: the version reviewed, and whether an agent made it under delegated authority. */
export interface HoldActOptions extends Delegation {
  /** The version the decider reviewed: an act on another is refused as stale. */
  reviewedVersion?: number;
}

/** The plans core words for each hold act, which a surface's confirm step shows and binds. */
export const holdPlans = {
  release: (h: { item_id: string; version: number; asker: string }) =>
    plans.holdRelease({ id: h.item_id, version: h.version }, h.asker),
  edit: (h: { item_id: string; version: number; asker: string }, reply: HeldEditReply) =>
    plans.holdEdit({ id: h.item_id, version: h.version }, h.asker, reply),
  decline: (h: { item_id: string; version: number; asker: string }) =>
    plans.holdDecline({ id: h.item_id, version: h.version }, h.asker),
  clear: (m: { id: string; person: string; set_seq: number }, seqs = true) =>
    plans.holdUnmark(m, seqs),
} as const;

/** Whether `actor` acts from its own person context: the person, or the person's agent under the same id. */
const personal = (actor: Actor) => actor.level === "person" && actor.memberships.includes(actor.id);

const shownMark = (row: ReviewMarkRow, seqs = true): ReviewMark => ({
  id: row.id,
  person: row.person,
  target: row.target,
  facet: row.facet,
  asker: row.asker,
  set_at: row.set_at,
  set_seq: row.set_seq,
  agent: row.agent,
  plan: holdPlans.clear(row, seqs),
});

const targetWords = (row: Pick<ReviewMarkRow, "target" | "facet" | "asker">) =>
  row.target === "facet"
    ? `answers whose evidence holds a fact of the ${row.facet} facet`
    : row.target === "asker"
      ? askerWords(row.asker)
      : "every answer";

function checkTarget(
  what: string,
  actor: Actor,
  target: unknown,
): Omit<ReviewMarkRow, "id" | "person" | "set_by" | "set_at" | "set_seq" | "agent"> {
  const bad = (why: string) => new InvalidCallError(`${what}: ${why}`);
  if (typeof target !== "object" || target === null) throw bad("name a facet, an asker or all");
  const t = target as Record<string, unknown>;
  const keys = Object.keys(t).filter((k) => t[k] !== undefined);
  if (keys.length !== 1) throw bad("name exactly one of facet, asker or all");
  if (keys[0] === "facet") {
    const facet = Facet.safeParse(t.facet);
    if (!facet.success) throw bad(`invalid facet ${JSON.stringify(t.facet)}`);
    return { target: "facet", facet: facet.data, asker: null };
  }
  if (keys[0] === "asker") {
    const asker = t.asker;
    if (
      typeof asker !== "string" ||
      !/^[a-z]+:[^\s]+$/.test(asker) ||
      asker.length > HOLD_ASKER_MAX
    )
      throw bad(
        `invalid asker ${JSON.stringify(asker)}; expected a principal id such as person:sam`,
      );
    const problem = idProblem(asker);
    if (problem !== null) throw bad(`the asker's id ${problem}`);
    if (asker === actor.id) throw bad("a person's own asks of their twin are never held");
    return { target: "asker", facet: null, asker };
  }
  if (keys[0] === "all" && t.all === true) return { target: "all", facet: null, asker: null };
  throw bad("name exactly one of facet, asker or all");
}

/** The clause a delegated act's reason ends with (card TW62), or nothing for the person's own act. */
const clauseOf = (actor: Actor, options: Delegation) =>
  options.delegated === true && options.plan !== undefined
    ? clause(actor.id, options.plan, options.asked)
    : "";

/** A surface's delegation checked before the log is touched (card TW62). */
function checkDelegation(what: string, options: Delegation): void {
  const problem = delegationProblem(what, options);
  if (problem !== null) throw new InvalidCallError(problem);
}

const markBase = (actor: Actor, at: string) => ({
  ts: at,
  actor: actor.id,
  schema_version: 1 as const,
  op: "gate" as const,
  item_id: null,
  scope_from: null,
  scope_to: null,
});

/** The words of a mark the actor may not clear: the same for another's and one the log never held. */
const unknownMarkReason = (id: string, actor: string) =>
  `no review-first mark ${id} of ${actor} to clear (card TW18): a mark is cleared only by the person whose twin it holds`;

/**
 * Marks `target` review-first for the actor's own twin (see the module
 * comment): one gate event naming no scope, and one row of the side table.
 * A mark already set is answered with its row and the event that set it,
 * nothing appended. An invalid actor, time or target is refused with
 * InvalidCallError before the log is touched.
 */
export async function markReviewFirst(
  deps: PlaneDeps,
  actor: Actor,
  target: ReviewTarget,
  at: string,
  options: Delegation = {},
): Promise<MarkResult> {
  checkCall(actor, at, "markReviewFirst");
  checkDelegation("markReviewFirst", options);
  const wanted = checkTarget("markReviewFirst", actor, target);
  const delegated = options.delegated === true;
  return inReasonContext(() =>
    inWriteQueue(deps.db, () =>
      deps.db.transaction((): MarkResult => {
        const { db, newId, policy } = deps;
        const deny = (policy_id: string, reason: string): MarkResult => ({
          decision: "deny",
          mark: null,
          event: appendEvent(db, {
            ...markBase(actor, at),
            id: newId(),
            decision: "deny",
            reason,
            policy_id,
          }),
          unchanged: false,
          notice: null,
          message: reason,
        });
        if (!personal(actor))
          return deny(
            HOLD_UNKNOWN_ID,
            `${actor.id} is not a person acting in their own person scope: only a person marks their own twin's answers review-first (card TW18)`,
          );
        if (actor.source !== "user")
          return deny(HOLD_SOURCE_ID, holdSourceReason(actor.id, actor.source));
        if (policy.approval === undefined)
          return deny(
            APPROVAL_OFF_ID,
            `the policy sets no approval block, so no held answer could be released or declined: ${actor.id}'s answers are not marked review-first (card TW18; a policy routes ${actor.id}'s requests to its owner first)`,
          );
        const route = askRouteProblem(policy, actor.id, "release, edit or decline a held answer");
        if (route !== null) return deny(route.policy_id, route.reason);
        const same = reviewMarkRows(db, actor.id).find(
          (r) => r.target === wanted.target && r.facet === wanted.facet && r.asker === wanted.asker,
        );
        if (same !== undefined) {
          const setBy = allEvents(db).find((e) => e.seq === same.set_seq) as MemoryEvent;
          return {
            decision: "allow",
            mark: shownMark(same, deps.planSeqs !== false),
            event: setBy,
            unchanged: true,
            notice: null,
            message: `${targetWords(same)} of ${actor.id}'s twin are marked review-first already (mark ${same.id}); nothing changed`,
          };
        }
        // Card TW62: an agent marks for its person on the plan it was confirmed on, asked last.
        if (delegated) {
          const planned = planRefusal(
            actor.id,
            options.plan,
            plans.holdMark(actor.id, targetWords(wanted)),
          );
          if (planned !== null) return deny(planned.policy_id, planned.reason);
        }
        const id = newId();
        const reason = `${actor.id} marked ${targetWords(wanted)} review-first (mark ${id}): from now on an answer of ${actor.id}'s twin it covers waits in ${actor.id}'s approval queue for release, edit or decline before it leaves (card TW18)${clauseOf(actor, options)}`;
        const event = appendEvent(db, {
          ...markBase(actor, at),
          id: newId(),
          decision: "allow",
          reason,
          policy_id: HOLD_MARK_ID,
        });
        const row: ReviewMarkRow = {
          id,
          person: actor.id,
          ...wanted,
          set_by: actor.id,
          set_at: at,
          set_seq: event.seq,
          agent: delegated,
        };
        insertReviewMark(db, row);
        return {
          decision: "allow",
          mark: shownMark(row, deps.planSeqs !== false),
          event,
          unchanged: false,
          // A notice on card TW62's list, named by its first event.
          notice: delegated ? event.id : null,
          message: reason,
        };
      }),
    ),
  );
}

/**
 * Clears the actor's review-first mark `markId` (see the module comment): one
 * gate event naming no scope, the row deleted. A mark the actor does not
 * hold is refused as one the log never held. Answers already held stay held.
 */
export async function clearReviewFirst(
  deps: PlaneDeps,
  actor: Actor,
  markId: string,
  at: string,
  options: Delegation = {},
): Promise<MarkResult> {
  checkCall(actor, at, "clearReviewFirst");
  checkDelegation("clearReviewFirst", options);
  if (!Id.safeParse(markId).success)
    throw new InvalidCallError(
      `clearReviewFirst: invalid mark id ${JSON.stringify(markId)}; expected a mark's id from the list`,
    );
  const delegated = options.delegated === true;
  return inReasonContext(() =>
    inWriteQueue(deps.db, () =>
      deps.db.transaction((): MarkResult => {
        const { db, newId } = deps;
        const deny = (policy_id: string, reason: string): MarkResult => ({
          decision: "deny",
          mark: null,
          event: appendEvent(db, {
            ...markBase(actor, at),
            id: newId(),
            decision: "deny",
            reason,
            policy_id,
          }),
          unchanged: false,
          notice: null,
          message: reason,
        });
        const row = reviewMarkById(db, markId);
        if (row === undefined || !personal(actor) || row.person !== actor.id)
          return deny(HOLD_UNKNOWN_ID, unknownMarkReason(markId, actor.id));
        if (actor.source !== "user")
          return deny(HOLD_SOURCE_ID, holdSourceReason(actor.id, actor.source));
        if (delegated) {
          const planned = planRefusal(
            actor.id,
            options.plan,
            plans.holdUnmark(row, deps.planSeqs !== false),
          );
          if (planned !== null) return deny(planned.policy_id, planned.reason);
        }
        const reason = `${actor.id} cleared the review-first mark ${row.id} on ${targetWords(row)}: an answer it covered is given as before, and any answer it held stays held until released, edited or declined (card TW18)${clauseOf(actor, options)}`;
        const event = appendEvent(db, {
          ...markBase(actor, at),
          id: newId(),
          decision: "allow",
          reason,
          policy_id: HOLD_UNMARK_ID,
        });
        deleteReviewMark(db, row.id);
        return {
          decision: "allow",
          mark: shownMark(row, deps.planSeqs !== false),
          event,
          unchanged: false,
          notice: delegated ? event.id : null,
          message: reason,
        };
      }),
    ),
  );
}

/** What a surface asks the plan of a hold act of (card TW62's POST /acts/plan, ADR 0071). */
export interface HoldPlanRequest {
  act: "hold-mark" | "hold-unmark" | "hold-release" | "hold-edit" | "hold-decline";
  /** The mark (hold-unmark) or the held answer (release, edit, decline). */
  id?: string;
  /** hold-edit: the new prose as it will be submitted, a reply with no lists. */
  answer?: string;
  /** hold-edit: the whole reply as it will be submitted (the fold review). */
  reply?: HeldEditReply;
  /** hold-mark: the facet, the asker, or every answer. */
  facet?: string;
  asker?: string;
  all?: boolean;
}

/**
 * The plan of a hold act of the actor's own as the plane words it now, for a
 * surface's confirm step (card TW62): a mark by what it will hold, a mark's
 * clearing by its id and seq, a held answer by its id, version and asker
 * (an edit, by the new prose's hash too). Null for anything that is not the
 * actor's own, alike for another person's and for none. Decides nothing and
 * appends no event.
 */
export function holdPlanOf(
  deps: Pick<PlaneDeps, "db" | "planSeqs">,
  actor: Actor,
  request: HoldPlanRequest,
  at: string,
): { plan: string; reason: string } | null {
  checkCall(actor, at, "holdPlanOf");
  if (!personal(actor)) return null;
  const { db } = deps;
  if (request.act === "hold-mark") {
    let wanted: ReturnType<typeof checkTarget>;
    try {
      wanted = checkTarget("holdPlanOf", actor, {
        ...(request.facet === undefined ? {} : { facet: request.facet }),
        ...(request.asker === undefined ? {} : { asker: request.asker }),
        ...(request.all === undefined ? {} : { all: request.all }),
      });
    } catch {
      return null;
    }
    return {
      plan: plans.holdMark(actor.id, targetWords(wanted)),
      reason: "the plan of a review-first mark",
    };
  }
  const id = request.id ?? "";
  if (request.act === "hold-unmark") {
    const row = reviewMarkById(db, id);
    if (row === undefined || row.person !== actor.id) return null;
    return {
      plan: plans.holdUnmark(row, deps.planSeqs !== false),
      reason: `the plan of mark ${row.id} as it stands`,
    };
  }
  const item = itemById(db, id);
  if (holdOpening(db, item) === undefined || item === undefined) return null;
  if (item.owner !== actor.id || item.scope !== actor.id) return null;
  const record = recordOf(item);
  if (record === undefined) return null;
  if (request.act === "hold-release")
    return {
      plan: plans.holdRelease(item, record.asker),
      reason: `the plan of the release of held answer ${item.id} as it stands`,
    };
  if (request.act === "hold-decline")
    return {
      plan: plans.holdDecline(item, record.asker),
      reason: `the plan of the decline of held answer ${item.id} as it stands`,
    };
  const edited =
    request.reply ??
    (typeof request.answer === "string" && request.answer !== ""
      ? { answer: request.answer }
      : undefined);
  if (edited === undefined || typeof edited.answer !== "string" || edited.answer === "")
    return null;
  return {
    plan: plans.holdEdit(item, record.asker, edited),
    reason: `the plan of an edit of held answer ${item.id} as it stands`,
  };
}

/** The actor's own review-first marks, in the order set; anyone not in their own person context gets none. Appends nothing. */
export function reviewMarks(
  deps: Pick<PlaneDeps, "db" | "planSeqs">,
  actor: Actor,
  at: string,
): ReviewMarkList {
  checkCall(actor, at, "reviewMarks");
  if (!personal(actor)) return { answered: false, person: actor.id, marks: [] };
  return {
    answered: true,
    person: actor.id,
    marks: reviewMarkRows(deps.db, actor.id).map((r) => shownMark(r, deps.planSeqs !== false)),
  };
}

/** One held answer as its owner is shown it. */
export interface HeldAnswer {
  item_id: string;
  /** The version its latest request was opened on: an edit's, after an edit. */
  version: number;
  read_id: string;
  asker: string;
  /** The kind of the words held: the twin's (`model`), or the person's own edit (`user`). */
  kind: MemoryItem["provenance"]["kind"];
  /** pending, released, denied (declined or otherwise closed) or expired. */
  state: "pending" | "released" | "denied" | "expired";
  /** Pending and past its expiry: the next sweep records it. */
  due: boolean;
  /** The text as it waits, or as it was delivered once released; null once an offboarding erased it. */
  text: string | null;
  cited_item_ids: string[];
  /** The cited items as they stand now, the person's own: their content, or null when gone. */
  citations: { item_id: string; content: MemoryItem["content"] | null }[];
  /** The marks that held it; empty when the write gate held it. */
  marks: HeldMark[];
  /** The rule its request was opened under. */
  held_under: string;
  opened_at: string;
  expires_at: string | null;
  closed_at: string | null;
  closed_by: string | null;
  /** The owner may release, edit or decline it now. */
  may_decide: boolean;
  /** Core's words for each act on it, which a surface's confirm step shows and binds. */
  plans: { release: string; decline: string };
}

/** The person's held answers. */
export interface HeldAnswerList {
  answered: boolean;
  person: string;
  held: HeldAnswer[];
}

/** The latest request of each held answer, in the order each first opened. */
function latestHolds(requests: readonly ApprovalRequest[]): ApprovalRequest[] {
  const latest = new Map<string, ApprovalRequest>();
  for (const r of requests) if (r.hold !== undefined) latest.set(r.item_id, r);
  return [...latest.values()];
}

/**
 * The actor's held answers at `at` (see the module comment): each answer of
 * its twin a mark or the write gate held, at its latest request, with its
 * text, its citations, its asker and its state. Answered only from the
 * actor's own person context; anyone else gets none. Appends nothing.
 */
export function heldAnswers(
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  at: string,
): HeldAnswerList {
  checkCall(actor, at, "heldAnswers");
  if (!personal(actor)) return { answered: false, person: actor.id, held: [] };
  const { db, policy } = deps;
  // Card GV59d2: the requests of the person's own scope, with the events they were read from.
  const { requests, events: byId } = requestsIn(db, policy, { scopes: [actor.id] }, at);
  const held: HeldAnswer[] = [];
  for (const r of latestHolds(requests)) {
    if (r.scope !== actor.id || r.hold === undefined) continue;
    const opening = byId.get(r.opened_by);
    const record = opening?.item ? recordOf(opening.item) : undefined;
    const released = r.state === "released" ? byId.get(r.closed_by as string) : undefined;
    const delivered = released === undefined ? undefined : releaseIn(released);
    const stored = itemById(db, r.item_id);
    const live = r.state === "pending" && !r.due && stored?.version === r.version;
    const subject = { item_id: r.item_id, version: r.version, asker: r.hold.asker };
    held.push({
      item_id: r.item_id,
      version: r.version,
      read_id: r.hold.read_id,
      asker: r.hold.asker,
      kind: opening?.item?.provenance.kind ?? "model",
      state:
        r.state === "released" || r.state === "expired" || r.state === "pending"
          ? r.state
          : "denied",
      due: r.due,
      text: delivered?.record.text ?? record?.text ?? null,
      cited_item_ids: [...r.hold.cited_item_ids],
      citations: r.hold.cited_item_ids.map((id) => {
        const cited = itemById(db, id);
        return {
          item_id: id,
          content: cited !== undefined && cited.owner === actor.id ? cited.content : null,
        };
      }),
      marks: record?.held_by ?? [],
      held_under: opening?.policy_id ?? "",
      opened_at: r.opened_at,
      expires_at: r.expires_at,
      closed_at: r.closed_at,
      closed_by: r.closed_by,
      may_decide: live && actor.source === "user" && askRouteProblem(policy, r.target) === null,
      plans: { release: holdPlans.release(subject), decline: holdPlans.decline(subject) },
    });
  }
  return { answered: true, person: actor.id, held };
}

/** What a release or an edit did. */
export interface HoldActResult {
  outcome: "released" | "edited" | "denied";
  /** The act's one event: the write, or its refusal. */
  event: MemoryEvent;
  /** The released text as the asker receives it; null unless released. */
  delivered: RenderedTwinAnswer | null;
  /** The edited answer as it now waits; null unless edited. */
  answer: RenderedTwinAnswer | null;
  /** The citation check the act ran; null when refused before it. */
  check: CitationCheck | null;
  /** The notice an act under delegated authority raised on card TW62's list (its first event); null otherwise. */
  notice: string | null;
  message: string;
}

/** The words of a held answer the actor may not decide: the same for another's and one the log never held. */
const unknownHeldReason = (id: string, actor: string) =>
  `no held answer ${id} of ${actor}'s twin to decide (card TW18): a held answer is released, edited or declined only by the person whose twin composed it`;

type Decided =
  | { kind: "refused"; refusal: PlannedRefusal }
  | {
      kind: "ok";
      item: MemoryItem;
      record: TwinAnswerRecord;
      request: ApprovalRequest;
      evidence: ReturnType<typeof evidenceOfAsk>["evidence"];
    };

/** The checks a release and an edit share, inside the write slot (see the module comment). */
function decideHeld(
  deps: PlaneDeps,
  actor: Actor,
  itemId: string,
  at: string,
  options: HoldActOptions,
): Decided {
  const { db, policy } = deps;
  const refuse = (policy_id: string, reason: string, scope_to: string | null): Decided => ({
    kind: "refused",
    refusal: { item_id: itemId, scope_to, reason, policy_id },
  });
  const item = itemById(db, itemId);
  const opening = holdOpening(db, item);
  if (
    item === undefined ||
    opening === undefined ||
    !personal(actor) ||
    item.owner !== actor.id ||
    item.scope !== actor.id
  )
    return refuse(HOLD_UNKNOWN_ID, unknownHeldReason(itemId, actor.id), null);
  if (actor.source !== "user")
    return refuse(HOLD_SOURCE_ID, holdSourceReason(actor.id, actor.source), item.scope);
  const pinned = options.reviewedVersion;
  if (pinned !== undefined && pinned !== item.version)
    return refuse(
      APPROVAL_STALE_ID,
      `${actor.id} reviewed version ${pinned} of the held answer ${item.id}, which is at version ${item.version} now: it changed since it was reviewed, so nothing is done; review the current version`,
      item.scope,
    );
  const request = requestsOn(db, policy, [item.id], at).findLast((r) => r.hold !== undefined);
  if (request === undefined || request.state !== "pending" || request.version !== item.version)
    return refuse(
      APPROVAL_NO_REQUEST_ID,
      `the held answer ${item.id} at version ${item.version} has no pending request: it was ${request?.state ?? "closed"}${request?.closed_by ? ` by event ${request.closed_by}` : ""}, so nothing is done (card TW18)`,
      item.scope,
    );
  if (request.due)
    return refuse(
      APPROVAL_EXPIRED_ID,
      `the request for the held answer ${item.id} at version ${item.version} expired at ${request.expires_at} with no decision: nothing is delivered, and its asker is given the one refusal (card TW18)`,
      item.scope,
    );
  const route = askRouteProblem(policy, request.target, "release, edit or decline a held answer");
  if (route !== null) return refuse(route.policy_id, route.reason, item.scope);
  const record = recordOf(item);
  const person: Actor = { id: actor.id, level: "person", memberships: [actor.id] };
  const ask = record === undefined ? undefined : askOf(db, person, record.read_id);
  if (record === undefined || ask === undefined)
    return refuse(
      HOLD_EVIDENCE_ID,
      `the ask the held answer ${item.id} answers is no longer in the log as an ask of ${actor.id}'s twin, so its evidence cannot be checked: nothing is done; decline it (card TW18)`,
      item.scope,
    );
  const { evidence } = evidenceOfAsk(deps, actor.id, ask, at);
  return { kind: "ok", item, record, request, evidence };
}

const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);

const hashOf = (text: string) => `sha256:${createHash("sha256").update(text).digest("hex")}`;

/**
 * Why a delegated release or edit's plan does not hold, asked after every
 * other rule, the write gate's included (the fold review): when the gate
 * would refuse the write anyway, the plan is not asked, so the write's own
 * refusal is recorded under the gate's rule; null when the plan holds.
 */
function planAfterGate(
  deps: PlaneDeps,
  writer: Actor,
  item: MemoryItem,
  at: string,
  options: Delegation,
  expected: () => string,
): { policy_id: string; reason: string } | null {
  if (checkWrite(deps, writer, item, at, true).decision !== "allow") return null;
  return planRefusal(writer.id, options.plan, expected());
}

function checkItemId(what: string, itemId: string, options: HoldActOptions) {
  if (!Id.safeParse(itemId).success)
    throw new InvalidCallError(
      `${what}: invalid item id ${JSON.stringify(itemId)}; expected a held answer's id`,
    );
  const pinned = options.reviewedVersion;
  if (pinned !== undefined && !(Number.isInteger(pinned) && pinned > 0))
    throw new InvalidCallError(
      `${what}: invalid reviewedVersion ${JSON.stringify(pinned)}; expected a positive integer`,
    );
}

/**
 * The owner's release of the held answer `itemId` (see the module comment):
 * its prose checked again against the ask's evidence as it stands, rendered
 * by `render` under the review's own event, and written as the record's
 * next version, retired, through the write gate. The asker then receives a
 * copy of the text (twinDeliveries). Every refusal is one deny event and
 * nothing is delivered. An invalid actor, time, id or pin is refused with
 * InvalidCallError before the log is touched.
 */
export async function releaseHeldAnswer(
  deps: PlaneDeps,
  actor: Actor,
  itemId: string,
  at: string,
  render: TwinAnswerRenderer,
  options: HoldActOptions = {},
): Promise<HoldActResult> {
  checkCall(actor, at, "releaseHeldAnswer");
  checkItemId("releaseHeldAnswer", itemId, options);
  checkDelegation("releaseHeldAnswer", options);
  const delegated = options.delegated === true;
  const eventId = deps.newId();
  let delivered: RenderedTwinAnswer | null = null;
  let checked: CitationCheck | null = null;
  let subject: { version: number; asker: string } | null = null;
  const written = await inReasonContext(() =>
    plannedWrite(deps, actor, at, (): PlannedWrite | PlannedRefusal => {
      const d = decideHeld(deps, actor, itemId, at, options);
      if (d.kind === "refused") return d.refusal;
      const { item, record, evidence } = d;
      const refuse = (reason: string): PlannedRefusal => ({
        item_id: item.id,
        scope_to: item.scope,
        reason,
        policy_id: HOLD_EVIDENCE_ID,
      });
      if (record.reply === undefined)
        return refuse(
          `the held answer ${item.id} was held by the write gate (${d.request.opened_by}), not by a review-first mark, so no checked prose was kept to check again: edit it, which checks it, or decline it (card TW18)`,
        );
      const check = checkReply(evidence, record.reply);
      checked = check;
      if (
        check.outcome !== "answer" ||
        check.text !== record.reply.answer ||
        !sameIds(check.cited_item_ids, record.cited_item_ids)
      )
        return refuse(
          `the evidence of the held answer ${item.id} no longer stands as it did when it was held (a cited item of ${actor.id}'s changed, was retired or withheld, or its grant to ${record.asker} ended): ${check.reason}; nothing is delivered: edit it, which checks it against the evidence as it stands, or decline it (card TW18)`,
        );
      const reply: TwinReplyInput = {
        answer: record.reply.answer,
        gaps: record.reply.gaps,
        conflicts: record.reply.conflicts,
      };
      // An agent's release is no review by the person: its label and stamp say
      // an agent released it under delegated authority (the fix pass, item 1).
      const review = delegated ? { ref: eventId, by: "agent" as const } : { ref: eventId };
      const shown = agreed(
        check,
        render(evidence, check, reply, record.model ?? "unknown", review),
      );
      delivered = shown;
      subject = { version: item.version, asker: record.asker };
      const released: TwinAnswerRecord = {
        ...record,
        text: shown.text,
        stamp: shown.stamp as TwinAnswerRecord["stamp"],
      };
      const writer: Actor = {
        ...actor,
        source: leastTrusted([item.provenance.kind, delegated ? "model" : "user"]),
      };
      const next = {
        ...item,
        version: item.version + 1,
        status: "retired",
        content: { twin_answer: released },
        provenance: { ...item.provenance, hash: hashOf(shown.text) },
        store_ref: null,
      } as MemoryItem;
      // Card TW62: an agent releases for its person on the plan it was confirmed
      // on, asked last: after the hold's rules and after the write gate.
      if (delegated) {
        const planned = planAfterGate(deps, writer, next, at, options, () =>
          plans.holdRelease(item, record.asker),
        );
        if (planned !== null) return { item_id: item.id, scope_to: item.scope, ...planned };
      }
      return {
        actor: writer,
        item: next,
        recordAs: (judged, note) => [
          judged,
          `${note}; ${HELD_RELEASE_WORDS}: ${actor.id} released the held answer ${item.id} at version ${item.version} to ${record.asker}; a copy of its text, labelled ${delegated ? `as released by ${actor.id}'s agent and not reviewed by ${actor.id}` : "as reviewed"}, is delivered to ${record.asker} alone, never the item and never a grant; the version is retired, so it is never read, promoted or granted${clauseOf(actor, options)}`,
        ],
        eventId,
        holdAct: true,
      };
    }),
  );
  const event = written.event;
  if (event.decision !== "allow" || written.item === null || subject === null)
    return {
      outcome: "denied",
      event,
      delivered: null,
      answer: null,
      check: checked,
      notice: null,
      message: `not released (${event.policy_id}): ${event.reason}`,
    };
  const { version, asker } = subject as { version: number; asker: string };
  // A notice on card TW62's list, named by its first event.
  const notice = delegated ? event.id : null;
  return {
    outcome: "released",
    event,
    delivered,
    answer: null,
    check: checked,
    notice,
    message: `released: a copy of the text, labelled ${delegated ? `as released by ${actor.id}'s agent, which ${actor.id} has not reviewed,` : `as reviewed by ${actor.id},`} is delivered to ${asker}; the held answer ${itemId} is retired at version ${version + 1}`,
  };
}

/** The owner's edit of a held answer: new prose, and optionally the model that wrote it. */
export interface HeldEdit {
  reply: TwinReplyInput;
  /** The model that wrote the new prose, when one did (an agent's edit); the held answer's own otherwise. */
  model?: string;
}

/**
 * The owner's edit of the held answer `itemId` (see the module comment): the
 * new prose checked by the citation check against the ask's evidence as it
 * stands, rendered, and written as the record's next version, still held.
 * An edit the check makes the one refusal is one deny event
 * (`engram/hold/uncited`) and nothing changes. An invalid actor, time, id,
 * pin or edit is refused with InvalidCallError before the log is touched.
 */
export async function editHeldAnswer(
  deps: PlaneDeps,
  actor: Actor,
  itemId: string,
  edit: HeldEdit,
  at: string,
  render: TwinAnswerRenderer,
  options: HoldActOptions = {},
): Promise<HoldActResult> {
  checkCall(actor, at, "editHeldAnswer");
  checkItemId("editHeldAnswer", itemId, options);
  checkDelegation("editHeldAnswer", options);
  const reply = TwinReplyShape.safeParse(edit?.reply);
  if (!reply.success)
    throw new InvalidCallError(
      `editHeldAnswer: invalid reply: ${reply.error.issues.map((i) => `${i.path.join(".") || "reply"}: ${i.message}`).join("; ")}`,
    );
  if (
    edit.model !== undefined &&
    (typeof edit.model !== "string" || edit.model.trim() === "" || edit.model.length > 200)
  )
    throw new InvalidCallError("editHeldAnswer: a model is named in at most 200 characters");
  const delegated = options.delegated === true;
  let shown: RenderedTwinAnswer | null = null;
  let checked: CitationCheck | null = null;
  let subject: { version: number; asker: string } | null = null;
  const written = await inReasonContext(() =>
    plannedWrite(deps, actor, at, (): PlannedWrite | PlannedRefusal => {
      const d = decideHeld(deps, actor, itemId, at, options);
      if (d.kind === "refused") return d.refusal;
      const { item, record, evidence } = d;
      const check = checkReply(evidence, reply.data);
      checked = check;
      if (check.outcome !== "answer")
        return {
          item_id: item.id,
          scope_to: item.scope,
          reason: `the edited prose of the held answer ${item.id} is the one refusal under the citation check: ${check.reason}; nothing changes: cite the evidence, or decline it (card TW18)`,
          policy_id: HOLD_UNCITED_ID,
        };
      const model = edit.model?.trim() ?? record.model ?? "unknown";
      const answer = agreed(check, render(evidence, check, reply.data, model));
      shown = answer;
      subject = { version: item.version, asker: record.asker };
      const next: TwinAnswerRecord = {
        ...record,
        cited_item_ids: [...answer.stamp.cited_item_ids],
        model,
        text: answer.text,
        stamp: answer.stamp as TwinAnswerRecord["stamp"],
        reply: heldReplyOf(check),
      };
      const writer: Actor = { ...actor, source: delegated ? "model" : "user" };
      const nextItem = {
        ...item,
        version: item.version + 1,
        status: "candidate",
        content: { twin_answer: next },
        provenance: { ...item.provenance, hash: hashOf(answer.text) },
        store_ref: null,
      } as MemoryItem;
      // Card TW62: an agent edits for its person on the plan it was confirmed
      // on, which names the whole reply, asked last: after the write gate.
      if (delegated) {
        const planned = planAfterGate(deps, writer, nextItem, at, options, () =>
          plans.holdEdit(item, record.asker, reply.data),
        );
        if (planned !== null) return { item_id: item.id, scope_to: item.scope, ...planned };
      }
      return {
        actor: writer,
        item: nextItem,
        recordAs: (judged, note) => [
          judged,
          `${note}; ${HELD_EDIT_WORDS}: ${actor.id} edited the held answer ${item.id} to ${record.asker} from version ${item.version} to ${item.version + 1}, its prose checked again against the ask's evidence; it stays held for ${actor.id}'s release, edit or decline${clauseOf(actor, options)}`,
        ],
        holdAct: true,
      };
    }),
  );
  const event = written.event;
  if (event.decision !== "allow" || written.item === null || subject === null)
    return {
      outcome: "denied",
      event,
      delivered: null,
      answer: null,
      check: checked,
      notice: null,
      message: `not edited (${event.policy_id}): ${event.reason}`,
    };
  const { version, asker } = subject as { version: number; asker: string };
  const notice = delegated ? event.id : null;
  return {
    outcome: "edited",
    event,
    delivered: null,
    answer: shown,
    check: checked,
    notice,
    message: `edited: the held answer ${itemId} is at version ${version + 1}, still held; release it to deliver it to ${asker}`,
  };
}

/** One answer the asker was given after the person's review, or the one refusal. */
export interface TwinDelivery {
  /** Whose twin answered. */
  person: string;
  /** The asker's own ask it answers. */
  read_id: string;
  /** released: the text, labelled as reviewed; refused: the person declined it or it expired, and the asker is given the one refusal. */
  state: "released" | "refused";
  /** When it was released; for a refusal, when the answer was first held, whatever closed it. */
  at: string;
  /** The text as delivered; null when refused. */
  text: string | null;
  /** Card TW15's stamp of the text as delivered; null when refused. */
  stamp: Record<string, unknown> | null;
  /** The release event that delivered it; null for every refusal, so a decline reads as an expiry does. */
  delivery_id: string | null;
}

/**
 * What `actor` was given of the answers held for review before they left
 * (see the module comment): a copy of each released answer's text, and the
 * one refusal for each the person declined or let expire, oldest first.
 * Never the item, its id, the person's reason, the route or the marks; a
 * pending one is not listed. Read from the log; appends nothing.
 */
export function twinDeliveries(
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  at: string,
): TwinDelivery[] {
  checkCall(actor, at, "twinDeliveries");
  const events = allEvents(deps.db);
  const byId = new Map(events.map((e) => [e.id, e]));
  const out: TwinDelivery[] = [];
  const queue = approvalQueue(deps.policy, events, at);
  // When each answer was first held: an edit opens a later request, never a later time here.
  const held = new Map<string, string>();
  for (const r of queue)
    if (r.hold !== undefined && !held.has(r.item_id)) held.set(r.item_id, r.opened_at);
  for (const r of latestHolds(queue)) {
    if (r.hold === undefined || r.hold.asker !== actor.id || r.scope === actor.id) continue;
    const base = { person: r.scope, read_id: r.hold.read_id };
    if (r.state === "released") {
      const e = byId.get(r.closed_by as string);
      const link = e === undefined ? undefined : releaseIn(e);
      // Erased with the person: nothing of the text is left to give.
      if (e === undefined || link === undefined) continue;
      out.push({
        ...base,
        state: "released",
        at: e.ts,
        text: link.record.text,
        stamp: link.record.stamp as Record<string, unknown>,
        delivery_id: e.id,
      });
      continue;
    }
    if (r.state === "pending" && !r.due) continue;
    // Every refusal, a decline or an expiry, recorded or due, has one shape
    // (the fix pass, item 2): timed at the hold, naming no event, so the
    // asker cannot tell a person's no from a request left to expire.
    out.push({
      ...base,
      state: "refused",
      at: held.get(r.item_id) ?? r.opened_at,
      text: null,
      stamp: null,
      delivery_id: null,
    });
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}
