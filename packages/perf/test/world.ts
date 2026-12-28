// The examples run in this process (card GV59a): each entry's own call on a
// prepared world, by the surface's own code (the CLI's `run`, the served
// app's fetch, an MCP client, the Plane), so an example no one could run is
// found here and not by card GV59b's harness, which runs the same entries in
// processes and over sockets and times them. Nothing here is timed.
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { uuidv7 } from "@engram/cli";
import { mcpExtraTools } from "@engram/cli/mcp-tools";
import { createMcpServer } from "@engram/mcp";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Entry, Json } from "../src/entry.ts";
import {
  DANA_AGENT,
  engram,
  fill,
  LOGS,
  prepareWorld,
  REPO,
  served,
  type Values,
  type World,
} from "../src/world.ts";

export const clock = () => new Date().toISOString();
const folders: string[] = [];

/** A prepared world in a temporary folder. */
export async function world(): Promise<World> {
  const dir = mkdtempSync(join(tmpdir(), "engram-perf-"));
  folders.push(dir);
  return prepareWorld(dir);
}

/** A copy of a world, its paths moved with it: what an entry that uses something up runs on. */
export function copy(of: World): World {
  const dir = mkdtempSync(join(tmpdir(), "engram-perf-"));
  folders.push(dir);
  cpSync(of.dir, dir, { recursive: true });
  const move = <T>(v: T): T =>
    JSON.parse(
      JSON.stringify(v).replaceAll(
        JSON.stringify(of.dir).slice(1, -1),
        JSON.stringify(dir).slice(1, -1),
      ),
    ) as T;
  return { ...of, dir, env: move(of.env), values: move(of.values) };
}

/**
 * The worlds a test file's entries run on: one that uses nothing up shares a
 * world with the others like it, as a harness samples it; any other has a
 * copy of its own, with what it needs run first.
 */
export function worlds() {
  let base: World;
  let shared: World;
  return {
    start: async () => {
      base = await world();
      shared = copy(base);
    },
    on: async (entry: Entry): Promise<World> => {
      if (!entry.fresh && entry.before.length === 0) return shared;
      const w = copy(base);
      await before(w, entry);
      return w;
    },
  };
}

export function removeWorlds(): void {
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
}

/** Runs what an entry says to run first. */
async function before(w: World, entry: Entry): Promise<void> {
  for (const argv of entry.before) {
    const r = await engram(w, fill(argv, w.values));
    if (r.code !== 0) throw new Error(`before ${entry.id}: engram ${argv.join(" ")}: ${r.err}`);
  }
}

/** Runs a command entry in this process: its exit code and what it said. */
export async function command(w: World, entry: Entry, values: Values = w.values) {
  if (entry.run.by !== "process") throw new Error(`${entry.id} is no command`);
  const { argv, stdin } = fill(entry.run, values);
  const text =
    stdin === undefined ? undefined : typeof stdin === "string" ? stdin : JSON.stringify(stdin);
  return engram(w, argv, {
    // Doctor's store probes open Mem0 and a git repository: its own tests run them.
    doctorProbes: {
      "adapter mem0": async () => ["ok", "not probed here"],
      "adapter letta": async () => ["ok", "not probed here"],
    },
    ...(text === undefined ? {} : { stdin: Readable.from([text]) }),
  });
}

/** An MCP session on one of the world's logs as dana, with the CLI's tools, for one profile and its flags. */
export async function mcp(
  w: World,
  profile: "agent" | "c7",
  flags: readonly string[],
  log: Entry["log"],
) {
  const app = served(w, clock, log);
  const io = {
    out: () => undefined,
    err: () => undefined,
    cwd: w.dir,
    home: join(w.dir, "home"),
    now: clock,
    newId: () => uuidv7(),
    env: w.env,
    nodeVersion: process.versions.node,
    repo: REPO,
    doctorProbes: {
      "adapter mem0": async () => ["ok", "not probed here"] as ["ok", string],
      "adapter letta": async () => ["ok", "not probed here"] as ["ok", string],
    },
  };
  const [there, here] = InMemoryTransport.createLinkedPair();
  await createMcpServer({
    client: app.client,
    actor: DANA_AGENT,
    now: clock,
    newId: () => uuidv7(),
    tools: profile,
    supersede: flags.includes("--supersede"),
    whyNot: flags.includes("--why-not"),
    review: flags.includes("--review"),
    ...(profile === "agent"
      ? {
          extraTools: mcpExtraTools({
            io,
            flags: { ...fill(LOGS[log], w.values), owner: "dana" },
            allowPaths: [w.dir],
          }),
        }
      : {}),
  }).connect(there);
  const client = new Client({ name: "engram-perf", version: "0" });
  await client.connect(here);
  const close = async () => {
    await client.close();
    app.close();
  };
  /** Asks what an entry asks, twice when it answers with a plan. */
  const ask = async (
    entry: Entry,
  ): Promise<{ text: string; refused: boolean; answer: unknown }> => {
    if (entry.run.by !== "mcp") throw new Error(`${entry.id} is no MCP call`);
    const { method, params } = fill(entry.run, w.values);
    const p = (params ?? {}) as Record<string, Json>;
    if (method !== "tools/call") {
      const answer = await (method === "initialize"
        ? Promise.resolve(client.getServerVersion())
        : method === "tools/list"
          ? client.listTools()
          : method === "resources/list"
            ? client.listResources()
            : method === "resources/templates/list"
              ? client.listResourceTemplates()
              : method === "resources/read"
                ? client.readResource(p as { uri: string })
                : method === "prompts/list"
                  ? client.listPrompts()
                  : client.getPrompt(p as { name: string }));
      return { text: JSON.stringify(answer), refused: answer === undefined, answer };
    }
    const call = async (args: Record<string, Json>) =>
      (await client.callTool({ name: String(p.name), arguments: args })) as {
        content: { text?: string }[];
        isError?: boolean;
        structuredContent?: Record<string, Json>;
      };
    const args = p.arguments as Record<string, Json>;
    let r = await call(args);
    if (r.structuredContent?.outcome === "plan")
      r = await call({ ...args, confirm: r.structuredContent.confirm as Json });
    return {
      text: r.content.map((c) => c.text ?? "").join("\n"),
      refused: r.isError === true,
      answer: r.structuredContent,
    };
  };
  return { ask, close };
}
