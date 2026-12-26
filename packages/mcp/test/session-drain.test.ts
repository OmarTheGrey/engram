// Card GV34's recheck: a call still running when its HTTP session ends gets
// its answer. The transport was closed at once and the pending reply dropped,
// so a client waited for ever on a write that had committed, and one that
// sent it again stored it twice. For each way the server ends a session (its
// credential changed in its file, evicted past the cap, idle), and for a read
// and a write, held after the plane answered: the session takes no new
// request, the running call is answered, the write is stored once, and the
// transport then closes. A call whose wait ran out (the timer injected) is
// told its outcome is not known, by its own id, never that it failed.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Actor } from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import { createKey, openCredentials } from "@engram/server";
import { afterEach, describe, expect, it } from "vitest";
import { createMcpServer } from "../src/server.ts";
import {
  HTTP_DRAIN_MS,
  type HttpListening,
  type HttpSessionOptions,
  OUTCOME_UNKNOWN,
  serveHttp,
} from "../src/transports.ts";
import { DANA, id, NOW, testWorkspace, textOf } from "./helpers.ts";

const NOTE = "tea at four";
const CALLS = {
  read: { name: "memory_read", arguments: { query: "release freeze" } },
  write: { name: "memory_write", arguments: { scope: "person:dana", content: NOTE } },
};
const ENDS = ["credential", "evicted", "idle"] as const;
const IDLE_MS = 60_000;

const listening: HttpListening[] = [];
const dirs: string[] = [];
afterEach(async () => {
  for (const s of listening.splice(0)) await s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** The server over a client whose answers can be held after the plane has decided. */
async function served(options: HttpSessionOptions = {}) {
  const ws = await testWorkspace();
  const dir = mkdtempSync(join(tmpdir(), "engram-mcp-drain-"));
  dirs.push(dir);
  const keys = join(dir, "keys.json");
  const actor = { ...DANA, source: "model" as const };
  const made = createKey(keys, {
    actor: actor as never,
    expires: "2099-01-01T00:00:00.000Z",
    now: NOW,
  });
  const credentials = openCredentials({ keys }, (p) => p);
  if (credentials === undefined) throw new Error("no credentials");
  let hold = false;
  let release = () => {};
  const gate = new Promise<void>((open) => {
    release = open;
  });
  let holding = () => {};
  /** Resolves once the plane has answered a held call. */
  const decided = new Promise<void>((done) => {
    holding = done;
  });
  const client = createEngramClient({
    baseUrl: "http://127.0.0.1:7313",
    fetch: async (request) => {
      const answer = await ws.app.fetch(request);
      if (hold) {
        hold = false;
        holding();
        await gate;
      }
      return answer;
    },
  });
  let n = 700;
  let closed = 0;
  const clock = { ms: 1_000_000 };
  const server = await serveHttp(
    (a?: Actor) => {
      const s = createMcpServer({ client, actor: a ?? DANA, now: () => NOW, newId: () => id(++n) });
      s.onclose = () => {
        closed++;
      };
      return s;
    },
    {
      port: 0,
      auth: { credentials },
      maxSessions: 1,
      idleMs: IDLE_MS,
      now: () => clock.ms,
      clock: () => NOW,
      ...options,
    },
  );
  listening.push(server);
  const post = async (body: object, session?: string) => {
    const r = await fetch(server.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${made.key}`,
        "mcp-protocol-version": "2025-06-18",
        ...(session === undefined ? {} : { "mcp-session-id": session }),
      },
      body: JSON.stringify(body),
    });
    const text = await r.text();
    return {
      status: r.status,
      session: r.headers.get("mcp-session-id") ?? "",
      body: JSON.parse(text === "" ? "{}" : text) as {
        id?: number;
        result?: unknown;
        error?: { message: string };
      },
    };
  };
  const connect = async () => {
    const params = {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "t", version: "0" },
    };
    const r = await post({ jsonrpc: "2.0", id: 1, method: "initialize", params });
    expect(r.status).toBe(200);
    return r.session;
  };
  const list = (session: string) => post({ jsonrpc: "2.0", id: 2, method: "tools/list" }, session);
  return {
    post,
    connect,
    list,
    release: () => release(),
    decided,
    closed: () => closed,
    /** How many writes of the note the log holds. */
    stored: () =>
      ws.workspace.plane.events().filter((e) => e.op === "write" && e.item?.content === NOTE)
        .length,
    /** Sends `call` under `session` and waits until the plane has answered it, its reply held. */
    async start(session: string, call: object) {
      hold = true;
      const reply = post({ jsonrpc: "2.0", id: 9, method: "tools/call", params: call }, session);
      await decided;
      return reply;
    },
    /** Ends `session` as `how` says, and returns what its next request is told. */
    async endBy(how: (typeof ENDS)[number], session: string) {
      if (how === "credential") {
        const file = JSON.parse(readFileSync(keys, "utf8")) as { keys: { actor: object }[] };
        for (const k of file.keys) k.actor = { ...actor, memberships: ["person:dana", "team:x"] };
        writeFileSync(keys, JSON.stringify(file));
      } else if (how === "evicted") await connect();
      else clock.ms += IDLE_MS + 1;
      return list(session);
    },
  };
}

describe("a call running when its HTTP session ends (card GV34)", () => {
  for (const how of ENDS)
    for (const op of ["read", "write"] as const)
      it(`${how}: a slow ${op} is answered, once, and the session takes nothing new`, async () => {
        const s = await served();
        const session = await s.connect();
        // Not awaited: wrapped, so the pending reply is not waited for here.
        const running = {
          reply: undefined as unknown as Promise<Awaited<ReturnType<typeof s.post>>>,
        };
        await new Promise<void>((begun) => {
          running.reply = s.start(session, CALLS[op]);
          void s.decided.then(begun);
        });
        const next = await s.endBy(how, session);
        expect(next.status).toBe(404);
        expect(next.body.error?.message).toMatch(/Session (ended|evicted|expired)/);
        expect(s.closed(), "the transport waits for the call").toBe(0);
        s.release();
        const answered = await running.reply;
        expect(answered.status).toBe(200);
        expect(answered.body.id).toBe(9);
        expect(answered.body.error).toBeUndefined();
        expect((answered.body.result as { isError?: boolean }).isError).not.toBe(true);
        expect(textOf(answered.body.result)).toContain(op === "read" ? "Friday" : "stored");
        expect(s.stored()).toBe(op === "write" ? 1 : 0);
        for (let i = 0; i < 100 && s.closed() === 0; i++) await new Promise((r) => setImmediate(r));
        expect(s.closed(), "then closes").toBe(1);
      });

  it("a call given up when the wait runs out is told its outcome is not known, by its id, and its write is stored once", async () => {
    const timers: { ms: number; fire: () => void }[] = [];
    const s = await served({
      timers: {
        setTimeout: (fire, ms) => timers.push({ ms, fire }),
        clearTimeout: () => {},
      },
    });
    const session = await s.connect();
    const reply = s.start(session, CALLS.write);
    await s.decided;
    expect((await s.endBy("credential", session)).status).toBe(404);
    expect(timers.map((t) => t.ms)).toEqual([HTTP_DRAIN_MS]);
    timers[0]?.fire();
    const given = await reply;
    expect(given.body.id).toBe(9);
    expect(given.body.error?.message).toBe(OUTCOME_UNKNOWN);
    expect(OUTCOME_UNKNOWN).not.toMatch(/fail/);
    expect(s.closed()).toBe(1);
    s.release();
    expect(s.stored()).toBe(1);
  });

  it("a session with nothing running closes at once, and no timer is armed", async () => {
    let armed = 0;
    const s = await served({
      timers: { setTimeout: () => ++armed, clearTimeout: () => {} },
    });
    const session = await s.connect();
    expect((await s.endBy("credential", session)).status).toBe(404);
    expect([s.closed(), armed]).toEqual([1, 0]);
  });
});
