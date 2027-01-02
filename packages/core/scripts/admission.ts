// Whether a content-guard rule is admitted to the table (card E2.9, ADR 0039
// decision 6; the review fix pass, E2.9-1 and E2.9-9). JavaScript's engine
// backtracks where gitleaks' RE2 does not, so a rule linear upstream can be
// quadratic here, and a linear rule can still cost far more per character
// than the rest. A rule is timed on the adversarial inputs of
// src/policy/backtracking.ts and admitted when both hold:
//
// - Growth. On each input, its time at 4n over its time at n stays under
//   GROWTH_LIMIT: a linear rule grows about 4 times, a quadratic one 16. An
//   input whose time at 4n is under FLOOR_MS is not judged, since a rule that
//   fast at 4n is harmless at the scan limit even if it is quadratic (at
//   n = 16,384, 4n is SCAN_LIMIT). A ratio over the limit is measured again
//   from 4n to 16n, and the rule is refused only when that ratio is over the
//   limit too.
// - Cost. Its time summed over the inputs at 4n is at most COST_LIMIT times
//   that of reference(), gitleaks' usual keyword prefix, on the same inputs at
//   the same moment. A slow linear rule (a doubled lazy prefix) is refused.
//
// Both are ratios of two timings taken on one machine at one moment, so the
// verdict does not depend on how fast the machine is. Nor on what else it does
// (card GV54, item 10). A pass can only be slowed, never sped up, so a time by
// the clock is the fastest of three passes, and a rule under both limits by it
// is admitted. One over a limit is refused only when it is over it in processor
// time too, the time this thread ran and not the time it waited to: a busy
// machine makes a long pass wait more often than a short one, for as long as it
// is busy, so looking again by the clock refused eight linear rules in a row.
// The system counts processor time in steps of some sixteen milliseconds, so
// passes are run until they have taken twenty of those. This file reads the
// clock and so stays out of src/: core reads no clock.
import { adversarialInputs } from "../src/policy/backtracking.ts";

export const GROWTH_LIMIT = 6;
export const COST_LIMIT = 20;
export const FLOOR_MS = 1;
/** gitleaks' usual keyword prefix, with the rule's first keyword (or `key`): the cost a rule is compared with. */
export function reference(keywords: readonly string[]): RegExp {
  const word = (keywords[0] ?? "key").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`[\\w.-]{0,50}?(?:${word})(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|:)`, "gi");
}

/** What a pass costs, by two measures; a test gives its own. */
export interface Measure {
  /** How long one complete matchAll pass of `re` over `input` takes by the clock, in milliseconds. */
  clock(re: RegExp, input: string): number;
  /** The processor time this thread has taken so far, in milliseconds. */
  processor(): number;
}

const MACHINE: Measure = {
  clock(re, input) {
    const start = performance.now();
    pass(re, input);
    return performance.now() - start;
  },
  processor: () => process.threadCpuUsage().user / 1000,
};

function pass(re: RegExp, input: string): void {
  for (const _ of input.matchAll(re)) {
    // every match, as the scan takes them
  }
}

export type Admission = { admitted: true } | { admitted: false; why: string };

const tooCostly: Admission = {
  admitted: false,
  why: `it costs over ${COST_LIMIT} times gitleaks' usual keyword prefix on the same inputs`,
};
const tooSteep: Admission = {
  admitted: false,
  why: `it grows faster than linearly (over ${GROWTH_LIMIT} times from n to 4n, and again from 4n to 16n)`,
};

const PASSES = 3;
/** Passes measured in processor time run until they have taken this long, in milliseconds. */
const ENOUGH_MS = 320;

/** One pass over each of `inputs`, in processor time. */
function processorTime(re: RegExp, inputs: readonly string[], measure: Measure): number {
  const start = measure.processor();
  let passes = 0;
  let took = 0;
  while (took < ENOUGH_MS) {
    for (const input of inputs) measure.clock(re, input);
    passes++;
    took = measure.processor() - start;
  }
  return took / passes;
}

/** Whether the rule (its source, flags and keywords) is admitted, on inputs of n and 4n. */
export function admission(
  source: string,
  flags: string,
  keywords: readonly string[],
  n = 4096,
  measure: Measure = MACHINE,
): Admission {
  const re = new RegExp(source, flags.includes("g") ? flags : `${flags}g`);
  const ref = reference(keywords);
  const small = adversarialInputs(keywords, n);
  const large = adversarialInputs(keywords, 4 * n);
  const fastest = (rule: RegExp, input: string): number => {
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0; i < PASSES; i++) best = Math.min(best, measure.clock(rule, input));
    return best;
  };
  const inProcessorTime = (rule: RegExp, inputs: readonly string[]) =>
    processorTime(rule, inputs, measure);
  const costly = () => inProcessorTime(re, large) > COST_LIMIT * inProcessorTime(ref, large);
  let cost = 0;
  let refCost = 0;
  let cleared = false;
  for (const [i, input] of small.entries()) {
    measure.clock(re, input.slice(0, 256));
    const t1 = fastest(re, input);
    const t4 = fastest(re, large[i] as string);
    cost += t4;
    refCost += fastest(ref, large[i] as string);
    // A rule already three times over the cost limit is asked about at once, so
    // a slow rule's admission does not take as long as its every input would;
    // otherwise the limit is judged on the sums over every input, below.
    if (!cleared && cost >= FLOOR_MS * (i + 1) && cost > 3 * COST_LIMIT * refCost) {
      if (costly()) return tooCostly;
      cleared = true;
    }
    if (t4 < FLOOR_MS || t4 / Math.max(t1, 0.01) < GROWTH_LIMIT) continue;
    const four = inProcessorTime(re, [large[i] as string]);
    if (four / inProcessorTime(re, [input]) < GROWTH_LIMIT) continue;
    const sixteen = adversarialInputs(keywords, 16 * n)[i] as string;
    if (inProcessorTime(re, [sixteen]) / four >= GROWTH_LIMIT) return tooSteep;
  }
  if (!cleared && cost >= FLOOR_MS * small.length && cost > COST_LIMIT * refCost && costly())
    return tooCostly;
  return { admitted: true };
}
