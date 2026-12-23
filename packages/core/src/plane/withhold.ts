// Withhold and pause on the plane (card TW11, ADR 0069). A person keeps an
// item or a facet of their person scope from every reader but themself until
// a date, or pauses their twin so that no one but them reads any of it until
// they resume, and lists what is held back. The pure rules are
// policy/withhold.ts's (evaluateSet, evaluateLift, withheldFrom); this file
// checks the call, keeps the side table and records each change.
//
// The table. `withholds` (migration 10, plane/withhold-table.ts) holds one
// row per withhold or pause: what it holds back, its level, its end, who set
// it, when, and the seq of the setting event. A release or a resume deletes
// the row; the person's offboarding deletes every row naming them
// (side-tables.ts, swept in the transaction that appends the deletion
// report).
//
// The events. Each set, release, pause and resume, allowed or refused, is
// one `gate` event that names no item and no scope (AGENTS.md rule 3),
// appended with the row's change in one transaction in one slot of the
// write queue. Naming no scope, it is shown only to its maker (visible.ts):
// the person, and the person's agent under their id. A member of the
// person's scope or a grantee is never told that something is held back,
// which is the point of holding it back (ADR 0063, decision 8).
//
// The read side. The read filter (read.ts) and every other caller of the
// read filter that answers another actor (`withholdLookup`, below) apply
// the rows in force after evaluateRead admits: a covered item is out of the
// reader's reach. read.ts reads the rows only once its mark of the log has
// seen an allowed set or pause (withholdMarked), so a log that never held
// one runs no statement it did not run before.
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import type { Db } from "../db/db.ts";
import { appendEvent } from "../events.ts";
import { itemById } from "../items.ts";
import type { PlaneDeps } from "../plane.ts";
import {
  type Asked,
  clause,
  type Delegation,
  delegationProblem,
  endWords,
  plans,
} from "../policy/person-acts.ts";
import {
  beyondWithholdBound,
  DEFAULT_WITHHOLD_LEVEL,
  evaluateLift,
  evaluateSet,
  heldText,
  inForce,
  specProblems,
  WITHHOLD_LEVELS,
  type WithholdLevel,
  type WithholdRow,
  type WithholdSpec,
} from "../policy/withhold.ts";
import { Id, type MemoryEvent, Timestamp, UNLABELLED_VERSION } from "../schema.ts";
import { addSeconds, compareTimestamps } from "../time.ts";
import { Facet } from "../twin/facets.ts";
import { type EventAttestation, eventAttestations } from "./attestations.ts";
import { ERASING_ID, erasingReason, erasureOpen } from "./commit.ts";
import { inWriteQueue } from "./queue.ts";
import { deleteWithhold, insertWithhold, withholdRowById, withholdRows } from "./withhold-table.ts";

/** What a set, a release, a pause or a resume did. */
export interface WithholdChange {
  decision: "allow" | "deny";
  /** On allow, the row set, or the row lifted; null on a deny. */
  withhold: WithholdRow | null;
  /** The change's one `gate` event. */
  event: MemoryEvent;
}

/** What a withhold asks for: exactly one of an item and a facet, a level, an end. */
export interface WithholdRequest {
  item_id?: string;
  facet?: string;
  /** WeClone's level (policy/withhold.ts); `private` when absent. */
  level?: WithholdLevel;
  /** The end, exclusive; absent: until released. */
  until?: string;
}

/** How a surface asks beyond the request's fields (as card TW40's declarations do). */
export interface WithholdOptions {
  /**
   * For this many seconds from the plane's own time: the end is computed
   * here, never from the caller's clock. The request then names no until.
   */
  forSeconds?: number;
  /**
   * The surface made the call for an agent under delegated authority (a
   * delegate key, or the MCP server's authority actor): the row must end
   * within AGENT_WITHHOLD_DAYS, is never sensitive, and is marked as the
   * agent's; beyond that bound it names its plan (card TW62).
   */
  delegated?: boolean;
  /** An agent's withhold or pause beyond its bound names its plan (card TW62). */
  plan?: string;
  /** The client asked the person and the person accepted (card TW62). */
  asked?: Asked;
}

/** What a pause asks for: an end, or none (until resumed). */
export interface PauseOptions extends WithholdOptions {
  until?: string;
}

/** A row as a list shows it. */
export type ListedWithhold = WithholdRow & {
  /** Its end has not passed at the list's time. */
  in_force: boolean;
  /** Whose act its setting was, as the viewer is shown it (card TW4); null when it carries none. */
  attestation: EventAttestation | null;
};

/** What a person holds back (Plane.withholds). */
export interface WithholdList {
  /** False for an actor not in its own person context; then nothing is listed. */
  answered: boolean;
  reason: string;
  /** The person whose scope it is: the actor's own. */
  person: string;
  /** A pause is in force. */
  paused: boolean;
  /** Every row, in the order set. */
  withholds: ListedWithhold[];
}

/** The longest withhold or pause a length takes, in seconds: ten years. */
const LONGEST_FOR = 10 * 365 * 86_400;

/** The end a set or a pause takes: `until`, or a length from the plane's time; checked to lie after `at`. */
function endOf(
  method: string,
  until: string | undefined,
  forSeconds: number | undefined,
  at: string,
): string | undefined {
  let end = until;
  if (forSeconds !== undefined) {
    if (!Number.isSafeInteger(forSeconds) || forSeconds < 60 || forSeconds > LONGEST_FOR)
      throw new InvalidCallError(
        `Plane.${method}: a length must be a whole number of seconds from 60 to ${LONGEST_FOR}`,
      );
    if (until !== undefined)
      throw new InvalidCallError(
        `Plane.${method}: a length makes the end from now; give it or until, not both`,
      );
    end = addSeconds(at, forSeconds) ?? undefined;
  }
  if (end !== undefined) {
    if (!Timestamp.safeParse(end).success)
      throw new InvalidCallError(
        `Plane.${method}: invalid until ${JSON.stringify(end)}; expected a UTC ISO 8601 timestamp with a Z`,
      );
    if (compareTimestamps(end, at) <= 0)
      throw new InvalidCallError(
        `Plane.${method}: the end ${end} is not after now (${at}), so it would hold nothing back`,
      );
  }
  return end;
}

/** The request, checked: one target, a known facet or an item id, a level that fits its end. */
function checkRequest(input: unknown, at: string, forSeconds: number | undefined): WithholdSpec {
  const fail = (why: string): never => {
    throw new InvalidCallError(`Plane.withhold: ${why}`);
  };
  if (input === null || typeof input !== "object" || Array.isArray(input))
    fail("expected an object naming an item_id or a facet");
  const r = input as Record<string, unknown>;
  for (const k of Object.keys(r))
    if (!["item_id", "facet", "level", "until"].includes(k)) fail(`unknown field ${k}`);
  if ((r.item_id === undefined) === (r.facet === undefined))
    fail("name exactly one of item_id and facet");
  if (r.item_id !== undefined && !Id.safeParse(r.item_id).success)
    fail(`invalid item id ${JSON.stringify(r.item_id)}; expected a UUIDv7`);
  if (r.facet !== undefined && !Facet.safeParse(r.facet).success)
    fail(`facet ${JSON.stringify(r.facet)} is not one of ${Facet.options.join(", ")}`);
  if (r.level !== undefined && !WITHHOLD_LEVELS.includes(r.level as WithholdLevel))
    fail(`level ${JSON.stringify(r.level)} is not one of ${WITHHOLD_LEVELS.join(", ")}`);
  if (r.until !== undefined && typeof r.until !== "string") fail("until must be a timestamp");
  const until = endOf("withhold", r.until as string | undefined, forSeconds, at);
  const spec: WithholdSpec = {
    target: r.item_id !== undefined ? "item" : "facet",
    ...(r.item_id !== undefined ? { item_id: String(r.item_id) } : {}),
    ...(r.facet !== undefined ? { facet: String(r.facet) } : {}),
    level: (r.level as WithholdLevel | undefined) ?? DEFAULT_WITHHOLD_LEVEL,
    ...(until === undefined ? {} : { until }),
  };
  const problems = specProblems(spec);
  if (problems.length > 0) fail(problems.join("; "));
  return spec;
}

const gateEvent = (actor: Actor, at: string) => ({
  ts: at,
  op: "gate" as const,
  item_id: null,
  actor: actor.id,
  scope_from: null,
  scope_to: null,
  schema_version: UNLABELLED_VERSION as typeof UNLABELLED_VERSION,
});

/** Sets `spec` for the actor's own scope, in the write queue: the decision, its event and on allow its row. */
async function set(
  deps: PlaneDeps,
  actor: Actor,
  spec: WithholdSpec,
  at: string,
  delegated: boolean,
  delegation: Delegation & { beyond?: string },
): Promise<WithholdChange> {
  const problem = delegationProblem(`Plane.${spec.target === "pause" ? "pause" : "withhold"}`, {
    ...delegation,
    delegated,
  });
  if (problem !== null) throw new InvalidCallError(problem);
  // Card TW62: an agent's withhold or pause beyond its bound is a person act, on a plan.
  const beyond = delegated && beyondWithholdBound(spec, at);
  const { db, newId } = deps;
  return inWriteQueue(db, () =>
    db.transaction((): WithholdChange => {
      const item = spec.item_id === undefined ? undefined : itemById(db, spec.item_id);
      const existing = withholdRows(db, actor.id);
      const d = evaluateSet(actor, spec, item, existing, {
        delegated,
        at,
        ...(delegation.plan === undefined ? {} : { plan: delegation.plan }),
        ...(delegation.beyond === undefined ? {} : { beyond: delegation.beyond }),
      });
      const refuse = (policy_id: string, reason: string): WithholdChange => ({
        decision: "deny",
        withhold: null,
        event: appendEvent(db, {
          ...gateEvent(actor, at),
          id: newId(),
          decision: "deny",
          reason,
          policy_id,
        }),
      });
      if (d.decision === "deny") return refuse(d.policy_id, d.reason ?? d.policy_id);
      // While an offboarding erases the scope nothing in it changes (as card TW40's acts).
      if (erasureOpen(db, actor.id)) return refuse(ERASING_ID, erasingReason(actor.id));
      const rowId = newId();
      const reason = `${
        spec.target === "pause"
          ? `paused ${actor.id}'s twin as ${rowId}: every item of ${actor.id} is kept from every reader but ${actor.id}, ${spec.until === undefined ? "until resumed" : `until ${spec.until}`}`
          : `withheld ${heldText(spec)} of ${actor.id} as ${rowId}: kept from every reader but ${actor.id}, whatever grant names them`
      }${beyond && delegation.plan !== undefined ? clause(actor.id, delegation.plan, delegation.asked) : ""}`;
      const event = appendEvent(db, {
        ...gateEvent(actor, at),
        id: newId(),
        decision: "allow",
        reason,
        policy_id: d.policy_id,
      });
      const row: WithholdRow = {
        id: rowId,
        person: actor.id,
        ...spec,
        set_by: actor.id,
        set_at: at,
        set_seq: event.seq,
        agent: delegated,
      };
      insertWithhold(db, row);
      return { decision: "allow", withhold: row, event };
    }),
  );
}

/**
 * Plane.withhold: the person, acting as user, keeps an item or a facet of
 * their own person scope from every reader but themself. One event either
 * way; on allow, the row.
 */
export async function withhold(
  deps: PlaneDeps,
  actor: Actor,
  request: WithholdRequest,
  at: string,
  options: WithholdOptions = {},
): Promise<WithholdChange> {
  checkCall(actor, at, "withhold");
  const spec = checkRequest(request, at, options.forSeconds);
  const what = spec.target === "item" ? `item ${spec.item_id}` : `facet ${spec.facet}`;
  return set(deps, actor, spec, at, options.delegated === true, {
    ...delegationFields(options),
    beyond: plans.withhold(
      actor.id,
      what,
      spec.level,
      endWords(request.until as string | undefined, options.forSeconds),
    ),
  });
}

/** The plan and the client's answer an option bag carries (card TW62). */
const delegationFields = (o: Delegation): Delegation => ({
  ...(o.plan === undefined ? {} : { plan: o.plan }),
  ...(o.asked === undefined ? {} : { asked: o.asked }),
});

/** Plane.pause: the person, acting as user, keeps every item of their person scope from every reader but themself. */
export async function pause(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  options: PauseOptions = {},
): Promise<WithholdChange> {
  checkCall(actor, at, "pause");
  const until = endOf("pause", options.until, options.forSeconds, at);
  const spec: WithholdSpec = {
    target: "pause",
    level: DEFAULT_WITHHOLD_LEVEL,
    ...(until === undefined ? {} : { until }),
  };
  return set(deps, actor, spec, at, options.delegated === true, {
    ...delegationFields(options),
    beyond: plans.pause(actor.id, endWords(options.until, options.forSeconds)),
  });
}

/** Lifts `row` (a release or a resume), in the write queue. */
async function lift(
  deps: PlaneDeps,
  actor: Actor,
  kind: "release" | "resume",
  asked: string,
  find: (db: Db) => WithholdRow | undefined,
  at: string,
  delegation: Delegation,
): Promise<WithholdChange> {
  const problem = delegationProblem(`Plane.${kind}`, delegation);
  if (problem !== null) throw new InvalidCallError(problem);
  const { db, newId } = deps;
  return inWriteQueue(db, () =>
    db.transaction((): WithholdChange => {
      const row = find(db);
      const d = evaluateLift(actor, kind, asked, row, {
        ...delegation,
        planSeqs: deps.planSeqs !== false,
      });
      const refuse = (policy_id: string, reason: string): WithholdChange => ({
        decision: "deny",
        withhold: null,
        event: appendEvent(db, {
          ...gateEvent(actor, at),
          id: newId(),
          decision: "deny",
          reason,
          policy_id,
        }),
      });
      if (d.decision === "deny" || row === undefined)
        return refuse(d.policy_id, d.reason ?? d.policy_id);
      // While an offboarding erases the scope nothing in it changes; its
      // report deletes the row anyway (side-tables.ts).
      if (erasureOpen(db, row.person)) return refuse(ERASING_ID, erasingReason(row.person));
      const what = row.target === "pause" ? "pause" : `withhold of ${heldText(row)}`;
      const event = appendEvent(db, {
        ...gateEvent(actor, at),
        id: newId(),
        decision: "allow",
        reason:
          (kind === "resume"
            ? `resumed ${row.person}'s twin: lifted pause ${row.id}, set by ${row.set_by} at ${row.set_at}; its items are read as before it was set`
            : `released ${what} ${row.id} of ${row.person}, set by ${row.agent ? "an agent under its delegated authority" : row.set_by} at ${row.set_at}; its items are read as before it was set`) +
          (delegation.delegated === true && delegation.plan !== undefined
            ? clause(row.person, delegation.plan, delegation.asked)
            : ""),
        policy_id: d.policy_id,
      });
      deleteWithhold(db, row.id);
      return { decision: "allow", withhold: row, event };
    }),
  );
}

/**
 * Plane.release: the person, acting as user, lifts a withhold (or a pause)
 * of their own, or an agent under their delegated authority does on a plan
 * (card TW62). One event either way; on allow, the row is deleted.
 */
export async function release(
  deps: PlaneDeps,
  actor: Actor,
  withholdId: string,
  at: string,
  delegation: Delegation = {},
): Promise<WithholdChange> {
  checkCall(actor, at, "release");
  if (!Id.safeParse(withholdId).success)
    throw new InvalidCallError(`Plane.release: ${JSON.stringify(withholdId)} is not a withhold id`);
  return lift(
    deps,
    actor,
    "release",
    withholdId,
    (db) => withholdRowById(db, withholdId),
    at,
    delegation,
  );
}

/**
 * Plane.resume: the person, acting as user, lifts their pause, or an agent
 * under their delegated authority does on a plan (card TW62). One event
 * either way.
 */
export async function resume(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  delegation: Delegation = {},
): Promise<WithholdChange> {
  checkCall(actor, at, "resume");
  return lift(
    deps,
    actor,
    "resume",
    "pause",
    (db) => withholdRows(db, actor.id).find((r) => r.target === "pause"),
    at,
    delegation,
  );
}

/**
 * Plane.withholds: what the actor holds back in its own person scope, each
 * row with whether it is in force at `at`, and whether its twin is paused.
 * Only the person (and the person's agent, under the same id, from the same
 * person context) is answered; anyone else gets nothing. Decides nothing
 * and appends no event.
 */
export function listWithholds(deps: PlaneDeps, actor: Actor, at: string): WithholdList {
  checkCall(actor, at, "withholds");
  const person = actor.id;
  if (actor.level !== "person" || !actor.memberships.includes(person))
    return {
      answered: false,
      reason: `${actor.id} keeps back only from its own person context, so nothing is listed`,
      person,
      paused: false,
      withholds: [],
    };
  const rows = withholdRows(deps.db, person);
  const shown = new Map(
    rows.length === 0
      ? []
      : eventAttestations(deps, actor, at, { seqs: rows.map((r) => r.set_seq) }).map((a) => [
          a.seq,
          a,
        ]),
  );
  const listed: ListedWithhold[] = rows.map((r) => ({
    ...r,
    in_force: inForce(r, at),
    attestation: shown.get(r.set_seq) ?? null,
  }));
  const paused = listed.some((r) => r.target === "pause" && r.in_force);
  const live = listed.filter((r) => r.in_force).length;
  return {
    answered: true,
    reason: `${person} holds ${rows.length} withhold${rows.length === 1 ? "" : "s"}, ${live} in force at ${at}; ${paused ? "its twin is paused" : "its twin is not paused"}`,
    person,
    paused,
    withholds: listed,
  };
}
