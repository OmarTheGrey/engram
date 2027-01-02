// Running an action (card E8.15b, docs/design/tui.md 6.2, ADR 0027): an
// action is its plain command's argument vector, run through the CLI's own
// `run` with the TUI's Io, so it is the same registry handler, the same
// parse, the same `connect` and the same client call, and prints the same
// bytes, which the TUI captures instead of writing to the terminal. The
// transport is teed so a screen can read the typed answer of the call (the
// read's id for the first loop's explain) without a second call. Standard
// input and output are never handed to a command: nothing the TUI runs can
// read the terminal or write to it.
//
// Card GV59e2: on the real console a command runs on a thread of its own
// (./run-worker.ts), so a key is read and drawn while it works; where the
// thread is not there yet, or has died, it runs here as it always did.
import { Worker } from "node:worker_threads";
import type { Fetch } from "../connect.ts";
import { type Io, run } from "../run.ts";
import { parseLine, specOfWords } from "./asks.ts";

export interface Exchange {
  method: string;
  path: string;
  /** The request's JSON body; undefined when it had none (card E8.15c: the parity test reads it). */
  request?: unknown;
  status: number;
  /** The response's JSON body; undefined when it had none. */
  body: unknown;
}

export interface RunResult {
  argv: readonly string[];
  code: number;
  out: string;
  err: string;
  /**
   * What the same answer prints in the other mode (card E8.15c): the --json
   * output of a command run as text, for the JSON view; undefined when the
   * command has no --json or made no call.
   */
  other?: string;
  /** Every client call the command made, in order. */
  calls: Exchange[];
  /** The thread that ran it died first: this is no answer of the command's. */
  lost?: true;
}

/** A fetch that records every exchange it carries in `calls`, request and answer bodies parsed as JSON. */
export const teeCalls =
  (calls: Exchange[]) =>
  (fetch: Fetch): Fetch =>
  async (request) => {
    const method = request.method;
    const path = new URL(request.url).pathname;
    let sent: unknown;
    try {
      sent = JSON.parse(await request.clone().text());
    } catch {
      sent = undefined;
    }
    const response = await fetch(request);
    let body: unknown;
    try {
      body = await response.clone().json();
    } catch {
      body = undefined;
    }
    calls.push({ method, path, status: response.status, body, request: sent });
    return response;
  };

/** Runs a command: `runCommand` itself, or a thread that runs it. `say` is told how far a long one is. */
export type Runner = (
  argv: readonly string[],
  io: Io,
  say?: (line: string) => void,
) => Promise<RunResult>;

/** A command as it is sent to the thread: the parts of the Io that are data. */
export interface RunRequest {
  id: number;
  argv: readonly string[];
  io: Pick<Io, "cwd" | "home" | "env" | "nodeVersion" | "repo">;
}
/** What the thread says: that it is loaded, how far a command is, or its end. */
export type RunAnswer =
  | { ready: true }
  | { id: number; line: string }
  | { id: number; result: RunResult }
  | { id: number; failed: string };

/** The part of a Worker the runner uses, so a test can stand one in. */
export interface CommandThread {
  postMessage(message: RunRequest): void;
  on(event: "message", f: (a: RunAnswer) => void): unknown;
  on(event: "error", f: (e: Error) => void): unknown;
  on(event: "exit", f: (code: number) => void): unknown;
  ref(): void;
  unref(): void;
  terminate(): unknown;
}

const commandThread = (): CommandThread =>
  new Worker(new URL("./run-worker.ts", import.meta.url), {
    // Nothing of its own reaches the terminal the interface draws on.
    stdout: true,
    stderr: true,
    name: "engram tui commands",
  });

/**
 * A runner whose commands run on a thread of their own, so the interface's
 * thread reads keys and draws meanwhile. Until the thread says it is loaded a
 * command runs here, so the first one waits for nothing new. An idle thread
 * never keeps the process alive, and a command under way does, so that
 * quitting cuts no write short. A thread that dies answers what was asked of
 * it with a failure that says where to look for what was done, and later
 * commands run here.
 */
export function backgroundRunner(start: () => CommandThread = commandThread): {
  run: Runner;
  /** Starts the thread; the interface does once its first screen is drawn. */
  start(): void;
  /** Ends the thread: now when it is idle, else once the last command it runs has answered. */
  stop(): void;
  /** How many commands the thread is running. */
  running(): number;
} {
  let thread: CommandThread | undefined;
  let ready = false;
  let stopping = false;
  let ids = 0;
  const waiting = new Map<
    number,
    {
      argv: readonly string[];
      done: (r: RunResult) => void;
      say: ((line: string) => void) | undefined;
    }
  >();
  const end = (id: number, result: RunResult) => {
    const w = waiting.get(id);
    waiting.delete(id);
    if (waiting.size === 0) thread?.unref();
    w?.done(result);
    if (waiting.size === 0 && stopping) void thread?.terminate();
  };
  const failed = (argv: readonly string[], why: string): RunResult => ({
    argv: [...argv],
    code: 1,
    out: "",
    err: `engram ${argv[0]}: it stopped before it answered (${why}); ${afterLoss(argv)}\n`,
    calls: [],
    lost: true,
  });
  const lost = (why: string) => {
    ready = false;
    for (const [id, { argv }] of [...waiting]) end(id, failed(argv, why));
    thread = undefined;
  };
  return {
    start: () => {
      if (thread !== undefined) return;
      thread = start();
      thread.on("message", (a) => {
        if ("ready" in a) ready = true;
        else if ("line" in a) waiting.get(a.id)?.say?.(a.line);
        else if ("result" in a) end(a.id, a.result);
        else end(a.id, failed(waiting.get(a.id)?.argv ?? [], a.failed));
      });
      thread.on("error", (e) => lost(e.message));
      thread.on("exit", () => lost("its thread ended"));
      // Last: listening for a thread's messages makes it hold the process again.
      thread.unref();
    },
    stop: () => {
      stopping = true;
      ready = false;
      if (waiting.size === 0) void thread?.terminate();
    },
    running: () => waiting.size,
    run: (argv, io, say) => {
      const at = thread;
      if (!ready || at === undefined) return runCommand(argv, { ...io, ...(say ? { say } : {}) });
      return new Promise((done) => {
        const id = ++ids;
        waiting.set(id, { argv, done, say });
        at.ref();
        const { cwd, home, env, nodeVersion, repo } = io;
        at.postMessage({
          id,
          argv: [...argv],
          io: { cwd, home, env: { ...env }, nodeVersion, repo },
        });
      });
    },
  };
}

/** What is known of a command that never answered, from what the registry says it can change. */
function afterLoss(argv: readonly string[]): string {
  const spec = specOfWords(argv);
  let writes = "state";
  try {
    if (spec !== undefined) writes = spec.writes(parseLine(spec, argv).values, {});
  } catch {
    // A line that does not parse is spoken of as one that might have changed something.
  }
  if (writes === "none") return "it changes nothing, so it can be run again";
  if (writes === "file")
    return "the file it was to write may be there or not: look before it is run again";
  return "each change it was to make is in the log, or was not made at all: engram events shows which";
}

/** Runs `argv` as `engram <argv>` does, capturing its output, exit code and client calls. */
export async function runCommand(argv: readonly string[], io: Io): Promise<RunResult> {
  let out = "";
  let err = "";
  let other: string | undefined;
  const calls: Exchange[] = [];
  const { stdin: _stdin, stdout: _stdout, ...rest } = io;
  const code = await run([...argv], {
    ...rest,
    out: (s) => {
      out += s;
    },
    err: (s) => {
      err += s;
    },
    say: io.say ?? (() => {}),
    transport: (fetch) => teeCalls(calls)(io.transport ? io.transport(fetch) : fetch),
    otherView: (text) => {
      other = text;
    },
  });
  return { argv: [...argv], code, out, err, calls, ...(other === undefined ? {} : { other }) };
}
