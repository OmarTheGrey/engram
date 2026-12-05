// Where an item's current content came from, read from the log (card TW6's
// review fix pass, ReadWithin.origins): never from a field of the item, which
// a record in a store folder can forge (its provenance kind, actor or ref),
// only from the plane's own events. Pure over the item's events; one indexed
// lookup per item (events_item), made only for the items a narrowed read
// returned and only when the reader asked for origins.

import { strictContentHash } from "../content-hash.ts";
import type { Db } from "../db/db.ts";
import { eventsByItem } from "../events.ts";
import type { ItemOrigin } from "../plane.ts";
import type { MemoryEvent, MemoryItem } from "../schema.ts";
import { ADOPTION_PREFIX } from "./commit.ts";

/** Whether an event is one of adoption's (every adoption reason starts with ADOPTION_PREFIX). */
export const isAdoptionEvent = (e: Pick<MemoryEvent, "reason">) =>
  e.reason.startsWith(ADOPTION_PREFIX);

/**
 * The origin of `item`'s current content from its events in log order: the
 * first allowed event carrying the item since its content last changed (a
 * write, or the promotion that made the id) says whether it was adopted from
 * a store or made through the plane by the item's owner, and an allowed
 * promotion by the owner after it says the owner accepted it. An item a
 * promotion made counts as made by whoever promoted it.
 */
export function originOf(item: MemoryItem, events: readonly MemoryEvent[]): ItemOrigin {
  const current = strictContentHash(item.content);
  let first: MemoryEvent | undefined;
  let firstSeq = -1;
  for (const e of events) {
    if (e.decision !== "allow" || e.item === undefined || e.item === null) continue;
    if (strictContentHash(e.item.content) !== current) {
      first = undefined;
      continue;
    }
    if (first === undefined) {
      first = e;
      firstSeq = e.seq;
    }
  }
  const adopted = first !== undefined && isAdoptionEvent(first);
  return {
    adopted,
    by_owner: first !== undefined && !adopted && first.actor === item.owner,
    accepted: events.some(
      (e) =>
        e.op === "promote" &&
        e.decision === "allow" &&
        e.seq > firstSeq &&
        e.actor === item.owner &&
        !isAdoptionEvent(e),
    ),
  };
}

/** The origin of each item, by id, from the log `db`. */
export function itemOrigins(db: Db, items: readonly MemoryItem[]): Record<string, ItemOrigin> {
  return Object.fromEntries(items.map((i) => [i.id, originOf(i, eventsByItem(db, i.id))]));
}
