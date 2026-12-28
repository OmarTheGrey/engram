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
/** Samples after which a median far past its limit has decided the row, whatever more would say. */
const CERTAIN = 5;

/**
 * The more samples until enough, `taken` being those there are: `want` of
 * them, or the time is up and `least` are there. Fewer when they are slow, or
 * when half of five lie past one and a half times the limit, which no more
 * samples would bring under it; a cell that is `exact` gets them all.
 */
export function* enough(cell: Share, taken: readonly number[]): Generator<number> {
  const until = performance.now() + cell.seconds * 1000;
  const limits = BUDGETS[cell.entry.class].limits as Record<string, number>;
  const limit = limits.p95_ms ?? limits.p50_ms;
  for (let i = 0; i < cell.want && (i < cell.least || performance.now() < until); i++) {
    const middle = taken.length < 3 ? 0 : percentile(taken, 0.5);
    if (middle > SLOW_MS) return;
    if (!cell.exact && limit !== undefined && taken.length >= CERTAIN && middle > 1.5 * limit)
      return;
    yield i;
  }
}
/** Whether samples are so slow that three of them are all. */
export const slow = (samples: readonly number[]) =>
  samples.length > 0 && percentile(samples, 0.5) > SLOW_MS;
