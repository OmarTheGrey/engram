// The side table of card TW11's withholds (migration 10, ADR 0069): reading
// its rows and deleting a person's. A leaf module, so the read path
// (read.ts) reads rows without importing the plane's withhold acts
// (plane/withhold.ts), which import the read path's mark.
import type { Db } from "../db/db.ts";
import { listOf } from "../db/values.ts";
import type { WithholdLevel, WithholdRow, WithholdTarget } from "../policy/withhold.ts";

/** The side table's name (migration 10). */
export const WITHHOLD_TABLE = "withholds";

export const WITHHOLD_COLUMNS =
  "id, person, target, item_id, facet, level, until, set_by, set_at, set_seq, agent";

/** Whether `db` holds migration 10's table; a present table is cached per handle. */
const hasTable = new WeakMap<Db, boolean>();

export function withholdTable(db: Db): boolean {
  if (hasTable.get(db)) return true;
  const sql =
    db.dialect === "postgres"
      ? `SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = '${WITHHOLD_TABLE}'`
      : `SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = '${WITHHOLD_TABLE}'`;
  const present = Number(db.prepare(sql).get()?.n) > 0;
  if (present) hasTable.set(db, true);
  return present;
}

const text = (v: unknown): string | undefined =>
  v === null || v === undefined ? undefined : String(v);

/** A row as the plane reads it: absent fields left out. */
function rowOf(r: Readonly<Record<string, unknown>>): WithholdRow {
  const item = text(r.item_id);
  const facet = text(r.facet);
  const until = text(r.until);
  return {
    id: String(r.id),
    person: String(r.person),
    target: String(r.target) as WithholdTarget,
    ...(item === undefined ? {} : { item_id: item }),
    ...(facet === undefined ? {} : { facet }),
    level: String(r.level) as WithholdLevel,
    ...(until === undefined ? {} : { until }),
    set_by: String(r.set_by),
    set_at: String(r.set_at),
    set_seq: Number(r.set_seq),
    agent: Number(r.agent) === 1,
  };
}

/** Every row, or `person`'s, in the order set; none without the table. */
export function withholdRows(db: Db, person?: string): WithholdRow[] {
  if (!withholdTable(db)) return [];
  const rows =
    person === undefined
      ? db.prepare(`SELECT ${WITHHOLD_COLUMNS} FROM ${WITHHOLD_TABLE} ORDER BY set_seq`).all()
      : db
          .prepare(
            `SELECT ${WITHHOLD_COLUMNS} FROM ${WITHHOLD_TABLE} WHERE person = ? ORDER BY set_seq`,
          )
          .all(person);
  return rows.map(rowOf);
}

/**
 * The withhold statement of a reader's reach (card GV8; card GV52, rows 12
 * and 32): one statement, one shape whatever the lists hold. Its parameters:
 * the reader's readable member scopes and its grant holders, each a JSON
 * array (db/values.ts), the holders again, and the person whose pause a
 * narrowed read asks about (or the empty string).
 */
function reachedRowsSql(db: Db): string {
  const cols = WITHHOLD_COLUMNS.split(", ");
  const w = cols.map((c) => `w.${c}`).join(", ");
  if (db.dialect === "postgres") {
    const list = (alias: string) => `jsonb_array_elements_text(CAST(? AS text)::jsonb) AS ${alias}`;
    return `SELECT ${w} FROM ${list("t(value)")}
      CROSS JOIN LATERAL (SELECT ${WITHHOLD_COLUMNS} FROM ${WITHHOLD_TABLE} WHERE person = t.value COLLATE "C" OFFSET 0) w
    UNION
    SELECT ${w} FROM (SELECT DISTINCT i.scope FROM ${list("h(holder)")}
        CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder OFFSET 0) g
        CROSS JOIN LATERAL (SELECT scope FROM items WHERE id = g.item_id OFFSET 0) i) s
      CROSS JOIN LATERAL (SELECT ${WITHHOLD_COLUMNS} FROM ${WITHHOLD_TABLE} WHERE person = s.scope COLLATE "C" OFFSET 0) w
      WHERE w.target <> 'item' OR EXISTS (SELECT 1 FROM ${list("x(holder)")}
        CROSS JOIN LATERAL (SELECT 1 FROM item_grants WHERE holder = x.holder AND item_id = w.item_id OFFSET 0) y)
    UNION
    SELECT ${WITHHOLD_COLUMNS} FROM ${WITHHOLD_TABLE} WHERE person = ? AND target = 'pause'
    ORDER BY set_seq`;
  }
  // SQLite runs a CROSS JOIN's left side as the outer loop, so each listed
  // person and each scope reached through a grant seeks the person index.
  return `SELECT ${w} FROM json_each(?) AS t CROSS JOIN ${WITHHOLD_TABLE} AS w ON w.person = t.value
    UNION
    SELECT ${w} FROM (SELECT DISTINCT i.scope FROM item_grants g JOIN items i ON i.id = g.item_id
        WHERE g.holder IN (SELECT value FROM json_each(?))) AS s
      CROSS JOIN ${WITHHOLD_TABLE} AS w ON w.person = s.scope
      WHERE w.target <> 'item' OR EXISTS (SELECT 1 FROM item_grants x
        WHERE x.item_id = w.item_id AND x.holder IN (SELECT value FROM json_each(?)))
    UNION
    SELECT ${WITHHOLD_COLUMNS} FROM ${WITHHOLD_TABLE} WHERE person = ? AND target = 'pause'
    ORDER BY set_seq`;
}

/**
 * The rows a read by `reader` can need, in the order set (card GV8; card
 * GV52, rows 12 and 32): a withhold covers only an item of its person's own
 * scope that the person owns (policy/withhold.ts covers), so a read needs
 * the rows of the persons whose scope its reach touches, and no other.
 * `scopes` are the reader's readable member scopes, every item of which it
 * reaches: each one's rows are read. `holders` are its grant holders
 * (items.ts grantHolders): of a person scope it reaches only through grants,
 * its facet rows and its pause are read (a person's own state, at most
 * WITHHOLD_LIMIT rows), and of its item rows only those naming an item a
 * holder is granted, so a withhold of an item out of the reader's reach is
 * never read. So the facet rows and the pause of a person reached only
 * through grants are read whatever they cover, and rows read move with
 * their number: a channel stated in guard.ts, not closed (card GV8's
 * review). `pauseOf`, the person a narrowed read is about (card TW11's
 * review, F2), adds that person's pause alone, read whether or not the
 * reader reaches anything of theirs. Index seeks only: the
 * withholds by person, the grant index by holder, the items by key
 * (guard-plans.test.ts). None without the table.
 */
export function withholdRowsReached(
  db: Db,
  scopes: readonly string[],
  holders: readonly string[],
  pauseOf: string | undefined,
): WithholdRow[] {
  if (!withholdTable(db)) return [];
  const holderList = listOf(holders);
  return db
    .prepare(reachedRowsSql(db))
    .all(listOf(scopes), holderList, holderList, pauseOf ?? "")
    .map(rowOf);
}

/** The row under `id`, or undefined. */
export function withholdRowById(db: Db, id: string): WithholdRow | undefined {
  if (!withholdTable(db)) return undefined;
  const r = db.prepare(`SELECT ${WITHHOLD_COLUMNS} FROM ${WITHHOLD_TABLE} WHERE id = ?`).get(id);
  return r === undefined ? undefined : rowOf(r);
}

/** Inserts `row`. */
export function insertWithhold(db: Db, row: WithholdRow): void {
  db.prepare(
    `INSERT INTO ${WITHHOLD_TABLE} (${WITHHOLD_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.id,
    row.person,
    row.target,
    row.item_id ?? null,
    row.facet ?? null,
    row.level,
    row.until ?? null,
    row.set_by,
    row.set_at,
    row.set_seq,
    row.agent ? 1 : 0,
  );
}

/** Deletes the row under `id`. */
export function deleteWithhold(db: Db, id: string): void {
  db.prepare(`DELETE FROM ${WITHHOLD_TABLE} WHERE id = ?`).run(id);
}

/**
 * Deletes every withhold naming `person`: of their scope, or set by them.
 * Returns the rows deleted. The offboarding's sweep of the person-keyed side
 * tables calls it (side-tables.ts).
 */
export function sweepWithholds(db: Db, person: string): number {
  // One statement, no look at the catalogue: every log a plane opens is
  // migrated (migrate.ts), so the table is there.
  return Number(
    db.prepare(`DELETE FROM ${WITHHOLD_TABLE} WHERE person = ? OR set_by = ?`).run(person, person)
      .changes,
  );
}
