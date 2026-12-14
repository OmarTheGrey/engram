// The item metadata store (card E1.2): the plane-owned view of each item,
// read from the projection that events.ts maintains. It is keyed by id and
// indexed by store_ref (migration 2), and versions are linked by lineage: each
// version is a new item id listing the ids of the versions it supersedes,
// nearest first. Several versions may live under one store_ref and a retired
// item keeps its ref, so a ref can have several holders (decision D1 of the
// review fix pass). Rewriting an item id is an in-place update of that
// version; the write gate (card E2.3) requires its version not to decrease.
// Nothing here writes; every change is an event.
//
// The indexed reads (card GV3, migration 14). A read reaches the items of the
// readable scopes its reader is a member of, by the scope column, and the
// items a grant names it on, by the grant index: two indexed queries, never
// the whole projection. Retention reads one scope's items by the same index
// and the counts the projection keeps. Each is exactly what a scan of the
// projection filtered by the same rule returns (policy/evaluate.ts
// reachable); a test registers that scan as the oracle (useProjectionReads)
// and requires both to decide every call byte for byte alike.
import type { Actor } from "./actor.ts";
import type { StoreRef } from "./adapter.ts";
import { parseItem } from "./crypto/sealed.ts";
import type { Db, Row } from "./db/db.ts";
import { reachable, readableScope } from "./policy/evaluate.ts";
import type { RetentionUsage } from "./policy/retention.ts";
import type { MemoryItem, Policy } from "./schema.ts";

type MemoryClass = MemoryItem["class"];

/** A projected row parsed and opened (crypto/sealed.ts, card E9.13). */
const parse = (db: Db, row: Row | undefined) => (row ? parseItem(db, row.body) : undefined);

/**
 * The projection reads the read and write paths make (card GV3). The plane
 * uses the indexed ones below; a test registers the unindexed scans of the
 * projection on a handle (useProjectionReads) as the oracle the indexed ones
 * must equal. Nothing else registers any.
 */
export interface ProjectionReads {
  /** The projected items `actor` reaches (policy/evaluate.ts reachable), in id order. */
  reach(db: Db, policy: Policy, actor: Actor): MemoryItem[];
  /** How many items `reach` would return. */
  reachCount(db: Db, policy: Policy, actor: Actor): number;
  /**
   * Under the log's lock: what `reach` returns now, given what it returned
   * when the log's last event was `seq`, and the ids that may have changed
   * since (null: any of them).
   */
  reachSince(
    db: Db,
    policy: Policy,
    actor: Actor,
    snapshot: readonly MemoryItem[],
    seq: number,
  ): { items: MemoryItem[]; changed: ReadonlySet<string> | null };
  /** The projected items in all. */
  total(db: Db): number;
  /** The projected items of `scope` (of class `cls`, when named), in id order, with their recency and utility. */
  retention(
    db: Db,
    scope: string,
    cls?: MemoryClass,
  ): { items: MemoryItem[]; usage: RetentionUsage };
  /** The projected active items of `scope` and `cls`. */
  activeCount(db: Db, scope: string, cls: MemoryClass): number;
  /** The retired content of `scope` (plane/write.ts retiredContent). */
  retired(db: Db, scope: string): ReadonlyMap<string, string>;
  /** The log's head (plane/read.ts logHead): its highest ts, and whether it ever held a withhold. */
  head(db: Db): { max: string | undefined; withheld: boolean };
}

const overrides = new WeakMap<Db, Partial<ProjectionReads>>();

/** Registers `reads` on `db` in place of the indexed reads: for the oracle test only. */
export function useProjectionReads(db: Db, reads: Partial<ProjectionReads>): void {
  overrides.set(db, reads);
}

/** The reads registered on `db`, if any (useProjectionReads). */
export function projectionOverride(db: Db): Partial<ProjectionReads> | undefined {
  return overrides.get(db);
}

const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ");

/** The readable scopes `actor` is a member of, sorted: the store is searched only in these. */
export function readableScopes(policy: Policy, actor: Actor): string[] {
  return [...new Set(actor.memberships.filter((s) => readableScope(policy, actor, s)))].sort();
}

/**
 * Every grant `to` that matches `actor` (policy/evaluate.ts grantMatches):
 * its id exactly, and `<prefix>*` for every prefix of it, the empty one and
 * the whole id included. None when the policy does not honour grants.
 */
export function grantHolders(policy: Policy, actor: Actor): string[] {
  if (!policy.read.honour_grants) return [];
  const out = new Set([actor.id]);
  for (let i = 0; i <= actor.id.length; i++) out.add(`${actor.id.slice(0, i)}*`);
  return [...out];
}

/** The condition on `items` that `reachable` is, as SQL and its parameters; null when nothing is reachable. */
function reachWhere(policy: Policy, actor: Actor): { sql: string; params: string[] } | null {
  const scopes = readableScopes(policy, actor);
  const holders = grantHolders(policy, actor);
  const parts: string[] = [];
  if (scopes.length > 0) parts.push(`scope IN (${marks(scopes.length)})`);
  if (holders.length > 0)
    parts.push(
      `id IN (SELECT item_id FROM item_grants WHERE holder IN (${marks(holders.length)}))`,
    );
  return parts.length === 0 ? null : { sql: parts.join(" OR "), params: [...scopes, ...holders] };
}

/** The projected items `actor` reaches, in id order: two indexed lookups (card GV3). */
export function reachableItems(db: Db, policy: Policy, actor: Actor): MemoryItem[] {
  const o = overrides.get(db)?.reach;
  if (o) return o(db, policy, actor);
  const where = reachWhere(policy, actor);
  if (where === null) return [];
  return db
    .prepare(`SELECT body FROM items WHERE ${where.sql} ORDER BY id`)
    .all(...where.params)
    .map((r) => parseItem(db, r.body));
}

/** How many projected items `actor` reaches, counted by the indexes. */
export function reachableCount(db: Db, policy: Policy, actor: Actor): number {
  const o = overrides.get(db)?.reachCount;
  if (o) return o(db, policy, actor);
  const where = reachWhere(policy, actor);
  if (where === null) return 0;
  const row = db.prepare(`SELECT count(*) AS n FROM items WHERE ${where.sql}`).get(...where.params);
  return Number(row?.n ?? 0);
}

const byId = (a: MemoryItem, b: MemoryItem) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * The reachable items under the log's lock, from `snapshot` (what
 * reachableItems returned when the log's last event was `seq`): every item
 * changes only by an event naming it (events.ts project), so only the items
 * the events after `seq` name are read again, and each is reachable or not
 * as it stands now. Returns those ids as `changed`.
 */
export function reachableSince(
  db: Db,
  policy: Policy,
  actor: Actor,
  snapshot: readonly MemoryItem[],
  seq: number,
): { items: MemoryItem[]; changed: ReadonlySet<string> | null } {
  const o = overrides.get(db)?.reachSince;
  if (o) return o(db, policy, actor, snapshot, seq);
  const rows = db
    .prepare(
      `SELECT c.item_id AS id, i.body AS body FROM
         (SELECT DISTINCT item_id FROM events WHERE seq > ? AND item_id IS NOT NULL) c
       LEFT JOIN items i ON i.id = c.item_id`,
    )
    .all(seq);
  const changed = new Set(rows.map((r) => String(r.id)));
  if (changed.size === 0) return { items: [...snapshot], changed };
  const now = rows.flatMap((r) =>
    r.body === null || r.body === undefined ? [] : [parseItem(db, r.body)],
  );
  const items = [
    ...snapshot.filter((i) => !changed.has(i.id)),
    ...now.filter((i) => reachable(policy, actor, i)),
  ].sort(byId);
  return { items, changed };
}

/** The projected items in all, from the projection's head (card GV3). */
export function projectedTotal(db: Db): number {
  const o = overrides.get(db)?.total;
  if (o) return o(db);
  return Number(db.prepare("SELECT items FROM projection_head WHERE k = 0").get()?.items ?? 0);
}

/**
 * The projected items of `scope` (of class `cls` when named), in id order,
 * with the seq of the event that last changed each and how many read events
 * returned each (card GV3): one indexed query.
 */
export function scopeRetention(
  db: Db,
  scope: string,
  cls?: MemoryClass,
): { items: MemoryItem[]; usage: RetentionUsage } {
  const o = overrides.get(db)?.retention;
  if (o) return o(db, scope, cls);
  const rows = db
    .prepare(
      `SELECT i.id, i.body, i.seq, r.n FROM items i LEFT JOIN read_counts r ON r.item_id = i.id
       WHERE i.scope = ?${cls === undefined ? "" : " AND i.class = ?"} ORDER BY i.id`,
    )
    .all(...(cls === undefined ? [scope] : [scope, cls]));
  const lastChanged = new Map<string, number>();
  const reads = new Map<string, number>();
  const items = rows.map((r) => {
    const id = String(r.id);
    if (r.seq !== null && r.seq !== undefined) lastChanged.set(id, Number(r.seq));
    if (r.n !== null && r.n !== undefined) reads.set(id, Number(r.n));
    return parseItem(db, r.body);
  });
  return { items, usage: { lastChanged, reads } };
}

/** The projected active items of `scope` and `cls`, from the counts the projection keeps. */
export function activeCount(db: Db, scope: string, cls: MemoryClass): number {
  const o = overrides.get(db)?.activeCount;
  if (o) return o(db, scope, cls);
  const row = db
    .prepare("SELECT n FROM item_counts WHERE scope = ? AND class = ? AND status = 'active'")
    .get(scope, cls);
  return Number(row?.n ?? 0);
}

export function itemById(db: Db, id: string): MemoryItem | undefined {
  return parse(db, db.prepare("SELECT body FROM items WHERE id = ?").get(id));
}

/**
 * The item holding `ref`: the newest active version, else the latest holder
 * whatever its status, else undefined. Among the holders not retired, a
 * holder is superseded when another of them names it in its lineage,
 * followed through every projected item (so a version naming only its parent
 * still supersedes the root); the newest version is the holder nobody active
 * supersedes, the highest seq (that of the event that last changed an item)
 * breaking ties. If a lineage cycle leaves no such holder, the highest seq
 * among the active holders decides. Updating a superseded version in place
 * does not make it the holder again (review round 2, finding N1, refining
 * decision D1). A retired holder's lineage supersedes nothing.
 */
export function itemByStoreRef(db: Db, ref: StoreRef): MemoryItem | undefined {
  const holders = db
    .prepare(
      `SELECT body FROM items WHERE store_adapter = ? AND store_key = ?
       ORDER BY status = 'retired', seq DESC NULLS LAST`,
    )
    .all(ref.adapter, ref.key)
    .map((row) => parse(db, row) as MemoryItem);
  const active = holders.filter((h) => h.status !== "retired");
  const superseded = new Set<string>();
  for (const holder of active) {
    const walk = lineage(db, holder.id);
    for (const ancestor of walk.ancestors) superseded.add(ancestor.id);
    for (const id of walk.missing) superseded.add(id);
  }
  return active.find((h) => !superseded.has(h.id)) ?? holders[0];
}

/** Every item holding `ref`, whatever its status, latest first; a holder with no seq last, on both backends. */
export function itemsByStoreRef(db: Db, ref: StoreRef): MemoryItem[] {
  return db
    .prepare(
      "SELECT body FROM items WHERE store_adapter = ? AND store_key = ? ORDER BY seq DESC NULLS LAST",
    )
    .all(ref.adapter, ref.key)
    .flatMap((r) => parse(db, r) ?? []);
}

export interface LineageWalk {
  /** Every reachable ancestor, nearest first, each once, in its current projected state. */
  ancestors: MemoryItem[];
  /** Ancestor ids named in a lineage but absent from the projection, in the order met. */
  missing: string[];
}

/**
 * Walks an item's lineage breadth first: its own lineage in order, then any
 * ancestor its ancestors name that it does not, so a version that lists only
 * its parent still reaches the root. Cycles end the walk; the item is never
 * its own ancestor.
 */
export function lineage(db: Db, itemId: string): LineageWalk {
  const start = itemById(db, itemId);
  if (!start) throw new Error(`lineage: unknown item ${itemId}`);
  const seen = new Set([itemId]);
  const queue = [...start.lineage];
  const ancestors: MemoryItem[] = [];
  const missing: string[] = [];
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    if (seen.has(id)) continue;
    seen.add(id);
    const ancestor = itemById(db, id);
    if (!ancestor) {
      missing.push(id);
      continue;
    }
    ancestors.push(ancestor);
    queue.push(...ancestor.lineage);
  }
  return { ancestors, missing };
}
