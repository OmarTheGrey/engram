// The operator key provider (card OKP, ADR 0051 decision 3 and its amendment
// of 2026-12-01): the key that wraps every person scope's data key, and the
// log's digest key when it is held wrapped. Core holds no key and does no
// key I/O; it is given a KeyProvider. This is the one the surfaces give it,
// over a key file the operator holds, as ADR 0038 has the operator hold the
// checkpoint signing key.
//
// The file. One JSON object, `engram.operator-key.v1`: its id, its algorithm
// and 32 random bytes in base64. The id is derived from the key (a tagged
// sha256, 64 bits shown), so it names the key without revealing it, two keys
// do not share one, and an edited file is refused. The file is created only
// where it does not exist, readable by its owner alone on POSIX, and never
// overwritten.
//
// Where it may not live. Not in the log's folder (a SQLite log's directory,
// or anywhere below it), since a backup of that folder would carry the key
// with the wrapped copies a rotation is meant to strand; and not inside a
// repository (any folder with a `.git` above it), so it is never committed.
// Both are judged where the path really leads, through links, junctions and
// short names, and without case on Windows and macOS (review OKP-4). On
// POSIX a file others can read is refused, as ssh refuses a private key; on
// Windows the file takes its folder's access list, which is not checked
// (review OKP-5): the operator keeps it in a folder only they can read.
// Custody (where the file goes, who reads it, destroying the old one after a
// rotation) is the operator's, outside the plane.
//
// The wrap. AES-256-GCM over node:crypto: a fresh random 96-bit nonce for
// every wrap, stored before the ciphertext and the tag (ADR 0051 decision
// 3: a nonce reused under one key leaks the XOR of two data keys). The
// associated data is core's. `unwrap` opens only under the id loaded: a row
// recorded under another operator key (one rotated away, or another
// operator's) is refused with both ids, never tried.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeSync,
} from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import type { KeyProvider } from "@engram/core";

/** The variable naming the operator key file on every surface. */
export const OPERATOR_KEY_ENV = "ENGRAM_OPERATOR_KEY";
/** The file's format tag. */
export const OPERATOR_KEY_FORMAT = "engram.operator-key.v1";
/** The wrap algorithm, recorded per wrapped row. */
export const OPERATOR_KEY_ALG = "aes-256-gcm";
/** The operator key's length in bytes: 256 bits. */
export const OPERATOR_KEY_BYTES = 32;

const NONCE = 12;
const TAG = 16;
const ID_TAG = "engram.operator-key.id\u0000";

/** A key file that cannot be made, read or used here; never carries the key. */
export class OperatorKeyFileError extends Error {
  override readonly name = "OperatorKeyFileError";
}

/** A provider loaded from a key file, with the file's path. */
export interface OperatorKey extends KeyProvider {
  readonly path: string;
}

/** Where a key file may go: refused in the folder of `logPath` (a SQLite log), and judged as on `platform`. */
export interface KeyPlace {
  logPath?: string;
  platform?: NodeJS.Platform;
}

/** The id of an operator key: `ok-` and 16 hexadecimal digits of a tagged sha256 of it. */
export function operatorKeyId(key: Uint8Array): string {
  return `ok-${createHash("sha256").update(ID_TAG).update(key).digest("hex").slice(0, 16)}`;
}

/**
 * The provider over an operator key held in memory. `random` draws each new
 * data key and each wrap's nonce (node:crypto's randomBytes; a test may give
 * another source, never a fixed one).
 */
export function operatorKeyProvider(
  key: Uint8Array,
  random: (n: number) => Uint8Array = (n) => new Uint8Array(randomBytes(n)),
): KeyProvider {
  if (!(key instanceof Uint8Array) || key.length !== OPERATOR_KEY_BYTES)
    throw new OperatorKeyFileError(`an operator key is ${OPERATOR_KEY_BYTES} bytes`);
  const kek = operatorKeyId(key);
  const held = Buffer.from(key);
  return {
    kek,
    alg: OPERATOR_KEY_ALG,
    newDataKey: () => random(32),
    wrap(dataKey, aad) {
      const nonce = random(NONCE);
      const cipher = createCipheriv(OPERATOR_KEY_ALG, held, nonce);
      cipher.setAAD(aad);
      const body = Buffer.concat([cipher.update(dataKey), cipher.final()]);
      return new Uint8Array(Buffer.concat([nonce, body, cipher.getAuthTag()]));
    },
    unwrap(wrapped, aad, id) {
      if (id !== kek)
        throw new Error(
          `the key was wrapped under operator key ${id}, not the operator key loaded (${kek})`,
        );
      if (wrapped.length <= NONCE + TAG) throw new Error("the wrapped key is truncated");
      const decipher = createDecipheriv(OPERATOR_KEY_ALG, held, wrapped.subarray(0, NONCE));
      decipher.setAAD(aad);
      decipher.setAuthTag(wrapped.subarray(wrapped.length - TAG));
      return new Uint8Array(
        Buffer.concat([
          decipher.update(wrapped.subarray(NONCE, wrapped.length - TAG)),
          decipher.final(),
        ]),
      );
    },
  };
}

/** The key file a surface uses: `flag`, else the variable, read against `cwd`; undefined when neither names one. */
export function operatorKeyPath(
  flag: string | undefined,
  env: Readonly<Record<string, string | undefined>>,
  cwd: string,
): string | undefined {
  const given = flag ?? (env[OPERATOR_KEY_ENV] || undefined);
  return given === undefined ? undefined : resolve(cwd, given);
}

/**
 * `p` as the file system reaches it (review finding OKP-4): its longest
 * existing part resolved through links, junctions and short names
 * (realpath), the rest appended as given.
 */
function canonical(p: string): string {
  let head = resolve(p);
  const rest: string[] = [];
  for (;;) {
    try {
      return join(realpathSync.native(head), ...rest.reverse());
    } catch {
      const up = dirname(head);
      if (up === head) return resolve(p);
      rest.push(basename(head));
      head = up;
    }
  }
}

/**
 * Whether `inner` is `outer` or below it, both canonical, compared without
 * case where the file system ignores it by default (Windows, macOS).
 */
function within(outer: string, inner: string, platform: NodeJS.Platform): boolean {
  const fold = platform === "win32" || platform === "darwin";
  const norm = (x: string) => (fold ? x.toLowerCase() : x);
  const o = norm(outer);
  const i = norm(inner);
  return i === o || i.startsWith(o.endsWith(sep) ? o : `${o}${sep}`);
}

/** The repository a folder is in: the nearest folder above it, or itself, holding `.git`. */
function repositoryOf(folder: string): string | undefined {
  let dir = resolve(folder);
  for (;;) {
    if (existsSync(resolve(dir, ".git"))) return dir;
    const up = dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
}

/**
 * Refuses a key file path inside the log's folder or inside a repository,
 * judged where the path really leads: through any link to the file or to a
 * folder above it, and without case where the file system ignores it.
 */
function checkPlace(path: string, place: KeyPlace): void {
  const platform = place.platform ?? process.platform;
  const folder = dirname(canonical(path));
  if (place.logPath !== undefined) {
    const logFolder = canonical(dirname(resolve(place.logPath)));
    if (within(logFolder, folder, platform))
      throw new OperatorKeyFileError(
        `${path} is inside the log's folder ${logFolder}: a backup of that folder would carry the operator key with the keys it wraps; keep it elsewhere`,
      );
  }
  const repo = repositoryOf(folder);
  if (repo !== undefined)
    throw new OperatorKeyFileError(
      `${path} is inside the repository ${repo}: an operator key is never kept where it could be committed; keep it elsewhere`,
    );
}

/** How a new key file is flushed to disk: node:fs's fsyncSync; a test injects its own. */
export interface KeySync {
  fsync(fd: number): void;
}
const FS_SYNC: KeySync = { fsync: fsyncSync };

/**
 * Makes a new operator key at `path` (a file that must not exist yet,
 * readable by its owner alone on POSIX) and returns its id once the file,
 * and on POSIX its folder's entry, are synced to disk (review finding
 * OKP-2): a rotation commits under the key only after it, so a crash cannot
 * leave the log under a key that is on no disk. A write or sync that fails
 * removes the file. The key is drawn from node:crypto, never printed.
 */
export function createOperatorKeyFile(
  path: string,
  place: KeyPlace = {},
  random: (n: number) => Uint8Array = (n) => new Uint8Array(randomBytes(n)),
  sync: KeySync = FS_SYNC,
): { id: string; path: string } {
  checkPlace(path, place);
  if (existsSync(path))
    throw new OperatorKeyFileError(`${path} exists; an operator key file is never overwritten`);
  const key = random(OPERATOR_KEY_BYTES);
  const id = operatorKeyId(key);
  const body = {
    format: OPERATOR_KEY_FORMAT,
    id,
    alg: OPERATOR_KEY_ALG,
    key: Buffer.from(key).toString("base64"),
    note: "the Engram operator key: it opens every sealed person scope of the logs it wraps; keep it outside the log, its backups and any repository; losing it loses that content",
  };
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  let fd: number;
  try {
    fd = openSync(path, "wx", 0o600);
  } catch (e) {
    throw new OperatorKeyFileError(`${path} could not be written: ${(e as Error).message}`);
  }
  try {
    try {
      const bytes = Buffer.from(`${JSON.stringify(body, null, 2)}\n`, "utf8");
      for (let at = 0; at < bytes.length; ) at += writeSync(fd, bytes, at, bytes.length - at);
      sync.fsync(fd);
    } finally {
      closeSync(fd);
    }
    // The folder's entry, so the file is found after a crash (POSIX; Windows
    // opens no folder for syncing, and NTFS journals the entry).
    if (process.platform !== "win32") {
      const dir = openSync(dirname(path), "r");
      try {
        sync.fsync(dir);
      } finally {
        closeSync(dir);
      }
    }
  } catch (e) {
    rmSync(path, { force: true });
    throw new OperatorKeyFileError(
      `${path} could not be written and synced to disk: ${(e as Error).message}`,
    );
  }
  return { id, path };
}

/**
 * The provider over the key file at `path`, checked: where it lies, who may
 * read it (POSIX), its format, its algorithm, its length, and that its id is
 * the one its key gives. An error names the file and never holds the key.
 */
export function loadOperatorKey(path: string, place: KeyPlace = {}): OperatorKey {
  checkPlace(path, place);
  let text: string;
  let mode: number;
  try {
    mode = statSync(path).mode;
    text = readFileSync(path, "utf8");
  } catch (e) {
    throw new OperatorKeyFileError(
      `the operator key file ${path} cannot be read: ${(e as NodeJS.ErrnoException).code ?? "error"}`,
    );
  }
  if ((place.platform ?? process.platform) !== "win32" && (mode & 0o077) !== 0)
    throw new OperatorKeyFileError(
      `the operator key file ${path} is one others can read (mode ${(mode & 0o777).toString(8)}); make it readable by its owner alone (chmod 600)`,
    );
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new OperatorKeyFileError(`${path} is not an Engram operator key file`);
  }
  if (body === null || typeof body !== "object" || body.format !== OPERATOR_KEY_FORMAT)
    throw new OperatorKeyFileError(
      `${path} is not an Engram operator key file (${OPERATOR_KEY_FORMAT})`,
    );
  if (body.alg !== OPERATOR_KEY_ALG)
    throw new OperatorKeyFileError(
      `${path}: the operator key's algorithm must be ${OPERATOR_KEY_ALG}`,
    );
  const key =
    typeof body.key === "string"
      ? new Uint8Array(Buffer.from(body.key, "base64"))
      : new Uint8Array(0);
  if (key.length !== OPERATOR_KEY_BYTES)
    throw new OperatorKeyFileError(`${path}: the operator key must be ${OPERATOR_KEY_BYTES} bytes`);
  const provider = operatorKeyProvider(key);
  if (body.id !== provider.kek)
    throw new OperatorKeyFileError(
      `${path}: the id ${String(body.id)} does not match its key; the file was edited`,
    );
  return { ...provider, path };
}
