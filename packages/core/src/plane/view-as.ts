// View as (card GV24; ADR 0072 decisions 1, 9 and 12; ADR 0073 decisions 19
// and 21): for a named actor and purpose, which of the items the viewer may
// read that actor's guard would be given, and nothing about any item the
// viewer may not read.
//
// It runs in two steps, both through the read path of read.ts:
//
// 1. The viewer's own read of the question (no purpose: the viewer's own
//    reach and clearance), matched as a guard on this plane is (by the text
//    index when it is built on one; card GV67), so a question a guard would
//    answer is not shown as one it would not. It has no fetch limit, where a
//    guard's takes 1,000: the items the named actor cannot read are set aside
//    after it, and a limit they had filled would leave out what the named
//    actor's guard is given. Recorded as any read is, one read event whose
//    reason ends `; viewing as <actor> (level <level>, member of <scopes>)`
//    (and ` for purpose <p>`), so the log says who looked at whose view and
//    how they described them (read-reason.ts readViewedAs).
// 2. The named actor's guard over the viewer's returned ids alone, as an
//    external retriever's candidates (card GV40's path), in the viewer's rank
//    order, decided under the log's lock and recorded nowhere (read.ts
//    decideUnrecorded, as card GV7's why-not does), then capped at k. Nothing
//    is appended in the named actor's name.
//
// The answer is the intersection (viewAsRows, pure): the named actor's
// admitted ids that the viewer read, each with the viewer's own disclosed
// item, its rank in the viewer's read, the rule that admitted it to the named
// actor, and its effective level and category (policy/clearance.ts). It
// carries no count of anything: not of what the named actor reaches beyond
// the viewer, nor of what the viewer read that the named actor would not be
// given (that is the difference of two lists the viewer can see anyway).
//
// Why candidates and not the named actor's own match (a `decision` entry of
// card GV24): the named actor's own guard ranks over everything it reaches,
// so which of its first k the viewer may read, and how many of the k slots
// went elsewhere, would tell the viewer how many hidden items outrank the
// ones it sees. Over the viewer's own ids the answer depends only on items
// the viewer may read and on the named actor's access to them; an item the
// named actor's own guard would rank below its cap because hidden items
// outrank it is shown here. The candidate path proposes at most
// GUARD_CANDIDATES_MAX ids, so the viewer's first 200 by rank are the ones
// asked about.
//
// Grants: who an item is granted to is its owner's to know (ADR 0047), and a
// row admitted by a grant would tell another viewer that the grant exists. So
// an item the named actor could reach only through a grant is asked about for
// the item's owner alone. For anyone else it is no candidate: it is left out
// by its scope and owner, which the viewer read, before anything is decided,
// so neither a row, nor the slot it would take, nor the time of deciding and
// ranking it says anything (the first build dropped it after ranking, and its
// time told; card GV24's review). Nor is anything the named actor holds
// elsewhere read or counted (ReadHooks.viewedScopes): by the counts of
// statements, rows, bodies and admissions the work is the same whatever it is
// granted (view-as-parity.test.ts). The surfaces state this limit on every
// answer, whether or not a row was left out.
//
// The named actor is the one the viewer describes (id, level, memberships):
// an actor the plane cannot verify. Whatever it describes, the answer stays
// inside the viewer's own read; but a false description gives an answer that
// is false of the person it names, so the answer carries the description
// back (`viewed`), the read records it, and every surface says that the
// server did not check it. The served route refuses a self-asserted viewer
// (packages/server/src/routes.ts).
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import type { PlaneDeps, ReadResult } from "../plane.ts";
import { effectiveCategory, effectiveLevel, purposeProblem } from "../policy/clearance.ts";
import { readableScope } from "../policy/evaluate.ts";
import {
  type Explanation,
  type MemoryEvent,
  type MemoryItem,
  type Policy,
  Scope,
  type ScopeLevel,
  type SensitivityLevel,
} from "../schema.ts";
import { GUARD_CANDIDATES_MAX, GUARD_K_DEFAULT, GUARD_K_MAX } from "./guard.ts";
import { type DecisionView, decideUnrecorded, filteredRead } from "./read.ts";

/** What view as is asked (Plane.viewAs). */
export interface ViewAsQuery {
  /** The actor whose guard is viewed, as the viewer describes it. */
  actor: Actor;
  /** The question that actor's assistant would be asked. */
  question: string;
  /** The guard's purpose: one of the policy's purposes.list (card GV10). */
  purpose?: string;
  /** The guard's cap: 1 to 100, default 10. */
  k?: number;
  /** The time: the viewer's read event's ts and the time access is judged at. */
  at: string;
}

/** One item the named actor's guard would be given, which the viewer read. */
export interface ViewAsRow {
  /** The item as the viewer's read disclosed it to the viewer. */
  item: MemoryItem;
  /** Its rank in the viewer's read. */
  rank: number;
  /** The viewer's own explanation of it. */
  explanation: Explanation | null;
  /** The read rule that admitted it to the named actor. */
  admitted_by: string;
  /** Its effective sensitivity level and category under the policy (card GV10). */
  level: SensitivityLevel;
  category: string;
}

/** What view as answers. */
export interface ViewAsResult {
  /** The actor viewed, as the viewer described it, its memberships distinct and in order: nothing checked it. */
  viewed: { id: string; level: ScopeLevel; memberships: string[] };
  /** The guard's purpose, or null when it declared none. */
  purpose: string | null;
  rows: ViewAsRow[];
  /** The viewer's read event as the viewer is shown it. */
  event: MemoryEvent;
  /** Its id. */
  decision_id: string;
  /** The read rule the viewer's read was decided under. */
  policy_id: string;
}

/** What the named actor's decision says, for viewAsRows: the ids it would return, in order, and each one's admitting rule. */
export interface NamedDecision {
  shown: readonly string[];
  admittedBy: ReadonlyMap<string, string>;
}

/**
 * The intersection (pure): each id the named actor's decision would return
 * that the viewer's read returned, in the named actor's order, with the
 * viewer's disclosed item and explanation. An id the viewer did not read is
 * dropped without a trace.
 */
export function viewAsRows(
  policy: Policy,
  viewer: Pick<ReadResult, "items" | "explanations">,
  named: NamedDecision,
): ViewAsRow[] {
  const items = new Map(viewer.items.map((i, n) => [i.id, { item: i, n }]));
  const explained = new Map(viewer.explanations.map((e) => [e.item_id, e]));
  return named.shown.flatMap((id) => {
    const seen = items.get(id);
    const rule = named.admittedBy.get(id);
    if (seen === undefined || rule === undefined) return [];
    const explanation = explained.get(id) ?? null;
    return [
      {
        item: seen.item,
        rank: explanation?.rank ?? seen.n + 1,
        explanation,
        admitted_by: rule,
        level: effectiveLevel(policy, seen.item),
        category: effectiveCategory(policy, seen.item),
      },
    ];
  });
}

/**
 * Plane.viewAs (see the module comment). A malformed viewer, named actor,
 * time, question or cap, or a purpose the policy does not list, is refused
 * with InvalidCallError before the log is touched.
 */
export async function viewAs(
  deps: PlaneDeps,
  viewer: Actor,
  query: ViewAsQuery,
): Promise<ViewAsResult> {
  checkCall(viewer, query?.at, "viewAs");
  const named = query.actor;
  checkCall(named, query.at, "viewAs");
  const stray = named.memberships.find((s) => !Scope.safeParse(s).success);
  if (stray !== undefined)
    throw new InvalidCallError(
      `Plane.viewAs: ${JSON.stringify(stray)} is not a scope: name the viewed actor's scopes as person:<id>, role:<id>, team:<id> or org`,
    );
  const viewed = {
    id: named.id,
    level: named.level,
    memberships: [...new Set(named.memberships)].sort(),
  };
  const { question } = query;
  if (typeof question !== "string" || question.trim() === "")
    throw new InvalidCallError("Plane.viewAs: the question must be text with at least one word");
  const k = query.k ?? GUARD_K_DEFAULT;
  if (typeof k !== "number" || !Number.isInteger(k) || k < 1 || k > GUARD_K_MAX)
    throw new InvalidCallError(
      `Plane.viewAs: k must be an integer from 1 to ${GUARD_K_MAX}, not ${JSON.stringify(query.k)}`,
    );
  const wrong = purposeProblem(deps.policy, query.purpose);
  if (wrong !== null) throw new InvalidCallError(`Plane.viewAs: invalid purpose: ${wrong}`);
  // 1. The viewer's own read, recorded, naming the actor viewed.
  const read = await filteredRead(deps, viewer, { text: question, at: query.at }, undefined, {
    viewing: {
      actor: viewed.id,
      level: viewed.level,
      memberships: viewed.memberships,
      ...(query.purpose === undefined ? {} : { purpose: query.purpose }),
    },
  });
  // 2. The named actor's guard over the viewer's returned ids, recorded nowhere.
  // Another owner's item in a scope the named actor may not read could reach
  // it only by a grant, so it is not asked about, whether or not a grant
  // exists (see the module comment).
  const asked = read.items
    .filter((i) => i.owner === viewer.id || readableScope(deps.policy, named, i.scope))
    .slice(0, GUARD_CANDIDATES_MAX);
  const candidates = asked.map((i) => i.id);
  let view: DecisionView | undefined;
  if (candidates.length > 0)
    await decideUnrecorded(
      deps,
      named,
      {
        text: question,
        at: query.at,
        ...(query.purpose === undefined ? {} : { purpose: query.purpose }),
      },
      {
        cap: k,
        candidates,
        viewedScopes: [...new Set(asked.map((i) => i.scope))].sort(),
        observe: (v) => {
          view = v;
        },
      },
    );
  const admittedBy = new Map<string, string>();
  // An item whose scope or owner changed since the viewer's read could now be
  // another owner's, reached by a grant: its row is never shown.
  for (const c of view?.candidates ?? [])
    if (c.decision.admitted && (c.decision.check !== "grant" || c.item.owner === viewer.id))
      admittedBy.set(c.item.id, c.decision.policy_id);
  const shown = (view?.shown ?? []).filter((id) => admittedBy.has(id));
  return {
    viewed,
    purpose: query.purpose ?? null,
    rows: viewAsRows(deps.policy, read, { shown, admittedBy }),
    event: read.event,
    decision_id: read.event.id,
    policy_id: read.event.policy_id,
  };
}
