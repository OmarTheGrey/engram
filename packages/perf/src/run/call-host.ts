// The process an in-process entry is called in (card GV59b): one a cell, so
// that its first call is a fresh process's and nothing another entry warmed is
// in it. It makes the call ready, calls it once, says so, waits for the word,
// takes its samples, and answers with their times; ./probe.mjs, when it was
// loaded first, counts one more call and profiles a few. Each call's answer
// is held to its entry before its time is given.
import { createInterface } from "node:readline";
import { prepareCall } from "../calls.ts";
import type { Entry } from "../entry.ts";
import { type Got, wrong } from "../judge.ts";
import type { World } from "../world.ts";
import { enough, slow } from "./enough.ts";
import { gained, last } from "./log.ts";

export interface CallOrder {
  entry: Entry;
  world: World;
  /** The log its events are looked for in. */
  log: string;
  records: number;
  want: number;
  least: number;
  seconds: number;
  exact?: boolean;
  detail: boolean;
}
export interface CallResult {
  cold_ms: number;
  samples_ms: number[];
  cpu_ms: number;
  peak_bytes: number;
  counts?: unknown;
  profile?: unknown;
  /** Calls the profile holds. */
  profiled?: number;
  error?: string;
}

const denied = (answer: unknown): boolean => {
  const { decision, event, block, isError } = (answer ?? {}) as Record<string, unknown>;
  return (
    decision === "deny" ||
    (event as { decision?: unknown } | undefined)?.decision === "deny" ||
    block === true ||
    isError === true
  );
};

async function serve(order: CallOrder, go: () => Promise<void>): Promise<CallResult> {
  const { entry, world, log } = order;
  const ops = entry.answer.appends !== undefined;
  const prepared = await prepareCall(entry, world, order.records);
  /** One call, judged: throws when its answer is not the entry's. */
  let cpu = 0;
  const once = async (judge = true): Promise<number> => {
    await prepared.ready?.();
    const before = judge && ops ? last(log) : 0;
    let answer: unknown;
    let thrown = false;
    const used = process.cpuUsage();
    const from = performance.now();
    try {
      answer = await prepared.call();
    } catch (e) {
      answer = (e as Error).message;
      thrown = true;
    }
    const ms = performance.now() - from;
    // The call's own: looking at the log to judge it opens another handle.
    const { user, system } = process.cpuUsage(used);
    cpu = (user + system) / 1000;
    if (!judge) return ms;
    const data = prepared.after === undefined ? answer : prepared.after();
    const got: Got = {
      ...{ text: JSON.stringify(data) ?? "", data },
      ...(ops ? { appended: gained(log, before) } : {}),
    };
    if ((thrown || denied(answer)) !== entry.refused)
      throw new Error(
        `${entry.refused ? "it was not refused" : "it was refused"}: ${got.text.slice(0, 400)}`,
      );
    const why = wrong(entry, got);
    if (why !== undefined) throw new Error(`${why}: ${got.text.slice(0, 400)}`);
    return ms;
  };
  const probe = (globalThis as { engramPerf?: Record<string, () => unknown> }).engramPerf;
  try {
    if (order.detail && entry.fresh) {
      // It can be asked once: that call is counted and profiled together.
      probe?.reset?.();
      probe?.start?.();
      const ms = await once(false);
      const profile = probe?.stop?.();
      const counts = probe?.report?.();
      return {
        ...{ cold_ms: ms, samples_ms: [], cpu_ms: cpu, peak_bytes: 0 },
        counts,
        profile,
        profiled: 1,
      };
    }
    const cold = await once();
    // A slow first call is a sample too: one more would be another ten entries' time.
    const samples: number[] = slow([cold]) ? [cold] : [];
    const spent = samples.map(() => cpu);
    // One that uses something up was asked once, and that was its sample.
    if (!entry.fresh) {
      await go();
      for (const _ of enough(order, samples)) {
        samples.push(await once());
        spent.push(cpu);
      }
    }
    let counts: unknown;
    let profile: unknown;
    let profiled = 0;
    if (order.detail && probe !== undefined && !entry.fresh) {
      probe.reset?.();
      await once(false);
      counts = probe.report?.();
      probe.start?.();
      const until = performance.now() + 300;
      do {
        await once(false);
        profiled++;
      } while (performance.now() < until);
      profile = probe.stop?.();
    }
    return {
      ...{
        cold_ms: cold,
        samples_ms: samples,
        cpu_ms: spent.reduce((a, b) => a + b, 0) / Math.max(1, spent.length),
      },
      peak_bytes: process.resourceUsage().maxRSS * 1024,
      ...(counts === undefined ? {} : { counts }),
      ...(profile === undefined ? {} : { profile, profiled }),
    };
  } finally {
    await prepared.close();
  }
}

const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
const line = async () => (await lines.next()).value as string;
const say = (value: unknown) => process.stdout.write(`${JSON.stringify(value)}\n`);
const order = JSON.parse(await line()) as CallOrder;
try {
  say(
    await serve(order, async () => {
      say({ ready: true });
      await line();
    }),
  );
} catch (e) {
  say({ error: (e as Error).message });
}
// A store it opened may keep a timer: what it was asked is done.
process.exit(0);
