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
// readable scopes its reader is a member of, by the scope index, and the
// items a grant names it on, by the grant index: one statement, a union of
// two index seeks, never the whole projection, and only the columns of the
// items in the reader's scopes; a body is read when the read needs the item
// whole (a store hit, a candidate, an item reached only through a grant).
// Retention reads one scope's items by the same index and the counts the
// projection keeps. Each is exactly what a scan of the projection filtered by
// the same rule returns (policy/evaluate.ts reachable): card GV3's oracle
// test registers the scans the plane made before the card in their place
// (projection-seam.ts) and requires both to decide every call byte for byte
// alike, and card GV3's plan test (test/unit/plane/guard-plans.test.ts)
// requires every statement of a read and a write to seek an index, never to
// scan the items or the events.
import type { Actor } from "./actor.ts";
import type { StoreRef } from "./adapter.ts";
import { strictContentHash } from "./content-hash.ts";
import { openItem, parseItem } from "./crypto/sealed.ts";
import { boundedTransaction, type Db, type Param, type Row, SnapshotUseError } from "./db/db.ts";
import { itemsByIdsSql, listOf, valueList } from "./db/values.ts";
import { CHANGES_ITEM, erases } from "./events.ts";
import { isRedactedContent } from "./log/redact.ts";
import type { Partitioned } from "./plane/text-index.ts";
import type { AudienceReach, Heard } from "./policy/audience.ts";
import { type ClearSql, clearMatches, clearPartition, eitherKept } from "./policy/clearance.ts";
import { reachable, readableScope } from "./policy/evaluate.ts";
import type { RetentionUsage } from "./policy/retention.ts";
import type { Withheld } from "./policy/withhold.ts";
import {
  type HitLookup,
  type Match,
  projectionOverride,
  type Reach,
  type ReachLookup,
  type ReachNow,
} from "./projection-seam.ts";
import type { MemoryEvent, MemoryItem, Policy } from "./schema.ts";
import { storable } from "./text.ts";

type MemoryClass = MemoryItem["class"];

/** A projected row parsed and opened (crypto/sealed.ts, card E9.13). */
const parse = (db: Db, row: Row | undefined) => (row ? parseItem(db, row.body) : undefined);

const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ");

/** The readable scopes `actor` is a member of, sorted: the store is searched only in these. */
export function readableScopes(policy: Policy, actor: Actor): string[] {
  return [...new Set(actor.memberships.filter((s) => readableScope(policy, actor, s)))].sort();
}

/**
 * Every grant `to` that matches `actor` (policy/evaluate.ts grantMatches):
 * its id exactly, and `<prefix>*` for every prefix of it, the empty one and
 * the whole id included. None when the policy does not honour grants. A
 * prefix ends between two characters, never inside one: half of a character
 * outside the basic plane is no text a database takes (card GV72).
 */
export function grantHolders(policy: Policy, actor: Actor): string[] {
  if (!policy.read.honour_grants) return [];
  const out = new Set([actor.id, "*"]);
  let prefix = "";
  for (const character of actor.id) {
    prefix += character;
    out.add(`${prefix}*`);
  }
  return [...out];
}

/**
 * The FROM clause of the items `n` grant holders (the first `n` parameters)
 * are named on, as `g` (item_grants) and `i` (items): the grant index sought
 * by holder, then each item by its key. On Postgres each step is a lateral
 * subquery kept apart (OFFSET 0), so it is planned as an index seek per
 * holder and per item whatever the statistics say: without them (a log not
 * yet analysed), a holder list planned a scan of the grants and a hash join
 * scanning the items (review of card GV3, finding 2). SQLite seeks both as
 * written.
 */
export function granted(db: Db, n: number): string {
  if (db.dialect === "postgres")
    return `(VALUES ${Array.from({ length: n }, () => "(?)").join(", ")}) AS h(holder)
      CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder OFFSET 0) g
      CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i`;
  return `item_grants g JOIN items i ON i.id = g.item_id AND g.holder IN (${marks(n)})`;
}

/**
 * Card GV10: the clearance filter as a condition on the items `alias` names
 * (policy/clearance.ts ClearSql): the reader's own, or one whose partition
 * (scope level, class, stated level and category) it is cleared for. Empty
 * without a filter, so a read under a policy without clearance adds no
 * condition (its reach also selects the two label columns since the card,
 * which changes no row and no decision). A residual condition on rows the
 * scope or grant index already sought: the rows it drops are never returned
 * and no body of theirs is parsed, so a reach's statements, rows returned,
 * bodies and hashes do not move with items above its reader's clearance; the
 * index entries and pages the database visits to find and drop them do (the
 * measure card GV8 states for a withheld item in a reached scope).
 */
export function clearCond(
  db: Db,
  alias: string,
  clear: ClearSql | undefined,
): { sql: string; params: string[] } {
  if (clear === undefined) return { sql: "", params: [] };
  const p = alias === "" ? "" : `${alias}.`;
  return {
    sql: ` AND (${p}owner = ? OR ${clearedKey(db, p)})`,
    params: [clear.owner, JSON.stringify(clear.partitions)],
  };
}

/**
 * Whether the row `p` (an alias and a dot, or nothing) names lies in a
 * partition the reader is cleared for (ClearSql.partitions, one parameter):
 * its scope's level, class, stated level and stated category joined by |,
 * '' for a label absent, as policy/clearance.ts keys them.
 */
export function clearedKey(db: Db, p: string): string {
  const level =
    db.dialect === "postgres"
      ? `split_part(${p}scope, ':', 1)`
      : `CASE WHEN instr(${p}scope, ':') = 0 THEN ${p}scope ELSE substr(${p}scope, 1, instr(${p}scope, ':') - 1) END`;
  const key = `${level} || '|' || ${p}class || '|' || coalesce(${p}sensitivity, '') || '|' || coalesce(${p}category, '')`;
  return `(${key})${db.dialect === "postgres" ? ' COLLATE "C"' : ""} IN ${valueList(db)}`;
}

/** An item in a scope its reader may read, by its columns alone, until a read loads it whole. */
function columnsOnly(r: Row): MemoryItem {
  return {
    id: String(r.id),
    scope: String(r.scope),
    owner: String(r.owner),
    class: String(r.class),
    status: String(r.status),
    // Card GV10: the stated label (card GV9's columns, null on a version 1
    // record), which the clearance filter reads without the body.
    ...(r.sensitivity === null || r.sensitivity === undefined
      ? {}
      : { sensitivity: String(r.sensitivity) }),
    ...(r.category === null || r.category === undefined ? {} : { category: String(r.category) }),
  } as unknown as MemoryItem;
}

/**
 * The columns form of an item read whole (card GV51): the five columns
 * columnsOnly reads, in its order, from the item as the projection holds it
 * (its columns are projected from the body, card GV3).
 */
export function columnsOf(item: MemoryItem): MemoryItem {
  return columnsOnly(item as unknown as Row);
}

/** Ids compared as their code units: the order ORDER BY id gives an ASCII id on both backends. */
export const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The rows of item_counts of the scopes given, as a FROM clause, with their
 * parameters. On Postgres one text however many scopes there are, so that its
 * plan can be kept (card GV59d5): a seek of the counts' key for each scope of
 * a JSON array, apart from the rest whatever the statistics say.
 */
function countsOf(
  db: Pick<Db, "dialect">,
  scopes: readonly string[],
): { sql: string; params: string[] } {
  return db.dialect === "postgres"
    ? {
        sql: `jsonb_array_elements_text(CAST(? AS text)::jsonb) AS s(value) CROSS JOIN LATERAL (SELECT scope, class, sensitivity, category, n FROM item_counts WHERE scope = s.value COLLATE "C" OFFSET 0) c WHERE true`,
        params: [listOf(scopes)],
      }
    : { sql: `item_counts WHERE scope IN (${marks(scopes.length)})`, params: [...scopes] };
}

/** partitionsIn's statement and parameters (card GV21: a guard prefetches it); undefined for no scope. */
export function partitionsStatement(
  db: Pick<Db, "dialect">,
  scopes: readonly string[],
  clear: ClearSql | undefined,
): { sql: string; params: Param[] } | undefined {
  if (scopes.length === 0) return undefined;
  const cleared = clear === undefined ? "" : ` AND ${clearedKey(db as Db, "")}`;
  const counts = countsOf(db, scopes);
  return {
    sql: `SELECT scope, class, sensitivity, category FROM ${counts.sql}${cleared} ORDER BY scope, class, sensitivity, category`,
    params: [...counts.params, ...(clear === undefined ? [] : [JSON.stringify(clear.partitions)])],
  };
}

/**
 * The partitions `scopes` hold (card GV10's fix pass, after card GV51), for a
 * guard on the text index: read from item_counts, keyed by scope, class,
 * status, stated level and stated category since migration 21, a seek of its
 * key and a row per partition and status, never an item ('' a label
 * absent). Under clearance only the partitions `clear` names, in the
 * statement, so the rows read never move with a partition of items above
 * the reader's clearance.
 */
export function partitionsIn(
  db: Db,
  scopes: readonly string[],
  clear: ClearSql | undefined,
): Partitioned[] {
  const statement = partitionsStatement(db, scopes, clear);
  if (statement === undefined) return [];
  const seen = new Map<string, Partitioned>();
  for (const r of db.prepare(statement.sql).all(...statement.params)) {
    const p = {
      scope: String(r.scope),
      class: String(r.class),
      ...(r.sensitivity === "" || r.sensitivity === null
        ? {}
        : { sensitivity: String(r.sensitivity) }),
      ...(r.category === "" || r.category === null ? {} : { category: String(r.category) }),
    } as Partitioned;
    seen.set(JSON.stringify([p.scope, p.class, p.sensitivity ?? "", p.category ?? ""]), p);
  }
  return [...seen.values()];
}

/**
 * The active items counted by scope, class and stated label (card GV59d4): a
 * row of `item_counts` for each partition that holds any, never an item. For
 * a count over every item that judges those columns alone.
 */
export function labelledCounts(
  db: Db,
): (Pick<MemoryItem, "scope" | "class" | "owner" | "status"> &
  Partial<Pick<MemoryItem, "sensitivity" | "category">> & { n: number })[] {
  return db
    .prepare(
      "SELECT scope, class, sensitivity, category, n FROM item_counts WHERE status = 'active' ORDER BY scope, class, sensitivity, category",
    )
    .all()
    .map((r) => ({
      scope: String(r.scope),
      class: String(r.class) as MemoryClass,
      owner: "",
      status: "active" as const,
      ...(r.sensitivity === "" || r.sensitivity === null
        ? {}
        : { sensitivity: String(r.sensitivity) as NonNullable<MemoryItem["sensitivity"]> }),
      ...(r.category === "" || r.category === null ? {} : { category: String(r.category) }),
      n: Number(r.n),
    }));
}

/**
 * The reader's own items in `scopes` in a partition it is not cleared for as
 * another's reader (card GV10's fix pass), columns only: one seek of the
 * owner index (migration 21), the condition in the statement, so the rows
 * read are the reader's own, whatever else the scopes hold. A guard on the
 * text index matches them over their content, since their partitions'
 * postings hold others' items it may not read.
 */
export function ownUncleared(db: Db, clear: ClearSql, scopes: readonly string[]): MemoryItem[] {
  if (scopes.length === 0) return [];
  return db
    .prepare(
      `SELECT id, scope, owner, class, status, sensitivity, category FROM items WHERE owner = ? AND scope IN (${marks(scopes.length)}) AND NOT ${clearedKey(db, "")} ORDER BY id`,
    )
    .all(clear.owner, ...scopes, JSON.stringify(clear.partitions))
    .map(columnsOnly);
}

/**
 * The items of the readable member `scopes`, columns only, in id order: a
 * seek of the scope index (card GV3). Card GV51 reads them apart from the
 * granted rows, so a scope's rows can be kept and shared between askers
 * (plane/principal.ts, its slices). Under clearance (card GV10) only the
 * rows `clear` names, in the statement.
 */
export function columnRows(db: Db, scopes: readonly string[], clear?: ClearSql): MemoryItem[] {
  if (scopes.length === 0) return [];
  // Card GV10: the stated label too, which the clearance filter reads without
  // the body, and under clearance only the rows the reader is cleared for.
  const own = clearCond(db, "", clear);
  return db
    .prepare(
      `SELECT id, scope, owner, class, status, sensitivity, category FROM items WHERE scope IN (${marks(scopes.length)})${own.sql} ORDER BY id`,
    )
    .all(...scopes, ...own.params)
    .map(columnsOnly);
}

/**
 * The items a grant matching `actor` names outside its readable member
 * `scopes`, whole, each once, in id order: the grant index joined to the
 * item's key (card GV3; an item two matching grants name comes twice, next
 * to each other, and is kept once). With `onlyIn` (card GV8's narrowing,
 * reachRows), those in the scopes it names instead, which are none of the
 * readable member scopes.
 */
export function grantedRows(
  db: Db,
  policy: Policy,
  actor: Actor,
  scopes: readonly string[],
  onlyIn?: readonly string[],
  clear?: ClearSql,
): MemoryItem[] {
  if (onlyIn !== undefined && onlyIn.length === 0) return [];
  const holders = grantHolders(policy, actor);
  if (holders.length === 0) return [];
  const filter =
    onlyIn !== undefined
      ? { sql: ` WHERE i.scope IN (${marks(onlyIn.length)})`, params: onlyIn }
      : scopes.length > 0
        ? { sql: ` WHERE i.scope NOT IN (${marks(scopes.length)})`, params: scopes }
        : { sql: clear === undefined ? "" : " WHERE 1 = 1", params: [] };
  // Card GV10: under clearance only the granted items the reader is cleared for.
  const viaGrant = clearCond(db, "i", clear);
  const out: MemoryItem[] = [];
  let last: string | undefined;
  for (const r of db
    .prepare(
      `SELECT i.id, i.body FROM ${granted(db, holders.length)}${filter.sql}${viaGrant.sql} ORDER BY i.id`,
    )
    .all(...holders, ...filter.params, ...viaGrant.params)) {
    const id = String(r.id);
    if (id === last) continue;
    last = id;
    out.push(parseItem(db, r.body));
  }
  return out;
}

/**
 * Two lists in id order merged into one in id order (card GV51): the member
 * scopes' columns and the granted rows, which share no id (a granted row is
 * outside every readable member scope), so the result is the reach in the
 * order ORDER BY id gives it.
 */
export function mergeById(a: readonly MemoryItem[], b: readonly MemoryItem[]): MemoryItem[] {
  if (b.length === 0) return [...a];
  if (a.length === 0) return [...b];
  const out: MemoryItem[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const x = a[i] as MemoryItem;
    const y = b[j] as MemoryItem;
    if (byCode(x.id, y.id) <= 0) {
      out.push(x);
      i++;
    } else {
      out.push(y);
      j++;
    }
  }
  for (; i < a.length; i++) out.push(a[i] as MemoryItem);
  for (; j < b.length; j++) out.push(b[j] as MemoryItem);
  return out;
}

/**
 * Many lists in id order merged into one (card GV51's final review, closed
 * by card GV53): merged in pairs, round by round, so each row is copied once
 * a round, about log2(lists) times, where folding them into one list in turn
 * copied the list built so far once per list (lists times rows).
 */
export function mergeAllById(lists: readonly (readonly MemoryItem[])[]): MemoryItem[] {
  let round = lists.filter((l) => l.length > 0);
  if (round.length === 0) return [];
  while (round.length > 1) {
    const next: (readonly MemoryItem[])[] = [];
    for (let i = 0; i < round.length; i += 2) {
      const b = round[i + 1];
      next.push(
        b === undefined
          ? (round[i] as readonly MemoryItem[])
          : mergeById(round[i] as readonly MemoryItem[], b),
      );
    }
    round = next;
  }
  return [...(round[0] as readonly MemoryItem[])];
}

/**
 * The reach's rows, each item once, in id order: columns only for the
 * readable member scopes' items, whole for a grant's. What a principal
 * snapshot holds (card GV4, plane/principal.ts). Card GV51 reads the two
 * parts by their two index seeks and merges them, where card GV3 read them
 * as one union ordered by the database: the same rows in the same order.
 * Narrowed to the scopes `within` names (card GV8): the member scopes among
 * them by the scope index, and the items a grant names in the rest.
 */
export function reachRows(
  db: Db,
  policy: Policy,
  actor: Actor,
  within?: readonly string[],
  clear?: ClearSql,
): MemoryItem[] {
  const readable = readableScopes(policy, actor);
  const scopes = within === undefined ? readable : readable.filter((s) => within.includes(s));
  const elsewhere =
    within === undefined
      ? undefined
      : [...new Set(within)].filter((s) => !readable.includes(s)).sort();
  // Card GV10: under clearance both seeks carry the clearance condition.
  const rows = mergeById(
    columnRows(db, scopes, clear),
    grantedRows(db, policy, actor, scopes, elsewhere, clear),
  );
  primeRows(rows, { granted: rows.filter((i) => i.content !== undefined) });
  return rows;
}

/**
 * What card GV51 keeps beside each reach row list, computed once: whether
 * its ids are in code-unit order (true of every list the projection gives,
 * whose ids are UUIDs), so an id is found by a binary search, and its
 * granted rows, the rows held whole (a grant's, outside every readable member
 * scope). Kept per list, so a principal snapshot served again reuses it.
 */
interface RowsInfo {
  sorted: boolean;
  granted: readonly MemoryItem[];
}

const ROWS_INFO = new WeakMap<readonly MemoryItem[], RowsInfo>();

/** Records what a caller already knows of `rows` (principal.ts, reachRows), so nothing reads it again. */
export function primeRows(rows: readonly MemoryItem[], info: { granted: readonly MemoryItem[] }) {
  if (!ROWS_INFO.has(rows))
    ROWS_INFO.set(rows, { sorted: inCodeOrder(rows), granted: info.granted });
}

function inCodeOrder(rows: readonly MemoryItem[]): boolean {
  for (let i = 1; i < rows.length; i++)
    if (!((rows[i - 1] as MemoryItem).id < (rows[i] as MemoryItem).id)) return false;
  return true;
}

function rowsInfo(rows: readonly MemoryItem[]): RowsInfo {
  let info = ROWS_INFO.get(rows);
  if (info === undefined) {
    info = { sorted: inCodeOrder(rows), granted: rows.filter((i) => i.content !== undefined) };
    ROWS_INFO.set(rows, info);
  }
  return info;
}

/** The row under `id` in `rows`, in code-unit order, by a binary search; undefined if none. */
function found(rows: readonly MemoryItem[], id: string): MemoryItem | undefined {
  let lo = 0;
  let hi = rows.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const row = rows[mid] as MemoryItem;
    if (row.id === id) return row;
    if (row.id < id) lo = mid + 1;
    else hi = mid - 1;
  }
  return undefined;
}

/**
 * Work a handle's reaches did under the log's lock (card GV51), counted:
 * `materialised`, the rows copied into a reach's id-ordered `live` list,
 * which a read builds only when it asks for it; and `judged`, the members a
 * guard's audience looked at (card GV34, policy/audience.ts audienceReach).
 * In process only.
 */
export interface ReachWork {
  materialised: number;
  judged: number;
}

const WORK = new WeakMap<Db, ReachWork>();

/** A handle's counted reach work (ReachWork). */
export function reachWork(db: Db): ReachWork {
  let w = WORK.get(db);
  if (w === undefined) {
    w = { materialised: 0, judged: 0 };
    WORK.set(db, w);
  }
  return w;
}

/** The projected items under `ids`, whole, as they stand now: one seek of the key per id. */
export function itemsById(db: Db, ids: readonly string[]): Map<string, MemoryItem> {
  const out = new Map<string, MemoryItem>();
  if (ids.length === 0) return out;
  for (const r of db.prepare(itemsByIdsSql(db, ["id", "body"])).all(listOf(new Set(ids))))
    out.set(String(r.id), parseItem(db, r.body));
  return out;
}

/**
 * The projected item under `id`, whole, only if `actor` reaches it (a scope it
 * may read as a member, or a grant naming one of its holders), else undefined
 * whether held or not (card GV8): one seek of the key, its reach judged in
 * the statement by the grant index, so an id out of the reader's reach
 * returns no row, held or never held. What a read by id, and a guard over
 * candidates, shows of an id a returned item's lineage names (plane/read.ts;
 * visible.ts idShownTo shows only an item in reach).
 */
export function itemInReach(
  db: Db,
  policy: Policy,
  actor: Actor,
  id: string,
): MemoryItem | undefined {
  const list = valueList(db);
  const row = db
    .prepare(
      `SELECT body FROM items WHERE id = ? AND (scope IN ${list} OR EXISTS (SELECT 1 FROM item_grants g WHERE g.item_id = items.id AND g.holder IN ${list}))`,
    )
    .get(id, listOf(readableScopes(policy, actor)), listOf(grantHolders(policy, actor)));
  return parse(db, row);
}

/**
 * The projected items whose scope is `scope` now, whole, in id order: a seek
 * of the scope index (items_scope), never a read of the whole projection
 * (card GV49; the store's adoption reads its scope's items so).
 */
export function projectedInScope(db: Db, scope: string): MemoryItem[] {
  return db
    .prepare("SELECT body FROM items WHERE scope = ? ORDER BY id")
    .all(scope)
    .map((r) => parseItem(db, r.body));
}

/** The projected items `actor` reaches, whole, in id order (card GV3). */
export function reachableItems(db: Db, policy: Policy, actor: Actor): MemoryItem[] {
  const rows = reachRows(db, policy, actor);
  const whole = itemsById(
    db,
    rows.filter((i) => i.content === undefined).map((i) => i.id),
  );
  return rows.map((i) => (i.content === undefined ? (whole.get(i.id) as MemoryItem) : i));
}

/**
 * How many projected items `actor` reaches, from the projection's counts:
 * the items of its readable member scopes summed from `item_counts`, and the
 * items outside them a matching grant names, by the grant index. One
 * statement; no item is read.
 *
 * Card GV10's fix pass: under clearance, the items of the readable scopes
 * are the sum of the counts of the partitions there the reader is cleared
 * for (`item_counts` by label, migration 21), and the reader's own items in
 * the others, sought by the owner index: the rows visited are those
 * partitions' counts and the reader's own items, never a scope's items, so a
 * read by id or a guard over candidates does no more work for a scope that
 * holds more (the first build counted the scope's items).
 */
export function reachableCount(db: Db, policy: Policy, actor: Actor, clear?: ClearSql): number {
  const scopes = readableScopes(policy, actor);
  const holders = grantHolders(policy, actor);
  const viaGrant = clearCond(db, "i", clear);
  const inScopes = scopesCount(db, scopes, clear);
  const grantWhere =
    scopes.length > 0
      ? ` WHERE i.scope NOT IN (${marks(scopes.length)})`
      : clear === undefined
        ? ""
        : " WHERE 1 = 1";
  const viaGrants =
    holders.length === 0
      ? "0"
      : `(SELECT count(DISTINCT i.id) FROM ${granted(db, holders.length)}${grantWhere}${viaGrant.sql})`;
  if (scopes.length === 0 && holders.length === 0) return 0;
  const row = db
    .prepare(`SELECT ${inScopes.sql} + ${viaGrants} AS n`)
    .get(
      ...inScopes.params,
      ...holders,
      ...(holders.length > 0 ? [...scopes, ...viaGrant.params] : []),
    );
  return Number(row?.n ?? 0);
}

/** The items of the readable member `scopes` as reachableCount counts them: an expression and its parameters. */
export function scopesCount(
  db: Db,
  scopes: readonly string[],
  clear: ClearSql | undefined,
): { sql: string; params: string[] } {
  if (scopes.length === 0) return { sql: "0", params: [] };
  const counts = countsOf(db, scopes);
  // The reader's own items there, by the owner index's two columns: on
  // Postgres a seek a scope, so none it owns elsewhere is visited.
  const own =
    db.dialect === "postgres"
      ? {
          sql: `jsonb_array_elements_text(CAST(? AS text)::jsonb) AS s(value) CROSS JOIN LATERAL (SELECT scope, class, sensitivity, category FROM items WHERE scope = s.value COLLATE "C" AND owner = CAST(? AS text) COLLATE "C" OFFSET 0) i WHERE true`,
          params: [listOf(scopes), clear?.owner ?? ""],
        }
      : {
          sql: `items WHERE owner = ? AND scope IN (${marks(scopes.length)})`,
          params: [clear?.owner ?? "", ...scopes],
        };
  if (clear === undefined)
    return { sql: `(SELECT coalesce(sum(n), 0) FROM ${counts.sql})`, params: counts.params };
  return {
    sql: `((SELECT coalesce(sum(n), 0) FROM ${counts.sql} AND ${clearedKey(db, "")}) + (SELECT count(*) FROM ${own.sql} AND NOT ${clearedKey(db, "")}))`,
    params: [
      ...counts.params,
      JSON.stringify(clear.partitions),
      ...own.params,
      JSON.stringify(clear.partitions),
    ],
  };
}

/**
 * Whether a grant on the item `id` names (a column) names one of the holders
 * a JSON array lists, as a condition (card GV34). On Postgres each holder is a
 * lateral seek of the grant index kept apart, so the planner never hashes the
 * grants, whatever the statistics say (as plane/withhold-table.ts).
 */
export function grantNames(db: Db, id: string): string {
  return db.dialect === "postgres"
    ? `EXISTS (SELECT 1 FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS x(holder)
        CROSS JOIN LATERAL (SELECT 1 FROM item_grants WHERE holder = x.holder COLLATE "C" AND item_id = ${id} OFFSET 0) y)`
    : `EXISTS (SELECT 1 FROM item_grants x WHERE x.item_id = ${id} AND x.holder IN ${valueList(db)})`;
}

/**
 * The grants of the item `i` names, as the projection holds them, a JSON
 * array of { to, class, expires } (card GV34): a seek of the grants' key for
 * each item returned.
 */
export function grantsOf(db: Db): string {
  return db.dialect === "postgres"
    ? "(SELECT json_agg(json_build_object('to', x.holder, 'class', x.class, 'expires', x.expires)) FROM item_grants x WHERE x.item_id = i.id)::text"
    : "(SELECT json_group_array(json_object('to', x.holder, 'class', x.class, 'expires', x.expires)) FROM item_grants x WHERE x.item_id = i.id)";
}

/** An item by its columns and its grants, no body read: what a grant's class and expiry are judged on. */
export function columnsAndGrants(r: Row): MemoryItem {
  const held = JSON.parse(String(r.grants ?? "[]")) as {
    to: string;
    class: string | null;
    expires: string | null;
  }[];
  return {
    ...columnsOnly(r),
    grants: held.map((g) => ({
      to: g.to,
      mode: "read",
      ...(g.class === null ? {} : { class: g.class }),
      ...(g.expires === null ? {} : { expires: g.expires }),
    })),
  } as MemoryItem;
}

/**
 * The items outside the scopes every member of `audience` reads that a guard
 * naming it could return for `actor` (card GV34), whole, or by their columns
 * and grants where only their number is asked (`form`), each once, in id
 * order: those the actor reaches (a scope it reads, or a grant on it) that a
 * witness of the audience is granted (policy/audience.ts), since an item there
 * needs a grant for every member who does not read its scope. The grant index
 * sought by the witnesses' holders, then each item by its key, the actor's
 * reach and clearance judged in the statement: no other item of those scopes
 * is read, and an item out of the actor's reach returns no row, though the
 * index entries of the witnesses' grants on such items are visited (stated in
 * plane/guard.ts). Whether every member is granted it is judged on its
 * grants. A row for each grant of such an item that names a witness: this is
 * what an audience's work grows with (audience-work.test.ts).
 */
function grantedToAudience(
  db: Db,
  policy: Policy,
  actor: Actor,
  audience: AudienceReach,
  clear: ClearSql | undefined,
  form: "whole" | "columns",
): MemoryItem[] {
  if (audience.witnesses.length === 0) return [];
  const holders = [...new Set(audience.witnesses.flatMap((w) => grantHolders(policy, w)))];
  const list = valueList(db);
  // Holders are one parameter: a witness has one for each prefix of its id.
  // Both backends drive the join from them, whatever the statistics say.
  const from =
    db.dialect === "postgres"
      ? `jsonb_array_elements_text(CAST(? AS text)::jsonb) AS h(holder)
      CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder COLLATE "C" OFFSET 0) g
      CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i`
      : `json_each(?) AS h CROSS JOIN item_grants AS g ON g.holder = h.value
      CROSS JOIN items AS i ON i.id = g.item_id`;
  const own = clearCond(db, "i", clear);
  const out: MemoryItem[] = [];
  let last: string | undefined;
  for (const r of db
    .prepare(
      `SELECT ${form === "whole" ? "i.id, i.body" : `i.id, i.scope, i.owner, i.class, i.status, i.sensitivity, i.category, ${grantsOf(db)} AS grants`} FROM ${from}
       WHERE i.scope NOT IN ${list} AND (i.scope IN ${list} OR ${grantNames(db, "i.id")})${own.sql} ORDER BY i.id`,
    )
    .all(
      listOf(holders),
      listOf(audience.everyone),
      listOf(readableScopes(policy, actor)),
      listOf(grantHolders(policy, actor)),
      ...own.params,
    )) {
    const id = String(r.id);
    if (id === last) continue;
    last = id;
    out.push(form === "whole" ? parseItem(db, r.body) : columnsAndGrants(r));
  }
  return out;
}

/**
 * How many items outside the scopes every member of an audience reads its
 * guard reaches (card GV34), where nothing but their number is asked (a guard
 * over candidates): judged on the projection's columns and grants, so no
 * body is parsed under the log's lock, but one a facet withhold could cover
 * (card GV49), read whole.
 */
function outsideCount(
  db: Db,
  policy: Policy,
  actor: Actor,
  heard: Heard,
  clear: ClearSql | undefined,
): number {
  const rows = grantedToAudience(db, policy, actor, heard.audience, clear, "columns");
  const whole =
    heard.held === undefined ? undefined : itemsById(db, wantedWhole(rows, actor, heard.held));
  return rows.filter((i) => !heard.kept(actor, whole?.get(i.id) ?? i)).length;
}

/**
 * The items `actor` reaches in the scopes every member of `audience` reads
 * that a recipient owns and only its owning them admits (card GV34): above
 * the lowest clearance among the recipients, within the lowest among the
 * others (AudienceReach.clear). Columns only: a seek of the owner index for
 * each such recipient, at most one a category, none without the filter.
 */
function ownedAbove(
  db: Db,
  policy: Policy,
  actor: Actor,
  audience: AudienceReach,
  clear: ClearSql | undefined,
): MemoryItem[] {
  const low = audience.clear;
  if (low === undefined || low.owners.length === 0 || audience.everyone.length === 0) return [];
  const list = valueList(db);
  const own = clearCond(db, "", clear);
  return db
    .prepare(
      `SELECT id, scope, owner, class, status, sensitivity, category FROM items WHERE owner IN (${marks(low.owners.length)}) AND scope IN ${list} AND NOT ${clearedKey(db, "")} AND (scope IN ${list} OR ${grantNames(db, "items.id")})${own.sql} ORDER BY id`,
    )
    .all(
      ...low.owners,
      listOf(audience.everyone),
      JSON.stringify(low.partitions),
      listOf(readableScopes(policy, actor)),
      listOf(grantHolders(policy, actor)),
      ...own.params,
    )
    .map(columnsOnly)
    .filter((i) => audience.clears(i));
}

/**
 * How many items a guard by `actor` naming an audience reaches (card GV34),
 * for the read event's out-of-reach count: in the scopes every recipient
 * reads, the projection's counts of the partitions all are cleared for; in
 * the scopes every member reads and the actor does not, those a grant to the
 * actor names, counted by the grant index; `own`, the items only their owner
 * among the recipients is admitted by (ownedAbove); `outside`, those outside
 * the scopes every member reads (grantedToAudience, as judged); less what a
 * withhold keeps, read among its persons' items there alone, as
 * reachedUnwithheld reads them. No item is read for the first two.
 */
function heardCount(
  db: Db,
  policy: Policy,
  actor: Actor,
  heard: Heard,
  outside: number,
  own: readonly MemoryItem[],
  clear: ClearSql | undefined,
): number {
  const { audience, held } = heard;
  const reads = new Set(readableScopes(policy, actor));
  const both = audience.everyone.filter((s) => reads.has(s));
  const apart = audience.everyone.filter((s) => !reads.has(s));
  const low = audience.clear;
  const key = low === undefined ? [] : [JSON.stringify(low.partitions)];
  const within = (alias: string) => (low === undefined ? "" : ` AND ${clearedKey(db, alias)}`);
  let n = outside + own.length;
  if (both.length > 0)
    n += Number(
      db
        .prepare(
          `SELECT coalesce(sum(n), 0) AS n FROM item_counts WHERE scope IN (${marks(both.length)})${within("")}`,
        )
        .get(...both, ...key)?.n ?? 0,
    );
  const holders = grantHolders(policy, actor);
  if (apart.length > 0 && holders.length > 0)
    n += Number(
      db
        .prepare(
          `SELECT count(DISTINCT i.id) AS n FROM ${granted(db, holders.length)} WHERE i.scope IN (${marks(apart.length)})${within("i.")}`,
        )
        .get(...holders, ...apart, ...key)?.n ?? 0,
    );
  const persons = held?.persons;
  const scopes = persons === undefined ? [] : audience.everyone.filter((s) => persons.has(s));
  if (held === undefined || scopes.length === 0) return n;
  const rows = reachRows(db, policy, actor, scopes, clear);
  const whole = itemsById(db, wantedWhole(rows, actor, held));
  return n - rows.filter((i) => audience.clears(i) && held(actor, whole.get(i.id) ?? i)).length;
}

/**
 * What a guard naming an audience reaches (card GV34): `now`, the actor's
 * own, less what `heard` keeps. An item in a scope every member reads is
 * decided by its columns (a facet withhold could cover it: whole, as card
 * GV49); any other only when grantedToAudience found it, so no item a member
 * does not reach is read, and nothing is judged item by item over the reach.
 * On the lookup (nothing withheld, no clearance filter) no list is built and
 * the count is the projection's; where `now` is a list already, the list is
 * narrowed.
 */
export function heardNow(
  db: Db,
  policy: Policy,
  actor: Actor,
  now: ReachNow,
  heard: Heard,
  clear: ClearSql | undefined,
): ReachNow {
  const { audience, held, kept } = heard;
  const outside = new Map(
    grantedToAudience(db, policy, actor, audience, clear, "whole")
      .filter((i) => !kept(actor, i))
      .map((i) => [i.id, i] as const),
  );
  const reads = readableScopes(policy, actor);
  const scopes = reads.filter((s) => audience.readsAll(s));
  const low =
    audience.clear === undefined
      ? undefined
      : { owner: actor.id, partitions: [...audience.clear.partitions] };
  const rest = {
    whole: (ids: readonly string[]) => now.whole(ids),
    current: (id: string) => now.current(id),
    restate: (searched: Match | undefined, text: string | undefined) => now.restate(searched, text),
  };
  const base = now.lookup;
  if (base === undefined) {
    const listed = now.live;
    const wide = listed.filter((i) => audience.readsAll(i.scope));
    const whole = held === undefined ? undefined : now.whole(wantedWhole(wide, actor, held));
    const live = listed.filter((i) =>
      audience.readsAll(i.scope) ? !kept(actor, whole?.get(i.id) ?? i) : outside.has(i.id),
    );
    const cleared = new Set(low?.partitions);
    const owners = new Set(audience.clear?.owners);
    return {
      ...rest,
      live,
      outOfReach: now.outOfReach + listed.length - live.length,
      index: {
        scopes,
        clear: low,
        own:
          owners.size === 0
            ? []
            : live.filter((i) => owners.has(i.owner) && !cleared.has(clearPartition(i))),
      },
    };
  }
  const readSet = new Set(reads);
  const admits = (i: MemoryItem): boolean =>
    audience.readsAll(i.scope) ? !kept(actor, i) : outside.has(i.id);
  const admitted = (i: MemoryItem | undefined): MemoryItem | undefined =>
    i !== undefined && admits(i) ? i : undefined;
  const own = ownedAbove(db, policy, actor, audience, clear);
  const heardHits = (hits: HitLookup): HitLookup => ({
    ...hits,
    get: (id) => admitted(hits.get(id)),
    some: (ids) => hits.some(ids).filter(admits),
    // By their columns, but for one a facet withhold could cover (card
    // GV49), which is judged whole.
    among: (rows) => {
      const near = hits.among(rows);
      const whole = held === undefined ? undefined : now.whole(wantedWhole(near, actor, held));
      return near.filter((i) => admits(whole?.get(i.id) ?? i));
    },
    byContent: (within, examined) => {
      const found = hits.byContent(within, examined);
      return {
        items: [
          ...found.items.filter((i) => audience.readsAll(i.scope) && !kept(actor, i)),
          ...[...outside.values()].filter((i) => !within.includes(i.scope)),
          ...hits.some(own.map((o) => o.id)).filter(admits),
        ],
        late: found.late,
      };
    },
  });
  const size = heardCount(db, policy, actor, heard, outside.size, own, clear);
  const hits = now.hits;
  return {
    ...rest,
    // Card GV59d1: a guard on the text index, narrowed the same way.
    ...(hits === undefined ? {} : { hits: heardHits(hits) }),
    get live() {
      return now.live.filter((i) => admitted(i) !== undefined);
    },
    outOfReach: now.outOfReach + base.size - size,
    lookup: {
      get: (id) => admitted(base.get(id)),
      size,
      // Reached by a grant to the actor in a scope every member reads, and
      // the items of any other scope the audience is granted.
      outside: (within) =>
        [
          ...base.outside(readSet).filter((i) => audience.readsAll(i.scope) && !kept(actor, i)),
          ...outside.values(),
        ].filter((i) => !within.has(i.scope)),
    },
    index: { scopes, clear: low, own },
  };
}

/** projectedTotal's statement (card GV21: a guard prefetches it). */
export const PROJECTED_TOTAL_SQL = "SELECT items FROM projection_head WHERE k = 0";

/** The projected items in all, from the projection's head (card GV3). */
export function projectedTotal(db: Db): number {
  return Number(db.prepare(PROJECTED_TOTAL_SQL).get()?.items ?? 0);
}

/** The seq of the log's last event, or -1 for an empty log. */
function lastSeqOf(db: Db): number {
  const row = db.prepare("SELECT coalesce(max(seq), -1) AS seq FROM events").get();
  return Number(row?.seq ?? -1);
}

/** Events a page of the second look, or of an item's history, reads at a time. */
const PAGE = 500;

/** A page of the events after a seq, by its key (namedAfter; card GV21: a guard prefetches the first). */
export const NAMED_AFTER_SQL = `SELECT seq, item_id FROM events WHERE seq > ? ORDER BY seq LIMIT ${PAGE}`;

/**
 * The ids the events after `seq` name, each once, in the order first named:
 * a range of the events' key, a page at a time (review of card GV3, finding
 * 2: a `DISTINCT item_id` read the whole of an index of the events).
 */
function namedAfter(db: Db, seq: number): string[] {
  const out = new Set<string>();
  const page = db.prepare(NAMED_AFTER_SQL);
  for (let after = seq; ; ) {
    const rows = page.all(after);
    for (const r of rows)
      if (r.item_id !== null && r.item_id !== undefined) out.add(String(r.item_id));
    if (rows.length < PAGE) break;
    after = Number(rows[rows.length - 1]?.seq);
  }
  return [...out];
}

/**
 * Card GV51: namedAfter's ids, with how many events were read for them,
 * read a page at a time while at most `max` events have been read; undefined
 * once more have (a carry then reads the reach whole instead,
 * plane/principal.ts).
 */
export function namedAfterWithin(
  db: Db,
  seq: number,
  max: number,
): { ids: string[]; read: number } | undefined {
  const out = new Set<string>();
  const page = db.prepare(
    `SELECT seq, item_id FROM events WHERE seq > ? ORDER BY seq LIMIT ${PAGE}`,
  );
  let read = 0;
  for (let after = seq; ; ) {
    const rows = page.all(after);
    read += rows.length;
    if (read > max) return undefined;
    for (const r of rows)
      if (r.item_id !== null && r.item_id !== undefined) out.add(String(r.item_id));
    if (rows.length < PAGE) break;
    after = Number(rows[rows.length - 1]?.seq);
  }
  return { ids: [...out], read };
}

/**
 * The content of item `id` as the projection held it when the log's last
 * event was `seq` (absent: not projected then): that of the last allowed
 * write, update or promotion of it at or before `seq`, unless an erasure of it
 * came after that one. A retirement changes no content. Read from the item's
 * own events, newest first, by the events' item index. An event whose content
 * an erasure since redacted gives its redacted content: the projection then
 * held what the log no longer keeps (docs/log, card GV3's decision on the
 * second look).
 */
export function contentAt(db: Db, id: string, seq: number): MemoryItem["content"] | undefined {
  const page = db.prepare(
    `SELECT seq, body FROM events WHERE item_id = ? AND seq <= ? ORDER BY seq DESC LIMIT 20`,
  );
  for (let upTo = seq; upTo >= 0; ) {
    const rows = page.all(id, upTo);
    for (const r of rows) {
      const e = JSON.parse(String(r.body)) as MemoryEvent;
      if (erases(e)) return undefined;
      if (e.decision === "allow" && CHANGES_ITEM.has(e.op) && e.item)
        return openItem(db, e.item).content;
    }
    if (rows.length < 20) return undefined;
    upTo = Number(rows[rows.length - 1]?.seq) - 1;
  }
  return undefined;
}

const byId = (a: MemoryItem, b: MemoryItem) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * The ids of `items` held by their columns alone that `withheld` needs whole
 * to decide for `reader` (card GV49): those its facet rows could cover, or
 * every one when the predicate does not say.
 */
function wantedWhole(items: readonly MemoryItem[], reader: Actor, withheld: Withheld): string[] {
  const needs = withheld.needsContent;
  return items
    .filter((i) => i.content === undefined && (needs === undefined || needs(reader, i)))
    .map((i) => i.id);
}

/** The items containing a query term, each with the share of the terms it contains (plane/read.ts). */
export function termShare(
  items: readonly Pick<MemoryItem, "id" | "content">[],
  terms: readonly string[],
): Map<string, number> {
  const share = new Map<string, number>();
  for (const item of items) {
    const body = (
      typeof item.content === "string" ? item.content : JSON.stringify(item.content)
    ).toLowerCase();
    const matched = terms.filter((t) => body.includes(t)).length;
    if (matched > 0) share.set(item.id, matched / terms.length);
  }
  return share;
}

/** Snapshots read before the lock is taken, and found inconsistent, before the snapshot is read under it. */
const SNAPSHOT_TRIES = 2;

/**
 * Runs `fn`, which only reads, against one consistent state of the log (card
 * GV51, closing card GV6's finding on the lock's fallbacks): on the handle's
 * read snapshot (Db.snapshot) where it has one, so a reach read again after
 * the log moved under its optimistic reads waits for no writer; under the
 * log's lock otherwise, and inside a transaction, where a snapshot is refused
 * (SnapshotUseError) and the transaction already reads one state. `left`,
 * a guard's time left (card GV7's review, its second finding), bounds the
 * wait for the lock in that fallback alone (db.ts boundedTransaction), read
 * only then; its running out throws DbLockWaitError. A read snapshot waits
 * for no writer, so it reads no time.
 */
export function consistently<T>(db: Db, fn: () => T, left?: () => number): T {
  if (db.snapshot !== undefined)
    try {
      return db.snapshot(fn);
    } catch (e) {
      if (!(e instanceof SnapshotUseError)) throw e;
    }
  return boundedTransaction(db, fn, left);
}

/**
 * The reader's reach as the projection's indexes give it (card GV3). The
 * snapshot is the reach as the log stood at its last event `seq`: the log's
 * last event is read before and after the reach, and, if an event committed
 * in between, the reach is read again, and at last under the log's lock, so
 * no event the reach may or may not have seen is mistaken for one after it.
 * Under the lock the projection is read again only where an event after
 * `seq` named an item (every change to an item is an event naming it,
 * events.ts project): those items are read as they stand now, the rest of
 * the snapshot stands. A body is read only when the read asks for the item.
 */
class IndexedReach implements Reach {
  readonly items: readonly MemoryItem[];
  readonly #db: Db;
  readonly #policy: Policy;
  readonly #actor: Actor;
  readonly #seq: number;
  readonly #clear: ClearSql | undefined;
  readonly #at = new Map<string, MemoryItem["content"] | undefined>();
  readonly #hash = new Map<string, string | undefined>();
  /** Items read whole at the snapshot, unchanged since it: what the lock's look reuses. */
  readonly #whole = new Map<string, MemoryItem>();
  #held: Map<string, MemoryItem> | undefined;

  /**
   * `given`, when supplied, is the reach already read as the log stood at its
   * event `seq` (a principal snapshot whose key holds at `seq`, card GV4):
   * nothing is read again, and the lock's second look reads the events after
   * `seq`, as for a reach read here.
   */
  constructor(
    db: Db,
    policy: Policy,
    actor: Actor,
    given?: { seq: number; items: readonly MemoryItem[] },
    clear?: ClearSql,
    left?: () => number,
  ) {
    this.#db = db;
    this.#clear = clear;
    this.#policy = policy;
    this.#actor = actor;
    let read: { seq: number; items: readonly MemoryItem[] } | undefined = given;
    for (let i = 0; i < SNAPSHOT_TRIES && read === undefined; i++) {
      const seq = lastSeqOf(db);
      const items = reachRows(db, policy, actor, undefined, clear);
      if (lastSeqOf(db) === seq) read = { seq, items };
    }
    // Card GV7's review: a guard's deadline bounds the wait for the lock
    // when this falls back to it (`left`); a read snapshot waits for none.
    read ??= consistently(
      db,
      () => ({ seq: lastSeqOf(db), items: reachRows(db, policy, actor, undefined, clear) }),
      left,
    );
    this.#seq = read.seq;
    this.items = read.items;
  }

  /** Contents at the snapshot: a row unchanged since is read as it stands, a changed one from its events. */
  contents(ids: readonly string[]): ReadonlyMap<string, MemoryItem["content"]> {
    const want = [...new Set(ids)].filter((id) => !this.#at.has(id));
    if (want.length === 0) return this.#picked(ids);
    // Card GV51: a row found by a binary search of the rows, in id order.
    const items = this.items;
    if (!rowsInfo(items).sorted) this.#held ??= new Map(items.map((i) => [i.id, i]));
    const held = this.#held;
    const rowOf = (id: string) => (held === undefined ? found(items, id) : held.get(id));
    const rows = new Map<string, Row>();
    const unread = want.filter((id) => {
      const whole = rowOf(id);
      if (whole?.content !== undefined) {
        this.#at.set(id, whole.content);
        return false;
      }
      return true;
    });
    if (unread.length > 0)
      for (const r of this.#db
        .prepare(itemsByIdsSql(this.#db, ["id", "seq", "body"]))
        .all(listOf(unread)))
        rows.set(String(r.id), r);
    for (const id of unread) {
      const r = rows.get(id);
      const seq = r?.seq === null || r?.seq === undefined ? -1 : Number(r.seq);
      if (r !== undefined && seq <= this.#seq) {
        const whole = parseItem(this.#db, r.body);
        this.#whole.set(id, whole);
        this.#at.set(id, whole.content);
      } else this.#at.set(id, contentAt(this.#db, id, this.#seq));
    }
    return this.#picked(ids);
  }

  #picked(ids: readonly string[]): ReadonlyMap<string, MemoryItem["content"]> {
    const out = new Map<string, MemoryItem["content"]>();
    for (const id of ids) {
      const c = this.#at.get(id);
      if (c !== undefined) out.set(id, c);
    }
    return out;
  }

  hashOf(id: string): string | undefined {
    if (!this.#hash.has(id)) {
      const c = this.contents([id]).get(id);
      this.#hash.set(id, c === undefined ? undefined : strictContentHash(c));
    }
    return this.#hash.get(id);
  }

  /**
   * Card GV51: under the lock nothing proportional to the reach is copied or
   * mapped. The items an event named since the snapshot are read again and
   * laid over it; any other item is found in the snapshot's rows by a binary
   * search (they are in id order), and its granted rows, computed once per
   * row list, are reused. The id-ordered `live` list is built only when the
   * read asks for it (a plain read, a narrowed read), and at once under a
   * withhold in force, whose filter runs over every item as before. A guard
   * naming an audience (card GV34) narrows what this gives (heardNow).
   */
  now(withheld: Withheld | undefined, heard?: Heard): ReachNow {
    const now = this.#now(withheld);
    return heard === undefined
      ? now
      : heardNow(this.#db, this.#policy, this.#actor, now, heard, this.#clear);
  }

  #now(withheld: Withheld | undefined): ReachNow {
    const db = this.#db;
    const named = namedAfter(db, this.#seq);
    const changed = new Set(named);
    const fresh = itemsById(db, named);
    // Card GV10: an item named since the snapshot is kept only when the
    // reach's clearance condition holds of it, as the reach's statement holds it.
    const clear = this.#clear;
    const reached = [...fresh.values()]
      .filter(
        (i) =>
          reachable(this.#policy, this.#actor, i) &&
          (clear === undefined || clearMatches(clear, i)),
      )
      .sort(byId);
    const base = this.items;
    const info = rowsInfo(base);
    const work = reachWork(db);
    let built: readonly MemoryItem[] | undefined;
    const materialise = (): readonly MemoryItem[] => {
      if (built === undefined) {
        built =
          changed.size === 0
            ? [...base]
            : [...base.filter((i) => !changed.has(i.id)), ...reached].sort(byId);
        work.materialised += built.length;
      }
      return built;
    };
    // The snapshot's rows by id, the changed ones as they stand now: an item
    // an event named since is reached now only if it is among `reached`.
    const reachedById = new Map(reached.map((i) => [i.id, i] as const));
    // A list out of code-unit order (never one the projection gives) is mapped once instead.
    let baseMap: Map<string, MemoryItem> | undefined;
    const inBase = (id: string): MemoryItem | undefined => {
      if (info.sorted) return found(base, id);
      baseMap ??= new Map(base.map((i) => [i.id, i] as const));
      return baseMap.get(id);
    };
    const reachedNow = (id: string): MemoryItem | undefined =>
      changed.has(id) ? reachedById.get(id) : inBase(id);
    // Loaded whole: a granted row of the snapshot, an item read whole at the
    // snapshot that no event named since (as it was), or a changed item as it
    // stands now; and what `whole` reads later.
    const extra = new Map<string, MemoryItem>();
    const loadedOf = (id: string): MemoryItem | undefined => {
      if (changed.has(id)) return fresh.get(id) ?? extra.get(id);
      const row = inBase(id);
      if (row?.content !== undefined) return row;
      return this.#whole.get(id) ?? extra.get(id);
    };
    const whole = (ids: readonly string[]): ReadonlyMap<string, MemoryItem> => {
      const missing = ids.filter((id) => loadedOf(id) === undefined);
      for (const [id, item] of itemsById(db, missing)) extra.set(id, item);
      return new Map(
        ids.flatMap((id) => {
          const got = loadedOf(id);
          return got === undefined ? [] : [[id, got] as const];
        }),
      );
    };
    let live: readonly MemoryItem[] | undefined;
    if (withheld !== undefined) {
      // Only an item a facet row could cover is read whole to decide it
      // (card GV49): the rest are decided by their columns, so a withhold in
      // force costs the bodies of its persons' own items, not the reach's.
      const actor = this.#actor;
      const listed = materialise();
      const all = whole(wantedWhole(listed, actor, withheld));
      live = listed.map((i) => all.get(i.id) ?? i).filter((i) => !withheld(actor, i));
    }
    const liveNow = (): readonly MemoryItem[] => live ?? materialise();
    // How many the reader reaches now, from the snapshot's count and the
    // changes, with no list built (card GV51).
    const size =
      live !== undefined
        ? live.length
        : base.length - named.filter((id) => inBase(id) !== undefined).length + reached.length;
    // The items reached now that an event named since the snapshot, in id order.
    const changedLive = (): readonly MemoryItem[] =>
      live === undefined ? reached : live.filter((i) => changed.has(i.id));
    const seq = this.#seq;
    const at = this.#at;
    const lookup: ReachLookup | undefined =
      live === undefined && info.sorted
        ? {
            get: reachedNow,
            size,
            // The reached items outside `scopes`: the snapshot's granted rows
            // no event named since, and the changed items reached now.
            outside: (scopes) => [
              ...info.granted.filter((i) => !scopes.has(i.scope) && !changed.has(i.id)),
              ...reached.filter((i) => !scopes.has(i.scope)),
            ],
          }
        : undefined;
    return {
      get live() {
        return liveNow();
      },
      outOfReach: projectedTotal(db) - size,
      ...(lookup === undefined ? {} : { lookup }),
      whole,
      current: (id) => loadedOf(id) ?? itemById(db, id),
      restate(searched: Match | undefined, text: string | undefined) {
        if (!searched) return undefined;
        // Only an item an event named since the snapshot can hold other
        // content now; its content then is what the log says it was at the
        // snapshot (review of card GV3, finding 1: an item outside the
        // snapshot's reach, granted since, held the content it holds now).
        const now = changedLive().map((i) => loadedOf(i.id) ?? i);
        const before = (id: string) => {
          if (!at.has(id)) at.set(id, contentAt(db, id, seq));
          const c = at.get(id);
          return c === undefined ? undefined : strictContentHash(c);
        };
        const moved = now.filter((i) => before(i.id) !== strictContentHash(i.content));
        // Card GV49: an item whose content at the snapshot an erasure has
        // redacted since (the log no longer says what it held) cannot be
        // judged against it; a store hit on it stands when the store matched
        // what it holds now, in the store's order, as before card GV3, whose
        // snapshot held the content itself.
        const rescued = new Set(
          moved
            .filter(
              (i) =>
                searched.hits?.get(i.id) === strictContentHash(i.content) &&
                isRedactedContent(at.get(i.id)),
            )
            .map((i) => i.id),
        );
        const restated = moved.filter((i) => !rescued.has(i.id));
        const stale = new Set(restated.map((i) => i.id));
        const terms = (text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
        const share = new Map(
          [...searched.share].filter(([id]) => !stale.has(id) && !rescued.has(id)),
        );
        for (const [id, s] of termShare(restated, terms)) share.set(id, s);
        // The store's hits first, in its order, then every item the plane matched.
        const wasHit = searched.order.filter((id) => !searched.share.has(id));
        const kept =
          rescued.size === 0
            ? wasHit
            : [...(searched.hits?.keys() ?? [])].filter(
                (id) => rescued.has(id) || wasHit.includes(id),
              );
        const hits = kept.filter((id) => !stale.has(id));
        return { order: [...hits, ...share.keys()], share };
      },
    };
  }
}

/**
 * A reach over items already read whole, for a caller that matches a query
 * over them outside a read (plane/explain-absent.ts): their contents are
 * theirs; there is no lock, so no second look.
 */
export function wholeReach(items: readonly MemoryItem[]): Reach {
  const byItem = new Map(items.map((i) => [i.id, i]));
  return {
    items,
    contents: (ids) =>
      new Map(
        ids.flatMap((id) => {
          const i = byItem.get(id);
          return i === undefined ? [] : [[id, i.content] as const];
        }),
      ),
    hashOf: (id) => {
      const i = byItem.get(id);
      return i === undefined ? undefined : strictContentHash(i.content);
    },
    now: () => {
      throw new Error("wholeReach: a reach read whole has no second look under the lock");
    },
  };
}

/**
 * The reader's reach, read before the store's search (card GV3). Under
 * clearance (card GV10) its statements hold only what the reader is cleared
 * for. `left`, a guard's time left (card GV7's review), bounds the wait for
 * the log's lock when the looks before it fall back to reading under it; its
 * running out throws DbLockWaitError. `audience` says that the guard names one
 * (card GV34), which card GV3's oracle reads must be told before they are read
 * and the indexed reach is told at `now`.
 */
export function reachOf(
  db: Db,
  policy: Policy,
  actor: Actor,
  clear?: ClearSql,
  left?: () => number,
  audience = false,
): Reach {
  const o = projectionOverride(db)?.reach;
  if (o === undefined) return new IndexedReach(db, policy, actor, undefined, clear, left);
  // Card GV3's oracle reads (test-only) take no `left` (card GV7's review,
  // stated by card GV53): they read the projection whole with no lock wait of
  // their own, so only the indexed reach above bounds the wait by the time left.
  // They know nothing of clearance either (card GV10's review): the reach is
  // kept to what `clear` names, before the lock and under it, its contents
  // and hashes too (card GV10's final review, closed by card GV53), so an
  // item above clearance is not in it by any of its four reads.
  const reach = o(db, policy, actor);
  // Nor do they of an audience (card GV34), judged item by item over them.
  // With neither, the oracle's reach is its own, whole (card GV53).
  const kept = clearKept(clear);
  if (kept === undefined && !audience) return reach;
  const above = new Set(
    kept === undefined ? [] : reach.items.filter((i) => kept(actor, i)).map((i) => i.id),
  );
  return {
    items: reach.items.filter((i) => !above.has(i.id)),
    contents: (ids) => reach.contents(ids.filter((id) => !above.has(id))),
    hashOf: (id) => (above.has(id) ? undefined : reach.hashOf(id)),
    now: (withheld, heard) => reach.now(eitherKept(eitherKept(withheld, kept), heard?.kept)),
  };
}

/**
 * Clearance as a withhold-shaped predicate (card GV10's review): an item not
 * in a partition `clear` names, and not its reader's own, is kept from it.
 * For card GV3's oracle reads (projection-seam.ts), which apply a withhold
 * and nothing of clearance; undefined when the filter is off.
 */
function clearKept(clear: ClearSql | undefined): Withheld | undefined {
  if (clear === undefined) return undefined;
  const kept: Withheld = (_reader, item) => !clearMatches(clear, item);
  kept.needsContent = () => false;
  return kept;
}

/**
 * The reader's reach from rows already read as the log stood at its event
 * `seq` (card GV4's principal snapshot, plane/principal.ts): `items` exactly
 * as reachRows gave them then, which the caller has shown still hold at
 * `seq`. Under the lock the events after `seq` are read again, as for reachOf.
 */
export function reachFrom(
  db: Db,
  policy: Policy,
  actor: Actor,
  seq: number,
  items: readonly MemoryItem[],
  clear?: ClearSql,
): Reach {
  return new IndexedReach(db, policy, actor, { seq, items }, clear);
}

/**
 * A read by id's reach under the log's lock (card GV3): the item under `id`,
 * if the reader reaches it and no withhold keeps it, and the out-of-reach
 * count from the projection's counts, never a scan.
 */
export function reachOne(
  db: Db,
  policy: Policy,
  actor: Actor,
  id: string,
  withheld: Withheld | undefined,
  clear?: ClearSql,
): ReachNow {
  const o = projectionOverride(db)?.one;
  if (o) return o(db, policy, actor, id, eitherKept(withheld, clearKept(clear)));
  const target = itemById(db, id);
  const kept = (i: MemoryItem) =>
    (withheld === undefined || !withheld(actor, i)) &&
    (clear === undefined || clearMatches(clear, i));
  const live =
    target !== undefined && reachable(policy, actor, target) && kept(target) ? [target] : [];
  const reached =
    withheld === undefined
      ? reachableCount(db, policy, actor, clear)
      : reachedUnwithheld(db, policy, actor, withheld, clear);
  return {
    live,
    outOfReach: projectedTotal(db) - reached,
    whole: (ids) => new Map(live.filter((i) => ids.includes(i.id)).map((i) => [i.id, i])),
    current: (itemId) =>
      itemId === live[0]?.id ? live[0] : itemInReach(db, policy, actor, itemId),
    restate: () => undefined,
  };
}

/**
 * How many items `actor` reaches that `withheld` keeps none of (card GV8;
 * card GV52, rows 12 and 32): the reach's count from the projection's counts
 * (reachableCount), less the items withheld, which lie only in the scopes of
 * the persons with a row in force (Withheld.persons) and are found among the
 * reach's items there alone, by their columns, each a facet row could cover
 * read whole (card GV49). So a withhold costs the items of its persons'
 * scopes the reader reaches, never the whole reach, and never an item out of
 * it. A predicate that names no persons is judged over the whole reach.
 */
function reachedUnwithheld(
  db: Db,
  policy: Policy,
  actor: Actor,
  withheld: Withheld,
  clear?: ClearSql,
): number {
  const persons = withheld.persons;
  const rows = reachRows(
    db,
    policy,
    actor,
    persons === undefined ? undefined : [...persons],
    clear,
  );
  const whole = itemsById(db, wantedWhole(rows, actor, withheld));
  const held = rows.filter((i) => withheld(actor, whole.get(i.id) ?? i)).length;
  return (persons === undefined ? rows.length : reachableCount(db, policy, actor, clear)) - held;
}

/** An id no item holds (not a UUIDv7): what reachSome asks the oracle's one-item read about for none. */
const NO_ID = "00000000-0000-0000-0000-000000000000";

/**
 * A guard's reach over the ids an external retriever proposed (card GV40),
 * under the log's lock: the items under `ids` the reader reaches and no
 * withhold keeps, in id order, read whole by one seek of the key per id, and
 * the out-of-reach count from the projection's counts, as reachOne gives it
 * for one id. An id the log never held and one out of reach are alike here:
 * neither is in `live`. They are not alike in time: a held id's row is read
 * and opened before its reach is judged, so the guard's time on this path
 * depends on items outside the asker's reach (the card's stated limit).
 * Under card GV3's oracle (projection-seam.ts) it is the oracle's one-item
 * read once per id. For a guard naming an audience (card GV34) an item
 * `heard` keeps is not in `live` either, and the count is heardCount's.
 * With `counted` false (card GV24, view as) the reader's reach is not counted
 * and the out-of-reach count is zero: that reader is one the caller described,
 * and what it is granted elsewhere is not the caller's to learn, not even by
 * the work of counting it.
 */
export function reachSome(
  db: Db,
  policy: Policy,
  actor: Actor,
  ids: readonly string[],
  withheld: Withheld | undefined,
  clear?: ClearSql,
  heard?: Heard,
  counted = true,
): ReachNow {
  const o = projectionOverride(db)?.one;
  if (o) {
    const held = eitherKept(eitherKept(withheld, clearKept(clear)), heard?.kept);
    const each = ids.map((id) => o(db, policy, actor, id, held));
    const base = each[0] ?? o(db, policy, actor, NO_ID, held);
    // The oracle's one-item read may give more than its item (a by-id read
    // keeps only the id it asked for), so each gives its own id alone.
    const live = each.flatMap((n, j) => n.live.filter((i) => i.id === ids[j])).sort(byId);
    return {
      live,
      outOfReach: base.outOfReach,
      whole: (want) => new Map(live.filter((i) => want.includes(i.id)).map((i) => [i.id, i])),
      current: (itemId) => base.current(itemId),
      restate: () => undefined,
    };
  }
  const found = itemsById(db, ids);
  const kept = (i: MemoryItem) =>
    (withheld === undefined || !withheld(actor, i)) &&
    (clear === undefined || clearMatches(clear, i)) &&
    (heard === undefined || !heard.kept(actor, i));
  const live = [...found.values()].filter((i) => reachable(policy, actor, i) && kept(i)).sort(byId);
  const outOfReach = !counted
    ? 0
    : projectedTotal(db) -
      (heard !== undefined
        ? heardCount(
            db,
            policy,
            actor,
            heard,
            outsideCount(db, policy, actor, heard, clear),
            ownedAbove(db, policy, actor, heard.audience, clear),
            clear,
          )
        : withheld === undefined
          ? reachableCount(db, policy, actor, clear)
          : reachedUnwithheld(db, policy, actor, withheld, clear));
  return {
    live,
    outOfReach,
    whole: (want) => new Map(live.filter((i) => want.includes(i.id)).map((i) => [i.id, i])),
    current: (itemId) =>
      live.find((i) => i.id === itemId) ?? itemInReach(db, policy, actor, itemId),
    restate: () => undefined,
  };
}

/**
 * The projected items of `scope` (of class `cls` when named), in id order,
 * with the seq of the event that last changed each and how many read events
 * returned each (card GV3): one indexed query. With `within`, null instead
 * when the scope's active items of `cls` number no more than `within` by the
 * projection's counts (Infinity: whatever their number), and nothing is
 * read: a budget check the caller knows cannot find the scope over its
 * budget (plane/retention.ts). The oracle's reads ignore `within` and always
 * give the items, so a check that skipped a decision would log otherwise
 * (review of card GV3, finding 1).
 */
export function scopeRetention(
  db: Db,
  scope: string,
  cls?: MemoryClass,
  within?: number,
): { items: MemoryItem[]; usage: RetentionUsage } | null {
  const o = projectionOverride(db)?.retention;
  if (o) return o(db, scope, cls);
  if (within !== undefined && cls !== undefined) {
    if (within === Number.POSITIVE_INFINITY) return null;
    if (activeCount(db, scope, cls) <= within) return null;
  }
  // On Postgres each item's read count is a lateral subquery kept apart
  // (OFFSET 0), so it is planned as a seek of read_counts' key per item: as
  // a plain join, a log not yet analysed planned a scan of the read counts
  // and a hash join (card GV49, the plan test's sweep of a whole scope).
  const counts =
    db.dialect === "postgres"
      ? "LEFT JOIN LATERAL (SELECT n FROM read_counts WHERE item_id = i.id OFFSET 0) r ON true"
      : "LEFT JOIN read_counts r ON r.item_id = i.id";
  const rows = db
    .prepare(
      `SELECT i.id, i.body, i.seq, r.n FROM items i ${counts}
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

/**
 * The projected active items of `scope` and `cls`, from the counts the
 * projection keeps: summed over their labels since card GV10's fix pass, no
 * row when there is none, as the one row of the count was.
 */
export function activeCount(db: Db, scope: string, cls: MemoryClass): number {
  const row = db
    .prepare(
      "SELECT sum(n) AS n FROM item_counts WHERE scope = ? AND class = ? AND status = 'active' HAVING count(*) > 0",
    )
    .get(scope, cls);
  return Number(row?.n ?? 0);
}

export function itemById(db: Db, id: string): MemoryItem | undefined {
  // Card GV72: no item has such an id, and Postgres takes no parameter with U+0000.
  if (!storable(id)) return undefined;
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
  if (!storable(ref.key)) return undefined;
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
  if (!storable(ref.key)) return [];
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
