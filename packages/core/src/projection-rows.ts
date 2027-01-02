// Where the projection rule reads and writes its rows (card GV59d6). The rule
// itself is events.ts project: one event, in seq order, onto the items, their
// grants, counts and read counts, the text index, the reach epoch and the
// head. What differs is when its rows reach the database:
//
// - rowsNow: at once, a statement each, which is what an append does. Its
//   transaction holds one event.
// - RowsHeld: a replay's (rebuild, an open that finds the projection lost, the
//   check that rebuilds a copy). A replay projects every event in one
//   transaction, and nothing reads its rows until that transaction ends, so
//   what the events do to a row is worked out in memory and the row is written
//   once, many to a statement. On Postgres a statement whose answer is needed
//   is an exchange with the server, and each event needed the head; and a row
//   changed by every event of one transaction leaves a version behind each
//   time, which the server walks past at the next, so the time grew with the
//   square of the log: seven minutes for 100,000 events against seven seconds
//   on SQLite.
//
// The rows are the same either way, those of the text index's numbering on
// SQLite among them (test/property/replay-rows.test.ts, against the replay as
// it was). What is held is bounded (HELD): at any of its bounds the rows are
// written and forgotten, so a replay's memory does not grow with the log.
import { refillDigests } from "./crypto/digest-key.ts";
import type { Db, Param, Row } from "./db/db.ts";
import { PAGE_ROWS } from "./db/pages.ts";
import { columnText, itemsByIdsSql, rowsByKeySql, valueList } from "./db/values.ts";
import {
  type ApprovalEventRow,
  approvalTables,
  insertApprovalEvents,
  OVER_PLACES,
  PUT_PLACES,
  placeCells,
} from "./plane/approval-events.ts";
import {
  dropFormer,
  dropSealedFormer,
  type FormerRow,
  formerCells,
  insertFormer,
  OVER_FORMER,
  PUT_FORMER,
} from "./plane/former-contents.ts";
import { indexVersion, reindex, unindex } from "./plane/text-index.ts";
import type { MemoryItem } from "./schema.ts";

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
  /**
   * The event the approval queue's tables are complete to, by its id (card
   * GV59d2); empty before any, null for none that is known, and undefined
   * where the log has no such column (one not migrated so far) or no head row.
   */
  approvals?: string | null | undefined;
  /**
   * The id of the last event the timeline's tables hold (card GV59d4,
   * plane/timeline-table.ts); empty for none, undefined where the log has no
   * such column so far or no head row.
   */
  timeline?: string | undefined;
}

/** A projected item as its row holds it, and whether the row holds no content digest yet. */
export interface ProjectedRow {
  item: MemoryItem;
  unkeyed: boolean;
}

/** The items row of a new version, beside what its body says. */
export interface VersionColumns {
  seq: number;
  ttlExpires: string | null;
  digest: string | null;
  retiredBy: string | null;
}

/** Rows the projection's digests are filled for at a time (refillDigests). */
const REFILL = 500;

/**
 * The head row's statement (storedHead); a guard prefetches it (card GV21).
 * Every column, so that a log not yet migrated so far (migration 14's fill)
 * answers it too, and no handle asks first which it is. Its plan is one a
 * guard's session keeps: a column added while a server runs changes what it
 * answers, and db/postgres.ts then sends it again and keeps no plan after.
 */
export const STORED_HEAD_SQL = "SELECT * FROM projection_head WHERE k = 0";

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
    approvals:
      row.approvals === undefined || row.approvals === null ? row.approvals : String(row.approvals),
    timeline: row.timeline === undefined ? undefined : String(row.timeline),
  };
}

export function writeHead(db: Db, head: ProjectionHead): void {
  // Without the last columns where the log has none (ProjectionHead.approvals, timeline).
  const { approvals, timeline } = head;
  const last = Object.entries({ approvals, timeline }).filter(([, v]) => v !== undefined);
  const column = last.map(([c]) => `, ${c}`).join("");
  const value = ", ?".repeat(last.length);
  const set = last.map(([c]) => `, ${c} = excluded.${c}`).join("");
  db.prepare(
    `INSERT INTO projection_head (k, seq, event_id, max_ts, withheld, items, digest_key, unkeyed${column})
     VALUES (0, ?, ?, ?, ?, ?, ?, ?${value})
     ON CONFLICT (k) DO UPDATE SET seq = excluded.seq, event_id = excluded.event_id,
       max_ts = excluded.max_ts, withheld = excluded.withheld, items = excluded.items,
       digest_key = excluded.digest_key, unkeyed = excluded.unkeyed${set}`,
  ).run(
    head.seq,
    head.id,
    head.max ?? null,
    head.withheld ? 1 : 0,
    head.items,
    head.key,
    head.unkeyed,
    ...last.map(([, v]) => v as string | null),
  );
}

export function writeReachEpoch(db: Db, seq: number): void {
  db.prepare(
    "INSERT INTO reach_epoch (k, seq) VALUES (0, ?) ON CONFLICT (k) DO UPDATE SET seq = excluded.seq",
  ).run(seq);
}

/** The key of `item`'s count: its scope, class, status, stated level and stated category ('' for a label absent; card GV10's fix pass, migration 21). */
const countKey = (db: Db, item: MemoryItem) => [
  columnText(db, item.scope),
  item.class,
  item.status,
  item.sensitivity ?? "",
  item.category ?? "",
];

/**
 * The items row of a new version, its cells in ITEM_COLUMNS' order. Each id
 * and place as a column keeps it (card GV72, db/values.ts columnText): the
 * body says whose it is.
 */
const itemCells = (db: Db, after: MemoryItem, c: VersionColumns): Param[] => [
  after.id,
  after.status,
  JSON.stringify(after),
  after.store_ref ? columnText(db, after.store_ref.adapter) : null,
  after.store_ref ? columnText(db, after.store_ref.key) : null,
  c.seq,
  columnText(db, after.scope),
  columnText(db, after.owner),
  after.class,
  after.valid_from,
  after.valid_to,
  c.ttlExpires,
  c.digest,
  c.retiredBy,
  // Card GV9: the stated label, as the body holds it.
  after.sensitivity ?? null,
  after.category ?? null,
];

const ITEM_COLUMNS = [
  ...["id", "status", "body", "store_adapter", "store_key", "seq", "scope", "owner", "class"],
  ...["valid_from", "valid_to", "ttl_expires", "content_digest", "retired_by"],
  ...["sensitivity", "category"],
] as const;
/** Cells by their place in ITEM_COLUMNS: those a retirement changes, and the digest. */
const [STATUS, BODY, SEQ, RETIRED_BY, DIGEST] = [1, 2, 5, 13, 12] as const;

const PUT_ITEMS = `INSERT INTO items (id, status, body, store_adapter, store_key, seq, scope, owner, class,
     valid_from, valid_to, ttl_expires, content_digest, retired_by, sensitivity, category)
   VALUES `;
const OVER_ITEMS = `
   ON CONFLICT (id) DO UPDATE SET status = excluded.status, body = excluded.body,
     store_adapter = excluded.store_adapter, store_key = excluded.store_key, seq = excluded.seq,
     scope = excluded.scope, owner = excluded.owner, class = excluded.class,
     valid_from = excluded.valid_from, valid_to = excluded.valid_to,
     ttl_expires = excluded.ttl_expires, content_digest = excluded.content_digest,
     retired_by = excluded.retired_by, sensitivity = excluded.sensitivity,
     category = excluded.category`;
const PUT_GRANTS = "INSERT INTO item_grants (item_id, pos, holder, class, expires) VALUES ";
const PUT_COUNTS =
  "INSERT INTO item_counts (scope, class, status, sensitivity, category, n) VALUES ";
const OVER_COUNTS = `
   ON CONFLICT (scope, class, status, sensitivity, category) DO UPDATE SET n = item_counts.n + excluded.n`;
const DROP_COUNT =
  "DELETE FROM item_counts WHERE scope = ? AND class = ? AND status = ? AND sensitivity = ? AND category = ? AND n <= 0";

const tuple = (n: number) => `(${Array.from({ length: n }, () => "?").join(", ")})`;

const grantCells = (db: Db, item: MemoryItem): Param[][] =>
  item.grants.map((g, pos) => [
    item.id,
    pos,
    columnText(db, g.to),
    g.class ?? null,
    g.expires ?? null,
  ]);

/** Where project() reads and writes the projection's rows. */
export interface ProjectionRows {
  /** Whether the event projected is one appended now, not one of a replay: only then does it go into the timeline's tables (card GV59d4). */
  readonly appends: boolean;
  /** Rows the projection holds as if every row given were written. */
  head(): ProjectionHead | undefined;
  keepHead(head: ProjectionHead): void;
  epoch(seq: number): void;
  row(id: string): ProjectedRow | undefined;
  /** The item `id`, which was `before`, erased: its row, its grants and its words. */
  erase(id: string, before: MemoryItem): void;
  /** `after`, a new version of its item: every column, its grants and its words. */
  version(before: MemoryItem | undefined, after: MemoryItem, columns: VersionColumns): void;
  /** `after`, retired by `by`: its content, columns and grants stay as they were. */
  retire(after: MemoryItem, seq: number, by: string | null): void;
  /** Adds `delta` to the count `item` is in; a count reaching zero is deleted. */
  count(item: MemoryItem, delta: number): void;
  /** Counts one read's returned ids, an id it names twice counted twice. */
  reads(ids: readonly unknown[]): void;
  /** Where the approval queue finds an event (card GV59d2, plane/approval-events.ts). */
  place(row: ApprovalEventRow): void;
  /** What an item said before a version (plane/former-contents.ts); none for most. */
  former(rows: readonly FormerRow[]): void;
  /** An erased item's go. */
  dropFormer(id: string): void;
  /** What was sealed in a person's `scope` goes with its key. */
  dropSealed(scope: string): void;
  /** Fills some of the `unkeyed` digests the projection lacks where this handle can; how many. */
  refill(key: string | null, unkeyed: number): number;
  /** Has every row given so far in the database. */
  write(): void;
}

/** The rows written as they are given: an append's, or those of a replay's event that no append would make (`appends` false). */
export function rowsNow(db: Db, appends = true): ProjectionRows {
  return {
    appends,
    head: () => storedHead(db),
    keepHead: (head) => writeHead(db, head),
    epoch: (seq) => writeReachEpoch(db, seq),
    row(id) {
      const r = db.prepare("SELECT body, content_digest FROM items WHERE id = ?").get(id);
      return r && projected(r);
    },
    erase(id, before) {
      db.prepare("DELETE FROM items WHERE id = ?").run(id);
      // Card GV5: its words leave the text index in this transaction.
      unindex(db, before);
      if (before.grants.length > 0) db.prepare("DELETE FROM item_grants WHERE item_id = ?").run(id);
    },
    version(before, after, columns) {
      db.prepare(`${PUT_ITEMS}${tuple(ITEM_COLUMNS.length)}${OVER_ITEMS}`).run(
        ...itemCells(db, after, columns),
      );
      if ((before?.grants.length ?? 0) > 0)
        db.prepare("DELETE FROM item_grants WHERE item_id = ?").run(after.id);
      const insert = db.prepare(`${PUT_GRANTS}${tuple(5)}`);
      for (const g of grantCells(db, after)) insert.run(...g);
      // Card GV5: the text index's row, as stored (no word of sealed content).
      indexVersion(db, before, after);
    },
    retire(after, seq, by) {
      db.prepare("UPDATE items SET status = ?, body = ?, seq = ?, retired_by = ? WHERE id = ?").run(
        after.status,
        JSON.stringify(after),
        seq,
        by,
        after.id,
      );
    },
    count(item, delta) {
      const key = countKey(db, item);
      db.prepare(`${PUT_COUNTS}${tuple(6)}${OVER_COUNTS}`).run(...key, delta);
      if (delta < 0) db.prepare(DROP_COUNT).run(...key);
    },
    reads(ids) {
      if (ids.length === 0) return;
      // One statement for the read (review of card GV3, its speed work), the
      // list one parameter (db/values.ts), grouped by id; `WHERE true` keeps
      // SQLite from reading ON CONFLICT as a join's.
      db.prepare(
        `INSERT INTO read_counts (item_id, n)
         SELECT v.value, count(*) FROM ${valueList(db)} AS v WHERE true GROUP BY v.value
         ON CONFLICT (item_id) DO UPDATE SET n = read_counts.n + excluded.n`,
      ).run(JSON.stringify(ids));
    },
    place(row) {
      if (approvalTables(db)) insertApprovalEvents(db, [row]);
    },
    former: (rows) => insertFormer(db, rows),
    dropFormer: (id) => dropFormer(db, id),
    dropSealed: (scope) => dropSealedFormer(db, scope),
    refill: (key, unkeyed) => refillDigests(db, key, REFILL, unkeyed),
    write: () => {},
  };
}

const projected = (r: Row): ProjectedRow => ({
  item: JSON.parse(String(r.body)) as MemoryItem,
  unkeyed: r.content_digest === null || r.content_digest === undefined,
});

/** What a replay may hold before it writes its rows. */
export interface HeldBounds {
  /** Events read at a time; how many items and reads are held is looked at between two such pages. */
  events: number;
  items: number;
  /** Characters of the items' bodies, unless one alone holds more: half of them at most read ahead. */
  chars: number;
  /** Items whose reads are counted. */
  reads: number;
}
export const HELD: Readonly<HeldBounds> = {
  events: PAGE_ROWS,
  items: 4_000,
  chars: 2 ** 21,
  reads: 50_000,
};

/** Rows one statement carries to Postgres, and the characters of their cells, unless one row alone holds more. */
const BULK_ROWS = 250;
const BULK_CHARS = 4_000_000;

/** One item a replay has met: its row in the database, and as the events since leave it. */
interface HeldItem {
  id: string;
  /** The item the database's row holds; undefined for none. */
  stored: MemoryItem | undefined;
  /** The item now; undefined for none. */
  item: MemoryItem | undefined;
  cells: Param[];
  /** The characters its row was read as. */
  size: number;
  changed: boolean;
  /** Whether the database's row has to go before one is written: it was erased since. */
  erased: boolean;
  /** Whether a version was written or erased since, so its grants and words are not the database's. */
  versioned: boolean;
}

/**
 * Runs `head (cells), (cells) ... tail` over `rows`: on SQLite, where a
 * statement is a call, one a row; on Postgres as few as BULK_ROWS and
 * BULK_CHARS allow, each cell a parameter of its own, so it is stored as the
 * same cell alone is.
 */
export function putRows(db: Db, head: string, rows: readonly Param[][], tail = ""): void {
  if (rows.length === 0) return;
  const one = tuple(rows[0]?.length ?? 0);
  if (db.dialect === "sqlite") {
    const put = db.prepare(`${head}${one}${tail}`);
    for (const r of rows) put.run(...r);
    return;
  }
  let some: Param[][] = [];
  let chars = 0;
  const send = () => {
    if (some.length > 0)
      db.prepare(`${head}${some.map(() => one).join(", ")}${tail}`).run(...some.flat());
    // Asked for an answer, so no exchange carries two of them (text-index.ts settle).
    if (chars > 0) db.prepare("SELECT 1 AS settled").get();
    some = [];
    chars = 0;
  };
  for (const r of rows) {
    const size = r.reduce<number>((n, c) => n + (typeof c === "string" ? c.length : 8), 0);
    if (some.length >= BULK_ROWS || (some.length > 0 && chars + size > BULK_CHARS)) send();
    some.push(r);
    chars += size;
  }
  send();
}

/** Deletes the rows of `table` whose `column` is one of `ids`, some at a time. */
export function dropRows(db: Db, table: string, column: string, ids: readonly string[]): void {
  for (let at = 0; at < ids.length; at += BULK_ROWS) {
    const some = ids.slice(at, at + BULK_ROWS);
    db.prepare(`DELETE FROM ${table} WHERE ${column} IN ${tuple(some.length)}`).run(...some);
  }
}

/** The rows of a replay, held until they are many (see the top of this file). */
export class RowsHeld implements ProjectionRows {
  readonly appends = false;
  readonly #db: Db;
  #head: ProjectionHead | undefined;
  #headChanged = false;
  #epoch: number | undefined;
  /** In the order each row was made, as the database would hold them. */
  readonly #items = new Map<string, HeldItem>();
  /** Characters of the bodies read since the last write, and of the versions made since. */
  #read = 0;
  #made = 0;
  readonly #counts = new Map<string, { key: string[]; delta: number; fell: boolean }>();
  readonly #reads = new Map<string, number>();
  /** The approval queue's rows (card GV59d2), and what goes of those the database holds before them. */
  #places: ApprovalEventRow[] = [];
  #former: FormerRow[] = [];
  readonly #formerOf = new Set<string>();
  readonly #sealedOf = new Set<string>();
  readonly #bounds: HeldBounds;

  constructor(db: Db, bounds: HeldBounds = HELD) {
    this.#db = db;
    this.#bounds = bounds;
    this.#head = storedHead(db);
  }

  head(): ProjectionHead | undefined {
    return this.#head;
  }

  keepHead(head: ProjectionHead): void {
    this.#head = head;
    this.#headChanged = true;
  }

  epoch(seq: number): void {
    this.#epoch = seq;
  }

  /** Between two pages of events: what is held is written when it is much. */
  page(): void {
    const rows = this.#places.length + this.#former.length;
    if (
      Math.max(this.#items.size, rows) >= this.#bounds.items ||
      this.#reads.size >= this.#bounds.reads
    )
      this.write();
  }

  /**
   * Before the event that names `ids[at]` ("" for none): what is held is
   * written when the versions made since it was read fill it, and that item is
   * held, with as many of those the events after it name as fit.
   */
  ready(ids: readonly string[], at: number): void {
    if (this.#made > 0 && this.#made + this.#read >= this.#bounds.chars) this.#writeMade();
    const id = wellFormed(ids[at] ?? "");
    if (id !== "" && !this.#items.has(id)) this.#ahead(ids.slice(at));
  }

  /**
   * Writes what is held and forgets what was changed; a row read ahead that no
   * event has changed yet is still the database's, so it is kept and not read
   * again, unless digests were filled meanwhile or those kept leave no room.
   */
  #writeMade(): void {
    const kept =
      (this.#head?.unkeyed ?? 0) > 0 ? [] : [...this.#items.values()].filter((h) => !h.changed);
    const read = kept.reduce((n, h) => n + h.size, 0);
    this.write();
    if (read > this.#bounds.chars / 2) return;
    for (const h of kept) this.#items.set(h.id, h);
    this.#read = read;
  }

  /**
   * Reads the rows of `ids` that are not held, in order and in one statement,
   * while their bodies, asked for their sizes first (db/pages.ts), fit in half
   * of what may be held: the first always, the rest left to be read when an
   * event names them. The other half is the events' to fill with the versions
   * they make, so what is read is not written and read again at each of them.
   */
  #ahead(ids: readonly string[]): void {
    const db = this.#db;
    const missing = [...new Set(ids.map(wellFormed))].filter(
      (id) => id !== "" && !this.#items.has(id),
    );
    const key = { column: "id", type: "text" } as const;
    const sizes = new Map(
      db
        .prepare(rowsByKeySql(db, "items", key, ["id", "octet_length(body) AS n"]))
        .all(JSON.stringify(missing))
        .map((r) => [String(r.id), Number(r.n)]),
    );
    const room = this.#bounds.chars / 2;
    // Room is made for it: a row held that a later event names is read again there.
    if (this.#read > 0 && this.#read + (sizes.get(missing[0] ?? "") ?? 0) > room) {
      this.write();
      this.#ahead(ids);
      return;
    }
    const some: string[] = [];
    let read = this.#read;
    for (const id of missing) {
      read += sizes.get(id) ?? 0;
      if (some.length > 0 && read > room) break;
      some.push(id);
    }
    if (sizes.size > 0)
      for (const r of db.prepare(itemsByIdsSql(db, ITEM_COLUMNS)).all(JSON.stringify(some)))
        this.#take(String(r.id), r, sizes.get(String(r.id)) ?? 0);
    for (const id of some) if (!this.#items.has(id)) this.#take(id, undefined, 0);
  }

  #take(id: string, r: Row | undefined, size: number): void {
    const item = r && projected(r).item;
    const held: HeldItem = {
      ...{ id, stored: item, item },
      cells: r === undefined ? [] : ITEM_COLUMNS.map((c) => (r[c] ?? null) as Param),
      size,
      ...{ changed: false, erased: false, versioned: false },
    };
    this.#items.set(id, held);
    this.#read += size;
  }

  #held(id: string): HeldItem {
    const key = wellFormed(id);
    if (!this.#items.has(key)) this.#ahead([key]);
    return this.#items.get(key) as HeldItem;
  }

  row(id: string): ProjectedRow | undefined {
    const h = this.#held(id);
    return h.item && { item: h.item, unkeyed: h.cells[DIGEST] === null };
  }

  erase(id: string, before: MemoryItem): void {
    const h = this.#held(id);
    // The index numbers its rows on SQLite in the order they are written, and
    // a statement there is a call: its rows are never held.
    if (this.#db.dialect === "sqlite") unindex(this.#db, before);
    h.item = undefined;
    h.cells = [];
    h.changed = true;
    h.versioned = true;
    h.erased = h.stored !== undefined;
  }

  version(before: MemoryItem | undefined, after: MemoryItem, columns: VersionColumns): void {
    const h = this.#held(after.id);
    if (this.#db.dialect === "sqlite") indexVersion(this.#db, before, after);
    if (h.item === undefined) {
      // A row made again after an erasure comes after those made meanwhile.
      this.#items.delete(h.id);
      this.#items.set(h.id, h);
    }
    h.item = after;
    h.cells = itemCells(this.#db, after, columns);
    h.changed = true;
    h.versioned = true;
    this.#made += String(h.cells[BODY]).length;
  }

  retire(after: MemoryItem, seq: number, by: string | null): void {
    const h = this.#held(after.id);
    h.item = after;
    h.cells[STATUS] = after.status;
    h.cells[BODY] = JSON.stringify(after);
    h.cells[SEQ] = seq;
    h.cells[RETIRED_BY] = by;
    h.changed = true;
  }

  count(item: MemoryItem, delta: number): void {
    // As the database keeps them: two that are one row there are one here.
    const key = countKey(this.#db, item).map(wellFormed);
    const name = JSON.stringify(key);
    const c = this.#counts.get(name) ?? { key, delta: 0, fell: false };
    c.delta += delta;
    c.fell ||= delta < 0;
    this.#counts.set(name, c);
  }

  reads(ids: readonly unknown[]): void {
    if (!ids.every((id) => typeof id === "string")) {
      // A read edited by hand to name what is no id: counted as an append counts it.
      this.write();
      rowsNow(this.#db).reads(ids);
      return;
    }
    for (const id of ids) this.#reads.set(id, (this.#reads.get(id) ?? 0) + 1);
  }

  place(row: ApprovalEventRow): void {
    if (approvalTables(this.#db)) this.#places.push(row);
  }

  former(rows: readonly FormerRow[]): void {
    this.#former.push(...rows);
  }

  dropFormer(id: string): void {
    if (!approvalTables(this.#db)) return;
    const key = wellFormed(id);
    this.#former = this.#former.filter((r) => wellFormed(r.item_id) !== key);
    this.#formerOf.add(key);
  }

  dropSealed(scope: string): void {
    if (!approvalTables(this.#db)) return;
    const key = wellFormed(scope);
    this.#former = this.#former.filter((r) => r.sealed === 0 || wellFormed(r.scope) !== key);
    this.#sealedOf.add(key);
  }

  /** The approval queue's rows held: first what goes of the database's own, then what came. */
  #putApprovals(): void {
    const db = this.#db;
    dropRows(db, "former_contents", "item_id", [...this.#formerOf]);
    for (const scope of this.#sealedOf) dropSealedFormer(db, scope);
    putRows(db, PUT_PLACES, this.#places.map(placeCells), OVER_PLACES);
    putRows(db, PUT_FORMER, this.#former.map(formerCells), OVER_FORMER);
    this.#places = [];
    this.#former = [];
    this.#formerOf.clear();
    this.#sealedOf.clear();
  }

  /** The head as the database holds it, after an event was projected beside what is held. */
  again(): void {
    this.#head = storedHead(this.#db);
  }

  /** Nothing yet: a digest this handle can make was made with its row, and `write` asks once for the rest. */
  refill(): number {
    return 0;
  }

  write(): void {
    const db = this.#db;
    const changed = [...this.#items.values()].filter((h) => h.changed);
    const versioned = changed.filter((h) => h.versioned);
    dropRows(
      db,
      "items",
      "id",
      changed.filter((h) => h.erased).map((h) => h.id),
    );
    putRows(
      db,
      PUT_ITEMS,
      changed.filter((h) => h.item !== undefined).map((h) => h.cells),
      OVER_ITEMS,
    );
    dropRows(
      db,
      "item_grants",
      "item_id",
      versioned.filter((h) => (h.stored?.grants.length ?? 0) > 0).map((h) => h.id),
    );
    putRows(
      db,
      PUT_GRANTS,
      versioned.flatMap((h) => (h.item === undefined ? [] : grantCells(db, h.item))),
    );
    if (db.dialect === "postgres")
      reindex(
        db,
        versioned.map((h) => ({ before: h.stored, after: h.item })),
      );
    const counts = [...this.#counts.values()];
    putRows(
      db,
      PUT_COUNTS,
      counts.filter((c) => c.delta !== 0).map((c) => [...c.key, c.delta]),
      OVER_COUNTS,
    );
    for (const c of counts) if (c.fell && c.delta < 0) db.prepare(DROP_COUNT).run(...c.key);
    this.#putReads();
    this.#putApprovals();
    if (this.#epoch !== undefined) writeReachEpoch(db, this.#epoch);
    this.#items.clear();
    this.#read = 0;
    this.#made = 0;
    this.#counts.clear();
    this.#epoch = undefined;
    const head = this.#head;
    if (head === undefined || !this.#headChanged) return;
    if (head.unkeyed > 0)
      this.#head = {
        ...head,
        unkeyed: head.unkeyed - refillDigests(db, head.key, REFILL, head.unkeyed),
      };
    writeHead(db, this.#head as ProjectionHead);
    this.#headChanged = false;
  }

  /** The reads counted, each id read back from JSON as the list of one read's is (rowsNow). */
  #putReads(): void {
    const db = this.#db;
    const all = [...this.#reads];
    this.#reads.clear();
    const [from, id, n] =
      db.dialect === "postgres"
        ? [
            "jsonb_array_elements(CAST(? AS text)::jsonb) AS v(value)",
            "v.value ->> 0",
            "CAST(v.value ->> 1 AS bigint)",
          ]
        : ["json_each(?) AS v", "json_extract(v.value, '$[0]')", "json_extract(v.value, '$[1]')"];
    for (let at = 0; at < all.length; at += 5_000)
      db.prepare(
        `INSERT INTO read_counts (item_id, n)
         SELECT ${id}, sum(${n}) FROM ${from} WHERE true GROUP BY 1
         ON CONFLICT (item_id) DO UPDATE SET n = read_counts.n + excluded.n`,
      ).run(JSON.stringify(all.slice(at, at + 5_000)));
  }
}

/** A text as both databases keep it: a surrogate with no pair is stored as U+FFFD, so two texts may be one. */
const wellFormed = (text: string) => text.toWellFormed();
