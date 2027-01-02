// What a guard on the text index asks of its asker's reach (card GV59d1, ADR
// 0076): under the log's lock, about its hits, and nothing kept between calls.
//
// One rule holds for every statement here: an item the asker may not be told
// of never leaves the database. The clearance condition (card GV10) and the
// withhold condition (`heldOf`, card TW11: an item, a facet or a pause in
// force, never kept from its owner) are in the statement, so a hidden item
// adds no statement, no row and no body opened, whichever it is and whoever
// hides it (test/property/hidden-work.test.ts). The statements are the same
// text whether the log ever held a withhold or not, and none is run or left
// out for what is hidden. The withholds are read once a statement, so an item
// costs the same however much else its owner keeps back.
//
// What cannot be judged there is a facet withheld by the owner of sealed
// content (erasure.mode shred), whose facet no statement can read: such an
// item is returned with which facets its owner withholds, as wide whatever
// they are, opened, and dropped here. ADR 0076 states what that shows, and to
// whom.
//
// A stored body is text of any kind, and a database's JSON reader refuses some
// of it by failing the statement, so a field of one is read only through
// db/stored-json.ts (test/unit/plane/hostile-text.test.ts).
//
// The guard's three sources beside the index: sealed items of the scopes its
// asker reads, which the index holds no word of; the asker's own items above
// its clearance, whose partitions hold others' items; and the items a grant
// names outside those scopes. Each is matched over its content, and the last
// two are sought with the question's words (`mayHold`), so an item that
// cannot match is not returned, whether its grant is live, ended or for
// another class.
import type { Actor } from "../actor.ts";
import { parseItem, sealingProvider } from "../crypto/sealed.ts";
import type { Db, Param, Prefetch, Row } from "../db/db.ts";
import { storedField, storedJson } from "../db/stored-json.ts";
import { listOf, valueList } from "../db/values.ts";
import {
  clearCond,
  clearedKey,
  columnsAndGrants,
  grantHolders,
  grantNames,
  grantsOf,
  heardNow,
  itemsById,
  projectedTotal,
  readableScopes,
  scopesCount,
} from "../items.ts";
import type { Heard } from "../policy/audience.ts";
import { type ClearSql, clearPartition } from "../policy/clearance.ts";
import { facetOfContent } from "../policy/withhold.ts";
import type { HitLookup, ReachNow, Returned } from "../projection-seam.ts";
import type { MemoryItem, Policy } from "../schema.ts";
import { FACETS } from "../twin/facets.ts";
import { type FetchFilter, instantKey, instantKeySql, ownTtl } from "./text-index.ts";

export interface Sql {
  sql: string;
  params: Param[];
}

/** A question of more words than this is not sought in the granted items' bodies: each is matched instead. */
const SOUGHT_WORDS = 16;

/**
 * Granted items a guard with a deadline matches for each millisecond it has
 * left when its fetch starts, at the two and a half microseconds an item was
 * measured to take about a quarter of it; never fewer than
 * GRANTS_EXAMINED_MIN. Taken in doublings of that, so that the bound guessed
 * when the reads are sent ahead is the one asked for a moment later.
 */
export const GRANTS_PER_MS = 100;
export const GRANTS_EXAMINED_MIN = 500;

export function grantsExamined(leftMs: number): number {
  let n = GRANTS_EXAMINED_MIN;
  while (n * 2 <= leftMs * GRANTS_PER_MS) n *= 2;
  return n;
}

/** More items than a log can hold, and small enough for either backend's LIMIT. */
const EVERY = 2 ** 31 - 2;

/** Whether the row `w` of the withholds is in force: `until` is open or later than the time given (one parameter). */
const inForce = (db: Pick<Db, "dialect">): string =>
  db.dialect === "postgres"
    ? `(w.until IS NULL OR (${instantKeySql("w.until")}) COLLATE "C" > CAST(? AS text) COLLATE "C")`
    : `(w.until IS NULL OR ${instantKeySql("w.until")} > ?)`;

/** The asker as a value to compare a column with. */
const asker = (db: Pick<Db, "dialect">): string =>
  db.dialect === "postgres" ? 'CAST(? AS text) COLLATE "C"' : "?";

/** The values of a JSON array, one parameter, as `asked(value)`. */
const eachOf = (db: Pick<Db, "dialect">): string =>
  db.dialect === "postgres"
    ? "jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value)"
    : "json_each(?) AS asked";

/** The withholds a statement judges its items by. */
export interface Held {
  /** The common tables `held` and `facets_held`, to follow WITH. */
  with: Sql;
  /** That no withhold keeps the item `i` from the asker: an AND to follow a WHERE, with no parameter. */
  not: string;
  /** The same of an item given as a row of its id, scope and owner, its body sought where it is needed. */
  notRow(row: string, body: string): string;
  /** Which facets the owner of the item `i` keeps from the asker: a 0 or a 1 for each of FACETS in turn. */
  facets: string;
}

/**
 * The withholds in force of the persons `persons` lists (a query of one
 * column, `person`), the asker's own left out, and what they say of an item
 * `i`: one of its person's scope the person owns is kept by a row for the item,
 * by a row for its facet or by a pause (policy/withhold.ts covers).
 *
 * The rows are read once a statement, into tables its items are looked up in,
 * so what an item costs does not grow with what else its owner keeps back, and
 * what is said of it is as wide whatever that is. A facet is read of a body
 * only where its owner keeps one back, and compared with a fixed value, which
 * is exact whatever the body holds (db/stored-json.ts).
 */
export function heldOf(db: Pick<Db, "dialect">, actor: string, at: string, persons: Sql): Held {
  const rows =
    db.dialect === "postgres"
      ? `(${persons.sql}) keeper CROSS JOIN LATERAL (SELECT person, target, item_id, facet, until FROM withholds WHERE person = keeper.person COLLATE "C" OFFSET 0) w`
      : `(${persons.sql}) keeper CROSS JOIN withholds w ON w.person = keeper.person`;
  const mask = FACETS.map((f) => `max(CASE WHEN facet = '${f}' THEN 1 ELSE 0 END)`).join(
    " || '' || ",
  );
  const kept = (target: string, column = "person") =>
    `(SELECT ${column} FROM held WHERE target = '${target}')`;
  const notRow = (row: string, body: string) =>
    ` AND NOT (${row}.scope = ${row}.owner AND (${row}.owner || ' ' || ${row}.id IN ${kept("item", "person || ' ' || item_id")} OR ${row}.owner IN ${kept("pause")}
        OR (${row}.owner IN ${kept("facet")} AND ${row}.owner || ' ' || coalesce(${storedField(db, body, "content", "facet")}, '') IN ${kept("facet", "person || ' \"' || facet || '\"'")})))`;
  return {
    with: {
      sql: `held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM ${rows} WHERE w.person <> ${asker(db)} AND ${inForce(db)}),
        facets_held AS MATERIALIZED (SELECT person, ${mask} AS mask FROM held WHERE target = 'facet' GROUP BY person)`,
      params: [...persons.params, actor, instantKey(at)],
    },
    not: notRow("i", "i.body"),
    notRow,
    facets: `coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '${"0".repeat(FACETS.length)}')`,
  };
}

/** The persons among `scopes` but the asker, as heldOf takes them. */
function personsOf(db: Pick<Db, "dialect">, actor: string, scopes: readonly string[]): Sql {
  const others = scopes.filter((s) => s !== actor && s.startsWith("person:"));
  return {
    sql: `SELECT value AS person FROM ${eachOf(db)}`,
    params: [list(others)],
  };
}

/** What a guard's fetch keeps out of what the index gives of `scopes`: the items withheld from the asker. */
export function heldFromFetch(
  db: Pick<Db, "dialect">,
  actor: string,
  at: string,
  scopes: readonly string[],
): FetchFilter {
  const held = heldOf(db, actor, at, personsOf(db, actor, scopes));
  return { with: held.with, only: held.not };
}

/** Whether the item `i` is stored sealed, by the row the text index keeps of it (text-index.ts); only a person scope's is. */
export const sealedMark = (db: Pick<Db, "dialect">): string =>
  db.dialect === "postgres"
    ? `(left(i.scope, 7) = 'person:' AND EXISTS (SELECT 1 FROM (SELECT sealed FROM item_text_rows WHERE item_id = i.id OFFSET 0) t WHERE t.sealed = 1))`
    : `(substr(i.scope, 1, 7) = 'person:' AND EXISTS (SELECT 1 FROM item_text_rows t WHERE t.item_id = i.id AND t.sealed = 1))`;

/**
 * Whether the item `i` may hold one of `words` (text-index.ts wordTerms): a
 * condition true of every item that does, and of some that do not. An ASCII
 * body's words are its own letters and digits in lower case, so one that holds
 * a word holds it as a run of characters; any other body, whose folding only
 * the tokeniser knows, and a sealed one, are taken. Empty for a long question.
 */
function mayHold(db: Pick<Db, "dialect">, words: readonly string[]): Sql {
  if (words.length > SOUGHT_WORDS) return { sql: "", params: [] };
  const holds =
    db.dialect === "postgres"
      ? 'strpos(lower(i.body COLLATE "C"), CAST(? AS text)) > 0'
      : "i.body LIKE ?";
  return {
    sql: ` AND (${sealedMark(db)} OR octet_length(i.body) <> length(i.body)${words.map(() => ` OR ${holds}`).join("")})`,
    // SQLite's LIKE folds ASCII's case alone, and a word holds none of its signs.
    params: db.dialect === "postgres" ? [...words] : words.map((w) => `%${w}%`),
  };
}

/** Values as one parameter, a JSON array: those a column can hold (db/values.ts). */
const list = (values: readonly string[]) => listOf(values);

/** What every statement of one guard is made for. */
interface Asking {
  db: Db;
  policy: Policy;
  actor: Actor;
  /** The access time of the guard: withholds are judged at it. */
  at: string;
  clear: ClearSql | undefined;
}

/**
 * The items `a.actor` is granted outside its readable member scopes, cleared,
 * each once, as the common table `by_grant`, whether withheld or not, and
 * after it the withholds of their owners.
 */
function grantedFrom(a: Asking): Held {
  const { db } = a;
  const values = valueList(db);
  // The row number, where there is one, is a second visit's way to the item.
  const at = db.dialect === "postgres" ? "i.id" : "i.rowid";
  const items =
    db.dialect === "postgres"
      ? `(SELECT DISTINCT item_id FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS h(holder)
          CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder COLLATE "C" OFFSET 0) x ORDER BY item_id) g
        CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i`
      : `(SELECT DISTINCT item_id FROM item_grants WHERE holder IN ${values} ORDER BY item_id) g CROSS JOIN items i ON i.id = g.item_id`;
  const clear = clearCond(db, "i", a.clear);
  const held = heldOf(db, a.actor.id, a.at, {
    sql: "SELECT DISTINCT owner AS person FROM by_grant WHERE scope = owner",
    params: [],
  });
  return {
    ...held,
    with: {
      sql: `by_grant AS MATERIALIZED (SELECT i.id, i.owner, i.scope, ${at} AS at FROM ${items} WHERE i.scope NOT IN ${values}${clear.sql}),
        ${held.with.sql}`,
      params: [
        list(grantHolders(a.policy, a.actor)),
        list(readableScopes(a.policy, a.actor)),
        ...clear.params,
        ...held.with.params,
      ],
    },
  };
}

/**
 * How many items of its readable member scopes the asker reaches (items.ts
 * scopesCount), less those a withhold keeps from it: one row, whatever is
 * withheld. Its cost beyond the counts, for a member of another person's
 * scope, is the items that person withholds, or, for a facet or a pause, all
 * they own there; nothing for the asker's own withholds.
 */
function countStatement(a: Asking): Sql {
  const { db, actor } = a;
  const scopes = readableScopes(a.policy, actor);
  const counted = scopesCount(db, scopes, a.clear);
  const clear = clearCond(db, "i", a.clear);
  const held = heldOf(db, actor.id, a.at, personsOf(db, actor.id, scopes));
  const seek = (on: string) =>
    db.dialect === "postgres"
      ? `CROSS JOIN LATERAL (SELECT * FROM items WHERE ${on} OFFSET 0) i`
      : `CROSS JOIN items i ON ${on.replaceAll(/\b(id|owner|scope) =/g, "i.$1 =")}`;
  // Those a row for the item keeps, and, of the persons who keep a facet back
  // or are paused, those of theirs that are kept.
  const withheld = `(SELECT count(*) FROM (
      SELECT i.id FROM held keeps ${seek("id = keeps.item_id")} WHERE keeps.target = 'item' AND i.owner = keeps.person AND i.scope = keeps.person${clear.sql}
      UNION
      SELECT i.id FROM (SELECT DISTINCT person FROM held WHERE target <> 'item') keeper ${seek("owner = keeper.person AND scope = keeper.person")} WHERE NOT (1 = 1${held.not})${clear.sql}) k)`;
  return {
    sql: `WITH ${held.with.sql} SELECT ${counted.sql} - ${withheld} AS n`,
    params: [...held.with.params, ...counted.params, ...clear.params, ...clear.params],
  };
}

/** The sealed items of `scopes`, whole: the index holds no word of them. With `others`, only another person's own. */
function sealedStatement(a: Asking, scopes: readonly string[], others: boolean): Sql {
  const { db } = a;
  const from =
    db.dialect === "postgres"
      ? `(SELECT item_id FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS s(scope)
          CROSS JOIN LATERAL (SELECT item_id FROM item_text_rows WHERE sealed = 1 AND scope = s.scope COLLATE "C" OFFSET 0) x) r
        CROSS JOIN LATERAL (SELECT * FROM items WHERE id = r.item_id OFFSET 0) i WHERE true`
      : `item_text_rows r CROSS JOIN items i ON i.id = r.item_id WHERE r.sealed = 1 AND r.scope IN ${valueList(db)}`;
  const clear = clearCond(db, "i", a.clear);
  const held = heldOf(db, a.actor.id, a.at, personsOf(db, a.actor.id, scopes));
  return {
    sql: `WITH ${held.with.sql} SELECT i.id, i.body, ${held.facets} AS facets FROM ${from}${others ? ` AND i.owner <> ${asker(db)}` : ""}${clear.sql}${held.not} ORDER BY i.id`,
    params: [...held.with.params, list(scopes), ...(others ? [a.actor.id] : []), ...clear.params],
  };
}

/**
 * The granted items, counted in the first row, and, whole, those `which` says
 * of the first `examined` of them by id: each is visited once, and a second
 * time only to be matched.
 */
function grantedStatement(a: Asking, which: Sql, examined = EVERY): Sql {
  const { db } = a;
  const held = grantedFrom(a);
  const item = (at: string) =>
    db.dialect === "postgres"
      ? `CROSS JOIN LATERAL (SELECT * FROM items WHERE id = ${at} OFFSET 0) i`
      : `CROSS JOIN items i ON i.rowid = ${at}`;
  // Where an item lies was read once already; its body is, where its owner keeps a facet back.
  const body = `(SELECT body FROM items WHERE ${db.dialect === "postgres" ? "id" : "rowid"} = given.at)`;
  return {
    sql: `WITH ${held.with.sql},
granted AS MATERIALIZED (SELECT given.id, given.at FROM by_grant given WHERE 1 = 1${held.notRow("given", body)} ORDER BY given.id)
      SELECT NULL AS id, NULL AS body, NULL AS facets, count(*) AS n FROM granted
      UNION ALL SELECT i.id, i.body, ${held.facets} AS facets, 0 AS n FROM (SELECT at FROM granted ORDER BY id LIMIT ?) m ${item("m.at")} WHERE 1 = 1${which.sql}`,
    params: [...held.with.params, examined, ...which.params],
  };
}

/** The asker's own items in its scopes above its clearance as another's reader, that may hold a word, whole. */
function ownStatement(a: Asking, clear: ClearSql, words: readonly string[]): Sql {
  const which = mayHold(a.db, words);
  return {
    sql: `SELECT i.id, i.body FROM items i WHERE i.owner = ? AND i.scope IN ${valueList(a.db)} AND NOT ${clearedKey(a.db, "i.")}${which.sql} ORDER BY i.id`,
    params: [
      clear.owner,
      list(readableScopes(a.policy, a.actor)),
      JSON.stringify(clear.partitions),
      ...which.params,
    ],
  };
}

/** Of the item `i`, whether the asker reaches it, is cleared for it and none of `held` keeps it. */
function reached(a: Asking, held: Held): Sql {
  const { db } = a;
  const clear = clearCond(db, "i", a.clear);
  return {
    sql: `(i.scope IN ${valueList(db)} OR ${grantNames(db, "i.id")})${clear.sql}${held.not}`,
    params: [
      list(readableScopes(a.policy, a.actor)),
      list(grantHolders(a.policy, a.actor)),
      ...clear.params,
    ],
  };
}

/** The items under `ids` the asker reaches, whole: an id it does not reach returns no row, held or not. */
function byIdsStatement(a: Asking, ids: readonly string[]): Sql {
  const { db } = a;
  const from =
    db.dialect === "postgres"
      ? `${eachOf(db)} CROSS JOIN LATERAL (SELECT * FROM items WHERE id = asked.value COLLATE "C" OFFSET 0) i`
      : `${eachOf(db)} CROSS JOIN items i ON i.id = asked.value`;
  const held = heldOf(db, a.actor.id, a.at, {
    sql: `SELECT DISTINCT i.owner AS person FROM ${from} WHERE i.scope = i.owner`,
    params: [list(ids)],
  });
  const which = reached(a, held);
  return {
    sql: `WITH ${held.with.sql} SELECT i.id, i.body, ${held.facets} AS facets FROM ${from} WHERE ${which.sql}`,
    params: [...held.with.params, list(ids), ...which.params],
  };
}

/**
 * The items a guard returns, whole, and in the same statement what it may show
 * of the ids their lineages name: of those the asker reaches, the columns and
 * grants the read filter judges (visible.ts idShownTo), and no body but a
 * sealed one of another person's own, whose facet only its content tells (or
 * any, for an audience, which judges content). An id out of reach returns no
 * row, held or never held, and an item with no lineage costs the same
 * statement. `ids` are read whole; `named` are the lineage ids of the items
 * already held whole.
 */
function returnedStatement(
  a: Asking,
  ids: readonly string[],
  named: readonly string[],
  bodies: boolean,
): Sql {
  const { db } = a;
  const pg = db.dialect === "postgres";
  const each = eachOf(db);
  // The ids are read of each returned body whatever its content holds: one
  // that is an id holds nothing the reading changes (db/stored-json.ts).
  const lineage = pg
    ? `SELECT l.value AS id FROM ${each} CROSS JOIN LATERAL (SELECT body FROM items WHERE id = asked.value COLLATE "C" OFFSET 0) s
        CROSS JOIN LATERAL json_array_elements_text(${storedJson(db, "s.body")} -> 'lineage') AS l(value)
        UNION SELECT asked.value FROM ${each}`
    : `SELECT l.value AS id FROM items s, json_each(${storedJson(db, "s.body")}, '$.lineage') l WHERE s.id IN ${valueList(db)}
        UNION SELECT asked.value FROM ${each}`;
  const from = pg
    ? `names CROSS JOIN LATERAL (SELECT * FROM items WHERE id = names.id COLLATE "C" OFFSET 0) i`
    : "names CROSS JOIN items i ON i.id = names.id";
  const held = heldOf(db, a.actor.id, a.at, {
    sql: `SELECT DISTINCT i.owner AS person FROM ${from} WHERE i.scope = i.owner`,
    params: [],
  });
  const which = reached(a, held);
  const body = bodies
    ? "i.body"
    : `CASE WHEN i.scope = i.owner AND i.owner <> ${asker(db)} AND ${sealedMark(db)} THEN i.body END`;
  const columns =
    "i.scope, i.owner, i.class, i.status, i.sensitivity, i.category, i.valid_from, i.valid_to, i.ttl_expires";
  const none = columns
    .split(", ")
    .map((c) => `NULL AS ${c.slice(2)}`)
    .join(", ");
  const shown = pg
    ? `${each} CROSS JOIN LATERAL (SELECT id, body FROM items WHERE id = asked.value COLLATE "C" OFFSET 0) i`
    : `items i WHERE i.id IN ${valueList(db)}`;
  return {
    sql: `WITH names AS MATERIALIZED (${lineage}), ${held.with.sql}
      SELECT 0 AS named, i.id, i.body, ${none}, NULL AS grants, NULL AS facets FROM ${shown}
      UNION ALL SELECT 1 AS named, i.id, ${body} AS body, ${columns}, ${grantsOf(db)} AS grants, ${held.facets} AS facets FROM ${from} WHERE ${which.sql}`,
    params: [
      list(ids),
      list(named),
      ...held.with.params,
      list(ids),
      ...(bodies ? [] : [a.actor.id]),
      ...which.params,
    ],
  };
}

/** A row's item, opened; undefined when its sealed content names a facet its owner withholds from the asker. */
function openedRow(db: Db, r: Row): MemoryItem | undefined {
  const item = parseItem(db, r.body);
  const held = String(r.facets ?? "");
  const facet = held.includes("1") ? facetOfContent(item.content) : undefined;
  const at = (FACETS as readonly string[]).indexOf(facet ?? "");
  return at >= 0 && held[at] === "1" ? undefined : item;
}

/** An item by the columns and grants the read filter judges, no content. */
function judgedRow(r: Row): MemoryItem {
  const text = (v: unknown) => (v === null || v === undefined ? null : String(v));
  const valid_from = String(r.valid_from);
  return {
    ...columnsAndGrants(r),
    valid_from,
    valid_to: text(r.valid_to),
    ttl: ownTtl(valid_from, text(r.ttl_expires)),
  } as MemoryItem;
}

/** Whether a column may stand for another text: it holds what a database keeps of a lone surrogate. */
export const lossy = (column: string): boolean => column.includes("\ufffd");

/** A condition no granted item meets: only their count is asked. */
const NONE: Sql = { sql: " AND 1 = 0", params: [] };

/** The readable scopes that are not the asker's own. */
const foreign = (scopes: Iterable<string>, actor: Actor) =>
  [...scopes].filter((s) => s !== actor.id);

/** What reachByHits is asked with. */
export interface HitsAsk {
  /** The guard's access time, which withholds are judged at. */
  at: string;
  /** The question's indexed words; none matches nothing. */
  words: readonly string[];
  clear?: ClearSql | undefined;
  /** A guard's audience, whose members' own withholds and reach narrow the asker's (items.ts heardNow). */
  heard?: Heard | undefined;
}

/**
 * What a guard on the text index reaches, under the log's lock: no list of it,
 * no snapshot and nothing kept, so nothing that can be stale. The index is
 * asked about the partitions of the reader's readable member scopes it is
 * cleared for, in the same transaction, so what it gives is in reach by where
 * it was found; `among` judges each again by its own columns, so a posting
 * that disagreed with its item would offer nothing. `live` is refused: no
 * caller of this reach lists it.
 */
export function reachByHits(db: Db, policy: Policy, actor: Actor, ask: HitsAsk): ReachNow {
  const { heard, clear, words } = ask;
  const a: Asking = { db, policy, actor, at: ask.at, clear };
  const readable = new Set(readableScopes(policy, actor));
  const cleared = clear === undefined ? undefined : new Set(clear.partitions);
  const run = (s: Sql) => db.prepare(s.sql).all(...s.params);
  const holders = new Set(grantHolders(policy, actor));
  // Judged last by the ids the record itself holds. A database keeps a lone
  // surrogate as U+FFFD, so to it two principals may be one
  // (test/unit/plane/one-in-sql.test.ts): a statement finds the candidates, and
  // whom an owner or a grant names is decided here.
  const clearedFor = (i: MemoryItem) =>
    cleared === undefined || i.owner === actor.id || cleared.has(clearPartition(i));
  const truly = (i: MemoryItem) =>
    (readable.has(i.scope) || i.grants.some((g) => holders.has(g.to))) && clearedFor(i);
  // Dropped once opened, for that or for a sealed item's facet: no statement could leave them out of its count.
  const dropped = new Set<string>();
  const open = (rows: readonly Row[]) =>
    rows.flatMap((r) => {
      const item = openedRow(db, r);
      if (item !== undefined && truly(item)) return [item];
      dropped.add(String(r.id));
      return [];
    });
  const sealed = new Map<string, MemoryItem[]>();
  const sealedOf = (scopes: readonly string[], others: boolean) => {
    const key = `${others} ${list(scopes)}`;
    let got = sealed.get(key);
    if (got === undefined) {
      got = open(run(sealedStatement(a, scopes, others)));
      sealed.set(key, got);
    }
    return got;
  };
  let granted: MemoryItem[] | undefined;
  let grants = 0;
  const readGranted = (which: Sql, examined?: number) => {
    const rows = run(grantedStatement(a, which, examined));
    grants = Number(rows.find((r) => r.id === null)?.n ?? 0);
    return open(rows.filter((r) => r.id !== null));
  };
  const grantedNow = (examined: number | undefined) => {
    granted ??= readGranted(mayHold(db, words), examined);
    return granted;
  };
  const total = projectedTotal(db);
  const some = (ids: readonly string[]) =>
    ids.length === 0 ? [] : open(run(byIdsStatement(a, ids)));
  const lookup: Omit<HitLookup, "size"> = {
    get: (id) => some([id])[0],
    outside: (within) => grantedNow(undefined).filter((i) => !within.has(i.scope)),
    some,
    among: (rows) => {
      // The index gave these by their columns, an owner's among them.
      const unsure = rows.filter((i) => lossy(i.owner)).map((i) => i.id);
      const stored = unsure.length === 0 ? undefined : itemsById(db, unsure);
      return rows
        .map((i) => {
          const owner = stored?.get(i.id)?.owner;
          return owner === undefined || owner === i.owner ? i : { ...i, owner };
        })
        .filter((i) => readable.has(i.scope) && clearedFor(i));
    },
    byContent: (scopes, examined) => {
      // Sealed content has to be opened to count what a facet keeps, so on a
      // log that seals the deadline bounds no granted item.
      const bound = sealingProvider(db) === undefined ? examined : undefined;
      const byGrant = grantedNow(bound);
      return {
        items: [
          ...sealedOf(scopes, false),
          ...byGrant.filter((i) => !scopes.includes(i.scope)),
          ...(clear === undefined || heard !== undefined
            ? []
            : run(ownStatement(a, clear, words))
                .map((r) => parseItem(db, r.body))
                .filter((i) => i.owner === actor.id)),
        ],
        late: bound !== undefined && grants > bound,
      };
    },
    returned: (items): Returned => {
      const missing = items.filter((i) => i.content === undefined).map((i) => i.id);
      const named = items.flatMap((i) => (i.content === undefined ? [] : i.lineage));
      const whole = new Map<string, MemoryItem>();
      const shown = new Map<string, MemoryItem>();
      if (items.length > 0)
        for (const r of run(returnedStatement(a, missing, named, heard !== undefined))) {
          if (Number(r.named) === 0) whole.set(String(r.id), parseItem(db, r.body));
          else {
            let item = r.body === null || r.body === undefined ? judgedRow(r) : openedRow(db, r);
            if (item !== undefined && [item.owner, ...item.grants.map((g) => g.to)].some(lossy))
              item = some([item.id])[0];
            if (item !== undefined && truly(item)) shown.set(String(r.id), item);
          }
        }
      return { whole, named: (id) => shown.get(id) };
    },
  };
  const reaching = (size: () => number): ReachNow => ({
    get live(): readonly MemoryItem[] {
      throw new Error("reachByHits: a guard on the text index asks about its hits, never the list");
    },
    get outOfReach() {
      return total - size();
    },
    lookup: { ...lookup, size: 0 },
    hits: { ...lookup, size: 0 },
    whole: (ids) => itemsById(db, ids),
    current: lookup.get,
    restate: () => undefined,
  });
  // An audience's guard counts what it reaches itself (heardCount).
  if (heard !== undefined)
    return heardNow(
      db,
      policy,
      actor,
      reaching(() => 0),
      heard,
      clear,
    );
  const [n] = run(countStatement(a));
  // A question with no indexed word matches no item, but its granted items are
  // counted, and on a log that seals, those whose facet only their content
  // tells are opened, always, so that whether any is withheld is not told by
  // opening them.
  if (words.length === 0) {
    const opens = sealingProvider(db) !== undefined;
    if (opens) sealedOf(foreign(readable, actor), true);
    granted = readGranted(opens ? { sql: ` AND ${sealedMark(db)}`, params: [] } : NONE);
  }
  return reaching(() => Number(n?.n ?? 0) + grants - dropped.size);
}

/**
 * The statements a guard with no audience makes of its reach before its fetch,
 * for a backend that sends them with the transaction's begin (prefetch.ts):
 * the very text and parameters run a moment later, with the tables each reads,
 * and the text alone of the one that reads what it returns.
 */
export function hitsStatements(
  db: Db,
  policy: Policy,
  actor: Actor,
  ask: {
    at: string;
    words: readonly string[];
    clear: ClearSql | undefined;
    /** The deadline's bound on the granted items it matches, guessed. */
    examined: number | undefined;
  },
): Prefetch[] {
  const { words, clear } = ask;
  const a: Asking = { db, policy, actor, at: ask.at, clear };
  const reads = ["items", "item_grants", "item_counts", "item_text_rows", "withholds"];
  const scopes = readableScopes(policy, actor);
  const out = [countStatement(a)];
  const opens = sealingProvider(db) !== undefined;
  if (words.length > 0) {
    const bound = opens ? undefined : ask.examined;
    out.push(sealedStatement(a, scopes, false), grantedStatement(a, mayHold(db, words), bound));
    if (clear !== undefined) out.push(ownStatement(a, clear, words));
  } else {
    if (opens) out.push(sealedStatement(a, foreign(scopes, actor), true));
    out.push(grantedStatement(a, opens ? { sql: ` AND ${sealedMark(db)}`, params: [] } : NONE));
  }
  return [
    ...out.map((s) => ({ ...s, reads })),
    // What the guard returns is not known yet; its statement is one text whatever that is (card GV59g).
    { sql: returnedStatement(a, [], [], false).sql, params: [], reads, later: true },
  ];
}

/**
 * Card GV59d2: the items under `ids` that `actor` reaches at the access time
 * `at` (a scope it reads as a member, or a grant naming it, live or not),
 * whole. An id the log never held, one out of reach, one above the reader's
 * clearance and one a withhold keeps from it are alike: no row of theirs
 * leaves the database, but a sealed item of another person's own whose facet
 * only its content tells (the module comment), dropped here once opened. So is
 * one that only a principal the database takes for this one reaches: whom an
 * owner, a scope or a grant names is decided last, on the record itself.
 */
export function reachedItems(
  db: Db,
  policy: Policy,
  actor: Actor,
  at: string,
  clear: ClearSql | undefined,
  ids: readonly string[],
): Map<string, MemoryItem> {
  const s = byIdsStatement({ db, policy, actor, at, clear }, ids);
  const scopes = new Set(readableScopes(policy, actor));
  const holders = new Set(grantHolders(policy, actor));
  const cleared = clear === undefined ? undefined : new Set(clear.partitions);
  const out = new Map<string, MemoryItem>();
  for (const r of db.prepare(s.sql).all(...s.params)) {
    const item = openedRow(db, r);
    if (item === undefined) continue;
    if (!scopes.has(item.scope) && !item.grants.some((g) => holders.has(g.to))) continue;
    if (cleared !== undefined && item.owner !== actor.id && !cleared.has(clearPartition(item)))
      continue;
    out.set(item.id, item);
  }
  return out;
}

/**
 * Card GV59d2: what keeps the item `i` from `actor` at the access time `at`,
 * its clearance or a withhold, whatever its scope. `persons` lists, in one
 * column `person`, the owners whose withholds may keep one of the items asked
 * about; `with` follows a WITH, `not` an item's WHERE. `facets` says, as wide
 * whatever it is, which facets the item's owner keeps back: with one, only its
 * content tells of a sealed item (openedRow).
 */
export function keptFrom(
  db: Db,
  actor: Actor,
  at: string,
  clear: ClearSql | undefined,
  persons: { sql: string; params: Param[] },
): { with: Sql; not: Sql; facets: string } {
  const held = heldOf(db, actor.id, at, persons);
  const cleared = clearCond(db, "i", clear);
  return {
    with: held.with,
    not: { sql: `${cleared.sql}${held.not}`, params: cleared.params },
    facets: held.facets,
  };
}

/**
 * Card GV59d2: what `person` keeps back at `at` that may cover the item `id`:
 * whether a row for the item or a pause does, and whether they keep back a
 * facet. One row as wide whatever they keep back, so a reader shown another
 * person's item is told nothing of how much else they do.
 */
export function heldOne(
  db: Db,
  person: string,
  id: string,
  at: string,
): { all: boolean; facet(of: string | undefined): boolean } {
  const facets = FACETS.map((f) => `max(CASE WHEN w.facet = '${f}' THEN 1 ELSE 0 END)`).join(
    " || '' || ",
  );
  const r = db
    .prepare(
      `SELECT max(CASE WHEN w.target = 'pause' OR (w.target = 'item' AND w.item_id = ${asker(db)}) THEN 1 ELSE 0 END) AS every,
         ${facets} AS facets FROM withholds w WHERE w.person = ${asker(db)} AND ${inForce(db)}`,
    )
    .get(id, person, instantKey(at));
  const mask = String(r?.facets ?? "");
  return {
    all: Number(r?.every ?? 0) === 1,
    facet: (of) => mask[(FACETS as readonly string[]).indexOf(of ?? "")] === "1",
  };
}
