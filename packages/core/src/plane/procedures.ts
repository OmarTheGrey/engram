// The procedure queue (card E9.6): what the inspector's Procedures screens
// show, pure over the log and the projection, appending no event, as
// Plane.approvals is. Two functions, called by the server's routes:
//
// - procedureQueue: every procedural item in a scope the actor may read as a
//   member (the read matrix, readableScope, as Plane.approvals lists
//   requests), in the order they were first written, each with what the log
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
//
// Disclosure (card E9.6's decision, the E8.8 finding "approver-blind"): the
// read filter withholds a candidate, so no read shows a procedure before it
// is admitted, and an approver could not see what they admit. Here a
// procedure's text (its SKILL.md, its title and the scan's findings) is
// given to a user-sourced member of its scope only: someone the promotion
// gate would let present its replay (ADR 0046, decision 4, and ADR 0026's
// membership rule). An agent, or anyone acting with another source, gets
// the entry without the text, as the read filter would give it nothing.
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
import type { PlaneDeps, PromoteOptions } from "../plane.ts";
import { readableScope } from "../policy/evaluate.ts";
import { PROMOTE_MEMBERSHIP_ID, type RecordInReason, recordInReason } from "../policy/promotion.ts";
import { Id, type MemoryEvent, type MemoryItem, type ProceduralContent } from "../schema.ts";
import { disclosedItem, type EventView, visibleEvents } from "../visible.ts";
import { approvals, type QueuedRequest } from "./approvals.ts";
import { promotionDecision } from "./promote.ts";
import { accessTime } from "./read.ts";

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

/** A procedural item whose content (its procedure) may be withheld. */
export type ProcedureItem = Omit<Extract<MemoryItem, { class: "procedural" }>, "content"> & {
  content: z.infer<typeof ProceduralContent> | null;
};

/** One procedural item in the queue, as one actor may see it. */
export interface ProcedureEntry {
  /**
   * The item as visibleEvents and disclosedItem give it (grants and lineage
   * narrowed), with its content only when `disclosed`; otherwise null.
   */
  item: ProcedureItem;
  /** Its procedure text is given to this actor: a user-sourced member of its scope. */
  disclosed: boolean;
  /** Its skill name and description (SKILL.md's frontmatter), when disclosed and well formed. */
  name: string | null;
  description: string | null;
  /** The procedure as a harness loads it (toSkillMd), when disclosed and well formed. */
  skill_md: string | null;
  /** The induction its distill ref names: the method, the sessions and each session's task, null when the plane holds no index naming it. */
  induction: { method: string; sessions: { id: string; task: string | null }[] } | null;
  /** Its admission and drift events, in log order. */
  presentations: Presentation[];
  /** The safety scan (card D5) under the policy: its mode, and when disclosed the findings and whether a hold applies. */
  scan: { mode: "off" | "report" | "hold"; findings: ScanFinding[] | null; holds: boolean | null };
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

/** Whether `actor` is given a procedure's text: a user-sourced member of its scope. */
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
  return { policy: deps.policy, at: accessTime(deps.db, at), current: (id) => items.get(id) };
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
 * in the order it was first written. Decides nothing; appends no event.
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
    (i) => i.class === "procedural" && readableScope(policy, actor, i.scope),
  );
  const firstSeq = new Map<string, number>();
  for (const e of events)
    if (e.item_id !== null && !firstSeq.has(e.item_id)) firstSeq.set(e.item_id, e.seq);
  procedures.sort((a, b) => (firstSeq.get(a.id) ?? 0) - (firstSeq.get(b.id) ?? 0));
  const requests = await approvals(deps, actor, at);
  const mode = scanMode(deps);
  const drift = driftSettings(policy);
  return procedures.map((item): ProcedureEntry => {
    const disclosed = procedureDisclosed(deps, actor, item);
    const shownItem = disclosedItem(actor, item, view);
    const ref = parseDistillRef(item.provenance.ref);
    const presentations = shown
      .filter((e) => e.item_id === item.id && (e.op === "promote" || e.op === "gate" || isDrift(e)))
      .map(presentation);
    const findings = disclosed && mode !== "off" ? scanProcedure(item.content) : null;
    return {
      item: {
        ...(shownItem as Extract<MemoryItem, { class: "procedural" }>),
        content: disclosed ? (item.content as z.infer<typeof ProceduralContent>) : null,
      },
      disclosed,
      ...(disclosed ? skillOf(item) : { name: null, description: null, skill_md: null }),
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
        holds:
          findings === null
            ? null
            : mode === "hold" && findings.some((f) => f.severity === "critical"),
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
  const item = itemById(deps.db, itemId);
  const opaque = {
    decision: "deny" as const,
    policy_id: PROMOTE_MEMBERSHIP_ID,
    reason: `item ${itemId} is not one ${actor.id} can access, so it cannot promote it`,
  };
  const decided =
    item === undefined
      ? opaque
      : promotionDecision(deps, actor, item, item.scope, at, { ...options, replay });
  // An item the actor cannot reach is told nothing of, so no event is named either.
  const reached = decided.policy_id !== PROMOTE_MEMBERSHIP_ID || decided.reason !== opaque.reason;
  const judged = reached
    ? visibleEvents(actor, allEvents(deps.db), eventView(deps, at))
        .filter((e) => e.item_id === itemId && e.reason.includes(digest))
        .map((e) => e.id)
    : [];
  return {
    item_id: itemId,
    replay_sha256: digest,
    judged_by: judged,
    rule: { replay_k, replay_n, threshold: replay.threshold },
    record: scored?.record ?? null,
    tasks: scored?.tasks ?? [],
    outcomes: [...replay.outcomes],
    decision: { decision: decided.decision, policy_id: decided.policy_id, reason: decided.reason },
  };
}
