// The procedure queue (card E9.6): what the inspector's Procedures screens
// show, pure over the log and the projection, appending no event, as
// Plane.approvals is, and the admission they make. Three functions, called by
// the server's routes:
//
// - procedureQueue: for a user-sourced actor, every procedural item in a
//   scope it may read as a member (the read matrix, readableScope, as
//   Plane.approvals lists requests), in the order they were first written, each with what the log
//   records of it: its presentations (the promote and gate events on it, and
//   the drift events of card D4), each with the counts and replay sha256 its
//   reason states (recordInReason); its induction (the sessions of its
//   distill ref, and their tasks through the plane's session index); the
//   safety scan's verdict under the policy (card D5); the drift settings and
//   its last drift event (card D4); and its latest approval request (card
//   E2.19), from Plane.approvals. The events are those visibleEvents gives
//   the actor, disclosed as it discloses them.
// - checkProcedure: what a presented replay says of one item now: the counts
//   the plane derives from it (scoreReplay), its sha256 and the visible
//   events whose reasons name it, and the promotion gate's decision for the
//   actor (promotionDecision), with nothing stored and no event, as
//   Plane.checkWrite is for a write.
// - admitProcedure: Plane.promote with a presented replay, in place only:
//   into the item's own scope (card E9.6's review, E9.6-1). A widening is
//   not an admission, and no surface carries a replay for one.
//
// Disclosure (card E9.6's decision, the E8.8 finding "approver-blind"): the
// read filter withholds a candidate, so no read shows a procedure before it
// is admitted, and an approver could not see what they admit. The queue
// gives a procedure, its text and its metadata (provenance, distill ref,
// sessions and tasks, confidence, validity), to a user-sourced member of its
// scope only: someone the promotion gate would let present its replay (ADR
// 0046, decision 4, and ADR 0026's membership rule). An agent, or anyone
// acting with another source, gets an empty queue: the timeline withholds a
// candidate's item from it (visible.ts, R3-4), and so does this (E9.6-2).
// The scan's findings are given with the rest; each admission event's reason
// already carries them to every member of the scope (scanNote, card D5).
//
// The log keeps no replay (ADR 0046, Consequences): the counts and sha256 a
// reason records are all the queue can show of a past presentation. The
// per-task outcomes come only from a replay a caller presents to
// checkProcedure, which the plane cannot verify; it checks the replay's form,
// its binding to the item and its split, and counts k of n itself.
import type { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { type DriftSettings, driftSettings } from "../distill/drift.ts";
import { parseDistillRef } from "../distill/induce.ts";
import { parseSkillMd, toSkillMd } from "../distill/skill.ts";
import {
  type ReplayEvidence,
  type ReplayOutcome,
  type ReplayRecord,
  replayDigest,
  replayProblem,
  scoreReplay,
  splitProblem,
  type TaskScore,
} from "../distill/validate.ts";
import { allEvents, currentItems } from "../events.ts";
import { itemById } from "../items.ts";
import { type ScanFinding, scanProcedure } from "../lint/procedural.ts";
import type { GateResult, Plane, PlaneDeps, PromoteOptions } from "../plane.ts";
import { readableScope } from "../policy/evaluate.ts";
import {
  canReach,
  PROMOTE_MEMBERSHIP_ID,
  type RecordInReason,
  recordInReason,
  validationMeets,
} from "../policy/promotion.ts";
import { Id, type MemoryEvent, type MemoryItem, type ProceduralContent } from "../schema.ts";
import { disclosedItem, type EventView, visibleEvents } from "../visible.ts";
import { approvals, type QueuedRequest } from "./approvals.ts";
import { promotionDecision } from "./promote.ts";
import { accessTime } from "./read.ts";
import { unlessHeld, withholdLookup } from "./withheld.ts";

export type { ScanFinding };

/** One event the log records about a procedure's admission or drift, as the actor is shown it. */
export interface Presentation {
  event_id: string;
  ts: string;
  actor: string;
  op: MemoryEvent["op"];
  decision: MemoryEvent["decision"];
  policy_id: string;
  reason: string;
  /** `admission` for a promote or gate event, `drift` for card D4's re-validation events. */
  kind: "admission" | "drift";
  /** The counts and replay sha256 its reason states, or null when it states none. */
  record: RecordInReason | null;
}

/** A procedural item. */
export type ProcedureItem = Omit<Extract<MemoryItem, { class: "procedural" }>, "content"> & {
  content: z.infer<typeof ProceduralContent>;
};

/** One procedural item in the queue, as one actor may see it. */
export interface ProcedureEntry {
  /** The item as disclosedItem gives it (grants and lineage narrowed). */
  item: ProcedureItem;
  /** Its skill name and description (SKILL.md's frontmatter), when its content is well formed. */
  name: string | null;
  description: string | null;
  /** The procedure as a harness loads it (toSkillMd), when its content is well formed. */
  skill_md: string | null;
  /** The induction its distill ref names: the method, the sessions and each session's task, null when the plane holds no index naming it. */
  induction: { method: string; sessions: { id: string; task: string | null }[] } | null;
  /** Its admission and drift events, in log order. */
  presentations: Presentation[];
  /** The safety scan (card D5) under the policy: its mode, its findings (null when off) and whether a hold applies. */
  scan: { mode: "off" | "report" | "hold"; findings: ScanFinding[] | null; holds: boolean };
  /** Drift (card D4): the policy's settings (null when off) and the last drift event on the item. */
  drift: { settings: DriftSettings | null; last: Presentation | null };
  /** The latest approval request on it, of any version, as Plane.approvals gives it. */
  request: QueuedRequest | null;
  /**
   * The actor does not own it: presenting its replay, it presents as a
   * reviewer (ADR 0026), so the approval route for its scope applies (ADR
   * 0053); the owner presents it as the person who ran the replay.
   */
  review: boolean;
}

/** The policy's safety scan mode, off when absent. */
const scanMode = (deps: PlaneDeps) => deps.policy.procedures?.safety_scan ?? "off";

/** Whether `actor` is given a procedure in the queue: a user-sourced member who may read its scope. */
export const procedureDisclosed = (deps: PlaneDeps, actor: Actor, item: MemoryItem) =>
  actor.source === "user" && readableScope(deps.policy, actor, item.scope);

/** A drift event (card D4): a re-validation's retire, a restore, or a refusal under engram/drift. */
const isDrift = (e: MemoryEvent) =>
  /\/drift\/[a-z-]+$/.test(e.policy_id) && (e.op === "retire" || e.op === "promote");

function presentation(e: MemoryEvent): Presentation {
  return {
    event_id: e.id,
    ts: e.ts,
    actor: e.actor,
    op: e.op,
    decision: e.decision,
    policy_id: e.policy_id,
    reason: e.reason,
    kind: isDrift(e) ? "drift" : "admission",
    record: recordInReason(e.reason),
  };
}

/** The view visibleEvents and disclosedItem judge at, as the events route builds it. */
function eventView(deps: PlaneDeps, at: string): EventView {
  const items = new Map(currentItems(deps.db).map((i) => [i.id, i]));
  const when = accessTime(deps.db, at);
  const withheld = withholdLookup(deps.db, when, deps.policy);
  return {
    policy: deps.policy,
    at: when,
    current: (id) => items.get(id),
    ...(withheld === undefined ? {} : { withheld }),
  };
}

/** The skill's name, description and SKILL.md, or nulls when its content is not well formed. */
function skillOf(item: MemoryItem) {
  try {
    const skill_md = toSkillMd(item);
    const parsed = parseSkillMd(skill_md);
    return { name: parsed.name, description: parsed.description, skill_md };
  } catch {
    return { name: null, description: null, skill_md: null };
  }
}

/**
 * The procedure queue at `at` as `actor` may see it (see the header): every
 * procedural item, of any status, in a scope the actor may read as a member,
 * in the order it was first written, for a user-sourced actor; empty for any
 * other. Decides nothing; appends no event.
 */
export async function procedureQueue(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
): Promise<ProcedureEntry[]> {
  checkCall(actor, at, "procedures");
  const { policy } = deps;
  const view = eventView(deps, at);
  const events = allEvents(deps.db);
  const shown = visibleEvents(actor, events, view);
  const procedures = currentItems(deps.db).filter(
    (i) => i.class === "procedural" && procedureDisclosed(deps, actor, i),
  );
  const firstSeq = new Map<string, number>();
  for (const e of events)
    if (e.item_id !== null && !firstSeq.has(e.item_id)) firstSeq.set(e.item_id, e.seq);
  procedures.sort((a, b) => (firstSeq.get(a.id) ?? 0) - (firstSeq.get(b.id) ?? 0));
  const requests = await approvals(deps, actor, at);
  const mode = scanMode(deps);
  const drift = driftSettings(policy);
  return procedures.map((item): ProcedureEntry => {
    const shownItem = disclosedItem(actor, item, view);
    const ref = parseDistillRef(item.provenance.ref);
    const presentations = shown
      .filter((e) => e.item_id === item.id && (e.op === "promote" || e.op === "gate" || isDrift(e)))
      .map(presentation);
    const findings = mode !== "off" ? scanProcedure(item.content) : null;
    return {
      item: shownItem as ProcedureItem,
      ...skillOf(item),
      induction:
        ref === null
          ? null
          : {
              method: ref.method,
              sessions: ref.sessions.map((s) => ({
                id: s,
                task: deps.distillTasks?.get(s) ?? null,
              })),
            },
      presentations,
      scan: {
        mode,
        findings,
        holds: mode === "hold" && (findings ?? []).some((f) => f.severity === "critical"),
      },
      drift: {
        settings: drift,
        last: presentations.findLast((p) => p.kind === "drift") ?? null,
      },
      request: requests.findLast((r) => r.item_id === item.id) ?? null,
      review: actor.id !== item.owner,
    };
  });
}

/** What a presented replay says of one item now (checkProcedure). */
export interface ProcedureCheck {
  item_id: string;
  /** The replay's sha256 (replayDigest), as a promotion's reason would name it. */
  replay_sha256: string;
  /** The visible events whose reasons name this replay's sha256: the presentations that judged it. */
  judged_by: string[];
  /** The policy's rule, replay_k of replay_n, and the registered threshold. */
  rule: { replay_k: number; replay_n: number; threshold: number };
  /** The record the plane counts from the outcomes; null when the replay runs an induction task. */
  record: ReplayRecord | null;
  /** Each held-out task's means and verdict, in the replay's order; empty with a null record. */
  tasks: TaskScore[];
  /** The outcomes as presented: the caller's evidence, which the plane cannot verify. */
  outcomes: ReplayOutcome[];
  /** The promotion gate's decision now, for the actor, with this replay; nothing stored. */
  decision: { decision: "allow" | "deny" | "ask"; policy_id: string; reason: string };
  /**
   * Whether an admission on this replay would be made now, beside the counts
   * (card TW42's review fix pass): `admitted` is the gate's allow; `held_for`
   * names the rule that refuses an admission the record alone meets (a
   * person-content hold under procedures.person_content, a safety-scan hold,
   * a membership refusal), null otherwise; `line` says both in one sentence.
   */
  admission: { admitted: boolean; held_for: string | null; line: string };
}

/** The admission summary of a check: the record's counts and the gate's verdict together. */
export function admissionOf(
  rule: { replay_k: number; replay_n: number },
  record: ReplayRecord | null,
  decision: ProcedureCheck["decision"],
  meets: boolean,
): ProcedureCheck["admission"] {
  const counts =
    record === null
      ? "the replay runs a task the procedure was induced from, so it counts no held-out task"
      : `${record.k} of ${record.n} held-out tasks pass (admission needs ${rule.replay_k} of ${rule.replay_n})`;
  const under = `under ${decision.policy_id}: ${decision.reason}`;
  if (decision.decision === "allow")
    return { admitted: true, held_for: null, line: `${counts}; the gate admits it ${under}` };
  if (decision.decision === "ask")
    return {
      admitted: false,
      held_for: null,
      line: `${counts}; the gate opens an approval request ${under}`,
    };
  return {
    admitted: false,
    held_for: meets ? decision.policy_id : null,
    line: `${counts}${meets ? ", but" : ";"} the gate refuses admission ${under}`,
  };
}

/**
 * The check of a presented replay against one item (see the header). A
 * malformed replay is refused with InvalidCallError, as Plane.promote
 * refuses it; an item the actor cannot access answers as an unknown id does,
 * with the refusal promote gives either.
 */
export function checkProcedure(
  deps: PlaneDeps,
  actor: Actor,
  itemId: string,
  replay: ReplayEvidence,
  at: string,
  options: Pick<PromoteOptions, "review" | "release"> = {},
): ProcedureCheck {
  checkCall(actor, at, "checkProcedure");
  if (!Id.safeParse(itemId).success)
    throw new InvalidCallError(
      `Plane.checkProcedure: invalid item id ${JSON.stringify(itemId)}; expected a UUIDv7`,
    );
  const problem = replayProblem(replay);
  if (problem) throw new InvalidCallError(`Plane.checkProcedure: ${problem}`);
  const { replay_k, replay_n } = deps.policy.promotion.procedural;
  const digest = replayDigest(replay);
  const scored = splitProblem(replay) === null ? scoreReplay(replay) : null;
  // An item a withhold keeps from the actor answers as an unknown id, as the
  // admission does (card TW11); card GV31's property found the check naming
  // a withheld item's scope.
  const item = unlessHeld(deps.db, actor, itemById(deps.db, itemId), at, deps.policy);
  const opaque = {
    decision: "deny" as const,
    policy_id: PROMOTE_MEMBERSHIP_ID,
    reason: `item ${itemId} is not one ${actor.id} can access, so it cannot promote it`,
  };
  const decided =
    item === undefined
      ? opaque
      : promotionDecision(deps, actor, item, item.scope, at, { ...options, replay });
  // No guard on reach is needed: visibleEvents shows the actor only the
  // events of scopes it reads as a member (and its own), so an item it
  // cannot reach names none here (card E9.6's review, E9.6-9).
  const judged = visibleEvents(actor, allEvents(deps.db), eventView(deps, at))
    .filter((e) => e.item_id === itemId && e.reason.includes(digest))
    .map((e) => e.id);
  return {
    item_id: itemId,
    replay_sha256: digest,
    judged_by: judged,
    rule: { replay_k, replay_n, threshold: replay.threshold },
    record: scored?.record ?? null,
    tasks: scored?.tasks ?? [],
    outcomes: [...replay.outcomes],
    decision: { decision: decided.decision, policy_id: decided.policy_id, reason: decided.reason },
    admission: admissionOf(
      { replay_k, replay_n },
      scored?.record ?? null,
      decided,
      scored !== null && validationMeets(deps.policy, scored.record),
    ),
  };
}

/**
 * The admission of a procedural candidate with a presented replay
 * (POST /procedures/admit): Plane.promote into `to`, which must be the
 * item's own scope (card E9.6's review, E9.6-1). For an item the actor can
 * reach, any other `to` is refused with InvalidCallError before the log is
 * touched; an unknown id, or one the actor cannot reach, goes to the plane,
 * which refuses it as it refuses any promotion of it, so a widening and an
 * admission of a hidden item answer alike.
 */
export async function admitProcedure(
  deps: PlaneDeps,
  plane: Pick<Plane, "promote">,
  actor: Actor,
  itemId: string,
  to: string,
  at: string,
  options: Pick<PromoteOptions, "replay" | "review" | "reviewedVersion" | "release">,
): Promise<GateResult> {
  checkCall(actor, at, "admitProcedure");
  if (options.replay === undefined)
    throw new InvalidCallError("Plane.admitProcedure: an admission presents a replay");
  const item = Id.safeParse(itemId).success
    ? unlessHeld(deps.db, actor, itemById(deps.db, itemId), at, deps.policy)
    : undefined;
  if (item !== undefined && canReach(deps.policy, actor, item, at) && to !== item.scope)
    throw new InvalidCallError(
      `Plane.admitProcedure: a procedure is admitted in place, into its own scope ${item.scope}, not ${to}; a widening is not an admission`,
    );
  return plane.promote(actor, itemId, to, at, options);
}
