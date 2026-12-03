// File helpers the file-backed adapters share (files, card A3; Letta, card A2).
import type { Stats } from "node:fs";
import { chmod, link, lstat, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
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

/** A file moved aside by `moveAside`: `.<base>.<pid>.<n>.engram-del`, beside the file it was. */
export const TOMBSTONE = /^\.(.+)\.\d+\.\d+\.engram-del$/;

/**
 * A conditional delete's first step (card CDEL, ADR XXXX): renames the file
 * at `path` aside, in one atomic step, to a tombstone in the same folder, so
 * the bytes the caller then judges (`judgeTombstone`) are exactly the bytes
 * it removes. A writer that replaces the file by a rename, or creates it
 * again, after this step writes a new file at `path`, which no later step
 * touches. Returns the tombstone's path, or undefined when there was no file.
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
 * Puts a tombstone back at `path`, never over a file written there since it
 * was moved aside (that newer write stands, and the tombstone's older bytes
 * go), then removes the tombstone. A hard link makes the put-back one step;
 * where the file system has none, a rename while `path` is still free.
 */
export async function restoreTombstone(tomb: string, path: string): Promise<void> {
  try {
    await link(tomb, path);
  } catch (e) {
    const code = codeOf(e);
    if (code !== "EEXIST") {
      const taken = await lstat(path).then(
        () => true,
        (err) => (isMissing(err) ? false : Promise.reject(err)),
      );
      if (!taken) {
        await renameRetrying(tomb, path);
        return;
      }
    }
  }
  await rm(tomb, { force: true, maxRetries: 10, retryDelay: 10 });
}

/**
 * Tombstones in `dir` a process left when it stopped between moving a file
 * aside and judging it: each is put back where it was (`restoreTombstone`),
 * since it was never judged. A caller runs it while it holds the lock every
 * conditional delete in `dir` holds, so no live one is touched. `owns` picks
 * the caller's own tombstones by the name they were moved from.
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
    const base = TOMBSTONE.exec(name)?.[1];
    if (base !== undefined && owns(base)) await restoreTombstone(join(dir, name), join(dir, base));
  }
}
