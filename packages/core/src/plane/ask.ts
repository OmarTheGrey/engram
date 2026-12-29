// Ask the person (card TW16; ADR 0063, decision 8; ADR 0053 as card TW16
// amends it): a question a twin refused can be sent, by the asker's choice,
// to the person, and waits in the person's approval queue.
//
// The question is an item, never a row of its own (ADR 0053, decision 1): a
// candidate of kind `external` (another person's words, ADR 0063 decision
// 4) in the asked person's scope, owned by the person, written by the asker
// through this file's own path, since the write gate refuses a non-member's
// write. It is kept in the log alone, never in the person's store
// (`store_ref` null): another person's words in a store folder a harness
// reads would reach the person's agent unscreened. Plane.write and the write
// gate are unchanged for every other caller; the question's own gate is
// askRefusal below, pure over the policy and the asker's own open questions:
//
//   1. the policy has an approval block (else `engram/approval/off`) and a
//      route for the person's scope that names `owner` (else
//      `engram/approval/route`): asks ride on the existing block, so no
//      registered preset and not twin.yaml can open one today;
//   2. the asker has fewer than ASK_OPEN_LIMIT open questions to this person
//      (`engram/ask/limit`), counted from the log, so the limit holds across
//      processes;
//   3. the content guards and the injection screen, when the policy turns
//      them on, judge the question as any write: a guard that blocks refuses
//      it under the guard's rule; a hold is recorded in the ask's reason and
//      shown to the owner (the question is a candidate already).
//
// Nothing in the gate reads the person's items, grants, opt-outs or retired
// content, so the answer an asker gets is the same for a live person and one
// the log never held. Not for an offboarded person: the asker's list then
// shows the question closed, and under erasure.mode shred a new ask is
// refused (card TW28 decides how a leaver is asked). A question over ASK_QUESTION_MAX
// characters, one with no words, one to oneself or to a scope that is no
// person scope is refused with InvalidCallError before the log is touched.
// A person scope an offboarding is erasing, or whose key was shredded, is
// refused under its own rule (card TW28 decides how a leaver is asked).
//
// The person answers (answerAsk) with a note, a new item of their own
// granted to the asker with a class and an expiry (a user-sourced write
// through the write gate), or with a time-boxed grant of an item they hold
// (Plane.changeGrants, ADR 0034); then one `retire` of the question under
// `engram/ask/answered` closes the request as answered and names the answer.
// A decline is Plane.refuse (approvals.ts); an expiry is the sweep's. Only
// the owner, acting as user, answers, grants or declines: the person, or
// since card TW62 an agent under their delegated authority, on a plan naming
// the question and the answer as they stand (person-acts.ts), each event of
// its act ending with the clause that names it the agent's, and a notice to
// the person until seen. The content actor and a model key are refused
// (`engram/ask/source`); anyone else, the asker included, is refused as for
// an id the log never held (`engram/ask/unknown`). The asker sees
// its questions with asksOf: their words, state and the answer or reply,
// never the route, the approvers or the owner's items.
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { strictContentHash } from "../content-hash.ts";
import { DataKeyShreddedError } from "../crypto/keys.ts";
import { ensureScopeKey } from "../crypto/sealed.ts";
import { allEvents, appendEvent } from "../events.ts";
import { itemById } from "../items.ts";
import type { PlaneDeps } from "../plane.ts";
import { INJECTION_SCREEN_ID, injectionHold } from "../policy/injection-screen.ts";
import {
  clause,
  type Delegation,
  delegationProblem,
  planRefusal,
  plans,
} from "../policy/person-acts.ts";
import { routeFor } from "../policy/promotion.ts";
import { contentGuard } from "../policy/secrets.ts";
import {
  type Grant,
  Id,
  type MemoryEvent,
  type MemoryItem,
  MemoryItem as MemoryItemShape,
  Scope,
  Timestamp,
} from "../schema.ts";
import { addSeconds } from "../time.ts";
import {
  APPROVAL_EXPIRED_ID,
  APPROVAL_NO_REQUEST_ID,
  APPROVAL_OFF_ID,
  APPROVAL_REFUSED_ID,
  APPROVAL_ROUTE_ID,
  type ApprovalRequest,
  approvalQueue,
} from "./approvals.ts";
import {
  ANSWER_REF,
  ANSWERS_MARK,
  ASK_ANSWERED_ID,
  ASK_LIMIT_ID,
  ASK_OPEN_ID,
  ASK_REF,
  ASK_SOURCE_ID,
  ASK_UNKNOWN_ID,
  askOpening,
  askSourceReason,
  HELD_MARK,
  replyIn,
} from "./ask-mark.ts";
import { ERASING_ID, erasingReason, erasureOpen } from "./commit.ts";
import { changeGrants } from "./grants.ts";
import { inWriteQueue } from "./queue.ts";
import { requestsIn, requestsOn } from "./request-events.ts";
import { QUESTION_MAX, questionTerms } from "./twin.ts";
import { unlessHeld } from "./withheld.ts";
import { plannedWrite, SHREDDED_SCOPE_ID } from "./write.ts";

export * from "./ask-mark.ts";

/** The longest question an ask carries, in characters: the twin's own bound (ADR 0068). */
export const ASK_QUESTION_MAX = QUESTION_MAX;
/** How many open questions one asker may have waiting for one person at once. */
export const ASK_OPEN_LIMIT = 1;
/** The longest note an answer writes, in characters. */
export const ASK_NOTE_MAX = 8000;
/** How long an answer's grant lasts when the owner names no expiry: 30 days. */
export const ASK_ANSWER_SECONDS = 30 * 86_400;

/** What Plane.askPerson did. */
export interface AskOpened {
  decision: "allow" | "deny";
  /** The question's id, which the asker's listing and the owner's queue name; null when refused. */
  ask_id: string | null;
  /** When it expires unanswered, from the person's route; null when refused or none is set. */
  expires_at: string | null;
  /** The one event: the ask's write, or its refusal. */
  event: MemoryEvent;
  /** What happened, in a plain line. */
  message: string;
}

/** The owner's answer: a note granted to the asker, or a grant of an item the owner holds. */
export type AskAnswer =
  | {
      note: string;
      /** The note's class, semantic when absent; the grant names it. */
      class?: "semantic" | "episodic";
      /** When the asker's grant ends; ASK_ANSWER_SECONDS from now when absent. */
      expires?: string;
    }
  | {
      item_id: string;
      /** When the asker's grant ends; ASK_ANSWER_SECONDS from now when absent. */
      expires?: string;
    };

/** What the surface tells core about the answer or decline (as card TW8's confirm). */
/**
 * What the surface tells core of an answer or a decline (card TW16, as card
 * TW62 opens it): whether it is an agent's under the person's delegated
 * authority, the plan it was confirmed on, and whether the client asked the
 * person. A delegated act names its plan; its events end with the clause.
 */
export type AskActOptions = Delegation;

export type AskOutcome = "answered" | "denied" | "stale";

/** What Plane.answerAsk did. */
export interface AskAnswered {
  /**
   * answered (the note or grant stands, the question closed as answered),
   * denied (nothing written), or stale (the note or grant stands, but the
   * question closed another way before it was marked answered).
   */
  outcome: AskOutcome;
  decision: "allow" | "deny";
  /** The item that answers it: the note, or the granted item; null when nothing was. */
  answer_id: string | null;
  /** The grant the asker reads it through; null when nothing was granted. */
  grant: Grant | null;
  /** The deciding event: the refusal, or the note's write or grant change. */
  event: MemoryEvent;
  /** Every event the answer appended, in log order. */
  events: MemoryEvent[];
  message: string;
}

/** One of the asker's own questions, as the asker is shown it (asksOf). */
export interface AskStatus {
  ask_id: string;
  /** Whom it was asked of, as the asker named them. */
  person: string;
  /** The asker's own words; null once an offboarding erased them. */
  question: string | null;
  opened_at: string;
  expires_at: string | null;
  /**
   * pending, answered, declined (the person's reply is in `reply`), expired
   * (recorded, or past its expiry and not yet swept: the two read alike), or
   * closed (anything else that took it out of the queue).
   */
  state: "pending" | "answered" | "declined" | "expired" | "closed";
  /** When it left the queue: an expiry reads as its `expires_at`; null while pending. */
  closed_at: string | null;
  /** The item that answers it and when the asker's grant ends; null unless answered. */
  answer: { item_id: string; expires: string | null } | null;
  /** The person's reply with a decline; null unless declined. */
  reply: string | null;
}

// ---------------------------------------------------------------- the ask

function checkAsk(asker: Actor, person: unknown, question: unknown): void {
  if (
    typeof person !== "string" ||
    !person.startsWith("person:") ||
    !Scope.safeParse(person).success
  )
    throw new InvalidCallError(
      `askPerson: invalid person ${JSON.stringify(person)}; expected a person scope, person:<id>`,
    );
  if (person === asker.id)
    throw new InvalidCallError(
      "askPerson: a question is asked of another person; your own memory you read",
    );
  if (typeof question !== "string" || question.length > ASK_QUESTION_MAX)
    throw new InvalidCallError(
      `askPerson: invalid question; expected text of at most ${ASK_QUESTION_MAX} characters`,
    );
  if (questionTerms(question).length === 0)
    throw new InvalidCallError(
      "askPerson: the question has no words; ask in words, letters or digits",
    );
}

/** The question as the plane records it: a candidate of kind external, the person's, in the log alone. */
function askItem(
  id: string,
  asker: Actor,
  person: string,
  question: string,
  at: string,
): MemoryItem {
  return MemoryItemShape.parse({
    id,
    class: "episodic",
    scope: person,
    owner: person,
    content: question,
    provenance: {
      kind: "external",
      ref: ASK_REF,
      hash: strictContentHash(question),
      actor: asker.id,
    },
    confidence: 1,
    valid_from: at,
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "candidate",
    store_ref: null,
    schema_version: 1,
  });
}

/** The asker's questions to `person` still waiting at `at`: pending and not past their expiry. */
export function openAsks(
  queue: readonly ApprovalRequest[],
  asker: string,
  person: string,
): ApprovalRequest[] {
  return queue.filter(
    (r) => r.ask?.asker === asker && r.scope === person && r.state === "pending" && !r.due,
  );
}

/**
 * The ask's pure gate (see the module comment): the refusal, with its rule,
 * or the holds the guards and the screen put on the question. Reads the
 * policy, the asker's own open questions and the question's words alone.
 */
export function askRefusal(
  deps: Pick<PlaneDeps, "policy">,
  asker: Actor,
  person: string,
  item: MemoryItem,
  open: readonly ApprovalRequest[],
): { policy_id: string; reason: string } | { holds: { policy_id: string; reason: string }[] } {
  const { policy } = deps;
  if (policy.approval === undefined)
    return {
      policy_id: APPROVAL_OFF_ID,
      reason: `the policy sets no approval block, so no question can wait in ${person}'s approval queue; ask ${person} another way`,
    };
  if (!routeFor(policy, person)?.approvers.includes("owner"))
    return {
      policy_id: APPROVAL_ROUTE_ID,
      reason: `the policy routes no requests of ${person}'s scope to its owner, so no one could answer a question there`,
    };
  if (open.length >= ASK_OPEN_LIMIT)
    return {
      policy_id: ASK_LIMIT_ID,
      reason: `${asker.id} already has ${open.length === 1 ? "a question" : `${open.length} questions`} waiting for ${person} (${open.map((r) => r.item_id).join(", ")}), and one asker may have ${ASK_OPEN_LIMIT} at a time; wait for its answer, its decline or its expiry`,
    };
  const guard = contentGuard(policy, item, undefined);
  if (guard?.decision === "deny")
    return { policy_id: guard.policy_id, reason: `the question is refused: ${guard.reason}` };
  const holds: { policy_id: string; reason: string }[] = [];
  if (guard !== null) holds.push({ policy_id: guard.policy_id, reason: guard.reason });
  const screened = injectionHold(policy, item);
  if (screened !== null) holds.push({ policy_id: INJECTION_SCREEN_ID, reason: screened });
  return { holds };
}

function openReason(asker: string, person: string, expires: string | null, holds: string) {
  return `${asker} asks ${person} directly (card TW16): the question waits in ${person}'s approval queue as a candidate of kind external, shown to ${person} alone and never read, promoted or granted; ${person} may answer it with a note or a grant to ${asker}, or decline it${expires === null ? "" : `; unanswered, it expires at ${expires}`}${holds}`;
}

/**
 * Plane.askPerson (see the module comment): one event either way, decided
 * and committed in one transaction under the log's lock in the write queue,
 * since nothing is written to a store.
 */
export function askPerson(
  deps: PlaneDeps,
  asker: Actor,
  person: string,
  question: string,
  at: string,
): Promise<AskOpened> {
  checkCall(asker, at, "askPerson");
  checkAsk(asker, person, question);
  const { db, newId, policy } = deps;
  return inWriteQueue(db, () =>
    db.transaction((): AskOpened => {
      const base = {
        ts: at,
        op: "write" as const,
        actor: asker.id,
        scope_from: null,
        schema_version: 1 as const,
      };
      const refused = (policy_id: string, reason: string): AskOpened => {
        const event = appendEvent(db, {
          ...base,
          id: newId(),
          item_id: null,
          scope_to: person,
          decision: "deny",
          reason,
          policy_id,
        });
        return {
          decision: "deny",
          ask_id: null,
          expires_at: null,
          event,
          message: `not sent (${policy_id}): ${reason}`,
        };
      };
      const id = newId();
      const item = askItem(id, asker, person, question, at);
      // Card GV59d2: the asker's own questions alone are read, so what else waits
      // for the person costs an asker nothing it could count.
      const own = { scopes: [person], standing: true as const, by: asker.id };
      const open = openAsks(requestsIn(db, policy, own, at).requests, asker.id, person);
      const gate = askRefusal(deps, asker, person, item, open);
      if ("policy_id" in gate) return refused(gate.policy_id, gate.reason);
      if (erasureOpen(db, person)) return refused(ERASING_ID, erasingReason(person));
      try {
        ensureScopeKey(db, person, at);
      } catch (e) {
        if (!(e instanceof DataKeyShreddedError)) throw e;
        return refused(
          SHREDDED_SCOPE_ID,
          `${person}'s data key was shredded at an offboarding: under erasure.mode shred an offboarded person scope stays empty (ADR 0051, decision 5), so no question can wait there`,
        );
      }
      const after = routeFor(policy, person)?.expires_after;
      const expires = after === undefined ? null : addSeconds(at, after);
      // A question is answered or declined by its owner, never promoted (the review's finding 5).
      const holdText = (reason: string) =>
        reason
          .replace(/; (held|stored) as a candidate until a reviewer promotes it$/, "")
          .concat("; the question waits for its owner's answer");
      const holds = gate.holds
        .map((h) => `${HELD_MARK}${h.policy_id}: ${holdText(h.reason)}`)
        .join("");
      const event = appendEvent(db, {
        ...base,
        id: newId(),
        item_id: id,
        scope_to: person,
        decision: "allow",
        reason: openReason(asker.id, person, expires, holds),
        policy_id: ASK_OPEN_ID,
        item,
      });
      return {
        decision: "allow",
        ask_id: id,
        expires_at: expires,
        event,
        message: `sent: ${person} sees the question in their approval queue${expires === null ? "" : ` until ${expires}`}, and may answer it with a note or a grant to you, or decline it; your questions list its state`,
      };
    }),
  );
}

// ---------------------------------------------------------------- the answer

function checkAnswer(askId: unknown, answer: unknown): void {
  const bad = (what: string) => new InvalidCallError(`answerAsk: ${what}`);
  if (!Id.safeParse(askId).success)
    throw bad(`invalid question id ${JSON.stringify(askId)}; expected a UUIDv7`);
  if (typeof answer !== "object" || answer === null) throw bad("the answer is not an object");
  const a = answer as Record<string, unknown>;
  const note = a.note !== undefined;
  const grant = a.item_id !== undefined;
  if (note === grant) throw bad("answer with a note or with an item to grant, one of the two");
  if (note && (typeof a.note !== "string" || a.note.trim() === "" || a.note.length > ASK_NOTE_MAX))
    throw bad(`the note is text of 1 to ${ASK_NOTE_MAX} characters`);
  if (note && a.class !== undefined && !["semantic", "episodic"].includes(String(a.class)))
    throw bad(`invalid class ${JSON.stringify(a.class)}; a note is semantic or episodic`);
  if (grant && !Id.safeParse(a.item_id).success)
    throw bad(`invalid item id ${JSON.stringify(a.item_id)}; expected a UUIDv7`);
  if (grant && a.class !== undefined)
    throw bad("a grant takes the class of the item it grants; name none");
  if (a.expires !== undefined && !Timestamp.safeParse(a.expires).success)
    throw bad(
      `invalid expires ${JSON.stringify(a.expires)}; expected a UTC ISO 8601 timestamp with a Z`,
    );
  for (const key of Object.keys(a))
    if (!["note", "class", "item_id", "expires"].includes(key)) throw bad(`unknown field ${key}`);
}

type Problem = {
  policy_id: string;
  reason: string;
  /** The deny event's op, item and scopes: an expiry is recorded as a sweep's is. */
  op?: "promote";
  scope_from?: string | null;
  scope_to?: string | null;
};

/**
 * Why `actor` may not answer question `askId` now, or the question and its
 * open request. Anyone but its owner, the asker included, is refused as for
 * an id the log never held, naming no scope.
 */
function answerProblem(
  deps: PlaneDeps,
  actor: Actor,
  askId: string,
  at: string,
  delegation: Delegation,
  plan?: (item: MemoryItem, asker: string) => string,
): Problem | { item: MemoryItem; request: ApprovalRequest } {
  const { db, policy } = deps;
  if (policy.approval === undefined)
    return {
      policy_id: APPROVAL_OFF_ID,
      reason:
        "the policy sets no approval block, so no question waits for an answer: approval is ADR 0026's review, as before",
    };
  const item = unlessHeld(db, actor, itemById(db, askId), at, policy);
  const opening = askOpening(db, item);
  if (
    item === undefined ||
    opening === undefined ||
    item.owner !== actor.id ||
    item.scope !== actor.id
  )
    return {
      policy_id: ASK_UNKNOWN_ID,
      reason: `no question ${askId} waits for ${actor.id}'s answer`,
      scope_from: null,
      scope_to: null,
    };
  const own = { scope_from: item.scope, scope_to: item.scope };
  if (actor.source !== "user")
    return { policy_id: ASK_SOURCE_ID, reason: askSourceReason(actor.id, actor.source), ...own };
  const all = requestsOn(db, policy, [askId], at);
  const request = all.find((r) => r.state === "pending" && r.version === item.version);
  if (request === undefined) {
    const last = all.at(-1);
    return {
      policy_id: APPROVAL_NO_REQUEST_ID,
      reason: `question ${askId} is no longer open${last ? `: it was ${last.state === "denied" ? "closed" : last.state} at ${last.closed_at}` : ""}, so it takes no answer`,
      ...own,
    };
  }
  if (request.due)
    return {
      policy_id: APPROVAL_EXPIRED_ID,
      reason: `question ${askId} of ${request.requester}, opened by event ${request.opened_by} at ${request.opened_at}, expired at ${request.expires_at} with no answer; recorded at ${at}, it takes none now`,
      op: "promote",
      scope_from: item.scope,
      scope_to: request.target,
    };
  const route = routeFor(policy, request.target);
  if (!route?.approvers.includes("owner"))
    return {
      policy_id: APPROVAL_ROUTE_ID,
      reason: `the policy routes no requests of ${request.target} to its owner, so no one may answer a question there`,
      ...own,
    };
  // Card TW62: an agent answers for its person on the plan it was confirmed on.
  if (delegation.delegated === true && plan !== undefined) {
    const r = planRefusal(actor.id, delegation.plan, plan(item, request.requester));
    if (r !== null) return { ...r, ...own };
  }
  return { item, request };
}

const answeredReason = (
  actor: string,
  askId: string,
  asker: string,
  answerId: string,
  expires: string,
  how: "note" | "grant",
) =>
  `${actor} answered question ${askId} of ${asker} with ${how === "note" ? "a note" : "a grant"}: item ${answerId}, granted to ${asker} until ${expires}; the question is retired, never promoted`;

/** The answer an `engram/ask/answered` event names: the item and the grant's end. */
export function answerIn(reason: string): { item_id: string; expires: string | null } | null {
  const m = /: item (\S+), granted to \S+ until (\S+); the question is retired/.exec(reason);
  return m ? { item_id: m[1] as string, expires: m[2] as string } : null;
}

/**
 * Plane.answerAsk (see the module comment): a check in its own queue slot
 * (one deny event on refusal), the note's write or the grant change in its
 * own, and the question's close in a third, appended only while the
 * question is still open, so a question closed meanwhile (an expiry swept on
 * another handle) leaves the answer standing and the outcome `stale`.
 */
export async function answerAsk(
  deps: PlaneDeps,
  actor: Actor,
  askId: string,
  answer: AskAnswer,
  at: string,
  options: AskActOptions = {},
): Promise<AskAnswered> {
  checkCall(actor, at, "answerAsk");
  checkAnswer(askId, answer);
  const problem = delegationProblem("Plane.answerAsk", options);
  if (problem !== null) throw new InvalidCallError(problem);
  const { db, newId } = deps;
  const delegated = options.delegated === true;
  // The plan core words for this answer, from the question and the item as they stand.
  const planOf = (item: MemoryItem, asker: string) =>
    "note" in answer
      ? plans.answerNote(item, asker, answer.note, answer.expires)
      : plans.answerGrant(
          item,
          asker,
          { id: answer.item_id, version: itemById(db, answer.item_id)?.version ?? 0 },
          answer.expires,
        );
  const tail =
    delegated && options.plan !== undefined ? clause(actor.id, options.plan, options.asked) : "";
  const isNote = "note" in answer;
  // A time past the last representable one has no expiry to give: the cap refuses it.
  const expires = answer.expires ?? addSeconds(at, ASK_ANSWER_SECONDS) ?? at;
  const op = isNote ? ("write" as const) : ("update" as const);
  const deny = (p: Problem): MemoryEvent =>
    appendEvent(db, {
      ts: at,
      actor: actor.id,
      schema_version: 1,
      id: newId(),
      op: p.op ?? op,
      item_id: askId,
      scope_from: p.scope_from ?? null,
      scope_to: p.scope_to ?? null,
      decision: "deny",
      reason: p.reason,
      policy_id: p.policy_id,
    });
  const refusedWith = (event: MemoryEvent): AskAnswered => ({
    outcome: "denied",
    decision: "deny",
    answer_id: null,
    grant: null,
    event,
    events: [event],
    message: `not answered (${event.policy_id}): ${event.reason}`,
  });

  // 1. The check, in its own slot.
  const first = await inWriteQueue(db, () =>
    db.transaction((): MemoryEvent | { item: MemoryItem; request: ApprovalRequest } => {
      const p = answerProblem(deps, actor, askId, at, options, planOf);
      return "policy_id" in p ? deny(p) : p;
    }),
  );
  if (!("request" in first)) return refusedWith(first);
  const asker = first.request.requester;
  const version = first.item.version;

  // 2. The note's write, or the grant change.
  let answerId: string;
  let grant: Grant;
  let event: MemoryEvent;
  if (isNote) {
    const cls = answer.class ?? "semantic";
    grant = { to: asker, class: cls, mode: "read", expires };
    const id = newId();
    const note: MemoryItem = MemoryItemShape.parse({
      id,
      class: cls,
      scope: actor.id,
      owner: actor.id,
      content: answer.note,
      provenance: {
        kind: "user",
        ref: `${ANSWER_REF}${ANSWERS_MARK}${askId}`,
        hash: strictContentHash(answer.note),
        actor: actor.id,
      },
      confidence: 1,
      valid_from: at,
      valid_to: null,
      ttl: null,
      grants: [grant],
      version: 1,
      lineage: [],
      status: "active",
      store_ref: null,
      schema_version: 1,
    });
    const written = await plannedWrite(deps, actor, at, () => {
      const p = answerProblem(deps, actor, askId, at, options, planOf);
      if ("policy_id" in p) return { item_id: askId, scope_to: null, ...p };
      return {
        actor,
        item: note,
        recordAs: (judged, n) => [
          judged,
          `${n}; the answer to question ${askId} of ${asker} (card TW16), granted to ${asker} until ${expires}${tail}`,
        ],
        recheck: () =>
          "policy_id" in answerProblem(deps, actor, askId, at, options, planOf)
            ? {
                stale: `question ${askId} closed after the answer was planned`,
                policy_id: APPROVAL_NO_REQUEST_ID,
              }
            : null,
      };
    });
    event = written.event;
    answerId = id;
    if (event.decision !== "allow" || written.item?.status !== "active")
      return {
        ...refusedWith(event),
        message:
          event.decision === "allow"
            ? `not answered: the gate held the note ${id} as a candidate (${event.policy_id}), which no grant may reach; the question stays open`
            : `not answered (${event.policy_id}): ${event.reason}`,
      };
  } else {
    const target = itemById(db, answer.item_id);
    grant = {
      to: asker,
      class: target?.class ?? "semantic",
      mode: "read",
      expires,
    };
    const changed = await changeGrants(deps, actor, answer.item_id, { add: [grant] }, at, {
      ...(target === undefined ? {} : { version: target.version }),
      ...(tail === "" ? {} : { tail }),
    });
    event = changed.event;
    answerId = answer.item_id;
    if (event.decision !== "allow") return refusedWith(event);
  }

  // 3. The close, while the question is still open.
  const closed = await inWriteQueue(db, () =>
    db.transaction(() => {
      // The plan was checked before the answer; the grant raised its item's version since.
      const p = answerProblem(deps, actor, askId, at, options);
      if ("policy_id" in p || p.item.version !== version) return null;
      return appendEvent(db, {
        ts: at,
        actor: actor.id,
        schema_version: 1,
        id: newId(),
        op: "retire",
        item_id: askId,
        scope_from: p.item.scope,
        scope_to: p.request.target,
        decision: "allow",
        reason: `${answeredReason(
          actor.id,
          askId,
          asker,
          answerId,
          expires,
          isNote ? "note" : "grant",
        )}${tail}`,
        policy_id: ASK_ANSWERED_ID,
      });
    }),
  );
  const events = closed === null ? [event] : [event, closed];
  return {
    outcome: closed === null ? "stale" : "answered",
    decision: "allow",
    answer_id: answerId,
    grant,
    event,
    events,
    message:
      closed === null
        ? `${isNote ? "the note" : "the grant"} stands (item ${answerId}, granted to ${asker} until ${expires}), but question ${askId} closed another way before it was marked answered`
        : `answered: ${asker} reads item ${answerId} until ${expires}; question ${askId} is closed`,
  };
}

// ---------------------------------------------------------------- the asker's list

/**
 * The asker's own questions at `at` (Plane.asks), in the order asked: each
 * with its words, whom it asked, its state, and the answer or the person's
 * reply. Nothing of the person's items, route or approvers; an expiry reads
 * the same recorded or not, so the list tells nothing of whether anyone
 * swept it. Appends no event.
 */
export async function asksOf(deps: PlaneDeps, actor: Actor, at: string): Promise<AskStatus[]> {
  checkCall(actor, at, "asks");
  const { db, policy } = deps;
  const events = allEvents(db);
  const byId = new Map(events.map((e) => [e.id, e]));
  return approvalQueue(policy, events, at)
    .filter((r) => r.ask?.asker === actor.id)
    .map((r): AskStatus => {
      const stored = itemById(db, r.item_id);
      const close = r.closed_by === null ? undefined : byId.get(r.closed_by);
      const expired = r.state === "expired" || (r.state === "pending" && r.due);
      const declined =
        r.state === "denied" &&
        r.closed_under === APPROVAL_REFUSED_ID &&
        r.closer === r.scope &&
        close !== undefined &&
        replyIn(close.reason) !== null;
      const state: AskStatus["state"] = expired
        ? "expired"
        : r.state === "pending"
          ? "pending"
          : r.state === "answered"
            ? "answered"
            : declined
              ? "declined"
              : "closed";
      return {
        ask_id: r.item_id,
        person: r.scope,
        question:
          stored === undefined
            ? null
            : typeof stored.content === "string"
              ? stored.content
              : JSON.stringify(stored.content),
        opened_at: r.opened_at,
        expires_at: r.expires_at,
        state,
        closed_at: expired ? r.expires_at : r.closed_at,
        answer: state === "answered" && close ? answerIn(close.reason) : null,
        reply: declined && close ? replyIn(close.reason) : null,
      };
    });
}
