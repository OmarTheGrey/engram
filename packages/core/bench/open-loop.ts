// The open-loop generator (card GV2; ADR 0073, decision 14; moved here from
// card GV22, which reuses it). Arrivals are drawn before a run from a Poisson
// process at the stated rate (exponential gaps from a seeded generator), and
// each request is sent at its intended time whether or not earlier ones have
// answered. A request's latency is its response's last byte minus its
// intended send time, so time spent queued behind a slow call, at the client
// or at the server, is counted, which a closed loop (send, wait, send) hides
// (coordinated omission). The actual send time is kept beside it, so the
// client's own lag is visible and checked (packages/core/test/bench/
// guard-harness.test.ts plants a 200 ms stall in a stub server).
//
// The client runs on its own thread (a worker), so the server's synchronous
// plane calls on the main thread never delay a send. It waits on a timer
// until 17 ms before a send, then yields with setImmediate until the intended
// time, which keeps sends within a fraction of a millisecond of their time on
// a system whose timers can fire 15.6 ms late (Windows), while its sockets'
// answers are still read between yields. Every time it records is
// performance.timeOrigin plus performance.now(), the same clock on every
// thread of the process.
//
// Requests go through a transport (`Transport`): HTTP/1.1 keep-alive on
// loopback, with no limit on open connections, so the client never queues a
// request for a socket; the in-process and MCP transports are card GV23's.
// Every planned request comes back with its outcome: completed (200),
// errored (another status, or no answer) or abandoned (never sent, or refused
// after an overload stop). When the oldest unanswered request has waited
// past a stated age or too many are unanswered at once (a queue that grows
// without bound), the run is overloaded, and the overload policy says what
// follows: `stop` sends nothing more and sets a flag in shared memory the main
// thread reads before each plane call, so the queued requests are refused at
// once (a message would wait behind the very backlog it reports); `shed`
// keeps sending but never past a stated ceiling of unanswered requests,
// abandoning and counting what it sheds (cards GV22 and GV7).
//
// The client thread also samples the CPU each second for the quiet-machine
// protocol: the whole machine's busy time (os.cpus), the process's own
// (process.cpuUsage) and its descendants' (their processor time, read by one
// PowerShell process on Windows or from /proc on Linux), in cores.
import { execFileSync, spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { Agent, request } from "node:http";
import type { cpus } from "node:os";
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

/** How a request ended: answered 200, answered otherwise or failed, or never sent (or refused after the stop). */
export type Outcome = "completed" | "errored" | "abandoned";

/** What the client records of one request; times are absolute (timeOrigin plus now), in ms. */
export interface Sample {
  kind: "guard" | "write";
  intended: number;
  /** When it was sent; null when it was abandoned unsent. */
  sent: number | null;
  /** When its answer's last byte arrived (or it failed); null when it was never sent. */
  arrived: number | null;
  /** The HTTP status; 0 when no answer came. */
  status: number;
  outcome: Outcome;
  /** Why an errored request failed: its status and the first part of its answer, or the socket's error. */
  error: string | null;
  /** A guard's decision id, or a write's event id; null when the answer named none. */
  id: string | null;
  /** A guard's returned item count; a write's 1 when allowed, 0 otherwise. */
  returned: number;
  /**
   * Card GV22: a guard's policy_id (its read rule, or the deadline's or an
   * admission refusal's) or a write's event rule; null when the answer named
   * none. Optional, so a sample built before the card still reads.
   */
  rule?: string | null;
  /** Card GV22: whether a guard ran every stage in full; null for a write or no answer. */
  complete?: boolean | null;
}

/**
 * Where requests go: the transport seam. HTTP on loopback is built here;
 * card GV23 adds the in-process and MCP-over-stdio transports beside it, so a
 * request names its path and its JSON body, never a URL.
 */
export type Transport = { kind: "http"; url: string; prefix: string };

/**
 * What the client does when the queue grows past what it stated: `stop`
 * (stop sending, refuse what is queued at the server, as the latency table
 * needs) or `shed` (keep sending, but never more than `ceiling` unanswered:
 * an arrival past it is abandoned and counted as shed, as cards GV22 and GV7
 * need). Both declare the run overloaded when the oldest unanswered request
 * has waited `oldest_ms` or `outstanding` are unanswered at once.
 */
export type OverloadPolicy =
  | { policy: "stop"; oldest_ms: number; outstanding: number }
  | { policy: "shed"; oldest_ms: number; outstanding: number; ceiling: number };

/**
 * One second of CPU, in cores, from every process's own processor time:
 * others' (every process outside the harness's tree) and the harness's
 * tree's (this process, its client thread, its Postgres, its sampler); and,
 * for each watched pid, its own cores and the side it was counted on.
 */
export interface LoadSecond {
  t: number;
  others: number;
  harness: number;
  watched?: Record<number, { cores: number; side: "others" | "harness" }>;
}

export interface OpenResult {
  origin: number;
  samples: Sample[];
  overloaded: boolean;
  /** Arrivals planned, sent, and abandoned unsent (shed or after the stop). */
  planned: number;
  sent: number;
  shed: number;
  /** Requests that got no answer within the timeout, recorded abandoned. */
  timed_out: number;
}

type ToWorker =
  | {
      op: "sequential";
      transport: Transport;
      requests: Request[];
      maxMs: number;
      timeoutMs: number;
    }
  | {
      op: "open";
      transport: Transport;
      schedule: Planned[];
      overload: OverloadPolicy;
      leadMs: number;
      maxMs: number;
      timeoutMs: number;
    }
  | { op: "load-start"; watch: number[] }
  | { op: "load-read" }
  | { op: "load-stop" };

type FromWorker =
  | { op: "sequential-done"; samples: Sample[] }
  | { op: "open-done"; result: OpenResult }
  | { op: "load"; series: LoadSecond[] };

/** A request without a time: a sequential call's. */
export interface Request {
  kind: "guard" | "write";
  path: string;
  body: string;
}

/** The main thread's handle on the client thread. */
export class OpenLoopClient {
  private readonly worker: Worker;
  /** Set to 1 by the client thread the moment it stops a run as overloaded; read without waiting. */
  private readonly stop = new Int32Array(new SharedArrayBuffer(4));
  private pending: ((m: FromWorker) => void) | undefined;
  private failed: ((e: unknown) => void) | undefined;
  private error: unknown;

  /** `timeoutMs`: how long a request may go unanswered before it is abandoned, by default. */
  private readonly timeoutMs: number;

  constructor(timeoutMs = DEFAULT_TIMEOUT_MS) {
    this.timeoutMs = timeoutMs;
    this.worker = new Worker(new URL(import.meta.url), { workerData: { stop: this.stop.buffer } });
    this.worker.on("message", (m: FromWorker) => this.pending?.(m));
    // A client thread that dies fails the call waiting on it, never the process.
    this.worker.on("error", (e) => {
      this.error = e;
      this.failed?.(e);
    });
  }

  private ask<T>(message: ToWorker, take: (m: FromWorker) => T | undefined): Promise<T> {
    const done = new Promise<T>((resolve, reject) => {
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
    this.worker.postMessage(message);
    return done;
  }

  /** Sends each request after the previous one answered, until all are sent or `maxMs` has passed. */
  sequential(
    transport: Transport,
    requests: Request[],
    maxMs: number,
    timeoutMs = this.timeoutMs,
  ): Promise<Sample[]> {
    return this.ask({ op: "sequential", transport, requests, maxMs, timeoutMs }, (m) =>
      m.op === "sequential-done" ? m.samples : undefined,
    );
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

  /** Runs the schedule open-loop; every planned request comes back with its outcome. */
  open(
    transport: Transport,
    schedule: Planned[],
    overload: OverloadPolicy,
    maxMs: number,
    timeoutMs = this.timeoutMs,
  ): Promise<OpenResult> {
    Atomics.store(this.stop, 0, 0);
    return this.ask(
      { op: "open", transport, schedule, overload, leadMs: 100, maxMs, timeoutMs },
      (m) => (m.op === "open-done" ? m.result : undefined),
    );
  }

  /** Starts sampling CPU each second on the client thread, following this process's tree. */
  loadStart(watch: number[] = []): Promise<LoadSecond[]> {
    return this.ask({ op: "load-start", watch }, (m) => (m.op === "load" ? m.series : undefined));
  }

  /** The seconds sampled so far. */
  loadRead(): Promise<LoadSecond[]> {
    return this.ask({ op: "load-read" }, (m) => (m.op === "load" ? m.series : undefined));
  }

  /** Stops sampling; the seconds sampled. */
  loadStop(): Promise<LoadSecond[]> {
    return this.ask({ op: "load-stop" }, (m) => (m.op === "load" ? m.series : undefined));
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

/** How long a request may go unanswered before it is abandoned, unless the caller says otherwise. */
export const DEFAULT_TIMEOUT_MS = 30_000;

// The client thread.
const now = () => performance.timeOrigin + performance.now();

type Answer = Pick<
  Sample,
  "arrived" | "status" | "id" | "returned" | "error" | "rule" | "complete"
>;

/** Whether a request got no answer within the timeout. */
const timedOut = (a: Answer) => a.status === 0 && /^timed out after /.test(a.error ?? "");
type Send = (r: Request) => Promise<Answer>;

/** The transports this client has; card GV23 adds the others. */
function transportOf(t: Transport, agent: Agent, timeoutMs: number): Send {
  if (t.kind !== "http")
    throw new Error(`no ${String((t as { kind: unknown }).kind)} transport yet (card GV23)`);
  return ({ kind, path, body }) =>
    new Promise((resolve) => {
      const req = request(
        new URL(`${t.prefix}${path}`, t.url),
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
            const text = Buffer.concat(chunks).toString("utf8");
            if (status !== 200) {
              resolve({
                arrived,
                status,
                id: null,
                returned: 0,
                error: `${status} ${text.slice(0, 200)}`,
              });
              return;
            }
            const parsed = JSON.parse(text) as {
              decision_id?: string | null;
              policy_id?: string;
              complete?: boolean;
              items?: unknown[];
              event?: { id?: string; decision?: string; policy_id?: string };
            };
            resolve(
              kind === "guard"
                ? {
                    arrived,
                    status,
                    id: parsed.decision_id ?? null,
                    returned: parsed.items?.length ?? 0,
                    error: null,
                    rule: parsed.policy_id ?? null,
                    complete: typeof parsed.complete === "boolean" ? parsed.complete : null,
                  }
                : {
                    arrived,
                    status,
                    id: parsed.event?.id ?? null,
                    returned: parsed.event?.decision === "allow" ? 1 : 0,
                    error: null,
                    rule: parsed.event?.policy_id ?? null,
                    complete: null,
                  },
            );
          });
        },
      );
      // A request that never answers fails after the timeout, and is recorded abandoned.
      req.setTimeout(timeoutMs, () => req.destroy(new Error(`timed out after ${timeoutMs} ms`)));
      req.on("error", (e) =>
        resolve({ arrived: now(), status: 0, id: null, returned: 0, error: e.message }),
      );
      req.end(body);
    });
}

/** One process as a CPU source reads it: its parent, its name and its processor time so far, in ms. */
export interface ProcessTime {
  ppid: number;
  name: string;
  cpu_ms: number;
}

/** One reading of every process, with the reading's own time in ms. */
export interface ProcessReading {
  t: number;
  processes: Map<number, ProcessTime>;
}

/** The pids of `root` and every process descending from it in a reading. */
export function treeOf(processes: ReadonlyMap<number, ProcessTime>, root: number): Set<number> {
  const children = new Map<number, number[]>();
  for (const [pid, p] of processes)
    if (pid !== p.ppid) children.set(p.ppid, [...(children.get(p.ppid) ?? []), pid]);
  const tree = new Set<number>([root]);
  const stack = [root];
  while (stack.length > 0) {
    for (const c of children.get(stack.pop() as number) ?? [])
      if (!tree.has(c)) {
        tree.add(c);
        stack.push(c);
      }
  }
  return tree;
}

/**
 * One second of load from two readings: each process's processor time
 * between them, a process present only in the later one counted whole (it
 * began within the interval), one gone from the later one dropped (its last
 * fraction is lost, the second is not). The harness is `root` and its tree in
 * the later reading, so a Postgres it started since, and the sampler itself,
 * are the harness's; every other process is others' load, none set aside by
 * name. `watch` pids are reported one by one with the side they were counted
 * on (a test's burner).
 */
export function loadBetween(
  prev: ProcessReading,
  cur: ProcessReading,
  root: number,
  watch: readonly number[] = [],
): LoadSecond {
  const seconds = (cur.t - prev.t) / 1000;
  const cores = (ms: number) => (seconds > 0 ? ms / 1000 / seconds : 0);
  const tree = treeOf(cur.processes, root);
  let others = 0;
  let harness = 0;
  const watched: Record<number, { cores: number; side: "others" | "harness" }> = {};
  for (const [pid, p] of cur.processes) {
    const before = prev.processes.get(pid);
    // By pid alone. A pid not in the earlier reading began within the
    // interval, unless its time says otherwise (more than two cores for the
    // whole interval): then it was only missed, and it counts from now on.
    const intervalMs = cur.t - prev.t;
    const used =
      before !== undefined
        ? Math.max(0, p.cpu_ms - before.cpu_ms)
        : p.cpu_ms <= 2 * intervalMs
          ? p.cpu_ms
          : 0;
    const side = tree.has(pid) ? "harness" : "others";
    if (side === "harness") harness += used;
    else others += used;
    if (watch.includes(pid)) watched[pid] = { cores: cores(used), side };
  }
  return {
    t: cur.t,
    others: cores(others),
    harness: cores(harness),
    ...(watch.length > 0 ? { watched } : {}),
  };
}

/**
 * Windows' process list, read the way Task Manager reads it: one call of
 * NtQuerySystemInformation (SystemProcessInformation) returns every process
 * with its parent, its image name and its user and kernel time, protected
 * processes included, with no WMI host in between, so the sampler's own cost
 * stays in its PowerShell process, inside the harness's tree. The layout is
 * the 64-bit SYSTEM_PROCESS_INFORMATION's.
 */
const PROCESS_LIST_CS = `
using System; using System.Runtime.InteropServices; using System.Text;
public static class EngramProcessList {
  [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int c, IntPtr b, int l, out int r);
  public static string Read() {
    int len = 1 << 20; IntPtr buf;
    while (true) {
      buf = Marshal.AllocHGlobal(len); int need;
      int status = NtQuerySystemInformation(5, buf, len, out need);
      if (status == unchecked((int)0xC0000004)) { Marshal.FreeHGlobal(buf); len = Math.Max(len * 2, need + 65536); continue; }
      if (status != 0) { Marshal.FreeHGlobal(buf); return ""; }
      break;
    }
    var sb = new StringBuilder(); sb.Append(DateTime.UtcNow.Ticks).Append('|');
    long offset = 0;
    while (true) {
      IntPtr p = new IntPtr(buf.ToInt64() + offset);
      int next = Marshal.ReadInt32(p, 0);
      long user = Marshal.ReadInt64(p, 0x28), kernel = Marshal.ReadInt64(p, 0x30);
      int nameBytes = Marshal.ReadInt16(p, 0x38) & 0xFFFF; IntPtr namePtr = Marshal.ReadIntPtr(p, 0x40);
      long pid = Marshal.ReadIntPtr(p, 0x50).ToInt64(), ppid = Marshal.ReadIntPtr(p, 0x58).ToInt64();
      string name = namePtr == IntPtr.Zero ? "" : Marshal.PtrToStringUni(namePtr, nameBytes / 2);
      if (pid != 0) sb.Append(pid).Append(',').Append(ppid).Append(',').Append(user + kernel).Append(',').Append(name.Replace(",", "_").Replace(";", "_")).Append(';');
      if (next == 0) break; offset += next;
    }
    Marshal.FreeHGlobal(buf);
    return sb.ToString();
  }
}`;

/**
 * A source of process readings: Windows' process list (above), read by one
 * PowerShell process about once a second; /proc on Linux; `ps` elsewhere.
 * `onReading` gets each reading as it comes.
 */
function processSource(onReading: (r: ProcessReading) => void): { close(): void } {
  if (process.platform === "win32") {
    const script = `$ErrorActionPreference='Stop'; Add-Type -TypeDefinition @'\n${PROCESS_LIST_CS}\n'@; while ($true) { [Console]::Out.WriteLine([EngramProcessList]::Read()); [Console]::Out.Flush(); Start-Sleep -Milliseconds 1000 }`;
    // Passed encoded (UTF-16LE, base64), so the here-string reaches PowerShell whole.
    const encoded = Buffer.from(script, "utf16le").toString("base64");
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
      { stdio: ["ignore", "pipe", "ignore"], windowsHide: true },
    );
    let buffer = "";
    child.stdout.on("data", (c: Buffer) => {
      buffer += c.toString("utf8");
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const [ts, rows] = line.split("|");
        if (ts === undefined || rows === undefined || !/^\d+$/.test(ts.trim())) continue;
        const processes = new Map<number, ProcessTime>();
        for (const row of rows.split(";")) {
          const [pid, ppid, cpu, ...name] = row.split(",");
          if (pid === undefined || ppid === undefined || cpu === undefined) continue;
          // Processor time and the clock's ticks are in 100-nanosecond units.
          processes.set(Number(pid), {
            ppid: Number(ppid),
            name: name.join(","),
            cpu_ms: Number(cpu) / 1e4,
          });
        }
        onReading({ t: Number(ts.trim()) / 1e4, processes });
      }
    });
    return { close: () => child.kill() };
  }
  const read = (): ProcessReading => {
    const processes = new Map<number, ProcessTime>();
    if (process.platform === "linux") {
      for (const pid of readdirSync("/proc").filter((d) => /^\d+$/.test(d))) {
        try {
          const text = readFileSync(`/proc/${pid}/stat`, "utf8");
          const name = text.slice(text.indexOf("(") + 1, text.lastIndexOf(")"));
          const f = text.slice(text.lastIndexOf(")") + 2).split(" ");
          // Fields after the name: state, ppid, ... utime (12th), stime (13th), in clock ticks of 100 Hz.
          processes.set(Number(pid), {
            ppid: Number(f[1]),
            name,
            cpu_ms: ((Number(f[11]) + Number(f[12])) * 1000) / 100,
          });
        } catch {
          // exited
        }
      }
    } else {
      const out = execFileSync("ps", ["-A", "-o", "pid=,ppid=,time=,comm="], { encoding: "utf8" });
      for (const line of out.split("\n")) {
        const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
        if (m === null) continue;
        const parts = (m[3] as string).replace("-", ":").split(":").map(Number);
        const seconds = parts.reduce((acc, x) => acc * 60 + x, 0);
        processes.set(Number(m[1]), {
          ppid: Number(m[2]),
          name: (m[4] as string).trim(),
          cpu_ms: seconds * 1000,
        });
      }
    }
    return { t: now(), processes };
  };
  const timer = setInterval(() => onReading(read()), 1000);
  onReading(read());
  return { close: () => clearInterval(timer) };
}

/** The sampler: each second, others' CPU and the harness's tree's, in cores. */
function loadSampler(root: number, watch: readonly number[] = []) {
  const series: LoadSecond[] = [];
  let prev: ProcessReading | undefined;
  const source = processSource((cur) => {
    if (prev !== undefined && cur.t > prev.t)
      series.push({ ...loadBetween(prev, cur, root, watch), t: now() });
    prev = cur;
  });
  return { series, stop: () => source.close() };
}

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
  let load: ReturnType<typeof loadSampler> | undefined;

  port.on("message", async (m: ToWorker) => {
    if (m.op === "load-start") {
      load?.stop();
      load = loadSampler(process.pid, m.watch);
      port.postMessage({ op: "load", series: [] } satisfies FromWorker);
      return;
    }
    if (m.op === "load-read" || m.op === "load-stop") {
      const series = load === undefined ? [] : [...load.series];
      if (m.op === "load-stop") {
        load?.stop();
        load = undefined;
      }
      port.postMessage({ op: "load", series } satisfies FromWorker);
      return;
    }
    const send = transportOf(m.transport, agent, m.timeoutMs);
    if (m.op === "sequential") {
      const samples: Sample[] = [];
      const stop = now() + m.maxMs;
      for (const r of m.requests) {
        if (now() > stop) break;
        const sent = now();
        const answer = await send(r);
        samples.push({
          kind: r.kind,
          intended: sent,
          sent,
          ...answer,
          outcome: answer.status === 200 ? "completed" : timedOut(answer) ? "abandoned" : "errored",
        });
      }
      port.postMessage({ op: "sequential-done", samples } satisfies FromWorker);
      return;
    }
    const origin = now() + m.leadMs;
    const samples: Sample[] = [];
    const inFlight = new Map<number, number>();
    let next = 0;
    let sent = 0;
    let shed = 0;
    let timedOutCount = 0;
    // `stopped`: nothing more is sent (the schedule ran out, or an overload
    // stopped it). The run ends only when nothing is in flight, and the
    // overload check runs until then (third review, finding 1).
    let stopped = false;
    let refusingSince = Number.POSITIVE_INFINITY;
    let overloaded = false;
    let done = false;
    let timer: NodeJS.Timeout | undefined;
    const abandon = (k: number) => {
      const p = m.schedule[k] as Planned;
      samples.push({
        kind: p.kind,
        intended: origin + p.t,
        sent: null,
        arrived: null,
        status: 0,
        outcome: "abandoned",
        error: null,
        id: null,
        returned: 0,
      });
    };
    const finish = () => {
      if (done || !stopped || inFlight.size > 0) return;
      done = true;
      clearInterval(watch);
      if (timer) clearTimeout(timer);
      // What the stop left unsent is abandoned.
      while (next < m.schedule.length) abandon(next++);
      samples.sort((a, b) => a.intended - b.intended);
      port.postMessage({
        op: "open-done",
        result: {
          origin,
          samples,
          overloaded,
          planned: m.schedule.length,
          sent,
          shed,
          timed_out: timedOutCount,
        },
      } satisfies FromWorker);
    };
    const stop = () => {
      stopped = true;
      finish();
    };
    const check = () => {
      if (done || (overloaded && refusingSince !== Number.POSITIVE_INFINITY)) return;
      const oldest = inFlight.values().next();
      const late = now() - origin > m.maxMs;
      if (
        inFlight.size >= m.overload.outstanding ||
        (!oldest.done && now() - oldest.value > m.overload.oldest_ms) ||
        late
      ) {
        overloaded = true;
        if (m.overload.policy === "stop" || late) {
          refusingSince = now();
          Atomics.store(stopFlag, 0, 1);
          stop();
        }
      }
      finish();
    };
    const watch = setInterval(check, 20);
    const fire = (k: number) => {
      const p = m.schedule[k] as Planned;
      if (m.overload.policy === "shed" && inFlight.size >= m.overload.ceiling) {
        shed++;
        abandon(k);
        return;
      }
      const intended = origin + p.t;
      const at = now();
      sent++;
      inFlight.set(k, intended);
      void send(p).then((answer) => {
        inFlight.delete(k);
        // An error answered after an overload stop is the harness's own
        // refusal of a queued request: abandoned, not an error of the guard.
        // A request that timed out is abandoned too, and counted.
        if (timedOut(answer)) timedOutCount++;
        const outcome: Outcome =
          answer.status === 200
            ? "completed"
            : timedOut(answer) || (answer.arrived ?? 0) >= refusingSince
              ? "abandoned"
              : "errored";
        samples.push({ kind: p.kind, intended, sent: at, ...answer, outcome });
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
      if (next >= m.schedule.length) stop();
    };
    pump();
  });
}

if (!isMainThread) client();

/** A uniform pick from a list, from the stream. */
export const pick = <T>(next: () => number, xs: readonly T[]): T => xs[draw(next, xs.length)] as T;
