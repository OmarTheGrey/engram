// The entries that are called in process (Run.by `call`), made ready to be
// called (card GV59a): the Plane's methods, the kit, the AI SDK adapter, the
// pi extension and package, each store's operations and the work beside a
// call. `prepareCall` opens what the call needs, as a surface opens it, and
// hands back the call alone, so card GV59b's harness times the call and not
// its set-up; the tests make each one and look at the answer.
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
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
import { checkLogInChild } from "@engram/cli/tui/log-check";
import {
  type Adapter,
  catchUpTextIndex,
  clearTimeline,
  type Db,
  fillApprovals,
  fillOnOpen,
  fillStep,
  type MemoryItem,
  MIGRATIONS,
  migrate,
  openPostgres,
  openSqlite,
  recordDigest,
  recordPolicyNow,
  syncBeforeRead,
  timelineGap,
} from "@engram/core";
import { createKit } from "@engram/kit";
import { createEngramExtension } from "@engram/pi-extension";
import { registerFullCheck } from "@engram/pi-package/src/full-check.ts";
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
import { DANA, DANA_AGENT, fill, placesOf, served, type World } from "./world.ts";

/** A call made ready: what is timed, and what ends what it opened. */
export interface Prepared {
  /** Done before each call, untimed: what one round of it uses up. */
  ready?(): Promise<void>;
  call(): Promise<unknown>;
  /** What the call left, looked at untimed, for one that answers nothing. */
  after?(): unknown;
  close(): void | Promise<void>;
}

const now = () => new Date().toISOString();
type Method = (...args: unknown[]) => unknown;

/** The world's workspace on one of its logs, opened as a surface opens it. */
export function opened(w: World, log: Log = "main", more: Partial<WorkspaceOptions> = {}) {
  const workspace = openWorkspace({
    ...placesOf(w, log),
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
  if (name === "fake")
    return [createFakeAdapter({ survey: { stamps: new Map(), reads: [] } }), nothing];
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

/** The opening of a workspace alone; what the last one opened is closed before the next. */
function openedOnce(w: World, log: Log): Prepared {
  let last: ReturnType<typeof opened> | undefined;
  return {
    ready: async () => last?.close(),
    call: async () => {
      last = opened(w, log);
      return { opened: true };
    },
    close: () => last?.close(),
  };
}

/** `fill` on the world's log with the approval queue's tables as its migration leaves them: empty, all its events to go over. */
function unfilled(w: World, fill: (db: Db) => unknown): Prepared {
  const ws = opened(w);
  const { db } = ws.deps;
  db.exec("DELETE FROM approval_events");
  db.exec("DELETE FROM former_contents");
  db.exec("DELETE FROM approval_fill");
  db.exec("UPDATE projection_head SET approvals = NULL");
  db.exec(
    "INSERT INTO approval_fill (k, item_id, seq, upto) SELECT 0, '', -1, max(seq) FROM events",
  );
  return { call: async () => fill(db), close: () => ws.close() };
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
    return {
      call: async () => adoption?.tick(),
      after: () => adoption?.stats(),
      close: () => ws.close(),
    };
  },
  "background adoption#first": (w) => {
    const ws = opened(w, "main", { db: String(w.values.unseenDb) });
    const adoption = backgroundAdoption(ws, { now });
    return {
      call: async () => adoption?.tick(),
      after: () => ({ ...adoption?.stats(), adopted: ws.plane.events().length }),
      close: () => ws.close(),
    };
  },
  "retention sweep": (w) => {
    const ws = opened(w);
    return { call: () => ws.plane.retain(DANA, DANA.id, now()), close: () => ws.close() };
  },
  "decision export": (w) => {
    const ws = opened(w);
    const file = join(w.dir, "out", "decisions.jsonl");
    const sinks = openSinks({ jsonl: file });
    const decisions = startExport(ws.deps.db, sinks);
    return {
      ready: async () => {
        await ws.plane.guard(DANA, { question: "When does the release freeze start?", at: now() });
      },
      call: async () => decisions.flush(),
      after: () => ({ lines: readFileSync(file, "utf8").trim().split("\n").length }),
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
  "approval tables filled at open": (w) =>
    unfilled(w, (db) => {
      const end = performance.now() + 150;
      return fillApprovals(db, { more: () => performance.now() < end });
    }),
  "approval tables filled at open#whole": (w) => unfilled(w, (db) => fillApprovals(db)),
  "approval tables filled beside a server": (w) =>
    unfilled(w, (db) => fillApprovals(db, { pages: 1, rows: 100 })),
  "timeline's tables, filled at open": (w) => {
    const ws = opened(w);
    const { db } = ws.deps;
    clearTimeline(db);
    const was = timelineGap(db);
    return {
      call: async () => fillOnOpen(db, () => performance.now()),
      after: () => ({ moved: JSON.stringify(timelineGap(db)) !== JSON.stringify(was) }),
      close: () => ws.close(),
    };
  },
  "timeline's tables, filled behind the answers": (w) => {
    const ws = opened(w);
    const { db } = ws.deps;
    clearTimeline(db);
    const was = timelineGap(db);
    return {
      call: async () => fillStep(db, () => performance.now()),
      after: () => ({ moved: JSON.stringify(timelineGap(db)) !== JSON.stringify(was) }),
      close: () => ws.close(),
    };
  },
  "migrations at open": (w) => {
    // The world's log with its last migration undone: what that made is dropped, and its record.
    const at = String(w.values.db);
    const db = at.startsWith("postgres") ? openPostgres(at) : openSqlite(at);
    const last = MIGRATIONS.at(-1) as (typeof MIGRATIONS)[number];
    const made = [...JSON.stringify(last.up).matchAll(/CREATE TABLE (\w+)/g)].map((m) => m[1]);
    // A column it added goes with it, and what it then wrote in it; nothing else may change what was there.
    const text = JSON.stringify(last.up);
    const added = [...text.matchAll(/ALTER TABLE (\w+) ADD COLUMN (\w+)/g)];
    const rest = added.reduce(
      (t, [whole, table, column]) =>
        t.replaceAll(whole, "").replaceAll(`UPDATE ${table} SET ${column} `, ""),
      text,
    );
    if (/ALTER|DROP|UPDATE/.test(rest))
      throw new Error(`migration ${last.id} changes what was there: say here how it is undone`);
    for (const c of new Set(added.map(([, table, column]) => `${table} DROP COLUMN ${column}`)))
      db.exec(`ALTER TABLE ${c}`);
    for (const table of new Set(made)) db.exec(`DROP TABLE ${table}`);
    // Postgres' part of a migration may make functions, which it then makes again.
    if (db.dialect === "postgres")
      for (const [, name] of JSON.stringify(last.up).matchAll(/CREATE FUNCTION (\w+)/g))
        db.exec(`DROP FUNCTION IF EXISTS ${name} CASCADE`);
    db.exec(`DELETE FROM schema_migrations WHERE id = ${last.id}`);
    return { call: async () => migrate(db), close: () => db.close() };
  },
  "migrations at open#current": (w) => {
    const ws = opened(w);
    return { call: async () => migrate(ws.deps.db), close: () => ws.close() };
  },
  "workspace opened": (w) => openedOnce(w, "main"),
  "workspace opened#shred": (w) => openedOnce(w, "shred"),
  "terminal log check": (w) => ({
    call: () =>
      checkLogInChild({
        ...{ db: String(w.values.db), cwd: w.dir, home: String(w.values.home), env: w.env },
      }),
    close: () => undefined,
  }),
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
async function pi(
  name: string,
  input: Json | undefined,
  w: World,
  first: readonly { name: string; arguments: Json }[] = [],
): Promise<Prepared & { registered: number }> {
  if (name === "load") {
    // A session's start: the package opens the workspace and registers everything, and nothing else.
    const loaded: Awaited<ReturnType<typeof pi>>[] = [];
    return {
      registered: 0,
      call: async () => {
        loaded.push(await pi("context", { messages: [] }, w));
      },
      after: () => ({ registered: loaded.at(-1)?.registered }),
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
  registerFullCheck(host as never, { workspace: ws, actor: DANA, mirror: () => undefined, now });
  // The mails a voice is learned from are words the person typed in the session.
  const typed = (SAMPLES as { text: string }[]).map((s) => ({
    type: "message",
    message: { role: "user", content: s.text },
  }));
  // A person who is shown the first question and types nothing.
  const ui = {
    notify: () => undefined,
    setStatus: () => undefined,
    setWidget: () => undefined,
    input: async () => undefined,
    editor: async () => undefined,
  };
  const ctx = {
    ...{ hasUI: true, cwd: w.dir, ui, model: { provider: "scripted", id: "model" } },
    sessionManager: { getBranch: () => typed },
  };
  const close = () => ws.close();
  for (const [i, one] of first.entries())
    await tools
      .get(one.name)
      ?.execute(`first-${i}`, fill(one.arguments, w.values), undefined, undefined, ctx);
  const registered = tools.size + handlers.size + commands.size;
  const tool = tools.get(name);
  if (tool !== undefined)
    return {
      registered,
      call: async () => tool.execute("t1", input, undefined, undefined, ctx),
      close,
    };
  const command = commands.get(name);
  if (command !== undefined)
    return { registered, call: async () => command.handler(input, ctx), close };
  // The package's own handler of this one is the workspace's close.
  if (name === "session_shutdown")
    return { registered, call: async () => ws.close(), close: () => undefined };
  const handler = handlers.get(name);
  if (handler === undefined) throw new Error(`pi: nothing is registered as ${name}`);
  return {
    registered,
    call: async () => handler(input, ctx),
    // These two change what they are handed and answer nothing.
    ...(name.startsWith("session_before") ? { after: () => input } : {}),
    close,
  };
}

/** Opens what an entry's call needs on a world and hands back the call; throws for one that is not called in process. */
export async function prepareCall(
  entry: Entry,
  w: World,
  /** For a store's operation: how many records its store holds, the one it is asked about among them. */
  records = 1,
): Promise<Prepared> {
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
    // The record the operation is asked about, written after the others.
    const write = STORE_OPERATIONS.write?.args[0] as Json;
    for (let i = 1; i < records; i++)
      await adapter.write({
        ...(fill(write, w.values) as unknown as MemoryItem),
        content: `Seeded record ${i}.`,
      } as MemoryItem);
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
  if (surface === "pi") return pi(name.split("#")[0] as string, args()[0], w, run.first);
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
