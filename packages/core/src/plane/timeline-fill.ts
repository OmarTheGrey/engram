// Who fills the timeline's tables of a log that was written before them, and
// when (card GV59d4, ADR 0080). Nobody waits for it: the migration makes the
// tables empty, every answer is made from the events until they are filled
// (plane/timeline.ts), and they are filled a batch at a time, each its own
// transaction, by whoever has the log open. A command gives it a moment and
// goes on with its own work; a process that keeps the log open fills it behind
// its answers. Each goes on from where any other stopped.
import type { Db } from "../db/db.ts";
import { GAP } from "./timeline.ts";
import { fillTimeline, timelineGap } from "./timeline-table.ts";

/** What one command gives the fill of a long log, in milliseconds. */
const COMMAND_MS = 200;
/** A batch of them: how long it holds the log's lock and the process, in milliseconds, so that a guard that meets one waits no longer than about 20; and it asks for no sync of its own. */
const BEHIND = { hold: 15, alone: true };
/** How many times as long it then leaves both alone; and how long where no timer says how long it took. */
const REST = 4;
const UNTIMED_REST_MS = REST * BEHIND.hold;
/** The timer the boundary injects (PlaneDeps.timer); without one a fill goes by numbers of events and batches. */
type Timer = (() => number) | undefined;
/** How long it waits after a batch that failed, twice as long after each in a row, and at the most. */
const AGAIN_MS = 30_000;
const AGAIN_MOST_MS = 3_600_000;
/** How often a process that keeps the log looks whether the tables fell behind again. */
const LOOK_MS = 60_000;
/** Events of no scope not gone over that are worth a pass: fewer, an asking adds up itself. */
const WORTH = 5000;

/** Whether the tables want filling. */
const wants = (db: Db): boolean => {
  const gap = timelineGap(db);
  return !gap.unsure && (!gap.ready || gap.own > WORTH);
};

/**
 * What an open gives the fill: a short log is filled once, anything else for a moment.
 * One statement on a log whose tables are filled. Throws what a handle that may
 * not write throws; the caller goes on, since every answer is right without it.
 */
export function fillOnOpen(db: Db, timer?: Timer): void {
  if (!wants(db)) return;
  const gap = timelineGap(db);
  const short = !gap.ready && Math.max(gap.scoped, gap.own) <= GAP;
  fillTimeline(db, { ...BEHIND, timer, ...(short ? {} : { within: COMMAND_MS }) });
}

/** One step of the fill behind the answers: whether there is more to do, and it did some. */
export function fillStep(db: Db, timer?: Timer): boolean {
  if (!wants(db)) return false;
  const was = JSON.stringify(timelineGap(db));
  fillTimeline(db, { ...BEHIND, timer, within: 0 });
  return wants(db) && JSON.stringify(timelineGap(db)) !== was;
}

export interface TimelineFill {
  stop(): void;
}

/**
 * Fills them behind the answers of a process that keeps the log open, and looks
 * now and then whether they fell behind again. Its timers keep no process
 * running. A batch that fails (a full disk, a lost lease, a lock held too long)
 * is tried again ever more rarely and never given up: answers stay right
 * without it, and slow until whatever stopped it is over.
 */
export function startTimelineFill(db: () => Db, timer?: Timer): TimelineFill {
  let next: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let failures = 0;
  const step = () => {
    const from = timer?.() ?? 0;
    let wait = LOOK_MS;
    try {
      if (fillStep(db(), timer))
        wait = timer === undefined ? UNTIMED_REST_MS : REST * (timer() - from);
      failures = 0;
    } catch {
      wait = Math.min(AGAIN_MOST_MS, AGAIN_MS * 2 ** failures++);
    }
    if (stopped) return;
    next = setTimeout(step, wait);
    next.unref?.();
  };
  next = setTimeout(step, 0);
  next.unref?.();
  return {
    stop: () => {
      stopped = true;
      clearTimeout(next);
    },
  };
}
