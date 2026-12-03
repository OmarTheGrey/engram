// Replay from events (card E1.3): the item set as it stood after any seq,
// rebuilt from the event log alone. It never reads the items table, and it
// folds the same rule the projection applies (applyEvent), so for every seq it
// equals what currentItems returned right after that event was appended.
import { parseEvent } from "./crypto/sealed.ts";
import type { Db } from "./db/db.ts";
import { applyEvent, erases } from "./events.ts";
import type { MemoryEvent, MemoryItem } from "./schema.ts";
import { compareTimestamps } from "./time.ts";

/** Items as they stood after event `seq`, ordered by id like currentItems; empty before seq 0. */
export function itemsAt(db: Db, seq: number): MemoryItem[] {
  const state = new Map<string, MemoryItem>();
  const rows = db.prepare("SELECT body FROM events WHERE seq <= ? ORDER BY seq").all(seq);
  for (const row of rows) {
    const event = parseEvent(db, row.body);
    if (!event.item_id) continue;
    if (erases(event)) {
      state.delete(event.item_id);
      continue;
    }
    const after = applyEvent(state.get(event.item_id), event);
    if (after) state.set(event.item_id, after);
  }
  return [...state.keys()]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((id) => state.get(id) as MemoryItem);
}

/**
 * A point in the log (card E8.10): after an event seq, or at a time. A time
 * names the log as it stood when the clock read it: its longest prefix whose
 * events all carry a ts at or before that time, so an event appended later
 * with an earlier ts (a backdated clock) is not folded into a state that never
 * held it. That is the prefix whose head (read.ts, logHead: the highest ts so
 * far) is at or before the time.
 */
export type LogPoint = { seq: number } | { at: string };

/** The item set at one point, as itemsAt folds it, with what a diff needs beside it. */
export interface Snapshot {
  /** The last seq folded among the events that count (see snapshotsAt); -1 when none was. */
  seq: number;
  /** The highest ts among the folded events that count (the prefix's head); null when none was. */
  head: string | null;
  /** Every projected item by id, as itemsAt gives them. */
  items: ReadonlyMap<string, MemoryItem>;
  /** The ids an erasure removed from the projection in the prefix. */
  erased: ReadonlySet<string>;
}

/**
 * The item set at each of `points`, in the order given, from one pass over the
 * log (card E8.10): the same fold as itemsAt, so a seq point's items equal
 * itemsAt at that seq. A seq past the last event, or a time past the head,
 * folds the whole log.
 *
 * `counts` names the events a point's position and clock are read from
 * (every event by default). The fold applies every event, but only one that
 * counts moves a snapshot's `seq` and `head` or cuts a time point, so a
 * caller that passes the events a viewer may see (card E8.10's review,
 * finding E8.10-1) learns nothing of the others' times or places: a time
 * point is taken before the first counted event whose running head passes
 * it, and a seq point after the last event at or before its seq.
 */
export function snapshotsAt(
  db: Db,
  points: readonly LogPoint[],
  counts: (event: MemoryEvent) => boolean = () => true,
): Snapshot[] {
  const state = new Map<string, MemoryItem>();
  const erased = new Set<string>();
  const out: (Snapshot | undefined)[] = points.map(() => undefined);
  let seq = -1;
  let head: string | null = null;
  const take = () => ({ seq, head, items: new Map(state), erased: new Set(erased) });
  const pending = () => out.some((s) => s === undefined);
  // Each point is taken before the first event that would carry the log past it.
  const takeBefore = (nextSeq: number, nextHead: string | null) => {
    for (const [i, point] of points.entries()) {
      if (out[i] !== undefined) continue;
      const past =
        "seq" in point
          ? nextSeq > point.seq
          : nextHead !== null && compareTimestamps(nextHead, point.at) > 0;
      if (past) out[i] = take();
    }
  };
  const rows = db.prepare("SELECT seq, body FROM events ORDER BY seq").all();
  for (const row of rows) {
    const event = parseEvent(db, row.body);
    const counted = counts(event);
    // An event that does not count moves no clock and cuts no time point.
    const nextHead: string | null = !counted
      ? null
      : head === null || compareTimestamps(event.ts, head) > 0
        ? event.ts
        : head;
    takeBefore(Number(row.seq), nextHead);
    if (!pending()) break;
    if (counted) {
      seq = Number(row.seq);
      head = nextHead;
    }
    if (!event.item_id) continue;
    if (erases(event)) {
      state.delete(event.item_id);
      erased.add(event.item_id);
      continue;
    }
    const after = applyEvent(state.get(event.item_id), event);
    if (after) state.set(event.item_id, after);
  }
  return out.map((s) => s ?? take());
}
