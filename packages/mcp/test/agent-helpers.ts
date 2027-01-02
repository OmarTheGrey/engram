// A workspace for the agent profile's tests (card E8.18): an in-memory log
// wrapped so delegated acts are attested (as openWorkspace wraps it), the
// fake store, the medium preset, ids from a counter, a fixed clock, and the
// generated client bound to the app in process. dana's three fixture
// memories in person:dana (ids 100 to 102) and one in team:x (id 103) are
// written by dana herself, source user.
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  type Db,
  type KeyProvider,
  loadPreset,
  type MemoryItem,
  migrate,
  openSqlite,
  type Policy,
} from "@engram/core";
import { createEngramClient, type EngramClient } from "@engram/sdk";
import {
  type AdoptionClock,
  type AudienceDirectory,
  attestingDb,
  createApp,
  workspaceOf,
} from "@engram/server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { expect } from "vitest";
import { answerFields } from "../src/agent/kit.ts";
import { createMcpServer, type McpOptions } from "../src/server.ts";
import { FIXTURE, id, NOW } from "./helpers.ts";

/** dana, a member of her person scope, team:x and org. */
export const DANA_X: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:x", "org"],
};
/** sam, another member of team:x and org. */
export const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam", "team:x", "org"],
};
export const TEAM_ITEM = id(103);

export function userItem(n: number, scope: string, content: string): MemoryItem {
  return {
    id: id(n),
    class: "semantic",
    scope,
    owner: "person:dana",
    content,
    provenance: {
      kind: "user",
      ref: "fixture",
      hash: `sha256:${"0".repeat(64)}`,
      actor: "person:dana",
    },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00.000Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

/**
 * The workspace, under `policy` (the medium preset unless given); with
 * `noninterference`, the opener's responses.noninterference (card GV31).
 */
export async function agentWorkspace(
  policy: Policy = loadPreset("medium"),
  options: {
    noninterference?: boolean;
    /** `store`: as engram serve --retrieval store builds its plane; absent, the served default, the text index (card GV67). */
    retrieval?: "store";
    keyProvider?: KeyProvider;
    /** Card GV6: as engram serve --guard-batch builds its plane. */
    guardBatch?: { max_wait_ms?: number; max_size?: number };
    /** Card GV7: the plane's timer, as engram mcp's opener injects performance.now; a fixed one here. */
    timer?: () => number;
    /** Card GV34: where memory_guard's audience ids resolve, as --audience-keys gives one. */
    audience?: AudienceDirectory;
    /** Card GV59e2: the log's database as the plane is given it, one that counts for a test. */
    wrap?: (raw: Db) => Db;
  } = {},
) {
  const raw = openSqlite(":memory:");
  migrate(raw);
  const db = attestingDb(options.wrap?.(raw) ?? raw);
  let n = 0;
  const newId = () => id(++n);
  const workspace = workspaceOf(
    {
      db,
      adapter: createFakeAdapter(),
      policy,
      newId,
      ...(options.retrieval === "store" ? {} : { retrieval: { pipeline: "index" as const } }),
      // Card GV52: a person scope's content sealed, as under erasure.mode shred.
      ...(options.keyProvider === undefined ? {} : { keyProvider: options.keyProvider }),
      // Card GV6: guards decided on one read snapshot and committed in a batch.
      ...(options.guardBatch === undefined ? {} : { commit: { batch: options.guardBatch } }),
      ...(options.timer === undefined ? {} : { timer: options.timer }),
    },
    {
      ...(options.noninterference === true ? { responses: { noninterference: true } } : {}),
      ...(options.audience === undefined ? {} : { audienceDirectory: options.audience }),
    },
  );
  const app = createApp(workspace, { port: 7313, now: () => NOW });
  const client = createEngramClient({
    baseUrl: "http://127.0.0.1:7313",
    fetch: async (request) => app.fetch(request),
  });
  const dana = { ...DANA_X, source: "user" as const };
  for (const [i, content] of FIXTURE.entries())
    await workspace.plane.write(dana, userItem(100 + i, "person:dana", content), NOW);
  await workspace.plane.write(dana, userItem(103, "team:x", "The team ships on Thursdays."), NOW);
  return { raw, db, workspace, app, client, newId };
}

export type AgentWorkspace = Awaited<ReturnType<typeof agentWorkspace>>;

/**
 * A workspace with a store (the fake one, dana's, adopted into person:dana)
 * and its background adoption built on a clock the test moves (card GV1's
 * follow-up): `advance` moves it; the loop is not started.
 */
export async function storeAgentWorkspace(): Promise<{
  ws: AgentWorkspace;
  advance: (ms: number) => void;
}> {
  const raw = openSqlite(":memory:");
  migrate(raw);
  const db = attestingDb(raw);
  let n = 0;
  const newId = () => id(++n);
  const adapter = createFakeAdapter();
  let t = 0;
  const clock: AdoptionClock = { now: () => t, every: () => () => undefined };
  const workspace = workspaceOf(
    {
      db,
      adapter,
      policy: loadPreset("medium"),
      newId,
      retrieval: { pipeline: "index" as const },
    },
    {
      store: { name: "fake", root: "", adapter, owner: "dana", scope: "person:dana" },
      adoption: { clock, now: () => NOW },
    },
  );
  const app = createApp(workspace, { port: 7313, now: () => NOW });
  const client = createEngramClient({
    baseUrl: "http://127.0.0.1:7313",
    fetch: async (request) => app.fetch(request),
  });
  return {
    ws: { raw, db, workspace, app, client, newId },
    advance: (ms) => {
      t += ms;
    },
  };
}

/** What one tool call answered. */
export interface Called {
  text: string;
  isError: boolean;
  /** The answer's fields, wherever the result carries them (kit.ts, answerFields). */
  structured: Record<string, unknown>;
}

/**
 * A result's fields, or an empty object when it has none. Every call of a
 * test passes here, so every tool is held to saying its answer once (card
 * GV59e2): structured content is there only as the text's own JSON.
 */
export function fieldsOf(r: {
  content: { text?: string }[];
  structuredContent?: unknown;
  _meta?: unknown;
}): Record<string, unknown> {
  if (r.structuredContent !== undefined)
    expect(r.content.map((c) => c.text ?? "").join("\n")).toBe(JSON.stringify(r.structuredContent));
  return answerFields(r) ?? {};
}

/** An MCP client on the agent profile as `actor`, with `options` added. */
export async function agentClient(
  ws: AgentWorkspace,
  actor: Actor = DANA_X,
  options: Partial<McpOptions> & { client?: EngramClient } = {},
) {
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  let tokens = 0;
  await createMcpServer({
    client: ws.client,
    actor,
    now: () => NOW,
    newId: ws.newId,
    tools: "agent",
    confirmToken: () => `token-${++tokens}`,
    ...options,
  }).connect(serverSide);
  const mcp = new Client({ name: "agent-test", version: "0" });
  await mcp.connect(clientSide);
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<Called> => {
    const r = (await mcp.callTool({ name, arguments: args })) as {
      content: { type: string; text?: string }[];
      isError?: boolean;
      structuredContent?: Record<string, unknown>;
      _meta?: Record<string, unknown>;
    };
    return {
      text: r.content.map((c) => c.text ?? "").join("\n"),
      isError: r.isError === true,
      structured: fieldsOf(r),
    };
  };
  /** A call that, when answered with a plan, is made again with its confirm token: the two calls of an irreversible act. */
  const act = async (
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<Called & { plan?: string }> => {
    const first = await call(name, args);
    if (first.structured.outcome !== "plan") return first;
    const done = await call(name, { ...args, confirm: first.structured.confirm });
    return { ...done, plan: String(first.structured.plan) };
  };
  return { mcp, call, act };
}

/**
 * An MCP client on the agent profile as `actor` that declares form
 * elicitation and answers every question with `answer` (card TW62); null
 * declares none. `asked` collects each question's message.
 */
export async function askingAgentClient(
  ws: AgentWorkspace,
  answer: "accept" | "decline" | null,
  actor: Actor = DANA_X,
  options: Partial<McpOptions> = {},
) {
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  let tokens = 0;
  await createMcpServer({
    client: ws.client,
    actor,
    now: () => NOW,
    newId: ws.newId,
    tools: "agent",
    confirmToken: () => `asked-${++tokens}`,
    ...options,
  }).connect(serverSide);
  const asked: string[] = [];
  const mcp = new Client(
    { name: "asking-test", version: "0" },
    answer === null ? {} : { capabilities: { elicitation: { form: {} } } },
  );
  if (answer !== null)
    mcp.setRequestHandler(ElicitRequestSchema, async (request) => {
      asked.push(String((request.params as { message?: string }).message));
      return answer === "accept"
        ? { action: "accept", content: { confirm: true } }
        : { action: "decline" };
    });
  await mcp.connect(clientSide);
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<Called> => {
    const r = (await mcp.callTool({ name, arguments: args })) as {
      content: { type: string; text?: string }[];
      isError?: boolean;
      structuredContent?: Record<string, unknown>;
      _meta?: Record<string, unknown>;
    };
    return {
      text: r.content.map((c) => c.text ?? "").join("\n"),
      isError: r.isError === true,
      structured: fieldsOf(r),
    };
  };
  return { mcp, call, asked };
}
