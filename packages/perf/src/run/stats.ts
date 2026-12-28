// What a row of the speed table says of its samples (card GV59b): the median,
// the percentiles the samples can support, and the worst. A percentile no
// sample could lie beyond is not a percentile of anything: 20 samples are
// needed for the 95th, 100 for the 99th, three for a median. One that is
// withheld is absent, and the count beside it says why.
// research/scripts/speed_table.py computes the same by the same rule.
import { BUDGETS, type BudgetClass } from "../budgets.ts";

/** The fewest samples a percentile is shown from: one of them at or past it. */
export const SUPPORT = { p50: 3, p95: 20, p99: 100 } as const;
export type Percentile = keyof typeof SUPPORT;

/** The q-th percentile (0 to 1) of samples, linear between closest ranks (Hyndman and Fan type 7). */
export function percentile(samples: readonly number[], q: number): number {
  if (samples.length === 0) throw new Error("a percentile of no samples");
  const sorted = [...samples].sort((a, b) => a - b);
  const h = (sorted.length - 1) * q;
  const lo = Math.floor(h);
  const from = sorted[lo] as number;
  const to = sorted[Math.min(lo + 1, sorted.length - 1)] as number;
  return from + (h - lo) * (to - from);
}

export interface Summary {
  n: number;
  p50?: number;
  p95?: number;
  p99?: number;
  worst: number;
}

/** The figures `samples` support; undefined for none. */
export function summary(samples: readonly number[]): Summary | undefined {
  if (samples.length === 0) return undefined;
  const at = (name: Percentile, q: number) =>
    samples.length < SUPPORT[name] ? {} : { [name]: percentile(samples, q) };
  return {
    n: samples.length,
    ...at("p50", 0.5),
    ...at("p95", 0.95),
    ...at("p99", 0.99),
    worst: Math.max(...samples),
  };
}

export type Verdict = "over" | "within" | "undecided" | "no limit";

/**
 * A row against its class's limits. A percentile the samples support is
 * compared. One they do not can still be decided by what is certain: the 95th
 * and the 99th are at least the median, so a median past the limit is over
 * it. Anything else is undecided, however fast the few samples were.
 */
export function verdict(cls: BudgetClass, samples: readonly number[]): Verdict {
  const limits = Object.entries(BUDGETS[cls].limits as Record<string, number>);
  if (limits.length === 0) return "no limit";
  if (samples.length === 0) return "undecided";
  const middle = percentile(samples, 0.5);
  let out: Verdict = "within";
  for (const [key, limit] of limits) {
    const name = key.replace("_ms", "") as Percentile;
    if (samples.length >= SUPPORT[name]) {
      if (percentile(samples, Number(name.slice(1)) / 100) > limit) return "over";
    } else if (middle > limit) return "over";
    else out = "undecided";
  }
  return out;
}
