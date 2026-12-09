// The side table of card TW19's voice locks (migration 12, ADR 0070): one
// row per person whose voice was ever locked or unlocked, holding whether it
// is locked now, whether the last change was an agent's under the person's
// delegated authority, and whether the person has seen that change. A leaf
// module: the keyed write (twin/slots.ts) reads it without importing the
// plane's lock acts (plane/voice.ts).
import type { Db } from "../db/db.ts";
import { currentItems, eventsByItem } from "../events.ts";
import type { MemoryItem } from "../schema.ts";
import { isVoiceItem, VOICE_PATH_MARK } from "../twin/voice.ts";

/** The side table's name (migration 12). */
export const VOICE_LOCK_TABLE = "voice_locks";

const COLUMNS = "person, locked, agent, seen, label_notice, set_at, set_seq";

/** A person's lock as the table holds it. */
export interface VoiceLockRow {
  /** The person, person:<id>: their voice lives in their own person scope. */
  person: string;
  locked: boolean;
  /** The last change was made by an agent under the person's delegated authority. */
  agent: boolean;
  /** The person has seen that change (always true for the person's own change). */
  seen: boolean;
  /** An agent hid the AI label on a draft to the person, not yet seen (card TW19's review). */
  label_notice: boolean;
  set_at: string;
  /** The seq of the change's `gate` event. */
  set_seq: number;
}

const hasTable = new WeakMap<Db, boolean>();

/** Whether `db` holds migration 12's table; a present table is cached per handle. */
export function voiceLockTable(db: Db): boolean {
  if (hasTable.get(db)) return true;
  const sql =
    db.dialect === "postgres"
      ? `SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = '${VOICE_LOCK_TABLE}'`
      : `SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = '${VOICE_LOCK_TABLE}'`;
  const present = Number(db.prepare(sql).get()?.n) > 0;
  if (present) hasTable.set(db, true);
  return present;
}

/** `person`'s row, or undefined (never locked, or no table). */
export function voiceLockRow(db: Db, person: string): VoiceLockRow | undefined {
  if (!voiceLockTable(db)) return undefined;
  const r = db.prepare(`SELECT ${COLUMNS} FROM ${VOICE_LOCK_TABLE} WHERE person = ?`).get(person);
  if (r === undefined) return undefined;
  return {
    person: String(r.person),
    locked: Number(r.locked) === 1,
    agent: Number(r.agent) === 1,
    seen: Number(r.seen) === 1,
    label_notice: Number(r.label_notice) === 1,
    set_at: String(r.set_at),
    set_seq: Number(r.set_seq),
  };
}

/** Whether `person`'s voice is locked. */
export const voiceLocked = (db: Db, person: string): boolean =>
  voiceLockRow(db, person)?.locked === true;

/** Writes `row` in place of the person's row. */
export function putVoiceLock(db: Db, row: VoiceLockRow): void {
  db.prepare(`DELETE FROM ${VOICE_LOCK_TABLE} WHERE person = ?`).run(row.person);
  db.prepare(`INSERT INTO ${VOICE_LOCK_TABLE} (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    row.person,
    row.locked ? 1 : 0,
    row.agent ? 1 : 0,
    row.seen ? 1 : 0,
    row.label_notice ? 1 : 0,
    row.set_at,
    row.set_seq,
  );
}

/** Marks the person's row seen. */
export function seeVoiceLockRow(db: Db, person: string): void {
  db.prepare(`UPDATE ${VOICE_LOCK_TABLE} SET seen = 1, label_notice = 0 WHERE person = ?`).run(
    person,
  );
}

/**
 * Deletes `person`'s row; returns the rows deleted. The offboarding's sweep
 * of the person-keyed side tables calls it (side-tables.ts).
 */
export function sweepVoiceLocks(db: Db, person: string): number {
  // Every log a plane opens is migrated (migrate.ts), so the table is there.
  return Number(db.prepare(`DELETE FROM ${VOICE_LOCK_TABLE} WHERE person = ?`).run(person).changes);
}

/**
 * Whether the item's current version came through the voice path (card
 * TW19's review, finding 1): its write event, read from the log, says so in
 * the reason only the voice path's keyed write writes (VOICE_PATH_MARK).
 * Never the provenance ref, which a client sets.
 */
export function viaVoicePath(db: Db, item: Pick<MemoryItem, "id" | "version">): boolean {
  return eventsByItem(db, item.id).some(
    (e) =>
      e.decision === "allow" &&
      e.item?.version === item.version &&
      e.reason.includes(VOICE_PATH_MARK),
  );
}

/**
 * Whether `lines` (a voice's `style:` lines) are the plane's own measure: the
 * same lines in a voice item of `person` that came through the voice path.
 */
export function measuredStyle(db: Db, person: string, lines: readonly string[]): boolean {
  return currentItems(db).some((i) => {
    if (i.owner !== person || !isVoiceItem(i)) return false;
    const value = (i.content as { value?: unknown }).value;
    return Array.isArray(value) && lines.every((l) => value.includes(l)) && viaVoicePath(db, i);
  });
}
