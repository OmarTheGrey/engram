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
import { createHash } from "node:crypto";
import type { Db } from "../db/db.ts";
import { checkLiveOperatorKey, type KeyProvider } from "./keys.ts";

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

/** Whether the log has the table (migration 8). */
function hasTable(db: Pick<Db, "dialect" | "prepare">): boolean {
  const sql =
    db.dialect === "postgres"
      ? "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = 'digest_keys'"
      : "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'digest_keys'";
  return Number(db.prepare(sql).get()?.n) > 0;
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
    return ring(rows(db), source.provider) as DigestKeyring;
  });
}

/** A new current key appended to the log's keyring; the earlier ones still match notes. */
export function rotateDigestKey(db: Db, source: DigestKeySource): DigestKeyring {
  requireTable(db);
  return db.transaction(() => {
    const found = rows(db);
    insert(db, found.length === 0 ? 0 : (found[found.length - 1] as Row).pos + 1, source);
    return ring(rows(db), source.provider) as DigestKeyring;
  });
}

/** The log's keyring, or undefined when it keeps none (or has no table); never makes one. */
export function readDigestKeyring(db: Db, provider?: KeyProvider): DigestKeyring | undefined {
  if (!hasTable(db)) return undefined;
  return ring(rows(db), provider);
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
  const count = (pattern: string) =>
    Number(db.prepare("SELECT count(*) AS n FROM events WHERE body LIKE ?").get(pattern)?.n ?? 0);
  const notes = {
    plainNotes: count("%; store item sha256:%"),
    keyedNotes: count("%; store item hmac-sha256:%"),
  };
  const found = hasTable(db) ? rows(db) : [];
  const last = found[found.length - 1];
  if (last === undefined) return { keyed: false, keys: 0, ...notes };
  return { keyed: true, id: last.id, wrapped: last.key === null, keys: found.length, ...notes };
}
