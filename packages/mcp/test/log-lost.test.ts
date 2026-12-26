// The second review of card GV21, over MCP: an agent told to "retry once" after
// a commit whose answer never came stored a memory a second time, under a new
// id, since each call mints its own. The `next:` line of a log that could not
// answer is chosen by the error's code: look for what the call did first, then
// make only what is missing; and through a server another one deposed, never
// again. The loss is made at the log's transaction, as the Postgres transport
// throws it (packages/server/test/log-lost.test.ts cuts the wire itself).
import { type Db, DbConnectionLostError, LeaseLostError } from "@engram/core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { createMcpServer } from "../src/server.ts";
import { type AgentWorkspace, agentClient, agentWorkspace, DANA_X } from "./agent-helpers.ts";
import { id, NOW } from "./helpers.ts";

const FACT = { scope: "person:dana", content: "The pager rotates on Fridays." };

const events = (ws: AgentWorkspace) =>
  Number(ws.raw.prepare("SELECT count(*) AS n FROM events").get()?.n);
const stored = (ws: AgentWorkspace) =>
  Number(
    ws.raw
      .prepare("SELECT count(*) AS n FROM items WHERE status = 'active' AND body LIKE ?")
      .get(`%${FACT.content}%`)?.n,
  );

/**
 * Loses the log's connection at the commit of the next transaction that
 * appends an event: after it was applied, or before the server saw it.
 */
function loseNextCommit(ws: AgentWorkspace, applied: boolean): void {
  const real = ws.db.transaction;
  let depth = 0;
  ws.db.transaction = ((fn: () => unknown, options) => {
    if (depth > 0) return real(fn, options);
    depth++;
    const lost = () => {
      ws.db.transaction = real;
      return new DbConnectionLostError("postgres: read ECONNRESET", true);
    };
    try {
      let appended = false;
      const out = real(() => {
        const before = events(ws);
        const r = fn();
        appended = events(ws) > before;
        if (appended && !applied) throw lost();
        return r;
      }, options);
      if (appended) throw lost();
      return out;
    } finally {
      depth--;
    }
  }) as Db["transaction"];
}

const nextOf = (text: string) => text.split("\n").filter((l) => l.startsWith("next:"));

describe("an agent-profile call whose log could not answer", () => {
  it.each([
    ["applied and never heard of", true],
    ["never applied", false],
  ])(
    "memory_write, its commit %s: told to make the same call again under its id, which leaves one memory",
    async (_how, applied) => {
      const ws = await agentWorkspace();
      const { call } = await agentClient(ws);
      loseNextCommit(ws, applied);
      const r = await call("memory_write", FACT);
      expect(r.isError).toBe(true);
      expect(r.structured).toMatchObject({ outcome: "log_unavailable" });
      const next = nextOf(r.text);
      expect(next).toHaveLength(1);
      expect(next[0]).not.toMatch(/retry/i);
      expect(next[0]).toMatch(/Never write it again without that item_id/);
      expect(stored(ws)).toBe(applied ? 1 : 0);
      // The line followed to the letter, and lost again on the way.
      const itemId = JSON.parse(/item_id ("[^"]+")/.exec(next[0] as string)?.[1] as string);
      expect(itemId).toBe(r.structured.item_id);
      loseNextCommit(ws, true);
      const lost = await call("memory_write", { ...FACT, item_id: itemId });
      expect(lost.structured).toMatchObject({ outcome: "log_unavailable", item_id: itemId });
      const again = await call("memory_write", { ...FACT, item_id: itemId });
      expect(again.isError, again.text).toBe(false);
      expect(again.structured).toMatchObject({ item_id: itemId, status: "active" });
      expect(stored(ws)).toBe(1);
      // Its outcome is known now, so the id writes nothing more.
      const over = await call("memory_write", { ...FACT, content: "Other.", item_id: itemId });
      expect(over.structured).toMatchObject({ outcome: "invalid" });
      expect(stored(ws)).toBe(1);
    },
  );

  it("an item_id kept from before the session began: told to look for it first, never to store the memory anew at once", async () => {
    const ws = await agentWorkspace();
    const before = await agentClient(ws);
    loseNextCommit(ws, true);
    const lost = await before.call("memory_write", FACT);
    // The harness starts its MCP server again, and the model goes on with what it was told.
    const { call } = await agentClient(ws);
    const r = await call("memory_write", { ...FACT, item_id: lost.structured.item_id });
    expect(r.structured).toMatchObject({ outcome: "invalid" });
    expect(r.text).not.toMatch(/leave it out/);
    const next = nextOf(r.text);
    expect(next).toHaveLength(1);
    const look = JSON.parse(/memory_get (\{[^}]*\})/.exec(next[0] as string)?.[1] as string);
    expect(look).toEqual({ item_id: lost.structured.item_id });
    expect(next[0]).toMatch(/without item_id, only if the id is unknown/);
    // The look finds it, so nothing is written again.
    expect((await call("memory_get", look)).text).toContain(FACT.content);
    expect(stored(ws)).toBe(1);
  });

  it("an item_id writes over nothing: no id but one the session was given is taken, not even its own person's item", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    const body = (n: number) =>
      String(ws.raw.prepare("SELECT body FROM items WHERE id = ?").get(id(n))?.body);
    const before = [body(100), body(103), events(ws)];
    for (const [scope, item_id] of [
      ["person:dana", id(100)],
      ["team:x", id(103)],
      ["person:dana", id(900)],
      ["person:dana", "not an id"],
    ]) {
      const r = await call("memory_write", { ...FACT, scope, item_id });
      expect(r.structured, item_id).toMatchObject({ outcome: "invalid" });
    }
    const fact = await call("memory_write", {
      ...FACT,
      facet: "preferences",
      key: "pager",
      item_id: id(100),
    });
    expect(fact.structured).toMatchObject({ outcome: "invalid" });
    expect([body(100), body(103), events(ws)]).toEqual(before);
  });

  it("an act whose answer alone was lost is told what stands, and never to make it again", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    const args = {
      facet: "preferences",
      key: "pager_day",
      content: "Fridays",
    };
    // The keyed write reads the log again after its fact's commit: the connection goes there.
    const real = ws.db.transaction;
    let depth = 0;
    let gone = false;
    ws.db.transaction = ((fn: () => unknown, options) => {
      if (gone && depth === 0) throw new DbConnectionLostError("postgres: read ECONNRESET");
      const n = events(ws);
      depth++;
      try {
        const out = real(fn, options);
        if (depth === 1 && events(ws) > n) gone = true;
        return out;
      } finally {
        depth--;
      }
    }) as typeof ws.db.transaction;
    const prepare = ws.db.prepare;
    ws.db.prepare = ((sql: string) => {
      if (gone && depth === 0) throw new DbConnectionLostError("postgres: read ECONNRESET");
      return prepare(sql);
    }) as typeof ws.db.prepare;
    const r = await call("memory_write", { ...args, scope: "person:dana" });
    ws.db.transaction = real;
    ws.db.prepare = prepare;
    expect(r.structured).toMatchObject({ outcome: "log_unavailable" });
    expect(r.structured.recorded).toHaveLength(1);
    expect(r.text).toMatch(/stands/);
    expect(nextOf(r.text)[0]).toMatch(/do not make this call again: what it recorded stands/);
    expect(r.text).not.toMatch(/retry|was not committed; earlier/i);
  });

  it("an act of several items, a grant, says to look before it is made again; a tool that changes nothing is asked once more", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    const args = {
      item_id: id(100),
      add: [{ to: "person:sam", mode: "read", expires: "2027-01-01T00:00:00Z" }],
    };
    const planned = await call("memory_grants", args);
    if (planned.structured.outcome === "plan") {
      loseNextCommit(ws, false);
      const r = await call("memory_grants", { ...args, confirm: planned.structured.confirm });
      expect(r.structured).toMatchObject({ outcome: "log_unavailable" });
      expect(nextOf(r.text)[0]).toMatch(/in whole or in part; first look for what it did with/);
      expect(r.text).not.toMatch(/retry/i);
    } else throw new Error(planned.text);
    loseNextCommit(ws, false);
    const read = await call("memory_read", { query: "pager" });
    expect(read.structured).toMatchObject({ outcome: "log_unavailable" });
    expect(nextOf(read.text)[0]).toMatch(/changes nothing.*ask once more/);
    expect((await call("memory_read", { query: "pager" })).isError).toBe(false);
  });

  it("a server another one deposed: no retry helps, and the line says so", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    const real = ws.db.transaction;
    ws.db.transaction = () => {
      throw new LeaseLostError("epoch 1");
    };
    for (const [name, args] of [
      ["memory_write", FACT],
      ["memory_read", { query: "pager" }],
    ] as const) {
      const r = await call(name, args);
      expect(r.structured, name).toMatchObject({ outcome: "lease_lost" });
      expect(nextOf(r.text), name).toHaveLength(1);
      expect(nextOf(r.text)[0]).toMatch(
        /no longer writes the log, and no retry through it will help/,
      );
      expect(r.text, name).not.toMatch(/retry once|ask once more/);
    }
    ws.db.transaction = real;
    expect(stored(ws)).toBe(0);
  });

  it("memory_context says why a server serves its log no more, by its code, never ok or unreachable", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    expect((await call("memory_context", {})).structured).toMatchObject({ plane: "ok" });
    for (const ended of ["lease_lost", "log_unavailable"] as const) {
      ws.workspace.ended = () => ended;
      expect((await call("memory_context", {})).structured).toMatchObject({ plane: ended });
    }
  });

  it("the c7 profile's words, the server's message alone, say to read the log first and never to retry", async () => {
    const ws = await agentWorkspace();
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer({
      client: ws.client,
      actor: DANA_X,
      now: () => NOW,
      newId: ws.newId,
      tools: "c7",
    }).connect(a);
    const mcp = new Client({ name: "c7-test", version: "0" });
    await mcp.connect(b);
    loseNextCommit(ws, true);
    const r = (await mcp.callTool({ name: "memory_write", arguments: FACT })) as {
      isError?: boolean;
      content: { text?: string }[];
    };
    expect(r.isError).toBe(true);
    const text = r.content.map((c) => c.text ?? "").join("\n");
    expect(text).toMatch(/whether that step was is not known.*read the log before/);
    expect(text).not.toMatch(/retry/i);
  });
});
