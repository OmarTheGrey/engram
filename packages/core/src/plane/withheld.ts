// The read filter's withhold check for every caller of the read filter but
// Plane.read itself (card TW11, ADR XXXX): who-can-read, the scope list,
// explain-absent, the supersede plan, the scope diff, the lints, the
// findings and every answer that shows an item through visible.ts's
// EventView. A leaf beside read.ts, so those callers import it without a
// cycle through the plane's withhold acts (plane/withhold.ts).

import type { Actor } from "../actor.ts";
import type { Db } from "../db/db.ts";
import { holding, ownRead, type Withheld, type WithholdRow } from "../policy/withhold.ts";
import type { MemoryItem } from "../schema.ts";
import { accessTime, logHead, withheldAt, withholdMarked } from "./read.ts";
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

/**
 * `item` as an act that names it by id takes it (card TW11's review, F1 and
 * F3): undefined when a withhold in force at `at` (judged at the log's
 * access time) keeps it from `actor`, so a promotion, an approval, a
 * procedure's admission, a grant change, a confirmation or a write under its
 * id answers as for an id the log never held, to a grantee and to a member
 * of the owner's scope alike. Its owner is always given it.
 */
export function unlessHeld(
  db: Db,
  actor: Actor,
  item: MemoryItem | undefined,
  at: string,
): MemoryItem | undefined {
  if (item === undefined || ownRead(actor, item)) return item;
  return withholdLookup(db, accessTime(db, at))(actor, item) ? undefined : item;
}
