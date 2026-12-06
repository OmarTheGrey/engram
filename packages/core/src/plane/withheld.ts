// The read filter's withhold check for every caller of the read filter but
// Plane.read itself (card TW11, ADR XXXX): who-can-read, the scope list,
// explain-absent, the supersede plan, the scope diff, the lints, the
// findings and every answer that shows an item through visible.ts's
// EventView. A leaf beside read.ts, so those callers import it without a
// cycle through the plane's withhold acts (plane/withhold.ts).
import type { Db } from "../db/db.ts";
import { holding, type Withheld, type WithholdRow } from "../policy/withhold.ts";
import type { MemoryItem } from "../schema.ts";
import { logHead, withheldAt, withholdMarked } from "./read.ts";
import { withholdRows } from "./withhold-table.ts";

/**
 * The read filter's withhold check for a caller other than Plane.read, at
 * `at` (an access time, never before the log's head): it reads the log's
 * head first, so it is current on any handle, and the rows only once the
 * log ever held an allowed set or pause. Undefined when nothing is held
 * back at `at`.
 */
export function withholdLookup(db: Db, at: string): Withheld | undefined {
  logHead(db);
  return withheldAt(db, at);
}

/**
 * The rows in force at `at` that cover `item`, read as withholdLookup reads
 * them (none on a log that never held a withhold): for an answer that names
 * what holds an item back, to its owner.
 */
export function heldRows(db: Db, item: MemoryItem, at: string): WithholdRow[] {
  logHead(db);
  return withholdMarked(db) ? holding(withholdRows(db, item.owner), item, at) : [];
}
