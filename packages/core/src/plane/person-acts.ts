// The person acts on the plane (card TW62, ADR 0071): the plan of an act as
// the plane words it now, for a surface's confirm step; an import as the
// person; and the record of a key that outranks the agent. The rules are
// policy/person-acts.ts's; each act's own rule (consent, withhold, confirm,
// ask) checks its plan where it decides.
//
// The plan (planPersonAct). A surface that is about to make a person act for
// an agent (the MCP agent profile's confirm step) asks the plane for the plan
// it will be held to: core's words for the act's subject as it stands (an
// opt-out with the seq it was declared at, a guess at its version, a
// question at its version and the answer). Only the actor's own subject has
// a plan: any other id is answered with none, alike for another person's
// and for one the log never held, so asking tells nothing. Decides nothing
// and appends no event.
//
// An import as the person (importAsPerson). The CLI's `engram import` writes
// each row as `import:<person>` at the person's own source (card TW1), so a
// person's own list is recorded `import`. Over a delegate key the write route
// acts as content, so the agent's rows are `model`; this is the one route by
// which an agent under delegated authority imports as its person, at
// `import`, as at the CLI: the actor is the import actor at the least
// trusted of the row's claim, `import` and the caller's source; the row is
// owned by the person, a candidate (or retired), with no grants; a delegated
// call names its plan and its event ends with the clause. Anyone but a person
// in their own person context is refused (engram/import/person), so an
// import actor's own key cannot import as a doubled import actor.
//
// A key's record (recordKey). A key lives in a key file, outside the log; a
// key an agent makes for its person that outranks the agent (a user key not
// marked for delegation, an import key) is recorded in the log by one gate
// event, so it is attested, named as the agent's act and a notice to the
// person like the other acts.
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { appendEvent } from "../events.ts";
import { itemById } from "../items.ts";
import type { PlaneDeps, WriteResult } from "../plane.ts";
import { beyondAgentBound, declaredText } from "../policy/consent.ts";
import { readableScope } from "../policy/evaluate.ts";
import {
  clause,
  type Delegation,
  delegationProblem,
  endWords,
  type HeldEditReply,
  IMPORT_PERSON_ID,
  KEY_MINTED_ID,
  KEY_OWNER_ID,
  KEY_UNKNOWN_ID,
  type PersonAct,
  planRefusal,
  plans,
} from "../policy/person-acts.ts";
import { leastTrusted } from "../policy/promotion.ts";
import {
  beyondWithholdBound,
  DEFAULT_WITHHOLD_LEVEL,
  type WithholdLevel,
} from "../policy/withhold.ts";
import { importActor } from "../portable.ts";
import {
  type MemoryEvent,
  type MemoryItem,
  MemoryItem as MemoryItemShape,
  OptOut as OptOutShape,
  ProvenanceKind,
  Timestamp,
  UNLABELLED_VERSION,
} from "../schema.ts";
import { addSeconds } from "../time.ts";
import { askOpening } from "./ask-mark.ts";
import { ERASING_ID, erasingReason, erasureOpen } from "./commit.ts";
import { declaredRowById } from "./consent.ts";
import { holdPlanOf } from "./hold.ts";
import { noticeById } from "./notices.ts";
import { offboardSubject } from "./offboard.ts";
import { inWriteQueue } from "./queue.ts";
import { unlessHeld } from "./withheld.ts";
import { withholdRowById, withholdRows } from "./withhold-table.ts";
import { plannedWrite, type RecordAs } from "./write.ts";

/** What a surface asks the plan of: the act and its subject. */
export interface PlanRequest {
  act: PersonAct;
  /** The opt-out, withhold, guess, question or notice the act names. */
  id?: string;
  /** An answer's note. */
  note?: string;
  /** An answer's granted item. */
  item_id?: string;
  /** An answer's grant end, when named. */
  expires?: string;
  /** A declaration beyond an agent's bound: the opt-out as requested. */
  opt_out?: unknown;
  /** A declaration's, a withhold's or a pause's length in seconds, as requested. */
  for_seconds?: number;
  /** A withhold's facet, when it names one (else item_id names its item). */
  facet?: string;
  /** A withhold's level as requested; private when absent. */
  level?: string;
  /** A withhold's or a pause's end as requested. */
  until?: string;
  /** hold-edit: the new prose as it will be submitted (card TW18). */
  answer?: string;
  /** hold-edit: the whole reply as it will be submitted; `answer` alone stands for a reply with no lists. */
  reply?: HeldEditReply;
  /** hold-mark: the asker a mark names, or every answer (card TW18); `facet` names a facet. */
  asker?: string;
  all?: boolean;
  /** offboard (card GV50, item 4): each role scope handed over and its successor; `id` names the person scope. */
  handover?: readonly { scope: string; successor: string }[];
}

/** The plan of a person act as the plane words it now, or none, with why. */
export interface PlannedAct {
  plan: string | null;
  reason: string;
}

/** The actor is the person whose scope `scope` is, in their own person context. */
const personOf = (actor: Actor, scope: string) =>
  actor.id === scope && actor.level === "person" && actor.memberships.includes(scope);

/**
 * Plane.planPersonAct (see the module comment). An import's and a key's plan
 * is the surface's own words (the plane sees neither the bundle's bytes nor
 * the key file), so they are answered with none here.
 */
export function planPersonAct(
  deps: PlaneDeps,
  actor: Actor,
  request: PlanRequest,
  at: string,
): PlannedAct {
  checkCall(actor, at, "planPersonAct");
  const { db, policy } = deps;
  // Card GV31: under responses.noninterference a plan names its row by id alone.
  const seqs = deps.planSeqs !== false;
  const none = (why: string): PlannedAct => ({ plan: null, reason: why });
  const unknown = () =>
    none(`${actor.id} has nothing under ${request.id ?? "that id"} this act could change`);
  const id = request.id ?? "";
  switch (request.act) {
    case "consent-withdraw":
    case "consent-seen": {
      const row = declaredRowById(db, id);
      if (row === undefined || !personOf(actor, row.scope)) return unknown();
      return {
        plan:
          request.act === "consent-withdraw"
            ? plans.consentWithdraw(row, seqs)
            : plans.consentSeen(row, seqs),
        reason: `the plan of opt-out ${row.id} as it stands`,
      };
    }
    case "withhold-release": {
      const row = withholdRowById(db, id);
      if (row === undefined || !personOf(actor, row.person)) return unknown();
      return {
        plan: plans.release(row, seqs),
        reason: `the plan of withhold ${row.id} as it stands`,
      };
    }
    case "withhold-resume": {
      if (!personOf(actor, actor.id)) return unknown();
      const row = withholdRows(db, actor.id).find((r) => r.target === "pause");
      if (row === undefined) return none(`${actor.id}'s twin is not paused`);
      return { plan: plans.resume(row, seqs), reason: `the plan of pause ${row.id} as it stands` };
    }
    case "confirm": {
      const item = unlessHeld(db, actor, itemById(db, id), at, policy);
      if (
        item === undefined ||
        item.owner !== actor.id ||
        !readableScope(policy, actor, item.scope)
      )
        return unknown();
      return { plan: plans.confirm(item), reason: `the plan of guess ${item.id} as it stands` };
    }
    case "ask-answer":
    case "ask-decline": {
      const item = unlessHeld(db, actor, itemById(db, id), at, policy);
      const opening = askOpening(db, item);
      if (item === undefined || opening === undefined || !personOf(actor, item.scope))
        return unknown();
      if (request.act === "ask-decline")
        return { plan: plans.decline(item, opening.actor), reason: `the plan of a decline` };
      if (request.note !== undefined)
        return {
          plan: plans.answerNote(item, opening.actor, request.note, request.expires),
          reason: "the plan of an answer with a note",
        };
      const granted = unlessHeld(db, actor, itemById(db, request.item_id ?? ""), at, policy);
      if (granted === undefined || granted.owner !== actor.id)
        return none(`${actor.id} holds no item ${request.item_id ?? ""} to grant`);
      return {
        plan: plans.answerGrant(item, opening.actor, granted, request.expires),
        reason: "the plan of an answer with a grant",
      };
    }
    case "notice-seen": {
      const row = declaredRowById(db, id);
      if (row !== undefined)
        return personOf(actor, row.scope)
          ? {
              plan: plans.consentSeen(row, seqs),
              reason: "the plan of an agent declaration's seen mark",
            }
          : unknown();
      const notice = noticeById(deps, actor, id, at);
      if (notice === undefined) return unknown();
      return { plan: plans.noticeSeen(id), reason: `the plan of notice ${id}'s seen mark` };
    }
    case "consent-declare": {
      const parsed = OptOutShape.safeParse(request.opt_out);
      if (!parsed.success || !personOf(actor, parsed.data.scope)) return unknown();
      const o = parsed.data;
      const ends =
        o.until ??
        (request.for_seconds === undefined
          ? undefined
          : (addSeconds(at, request.for_seconds) ?? undefined));
      if (!beyondAgentBound({ ...o, ...(ends === undefined ? {} : { until: ends }) }, at))
        return none("within an agent's bound (an end at most 30 days on): no plan is asked");
      return {
        plan: plans.declare(o.scope, declaredText(o), endWords(o.until, request.for_seconds)),
        reason: "the plan of a declaration beyond an agent's bound",
      };
    }
    case "withhold-set":
    case "withhold-pause": {
      if (!personOf(actor, actor.id)) return unknown();
      const level = (request.level ?? DEFAULT_WITHHOLD_LEVEL) as WithholdLevel;
      if (request.act === "withhold-set") {
        if (request.facet === undefined) {
          const item = unlessHeld(db, actor, itemById(db, request.item_id ?? ""), at, policy);
          if (item === undefined || item.owner !== actor.id || item.scope !== actor.id)
            return none(`${actor.id} has no item ${request.item_id ?? ""} in its own person scope`);
        }
      }
      const ends =
        request.until ??
        (request.for_seconds === undefined
          ? undefined
          : (addSeconds(at, request.for_seconds) ?? undefined));
      const spec = {
        level: request.act === "withhold-pause" ? DEFAULT_WITHHOLD_LEVEL : level,
        ...(ends === undefined ? {} : { until: ends }),
      };
      if (!beyondWithholdBound(spec, at))
        return none(
          "within an agent's bound (an end at most 30 days on, not sensitive): no plan is asked",
        );
      const end = endWords(request.until, request.for_seconds);
      return {
        plan:
          request.act === "withhold-pause"
            ? plans.pause(actor.id, end)
            : plans.withhold(
                actor.id,
                request.facet === undefined ? `item ${request.item_id}` : `facet ${request.facet}`,
                level,
                end,
              ),
        reason: "the plan of a withhold beyond an agent's bound",
      };
    }
    case "import":
    case "key":
      return none("the surface words an import's and a key's plan: the plane sees neither");
    case "hold-mark":
    case "hold-unmark":
    case "hold-release":
    case "hold-edit":
    case "hold-decline": {
      // Card TW18: the hold's own words for its subject as it stands.
      const planned = holdPlanOf(deps, actor, { ...request, act: request.act }, at);
      return planned === null ? unknown() : planned;
    }
    case "offboard": {
      // Card GV50, item 4: the offboarding as it stands, to a member of every
      // scope it names (anyone else may not offboard them, and is answered as
      // for nothing it could change).
      const handover = request.handover ?? [];
      const scopes = [id, ...handover.map((h) => h.scope)];
      if (!id.startsWith("person:") || scopes.some((s) => !actor.memberships.includes(s)))
        return unknown();
      return {
        plan: plans.offboard(id, offboardSubject(db, id), handover),
        reason: `the plan of the offboarding of ${id} as it stands`,
      };
    }
  }
  return unknown();
}

const gateBase = (actor: Actor, at: string, scope: string | null) => ({
  ts: at,
  op: "gate" as const,
  item_id: null,
  actor: actor.id,
  scope_from: scope,
  scope_to: scope,
  schema_version: UNLABELLED_VERSION as typeof UNLABELLED_VERSION,
});

/** Whether a plan names an import as `person`'s own: core cannot see the bundle, only the form. */
const importForm = (person: string) => (plan: string) =>
  plan.startsWith("import ") && plan.endsWith(`, by import:${person}`);

/**
 * Plane.importAsPerson (see the module comment): one row of an import as
 * the person's own, written by the import actor. An item that fails its
 * shape is refused with InvalidCallError before the log is touched.
 */
export function importAsPerson(
  deps: PlaneDeps,
  actor: Actor,
  input: unknown,
  at: string,
  delegation: Delegation = {},
): Promise<WriteResult> {
  checkCall(actor, at, "importAsPerson");
  const problem = delegationProblem("Plane.importAsPerson", delegation);
  if (problem !== null) throw new InvalidCallError(problem);
  const parsed = MemoryItemShape.safeParse(input);
  if (!parsed.success)
    throw new InvalidCallError(
      `Plane.importAsPerson: the row fails its shape: ${parsed.error.issues.map((i) => `${i.path.join(".") || "item"}: ${i.message}`).join("; ")}`,
    );
  const claimed = ProvenanceKind.safeParse(parsed.data.provenance.kind);
  const delegated = delegation.delegated === true;
  return plannedWrite(deps, actor, at, () => {
    // Only a person in their own person context imports as themself; an
    // import actor's own call would be recorded as import:import:<person>.
    if (!personOf(actor, actor.id))
      return {
        item_id: parsed.data.id,
        scope_to: null,
        policy_id: IMPORT_PERSON_ID,
        reason: `${actor.id} imports as a person's own only as that person, from their own person context; nothing was written`,
      };
    const held = itemById(deps.db, parsed.data.id);
    const kind = leastTrusted([
      ...(claimed.success ? [claimed.data] : []),
      ...(held ? [held.provenance.kind] : []),
      "import",
      actor.source ?? "model",
    ]);
    if (delegated) {
      const r = planRefusal(actor.id, delegation.plan, null, importForm(actor.id));
      if (r !== null) return { item_id: parsed.data.id, scope_to: null, ...r };
    }
    const item: MemoryItem = {
      ...parsed.data,
      owner: actor.id,
      status: parsed.data.status === "retired" ? "retired" : "candidate",
      grants: [],
    };
    const tail =
      delegated && delegation.plan !== undefined
        ? clause(actor.id, delegation.plan, delegation.asked)
        : "";
    return {
      actor: importActor(actor, kind),
      item,
      ...(tail === ""
        ? {}
        : { recordAs: ((judged, note) => [judged, `${note}${tail}`]) as RecordAs }),
    };
  });
}

/** A key a surface made, as its record names it: its id, actor, source and end. */
export interface KeyMinted {
  id: string;
  /** The actor the key names: the person, or their import actor `import:<person>`. */
  actor: string;
  source: MemoryItem["provenance"]["kind"];
  expires: string;
}

/**
 * What a surface knows of a key by its id, from a key file (card TW62's
 * review, finding 7): its actor, source, end, and the plan it was made on
 * when an agent made it for the person; undefined for an id no key file
 * holds, or holds revoked or expired.
 */
export type KeyLookup = (
  id: string,
) =>
  | { actor: string; source: KeyMinted["source"]; expires: string; minted?: string | undefined }
  | undefined;

/** What a key's record did. */
export interface KeyRecorded {
  decision: "allow" | "deny";
  event: MemoryEvent;
}

/**
 * Plane.recordKey (see the module comment): one gate event naming the key,
 * its actor, source and end, never the key. Only the person acting as user
 * records a key for themself or their import actor; a delegated record names
 * its plan and ends with the clause. A key the surface cannot find in a key
 * file as described (`known`: none, another actor, source or end, or, for a
 * delegated record, not marked as made on this plan) is refused under
 * engram/key/unknown, so no record names a key that does not exist.
 */
export function recordKey(
  deps: PlaneDeps,
  actor: Actor,
  key: KeyMinted,
  at: string,
  delegation: Delegation = {},
  known?: KeyLookup,
): Promise<KeyRecorded> {
  checkCall(actor, at, "recordKey");
  const problem = delegationProblem("Plane.recordKey", delegation);
  if (problem !== null) throw new InvalidCallError(problem);
  if (!ProvenanceKind.safeParse(key.source).success)
    throw new InvalidCallError(`Plane.recordKey: invalid source ${JSON.stringify(key.source)}`);
  if (!Timestamp.safeParse(key.expires).success)
    throw new InvalidCallError(`Plane.recordKey: invalid expires ${JSON.stringify(key.expires)}`);
  if (typeof key.id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(key.id))
    throw new InvalidCallError("Plane.recordKey: a key id is up to 64 letters, digits, - or _");
  const { db, newId } = deps;
  return inWriteQueue(db, () =>
    db.transaction((): KeyRecorded => {
      const deny = (policy_id: string, reason: string, scope: string | null): KeyRecorded => ({
        decision: "deny",
        event: appendEvent(db, {
          ...gateBase(actor, at, scope),
          id: newId(),
          decision: "deny",
          reason,
          policy_id,
        }),
      });
      const own = [actor.id, `import:${actor.id}`];
      if (!personOf(actor, actor.id) || !own.includes(key.actor))
        return deny(
          KEY_OWNER_ID,
          `${actor.id} records only a key of its own or its import actor's, from its own person context`,
          null,
        );
      if (actor.source !== "user")
        return deny(
          KEY_OWNER_ID,
          `${actor.id} acts with source ${actor.source ?? "none"}; only the person acting as user records a key that outranks the agent, or an agent under their delegated authority`,
          actor.id,
        );
      const held = known?.(key.id);
      if (
        held === undefined ||
        held.actor !== key.actor ||
        held.source !== key.source ||
        held.expires !== key.expires ||
        (delegation.delegated === true && held.minted !== delegation.plan)
      )
        return deny(
          KEY_UNKNOWN_ID,
          `no key file holds an active key ${key.id} for ${key.actor} of source ${key.source} until ${key.expires}${delegation.delegated === true ? ", made on this plan" : ""}; nothing was recorded`,
          actor.id,
        );
      if (delegation.delegated === true) {
        const r = planRefusal(
          actor.id,
          delegation.plan,
          plans.key(key.actor, key.source, key.expires),
        );
        if (r !== null) return deny(r.policy_id, r.reason, actor.id);
      }
      if (erasureOpen(db, actor.id)) return deny(ERASING_ID, erasingReason(actor.id), actor.id);
      const tail =
        delegation.delegated === true && delegation.plan !== undefined
          ? clause(actor.id, delegation.plan, delegation.asked)
          : "";
      return {
        decision: "allow",
        event: appendEvent(db, {
          ...gateBase(actor, at, actor.id),
          id: newId(),
          decision: "allow",
          reason: `made a ${key.source} key ${key.id} for ${key.actor}, expiring ${key.expires}: what it writes is recorded at ${key.source}, above an agent's model${tail}`,
          policy_id: KEY_MINTED_ID,
        }),
      };
    }),
  );
}
