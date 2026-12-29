// The processes the harness starts (card GV59b): each `engram` as a person's
// shell or an agent's harness starts one, node on the CLI's own launcher,
// in the world's own environment and in no part of the environment of whoever
// runs the harness; and, for the runs that count or profile and for a server
// that must be told to stop, with ./probe.mjs loaded first.
import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server as NetServer, type Socket } from "node:net";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { World } from "../world.ts";
import { REPO } from "../world.ts";
import type { Profiled } from "./profile.ts";
import type { Counts } from "./samples.ts";

/** What `engram` is: the launcher (ADR 0075), which starts the built form when it is current and else the source. */
export const MAIN = join(REPO, "packages/cli/bin/engram.mjs");
const PROBE = pathToFileURL(join(import.meta.dirname, "probe.mjs")).href;

/** What the system needs to run a program at all; nothing that names a log, a server, a key or a person. */
const KEPT = [
  ...["PATH", "Path", "PATHEXT", "SystemRoot", "SYSTEMROOT", "SystemDrive", "windir", "ComSpec"],
  ...["TEMP", "TMP", "TMPDIR", "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE", "LANG"],
];

/** The environment of the world's own person: every home is a folder of the world. */
export function environment(world: World, more: Readonly<Record<string, string>> = {}) {
  const home = String(world.values.home);
  const kept = Object.fromEntries(
    KEPT.flatMap((k) => (process.env[k] === undefined ? [] : [[k, process.env[k] as string]])),
  );
  return {
    ...kept,
    ...{ HOME: home, USERPROFILE: home, CODEX_HOME: join(home, ".codex") },
    ...{ APPDATA: join(home, "AppData", "Roaming"), LOCALAPPDATA: join(home, "AppData", "Local") },
    ...world.env,
    ...more,
  };
}

/** How ./probe.mjs is loaded into a process. */
export interface Probed {
  pipe?: string;
  dir?: string;
  count?: boolean;
  profile?: boolean;
  /** From the start of the process to its end; else between marks. */
  whole?: boolean;
}
export const probed = (p: Probed): Record<string, string> => ({
  NODE_OPTIONS: `--import ${PROBE}`,
  ENGRAM_PERF_PROBE: JSON.stringify(p),
});

/** Starts `engram <argv>`. */
export const launch = (
  world: World,
  argv: readonly string[],
  env: Readonly<Record<string, string>> = {},
  main = MAIN,
): ChildProcess =>
  spawn(process.execPath, [main, ...argv], {
    cwd: world.dir,
    env: environment(world, env),
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });

/** The harness's end of the probe's pipe: what it is asked goes to the process that said hello as `pid`. */
export interface Control {
  path: string;
  ask(pid: number, op: "stop" | "reset" | "report" | "profile" | "profiled"): Promise<unknown>;
  close(): void;
}

export async function openControl(): Promise<Control> {
  const path =
    process.platform === "win32"
      ? `\\\\.\\pipe\\engram-perf-${process.pid}`
      : join(process.env.TMPDIR ?? "/tmp", `engram-perf-${process.pid}.sock`);
  const sockets = new Map<number, Socket>();
  const arrived = new Map<number, () => void>();
  const waiting = new Map<number, (value: unknown) => void>();
  let n = 0;
  const server: NetServer = createServer((socket) => {
    let held = "";
    socket.on("error", () => undefined);
    socket.setEncoding("utf8").on("data", (d: string) => {
      held += d;
      const lines = held.split("\n");
      held = lines.pop() ?? "";
      for (const line of lines) {
        const m = JSON.parse(line) as { hello?: number; n?: number; value?: unknown };
        if (m.hello !== undefined) {
          sockets.set(m.hello, socket);
          arrived.get(m.hello)?.();
        } else if (m.n !== undefined) {
          waiting.get(m.n)?.(m.value);
          waiting.delete(m.n);
        }
      }
    });
  });
  await new Promise<void>((done) => server.listen(path, done));
  return {
    path,
    async ask(pid, op) {
      if (!sockets.has(pid))
        await Promise.race([
          new Promise<void>((done) => arrived.set(pid, done)),
          new Promise((_d, fail) =>
            setTimeout(() => fail(new Error(`process ${pid} loaded no probe`)), 10_000).unref(),
          ),
        ]);
      const id = ++n;
      const answer = new Promise<unknown>((done) => waiting.set(id, done));
      sockets.get(pid)?.write(`${JSON.stringify({ op, n: id })}\n`);
      return answer;
    },
    close: () => {
      for (const s of sockets.values()) s.destroy();
      server.close();
    },
  };
}

/** What a process that ended gave. */
export interface Ended {
  code: number;
  out: string;
  err: string;
  /** From its launch to its end, its output closed; and to its first output. */
  ms: number;
  first_ms: number | undefined;
}

/** Waits for a launched process's end, `stdin` written to it. */
export function ended(child: ChildProcess, from: number, stdin?: string, timeoutMs = 600_000) {
  return new Promise<Ended>((done, fail) => {
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let first: number | undefined;
    const timer = setTimeout(() => {
      killTree(child);
      fail(new Error(`it had not ended after ${timeoutMs / 1000} s`));
    }, timeoutMs);
    const hear = (into: Buffer[]) => (d: Buffer) => {
      first ??= performance.now() - from;
      into.push(d);
    };
    child.stdout?.on("data", hear(out));
    child.stderr?.on("data", hear(err));
    child.once("error", fail);
    child.once("close", (code) => {
      clearTimeout(timer);
      done({
        ms: performance.now() - from,
        first_ms: first,
        code: code ?? -1,
        out: Buffer.concat(out).toString("utf8"),
        err: Buffer.concat(err).toString("utf8"),
      });
    });
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(stdin ?? "");
  });
}

/** Ends a process and what it started, at once: nothing of it is waited for. */
export function killTree(child: { pid?: number | undefined; kill(): unknown }): void {
  if (process.platform === "win32" && child.pid !== undefined)
    spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
    });
  else child.kill();
}

/** An empty folder the probes of one run write to, and what they wrote. */
export function probeFolder(dir: string) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const read = <T>(what: string): T[] =>
    readdirSync(dir)
      .filter((f) => f.endsWith(`.${what}.json`))
      .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as T);
  return {
    dir,
    profiles: () => read<Profiled>("profile"),
    counts: () => read<Record<string, unknown>>("count"),
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}

type Raw = {
  files: number;
  source_bytes: number;
  statements: number;
  rows: number;
  round_trips: number;
  scans: number;
  top_sql: NonNullable<Counts["top_sql"]>;
};

/** The counts of a run's processes together. */
export function countsOf(all: readonly unknown[], postgres: boolean): Counts {
  const raw = all as readonly Raw[];
  const sum = (k: Exclude<keyof Raw, "top_sql">) => raw.reduce((n, r) => n + r[k], 0);
  return {
    ...{ files_loaded: sum("files"), source_bytes: sum("source_bytes") },
    ...{ statements: sum("statements"), rows: sum("rows") },
    ...(postgres ? { round_trips: sum("round_trips") } : { scans: sum("scans") }),
    top_sql: raw
      .flatMap((r) => r.top_sql)
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 5)
      .map((s) => ({ ...s, ms: Math.round(s.ms * 1000) / 1000 })),
  };
}
