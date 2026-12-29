// What a file's stamp is made of, and when it is believed (card GV59d3, ADR
// 0077). A store of files is asked, before every read, whether anything in it
// changed; reading and parsing every file to answer cost seconds, so the
// files, Letta and MCP memory adapters answer by each file's stamp instead,
// when the caller that built them asked for stamps.
//
// Up to CONTENT_FILES files, and for the MCP memory server's one file, the
// stamp is a digest of the file's bytes: every file is opened and read before
// every read, and only what differs is parsed and judged. It misses nothing,
// on any file system. Beyond, reading every file takes longer than a read may
// wait, and the stamp is what the system says of the file; the rest of this
// comment is about that one.
//
// The stamp. The file's size, modification time, change time, file id, volume
// id, mode and link count, at the full precision the system gives (bigint).
// The change time carries it: the kernel sets it at every write, truncate,
// rename and change of times or mode, and no ordinary call sets it, so an edit
// that keeps the size and puts the modification time back still moves it. The
// file id tells a file renamed over another.
//
// Believed only when (every other file is read, whatever its stamp says):
// - the file has a change time, and one finer than COARSE: FAT and exFAT keep
//   none, and what times they keep go by steps of 10 ms to 2 s. Windows gives
//   no type of a volume to ask (statfs says 0 there), so the time itself says
//   it. A change time that falls on such a step by chance costs a read;
// - it is at least SETTLE_MS older than the moment before the bytes were read.
//   Clocks tick: two writes within one tick share a change time, so a file
//   changed just now could change again unseen;
// - it was the same before and after the bytes were read;
// - the folder lies on a file system this process knows to keep a change time
//   by this machine's own clock: on Linux by the type statfs gives, on Windows
//   any volume that is not a network one and whose times are fine (above). A network share stamps files by
//   another machine's clock. macOS gives file system types no fixed number, so
//   nothing is believed there.
//
// What a stamp cannot see is in ADR 0077, with what bounds it.
import { createHash } from "node:crypto";
import {
  type BigIntStats,
  constants,
  lstat as lstatCb,
  lstatSync,
  realpathSync,
  statfsSync,
} from "node:fs";
import { lstat, open } from "node:fs/promises";
import { hostname } from "node:os";
import { resolve } from "node:path";

/**
 * How an adapter over files answers `survey` (Adapter.survey):
 * - `list` (the default): it does not, so the plane lists the store whole, as
 *   before card GV59d3. Every benchmark, condition and library caller.
 * - `stamps`: each file with its stamp, by its bytes in a small store and by
 *   what the system says of it in a large one. The product's opener asks for it.
 * - `read`: each file with none, so every file is read, once, for both the
 *   adoption and the search. The operator's choice to believe no stamp.
 */
export type StoreCheck = "list" | "stamps" | "read";

/** How old a change must be before its stamp is believed; coarser than any tick a known file system has. */
export const SETTLE_MS = 2_000;

/**
 * The most files whose bytes are read before every read. Measured on
 * 2026-12-29 (ADR 0077): about 0.2 s for 1,000 small files, 0.4 s for 1,500
 * and 1.9 s for 10,000, on the machine of the speed baseline.
 */
export const CONTENT_FILES = 1_000;
/** And the most bytes: a store of few large files is told by stats too. */
export const CONTENT_BYTES = 32 * 1024 * 1024;
/** Files read at once. */
const AT_ONCE = 16;

/** `fn` over `list`, AT_ONCE at a time, its answers in the list's order. */
export async function atOnce<T, R>(
  list: readonly T[],
  fn: (one: T, i: number) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(list.length);
  let at = 0;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, list.length) }, async () => {
      while (at < list.length) {
        const i = at++;
        out[i] = await fn(list[i] as T, i);
      }
    }),
  );
  return out;
}

/** Test seams, never set in production. */
export interface StampSeams {
  /** The most files stamped by their bytes; default CONTENT_FILES. */
  contentFiles?: number;
  /** Milliseconds since the epoch, on the clock that stamps the files. Default Date.now. */
  now?: () => number;
  /** A path's stats; default lstatSync with bigint. */
  lstat?: (path: string) => BigIntStats;
  /** Whether the file system at a path is one whose change times are believed; default `keepsChangeTimes`. */
  trusted?: (path: string) => boolean;
}

/**
 * statfs types of Linux file systems whose change time the local kernel sets:
 * ext2 to ext4, XFS, Btrfs, F2FS, ZFS, bcachefs, tmpfs and overlayfs.
 */
const LINUX_LOCAL: ReadonlySet<number> = new Set([
  0xef53, 0x58465342, 0x9123683e, 0xf2f52010, 0x2fc12fc1, 0xca451a4e, 0x01021994, 0x794c7630,
]);

/** Whether the change times of files at `path` are believed (see the header); false when it cannot be told. */
export function keepsChangeTimes(path: string): boolean {
  try {
    if (process.platform === "linux") return LINUX_LOCAL.has(Number(statfsSync(path).type) >>> 0);
    // A mapped network drive resolves to its share's name.
    if (process.platform === "win32") return !/^[\\/]{2}/.test(realpathSync.native(resolve(path)));
    return false;
  } catch {
    return false;
  }
}

const text = (s: BigIntStats): string =>
  [s.size, s.mtimeNs, s.ctimeNs, s.ino, s.dev, s.mode, s.nlink]
    .map((n) => n.toString(36))
    .join(".");

const BIG = { bigint: true } as const;
const STATS_AT_ONCE = 64;

/** The finest step of a file system whose change times are not believed, in nanoseconds: 10 ms, exFAT's. */
const COARSE = 10_000_000n;

/** A regular file with one name and a fine change time: one whose stats can say it is unchanged. */
const ordinary = (s: BigIntStats): boolean =>
  s.isFile() && s.nlink === 1n && s.ctimeNs > 0n && s.ctimeNs % COARSE !== 0n;

/** Stamps files by the rules in the header. */
export class Stamper {
  readonly #now: () => number;
  readonly #lstat: (path: string) => BigIntStats;
  readonly #trusted: boolean;
  readonly #seamed: boolean;

  /** `place` is the folder the files lie in, asked once whether its file system is known. */
  constructor(place: string, seams: StampSeams = {}) {
    this.#now = seams.now ?? Date.now;
    this.#lstat = seams.lstat ?? ((path) => lstatSync(path, BIG));
    this.#seamed = seams.lstat !== undefined;
    this.#trusted = (seams.trusted ?? keepsChangeTimes)(place);
  }

  /** The clock now: taken before a file's bytes are read, for `good`. */
  now(): number {
    return this.#now();
  }

  /**
   * The stamp of the file at `path` now; null when it is in doubt whatever its
   * age (gone, not a file, more than one name, no change time, a file system
   * not known). A caller compares it with one `good` gave.
   */
  of(path: string): string | null {
    if (!this.#trusted) return null;
    const s = this.#stats(path);
    return s === undefined ? null : text(s);
  }

  /**
   * `of` for every path, in their order. Asked of the system many at once and
   * by its callbacks: over ten thousand files that took 0.09 s where one after
   * another took 0.15, and nothing else waits on this thread meanwhile.
   */
  async all(paths: readonly string[]): Promise<(string | null)[]> {
    const out: (string | null)[] = paths.map(() => null);
    if (!this.#trusted) return out;
    if (this.#seamed) return paths.map((p) => this.of(p));
    await new Promise<void>((done) => {
      let at = 0;
      let left = paths.length;
      if (left === 0) return done();
      const next = (): void => {
        const i = at++;
        if (i >= paths.length) return;
        lstatCb(paths[i] as string, BIG, (e, s) => {
          if (e === null && ordinary(s)) out[i] = text(s);
          if (--left === 0) done();
          else next();
        });
      };
      for (let i = 0; i < STATS_AT_ONCE; i++) next();
    });
    return out;
  }

  /** The stamp bytes read since `began` are good for: `before`, when the file is the same now and had settled; else null. */
  good(path: string, before: string | null, began: number): string | null {
    if (before === null || !this.#trusted) return null;
    const s = this.#stats(path);
    if (s === undefined || text(s) !== before) return null;
    return Number(s.ctimeNs / 1_000_000n) <= began - SETTLE_MS ? before : null;
  }

  #stats(path: string): BigIntStats | undefined {
    try {
      const s = this.#lstat(path);
      return ordinary(s) ? s : undefined;
    } catch {
      // Gone, or a file the system will not describe now (one being deleted
      // or locked, on Windows): in doubt, so it is read, and the read says what is wrong.
      return undefined;
    }
  }
}

/** The stamp of a file's bytes. */
export const contentStamp = (bytes: Uint8Array): string =>
  `sha256:${createHash("sha256").update(bytes).digest("hex")}`;

/**
 * The stamps of a small store's files by their bytes, in the order given; null
 * for one that is not a regular file with one name, or that cannot be read now
 * (the read then says why). Undefined for a store of more files, or more
 * bytes, than are read before every read: it is told by stats.
 */
export async function contentStamps(
  files: readonly { path: string; regular: boolean }[],
  seams: StampSeams = {},
): Promise<(string | null)[] | undefined> {
  if (files.length > (seams.contentFiles ?? CONTENT_FILES)) return undefined;
  let bytes = 0;
  const one = async (path: string): Promise<string | null> => {
    const handle = await open(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    try {
      const [opened, link] = await Promise.all([handle.stat(), lstat(path)]);
      if (!opened.isFile() || !link.isFile() || opened.nlink > 1 || link.nlink > 1) return null;
      if (opened.ino !== link.ino || opened.dev !== link.dev) return null;
      bytes += opened.size;
      if (bytes > CONTENT_BYTES) return null;
      return contentStamp(await handle.readFile());
    } finally {
      await handle.close();
    }
  };
  const out = await atOnce(files, async ({ path, regular }) =>
    regular && bytes <= CONTENT_BYTES ? one(path).catch(() => null) : null,
  );
  return bytes > CONTENT_BYTES ? undefined : out;
}

/** What a survey's basis says of the place: this machine and the canonical path, without case on Windows. */
export function placeOf(path: string): string {
  let real: string;
  try {
    real = realpathSync.native(resolve(path));
  } catch {
    real = resolve(path);
  }
  return `${hostname()}\u0000${process.platform === "win32" ? real.toLowerCase() : real}`;
}

/**
 * `ask(path)`, asked again only when another folder stands at `path` (its
 * volume or file id): a canonical path costs milliseconds to find, for every read.
 */
export function perFolder<T>(path: string, ask: (path: string) => T): () => T {
  let known: { id: string; value: T } | undefined;
  return () => {
    let id: string | undefined;
    try {
      const s = lstatSync(path, BIG);
      if (s.isDirectory()) id = `${s.dev}.${s.ino}`;
    } catch {
      // not there: asked each time
    }
    if (id === undefined) return ask(path);
    if (known?.id !== id) known = { id, value: ask(path) };
    return known.value;
  };
}

/**
 * `run`, joined: a caller that comes while it runs waits for the next run,
 * which begins after the call did and is shared by every caller waiting for
 * it. So ten readers at once stat a folder twice, not ten times, and each is
 * answered by a look taken after it asked.
 */
export function joined<T>(run: () => Promise<T>): () => Promise<T> {
  let running: Promise<T> | undefined;
  let next: Promise<T> | undefined;
  const begin = (): Promise<T> => {
    const mine = run().finally(() => {
      if (running === mine) running = undefined;
    });
    running = mine;
    return mine;
  };
  return () => {
    if (running === undefined) return begin();
    next ??= running.then(
      () => {
        next = undefined;
        return begin();
      },
      () => {
        next = undefined;
        return begin();
      },
    );
    return next;
  };
}
