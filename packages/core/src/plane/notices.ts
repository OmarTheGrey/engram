// The notices of an agent's acts for its person (card TW62, ADR 0071; it
// generalises card TW40's notice of an agent's declaration). Each person act
// an agent completes under delegated authority is a notice to the person, on
// their twin profile and their notice list, until the person marks it seen;
// one an agent marked seen stays listed, shown as seen by the agent, until
// the person's own mark (card TW62's review, finding 3).
//
// A projection over the log, no table: the plane appends every such act's
// events with a reason ending in the clause (policy/person-acts.ts `clause`),
// which no reason a caller words can end with, and names the person and the
// plan. Events of one act share its plan (an import's rows, an answer's note
// and its close, a confirmation's statement and the guess's retirement), so
// they are one notice, named by its first event's id and counted by events.
// A seen mark is one `gate` event (`engram/notice/seen`) by the person or
// their agent, whose reason names the notice; the same plan seen and made
// again later is a new notice. Seen marks raise none of their own, or no
// notice could end (SEEN_ACTS). The acts of a key an agent made for the
// person carry that key's plan (card TW62's review, finding 1), so a key's
// uses gather on its notice, which the key itself may not mark seen.
//
// Why one notice per plan, not per act (card TW62's review, finding 7): a
// plan names its subject as it stood (a version, a seq), so two acts share a
// plan only when nothing changed between them, the same act to the person;
// a key's uses are one key's doing. After a mark, the plan made again is a
// new notice.
//
// Card TW24's notice of an agent's batch act (`engram/approval/batch-delegated`,
// plane/approvals.ts), an allowed gate event by the person naming no scope,
// is folded in the same way: one notice of act `approval-batch`, no plan.
//
// Card TW40's notices are kept where they live, in the declared opt-out's row
// (an agent's declaration of every write or a whole source, until seen), and
// folded into this list under their opt-out's id; marking one seen is the
// consent seen mark (plane/consent.ts seeConsent).
//
// Who sees them: the person, from their own person context, whatever their
// source (the agent's content actor lists them for its person); anyone else
// is answered with nothing, alike for a person with notices and one with
// none. The list decides nothing and appends no event.
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { parseEvent } from "../crypto/sealed.ts";
import { appendEvent } from "../events.ts";
import type { PlaneDeps } from "../plane.ts";
import { CONSENT_SEEN_ID } from "../policy/consent.ts";
import {
  actOfPlan,
  clause,
  clauseIn,
  type Delegation,
  delegationProblem,
  NOTICE_OWN_KEY_ID,
  NOTICE_SEEN_ID,
  NOTICE_UNKNOWN_ID,
  type PersonAct,
  planRefusal,
  plans,
  SEEN_ACTS,
} from "../policy/person-acts.ts";
import { Id, type MemoryEvent, UNLABELLED_VERSION } from "../schema.ts";
import { BATCH_DELEGATED_ID } from "./approvals.ts";
import { type ConsentChange, declaredRowById, listConsent, seeConsent } from "./consent.ts";
import { inWriteQueue } from "./queue.ts";

/** One notice: an agent's act for its person the person has not seen. */
export interface Notice {
  /** Its first event's id; for an agent's declaration (card TW40), the opt-out's id. */
  id: string;
  /**
   * The act; `consent-declare` with no plan for card TW40's agent
   * declaration, `approval-batch` for card TW24's batch act.
   */
  act: PersonAct | "approval-batch";
  /** The plan it was made on; null for an agent's declaration, which names none. */
  plan: string | null;
  /** When it was made, and its first event's seq. */
  at: string;
  seq: number;
  /** How many events of the log it spans (an import's rows, an answer's note and close). */
  events: number;
  /** Whether the person accepted it when the client asked them. */
  asked: boolean;
  /**
   * When an agent marked it seen (card TW62's review, finding 3): it stays
   * listed until the person's own mark, shown as seen by their agent; null
   * while no one has.
   */
  seen_by_agent: { at: string; event_id: string } | null;
}

/** The person's notices (Plane.notices). */
export interface NoticeList {
  /** False when the actor is not a person in their own context; then the list is empty. */
  answered: boolean;
  reason: string;
  person: string;
  /** Oldest first. */
  notices: Notice[];
}

/** What a seen mark did. */
export interface NoticeSeen {
  decision: "allow" | "deny";
  /** The notice marked seen; null on a deny. */
  notice: Notice | null;
  event: MemoryEvent;
}

/** The actor is a person in their own person context. */
const personal = (actor: Actor) => actor.level === "person" && actor.memberships.includes(actor.id);

/** The notice a seen mark's reason names. */
const SEEN = /^\S+ marked notice (\S+) seen\b/;
/** The opt-out a consent seen mark's reason names (plane/consent.ts seeConsent). */
const SAW = /^\S+ saw declared opt-out (\S+) of /;

/** What the log says of a person's notices: the open ones, and agents' seen marks of TW40's notices. */
interface Logged {
  notices: Notice[];
  /** Per opt-out id, the last consent seen mark when an agent made it; absent when the person's was last. */
  consentSeenByAgent: Map<string, { at: string; event_id: string }>;
}

/**
 * The person's notices from the log, oldest first (card TW40's aside): each
 * not yet seen by the person; one an agent marked seen stays listed as such.
 */
function fromLog(deps: PlaneDeps, person: string): Logged {
  const { db } = deps;
  const out: Notice[] = [];
  const open = new Map<string, Notice>();
  const consentSeenByAgent = new Map<string, { at: string; event_id: string }>();
  for (const row of db
    .prepare("SELECT body FROM events WHERE actor IN (?, ?) AND decision = 'allow' ORDER BY seq")
    .all(person, `import:${person}`)) {
    const e = parseEvent(db, row.body);
    if (e.policy_id === NOTICE_SEEN_ID) {
      const id = SEEN.exec(e.reason)?.[1];
      const at = out.findIndex((n) => n.id === id);
      if (at >= 0) {
        const seen = out[at] as Notice;
        // The same plan made again after a mark is a new notice.
        if (seen.plan != null && open.get(seen.plan) === seen) open.delete(seen.plan);
        // An agent's mark keeps it listed as seen by the agent; the person's ends it.
        if (clauseIn(e.reason) !== null) seen.seen_by_agent = { at: e.ts, event_id: e.id };
        else out.splice(at, 1);
      }
      continue;
    }
    if (e.policy_id === CONSENT_SEEN_ID) {
      const id = SAW.exec(e.reason)?.[1];
      if (id !== undefined) {
        if (clauseIn(e.reason) !== null) consentSeenByAgent.set(id, { at: e.ts, event_id: e.id });
        else consentSeenByAgent.delete(id);
      }
      continue;
    }
    // Card TW24: an agent's batch act under delegated authority, one notice.
    if (e.policy_id === BATCH_DELEGATED_ID && e.actor === person) {
      out.push({
        id: e.id,
        act: "approval-batch",
        plan: null,
        at: e.ts,
        seq: e.seq,
        events: 1,
        asked: false,
        seen_by_agent: null,
      });
      continue;
    }
    const c = clauseIn(e.reason);
    if (c === null || c.person !== person) continue;
    const act = actOfPlan(c.plan);
    if (act === undefined || SEEN_ACTS.has(act)) continue;
    const known = open.get(c.plan);
    if (known !== undefined) {
      known.events += 1;
      continue;
    }
    const notice: Notice = {
      id: e.id,
      act,
      plan: c.plan,
      at: e.ts,
      seq: e.seq,
      events: 1,
      asked: c.asked,
      seen_by_agent: null,
    };
    open.set(c.plan, notice);
    out.push(notice);
  }
  return { notices: out, consentSeenByAgent };
}

/** Plane.notices (see the module comment). */
export function listNotices(deps: PlaneDeps, actor: Actor, at: string): NoticeList {
  checkCall(actor, at, "notices");
  const person = actor.id;
  if (!personal(actor))
    return {
      answered: false,
      reason: `${actor.id} has notices only in its own person context, so nothing is listed`,
      person,
      notices: [],
    };
  const { notices: logged, consentSeenByAgent } = fromLog(deps, person);
  // A declaration made as a person act (card TW62) is a notice from the log already.
  const seqs = new Set(logged.map((n) => n.seq));
  // An agent declaration an agent marked seen stays listed until the person's
  // own mark (card TW62's review, finding 3).
  const stillHeld = (o: { until?: string }) =>
    o.until === undefined || Date.parse(o.until) > Date.parse(at);
  const declared: Notice[] = listConsent(deps, actor, person, at)
    .declared.filter(
      (o) =>
        !seqs.has(o.declared_seq) &&
        (o.notice ||
          (o.agent && o.topic === undefined && stillHeld(o) && consentSeenByAgent.has(o.id))),
    )
    .map((o) => ({
      id: o.id,
      act: "consent-declare" as const,
      plan: null,
      at: o.declared_at,
      seq: o.declared_seq,
      events: 1,
      asked: false,
      seen_by_agent: o.notice ? null : (consentSeenByAgent.get(o.id) ?? null),
    }));
  const notices = [...logged, ...declared].sort((a, b) => a.seq - b.seq);
  const byAgent = notices.filter((n) => n.seen_by_agent !== null).length;
  return {
    answered: true,
    reason: `${notices.length} act${notices.length === 1 ? "" : "s"} of an agent for ${person} not yet seen by ${person}${byAgent === 0 ? "" : `, ${byAgent} of them marked seen by an agent`}`,
    person,
    notices,
  };
}

/** The notice under `id` the actor has, or undefined. */
export function noticeById(
  deps: PlaneDeps,
  actor: Actor,
  id: string,
  at: string,
): Notice | undefined {
  return listNotices(deps, actor, at).notices.find((n) => n.id === id);
}

/**
 * Plane.seeNotice: the person, acting as user, or an agent under their
 * delegated authority on a plan, marks a notice seen. An agent declaration's
 * notice (an opt-out's id) is the consent seen mark. An id naming no notice
 * of the actor's is refused alike for another person's and for none. One
 * event either way.
 */
export async function seeNotice(
  deps: PlaneDeps,
  actor: Actor,
  id: string,
  at: string,
  delegation: Delegation = {},
): Promise<NoticeSeen> {
  checkCall(actor, at, "seeNotice");
  if (!Id.safeParse(id).success)
    throw new InvalidCallError(`Plane.seeNotice: ${JSON.stringify(id)} is not a notice id`);
  const problem = delegationProblem("Plane.seeNotice", delegation);
  if (problem !== null) throw new InvalidCallError(problem);
  const { db, newId } = deps;
  const row = declaredRowById(db, id);
  if (row !== undefined && row.scope === actor.id) {
    const shown = noticeById(deps, actor, id, at);
    const done: ConsentChange = await seeConsent(deps, actor, id, at, delegation);
    return { decision: done.decision, notice: shown ?? null, event: done.event };
  }
  return inWriteQueue(db, () =>
    db.transaction((): NoticeSeen => {
      const deny = (policy_id: string, reason: string, scope: string | null): NoticeSeen => ({
        decision: "deny",
        notice: null,
        event: appendEvent(db, {
          ts: at,
          op: "gate",
          item_id: null,
          actor: actor.id,
          scope_from: scope,
          scope_to: scope,
          schema_version: UNLABELLED_VERSION,
          id: newId(),
          decision: "deny",
          reason,
          policy_id,
        }),
      });
      const notice = noticeById(deps, actor, id, at);
      if (notice === undefined)
        return deny(NOTICE_UNKNOWN_ID, `${actor.id} has no notice ${id} to mark seen`, null);
      if (actor.source !== "user")
        return deny(
          NOTICE_UNKNOWN_ID,
          `${actor.id} acts with source ${actor.source ?? "none"}; only the person acting as user marks a notice seen, or an agent under their delegated authority`,
          actor.id,
        );
      // Card TW62's review, finding 1: a key an agent made for the person
      // does not mark its own notice seen.
      if (delegation.viaKey !== undefined && notice.plan === delegation.viaKey)
        return deny(
          NOTICE_OWN_KEY_ID,
          `notice ${id} names the acts of the key this request was made with, which does not mark its own notice seen; nothing was marked`,
          actor.id,
        );
      if (delegation.delegated === true && notice.seen_by_agent !== null)
        return deny(
          NOTICE_SEEN_ID,
          `notice ${id} was marked seen by an agent already, at ${notice.seen_by_agent.at}; nothing was added, and it stays listed until ${actor.id}'s own mark`,
          actor.id,
        );
      if (delegation.delegated === true) {
        const r = planRefusal(actor.id, delegation.plan, plans.noticeSeen(id));
        if (r !== null) return deny(r.policy_id, r.reason, actor.id);
      }
      const tail =
        delegation.delegated === true && delegation.plan !== undefined
          ? clause(actor.id, delegation.plan, delegation.asked)
          : "";
      return {
        decision: "allow",
        notice,
        event: appendEvent(db, {
          ts: at,
          op: "gate",
          item_id: null,
          actor: actor.id,
          scope_from: actor.id,
          scope_to: actor.id,
          schema_version: UNLABELLED_VERSION,
          id: newId(),
          decision: "allow",
          reason: `${actor.id} marked notice ${id} seen: ${notice.act} at ${notice.at}${notice.plan === null ? "" : `, on the plan ${JSON.stringify(notice.plan)}`}${tail}`,
          policy_id: NOTICE_SEEN_ID,
        }),
      };
    }),
  );
}
