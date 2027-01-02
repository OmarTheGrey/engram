// The approval queue (card E2.19 of the second absorb plan): a pure
// projection over the log, with no table and no event field of its own
// (docs/log/2026-11-25-ap2-decision-approvals-without-schema.md). A request
// is keyed by its item's id, version and target (review finding F3), so one
// version has at most one request per target, each with its own route and
// expiry.
//
// A request opens at the first of:
//   - a held write: an allowed `write` or `update` whose item lands as a
//     candidate (a scope that requires review, the injection screen's or a
//     content guard's hold, an import); its target is the item's scope;
//   - a `gate` event with decision `ask` that Plane.promote appends when a
//     promotion waits for a reviewer; its target is the event's `scope_to`.
// A later ask on the same version and target joins the open request and
// does not reopen or extend it, and a version and target whose request
// expired or was refused is closed for good: no ask reopens it. It closes at
// the first of:
//   approved  an allowed `promote` of the item into its target: in place, or
//             into a new version, which the item's own retirement, appended
//             with it, names (approval-events.ts successorOf). Never the
//             promotion of another item that names this one in its lineage,
//             which is what that item's writer states and may be of an item
//             they cannot read (card GV73);
//   expired   a `promote` deny into its target under `engram/approval/expired`:
//             the sweep (expireRequests) or a promotion attempted after it;
//   denied    an approver's refusal (`engram/approval/refused`: a `retire`
//             of a candidate refused in its own scope, or a `promote` deny for
//             a widening), any other allowed retire, evict or erasure of the
//             item, a promotion of it elsewhere, or a rewrite to another
//             version (which, if it is still a candidate, opens the new
//             version's request).
// A drift restore's ask (card D4, Plane.revalidate) opens a `restore`
// request on the retired procedure: each presentation is judged afresh on
// its own replay, so a new restore ask replaces an open restore request, and
// neither its expiry nor its refusal closes the version for a later
// presentation (review finding F4). An approver approves one by presenting
// the replay with `review` (Plane.revalidate).
//
// Routes and expiry are read from the policy the queue is given, the current
// one, for past requests too: events record no policy version (finding F7),
// so a policy change moves the routing and expiry of requests still open.
// Without an approval block the queue is still listed, and approval is ADR
// 0026's review as before; refusing and sweeping are off
// (`engram/approval/off`, finding F2).
// A request past its route's `expires_after` and not yet closed is still
// `pending`, marked `due`: the projection decides nothing, so an expiry is
// only ever what an event records (AGENTS.md rule 3).
//
// Routing is the policy's `approval` block (routeFor, policy/promotion.ts):
// a route narrows ADR 0026's eligible reviewers and never widens them, and
// `owner` is ADR 0049's owner acceptance. No approver may approve or refuse
// their own write: the reviewer rule (reviewerProblem) is asked first. The
// stale-base refusal of obsidian-wiki's staging (MIT, Ar9av/obsidian-wiki at
// 7da8def05ab4, obsidian_wiki/staging.py; ported: the design, rewritten) is
// the version key and the `reviewedVersion` pin: a decision is about the
// version its approver reviewed, and a rewrite closes the request.
//
// A question asked of a person (card TW16, ADR 0053 as card TW16 amends it;
// plane/ask.ts) is a held write like any other: Plane.askPerson's own event
// (`engram/ask/open`) lands a candidate of kind `external` in the person's
// scope, so the queue opens a request on it, with the person's route and
// expiry, and marks it an ask (`ask`, with the asker). It closes as
//   answered  the owner's close under `engram/ask/answered` (a retire, after
//             the note or grant that answered it), never a promotion;
//   denied    the owner's decline (Plane.refuse, `engram/approval/refused`)
//             or anything else that closes a held write;
//   expired   as any request does.
// Only its owner is shown it in Plane.approvals, with the question's words,
// and only its owner, acting as user, declines it (the person, or since card
// TW62 an agent under their delegated authority, on a plan, recorded as the
// agent's act): the route's `owner` decides alone here, widening ADR 0053's
// decision 7 for asks and for nothing else. A log with no ask gives every
// request exactly the fields and states it gave before the card.
//
// A held answer (card TW18, ADR 0053 as card TW18 amends it; plane/hold.ts)
// is a held write too: the twin's answer record, written as a candidate in
// the person's scope because a review-first mark (or the write gate) held
// it, opens a request with the person's route and expiry, marked a hold
// (`hold`, with its asker, its ask and the items it cites). It closes as
//   released  the owner's release: the record's next version, retired,
//             holding the text as delivered (answer-record.ts releaseIn),
//             never a promotion;
//   edited    the owner's edit: a new version, held again, which opens the
//             next request;
//   denied    the owner's decline (Plane.refuse, `engram/approval/refused`)
//             or anything else that closes a held write;
//   expired   as any request does.
// Only its owner is shown it, with its text and citations, and only its
// owner decides it, as user; an agent under the owner's delegated authority
// may (the lead's rule of 2026-12-09), each act then leaving the owner a
// notice. A log with no held answer gives every request exactly the fields
// and states it gave before the card (answer-hold.golden.json).
import { createHash } from "node:crypto";
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { failureWords } from "../db/unavailable.ts";
import { appendEvent, applyEvent, erases } from "../events.ts";
import { INGEST_REF_PREFIX, parseIngestRef } from "../ingest.ts";
import { itemById, itemsById, readableScopes } from "../items.ts";
import { canonicalJson } from "../model.ts";
import type { GateResult, Plane, PlaneDeps } from "../plane.ts";
import { clearSqlOf } from "../policy/clearance.ts";
import { INJECTION_SCREEN_ID } from "../policy/injection-screen.ts";
import {
  clause,
  type Delegation,
  delegationProblem,
  planRefusal,
  plans,
} from "../policy/person-acts.ts";
import {
  APPROVAL_EXPIRED_ID,
  APPROVAL_REFUSED_ID,
  APPROVAL_ROUTE_ID,
  APPROVAL_STALE_ID,
  approverNames,
  canReach,
  ownCandidate,
  PROMOTE_MEMBERSHIP_ID,
  PROMOTE_REVIEWER_ID,
  type PromotionEvidence,
  reviewerProblem,
  routeFor,
  routeText,
} from "../policy/promotion.ts";
import { GUARD_FAILURE_ID, PII_ID, SECRET_ID } from "../policy/secrets.ts";
import {
  Id,
  type MemoryEvent,
  type MemoryItem,
  type Policy,
  ProvenanceKind,
  Scope,
  Timestamp,
} from "../schema.ts";
import { addSeconds, compareTimestamps } from "../time.ts";
import { Facet, factOf } from "../twin/facets.ts";
import { ownsItem } from "../visible.ts";
import {
  editIn,
  type HeldMark,
  HOLD_SOURCE_ID,
  heldAnswerIn,
  heldDeclinedReason,
  holdOpening,
  holdSourceReason,
  recordOf,
  releaseIn,
} from "./answer-record.ts";
import { successorOf } from "./approval-events.ts";
import {
  ASK_ANSWERED_ID,
  ASK_OPEN_ID,
  ASK_SOURCE_ID,
  askOpening,
  askSourceReason,
  declinedReason,
  heldByIn,
} from "./ask-mark.ts";
import { Evidence, reachedItem } from "./evidence.ts";
import { reachedItems } from "./hits.ts";
import { authorsOf, promotionDecision } from "./promote.ts";
import { inWriteQueue } from "./queue.ts";
import { accessTime } from "./read.ts";
import { requestsIn, requestsOn } from "./request-events.ts";
import { unlessHeld } from "./withheld.ts";
import { heldUntrusted } from "./write.ts";

export { APPROVAL_EXPIRED_ID, APPROVAL_REFUSED_ID, APPROVAL_ROUTE_ID, APPROVAL_STALE_ID };
/** A refusal asked for an item version with no pending request. */
export const APPROVAL_NO_REQUEST_ID = "engram/approval/no-request";
/** A sweep of a scope's requests by an actor who is not a member of it. */
export const APPROVAL_MEMBERSHIP_ID = "engram/approval/membership";
/** A refusal or sweep under a policy with no approval block (finding F2). */
export const APPROVAL_OFF_ID = "engram/approval/off";

export type RequestState =
  | "pending"
  | "approved"
  | "denied"
  | "expired"
  | "answered"
  | "released"
  | "edited";

/** One request of the approval queue, as the log gives it. */
export interface ApprovalRequest {
  item_id: string;
  /** The item's version the request was opened on. */
  version: number;
  /** The item's scope when the request opened. */
  scope: string;
  /** Where the promotion would land. */
  target: string;
  /** The event that opened it (a held write or a `gate` ask), its time and its actor. */
  opened_by: string;
  opened_at: string;
  requester: string;
  /** The route's scope or level, or null when no route applies (ADR 0026's reviewers). */
  route: string | null;
  /** The route's approvers; empty when no route applies. */
  approvers: string[];
  /** When it expires unanswered; null when its route sets no expiry, or none applies. */
  expires_at: string | null;
  /** A drift restore's request on a retired procedure (card D4): it never closes the version. */
  restore: boolean;
  state: RequestState;
  /** Pending and past `expires_at` at the time asked: the next sweep or attempt records the expiry. */
  due: boolean;
  /** The event that closed it, with its rule and actor; null while pending. */
  closed_by: string | null;
  closed_at: string | null;
  closed_under: string | null;
  closer: string | null;
  /**
   * A question asked of the person whose scope holds the item (card TW16):
   * who asked. Absent on every other request, so a log with no ask gives
   * the queue it gave before.
   */
  ask?: { asker: string };
  /**
   * A twin's answer held for its owner's review (card TW18): who asked, the
   * ask's read id and the items it cites. Absent on every other request, so
   * a log with no held answer gives the queue it gave before.
   */
  hold?: { asker: string; read_id: string; cited_item_ids: string[] };
}

function opened(
  policy: Policy,
  e: MemoryEvent,
  item: MemoryItem,
  target: string,
  restore: boolean,
): ApprovalRequest {
  const route = routeFor(policy, target);
  const expires = route?.expires_after === undefined ? null : addSeconds(e.ts, route.expires_after);
  return {
    item_id: item.id,
    version: item.version,
    scope: item.scope,
    target,
    opened_by: e.id,
    opened_at: e.ts,
    requester: e.actor,
    route: route?.scope ?? null,
    approvers: route ? [...route.approvers] : [],
    expires_at: expires,
    restore,
    state: "pending",
    due: false,
    closed_by: null,
    closed_at: null,
    closed_under: null,
    closer: null,
    ...(e.policy_id === ASK_OPEN_ID ? { ask: { asker: e.actor } } : {}),
    ...holdFieldOf(e),
  };
}

/** The `hold` field of a request a held answer's write opens (card TW18); nothing for any other. */
function holdFieldOf(e: MemoryEvent): Pick<ApprovalRequest, "hold"> {
  const held = heldAnswerIn(e);
  if (held === undefined) return {};
  return {
    hold: {
      asker: held.record.asker,
      read_id: held.record.read_id,
      cited_item_ids: [...held.record.cited_item_ids],
    },
  };
}

/** How `e`, an event of its item or the promotion that made its new version, closes the open request `r`, or null when it does not. */
function closing(e: MemoryEvent, r: ApprovalRequest): RequestState | null {
  if (e.op === "promote" && e.decision === "allow" && e.item)
    return e.item.scope === r.target ? "approved" : "denied";
  if (e.op === "promote" && e.decision === "deny") {
    if (e.scope_to !== r.target) return null;
    if (e.policy_id === APPROVAL_EXPIRED_ID) return "expired";
    if (e.policy_id === APPROVAL_REFUSED_ID) return "denied";
    return null;
  }
  const version = r.version;
  if (e.decision !== "allow") return null;
  // Card TW16: the owner's answer closes a question as answered.
  if (e.op === "retire" && e.policy_id === ASK_ANSWERED_ID && r.ask !== undefined)
    return "answered";
  // Card TW18: the owner's release closes a held answer as released, and an
  // edit as edited (its new version opens the next request).
  if (r.hold !== undefined && e.op === "write" && e.item && e.item.version !== version) {
    if (releaseIn(e) !== undefined) return "released";
    if (editIn(e) !== undefined) return "edited";
  }
  if (e.op === "retire" || e.op === "evict") return "denied";
  if ((e.op === "write" || e.op === "update") && e.item && e.item.version !== version)
    return "denied";
  return null;
}

/**
 * The approval queue at `at` (card E2.19): every request the log opened, in
 * the order they opened, each with its routing under `policy`, its expiry
 * and its state. Pure: no I/O, no clock; `at` only marks a pending request
 * `due`.
 */
export function approvalQueue(
  policy: Policy,
  events: readonly MemoryEvent[],
  at: string,
): ApprovalRequest[] {
  const items = new Map<string, MemoryItem>();
  // Open requests by item id, then target (card GV73: an event closes only
  // requests of the item it names).
  const open = new Map<string, Map<string, ApprovalRequest>>();
  // Versions and targets whose request expired or was refused: closed for good.
  const decided = new Set<string>();
  const out: ApprovalRequest[] = [];
  const close = (r: ApprovalRequest, e: MemoryEvent, state: RequestState) => {
    Object.assign(r, {
      state,
      closed_by: e.id,
      closed_at: e.ts,
      closed_under: e.policy_id,
      closer: e.actor,
    });
    if (!r.restore && (state === "expired" || e.policy_id === APPROVAL_REFUSED_ID))
      decided.add(`${r.item_id}@${r.version}|${r.target}`);
    open.get(r.item_id)?.delete(r.target);
  };
  let promoted: MemoryEvent | undefined;
  for (const e of events) {
    if (e.op === "promote" && e.decision === "allow") promoted = e;
    // The retirement of an item its promotion made a new version of is told as
    // that promotion, which decided the request.
    const by = promoted !== undefined && successorOf(e) === promoted.item_id ? promoted : e;
    for (const r of [...(open.get(e.item_id ?? "")?.values() ?? [])]) {
      const state = closing(by, r);
      if (state !== null) close(r, by, state);
    }
    if (e.item_id !== null) {
      if (erases(e)) items.delete(e.item_id);
      else {
        const after = applyEvent(items.get(e.item_id), e);
        if (after) items.set(e.item_id, after);
      }
    }
    const held =
      (e.op === "write" || e.op === "update") &&
      e.decision === "allow" &&
      e.item?.status === "candidate";
    const asked = e.op === "gate" && e.decision === "ask" && e.item_id !== null;
    if (!held && !asked) continue;
    const id = e.item_id as string;
    const item = items.get(id);
    if (!item) continue;
    const target = held ? item.scope : (e.scope_to ?? item.scope);
    // A restore's ask is a fresh presentation: it replaces an open restore request.
    const restore = asked && item.status === "retired";
    const waiting = open.get(id) ?? new Map<string, ApprovalRequest>();
    open.set(id, waiting);
    const was = waiting.get(target);
    if (was && restore && was.restore) close(was, e, "denied");
    else if (was) continue;
    if (!restore && decided.has(`${id}@${item.version}|${target}`)) continue;
    const r = opened(policy, e, item, target, restore);
    waiting.set(target, r);
    out.push(r);
  }
  for (const waiting of open.values())
    for (const r of waiting.values())
      r.due = r.expires_at !== null && compareTimestamps(r.expires_at, at) <= 0;
  return out;
}

/**
 * The closed request of `item`'s current version into `target` at `at`, for
 * the promotion evaluator's evidence (`closedRequest`): expired (recorded, or
 * pending and due) or refused by an approver. Nothing when the policy has no
 * approval block, so a policy without one gathers nothing and decides as
 * before; nothing for a drift restore's request, which never closes the
 * version. Asked of the item's own events (card GV59d2), read now unless
 * `evidence` holds them, which only a decision nothing was written since gives.
 */
export function closedRequestOf(
  deps: Pick<PlaneDeps, "db" | "policy">,
  item: MemoryItem,
  target: string,
  at: string,
  evidence: Evidence = new Evidence(deps, at),
): { closedRequest: NonNullable<PromotionEvidence["closedRequest"]> } | Record<string, never> {
  if (deps.policy.approval === undefined) return {};
  const r = evidence
    .requests(item)
    .findLast((q) => q.item_id === item.id && q.version === item.version && q.target === target);
  if (!r || r.restore) return {};
  if (r.due || r.state === "expired")
    return {
      closedRequest: {
        state: "expired",
        at: r.expires_at as string,
        by: r.closed_by ?? r.opened_by,
        opened_by: r.opened_by,
      },
    };
  if (r.state === "denied" && r.closed_under === APPROVAL_REFUSED_ID)
    return {
      closedRequest: {
        state: "refused",
        at: r.closed_at as string,
        by: r.closed_by as string,
        opened_by: r.opened_by,
      },
    };
  return {};
}

/** The pending requests on `item`'s current version, one per target. */
function pendingOf(deps: PlaneDeps, item: MemoryItem, at: string): ApprovalRequest[] {
  return requestsOn(deps.db, deps.policy, [item.id], at).filter(
    (q) => q.version === item.version && q.state === "pending",
  );
}

/**
 * Why `actor` may not decide (approve or refuse) a request on `item` into
 * `target`, with the rule, or null: the promotion gate's own reviewer rules
 * (ADR 0026 as ADR 0049 amends it: a member of the item's scope, or its
 * owner there; user-sourced; not its owner, nor an author of any version;
 * the owner accepting their own semantic candidate in their person scope
 * apart), then the target's route.
 */
export function deciderProblem(
  deps: PlaneDeps,
  actor: Actor,
  item: MemoryItem,
  target: string,
  authors: () => readonly string[] = () => authorsOf(deps, item, actor.id),
): { policy_id: string; reason: string } | null {
  const ownPerson = actor.id === item.owner && item.scope === actor.id;
  if (!actor.memberships.includes(item.scope) && !ownPerson)
    return {
      policy_id: PROMOTE_MEMBERSHIP_ID,
      reason: `${actor.id} is not a member of ${item.scope}, so cannot decide a request on its items`,
    };
  const accepting = ownCandidate(actor, item, target);
  if (accepting && actor.source !== "user")
    return {
      policy_id: PROMOTE_REVIEWER_ID,
      reason: `${actor.id} acts with source ${actor.source ?? "none"}; only the owner acting as user decides a request in their own person scope`,
    };
  if (!accepting) {
    const problem = reviewerProblem(actor, item, target, authors());
    if (problem) return { policy_id: PROMOTE_REVIEWER_ID, reason: problem };
  }
  const route = routeFor(deps.policy, target);
  if (route && !route.approvers.some((a) => approverNames(a, actor, accepting)))
    return {
      policy_id: APPROVAL_ROUTE_ID,
      reason: `${actor.id} is not an approver of requests into ${target}: the policy routes them to ${routeText(route)}`,
    };
  return null;
}

/** A request as Plane.approvals shows it to one actor. */
export interface QueuedRequest extends Omit<ApprovalRequest, "ask" | "hold"> {
  /**
   * The actor may approve it now: pending, not due, the actor an approver the
   * route names, and the promotion gate would allow their review (for a
   * procedure, whose admission needs its replay, the approver rules only).
   * On a question (card TW16): the actor is its owner, acting as user, and
   * the route names `owner`; it is answered (Plane.answerAsk) or declined.
   */
  may_decide: boolean;
  /**
   * A question asked of the actor (card TW16), shown to its owner alone: who
   * asked, the question's words (null once an offboarding erased them), and
   * the rule that held it when the injection screen or a content guard did.
   */
  ask?: { asker: string; question: string | null; held: string | null };
  /**
   * A twin's answer held for the actor's review (card TW18), shown to its
   * owner alone: who asked, the ask's read id, the items it cites, the text
   * as it waits (null once an offboarding erased it), the review-first marks
   * that held it (null when the write gate held it, under `held_under`).
   */
  hold?: {
    asker: string;
    read_id: string;
    cited_item_ids: string[];
    text: string | null;
    held_by: HeldMark[] | null;
    held_under: string;
  };
}

/** Why the route lets no one but its owner decide a question (or, card TW18, a held answer) into `target`, or null. */
export function askRouteProblem(
  policy: Policy,
  target: string,
  what = "answer or decline a question",
): { policy_id: string; reason: string } | null {
  const route = routeFor(policy, target);
  if (route?.approvers.includes("owner")) return null;
  return {
    policy_id: APPROVAL_ROUTE_ID,
    reason: `the policy routes no requests of ${target} to its owner, so no one may ${what} there`,
  };
}

const HOLD_WHAT = "release, edit or decline a held answer";

/** A held answer as Plane.approvals shows it to its owner (card TW18). */
function shownHold(
  policy: Policy,
  actor: Actor,
  r: ApprovalRequest & { hold: NonNullable<ApprovalRequest["hold"]> },
  opening: MemoryEvent | undefined,
  stored: MemoryItem | undefined,
): QueuedRequest {
  const live = r.state === "pending" && !r.due && stored?.version === r.version;
  const record = opening?.item ? recordOf(opening.item) : undefined;
  const { hold, ask: _ask, ...request } = r;
  return {
    ...request,
    hold: {
      ...hold,
      text: record?.text ?? null,
      held_by: record?.held_by ?? null,
      held_under: opening?.policy_id ?? "",
    },
    may_decide:
      live && actor.source === "user" && askRouteProblem(policy, r.target, HOLD_WHAT) === null,
  };
}

/** A question as Plane.approvals shows it to its owner (card TW16). */
function shownAsk(
  policy: Policy,
  actor: Actor,
  r: ApprovalRequest & { ask: { asker: string } },
  opening: MemoryEvent | undefined,
  stored: MemoryItem | undefined,
): QueuedRequest {
  const live = r.state === "pending" && !r.due && stored?.version === r.version;
  const question =
    stored === undefined
      ? null
      : typeof stored.content === "string"
        ? stored.content
        : JSON.stringify(stored.content);
  const { hold: _none, ...rest } = r;
  return {
    ...rest,
    ask: { asker: r.ask.asker, question, held: opening ? heldByIn(opening.reason) : null },
    may_decide: live && actor.source === "user" && askRouteProblem(policy, r.target) === null,
  };
}

/**
 * Plane.approvals: the queue at `at` as `actor` may see it, every request
 * whose item's scope the actor may read as a member (the read matrix), in
 * the order they opened, each saying whether the actor may approve it now
 * (and, with an approval block, refuse it). Decides nothing and appends no
 * event.
 *
 * Card GV59d2: the requests are found by scope and read by item
 * (request-events.ts), with everything the actor may not be told of left in
 * the database, and the decisions on them share one reading of the log
 * (evidence.ts). `items`, when given, limits the answer to requests on those:
 * an id that names nothing the actor may see adds nothing and is not told of.
 */
export async function approvals(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  items?: readonly string[],
): Promise<QueuedRequest[]> {
  checkCall(actor, at, "approvals");
  const { db, policy } = deps;
  const reader = { actor, at: accessTime(db, at), clear: clearSqlOf(policy, actor, undefined) };
  const read = requestsIn(
    db,
    policy,
    {
      scopes: readableScopes(policy, actor),
      reader,
      ...(items === undefined ? {} : { items }),
    },
    at,
  );
  const reached = reachedItems(db, policy, actor, reader.at, reader.clear, [
    ...new Set(read.requests.map((r) => r.item_id)),
  ]);
  const evidence = new Evidence(deps, at, read.whole);
  const out: QueuedRequest[] = [];
  for (const r of read.requests) {
    // A held answer is its owner's alone (card TW18): no other member is shown it.
    if (r.hold !== undefined) {
      if (actor.id !== r.scope) continue;
      out.push(
        shownHold(
          policy,
          actor,
          r as ApprovalRequest & { hold: NonNullable<ApprovalRequest["hold"]> },
          read.events.get(r.opened_by),
          reached.get(r.item_id),
        ),
      );
      continue;
    }
    // A question is its owner's alone (card TW16): no other member is shown it.
    if (r.ask !== undefined) {
      if (actor.id !== r.scope) continue;
      out.push(
        shownAsk(
          policy,
          actor,
          r as ApprovalRequest & { ask: { asker: string } },
          read.events.get(r.opened_by),
          reached.get(r.item_id),
        ),
      );
      continue;
    }
    // A withheld candidate is not listed to anyone but its owner (card TW11):
    // one of the scopes the actor reads that it does not reach is kept from it.
    let now = reached.get(r.item_id);
    if (now === undefined && read.whole.has(r.item_id)) continue;
    // A version moved to another scope under its own number leaves its request
    // pending; and one its owner's withheld facet may cover is told only by its
    // content, wherever it lies now.
    const untold = read.untold.has(r.item_id);
    if (now === undefined && (untold || r.state === "pending")) {
      now = itemById(db, r.item_id);
      if (untold && now !== undefined && unlessHeld(db, actor, now, at, policy) === undefined)
        continue;
    }
    const live = r.state === "pending" && !r.due && now?.version === r.version;
    const item = now && r.restore ? ({ ...now, status: "candidate" } as MemoryItem) : now;
    // The gate itself answers (verification note N1): a confirmer, or the
    // owner of a guard-held candidate with a live grant, is not offered a
    // decision promote would refuse. A procedure's admission needs its replay,
    // which the queue does not hold, so for one the decider rules answer.
    const decider =
      live &&
      deciderProblem(deps, actor, item as MemoryItem, r.target, () =>
        evidence.authors(item as MemoryItem, actor.id),
      ) === null;
    const allowed =
      decider &&
      (item?.class === "procedural" ||
        promotionDecision(
          deps,
          actor,
          item as MemoryItem,
          r.target,
          at,
          { review: true, reviewedVersion: r.version },
          undefined,
          evidence,
        ).decision === "allow");
    // A request that is no question carries no `ask` key: its fields are what they were.
    const { ask: _none, hold: _noHold, ...request } = r;
    out.push({ ...request, may_decide: allowed });
  }
  return out;
}

/** What a sweep of one scope's requests did (Plane.expireRequests). */
export interface ExpiryReport {
  /** `deny` when the actor is not a member of the scope; nothing was swept. */
  decision: "allow" | "deny";
  /** Every event the sweep appended, in log order. */
  events: MemoryEvent[];
  /** The items whose requests it recorded as expired. */
  expired: string[];
}

const OFF_REASON =
  "the policy sets no approval block, so requests are neither refused nor expired: approval is ADR 0026's review, as before";

function expiryReason(r: ApprovalRequest, at: string): string {
  return `the request for item ${r.item_id} at version ${r.version} into ${r.target}, opened by event ${r.opened_by} at ${r.opened_at}, expired at ${r.expires_at} with no approver's decision (routed to ${r.approvers.join(", ")}, the approval route for ${r.route}); recorded at ${at}, it is denied and the item is not promoted`;
}

/**
 * Plane.expireRequests: records every request on an item of `scope` that is
 * due at `at` as expired, one `promote` deny event each under
 * `engram/approval/expired` (AGENTS.md rule 3). The actor must be a member
 * of the scope, else one deny event (`engram/approval/membership`). Runs in
 * the write queue; nothing runs on a timer.
 */
export function expireRequests(
  deps: PlaneDeps,
  actor: Actor,
  scope: string,
  at: string,
): Promise<ExpiryReport> {
  checkCall(actor, at, "expireRequests");
  if (!Scope.safeParse(scope).success)
    throw new InvalidCallError(
      `Plane.expireRequests: invalid scope ${JSON.stringify(scope)}; expected person:<id>, role:<id>, team:<id> or org`,
    );
  return inWriteQueue(deps.db, () =>
    deps.db.transaction((): ExpiryReport => {
      const base = { ts: at, actor: actor.id, schema_version: 1 as const, op: "promote" as const };
      if (deps.policy.approval === undefined) {
        const event = appendEvent(deps.db, {
          ...base,
          id: deps.newId(),
          item_id: null,
          scope_from: null,
          scope_to: scope,
          decision: "deny",
          reason: OFF_REASON,
          policy_id: APPROVAL_OFF_ID,
        });
        return { decision: "deny", events: [event], expired: [] };
      }
      if (!actor.memberships.includes(scope)) {
        const event = appendEvent(deps.db, {
          ...base,
          id: deps.newId(),
          item_id: null,
          scope_from: null,
          scope_to: scope,
          decision: "deny",
          reason: `${actor.id} is not a member of ${scope}; only a member may sweep its approval requests`,
          policy_id: APPROVAL_MEMBERSHIP_ID,
        });
        return { decision: "deny", events: [event], expired: [] };
      }
      // Card GV59d2: only the items that can hold a pending request are read.
      const due = requestsIn(
        deps.db,
        deps.policy,
        { scopes: [scope], standing: true },
        at,
      ).requests.filter((r) => r.due);
      const events = due.map((r) =>
        appendEvent(deps.db, {
          ...base,
          id: deps.newId(),
          item_id: r.item_id,
          scope_from: r.scope,
          scope_to: r.target,
          decision: "deny",
          reason: expiryReason(r, at),
          policy_id: APPROVAL_EXPIRED_ID,
        }),
      );
      return { decision: "allow", events, expired: due.map((r) => r.item_id) };
    }),
  );
}

/**
 * Plane.refuse: an approver refuses a pending request on the item's current
 * version, with a reason: the one into `options.target`, else the one into
 * the item's own scope, else its only pending one. A held candidate refused
 * in its own scope is retired (one `retire` event under
 * `engram/approval/refused`, the approver its actor and their reason in its
 * reason), so it is never promoted; a widening, or a drift restore, is
 * refused by one `promote` deny under the same rule, the item left as it is.
 * Under a policy with no approval block every call is one deny under
 * `engram/approval/off`. A refusal the gate does not allow is one deny event: an item the
 * actor cannot reach is refused as an unknown id is
 * (`engram/promote/membership`), no pending request is
 * `engram/approval/no-request`, a request past its expiry is recorded as
 * expired, and a decider the reviewer rule or the route refuses is refused
 * under `engram/promote/reviewer` or `engram/approval/route`. Runs in the
 * write queue. An invalid actor, time, id or an empty reason is refused with
 * InvalidCallError before the log is touched.
 */
export function refuse(
  deps: PlaneDeps,
  actor: Actor,
  itemId: string,
  reason: string,
  at: string,
  options: { reviewedVersion?: number; target?: string } & Delegation = {},
): Promise<GateResult> {
  checkCall(actor, at, "refuse");
  const problem = delegationProblem("Plane.refuse", options);
  if (problem !== null) throw new InvalidCallError(problem);
  if (options.target !== undefined && !Scope.safeParse(options.target).success)
    throw new InvalidCallError(
      `Plane.refuse: invalid target ${JSON.stringify(options.target)}; expected person:<id>, role:<id>, team:<id> or org`,
    );
  const pinned = options.reviewedVersion;
  if (pinned !== undefined && !(Number.isInteger(pinned) && pinned > 0))
    throw new InvalidCallError(
      `Plane.refuse: invalid reviewedVersion ${JSON.stringify(pinned)}; expected a positive integer`,
    );
  if (!Id.safeParse(itemId).success)
    throw new InvalidCallError(
      `Plane.refuse: invalid item id ${JSON.stringify(itemId)}; expected a UUIDv7`,
    );
  if (typeof reason !== "string" || reason.trim() === "")
    throw new InvalidCallError("Plane.refuse: a refusal needs a reason");
  return inWriteQueue(deps.db, () =>
    deps.db.transaction((): GateResult => {
      const { db, newId, policy } = deps;
      const base = { ts: at, actor: actor.id, schema_version: 1 as const };
      const one = (event: MemoryEvent): GateResult => ({
        decision: event.decision,
        item: null,
        event,
        events: [event],
      });
      if (policy.approval === undefined)
        return one(
          appendEvent(db, {
            ...base,
            id: newId(),
            op: "promote",
            item_id: itemId,
            scope_from: null,
            scope_to: null,
            decision: "deny",
            reason: OFF_REASON,
            policy_id: APPROVAL_OFF_ID,
          }),
        );
      const held = reachedItem(deps, actor, itemId, at);
      // A question is declined by its owner alone (card TW16): to anyone else
      // it is refused as an id the actor cannot access is, word for word.
      const opening = askOpening(db, held);
      // Card TW18: a held answer is declined by its owner alone, as a question is.
      const holding = opening === undefined ? holdOpening(db, held) : undefined;
      const ownersAlone = opening !== undefined || holding !== undefined;
      if (
        !held ||
        !canReach(policy, actor, held, at) ||
        (ownersAlone && !(held.owner === actor.id && held.scope === actor.id))
      )
        return one(
          appendEvent(db, {
            ...base,
            id: newId(),
            op: "retire",
            item_id: itemId,
            scope_from: null,
            scope_to: null,
            decision: "deny",
            reason: `item ${itemId} is not one ${actor.id} can access, so it cannot refuse it`,
            policy_id: PROMOTE_MEMBERSHIP_ID,
          }),
        );
      const denied = (policy_id: string, why: string, to: string | null = null) =>
        one(
          appendEvent(db, {
            ...base,
            id: newId(),
            // A retire only where a refusal would retire: a held candidate in its own scope (N6).
            op:
              policy_id !== APPROVAL_EXPIRED_ID &&
              held.status === "candidate" &&
              (to ?? held.scope) === held.scope
                ? "retire"
                : "promote",
            item_id: held.id,
            scope_from: held.scope,
            scope_to: to,
            decision: "deny",
            reason: why,
            policy_id,
          }),
        );
      // Card TW16: declining a question is the person's own act, as user: the
      // person, or since card TW62 an agent under their delegated authority.
      if (opening !== undefined && actor.source !== "user")
        return denied(ASK_SOURCE_ID, askSourceReason(actor.id, actor.source));
      // Card TW18: declining a held answer is the owner's governance act, as
      // user: the owner, or an agent under their delegated authority on a plan.
      if (holding !== undefined && actor.source !== "user")
        return denied(HOLD_SOURCE_ID, holdSourceReason(actor.id, actor.source));
      // The pin first (finding F8): a rewrite since the review is stale, whatever is pending now.
      if (pinned !== undefined && pinned !== held.version)
        return denied(
          APPROVAL_STALE_ID,
          `${actor.id} reviewed version ${pinned} of item ${held.id}, which is at version ${held.version} now: it changed since it was reviewed, so nothing is refused; review the current version`,
          options.target ?? null,
        );
      const pending = pendingOf(deps, held, at);
      const r =
        options.target !== undefined
          ? pending.find((q) => q.target === options.target)
          : (pending.find((q) => q.target === held.scope) ??
            (pending.length === 1 ? pending[0] : undefined));
      if (!r)
        return denied(
          APPROVAL_NO_REQUEST_ID,
          pending.length > 1 && options.target === undefined
            ? `item ${held.id} at version ${held.version} has pending requests into ${pending.map((q) => q.target).join(", ")}; name the one to refuse`
            : `item ${held.id} at version ${held.version} has no pending approval request${options.target === undefined ? "" : ` into ${options.target}`} to refuse`,
          options.target ?? null,
        );
      if (r.due) return denied(APPROVAL_EXPIRED_ID, expiryReason(r, at), r.target);
      // A restore's request is decided on the procedure as the candidate it was.
      const item = r.restore ? ({ ...held, status: "candidate" } as MemoryItem) : held;
      // A question's owner decides it alone where the route names `owner`
      // (card TW16), and so does a held answer's (card TW18).
      const problem =
        opening !== undefined
          ? askRouteProblem(policy, r.target)
          : holding !== undefined
            ? askRouteProblem(policy, r.target, HOLD_WHAT)
            : deciderProblem(deps, actor, item, r.target);
      if (problem) return denied(problem.policy_id, problem.reason, r.target);
      // Card TW62: an agent declines for its person on the plan it was confirmed on.
      const delegatedDecline = opening !== undefined && options.delegated === true;
      if (delegatedDecline) {
        const planned = planRefusal(actor.id, options.plan, plans.decline(held, opening.actor));
        if (planned !== null) return denied(planned.policy_id, planned.reason, r.target);
      }
      if (holding !== undefined) {
        const asker = r.hold?.asker ?? recordOf(holding.item as MemoryItem)?.asker ?? "its asker";
        // Card TW62's person act: an agent declines on the plan it was confirmed on, asked last.
        const delegatedHold = options.delegated === true;
        if (delegatedHold) {
          const planned = planRefusal(actor.id, options.plan, plans.holdDecline(held, asker));
          if (planned !== null) return denied(planned.policy_id, planned.reason, r.target);
        }
        return one(
          appendEvent(db, {
            ...base,
            id: newId(),
            op: "retire",
            item_id: item.id,
            scope_from: item.scope,
            scope_to: r.target,
            decision: "allow",
            reason: `${heldDeclinedReason(actor.id, item.id, asker, reason.trim())}${
              delegatedHold && options.plan !== undefined
                ? clause(actor.id, options.plan, options.asked)
                : ""
            }`,
            policy_id: APPROVAL_REFUSED_ID,
          }),
        );
      }
      if (opening !== undefined)
        return one(
          appendEvent(db, {
            ...base,
            id: newId(),
            op: "retire",
            item_id: item.id,
            scope_from: item.scope,
            scope_to: r.target,
            decision: "allow",
            reason: `${declinedReason(actor.id, item.id, opening.actor, reason.trim())}${
              delegatedDecline && options.plan !== undefined
                ? clause(actor.id, options.plan, options.asked)
                : ""
            }`,
            policy_id: APPROVAL_REFUSED_ID,
          }),
        );
      const why = `${actor.id} refused the request for item ${item.id} at version ${item.version} into ${r.target}: ${reason.trim()}`;
      if (held.status === "candidate" && r.target === held.scope)
        return one(
          appendEvent(db, {
            ...base,
            id: newId(),
            op: "retire",
            item_id: item.id,
            scope_from: item.scope,
            scope_to: r.target,
            decision: "allow",
            reason: `${why}; the candidate is retired, not promoted`,
            policy_id: APPROVAL_REFUSED_ID,
          }),
        );
      return one(
        appendEvent(db, {
          ...base,
          id: newId(),
          op: "promote",
          item_id: item.id,
          scope_from: item.scope,
          scope_to: r.target,
          decision: "deny",
          reason: `${why}; the item stays as it is`,
          policy_id: APPROVAL_REFUSED_ID,
        }),
      );
    }),
  );
}

// Batch review of an ingest (card TW24, ADR 0063 decisions 4 and 5; ADR 0049;
// ADR 0053). An ingest stages hundreds of candidates in the person's own
// scope, each an import row the person accepts before it can be read, let
// alone granted. A batch is a filter on the queue above, never a record of
// its own: the batch and the reader ride in each staged row's provenance ref
// (card TW21, `ingestRef`), the facet in a profile fact's content (card
// TW6), and the projection reads them back. So no table, no event field and
// no schema change (docs/log/2026-12-09-tw24-decision-batch-from-the-ref.md).
//
// - The filter (batchQueue): the pending requests whose item the actor owns
//   and may read as a member (visible.ts ownsItem), at the version the
//   request names, whose batch, source and facet are the ones asked for. A
//   candidate's ref and content are shown to its owner only (as the twin
//   profile's held candidates are, card TW6), so another member's filter
//   matches nothing and learns nothing of anyone's batch.
// - The plan (planBatch): each such request with what the promotion gate
//   would answer the owner's acceptance of it now (promotionDecision, the
//   gate's own dry run, as Plane.approvals asks it for `may_decide`), the
//   rule that held it (the request's opening event), whether the item could
//   ever carry a grant once accepted (write.ts heldUntrusted: never one that
//   held model, compaction or external content), the counts by kind and the
//   guard's and screen's holds first. It appends no event; its digest names it.
// - The acts (acceptBatch, rejectBatch): one Plane.promote (as a reviewer) or
//   one Plane.refuse per planned request, in the order given, each pinned to
//   the version the plan showed (`reviewedVersion`), so an item rewritten
//   after the plan is refused as stale (engram/approval/stale) and the rest
//   proceed. Nothing here decides a promotion or a refusal: each is the
//   plane's own, its own event. A refused item does not stop the rest; a
//   thrown failure stops the act there, the rest not attempted. A planned
//   request that closed between the plan and the act (decided by another
//   approver, expired, or decided by an earlier part of the same act) is
//   refused under engram/approval/closed, one deny event, and the rest
//   proceed (the review's finding F2).
// - A question asked of the person (card TW16) is a request in their scope
//   too, held as external content; it is never a row of a batch, so the
//   filter and the act pass over it: a question is answered or declined one
//   by one (Plane.answerAsk, Plane.refuse).
// - Under delegated authority (ADR 0060 decision 4, the lead's rule of
//   2026-12-09), an act ends with one notice event to the person
//   (engram/approval/batch-delegated), naming no scope so only the person's
//   own principal sees it: what their agent accepted or rejected, and of
//   which batch. Card TW62's notices list it until it is marked seen.

/** The most requests one batch act decides: a plan larger than this is acted on in parts. */
export const BATCH_MAX = 500;

/** A planned request that is no longer open when the act reaches it (finding F2). */
export const APPROVAL_CLOSED_ID = "engram/approval/closed";

/** The notice an act under delegated authority leaves the person (the lead's rule of 2026-12-09). */
export const BATCH_DELEGATED_ID = "engram/approval/batch-delegated";

const SEGMENT_TEXT = /^[A-Za-z0-9._-]+$/;

/** A batch filter: the ingest run, the reader, the facet; at least one. */
export const BatchFilter = z
  .strictObject({
    batch: z.string().regex(SEGMENT_TEXT).optional().meta({
      description:
        "The ingest run that staged the rows (card TW21's batch id, in each row's provenance ref).",
    }),
    source: z.string().regex(SEGMENT_TEXT).optional().meta({
      description:
        "The reader that read them: claude-code, codex, pi, chatgpt-export, claude-export, and later readers.",
    }),
    facet: Facet.optional().meta({
      description: "The twin profile facet of a profile fact's content (card TW6).",
    }),
    kind: ProvenanceKind.optional().meta({
      description:
        "The provenance kind each item records, such as import (a row the person staged) or model (an agent's words).",
    }),
  })
  .meta({
    description:
      "A batch filter on the approval queue (card TW24): the batch, the source, the facet and the provenance kind, each optional, at least one; only the actor's own items match.",
  });
export type BatchFilter = z.infer<typeof BatchFilter>;

/** One request of a plan, as an act names it: the item, the version the plan showed, the target. */
export const PlannedRequest = z.object({
  item_id: z.string(),
  version: z.int().positive(),
  target: z.string(),
});
export type PlannedRequest = z.infer<typeof PlannedRequest>;

/** Why a request was held, in the plan's words: a content guard, the injection screen, or review. */
export const HoldKind = z.enum(["guard", "screen", "review"]);
export type HoldKind = z.infer<typeof HoldKind>;

export const BatchPlanEntry = z
  .strictObject({
    item_id: z.string(),
    version: z.int().positive(),
    scope: z.string(),
    target: z.string(),
    class: z.enum(["episodic", "semantic", "procedural"]),
    kind: ProvenanceKind,
    batch: z.string().nullable(),
    source: z.string().nullable(),
    facet: Facet.nullable(),
    /** The event that opened the request, and the rule it was held under. */
    opened_by: z.string(),
    held_under: z.string(),
    hold: HoldKind,
    /** Whether the item could carry a grant once accepted: never once it held model, compaction or external content. */
    grantable: z.boolean(),
    /** The rule the acceptance would be decided under now, and the gate's reason. */
    policy_id: z.string(),
    reason: z.string(),
    /** The item's content at the planned version: the plan is of the actor's own items only. */
    content: z.union([z.string(), z.record(z.string(), z.unknown())]),
  })
  .meta({
    description:
      "One request of a batch plan (card TW24): its item, version, target, class and kind, the batch, source and facet it was filtered by, the rule that held it, whether it could ever be granted, the rule and reason the owner's acceptance of it would be decided under now, and its content, which the plan shows its owner only, so a review is not by ids alone.",
  });
export type BatchPlanEntry = z.infer<typeof BatchPlanEntry>;

const count = z.int().nonnegative();
const byRule = z.record(z.string(), z.int().positive());

export const BatchPlan = z
  .strictObject({
    person: z.string(),
    filter: BatchFilter,
    at: Timestamp,
    /** Whether the policy refuses requests at all: without an approval block every refusal is engram/approval/off. */
    refusal: z.enum(["on", "off"]),
    /** The requests a content guard or the injection screen held, shown first. */
    holds: z.array(BatchPlanEntry),
    /** The requests the gate would accept now, holds first, then in the order they opened. */
    will: z.array(BatchPlanEntry),
    /** The requests it would refuse, each with its rule; holds first. */
    cannot: z.array(BatchPlanEntry),
    counts: z.strictObject({
      requests: count,
      will: count,
      cannot: count,
      by_kind: byRule,
      holds: byRule,
      /** Accepted ones that could then carry a grant (user, import, document, tool content). */
      grantable_on_accept: count,
      /** Ones that never can (model, compaction, external content, or built on it). */
      never_grantable: count,
      by_rule: byRule,
    }),
    digest: z.string(),
  })
  .meta({
    description:
      "A batch plan (card TW24): the actor's own pending requests the filter matches, the guard's and screen's holds first, which the owner's acceptance would admit and which it would not with each rule, the counts by kind and hold, what becomes grantable, and a digest naming the plan. Appends no event.",
  });
export type BatchPlan = z.infer<typeof BatchPlan>;

export const BatchActEntry = z.strictObject({
  item_id: z.string(),
  version: z.int().positive(),
  target: z.string(),
  /**
   * accepted or rejected: the plane's allow (a rejection's deny of a
   * widening counts as rejected, under engram/approval/refused); refused:
   * one deny event, its rule (engram/approval/closed when the request closed
   * after the plan); failed: the call threw and the act stopped;
   * not_attempted: the act stopped before it.
   */
  outcome: z.enum(["accepted", "rejected", "refused", "failed", "not_attempted"]),
  event_id: z.string().nullable(),
  policy_id: z.string().nullable(),
  reason: z.string().nullable(),
});
export type BatchActEntry = z.infer<typeof BatchActEntry>;

export const BatchDone = z
  .strictObject({
    person: z.string(),
    filter: BatchFilter,
    act: z.enum(["accept", "reject"]),
    at: Timestamp,
    entries: z.array(BatchActEntry),
    /** Requests of the filter the act would decide now that were not planned: opened after the plan, so not decided. */
    not_planned: z.array(BatchPlanEntry),
    counts: z.strictObject({
      accepted: count,
      rejected: count,
      refused: count,
      failed: count,
      not_attempted: count,
      not_planned: count,
      refused_by_rule: byRule,
    }),
    stopped: z.string().nullable(),
    /** The notice event an act under delegated authority left the person; null otherwise. */
    notice: z.string().nullable(),
  })
  .meta({
    description:
      "What a batch act did (card TW24): one entry per planned request, each its own event, those opened after the plan and not decided, the counts, why it stopped early, if it did, and the notice event an act under delegated authority left the person.",
  });
export type BatchDone = z.infer<typeof BatchDone>;

const GUARD_IDS: ReadonlySet<string> = new Set([SECRET_ID, PII_ID, GUARD_FAILURE_ID]);
const holdOf = (policyId: string): HoldKind =>
  GUARD_IDS.has(policyId) ? "guard" : policyId === INJECTION_SCREEN_ID ? "screen" : "review";

function checkFilter(what: string, filter: unknown): BatchFilter {
  const parsed = BatchFilter.safeParse(filter);
  if (!parsed.success)
    throw new InvalidCallError(
      `${what}: ${parsed.error.issues.map((x) => `${x.path.join(".") || "filter"}: ${x.message}`).join("; ")}`,
    );
  const f = parsed.data;
  if (
    f.batch === undefined &&
    f.source === undefined &&
    f.facet === undefined &&
    f.kind === undefined
  )
    throw new InvalidCallError(
      `${what}: a batch filter names a batch, a source, a facet or a kind`,
    );
  return f;
}

/** The batch, source and facet of an item, as its provenance ref and content give them. */
export function batchOf(item: Pick<MemoryItem, "class" | "content" | "provenance">): {
  batch: string | null;
  source: string | null;
  facet: Facet | null;
} {
  const ref = parseIngestRef(item.provenance.ref);
  const fact = factOf(item);
  return {
    batch: ref?.batch ?? null,
    source: ref?.source ?? null,
    facet: fact.ok ? fact.fact.facet : null,
  };
}

const matches = (f: BatchFilter, item: MemoryItem) => {
  const b = batchOf(item);
  return (
    (f.batch === undefined || f.batch === b.batch) &&
    (f.source === undefined || f.source === b.source) &&
    (f.facet === undefined || f.facet === b.facet) &&
    (f.kind === undefined || f.kind === item.provenance.kind)
  );
};

/** A request a batch may name: no drift restore, no question asked of the person (card TW16), no held answer (card TW18). */
const batchable = (r: ApprovalRequest) => !r.restore && r.ask === undefined && r.hold === undefined;

/** The actor's own pending requests the filter matches, with each item as it stands now. */
function ownPending(
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  filter: BatchFilter,
  at: string,
): {
  rows: { request: ApprovalRequest; item: MemoryItem; opener: MemoryEvent | undefined }[];
  whole: ReadonlyMap<string, readonly ApprovalRequest[]>;
} {
  const { db, policy } = deps;
  const read = requestsIn(
    db,
    policy,
    {
      scopes: readableScopes(policy, actor),
      standing: true,
      owner: actor.id,
      // A row of a batch says so in its ref (ingest.ts ingestRef), which no sealing hides.
      ...(filter.batch === undefined ? {} : { holding: `"${INGEST_REF_PREFIX}${filter.batch}/` }),
    },
    at,
  );
  const waiting = read.requests.filter((r) => r.state === "pending" && batchable(r));
  const items = itemsById(
    db,
    waiting.map((r) => r.item_id),
  );
  const rows = waiting.flatMap((request) => {
    const item = items.get(request.item_id);
    if (item === undefined || item.version !== request.version) return [];
    if (!ownsItem(policy, actor, item) || !matches(filter, item)) return [];
    return [{ request, item, opener: read.events.get(request.opened_by) }];
  });
  return { rows, whole: read.whole };
}

/**
 * The approval queue narrowed to a batch (card TW24): Plane.approvals' answer
 * for `actor` at `at`, keeping the pending requests on the actor's own items
 * whose batch, source and facet the filter names. Decides nothing and
 * appends no event. An empty or malformed filter is refused with
 * InvalidCallError before the log is read.
 */
export async function batchQueue(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  filter: BatchFilter,
): Promise<QueuedRequest[]> {
  checkCall(actor, at, "batchQueue");
  const f = checkFilter("batchQueue", filter);
  const { rows } = ownPending(deps, actor, f, at);
  const keys = new Set(
    rows.map((p) => `${p.request.item_id}@${p.request.version}|${p.request.target}`),
  );
  // Card GV59d2: only the batch's own items are asked about.
  const ids = [...new Set(rows.map((p) => p.item.id))];
  return (await approvals(deps, actor, at, ids)).filter((r) =>
    keys.has(`${r.item_id}@${r.version}|${r.target}`),
  );
}

const countBy = <T>(xs: readonly T[], key: (x: T) => string | null) => {
  const out: Record<string, number> = {};
  for (const x of xs) {
    const k = key(x);
    if (k !== null) out[k] = (out[k] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
};

/** Holds (guard, then screen) before the rest, each group in the order the requests opened. */
const holdRank: Record<HoldKind, number> = { guard: 0, screen: 1, review: 2 };

/**
 * The plan of a batch by `actor` at `at` (see the section comment): each of
 * the actor's own pending requests the filter matches, with the promotion
 * gate's answer to the owner's acceptance of it now. Appends no event. An
 * invalid actor, time or filter is refused with InvalidCallError.
 */
export function planBatch(
  deps: PlaneDeps,
  actor: Actor,
  filter: BatchFilter,
  at: string,
): BatchPlan {
  checkCall(actor, at, "planBatch");
  const f = checkFilter("planBatch", filter);
  const allowed = new Set<string>();
  const pending = ownPending(deps, actor, f, at);
  const evidence = new Evidence(deps, at, pending.whole);
  const entries = pending.rows
    .map(({ request: r, item, opener }, order): [BatchPlanEntry, number] => {
      const d = promotionDecision(
        deps,
        actor,
        item,
        r.target,
        at,
        { review: true, reviewedVersion: r.version },
        undefined,
        evidence,
      );
      if (d.decision === "allow") allowed.add(`${item.id}|${r.target}`);
      const b = batchOf(item);
      const held = opener?.policy_id ?? "";
      return [
        {
          item_id: item.id,
          version: item.version,
          scope: item.scope,
          target: r.target,
          class: item.class,
          kind: item.provenance.kind,
          ...b,
          opened_by: r.opened_by,
          held_under: held,
          hold: holdOf(held),
          grantable: heldUntrusted(deps.db, item.id) === null,
          policy_id: d.policy_id,
          reason: d.reason,
          content: item.content as BatchPlanEntry["content"],
        },
        order,
      ];
    })
    .sort(([a, i], [b, j]) => holdRank[a.hold] - holdRank[b.hold] || i - j)
    .map(([e]) => e);
  const accepts = (e: BatchPlanEntry) => allowed.has(`${e.item_id}|${e.target}`);
  const will = entries.filter(accepts);
  const cannot = entries.filter((e) => !accepts(e));
  const holds = entries.filter((e) => e.hold !== "review");
  const digest = createHash("sha256")
    .update(
      canonicalJson({
        person: actor.id,
        filter: f,
        will: will.map((e) => [e.item_id, e.version, e.target]),
        cannot: cannot.map((e) => [e.item_id, e.version, e.target, e.policy_id]),
      }),
    )
    .digest("hex")
    .slice(0, 16);
  return {
    person: actor.id,
    filter: f,
    at,
    refusal: deps.policy.approval === undefined ? "off" : "on",
    holds,
    will,
    cannot,
    counts: {
      requests: entries.length,
      will: will.length,
      cannot: cannot.length,
      by_kind: countBy(entries, (e) => e.kind),
      holds: countBy(holds, (e) => e.held_under),
      grantable_on_accept: will.filter((e) => e.grantable).length,
      never_grantable: entries.filter((e) => !e.grantable).length,
      by_rule: countBy(cannot, (e) => e.policy_id),
    },
    digest,
  };
}

/** A batch act: the filter and the planned requests, as the plan named them. */
export const BatchAct = BatchFilter.extend({
  planned: z.array(PlannedRequest).min(1).max(BATCH_MAX),
});
export type BatchAct = z.infer<typeof BatchAct>;

/** A batch rejection: the act and the approver's own reason, which every refusal's event records. */
export const BatchReject = BatchAct.extend({ reason: z.string() });
export type BatchReject = z.infer<typeof BatchReject>;

/**
 * The act's request checked: a filter, planned requests once each, none the
 * plan could not have named. A planned request that a plan of this filter
 * named but that is no longer open (finding F2) is returned in `closed`, with
 * the request as it closed, for the act to record and pass over.
 */
function checkAct(
  what: string,
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  request: unknown,
  at: string,
): {
  filter: BatchFilter;
  planned: PlannedRequest[];
  closed: Map<string, { request: ApprovalRequest; item: MemoryItem }>;
} {
  const parsed = BatchAct.safeParse(request);
  if (!parsed.success)
    throw new InvalidCallError(
      `${what}: ${parsed.error.issues.map((x) => `${x.path.join(".") || "request"}: ${x.message}`).join("; ")}`,
    );
  const { planned: raw, batch, source, facet, kind } = parsed.data;
  const filter = checkFilter(what, {
    ...(batch === undefined ? {} : { batch }),
    ...(source === undefined ? {} : { source }),
    ...(facet === undefined ? {} : { facet }),
    ...(kind === undefined ? {} : { kind }),
  });
  const planned = raw.map(({ item_id, version, target }) => ({ item_id, version, target }));
  // What a plan of this filter can have named: a request on an item the
  // actor owns that the filter matches as it stands now, by item and target.
  // A pending one goes to the plane, its version not compared here, so an
  // item rewritten after the plan is refused there as stale, its own event.
  // One no longer pending is closed: the act records it and goes on.
  const open = new Set<string>();
  const ended = new Map<string, { request: ApprovalRequest; item: MemoryItem }>();
  // Card GV59d2: read by the ids named, and only those that are the actor's
  // own: any other, held or never held, is no row and refused alike below.
  const { db, policy } = deps;
  const named = planned.map((p) => p.item_id);
  const clear = clearSqlOf(policy, actor, undefined);
  const items = reachedItems(db, policy, actor, accessTime(db, at), clear, named);
  const own = named.filter((id) => {
    const item = items.get(id);
    return item !== undefined && ownsItem(policy, actor, item);
  });
  for (const r of requestsOn(db, policy, own, at)) {
    if (!batchable(r)) continue;
    const item = items.get(r.item_id);
    if (item === undefined || !ownsItem(deps.policy, actor, item)) continue;
    if (!matches(filter, item)) continue;
    const key = `${r.item_id} ${r.target}`;
    if (r.state === "pending") open.add(key);
    else ended.set(key, { request: r, item });
  }
  const seen = new Set<string>();
  const closed = new Map<string, { request: ApprovalRequest; item: MemoryItem }>();
  for (const p of planned) {
    if (!Id.safeParse(p.item_id).success)
      throw new InvalidCallError(`${what}: invalid item id ${JSON.stringify(p.item_id)}`);
    if (!Scope.safeParse(p.target).success)
      throw new InvalidCallError(`${what}: invalid target ${JSON.stringify(p.target)}`);
    if (seen.has(p.item_id))
      throw new InvalidCallError(`${what}: item ${p.item_id} is planned twice`);
    seen.add(p.item_id);
    const key = `${p.item_id} ${p.target}`;
    if (open.has(key)) continue;
    const was = ended.get(key);
    if (was !== undefined) {
      closed.set(p.item_id, was);
      continue;
    }
    throw new InvalidCallError(
      `${what}: item ${p.item_id} into ${p.target} is not in batch ${canonicalJson(filter)} as a pending request of yours: plan the batch and act on its plan`,
    );
  }
  return { filter, planned, closed };
}

/** One deny event for a planned request that closed before the act reached it (finding F2). */
function closedRefusal(
  deps: PlaneDeps,
  actor: Actor,
  act: "accept" | "reject",
  p: PlannedRequest,
  was: { request: ApprovalRequest; item: MemoryItem },
  at: string,
): Promise<MemoryEvent> {
  const r = was.request;
  const how =
    r.closed_by === null
      ? r.state
      : `${r.state} by event ${r.closed_by} under ${r.closed_under ?? "no rule"}`;
  return inWriteQueue(deps.db, () =>
    deps.db.transaction(() =>
      appendEvent(deps.db, {
        ts: at,
        actor: actor.id,
        schema_version: 1 as const,
        id: deps.newId(),
        op: "promote",
        item_id: p.item_id,
        scope_from: was.item.scope,
        scope_to: p.target,
        decision: "deny",
        reason: `${actor.id} planned to ${act} the request for item ${p.item_id} at version ${p.version} into ${p.target}, which closed before the act reached it (${how}): nothing is decided, and the rest of the batch goes on`,
        policy_id: APPROVAL_CLOSED_ID,
      }),
    ),
  );
}

/** The notice an act under delegated authority leaves the person: no scope, so only their principal sees it. */
function delegatedNotice(
  deps: PlaneDeps,
  actor: Actor,
  done: Omit<BatchDone, "notice">,
): Promise<MemoryEvent> {
  const c = done.counts;
  const did = done.act === "accept" ? `accepted ${c.accepted}` : `rejected ${c.rejected}`;
  const attempted = done.entries.length - c.not_attempted;
  return inWriteQueue(deps.db, () =>
    deps.db.transaction(() =>
      appendEvent(deps.db, {
        ts: done.at,
        actor: actor.id,
        schema_version: 1 as const,
        id: deps.newId(),
        op: "gate",
        item_id: null,
        scope_from: null,
        scope_to: null,
        decision: "allow",
        reason: `a notice to ${actor.id}: your agent, under your delegated authority, ${did} of the ${attempted} row(s) of batch ${canonicalJson(done.filter)} it acted on (${c.refused} refused, ${c.failed} failed, ${c.not_attempted} not attempted); each decision is its own event, attested as delegated`,
        policy_id: BATCH_DELEGATED_ID,
      }),
    ),
  );
}

async function actOn(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  act: "accept" | "reject",
  checked: ReturnType<typeof checkAct>,
  options: BatchActOptions,
  call: (p: PlannedRequest) => Promise<GateResult>,
): Promise<BatchDone> {
  const { filter, planned, closed } = checked;
  const delegated = options.delegated === true;
  // The plan at the act's time, before any decision: what was not planned.
  // Nothing was awaited since the act began, so a plan the caller made in the
  // same turn is that plan (card GV59d2).
  const given = options.plan;
  const now =
    given?.person === actor.id &&
    given.at === at &&
    canonicalJson(given.filter) === canonicalJson(filter)
      ? given
      : planBatch(deps, actor, filter, at);
  const ids = new Set(planned.map((p) => p.item_id));
  const notPlanned = (act === "accept" ? now.will : [...now.will, ...now.cannot]).filter(
    (e) => !ids.has(e.item_id),
  );
  const entries: BatchActEntry[] = [];
  let stopped: string | null = null;
  const blank = { event_id: null, policy_id: null, reason: null };
  for (const p of planned) {
    if (stopped !== null) {
      entries.push({ ...p, outcome: "not_attempted", ...blank });
      continue;
    }
    const was = closed.get(p.item_id);
    if (was !== undefined) {
      const e = await closedRefusal(deps, actor, act, p, was, at);
      entries.push({
        ...p,
        outcome: "refused",
        event_id: e.id,
        policy_id: e.policy_id,
        reason: e.reason,
      });
      continue;
    }
    let result: GateResult;
    try {
      result = await call(p);
    } catch (e) {
      stopped = `the ${act} of item ${p.item_id} failed: ${failureWords(e)}; the act stopped there, and planning again shows what was decided`;
      entries.push({ ...p, outcome: "failed", ...blank, reason: failureWords(e) });
      continue;
    }
    const e = result.event;
    const done =
      act === "accept" ? result.decision === "allow" : e.policy_id === APPROVAL_REFUSED_ID;
    entries.push({
      ...p,
      outcome: done ? (act === "accept" ? "accepted" : "rejected") : "refused",
      event_id: e.id,
      policy_id: e.policy_id,
      reason: e.reason,
    });
  }
  const of = (o: BatchActEntry["outcome"]) => entries.filter((e) => e.outcome === o).length;
  const done: Omit<BatchDone, "notice"> = {
    person: actor.id,
    filter,
    act,
    at,
    entries,
    not_planned: notPlanned,
    counts: {
      accepted: of("accepted"),
      rejected: of("rejected"),
      refused: of("refused"),
      failed: of("failed"),
      not_attempted: of("not_attempted"),
      not_planned: notPlanned.length,
      refused_by_rule: countBy(
        entries.filter((e) => e.outcome === "refused"),
        (e) => e.policy_id,
      ),
    },
    stopped,
  };
  const notice = delegated ? (await delegatedNotice(deps, actor, done)).id : null;
  return { ...done, notice };
}

/** How a batch act was made: under a person's delegated authority (an agent's act), or not. */
export interface BatchActOptions {
  delegated?: boolean;
  /**
   * The plan (planBatch) of the act's own filter, actor and time, made in the
   * same turn with nothing awaited since, which the act then does not make
   * again (card GV59d2); any other is passed over. It decides nothing: each
   * request is decided by Plane.promote or Plane.refuse as it stands then.
   */
  plan?: BatchPlan;
}

/**
 * Accept a batch (card TW24): one Plane.promote as a reviewer per planned
 * request, in the order given, each pinned to the version the plan showed,
 * so the promotion gate decides each as it decides an approval (ADR 0049's
 * owner acceptance, ADR 0053's route) and each is its own event. An invalid
 * actor, time or request (no planned request, more than BATCH_MAX, an id
 * twice, or one of the actor's own items at its planned version the filter
 * does not match) is refused with InvalidCallError before anything is written.
 */
export async function acceptBatch(
  plane: Pick<Plane, "promote">,
  deps: PlaneDeps,
  actor: Actor,
  request: BatchAct,
  at: string,
  options: BatchActOptions = {},
): Promise<BatchDone> {
  checkCall(actor, at, "acceptBatch");
  const checked = checkAct("acceptBatch", deps, actor, request, at);
  return actOn(deps, actor, at, "accept", checked, options, (p) =>
    plane.promote(actor, p.item_id, p.target, at, { review: true, reviewedVersion: p.version }),
  );
}

/**
 * Reject a batch (card TW24): one Plane.refuse per planned request with the
 * approver's reason, each pinned to the version the plan showed: a held
 * candidate refused in its own scope is retired under
 * engram/approval/refused, each its own event. Refused as acceptBatch is, and
 * for an empty reason.
 */
export async function rejectBatch(
  plane: Pick<Plane, "refuse">,
  deps: PlaneDeps,
  actor: Actor,
  request: BatchReject,
  at: string,
  options: BatchActOptions = {},
): Promise<BatchDone> {
  checkCall(actor, at, "rejectBatch");
  const reason = (request as { reason?: unknown }).reason;
  if (typeof reason !== "string" || reason.trim() === "")
    throw new InvalidCallError("rejectBatch: a refusal needs a reason");
  const { reason: _, ...rest } = request;
  const checked = checkAct("rejectBatch", deps, actor, rest, at);
  const delegated = options.delegated === true;
  return actOn(deps, actor, at, "reject", checked, options, (p) =>
    plane.refuse(actor, p.item_id, reason, at, {
      reviewedVersion: p.version,
      target: p.target,
      // The route's delegation reaches Plane.refuse as a single refusal's does (card TW16).
      ...(delegated ? { delegated: true } : {}),
    }),
  );
}
