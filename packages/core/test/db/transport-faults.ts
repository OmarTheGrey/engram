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
// - `lost-row`: the first row the server sends next never reaches the driver.
// - `throws`: the worker throws, outside the request, while its statement runs;
//   the main thread does not end the worker, so the statement completes too.
import { Socket } from "node:net";
import {
  getEnvironmentData,
  isMainThread,
  MessagePort,
  setEnvironmentData,
  Worker,
} from "node:worker_threads";

export const FAULTS = [
  "late-notify",
  "lost-reply",
  "old-reply",
  "reply-twice",
  "nag",
  "lost-row",
  "throws",
] as const;
export type Fault = (typeof FAULTS)[number];

const KEY = "engram.test.transport-faults";
/** The shared array: the fault armed, the requests until it, the one in force now, how often one struck, the requests sent, the answers posted. */
const ARMED = 0;
const IN = 1;
const NOW = 2;
const STRUCK = 3;
const SENT = 4;
const ANSWERED = 5;

if (isMainThread) setEnvironmentData(KEY, new Int32Array(new SharedArrayBuffer(24)));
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

/** How many answers the workers posted so far. */
export const answersPosted = (): number => Atomics.load(shared(), ANSWERED);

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

/** What the server sent, less its first DataRow message; undefined when it holds none whole. */
function withoutRow(data: Buffer): Buffer | undefined {
  for (let at = 0; at + 5 <= data.length; ) {
    const end = at + 1 + data.readUInt32BE(at + 1);
    if (data[at] === 0x44 && end <= data.length)
      return Buffer.concat([data.subarray(0, at), data.subarray(end)]);
    at = end;
  }
  return undefined;
}

const has = (m: unknown, key: string) => typeof m === "object" && m !== null && key in m;

if (isMainThread) {
  // Whether the request sent last is the one the fault was armed for: the one
  // after it must sleep, or the worker's late notify finds nobody to wake.
  let armedOne = false;
  let threw = false;
  MessagePort.prototype.postMessage = function (this: MessagePort, m: unknown, transfer?: unknown) {
    if (has(m, "op")) {
      Atomics.add(shared(), SENT, 1);
      armedOne = false;
      const fault = Atomics.load(shared(), ARMED);
      if (fault !== 0 && Atomics.sub(shared(), IN, 1) === 1) {
        Atomics.store(shared(), ARMED, 0);
        Atomics.store(shared(), NOW, fault);
        armedOne = true;
        if (fault === FAULTS.indexOf("throws") + 1) threw = true;
      }
    }
    post.call(this, m, transfer);
  };
  const terminate = Worker.prototype.terminate;
  Worker.prototype.terminate = function (this: Worker) {
    // Left running until the process ends, to see what it still answers.
    return threw ? Promise.resolve(0) : terminate.call(this);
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
    Atomics.add(shared(), ANSWERED, 1);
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
  const on = MessagePort.prototype.on as (
    this: MessagePort,
    event: string,
    fn: (m: unknown) => void,
  ) => MessagePort;
  MessagePort.prototype.on = function (this: MessagePort, event: string, fn: (m: unknown) => void) {
    if (event !== "message") return on.call(this, event, fn);
    return on.call(this, event, (m) => {
      if (inForce("throws")) {
        strike();
        setTimeout(() => {
          throw new Error("thrown by the test");
        }, 30);
      }
      fn(m);
    });
  } as typeof MessagePort.prototype.on;
  const emit = Socket.prototype.emit as (this: Socket, event: string, ...a: unknown[]) => boolean;
  Socket.prototype.emit = function (this: Socket, event: string, ...a: unknown[]) {
    const [data] = a;
    if (event === "data" && inForce("lost-row") && Buffer.isBuffer(data)) {
      const left = withoutRow(data);
      if (left !== undefined) {
        strike();
        return emit.call(this, event, left);
      }
    }
    return emit.call(this, event, ...a);
  } as typeof Socket.prototype.emit;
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
