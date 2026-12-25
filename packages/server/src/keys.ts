// Local API keys for a served surface (card E8.12, ADR 0042 decision 1):
// prefixed, stored only as a salted scrypt hash, shown masked, with an
// expiry, compared in constant time. The key file holds, for each key, the
// actor it acts as, set by the operator when the key is created; a key never
// names its own actor at request time.
//
// Copied in part from TencentDB-Agent-Memory
// (https://github.com/TencentCloud/TencentDB-Agent-Memory), commit
// 083c64b11a6748b49278c15f3f0dc77dfd5a99fa, MIT License, Copyright (C) 2026
// Tencent (full notice in NOTICE):
//   - MemoryCore/src/metadata/utils/user-key.ts: the fixed key prefix, the
//     masking that keeps the prefix and the last four characters
//     (maskUserKey), and the expiry test (isUserKeyExpired);
//   - MemoryCore/src/metadata/utils/crypto.ts: the key as prefix plus 24
//     random bytes in base64url (generateUserKey), and the self-describing
//     scrypt hash `$scrypt$N,r,p$<salt>$<hash>` with its constant-time
//     verification (hashPassword, verifyPasswordHash).
// Changed: the prefix is Engram's and a 12-character key id sits between it
// and the secret, so a key is found without trying every hash; the hash is of
// the key, with no pepper (the source's environment configuration removed);
// verification runs the asynchronous crypto.scrypt, off the event loop, where
// the source ran scryptSync (review finding E8.12-5); it accepts only r = 8,
// p = 1 and a power-of-two N up to 2^16, and a hash of at least 32 bytes (the
// source verified a hash cut short); the comments are ours; the password
// generator and the generic masking are not taken.
import { createHash, randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { ActorShape, ProvenanceKind, Scope, Timestamp } from "@engram/core";
import { z } from "zod";
import { KEY_LIMIT_MESSAGE, type KeyAttempt, type KeyLimits } from "./admission.ts";

/** The fixed prefix of every Engram API key, so a scanner can find a leaked one. */
export const KEY_PREFIX = "egk_";

/** egk_, a 12-character hex id, _, and 32 base64url characters (24 random bytes). */
const KEY_PATTERN = /^egk_([0-9a-f]{12})_([A-Za-z0-9_-]{32})$/;

/** Random bytes; injected in tests. */
export type Random = (size: number) => Buffer;

/**
 * A new key: the prefix, a 6-byte key id in hex, `_`, and a 24-byte (192-bit)
 * base64url secret, whose characters `[A-Za-z0-9_-]` are safe in a header,
 * a URL and JSON.
 */
export function generateKey(random: Random = randomBytes): string {
  return `${KEY_PREFIX}${random(6).toString("hex")}_${random(24).toString("base64url")}`;
}

/** The key id and secret of a well-formed key, or undefined. */
export function parseKey(key: string): { id: string; secret: string } | undefined {
  const m = KEY_PATTERN.exec(key);
  return m ? { id: m[1] ?? "", secret: m[2] ?? "" } : undefined;
}

/**
 * A key as it is shown: the prefix and id, `****`, and the last four
 * characters of the secret, such as `egk_1a2b3c4d5e6f_****e5fG`. The full
 * secret is shown once, when the key is created.
 */
export function maskKey(id: string, tail: string): string {
  return `${KEY_PREFIX}${id}_****${tail}`;
}

/** Whether a key whose expiry is `expiresAt` (ISO 8601) has expired at `now` (milliseconds). */
export function isKeyExpired(expiresAt: string | null | undefined, now: number): boolean {
  if (!expiresAt) return false;
  const t = Date.parse(expiresAt);
  return Number.isFinite(t) && t <= now;
}

/** The prefix of the stored hash format. */
export const HASH_PREFIX = "$scrypt$";
const SALT_LEN = 16;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEYLEN = 32;
/** The largest cost verification accepts: 2^16 needs 64 MiB, so a crafted hash cannot ask for more. */
const MAX_SCRYPT_N = 1 << 16;

const scryptHash = (plain: string, salt: Buffer, n: number, r: number, p: number, keylen: number) =>
  scryptSync(Buffer.from(plain, "utf8"), salt, keylen, { N: n, r, p });

/** The stored form of a key: `$scrypt$N,r,p$<salt base64url>$<hash base64url>`. */
export function hashKey(plain: string, random: Random = randomBytes): string {
  const salt = random(SALT_LEN);
  const hash = scryptHash(plain, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P, KEYLEN);
  return `${HASH_PREFIX}${SCRYPT_N},${SCRYPT_R},${SCRYPT_P}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

/** scrypt off the event loop (the libuv thread pool), so a wrong key never blocks other requests. */
const scryptAsync = (
  plain: string,
  salt: Buffer,
  n: number,
  r: number,
  p: number,
  keylen: number,
) =>
  new Promise<Buffer>((done, fail) =>
    // maxmem lets the largest accepted N run; Node's default stops at 32 MiB.
    scrypt(
      Buffer.from(plain, "utf8"),
      salt,
      keylen,
      { N: n, r, p, maxmem: 256 * n * r },
      (e, key) => (e ? fail(e) : done(key)),
    ),
  );

/**
 * Whether `plain` matches a stored hash; a malformed hash is false, never a
 * throw. Not in the source: the hash runs on the thread pool (`crypto.scrypt`,
 * review finding E8.12-5); r and p must be the 8 and 1 hashKey writes, N a
 * power of two no larger than MAX_SCRYPT_N, 2^16 (E8.12-4), and the stored hash at
 * least KEYLEN bytes, since scrypt's shorter outputs are prefixes of its
 * longer ones and a hash cut short would still verify.
 */
export async function verifyKeyHash(plain: string, stored: string): Promise<boolean> {
  try {
    if (!stored.startsWith(HASH_PREFIX)) return false;
    const body = stored.slice(HASH_PREFIX.length);
    const firstSep = body.indexOf("$");
    if (firstSep < 0) return false;
    const params = body.slice(0, firstSep).split(",");
    if (params.length !== 3) return false;
    const [n, r, p] = params.map(Number) as [number, number, number];
    if (!Number.isInteger(n) || n < 2 || n > MAX_SCRYPT_N || (n & (n - 1)) !== 0) return false;
    if (r !== SCRYPT_R || p !== SCRYPT_P) return false;
    const rest = body.slice(firstSep + 1);
    const secondSep = rest.indexOf("$");
    if (secondSep < 0) return false;
    const salt = Buffer.from(rest.slice(0, secondSep), "base64url");
    const expected = Buffer.from(rest.slice(secondSep + 1), "base64url");
    if (expected.length < KEYLEN) return false;
    const actual = await scryptAsync(plain, salt, n, r, p, expected.length);
    if (actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/**
 * The actor a credential acts as (ADR 0042 decision 2): an actor whose
 * memberships are scopes and whose source is stated, since the operator, not
 * the caller, decides the provenance of what it writes.
 */
export const HeldActor = ActorShape.extend({
  memberships: z.array(Scope),
  source: ProvenanceKind,
});
export type HeldActor = z.infer<typeof HeldActor>;

export const KeyRecord = z.strictObject({
  id: z.string().regex(/^[0-9a-f]{12}$/),
  hash: z.string().startsWith(HASH_PREFIX),
  /** The last four characters of the secret, for the masked form only. */
  tail: z.string().length(4),
  actor: HeldActor,
  created: Timestamp,
  expires: Timestamp,
  revoked: Timestamp.nullable(),
  /**
   * A key made for an agent's delegated governance acts (card E8.18, ADR
   * 0060): `engram key create --delegate`, user-sourced. A served surface
   * attests every event made with it under method `delegated`, so an auditor
   * tells an agent's delegated act from a person's. Absent on any other key.
   */
  delegate: z.literal(true).optional(),
  /**
   * A key an agent made for its person under delegated authority, one that
   * outranks the agent (card TW62's review, finding 1): the plan it was made
   * on. A served surface attests every act made with it under method
   * `delegated`, ends each act's reason with the clause naming that plan, so
   * the key's uses are a notice to the person, and refuses the key's mark of
   * its own notice. Absent on every other key.
   */
  minted: z.string().min(1).max(600).optional(),
});
export type KeyRecord = z.infer<typeof KeyRecord>;

export const KeyFile = z.strictObject({ version: z.literal(1), keys: z.array(KeyRecord) });
export type KeyFile = z.infer<typeof KeyFile>;

/** A key file that cannot be used; the CLI reports it as usage. */
export class KeyFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KeyFileError";
  }
}

/** The key file at `path`; a missing one is empty when `allowMissing`, else refused. */
export function readKeyFile(path: string, allowMissing = false): KeyFile {
  if (!existsSync(path)) {
    if (allowMissing) return { version: 1, keys: [] };
    throw new KeyFileError(`${path}: no key file; create a key with engram key create`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new KeyFileError(`${path}: not JSON (${(e as Error).message})`);
  }
  const parsed = KeyFile.safeParse(raw);
  if (!parsed.success)
    throw new KeyFileError(
      `${path}: not a key file: ${parsed.error.issues.map((i) => `${i.path.join(".") || "file"}: ${i.message}`).join("; ")}`,
    );
  const ids = new Set<string>();
  for (const k of parsed.data.keys) {
    if (ids.has(k.id)) throw new KeyFileError(`${path}: key id ${k.id} appears twice`);
    ids.add(k.id);
  }
  return parsed.data;
}

/** Writes the key file whole, through a temporary file, readable by its owner only. */
export function writeKeyFile(path: string, file: KeyFile): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.tmp`;
  writeFileSync(temp, `${JSON.stringify(KeyFile.parse(file), null, 2)}\n`, { mode: 0o600 });
  renameSync(temp, path);
}

/** Creates a key for `actor`, records its hash and returns the key, which is never stored. */
export function createKey(
  path: string,
  options: {
    actor: HeldActor;
    expires: string;
    now: string;
    random?: Random;
    /** Mark the key for delegated governance acts (card E8.18); it must be user-sourced. */
    delegate?: boolean;
    /** The plan an agent made this key on for its person (card TW62); never with `delegate`. */
    minted?: string;
  },
): { key: string; record: KeyRecord } {
  const actor = HeldActor.parse(options.actor);
  if (Date.parse(options.expires) <= Date.parse(options.now))
    throw new KeyFileError(`--expires ${options.expires} is not after now (${options.now})`);
  if (options.delegate === true && actor.source !== "user")
    throw new KeyFileError(
      `--delegate marks a key for an agent's delegated governance acts, which are user-sourced; give --source user, not ${actor.source}`,
    );
  if (options.minted !== undefined && options.delegate === true)
    throw new KeyFileError(
      "--minted-plan marks a key that outranks the agent; a delegate key does not, so give one or the other",
    );
  if (options.minted !== undefined && (options.minted.trim() === "" || options.minted.length > 600))
    throw new KeyFileError("--minted-plan is the plan's words, 1 to 600 characters");
  const file = readKeyFile(path, true);
  const random = options.random ?? randomBytes;
  let key = generateKey(random);
  // A repeated id is astronomically unlikely; it is drawn again rather than refused.
  while (file.keys.some((k) => k.id === parseKey(key)?.id)) key = generateKey(random);
  const { id, secret } = parseKey(key) as { id: string; secret: string };
  const record: KeyRecord = {
    id,
    hash: hashKey(key, random),
    tail: secret.slice(-4),
    actor,
    created: options.now,
    expires: options.expires,
    revoked: null,
    ...(options.delegate === true ? { delegate: true as const } : {}),
    ...(options.minted === undefined ? {} : { minted: options.minted }),
  };
  writeKeyFile(path, { version: 1, keys: [...file.keys, record] });
  return { key, record };
}

/** Marks a key revoked at `now`; a revoked key stays listed, never accepted again. */
export function revokeKey(path: string, id: string, now: string): KeyRecord {
  const file = readKeyFile(path);
  const found = file.keys.find((k) => k.id === id || maskKey(k.id, k.tail) === id);
  if (found === undefined) throw new KeyFileError(`${path}: no key ${id}`);
  const revoked = { ...found, revoked: found.revoked ?? now };
  writeKeyFile(path, {
    version: 1,
    keys: file.keys.map((k) => (k.id === found.id ? revoked : k)),
  });
  return revoked;
}

export type KeyStatus = "active" | "expired" | "revoked";

/** The status of a key at `now` (ISO 8601). */
export function keyStatus(record: KeyRecord, now: string): KeyStatus {
  if (record.revoked !== null) return "revoked";
  return isKeyExpired(record.expires, Date.parse(now)) ? "expired" : "active";
}

/** Each key as `engram key list` shows it: masked, never its hash. */
export function listKeys(path: string, now: string) {
  return readKeyFile(path, true).keys.map((k) => ({
    id: k.id,
    key: maskKey(k.id, k.tail),
    actor: k.actor,
    created: k.created,
    expires: k.expires,
    status: keyStatus(k, now),
    ...(k.delegate === true ? { delegate: true as const } : {}),
  }));
}

export type KeyCheck =
  | { ok: true; record: KeyRecord }
  | {
      ok: false;
      reason: string;
      /** Card GV22: refused by a wrong-key limit before any hash ran; how long to wait. */
      limited?: { retry_after_ms: number };
    };

/** What a served surface checks keys with. */
export interface KeyStore {
  readonly path: string;
  /**
   * The key's record when it is well formed, known, matches its hash,
   * unrevoked and unexpired at `now`. `from` names the client its wrong
   * keys are counted against (admission.ts clientOf); undefined when no
   * client can be told apart (card GV22).
   */
  verify(key: string, now: string, from?: string): Promise<KeyCheck>;
  /** How many keys are active at `now`; doctor reports it. */
  active(now: string): number;
  /** The record of the active key `id` at `now`, or undefined (card TW62: a key's record names an existing key). */
  record(id: string, now: string): KeyRecord | undefined;
  /**
   * Every record of the file as it stands, reread first when its size or
   * modification time changed (card GV32b: the memberships it configures).
   */
  records?(): readonly KeyRecord[];
  /** Registers what runs after a reread found the file changed (card GV32b); a listener's throw is its own. */
  onReload?(fn: () => void): void;
  /**
   * The actors the active keys at `now` act as whose id is `actorId` (card
   * GV34: an audience id resolved from the credentials a server holds), each
   * distinct actor once, in key-file order; none for an id no active key names.
   */
  actors(actorId: string, now: string): HeldActor[];
}

/** The record of the active key `id` in the key file at `path`, or undefined; a missing file holds none. */
export function activeKeyRecord(path: string, id: string, now: string): KeyRecord | undefined {
  const k = readKeyFile(path, true).keys.find((r) => r.id === id);
  return k !== undefined && keyStatus(k, now) === "active" ? k : undefined;
}

/** A well-formed hash no key matches: an unknown id costs the same scrypt as a known one. */
const DUMMY_HASH = `${HASH_PREFIX}${SCRYPT_N},${SCRYPT_R},${SCRYPT_P}$${Buffer.alloc(SALT_LEN).toString("base64url")}$${Buffer.alloc(KEYLEN).toString("base64url")}`;

/** How many failed keys are remembered at most, by digest. */
const MAX_FAILED = 1000;

const digest = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * The key file at `path` as a served surface reads it: loaded now (a bad file
 * is refused at start) and again whenever its size or modification time
 * changes, so a revocation takes effect at the next request. A key that
 * matched its hash is remembered for the process by a SHA-256 digest of the
 * whole key and the stored hash it matched, so a valid key pays scrypt once
 * per process, not once per request; the record is still read, revoked and
 * expiry checked, every time. A key whose id is unknown is still run through
 * scrypt once, on the thread pool, so the time of a refusal does not tell a
 * known id from an unknown one.
 *
 * Card GV22: with `limits`, a key this process has not yet verified is
 * hashed within the wrong-key limits (admission.ts KeyLimits): refused before
 * its record is looked up, the same for a known id and an unknown one, when
 * keys that failed have spent them or the line of keys to hash is full (258
 * new keys at once, right ones among them); else waiting for hashes still
 * running. Requests that arrive together with one key from one client share
 * one hash. A key already verified passes the limits; so does one that just
 * failed, answered 401 again from memory without a hash or a count, so an
 * agent that retries one dead key costs its colleagues at the same address
 * nothing. A failed key too is remembered by its digest alone, never itself,
 * the last MAX_FAILED of them, and only until the key file changes.
 * `verifyHash` is the hash check, injected only by tests that count it.
 */
export function openKeyStore(
  path: string,
  options: {
    limits?: KeyLimits;
    verifyHash?: (plain: string, stored: string) => Promise<boolean>;
  } = {},
): KeyStore {
  const loaded = loadStamped(path, readKeyFile);
  let file = loaded.value;
  let seen = loaded.stamp;
  /** The stored hash each verified key matched, by the key's digest. */
  const verified = new Map<string, string>();
  /** The hash checks now running or waiting, by the key's digest and the client. */
  const running = new Map<string, Promise<KeyAttempt>>();
  /** The digests of the keys that failed since the key file last changed, oldest first. */
  const failed = new Set<string>();
  const check = options.verifyHash ?? verifyKeyHash;
  // Card GV32b: what runs after a reread found the file changed.
  const listeners: (() => void)[] = [];
  const current = () => {
    const now = fileStamp(path);
    if (now !== seen) {
      file = readKeyFile(path);
      seen = now;
      failed.clear();
      for (const fn of listeners) {
        try {
          fn();
        } catch {
          // a listener's failure is its own; the request goes on
        }
      }
    }
    return file;
  };
  const recordOf = (id: string) => current().keys.find((k) => k.id === id);
  /** The record a remembered key still matches; undefined for a key not verified yet. */
  const matched = (d: string, id: string) => {
    const hash = verified.get(d);
    if (hash === undefined) return undefined;
    const record = recordOf(id);
    return record?.hash === hash ? record : undefined;
  };
  /** Runs scrypt once over the key, remembering it when it matches its record. */
  const hashed = async (key: string, d: string, id: string) => {
    const record = recordOf(id);
    const read = seen;
    const ok = await check(key, record?.hash ?? DUMMY_HASH);
    if (record === undefined || !ok) {
      // Only of the file it was judged against: a key added meanwhile is hashed again.
      if (read === seen) {
        for (const oldest of failed) {
          if (failed.size < MAX_FAILED) break;
          failed.delete(oldest);
        }
        failed.add(d);
      }
      return false;
    }
    verified.set(d, record.hash);
    return true;
  };
  return {
    path,
    async verify(key, now, from) {
      const parsed = parseKey(key);
      if (parsed === undefined) return { ok: false, reason: "not an Engram API key" };
      const d = digest(key);
      if (matched(d, parsed.id) === undefined) {
        current();
        if (failed.has(d)) return { ok: false, reason: "unknown API key" };
        const name = `${d} ${from ?? ""}`;
        let run = running.get(name);
        if (run === undefined) {
          const hash = () => hashed(key, d, parsed.id);
          run = (
            options.limits?.attempt(parsed.id, from, hash) ??
            hash().then((right): KeyAttempt => ({ ok: true, right }))
          ).finally(() => running.delete(name));
          running.set(name, run);
        }
        const attempt = await run;
        if (!attempt.ok)
          return {
            ok: false,
            reason: KEY_LIMIT_MESSAGE,
            limited: { retry_after_ms: attempt.retry_after_ms },
          };
        if (!attempt.right) return { ok: false, reason: "unknown API key" };
      }
      // Read again: the key file may have changed while the hash ran.
      const record = matched(d, parsed.id);
      if (record === undefined) return { ok: false, reason: "unknown API key" };
      const status = keyStatus(record, now);
      if (status !== "active") return { ok: false, reason: `API key ${record.id} is ${status}` };
      return { ok: true, record };
    },
    active: (now) => current().keys.filter((k) => keyStatus(k, now) === "active").length,
    record(id, now) {
      const k = current().keys.find((r) => r.id === id);
      return k !== undefined && keyStatus(k, now) === "active" ? k : undefined;
    },
    records: () => current().keys,
    onReload(fn) {
      listeners.push(fn);
    },
    actors(actorId, now) {
      const seen = new Set<string>();
      return current().keys.flatMap((k) => {
        if (k.actor.id !== actorId || keyStatus(k, now) !== "active") return [];
        const key = JSON.stringify([k.actor.level, [...k.actor.memberships].sort()]);
        if (seen.has(key)) return [];
        seen.add(key);
        return [k.actor];
      });
    },
  };
}

/**
 * A credential file's size and modification time, or `missing`: what a served
 * surface compares to know the file changed (the key file, and since card
 * GV32b the subjects file).
 */
export function fileStamp(path: string): string {
  try {
    const s = statSync(path);
    return `${s.size}:${s.mtimeMs}`;
  } catch {
    return "missing";
  }
}

/**
 * The file at `path` as `load` reads it, with the stamp taken before the load
 * (the review of card GV32b): an edit made while it loads leaves a later stamp
 * on the file, so the next check rereads it instead of never seeing it.
 */
export function loadStamped<T>(
  path: string,
  load: (path: string) => T,
): { value: T; stamp: string } {
  const stamp = fileStamp(path);
  return { value: load(path), stamp };
}
