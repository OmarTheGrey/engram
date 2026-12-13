// The open-loop generator (card GV2; ADR 0073, decision 14; moved here from
// card GV22, which reuses it). Arrivals are drawn before a run from a Poisson
// process at the stated rate (exponential gaps from a seeded generator), and
// each request is sent at its intended time whether or not earlier ones have
// answered. A request's latency is its response's last byte minus its
// intended send time, so time spent queued behind a slow call, at the client
// or at the server, is counted, which a closed loop (send, wait, send) hides
// (coordinated omission). The actual send time is kept beside it, so the
// client's own lag is visible and checked.
//
// The client runs on its own thread (a worker), so the server's synchronous
// plane calls on the main thread never delay a send. It waits on a timer
// until about 3 ms before a send, then yields with setImmediate until the
// intended time, which keeps sends within a fraction of a millisecond of
// their time on a system whose timers tick at 15.6 ms (Windows), while its
// sockets' answers are still read between yields. Every time it records is
// performance.timeOrigin plus performance.now(), the same clock on every
// thread of the process. Connections are HTTP/1.1 keep-alive, with no limit
// on how many are open, so the client never queues a request for a socket.
//
// The run is stopped as overloaded, its remaining arrivals not sent, when the
// oldest request still unanswered has waited past a stated age or too many
// are unanswered at once: a queue that grows without bound. It sets a flag in
// shared memory the main thread reads before each plane call, so the queued
// requests are refused at once instead of served in turn (a message to the
// main thread would wait behind the very backlog it reports).
import { Agent, request } from "node:http";
import { cpus } from "node:os";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

/** A 32-bit FNV-1a hash of a list of non-negative integers, the generator's seed. */
export function streamSeed(stream: readonly number[]): number {
  let h = 0x811c9dc5;
  for (const n of stream) {
    const text = `${n};`;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h >>> 0;
}

/** mulberry32: a small, stated generator of uniform numbers in [0, 1) from a 32-bit seed. */
export function generator(stream: readonly number[]): () => number {
  let a = streamSeed(stream);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A uniform integer in [0, n). */
export const draw = (next: () => number, n: number) => Math.min(n - 1, Math.floor(next() * n));

/** One request of a run: when it is due (ms after the run's origin), its path and its JSON body. */
export interface Planned {
  t: number;
  kind: "guard" | "write";
  path: string;
  body: string;
}

/**
 * The arrivals of one run: a Poisson process at `rate` arrivals a second,
 * each a write with probability `writeShare` and otherwise a guard, until
 * `guards` guards are planned. `make(kind, n, next)` builds the n-th request
 * of its kind from the same stream.
 */
export function poissonSchedule(
  stream: readonly number[],
  rate: number,
  writeShare: number,
  guards: number,
  make: (kind: "guard" | "write", n: number, next: () => number) => { path: string; body: string },
): Planned[] {
  if (!(rate > 0)) throw new Error(`the arrival rate must be positive, not ${rate}`);
  const next = generator(stream);
  const out: Planned[] = [];
  let t = 0;
  let g = 0;
  let w = 0;
  while (g < guards) {
    // An exponential gap: -ln(1 - u) / rate seconds, u uniform in [0, 1).
    t += (-Math.log(1 - next()) / rate) * 1000;
    const kind = next() < writeShare ? "write" : "guard";
    const { path, body } = make(kind, kind === "guard" ? g++ : w++, next);
    out.push({ t, kind, path, body });
  }
  return out;
}

/** The q-th percentile (0 to 100) of unsorted samples, linear between closest ranks (numpy's default). */
export function percentile(samples: readonly number[], q: number): number {
  if (samples.length === 0) throw new Error("percentile of no samples");
  const sorted = [...samples].sort((a, b) => a - b);
  const h = ((sorted.length - 1) * q) / 100;
  const lo = Math.floor(h);
  const hi = Math.min(lo + 1, sorted.length - 1);
  return (sorted[lo] as number) + (h - lo) * ((sorted[hi] as number) - (sorted[lo] as number));
}

/** The share of all CPU time between two snapshots that was busy, 0 to 1. */
export function cpuBusyShare(
  before: ReturnType<typeof cpus>,
  after: ReturnType<typeof cpus>,
): number {
  let busy = 0;
  let total = 0;
  after.forEach((c, i) => {
    const b = before[i];
    if (b === undefined) return;
    const d = (k: keyof typeof c.times) => c.times[k] - b.times[k];
    const used = d("user") + d("nice") + d("sys") + d("irq");
    busy += used;
    total += used + d("idle");
  });
  return total > 0 ? busy / total : 0;
}

/** What the client records of one request; times are absolute (timeOrigin plus now), in ms. */
export interface Sample {
  intended: number;
  sent: number;
  arrived: number;
  status: number;
  /** A guard's decision id, or a write's event id; null when the answer named none. */
  id: string | null;
  /** A guard's returned item count; a write's 1 when allowed, 0 otherwise. */
  returned: number;
}

export interface OpenResult {
  origin: number;
  samples: (Sample & { kind: "guard" | "write" })[];
  overloaded: boolean;
  /** Arrivals planned and sent before the run ended. */
  planned: number;
  sent: number;
  /** CPU busy share sampled each second during the run. */
  cpu: number[];
}

export interface Overload {
  /** The oldest unanswered request's age that stops the run. */
  oldest_ms: number;
  /** The unanswered requests that stop the run. */
  outstanding: number;
}

type ToWorker =
  | { op: "sequential"; url: string; requests: { path: string; body: string }[]; maxMs: number }
  | {
      op: "open";
      url: string;
      schedule: Planned[];
      overload: Overload;
      leadMs: number;
      maxMs: number;
    };

type FromWorker =
  | { op: "sequential-done"; samples: Sample[] }
  | { op: "open-done"; result: OpenResult };

/** The main thread's handle on the client thread. */
export class OpenLoopClient {
  private readonly worker: Worker;
  /** Set to 1 by the client thread the moment it stops a run as overloaded; read without waiting. */
  private readonly stop = new Int32Array(new SharedArrayBuffer(4));
  private pending: ((m: FromWorker) => void) | undefined;
  private failed: ((e: unknown) => void) | undefined;
  private error: unknown;

  constructor() {
    this.worker = new Worker(new URL(import.meta.url), { workerData: { stop: this.stop.buffer } });
    this.worker.on("message", (m: FromWorker) => this.pending?.(m));
    // A client thread that dies fails the call waiting on it, never the process.
    this.worker.on("error", (e) => {
      this.error = e;
      this.failed?.(e);
    });
  }

  private wait<T>(take: (m: FromWorker) => T | undefined): Promise<T> {
    return new Promise((resolve, reject) => {
      if (this.error !== undefined) {
        reject(this.error);
        return;
      }
      this.failed = reject;
      this.pending = (m) => {
        const value = take(m);
        if (value !== undefined) resolve(value);
      };
    });
  }

  /** Sends each request after the previous one answered, until all are sent or `maxMs` has passed. */
  sequential(
    url: string,
    requests: { path: string; body: string }[],
    maxMs: number,
  ): Promise<Sample[]> {
    const done = this.wait((m) => (m.op === "sequential-done" ? m.samples : undefined));
    this.worker.postMessage({ op: "sequential", url, requests, maxMs } satisfies ToWorker);
    return done;
  }

  /**
   * Whether the client has stopped the current run as overloaded: a flag in
   * shared memory, so the main thread sees it at once, between two requests,
   * even while its event loop has a backlog of them to serve (a message
   * would wait behind that backlog).
   */
  stopped(): boolean {
    return Atomics.load(this.stop, 0) === 1;
  }

  /** Runs the schedule open-loop. */
  open(url: string, schedule: Planned[], overload: Overload, maxMs: number): Promise<OpenResult> {
    Atomics.store(this.stop, 0, 0);
    const done = this.wait((m) => (m.op === "open-done" ? m.result : undefined));
    this.worker.postMessage({
      op: "open",
      url,
      schedule,
      overload,
      leadMs: 100,
      maxMs,
    } satisfies ToWorker);
    return done;
  }

  close(): Promise<number> {
    return this.worker.terminate();
  }
}

/**
 * How long before a send the client stops sleeping on a timer and yields
 * with setImmediate instead: just above the 15.6 ms a Windows timer can be
 * late by, so no send waits for a late timer.
 */
const SPIN_MS = 17;

// The client thread.
const now = () => performance.timeOrigin + performance.now();

function client() {
  const port = parentPort;
  if (port === null) return;
  const stopFlag = new Int32Array((workerData as { stop: SharedArrayBuffer }).stop);
  // An idle socket is closed by the client before the server's keep-alive
  // timeout (5 s in Node) closes it, so no request is sent on a socket the
  // server is closing.
  const agent = new Agent({
    keepAlive: true,
    maxSockets: Number.POSITIVE_INFINITY,
    timeout: 4000,
  });

  const send = (
    url: string,
    path: string,
    body: string,
    kind: "guard" | "write",
  ): Promise<Omit<Sample, "intended" | "sent">> =>
    new Promise((resolve) => {
      const target = new URL(`/api/v1${path}`, url);
      const req = request(
        target,
        {
          method: "POST",
          agent,
          headers: {
            "content-type": "application/json",
            "content-length": Buffer.byteLength(body),
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => {
            const arrived = now();
            const status = res.statusCode ?? 0;
            let id: string | null = null;
            let returned = 0;
            if (status === 200) {
              const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
                decision_id?: string;
                items?: unknown[];
                event?: { id?: string; decision?: string };
              };
              if (kind === "guard") {
                id = parsed.decision_id ?? null;
                returned = parsed.items?.length ?? 0;
              } else {
                id = parsed.event?.id ?? null;
                returned = parsed.event?.decision === "allow" ? 1 : 0;
              }
            }
            resolve({ arrived, status, id, returned });
          });
        },
      );
      req.on("error", () => resolve({ arrived: now(), status: 0, id: null, returned: 0 }));
      req.end(body);
    });

  port.on("message", async (m: ToWorker) => {
    if (m.op === "sequential") {
      const samples: Sample[] = [];
      const stop = now() + m.maxMs;
      for (const r of m.requests) {
        if (now() > stop) break;
        const sent = now();
        const answer = await send(m.url, r.path, r.body, "guard");
        samples.push({ intended: sent, sent, ...answer });
      }
      port.postMessage({ op: "sequential-done", samples } satisfies FromWorker);
      return;
    }
    const origin = now() + m.leadMs;
    const samples: OpenResult["samples"] = [];
    const inFlight = new Map<number, number>();
    let next = 0;
    let stopped = false;
    let overloaded = false;
    let done = false;
    let timer: NodeJS.Timeout | undefined;
    const cpu: number[] = [];
    let snapshot = cpus();
    const sampler = setInterval(() => {
      const after = cpus();
      cpu.push(cpuBusyShare(snapshot, after));
      snapshot = after;
    }, 1000);
    const finish = () => {
      if (done || !stopped || inFlight.size > 0) return;
      done = true;
      clearInterval(sampler);
      clearInterval(watch);
      if (timer) clearTimeout(timer);
      port.postMessage({
        op: "open-done",
        result: { origin, samples, overloaded, planned: m.schedule.length, sent: next, cpu },
      } satisfies FromWorker);
    };
    const stop = (asOverload: boolean) => {
      if (stopped) return;
      stopped = true;
      if (asOverload) {
        overloaded = true;
        Atomics.store(stopFlag, 0, 1);
      }
      finish();
    };
    const check = () => {
      if (stopped) return;
      const oldest = inFlight.values().next();
      if (
        inFlight.size >= m.overload.outstanding ||
        (!oldest.done && now() - oldest.value > m.overload.oldest_ms) ||
        now() - origin > m.maxMs
      )
        stop(true);
    };
    const watch = setInterval(check, 20);
    const fire = (k: number) => {
      const p = m.schedule[k] as Planned;
      const intended = origin + p.t;
      const sent = now();
      inFlight.set(k, intended);
      void send(m.url, p.path, p.body, p.kind).then((answer) => {
        inFlight.delete(k);
        samples.push({ kind: p.kind, intended, sent, ...answer });
        check();
        finish();
      });
    };
    const pump = () => {
      timer = undefined;
      while (!stopped && next < m.schedule.length) {
        const due = origin + (m.schedule[next] as Planned).t;
        const wait = due - now();
        if (wait <= 0) {
          fire(next++);
          check();
          continue;
        }
        if (wait > SPIN_MS + 3) timer = setTimeout(pump, wait - SPIN_MS);
        else setImmediate(pump);
        return;
      }
      if (next >= m.schedule.length) stop(false);
    };
    pump();
  });
}

if (!isMainThread) client();

/** A uniform pick from a list, from the stream. */
export const pick = <T>(next: () => number, xs: readonly T[]): T => xs[draw(next, xs.length)] as T;
