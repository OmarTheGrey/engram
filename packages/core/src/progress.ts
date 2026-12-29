// How far a long pass over a log is (card GV59d6). A pass that reads the log a
// page at a time says so after each page to whoever listens on the handle it
// reads; with no listener it says nothing and reads nothing more. The surface
// that listens puts it in words and decides how often (packages/server
// long-work.ts). It counts what the pass itself goes over, the whole log's
// entries or events, so only a surface whose answer is about the whole log may
// show it.
import type { Db } from "./db/db.ts";

export interface Progress {
  /** What is counted, as the end of "<done> of <of> ...". */
  what: string;
  done: number;
  of: number;
}

const listeners = new WeakMap<Db, (p: Progress) => void>();

/** Has `fn` hear every pass over `db` until the function returned is called; one listener a handle, the last. */
export function onProgress(db: Db, fn: (p: Progress) => void): () => void {
  const before = listeners.get(db);
  listeners.set(db, fn);
  return () => {
    if (listeners.get(db) !== fn) return;
    if (before === undefined) listeners.delete(db);
    else listeners.set(db, before);
  };
}

/** What a pass over `db` says after each page; `of` is asked for once, and only when someone listens. */
export function passOver(db: Db, what: string, of: () => number): (done: number) => void {
  let total: number | undefined;
  return (done) => {
    const tell = listeners.get(db);
    if (tell === undefined) return;
    total ??= of();
    tell({ what, done, of: Math.max(total, done) });
  };
}
