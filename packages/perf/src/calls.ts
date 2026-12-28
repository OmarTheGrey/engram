// The entries that are called in process (Run.by `call`), made ready to be
// called (card GV59a): the Plane's methods, the kit, the AI SDK adapter, the
// pi extension and package, each store's operations and the work beside a
// call. `prepareCall` opens what the call needs, as a surface opens it, and
// hands back the call alone, so card GV59b's harness times the call and not
// its set-up; the tests make each one and look at the answer.
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  createFakeAdapter,
  createFilesAdapter,
  createHashingEmbedder,
  createLettaAdapter,
  createMcpMemoryAdapter,
  createMem0Adapter,
} from "@engram/adapters";
import { engramMemory } from "@engram/ai-sdk";
import { uuidv7 } from "@engram/cli";
import {
  type Adapter,
  catchUpTextIndex,
  type MemoryItem,
  MIGRATIONS,
  migrate,
  openSqlite,
  recordDigest,
  recordPolicyNow,
  syncBeforeRead,
} from "@engram/core";
import { createKit } from "@engram/kit";
import { createEngramExtension } from "@engram/pi-extension";
import { registerInterview } from "@engram/pi-package/src/interview.ts";
import { registerVoice } from "@engram/pi-package/src/voice.ts";
import {
  backgroundAdoption,
  openCredentials,
  openSinks,
  openWorkspace,
  startExport,
  storeOwner,
  type WorkspaceOptions,
  watchMemberships,
} from "@engram/server";
import type { Entry, Json, Log } from "./entry.ts";
import { STORE_OPERATIONS } from "./spec/library.ts";
import { SAMPLES } from "./spec/routes.ts";
import { DANA, DANA_AGENT, fill, LOGS, served, type World } from "./world.ts";

/** A call made ready: what is timed, and what ends what it opened. */
export interface Prepared {
  call(): Promise<unknown>;
  close(): void | Promise<void>;
}

const now = () => new Date().toISOString();
type Method = (...args: unknown[]) => unknown;

/** The world's workspace on one of its logs, opened as a surface opens it. */
export function opened(w: World, log: Log = "main", more: Partial<WorkspaceOptions> = {}) {
  const workspace = openWorkspace({
    ...fill(LOGS[log], w.values),
    ...{ owner: "dana", cwd: w.dir, home: String(w.values.home), env: w.env },
    newId: () => uuidv7(),
    governance: { now },
    ...more,
  });
  workspace.open();
  return workspace;
}

/** A store by the name its entries have, and what closes it. */
async function store(name: string, w: World): Promise<[Adapter, () => void]> {
  const nothing = () => undefined;
  const memfs = join(w.dir, "out", "memfs");
  if (name === "fake") return [createFakeAdapter(), nothing];
  if (name === "files")
    return [createFilesAdapter({ root: String(w.values.mem), owner: "dana" }), nothing];
  if (name === "mem0")
    return [
      await createMem0Adapter({ embedder: createHashingEmbedder(), dbPath: ":memory:" }),
      nothing,
    ];
  if (name === "mcp-memory") {
    const file = join(w.dir, "out", "memory.jsonl");
    return [createMcpMemoryAdapter({ file, owner: "dana" }), nothing];
  }
  mkdirSync(memfs, { recursive: true });
  if (name === "letta") return [await createLettaAdapter({ root: memfs }), nothing];
  const ws = opened(w, "shred", name === "sealed letta" ? { store: "letta", root: memfs } : {});
  if (ws.store === null) throw new Error(`${name}: the workspace opened no store`);
  return [ws.store.adapter, () => ws.close()];
}

/** The work beside a call, by its entry's name: each opens what it needs and hands back one round of it. */
const TASKS: Readonly<Record<string, (w: World) => Promise<Prepared> | Prepared>> = {
  "sync before a read": (w) => {
    const ws = opened(w);
    const held = ws.store;
    if (held === null) throw new Error("the world has no store");
    const request = {
      reader: DANA,
      sweep: [held.scope],
      store: { deps: ws.deps, scope: held.scope, owner: storeOwner(held.owner) },
    };
    return {
      call: () => syncBeforeRead(ws.plane, { ...request, now: now() }),
      close: () => ws.close(),
    };
  },
  "sync before a read#changed": async (w) => {
    const ready = await (TASKS["sync before a read"] as (w: World) => Prepared)(w);
    await ready.call();
    appendFileSync(join(String(w.values.mem), "note_0.md"), "\nEdited since.\n");
    return ready;
  },
  "background adoption": async (w) => {
    const ws = opened(w);
    const adoption = backgroundAdoption(ws, { now });
    await adoption?.tick();
    return { call: async () => adoption?.tick(), close: () => ws.close() };
  },
  "background adoption#first": (w) => {
    const ws = opened(w, "main", { db: join(w.dir, "out", "unseen.db") });
    const adoption = backgroundAdoption(ws, { now });
    return { call: async () => adoption?.tick(), close: () => ws.close() };
  },
  "retention sweep": (w) => {
    const ws = opened(w);
    return { call: () => ws.plane.retain(DANA, DANA.id, now()), close: () => ws.close() };
  },
  "decision export": (w) => {
    const ws = opened(w);
    const sinks = openSinks({ jsonl: join(w.dir, "out", "decisions.jsonl") });
    const decisions = startExport(ws.deps.db, sinks);
    return {
      call: async () => {
        await ws.plane.guard(DANA, { question: "When does the release freeze start?", at: now() });
        decisions.flush();
      },
      close: async () => {
        await decisions.close();
        ws.close();
      },
    };
  },
  "membership watch": async (w) => {
    const ws = opened(w);
    const credentials = openCredentials({ keys: String(w.values.keys) }, (p) => p);
    if (credentials === undefined) throw new Error("the world's key file opened no credentials");
    const watch = watchMemberships(ws, credentials, { now });
    await watch?.check();
    return { call: async () => watch?.check(), close: () => ws.close() };
  },
  "text index built at open": (w) => {
    const ws = opened(w);
    const { db } = ws.deps;
    db.exec("DELETE FROM item_text");
    db.exec("DELETE FROM item_text_rows");
    return { call: async () => catchUpTextIndex(db), close: () => ws.close() };
  },
  "migrations at open": (w) => {
    const db = openSqlite(join(w.dir, "out", "older.db"));
    migrate(db, MIGRATIONS.slice(0, -1));
    return { call: async () => migrate(db), close: () => db.close() };
  },
  "migrations at open#current": (w) => {
    const ws = opened(w);
    return { call: async () => migrate(ws.deps.db), close: () => ws.close() };
  },
  "policy recorded at open": (w) => {
    const ws = opened(w);
    const recorder = DANA.id;
    return {
      call: async () =>
        recordPolicyNow(ws.deps.db, {
          policy: ws.policy,
          recorder,
          at: now(),
          newId: () => uuidv7(),
        }),
      close: () => ws.close(),
    };
  },
};

/** What the pi extension and the pi package register, on a stand-in for pi over the world. */
async function pi(name: string, input: Json | undefined, w: World): Promise<Prepared> {
  if (name === "load") {
    // A session's start: the package opens the workspace and registers everything, and nothing else.
    const loaded: Prepared[] = [];
    return {
      call: async () => {
        loaded.push(await pi("context", { messages: [] }, w));
      },
      close: async () => {
        for (const one of loaded) await one.close();
      },
    };
  }
  const ws = opened(w);
  const tools = new Map<string, { execute: Method }>();
  const handlers = new Map<string, Method>();
  const commands = new Map<string, { handler: Method }>();
  const host = {
    registerTool: (t: { name: string; execute: Method }) => tools.set(t.name, t),
    registerCommand: (command: string, c: { handler: Method }) => commands.set(command, c),
    on: (event: string, h: Method) => handlers.set(event, h),
    appendEntry: () => undefined,
    getAllTools: () => [...tools.values()],
  };
  const { db, adapter } = ws.deps;
  await createEngramExtension({
    ...{ db, adapter, policy: ws.policy, actor: DANA },
    ...{ twinAnswer: true, voice: true, recall: true },
    guard: { deadline_ms: 1000, retrieval: "index" },
  })(host as never);
  const deps = { plane: ws.plane, db, actor: DANA, mirror: () => undefined, now };
  registerInterview(host as never, { ...deps, newId: () => uuidv7() });
  registerVoice(host as never, deps);
  // The mails a voice is learned from are words the person typed in the session.
  const typed = (SAMPLES as { text: string }[]).map((s) => ({
    type: "message",
    message: { role: "user", content: s.text },
  }));
  // A person who is shown the first question and types nothing.
  const ui = {
    notify: () => undefined,
    setWidget: () => undefined,
    input: async () => undefined,
    editor: async () => undefined,
  };
  const ctx = {
    ...{ hasUI: true, cwd: w.dir, ui, model: { provider: "scripted", id: "model" } },
    sessionManager: { getBranch: () => typed },
  };
  const close = () => ws.close();
  const tool = tools.get(name);
  if (tool !== undefined)
    return { call: async () => tool.execute("t1", input, undefined, undefined, ctx), close };
  const command = commands.get(name);
  if (command !== undefined) return { call: async () => command.handler(input, ctx), close };
  // The package's own handler of this one is the workspace's close.
  if (name === "session_shutdown") return { call: async () => ws.close(), close: () => undefined };
  const handler = handlers.get(name);
  if (handler === undefined) throw new Error(`pi: nothing is registered as ${name}`);
  return { call: async () => handler(input, ctx), close };
}

/** Opens what an entry's call needs on a world and hands back the call; throws for one that is not called in process. */
export async function prepareCall(entry: Entry, w: World): Promise<Prepared> {
  const { run, surface, name } = entry;
  if (run.by !== "call") throw new Error(`${entry.id} is not called in process`);
  if (surface === "task") {
    const task = TASKS[name];
    if (task === undefined) throw new Error(`${entry.id}: no way to run it in calls.ts`);
    return task(w);
  }
  if (surface === "store") {
    const [from = "", operation = ""] = name.split("/");
    const [adapter, close] = await store(from, w);
    // The record the operation is asked about, written first.
    const write = STORE_OPERATIONS.write?.args[0] as Json;
    const ref = await adapter.write(fill(write, w.values) as unknown as MemoryItem);
    const stored = (await adapter.read(ref)) as MemoryItem;
    const values = {
      ...w.values,
      ref: ref as unknown as Json,
      digest: recordDigest(stored),
      stored: stored as unknown as Json,
    };
    const method = (adapter as unknown as Record<string, Method>)[operation];
    if (method === undefined) throw new Error(`${entry.id}: ${from} has no ${operation}`);
    return {
      call: async () => method.apply(adapter, [...(fill(run.args, values) as readonly Json[])]),
      close,
    };
  }
  const args = () => fill(run.args, w.values) as readonly Json[];
  if (surface === "pi") return pi(name, args()[0], w);
  if (surface === "plane") {
    const ws = opened(w, entry.log);
    const plane = ws.plane as unknown as Record<string, Method>;
    return { call: async () => plane[name]?.(...args()), close: () => ws.close() };
  }
  if (surface !== "kit" && surface !== "ai-sdk")
    throw new Error(`${entry.id}: no way to call it in calls.ts`);
  const app = served(w, now, entry.log);
  const options = { client: app.client, actor: DANA_AGENT, now, newId: () => uuidv7() };
  const [method_ = "", built] = name.split("#");
  const path = method_.split(".");
  const guard = { deadline_ms: 1000 };
  let at: unknown =
    surface === "kit"
      ? createKit(built === "guard" ? { ...options, guard } : options)
      : engramMemory({
          ...options,
          namespace: "person:dana",
          ...(built === "read" ? {} : { guard }),
        });
  for (const key of path) at = (at as Record<string, unknown>)[key];
  const method = (typeof at === "function" ? at : (at as { execute: Method }).execute) as Method;
  return { call: async () => method(...args()), close: app.close };
}

/** The tasks this file can run, by name: the inventory's test holds them to its entries. */
export const RUNNABLE_TASKS: readonly string[] = Object.keys(TASKS);
