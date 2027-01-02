// The kit on its own (card E8.14): the namespace mapper, and each call through
// the generated client bound in process to a workspace over the fake store,
// the medium preset and a fixed clock (no socket, no network).
import { rmSync } from "node:fs";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { loadPreset, migrate, openSqlite } from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import {
  Admission,
  type AppAuth,
  createApp,
  createKey,
  openCredentials,
  workspaceOf,
} from "@engram/server";
import { afterAll, describe, expect, test } from "vitest";
import { tempFolder } from "../../../scripts/test/temp.ts";
import {
  createKit,
  EngramCallError,
  EngramCredentialRefused,
  EngramRejected,
  InvalidNamespaceError,
  namespaceOf,
  scopeOf,
  undecidedReason,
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

  test("card GV50's proposal 17: explain answers a read's explanations to its reader only", async () => {
    const { kit, client } = setup();
    await kit.remember({ scope: "person:dana", content: "deploys on fridays", ref: "t:x" });
    const read = await kit.recall("deploys");
    const explained = await kit.explain(read.event.id);
    expect(explained.read_id).toBe(read.event.id);
    expect(explained.explanations).toEqual(read.details.explanations);
    // Another actor's read answers as an id no read holds.
    const eveKit = createKit({ client, actor: eve, now: () => NOW, newId: () => "x" });
    const refused = await eveKit.explain(read.event.id).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(EngramCallError);
    expect((refused as EngramCallError).status).toBe(404);
  });

  test("card GV50's proposal 17: check answers the decision remember would get, storing nothing", async () => {
    const { kit, ws } = setup();
    const before = ws.plane.events().length;
    const denied = await kit.check({ scope: "person:eve", content: "not mine", ref: "t:c1" });
    expect(denied).toMatchObject({ decision: "deny", policy_id: "engram/write/membership" });
    const allowed = await kit.check({ scope: "person:dana", content: "mine", ref: "t:c2" });
    expect(allowed.decision).toBe("allow");
    expect(ws.plane.events()).toHaveLength(before);
    expect(
      await ws.plane.read({ ...dana, source: "model" }, { text: "mine", at: NOW }),
    ).toMatchObject({ items: [] });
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

// Card GV35: the guard before every model call. A kit built with `guard`
// answers recall(text) through POST /guard with the deadline; without it the
// request is today's POST /read, byte for byte. The workspace's timer is a
// fake (constant, so a deadline above 0 never cuts), and so is the kit's clock.
describe("a kit with the guard option (card GV35)", () => {
  function guarded(guard?: { deadline_ms: number; k?: number; purpose?: string }) {
    const db = openSqlite(":memory:");
    migrate(db);
    let n = 0;
    const ws = workspaceOf({
      db,
      adapter: createFakeAdapter(),
      policy: loadPreset("medium"),
      newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
      timer: () => 0,
    });
    const app = createApp(ws, { port: 7313, now: () => NOW });
    const sent: { path: string; body: string }[] = [];
    const client = createEngramClient({
      baseUrl: "http://127.0.0.1:7313",
      fetch: async (r: Request) => {
        sent.push({ path: `${r.method} ${new URL(r.url).pathname}`, body: await r.clone().text() });
        return app.fetch(r);
      },
    });
    let m = 0;
    let t = 100;
    const options = {
      client,
      actor: dana,
      now: () => NOW,
      newId: () => `01980000-0000-7000-8000-${String(500 + ++m).padStart(12, "0")}`,
      // The kit's own clock: each reading 1.5 ms after the last.
      clock: () => (t += 1.5),
    };
    return { ws, sent, options, kit: guard === undefined ? createKit(options) : undefined };
  }

  test("recall(text) sends POST /guard with the deadline and returns its decision id and timings", async () => {
    const { ws, sent, options } = guarded();
    const kit = createKit({ ...options, guard: { deadline_ms: 50, k: 3 } });
    await kit.remember({ scope: "person:dana", content: "deploys on fridays", ref: "t:g1" });
    const before = ws.plane.events().length;
    const r = await kit.recall("deploys");
    const last = sent.at(-1);
    expect(last?.path).toBe("POST /api/v1/guard");
    expect(JSON.parse(last?.body ?? "{}")).toEqual({
      actor: { ...dana, source: "model" },
      question: "deploys",
      k: 3,
      deadline_ms: 50,
    });
    const appended = ws.plane.events().slice(before);
    expect(appended.map((e) => e.op)).toEqual(["read"]);
    expect(appended[0]?.reason).toMatch(/; guard$/);
    if (r.decision_id === null) throw new Error("the guard decided nothing");
    expect(r.decision_id).toBe(appended[0]?.id);
    expect(r.details.items.map((i) => i.content)).toEqual(["deploys on fridays"]);
    expect(r.text).toContain(`<engram:memory read_id="${r.decision_id}"`);
    expect(r).toMatchObject({ complete: true, cut: null, deadline_ms: 50, elapsed_ms: 1.5 });
    // No read went around the guard.
    expect(sent.map((s) => s.path)).not.toContain("POST /api/v1/read");
  });

  test("without the option recall(text) is today's POST /read, byte for byte", async () => {
    const { sent, kit } = guarded();
    const r = await kit?.recall("deploys");
    expect(sent.at(-1)).toEqual({
      path: "POST /api/v1/read",
      body: '{"actor":{"id":"person:dana","level":"person","memberships":["person:dana"],"source":"model"},"text":"deploys"}',
    });
    expect(r?.event).toMatchObject({ op: "read" });
    expect(Object.keys(r ?? {}).sort()).toEqual(["details", "event", "text"]);
  });

  test("a deadline cut at the lock is an empty, undecided recall: no read and no fallback", async () => {
    const { ws, sent, options } = guarded();
    const kit = createKit({ ...options, guard: { deadline_ms: 0 } });
    await kit.remember({ scope: "person:dana", content: "deploys on fridays", ref: "t:g2" });
    const before = ws.plane.events().length;
    const r = await kit.recall("deploys");
    expect(r).toMatchObject({
      decision_id: null,
      details: null,
      text: "",
      complete: false,
      deadline_ms: 0,
      policy_id: "engram/guard/deadline",
      cut: { rule: "engram/guard/deadline", stage: "lock", fetched: 0, ranked: 0 },
    });
    expect(ws.plane.events()).toHaveLength(before);
    expect(sent.map((s) => s.path).filter((p) => p !== "POST /api/v1/items")).toEqual([
      "GET /api/v1/viewer",
      "POST /api/v1/guard",
    ]);
  });

  test("a guard the server's admission control refuses is an undecided recall naming the refusal, and thrown when no deadline was sent (card GV22)", async () => {
    const { ws, options } = guarded();
    const app = createApp(ws, {
      port: 7313,
      now: () => NOW,
      // One guard, then none: the clock never moves, so the bucket never refills.
      admission: new Admission(
        { queue: 8, share: 100, rate: { per_second: 1, burst: 1 }, wait_ms: null },
        () => 0,
      ),
    });
    const client = createEngramClient({
      baseUrl: "http://127.0.0.1:7313",
      fetch: async (r: Request) => app.fetch(r),
    });
    const kit = createKit({ ...options, client, guard: { deadline_ms: 50 } });
    await kit.remember({ scope: "person:dana", content: "deploys on fridays", ref: "t:g3" });
    expect((await kit.recall("deploys")).decision_id).not.toBeNull();
    const before = ws.plane.events().length;
    const r = await kit.recall("deploys");
    expect(r).toMatchObject({
      decision_id: null,
      details: null,
      text: "",
      complete: false,
      policy_id: "engram/guard/rate",
      cut: { rule: "engram/guard/rate", stage: "admission", fetched: 0, ranked: 0 },
    });
    expect(undecidedReason("engram/guard/rate")).toMatch(/past its rate/);
    const plain = createKit({ ...options, client });
    const e = await plain.recall("deploys", { k: 1 }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(EngramCallError);
    expect((e as Error).message).toMatch(/decided nothing: this actor is past its rate/);
    expect(ws.plane.events()).toHaveLength(before);
  });

  test("a client whose fetch gives up bounds a guard on a stalled server: the recall rejects, and nothing is read", async () => {
    // The README's way to bound a call end to end: the deadline is the server's.
    const { options, sent } = guarded();
    const gaveUp = new AbortController();
    const client = createEngramClient({
      baseUrl: "http://127.0.0.1:7313",
      fetch: async (r) => {
        const path = new URL(r.url).pathname;
        if (path !== "/api/v1/guard") return Response.json({ credential: false, viewer: null });
        sent.push({ path: `${r.method} ${path}`, body: "" });
        return new Promise<Response>((_, reject) => {
          gaveUp.signal.addEventListener("abort", () => reject(gaveUp.signal.reason));
          queueMicrotask(() => gaveUp.abort(new DOMException("timed out", "TimeoutError")));
        });
      },
    });
    const kit = createKit({ ...options, client, guard: { deadline_ms: 50 } });
    await expect(kit.recall("deploys")).rejects.toMatchObject({ name: "TimeoutError" });
    expect(sent.map((s) => s.path)).toEqual(["POST /api/v1/guard"]);
  });

  test("per-call options take the kit's deadline: candidates go through the same guard", async () => {
    const { sent, options } = guarded();
    const kit = createKit({ ...options, guard: { deadline_ms: 40 } });
    const a = await kit.remember({ scope: "person:dana", content: "the wiki", ref: "t:g3" });
    const r = await kit.recall("where?", { candidates: [a.id], k: 2 });
    expect(JSON.parse(sent.at(-1)?.body ?? "{}")).toEqual({
      actor: { ...dana, source: "model" },
      question: "where?",
      k: 2,
      deadline_ms: 40,
      candidates: [a.id],
    });
    expect(r.details?.items.map((i) => i.item_id)).toEqual([a.id]);
    // explain takes a guard's decision id.
    if (r.decision_id === null) throw new Error("the guard decided nothing");
    expect((await kit.explain(r.decision_id)).explanations).toHaveLength(1);
  });

  test("a cut at the rank is a shorter context, carried with complete false and where it was cut", async () => {
    // The server's answer is canned here: a rank cut depends on time, which
    // the plane's own property (test/property/deadline.test.ts) drives.
    const item = {
      id: "01980000-0000-7000-8000-000000000501",
      class: "semantic",
      scope: "person:dana",
      owner: dana.id,
      content: "deploys on fridays",
      provenance: { kind: "model", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: dana.id },
      confidence: 0.5,
      valid_from: NOW,
      valid_to: null,
      ttl: null,
      grants: [],
      version: 1,
      lineage: [],
      status: "active",
      store_ref: null,
      schema_version: 1,
    };
    const answer = {
      items: [item],
      explanations: [
        {
          item_id: item.id,
          rank: 1,
          score: { total: 1, components: { relevance: 1 } },
          policy_id: "preset.medium/read/person",
          grants_used: [],
        },
      ],
      filtered: 0,
      decision_id: "01980000-0000-7000-8000-000000000777",
      policy_id: "preset.medium/read/person",
      complete: false,
      cut: { rule: "engram/guard/deadline", stage: "rank", fetched: 3, ranked: 1 },
      adoption: null,
      policy: "preset.medium v1",
    };
    const client = createEngramClient({
      baseUrl: "http://127.0.0.1:7313",
      fetch: async (r: Request) =>
        new URL(r.url).pathname === "/api/v1/viewer"
          ? json({ viewer: null, credential: false })
          : json(answer),
    });
    const kit = createKit({
      client,
      actor: dana,
      now: () => NOW,
      newId: () => "x",
      guard: { deadline_ms: 5 },
      clock: () => 7,
    });
    const r = await kit.recall("deploys");
    expect(r).toMatchObject({
      decision_id: answer.decision_id,
      complete: false,
      cut: answer.cut,
      deadline_ms: 5,
      elapsed_ms: 0,
    });
    expect(r.details?.items).toHaveLength(1);
  });

  test("a deadline the plane refuses is EngramCallError (400), never a read", async () => {
    const { sent, options } = guarded();
    const kit = createKit({ ...options, guard: { deadline_ms: 60_001 } });
    const error = await kit.recall("deploys").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EngramCallError);
    expect((error as EngramCallError).status).toBe(400);
    expect(sent.map((s) => s.path)).not.toContain("POST /api/v1/read");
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
  const dir = tempFolder("engram-kitsrc-");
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
    // Card GV59e2: a check that passed is asked no more, and a recall is sent in the turn it is asked.
    await kit.ready();
    const before = asked.length;
    const recalled = kit.recall("freeze").catch(() => undefined);
    expect(asked.slice(before)).toEqual(["POST /api/v1/read"]);
    await recalled;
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

  test("card GV21: a guard whose database connection was lost is an error that says so, never an empty recall", async () => {
    const client = createEngramClient({
      baseUrl: "http://127.0.0.1:7313",
      fetch: async (r: Request) =>
        new URL(r.url).pathname === "/api/v1/viewer"
          ? json({ viewer: null, credential: false })
          : json({
              items: [],
              explanations: [],
              filtered: 0,
              decision_id: null,
              policy_id: "engram/guard/connection-lost",
              complete: false,
              cut: { rule: "engram/guard/connection-lost", stage: "lock", fetched: 0, ranked: 0 },
              adoption: null,
              policy: "medium v1",
            }),
    });
    const kit = createKit({ client, actor: dana, now: () => NOW, newId: () => "x" });
    await expect(kit.recall("tea", {})).rejects.toThrow(
      /released nothing: the connection to the log's database was lost; ask again/,
    );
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
