// The words an item no longer holds (card GV59d2, ADR 0078; the migration
// named "the approval queue's index and the former contents"). A promotion's
// confirmations count every allowed write of a content in a scope (promote.ts),
// and go on counting one after its item was rewritten or moved: today's rule,
// kept as it is. The projection's content digest (card GV3) finds the items
// that hold a content now; `former_contents` finds the ones that held it.
//
// A row only ever proposes an item to look at. The item's own events, by the
// item index, say what was written, by whom and where, so a row too many
// costs a look and never changes an answer. A row missing would drop a
// confirmation in silence, so `engram log verify --projection` compares the
// table with a replay of the events (log/projection-verify.ts).
//
// The rows, a function of the events as stored alone, so that a replay on a
// handle that opens nothing makes the same ones but for their digests:
//   - `own` 0: an allowed event gave its item other content, or another
//     scope, than it had: what it had, under the scope it lay in;
//   - `own` 1: an allowed event gave its item content the digest index cannot
//     answer for under the strict form: one that holds a byte order mark
//     (content-hash.ts strictContent), or sealed content, which shows none.
//     That row is the content's for good, so none is made when it is replaced.
//
// The digest is of the strict form (content-hash.ts), under the log's first
// digest key as the projection's is (crypto/digest-key.ts), plain on a log
// that keeps none, and null where the handle that wrote it could open neither
// the key nor the content: a null row is always looked at.
//
// When rows go. An item's go with its erasure. Those of sealed content in a
// person scope go when that person's offboarding is reported, with the data
// keys: the words can be opened no more, the rule counts them no more, and a
// digest would be all that was left to guess against. They stay when an item
// is retired or evicted, whose old writes the rule passes over for its
// status, asked of the projection each time, and counts again should the item
// be restored; and when it is moved, since the rule still counts what it said
// where it was.
//
// The table is used only while it is complete to the log's last event, with the
// approval queue's own (approval-events.ts), and is filled with it
// (approval-fill.ts); until then every reader scans, as if there were no table.
import { strictContentHash } from "../content-hash.ts";
import { type DigestKey, formerDigest, projectionKey } from "../crypto/digest-key.ts";
import type { Db, Param } from "../db/db.ts";
import type { MemoryItem } from "../schema.ts";
import { approvalsNow, approvalTables, type TablesNow } from "./approval-events.ts";
import { isSealedContent } from "./text-index.ts";

/** One row, as the module comment says. */
export interface FormerRow {
  /** The event that made it. */
  seq: number;
  own: 0 | 1;
  item_id: string;
  scope: string;
  digest: string | null;
  /** Whether the content was stored sealed. */
  sealed: 0 | 1;
}

/** Whether a content as stored has a row of its own from the start. */
const ownRow = (content: MemoryItem["content"]): boolean =>
  isSealedContent(content) || JSON.stringify(content).includes("\uFEFF");

/**
 * The rows the event `seq` makes, giving an item the state `after` where it
 * had `before` (both as stored; undefined: no such item). `plain` is what
 * `after` says in the clear, undefined where this handle cannot open it, and
 * `key` the projection's digest key: null for a log that keeps none,
 * undefined where this handle cannot open it.
 */
export function formerRows(
  seq: number,
  before: MemoryItem | undefined,
  after: MemoryItem,
  plain: MemoryItem["content"] | undefined,
  key: DigestKey | null | undefined,
): FormerRow[] {
  const rows: FormerRow[] = [];
  const digest = (content: MemoryItem["content"] | undefined) =>
    content === undefined || key === undefined
      ? null
      : formerDigest(key ?? undefined, strictContentHash(content));
  const unchanged =
    before !== undefined &&
    before.scope === after.scope &&
    JSON.stringify(before.content) === JSON.stringify(after.content);
  if (unchanged) return rows;
  if (before !== undefined && !ownRow(before.content))
    rows.push({
      seq,
      own: 0,
      item_id: after.id,
      scope: before.scope,
      digest: digest(before.content),
      sealed: 0,
    });
  if (ownRow(after.content)) {
    const sealed = isSealedContent(after.content);
    rows.push({
      seq,
      own: 1,
      item_id: after.id,
      scope: after.scope,
      digest: digest(sealed ? plain : after.content),
      sealed: sealed ? 1 : 0,
    });
  }
  return rows;
}

/** The statement that stores rows, before and after their cells (projection-rows.ts putRows), and a row's cells. */
export const PUT_FORMER =
  "INSERT INTO former_contents (seq, own, item_id, scope, digest, sealed) VALUES ";
export const OVER_FORMER = " ON CONFLICT (item_id, seq, own) DO NOTHING";
export const formerCells = (r: FormerRow): Param[] => [
  r.seq,
  r.own,
  r.item_id,
  r.scope,
  r.digest,
  r.sealed,
];

/** Stores `rows`, one already there left as it is (a replay of the events after a snapshot). */
export function insertFormer(db: Db, rows: readonly FormerRow[]): void {
  if (rows.length === 0) return;
  const s = db.prepare(`${PUT_FORMER}(?, ?, ?, ?, ?, ?)${OVER_FORMER}`);
  for (const r of rows) s.run(...formerCells(r));
}

/**
 * Keeps the rows of one event's change to its item, in appendEvent's
 * transaction (events.ts project). A new item's first version in the clear
 * makes none and runs no statement; `keyId` is the head's digest key.
 */
export function formerOf(
  db: Db,
  seq: number,
  before: MemoryItem | undefined,
  after: MemoryItem,
  plain: MemoryItem["content"] | undefined,
  keyId: string | null,
): FormerRow[] {
  if (before === undefined && !ownRow(after.content)) return [];
  if (!approvalTables(db)) return [];
  const key = keyId === null ? null : projectionKey(db, keyId);
  return formerRows(seq, before, after, plain, key);
}

/** An erased item's rows go with it (events.ts project). */
export function dropFormer(db: Db, itemId: string): void {
  if (approvalTables(db)) db.prepare("DELETE FROM former_contents WHERE item_id = ?").run(itemId);
}

/**
 * What the report of an offboarding of `person` says of its data key: the
 * `versions` shredded now, or none when an earlier one had. An offboarding
 * that kept an item, since the store failed, keeps the key too and says
 * nothing of it (offboard.ts).
 */
export const shredClause = (person: string, versions: readonly number[]): string =>
  versions.length > 0
    ? `; data key version${versions.length === 1 ? "" : "s"} ${versions.join(", ")} of ${person} shredded (ADR 0051)`
    : `; the data key of ${person} was shredded at an earlier offboarding`;

/** Whether a report's reason says so (shredClause): what was sealed opens no more. */
export const saysShredded = (reason: string, person: string): boolean =>
  reason.includes(` of ${person} shredded (ADR 0051)`) || reason.includes(shredClause(person, []));

/** The rows of what was sealed in a person scope go when its offboarding reports its key shredded (events.ts project). */
export function dropSealedFormer(db: Db, scope: string): void {
  if (approvalTables(db))
    db.prepare("DELETE FROM former_contents WHERE scope = ? AND sealed = 1").run(scope);
}

/**
 * The key a lookup digests under, when the table answers for every event of
 * the log now: null for a log that keeps none. Undefined when it does not
 * (approval-events.ts approvalsNow), or under a key this handle cannot open.
 */
export function formerKey(
  db: Db,
  { ready, key }: TablesNow = approvalsNow(db),
): DigestKey | null | undefined {
  if (!ready) return undefined;
  return key === null ? null : projectionKey(db, key);
}
