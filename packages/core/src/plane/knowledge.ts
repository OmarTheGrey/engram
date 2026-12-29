// The Knowledge screens (card E9.3, ADR 0058): where an item came from, what
// read it, and settling a conflict between two items. Nothing here is stored:
// each answer is a projection over the log and the projection of items, as
// the open findings are (ADR 0055), and the one write, a resolution, goes
// through the write gate in its own queue slot.
//
// Disclosure. Every answer shows the viewer what the timeline and a read
// already show it, never more (ADR 0009 decision D5, ADR 0047, cards RD1 and
// RD2, visible.ts):
// - an item only when the item rule of visibleEvents admits it now
//   (itemVisibleTo: the read filter, as the item stands and as it is carried),
//   disclosed as every answer discloses one (disclosedItem: its grants and
//   its lineage narrowed);
// - a version only when an event visibleEvents gives the viewer carries it,
//   which it does only when the read filter admits it now;
// - a read only when it is the viewer's own: visibleEvents shows a read event
//   to its maker alone, so another member's reads are never named, counted or
//   hinted at, as the timeline shows none of them;
// - a supersession link only between ids the viewer is shown: its lineage as
//   disclosedItem leaves it, and its successors among the items it is shown.
// An item the read filter withholds (retired, a candidate, past its ttl,
// outside its validity window, out of reach) is not listed under its source,
// counted in it, or named as a successor; a lineage id names it only where
// ADR 0047's by-id rule lets the viewer ask for it.
//
// Sources. A source is a provenance ref, a document's path or any other ref
// a write cited; an item derives from it when its provenance names it
// (exactly, the ref as written). The hashes an item records for its source
// tell its revisions apart.
//
// Conflicts. A conflict is an open finding of a pair lint (CONFLICT_LINT_IDS:
// the flagged item and the earlier one its evidence names) the viewer may
// see, with both sides as the read filter shows them and card L6's
// supersession proposal for the flagged item over the other when both are
// shown. Resolving one by `supersede` writes the other side's close (its
// valid_to set to the flagged item's valid_from, L6's closedVersion) through
// the write gate in the resolve's queue slot, which answers the finding (ADR
// 0055's amendment: a change to either side closes a pair's finding); the
// flagged item is left as it is, so a Knowledge scope that requires review
// holds only the close. Card E8.7's resolve actions on the flagged item are
// the other ways to settle one.
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { parseEvent } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import { valueList } from "../db/values.ts";
import { consistently, itemById, readableScopes } from "../items.ts";
import { proposeSupersession, type SupersessionProposal } from "../lint/supersession.ts";
import type { PlaneDeps, WriteResult } from "../plane.ts";
import { Id, type MemoryEvent, type MemoryItem, type Policy, type Provenance } from "../schema.ts";
import { closedVersion } from "../supersede.ts";
import { disclosedItem, type EventView, itemVisibleTo, visibleEvents } from "../visible.ts";
import {
  answerIds,
  conflictOther,
  FINDING_STALE_ID,
  findingNow,
  keptProvenance,
  type OpenFinding,
  openFindingsNow,
  shownAnswer,
  UnknownFindingError,
} from "./findings.ts";
import { type Asker, asking, everyReached, reachedView, viewOver } from "./reached.ts";
import { accessTime } from "./read.ts";
import { readByIdTarget } from "./read-reason.ts";
import { plannedWrite } from "./write.ts";

/** One source the viewer may see items of: a provenance ref and what cites it. */
export interface SourceSummary {
  ref: string;
  /** The provenance kinds of the items shown that cite it, sorted. */
  kinds: Provenance["kind"][];
  /** The hashes those items record for it, distinct and sorted: its revisions as they cite them. */
  hashes: string[];
  /** How many items the viewer is shown now cite it. */
  items: number;
}

/** One version of an item, from an event the viewer may see that carries it. */
export interface LineageVersion {
  event_id: string;
  seq: number;
  ts: string;
  op: MemoryEvent["op"];
  actor: string;
  version: number;
  status: MemoryItem["status"];
  /** The provenance ref this version cites: the source's, or another before a change of provenance. */
  ref: string;
  /** The hash this version's provenance records for its ref. */
  hash: string;
  valid_from: string;
  valid_to: string | null;
}

/** One of the viewer's own reads that returned an item. */
export interface LineageRead {
  event_id: string;
  seq: number;
  ts: string;
  /** The item's place in the read's answer, from 1. */
  rank: number;
  /** Whether the read named the item by id (card E8.14) rather than searching. */
  by_id: boolean;
}

/** An item derived from a source, as the viewer is shown it. */
export interface LineageItem {
  item: MemoryItem;
  /** Its versions the viewer's events carry, in log order. */
  versions: LineageVersion[];
  /** The ids it supersedes, as disclosedItem leaves its lineage. */
  supersedes: string[];
  /** The items the viewer is shown whose lineage names it, by id. */
  superseded_by: string[];
  /** The viewer's own reads that returned it, in log order; no one else's read is shown. */
  reads: LineageRead[];
}

/** A source's lineage: the items derived from it the viewer is shown, each with its versions and reads. */
export interface SourceLineage {
  ref: string;
  /** The hashes the items shown record for the source, distinct and sorted. */
  hashes: string[];
  /** By valid_from, then id. */
  items: LineageItem[];
}

/**
 * The items the viewer is shown now, disclosed, in the projection's order, and
 * the view that judged them: from the items it reaches (card GV59d4), since
 * the read filter admits no other.
 */
function shownItems(asker: Asker): { items: MemoryItem[]; view: EventView } {
  const reached = everyReached(asker);
  const view = viewOver(asker, reached);
  return {
    view,
    items: reached
      .filter((i) => itemVisibleTo(asker.actor, i, view))
      .map((i) => disclosedItem(asker.actor, i, view)),
  };
}

/**
 * The events a source's lineage is told from (card GV59d4), in log order: the
 * versions the items `ids` were given in scopes the asker reads, which are the
 * only ones the timeline shows with their item, and the asker's own reads,
 * which are the only reads it shows.
 */
function lineageEvents(asker: Asker, ids: readonly string[]): MemoryEvent[] {
  const { db, policy, actor } = asker;
  const scopes = JSON.stringify(readableScopes(policy, actor));
  const values = valueList(db);
  // The scopes are in the statement, so a version an item had elsewhere, which
  // the asker is not told of, returns no row.
  const which = `decision = 'allow' AND (scope_from IN ${values} OR scope_to IN ${values})`;
  const versions = db
    .prepare(
      db.dialect === "postgres"
        ? `SELECT e.seq, e.body FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)
            CROSS JOIN LATERAL (SELECT * FROM events WHERE item_id = t.value COLLATE "C" OFFSET 0) e WHERE ${which}`
        : `SELECT seq, body FROM events WHERE item_id IN ${values} AND ${which}`,
    )
    .all(JSON.stringify([...ids]), scopes, scopes);
  const reads = db
    .prepare("SELECT seq, body FROM events WHERE actor = ? AND op = 'read' ORDER BY seq")
    .all(actor.id);
  return [...versions, ...reads]
    .sort((a, b) => Number(a.seq) - Number(b.seq))
    .map((r) => parseEvent(db, r.body));
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const distinct = <T extends string>(xs: readonly T[]): T[] => [...new Set(xs)].sort(byText);

/** The sources `items` cite, each with its kinds, hashes and count; sorted by ref. */
export function sourcesOf(items: readonly MemoryItem[]): SourceSummary[] {
  const byRef = new Map<string, MemoryItem[]>();
  for (const i of items) byRef.set(i.provenance.ref, [...(byRef.get(i.provenance.ref) ?? []), i]);
  return [...byRef.entries()]
    .sort(([a], [b]) => byText(a, b))
    .map(([ref, cited]) => ({
      ref,
      kinds: distinct(cited.map((i) => i.provenance.kind)),
      hashes: distinct(cited.map((i) => i.provenance.hash)),
      items: cited.length,
    }));
}

/**
 * The lineage of source `ref` over what the viewer is shown: `items` (the
 * items it is shown now, disclosed) and `events` (what visibleEvents gives
 * it). Pure; see the module comment for what each part may show.
 */
export function lineageOf(
  viewer: Actor,
  ref: string,
  items: readonly MemoryItem[],
  events: readonly MemoryEvent[],
): SourceLineage {
  const derived = items
    .filter((i) => i.provenance.ref === ref)
    .sort((a, b) => byText(a.valid_from, b.valid_from) || byText(a.id, b.id));
  // Each event and each item is gone over once, whatever the source holds
  // (card GV59d4): a source of 800 items read 3,600 times took a second.
  const of = new Map(
    derived.map((i) => [
      i.id,
      { versions: [] as LineageVersion[], by: [] as string[], reads: [] as LineageRead[] },
    ]),
  );
  for (const i of items)
    for (const id of new Set(i.lineage)) if (id !== i.id) of.get(id)?.by.push(i.id);
  for (const e of events) {
    if (e.decision === "allow" && e.item)
      of.get(e.item.id)?.versions.push({
        event_id: e.id,
        seq: e.seq,
        ts: e.ts,
        op: e.op,
        actor: e.actor,
        version: e.item.version,
        status: e.item.status,
        ref: e.item.provenance.ref,
        hash: e.item.provenance.hash,
        valid_from: e.item.valid_from,
        valid_to: e.item.valid_to,
      });
    if (e.op !== "read" || e.actor !== viewer.id) continue;
    const by_id = readByIdTarget(e) !== null;
    const returned = e.item_ids ?? [];
    for (const [at, id] of returned.entries())
      if (returned.indexOf(id) === at)
        of.get(id)?.reads.push({ event_id: e.id, seq: e.seq, ts: e.ts, rank: at + 1, by_id });
  }
  return {
    ref,
    hashes: distinct(derived.map((i) => i.provenance.hash)),
    items: derived.map((item) => {
      const { versions, by, reads } = of.get(item.id) as NonNullable<ReturnType<typeof of.get>>;
      return {
        item,
        versions,
        supersedes: [...item.lineage],
        superseded_by: by.sort(byText),
        reads,
      };
    }),
  };
}

/** The sources `actor` is shown items of at `at` (what POST /knowledge/sources answers). Appends nothing. */
export function listSources(
  deps: { db: Db; policy: Policy },
  actor: Actor,
  at: string,
): SourceSummary[] {
  checkCall(actor, at, "sources");
  const { db, policy } = deps;
  return sourcesOf(
    consistently(db, () => shownItems(asking({ db, policy, actor, at: accessTime(db, at) })).items),
  );
}

/**
 * The lineage of source `ref` as `actor` is shown it at `at` (what POST
 * /knowledge/lineage answers): an unknown ref and a ref only items out of
 * the actor's sight cite answer alike, with no items. Appends nothing.
 *
 * Its cost has a part that grows (card GV59d4's review): which of the actor's
 * own reads returned an item of the source is told by each read's event alone,
 * so every read the actor made is read, one seek each by the actor's index.
 * They are the actor's own, so the cost tells it nothing of anyone else.
 */
export function sourceLineage(
  deps: { db: Db; policy: Policy },
  actor: Actor,
  ref: string,
  at: string,
): SourceLineage {
  checkCall(actor, at, "lineage");
  if (typeof ref !== "string" || ref.trim() === "")
    throw new InvalidCallError(
      "lineage: name the source's ref, a document's path or a provenance ref",
    );
  const { db, policy } = deps;
  return consistently(db, () => {
    const asker = asking({ db, policy, actor, at: accessTime(db, at) });
    const { items, view } = shownItems(asker);
    const derived = items.filter((i) => i.provenance.ref === ref).map((i) => i.id);
    return lineageOf(actor, ref, items, visibleEvents(actor, lineageEvents(asker, derived), view));
  });
}

/** One side of a conflict: its id, and the item when the read filter returns it to the viewer. */
export interface ConflictSide {
  item_id: string;
  item: MemoryItem | null;
}

/** An open conflict as the viewer is shown it. */
export interface OpenConflict {
  /** The pair lint's open finding, as POST /findings lists it. */
  finding: OpenFinding;
  /** The item the lint flagged, the later of the two. */
  flagged: ConflictSide;
  /** The earlier item the finding's evidence names. */
  other: ConflictSide;
  /**
   * Card L6's proposal for the flagged item over the other (a close or a
   * review, with its reason) when the viewer is shown both; null otherwise.
   */
  supersede: SupersessionProposal | null;
}

/** The open conflicts among `findings`, each side through the item rule of `view`. */
function conflictsOf(
  viewer: Actor,
  findings: readonly OpenFinding[],
  view: EventView,
): OpenConflict[] {
  return findings.flatMap((finding): OpenConflict[] => {
    const otherId = conflictOther(finding.lint_id, finding.evidence);
    if (otherId === null) return [];
    const now = view.current(otherId);
    const other =
      now !== undefined && itemVisibleTo(viewer, now, view)
        ? disclosedItem(viewer, now, view)
        : null;
    const flagged = finding.item;
    const supersede =
      flagged === null || other === null
        ? null
        : (proposeSupersession(flagged, [other]).find((p) => p.item_id === other.id) ?? null);
    return [
      {
        finding,
        flagged: { item_id: finding.item_id, item: flagged },
        other: { item_id: otherId, item: other },
        supersede,
      },
    ];
  });
}

/** The open conflicts `actor` may see at `at` (what POST /knowledge/conflicts answers). Appends nothing. */
export function listConflicts(
  deps: { db: Db; policy: Policy },
  actor: Actor,
  at: string,
): OpenConflict[] {
  checkCall(actor, at, "conflicts");
  return consistently(deps.db, () => {
    const { findings, view } = openFindingsNow(deps.db, deps.policy, actor, at);
    return conflictsOf(actor, findings, view);
  });
}

/** How a conflict is settled here (card E9.3); card E8.7's actions on the flagged item are the others. */
export const ConflictResolution = z
  .strictObject({
    kind: z.literal("supersede"),
  })
  .meta({
    description:
      "Supersede the earlier side by the flagged one (card L6): the earlier item's next version, its valid_to set to the flagged item's valid_from, written through the write gate.",
  });
export type ConflictResolution = z.infer<typeof ConflictResolution>;

/** What resolving a conflict did: the write the gate decided, as the actor is shown it. */
export interface ConflictResolved extends WriteResult {
  finding_id: string;
  resolution: ConflictResolution["kind"];
  /** The close the resolve wrote, as it was proposed when it was decided. */
  proposal: SupersessionProposal | null;
}

/**
 * Resolves the open conflict `findingId` as `actor` at `at` by superseding
 * its earlier side: in its write-queue slot the earlier item's close is
 * written through the write gate, or one deny event under FINDING_STALE_ID
 * is recorded when the finding closed, either side changed or the close is
 * no longer proposed since it was listed. An id that names no open finding
 * the actor may see is refused with UnknownFindingError; an open finding
 * that is no conflict, a conflict whose other side the actor is not shown,
 * and one for which L6 proposes no close are refused with InvalidCallError,
 * each before the log is touched.
 */
export async function resolveConflict(
  deps: PlaneDeps,
  actor: Actor,
  findingId: string,
  resolution: ConflictResolution,
  at: string,
): Promise<ConflictResolved> {
  checkCall(actor, at, "resolveConflict");
  if (!Id.safeParse(findingId).success)
    throw new InvalidCallError(
      `resolve: invalid finding id ${JSON.stringify(findingId)}; expected a lint event's id`,
    );
  const parsed = ConflictResolution.safeParse(resolution);
  if (!parsed.success)
    throw new InvalidCallError(
      `resolve: invalid resolution: ${parsed.error.issues.map((i) => `${i.path.join(".") || "resolution"}: ${i.message}`).join("; ")}`,
    );
  const { db, policy } = deps;
  const { open, listed } = consistently(db, () => {
    const { findings, view } = openFindingsNow(db, policy, actor, at);
    const open = findings.find((f) => f.id === findingId);
    return { open, listed: open && conflictsOf(actor, [open], view)[0] };
  });
  if (open === undefined) throw new UnknownFindingError(findingId);
  if (listed === undefined)
    throw new InvalidCallError(
      `resolve: finding ${findingId} is a ${open.lint_id} finding, not a conflict between two items; resolve it with POST /findings/resolve`,
    );
  if (listed.flagged.item === null || listed.other.item === null)
    throw new InvalidCallError(
      `resolve: one side of conflict ${findingId} is not returned to you by the read filter now, so it cannot be superseded`,
    );
  if (listed.supersede?.action !== "close")
    throw new InvalidCallError(
      `resolve: no close is proposed for ${listed.other.item_id} by ${listed.flagged.item_id}${listed.supersede === null ? "" : `: ${listed.supersede.reason}`}; settle it with one of the finding's resolve actions`,
    );
  let close: SupersessionProposal | undefined;
  const written = await plannedWrite(deps, actor, at, () => {
    // The slot's own reading: every write queued before this one has landed.
    // Any allowed change of either side has answered the finding by now (ADR
    // 0055's amendment), so no version needs checking here; what can still
    // change is the access time, which a later write moves on (accessTime),
    // and with it what the read filter returns and whether L6 proposes a close.
    const slot = reachedView(db, policy, actor, at);
    const finding = findingNow(db, findingId)?.finding;
    const flagged = finding && itemById(db, finding.item_id);
    if (finding === undefined || flagged === undefined) throw new UnknownFindingError(findingId);
    const other =
      finding.other_item_id === undefined ? undefined : itemById(db, finding.other_item_id);
    close =
      other === undefined ||
      !itemVisibleTo(actor, other, slot) ||
      !itemVisibleTo(actor, flagged, slot)
        ? undefined
        : proposeSupersession(flagged, [other]).find(
            (p) => p.item_id === other.id && p.action === "close",
          );
    const stale =
      finding.state !== "open"
        ? `finding ${findingId} was closed (${finding.state}) after it was listed`
        : close === undefined || other === undefined
          ? `no close of ${finding.other_item_id} by ${flagged.id} is proposed to you any more`
          : null;
    if (stale !== null || close === undefined || other === undefined) {
      close = undefined;
      return {
        item_id: finding.other_item_id ?? flagged.id,
        // The finding's own scope, which the resolver may read (as card E8.7's stale deny).
        scope_to: finding.scope ?? flagged.scope,
        reason: `${stale}: the resolve is refused and nothing is written; list the conflicts again (card E9.3)`,
        policy_id: FINDING_STALE_ID,
      };
    }
    // The gate judges the close at the resolver's own source, as card L6's.
    // It is recorded with the earlier item's provenance actor at the less
    // trusted of its kind and the kind judged (card E8.7's keptProvenance),
    // whatever status it lands with: a close held for review is otherwise
    // recorded at the resolver's own provenance, and its approval would raise
    // the item's trust and reattribute it (review finding E9.3-1).
    const next = closedVersion(other, close);
    return { actor, item: next, recordAs: keptProvenance(other, next) };
  });
  return {
    finding_id: findingId,
    resolution: parsed.data.kind,
    // Null when nothing was written: a stale refusal or the gate's deny.
    proposal: written.event.decision === "allow" ? (close ?? null) : null,
    ...shownAnswer(actor, written, reachedView(db, policy, actor, at, answerIds(written))),
  };
}
