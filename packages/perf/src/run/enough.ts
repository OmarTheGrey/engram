// How many samples an entry is given (card GV59b): what its class wants, and
// fewer where more would say nothing, so that the hour of a baseline goes to
// what is not decided yet. Shared with the process ./call-host.ts is.
import { BUDGETS, type BudgetClass } from "../budgets.ts";
import { percentile } from "./stats.ts";

/** What a cell is given: `want` samples, or what `seconds` allow, `least` at any rate. */
export interface Share {
  want: number;
  least: number;
  seconds: number;
  /** Whether it is given every sample it wants, however sure its verdict is by then. */
  exact?: boolean;
  entry: { class: BudgetClass };
}

/** A sample this slow is taken three times and no more: a minute of one entry is another ten entries. */
const SLOW_MS = 5000;
/** One this slow, and ten times past its limit, is taken once: a second would decide nothing. */
const ONCE_MS = 8000;
/** Samples after which a median far past its limit has decided the row, whatever more would say. */
const CERTAIN = 3;

/** Whether samples are so slow that three of them are all. */
export const slow = (samples: readonly number[]) =>
  samples.length > 0 && percentile(samples, 0.5) > SLOW_MS;

/**
 * Whether the samples there are will do, short of what the cell wants: when
 * they are slow, or when the middle one of three is one and a half times past
 * the limit, which more samples would hardly bring under it. A cell that is `exact` stops for
 * slowness alone, at three.
 */
export function decided(cell: Pick<Share, "entry" | "exact">, taken: readonly number[]): boolean {
  if (taken.length === 0) return false;
  const limits = BUDGETS[cell.entry.class].limits as Record<string, number>;
  const limit = limits.p95_ms ?? limits.p50_ms;
  const middle = percentile(taken, 0.5);
  if (taken.length >= 3 && middle > SLOW_MS) return true;
  if (cell.exact || limit === undefined) return false;
  if (middle > ONCE_MS && middle > 10 * limit) return true;
  return taken.length >= CERTAIN && middle > 1.5 * limit;
}

/** The more samples until enough, `taken` being those there are: `want` of them, or the time is up and `least` are there, or they are decided. */
export function* enough(cell: Share, taken: readonly number[]): Generator<number> {
  const until = performance.now() + cell.seconds * 1000;
  // A slow first call may be there already: it is one of them.
  const had = taken.length > 0 ? 1 : 0;
  for (let i = had; i < cell.want && (i < cell.least || performance.now() < until); i++) {
    if (decided(cell, taken)) return;
    yield i;
  }
}
