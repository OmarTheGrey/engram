// The timeline of one item (card GV59d2): the events naming it that an actor
// may see, exactly those visibleEvents (visible.ts) gives of the whole log,
// read by the events' item index. An agent's plan of an approval, a refusal
// or a promotion names what held the item, and read the whole timeline for
// it before.
//
// An event the actor may not see never leaves the database, so an id the log
// never held and one whose events are all hidden from the actor are the same
// statement and no row. So is the id of a new version promoted into a scope
// the actor does not read: the timeline shows that promotion with no id
// (visible.ts withheldSuccessor), so asking by the id must not find it. What
// sealed content alone tells is judged by
// visibleEvents, as everything read here is.
import type { Actor } from "../actor.ts";
import { parseEvent } from "../crypto/sealed.ts";
import type { Param } from "../db/db.ts";
import { listOf, valueList } from "../db/values.ts";
import { itemById, readableScopes } from "../items.ts";
import type { PlaneDeps } from "../plane.ts";
import { clearSqlOf } from "../policy/clearance.ts";
import type { MemoryEvent, MemoryItem } from "../schema.ts";
import { storable } from "../text.ts";
import { type EventView, visibleEvents } from "../visible.ts";
import { keptFrom, reachedItems } from "./hits.ts";
import { accessTime } from "./read.ts";
import { itemLookup } from "./withheld.ts";

/** The successor a promotion's retirement of its source names (promote.ts, visible.ts). */
const SUCCESSOR = /^superseded by (\S+), its promotion to /;

/**
 * The events naming `itemId` that `actor` may see at `now`, in log order, each
 * as the timeline shows it. An event is sought by the scopes it names, by the
 * scope of the version before it (a write that moved the item out of a scope
 * the actor reads, visible.ts moveSources) or, naming no scope, by its maker.
 */
export function itemEvents(
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  itemId: string,
  now: string,
): MemoryEvent[] {
  // An id no record can have (card GV72): answered as one the log never held.
  if (!storable(itemId)) return [];
  const { db, policy } = deps;
  const at = accessTime(db, now);
  const clear = clearSqlOf(policy, actor, undefined);
  const scopes = listOf(readableScopes(policy, actor));
  const values = valueList(db);
  const me = db.dialect === "postgres" ? "CAST(? AS text)" : "?";
  const kept = keptFrom(db, actor, at, clear, {
    sql: `SELECT owner AS person FROM items WHERE id = ${me} AND scope = owner`,
    params: [itemId],
  });
  // Asked whether or not the log ever held the id, so that the answer costs the same.
  const reaches = reachedItems(db, policy, actor, at, clear, [itemId]).size > 0;
  const params: Param[] = [
    ...kept.with.params,
    itemId,
    scopes,
    scopes,
    scopes,
    actor.id,
    ...(reaches ? [] : [actor.id, scopes]),
    actor.id,
    ...kept.not.params,
  ];
  const successor = reaches
    ? ""
    : ` AND NOT (e.op = 'promote' AND e.decision = 'allow' AND e.scope_from <> e.scope_to
           AND e.actor <> ${me} AND e.scope_to NOT IN ${values})`;
  const events = db
    .prepare(
      `WITH ${kept.with.sql} SELECT e.body FROM events e WHERE e.item_id = ?
         AND (e.scope_from IN ${values} OR e.scope_to IN ${values}
           OR (SELECT p.scope_to FROM events p WHERE p.item_id = e.item_id AND p.seq < e.seq AND p.decision = 'allow'
               AND p.op IN ('write', 'update', 'promote') ORDER BY p.seq DESC LIMIT 1) IN ${values}
           OR (e.actor = ${me} AND e.scope_from IS NULL AND e.scope_to IS NULL))${successor}
         AND (e.actor = ${me} OR NOT EXISTS (SELECT 1 FROM items i WHERE i.id = e.item_id AND NOT (1 = 1${kept.not.sql})))
       ORDER BY e.seq`,
    )
    .all(...params)
    .map((r) => parseEvent(db, r.body));
  if (events.length === 0) return [];
  // The other ids the events name, shown only where the actor may ask for them.
  const named = events.flatMap((e) => [
    ...(e.item?.lineage ?? []),
    ...(SUCCESSOR.exec(e.reason)?.slice(1) ?? []),
  ]);
  const others = reachedItems(db, policy, actor, at, clear, [...new Set(named)]);
  const own: MemoryItem | undefined = itemById(db, itemId);
  const view: EventView = {
    policy,
    at,
    current: (id) => (id === itemId ? own : others.get(id)),
    withheld: itemLookup(db, at, policy),
  };
  // An id reached only by a grant that ended is not shown either.
  return visibleEvents(actor, events, view).filter((e) => e.item_id === itemId);
}
