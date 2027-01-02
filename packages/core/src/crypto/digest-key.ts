// The log's digest key (card E2.16, its review's finding E2.16-2; ADR 0039,
// amendment of 2026-12-01).
//
// Every adoption event's reason ends with a note naming the store record it
// judged (plane/commit.ts `hashNote`), so a record denied once is not gated
// again while it stays as it is. A plain sha256 there lets a reader of the
// log confirm a guess at a denied record, a short secret in it say, by
// hashing guesses (ADR 0039, decision 4). Under the log's digest key the note
// is an HMAC-SHA256 instead, `hmac-sha256:<id>:<hex>`.
//
// One key per log, kept in the log itself (the side table `digest_keys`,
// migration 8), so every surface over one log, on one host or several, on
// SQLite or Postgres, uses the same key: two keys over one log would each
// miss the other's notes and gate every denied record again on every read.
// The opener draws the key's bytes and core inserts them only if the table
// holds none, in one transaction, as keepChain inserts the chain's genesis;
// core draws no randomness. With ADR 0051's key provider the table holds the
// key wrapped under the operator key, so a copy of the database alone does
// not let a guess be confirmed; without one it holds the key, and anyone who
// can read the database can read the key too (it then protects against the
// readers of events: the inspector, exports, audit reports, OTLP spans).
//
// The keyring is the current key and every earlier one (a rotation appends a
// row). A note under any of them matches, and so does the plain sha256 of the
// time before the key, so adding or rotating a key gates nothing again; new
// notes are recorded under the current key only. Notes written as a plain
// sha256 before the key stay confirmable: the log is append-only and
// chained, so the key cannot protect them after the fact; engram doctor
// counts them. The key never leaves the table: no event, export, bundle,
// span, report or doctor line holds it.
//
// The projection's content digest (card GV3). The item projection keeps, per
// item, a digest of its content that the retired-content rule looks up by
// index (plane/write.ts retiredContent). It is keyed under the log's first
// digest key, `hmac-sha256:<id>:<hex>`. That stops a reader of the database
// confirming a guessed content by hashing it only where the reader cannot
// read the key too: under an operator key (card OKP) the key is held wrapped
// and a database reader cannot open it; without one the key sits unwrapped in
// this database's digest_keys table, and the HMAC then protects nothing from
// someone who reads the database (review of card GV3; it still equals no
// hash an event or a lint names). On a log that keeps no key it is the plain
// `sha256:<hex>`, as an adoption note is (plane/commit.ts). The
// first key, never the current one, so a rotation leaves every digest valid;
// `projection_head.digest_key` names it. When a log first gets a key, every
// digest the projection holds is rewritten under it in the same transaction,
// so no plain digest of content stays beside a key. A handle that cannot open
// the key (wrapped, and no provider) records null, a lookup reads those rows'
// bodies instead, and the first handle that opens the key fills them
// (refillDigests, review of card GV3, finding 3).
import { createHash, createHmac } from "node:crypto";
import { contentHash } from "../content-hash.ts";
import type { Db, Row as DbRow } from "../db/db.ts";
import { itemsByIdsSql } from "../db/values.ts";
import { refillApprovals } from "../plane/approval-events.ts";
import type { MemoryItem } from "../schema.ts";
import { checkLiveOperatorKey, type KeyProvider } from "./keys.ts";
import { plainContent, sealingProvider } from "./sealed.ts";

/** The bytes of a key the opener draws: 256 bits. */
export const DIGEST_KEY_BYTES = 32;
/** The fewest bytes a key may hold to key a note at all (a hand-built keyring included): 128 bits. */
export const MIN_DIGEST_KEY_BYTES = 16;

/** One key: its id (8 hexadecimal digits, from the key) and its bytes. */
export interface DigestKey {
  id: string;
  key: Uint8Array;
}

/** The current key, which new notes are recorded under, and every earlier one, which notes still match. */
export interface DigestKeyring {
  current: DigestKey;
  earlier: readonly DigestKey[];
}

/** What the opener gives core: fresh key bytes, and ADR 0051's provider when one is configured. */
export interface DigestKeySource {
  /** DIGEST_KEY_BYTES fresh random bytes (an opener's randomBytes(32)). */
  newKey(): Uint8Array;
  provider?: KeyProvider;
}

/** The key could not be made or opened. */
export class DigestKeyError extends Error {
  override readonly name = "DigestKeyError";
}

const AAD_TAG = "engram.digest-key.v1";
const hex = (b: Uint8Array): string => Buffer.from(b).toString("hex");
const unhex = (s: string): Uint8Array => new Uint8Array(Buffer.from(s, "hex"));

/** The associated data a digest key is wrapped under: a tag and the key's id, NUL-separated. */
export function digestKeyAad(id: string): Uint8Array {
  return new TextEncoder().encode(`${AAD_TAG}\u0000${id}`);
}

/** A key's id: the first 8 hexadecimal digits of a tagged sha256 of it (32 bits; names, never reveals, the key). */
function keyId(key: Uint8Array): string {
  return createHash("sha256").update(`${AAD_TAG}.id\u0000`).update(key).digest("hex").slice(0, 8);
}

/** Whether the log has the table `name` (digest_keys: migration 8; projection_head: 14). */
function hasTable(db: Pick<Db, "dialect" | "prepare">, name = "digest_keys"): boolean {
  const sql =
    db.dialect === "postgres"
      ? "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = ?"
      : "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?";
  return Number(db.prepare(sql).get(name)?.n) > 0;
}

/** The key bytes this handle has opened, by key id (keepDigestKey, rotateDigestKey, readDigestKeyring). */
const opened_ = new WeakMap<Db, Map<string, Uint8Array>>();

function remember(db: Db, ring: DigestKeyring | undefined): DigestKeyring | undefined {
  if (ring === undefined) return ring;
  let known = opened_.get(db);
  if (!known) {
    known = new Map();
    opened_.set(db, known);
  }
  for (const k of [ring.current, ...ring.earlier]) known.set(k.id, k.key);
  return ring;
}

/**
 * The projection's digest key `id` as this handle can open it (card GV3):
 * one it opened already, else the log's row read, its key as stored or
 * unwrapped by the handle's key provider; undefined when it cannot be opened
 * here. Never throws.
 */
export function projectionKey(db: Db, id: string): DigestKey | undefined {
  const known = opened_.get(db)?.get(id);
  if (known) return { id, key: known };
  try {
    const row = db
      .prepare("SELECT pos, id, key, kek, alg, wrapped FROM digest_keys WHERE id = ?")
      .get(id);
    if (!row) return undefined;
    const key = opened(
      {
        pos: Number(row.pos),
        id: String(row.id),
        key: text(row.key),
        kek: text(row.kek),
        alg: text(row.alg),
        wrapped: text(row.wrapped),
      },
      sealingProvider(db),
    );
    if (key.key.length < MIN_DIGEST_KEY_BYTES) return undefined;
    remember(db, { current: key, earlier: [] });
    return key;
  } catch {
    return undefined;
  }
}

const CONTENT_TAG = "engram.content-digest.v1\u0000";

/**
 * The digest of `content` the projection keeps (card GV3): an HMAC-SHA256
 * under `key`, `hmac-sha256:<id>:<hex>`, or the plain `sha256:<hex>` without
 * one, both over a tagged contentHash (the merging hash the retired-content
 * rule compares), so it equals no content hash an event or a lint names.
 */
export function contentDigest(key: DigestKey | undefined, content: MemoryItem["content"]): string {
  return hashDigest(key, contentHash(content));
}

const FORMER_TAG = "engram.former-content.v1\u0000";

/**
 * The digest `former_contents` keeps of a content whose strict hash is `hash`
 * (card GV59d2, plane/former-contents.ts): as the projection's, under a tag of
 * its own, so it equals no digest the items hold and no hash an event names.
 */
export const formerDigest = (key: DigestKey | undefined, hash: string): string =>
  keyed(key, `${FORMER_TAG}${hash}`);

/** contentDigest of a content whose contentHash is `hash`. */
export function hashDigest(key: DigestKey | undefined, hash: string): string {
  return keyed(key, `${CONTENT_TAG}${hash}`);
}

/** `input` under `key`, or its plain sha256 without one. */
function keyed(key: DigestKey | undefined, input: string): string {
  if (key === undefined) return `sha256:${createHash("sha256").update(input).digest("hex")}`;
  return `hmac-sha256:${key.id}:${createHmac("sha256", key.key).update(input).digest("hex")}`;
}

/** Rows a rewrite of the projection's digests reads at a time. */
export const DIGEST_BATCH = 500;

/**
 * The digest a stored item's row holds under the projection's key `keyId`
 * (null: no key), or null when this handle cannot open the key or the content.
 */
export function storedDigest(db: Db, keyId: string | null, item: MemoryItem): string | null {
  const content = plainContent(db, item);
  if (content === undefined) return null;
  if (keyId === null) return contentDigest(undefined, content);
  const key = projectionKey(db, keyId);
  return key === undefined ? null : contentDigest(key, content);
}

/**
 * Keys the projection's digests under `key`, the log's first digest key
 * (card GV3): the head names it and every row's digest is rewritten, a batch
 * at a time, in the caller's transaction. A log not yet migrated to the
 * indexed projection (migration 14) is left alone.
 */
function keyProjection(db: Db, key: DigestKey): void {
  if (!hasTable(db, "projection_head")) return;
  remember(db, { current: key, earlier: [] });
  db.prepare(
    `INSERT INTO projection_head (k, seq, event_id, max_ts, withheld, items, digest_key)
     VALUES (0, -1, '', NULL, 0, 0, ?) ON CONFLICT (k) DO UPDATE SET digest_key = excluded.digest_key`,
  ).run(key.id);
  const page = db.prepare(
    `SELECT id, body FROM items WHERE id > ? ORDER BY id LIMIT ${DIGEST_BATCH}`,
  );
  const set = db.prepare("UPDATE items SET content_digest = ? WHERE id = ?");
  for (let after = ""; ; ) {
    const rows = page.all(after);
    for (const r of rows)
      set.run(storedDigest(db, key.id, JSON.parse(String(r.body)) as MemoryItem), String(r.id));
    if (rows.length < DIGEST_BATCH) break;
    after = String(rows[rows.length - 1]?.id);
  }
  db.prepare(
    "UPDATE projection_head SET unkeyed = (SELECT count(*) FROM items WHERE content_digest IS NULL) WHERE k = 0",
  ).run();
  // Card GV59d2: no plain digest of what an item once said stays beside a key
  // either: the approval queue's tables are filled again under it, and read by
  // no one until they are.
  refillApprovals(db);
}

/**
 * Where a handle's refill stands (refillDigests): what it could open, the
 * pass it is in (the first, by id; or a later one, by the events since the
 * pass before), how far that pass has read, the log's last seq when it
 * started, and, once a pass reads to the end, the seq every null row it has
 * read was last changed at or before (`since`) and the null rows left then.
 */
interface RefillState {
  state: string;
  pass: "ids" | "events";
  /** The last id the first pass read, or the last event seq a later pass read. */
  after: string;
  /** The log's last seq when this pass started. */
  from: number;
  done: boolean;
  since: number;
  left: number;
}
const refills = new WeakMap<Db, RefillState>();

/** The log's last seq, or -1 for an empty log. */
const lastSeqOf = (db: Db): number =>
  Number(db.prepare("SELECT coalesce(max(seq), -1) AS seq FROM events").get()?.seq ?? -1);

/**
 * Fills, in the caller's transaction, up to `limit` content digests the
 * projection lacks (null: a handle that could not open the key or a sealed
 * content wrote the row, a migration among them; review of card GV3, finding
 * 3), keyed under `keyId` (null: plain), each row this handle can open.
 * The first pass reads items_unkeyed in id order from where this handle
 * last stopped, so a row it cannot open is read once while what it can open
 * stays as it is; a provider or key attached since starts it over. Rows
 * missing since it last read to the end (unkeyed, the head's count, above
 * what it left then) start a later pass, which reads only the rows the
 * events since the pass before name, a page of events at a time, so a row
 * this handle could not open is not read again (card GV49: before, every
 * such row was, up to a batch with each append). Every row changed since a
 * pass started was named by an event since then (every change to an item is
 * an event naming it, events.ts project). Returns the rows filled.
 * Nothing when this handle cannot open the key.
 */
export function refillDigests(
  db: Db,
  keyId: string | null,
  limit: number,
  unkeyed: number,
): number {
  if (keyId !== null && projectionKey(db, keyId) === undefined) return 0;
  const state = `${keyId ?? ""}|${sealingProvider(db) === undefined ? 0 : 1}`;
  let at = refills.get(db);
  if (at === undefined || at.state !== state) {
    at = { state, pass: "ids", after: "", from: lastSeqOf(db), done: false, since: -1, left: 0 };
    refills.set(db, at);
  } else if (at.done && unkeyed > at.left) {
    at.pass = "events";
    at.after = String(at.since);
    at.from = lastSeqOf(db);
    at.done = false;
  }
  if (at.done) return 0;
  const batch = Math.min(limit, DIGEST_BATCH);
  const set = db.prepare("UPDATE items SET content_digest = ? WHERE id = ?");
  let filled = 0;
  const fill = (r: DbRow) => {
    if (r.content_digest !== null && r.content_digest !== undefined) return;
    const digest = storedDigest(db, keyId, JSON.parse(String(r.body)) as MemoryItem);
    if (digest === null) return;
    set.run(digest, String(r.id));
    filled++;
  };
  let read: number;
  if (at.pass === "ids") {
    const rows = db
      .prepare(
        `SELECT id, body FROM items WHERE content_digest IS NULL AND id > ? ORDER BY id LIMIT ${batch}`,
      )
      .all(at.after);
    for (const r of rows) fill(r);
    read = rows.length;
    if (read === batch) at.after = String(rows[rows.length - 1]?.id);
  } else {
    const events = db
      .prepare(`SELECT seq, item_id FROM events WHERE seq > ? ORDER BY seq LIMIT ${batch}`)
      .all(Number(at.after));
    const ids = [
      ...new Set(
        events.flatMap((e) =>
          e.item_id === null || e.item_id === undefined ? [] : [String(e.item_id)],
        ),
      ),
    ];
    if (ids.length > 0)
      for (const r of db
        .prepare(itemsByIdsSql(db, ["id", "body", "content_digest"]))
        .all(JSON.stringify(ids)))
        fill(r);
    read = events.length;
    if (read === batch) at.after = String(events[events.length - 1]?.seq);
  }
  if (read < batch) {
    at.done = true;
    // Every null row last changed at or before the pass's start has been read.
    at.since = at.from;
    at.left = unkeyed - filled;
  }
  return filled;
}

/**
 * Fills every digest the projection lacks that this handle can open, a batch
 * at a time in the caller's transaction, and corrects the head's count: run
 * when a handle first keeps or reads the log's key with what it can open
 * (keepDigestKey). A log not migrated to the indexed projection, or with
 * none missing, is left alone.
 */
function refillAll(db: Db): void {
  if (!hasTable(db, "projection_head")) return;
  const head = db.prepare("SELECT digest_key, unkeyed FROM projection_head WHERE k = 0").get();
  if (head === undefined || Number(head.unkeyed ?? 0) === 0) return;
  const keyId =
    head.digest_key === null || head.digest_key === undefined ? null : String(head.digest_key);
  if (keyId !== null && projectionKey(db, keyId) === undefined) return;
  let filled = 0;
  const unkeyed = Number(head.unkeyed);
  do filled += refillDigests(db, keyId, DIGEST_BATCH, unkeyed - filled);
  while (refills.get(db)?.done === false);
  if (filled > 0)
    db.prepare("UPDATE projection_head SET unkeyed = unkeyed - ? WHERE k = 0").run(filled);
}

interface Row {
  pos: number;
  id: string;
  key: string | null;
  kek: string | null;
  alg: string | null;
  wrapped: string | null;
}

const text = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

function rows(db: Pick<Db, "prepare">): Row[] {
  return db
    .prepare("SELECT pos, id, key, kek, alg, wrapped FROM digest_keys ORDER BY pos")
    .all()
    .map((r) => ({
      pos: Number(r.pos),
      id: String(r.id),
      key: text(r.key),
      kek: text(r.kek),
      alg: text(r.alg),
      wrapped: text(r.wrapped),
    }));
}

function opened(row: Row, provider: KeyProvider | undefined): DigestKey {
  if (row.key !== null) return { id: row.id, key: unhex(row.key) };
  if (row.wrapped === null || row.kek === null)
    throw new DigestKeyError(`digest key ${row.id} holds neither a key nor a wrapped key`);
  if (provider === undefined)
    throw new DigestKeyError(
      `digest key ${row.id} is wrapped under operator key ${row.kek}; open the log with its key provider`,
    );
  let key: Uint8Array;
  try {
    key = provider.unwrap(unhex(row.wrapped), digestKeyAad(row.id), row.kek);
  } catch (e) {
    throw new DigestKeyError(
      `digest key ${row.id} does not unwrap under operator key ${row.kek}: ${(e as Error).message}`,
    );
  }
  if (!(key instanceof Uint8Array) || key.length !== DIGEST_KEY_BYTES || keyId(key) !== row.id)
    throw new DigestKeyError(`digest key ${row.id} unwrapped to other bytes than its id names`);
  return { id: row.id, key };
}

function ring(found: Row[], provider: KeyProvider | undefined): DigestKeyring | undefined {
  if (found.length === 0) return undefined;
  const keys = found.map((r) => opened(r, provider));
  return { current: keys[keys.length - 1] as DigestKey, earlier: keys.slice(0, -1).reverse() };
}

function insert(db: Db, pos: number, source: DigestKeySource): void {
  const key = source.newKey();
  if (!(key instanceof Uint8Array) || key.length !== DIGEST_KEY_BYTES)
    throw new DigestKeyError(`a new digest key must be ${DIGEST_KEY_BYTES} random bytes`);
  const id = keyId(key);
  const p = source.provider;
  if (p === undefined)
    db.prepare(
      "INSERT INTO digest_keys (pos, id, key, kek, alg, wrapped) VALUES (?, ?, ?, NULL, NULL, NULL)",
    ).run(pos, id, hex(key));
  else {
    // Card OKP: never a key under an operator key the log's keys were rotated away from.
    try {
      checkLiveOperatorKey(db, p.kek);
    } catch (e) {
      throw new DigestKeyError((e as Error).message);
    }
    db.prepare(
      "INSERT INTO digest_keys (pos, id, key, kek, alg, wrapped) VALUES (?, ?, NULL, ?, ?, ?)",
    ).run(pos, id, p.kek, p.alg, hex(p.wrap(key, digestKeyAad(id))));
  }
}

function requireTable(db: Db): void {
  if (!hasTable(db))
    throw new DigestKeyError(
      "the event log has no digest key table; migrate it first (migration 8)",
    );
}

/**
 * The log's keyring, its key made first if it has none: read and inserted in
 * one transaction under the log's lock, so two openers racing on a fresh log
 * converge on one key. The opener draws the bytes (`source.newKey`).
 */
export function keepDigestKey(db: Db, source: DigestKeySource): DigestKeyring {
  requireTable(db);
  return db.transaction(() => {
    const found = rows(db);
    if (found.length === 0) insert(db, 0, source);
    const made = remember(db, ring(rows(db), source.provider)) as DigestKeyring;
    // The log's first key: the projection's digests are keyed under it now;
    // else those a handle could not open before are filled where this one
    // can (review of card GV3, finding 3).
    if (found.length === 0) keyProjection(db, made.current);
    else refillAll(db);
    return made;
  });
}

/** A new current key appended to the log's keyring; the earlier ones still match notes. */
export function rotateDigestKey(db: Db, source: DigestKeySource): DigestKeyring {
  requireTable(db);
  return db.transaction(() => {
    const found = rows(db);
    insert(db, found.length === 0 ? 0 : (found[found.length - 1] as Row).pos + 1, source);
    const made = remember(db, ring(rows(db), source.provider)) as DigestKeyring;
    if (found.length === 0) keyProjection(db, made.current);
    return made;
  });
}

/** The log's keyring, or undefined when it keeps none (or has no table); never makes one. */
export function readDigestKeyring(db: Db, provider?: KeyProvider): DigestKeyring | undefined {
  if (!hasTable(db)) return undefined;
  return remember(db, ring(rows(db), provider));
}

/** Whether the log keeps a digest key: an adoption over it must use it. */
export function keepsDigestKey(db: Pick<Db, "dialect" | "prepare">): boolean {
  return hasTable(db) && db.prepare("SELECT 1 AS k FROM digest_keys LIMIT 1").get() !== undefined;
}

/** What engram doctor says of a log's digest key: never the key. */
export interface DigestKeyReport {
  keyed: boolean;
  /** The current key's id. */
  id?: string;
  /** Whether the current key is held wrapped under a key provider. */
  wrapped?: boolean;
  /** Keys in the keyring. */
  keys: number;
  /** Adoption notes written as a plain sha256 (before any key): confirmable for good. */
  plainNotes: number;
  /** Adoption notes written under a key. */
  keyedNotes: number;
}

/** The report, by SELECT queries only, so doctor may run it on a read-only handle. */
export function digestKeyReport(db: Pick<Db, "dialect" | "prepare">): DigestKeyReport {
  // One pass for both, over the events that name an item, by their index (card
  // GV59g): an adoption's note ends the event of the item it judged, and the
  // events that name none, the reads, are most of a log.
  const marked = "count(CASE WHEN body LIKE ? THEN 1 END)";
  const counted = db
    .prepare(`SELECT ${marked} AS plain, ${marked} AS keyed FROM events WHERE item_id > ''`)
    .get("%; store item sha256:%", "%; store item hmac-sha256:%");
  const notes = {
    plainNotes: Number(counted?.plain ?? 0),
    keyedNotes: Number(counted?.keyed ?? 0),
  };
  const found = hasTable(db) ? rows(db) : [];
  const last = found[found.length - 1];
  if (last === undefined) return { keyed: false, keys: 0, ...notes };
  return { keyed: true, id: last.id, wrapped: last.key === null, keys: found.length, ...notes };
}
