// The side table of card TW18's review-first marks (migration 13, ADR 0053
// as card TW18 amends it): reading its rows, adding and deleting one, and
// deleting every row naming a person. A leaf module, so the responder
// (twin-answer.ts) reads marks without importing the hold's acts (hold.ts),
// which import the responder.
import type { Db } from "../db/db.ts";

/** The side table's name (migration 13). */
export const REVIEW_MARK_TABLE = "review_marks";

/** What a mark holds back: answers whose evidence holds a fact of a facet, answers to one asker, or every answer. */
export type ReviewTargetKind = "facet" | "asker" | "all";

/** One review-first mark, as the plane reads it. */
export interface ReviewMarkRow {
  id: string;
  /** Whose twin's answers it holds: the person, `person:<id>`. */
  person: string;
  target: ReviewTargetKind;
  /** The facet, for a facet mark; else null. */
  facet: string | null;
  /** The asker, for an asker mark; else null. */
  asker: string | null;
  /** Who set it (the person's principal) and the event's time and seq. */
  set_by: string;
  set_at: string;
  set_seq: number;
  /** An agent set it under the person's delegated authority. */
  agent: boolean;
}

const COLUMNS = "id, person, target, facet, asker, set_by, set_at, set_seq, agent";

/** Whether `db` holds migration 13's table; a present table is cached per handle. */
const hasTable = new WeakMap<Db, boolean>();

export function reviewMarkTable(db: Db): boolean {
  if (hasTable.get(db)) return true;
  const sql =
    db.dialect === "postgres"
      ? `SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = '${REVIEW_MARK_TABLE}'`
      : `SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = '${REVIEW_MARK_TABLE}'`;
  const present = Number(db.prepare(sql).get()?.n) > 0;
  if (present) hasTable.set(db, true);
  return present;
}

const text = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

function rowOf(r: Readonly<Record<string, unknown>>): ReviewMarkRow {
  return {
    id: String(r.id),
    person: String(r.person),
    target: String(r.target) as ReviewTargetKind,
    facet: text(r.facet),
    asker: text(r.asker),
    set_by: String(r.set_by),
    set_at: String(r.set_at),
    set_seq: Number(r.set_seq),
    agent: Number(r.agent) === 1,
  };
}

/** `person`'s marks in the order set; none without the table. */
export function reviewMarkRows(db: Db, person: string): ReviewMarkRow[] {
  if (!reviewMarkTable(db)) return [];
  return db
    .prepare(`SELECT ${COLUMNS} FROM ${REVIEW_MARK_TABLE} WHERE person = ? ORDER BY set_seq`)
    .all(person)
    .map(rowOf);
}

/** The mark under `id`, or undefined. */
export function reviewMarkById(db: Db, id: string): ReviewMarkRow | undefined {
  if (!reviewMarkTable(db)) return undefined;
  const r = db.prepare(`SELECT ${COLUMNS} FROM ${REVIEW_MARK_TABLE} WHERE id = ?`).get(id);
  return r === undefined ? undefined : rowOf(r);
}

/** Inserts `row`. */
export function insertReviewMark(db: Db, row: ReviewMarkRow): void {
  db.prepare(
    `INSERT INTO ${REVIEW_MARK_TABLE} (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.id,
    row.person,
    row.target,
    row.facet,
    row.asker,
    row.set_by,
    row.set_at,
    row.set_seq,
    row.agent ? 1 : 0,
  );
}

/** Deletes the mark under `id`. */
export function deleteReviewMark(db: Db, id: string): void {
  db.prepare(`DELETE FROM ${REVIEW_MARK_TABLE} WHERE id = ?`).run(id);
}

/**
 * Deletes every mark naming `person`: of their twin, set by them, or naming
 * them as the asker it holds answers to. Returns the rows deleted. The
 * offboarding's sweep of the person-keyed side tables calls it
 * (side-tables.ts).
 */
export function sweepReviewMarks(db: Db, person: string): number {
  return Number(
    db
      .prepare(`DELETE FROM ${REVIEW_MARK_TABLE} WHERE person = ? OR set_by = ? OR asker = ?`)
      .run(person, person, person).changes,
  );
}
