// The diff between two snapshots of a scope (card E8.10): which items a
// viewer could read in one scope at one point of the log and not at another,
// and how those it could read at both changed. Logic in core (AGENTS.md
// rule 1); the server's POST /diff only calls it, and the inspector's diff
// screen (packages/ui/src/ScopeDiff.tsx, with packages/view/src/diff.ts)
// only shows it.
//
// The two points. Each is an event seq or a time (replay.ts, LogPoint).
// Every position and clock a side reports is read from the events the viewer
// may see, as the timeline shows them (shownInLogOrder: eventVisibleTo with
// a write that moves an item out of a scope shown to that scope's members;
// review finding E8.10-1, verification V-1), never from another
// scope's: a seq is the log after that event, reported as the last event at
// or before it the viewer sees and judged at the highest ts among those (the
// prefix's head as the viewer's timeline has it); a time is the log up to the
// first event the viewer sees whose running head passes it, judged at that
// time. The fold applies every event, but only the scope's events change its
// items (a write into it, out of it, a retire, an erasure), and the timeline
// shows a member every one of them. Omitted, `from` is a day
// before now and `to` is now, where now is the read's access time (read.ts,
// accessTime: the server's clock, never before the log's head). A point after
// now, a seq past the last event, or a `from` that lies after `to` (review
// finding E8.10-4) is refused: the diff tells history, from the earlier point
// to the later.
//
// Who may ask (the card's decision, docs/log/2026-12-03-e8-10-decision-*).
// Only a viewer who may read the scope as a member (readableScope: a member
// whose level the read matrix lets read the scope's level), the audience of
// the scope's timeline (visible.ts, eventVisibleTo). Anyone else, a grantee
// of some of its items included, gets one refusal, word for word but for the
// scope, whether or not the scope holds anything, as who-can-read refuses a
// scope (who-can-read.ts, whoCanReadAs). So the diff never tells a viewer of
// an item it could not see, and grants never decide a side.
//
// Rights now and then. The log keeps no history of memberships or of the
// policy, so both sides are judged with the viewer as it asks now and the
// policy the plane holds now; only the items, their status, ttl and validity
// windows are taken as they stood. Side X's items are the items of the scope
// in the snapshot at X that the read filter (evaluateRead) admits to the
// viewer at X's time: active, before their ttl, inside their validity window
// at that time. An item it admits at neither point is in no entry and no
// count.
//
// What of each version (the timeline's rule, visible.ts). A version is shown
// only when the timeline would show it to the viewer now (itemVisibleTo: the
// version and the item as the projection holds it now both pass the read
// filter at now), and then through disclosedItem (RD1: grants and lineage the
// viewer may see). So a removed item's version, closed now by its retirement,
// its ttl or its validity window, or moved out of the scope, is withheld: the
// entry names its id and the stage that took it out (the read filter's check,
// erasure, or a move), never an instant of it, as explain-absent tells a
// member (explain-absent.ts). An erased item's replayed versions are the
// log's redacted copies (log/redact.ts), so its content is never shown. Every
// shown version is the item of an event the timeline shows the viewer, so
// the diff shows nothing the timeline does not (the property in
// packages/core/test/property/diff.test.ts). A changed item lists the fields
// that differ only when both its versions are shown.
//
// The diff changes nothing, and decides only what the timeline's rule
// already decides (whether the viewer reads the scope as a member, and which
// versions the read filter would show it now), which records no event either:
// it appends no event, as the timeline (POST /events), who-can-read and
// explain-absent do not (review finding E8.10-9).
//
// Cost: one pass over the log for both points (replay.ts, snapshotsAt),
// linear in its events, then one read filter per item of the scope per side.
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "./actor.ts";
import type { Db } from "./db/db.ts";
import { currentItems, lastSeq } from "./events.ts";
import { accessTime } from "./plane/read.ts";
import { withholdLookup } from "./plane/withheld.ts";
import { evaluateRead, readableScope } from "./policy/evaluate.ts";
import { type Snapshot, snapshotsAt } from "./replay.ts";
import { Id, MemoryItem, type Policy, Scope, Timestamp } from "./schema.ts";
import { addSeconds, compareTimestamps } from "./time.ts";
import { disclosedItem, type EventView, itemVisibleTo, shownInLogOrder } from "./visible.ts";

/** A day, the default distance of `from` before now. */
export const DIFF_DEFAULT_SECONDS = 86_400;

export const DiffPoint = z
  .union([
    z.strictObject({
      seq: z.int().min(-1).meta({
        description: "After this event seq; -1 is before the first event.",
      }),
    }),
    z.strictObject({
      at: Timestamp.meta({
        description:
          "At this time, UTC ISO 8601: the log up to the first event the viewer's timeline shows whose running head (the highest ts among those events so far) passes it.",
      }),
    }),
  ])
  .meta({ description: "A point in the log: after an event seq, or at a time." });
export type DiffPoint = z.infer<typeof DiffPoint>;

export const DiffQuery = z.strictObject({
  scope: z
    .string()
    .meta({ description: "The scope to diff, one the viewer may read as a member." }),
  from: DiffPoint.optional().meta({
    description: "The earlier point; a day before now when omitted.",
  }),
  to: DiffPoint.optional().meta({ description: "The later point; now when omitted." }),
});
export type DiffQuery = z.infer<typeof DiffQuery>;

export const DiffSide = z
  .strictObject({
    point: DiffPoint.meta({ description: "The point as asked, or as defaulted." }),
    seq: z.int().meta({
      description:
        "The last event the side folds that the viewer's timeline shows; -1 when none. Events of scopes the viewer may not read are folded but never reported.",
    }),
    at: Timestamp.meta({
      description:
        "The time the side is judged at (status, ttl, validity): a time point's own time, a seq point's head (the highest ts among the folded events the viewer's timeline shows), or now when it folds none.",
    }),
    items: z.int().nonnegative().meta({
      description: "How many items of the scope the viewer could read at this point.",
    }),
  })
  .meta({ description: "One side of a scope diff, as resolved." });
export type DiffSide = z.infer<typeof DiffSide>;

/** Why an item is not on the other side: what the read filter, an erasure or a move says. */
export const DiffCause = z.enum([
  "absent",
  "erased",
  "moved",
  "not-active",
  "expired",
  "outside-validity",
]);
export type DiffCause = z.infer<typeof DiffCause>;

/** The fields a changed item is compared on; store bookkeeping (store_ref, schema_version) is not. */
export const DIFF_FIELDS = [
  "content",
  "status",
  "valid_from",
  "valid_to",
  "ttl",
  "confidence",
  "class",
  "owner",
  "grants",
  "lineage",
  "provenance",
  "version",
] as const satisfies readonly (keyof MemoryItem)[];
export const DiffField = z.enum(DIFF_FIELDS);
export type DiffField = z.infer<typeof DiffField>;

export const DiffEntry = z
  .strictObject({
    item_id: Id,
    change: z.enum(["added", "removed", "changed"]),
    before: MemoryItem.nullable().meta({
      description:
        "The version at `from` as the viewer is shown it; null when the item was not readable there or the version is withheld.",
    }),
    after: MemoryItem.nullable().meta({
      description:
        "The version at `to` as the viewer is shown it; null when the item is not readable there or the version is withheld.",
    }),
    withheld: z.array(z.enum(["before", "after"])).meta({
      description:
        "The sides whose version the viewer is not shown now: the timeline would not show it (it is retired, past its ttl, outside its validity window or out of the scope now).",
    }),
    cause: DiffCause.nullable().meta({
      description:
        "Added: why the item was not readable at `from`; removed: why not at `to` (absent from the log, erased, moved out of the scope, or the read filter's check); null for a changed item.",
    }),
    fields: z.array(DiffField).meta({
      description:
        "A changed item's fields that differ between the two versions shown; empty when either is withheld.",
    }),
  })
  .meta({ description: "One item of a scope diff." });
export type DiffEntry = z.infer<typeof DiffEntry>;

export const DiffCounts = z.strictObject({
  added: z.int().nonnegative(),
  removed: z.int().nonnegative(),
  changed: z.int().nonnegative(),
  unchanged: z.int().nonnegative(),
});
export type DiffCounts = z.infer<typeof DiffCounts>;

export const ScopeDiff = z
  .strictObject({
    answered: z.boolean().meta({
      description: "False when the plane refuses to answer; every other field is then empty.",
    }),
    scope: z.string().meta({ description: "The scope asked about, as given." }),
    reason: z.string().meta({ description: "Why the plane answered as it did, or refused." }),
    from: DiffSide.nullable(),
    to: DiffSide.nullable(),
    counts: DiffCounts,
    entries: z.array(DiffEntry).meta({
      description: "Added, then removed, then changed items, each in item id order.",
    }),
  })
  .meta({
    description:
      "The diff of one scope between two points of the log (card E8.10): the items the viewer could read at one point and not the other, and how those it could read at both changed, each version shown only as the timeline would show it now. Answered only for a viewer who may read the scope as a member; appends no event.",
  });
export type ScopeDiff = z.infer<typeof ScopeDiff>;

/** One side's state: the snapshot, the time it is judged at, and the point that named it. */
export interface DiffSideState {
  point: DiffPoint;
  snapshot: Snapshot;
  at: string;
}

const NO_COUNTS: DiffCounts = { added: 0, removed: 0, changed: 0, unchanged: 0 };

/** The words of a refusal: the same for every scope the viewer may not read, holding items or not. */
export const diffRefusal = (actor: Actor, scope: string) =>
  `${actor.id} cannot diff ${scope}: the plane answers only for a scope its asker may read as a member`;

/** A JSON text of `value` with object keys sorted, so two equal values compare equal. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v !== null && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/** The compared fields on which `a` and `b` differ. */
export function changedFields(a: MemoryItem, b: MemoryItem): DiffField[] {
  return DIFF_FIELDS.filter((f) => canonical(a[f] ?? null) !== canonical(b[f] ?? null));
}

/**
 * Why `id` is not readable to `viewer` on `side`, or null when it is: absent
 * or erased from the log there, moved out of `scope`, or the read filter's
 * failing check at the side's time.
 */
function causeOn(
  policy: Policy,
  viewer: Actor,
  scope: string,
  id: string,
  side: DiffSideState,
): DiffCause | null {
  const item = side.snapshot.items.get(id);
  if (item === undefined) return side.snapshot.erased.has(id) ? "erased" : "absent";
  if (item.scope !== scope) return "moved";
  const decision = evaluateRead(policy, viewer, item, side.at);
  if (decision.admitted) return null;
  // A member reads the scope, so its check is status, ttl or validity.
  return decision.check === "not-active" ||
    decision.check === "expired" ||
    decision.check === "outside-validity"
    ? decision.check
    : "absent";
}

/**
 * The ids of `scope` the read filter admits to `viewer` on `side`, less any
 * item a withhold in force now keeps from it (card TW11: as a right, a
 * withhold is judged now, at both sides, as memberships and the policy are).
 */
function readableOn(
  policy: Policy,
  viewer: Actor,
  scope: string,
  side: DiffSideState,
  withheld: EventView["withheld"],
): Map<string, MemoryItem> {
  const out = new Map<string, MemoryItem>();
  for (const [id, item] of side.snapshot.items)
    if (
      item.scope === scope &&
      evaluateRead(policy, viewer, item, side.at).admitted &&
      withheld?.(viewer, item) !== true
    )
      out.set(id, item);
  return out;
}

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The diff of `scope` between two sides, as `viewer` may be shown it now
 * (`view`: the policy, now, and the projection now). Pure over the two
 * snapshots; the caller has checked that the viewer may read the scope.
 */
export function diffSides(
  viewer: Actor,
  scope: string,
  from: DiffSideState,
  to: DiffSideState,
  view: EventView,
): { counts: DiffCounts; entries: DiffEntry[]; readable: [number, number] } {
  const { policy } = view;
  const before = readableOn(policy, viewer, scope, from, view.withheld);
  const after = readableOn(policy, viewer, scope, to, view.withheld);
  const shown = (version: MemoryItem) =>
    itemVisibleTo(viewer, version, view) ? disclosedItem(viewer, version, view) : null;
  const entry = (
    id: string,
    change: DiffEntry["change"],
    a: MemoryItem | undefined,
    b: MemoryItem | undefined,
    cause: DiffCause | null,
  ): DiffEntry => {
    const shownA = a === undefined ? null : shown(a);
    const shownB = b === undefined ? null : shown(b);
    const withheld: DiffEntry["withheld"] = [];
    if (a !== undefined && shownA === null) withheld.push("before");
    if (b !== undefined && shownB === null) withheld.push("after");
    return {
      item_id: id,
      change,
      before: shownA,
      after: shownB,
      withheld,
      cause,
      fields: shownA !== null && shownB !== null ? changedFields(shownA, shownB) : [],
    };
  };
  const added: DiffEntry[] = [];
  const removed: DiffEntry[] = [];
  const changed: DiffEntry[] = [];
  let unchanged = 0;
  for (const id of [...after.keys()].sort(byId)) {
    const b = after.get(id) as MemoryItem;
    const a = before.get(id);
    if (a === undefined)
      added.push(entry(id, "added", undefined, b, causeOn(policy, viewer, scope, id, from)));
    else if (changedFields(a, b).length > 0) changed.push(entry(id, "changed", a, b, null));
    else unchanged++;
  }
  for (const id of [...before.keys()].sort(byId))
    if (!after.has(id))
      removed.push(
        entry(id, "removed", before.get(id), undefined, causeOn(policy, viewer, scope, id, to)),
      );
  return {
    counts: { added: added.length, removed: removed.length, changed: changed.length, unchanged },
    entries: [...added, ...removed, ...changed],
    readable: [before.size, after.size],
  };
}

const pointText = (p: DiffPoint) => ("seq" in p ? `seq ${p.seq}` : p.at);

/** The words of a reversed diff's refusal. */
const reversed = (from: DiffPoint, to: DiffPoint) =>
  `scopeDiff: from (${pointText(from)}) lies after to (${pointText(to)}); a diff runs from the earlier point to the later`;

/** The time a side is judged at: a time point's own; a seq point's head, or now before any event. */
function judgedAt(point: DiffPoint, snapshot: Snapshot, now: string): string {
  if ("at" in point) return point.at;
  return snapshot.head ?? now;
}

/**
 * The diff of `query.scope` as `actor` may be shown it at `now` (see the
 * module comment): refused alike for every scope the actor may not read as a
 * member; else both sides from one pass over the log.
 */
export function scopeDiff(
  db: Db,
  policy: Policy,
  actor: Actor,
  query: DiffQuery,
  now: string,
): ScopeDiff {
  checkCall(actor, now, "scopeDiff");
  const parsed = DiffQuery.safeParse(query);
  if (!parsed.success)
    throw new InvalidCallError(`scopeDiff: invalid query: ${parsed.error.issues[0]?.message}`);
  const { scope } = parsed.data;
  if (!Scope.safeParse(scope).success)
    throw new InvalidCallError(
      `scopeDiff: invalid scope ${JSON.stringify(scope)}; expected person:<id>, role:<id>, team:<id> or org`,
    );
  const at = accessTime(db, now);
  const last = lastSeq(db);
  const from: DiffPoint = parsed.data.from ?? {
    at: addSeconds(at, -DIFF_DEFAULT_SECONDS) ?? at,
  };
  const to: DiffPoint = parsed.data.to ?? { at };
  for (const point of [from, to]) {
    if ("seq" in point && point.seq > last)
      throw new InvalidCallError(
        `scopeDiff: seq ${point.seq} is past the log's last event (${last})`,
      );
    if ("at" in point && compareTimestamps(point.at, at) > 0)
      throw new InvalidCallError(`scopeDiff: ${point.at} is after now (${at})`);
  }
  // A diff runs from the earlier point to the later (review finding E8.10-4).
  if (
    ("seq" in from && "seq" in to && from.seq > to.seq) ||
    ("at" in from && "at" in to && compareTimestamps(from.at, to.at) > 0)
  )
    throw new InvalidCallError(reversed(from, to));
  if (!readableScope(policy, actor, scope))
    return {
      answered: false,
      scope,
      reason: diffRefusal(actor, scope),
      from: null,
      to: null,
      counts: NO_COUNTS,
      entries: [],
    };
  // Each side's position and clock come from the events the viewer may see
  // (review finding E8.10-1): those of the scope, the only ones that change
  // its items, and the viewer's own; never another scope's.
  // A move out of the scope counts too (verification V-1): the timeline shows it.
  const items = new Map(currentItems(db).map((i) => [i.id, i]));
  const withheld = withholdLookup(db, at, policy);
  const view: EventView = {
    policy,
    at,
    current: (id) => items.get(id),
    ...(withheld === undefined ? {} : { withheld }),
  };
  // The timeline's own predicate (card GV31's sixth fix pass): an event of an
  // item withheld from the viewer moves no side's position either.
  const [a, b] = snapshotsAt(db, [from, to], shownInLogOrder(actor, view)) as [Snapshot, Snapshot];
  const sideA: DiffSideState = { point: from, snapshot: a, at: judgedAt(from, a, at) };
  const sideB: DiffSideState = { point: to, snapshot: b, at: judgedAt(to, b, at) };
  // A seq and a time, resolved: the first may not lie after the second.
  if (a.seq > b.seq || (a.seq !== -1 && compareTimestamps(sideA.at, sideB.at) > 0))
    throw new InvalidCallError(reversed(from, to));
  const { counts, entries, readable } = diffSides(actor, scope, sideA, sideB, view);
  const side = (s: DiffSideState, n: number): DiffSide => ({
    point: s.point,
    seq: s.snapshot.seq,
    at: s.at,
    items: n,
  });
  return {
    answered: true,
    scope,
    reason: `answered for ${actor.id}, who may read ${scope}: the items it could read at each point, each version shown as the timeline shows it now`,
    from: side(sideA, readable[0]),
    to: side(sideB, readable[1]),
    counts,
    entries,
  };
}
