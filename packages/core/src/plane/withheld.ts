// The read filter's withhold check for every caller of the read filter but
// Plane.read itself (card TW11, ADR XXXX): who-can-read, the scope list,
// explain-absent, the supersede plan, the scope diff, the lints, the
// findings and every answer that shows an item through visible.ts's
// EventView. A leaf beside read.ts, so those callers import it without a
// cycle through the plane's withhold acts (plane/withhold.ts).
import type { Db } from "../db/db.ts";
import { holding, ownRead, type Withheld, type WithholdRow } from "../policy/withhold.ts";
import type { MemoryItem } from "../schema.ts";
import { logHead, withheldAt, withholdMarked } from "./read.ts";
import { withholdRows } from "./withhold-table.ts";

/**
 * The read filter's withhold check for a caller other than Plane.read, at
 * `at` (an access time, never before the log's head). Lazy: it asks the log
 * nothing until it is first asked about an item for a reader who is not the
 * item's owner, so a call that never shows another's item (an owner's
 * acceptance, say) runs no statement it did not run before; then it reads
 * the log's head, so it is current on any handle, and the rows only once the
 * log ever held an allowed set or pause.
 */
export function withholdLookup(db: Db, at: string): Withheld {
  let loaded: Withheld | undefined | null = null;
  return (reader, item) => {
    if (ownRead(reader, item)) return false;
    if (loaded === null) {
      logHead(db);
      loaded = withheldAt(db, at);
    }
    return loaded?.(reader, item) ?? false;
  };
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
