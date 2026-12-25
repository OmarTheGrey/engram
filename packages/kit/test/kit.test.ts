// The kit on its own (card E8.14): the namespace mapper, and each call through
// the generated client bound in process to a workspace over the fake store,
// the medium preset and a fixed clock (no socket, no network).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { loadPreset, migrate, openSqlite } from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import { type AppAuth, createApp, createKey, openCredentials, workspaceOf } from "@engram/server";
import { afterAll, describe, expect, test } from "vitest";
import {
  createKit,
  EngramCallError,
  EngramCredentialRefused,
  EngramRejected,
  InvalidNamespaceError,
  namespaceOf,
  scopeOf,
} from "../src/index.ts";

const NOW = "2026-11-01T12:00:00.000Z";
const dana = { id: "person:dana", level: "person" as const, memberships: ["person:dana"] };

function setup() {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const ws = workspaceOf({
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
  });
  const app = createApp(ws, { port: 7313, now: () => NOW });
  const client = createEngramClient({
    baseUrl: "http://127.0.0.1:7313",
    fetch: async (r) => app.fetch(r),
  });
  let m = 0;
  const kit = createKit({
    client,
    actor: dana,
    now: () => NOW,
    newId: () => `01980000-0000-7000-8000-${String(500 + ++m).padStart(12, "0")}`,
  });
  return { ws, client, kit };
}

describe("scopeOf and namespaceOf", () => {
  test("map a framework's namespace to a scope and back", () => {
    expect(scopeOf(["person", "omar"])).toBe("person:omar");
    expect(scopeOf(["team", "platform"])).toBe("team:platform");
    expect(scopeOf(["role", "sre"])).toBe("role:sre");
    expect(scopeOf(["org"])).toBe("org");
    expect(scopeOf("team:platform")).toBe("team:platform");
    expect(scopeOf("org")).toBe("org");
    for (const scope of ["person:omar", "team:platform", "role:sre", "org"])
      expect(scopeOf(namespaceOf(scope))).toBe(scope);
  });

  test("refuse a namespace that names no scope rather than guess", () => {
    for (const bad of [
      [],
      ["person"],
      ["person", ""],
      ["person", "a:b"],
      ["person", "a b"],
      ["team", "platform", "notes"],
      ["org", "x"],
      ["group", "x"],
      "person:",
      "team",
      "person:a:b",
      "",
    ])
      expect(() => scopeOf(bad as string[]), JSON.stringify(bad)).toThrow(InvalidNamespaceError);
  });
});

describe("createKit", () => {
  test("its actor is a frozen copy with source model, whatever the given actor said", () => {
    const given = { ...dana, memberships: [...dana.memberships], source: "user" as const };
    const { client } = setup();
    const kit = createKit({ client, actor: given, now: () => NOW, newId: () => "x" });
    expect(kit.actor).toEqual({ ...dana, source: "model" });
    expect(Object.isFrozen(kit.actor)).toBe(true);
    expect(Object.isFrozen(kit.actor.memberships)).toBe(true);
    given.memberships.push("org");
    expect(kit.actor.memberships).toEqual(["person:dana"]);
  });

  test("remember stores an item as the actor with source model, and the plane recorded it", async () => {
    const { kit, ws } = setup();
    const item = await kit.remember({
      scope: "person:dana",
      content: "dana prefers short summaries",
      ref: "test:1",
    });
    expect(item).toMatchObject({ scope: "person:dana", owner: dana.id, status: "active" });
    expect(item.provenance).toMatchObject({ kind: "model", actor: dana.id, ref: "test:1" });
    expect(item.provenance.hash).toMatch(/^sha256:[0-9a-f]{64}$/);
    const event = ws.plane.events().at(-1);
    expect(event).toMatchObject({
      op: "write",
      decision: "allow",
      actor: dana.id,
      item_id: item.id,
    });
  });

  test("a denied write is EngramRejected carrying the deny event the log holds", async () => {
    const { kit, ws } = setup();
    const error = await kit
      .remember({ scope: "person:eve", content: "not mine", ref: "test:2" })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EngramRejected);
    const rejected = error as EngramRejected;
    expect(rejected.event).toEqual(ws.plane.events().at(-1));
    expect(rejected.decision).toBe("deny");
    expect(rejected.policyId).toBe("engram/write/membership");
    expect(rejected.message).toBe(`engram: ${rejected.reason} (${rejected.policyId})`);
  });

  test("recall returns the memory tag of the governed read, with its event", async () => {
    const { kit } = setup();
    await kit.remember({ scope: "person:dana", content: "deploys <on> fridays", ref: "test:3" });
    const recall = await kit.recall("deploys");
    expect(recall.details.items.map((i) => i.content)).toEqual(["deploys <on> fridays"]);
    expect(recall.text).toContain(`<engram:memory read_id="${recall.event.id}"`);
    // Content is escaped, so it cannot open or close a tag.
    expect(recall.text).toContain("deploys &lt;on&gt; fridays");
    expect(recall.event).toMatchObject({ op: "read", actor: dana.id });
  });

  test("card GV22: a guard the server refused is thrown as what it was, never as a deadline", async () => {
    for (const [rule, said] of [
      ["engram/guard/rate", /past its rate/],
      ["engram/guard/overloaded", /at capacity/],
      ["engram/guard/deadline", /deadline passed/],
    ] as const) {
      const { ws } = setup();
      const app = createApp(ws, { port: 7313, now: () => NOW });
      const kit = createKit({
        actor: dana,
        now: () => NOW,
        newId: () => "x",
        client: createEngramClient({
          baseUrl: "http://127.0.0.1:7313",
          fetch: async (request) =>
            new URL(request.url).pathname.endsWith("/guard")
              ? Response.json({
                  items: [],
                  explanations: [],
                  filtered: 0,
                  decision_id: null,
                  policy_id: rule,
                  complete: false,
                  cut: {
                    rule,
                    stage: rule.endsWith("deadline") ? "lock" : "admission",
                    fetched: 0,
                    ranked: 0,
                  },
                  adoption: null,
                  policy: "medium v1",
                })
              : app.fetch(request),
        }),
      });
      const e = await kit.recall("deploys", { k: 1 }).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(EngramCallError);
      expect((e as Error).message).toMatch(/the guard decided nothing/);
      expect((e as Error).message).toMatch(said);
    }
  });

  test("card GV40: recall with candidates goes through the guard, admits the subset dana may read in the retriever's order, tagged with its decision id", async () => {
    const { kit, ws, client } = setup();
    const a = await kit.remember({
      scope: "person:dana",
      content: "deploys on fridays",
      ref: "t:a",
    });
    const b = await kit.remember({ scope: "person:dana", content: "the wiki has it", ref: "t:b" });
    // Eve's own note: a retriever over the whole index proposes it too.
    const eve = { id: "person:eve", level: "person" as const, memberships: ["person:eve"] };
    const eveKit = createKit({
      client,
      actor: eve,
      now: () => NOW,
      newId: () => "01980000-0000-7000-8000-000000000900",
    });
    const hers = await eveKit.remember({ scope: "person:eve", content: "eve's note", ref: "t:e" });
    const unknown = "01980000-0000-7000-8000-000000000999";
    const before = ws.plane.events().length;
    const r = await kit.recall("when do we deploy?", {
      candidates: [b.id, hers.id, unknown, a.id],
    });
    expect(r.details.items.map((i) => i.item_id)).toEqual([b.id, a.id]);
    expect(r.text).toContain(`<engram:memory read_id="${r.decision_id}"`);
    expect(r.text).not.toContain("eve's note");
    // One read event, the guard's, recording the counts.
    const appended = ws.plane.events().slice(before);
    expect(appended.map((e) => [e.op, e.id])).toEqual([["read", r.decision_id]]);
    expect(appended[0]?.reason).toMatch(/; guard; 4 ids proposed, 2 admitted$/);
    // Capped at k; and with k alone, the guard's own match.
    const one = await kit.recall("deploys", { candidates: [b.id, a.id], k: 1 });
    expect(one.details.items.map((i) => i.item_id)).toEqual([b.id]);
    const matched = await kit.recall("deploys", { k: 5 });
    expect(matched.details.items.map((i) => i.item_id)).toEqual([a.id]);
    // A list over the limit is refused by the plane, as EngramCallError (400).
    const many = Array.from(
      { length: 201 },
      (_, n) => `01980000-0000-7000-8000-${String(2000 + n).padStart(12, "0")}`,
    );
    const refused = await kit.recall("x", { candidates: many }).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(EngramCallError);
    expect((refused as EngramCallError).status).toBe(400);
  });

  test("get reads one item by its id, and null for one the actor may not read", async () => {
    const { kit, client } = setup();
    const mine = await kit.remember({ scope: "person:dana", content: "mine", ref: "test:4" });
    expect((await kit.get(mine.id)).item?.id).toBe(mine.id);
    const eve = { id: "person:eve", level: "person" as const, memberships: ["person:eve"] };
    const eveKit = createKit({ client, actor: eve, now: () => NOW, newId: () => mine.id });
    const got = await eveKit.get(mine.id);
    expect(got.item).toBeNull();
    expect(got.event).toMatchObject({ op: "read", actor: eve.id, item_ids: [] });
  });

  test("scopes lists what the actor can see", async () => {
    const { kit } = setup();
    expect((await kit.scopes()).scopes).toEqual([{ scope: "person:dana", via: "membership" }]);
  });

  test("a call the plane refuses to decide is EngramCallError with its status", async () => {
    const { kit } = setup();
    const error = await kit.get("not-an-id").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EngramCallError);
    expect((error as EngramCallError).status).toBe(400);
    expect((error as EngramCallError).code).toBe("invalid_call");
  });
});

// Card KITSRC (ADRs 0047 and 0042, amendments of 2026-12-01): on a server that
// answers for a credential, the kit asks GET /viewer who its credential makes
// it, once, before its first call, and makes no call when the credential's
// source is not model or its actor is not the kit's, as `engram mcp --server`
// does (modelSourced, card E8.8). The servers below are the real app in
// process with a key file; no socket, no network.
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const EXPIRES = "2026-12-01T12:00:00.000Z";
const eve = { id: "person:eve", level: "person" as const, memberships: ["person:eve"] };

/** The real app over a workspace, with `auth`, and a log of the paths each client asked for. */
function served(auth: AppAuth | undefined) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const ws = workspaceOf({
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
  });
  const app = createApp(ws, { port: 7313, now: () => NOW, ...(auth ? { auth } : {}) });
  const asked: string[] = [];
  /** A kit for `actor` whose client sends `token` as its bearer credential, when given. */
  const kitWith = (actor: typeof dana, token?: string) => {
    let m = 0;
    const client = createEngramClient({
      baseUrl: "http://127.0.0.1:7313",
      fetch: async (r: Request) => {
        asked.push(`${r.method} ${new URL(r.url).pathname}`);
        if (token !== undefined) r.headers.set("authorization", `Bearer ${token}`);
        return app.fetch(r);
      },
    });
    return createKit({
      client,
      actor,
      now: () => NOW,
      newId: () => `01980000-0000-7000-8000-${String(500 + ++m).padStart(12, "0")}`,
    });
  };
  return { ws, asked, kitWith };
}

/** A server with credentials and a key file: dana's keys of source user and model, eve's of model. */
function credentialed() {
  const dir = mkdtempSync(join(tmpdir(), "engram-kitsrc-"));
  dirs.push(dir);
  const path = join(dir, "keys.json");
  const key = (actor: typeof dana, source: "user" | "model") =>
    createKey(path, { actor: { ...actor, source }, expires: EXPIRES, now: NOW }).key;
  const keys = {
    danaUser: key(dana, "user"),
    danaModel: key(dana, "model"),
    eveModel: key(eve, "model"),
  };
  const credentials = openCredentials({ keys: path }, (p) => p);
  if (credentials === undefined) throw new Error("no credentials");
  return {
    ...served({ mode: "credentials", credentials, resource: "http://127.0.0.1:7313" }),
    keys,
  };
}

/** A client whose server answers GET /viewer with `answer` and refuses anything else. */
function stubbed(answer: () => Response) {
  const asked: string[] = [];
  const client = createEngramClient({
    baseUrl: "http://127.0.0.1:7313",
    fetch: async (r: Request) => {
      const path = new URL(r.url).pathname;
      asked.push(`${r.method} ${path}`);
      if (path === "/api/v1/viewer") return answer();
      return new Response("{}", { status: 500 });
    },
  });
  const kit = createKit({ client, actor: dana, now: () => NOW, newId: () => "x" });
  return { kit, asked };
}

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

async function refusal(p: Promise<unknown>): Promise<EngramCredentialRefused> {
  const error = await p.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(EngramCredentialRefused);
  return error as EngramCredentialRefused;
}

describe("a kit on a server that answers for a credential (card KITSRC)", () => {
  test("a user-sourced key: no remember or recall is made, and the error names source user and the actor", async () => {
    const { kitWith, keys, asked, ws } = credentialed();
    const kit = kitWith(dana, keys.danaUser);
    const write = await refusal(
      kit.remember({ scope: "person:dana", content: "dana prefers tea", ref: "test:k1" }),
    );
    expect(write.refusal).toBe("source");
    expect(write.source).toBe("user");
    expect(write.holder).toBe(dana.id);
    expect(write.actor).toBe(dana.id);
    expect(write.message).toContain("source user");
    expect(write.message).toContain(dana.id);
    // The refusal is cached: every later call is refused without asking again.
    for (const p of [
      kit.recall("tea"),
      kit.get("01980000-0000-7000-8000-000000000001"),
      kit.scopes(),
    ])
      expect((await refusal(p)).refusal).toBe("source");
    expect(asked).toEqual(["GET /api/v1/viewer"]);
    expect(ws.plane.events()).toEqual([]);
  });

  test("a model-sourced key of the kit's own actor works as today, asking /viewer once", async () => {
    const { kitWith, keys, asked } = credentialed();
    const kit = kitWith(dana, keys.danaModel);
    const item = await kit.remember({
      scope: "person:dana",
      content: "dana prefers tea",
      ref: "test:k2",
    });
    expect(item.provenance).toMatchObject({ kind: "model", actor: dana.id });
    const recall = await kit.recall("tea");
    expect(recall.details.items.map((i) => i.content)).toEqual(["dana prefers tea"]);
    expect(recall.event).toMatchObject({ op: "read", actor: dana.id });
    expect(asked).toEqual(["GET /api/v1/viewer", "POST /api/v1/items", "POST /api/v1/read"]);
  });

  test("a key of another actor is refused before any call, naming both actors", async () => {
    const { kitWith, keys, asked, ws } = credentialed();
    const kit = kitWith(dana, keys.eveModel);
    const error = await refusal(kit.recall("tea"));
    expect(error.refusal).toBe("actor");
    expect(error.source).toBe("model");
    expect(error.holder).toBe(eve.id);
    expect(error.message).toContain(eve.id);
    expect(error.message).toContain(dana.id);
    expect(asked).toEqual(["GET /api/v1/viewer"]);
    expect(ws.plane.events()).toEqual([]);
  });

  test("no credential the server accepts is EngramCallError 401, and no call is made", async () => {
    const { kitWith, asked } = credentialed();
    const error = await kitWith(dana)
      .recall("tea")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EngramCallError);
    expect((error as EngramCallError).status).toBe(401);
    expect(asked).toEqual(["GET /api/v1/viewer"]);
  });

  test("a server under the loopback waiver works as today", async () => {
    const { kitWith, asked } = served({ mode: "insecure-loopback" });
    const kit = kitWith(dana);
    await kit.remember({ scope: "person:dana", content: "dana prefers tea", ref: "test:k3" });
    expect((await kit.scopes()).scopes).toEqual([{ scope: "person:dana", via: "membership" }]);
    expect(asked).toEqual(["GET /api/v1/viewer", "POST /api/v1/items", "POST /api/v1/scopes"]);
  });

  test("a server whose /viewer says nothing of a credential is refused: it predates the check", async () => {
    const { kit, asked } = stubbed(() => json({ viewer: { ...dana, source: "model" } }));
    const error = await refusal(
      kit.remember({ scope: "person:dana", content: "x", ref: "test:k4" }),
    );
    expect(error.refusal).toBe("unverified");
    expect(error.message).toContain("GET /api/v1/viewer");
    // Only an explicit false is the waiver; any other value is refused too.
    const truthy = stubbed(() => json({ viewer: null, credential: "false" }));
    expect((await refusal(truthy.kit.scopes())).refusal).toBe("unverified");
    expect([...asked, ...truthy.asked]).toEqual(["GET /api/v1/viewer", "GET /api/v1/viewer"]);
  });

  test("a null or empty /viewer body is refused as unverified, not a raw error (review KITSRC-2)", async () => {
    for (const answer of [
      () => json(null),
      () => new Response("", { status: 200, headers: { "content-type": "application/json" } }),
    ]) {
      const { kit, asked } = stubbed(answer);
      expect((await refusal(kit.recall("x"))).refusal).toBe("unverified");
      expect(asked).toEqual(["GET /api/v1/viewer"]);
    }
  });

  test("a credential the server answers for with no viewer is refused on its source", async () => {
    const { kit } = stubbed(() => json({ viewer: null, credential: true }));
    const error = await refusal(kit.recall("x"));
    expect(error.refusal).toBe("source");
    expect(error.source).toBeUndefined();
  });

  test("a kit built and never used makes no request; concurrent first calls share one check", async () => {
    const { kitWith, keys, asked } = credentialed();
    kitWith(dana, keys.danaUser);
    expect(asked).toEqual([]);
    const kit = kitWith(dana, keys.danaModel);
    await Promise.all([kit.scopes(), kit.recall("tea"), kit.scopes()]);
    expect(asked.filter((a) => a === "GET /api/v1/viewer")).toHaveLength(1);
  });

  test("a /viewer that fails is not cached: the next call asks again", async () => {
    let n = 0;
    const { kit, asked } = stubbed(() => {
      n++;
      if (n === 1) throw new TypeError("fetch failed");
      if (n === 2) return new Response("{}", { status: 503 });
      return json({ viewer: { ...dana, source: "user" }, credential: true });
    });
    await expect(kit.scopes()).rejects.toThrow("fetch failed");
    const unavailable = await kit.scopes().catch((e: unknown) => e);
    expect(unavailable).toBeInstanceOf(EngramCallError);
    expect((unavailable as EngramCallError).status).toBe(503);
    expect((await refusal(kit.scopes())).source).toBe("user");
    expect(asked).toEqual(["GET /api/v1/viewer", "GET /api/v1/viewer", "GET /api/v1/viewer"]);
  });
});
