// An upgrade of a log that holds text a database's JSON reader refuses (card
// GV72, ADR 0079). The older migrations read whole stored bodies in SQL, and
// one body with half of a surrogate pair or U+0000 (Postgres), or nested past
// a thousand levels (SQLite), failed the statement, so the log could be opened
// by no newer version. stored-json.ts answers this for the statements the
// plane runs; a migration also rewrites and copies, so here such bodies step
// aside while its SQL runs:
//
// 1. Each is kept, as stored, in a table made for the time being, and a plain
//    one stands in its place: the same fields to the depth any migration reads
//    (a grant of an item), each string as a text column would hold it.
// 2. The migration's own SQL runs, unchanged, over bodies it can read.
// 3. Each stored body is put back, byte for byte, or, where the migration
//    writes into bodies, with exactly the fields it wrote; and a column copied
//    from one is set as the projection sets it. SQLite's reader makes three
//    stray bytes of half a pair where its driver writes U+FFFD, so an upgrade
//    before the card left an owner no lookup found and no replay gave.
//
// All in the migration's transaction. A log that holds no such body runs the
// SQL it always ran and becomes what it always became.
import type { MemoryItem } from "../schema.ts";
import type { Db, Row } from "./db.ts";
import { columnText } from "./values.ts";

/** A table whose stored bodies a migration's SQL reads. */
export type BodyTable = "events" | "items" | "explanations";

/** The table the stored bodies wait in; it is gone before the migration commits. */
const ASIDE = "bodies_aside";
/** Bodies read at once. */
const BATCH = 200;
/** How deep a migration reads: the body, its grants, one grant, the grant's fields. */
const READ_DEPTH = 3;

/** The key of each table, as one text and as the condition that finds a row by it. */
const KEYS: Readonly<Record<BodyTable, { text: string; where: string }>> = {
  events: { text: "CAST(seq AS TEXT)", where: "seq = CAST(? AS BIGINT)" },
  items: { text: "id", where: "id = ?" },
  explanations: {
    text: "read_id || ' ' || CAST(rank AS TEXT)",
    where: "read_id || ' ' || CAST(rank AS TEXT) = ?",
  },
};

/**
 * Whether JSON text holds an escape no text column holds: U+0000, or half of a
 * surrogate pair. An escape is one only after an even run of backslashes, so
 * pairs of them are taken out first.
 */
export function unreadableEscape(text: string): boolean {
  if (!/\\u(?:0000|d[89a-f])/i.test(text)) return false;
  const bare = text.replaceAll("\\\\", "");
  return /\\u0000|\\ud[89ab][0-9a-f]{2}(?!\\ud[c-f])|(?<!\\ud[89ab][0-9a-f]{2})\\ud[c-f]/i.test(
    bare,
  );
}

/** A string any JSON reader takes, marked where it is not the stored one. */
const marked = (text: string) => text.toWellFormed().replaceAll("\u0000", "\ufffd");

/** `value` as a migration's SQL may read it: nothing deeper than it goes, and every string marked. */
function plain(value: unknown, depth: number): unknown {
  if (typeof value === "string") return marked(value);
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return depth === 0 ? [] : value.map((v) => plain(v, depth - 1));
  if (depth === 0) return {};
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [marked(k), plain(v, depth - 1)]),
  );
}

/** What a migration's SQL does with the bodies it reads. */
export interface ReadsBodies {
  tables: readonly BodyTable[];
  /** The stored body with what the SQL wrote into the one in its place; absent, it writes into none. */
  rewrite?: (stored: string, written: string) => string;
  /** Sets the columns the SQL copied from an item's body as the projection sets them. */
  columns?: (db: Db, item: MemoryItem) => void;
}

/** Runs `sql` over bodies any JSON reader takes, then puts each stored body back. */
export function overReadableBodies(db: Db, reads: ReadsBodies, sql: () => void): void {
  const { tables, rewrite, columns } = reads;
  const suspect =
    db.dialect === "postgres"
      ? "body ~* '\\\\u(0000|d[89a-f])'"
      : "(NOT json_valid(body) OR body LIKE '%\\u0000%' OR body LIKE '%\\ud%')";
  let made = false;
  const keep = (table: BodyTable, key: string, body: string) => {
    if (!made)
      db.exec(`CREATE TABLE ${ASIDE} (source TEXT NOT NULL, k TEXT NOT NULL, body TEXT NOT NULL)`);
    made = true;
    db.prepare(`INSERT INTO ${ASIDE} (source, k, body) VALUES (?, ?, ?)`).run(table, key, body);
  };
  for (const table of tables) {
    const { text, where } = KEYS[table];
    const set = db.prepare(`UPDATE ${table} SET body = ? WHERE ${where}`);
    // The keys first, then a batch of bodies at a time: the rows change as they are read.
    const keys = db.prepare(`SELECT ${text} AS k FROM ${table} WHERE ${suspect}`).all();
    for (const { k } of keys as Row[]) {
      const key = String(k);
      const body = String(
        db.prepare(`SELECT body FROM ${table} WHERE ${where}`).get(key)?.body ?? "",
      );
      if (db.dialect === "postgres" && !unreadableEscape(body)) continue;
      let value: unknown;
      try {
        value = JSON.parse(body);
      } catch {
        // No JSON at all: the migration's own SQL says so, as it always did.
        continue;
      }
      if (db.dialect === "sqlite" && !unreadableEscape(body) && depthRead(db, body)) continue;
      keep(table, key, body);
      set.run(JSON.stringify(plain(value, READ_DEPTH)), key);
    }
  }
  sql();
  if (!made) return;
  for (const table of tables) {
    const { where } = KEYS[table];
    const set = db.prepare(`UPDATE ${table} SET body = ? WHERE ${where}`);
    const page = db.prepare(
      `SELECT k, body FROM ${ASIDE} WHERE source = ? AND k > ? ORDER BY k LIMIT ${BATCH}`,
    );
    for (let after = ""; ; ) {
      const rows = page.all(table, after);
      for (const r of rows) {
        const key = String(r.k);
        const stored = String(r.body);
        const written = rewrite
          ? rewrite(
              stored,
              String(db.prepare(`SELECT body FROM ${table} WHERE ${where}`).get(key)?.body),
            )
          : stored;
        set.run(written, key);
        if (table === "items") columns?.(db, JSON.parse(stored) as MemoryItem);
      }
      if (rows.length < BATCH) break;
      after = String(rows.at(-1)?.k);
    }
  }
  db.exec(`DROP TABLE ${ASIDE}`);
}

/** Whether SQLite's own reader takes the text. */
const depthRead = (db: Db, body: string): boolean =>
  Number(db.prepare("SELECT json_valid(?) AS ok").get(body)?.ok) === 1;

/** Migration 2's columns of an item's store ref. */
export function storeRefColumns(db: Db, item: MemoryItem): void {
  if (item.store_ref)
    db.prepare("UPDATE items SET store_adapter = ?, store_key = ? WHERE id = ?").run(
      columnText(db, item.store_ref.adapter),
      columnText(db, item.store_ref.key),
      item.id,
    );
}

/** Migration 14's columns that hold an id: the owner's, and each grant's holder. */
export function principalColumns(db: Db, item: MemoryItem): void {
  db.prepare("UPDATE items SET owner = ? WHERE id = ?").run(columnText(db, item.owner), item.id);
  const holder = db.prepare("UPDATE item_grants SET holder = ? WHERE item_id = ? AND pos = ?");
  for (const [pos, g] of item.grants.entries()) holder.run(columnText(db, g.to), item.id, pos);
}

/**
 * Migration 4's rewrite of a body set aside: the schema version of the record
 * and of the item an event carries, and the ids a read event returned, as its
 * SQL wrote them into the body that stood in its place.
 */
export function rewrittenVersionOne(stored: string, written: string): string {
  const body = JSON.parse(stored) as Record<string, unknown>;
  const now = JSON.parse(written) as Record<string, unknown>;
  body.schema_version = now.schema_version;
  if (body.item !== null && typeof body.item === "object" && !Array.isArray(body.item))
    body.item = {
      ...body.item,
      schema_version: (now.item as Record<string, unknown>).schema_version,
    };
  if (now.item_ids !== undefined) body.item_ids = now.item_ids;
  return JSON.stringify(body);
}
