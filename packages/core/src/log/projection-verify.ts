// `engram log verify --projection` (review of card GV3, finding 5). The hash
// chain (log/chain.ts, ADR 0038) covers the events and their attestations,
// not the projection a decision reads: the items table and card GV3's side
// tables (its columns, `item_grants`, `item_counts`, `read_counts` and
// `projection_head`, whose `withheld` flag, when cleared, makes a read skip
// every withhold), card GV4's `reach_epoch`, which keys the principal
// snapshots, and card GV5's text index (`item_text_rows` and the
// postings in `item_text`, which a guard on the index reads: a posting
// deleted hides an item from it). Someone with write access to the database can change one
// of them and no chain check sees it. This check rebuilds the projection from
// the events alone into an in-memory SQLite copy (events.ts rebuild, the one
// projection rule) and compares it with the stored one, row by row in key
// order, a page at a time, naming the first difference. It writes nothing to
// the log: the log is only read, in one read-only snapshot that holds no
// write lock, so an append by another handle or process lands meanwhile, is
// not seen, and cannot be mistaken for a difference (card GV49 and its fix
// pass: a writer never waits for the check). The copy holds the events'
// bodies, plaintext where they are not sealed, and lives in this process's
// memory alone: no
// file of it is written, so none is left behind when the process dies (card
// GV49; before, a temporary folder held it). It takes memory of the order of
// the log's size.
//
// What it cannot judge: a content digest the stored row lacks (null: a handle
// that could not open the key or a sealed content wrote it, which a handle
// that can fills later) is no difference; a stored digest is checked against
// the digest of the rebuilt content under the log's first digest key, which
// takes a handle that opens that key (and, under shred, the sealed content):
// where this handle cannot, the digest is counted unchecked. It names tables,
// ids and columns, never a content, a body, a digest or a posting (a posting
// holds a word of content: a difference there names the item only).
import { storedDigest } from "../crypto/digest-key.ts";
import type { Db, Row } from "../db/db.ts";
import { migrate } from "../db/migrate.ts";
import { openSqlite } from "../db/sqlite.ts";
import { rebuild } from "../events.ts";
import { isSealedContent, postingsOf } from "../plane/text-index.ts";
import type { MemoryItem } from "../schema.ts";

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

const PAGE = 500;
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

/** The rows after `after` (a key tuple) in key order, a page. */
function page(db: Db, spec: TableSpec, after: (string | null)[] | null): Row[] {
  const cols = [...spec.keys, ...spec.columns].join(", ");
  const order = spec.keys.join(", ");
  if (after === null)
    return db.prepare(`SELECT ${cols} FROM ${spec.table} ORDER BY ${order} LIMIT ${PAGE}`).all();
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
      `SELECT ${cols} FROM ${spec.table} WHERE ${ors.join(" OR ")} ORDER BY ${order} LIMIT ${PAGE}`,
    )
    .all(...params);
}

/** Every row of a table in key order, a page at a time. */
function* rowsOf(db: Db, spec: TableSpec): Generator<Row> {
  let after: (string | null)[] | null = null;
  for (;;) {
    const rows = page(db, spec, after);
    yield* rows;
    if (rows.length < PAGE) return;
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
  const items = copy.prepare(`SELECT id, body FROM items WHERE id > ? ORDER BY id LIMIT ${PAGE}`);
  for (let after = ""; ; ) {
    const rows = items.all(after);
    for (const r of rows) {
      const item = JSON.parse(String(r.body)) as MemoryItem;
      if (isSealedContent(item.content)) continue;
      for (const p of postingsOf(item, item.content)) {
        const ids = want.get(p) ?? new Set<string>();
        ids.add(item.id);
        want.set(p, ids);
      }
    }
    if (rows.length < PAGE) break;
    after = String(rows[rows.length - 1]?.id);
  }
  // The postings the log holds, and the items each lists.
  let held: string[];
  let listed: (posting: string) => string[];
  if (db.dialect === "sqlite") {
    db.exec(
      "CREATE VIRTUAL TABLE IF NOT EXISTS temp.engram_verify_vocab USING fts5vocab(main, item_text, 'row')",
    );
    held = db
      .prepare("SELECT term FROM temp.engram_verify_vocab ORDER BY term")
      .all()
      .map((r) => String(r.term));
    const q = db.prepare(
      "SELECT r.item_id FROM item_text JOIN item_text_rows r ON r.n = item_text.rowid WHERE item_text MATCH ?",
    );
    listed = (p) => q.all(`"${p}"`).map((r) => String(r.item_id));
  } else {
    held = db
      .prepare("SELECT DISTINCT posting FROM item_text")
      .all()
      .map((r) => String(r.posting));
    const q = db.prepare("SELECT item_id FROM item_text WHERE posting = ?");
    listed = (p) => q.all(p).map((r) => String(r.item_id));
  }
  let rows = 0;
  let first: ProjectionDifference | null = null;
  const differs = (itemId: string, stored: string, rebuilt: string) => {
    if (first === null || itemId < first.row.slice("item_text ".length))
      first = {
        table: "item_text",
        row: `item_text ${itemId}`,
        column: "postings",
        stored,
        rebuilt,
      };
  };
  for (const p of [...new Set([...held, ...want.keys()])].sort()) {
    const stored = new Set(listed(p));
    const rebuilt = want.get(p) ?? new Set<string>();
    rows += stored.size;
    for (const id of stored) if (!rebuilt.has(id)) differs(id, "a posting more", "none");
    for (const id of rebuilt) if (!stored.has(id)) differs(id, "a posting missing", "present");
  }
  if (db.dialect === "sqlite") db.exec("DROP TABLE IF EXISTS temp.engram_verify_vocab");
  return { rows, first };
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
 * its own transaction under the log's lock (log/rollup.ts projectionAtCut,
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
    copy.exec("DELETE FROM projection_head");
    if (firstKey !== null)
      copy
        .prepare(
          "INSERT INTO projection_head (k, seq, event_id, max_ts, withheld, items, digest_key, unkeyed) VALUES (0, -1, '', NULL, 0, 0, ?, 0)",
        )
        .run(firstKey);
    const insert = copy.prepare(
      "INSERT INTO events (seq, id, op, item_id, actor, scope_from, scope_to, decision, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const events = db.prepare(
      `SELECT seq, id, op, item_id, actor, scope_from, scope_to, decision, body FROM events WHERE seq > ? ORDER BY seq LIMIT ${PAGE}`,
    );
    copy.transaction(() => {
      for (let after = -1; ; ) {
        const rows = events.all(after);
        for (const r of rows)
          insert.run(
            Number(r.seq),
            String(r.id),
            String(r.op),
            text(r.item_id),
            String(r.actor),
            text(r.scope_from),
            text(r.scope_to),
            String(r.decision),
            String(r.body),
          );
        if (rows.length < PAGE) break;
        after = Number(rows[rows.length - 1]?.seq);
      }
    });
    // The rebuild opens nothing (the copy holds no key): its digests are
    // checked below on the log's own handle.
    rebuild(copy);

    const counted: Record<string, number> = {};
    let first: ProjectionDifference | null = null;
    let unchecked = 0;
    let unfilled = 0;
    for (const spec of TABLES) {
      counted[spec.table] = 0;
      const a = rowsOf(db, spec);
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
          const stored = db
            .prepare("SELECT content_digest FROM items WHERE id = ?")
            .get(String(s.id));
          const held = text(stored?.content_digest);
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
