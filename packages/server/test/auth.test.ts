// Verified actors on the HTTP API (card E8.12, ADR 0042): a bearer API key
// or JWT is required, the request's actor is bound to the credential's, a
// sent source is ignored, claims never widen a membership, and every event
// the served app appends is attested. Each test fails without the rule it
// names. The app is called in process (app.fetch), with the auth a served
// app carries; the socket is attestation.test.ts's.

import { readFileSync } from "node:fs";
import { allEvents, type MemoryEvent, type MemoryItem } from "@engram/core";
import { SignJWT, UnsecuredJWT } from "jose";
import { describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { attestations } from "../src/attest.ts";
import {
  ACT_MAX_BYTES,
  actClaim,
  bindActor,
  metadataPath,
  openCredentials,
  wwwAuthenticate,
} from "../src/auth.ts";
import { createKey } from "../src/keys.ts";
import { bindRefusal } from "../src/listen.ts";
import {
  AGENT,
  attestedWorkspace,
  credentials,
  DANA,
  EVE,
  ISSUER,
  issuer,
  KID,
  keyFile,
  NOW_S,
  tempDir,
} from "./auth-helpers.ts";
import { BASE, itemFor, NOW, PORT } from "./helpers.ts";

async function server() {
  const dir = await tempDir();
  const { creds, keys, iss } = await credentials(dir);
  const { db, workspace } = attestedWorkspace();
  const auth: AppAuth = { mode: "credentials", credentials: creds, resource: BASE };
  const app = createApp(workspace, { port: PORT, now: () => NOW, auth });
  const call = (
    path: string,
    init: { token?: string; authorization?: string; body?: unknown; method?: string } = {},
  ) =>
    app.fetch(
      new Request(`${BASE}${path}`, {
        method: init.method ?? (init.body === undefined ? "GET" : "POST"),
        headers: {
          ...(init.body === undefined ? {} : { "content-type": "application/json" }),
          ...(init.token === undefined ? {} : { authorization: `Bearer ${init.token}` }),
          ...(init.authorization === undefined ? {} : { authorization: init.authorization }),
        },
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      }),
    );
  const write = (token: string, actor: object, n = 1, over: Record<string, unknown> = {}) =>
    call("/api/v1/items", { token, body: { actor, item: itemFor(n, over) } });
  return { db, call, write, keys, iss };
}

const asDana = { id: "person:dana", level: "person", memberships: ["person:dana"] };

describe("a request without a valid credential is refused, and the refusal says where to look", () => {
  it("401 with WWW-Authenticate naming the protected-resource metadata", async () => {
    const s = await server();
    const r = await s.write("", asDana);
    expect(r.status).toBe(401);
    expect(((await r.json()) as { error: { code: string } }).error.code).toBe("unauthorized");
    expect(r.headers.get("www-authenticate")).toBe(
      `Bearer resource_metadata="${BASE}/.well-known/oauth-protected-resource", error="invalid_token"`,
    );
    const none = await s.call("/api/v1/policy");
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toBe(
      `Bearer resource_metadata="${BASE}/.well-known/oauth-protected-resource"`,
    );
    expect(allEvents(s.db)).toHaveLength(0);
  });

  it("GET /health and the metadata (RFC 9728) answer without one", async () => {
    const s = await server();
    expect((await s.call("/api/v1/health")).status).toBe(200);
    const meta = await s.call("/.well-known/oauth-protected-resource");
    expect(meta.status).toBe(200);
    expect(await meta.json()).toEqual({
      resource: BASE,
      authorization_servers: [ISSUER],
      bearer_methods_supported: ["header"],
      resource_name: "Engram",
    });
  });

  it("the metadata path is suffixed with the resource's path (RFC 9728 section 3.1)", () => {
    expect(metadataPath("http://127.0.0.1:7313")).toBe("/.well-known/oauth-protected-resource");
    expect(metadataPath("http://127.0.0.1:7313/mcp")).toBe(
      "/.well-known/oauth-protected-resource/mcp",
    );
    expect(wwwAuthenticate("https://m.example/mcp", false)).toBe(
      'Bearer resource_metadata="https://m.example/.well-known/oauth-protected-resource/mcp"',
    );
  });

  it("refuses an unknown key and a header that is not Bearer", async () => {
    const s = await server();
    const forged = `${s.keys.dana.slice(0, -1)}${s.keys.dana.endsWith("A") ? "B" : "A"}`;
    expect((await s.write(forged, asDana)).status).toBe(401);
    expect((await s.call("/api/v1/policy", { token: "" })).status).toBe(401);
    const basic = await s.call("/api/v1/policy", { authorization: "Basic ZGFuYTpwdw==" });
    expect(basic.status).toBe(401);
    expect(allEvents(s.db)).toHaveLength(0);
  });

  it("no spelling of an API path reaches a route without a credential (E8.12-1, -3)", async () => {
    const s = await server();
    const body = { actor: asDana, item: itemFor(9) };
    for (const path of [
      "/api/v1/%69tems",
      "/%61pi/v1/items",
      "/API/v1/items",
      "/api/v1/items/",
      "/api//v1/items",
      "/api/v1/%2Fitems",
      "/api/v1/./items",
    ]) {
      const r = await s.call(path, { body });
      expect([401, 404], `${path}: ${r.status}`).toContain(r.status);
    }
    expect(allEvents(s.db)).toHaveLength(0);
  });
});

describe("an API key acts as the actor its key file entry names", () => {
  it("allows the key's own actor, and attests the event with the key's id", async () => {
    const s = await server();
    const r = await s.write(s.keys.dana, asDana);
    expect(r.status).toBe(200);
    const { event } = (await r.json()) as { event: MemoryEvent };
    expect(event.decision).toBe("allow");
    const [row] = attestations(s.db);
    expect(row).toMatchObject({
      seq: event.seq,
      event_id: event.id,
      surface: "http",
      method: "api_key",
      actor: "person:dana",
      issuer: null,
    });
    expect(s.keys.dana).toContain(`_${row?.subject}_`);
  });

  it("refuses another id, another level, a membership the key does not hold; appends nothing", async () => {
    const s = await server();
    for (const actor of [
      { ...asDana, id: "person:eve", memberships: ["person:eve"] },
      { ...asDana, level: "team" },
      { ...asDana, memberships: ["person:dana", "team:secret"] },
    ]) {
      const r = await s.write(s.keys.dana, actor);
      expect(r.status).toBe(403);
      expect(((await r.json()) as { error: { code: string } }).error.code).toBe("forbidden_actor");
    }
    expect(allEvents(s.db)).toHaveLength(0);
  });

  it("allows memberships narrowed to a subset of the key's", async () => {
    const s = await server();
    // DANA holds person:dana and team:platform; the request names one.
    const r = await s.write(s.keys.dana, asDana);
    expect(r.status).toBe(200);
  });
});

describe("a source sent on an authenticated call is ignored (closes ADR 0040's limit)", () => {
  it("a model-sourced key that claims source user writes as model", async () => {
    const s = await server();
    const actor = {
      id: AGENT.id,
      level: AGENT.level,
      memberships: AGENT.memberships,
      source: "user",
    };
    const r = await s.write(s.keys.agent, actor, 2, {
      scope: "team:platform",
      owner: AGENT.id,
      provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: AGENT.id },
    });
    const { item, event } = (await r.json()) as { item: MemoryItem | null; event: MemoryEvent };
    expect(event.actor).toBe(AGENT.id);
    // Medium's team rule allows user and denies model: the plane saw model.
    expect(item).toBeNull();
    expect(event.decision).toBe("deny");
    expect(event.reason).toContain("source model is not allowed in team scope");
  });

  it("control: the same request under the waiver is believed and allowed", async () => {
    const { workspace } = attestedWorkspace();
    const app = createApp(workspace, {
      port: PORT,
      now: () => NOW,
      auth: { mode: "insecure-loopback" },
    });
    const actor = {
      id: AGENT.id,
      level: AGENT.level,
      memberships: AGENT.memberships,
      source: "user",
    };
    const r = await app.fetch(
      new Request(`${BASE}/api/v1/items`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          actor,
          item: itemFor(2, {
            scope: "team:platform",
            owner: AGENT.id,
            provenance: {
              kind: "user",
              ref: "t",
              hash: `sha256:${"0".repeat(64)}`,
              actor: AGENT.id,
            },
          }),
        }),
      }),
    );
    const { event } = (await r.json()) as { event: MemoryEvent };
    expect(event.decision).toBe("allow");
  });

  it("a user-sourced key that claims source external still writes as user", async () => {
    const s = await server();
    const r = await s.write(s.keys.dana, { ...asDana, source: "external" });
    const { item } = (await r.json()) as { item: MemoryItem | null };
    expect(item?.provenance.kind).toBe("user");
  });

  it("bindActor replaces a sent source with the held one, and keeps the narrowed memberships", () => {
    const bound = bindActor(
      DANA,
      { ...asDana, level: "person", source: "external" },
      { delegate: false, acts: "content" },
    );
    expect(bound).toEqual({
      ok: true,
      actor: { id: DANA.id, level: "person", memberships: ["person:dana"], source: "user" },
    });
  });

  it("card TW38: bindActor gives a delegate key's content act source model, and keeps every other act's", () => {
    const claimed = { ...asDana, level: "person" as const, source: "user" as const };
    const sourceOf = (delegate: boolean, acts: "content" | "authority" | "none") => {
      const bound = bindActor(DANA, claimed, { delegate, acts });
      return bound.ok ? bound.actor.source : undefined;
    };
    expect(sourceOf(true, "content")).toBe("model");
    expect(sourceOf(true, "authority")).toBe("user");
    // Fail closed (review of card TW38): no side is not governance.
    expect(sourceOf(true, "none")).toBe("model");
    for (const acts of ["content", "authority", "none"] as const)
      expect(sourceOf(false, acts), acts).toBe("user");
  });
});

describe("a JWT of the configured issuer acts as its mapped subject's actor", () => {
  it("allows a valid token and attests the issuer and subject", async () => {
    const s = await server();
    const token = await s.iss.token("sub-dana", BASE);
    const r = await s.write(token, asDana);
    expect(r.status).toBe(200);
    expect(attestations(s.db)[0]).toMatchObject({
      method: "jwt",
      actor: DANA.id,
      issuer: ISSUER,
      subject: "sub-dana",
    });
  });

  it("refuses another audience, another issuer, an expired token, one not yet valid", async () => {
    const s = await server();
    const bad = [
      await s.iss.token("sub-dana", "http://127.0.0.1:9999"),
      await s.iss.token("sub-dana", BASE, { iss: "https://other.example" }),
      // Expired a minute past the 30-second tolerance, at the server's clock.
      await s.iss.token("sub-dana", BASE, { exp: NOW_S - 90 }),
      await s.iss.token("sub-dana", BASE, { nbf: NOW_S + 90 }),
    ];
    for (const token of bad) {
      const r = await s.write(token, asDana);
      expect(r.status).toBe(401);
      expect(r.headers.get("www-authenticate")).toContain('error="invalid_token"');
    }
    expect(allEvents(s.db)).toHaveLength(0);
  });

  it("refuses a shared-secret token and an unsigned one", async () => {
    const s = await server();
    const hs = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer(ISSUER)
      .setSubject("sub-dana")
      .setAudience(BASE)
      .setExpirationTime(NOW_S + 3600)
      .sign(new TextEncoder().encode("a shared secret of thirty-two bytes!"));
    const none = new UnsecuredJWT({})
      .setIssuer(ISSUER)
      .setSubject("sub-dana")
      .setAudience(BASE)
      .setExpirationTime(NOW_S + 3600)
      .encode();
    for (const token of [hs, none]) expect((await s.write(token, asDana)).status).toBe(401);
  });

  it("refuses a valid token whose subject is not mapped (403), and guesses no actor", async () => {
    const s = await server();
    const token = await s.iss.token("sub-mallory", BASE);
    const r = await s.write(token, { id: "person:sub-mallory", level: "person", memberships: [] });
    expect(r.status).toBe(403);
    expect(allEvents(s.db)).toHaveLength(0);
  });

  it("a groups, roles or scope claim never adds a membership (ADR 0042 decision 3)", async () => {
    const s = await server();
    const token = await s.iss.token("sub-eve", BASE, {
      claims: { groups: ["team:platform"], roles: ["admin"], scope: "team:platform org" },
    });
    const r = await s.write(token, { ...EVE, memberships: ["person:eve", "team:platform"] });
    expect(r.status).toBe(403);
    const ok = await s.write(
      token,
      { id: EVE.id, level: EVE.level, memberships: EVE.memberships },
      3,
      {
        scope: "person:eve",
        owner: "person:eve",
      },
    );
    expect(ok.status).toBe(200);
  });
});

// Card TW34 (ADR 0042's amendment of 2026-12-06): a token's act claim (RFC
// 8693 section 4.1) is recorded beside each event as canonical JSON, and
// decides nothing: the actor, its level, memberships and source are the
// subject's mapped actor's, with or without it.
describe("card TW34: a token's act claim is recorded and never decides", () => {
  const SAM_AGENT = { sub: "agent:claude-code/sam" };
  const bodyOf = (e: MemoryEvent | undefined) => {
    const { id: _id, seq: _seq, item_id: _item, item, ...rest } = e ?? ({} as MemoryEvent);
    return { ...rest, item: item === null ? null : { ...item, id: "-" } };
  };

  // Review of card TW34, S2, as the fix pass of PR #298 changed it: the act
  // is gated apart from the issuer and subject, so an agent's key (a delegate
  // key, a model key: an MCP session's actors) sees it, and only a viewer
  // the surface marks self-asserted does not.
  it("over the route, a colleague, a delegate key and a model key see the act, and a self-asserted viewer does not", async () => {
    const dir = await tempDir();
    const iss = await issuer(dir);
    const keys = keyFile(dir);
    const KAI = {
      id: "person:kai",
      level: "person" as const,
      memberships: ["person:kai", "team:platform"],
      source: "user" as const,
    };
    const expires = "2026-12-29T12:00:00.000Z";
    const kai = createKey(keys.path, { actor: KAI, expires, now: NOW }).key;
    const kaiDelegate = createKey(keys.path, { actor: KAI, expires, now: NOW, delegate: true }).key;
    const creds = openCredentials(
      { keys: keys.path, issuer: ISSUER, jwks: iss.jwks, subjects: iss.subjects },
      (p) => p,
    );
    if (creds === undefined) throw new Error("no credentials");
    const { workspace } = attestedWorkspace();
    const auth: AppAuth = { mode: "credentials", credentials: creds, resource: BASE };
    const app = createApp(workspace, { port: PORT, now: () => NOW, auth });
    const waived = createApp(workspace, {
      port: PORT,
      now: () => NOW,
      auth: { mode: "insecure-loopback" },
    });
    const post = (path: string, token: string, body: unknown) =>
      (token === "" ? waived : app).fetch(
        new Request(`${BASE}${path}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(token === "" ? {} : { authorization: `Bearer ${token}` }),
          },
          body: JSON.stringify(body),
        }),
      );
    const asDanaTeam = { id: DANA.id, level: DANA.level, memberships: DANA.memberships };
    const token = await iss.token("sub-dana", BASE, { claims: { act: SAM_AGENT } });
    const w = await post("/api/v1/items", token, {
      actor: asDanaTeam,
      item: itemFor(1, { scope: "team:platform" }),
    });
    expect(w.status).toBe(200);
    const actsSeen = async (
      key: string,
      actor: { id: string; level: string; memberships: string[] },
    ) => {
      const r = await post("/api/v1/events/attestations", key, { actor });
      expect(r.status).toBe(200);
      const { attestations: rows } = (await r.json()) as {
        attestations: { method: string; act: string | null }[];
      };
      const jwt = rows.filter((a) => a.method === "jwt");
      expect(jwt.length).toBeGreaterThan(0);
      return jwt.map((a) => a.act);
    };
    const asKai = { id: KAI.id, level: KAI.level, memberships: KAI.memberships };
    const act = '{"sub":"agent:claude-code/sam"}';
    expect(new Set(await actsSeen(kai, asKai))).toEqual(new Set([act]));
    expect(new Set(await actsSeen(token, asDanaTeam))).toEqual(new Set([act]));
    expect(new Set(await actsSeen(kaiDelegate, asKai))).toEqual(new Set([act]));
    const asAgent = { id: AGENT.id, level: AGENT.level, memberships: AGENT.memberships };
    expect(new Set(await actsSeen(keys.agent, asAgent))).toEqual(new Set([act]));
    // Under the waiver anyone may claim any id: no act, whoever is claimed.
    expect(new Set(await actsSeen("", asKai))).toEqual(new Set([null]));
    expect(new Set(await actsSeen("", asDanaTeam))).toEqual(new Set([null]));
  });

  it("the same request with and without an act acts alike, and only the row differs", async () => {
    const plain = await server();
    const acting = await server();
    const r1 = await plain.write(await plain.iss.token("sub-dana", BASE), asDana);
    const r2 = await acting.write(
      await acting.iss.token("sub-dana", BASE, { claims: { act: SAM_AGENT } }),
      asDana,
    );
    expect([r1.status, r2.status]).toEqual([200, 200]);
    const [e1] = allEvents(plain.db);
    const [e2] = allEvents(acting.db);
    expect(bodyOf(e2)).toEqual(bodyOf(e1));
    expect(e2?.actor).toBe(DANA.id);
    expect(e2?.reason).toContain("source user");
    expect(attestations(plain.db)[0]?.act).toBeNull();
    expect(attestations(acting.db)[0]).toMatchObject({
      method: "jwt",
      actor: DANA.id,
      issuer: ISSUER,
      subject: "sub-dana",
      act: '{"sub":"agent:claude-code/sam"}',
    });
  });

  it("stores a chain's identity claims only, as canonical JSON, keys sorted at every level", async () => {
    const s = await server();
    const act = {
      sub: "agent:claude-code/sam",
      act: { sub: "agent:orchestrator", z: 1, a: [true] },
    };
    expect(
      (await s.write(await s.iss.token("sub-dana", BASE, { claims: { act } }), asDana)).status,
    ).toBe(200);
    expect(attestations(s.db)[0]?.act).toBe(
      '{"act":{"sub":"agent:orchestrator"},"sub":"agent:claude-code/sam"}',
    );
  });

  it("an act claiming another's memberships, level or source widens nothing", async () => {
    const s = await server();
    const token = await s.iss.token("sub-eve", BASE, {
      claims: {
        act: {
          sub: "person:dana",
          memberships: ["team:platform"],
          level: "org",
          source: "user",
          groups: ["team:platform"],
        },
      },
    });
    const wide = await s.write(token, { ...EVE, memberships: ["person:eve", "team:platform"] });
    expect(wide.status).toBe(403);
    const org = await s.write(token, { id: EVE.id, level: "org", memberships: EVE.memberships });
    expect(org.status).toBe(403);
    expect(allEvents(s.db)).toHaveLength(0);
    const ok = await s.write(
      token,
      { id: EVE.id, level: EVE.level, memberships: EVE.memberships },
      3,
      {
        scope: "person:eve",
        owner: "person:eve",
      },
    );
    expect(ok.status).toBe(200);
    expect(allEvents(s.db)[0]?.actor).toBe(EVE.id);
    expect(attestations(s.db)[0]?.actor).toBe(EVE.id);
  });

  it("a malformed or oversized act is recorded as absent, and the token still authenticates", async () => {
    let deep: Record<string, unknown> = { sub: "agent:last" };
    for (let i = 0; i < 9; i++) deep = { sub: `agent:${i}`, act: deep };
    for (const act of [
      "agent:claude-code/sam",
      ["agent:a"],
      {},
      42,
      null,
      deep,
      { sub: "x".repeat(ACT_MAX_BYTES) },
    ]) {
      const s = await server();
      const r = await s.write(await s.iss.token("sub-dana", BASE, { claims: { act } }), asDana);
      expect(r.status, JSON.stringify(act).slice(0, 40)).toBe(200);
      expect(attestations(s.db)[0]?.act).toBeNull();
    }
  });

  it("an API key's rows hold no act", async () => {
    const s = await server();
    const r = await s.write(s.keys.dana, asDana);
    expect(r.status).toBe(200);
    expect(attestations(s.db)[0]).toMatchObject({ method: "api_key", act: null });
  });

  it("actClaim bounds depth and size, and keeps a claim at the bounds", () => {
    let atDepth: Record<string, unknown> = { sub: "agent:7" };
    for (let i = 6; i >= 0; i--) atDepth = { sub: `agent:${i}`, act: atDepth };
    expect(actClaim(atDepth)).toMatch(/^\{"act":/);
    expect(actClaim({ act: atDepth, sub: "agent:top" })).toBeUndefined();
    const fill = ACT_MAX_BYTES - '{"sub":""}'.length;
    expect(actClaim({ sub: "x".repeat(fill) })).toHaveLength(ACT_MAX_BYTES);
    expect(actClaim({ sub: "x".repeat(fill + 1) })).toBeUndefined();
    expect(actClaim({ sub: "é".repeat(fill / 2 + 1) })).toBeUndefined();
  });

  it("actClaim keeps iss and sub and drops every other claim; a level without either, or a control character, is no claim", () => {
    expect(actClaim({ sub: "agent:a", email: "sam@example.org", groups: ["team:x"] })).toBe(
      '{"sub":"agent:a"}',
    );
    expect(actClaim({ sub: "agent:a", iss: "https://issuer.example" })).toBe(
      '{"iss":"https://issuer.example","sub":"agent:a"}',
    );
    for (const bad of [
      { client_id: "abc" },
      { sub: "agent:a\u001b[31m" },
      { sub: "agent:a\u0085" },
      { sub: 5 },
      { sub: "" },
      { sub: "agent:a", act: {} },
      { sub: "agent:a", act: "agent:b" },
      { sub: "agent:a", iss: ["x"] },
    ])
      expect(actClaim(bad), JSON.stringify(bad)).toBeUndefined();
  });

  // Fix pass of PR #298: a name that reads as another is no identifier.
  it("actClaim refuses format characters (bidi overrides, zero-width) and line or paragraph separators", () => {
    for (const ch of [
      "\u202e", // right-to-left override
      "\u2066", // left-to-right isolate
      "\u200b", // zero-width space
      "\u200d", // zero-width joiner
      "\ufeff", // byte order mark
      "\u00ad", // soft hyphen
      "\u2028", // line separator
      "\u2029", // paragraph separator
    ]) {
      expect(actClaim({ sub: `agent:sam${ch}evil` }), JSON.stringify(ch)).toBeUndefined();
      expect(actClaim({ sub: "agent:a", iss: `https://x${ch}.example` })).toBeUndefined();
      expect(actClaim({ sub: "agent:a", act: { sub: `agent:b${ch}` } })).toBeUndefined();
    }
    // Letters of any script and ordinary spaces still pass.
    expect(actClaim({ sub: "agent:سام bot" })).toBe('{"sub":"agent:سام bot"}');
  });

  it("a read and GET /viewer answer alike with and without an act", async () => {
    const s = await server();
    expect((await s.write(s.keys.dana, asDana)).status).toBe(200);
    const plain = await s.iss.token("sub-dana", BASE);
    const acting = await s.iss.token("sub-dana", BASE, { claims: { act: SAM_AGENT } });
    const read = async (token: string) => {
      const r = await s.call("/api/v1/read", { token, body: { actor: asDana, text: "" } });
      expect(r.status).toBe(200);
      const { event, ...rest } = (await r.json()) as { event: MemoryEvent; items: unknown[] };
      return { ...rest, event: { ...event, id: "-", seq: 0 } };
    };
    const a = await read(plain);
    const b = await read(acting);
    expect(a.items.length).toBe(1);
    expect(b).toEqual(a);
    const viewer = async (token: string) => (await s.call("/api/v1/viewer", { token })).json();
    expect(await viewer(acting)).toEqual(await viewer(plain));
    expect(await viewer(acting)).toEqual({
      viewer: DANA,
      credential: true,
      delegate: false,
      minted: false,
    });
  });
});

describe("the waiver and the in-process client", () => {
  it("under --insecure-loopback the body's actor is believed, and its events attested as waived", async () => {
    const { db, workspace } = attestedWorkspace();
    const app = createApp(workspace, {
      port: PORT,
      now: () => NOW,
      auth: { mode: "insecure-loopback" },
    });
    const r = await app.fetch(
      new Request(`${BASE}/api/v1/items`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actor: { ...asDana, source: "user" }, item: itemFor(4) }),
      }),
    );
    expect(r.status).toBe(200);
    expect(attestations(db)).toEqual([
      expect.objectContaining({
        method: "insecure_loopback",
        actor: "person:dana",
        issuer: null,
        subject: null,
      }),
    ]);
  });

  it("in process (no auth) nothing is attested", async () => {
    const { db, workspace } = attestedWorkspace();
    const app = createApp(workspace, { port: PORT, now: () => NOW });
    const r = await app.fetch(
      new Request(`${BASE}/api/v1/items`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actor: { ...asDana, source: "user" }, item: itemFor(5) }),
      }),
    );
    expect(r.status).toBe(200);
    expect(allEvents(db)).toHaveLength(1);
    expect(attestations(db)).toEqual([]);
  });
});

describe("review finding E8.12-8: a resource URL beyond loopback is https, whatever the bind", () => {
  it("refuses an http --resource with a public name even on a loopback bind", () => {
    const on = (resource: string) =>
      bindRefusal({ host: "127.0.0.1", insecureLoopback: false, credentials: true, resource });
    expect(on("http://memory.example")).toContain("must be https");
    expect(on("http://10.0.0.5:7313")).toContain("must be https");
    expect(on("https://memory.example")).toBeUndefined();
    expect(on("http://127.0.0.1:7313")).toBeUndefined();
    expect(on("http://localhost:7313/mcp")).toBeUndefined();
    expect(on("http://[::1]:7313")).toBeUndefined();
  });
});

describe("review finding E8.12-9: algorithm confusion", () => {
  it("refuses an HS256 token whose secret is the issuer's public JWK", async () => {
    const s = await server();
    const jwks = JSON.parse(readFileSync(s.iss.jwks, "utf8")) as {
      keys: Record<string, unknown>[];
    };
    const publicJwk = jwks.keys[0] ?? {};
    // The classic confusion: a verifier that took the key's bytes as an HMAC
    // secret would accept this; jose refuses HS256 for an EC key, and the
    // algorithm list admits no HS* at all.
    for (const secret of [JSON.stringify(publicJwk), String(publicJwk.x), JSON.stringify(jwks)]) {
      const forged = await new SignJWT({})
        .setProtectedHeader({ alg: "HS256", kid: KID })
        .setIssuer(ISSUER)
        .setSubject("sub-dana")
        .setAudience(BASE)
        .setExpirationTime(NOW_S + 3600)
        .sign(new TextEncoder().encode(secret.padEnd(32, "#")));
      const r = await s.write(forged, asDana);
      expect(r.status).toBe(401);
      expect(r.headers.get("www-authenticate")).toContain('error="invalid_token"');
    }
    expect(allEvents(s.db)).toHaveLength(0);
  });
});

describe("the by-id read and the scope list on a server with credentials (card E8.14)", () => {
  it("need a credential, and act as the credential's actor, attested", async () => {
    const s = await server();
    for (const path of [
      `/api/v1/read/${"01930000-0000-7000-8000-000000000501"}`,
      "/api/v1/scopes",
    ]) {
      const none = await s.call(path, { body: { actor: asDana } });
      expect(none.status, path).toBe(401);
      const r = await s.call(path, { token: s.keys.dana, body: { actor: asDana } });
      expect(r.status, path).toBe(200);
      const { event } = (await r.json()) as { event: MemoryEvent };
      expect(event).toMatchObject({ op: "read", actor: "person:dana" });
      expect(attestations(s.db).find((a) => a.seq === event.seq)).toMatchObject({
        method: "api_key",
        actor: "person:dana",
      });
    }
  });

  it("refuse a body naming another actor or a membership the key does not hold, appending nothing", async () => {
    const s = await server();
    const before = allEvents(s.db).length;
    for (const path of [`/api/v1/read/${"01930000-0000-7000-8000-000000000501"}`, "/api/v1/scopes"])
      for (const actor of [
        { ...asDana, id: "person:eve", memberships: ["person:eve"] },
        { ...asDana, memberships: ["person:dana", "team:secret"] },
      ]) {
        const r = await s.call(path, { token: s.keys.dana, body: { actor } });
        expect(r.status, path).toBe(403);
      }
    expect(allEvents(s.db)).toHaveLength(before);
  });

  it("list only the scopes the credential's memberships allow, narrowed as the request names", async () => {
    const s = await server();
    const full = await s.call("/api/v1/scopes", {
      token: s.keys.dana,
      body: { actor: { ...asDana, memberships: ["person:dana", "team:platform"] } },
    });
    const listed = ((await full.json()) as { scopes: { scope: string }[] }).scopes.map(
      (x) => x.scope,
    );
    expect(listed).toEqual(["person:dana", "team:platform"]);
    const narrow = await s.call("/api/v1/scopes", { token: s.keys.dana, body: { actor: asDana } });
    const narrowed = ((await narrow.json()) as { scopes: { scope: string }[] }).scopes.map(
      (x) => x.scope,
    );
    expect(narrowed).toEqual(["person:dana"]);
  });
});

describe("the inspector's credential (card E8.8)", () => {
  it("GET /viewer answers the credential's actor, so the page acts as its key's actor; none without one", async () => {
    const s = await server();
    const dana = await s.call("/api/v1/viewer", { token: s.keys.dana });
    expect(dana.status).toBe(200);
    // credential: true says the viewer is the key's actor, its source the one every call is stamped with.
    expect(await dana.json()).toEqual({
      viewer: DANA,
      credential: true,
      delegate: false,
      minted: false,
    });
    const agent = await s.call("/api/v1/viewer", { token: s.keys.agent });
    expect(await agent.json()).toEqual({
      viewer: AGENT,
      credential: true,
      delegate: false,
      minted: false,
    });
    expect((await s.call("/api/v1/viewer")).status).toBe(401);
  });

  it("the queue is the key's actor's, and another actor's is refused before the plane", async () => {
    const s = await server();
    const own = await s.call("/api/v1/approvals", { token: s.keys.dana, body: { actor: asDana } });
    expect(own.status).toBe(200);
    expect(((await own.json()) as { requests: unknown[] }).requests).toEqual([]);
    const other = await s.call("/api/v1/approvals", {
      token: s.keys.dana,
      body: { actor: { id: "person:eve", level: "person", memberships: ["person:eve"] } },
    });
    expect(other.status).toBe(403);
  });
});
