// The append-only event log is the source of truth; the items table is a
// projection of it (ADR 0003). appendEvent updates the projection in the same
// transaction; rebuild() recomputes it from the log alone, and the replay test
// requires the two to agree; both go through applyEvent, the one projection
// rule. Nothing here reads the clock: callers supply ids and timestamps.
import { contentDigest, projectionKey, refillDigests, storedDigest } from "./crypto/digest-key.ts";
import { parseEvent, parseItem, plainContent, storedEvent } from "./crypto/sealed.ts";
import type { Db, Row } from "./db/db.ts";
import { noteAppended } from "./db/landed.ts";
import { PAGE_ROWS, pageOf } from "./db/pages.ts";
import { valueList } from "./db/values.ts";
import { linkEvent } from "./log/chain.ts";
import {
  type ChainWitness,
  chooseSnapshot,
  restoreProjection,
  type SnapshotRefusal,
  snapshotTable,
} from "./log/snapshot.ts";
import { clearTextIndex, indexVersion, unindex } from "./plane/text-index.ts";
import { clauseIn } from "./policy/person-acts.ts";
import { WITHHOLD_PAUSE_ID, WITHHOLD_SET_ID } from "./policy/withhold.ts";
import { stampedPolicy } from "./policy-stamp.ts";
import { reasonContext, withTail } from "./reason-context.ts";
import {
  eventVersion,
  itemVersion,
  LABELLED_VERSION,
  type MemoryEvent,
  MemoryEvent as MemoryEventSchema,
  type MemoryItem,
  POLICY_HASH_VERSION,
  type SchemaVersion,
  UNLABELLED_VERSION,
} from "./schema.ts";
import { addSeconds, compareTimestamps } from "./time.ts";

export type EventInput = Omit<MemoryEvent, "seq">;

/** The ops whose allowed event carries the item's new version (items.ts contentAt reads it too). */
export const CHANGES_ITEM: ReadonlySet<string> = new Set(["write", "update", "promote"]);
const RETIRES_ITEM = new Set(["retire", "evict"]);

/**
 * The rule of a person-scope erasure (card E9.7, ADR 0010: the one hard
 * deletion the plane makes). An allowed `retire` event with this policy_id
 * removes its item from the projection, and replay removes it too, so an
 * erased item never comes back from the log.
 */
export const ERASURE_ID = "engram/offboard/erase";

/**
 * The clause an erase event's reason carries for an item whose store record
 * was left in a store that refuses the plane's delete: the merging content
 * hashes (content-hash.ts, the form for a blocking rule) of every version
 * erased and of the record the store still holds. Adoption refuses that
 * item's record while it holds one of them (rechecks of PR #41).
 */
export const LEFT_CONTENT_CLAUSE = "adoption refuses a store record holding the erased content";

/**
 * The clause an erase event's reason carries for an item whose store record
 * the erasure found nowhere at its ref (review fix pass of PR #58, I-1): a
 * store that moved (a files folder renamed while the plane still names the
 * old root) or a record deleted outside the plane. Its deletion is not
 * proven, so the event also carries LEFT_CONTENT_CLAUSE with the erased
 * versions' hashes, and adoption refuses that content in the person scope
 * under any id. As for a record left in a store that refuses the delete, a
 * record under the erased id itself is refused while it holds that content
 * and adopted once it changes (keptInStore; review fix pass 2, N-3).
 */
export const NOT_FOUND_CLAUSE = "no record was found at its ref, so its deletion is not proven";

/** The rule of an offboarding's sweep of a left record (plane/commit.ts OFFBOARD_SWEPT_ID). */
const SWEPT_ID = "engram/offboard/swept";

/** The merging content hashes an erase or sweep event's LEFT_CONTENT_CLAUSE names, if any. */
function leftHashes(event: MemoryEvent): string[] {
  // An erasure, or an offboarding's sweep of a record the store would not
  // let it delete (engram/offboard/swept; verification pass 3 of PR #50).
  if (!erases(event) && event.policy_id !== SWEPT_ID) return [];
  const open = `${LEFT_CONTENT_CLAUSE} (`;
  // The clause ends the reason; the store's error text comes before it.
  const start = event.reason.lastIndexOf(open);
  if (start < 0) return [];
  const end = event.reason.indexOf(")", start + open.length);
  if (end < 0) return [];
  return event.reason
    .slice(start + open.length, end)
    .split(", ")
    .filter((h) => h !== "");
}

/**
 * Whether the erase or sweep event `event` says its item's record may still
 * be in a store: left in one that refuses the plane's delete, or found
 * nowhere at its ref (NOT_FOUND_CLAUSE). Either way it names the erased
 * content, and a record under that id is refused only while it holds that
 * content; changed, it is the person's to adopt (rechecks of PR #41; review
 * fix pass 2 of PR #58, N-3: a folder moved back after the erasure, a new
 * file written under an erased id, adopts as after an ordinary erasure).
 */
export function keptInStore(event: MemoryEvent): boolean {
  return event.reason.includes(LEFT_CONTENT_CLAUSE);
}

/**
 * The erased content hashes the erase events of one item name
 * (LEFT_CONTENT_CLAUSE): the record left in the store under that id, and only
 * it, is refused while it holds them. One indexed lookup by item id.
 */
export function erasedStoreContent(db: Db, itemId: string): Set<string> {
  const out = new Set<string>();
  for (const event of eventsByItem(db, itemId)) for (const h of leftHashes(event)) out.add(h);
  return out;
}

/**
 * The merging content hashes erasedStoreContent names for every item an
 * offboarding of `scope` erased or swept and left in a store, or found
 * nowhere at its ref (card RV4): what adoption refuses in that scope under
 * any id, since a store may give a record it kept a new id (a moved files
 * folder re-keys its files). Only erase and sweep events count. Returns a
 * reader for one adoption: each call reads only the scope's retire events
 * appended since the last call, so an adoption gating many records reads
 * each erasure once (review fix pass of PR #58, I-7), and still sees one
 * committed while it runs.
 */
export function erasedScopeContent(db: Db, scope: string): () => ReadonlySet<string> {
  const out = new Set<string>();
  let after = 0;
  return () => {
    const rows = db
      .prepare(
        "SELECT seq, body FROM events WHERE scope_from = ? AND op = 'retire' AND seq > ? ORDER BY seq",
      )
      .all(scope, after);
    for (const row of rows) {
      after = Number(row.seq);
      for (const h of leftHashes(JSON.parse(String(row.body)) as MemoryEvent)) out.add(h);
    }
    return out;
  };
}

/** The event erases its item: the projection and replay drop it (ERASURE_ID). */
export function erases(event: Pick<MemoryEvent, "decision" | "op" | "policy_id">): boolean {
  return event.decision === "allow" && event.op === "retire" && event.policy_id === ERASURE_ID;
}

/**
 * The projection rule, as a pure function: the state of the event's item
 * after the event, given its state before (undefined when the item is
 * unknown). The stored projection and replay (itemsAt in replay.ts) both
 * apply exactly this, so they cannot drift apart. An erasure (`erases`) is
 * the one event that removes an item rather than changing it; both callers
 * check it first.
 */
export function applyEvent(
  before: MemoryItem | undefined,
  event: MemoryEvent,
): MemoryItem | undefined {
  if (event.decision !== "allow") return before;
  if (CHANGES_ITEM.has(event.op) && event.item) return event.item;
  if (RETIRES_ITEM.has(event.op) && before) return { ...before, status: "retired" };
  return before;
}

// The indexed projection (card GV3, migration 14). Beside each projected
// item's body the items table keeps columns copied from it (scope, owner,
// class, validity, the expiry of its own ttl), the keyed digest of its
// content (crypto/digest-key.ts) and the rule of the retire or evict event
// that last changed it; `item_grants` holds one row per grant; `item_counts`
// the items per scope, class and status (and, since card GV10's fix pass,
// stated level and category); `read_counts` how many read events
// returned each item; and `projection_head` the log's last event, its
// highest ts, whether it ever held an allowed withhold or pause, the items in
// all and the digest key. `project` keeps every one in appendEvent's
// transaction and rebuild() recomputes every one from the events alone, so
// they are projections of the log (ADR 0003, ADR 0072 decision 7). A read
// count is kept for an erased item too: the read events that returned it
// keep its id (an erasure redacts content, not ids), and an id an erasure
// left in a store may be adopted again, whose utility counts those reads.

/** The one row of `projection_head`, as project and logHead read it. */
export interface ProjectionHead {
  /** The last event projected; -1 before any. */
  seq: number;
  /** Its id; empty before any. */
  id: string;
  /** The highest ts of any event, compared as instants. */
  max: string | undefined;
  /** Whether any event was an allowed withhold or pause (card TW11). */
  withheld: boolean;
  /** The projected items in all. */
  items: number;
  /** The digest key the content digests are keyed under; null: plain digests. */
  key: string | null;
  /** Projected items whose digest this log does not hold yet (null): filled by a handle that opens them. */
  unkeyed: number;
}

const EMPTY_HEAD: ProjectionHead = {
  seq: -1,
  id: "",
  max: undefined,
  withheld: false,
  items: 0,
  key: null,
  unkeyed: 0,
};

/** The head row's statement (storedHead); a guard prefetches it (card GV21). */
export const STORED_HEAD_SQL =
  "SELECT seq, event_id, max_ts, withheld, items, digest_key, unkeyed FROM projection_head WHERE k = 0";

/** The next seq's statement (appendEvent); a guard prefetches it (card GV21). */
export const NEXT_SEQ_SQL = "SELECT coalesce(max(seq) + 1, 0) AS seq FROM events";

/**
 * Card GV21: the last seq this handle appended or read as its log's head, a
 * guess at the head the next call finds (exact while this handle is the
 * log's only writer, a served log's lease holder); a guard prefetches by it,
 * and a wrong guess costs a round trip, never an answer.
 */
const lastKnown = new WeakMap<Db, number>();
export function knownHead(db: Db): number | undefined {
  return lastKnown.get(db);
}
export function noteHead(db: Db, seq: number): void {
  lastKnown.set(db, seq);
}

/** The head row as stored, or undefined when the log has none (an empty or emptied log). */
export function storedHead(db: Db): ProjectionHead | undefined {
  const row = db.prepare(STORED_HEAD_SQL).get();
  if (!row) return undefined;
  return {
    seq: Number(row.seq),
    id: String(row.event_id),
    max: row.max_ts === null || row.max_ts === undefined ? undefined : String(row.max_ts),
    withheld: Number(row.withheld) === 1,
    items: Number(row.items),
    key: row.digest_key === null || row.digest_key === undefined ? null : String(row.digest_key),
    unkeyed: Number(row.unkeyed ?? 0),
  };
}

/** Whether the event is an allowed withhold or pause (card TW11), after which reads read the withhold rows. */
function setsWithhold(event: Pick<MemoryEvent, "decision" | "policy_id">): boolean {
  return (
    event.decision === "allow" &&
    (event.policy_id === WITHHOLD_SET_ID || event.policy_id === WITHHOLD_PAUSE_ID)
  );
}

/** `head` moved past one more event, as stored (ts, decision and policy id are never sealed). */
export function headAfter(
  head: ProjectionHead,
  event: Pick<MemoryEvent, "seq" | "id" | "ts" | "decision" | "policy_id">,
): ProjectionHead {
  const ts = typeof event.ts === "string" ? event.ts : undefined;
  return {
    ...head,
    seq: event.seq,
    id: event.id,
    max:
      ts !== undefined && (head.max === undefined || compareTimestamps(ts, head.max) > 0)
        ? ts
        : head.max,
    withheld: head.withheld || setsWithhold(event),
  };
}

/** Rows a scan of the log or the projection reads at a time (rebuild, the migration's fill, a head recount). */
const BATCH = 500;

// The reach epoch (card GV4, ADR 0072 decision 7, the plan's rule 6): the seq
// of the last event that can change what any actor reaches, in the one row of
// `reach_epoch` (migration 15), written in appendEvent's transaction and
// recomputed by rebuild(). Every read appends a read event, so a cache of an
// actor's reach keyed by the log's head would never hit; keyed by this seq it
// holds until a write, a grant change, a promotion, a retirement, an
// eviction, an offboarding step, a withhold or pause, a consent change or an
// adoption appends (plane/principal.ts).

/**
 * Whether an allowed event of each op can change what an actor reaches: every
 * op MemoryEvent knows is classed here, and the principal snapshot's test
 * holds this record to the op enum, so a new op fails until it is classed (a
 * reach-changing op left off is a stale grant honoured). A write, update,
 * promote, retire or evict changes an item (applyEvent); a gate event is a
 * governance act (a withhold, a pause, a consent change, an offboarding step,
 * a key rotation), classed as changing reach whatever its rule, so the list
 * errs towards a rebuild. A read, a lint and a blocked bypass change nothing a
 * read reaches. A denied or asked event never changes reach.
 */
export const REACH_CHANGING: Readonly<Record<MemoryEvent["op"], boolean>> = {
  write: true,
  update: true,
  evict: true,
  promote: true,
  retire: true,
  gate: true,
  read: false,
  lint: false,
  bypass_blocked: false,
};

/** Whether `event` moves the reach epoch: allowed, of an op REACH_CHANGING classes as changing reach. */
export function changesReach(event: Pick<MemoryEvent, "op" | "decision">): boolean {
  return event.decision === "allow" && REACH_CHANGING[event.op] === true;
}

function writeReachEpoch(db: Db, seq: number): void {
  db.prepare(
    "INSERT INTO reach_epoch (k, seq) VALUES (0, ?) ON CONFLICT (k) DO UPDATE SET seq = excluded.seq",
  ).run(seq);
}

/**
 * The epoch as the events give it, as appendEvent leaves it: the seq of the
 * last allowed event of a reach-changing op, -1 when the log holds events but
 * none of those, and no row for an empty log. Migration 15's fill and
 * rebuild()'s, a scan of the events' columns (op and decision are never
 * sealed), off the read path.
 */
export function fillReachEpoch(db: Db, log: Db = db): void {
  const ops = Object.entries(REACH_CHANGING)
    .filter(([, changes]) => changes)
    .map(([op]) => `'${op}'`)
    .join(", ");
  const row = log
    .prepare(
      `SELECT (SELECT max(seq) FROM events) AS head,
         (SELECT coalesce(max(seq), -1) FROM events WHERE decision = 'allow' AND op IN (${ops})) AS seq`,
    )
    .get();
  // The row's generation (card GV19, migration 20) is kept: rebuild() moves it.
  if (row?.head !== null && row?.head !== undefined) writeReachEpoch(db, Number(row.seq ?? -1));
  else db.exec("DELETE FROM reach_epoch");
}

/**
 * Whether the log holds migration 20's generation column; cached per handle
 * once seen (a log is migrated before a plane uses it, but a fill of an
 * earlier migration runs before the column exists).
 */
const generationColumn = new WeakMap<Db, boolean>();
function hasGeneration(db: Db): boolean {
  if (generationColumn.get(db)) return true;
  const sql =
    db.dialect === "postgres"
      ? "SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'reach_epoch' AND column_name = 'gen'"
      : "SELECT count(*) AS n FROM pragma_table_info('reach_epoch') WHERE name = 'gen'";
  const present = Number(db.prepare(sql).get()?.n) > 0;
  if (present) generationColumn.set(db, true);
  return present;
}

/**
 * Moves the reach epoch's generation (card GV19, closing card GV52's row 9):
 * a rebuild changes no event, so the epoch's seq and its event's identity
 * stay, and a handle elsewhere would keep serving its principal snapshots of
 * the rows the rebuild repaired; the generation is part of their key
 * (plane/principal.ts REACH_KEY_SQL), so it meets the rebuild at its next
 * resolve. Returns the generation after, or null for an empty log, which
 * holds no row.
 */
function moveGeneration(db: Db): number | null {
  if (!hasGeneration(db)) return null;
  db.exec("UPDATE reach_epoch SET gen = gen + 1 WHERE k = 0");
  const row = db.prepare("SELECT gen FROM reach_epoch WHERE k = 0").get();
  return row === undefined ? null : Number(row.gen);
}

/**
 * What runs on a handle when an event that moves the reach epoch appends on
 * it, or rebuild() runs on it (review of card GV4): plane/principal.ts drops
 * every principal snapshot the handle holds, at once, so none outlives the
 * event (a granted item's content an offboarding erased above all). A
 * rebuild drops them even where the epoch it recomputes is the one it had (a
 * projection edited by hand and rebuilt). Called inside the appending
 * transaction: a dropped snapshot is only a miss, so a rollback costs
 * nothing. Every listener a handle registers runs, in the order registered
 * (card GV52, card GV4's final review, point 4: a second one, such as card
 * GV10's clearance, once replaced the first and left its snapshots held);
 * another handle's or process's event is met at this handle's next resolve
 * (principal.ts).
 *
 * Card GV51: each listener is told the cause: `event`, an event that moves
 * the epoch appended through appendEvent (every item it changed is named by
 * an event, so a snapshot may be brought forward by the events since); or
 * `rebuild`, or `behind` (rows written outside appendEvent found), which no
 * event names, so nothing held may be brought forward.
 */
export type ReachMoveCause = "event" | "rebuild" | "behind";

const REACH_MOVED = new WeakMap<Db, Set<(cause: ReachMoveCause) => void>>();

/** Registers what runs on `db` when its reach epoch moves or it is rebuilt (REACH_MOVED), beside any listener already registered. */
export function onReachMove(db: Db, fn: (cause: ReachMoveCause) => void): void {
  const listeners = REACH_MOVED.get(db);
  if (listeners === undefined) REACH_MOVED.set(db, new Set([fn]));
  else listeners.add(fn);
}

function reachMoved(db: Db, cause: ReachMoveCause): void {
  for (const fn of REACH_MOVED.get(db) ?? []) fn(cause);
}

/**
 * The head as the log stands up to `upTo`, counted from the events and the
 * projection: for a head row left behind (rows written outside appendEvent,
 * a log cut back by hand). Read a batch at a time. The events are `log`'s,
 * the projection `db`'s (projectInto; one handle everywhere else).
 */
function countedHead(db: Db, upTo: number, key: string | null, log: Db): ProjectionHead {
  let head: ProjectionHead = { ...EMPTY_HEAD, key };
  const page = log.prepare(
    `SELECT seq, body FROM events WHERE seq > ? AND seq <= ? ORDER BY seq LIMIT ${BATCH}`,
  );
  for (let after = -1; ; ) {
    const rows = page.all(after, upTo);
    for (const r of rows) head = headAfter(head, JSON.parse(String(r.body)) as MemoryEvent);
    if (rows.length < BATCH) break;
    after = Number(rows[rows.length - 1]?.seq);
  }
  const n = db.prepare("SELECT count(*) AS n FROM items").get();
  const u = db.prepare("SELECT count(*) AS n FROM items WHERE content_digest IS NULL").get();
  return { ...head, items: Number(n?.n ?? 0), unkeyed: Number(u?.n ?? 0) };
}

function writeHead(db: Db, head: ProjectionHead): void {
  db.prepare(
    `INSERT INTO projection_head (k, seq, event_id, max_ts, withheld, items, digest_key, unkeyed)
     VALUES (0, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (k) DO UPDATE SET seq = excluded.seq, event_id = excluded.event_id,
       max_ts = excluded.max_ts, withheld = excluded.withheld, items = excluded.items,
       digest_key = excluded.digest_key, unkeyed = excluded.unkeyed`,
  ).run(
    head.seq,
    head.id,
    head.max ?? null,
    head.withheld ? 1 : 0,
    head.items,
    head.key,
    head.unkeyed,
  );
}

/**
 * Adds `delta` to the count of `item`'s scope, class, status, stated level and
 * stated category ('' for a label absent; the last two since card GV10's fix
 * pass, migration 21); a count reaching zero is deleted.
 */
function count(db: Db, item: MemoryItem, delta: number): void {
  const key = [item.scope, item.class, item.status, item.sensitivity ?? "", item.category ?? ""];
  db.prepare(
    `INSERT INTO item_counts (scope, class, status, sensitivity, category, n) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (scope, class, status, sensitivity, category) DO UPDATE SET n = item_counts.n + excluded.n`,
  ).run(...key, delta);
  if (delta < 0)
    db.prepare(
      "DELETE FROM item_counts WHERE scope = ? AND class = ? AND status = ? AND sensitivity = ? AND category = ? AND n <= 0",
    ).run(...key);
}

/** The expiry of the item's own ttl (valid_from plus ttl), or null; the rule's ttl is the policy's. */
export function ownTtlExpiry(item: Pick<MemoryItem, "valid_from" | "ttl">): string | null {
  return item.ttl === null ? null : addSeconds(item.valid_from, item.ttl);
}

/** The projected item's row: its body, and whether it holds no content digest yet. */
function storedRow(db: Db, id: string): { item: MemoryItem; unkeyed: boolean } | undefined {
  const row = db.prepare("SELECT body, content_digest FROM items WHERE id = ?").get(id);
  return row
    ? {
        item: JSON.parse(String(row.body)) as MemoryItem,
        unkeyed: row.content_digest === null || row.content_digest === undefined,
      }
    : undefined;
}

/** The grant rows of `item`, replacing any it had. */
function writeGrants(db: Db, item: MemoryItem, had: boolean): void {
  if (had) db.prepare("DELETE FROM item_grants WHERE item_id = ?").run(item.id);
  const insert = db.prepare(
    "INSERT INTO item_grants (item_id, pos, holder, class, expires) VALUES (?, ?, ?, ?, ?)",
  );
  item.grants.forEach((g, pos) => {
    insert.run(item.id, pos, g.to, g.class ?? null, g.expires ?? null);
  });
}

/**
 * Projects `event` as stored, so the projection holds the stored (sealed)
 * form too; `plain` is the item's content as its writer gave it, for the
 * keyed digest (undefined when it does not open on this handle). Returns
 * the change in the number of projected items, and in those that hold no
 * content digest.
 */
function projectItem(
  db: Db,
  event: MemoryEvent,
  plain: MemoryItem["content"] | undefined,
  key: string | null,
): { items: number; unkeyed: number } {
  const none = { items: 0, unkeyed: 0 };
  // checkConsistency guarantees an event carrying an item names it in item_id.
  if (!event.item_id) return none;
  // Only an allowed event changes its item (applyEvent, erases), so any other
  // reads no row: a refusal that names an item then costs what one naming an
  // id the log never held does (card GV59d2).
  if (event.decision !== "allow") return none;
  const row = storedRow(db, event.item_id);
  const before = row?.item;
  const was = row?.unkeyed === true ? 1 : 0;
  if (erases(event)) {
    if (!before) return none;
    db.prepare("DELETE FROM items WHERE id = ?").run(event.item_id);
    // Card GV5: its words leave the text index in this transaction.
    unindex(db, before);
    if (before.grants.length > 0)
      db.prepare("DELETE FROM item_grants WHERE item_id = ?").run(event.item_id);
    count(db, before, -1);
    return { items: -1, unkeyed: -was };
  }
  const after = applyEvent(before, event);
  if (!after || after === before) return none;
  let unkeyed = 0;
  // Only an allowed write, update, promote, retire or evict changes an item
  // (applyEvent), so this event is the item's last change: its rule when it
  // retires the item, else none.
  const retiredBy = RETIRES_ITEM.has(event.op) ? event.policy_id : null;
  if (event.item) {
    // A new version: every column from it, its digest from its plaintext.
    const digest =
      plain === undefined
        ? null
        : key === null
          ? contentDigest(undefined, plain)
          : ((k) => (k === undefined ? null : contentDigest(k, plain)))(projectionKey(db, key));
    db.prepare(
      `INSERT INTO items (id, status, body, store_adapter, store_key, seq, scope, owner, class,
         valid_from, valid_to, ttl_expires, content_digest, retired_by, sensitivity, category)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET status = excluded.status, body = excluded.body,
         store_adapter = excluded.store_adapter, store_key = excluded.store_key, seq = excluded.seq,
         scope = excluded.scope, owner = excluded.owner, class = excluded.class,
         valid_from = excluded.valid_from, valid_to = excluded.valid_to,
         ttl_expires = excluded.ttl_expires, content_digest = excluded.content_digest,
         retired_by = excluded.retired_by, sensitivity = excluded.sensitivity,
         category = excluded.category`,
    ).run(
      after.id,
      after.status,
      JSON.stringify(after),
      after.store_ref?.adapter ?? null,
      after.store_ref?.key ?? null,
      event.seq,
      after.scope,
      after.owner,
      after.class,
      after.valid_from,
      after.valid_to,
      ownTtlExpiry(after),
      digest,
      retiredBy,
      // Card GV9: the stated label, as the body holds it.
      after.sensitivity ?? null,
      after.category ?? null,
    );
    writeGrants(db, after, (before?.grants.length ?? 0) > 0);
    // Card GV5: the text index's row, as stored (no word of sealed content).
    indexVersion(db, before, after);
    unkeyed = (digest === null ? 1 : 0) - was;
  } else {
    // A retirement: the status, body and seq change; the content, its
    // digest, the columns and the grants stay as they were.
    db.prepare("UPDATE items SET status = ?, body = ?, seq = ?, retired_by = ? WHERE id = ?").run(
      after.status,
      JSON.stringify(after),
      event.seq,
      retiredBy,
      after.id,
    );
  }
  const same =
    before !== undefined &&
    before.scope === after.scope &&
    before.class === after.class &&
    before.status === after.status &&
    (before.sensitivity ?? "") === (after.sensitivity ?? "") &&
    (before.category ?? "") === (after.category ?? "");
  if (!same) {
    if (before) count(db, before, -1);
    count(db, after, 1);
  }
  return { items: before ? 0 : 1, unkeyed };
}

/**
 * Adds a read event's returned ids to `read_counts`: one statement for the
 * read (review of card GV3, its speed work), an id the event names twice
 * counted twice, the ids one parameter.
 */
function countReads(db: Db, ids: readonly string[]): void {
  if (ids.length === 0) return;
  // The list as one parameter (db/values.ts), grouped by id; `WHERE true`
  // keeps SQLite from reading ON CONFLICT as a join's.
  db.prepare(
    `INSERT INTO read_counts (item_id, n)
     SELECT v.value, count(*) FROM ${valueList(db)} AS v WHERE true GROUP BY v.value
     ON CONFLICT (item_id) DO UPDATE SET n = read_counts.n + excluded.n`,
  ).run(JSON.stringify(ids));
}

/**
 * Projects `stored` (the event as stored) into the item projection and the
 * indexed projection's side tables, in the caller's transaction. `plain` is
 * the event's item content as its writer gave it, or undefined when it does
 * not open on this handle.
 */
function project(
  db: Db,
  stored: MemoryEvent,
  plain: MemoryItem["content"] | undefined,
  log: Db = db,
): void {
  let head = storedHead(db) ?? EMPTY_HEAD;
  // A head row left behind by rows written outside appendEvent is counted again.
  const behind = head.seq !== stored.seq - 1;
  if (behind) head = countedHead(db, stored.seq - 1, head.key, log);
  // The reach epoch (card GV4) moves to an event that can change reach, and
  // to any event after rows written outside appendEvent, which may have; a
  // log's first event writes its row in any case (-1 when it changes none),
  // so the row is missing only from an empty log.
  if (behind || changesReach(stored)) {
    writeReachEpoch(db, stored.seq);
    reachMoved(db, behind ? "behind" : "event");
  } else if (stored.seq === 0) writeReachEpoch(db, -1);
  const delta = projectItem(db, stored, plain, head.key);
  if (stored.op === "read" && Array.isArray(stored.item_ids)) countReads(db, stored.item_ids);
  // A handle that opens what earlier handles could not fills their digests,
  // a batch at a time, under this append's lock (review of card GV3,
  // finding 3); with none missing this reads nothing.
  let unkeyed = head.unkeyed + delta.unkeyed;
  if (unkeyed > 0) unkeyed -= refillDigests(db, head.key, BATCH, unkeyed);
  writeHead(db, { ...headAfter(head, stored), items: head.items + delta.items, unkeyed });
}

/**
 * Rules the JSON Schema cannot express: an allowed change to an item must
 * carry the item it produces, under the same id, or replay could not
 * reproduce it.
 */
function checkConsistency(input: EventInput): void {
  if (input.item && input.item.id !== input.item_id) {
    throw new Error(
      `event ${input.id}: item_id ${input.item_id} differs from item.id ${input.item.id}`,
    );
  }
  if (input.decision === "allow" && CHANGES_ITEM.has(input.op) && !input.item) {
    throw new Error(
      `event ${input.id}: an allowed ${input.op} carries no item, so replay cannot reproduce it`,
    );
  }
}

/**
 * Validates the event, assigns the next dense seq, stores it and updates the
 * projection. On a handle that seals (card E9.13, crypto/sealed.ts), what is
 * stored, projected and chained is the event with a person scope's content
 * sealed; the event returned is the plaintext one.
 */
/**
 * Card TW62's review, finding 1: a served surface runs a request made with a
 * key an agent made for its person inside `withReasonTail`, so every allowed
 * event it appends that carries no clause core worded for its own act ends
 * with `tail`, the clause naming the plan the key was made on: each act of
 * that key is named and is a notice to the person, as a delegate's acts are.
 */
export function withReasonTail<T>(tail: string, fn: () => T): T {
  return withTail(tail, fn);
}

/** A caller's text shaped like card TW62's clause, made to read as no clause. */
const SHAPED = /an agent's act for (\S+) under its delegated authority, on the plan/g;
const neutralised = (text: string) =>
  text.replace(
    SHAPED,
    "an agent's act, as a caller wrote it, for $1 under its delegated authority, on the plan",
  );

/**
 * The input as appended (card TW62's second review, finding B): in a
 * reason context, a reason's ending is a clause only when core worded it in
 * this context (reason-context.ts); every other text shaped like one is
 * neutralised, and, inside a minted key's request, an allowed event with no
 * clause of core's ends with the key's. Outside any context the input is
 * appended as given.
 */
function tailed(input: EventInput): EventInput {
  const ctx = reasonContext();
  if (ctx === undefined) return input;
  const c = clauseIn(input.reason);
  const own = c !== null && ctx.own.has(input.reason.slice(c.at));
  const body = own && c !== null ? input.reason.slice(0, c.at) : input.reason;
  const ending = own && c !== null ? input.reason.slice(c.at) : "";
  const tail = !own && ctx.tail !== undefined && input.decision === "allow" ? ctx.tail : "";
  const reason = `${neutralised(body)}${ending}${tail}`;
  return reason === input.reason ? input : { ...input, reason };
}

/**
 * The input at the versions that hold it (cards GV9 and GV32, ADR 0002's
 * amendments): a labelled item at version 2 at least, the event at least its
 * item's version, and an event naming its policy's sha256 at version 3. A
 * record holding neither keeps the version it was given, so every event
 * written without them stays byte for byte as before.
 */
function versioned(input: EventInput): EventInput {
  const item = input.item;
  // Card GV32b (card GV32's final review): no item field is of version 3, so
  // an item given above version 2 is stored at the lowest version that holds
  // it; at 1 or 2 a caller's version is kept (card GV9), so no stored byte of
  // a registered run moves.
  const itemAt = item
    ? ((item.schema_version > LABELLED_VERSION
        ? itemVersion(item)
        : Math.max(item.schema_version, itemVersion(item))) as SchemaVersion)
    : null;
  // An event given at version 3 that names no policy's sha256 holds nothing
  // of version 3 either: it is stored at the version its contents need.
  const given =
    input.schema_version === POLICY_HASH_VERSION && input.policy_sha256 === undefined
      ? UNLABELLED_VERSION
      : input.schema_version;
  const at = Math.max(given, itemAt ?? UNLABELLED_VERSION, eventVersion(input)) as SchemaVersion;
  if ((item ? itemAt === item.schema_version : true) && at === input.schema_version) return input;
  return {
    ...input,
    ...(item && itemAt !== null ? { item: { ...item, schema_version: itemAt } } : {}),
    schema_version: at,
  };
}

/**
 * The input with the policy stamp in force for `db` (card GV32b,
 * policy-stamp.ts: the running plane call's, or a governed handle's own),
 * when there is one and the input names no policy's sha256 of its own;
 * otherwise the input as given.
 */
function stamped(db: Db, input: EventInput): EventInput {
  if (input.policy_sha256 !== undefined) return input;
  const sha = stampedPolicy(db);
  return sha === undefined ? input : { ...input, policy_sha256: sha };
}

export function appendEvent(db: Db, given: EventInput): MemoryEvent {
  const input = versioned(stamped(db, tailed(given)));
  checkConsistency(input);
  return db.transaction(() => {
    const next = db.prepare(NEXT_SEQ_SQL).get();
    const event = MemoryEventSchema.parse({ ...input, seq: Number(next?.seq ?? 0) });
    const stored = storedEvent(db, event);
    db.prepare(
      "INSERT INTO events (seq, id, op, item_id, actor, scope_from, scope_to, decision, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(
      event.seq,
      event.id,
      event.op,
      event.item_id,
      event.actor,
      event.scope_from,
      event.scope_to,
      event.decision,
      JSON.stringify(stored),
    );
    project(db, stored, event.item?.content);
    // The hash chain (card E1.6, ADR 0038), in this transaction, when this
    // handle keeps it; otherwise nothing. It commits to the stored form.
    linkEvent(db, stored);
    noteHead(db, event.seq);
    // Card GV21: the running call's own record of what it appended (landed.ts).
    noteAppended(event);
    return event;
  });
}

/** Event rows parsed and opened (crypto/sealed.ts): what every reader of the log sees. */
const parse = (db: Db, rows: Row[]) => rows.map((r) => parseEvent(db, r.body));

export function allEvents(db: Db): MemoryEvent[] {
  return parse(db, db.prepare("SELECT body FROM events ORDER BY seq").all());
}

/**
 * The events after `seq`, in order: what a decision export (card E8.13)
 * has not sent yet. `lastSeq` is where it starts: the log's head, or -1.
 */
export function eventsAfter(db: Db, seq: number): MemoryEvent[] {
  return parse(db, db.prepare("SELECT body FROM events WHERE seq > ? ORDER BY seq").all(seq));
}

/** The seq of the log's last event, or -1 for an empty log. */
export function lastSeq(db: Db): number {
  const row = db.prepare("SELECT coalesce(max(seq), -1) AS seq FROM events").get();
  return Number(row?.seq ?? -1);
}

/** The event with id `id`, or null; one indexed lookup, not a scan of the log. */
export function eventById(db: Db, id: string): MemoryEvent | null {
  return parse(db, db.prepare("SELECT body FROM events WHERE id = ?").all(id))[0] ?? null;
}

export function eventsByItem(db: Db, itemId: string): MemoryEvent[] {
  return parse(
    db,
    db.prepare("SELECT body FROM events WHERE item_id = ? ORDER BY seq").all(itemId),
  );
}

export function eventsByActor(db: Db, actor: string): MemoryEvent[] {
  return parse(db, db.prepare("SELECT body FROM events WHERE actor = ? ORDER BY seq").all(actor));
}

/** Events whose source or target scope is `scope`. */
export function eventsByScope(db: Db, scope: string): MemoryEvent[] {
  return parse(
    db,
    db
      .prepare("SELECT body FROM events WHERE scope_from = ? OR scope_to = ? ORDER BY seq")
      .all(scope, scope),
  );
}

/** The projected items, ordered by id. */
export function currentItems(db: Db): MemoryItem[] {
  return db
    .prepare("SELECT body FROM items ORDER BY id")
    .all()
    .map((r) => parseItem(db, r.body));
}

/**
 * The projected items whose scope is `scope` now, ordered by id (card TW42's
 * review fix pass): read through the events' scope indexes, so only the
 * items an event ever wrote into, or moved out of, `scope` are parsed, not
 * the whole projection. Every event that projects an item into a scope names
 * that scope in scope_to (a write, an adoption, a promotion's target), so no
 * item of `scope` is missed; those that have since left it are filtered out.
 */
export function itemsInScope(db: Db, scope: string): MemoryItem[] {
  return db
    .prepare(
      `SELECT body FROM items WHERE id IN (
         SELECT item_id FROM events WHERE scope_to = ? AND item_id IS NOT NULL
         UNION SELECT item_id FROM events WHERE scope_from = ? AND item_id IS NOT NULL
       ) ORDER BY id`,
    )
    .all(scope, scope)
    .map((r) => parseItem(db, r.body))
    .filter((i) => i.scope === scope);
}

/** What a rebuild did (card GV19). */
export interface RebuildReport {
  /** Whether it started from a snapshot or from the first event. */
  from: "snapshot" | "events";
  /** The snapshot it loaded: its number, its cut, and the last event it covered; null from the first event. */
  snapshot: { n: number; cut: "rollup" | "seal"; cut_n: number; seq: number } | null;
  /** Every snapshot refused on the way, the latest first, each with the check that refused it. */
  refused: SnapshotRefusal[];
  /** The events projected: the tail after the snapshot, or every event. */
  replayed: number;
  /** The reach epoch's generation after (card GV52, row 9); null for an empty log. */
  generation: number | null;
}

/** What a rebuild is asked. */
export interface RebuildOptions {
  /** Load the latest snapshot the chain vouches for (card GV19); false replays every event. Default true. */
  snapshots?: boolean;
  /** A full walk of the chain (log/verify.ts walkChain), so a snapshot's root is recomputed too. */
  chain?: ChainWitness;
}

/**
 * Recomputes the item projection from the event log alone, from the events
 * as stored: the items, their columns, the grant index, the counts and the
 * head (card GV3), the text index (card GV5) and the reach epoch (card GV4),
 * keyed under the digest key the head names (else the log's first one, as
 * `engram log verify --projection` rebuilds it). From card GV19 it starts
 * from the latest snapshot the chain vouches for (log/snapshot.ts) and
 * replays only the events after it; a log never cut holds none, and is
 * replayed from its first event as before. Either way the projection is the
 * same (test/property/snapshot.test.ts). Moves the reach epoch's generation,
 * so every handle's principal snapshots meet it. Read a batch at a time.
 */
export function rebuild(db: Db, options: RebuildOptions = {}): RebuildReport {
  const report = db.transaction(() => rebuildLocked(db, options));
  reachMoved(db, "rebuild");
  return report;
}

/** rebuild()'s work, in the caller's transaction (which holds the log's lock). */
function rebuildLocked(db: Db, options: RebuildOptions): RebuildReport {
  const stored = storedHead(db);
  const key = stored === undefined ? firstDigestKey(db) : stored.key;
  const choice =
    options.snapshots === false
      ? { chosen: null, refused: [] }
      : chooseSnapshot(db, key, options.chain);
  db.exec("DELETE FROM items; DELETE FROM item_grants; DELETE FROM item_counts;");
  db.exec("DELETE FROM read_counts; DELETE FROM projection_head;");
  clearTextIndex(db);
  let replayed: number;
  if (choice.chosen !== null) {
    restoreProjection(db, choice.chosen.payload);
    replayed = replayInto(db, choice.chosen.payload.seq);
    // A cut with no epoch row (restoreProjection kept the row, and its
    // generation): the seq as the events give it.
    if (choice.chosen.payload.epoch === null) fillReachEpoch(db);
  } else {
    if (key !== null) writeHead(db, { ...EMPTY_HEAD, key });
    replayed = replayInto(db, -1);
    fillReachEpoch(db);
  }
  const s = choice.chosen?.row;
  return {
    from: s === undefined ? "events" : "snapshot",
    snapshot: s === undefined ? null : { n: s.n, cut: s.cut, cut_n: s.cut_n, seq: s.seq },
    refused: choice.refused,
    replayed,
    generation: moveGeneration(db),
  };
}

/** The log's first digest key, or null (migration 8's table; card GV3's fill keys under it). */
function firstDigestKey(db: Db): string | null {
  const row = db.prepare("SELECT id FROM digest_keys ORDER BY pos LIMIT 1").get();
  return row === undefined ? null : String(row.id);
}

/**
 * At open (card GV19): a projection lost from its tables or behind the log
 * (its head row missing while events exist, at another seq than the last
 * event, or naming another event there) is rebuilt from the latest snapshot
 * the chain vouches for and the events after it. Only on a cut log, which
 * holds a snapshot: any other log is left exactly as before, at the cost of
 * one read of the snapshot table. Returns the rebuild's report, or null when
 * nothing was rebuilt. The shared opener (packages/server openWorkspace)
 * calls it once a handle's keys are attached.
 */
export function openProjection(db: Db): RebuildReport | null {
  if (!snapshotTable(db)) return null;
  if (db.prepare("SELECT n FROM projection_snapshots LIMIT 1").get() === undefined) return null;
  if (headAgrees(db)) return null;
  // Read again under the log's lock (the review of card GV19): read outside
  // it, the head and the last event may straddle another process's append,
  // which looks behind; a rebuild then would move the generation for
  // nothing, so every handle's principal snapshots would be dropped.
  const report = db.transaction(() => (headAgrees(db) ? null : rebuildLocked(db, {})));
  if (report !== null) reachMoved(db, "rebuild");
  return report;
}

/** Whether the projection's head row names the log's last event (or there is none of either). */
function headAgrees(db: Db): boolean {
  const head = storedHead(db);
  const last = lastSeq(db);
  return head === undefined
    ? last < 0
    : head.seq === last &&
        (last < 0 ||
          String(db.prepare("SELECT id FROM events WHERE seq = ?").get(last)?.id ?? "") ===
            head.id);
}

/**
 * Projects every event of `log` into `copy`, a migrated database that holds
 * no event and no projection, keyed under `key` where the log's digests are:
 * what rebuild() makes of the same events, without a copy of them (card GV68:
 * log/projection-verify.ts compares a projection of a long log). `log` is only
 * read, a batch at a time.
 */
export function projectInto(copy: Db, log: Db, key: string | null): void {
  copy.transaction(() => {
    copy.exec("DELETE FROM projection_head");
    if (key !== null) writeHead(copy, { ...EMPTY_HEAD, key });
    replayInto(copy, -1, log);
    fillReachEpoch(copy, log);
  });
}

/** Projects every event of `log` after `after`, as stored, a batch at a time; returns how many. */
function replayInto(db: Db, after: number, log: Db = db): number {
  let n = 0;
  // A page ends at a number of characters too (db/pages.ts), so wide events are not read hundreds at once.
  const sizes = log.prepare(
    `SELECT seq, octet_length(body) AS n FROM events WHERE seq > ? ORDER BY seq LIMIT ${PAGE_ROWS}`,
  );
  const page = log.prepare("SELECT seq, body FROM events WHERE seq > ? AND seq <= ? ORDER BY seq");
  for (let from = after; ; ) {
    const asked = sizes.all(from);
    if (asked.length === 0) break;
    const last = Number((asked[pageOf(asked.map((r) => Number(r.n))) - 1] as Row).seq);
    const rows = page.all(from, last);
    for (const r of rows) {
      const stored = JSON.parse(String(r.body)) as MemoryEvent;
      project(db, stored, stored.item ? plainContent(db, stored.item) : undefined, log);
      n++;
    }
    from = last;
  }
  return n;
}

/**
 * Migration 14's fill (card GV3), after its SQL copied the columns, the
 * grants and the counts from the bodies: the expiry of each item's own ttl
 * and its content digest, keyed under the log's first digest key when it
 * keeps one, and the head, each computed a batch at a time so a large log is
 * never read whole. On a handle that cannot open the key or a sealed body
 * the digest is left null, and a lookup reads that row's body instead.
 */
export function fillIndexedProjection(db: Db): void {
  const first = db.prepare("SELECT id FROM digest_keys ORDER BY pos LIMIT 1").get();
  const key = first ? String(first.id) : null;
  const page = db.prepare(`SELECT id, body FROM items WHERE id > ? ORDER BY id LIMIT ${BATCH}`);
  const set = db.prepare("UPDATE items SET ttl_expires = ?, content_digest = ? WHERE id = ?");
  for (let after = ""; ; ) {
    const rows = page.all(after);
    for (const r of rows) {
      const item = JSON.parse(String(r.body)) as MemoryItem;
      set.run(ownTtlExpiry(item), storedDigest(db, key, item), String(r.id));
    }
    if (rows.length < BATCH) break;
    after = String(rows[rows.length - 1]?.id);
  }
  const last = db.prepare("SELECT coalesce(max(seq), -1) AS seq FROM events").get();
  const upTo = Number(last?.seq ?? -1);
  if (upTo >= 0 || key !== null) writeHead(db, countedHead(db, upTo, key, db));
}
