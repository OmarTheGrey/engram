// The MCP server's streamable HTTP transport as an OAuth 2.1 resource server
// (card E8.12, ADR 0042): no credential, no session; a session is the actor
// its API key names, every call labelled source model; another credential
// may not use the session; every event its calls append is attested
// `mcp_http`. Keys only here: the token path is the HTTP API's own
// (packages/server/test/auth.test.ts), behind the same credentialGuard.
import { mkdtemp, rm } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { type Actor, allEvents, loadPreset, migrate, openSqlite } from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import {
  attestations,
  attestingDb,
  createApp,
  createKey,
  openCredentials,
  revokeKey,
  workspaceOf,
} from "@engram/server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, describe, expect, it } from "vitest";
import { ISSUER, issuer } from "../../server/test/auth-helpers.ts";
import { createMcpServer } from "../src/server.ts";
import { type HttpListening, serveHttp } from "../src/transports.ts";
import { id, NOW, textOf } from "./helpers.ts";

const dirs: string[] = [];
const servers: HttpListening[] = [];
afterAll(async () => {
  for (const s of servers) await s.close();
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

const DANA = {
  id: "person:dana",
  level: "person" as const,
  memberships: ["person:dana"],
  source: "user" as const,
};
const EVE = { ...DANA, id: "person:eve", memberships: ["person:eve"] };

async function served() {
  const dir = await mkdtemp(join(tmpdir(), "engram-mcp-auth-"));
  dirs.push(dir);
  const keys = join(dir, "keys.json");
  const expires = "2026-12-29T12:00:00.000Z";
  const danaKey = createKey(keys, { actor: DANA, expires, now: NOW });
  const dana = danaKey.key;
  const eve = createKey(keys, { actor: EVE, expires, now: NOW }).key;
  const raw = openSqlite(":memory:");
  migrate(raw);
  const db = attestingDb(raw);
  let n = 0;
  const newId = () => id(++n);
  const workspace = workspaceOf({
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId,
  });
  const app = createApp(workspace, { port: 7313, now: () => NOW });
  const client = createEngramClient({
    baseUrl: "http://127.0.0.1:7313",
    fetch: async (request) => app.fetch(request),
  });
  const credentials = openCredentials({ keys }, (p) => p);
  if (credentials === undefined) throw new Error("no credentials");
  const server = await serveHttp(
    (actor?: Actor) => {
      if (actor === undefined) throw new Error("no credential's actor");
      return createMcpServer({ client, actor, now: () => NOW, newId });
    },
    { port: 0, auth: { credentials }, clock: () => NOW },
  );
  servers.push(server);
  return { server, db, dana, eve, keys, danaId: danaKey.record.id };
}

const connect = async (url: string, key: string) => {
  const client = new Client({ name: "test", version: "0" });
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { authorization: `Bearer ${key}` } },
  });
  await client.connect(transport);
  return { client, transport };
};

const initialize = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "t", version: "0" },
  },
});
const headers = {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
};

// Card TW34: a token's act claim crosses the MCP transport into the row as
// it does on the HTTP API; a key records none. The issuer is the server
// tests' (packages/server/test/auth-helpers.ts): jose is a dependency of
// @engram/server, not of this package.
describe("card TW34: the act claim on the MCP transport", () => {
  it("a token's act is recorded beside the session's events and read back by memory_events, the actor unchanged; a key's rows hold none", async () => {
    const dir = await mkdtemp(join(tmpdir(), "engram-mcp-act-"));
    dirs.push(dir);
    const iss = await issuer(dir);
    const credentials = openCredentials(
      { issuer: ISSUER, jwks: iss.jwks, subjects: iss.subjects },
      (p) => p,
    );
    if (credentials === undefined) throw new Error("no credentials");
    const raw = openSqlite(":memory:");
    migrate(raw);
    const db = attestingDb(raw);
    let n = 0;
    const newId = () => id(++n);
    const workspace = workspaceOf({
      db,
      adapter: createFakeAdapter(),
      policy: loadPreset("medium"),
      newId,
    });
    const app = createApp(workspace, { port: 7313, now: () => NOW });
    const client = createEngramClient({
      baseUrl: "http://127.0.0.1:7313",
      fetch: async (request) => app.fetch(request),
    });
    const server = await serveHttp(
      (actor?: Actor) => {
        if (actor === undefined) throw new Error("no credential's actor");
        return createMcpServer({ client, actor, now: () => NOW, newId, tools: "agent" });
      },
      { port: 0, auth: { credentials }, clock: () => NOW },
    );
    servers.push(server);
    const token = await iss.token("sub-dana", server.url, {
      claims: { act: { sub: "agent:claude-code/sam", email: "dropped@example.org" } },
    });
    const { client: mcp } = await connect(server.url, token);
    const result = await mcp.callTool({
      name: "memory_write",
      arguments: { scope: "person:dana", content: "Dana prefers short reviews." },
    });
    expect(result.isError).toBeUndefined();
    const [event] = allEvents(db);
    expect(event?.actor).toBe("person:dana");
    expect(event?.item?.provenance.kind).toBe("model");
    expect(attestations(db)).toEqual([
      expect.objectContaining({
        seq: event?.seq,
        surface: "mcp_http",
        method: "jwt",
        actor: "person:dana",
        issuer: ISSUER,
        subject: "sub-dana",
        act: '{"sub":"agent:claude-code/sam"}',
      }),
    ]);
    // Fix pass of PR #298: the session reads the act back over its own tool,
    // as the model-sourced content actor, never the token's issuer or subject.
    const events = await mcp.callTool({ name: "memory_events", arguments: { attested: true } });
    expect(events.isError, textOf(events)).toBeUndefined();
    const listed = (events.structuredContent ?? JSON.parse(textOf(events))) as {
      events: { seq: number; attestation: Record<string, unknown> | null }[];
    };
    const mine = listed.events.find((e) => e.seq === event?.seq)?.attestation;
    expect(mine).toMatchObject({
      status: "attested",
      method: "jwt",
      surface: "mcp_http",
      act: '{"sub":"agent:claude-code/sam"}',
      issuer: null,
      subject: null,
    });
    await mcp.close();

    const keyed = await served();
    const { client: byKey } = await connect(keyed.server.url, keyed.dana);
    await byKey.callTool({
      name: "memory_write",
      arguments: { scope: "person:dana", content: "Dana prefers short reviews." },
    });
    expect(attestations(keyed.db).map((r) => r.act)).toEqual([null]);
    await byKey.close();
  });
});

describe("engram mcp --http with credentials", () => {
  it("refuses a request with no credential, naming the path-suffixed metadata (RFC 9728)", async () => {
    const { server } = await served();
    const r = await fetch(server.url, { method: "POST", body: initialize, headers });
    expect(r.status).toBe(401);
    const origin = new URL(server.url).origin;
    expect(r.headers.get("www-authenticate")).toBe(
      `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
    );
    const meta = await fetch(`${origin}/.well-known/oauth-protected-resource/mcp`);
    expect(await meta.json()).toEqual({
      resource: server.url,
      bearer_methods_supported: ["header"],
      resource_name: "Engram",
    });
  });

  it("a session is its key's actor, writes as source model, and its events are attested", async () => {
    const { server, db, dana } = await served();
    const { client } = await connect(server.url, dana);
    const result = await client.callTool({
      name: "memory_write",
      arguments: { scope: "person:dana", content: "Dana prefers short reviews." },
    });
    expect(result.isError).toBeUndefined();
    const [event] = allEvents(db);
    expect(event?.actor).toBe("person:dana");
    expect(event?.item?.provenance.kind).toBe("model");
    expect(attestations(db)).toEqual([
      expect.objectContaining({
        seq: event?.seq,
        surface: "mcp_http",
        method: "api_key",
        actor: "person:dana",
        issuer: null,
      }),
    ]);
    textOf(await client.callTool({ name: "memory_read", arguments: { query: "reviews" } }));
    expect(attestations(db)).toHaveLength(allEvents(db).length);
    await client.close();
  });

  it("refuses another credential on a session it did not start (403)", async () => {
    const { server, dana, eve } = await served();
    const started = await fetch(server.url, {
      method: "POST",
      body: initialize,
      headers: { ...headers, authorization: `Bearer ${dana}` },
    });
    expect(started.status).toBe(200);
    const sid = started.headers.get("mcp-session-id") ?? "";
    expect(sid).not.toBe("");
    const list = JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const hijack = await fetch(server.url, {
      method: "POST",
      body: list,
      headers: {
        ...headers,
        authorization: `Bearer ${eve}`,
        "mcp-session-id": sid,
        "mcp-protocol-version": "2025-06-18",
      },
    });
    expect(hijack.status).toBe(403);
  });
});

/** A POST to `path` exactly as written, so no client normalises it first. */
const rawPost = (port: number, path: string, body: string, extra: Record<string, string> = {}) =>
  new Promise<{ status: number; text: string }>((done, fail) => {
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port,
        path,
        method: "POST",
        headers: { ...headers, host: `127.0.0.1:${port}`, ...extra },
      },
      (res) => {
        let text = "";
        res.on("data", (chunk: Buffer) => {
          text += chunk.toString();
        });
        res.on("end", () => done({ status: res.statusCode ?? 0, text }));
      },
    );
    req.on("error", fail);
    req.end(body);
  });

const writeCall = JSON.stringify({
  jsonrpc: "2.0",
  id: 3,
  method: "tools/call",
  params: {
    name: "memory_write",
    arguments: { scope: "person:dana", content: "written with no credential" },
  },
});

describe("review finding E8.12-1: no spelling of the MCP path skips the credential check", () => {
  const SPELLINGS = ["/%6Dcp", "/%6dcp", "/m%63p", "/MCP", "/mcp/", "//mcp", "/%2Fmcp", "/./mcp"];

  it("every spelling, with no credential and no session, starts nothing and appends nothing", async () => {
    const { server, db } = await served();
    for (const path of SPELLINGS) {
      const r = await rawPost(server.port, path, initialize);
      expect([401, 404], `${path}: ${r.status} ${r.text}`).toContain(r.status);
      expect(r.text).not.toContain('"result"');
    }
    expect(allEvents(db)).toHaveLength(0);
  });

  it("after a revocation, the session's id on any spelling, with no credential, writes nothing", async () => {
    const { server, db, dana, keys, danaId } = await served();
    const started = await fetch(server.url, {
      method: "POST",
      body: initialize,
      headers: { ...headers, authorization: `Bearer ${dana}` },
    });
    const sid = started.headers.get("mcp-session-id") ?? "";
    expect(sid).not.toBe("");
    const session = { "mcp-session-id": sid, "mcp-protocol-version": "2025-06-18" };
    await rawPost(
      server.port,
      "/mcp",
      JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
      { ...session, authorization: `Bearer ${dana}` },
    );
    revokeKey(keys, danaId, NOW);
    const revoked = await rawPost(server.port, "/mcp", writeCall, {
      ...session,
      authorization: `Bearer ${dana}`,
    });
    expect(revoked.status).toBe(401);
    for (const path of SPELLINGS) {
      const r = await rawPost(server.port, path, writeCall, session);
      expect([401, 404], `${path}: ${r.status} ${r.text}`).toContain(r.status);
      const withKey = await rawPost(server.port, path, writeCall, {
        ...session,
        authorization: `Bearer ${dana}`,
      });
      expect([401, 404], `${path} with the revoked key: ${withKey.status}`).toContain(
        withKey.status,
      );
    }
    expect(allEvents(db)).toHaveLength(0);
    expect(attestations(db)).toEqual([]);
  });
});
