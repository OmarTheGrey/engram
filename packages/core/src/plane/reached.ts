// The projected items an answer asks about, read by the indexes (card GV59d4):
// what the findings, a source's lineage, the scope list, a supersession plan
// and why-not need of the projection, where each read every item before.
//
// The rule is plane/hits.ts's (card GV59d1, ADR 0076), whose withholds these
// statements use: an item its asker may not be told of never leaves the
// database. The clearance, the withholds and the grants that still hold are
// conditions in the statement, so an item kept from the asker, and one named to
// it by a grant that ended or is of another class, add no statement, no row and
// no body opened. The exception is ADR 0076's: a facet withheld by the owner of
// sealed content is told only by opening it, so such an item is returned and
// `keptFrom` keeps it.
//
// What an owner withholds comes with each of its items as hits.ts gives it, a 0
// or a 1 for each facet there is, so neither the rows of an answer nor their
// width tell a colleague how much someone keeps back.
//
// Whom an owner, a grant or an event names is decided on the record itself, by
// the rules these items are judged by after: to a database two ids that differ
// by a lone surrogate alone are one (card GV59d1, one-in-sql.test.ts), so its
// conditions choose candidates and give nothing.
//
// So a view made here knows an unknown id and one out of its asker's reach
// alike, as undefined. Every rule of visible.ts that names an id for its asker
// answers the two alike already (ADR 0047), but one: an event's own item is
// judged `current ?? carried`. A caller that shows an event's item names those
// ids as `whole`, which are read as they stand.
import type { Actor } from "../actor.ts";
import { parseItem } from "../crypto/sealed.ts";
import type { Db, Param, Row } from "../db/db.ts";
import { valueList } from "../db/values.ts";
import { clearCond, granted, grantHolders, itemsById, readableScopes } from "../items.ts";
import { clearanceOn, cleared, clearSqlOf } from "../policy/clearance.ts";
import { facetOfContent, ownRead, type Withheld } from "../policy/withhold.ts";
import type { MemoryItem, Policy } from "../schema.ts";
import { FACETS } from "../twin/facets.ts";
import type { EventView } from "../visible.ts";
import { type Held, heldOf, type Sql } from "./hits.ts";
import { accessTime } from "./read.ts";
import { instantKey, instantKeySql } from "./text-index.ts";

/** What is known of the withholds over an item of its owner's own person scope: whether one keeps it whole, and the facets that are kept (hits.ts Held.facets). */
interface Kept {
  whole: boolean;
  facets: string;
}

/** Who asks, under which policy, at which access time (accessTime), and for which purpose. */
export interface Asker {
  db: Db;
  policy: Policy;
  actor: Actor;
  at: string;
  purpose?: string | undefined;
  /** What is kept of the items read, by `<owner> <item id>`; filled by every read made with it. */
  kept: Map<string, Kept>;
}

/** An asker that has read nothing yet. */
export const asking = (a: Omit<Asker, "kept">): Asker => ({ ...a, kept: new Map() });

const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ");
const pg = (db: Pick<Db, "dialect">) => db.dialect === "postgres";

/** That the time in the column `x`, or none, is after a time (one parameter, its key). */
const holdsAt = (db: Pick<Db, "dialect">, x: string): string =>
  pg(db)
    ? `(${x} IS NULL OR (${instantKeySql(x)}) COLLATE "C" > CAST(? AS text) COLLATE "C")`
    : `(${x} IS NULL OR ${instantKeySql(x)} > ?)`;

/** The condition that the item `i` is one its asker is cleared for and no withhold keeps from it. */
export interface NotHidden {
  /** The withholds asked, to stand between WITH and SELECT. */
  held: Held;
  /** An AND to follow a WHERE. */
  sql: string;
  params: Param[];
}

/** `persons`: a query of one column, `person`, whose own person scopes the items may lie in. */
export function notHidden(a: Asker, persons: Sql): NotHidden {
  const clear = clearCond(a.db, "i", clearSqlOf(a.policy, a.actor, a.purpose));
  const held = heldOf(a.db, a.actor.id, a.at, persons);
  return { held, sql: `${clear.sql}${held.not}`, params: clear.params };
}

/** The items of `rows` opened, and what their owners withhold of them noted. */
function opened(a: Asker, rows: readonly Row[]): MemoryItem[] {
  return rows.map((r) => {
    const item = parseItem(a.db, r.body);
    // Kept whole, it would not have come.
    if (item.scope === item.owner)
      a.kept.set(`${item.owner} ${item.id}`, { whole: false, facets: String(r.facets) });
    return item;
  });
}

/** What is kept of an item read otherwise, a version an event carries: one row, whatever its owner withholds. */
function keptOf(a: Asker, item: MemoryItem): Kept {
  const { db } = a;
  const text = (v: string) => (v.isWellFormed() && !v.includes("\u0000") ? v : "");
  const person = pg(db) ? "SELECT CAST(? AS text) AS person" : "SELECT ? AS person";
  const held = heldOf(db, a.actor.id, a.at, { sql: person, params: [text(item.owner)] });
  const c = (name: string) => (pg(db) ? `CAST(? AS text) COLLATE "C" AS ${name}` : `? AS ${name}`);
  const row = db
    .prepare(
      `WITH ${held.with.sql} SELECT ${held.facets} AS facets, CASE WHEN 1 = 1${held.not} THEN 0 ELSE 1 END AS whole FROM (SELECT ${["id", "owner", "scope", "body"].map(c).join(", ")}) i`,
    )
    .get(...held.with.params, text(item.id), text(item.owner), text(item.scope), "{}");
  return { whole: Number(row?.whole) === 1, facets: String(row?.facets) };
}

/**
 * The read filter's withhold check over what `a` has read (withheld.ts
 * withholdLookup's answer), clearance first as there.
 */
export function keptFrom(a: Asker): Withheld {
  const on = clearanceOn(a.policy);
  return (reader, item) => {
    if (ownRead(reader, item)) return false;
    if (on && !cleared(a.policy, reader, item, a.purpose)) return true;
    // A withhold keeps nothing outside its person's own scope (policy/withhold.ts covers).
    if (item.scope !== item.owner) return false;
    const key = `${item.owner} ${item.id}`;
    const kept = a.kept.get(key) ?? keptOf(a, item);
    a.kept.set(key, kept);
    const facet = facetOfContent(item.content);
    return (
      kept.whole ||
      (facet !== undefined && kept.facets[(FACETS as readonly string[]).indexOf(facet)] === "1")
    );
  };
}

/** The names a grant may give the asker (items.ts grantHolders); Postgres holds none with a NUL in it, and takes none as a parameter. */
const holdersOf = (a: Asker): string[] =>
  grantHolders(a.policy, a.actor).filter((h) => !pg(a.db) || !h.includes("\u0000"));

/** Those of `values` a scope's name or an item's id could be: a list holding any other is one Postgres refuses, and none of them names anything. */
export const plain = (values: readonly string[]): string[] =>
  values.filter((v) => v.isWellFormed() && !v.includes("\u0000"));

/** The scopes the asker reads; a membership that is no scope's name is no item's. */
const scopesOf = (a: Asker): string[] => plain(readableScopes(a.policy, a.actor));

/** That the grant `g` still holds for an item of its class (policy/evaluate.ts liveGrants): one parameter, the time's key. */
const live = (db: Db): string =>
  `(g.class IS NULL OR g.class = i.class) AND ${holdsAt(db, "g.expires")}`;

/** The items a live grant names for the asker outside its readable member scopes, whole, each once, in id order. */
export function grantedReached(a: Asker): MemoryItem[] {
  const { db } = a;
  const holders = holdersOf(a);
  if (holders.length === 0) return [];
  const scopes = scopesOf(a);
  const items = pg(db)
    ? `(VALUES ${holders.map(() => "(?)").join(", ")}) AS h(holder)
        CROSS JOIN LATERAL (SELECT * FROM item_grants WHERE holder = h.holder COLLATE "C" OFFSET 0) g
        CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i`
    : granted(db, holders.length);
  const from = `${items} WHERE ${scopes.length === 0 ? "1 = 1" : `i.scope NOT IN (${marks(scopes.length)})`} AND ${live(db)}`;
  const params = [...holders, ...scopes, instantKey(a.at)];
  const which = notHidden(a, {
    sql: `SELECT DISTINCT i.owner AS person FROM ${from} AND i.scope = i.owner`,
    params,
  });
  const rows = db
    .prepare(
      `WITH ${which.held.with.sql} SELECT i.id, i.body, ${which.held.facets} AS facets FROM ${from}${which.sql} ORDER BY i.id`,
    )
    .all(...which.held.with.params, ...params, ...which.params);
  // An item two matching grants name comes twice, next to each other.
  return opened(
    a,
    rows.filter((r, n) => n === 0 || String(r.id) !== String((rows[n - 1] as Row).id)),
  );
}

/** The persons whose own scopes are among `scopes`, as notHidden takes them. */
export function personsOf(db: Db, scopes: readonly string[]): Sql {
  const persons = scopes.filter((s) => s.startsWith("person:"));
  return {
    sql: `SELECT value AS person FROM ${valueList(db)}${pg(db) ? " AS p" : ""}`,
    params: [JSON.stringify(persons)],
  };
}

/** Every item the asker reaches, whatever its status or validity, whole, in id order. */
export function everyReached(a: Asker): MemoryItem[] {
  const scopes = scopesOf(a);
  const which = notHidden(a, personsOf(a.db, scopes));
  const inScopes =
    scopes.length === 0
      ? []
      : opened(
          a,
          a.db
            .prepare(
              `WITH ${which.held.with.sql} SELECT i.id, i.body, ${which.held.facets} AS facets FROM items i WHERE i.scope IN (${marks(scopes.length)})${which.sql} ORDER BY i.id`,
            )
            .all(...which.held.with.params, ...scopes, ...which.params),
        );
  const viaGrant = grantedReached(a);
  if (viaGrant.length === 0) return inScopes;
  return [...inScopes, ...viaGrant].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
}

/** The items under `ids` the asker reaches, whole, in one statement: any other id returns no row, held or never held. */
export function someReached(a: Asker, ids: readonly string[]): Map<string, MemoryItem> {
  const { db } = a;
  const holders = holdersOf(a);
  const asked = JSON.stringify(plain([...new Set(ids)]));
  const from = pg(db)
    ? `jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value) CROSS JOIN LATERAL (SELECT * FROM items WHERE id = t.value COLLATE "C" OFFSET 0) i WHERE 1 = 1`
    : `items i WHERE i.id IN ${valueList(db)}`;
  const which = notHidden(a, {
    sql: `SELECT DISTINCT i.owner AS person FROM ${from} AND i.scope = i.owner`,
    params: [asked],
  });
  // The holders are parameters of their own: a prefix of an id may end inside a character, which no JSON holds.
  const named =
    holders.length === 0
      ? "1 = 0"
      : pg(db)
        ? `EXISTS (SELECT 1 FROM (VALUES ${holders.map(() => "(?)").join(", ")}) AS h(holder)
            CROSS JOIN LATERAL (SELECT * FROM item_grants WHERE holder = h.holder COLLATE "C" AND item_id = i.id OFFSET 0) g WHERE ${live(db)})`
        : `EXISTS (SELECT 1 FROM item_grants g WHERE g.item_id = i.id AND g.holder IN (${marks(holders.length)}) AND ${live(db)})`;
  const rows = db
    .prepare(
      `WITH ${which.held.with.sql} SELECT i.id, i.body, ${which.held.facets} AS facets FROM ${from} AND (i.scope IN ${valueList(db)} OR ${named})${which.sql}`,
    )
    .all(
      ...which.held.with.params,
      asked,
      JSON.stringify(scopesOf(a)),
      ...holders,
      ...(holders.length === 0 ? [] : [instantKey(a.at)]),
      ...which.params,
    );
  return new Map(opened(a, rows).map((i) => [i.id, i]));
}

/** The items under `ids` as they stand, wherever they are, but one hidden from the asker: it returns no row, as an id never held does not. */
export function standing(a: Asker, ids: readonly string[]): Map<string, MemoryItem> {
  const { db } = a;
  const asked = JSON.stringify(plain([...new Set(ids)]));
  const from = pg(db)
    ? `jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value) CROSS JOIN LATERAL (SELECT * FROM items WHERE id = t.value COLLATE "C" OFFSET 0) i WHERE 1 = 1`
    : `items i WHERE i.id IN ${valueList(db)}`;
  const which = notHidden(a, {
    sql: `SELECT DISTINCT i.owner AS person FROM ${from} AND i.scope = i.owner`,
    params: [asked],
  });
  const rows = db
    .prepare(
      `WITH ${which.held.with.sql} SELECT i.id, i.body, ${which.held.facets} AS facets FROM ${from}${which.sql}`,
    )
    .all(...which.held.with.params, asked, ...which.params);
  return new Map(opened(a, rows).map((i) => [i.id, i]));
}

/** visible.ts's view of the projection for one asker, read by id. */
export interface ReachedView extends EventView {
  /**
   * Reads `ids`, and then what their lineages name, in two statements, so the
   * rules that ask `current` of them ask the database nothing more. The second
   * is run whether they name anything or not.
   */
  prime(ids: readonly string[]): void;
}

/**
 * The view a call by `actor` at `at` judges by, as findings.ts viewAt gives
 * it, reading the items asked about and no other (see the module comment).
 * `whole`: ids read as they stand, reached or not.
 */
export function reachedView(
  db: Db,
  policy: Policy,
  actor: Actor,
  at: string,
  whole: readonly string[] = [],
): ReachedView {
  const asker = asking({ db, policy, actor, at: accessTime(db, at) });
  const known = new Map<string, MemoryItem | undefined>();
  if (whole.length > 0) {
    const found = itemsById(db, whole);
    for (const id of whole) known.set(id, found.get(id));
    const view = viewKnowing(asker, known);
    view.prime([...found.values()].flatMap((i) => i.lineage));
    return view;
  }
  return viewKnowing(asker, known);
}

/**
 * The view that shows events (card GV59d4, plane/timeline.ts): `ids`, their own
 * items, as they stand (standing), and `named`, what they name beside, as far as
 * the asker reaches it; in two statements, whatever there is of either.
 */
export function eventsView(
  asker: Asker,
  ids: readonly string[],
  named: readonly string[],
): EventView {
  const found = standing(asker, ids);
  const known = new Map<string, MemoryItem | undefined>(ids.map((id) => [id, found.get(id)]));
  const missing = [...new Set(named)].filter((id) => !known.has(id));
  const reached = someReached(asker, missing);
  for (const id of missing) known.set(id, reached.get(id));
  return viewKnowing(asker, known);
}

/** The view over what `known` holds, reading any other id as it is asked about. */
function viewKnowing(asker: Asker, known: Map<string, MemoryItem | undefined>): ReachedView {
  const read = (ids: readonly string[]) => {
    const missing = ids.filter((id) => !known.has(id));
    const found = someReached(asker, missing);
    for (const id of missing) known.set(id, found.get(id));
  };
  return {
    policy: asker.policy,
    at: asker.at,
    withheld: keptFrom(asker),
    current: (id) => {
      if (!known.has(id)) read([id]);
      return known.get(id);
    },
    prime: (ids) => {
      read(ids);
      read(ids.flatMap((id) => known.get(id)?.lineage ?? []));
    },
  };
}

/** The same view over items already read (everyReached), which asks the database nothing: any other id is unknown to it. */
export function viewOver(a: Asker, items: readonly MemoryItem[]): EventView {
  const byId = new Map(items.map((i) => [i.id, i]));
  return {
    policy: a.policy,
    at: a.at,
    withheld: keptFrom(a),
    current: (id) => byId.get(id),
  };
}
