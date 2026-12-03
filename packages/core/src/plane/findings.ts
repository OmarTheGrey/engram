// Lint findings and their resolution (card E8.7, ADR XXXX): which findings
// are still open, and the three ways a member resolves one, each a governed
// write. Nothing is stored: a finding is the `lint` event Plane.lint appended
// (card L1: its id is the event's id, its lint id and severity head the
// reason, its message and evidence follow, and its policy id is
// `<policy>/lint/<lint_id>`), and its state is a projection over the log, as
// the approval queue is (ADR 0053), never a flag a caller sets.
//
// The projection (`findingsOf`), over events in seq order:
// - an allowed `lint` event naming an item opens a finding on it;
// - a later allowed `lint` event of the same lint on the same item restates
//   it: the earlier is closed as `restated`, and the later is the open one, so
//   a lint run twice lists its finding once;
// - a later allowed `write`, `update`, `promote`, `retire` or `evict` naming
//   the item answers every finding open on it, whatever the action: a
//   finding is about the version the lint read, and any allowed change makes
//   a new version (or retires the item), which the next lint judges afresh. A
//   deny, an ask, a `gate` event or a read answers nothing.
//
// What a viewer is shown (`openFindings`): the open findings whose lint
// event visibleEvents gives the viewer, so it sees a finding only where it
// sees the lint event (a member of the linted scope whose level the read
// matrix lets read it). Whether a finding is still open is judged over the
// whole log: a move out of the scope is a write whose event names only the
// scope it moves to, which a member of the old scope does not see, yet its
// finding is closed for that member too. That tells the member only that the
// item changed or left, which its own read already shows (the item is gone
// from the scope, or changed in it); no field of the answering event is
// shown. The item a finding names is shown, disclosed as every answer
// discloses one (disclosedItem), only when the read filter would return it
// to the viewer now; otherwise the finding carries its id alone.
//
// Resolving (`resolveFinding`): the actor names an open finding it may see
// and one action; core builds the item's next version (same id, version plus
// one, no store_ref) from the projection and writes it through Plane.write,
// so the write gate decides it and the log records it with its reason and
// policy id. Retire lands the version with status `retired` (the write path's
// retire; the read filter returns only active items); edit scope moves it
// to another scope (the gate lets only its owner, a member of both, do so);
// add provenance sets its provenance ref, and its session entry id or model
// when given, the hash then the strict content hash of the item the ref names
// when the actor may read it. As on every write the plane sets the
// provenance's kind and actor from the actor's source (ADR 0004, decision D4).
// An id that names no open finding the actor may see is refused with
// UnknownFindingError, one message for every such id.
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { strictContentHash } from "../content-hash.ts";
import type { Db } from "../db/db.ts";
import { allEvents, currentItems } from "../events.ts";
import { refItemId } from "../lint/det.ts";
import { lintHead } from "../log/redact.ts";
import type { Plane, WriteResult } from "../plane.ts";
import { evaluateRead } from "../policy/evaluate.ts";
import { Id, type MemoryEvent, type MemoryItem, type Policy, Scope } from "../schema.ts";
import { disclosedItem, disclosedWrite, type EventView, visibleEvents } from "../visible.ts";
import { accessTime } from "./read.ts";

/** The ops whose allowed event on a finding's item answers it: each makes a new version or retires the item. */
export const FINDING_ANSWER_OPS: readonly MemoryEvent["op"][] = [
  "write",
  "update",
  "promote",
  "retire",
  "evict",
];

/** What closed a finding: the event that answered or restated it. */
export interface FindingCloser {
  event_id: string;
  seq: number;
  ts: string;
  op: MemoryEvent["op"];
  actor: string;
  policy_id: string;
}

/** One finding as the projection holds it. */
export interface ProjectedFinding {
  /** The lint event's id, which Plane.lint gives the finding. */
  id: string;
  seq: number;
  ts: string;
  lint_id: string;
  /** Null only for a reason without the head Plane.lint writes. */
  severity: "info" | "warn" | "error" | null;
  message: string;
  /** The evidence as the reason records it, entries joined by `; `; empty when it has none. */
  evidence: string;
  item_id: string;
  /** The linted scope. */
  scope: string | null;
  /** Who ran the lint. */
  linter: string;
  policy_id: string;
  /** Open; answered by a later change to its item; or restated by a later finding of its lint on its item. */
  state: "open" | "answered" | "restated";
  /** The event that answered or restated it; null while it is open. */
  closed_by: FindingCloser | null;
}

/** An open finding as a viewer is shown it, with its item when the read filter returns it. */
export interface OpenFinding extends Omit<ProjectedFinding, "state" | "closed_by"> {
  /** The item as the viewer is shown it now; null when the read filter would not return it. */
  item: MemoryItem | null;
}

/** One way to resolve a finding (card E8.7); each is one governed write. */
export const FindingAction = z
  .discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("retire") }),
    z.strictObject({
      kind: z.literal("edit-scope"),
      scope: Scope.meta({ description: "The scope the item's next version moves to." }),
    }),
    z.strictObject({
      kind: z.literal("add-provenance"),
      ref: z
        .string()
        .trim()
        .min(1)
        .meta({ description: "Where the content came from: an item id, a document, a URL." }),
      session_entry_id: z.string().min(1).optional(),
      model: z.string().min(1).optional(),
    }),
  ])
  .meta({
    description:
      "A resolve action (card E8.7): retire the item, move it to another scope, or set its provenance ref; each is the item's next version written through the write gate.",
  });
export type FindingAction = z.infer<typeof FindingAction>;

/** What resolving a finding did: the write the gate decided, as the actor is shown it. */
export interface FindingResolution extends WriteResult {
  finding_id: string;
  action: FindingAction["kind"];
}

/**
 * Resolving names an id that is no open finding the actor may see: unknown,
 * answered, restated or out of its sight, all alike. A surface reports it as
 * not found.
 */
export class UnknownFindingError extends Error {
  readonly findingId: string;
  constructor(findingId: string) {
    super(`resolve: ${findingId} names no open finding`);
    this.name = "UnknownFindingError";
    this.findingId = findingId;
  }
}

/** The lint id a finding's policy id names (`<policy>/lint/<lint_id>`), or null. */
function lintIdOf(policyId: string): string | null {
  const at = policyId.lastIndexOf("/lint/");
  return at < 0 ? null : policyId.slice(at + "/lint/".length) || null;
}

const EVIDENCE = "; evidence: ";

/** A finding's fields from its lint event's reason, which Plane.lint writes as `<lint_id> (<severity>): <message>; evidence: <evidence>`. */
function fromReason(reason: string): Pick<ProjectedFinding, "severity" | "message" | "evidence"> {
  const head = lintHead(reason);
  if (head === null) return { severity: null, message: reason, evidence: "" };
  const severity = /\((info|warn|error)\): $/.exec(head)?.[1] as ProjectedFinding["severity"];
  const rest = reason.slice(head.length);
  // The message is core's own text; the evidence may quote a ref, so the first marker splits.
  const split = rest.indexOf(EVIDENCE);
  return split < 0
    ? { severity, message: rest, evidence: "" }
    : { severity, message: rest.slice(0, split), evidence: rest.slice(split + EVIDENCE.length) };
}

const closer = (e: MemoryEvent): FindingCloser => ({
  event_id: e.id,
  seq: e.seq,
  ts: e.ts,
  op: e.op,
  actor: e.actor,
  policy_id: e.policy_id,
});

/** Every finding the events record, in the order they were found, each with its state (see the module comment). */
export function findingsOf(events: readonly MemoryEvent[]): ProjectedFinding[] {
  const findings: ProjectedFinding[] = [];
  const openOn = new Map<string, ProjectedFinding[]>();
  const ordered = [...events].sort((a, b) => a.seq - b.seq);
  for (const e of ordered) {
    if (e.item_id === null || e.decision !== "allow") continue;
    const open = openOn.get(e.item_id) ?? [];
    if (e.op === "lint") {
      const lintId = lintIdOf(e.policy_id);
      if (lintId === null) continue;
      const finding: ProjectedFinding = {
        id: e.id,
        seq: e.seq,
        ts: e.ts,
        lint_id: lintId,
        ...fromReason(e.reason),
        item_id: e.item_id,
        scope: e.scope_to,
        linter: e.actor,
        policy_id: e.policy_id,
        state: "open",
        closed_by: null,
      };
      const kept: ProjectedFinding[] = [];
      for (const f of open)
        if (f.lint_id === lintId) Object.assign(f, { state: "restated", closed_by: closer(e) });
        else kept.push(f);
      kept.push(finding);
      openOn.set(e.item_id, kept);
      findings.push(finding);
    } else if (FINDING_ANSWER_OPS.includes(e.op) && open.length > 0) {
      for (const f of open) Object.assign(f, { state: "answered", closed_by: closer(e) });
      openOn.delete(e.item_id);
    }
  }
  return findings;
}

/**
 * The open findings `viewer` is shown, in the order they were found: those
 * whose lint event it may see (visibleEvents), open over the whole log, each
 * with its item when the read filter returns it at `view.at`.
 */
export function openFindings(
  viewer: Actor,
  events: readonly MemoryEvent[],
  view: EventView,
): OpenFinding[] {
  const seen = new Set(visibleEvents(viewer, events, view).map((e) => e.id));
  return findingsOf(events).flatMap((f): OpenFinding[] => {
    if (f.state !== "open" || !seen.has(f.id)) return [];
    const { state: _s, closed_by: _c, ...rest } = f;
    const item = view.current(f.item_id);
    const readable =
      item !== undefined && evaluateRead(view.policy, viewer, item, view.at).admitted;
    return [{ ...rest, item: readable ? disclosedItem(viewer, item, view) : null }];
  });
}

/** The view a call at `at` judges by: the policy, the log's access time and the projection now. */
function viewAt(db: Db, policy: Policy, at: string): EventView {
  const items = new Map(currentItems(db).map((i) => [i.id, i]));
  return { policy, at: accessTime(db, at), current: (id) => items.get(id) };
}

/** The open findings `actor` may see at `at` (what POST /findings answers). Appends nothing. */
export function listFindings(
  deps: { db: Db; policy: Policy },
  actor: Actor,
  at: string,
): OpenFinding[] {
  checkCall(actor, at, "findings");
  return openFindings(actor, allEvents(deps.db), viewAt(deps.db, deps.policy, at));
}

/** The item's next version an action makes, from the projected item (see the module comment). */
function nextVersion(
  actor: Actor,
  item: MemoryItem,
  action: FindingAction,
  view: EventView,
): MemoryItem {
  const base = { ...item, version: item.version + 1, store_ref: null };
  if (action.kind === "retire") return { ...base, status: "retired" } as MemoryItem;
  if (action.kind === "edit-scope") {
    if (action.scope === item.scope)
      throw new InvalidCallError(
        `resolve: the item is already in ${action.scope}; name the scope it moves to`,
      );
    return { ...base, scope: action.scope } as MemoryItem;
  }
  const named = refItemId(action.ref);
  const source = named === null ? undefined : view.current(named);
  const readable =
    source !== undefined && evaluateRead(view.policy, actor, source, view.at).admitted;
  const provenance = {
    ...item.provenance,
    ref: action.ref,
    ...(readable ? { hash: strictContentHash(source.content) } : {}),
    ...(action.session_entry_id === undefined ? {} : { session_entry_id: action.session_entry_id }),
    ...(action.model === undefined ? {} : { model: action.model }),
  };
  return { ...base, provenance } as MemoryItem;
}

/**
 * Resolves the open finding `findingId` with `action` as `actor` at `at`: the
 * item's next version written through Plane.write, so the gate decides and
 * one event records it; answered as the actor is shown a write. An invalid
 * actor, time, id or action is refused with InvalidCallError, and an id that
 * names no open finding the actor may see with UnknownFindingError, before
 * the log is touched.
 */
export async function resolveFinding(
  on: { plane: Pick<Plane, "write">; db: Db; policy: Policy },
  actor: Actor,
  findingId: string,
  action: FindingAction,
  at: string,
): Promise<FindingResolution> {
  checkCall(actor, at, "resolveFinding");
  if (!Id.safeParse(findingId).success)
    throw new InvalidCallError(
      `resolve: invalid finding id ${JSON.stringify(findingId)}; expected a lint event's id`,
    );
  const parsed = FindingAction.safeParse(action);
  if (!parsed.success)
    throw new InvalidCallError(
      `resolve: invalid action: ${parsed.error.issues.map((i) => `${i.path.join(".") || "action"}: ${i.message}`).join("; ")}`,
    );
  const { db, policy, plane } = on;
  const view = viewAt(db, policy, at);
  const finding = openFindings(actor, allEvents(db), view).find((f) => f.id === findingId);
  const item = finding && view.current(finding.item_id);
  if (finding === undefined || item === undefined) throw new UnknownFindingError(findingId);
  const written = await plane.write(actor, nextVersion(actor, item, parsed.data, view), at);
  return {
    finding_id: findingId,
    action: parsed.data.kind,
    ...disclosedWrite(actor, written, viewAt(db, policy, at)),
  };
}
