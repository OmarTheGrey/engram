// The examples run in this process (card GV59a): each entry's own call on a
// prepared world, by the surface's own code. A server and an MCP session are
// started by the CLI's own `run` from the line the entry carries, and asked
// over a socket or a pipe, so an example no one could run, or one answered
// with nothing, is found here and not by card GV59b's harness. Nothing here
// is timed.

import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { PassThrough, Readable } from "node:stream";
import { type Io, uuidv7 } from "@engram/cli";
import { openPostgres, openSqlite } from "@engram/core";
import { answerFields } from "@engram/mcp";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { tempFolder } from "../../../scripts/test/temp.ts";
import type { Entry, Json, Server } from "../src/entry.ts";
import { asData, type Got } from "../src/judge.ts";
import { startUpstream, type Upstream } from "../src/upstream.ts";
import { engram, fill, LOGS, prepareWorld, type Values, type World } from "../src/world.ts";

export const clock = () => new Date().toISOString();

/** Every world of this process is under one folder, so one removal takes them all. */
let parent: string | undefined;
const folder = () => {
  parent ??= tempFolder("engram-perf-");
  return mkdtempSync(join(parent, "w-"));
};
// A run that ends without its afterAll (a scratch script, a stopped run) leaves nothing either, or says what.
process.on("exit", () => {
  if (parent === undefined) return;
  try {
    rmSync(parent, { recursive: true, force: true });
  } catch (e) {
    process.stderr.write(`packages/perf: ${parent} is left: ${(e as Error).message}\n`);
  }
});

/** A prepared world in a temporary folder. */
export const world = (): Promise<World> => prepareWorld(folder());

/**
 * The world a test file's entries run on, one at a time. Those that use
 * nothing up are asked of it one after another, as a harness samples them;
 * before and after any other it is put back as it was prepared, in the same
 * place (a store at another path is another store to the plane), with what
 * the entry needs run first. `close` ends what still holds a file of it.
 */
export function worlds(close: () => Promise<void> = async () => undefined) {
  let w: World;
  let kept: string;
  let used = false;
  return {
    start: async () => {
      w = await world();
      kept = folder();
      cpSync(w.dir, kept, { recursive: true, preserveTimestamps: true });
    },
    on: async (entry: Entry): Promise<World> => {
      const uses = entry.fresh || entry.before.length > 0;
      if (uses || used) {
        await close();
        await remove(w.dir);
        cpSync(kept, w.dir, { recursive: true, preserveTimestamps: true });
      }
      used = uses;
      await before(w, entry);
      return w;
    },
    /** The last entry changed the world without saying that it uses something up. */
    spoil: () => {
      used = true;
    },
  };
}

/** A folder's removal, tried again while a closing workspace still holds a file: it lets go once its adoption pass ends. */
const remove = (dir: string) =>
  rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });

/** Removes every world, once what ran on them is closed. */
export async function removeWorlds(): Promise<void> {
  const dir = parent;
  parent = undefined;
  if (dir !== undefined) await remove(dir);
}

/** Runs what an entry says to run first. */
export async function before(w: World, entry: Entry): Promise<void> {
  for (const argv of entry.before) {
    const r = await engram(w, fill(argv, w.values));
    if (r.code !== 0) throw new Error(`before ${entry.id}: engram ${argv.join(" ")}: ${r.err}`);
  }
}

/** Doctor's store probes open Mem0 and a git repository: its own tests run them. */
const PROBES: NonNullable<Io["doctorProbes"]> = {
  "adapter mem0": async () => ["ok", "not probed here"],
  "adapter letta": async () => ["ok", "not probed here"],
};

/** Runs a command entry in this process: its exit code and what it said. */
export async function command(
  w: World,
  entry: Entry,
  values: Values = w.values,
  env: Entry["env"] = {},
) {
  if (entry.run.by !== "process") throw new Error(`${entry.id} is no command`);
  const { argv, stdin } = fill(entry.run, values);
  const text =
    stdin === undefined ? undefined : typeof stdin === "string" ? stdin : JSON.stringify(stdin);
  return engram({ dir: w.dir, env: { ...w.env, ...env } }, argv, {
    doctorProbes: PROBES,
    ...(text === undefined ? {} : { stdin: Readable.from([text]) }),
  });
}

/** Events of a log by operation: what an entry's `appends` counts. */
function events(at: string): Record<string, number> {
  const db = at.startsWith("postgres") ? openPostgres(at) : openSqlite(at);
  try {
    const rows = db.prepare("SELECT op, count(*) AS n FROM events GROUP BY op").all() as {
      op: string;
      n: number | bigint;
    }[];
    return Object.fromEntries(rows.map((r) => [r.op, Number(r.n)]));
  } finally {
    db.close();
  }
}

/** Runs `during` and answers what the world's log of an entry gained by operation. */
export async function gained<T>(w: World, entry: Entry, during: () => Promise<T>) {
  const at = fill(LOGS[entry.log].db, w.values);
  const was = events(at);
  const value = await during();
  const now = events(at);
  const appended = Object.fromEntries(
    Object.entries(now)
      .map(([op, n]) => [op, n - (was[op] ?? 0)] as const)
      .filter(([, n]) => n > 0),
  );
  return { value, appended };
}

interface Running {
  /** Rejects when it ends before it is told to, saying what it said. */
  failed: Promise<never>;
  /** Its address when it serves one. */
  url: string;
  stdin: PassThrough;
  stdout: PassThrough;
  said(): string;
  stop(): Promise<number>;
}

/** Starts `engram <argv>` in this process, as its own command starts it; `ready` when it serves an address. */
async function start(
  w: World,
  argv: readonly string[],
  ready?: string,
  env = {},
): Promise<Running> {
  const stopping = new AbortController();
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  let said = "";
  let heard: () => void = () => undefined;
  const listen = (text: string) => {
    said += text;
    heard();
  };
  const ended = engram({ dir: w.dir, env: { ...w.env, ...env } }, argv, {
    ...{ out: listen, err: listen, stop: stopping.signal, stdin, stdout, doctorProbes: PROBES },
  });
  const line = () =>
    said
      .split("\n")
      .find((l) => ready !== undefined && / on http/.test(l) && new RegExp(ready).test(said));
  const failed = ended.then((r): never => {
    throw new Error(`engram ${argv.join(" ")} ended with ${r.code}: ${said}`);
  });
  // One that is told to stop ends too, and no one is waiting for this then.
  failed.catch(() => undefined);
  if (ready !== undefined)
    await Promise.race([
      new Promise<void>((done) => {
        heard = () => {
          if (line() !== undefined) done();
        };
        heard();
      }),
      failed,
    ]);
  return {
    failed,
    url: / on (http\S+)/.exec(line() ?? "")?.[1] ?? "",
    ...{ stdin, stdout },
    said: () => said,
    stop: async () => {
      stopping.abort();
      stdin.end();
      return (await ended).code;
    },
  };
}

/** What ran for an entry: its answer, whether it was refused, and the code or status it came with. */
export interface Asked extends Got {
  refused: boolean;
  code: number;
}

/** Asks entries of the servers and sessions they name, each started once a world and stopped by `close`. */
export function asker() {
  let upstream: Promise<Upstream> | undefined;
  /** The server on each log now: a log's writer lease lets it have one, so another waits for its stop. */
  const servers = new Map<string, { line: string; running: Promise<Running> }>();
  const sessions = new Map<string, Promise<{ client: Client; close(): Promise<void> }>>();
  const closers: (() => Promise<unknown>)[] = [];
  const upstreamUrl = async () => {
    upstream ??= startUpstream();
    return (await upstream).url;
  };

  /** The world's values with the addresses an entry names. */
  const values = async (w: World, entry: Entry): Promise<Values> => {
    const own: Record<string, Json> = { ...(w.values as Record<string, Json>) };
    if (/\$upstream/.test(JSON.stringify([entry.run, entry.server])))
      own.upstream = await upstreamUrl();
    if (entry.server !== null) own.server = (await serverOf(w, entry, own)).url;
    return own;
  };
  const serverOf = async (w: World, entry: Entry, own: Values): Promise<Running> => {
    const server = entry.server as Server;
    const log = `${w.dir} ${entry.log}`;
    const line = server.argv.join(" ");
    const now = servers.get(log);
    const alone = entry.run.by === "request" && entry.run.first === true;
    if (now?.line === line && !alone) return now.running;
    if (now !== undefined) {
      for (const [key, one] of sessions)
        if (key.startsWith(`${log} http`)) {
          sessions.delete(key);
          await (await one).close();
        }
      await (await now.running).stop();
    }
    const running = start(w, fill(server.argv, own), server.ready);
    servers.set(log, { line, running });
    return running;
  };

  const sessionOf = (w: World, entry: Entry, own: Values) => {
    if (entry.run.by !== "mcp") throw new Error(`${entry.id} is no MCP request`);
    const { run } = entry;
    const over = run.transport === "http" ? String(own.server) : JSON.stringify(run.argv);
    const key = `${w.dir} ${entry.log} ${over} ${JSON.stringify([entry.env, own.server])}`;
    const kept =
      sessions.get(key) ??
      (async () => {
        const client = new Client({ name: "engram-perf", version: "0" });
        if (run.transport === "http") {
          await client.connect(
            new StreamableHTTPClientTransport(new URL(String(own.server))) as never,
          );
          const close = () => client.close();
          closers.push(close);
          return { client, close };
        }
        const engramMcp = await start(w, fill(run.argv, own), undefined, fill(entry.env, own));
        // The SDK's stdio transport the other way round: it reads what the server writes.
        await Promise.race([
          client.connect(new StdioServerTransport(engramMcp.stdout, engramMcp.stdin)),
          engramMcp.failed,
        ]);
        const close = async () => {
          await client.close();
          await engramMcp.stop();
        };
        closers.push(close);
        return { client, close };
      })();
    sessions.set(key, kept);
    return kept;
  };

  const request = async (entry: Entry, own: Values): Promise<Asked> => {
    if (entry.run.by !== "request") throw new Error(`${entry.id} is no request`);
    const one = async () => {
      // Filled for each, so that an item sent twice has two ids.
      const { method, path, body, headers } = fill(entry.run, own) as typeof entry.run & {
        by: "request";
      };
      const url = new URL(String(own.server));
      const r = await fetch(`${url.origin}${path}`, {
        method,
        headers: { "content-type": "application/json", ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await r.text();
      return { text, code: r.status };
    };
    const all = await Promise.all(
      Array.from({ length: entry.run.together ?? 1 }, async () => one()),
    );
    const last = all.at(-1) as { text: string; code: number };
    const data = asData(last.text);
    return { ...last, data, refused: denied(data) };
  };

  const tool = async (client: Client, name: string, args: Record<string, Json>) => {
    type Said = {
      content: { text?: string }[];
      isError?: boolean;
      structuredContent?: Record<string, Json>;
    };
    const call = async (a: Record<string, Json>) =>
      (await client.callTool({ name, arguments: a })) as Said;
    const first = await call(args);
    return answerFields(first)?.outcome === "plan"
      ? call({ ...args, confirm: answerFields(first)?.confirm as Json })
      : first;
  };
  const mcp = async (w: World, entry: Entry, own: Values): Promise<Asked> => {
    if (entry.run.by !== "mcp") throw new Error(`${entry.id} is no MCP request`);
    const { client } = await sessionOf(w, entry, own);
    const { method, params, first = [] } = fill(entry.run, own);
    for (const f of first) await tool(client, f.name, f.arguments as Record<string, Json>);
    if (method === "initialize") {
      const data = {
        ...client.getServerVersion(),
        instructions: client.getInstructions(),
        capabilities: client.getServerCapabilities(),
      };
      return { text: JSON.stringify(data), data, refused: false, code: 0 };
    }
    if (method !== "tools/call") {
      const data = await client.request(
        { method, ...(params === undefined ? {} : { params }) } as never,
        ResultSchema.loose(),
      );
      return { text: JSON.stringify(data), data, refused: false, code: 0 };
    }
    const p = params as { name: string; arguments: Record<string, Json> };
    const r = await tool(client, p.name, p.arguments);
    return {
      text: r.content.map((c) => c.text ?? "").join("\n"),
      data: answerFields(r),
      refused: r.isError === true || denied(answerFields(r)),
      code: 0,
    };
  };

  return {
    values,
    /** Runs an entry once and answers what it gave, with what its log gained. */
    ask: async (w: World, entry: Entry): Promise<Asked> => {
      const own = await values(w, entry);
      const run = async (): Promise<Asked> => {
        if (entry.run.by === "request") return request(entry, own);
        if (entry.run.by === "mcp") return mcp(w, entry, own);
        const r = await command(w, entry, own, fill(entry.env, own));
        return { text: `${r.out}${r.err}`, data: asData(r.out), refused: false, code: r.code };
      };
      const { value, appended } = await gained(w, entry, run);
      return { ...value, appended };
    },
    close: async () => {
      for (const c of closers.splice(0).reverse()) await c().catch(() => undefined);
      for (const { running } of servers.values()) await (await running).stop();
      servers.clear();
      sessions.clear();
      await (await upstream)?.close();
      upstream = undefined;
    },
  };
}

/** Whether an answer is a deny, wherever its route or its call puts the decision. */
export function denied(answer: unknown): boolean {
  const { decision, event, block, isError } = (answer ?? {}) as {
    decision?: unknown;
    event?: { decision?: unknown };
    block?: unknown;
    isError?: unknown;
  };
  return decision === "deny" || event?.decision === "deny" || block === true || isError === true;
}

/** `start`, for the lifecycles: a process started as its entry says, and stopped. */
export const started = start;
export { uuidv7 };
