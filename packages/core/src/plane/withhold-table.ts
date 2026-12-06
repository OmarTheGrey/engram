// The side table of card TW11's withholds (migration 10, ADR XXXX): reading
// its rows and deleting a person's. A leaf module, so the read path
// (read.ts) reads rows without importing the plane's withhold acts
// (plane/withhold.ts), which import the read path's mark.
import type { Db } from "../db/db.ts";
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
