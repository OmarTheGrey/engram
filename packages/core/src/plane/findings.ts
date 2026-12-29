// Lint findings and their resolution (card E8.7, ADR 0055): which findings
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
//   a lint run twice lists its finding once; a contradiction finding is about
//   a pair (its evidence's `contradicts <id>`, card E9.3), so only a later
//   finding on the same pair restates it;
// - a later run record (`engram/lint/run`, plane/lint.ts) over the finding's
//   scope that names its lint clears it: the record precedes the run's own
//   findings, so a finding the run still reports opens again as the run's,
//   and one it no longer reports (its cause gone through another item or a
//   policy change) stays closed;
// - a later allowed `write`, `update`, `promote`, `retire` or `evict` naming
//   the item answers every finding open on it, and every contradiction
//   finding naming it as the other side of its pair (card E9.3, ADR 0055's
//   amendment of 2026-12-03), whatever the action: a
//   finding is about the version the lint read, and any allowed change makes
//   a new version (or retires the item), which the next lint judges afresh. A
//   deny, an ask, a `gate` event or a read answers nothing.
//
// What a viewer is shown (`openFindings`): the open findings whose lint
// event visibleEvents gives the viewer (a member of the linted scope whose
// level the read matrix lets read it), each with its message and evidence
// from the lint event as visibleEvents shows it. Whether a finding is still
// open is judged over the whole log: a move out of the scope is a write whose
// event names only the scope it moves to, which a member of the old scope
// does not see, yet its finding is closed for that member too. What that
// tells the member is that one item it already knows by id changed or left
// its scope; for an item it may read, its own read shows as much, and for one
// the read filter withholds (past its ttl or validity) it is that fact alone.
// No field of the answering event is shown. The item a finding names is
// shown, disclosed as every answer discloses one, only when the item rule of
// visibleEvents (itemVisibleTo) admits it; otherwise its id alone.
//
// Resolving (`resolveFinding`): the actor names an open finding it may see
// and one action. Inside its write-queue slot (plannedWrite, plane/write.ts)
// core reads the projection again: if the finding is no longer open, or its
// item's head is no longer the version the lint read, the resolve is one deny
// event under `engram/finding/stale` and the finding stays as it is;
// otherwise core builds the item's next version (same id, version plus one;
// the write path records the store's own ref) and the write gate decides it. Retire lands the version with
// status `retired`, judged at the resolver's own source; edit scope moves it
// to another scope and add provenance sets its ref (and its session entry id
// or model when given, the hash then the strict content hash of the item the
// ref names when the read filter admits it for the actor), both judged at the
// less trusted of the item's kind and the resolver's source, so a model
// item's move out of a person scope meets source isolation (ADR 0026). No
// action changes the content, so each records the item's provenance actor and
// the less trusted of its kind and the kind the gate judged (as a close keeps
// the provenance, card E2.15, and ADR 0049, decision 4, never raises it). The
// answer shows the item and the event's item only when the item rule of
// visibleEvents admits them for the actor: core, not the actor, supplied the
// content. An id that names no open finding the actor may see is refused
// with UnknownFindingError, one message for every such id.
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { strictContentHash } from "../content-hash.ts";
import { parseEvent } from "../crypto/sealed.ts";
import type { Db, Row } from "../db/db.ts";
import { currentItems } from "../events.ts";
import { consistently, itemById, readableScopes } from "../items.ts";
import { refItemId } from "../lint/det.ts";
import { lintHead } from "../log/redact.ts";
import type { PlaneDeps, WriteResult } from "../plane.ts";
import { evaluateRead } from "../policy/evaluate.ts";
import { leastTrusted } from "../policy/promotion.ts";
import { Id, type MemoryEvent, type MemoryItem, type Policy, Scope } from "../schema.ts";
import {
  disclosedEvent,
  disclosedItem,
  type EventView,
  itemVisibleTo,
  visibleEvents,
} from "../visible.ts";
import { LINT_RUN_ID, lintRunIds } from "./lint.ts";
import { asking, notHidden, reachedView } from "./reached.ts";
import { accessTime } from "./read.ts";
import { withholdLookup } from "./withheld.ts";
import { plannedWrite } from "./write.ts";

/** The rule of a resolve refused in its slot: the finding closed, or its item changed, since it was listed. */
export const FINDING_STALE_ID = "engram/finding/stale";

/** The ops whose allowed event on a finding's item answers it: each makes a new version or retires the item. */
export const FINDING_ANSWER_OPS: readonly MemoryEvent["op"][] = [
  "write",
  "update",
  "promote",
  "retire",
  "evict",
];

/**
 * The lints whose finding is about a pair of items: the flagged item and the
 * earlier one its evidence names first, `contradicts <id>` (lint/model.ts,
 * lint/nli.ts). Card E9.3 lists them as conflicts.
 */
export const CONFLICT_LINT_IDS: readonly string[] = ["contradiction", "contradiction-nli"];

const CONTRADICTS = /^contradicts ([^;\s]+)/;

/** The other side of a conflict finding, from its evidence as shown; null for any other lint or evidence. */
export function conflictOther(lintId: string, evidence: string): string | null {
  if (!CONFLICT_LINT_IDS.includes(lintId)) return null;
  return CONTRADICTS.exec(evidence)?.[1] ?? null;
}

/** What closed a finding: the event that answered, restated or cleared it. */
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
  /**
   * Open; answered by a later change to its item; restated by a later finding
   * of its lint on its item; or cleared by a later run of its lint over its
   * scope that did not report it again.
   */
  state: "open" | "answered" | "restated" | "cleared";
  /** The event that closed it; null while it is open. */
  closed_by: FindingCloser | null;
  /** The item's version the lint read: the last allowed version before the lint event, or null. */
  version: number | null;
  /** A conflict finding's other side (CONFLICT_LINT_IDS, card E9.3); absent for any other finding. */
  other_item_id?: string;
}

/** An open finding as a viewer is shown it, with its item when the read filter returns it. */
export interface OpenFinding
  extends Omit<ProjectedFinding, "state" | "closed_by" | "version" | "other_item_id"> {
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
 * answered, restated, cleared or out of its sight, all alike. A surface
 * reports it as not found.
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
  /** The open findings, by every item that answers them: their own, and a conflict's other side. */
  const openOn = new Map<string, Set<ProjectedFinding>>();
  const index = (f: ProjectedFinding) => {
    for (const on of [f.item_id, f.other_item_id])
      if (on !== undefined) openOn.set(on, (openOn.get(on) ?? new Set()).add(f));
  };
  /** Each item's last allowed version, as the events so far carry it. */
  const versions = new Map<string, number>();
  const close = (f: ProjectedFinding, state: ProjectedFinding["state"], e: MemoryEvent) => {
    Object.assign(f, { state, closed_by: closer(e) });
    for (const on of [f.item_id, f.other_item_id]) if (on !== undefined) openOn.get(on)?.delete(f);
  };
  const ordered = [...events].sort((a, b) => a.seq - b.seq);
  for (const e of ordered) {
    if (e.decision !== "allow") continue;
    if (e.item_id === null) {
      const ran = e.op === "lint" && e.policy_id === LINT_RUN_ID ? lintRunIds(e.reason) : null;
      if (ran === null) continue;
      for (const open of openOn.values())
        for (const f of [...open])
          if (f.scope === e.scope_to && ran.includes(f.lint_id)) close(f, "cleared", e);
      continue;
    }
    if (e.item) versions.set(e.item_id, e.item.version);
    const open = [...(openOn.get(e.item_id) ?? [])];
    if (e.op === "lint") {
      const lintId = lintIdOf(e.policy_id);
      if (lintId === null) continue;
      const fields = fromReason(e.reason);
      const other = conflictOther(lintId, fields.evidence);
      const finding: ProjectedFinding = {
        id: e.id,
        seq: e.seq,
        ts: e.ts,
        lint_id: lintId,
        ...fields,
        item_id: e.item_id,
        scope: e.scope_to,
        linter: e.actor,
        policy_id: e.policy_id,
        state: "open",
        closed_by: null,
        version: versions.get(e.item_id) ?? null,
        ...(other === null ? {} : { other_item_id: other }),
      };
      // The same lint on the same item, and for a conflict the same pair.
      for (const f of open)
        if (
          f.item_id === e.item_id &&
          f.lint_id === lintId &&
          f.other_item_id === finding.other_item_id
        )
          close(f, "restated", e);
      index(finding);
      findings.push(finding);
    } else if (FINDING_ANSWER_OPS.includes(e.op)) {
      for (const f of open) close(f, "answered", e);
    }
  }
  return findings;
}

/**
 * The open findings `viewer` is shown, in the order they were found: those
 * whose lint event it may see (visibleEvents), open over the whole log, each
 * with the message and evidence of the lint event as it is shown, and with
 * its item when the item rule of visibleEvents admits it at `view.at`.
 */
export function openFindings(
  viewer: Actor,
  events: readonly MemoryEvent[],
  view: EventView,
): OpenFinding[] {
  const shown = visibleEvents(viewer, events, view);
  return shownFindings(
    viewer,
    findingsOf(events).filter((f) => f.state === "open"),
    shown,
    view,
  );
}

/** `open` as `viewer` is shown them: those whose lint event is among `events`, the events as it is shown them. */
function shownFindings(
  viewer: Actor,
  open: readonly ProjectedFinding[],
  events: readonly MemoryEvent[],
  view: EventView,
): OpenFinding[] {
  const shown = new Map(events.map((e) => [e.id, e]));
  return open.flatMap((f): OpenFinding[] => {
    const lint = shown.get(f.id);
    if (lint === undefined) return [];
    const { state: _s, closed_by: _c, version: _v, other_item_id: _o, ...rest } = f;
    const item = view.current(f.item_id);
    const visible = item !== undefined && itemVisibleTo(viewer, item, view);
    return [
      {
        ...rest,
        ...fromReason(lint.reason),
        item: visible ? disclosedItem(viewer, item, view) : null,
      },
    ];
  });
}

const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ");

/**
 * The open findings `actor` may see at `at`, and the view they were judged by
 * (card GV59d4): openFindings' answer over the whole log, from the lint events
 * of the scopes the actor reads. That is all it takes. A lint event names the
 * linted scope alone, so the actor sees none of another scope; a run record
 * clears findings of its own scope; a later finding of the same lint on the
 * same item in another scope follows the write that moved the item there,
 * which answered the finding already. What is left to ask is whether a later
 * event answered each finding still open, one seek of its item's events and,
 * for a conflict, of the other side's.
 *
 * A finding on an item its actor may not be told of is left in the database
 * (plane/reached.ts notHidden), but for one the actor's own lint made, which
 * the timeline shows it (visible.ts droppedFor).
 */
export function openFindingsNow(
  db: Db,
  policy: Policy,
  actor: Actor,
  at: string,
): { findings: OpenFinding[]; view: EventView } {
  const view = reachedView(db, policy, actor, at);
  const scopes = readableScopes(policy, actor);
  if (scopes.length === 0) return { findings: [], view };
  const item =
    db.dialect === "postgres"
      ? "LEFT JOIN LATERAL (SELECT * FROM items WHERE id = e.item_id OFFSET 0) i ON true"
      : "LEFT JOIN items i ON i.id = e.item_id";
  const linted = `events e ${item} WHERE e.scope_to IN (${marks(scopes.length)}) AND e.op = 'lint' AND e.decision = 'allow'`;
  const which = notHidden(asking({ db, policy, actor, at: view.at }), {
    sql: `SELECT DISTINCT i.owner AS person FROM ${linted} AND i.scope = i.owner`,
    params: scopes,
  });
  // Whose a hidden item's finding is, is judged on the event itself: to SQL two
  // ids that differ by a lone surrogate alone are one.
  const lints = db
    .prepare(
      `WITH ${which.held.with.sql} SELECT e.body, CASE WHEN i.id IS NULL OR (1 = 1${which.sql}) THEN 0 ELSE 1 END AS hidden FROM ${linted} AND (i.id IS NULL OR e.actor = ? OR (1 = 1${which.sql})) ORDER BY e.seq`,
    )
    .all(...which.held.with.params, ...which.params, ...scopes, actor.id, ...which.params)
    .flatMap((r) => {
      const lint = parseEvent(db, r.body);
      return Number(r.hidden) === 1 && lint.actor !== actor.id ? [] : [lint];
    });
  const standing = findingsOf(lints).filter((f) => f.state === "open");
  const answered = answeredSince(
    db,
    standing.flatMap((f) =>
      [f.item_id, f.other_item_id].flatMap((id) => (id === undefined ? [] : [{ id, seq: f.seq }])),
    ),
  );
  const open = standing.filter(
    (f) =>
      !answered.has(`${f.item_id} ${f.seq}`) &&
      (f.other_item_id === undefined || !answered.has(`${f.other_item_id} ${f.seq}`)),
  );
  view.prime(
    open.flatMap((f) => [f.item_id, ...(f.other_item_id === undefined ? [] : [f.other_item_id])]),
  );
  const ids = new Set(open.map((f) => f.id));
  const events = visibleEvents(
    actor,
    lints.filter((e) => ids.has(e.id)),
    view,
  );
  return { findings: shownFindings(actor, open, events, view), view };
}

const opened = (db: Db, rows: readonly Row[]) => rows.map((r) => parseEvent(db, r.body));

/**
 * Which of the items `asked` about an allowed change named after the seq given
 * with it, as `<id> <seq>`: one statement, one seek of the item's events each,
 * and a row for those answered alone.
 */
function answeredSince(db: Db, asked: readonly { id: string; seq: number }[]): ReadonlySet<string> {
  const pairs = asked.map((a) => [a.id, a.seq]);
  const ops = FINDING_ANSWER_OPS.map((op) => `'${op}'`).join(", ");
  const sql =
    db.dialect === "postgres"
      ? `SELECT t.value ->> 0 AS id, t.value ->> 1 AS seq FROM jsonb_array_elements(CAST(? AS text)::jsonb) AS t(value)
          CROSS JOIN LATERAL (SELECT 1 FROM events WHERE item_id = (t.value ->> 0) COLLATE "C" AND seq > (t.value ->> 1)::bigint AND decision = 'allow' AND op IN (${ops}) ORDER BY seq LIMIT 1) e`
      : `SELECT json_extract(t.value, '$[0]') AS id, json_extract(t.value, '$[1]') AS seq FROM json_each(?) t
          WHERE EXISTS (SELECT 1 FROM events e WHERE e.item_id = json_extract(t.value, '$[0]') AND e.seq > json_extract(t.value, '$[1]') AND e.decision = 'allow' AND e.op IN (${ops}))`;
  return new Set(
    db
      .prepare(sql)
      .all(JSON.stringify(pairs))
      .map((r) => `${String(r.id)} ${String(r.seq)}`),
  );
}

/**
 * The finding `findingId` as the whole log leaves it, its lint event and all
 * (card GV59d4): folded from the lint events of its scope and every event of
 * its item and, for a conflict, of the other side, which are all that can
 * close it or say which version it was found on. Undefined for an id that is
 * no finding. For a resolve's own slot, which names the finding's state.
 */
export function findingNow(
  db: Db,
  findingId: string,
): { finding: ProjectedFinding; event: MemoryEvent } | undefined {
  const row = db
    .prepare("SELECT seq, item_id, scope_to, body FROM events WHERE id = ? AND op = 'lint'")
    .get(findingId);
  if (row === undefined) return undefined;
  const event = parseEvent(db, row.body);
  const [found] = findingsOf([event]);
  if (found === undefined) return undefined;
  const bySeq = new Map<number, MemoryEvent>();
  const read = (sql: string, ...params: (string | number)[]) => {
    for (const e of opened(db, db.prepare(sql).all(...params))) bySeq.set(e.seq, e);
  };
  if (event.scope_to !== null)
    read(
      "SELECT body FROM events WHERE scope_to = ? AND op = 'lint' AND seq >= ? ORDER BY seq",
      event.scope_to,
      event.seq,
    );
  for (const id of [found.item_id, found.other_item_id])
    if (id !== undefined) read("SELECT body FROM events WHERE item_id = ? ORDER BY seq", id);
  const finding = findingsOf([...bySeq.values()]).find((f) => f.id === findingId);
  return finding && { finding, event };
}

/** The view a call at `at` judges by: the policy, the log's access time and the projection now. */
export function viewAt(db: Db, policy: Policy, at: string): EventView {
  const items = new Map(currentItems(db).map((i) => [i.id, i]));
  const when = accessTime(db, at);
  const withheld = withholdLookup(db, when, policy);
  return {
    policy,
    at: when,
    current: (id) => items.get(id),
    ...(withheld === undefined ? {} : { withheld }),
  };
}

/** The open findings `actor` may see at `at` (what POST /findings answers). Appends nothing. */
export function listFindings(
  deps: { db: Db; policy: Policy },
  actor: Actor,
  at: string,
): OpenFinding[] {
  checkCall(actor, at, "findings");
  return consistently(deps.db, () => openFindingsNow(deps.db, deps.policy, actor, at).findings);
}

/** The ids of an answer's own items: what shownAnswer shows, read as they stand. */
export const answerIds = (written: WriteResult): string[] => [
  ...(written.item === null ? [] : [written.item.id]),
  ...[written.event, ...written.retention].flatMap((e) => e.item_id ?? []),
];

/**
 * The item's next version an action makes, and the actor the gate judges it
 * as (see the module comment).
 */
function nextVersion(
  actor: Actor,
  item: MemoryItem,
  action: FindingAction,
  view: EventView,
): { next: MemoryItem; judgeAs: Actor } {
  // The store_ref is left as the item has it: the write path never trusts a
  // caller's ref and records the adapter's (plane/write.ts).
  const base = { ...item, version: item.version + 1 };
  // Move and provenance are judged at the less trusted of the item's kind and
  // the resolver's source; retire at the resolver's own.
  const lowered: Actor =
    actor.source === undefined
      ? actor
      : { ...actor, source: leastTrusted([item.provenance.kind, actor.source]) };
  if (action.kind === "retire")
    return { next: { ...base, status: "retired" } as MemoryItem, judgeAs: actor };
  if (action.kind === "edit-scope") {
    if (action.scope === item.scope)
      throw new InvalidCallError(
        `resolve: the item is already in ${action.scope}; name the scope it moves to`,
      );
    return { next: { ...base, scope: action.scope } as MemoryItem, judgeAs: lowered };
  }
  const named = refItemId(action.ref);
  const source = named === null ? undefined : view.current(named);
  const readable =
    source !== undefined &&
    evaluateRead(view.policy, actor, source, view.at).admitted &&
    view.withheld?.(actor, source) !== true;
  const provenance = {
    ...item.provenance,
    ref: action.ref,
    ...(readable ? { hash: strictContentHash(source.content) } : {}),
    ...(action.session_entry_id === undefined ? {} : { session_entry_id: action.session_entry_id }),
    ...(action.model === undefined ? {} : { model: action.model }),
  };
  return { next: { ...base, provenance } as MemoryItem, judgeAs: lowered };
}

/**
 * How a resolve's version is recorded once the gate allows it: the
 * provenance the next version carries (the item's, or its new ref), at the
 * less trusted of the item's kind and the kind the gate judged, with the
 * item's provenance actor: a resolve changes no content.
 */
export function keptProvenance(item: MemoryItem, next: MemoryItem) {
  return (judged: MemoryItem): [MemoryItem, string] => {
    const kind = leastTrusted([item.provenance.kind, judged.provenance.kind]);
    const provenance = { ...next.provenance, kind, actor: item.provenance.actor };
    return [
      { ...judged, provenance } as MemoryItem,
      `provenance kept as item ${item.id} holds it (actor ${item.provenance.actor}) at kind ${kind}, the less trusted of the item's ${item.provenance.kind} and the ${judged.provenance.kind} the gate judged: resolving a finding changes no content (card E8.7)`,
    ];
  };
}

/** A write's answer as `actor` is shown it: its item and its events' items only where the item rule admits them. */
export function shownAnswer(actor: Actor, written: WriteResult, view: EventView): WriteResult {
  const event = (e: MemoryEvent): MemoryEvent => {
    if (!e.item || itemVisibleTo(actor, e.item, view)) return disclosedEvent(actor, e, view);
    const { item: _withheld, ...rest } = e;
    return disclosedEvent(actor, rest as MemoryEvent, view);
  };
  const { item } = written;
  return {
    item:
      item !== null && itemVisibleTo(actor, item, view) ? disclosedItem(actor, item, view) : null,
    event: event(written.event),
    retention: written.retention.map(event),
  };
}

/**
 * Resolves the open finding `findingId` with `action` as `actor` at `at`: in
 * its write-queue slot, the item's next version written through the write
 * gate, or one deny event under FINDING_STALE_ID when the finding closed or
 * its item changed since; answered as the actor is shown it. An invalid
 * actor, time, id or action is refused with InvalidCallError, and an id that
 * names no open finding the actor may see with UnknownFindingError, before
 * the log is touched.
 */
export async function resolveFinding(
  deps: PlaneDeps,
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
  const { db, policy } = deps;
  const listed = consistently(db, () => openFindingsNow(db, policy, actor, at)).findings.find(
    (f) => f.id === findingId,
  );
  if (listed === undefined) throw new UnknownFindingError(findingId);
  const written = await plannedWrite(deps, actor, at, () => {
    // The slot's own reading: every write queued before this one has landed.
    const now = findingNow(db, findingId);
    const view = reachedView(db, policy, actor, at, [listed.item_id]);
    const item = itemById(db, listed.item_id);
    if (
      now === undefined ||
      item === undefined ||
      visibleEvents(actor, [now.event], view).length === 0
    )
      throw new UnknownFindingError(findingId);
    const { finding } = now;
    const stale =
      finding.state !== "open"
        ? `finding ${findingId} was closed (${finding.state}) after it was listed`
        : finding.version !== null && item.version !== finding.version
          ? `finding ${findingId} was found on version ${finding.version} of item ${item.id}, which is now version ${item.version}`
          : null;
    if (stale !== null)
      return {
        item_id: item.id,
        // The finding's own scope, which the resolver may read: the item's
        // scope now may be the destination of a move it cannot see (V-1).
        scope_to: finding.scope ?? item.scope,
        reason: `${stale}: the resolve is refused and nothing is written; list the findings again (card E8.7)`,
        policy_id: FINDING_STALE_ID,
      };
    const { next, judgeAs } = nextVersion(actor, item, parsed.data, view);
    return { actor: judgeAs, item: next, recordAs: keptProvenance(item, next) };
  });
  return {
    finding_id: findingId,
    action: parsed.data.kind,
    ...shownAnswer(actor, written, reachedView(db, policy, actor, at, answerIds(written))),
  };
}
