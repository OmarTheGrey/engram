// The guard through its three surfaces, cold and warm (card GV23; ADR 0073,
// decisions 9 and 15; plan section 3, "Reported with no target").
//
//   node packages/core/bench/guard-surfaces.ts --config research/configs/guard-surfaces.json --out <samples.jsonl> [--allow-loaded]
//
// One fixed question, asked through each surface a team uses, each in a
// fresh process over a fresh copy of one fixture log:
//
//   in_process  the workspace opener and the app the CLI's in-process path
//               uses (openWorkspace and createApp), called with no socket,
//               in a child process of this one (`--child`);
//   http        `engram serve --insecure-loopback` on loopback;
//   http_key    `engram serve --keys`, every guard with a bearer API key, so
//               the credential check (scrypt) is in each guard's time;
//   mcp_stdio   `engram mcp` over stdio, memory_guard as a tool call.
//
// For each, the time from this process spawning it to its being ready, the first
// guard (the cold path: the first call after start) and `warm_calls` more,
// each timed by the caller from the request leaving to its answer read, and
// the server's own statistics after them (POST /guard/stats, or the tool
// memory_guard_stats). The surfaces run in an order the config's seed
// shuffles, one at a time.
//
// The quiet-machine protocol is card GV2's (guard.ts, open-loop.ts): the CPU
// of every process outside this one's tree, sampled each second, before each
// surface (waiting for quiet up to the workload file's limit unless
// --allow-loaded) and during it; each surface records its figures and whether
// they were quiet under the workload file's limits. The samples go to `--out`
// one JSON line a record, and research/scripts/guard_surfaces.py writes the
// result from them (AGENTS.md rule 9), committing a result only from a run
// that was quiet throughout. No model is called; nothing touches the network
// beyond loopback; every file is in a temporary folder this run deletes.

import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { cpus, platform, release, tmpdir, totalmem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { answerFields } from "../../mcp/src/agent/kit.ts";
import { createKey } from "../../server/src/keys.ts";
import { loadFigures, quietBy } from "./guard.ts";
import { generator, type LoadSecond, OpenLoopClient } from "./open-loop.ts";

export const REPO = resolve(import.meta.dirname, "../../..");
const CLI = join(REPO, "packages/cli/src/main.ts");

export const SURFACES = ["in_process", "http", "http_key", "mcp_stdio"] as const;
export type SurfaceName = (typeof SURFACES)[number];

/** research/configs/guard-surfaces.json. */
export interface SurfacesConfig {
  name: string;
  seed: number;
  question: string;
  k: number;
  warm_calls: number;
  surfaces: SurfaceName[];
  fixture: { store: string; owner: string; valid_from: string };
  workload: { path: string; sha256: string };
  /** How long a surface may take to become ready, or one call to answer, before the run fails it. */
  timeout_ms: number;
}

/** The workload file's quiet block (card GV2), the limits this run waits and is judged under. */
export interface Quiet {
  other_cores_mean_max: number;
  other_cores_worst_second_max: number;
  sample_seconds: number;
  wait_seconds: number;
  recheck_seconds: number;
}

/** What one surface did: its readiness, the cold guard, the warm ones, the server's own statistics. */
export interface SurfaceRun {
  ready_ms: number;
  calls_ms: number[];
  server: Record<string, unknown> | null;
  errors: string[];
}

/** Reads the config and the quiet block of the workload file it names, checked by sha256. */
export function loadSurfaces(configPath: string): {
  config: SurfacesConfig;
  quiet: Quiet;
  sha256: string;
} {
  const bytes = readFileSync(configPath);
  const config = JSON.parse(bytes.toString("utf8")) as SurfacesConfig;
  const workload = readFileSync(join(REPO, config.workload.path));
  const sha = createHash("sha256").update(workload).digest("hex");
  if (sha !== config.workload.sha256)
    throw new Error(
      `the workload file ${config.workload.path} has sha256 ${sha}, not the config's ${config.workload.sha256}`,
    );
  for (const s of config.surfaces)
    if (!(SURFACES as readonly string[]).includes(s)) throw new Error(`no surface ${s}`);
  const quiet = (JSON.parse(workload.toString("utf8")) as { quiet: Quiet }).quiet;
  return { config, quiet, sha256: createHash("sha256").update(bytes).digest("hex") };
}

/** The surfaces in the order the seed shuffles them (Fisher-Yates on open-loop.ts's seeded stream). */
export function surfaceOrder(surfaces: readonly SurfaceName[], seed: number): SurfaceName[] {
  const next = generator([seed]);
  const out = [...surfaces];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(next() * (i + 1)));
    [out[i], out[j]] = [out[j] as SurfaceName, out[i] as SurfaceName];
  }
  return out;
}

/** The asker every surface guards as: dana, in her own scope. */
const DANA = { id: "person:dana", level: "person", memberships: ["person:dana"] } as const;
const DANA_ARGS = ["--as", DANA.id, "--level", DANA.level, "--member", "person:dana"];

/** The environment every process of the run sees: offline, its home the run's own folder. */
export const envOf = (home: string): NodeJS.ProcessEnv => ({
  PATH: process.env.PATH,
  SystemRoot: process.env.SystemRoot,
  ENGRAM_OFFLINE: "1",
  HOME: home,
  USERPROFILE: home,
});

/** Runs the CLI to its end; refuses a non-zero exit. */
function cliRun(args: string[], cwd: string, home: string) {
  execFileSync(process.execPath, [CLI, ...args], {
    cwd,
    env: envOf(home),
    stdio: ["ignore", "ignore", "pipe"],
  });
}

/** The fixture log: the fixture store adopted by its owner's read, then closed. */
export function templateLog(
  work: string,
  config: Pick<SurfacesConfig, "fixture" | "question">,
): string {
  const store = join(work, "store");
  mkdirSync(store, { recursive: true });
  const from = join(REPO, config.fixture.store);
  for (const f of readdir(from)) copyFileSync(join(from, f), join(store, f));
  const db = join(work, "template.db");
  cliRun(
    [
      "read",
      config.question,
      "--store",
      "files",
      "--root",
      store,
      "--owner",
      config.fixture.owner,
      "--import-valid-from",
      config.fixture.valid_from,
      "--db",
      db,
    ],
    work,
    work,
  );
  return db;
}

/** The fixture store's memory files. */
const readdir = (dir: string) => readdirSync(dir).filter((f) => f.endsWith(".md"));

/** A fresh copy of the template log, its write-ahead files with it. */
export function freshLog(template: string, name: string): string {
  const db = join(dirname(template), `${name}.db`);
  for (const ext of ["", "-wal", "-shm"])
    if (existsSync(`${template}${ext}`)) copyFileSync(`${template}${ext}`, `${db}${ext}`);
  return db;
}

const now = () => performance.now();

/** A child process's stdout, line by line, until `match` returns a value or the time runs out. */
export function waitLine<T>(
  child: ChildProcess,
  match: (line: string) => T | undefined,
  timeoutMs: number,
): Promise<T> {
  return new Promise((done, fail) => {
    let buffered = "";
    let err = "";
    const timer = setTimeout(
      () => fail(new Error(`no answer within ${timeoutMs} ms; stderr: ${err.slice(-400)}`)),
      timeoutMs,
    );
    child.stderr?.on("data", (d: Buffer) => {
      err += d.toString("utf8");
    });
    const onData = (d: Buffer) => {
      buffered += d.toString("utf8");
      let at = buffered.indexOf("\n");
      while (at >= 0) {
        const line = buffered.slice(0, at).trim();
        buffered = buffered.slice(at + 1);
        const got = match(line);
        if (got !== undefined) {
          clearTimeout(timer);
          child.stdout?.off("data", onData);
          done(got);
          return;
        }
        at = buffered.indexOf("\n");
      }
    };
    child.stdout?.on("data", onData);
    child.once("exit", (code) => {
      clearTimeout(timer);
      fail(new Error(`the process ended (${code}) before answering; stderr: ${err.slice(-400)}`));
    });
  });
}

/** Ends a child process and waits for it. */
export async function end(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return;
  const ended = new Promise<void>((done) => child.once("exit", () => done()));
  child.stdin?.end();
  child.kill();
  await ended;
}

/** The guard's body as every served surface sends it. */
const guardBody = (config: SurfacesConfig) =>
  JSON.stringify({ actor: DANA, question: config.question, k: config.k });

/**
 * Why a guard's answer is no timing of a guard, or null: another status than
 * 200, or an answer that decided nothing (card GV22's review: a refusal by
 * admission control is a 200 with no decision, and quicker than any guard).
 */
export function guardError(i: number, status: number, answer: unknown): string | null {
  if (status !== 200) return `guard ${i}: status ${status}`;
  const a = answer as { decision_id?: unknown; policy_id?: unknown } | null | undefined;
  return typeof a?.decision_id === "string"
    ? null
    : `guard ${i}: nothing decided (${typeof a?.policy_id === "string" ? a.policy_id : "no answer read"})`;
}

/** Times `calls` guards over HTTP at `url`, and reads the statistics with `statsToken`. */
async function httpCalls(
  url: string,
  config: SurfacesConfig,
  token: string | undefined,
  statsToken: string | undefined,
): Promise<Omit<SurfaceRun, "ready_ms">> {
  const headers = (t: string | undefined) => ({
    "content-type": "application/json",
    ...(t === undefined ? {} : { authorization: `Bearer ${t}` }),
  });
  const calls_ms: number[] = [];
  const errors: string[] = [];
  for (let i = 0; i <= config.warm_calls; i++) {
    const t0 = now();
    const r = await fetch(`${url}/api/v1/guard`, {
      method: "POST",
      headers: headers(token),
      body: guardBody(config),
    });
    const text = await r.text();
    calls_ms.push(now() - t0);
    const error = guardError(i, r.status, r.status === 200 ? JSON.parse(text) : undefined);
    if (error !== null) errors.push(error);
  }
  const s = await fetch(`${url}/api/v1/guard/stats`, {
    method: "POST",
    headers: headers(statsToken),
    body: "{}",
  });
  const server = s.status === 200 ? ((await s.json()) as Record<string, unknown>) : null;
  if (server === null) errors.push(`guard stats: status ${s.status}`);
  return { calls_ms, server, errors };
}

/** `engram serve` on a free loopback port, until it prints where it listens. */
async function served(db: string, work: string, extra: string[], config: SurfacesConfig) {
  const t0 = now();
  // One actor sends every guard as fast as it is answered, which admission
  // control would pace (card GV22): off, so each time is a guard's.
  // Measured as before card GV67: the guard's match without the text index.
  const flags = ["--port", "0", "--guard-admission", "off", "--retrieval", "store", ...extra];
  const child = spawn(process.execPath, [CLI, "serve", "--db", db, ...flags], {
    cwd: work,
    env: envOf(work),
    stdio: ["pipe", "pipe", "pipe"],
  });
  const url = await waitLine(
    child,
    (line) => /engram serve: listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(line)?.[1],
    config.timeout_ms,
  );
  return { child, url, ready_ms: now() - t0 };
}

async function runHttp(db: string, work: string, config: SurfacesConfig): Promise<SurfaceRun> {
  const s = await served(db, work, ["--insecure-loopback"], config);
  try {
    return { ready_ms: s.ready_ms, ...(await httpCalls(s.url, config, undefined, undefined)) };
  } finally {
    await end(s.child);
  }
}

async function runHttpKey(db: string, work: string, config: SurfacesConfig): Promise<SurfaceRun> {
  const keys = join(work, "keys.json");
  const at = new Date();
  const expires = new Date(at.getTime() + 86_400_000).toISOString();
  const dana = createKey(keys, {
    actor: { ...DANA, memberships: [...DANA.memberships], source: "user" },
    expires,
    now: at.toISOString(),
  }).key;
  const ops = createKey(keys, {
    actor: { id: "person:ops", level: "person", memberships: ["person:ops"], source: "user" },
    expires,
    now: at.toISOString(),
  }).key;
  const s = await served(db, work, ["--keys", keys, "--stats-reader", "person:ops"], config);
  try {
    return { ready_ms: s.ready_ms, ...(await httpCalls(s.url, config, dana, ops)) };
  } finally {
    await end(s.child);
  }
}

/** `engram mcp` over stdio: initialize, then memory_guard as tool calls, then memory_guard_stats. */
async function runMcp(db: string, work: string, config: SurfacesConfig): Promise<SurfaceRun> {
  const t0 = now();
  const args = [CLI, "mcp", ...DANA_ARGS, "--db", db, "--retrieval", "store"];
  const child = spawn(process.execPath, args, {
    cwd: work,
    env: envOf(work),
    stdio: ["pipe", "pipe", "pipe"],
  });
  let id = 0;
  const ask = async (method: string, params: unknown) => {
    const mine = ++id;
    const answer = waitLine(
      child,
      (line) => {
        if (!line.startsWith("{")) return undefined;
        const m = JSON.parse(line) as { id?: number; result?: unknown; error?: unknown };
        return m.id === mine ? m : undefined;
      },
      config.timeout_ms,
    );
    child.stdin?.write(`${JSON.stringify({ jsonrpc: "2.0", id: mine, method, params })}\n`);
    return answer;
  };
  try {
    await ask("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "engram-gv23-surfaces", version: "1" },
    });
    child.stdin?.write(
      `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
    );
    const ready_ms = now() - t0;
    const calls_ms: number[] = [];
    const errors: string[] = [];
    for (let i = 0; i <= config.warm_calls; i++) {
      const c0 = now();
      const r = (await ask("tools/call", {
        name: "memory_guard",
        arguments: { question: config.question, k: config.k },
      })) as { result?: { isError?: boolean; structuredContent?: unknown }; error?: unknown };
      calls_ms.push(now() - c0);
      if (r.error !== undefined || r.result?.isError === true) errors.push(`guard ${i}: an error`);
      else {
        const error = guardError(i, 200, answerFields(r.result ?? {}));
        if (error !== null) errors.push(error);
      }
    }
    const s = (await ask("tools/call", { name: "memory_guard_stats", arguments: {} })) as {
      result?: { structuredContent?: Record<string, unknown>; isError?: boolean };
    };
    const server = s.result?.isError === true ? null : (answerFields(s.result ?? {}) ?? null);
    if (server === null) errors.push("memory_guard_stats: no structured answer");
    return { ready_ms, calls_ms, server, errors };
  } finally {
    await end(child);
  }
}

/**
 * The in-process surface, as a child process of this one runs it (`--child`):
 * readiness timed here, from the spawn to the child's ready line, as the
 * served surfaces' is from their spawn; the calls start when this side says go.
 */
async function runInProcess(db: string, work: string, config: SurfacesConfig): Promise<SurfaceRun> {
  const t0 = now();
  const child = spawn(
    process.execPath,
    [
      import.meta.filename,
      "--child",
      "--db",
      db,
      "--question",
      config.question,
      "--k",
      String(config.k),
      "--calls",
      String(config.warm_calls + 1),
    ],
    { cwd: work, env: envOf(work), stdio: ["pipe", "pipe", "pipe"] },
  );
  try {
    await waitLine(child, (line) => (line === "ready" ? true : undefined), config.timeout_ms);
    const ready_ms = now() - t0;
    const answered = waitLine(
      child,
      (line) =>
        line.startsWith("{") ? (JSON.parse(line) as Omit<SurfaceRun, "ready_ms">) : undefined,
      config.timeout_ms * (config.warm_calls + 2),
    );
    child.stdin?.write("go\n");
    return { ready_ms, ...(await answered) };
  } finally {
    await end(child);
  }
}

/**
 * The child: the workspace opener and the app the CLI's in-process path uses
 * (openWorkspace and createApp, as connect.ts builds them), called with no
 * socket. It says `ready` once the app exists, waits for `go`, then times its
 * calls from the request built to the answer read.
 */
async function child(values: { db: string; question: string; k: string; calls: string }) {
  const { openWorkspace } = await import("../../server/src/workspace.ts");
  const { createApp } = await import("../../server/src/app.ts");
  let n = 0;
  const ws = openWorkspace({
    db: values.db,
    cwd: process.cwd(),
    home: process.cwd(),
    env: {},
    retrieval: "store",
    newId: () => `0193ffff-0000-7000-8000-${String(++n).padStart(12, "0")}`,
  });
  ws.open();
  const app = createApp(ws, { port: 7313, now: () => new Date().toISOString() });
  process.stdout.write("ready\n");
  await new Promise<void>((done) => {
    let got = "";
    const onData = (d: Buffer) => {
      got += d.toString("utf8");
      if (got.includes("\n")) {
        process.stdin.off("data", onData);
        process.stdin.pause();
        done();
      }
    };
    process.stdin.on("data", onData);
  });
  const post = (path: string, body: string) =>
    app.fetch(
      new Request(`http://127.0.0.1:7313/api/v1${path}`, {
        method: "POST",
        body,
        headers: { "content-type": "application/json" },
      }),
    );
  const body = JSON.stringify({ actor: DANA, question: values.question, k: Number(values.k) });
  const calls_ms: number[] = [];
  const errors: string[] = [];
  for (let i = 0; i < Number(values.calls); i++) {
    const t0 = now();
    const r = await post("/guard", body);
    const text = await r.text();
    calls_ms.push(now() - t0);
    const error = guardError(i, r.status, r.status === 200 ? JSON.parse(text) : undefined);
    if (error !== null) errors.push(error);
  }
  const s = await post("/guard/stats", "{}");
  const server = (await s.json()) as Record<string, unknown>;
  ws.close();
  process.stdout.write(`${JSON.stringify({ calls_ms, server, errors })}\n`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The last `seconds` seconds sampled, waiting for them to come. */
async function window(client: OpenLoopClient, seconds: number): Promise<LoadSecond[]> {
  const from = (await client.loadRead()).length;
  const deadline = Date.now() + 60_000 + seconds * 1000;
  let series = await client.loadRead();
  while (series.length < from + seconds && Date.now() < deadline) {
    await sleep(500);
    series = await client.loadRead();
  }
  return series.slice(from);
}

export const figuresOf = (w: readonly LoadSecond[]) =>
  loadFigures(w, w[0]?.t ?? 0, w.at(-1)?.t ?? 0);

/** Waits for a quiet window as card GV2's harness does, unless loaded runs are allowed. */
export async function before(
  client: OpenLoopClient,
  quiet: Quiet,
  allowLoaded: boolean,
  say: (s: string) => void,
) {
  const started = Date.now();
  for (;;) {
    const f = figuresOf(await window(client, quiet.sample_seconds));
    const ok = quietBy(quiet as never, f);
    const waited_s = (Date.now() - started) / 1000;
    if (ok || allowLoaded || waited_s >= quiet.wait_seconds) return { ...f, waited_s, ok };
    say(
      `not quiet (others' CPU ${f.other_mean.toFixed(2)} cores on average, ${f.other_worst.toFixed(2)} at worst); waiting`,
    );
    await sleep(quiet.recheck_seconds * 1000);
  }
}

export function machine() {
  const cores = cpus();
  return {
    cpu: cores[0]?.model.trim() ?? "unknown",
    cores: cores.length,
    memory_bytes: totalmem(),
    os: `${platform()} ${release()}`,
    arch: process.arch,
  };
}

export function headCommit(): string {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO, encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

const RUNNERS: Record<
  SurfaceName,
  (db: string, work: string, config: SurfacesConfig) => Promise<SurfaceRun>
> = {
  in_process: runInProcess,
  http: runHttp,
  http_key: runHttpKey,
  mcp_stdio: runMcp,
};

/** The run: every surface in the seeded order, each record written as it is made. */
export async function measureSurfaces(options: {
  configPath: string;
  out: string;
  allowLoaded: boolean;
  say?: (s: string) => void;
}): Promise<void> {
  const say = options.say ?? ((s: string) => process.stderr.write(`guard-surfaces: ${s}\n`));
  const { config, quiet, sha256 } = loadSurfaces(options.configPath);
  const order = surfaceOrder(config.surfaces, config.seed);
  mkdirSync(dirname(options.out), { recursive: true });
  const lines: string[] = [];
  const write = (record: Record<string, unknown>) => {
    lines.push(JSON.stringify(record));
    writeFileSync(options.out, `${lines.join("\n")}\n`);
  };
  write({
    record: "guard-surfaces-header",
    config_sha256: sha256,
    workload: config.workload,
    quiet,
    seed: config.seed,
    order,
    question: config.question,
    k: config.k,
    warm_calls: config.warm_calls,
    allow_loaded: options.allowLoaded,
    machine: machine(),
    node: process.version,
    head_commit: headCommit(),
  });
  const work = await mkdtemp(join(tmpdir(), "engram-gv23-surfaces-"));
  const client = new OpenLoopClient();
  try {
    say("seeding the fixture log");
    const template = templateLog(work, config);
    await client.loadStart();
    for (const surface of order) {
      const db = freshLog(template, surface);
      say(`${surface}: waiting for a quiet window`);
      const pre = await before(client, quiet, options.allowLoaded, say);
      const from = (await client.loadRead()).length;
      say(`${surface}: one cold guard and ${config.warm_calls} warm`);
      let run: SurfaceRun;
      try {
        run = await RUNNERS[surface](db, work, config);
      } catch (e) {
        run = { ready_ms: -1, calls_ms: [], server: null, errors: [String(e)] };
      }
      const during = figuresOf((await client.loadRead()).slice(from));
      const ok = pre.ok && quietBy(quiet as never, during);
      write({
        record: "surface",
        surface,
        ready_ms: run.ready_ms,
        cold_ms: run.calls_ms[0] ?? null,
        warm_ms: run.calls_ms.slice(1),
        server: run.server,
        errors: run.errors,
        quiet: { ok, before: pre, during },
      });
      say(
        `${surface}: ${run.errors.length === 0 ? "done" : `${run.errors.length} errors`}, quiet ${ok}`,
      );
    }
    write({ record: "guard-surfaces-end", surfaces: order.length });
  } finally {
    await client.loadStop().catch(() => undefined);
    await client.close();
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      config: { type: "string" },
      out: { type: "string" },
      "allow-loaded": { type: "boolean" },
      child: { type: "boolean" },
      db: { type: "string" },
      question: { type: "string" },
      k: { type: "string" },
      calls: { type: "string" },
    },
  });
  if (values.child === true) {
    await child({
      db: values.db as string,
      question: values.question as string,
      k: values.k as string,
      calls: values.calls as string,
    });
    return;
  }
  if (values.config === undefined || values.out === undefined)
    throw new Error(
      "usage: guard-surfaces.ts --config <file> --out <samples.jsonl> [--allow-loaded]",
    );
  await measureSurfaces({
    configPath: values.config,
    out: values.out,
    allowLoaded: values["allow-loaded"] === true,
  });
}

if (import.meta.filename === resolve(process.argv[1] ?? ""))
  main().catch((e) => {
    process.stderr.write(`guard-surfaces: ${e instanceof Error ? e.stack : String(e)}\n`);
    process.exit(1);
  });
