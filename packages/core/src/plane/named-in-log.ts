// An id only an older log holds (card GV72, ADR 0079). The plane refuses an id
// that holds half of a surrogate pair, U+0000 or U+FFFD, so no one acts, is
// granted or is named by one any more. A log written before the card may name
// a person so, and what it holds of them stays theirs to take with them and
// theirs to have erased: their own export, and an offboarding of them, take
// the id where a record of the log is by them, of them or for them, and no
// other call does.
//
// Told by the events themselves, never by a column. A column keeps half of a
// surrogate pair as U+FFFD, so to it such a person and their look-alike are
// one; a stored body writes the half as an escape, in plain letters, which no
// other id is written as. And told by the fields that hold an id: anyone may
// write any text in an item's content, a reference or a note, and a name
// quoted there is nobody's.
import type { Db } from "../db/db.ts";
import type { MemoryEvent } from "../schema.ts";
import { idProblem } from "../text.ts";

/** Events that hold the text, read at once. */
const BATCH = 200;

/** Whether `event` is by `id`, or carries an item it owns, wrote or was granted. */
function names(event: MemoryEvent, id: string): boolean {
  const { actor, item } = event;
  return (
    actor === id ||
    (item !== null &&
      item !== undefined &&
      (item.owner === id || item.provenance.actor === id || item.grants.some((g) => g.to === id)))
  );
}

/**
 * `id` when it is one the plane refuses and a record of the log is by it, of
 * it or granted to it; else undefined. A scan of the log, for such an id alone.
 */
export function namedInLog(db: Db, id: unknown): string | undefined {
  if (typeof id !== "string" || idProblem(id) === null) return undefined;
  const at = db.dialect === "postgres" ? "position(CAST(? AS text) IN body)" : "instr(body, ?)";
  const page = db.prepare(
    `SELECT seq, body FROM events WHERE seq > ? AND ${at} > 0 ORDER BY seq LIMIT ${BATCH}`,
  );
  for (let after = -1; ; ) {
    const rows = page.all(after, JSON.stringify(id));
    if (rows.some((r) => names(JSON.parse(String(r.body)) as MemoryEvent, id))) return id;
    if (rows.length < BATCH) return undefined;
    after = Number(rows.at(-1)?.seq);
  }
}
