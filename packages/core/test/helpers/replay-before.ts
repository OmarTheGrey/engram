// Card GV59d6's oracle: the replay of a log as it was before the card (the code
// of 2494ee39a's events.ts, snapshot.ts and text-index.ts, copied and changed
// in nothing but its name and its exports), one event and one statement at a
// time. The replay's rows are compared with the ones this one leaves
// (test/property/replay-rows.test.ts). Never edited: a change to what a replay
// means is a change to the oracle's reason to exist.
import {
  contentDigest,
  projectionKey,
  refillDigests,
  storedDigest,
} from "../../src/crypto/digest-key.ts";
import { plainContent } from "../../src/crypto/sealed.ts";
import type { Db, Row } from "../../src/db/db.ts";
import { PAGE_ROWS, pageOf } from "../../src/db/pages.ts";
import { valueList } from "../../src/db/values.ts";
import {
  applyEvent,
  changesReach,
  erases,
  fillReachEpoch,
  headAfter,
  ownTtlExpiry,
  type ProjectionHead,
} from "../../src/events.ts";
import {
  type ChainWitness,
  chooseSnapshot,
  type ProjectionSnapshot,
  SNAPSHOT_ITEM_COLUMNS,
} from "../../src/log/snapshot.ts";
import {
  clearTextIndex,
  indexVersion,
  postingsOf,
  type TextRow,
  unindex,
} from "../../src/plane/text-index.ts";
import type { MemoryEvent, MemoryItem } from "../../src/schema.ts";

const RETIRES_ITEM = new Set(["retire", "evict"]);
const BATCH = 500;
const STORED_HEAD_SQL =
  "SELECT seq, event_id, max_ts, withheld, items, digest_key, unkeyed FROM projection_head WHERE k = 0";
const EMPTY_HEAD: ProjectionHead = {
  seq: -1,
  id: "",
  max: undefined,
  withheld: false,
  items: 0,
  key: null,
  unkeyed: 0,
};

function storedHead(db: Db): ProjectionHead | undefined {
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

function writeReachEpoch(db: Db, seq: number): void {
  db.prepare(
    "INSERT INTO reach_epoch (k, seq) VALUES (0, ?) ON CONFLICT (k) DO UPDATE SET seq = excluded.seq",
  ).run(seq);
}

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

function storedRow(db: Db, id: string): { item: MemoryItem; unkeyed: boolean } | undefined {
  const row = db.prepare("SELECT body, content_digest FROM items WHERE id = ?").get(id);
  return row
    ? {
        item: JSON.parse(String(row.body)) as MemoryItem,
        unkeyed: row.content_digest === null || row.content_digest === undefined,
      }
    : undefined;
}

function writeGrants(db: Db, item: MemoryItem, had: boolean): void {
  if (had) db.prepare("DELETE FROM item_grants WHERE item_id = ?").run(item.id);
  const insert = db.prepare(
    "INSERT INTO item_grants (item_id, pos, holder, class, expires) VALUES (?, ?, ?, ?, ?)",
  );
  item.grants.forEach((g, pos) => {
    insert.run(item.id, pos, g.to, g.class ?? null, g.expires ?? null);
  });
}

function projectItem(
  db: Db,
  event: MemoryEvent,
  plain: MemoryItem["content"] | undefined,
  key: string | null,
): { items: number; unkeyed: number } {
  const none = { items: 0, unkeyed: 0 };
  // checkConsistency guarantees an event carrying an item names it in item_id.
  if (!event.item_id) return none;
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

function restoreTextRow(db: Db, row: TextRow, item: MemoryItem | undefined): void {
  const postings = row.sealed === 1 || item === undefined ? [] : postingsOf(item, item.content);
  if (db.dialect === "postgres") {
    db.prepare("INSERT INTO item_text_rows (item_id, scope, sealed) VALUES (?, ?, ?)").run(
      row.item_id,
      row.scope,
      row.sealed,
    );
    if (postings.length > 0)
      db.prepare(
        `INSERT INTO item_text (posting, item_id)
         SELECT t.value, CAST(? AS text) FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)`,
      ).run(row.item_id, JSON.stringify(postings));
    return;
  }
  db.prepare("INSERT INTO item_text_rows (n, item_id, scope, sealed) VALUES (?, ?, ?, ?)").run(
    row.n,
    row.item_id,
    row.scope,
    row.sealed,
  );
  if (row.sealed !== 1)
    db.prepare("INSERT INTO item_text (rowid, terms) VALUES (?, ?)").run(row.n, postings.join(" "));
}

function restoreProjection(db: Db, payload: ProjectionSnapshot): void {
  const cols = SNAPSHOT_ITEM_COLUMNS;
  const insert = db.prepare(
    `INSERT INTO items (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
  );
  const bodies = new Map<string, MemoryItem>();
  for (const r of payload.items) {
    insert.run(...r);
    bodies.set(String(r[0]), JSON.parse(String(r[2])) as MemoryItem);
  }
  const grant = db.prepare(
    "INSERT INTO item_grants (item_id, pos, holder, class, expires) VALUES (?, ?, ?, ?, ?)",
  );
  for (const g of payload.grants) grant.run(...g);
  const count = db.prepare(
    "INSERT INTO item_counts (scope, class, status, sensitivity, category, n) VALUES (?, ?, ?, ?, ?, ?)",
  );
  for (const c of payload.counts) count.run(...c);
  const read = db.prepare("INSERT INTO read_counts (item_id, n) VALUES (?, ?)");
  for (const r of payload.reads) read.run(...r);
  for (const [n, item_id, scope, sealed] of payload.text)
    restoreTextRow(db, { n, item_id, scope, sealed } satisfies TextRow, bodies.get(item_id));
  let head = payload.head;
  if (head !== null && head[6] > 0) {
    // Digests the cut's handle could not open, filled where this one can.
    const key = head[5];
    const set = db.prepare("UPDATE items SET content_digest = ? WHERE id = ?");
    let filled = 0;
    for (const r of db.prepare("SELECT id, body FROM items WHERE content_digest IS NULL").all()) {
      const digest = storedDigest(db, key, JSON.parse(String(r.body)) as MemoryItem);
      if (digest === null) continue;
      set.run(digest, String(r.id));
      filled++;
    }
    head = [head[0], head[1], head[2], head[3], head[4], head[5], head[6] - filled];
  }
  if (head !== null)
    db.prepare(
      "INSERT INTO projection_head (k, seq, event_id, max_ts, withheld, items, digest_key, unkeyed) VALUES (0, ?, ?, ?, ?, ?, ?, ?)",
    ).run(...head);
  // No epoch row at the cut: the row is left as it is, so its generation is
  // kept and never repeats an earlier value (a stale handle's key matching
  // again), and rebuild() recomputes its seq after the tail (fillReachEpoch).
  if (payload.epoch !== null)
    db.prepare(
      "INSERT INTO reach_epoch (k, seq) VALUES (0, ?) ON CONFLICT (k) DO UPDATE SET seq = excluded.seq",
    ).run(payload.epoch);
}

/** rebuild() as it was, but for the generation, which it left to the caller's next statement. */
export function rebuildBefore(
  db: Db,
  options: { snapshots?: boolean; chain?: ChainWitness } = {},
): { from: "snapshot" | "events"; replayed: number } {
  return db.transaction(() => {
    const stored = storedHead(db);
    const first = db.prepare("SELECT id FROM digest_keys ORDER BY pos LIMIT 1").get();
    const key = stored === undefined ? (first === undefined ? null : String(first.id)) : stored.key;
    const choice =
      options.snapshots === false ? { chosen: null } : chooseSnapshot(db, key, options.chain);
    db.exec("DELETE FROM items; DELETE FROM item_grants; DELETE FROM item_counts;");
    db.exec("DELETE FROM read_counts; DELETE FROM projection_head;");
    clearTextIndex(db);
    if (choice.chosen !== null) {
      restoreProjection(db, choice.chosen.payload);
      const replayed = replayInto(db, choice.chosen.payload.seq);
      if (choice.chosen.payload.epoch === null) fillReachEpoch(db);
      return { from: "snapshot", replayed };
    }
    if (key !== null) writeHead(db, { ...EMPTY_HEAD, key });
    const replayed = replayInto(db, -1);
    fillReachEpoch(db);
    return { from: "events", replayed };
  });
}

/** projectInto() as it was: every event of `log` into the empty, migrated `copy`. */
export function projectIntoBefore(copy: Db, log: Db, key: string | null): void {
  copy.transaction(() => {
    copy.exec("DELETE FROM projection_head");
    if (key !== null) writeHead(copy, { ...EMPTY_HEAD, key });
    replayInto(copy, -1, log);
    fillReachEpoch(copy, log);
  });
}
