// Rotating the operator key (card OKP, ADR 0051 decision 9 and its amendment
// of 2026-12-01).
//
// The operator key wraps every person scope's data key (keys.ts, table
// `data_keys`) and, when a provider was set as the log was first opened, the
// log's digest keys (digest-key.ts, table `digest_keys`). A rotation rewraps
// every live data key and every wrapped digest key under a new operator key,
// in one transaction, and records the rotation as an event in the same
// transaction. The keys themselves do not change, so content sealed under a
// data key still opens and adoption notes under a digest key still match.
//
// What it reaches. Once the old operator key is destroyed, every copy of the
// tables taken before the rotation (a backup, a SQLite free page or
// write-ahead log frame, a Postgres dead tuple or archived write-ahead log)
// holds wrapped bytes nothing can open, including the wrapped copy of a key
// shredded before the rotation: that is how a shred reaches backups. What it
// does not reach: those copies themselves, which stay where they are (the
// rotation rewrites live rows only; on Postgres the old row versions stay as
// dead tuples until a vacuum reuses their space, and a vacuum does not zero
// them); anyone who kept a copy of the old operator key, until that copy is
// destroyed; a data key already unwrapped in a running process; content
// stored in plaintext anywhere (what was written before erasure.mode was
// shred, the unsealed parts ADR 0051 lists); and a digest key held unwrapped,
// which a rotation leaves unwrapped. Destroying the old key is the
// operator's, outside the plane.
//
// After a rotation every live key is under one operator key, and no provider
// may wrap a new key under another, nor under a key a rotation of this log
// retired, which its event records even when no live key was rewrapped
// (keys.ts, `checkLiveOperatorKey`; review finding OKP-1). So a surface still
// running with the old key fails closed rather than add a key the old key
// opens.
//
// Core reads no clock and draws no randomness: the time and the event's id
// are passed in, and every random byte comes from the providers.
import type { Db } from "../db/db.ts";
import { appendEvent } from "../events.ts";
import { Id, type MemoryEvent, Timestamp } from "../schema.ts";
import { SoundId } from "../text.ts";
import { DIGEST_KEY_BYTES, digestKeyAad } from "./digest-key.ts";
import {
  checkLiveOperatorKey,
  type KeyProvider,
  liveOperatorKeys,
  ROTATE_OPERATOR_ID,
  retiredOperatorKeys,
  rewrapDataKeys,
} from "./keys.ts";

/** A rotation could not run: a bad call, the same key, or keys under another operator key. */
export class OperatorKeyError extends Error {
  override readonly name = "OperatorKeyError";
}

/** What one rotation did. */
export interface Rotation {
  /** The operator key retired. */
  from: string;
  /** The operator key every live key is now wrapped under. */
  to: string;
  /** The data keys rewrapped, by scope and version. */
  dataKeys: { scope: string; version: number }[];
  /** The digest keys rewrapped, by id, oldest first. */
  digestKeys: string[];
  /** The event that records it. */
  event: MemoryEvent;
}

/** What engram doctor says of the operator key a log's keys are under: never a key. */
export interface OperatorKeyReport {
  /** The ids of the operator keys live wrapped keys are under; one, or none, after any rotation. */
  keks: string[];
  liveDataKeys: number;
  shreddedDataKeys: number;
  wrappedDigestKeys: number;
  plainDigestKeys: number;
}

type Reader = Pick<Db, "dialect" | "prepare">;

function hasTable(db: Reader, table: string): boolean {
  const sql =
    db.dialect === "postgres"
      ? "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = ?"
      : "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?";
  return Number(db.prepare(sql).get(table)?.n) > 0;
}

const count = (db: Reader, sql: string) => Number(db.prepare(sql).get()?.n ?? 0);

/** The report, by SELECT queries only, so doctor may run it on a read-only handle. */
export function operatorKeyReport(db: Reader): OperatorKeyReport {
  const data = hasTable(db, "data_keys");
  const digest = hasTable(db, "digest_keys");
  return {
    keks: liveOperatorKeys(db),
    liveDataKeys: data
      ? count(db, "SELECT count(*) AS n FROM data_keys WHERE wrapped IS NOT NULL")
      : 0,
    shreddedDataKeys: data
      ? count(db, "SELECT count(*) AS n FROM data_keys WHERE wrapped IS NULL")
      : 0,
    wrappedDigestKeys: digest
      ? count(db, "SELECT count(*) AS n FROM digest_keys WHERE wrapped IS NOT NULL")
      : 0,
    plainDigestKeys: digest
      ? count(db, "SELECT count(*) AS n FROM digest_keys WHERE key IS NOT NULL")
      : 0,
  };
}

/** Whether the log holds a key wrapped under an operator key: opening it then needs the provider. */
export function holdsWrappedKeys(db: Reader): boolean {
  return liveOperatorKeys(db).length > 0;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function rewrapDigestKeys(db: Db, from: KeyProvider, to: KeyProvider): string[] {
  if (!hasTable(db, "digest_keys")) return [];
  const rows = db
    .prepare(
      "SELECT id, kek, wrapped FROM digest_keys WHERE wrapped IS NOT NULL AND kek = ? ORDER BY pos",
    )
    .all(from.kek);
  const update = db.prepare("UPDATE digest_keys SET kek = ?, alg = ?, wrapped = ? WHERE id = ?");
  const done: string[] = [];
  for (const r of rows) {
    const id = String(r.id);
    const aad = digestKeyAad(id);
    let key: Uint8Array;
    try {
      key = from.unwrap(new Uint8Array(Buffer.from(String(r.wrapped), "hex")), aad, from.kek);
    } catch (e) {
      throw new OperatorKeyError(
        `digest key ${id} does not open under operator key ${from.kek}: ${(e as Error).message}`,
      );
    }
    if (!(key instanceof Uint8Array) || key.length !== DIGEST_KEY_BYTES)
      throw new OperatorKeyError(`digest key ${id} unwrapped to ${key?.length} bytes, not 32`);
    const wrapped = to.wrap(key, aad);
    let back: Uint8Array;
    try {
      back = to.unwrap(wrapped, aad, to.kek);
    } catch (e) {
      throw new OperatorKeyError(
        `digest key ${id} wrapped under operator key ${to.kek} does not open again: ${(e as Error).message}`,
      );
    }
    if (!Buffer.from(back).equals(Buffer.from(key)))
      throw new OperatorKeyError(
        `digest key ${id} wrapped under operator key ${to.kek} opens to a different key`,
      );
    update.run(to.kek, to.alg, Buffer.from(wrapped).toString("hex"), id);
    done.push(id);
  }
  return done;
}

/**
 * Rewraps every live data key and every wrapped digest key, all under
 * `from`'s operator key, under `to`'s, and records the rotation as an event
 * by `record.actor` at `record.at`, in one transaction: a failure anywhere
 * leaves every row as it was and records nothing. Refused when `to` names
 * the same operator key, or when a live key is wrapped under any key but
 * `from`'s (nothing could open it to rewrap it, and leaving it would leave a
 * key the old operator key still opens). On SQLite the handle zeroes freed
 * space from here on and the write-ahead log is truncated after the commit
 * when no reader holds it (defence in depth, never the guarantee).
 */
export function rotateOperatorKey(
  db: Db,
  from: KeyProvider,
  to: KeyProvider,
  record: { actor: string; at: string; id: string },
): Rotation {
  if (!SoundId.safeParse(record.actor).success)
    throw new OperatorKeyError("a rotation is recorded by an actor: give a principal");
  if (!Timestamp.safeParse(record.at).success)
    throw new OperatorKeyError(`not an ISO 8601 UTC time: ${JSON.stringify(record.at)}`);
  if (!Id.safeParse(record.id).success)
    throw new OperatorKeyError(`not an event id (a UUIDv7): ${JSON.stringify(record.id)}`);
  if (to.kek === from.kek)
    throw new OperatorKeyError(
      `a rotation needs a new operator key, and ${to.kek} is the one it replaces`,
    );
  if (db.dialect === "sqlite") db.exec("PRAGMA secure_delete = ON");
  const rotation = db.transaction(() => {
    try {
      checkLiveOperatorKey(db, from.kek);
    } catch (e) {
      throw new OperatorKeyError((e as Error).message);
    }
    // A key this log retired is never its keys' key again (OKP-1).
    const back = retiredOperatorKeys(db).find((r) => r.kek === to.kek);
    if (back !== undefined)
      throw new OperatorKeyError(
        `operator key ${to.kek} was retired by the rotation recorded as event ${back.event}; rotate to a new key`,
      );
    const dataKeys = rewrapDataKeys(db, from, to);
    const digestKeys = rewrapDigestKeys(db, from, to);
    const event = appendEvent(db, {
      id: record.id,
      ts: record.at,
      op: "retire",
      item_id: null,
      actor: record.actor,
      scope_from: null,
      scope_to: null,
      decision: "allow",
      reason: `operator key ${from.kek} retired: ${plural(dataKeys.length, "data key")} and ${plural(digestKeys.length, "digest key")} rewrapped under operator key ${to.kek}; a copy of the key tables taken before now (a backup, a free page, a write-ahead log, a dead tuple) opens only with ${from.kek}, so every copy of it is to be destroyed (ADR 0051, decision 9)`,
      policy_id: ROTATE_OPERATOR_ID,
      schema_version: 1,
    });
    return { from: from.kek, to: to.kek, dataKeys, digestKeys, event };
  });
  if (db.dialect === "sqlite") db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();
  return rotation;
}
