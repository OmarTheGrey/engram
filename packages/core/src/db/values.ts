// One parameter for a list of values (card GV3's review): a JSON array, read
// back one value per row by the backend's JSON functions.
import { storable } from "../text.ts";
import type { Db } from "./db.ts";

/**
 * The parameter a list of ids, scopes or holders is sent as: a JSON array of
 * those a text column can hold (card GV72). One with U+0000 or half of a
 * surrogate pair equals no stored value: Postgres would refuse the whole
 * statement for it, and a driver sends it as U+FFFD, which is another's.
 */
export const listOf = (values: Iterable<string>): string =>
  JSON.stringify([...values].filter(storable));

/**
 * An id of a stored record as its column keeps it (card GV72). Either driver
 * writes half of a surrogate pair as U+FFFD; Postgres holds no U+0000, and
 * takes the same mark for it, which says the column is not the whole id, so
 * whose it is is judged on the record (plane/hits.ts, lossy). Only a log older
 * than the card holds such an id.
 */
export const columnText = (db: Pick<Db, "dialect">, text: string): string =>
  db.dialect === "postgres" || marking.has(db) ? text.replaceAll("\u0000", "\ufffd") : text;

/**
 * An id as a statement seeks it where it may be one only an older log holds:
 * as the column keeps it, so its look-alikes come with it and each row is
 * then told by the record's own id (card GV72).
 */
export const soughtAs = (db: Pick<Db, "dialect">, id: string): string =>
  columnText(db, id).toWellFormed();

const marking = new WeakSet<Pick<Db, "dialect">>();
/** Has `copy` keep an id as `log`'s database does, so the two are compared alike (log/projection-verify.ts). */
export function keepAs(copy: Db, log: Db): void {
  if (log.dialect === "postgres") marking.add(copy);
}

/**
 * A list of values as one parameter (a JSON array) and the subquery that
 * reads it back, one value per row in a column named value: a statement over many ids binds one
 * parameter, never one per item (read-erasure.test.ts), and is one statement
 * however long the list.
 */
// On Postgres the parameter is text, cast to jsonb in SQL: bound as jsonb, the
// driver would encode the JSON text again, as one string.
export function valueList(db: Pick<Db, "dialect">): string {
  return db.dialect === "postgres"
    ? "(SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))"
    : "(SELECT value FROM json_each(?))";
}

/**
 * The statement reading `columns` of the rows of `table` whose `key` (an
 * indexed column) a JSON array (one parameter) lists: numbers for a seq, text
 * otherwise. A column may be an expression named with AS. On Postgres each value is a lateral seek, as itemsByIdsSql
 * explains.
 */
export function rowsByKeySql(
  db: Pick<Db, "dialect">,
  table: string,
  key: { column: string; type: "bigint" | "text" },
  columns: readonly string[],
): string {
  if (db.dialect === "postgres")
    return `SELECT ${columns.map((c) => `r.${c.split(" AS ").at(-1)}`).join(", ")}
      FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)
      CROSS JOIN LATERAL (SELECT ${columns.join(", ")} FROM ${table}
        WHERE ${key.column} = t.value::${key.type} OFFSET 0) r`;
  return `SELECT ${columns.join(", ")} FROM ${table} WHERE ${key.column} IN (SELECT value FROM json_each(?))`;
}

/** rowsByKeySql by seq. */
export const rowsBySeqSql = (
  db: Pick<Db, "dialect">,
  table: string,
  columns: readonly string[],
): string => rowsByKeySql(db, table, { column: "seq", type: "bigint" }, columns);

/**
 * The statement reading `columns` of the projected items whose ids a JSON
 * array (one parameter) lists. On Postgres each id is a lateral seek of the
 * key (kept apart by OFFSET 0, compared in the key's collation), so it is
 * planned as a seek whatever the statistics say; `id IN (subquery)` was
 * planned as a hash join scanning the items on a log not yet analysed.
 */
export function itemsByIdsSql(db: Pick<Db, "dialect">, columns: readonly string[]): string {
  if (db.dialect === "postgres")
    return `SELECT ${columns.map((c) => `i.${c}`).join(", ")}
      FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)
      CROSS JOIN LATERAL (SELECT ${columns.join(", ")} FROM items
        WHERE id = t.value COLLATE "C" OFFSET 0) i`;
  return `SELECT ${columns.join(", ")} FROM items WHERE id IN (SELECT value FROM json_each(?))`;
}
