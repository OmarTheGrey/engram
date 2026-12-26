// Card GV55: faults on the wire between openPostgres and its worker thread,
// injected from outside. A test process is started with this file as
// `node --import`, which Node also runs in every worker thread the process
// starts, so both sides are patched here and the transport itself
// (src/db/postgres.ts, postgres-worker.ts) holds no switch, no delay and no
// hook: nothing in production can turn a fault on. The two sides share one
// small array, handed to the workers as their environment data.
//
// A fault is armed by the test for the n-th request sent from now on:
//
// - `late-notify`: the interleaving card GV55 is about. The main thread waits
//   to reach Atomics.wait until the worker has raised the flag, and the worker
//   waits between raising it and Atomics.notify until the main thread has gone
//   on to its next request and sleeps on it. Both wait on the shared state,
//   not on a clock, so it happens on every run and not only on a loaded machine.
// - `lost-reply`: the flag is raised with no reply posted.
// - `old-reply`: the previous request's reply is posted in place of this one's.
// - `reply-twice`: this request's reply is posted twice, so the next request
//   finds an answer that is not its own.
// - `nag`: from this reply on, the worker wakes the sleeper every 2 ms with the
//   flag down: the wait must still end at its deadline.
import {
  getEnvironmentData,
  isMainThread,
  MessagePort,
  setEnvironmentData,
} from "node:worker_threads";

export const FAULTS = ["late-notify", "lost-reply", "old-reply", "reply-twice", "nag"] as const;
export type Fault = (typeof FAULTS)[number];

const KEY = "engram.test.transport-faults";
/** The shared array: the fault armed, the requests until it, the one in force now, how often one struck, the requests sent. */
const ARMED = 0;
const IN = 1;
const NOW = 2;
const STRUCK = 3;
const SENT = 4;

if (isMainThread) setEnvironmentData(KEY, new Int32Array(new SharedArrayBuffer(20)));
const shared = (): Int32Array => getEnvironmentData(KEY) as unknown as Int32Array;

/** Arms `fault` for the `nth` request from now (1: the next one). */
export function arm(fault: Fault, nth = 1): void {
  Atomics.store(shared(), IN, nth);
  Atomics.store(shared(), ARMED, FAULTS.indexOf(fault) + 1);
}

/** Disarms what has not struck. */
export function disarm(): void {
  Atomics.store(shared(), ARMED, 0);
  Atomics.store(shared(), NOW, 0);
}

/** How many faults struck so far: a test that armed one checks that it did. */
export const struck = (): number => Atomics.load(shared(), STRUCK);

/** How many requests were sent so far. */
export const sent = (): number => Atomics.load(shared(), SENT);

const patched = Atomics as { wait: typeof Atomics.wait; notify: typeof Atomics.notify };
const realWait = Atomics.wait.bind(Atomics) as (
  a: Int32Array,
  i: number,
  v: number,
  ms?: number,
) => "ok" | "not-equal" | "timed-out";
const realNotify = Atomics.notify.bind(Atomics) as (a: Int32Array, i: number) => number;
const post = MessagePort.prototype.postMessage as (
  this: MessagePort,
  m: unknown,
  transfer?: unknown,
) => void;

/** Spins until `done`, or fails the process: a fault that cannot be set up is no test. */
function until(done: () => boolean, what: string): void {
  const end = Date.now() + 10_000;
  while (!done()) if (Date.now() > end) throw new Error(`transport-faults: ${what} did not happen`);
}

const inForce = (fault: Fault) => Atomics.load(shared(), NOW) === FAULTS.indexOf(fault) + 1;
const strike = () => {
  Atomics.store(shared(), NOW, 0);
  Atomics.add(shared(), STRUCK, 1);
};

const has = (m: unknown, key: string) => typeof m === "object" && m !== null && key in m;

if (isMainThread) {
  // Whether the request sent last is the one the fault was armed for: the one
  // after it must sleep, or the worker's late notify finds nobody to wake.
  let armedOne = false;
  MessagePort.prototype.postMessage = function (this: MessagePort, m: unknown, transfer?: unknown) {
    if (has(m, "op")) {
      Atomics.add(shared(), SENT, 1);
      armedOne = false;
      const fault = Atomics.load(shared(), ARMED);
      if (fault !== 0 && Atomics.sub(shared(), IN, 1) === 1) {
        Atomics.store(shared(), ARMED, 0);
        Atomics.store(shared(), NOW, fault);
        armedOne = true;
      }
    }
    post.call(this, m, transfer);
  };
  patched.wait = ((a: Int32Array, i: number, v: number, ms?: number) => {
    // Preempted before the wait until the worker has raised the flag.
    if (armedOne && inForce("late-notify"))
      until(() => Atomics.load(a, i) !== v, "the worker's answer");
    return realWait(a, i, v, ms);
  }) as typeof Atomics.wait;
} else {
  let last: unknown;
  let nag: Int32Array | undefined;
  MessagePort.prototype.postMessage = function (this: MessagePort, m: unknown, transfer?: unknown) {
    if (!has(m, "ok")) {
      post.call(this, m, transfer);
      return;
    }
    const previous = last;
    last = m;
    if (inForce("lost-reply")) {
      strike();
      return;
    }
    if (inForce("old-reply")) {
      strike();
      post.call(this, previous);
      return;
    }
    post.call(this, m);
    if (inForce("reply-twice")) {
      strike();
      post.call(this, m);
    }
  };
  patched.notify = ((a: Int32Array, i: number) => {
    if (inForce("late-notify")) {
      strike();
      // Preempted between the store and the notify until the main thread has
      // taken this answer, sent its next request and gone to sleep on it.
      until(() => Atomics.load(a, i) === 0, "the next request");
      let woken = 0;
      until(() => {
        woken = realNotify(a, i);
        return woken > 0;
      }, "the wait on the next request");
      return woken;
    }
    if (inForce("nag") && nag === undefined) {
      strike();
      nag = a;
      setInterval(() => realNotify(a, i), 2).unref();
    }
    return realNotify(a, i);
  }) as typeof Atomics.notify;
}
