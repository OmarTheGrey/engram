// What a person waiting is told of work that opening a log makes once (card
// GV59d4, condition 3 of ADR 0079): a line before it starts, never after, on
// stderr, which no command's answer uses. Shared by every such work, so a new
// one adds its words here and says nothing in a way of its own. The line names
// no count, which would be of the whole log (as textIndexBuiltWords).
//
// Card GV59d6: the same for work that is asked for and is long (a log's check,
// rebuild, rollup or report, an export, an erasure): longWork says at once what
// is being done, and then how far it is, for a pass that says so
// (core's progress.ts). Only over a long log, so a short one's output is what
// it was. A command says it on stderr; an MCP tool as progress notifications
// when its client asked for them (packages/mcp).
import { type Db, lastSeq, onProgress } from "@engram/core";

/** Where a line for the person waiting goes; stderr unless the opener is given another place. */
export type Say = (line: string) => void;

export const toStderr: Say = (line) => {
  process.stderr.write(`${line}\n`);
};

/** Events above which going over them once is said before it starts: about a second's work. */
export const LONG_WORK_EVENTS = 20_000;

/** The line for `what`, a thing made once for this log. */
export const longWorkWords = (what: string): string =>
  `engram: making ${what} for this log, once; nothing is asked of you. It can take a minute or two on a log of a million events; if you stop it, it goes on from there next time.`;

/** Between two lines on how far a work is: a second at first, twice as long after each, ten at most. */
export const TELL_EVERY_MS = 1_000;
const TELL_MOST_MS = 10_000;

export interface LongWork {
  /** The command, as its other lines begin: `engram log verify`. */
  name: string;
  /** What it is doing, in a few words: `checking the hash chain`. */
  doing: string;
  /**
   * Whether how far it is may be said, which counts the whole log: only for
   * work whose answer is about the whole log, never for what one actor may see.
   */
  counts: boolean;
}

const grouped = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ",");

/**
 * Says that `work` over `db` has begun, when the log is long, and then how far
 * it is until the function returned is called.
 */
export function longWork(
  db: Db,
  say: Say,
  work: LongWork,
  clock: () => number = () => performance.now(),
): () => void {
  let events: number;
  try {
    events = lastSeq(db) + 1;
  } catch {
    // A log that cannot be asked is the work's own to refuse, in its words.
    return () => {};
  }
  if (events <= LONG_WORK_EVENTS) return () => {};
  say(
    `${work.name}: ${work.doing}${work.counts ? ` (${grouped(events)} events)` : ""}; this takes a while on a long log`,
  );
  if (!work.counts) return () => {};
  let every = TELL_EVERY_MS;
  let next = clock() + every;
  return onProgress(db, ({ what, done, of }) => {
    const now = clock();
    if (now < next) return;
    every = Math.min(2 * every, TELL_MOST_MS);
    next = now + every;
    say(`${work.name}: ${grouped(done)} of ${grouped(of)} ${what}`);
  });
}
