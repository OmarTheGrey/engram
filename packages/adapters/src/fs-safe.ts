// File helpers the file-backed adapters share (files, card A3; Letta, card A2).
import type { Stats } from "node:fs";
import { constants } from "node:fs";
import {
  chmod,
  copyFile,
  link,
  lstat,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";

export const codeOf = (e: unknown) => (e as NodeJS.ErrnoException).code;
export const isMissing = (e: unknown) => codeOf(e) === "ENOENT";
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Unique within the process; the pid separates processes. */
let tempCounter = 0;

/**
 * Temp file with a unique name, then rename, retried briefly on the transient
 * locks Windows scanners take. With `mode`, the temp file is created with
 * those permission bits and set to them (the umask can only narrow them), so
 * the file it replaces keeps its mode (card A6, as the MCP memory server saves).
 */
export async function atomicWrite(
  path: string,
  dir: string,
  base: string,
  data: string | Buffer,
  mode?: number,
) {
  const tmp = join(dir, `.${base}.${process.pid}.${++tempCounter}.engram-tmp`);
  if (mode === undefined) await writeFile(tmp, data);
  else {
    try {
      await writeFile(tmp, data, { mode });
      await chmod(tmp, mode);
    } catch (e) {
      await rm(tmp, { force: true });
      throw e;
    }
  }
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(tmp, path);
      return;
    } catch (e) {
      const code = codeOf(e);
      if (attempt >= 5 || !(code === "EPERM" || code === "EACCES" || code === "EBUSY")) {
        await rm(tmp, { force: true });
        throw e;
      }
      await sleep(20 * (attempt + 1));
    }
  }
}

/** Retries a rename over the transient locks Windows scanners and editors take. */
async function renameRetrying(from: string, to: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (e) {
      const code = codeOf(e);
      if (attempt >= 5 || !(code === "EPERM" || code === "EACCES" || code === "EBUSY")) throw e;
      await sleep(20 * (attempt + 1));
    }
  }
}

/**
 * A file a conditional delete moved aside (`moveAside`): `.<base>.<pid>.<n>.engram-del`
 * while it is being judged, `.engram-gone` once judged the record to remove
 * (`markGone`), beside the file it was. Group 1 is the base, group 2 the state.
 */
export const TOMBSTONE = /^\.(.+)\.\d+\.\d+\.engram-(del|gone)$/;

/**
 * A conditional delete's first step (card CDEL, ADR 0059): renames the file
 * at `path` aside, in one atomic step, to a tombstone in the same folder, so
 * the bytes the caller then judges (`readTombstone`) are exactly the bytes
 * it removes. A writer that replaces the file by a rename, or creates it
 * again, after this step writes a new file at `path`, which no later step
 * removes. Returns the tombstone's path, or undefined when there was no file.
 */
export async function moveAside(
  path: string,
  dir: string,
  base: string,
): Promise<string | undefined> {
  const tomb = join(dir, `.${base}.${process.pid}.${++tempCounter}.engram-del`);
  try {
    await renameRetrying(path, tomb);
  } catch (e) {
    if (isMissing(e)) return undefined;
    throw e;
  }
  return tomb;
}

/**
 * The tombstone's bytes and stats when it is a regular file with one name,
 * else undefined (a symlink or a hard link swapped in before the rename is
 * never judged as the record).
 */
export async function readTombstone(
  tomb: string,
): Promise<{ bytes: Buffer; stats: Stats } | undefined> {
  const stats = await lstat(tomb);
  if (!stats.isFile() || stats.nlink > 1) return undefined;
  return { bytes: await readFile(tomb), stats };
}

/**
 * Marks a judged tombstone as the record to remove (review finding CDEL-5):
 * renamed to its `.engram-gone` name before it is removed, so a process that
 * stops between the judge and the removal leaves a file recovery deletes,
 * never one it puts back. Returns the new path.
 */
export async function markGone(tomb: string): Promise<string> {
  const gone = tomb.replace(/\.engram-del$/, ".engram-gone");
  await renameRetrying(tomb, gone);
  return gone;
}

/** Removes a file, leaving it for a later recovery if the file system will not let go of it now. */
async function removeOrLeave(path: string): Promise<void> {
  await rm(path, { force: true, maxRetries: 10, retryDelay: 10 }).catch(() => undefined);
}

/** How `restoreTombstone` puts a file back; a test replaces it to stand for a file system with no hard links. */
export interface RestoreSeams {
  link?: (from: string, to: string) => Promise<void>;
}

/**
 * Puts a tombstone back at `path`, never over a file written there since it
 * was moved aside (that newer write stands, and the tombstone's older bytes
 * go), then removes the tombstone. A hard link makes the put-back one step;
 * where the file system has none (FAT, exFAT, some network shares), an
 * exclusive copy, which fails rather than replace a file at `path` (a rename
 * would replace it on Windows; review finding CDEL-7), but which a reader may
 * see half written. If the tombstone cannot be removed after the put-back
 * (a scanner holding it), it is left: the record then has two names, which a
 * read refuses, until the next locked call's recovery removes the tombstone
 * (review finding CDEL-6).
 */
export async function restoreTombstone(
  tomb: string,
  path: string,
  seams: RestoreSeams = {},
): Promise<void> {
  try {
    await (seams.link ?? link)(tomb, path);
  } catch (e) {
    if (codeOf(e) !== "EEXIST") {
      try {
        await copyFile(tomb, path, constants.COPYFILE_EXCL);
      } catch (copied) {
        if (codeOf(copied) !== "EEXIST") throw copied;
      }
    }
  }
  await removeOrLeave(tomb);
}

/**
 * What conditional deletes in `dir` left when their process stopped (card
 * CDEL): a tombstone still being judged is put back where it was
 * (`restoreTombstone`), since nothing judged it; one marked gone is removed,
 * since it was judged the record to remove. Run on every locked call (review
 * finding CDEL-6), under the lock every conditional delete in `dir` holds, so
 * no live one is touched. `owns` picks the caller's own by the name they were
 * moved from.
 */
export async function recoverTombstones(
  dir: string,
  owns: (base: string) => boolean,
): Promise<void> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (e) {
    if (isMissing(e)) return;
    throw e;
  }
  for (const name of names) {
    const m = TOMBSTONE.exec(name);
    if (!m || !owns(m[1] as string)) continue;
    if (m[2] === "gone") await removeOrLeave(join(dir, name));
    else await restoreTombstone(join(dir, name), join(dir, m[1] as string));
  }
}

/** Whether anything is at `path` (lstat: a symlink counts, never followed). */
export async function present(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (e) {
    if (isMissing(e)) return false;
    throw e;
  }
}
