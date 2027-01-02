// `engram log verify --projection` (review of card GV3, finding 5). The hash
// chain (log/chain.ts, ADR 0038) covers the events and their attestations,
// not the projection a decision reads: the items table and card GV3's side
// tables (its columns, `item_grants`, `item_counts`, `read_counts` and
// `projection_head`, whose `withheld` flag, when cleared, makes a read skip
// every withhold), card GV4's `reach_epoch`, which keys the principal
// snapshots, and card GV5's text index (`item_text_rows` and the
// postings in `item_text`, which a guard on the index reads: a posting
// deleted hides an item from it), and card GV59d2's `former_contents` (a row
// deleted would drop a promotion's confirmation). Someone with write access to the database can change one
// of them and no chain check sees it. This check rebuilds the projection from
// the events alone into an in-memory SQLite copy (events.ts rebuild, the one
// projection rule) and compares it with the stored one, row by row in key
// order, a page at a time, naming the first difference. It writes nothing to
// the log: the log is only read, in one read-only snapshot that holds no
// write lock, so an append by another handle or process lands meanwhile, is
// not seen, and cannot be mistaken for a difference (card GV49 and its fix
// pass: a writer never waits for the check). The copy holds the rebuilt
// projection, its contents plaintext where they are not sealed, and lives in
// this process's memory alone: no file of it is written, so none is left
// behind when the process dies (card GV49; before, a temporary folder held
// it). The events are read from the log a page at a time and never copied
// (card GV68: a copy of a million took a gigabyte), so the check takes memory
// of the order of the items the log projects and the words they hold, not of
// the log's length.
//
// What it cannot judge: a content digest the stored row lacks (null: a handle
// that could not open the key or a sealed content wrote it, which a handle
// that can fills later) is no difference; a stored digest is checked against
// the digest of the rebuilt content under the log's first digest key, which
// takes a handle that opens that key (and, under shred, the sealed content):
// where this handle cannot, the digest is counted unchecked. It names tables,
// ids and columns, never a content, a body, a digest or a posting (a posting
// holds a word of content: a difference there names the item only).
import { strictContentHash } from "../content-hash.ts";
import { formerDigest, projectionKey, storedDigest } from "../crypto/digest-key.ts";
import { plainContent } from "../crypto/sealed.ts";
import type { Db, Row } from "../db/db.ts";
import { migrate } from "../db/migrate.ts";
import { PAGE_ROWS, pageOf } from "../db/pages.ts";
import { openSqlite } from "../db/sqlite.ts";
import { keepAs } from "../db/values.ts";
import { projectInto } from "../events.ts";
import { approvalsReady } from "../plane/approval-events.ts";
import { isSealedContent, postingsOf } from "../plane/text-index.ts";
import { passOver } from "../progress.ts";
import type { MemoryEvent, MemoryItem } from "../schema.ts";

/** The first place the stored projection differs from the one rebuilt from the events. */
export interface ProjectionDifference {
  table: string;
  /** The row, by its key (`items <id>`, `item_grants <id>#<pos>`, ...). */
  row: string;
  /** The column that differs, or `row` when the row is on one side only. */
  column: string;
  /** The stored value, `absent` for a row the store lacks; `differs` for a body or digest. */
  stored: string;
  rebuilt: string;
}

export interface ProjectionReport {
  verdict: "OK" | "DIFFERS";
  /** Rows compared per table. */
  rows: Record<string, number>;
  first: ProjectionDifference | null;
  /** Stored digests this handle could not check (its key or the content does not open here). */
  unchecked_digests: number;
  /** Rows holding no digest yet, which a handle that opens the key fills. */
  unfilled_digests: number;
  notes: string[];
}

/** The verdict's exit code: 0 the same, 1 a difference. */
export const PROJECTION_EXIT = { OK: 0, DIFFERS: 1 } as const;

const text = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

interface TableSpec {
  table: string;
  keys: string[];
  columns: string[];
  /** Columns whose values are never printed. */
  hidden?: string[];
}

const ITEMS: TableSpec = {
  table: "items",
  keys: ["id"],
  columns: [
    "status",
    "body",
    "store_adapter",
    "store_key",
    "seq",
    "scope",
    "owner",
    "class",
    "valid_from",
    "valid_to",
    "ttl_expires",
    "retired_by",
    // Card GV9: the stated label.
    "sensitivity",
    "category",
  ],
  hidden: ["body"],
};
const TABLES: TableSpec[] = [
  ITEMS,
  {
    table: "item_grants",
    keys: ["item_id", "pos"],
    columns: ["holder", "class", "expires"],
  },
  // Keyed by stated level and category too since card GV10's fix pass.
  {
    table: "item_counts",
    keys: ["scope", "class", "status", "sensitivity", "category"],
    columns: ["n"],
  },
  { table: "read_counts", keys: ["item_id"], columns: ["n"] },
  // The reach epoch (card GV4): an epoch edited by hand could make a handle
  // serve a principal snapshot an event has made stale.
  { table: "reach_epoch", keys: ["k"], columns: ["seq"] },
  // Card GV5: one row per projected item (its FTS5 row number on SQLite is
  // the copy's own, so not compared).
  { table: "item_text_rows", keys: ["item_id"], columns: ["scope", "sealed"] },
];

/** Card GV59d2: where the approval queue's events stand. */
const APPROVALS: TableSpec = {
  table: "approval_events",
  keys: ["kind", "key", "seq"],
  columns: ["item_id"],
};

/** Card GV59d2: what each item said before; its digests are checked apart (compareFormer). */
const FORMER: TableSpec = {
  table: "former_contents",
  keys: ["item_id", "seq", "own"],
  columns: ["scope", "sealed"],
};

/**
 * The digests of `former_contents` against the contents they are of, read
 * from the events: the event's own content, or what its item held before it.
 * A row with none (a handle that could open neither the key nor the content
 * wrote it) is no difference: a lookup reads such a row's item whatever it is
 * asked for (plane/former-contents.ts).
 */
function compareFormer(
  db: Db,
  firstKey: string | null,
): { first: ProjectionDifference | null; unchecked: number; unfilled: number } {
  const key = firstKey === null ? null : projectionKey(db, firstKey);
  const own = db.prepare("SELECT body FROM events WHERE seq = ?");
  const before = db.prepare(
    "SELECT body FROM events WHERE item_id = ? AND seq < ? AND decision = 'allow' AND op IN ('write', 'update', 'promote') ORDER BY seq DESC LIMIT 1",
  );
  let unchecked = 0;
  let unfilled = 0;
  for (const r of rowsOf(db, { ...FORMER, columns: [...FORMER.columns, "digest"] })) {
    const held = text(r.digest);
    if (held === null) {
      unfilled++;
      continue;
    }
    const seq = Number(r.seq);
    const e = Number(r.own) === 1 ? own.get(seq) : before.get(String(r.item_id), seq);
    const item = e === undefined ? undefined : (JSON.parse(String(e.body)) as MemoryEvent).item;
    const content = item ? plainContent(db, item) : undefined;
    if (content === undefined || key === undefined) unchecked++;
    else if (formerDigest(key ?? undefined, strictContentHash(content)) !== held)
      return {
        first: {
          table: FORMER.table,
          row: `${FORMER.table} ${seq}/${Number(r.own)}`,
          column: "digest",
          stored: "differs",
          rebuilt: "differs",
        },
        unchecked,
        unfilled,
      };
  }
  return { first: null, unchecked, unfilled };
}

/** The rows after `after` (a key tuple) in key order: at most `limit` of `columns`. */
function page(
  db: Db,
  spec: TableSpec,
  after: (string | null)[] | null,
  columns: readonly string[],
  limit: number,
): Row[] {
  const cols = columns.join(", ");
  const order = spec.keys.join(", ");
  if (after === null)
    return db.prepare(`SELECT ${cols} FROM ${spec.table} ORDER BY ${order} LIMIT ${limit}`).all();
  // (k1, k2, ...) > (a1, a2, ...), written out for both backends.
  const ors: string[] = [];
  const params: string[] = [];
  spec.keys.forEach((k, i) => {
    const eq = spec.keys.slice(0, i).map((p) => `${p} = ?`);
    ors.push(`(${[...eq, `${k} > ?`].join(" AND ")})`);
    params.push(...(after.slice(0, i + 1) as string[]));
  });
  return db
    .prepare(
      `SELECT ${cols} FROM ${spec.table} WHERE ${ors.join(" OR ")} ORDER BY ${order} LIMIT ${limit}`,
    )
    .all(...params);
}

/**
 * Every row of a table in key order, a page at a time. A table with bodies is
 * asked their sizes first, so a page of wide items ends at a number of
 * characters (db/pages.ts).
 */
function* rowsOf(db: Db, spec: TableSpec, more: readonly string[] = []): Generator<Row> {
  const columns = [...spec.keys, ...spec.columns, ...more];
  let after: (string | null)[] | null = null;
  for (;;) {
    let limit = PAGE_ROWS;
    if (spec.columns.includes("body")) {
      const sizes = page(db, spec, after, ["octet_length(body) AS n"], PAGE_ROWS);
      if (sizes.length === 0) return;
      limit = pageOf(sizes.map((r) => Number(r.n)));
    }
    const rows = page(db, spec, after, columns, limit);
    yield* rows;
    if (rows.length < limit || rows.length === 0) return;
    const last = rows[rows.length - 1] as Row;
    after = spec.keys.map((k) => text(last[k]));
  }
}

const cmpKey = (a: (string | null)[], b: (string | null)[]) => {
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? "";
    const y = b[i] ?? "";
    if (x === y) continue;
    // A grant's position is a number, ordered as one.
    if (/^\d+$/.test(x) && /^\d+$/.test(y)) return Number(x) < Number(y) ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
};

/**
 * The text index's postings (card GV5) against those the rebuilt items hold:
 * per posting, the items it lists, stored and rebuilt, so a posting deleted,
 * added or moved to another item is found. The rebuilt items are the copy's,
 * as stored (sealed content holds no posting on either side). Names the
 * first item whose postings differ, never the posting.
 */
function comparePostings(db: Db, copy: Db): { rows: number; first: ProjectionDifference | null } {
  const want = new Map<string, Set<string>>();
  // The log is asked nothing while the rebuilt items' words are found.
  const told = passOver(db, "items' words found again", () =>
    Number(copy.prepare("SELECT count(*) AS n FROM items").get()?.n ?? 0),
  );
  let items = 0;
  for (const r of rowsOf(copy, { table: "items", keys: ["id"], columns: ["body"] })) {
    if (++items % PAGE_ROWS === 0) {
      stillHere(db);
      told(items);
    }
    const item = JSON.parse(String(r.body)) as MemoryItem;
    if (isSealedContent(item.content)) continue;
    for (const p of postingsOf(item, item.content)) {
      const ids = want.get(p) ?? new Set<string>();
      ids.add(item.id);
      want.set(p, ids);
    }
  }
  let rows = 0;
  let first: ProjectionDifference | null = null;
  let at = "";
  // The first item by id, and of its postings the first by theirs, in whatever
  // order the two sides are met.
  const differs = (itemId: string, posting: string, stored: string, rebuilt: string) => {
    const held = first?.row.slice("item_text ".length);
    if (held !== undefined && (itemId > held || (itemId === held && posting >= at))) return;
    at = posting;
    first = {
      table: "item_text",
      row: `item_text ${itemId}`,
      column: "postings",
      stored,
      rebuilt,
    };
  };
  const NONE: ReadonlySet<string> = new Set();
  /** One posting the log holds against the rebuilt items', which are then done with. */
  const compare = (posting: string, stored: ReadonlySet<string>) => {
    const rebuilt = want.get(posting) ?? NONE;
    rows += stored.size;
    for (const id of stored) if (!rebuilt.has(id)) differs(id, posting, "a posting more", "none");
    for (const id of rebuilt)
      if (!stored.has(id)) differs(id, posting, "a posting missing", "present");
    want.delete(posting);
  };
  for (const [p, stored] of db.dialect === "sqlite" ? ftsPostings(db) : heldPostings(db))
    compare(p, stored);
  for (const p of [...want.keys()]) compare(p, NONE);
  return { rows, first };
}

/** Postings of the text index one statement reads, and on SQLite a word's all however many. */
const POSTINGS = 5_000;

/**
 * Every posting the log holds on SQLite with the items it lists, words
 * together until they list POSTINGS items (GV54 item 2): FTS5's own tables of
 * its words, where a statement a posting was a search for each.
 */
function* ftsPostings(db: Db): Generator<[string, Set<string>]> {
  db.exec(
    `CREATE VIRTUAL TABLE IF NOT EXISTS temp.engram_verify_vocab USING fts5vocab(main, item_text, 'row');
     CREATE VIRTUAL TABLE IF NOT EXISTS temp.engram_verify_held USING fts5vocab(main, item_text, 'instance')`,
  );
  const words = db
    .prepare("SELECT term, doc FROM temp.engram_verify_vocab ORDER BY term")
    .all()
    .map((r) => ({ term: String(r.term), docs: Number(r.doc) }));
  const page = db.prepare(
    `SELECT v.term, r.item_id FROM temp.engram_verify_held v JOIN item_text_rows r ON r.n = v.doc
     WHERE v.term >= ? AND v.term <= ?`,
  );
  for (let at = 0; at < words.length; ) {
    const from = at;
    for (let docs = 0; at < words.length && (at === from || docs < POSTINGS); at++)
      docs += words[at]?.docs ?? 0;
    const some = words.slice(from, at);
    const found = new Map(some.map(({ term }) => [term, new Set<string>()]));
    for (const r of page.all(some[0]?.term ?? "", some.at(-1)?.term ?? ""))
      found.get(String(r.term))?.add(String(r.item_id));
    yield* found;
  }
  db.exec(
    "DROP TABLE IF EXISTS temp.engram_verify_vocab; DROP TABLE IF EXISTS temp.engram_verify_held",
  );
}

/**
 * Has the server hear from this session, which a long work in this process
 * alone leaves idle in its transaction until `idle_in_transaction_session_timeout`
 * ends it (GV54 item 1). A cut holds the log's lock in that transaction, so the
 * limit stands as it is: a process that stops between two such calls is still
 * ended, and what it held let go.
 */
function stillHere(db: Db): void {
  if (db.dialect === "postgres") db.prepare("SELECT 1 AS here").get();
}

/**
 * Every posting the log holds on Postgres with the items it lists, by the
 * index's key a page at a time (card GV59d6): a statement a posting was an
 * exchange with the server for each word of each partition.
 */
function* heldPostings(db: Db): Generator<[string, Set<string>]> {
  const page = db.prepare(
    `SELECT posting, item_id FROM item_text WHERE (posting, item_id) > (?, ?)
     ORDER BY posting, item_id LIMIT ${POSTINGS}`,
  );
  let posting: string | undefined;
  let items = new Set<string>();
  for (let last = ["", ""]; ; ) {
    const rows = page.all(...last);
    for (const r of rows) {
      const p = String(r.posting);
      if (p !== posting) {
        if (posting !== undefined) yield [posting, items];
        posting = p;
        items = new Set();
      }
      items.add(String(r.item_id));
    }
    if (rows.length < POSTINGS) break;
    const end = rows.at(-1) as Row;
    last = [String(end.posting), String(end.item_id)];
  }
  if (posting !== undefined) yield [posting, items];
}

/**
 * Rebuilds the projection of `db`'s events into an in-memory SQLite log and
 * compares it with `db`'s stored projection, in one read-only snapshot of
 * `db` (atOneSnapshot), so the events and the projection compared are those
 * of one moment. `db` is only read; it opens the log's digest key and sealed
 * content as far as its handle can (a key provider named on it,
 * crypto/sealed.ts useSealing).
 */
export function verifyProjection(db: Db): ProjectionReport {
  return atOneSnapshot(db, () => compareProjection(db));
}

/**
 * Runs `fn` in one read-only snapshot of the log that holds no write lock
 * (the review of card GV49's fix pass): not db.transaction, which on Postgres
 * takes the log's advisory lock, so every guard, read and write of a server on
 * the same log waited for the whole rebuild and failed at its statement
 * timeout. On Postgres a REPEATABLE READ READ ONLY transaction, whose
 * snapshot is taken at its first statement; on SQLite BEGIN DEFERRED, whose
 * snapshot (in WAL mode) is taken at its first read and takes no write lock,
 * on a read-only handle (the CLI's) and a writable one alike. A writer
 * commits meanwhile and the check does not see it. On Postgres the rebuild
 * runs in this process between two statements, which the server counts as
 * idle in a transaction and ends after the backend's timeout (postgres.ts,
 * 30 seconds) on a large log; this transaction, holding no lock, lifts that
 * limit for itself (SET LOCAL), while each statement keeps its own.
 */
function atOneSnapshot<T>(db: Db, fn: () => T): T {
  const rollback = () => {
    try {
      db.exec("ROLLBACK");
    } catch {
      // The connection is gone; the error before it is the one to throw.
    }
  };
  if (db.dialect === "postgres")
    try {
      db.exec(
        "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL idle_in_transaction_session_timeout = 0",
      );
    } catch (e) {
      // The second statement may fail after BEGIN opened the transaction.
      rollback();
      throw e;
    }
  // A failed BEGIN on SQLite opened nothing, so there is nothing to close.
  else db.exec("BEGIN DEFERRED");
  let result: T;
  try {
    result = fn();
  } catch (e) {
    rollback();
    throw e;
  }
  db.exec("COMMIT");
  return result;
}

/**
 * The comparison itself, in the caller's transaction or snapshot: what
 * verifyProjection runs in its read-only snapshot, and what a cut runs in
 * its own transaction under the log's lock (log/run.ts projectionAtCut,
 * the review of card GV19), so the projection it saves is one this check
 * found equal to the events.
 */
export function compareProjection(db: Db): ProjectionReport {
  const notes: string[] = [];
  const has = (name: string) =>
    Number(
      db
        .prepare(
          db.dialect === "postgres"
            ? "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = ?"
            : "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?",
        )
        .get(name)?.n,
    ) > 0;
  if (!has("projection_head"))
    throw new Error(
      "the log has no indexed projection (migration 14, card GV3); open it with this Engram once to migrate it",
    );
  const firstKey = has("digest_keys")
    ? text(db.prepare("SELECT id FROM digest_keys ORDER BY pos LIMIT 1").get()?.id)
    : null;
  const copy = openSqlite(":memory:");
  try {
    migrate(copy);
    // The log's words are compared with the rebuilt items' own (comparePostings),
    // so the copy's index of them is not made.
    copy.exec(
      `DROP TABLE item_text;
       CREATE VIEW item_text AS SELECT 0 AS rowid, '' AS terms WHERE false;
       CREATE TRIGGER item_text_kept INSTEAD OF INSERT ON item_text BEGIN SELECT 1; END;
       CREATE TRIGGER item_text_gone INSTEAD OF DELETE ON item_text BEGIN SELECT 1; END`,
    );
    // The copy opens nothing (it holds no key): its digests are checked below
    // on the log's own handle.
    keepAs(copy, db);
    projectInto(copy, db, firstKey);

    const counted: Record<string, number> = {};
    let first: ProjectionDifference | null = null;
    let unchecked = 0;
    let unfilled = 0;
    // Card GV59d2: compared once their fill is done; until then no lookup reads them.
    const formerDone = has("approval_events") && approvalsReady(db);
    if (has("approval_events") && !formerDone)
      notes.push(
        "the approval queue's tables of a log from before them are not all filled yet, so they are not compared; the queue is read from the events until they are",
      );
    for (const spec of formerDone ? [...TABLES, APPROVALS, FORMER] : TABLES) {
      counted[spec.table] = 0;
      // An item's stored digest is read with its row, and compared below by its own rule.
      const a = rowsOf(db, spec, spec === ITEMS ? ["content_digest"] : []);
      const b = rowsOf(copy, spec);
      let x = a.next();
      let y = b.next();
      while (first === null && (!x.done || !y.done)) {
        const kx = x.done ? null : spec.keys.map((k) => text((x.value as Row)[k]));
        const ky = y.done ? null : spec.keys.map((k) => text((y.value as Row)[k]));
        const c = kx === null ? 1 : ky === null ? -1 : cmpKey(kx, ky);
        const name = (k: (string | null)[]) =>
          `${spec.table} ${k.join(spec.table === "item_grants" ? "#" : "/")}`;
        if (c < 0) {
          first = {
            table: spec.table,
            row: name(kx as (string | null)[]),
            column: "row",
            stored: "present",
            rebuilt: "absent",
          };
          break;
        }
        if (c > 0) {
          first = {
            table: spec.table,
            row: name(ky as (string | null)[]),
            column: "row",
            stored: "absent",
            rebuilt: "present",
          };
          break;
        }
        const s = x.value as Row;
        const r = y.value as Row;
        counted[spec.table] = (counted[spec.table] ?? 0) + 1;
        for (const col of spec.columns)
          if (text(s[col]) !== text(r[col])) {
            const hide = spec.hidden?.includes(col) === true;
            first = {
              table: spec.table,
              row: name(kx as (string | null)[]),
              column: col,
              stored: hide ? "differs" : (text(s[col]) ?? "null"),
              rebuilt: hide ? "differs" : (text(r[col]) ?? "null"),
            };
            break;
          }
        if (first === null && spec === ITEMS) {
          // The digest: the stored one, if any, against the rebuilt content's.
          const held = text(s.content_digest);
          if (held === null) unfilled++;
          else {
            const want = storedDigest(db, firstKey, JSON.parse(String(r.body)) as MemoryItem);
            if (want === null) unchecked++;
            else if (want !== held)
              first = {
                table: "items",
                row: name(kx as (string | null)[]),
                column: "content_digest",
                stored: "differs",
                rebuilt: "differs",
              };
          }
        }
        x = a.next();
        y = b.next();
      }
      if (first !== null) break;
    }
    if (first === null && formerDone) {
      const f = compareFormer(db, firstKey);
      first = f.first;
      unchecked += f.unchecked;
      unfilled += f.unfilled;
    }
    if (first === null && has("item_text_rows")) {
      const p = comparePostings(db, copy);
      counted.item_text = p.rows;
      first = p.first;
    }
    if (first === null) {
      // The head: rebuilt from the events, but for the count of rows that
      // hold no digest, which is the stored projection's own.
      const sh = db
        .prepare(
          "SELECT seq, event_id, max_ts, withheld, items, digest_key, unkeyed FROM projection_head WHERE k = 0",
        )
        .get();
      const rh = copy
        .prepare(
          "SELECT seq, event_id, max_ts, withheld, items, digest_key FROM projection_head WHERE k = 0",
        )
        .get();
      const nulls = text(
        db.prepare("SELECT count(*) AS n FROM items WHERE content_digest IS NULL").get()?.n,
      );
      const want: Record<string, string | null> = {
        seq: text(rh?.seq),
        event_id: text(rh?.event_id),
        max_ts: text(rh?.max_ts),
        withheld: text(rh?.withheld),
        items: text(rh?.items),
        digest_key: firstKey,
        unkeyed: nulls,
      };
      if (sh === undefined && rh !== undefined)
        first = {
          table: "projection_head",
          row: "projection_head 0",
          column: "row",
          stored: "absent",
          rebuilt: "present",
        };
      else if (sh !== undefined)
        for (const [col, v] of Object.entries(want))
          if (text(sh[col]) !== v) {
            first = {
              table: "projection_head",
              row: "projection_head 0",
              column: col,
              stored: text(sh[col]) ?? "null",
              rebuilt: v ?? "null",
            };
            break;
          }
      counted.projection_head = sh === undefined ? 0 : 1;
    }
    if (unchecked > 0)
      notes.push(
        `${unchecked} stored content digests could not be checked: the log's digest key or the content does not open on this handle (name the operator key)`,
      );
    if (unfilled > 0)
      notes.push(
        `${unfilled} rows hold no content digest yet; a handle that opens the key fills them (not a difference)`,
      );
    notes.push(
      "the projection is not covered by the hash chain; this check rebuilds it from the events, which the chain covers (engram log verify)",
    );
    return {
      verdict: first === null ? "OK" : "DIFFERS",
      rows: counted,
      first,
      unchecked_digests: unchecked,
      unfilled_digests: unfilled,
      notes,
    };
  } finally {
    copy.close();
  }
}
