// The gateway's added time to the first token (card GV36; ADR 0073, decision
// 14: reported with no target).
//
//   node packages/gateway/bench/ttft.ts --config research/configs/gateway-ttft.json --out <samples.jsonl>
//     [--allow-loaded] [--upstream <http://127.0.0.1:port/v1> --model <name>]
//
// One fixed question asked in pairs, once of an upstream directly and once of
// the same upstream through `engram gateway`, in an order the config's seed
// draws for each pair, one request at a time; each timed by this process from
// the request leaving to the first piece of prose read. The gateway is the
// command itself, in a process of its own over a fresh copy of one fixture
// log, with an API key, so the credential check, the guard with its committed
// read event, the tag and the mode's filter are all in its time. The upstream
// is this file's own (`--child`), a process that answers at once with a
// scripted reply citing the first item it was shown, so nothing a model does
// is in either time; or, with --upstream, an OpenAI-compatible server already
// running on loopback, whose samples are never the committed ones.
//
// The quiet-machine protocol is card GV2's, through guard-surfaces.ts: the
// CPU of every process outside this one's tree, before each mode and during
// it. One JSON line a record; research/scripts/gateway_ttft.py writes the
// result from them (AGENTS.md rule 9). No network beyond loopback.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import {
  before,
  end,
  envOf,
  figuresOf,
  freshLog,
  headCommit,
  machine,
  type Quiet,
  REPO,
  type SurfacesConfig,
  templateLog,
  waitLine,
} from "../../core/bench/guard-surfaces.ts";
import { generator, OpenLoopClient } from "../../core/bench/open-loop.ts";
import { createKey } from "../../server/src/keys.ts";
import { MODES, type Mode } from "../src/route.ts";
import { sseEvents } from "../src/sse.ts";
import { isLoopbackUrl, upstreamUrl } from "../src/upstream.ts";

const CLI = join(REPO, "packages/cli/src/main.ts");

/** research/configs/gateway-ttft.json. */
export interface TtftConfig {
  name: string;
  seed: number;
  question: string;
  /** Pairs timed per mode, after `warm_pairs` that are not kept. */
  pairs: number;
  warm_pairs: number;
  deadline_ms: number;
  modes: Mode[];
  fixture: SurfacesConfig["fixture"];
  workload: { path: string; sha256: string };
  timeout_ms: number;
}

/** One timed request, in ms from its sending. */
export interface Timed {
  first_token_ms: number | null;
  total_ms: number;
  status: number;
  /** x-engram-guard, through the gateway only. */
  guard: string | null;
}

export function loadTtft(path: string): { config: TtftConfig; quiet: Quiet; sha256: string } {
  const bytes = readFileSync(path);
  const config = JSON.parse(bytes.toString("utf8")) as TtftConfig;
  const workload = readFileSync(join(REPO, config.workload.path));
  const sha = createHash("sha256").update(workload).digest("hex");
  if (sha !== config.workload.sha256)
    throw new Error(
      `the workload file ${config.workload.path} has sha256 ${sha}, not the config's ${config.workload.sha256}`,
    );
  for (const m of config.modes)
    if (!(MODES as readonly string[]).includes(m)) throw new Error(`no mode ${m}`);
  const { quiet } = JSON.parse(workload.toString("utf8")) as { quiet: Quiet };
  return { config, quiet, sha256: createHash("sha256").update(bytes).digest("hex") };
}

/** For each of `n` pairs, whether the gateway is asked first: a coin of the seed's stream. */
export function gatewayFirst(seed: number, mode: Mode, n: number): boolean[] {
  const next = generator([seed, MODES.indexOf(mode)]);
  return Array.from({ length: n }, () => next() < 0.5);
}

const now = () => performance.now();

/** Sends one streamed chat request and reads it to its end. */
async function timed(
  url: string,
  model: string,
  question: string,
  key: string | undefined,
  timeoutMs: number,
): Promise<Timed> {
  const body = JSON.stringify({
    model,
    stream: true,
    messages: [{ role: "user", content: question }],
  });
  const t0 = now();
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(key === undefined ? {} : { authorization: `Bearer ${key}` }),
    },
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
  let first: number | null = null;
  if (r.status === 200 && r.body !== null)
    for await (const e of sseEvents(r.body.pipeThrough(new TextDecoderStream()))) {
      if (first !== null || e.data === undefined || e.data === "[DONE]") continue;
      const chunk = JSON.parse(e.data) as { choices?: { delta?: { content?: string } }[] };
      if ((chunk.choices?.[0]?.delta?.content ?? "") !== "") first = now() - t0;
    }
  else await r.text();
  return {
    first_token_ms: first,
    total_ms: now() - t0,
    status: r.status,
    guard: r.headers.get("x-engram-guard"),
  };
}

/** The scripted upstream, in a process of its own: it answers at once, citing the first item it was shown. */
function upstream(): void {
  const server = createServer((req, res) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (d: string) => {
      body += d;
    });
    req.on("end", () => {
      const cited = /item_id=\\"([0-9a-f-]{36})\\"/.exec(body)?.[1];
      const say = ["The", " answer", " is", " in", " the", ` notes [${cited ?? "none"}].`, " "];
      const chunk = (delta: unknown, finish: string | null) =>
        `data: ${JSON.stringify({ id: "chatcmpl-bench", object: "chat.completion.chunk", created: 0, model: "scripted", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
      res.writeHead(200, { "content-type": "text/event-stream" });
      for (const content of say) res.write(chunk({ content }, null));
      res.end(`${chunk({}, "stop")}data: [DONE]\n\n`);
    });
  });
  server.listen(0, "127.0.0.1", () =>
    process.stdout.write(`listening on ${(server.address() as AddressInfo).port}\n`),
  );
}

export async function measureTtft(options: {
  configPath: string;
  out: string;
  allowLoaded: boolean;
  /** A server already running on loopback, in place of the scripted one. */
  local?: { url: string; model: string };
  say?: (s: string) => void;
}): Promise<void> {
  const say = options.say ?? ((s: string) => process.stderr.write(`gateway-ttft: ${s}\n`));
  const { config, quiet, sha256 } = loadTtft(options.configPath);
  if (options.local !== undefined && !isLoopbackUrl(new URL(options.local.url)))
    throw new Error("--upstream must be on loopback: this measures no network and pays no model");
  mkdirSync(dirname(options.out), { recursive: true });
  const lines: string[] = [];
  const write = (record: Record<string, unknown>) => {
    lines.push(JSON.stringify(record));
    writeFileSync(options.out, `${lines.join("\n")}\n`);
  };
  write({
    record: "gateway-ttft-header",
    config_sha256: sha256,
    seed: config.seed,
    question: config.question,
    pairs: config.pairs,
    warm_pairs: config.warm_pairs,
    deadline_ms: config.deadline_ms,
    upstream: options.local === undefined ? "scripted" : `local: ${options.local.model}`,
    allow_loaded: options.allowLoaded,
    machine: machine(),
    node: process.version,
    head_commit: headCommit(),
  });
  const work = await mkdtemp(join(tmpdir(), "engram-gv36-ttft-"));
  const client = new OpenLoopClient();
  const children: ReturnType<typeof spawn>[] = [];
  try {
    say("seeding the fixture log");
    const template = templateLog(work, config);
    let base = options.local?.url;
    if (base === undefined) {
      const child = spawn(process.execPath, [import.meta.filename, "--child"], {
        cwd: work,
        env: envOf(work),
        stdio: ["pipe", "pipe", "pipe"],
      });
      children.push(child);
      const port = await waitLine(
        child,
        (l) => /^listening on (\d+)$/.exec(l)?.[1],
        config.timeout_ms,
      );
      base = `http://127.0.0.1:${port}/v1`;
    }
    const direct = upstreamUrl(base).href;
    const model = options.local?.model ?? "scripted";
    const keys = join(work, "keys.json");
    const at = new Date();
    const key = createKey(keys, {
      actor: {
        id: "person:dana",
        level: "person",
        memberships: ["person:dana"],
        source: "user",
      },
      expires: new Date(at.getTime() + 86_400_000).toISOString(),
      now: at.toISOString(),
    }).key;
    await client.loadStart();
    for (const mode of config.modes) {
      // One asker sends every pair as fast as it is answered, which admission
      // control would refuse (card GV22): off, as guard-surfaces.ts has it.
      const gateway = spawn(
        process.execPath,
        [
          ...[CLI, "gateway", "--upstream", base, "--mode", mode, "--port", "0", "--keys", keys],
          ...["--db", freshLog(template, mode), "--deadline-ms", String(config.deadline_ms)],
          ...["--guard-admission", "off"],
        ],
        { cwd: work, env: envOf(work), stdio: ["pipe", "pipe", "pipe"] },
      );
      children.push(gateway);
      const url = await waitLine(
        gateway,
        (l) => /engram gateway: listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(l)?.[1],
        config.timeout_ms,
      );
      say(`${mode}: waiting for a quiet window`);
      const pre = await before(client, quiet, options.allowLoaded, say);
      const from = (await client.loadRead()).length;
      const pairs: { gateway_first: boolean; direct: Timed; gateway: Timed }[] = [];
      const errors: string[] = [];
      const order = gatewayFirst(config.seed, mode, config.warm_pairs + config.pairs);
      const ask = (through: boolean) =>
        timed(
          through ? `${url}/v1/chat/completions` : direct,
          model,
          config.question,
          through ? key : undefined,
          config.timeout_ms,
        );
      for (const [i, first] of order.entries()) {
        const a = await ask(first);
        const b = await ask(!first);
        const pair = { gateway_first: first, direct: first ? b : a, gateway: first ? a : b };
        for (const arm of ["direct", "gateway"] as const)
          if (pair[arm].status !== 200 || pair[arm].first_token_ms === null)
            errors.push(`pair ${i}, ${arm}: status ${pair[arm].status} or no prose`);
        if (i >= config.warm_pairs) pairs.push(pair);
      }
      const during = figuresOf((await client.loadRead()).slice(from));
      write({ record: "mode", mode, pairs, errors, quiet: { before: pre, during } });
      say(`${mode}: ${pairs.length} pairs, ${errors.length} errors`);
      await end(gateway);
    }
    write({ record: "gateway-ttft-end", modes: config.modes.length });
  } finally {
    await client.loadStop().catch(() => undefined);
    await client.close();
    // One killed already has a signal and no exit code, and would never end again.
    for (const c of children) if (c.exitCode === null && c.signalCode === null) await end(c);
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      config: { type: "string" },
      out: { type: "string" },
      "allow-loaded": { type: "boolean" },
      upstream: { type: "string" },
      model: { type: "string" },
      child: { type: "boolean" },
    },
  });
  if (values.child === true) return upstream();
  if (values.config === undefined || values.out === undefined)
    throw new Error("give --config and --out");
  if ((values.upstream === undefined) !== (values.model === undefined))
    throw new Error("--upstream and --model go together");
  await measureTtft({
    configPath: values.config,
    out: values.out,
    allowLoaded: values["allow-loaded"] === true,
    ...(values.upstream === undefined
      ? {}
      : { local: { url: values.upstream, model: values.model as string } }),
  });
}

if (process.argv[1] === import.meta.filename) await main();
