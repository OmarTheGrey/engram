// `engram mcp --server <url>` keeps the MCP surface's promise that every call
// is made with source model (card E8.8, the orchestrator's decision on finding
// 2026-12-01-e8-8-finding-mcp-source-over-server): a server with credentials
// stamps each call with its credential's source (ADR 0042), so at startup
// the MCP server asks GET /viewer who its token is and starts only when that
// source is model. A user-sourced token, or none, is refused (exit 2) before
// any tool is served; a model-sourced one starts, a memory_write lands as
// model content, and memory_approve (--review) is the plane's deny for a
// model, as in process.
import { mkdirSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { type Actor, itemById, loadPreset, type MemoryItem } from "@engram/core";
import { AGENT_TOOLS, answerFields } from "@engram/mcp";
import { attestations, listen, openCredentials, openWorkspace } from "@engram/server";
import { describe, expect, it } from "vitest";
import { registerMcpTools } from "../src/mcp-tools.ts";
import { cli, HOME, NOW, tempDir, testId } from "./helpers.ts";

const EXPIRES = "2026-12-25T12:00:00.000Z";
const HELD = "01960000-0000-7000-8000-00000000a001";
const WRITTEN = "01960000-0000-7000-8000-00000000a002";
const ADA = ["--as", "person:ada", "--member", "team:platform", "--member", "role:lead"];
const OMAR: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:platform"],
  source: "user",
};

const freePort = () =>
  new Promise<number>((done, fail) => {
    const probe = createServer();
    probe.once("error", fail);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => done(typeof address === "object" && address ? address.port : 0));
    });
  });

/**
 * A server with credentials over a routed policy, omar's team write held, and
 * ada's key of `source`; with `delegate`, also ada's user-sourced key, the
 * authority key of card E8.18.
 */
async function served(source: "model" | "user", delegate = false) {
  const dir = await tempDir();
  const keys = join(dir, "keys.json");
  const keyOf = async (src: "model" | "user", delegated = false) => {
    const made = await cli([
      ...["key", "create", "--keys", keys, ...ADA, "--member", "person:ada"],
      ...["--source", src, "--expires", EXPIRES, ...(delegated ? ["--delegate"] : [])],
    ]);
    expect(made.code).toBe(0);
    return made.out.split("\n")[0] ?? "";
  };
  const key = await keyOf(source);
  // Review finding 3: the authority key is marked for delegated acts.
  const authorityKey = delegate ? await keyOf("user", true) : undefined;
  const medium = loadPreset("medium");
  const policy = join(dir, "routed.yaml");
  await writeFile(
    policy,
    JSON.stringify({
      ...medium,
      id: "fixture.mcp-source",
      write: medium.write.map((r) => (r.scope === "team" ? { ...r, requires_review: true } : r)),
      approval: { routes: [{ scope: "team", approvers: ["role:lead"] }] },
    }),
  );
  let n = 0;
  const root = join(dir, "mem");
  mkdirSync(root);
  const workspace = openWorkspace({
    root,
    owner: "ada",
    db: ":memory:",
    policy,
    cwd: dir,
    home: HOME,
    env: {},
    newId: () => testId(870_000 + ++n),
  });
  workspace.open();
  const held = await workspace.plane.write(
    OMAR,
    {
      id: HELD,
      class: "semantic",
      scope: "team:platform",
      owner: OMAR.id,
      content: "The platform team deploys on Tuesdays.",
      provenance: { kind: "user", ref: "test", hash: `sha256:${"0".repeat(64)}`, actor: OMAR.id },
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
    } as MemoryItem,
    NOW,
  );
  expect(held.item?.status).toBe("candidate");
  const credentials = openCredentials({ keys }, (p) => p);
  if (credentials === undefined) throw new Error("no credentials");
  const server = await listen(workspace, { port: 0, now: () => NOW, auth: { credentials } });
  return {
    url: server.url,
    key,
    authorityKey,
    workspace,
    close: async () => {
      await server.close();
      workspace.close();
    },
  };
}

/** One JSON-RPC message of a streamable HTTP reply, JSON or a server-sent event. */
async function rpc(url: string, body: object, session?: string) {
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(session ? { "mcp-session-id": session } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  const data = text.includes("data:")
    ? (text.split("\n").find((l) => l.startsWith("data:")) ?? "").slice(5)
    : text;
  return {
    session: r.headers.get("mcp-session-id") ?? undefined,
    message: JSON.parse(data || "{}"),
  };
}

describe("engram mcp --server starts only with a model-sourced credential", () => {
  it("refuses a user-sourced token, and no token, with exit 2 and how to make a model key", async () => {
    const s = await served("user");
    try {
      const user = await cli(["mcp", ...ADA, "--server", s.url], {
        env: { ENGRAM_TOKEN: s.key },
      });
      expect(user.code).toBe(2);
      expect(user.err).toContain("source user");
      expect(user.err).toContain("engram key create");
      expect(user.err).toContain("--source model");
      // The same through ENGRAM_SERVER_URL, and with --review.
      const env = await cli(["mcp", ...ADA, "--review"], {
        env: { ENGRAM_TOKEN: s.key, ENGRAM_SERVER_URL: s.url },
      });
      expect(env.code).toBe(2);
      expect(env.err).toContain("--source model");
      const none = await cli(["mcp", ...ADA, "--server", s.url]);
      expect(none.code).toBe(2);
      expect(none.err).toContain("--source model");
    } finally {
      await s.close();
    }
  });

  it("starts with a model-sourced token: memory_write lands as model content and memory_approve is the plane's deny", async () => {
    const s = await served("model");
    const port = await freePort();
    const stop = new AbortController();
    const running = cli(
      [
        ...["mcp", "--http", String(port), "--insecure-loopback", ...ADA, "--member", "person:ada"],
        ...["--server", s.url, "--review"],
      ],
      { env: { ENGRAM_TOKEN: s.key }, stop: stop.signal },
    );
    try {
      const url = `http://127.0.0.1:${port}/mcp`;
      let init: Awaited<ReturnType<typeof rpc>> | undefined;
      for (let i = 0; i < 200 && init === undefined; i++)
        init = await rpc(url, {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "t", version: "0" },
          },
        }).catch(async () => {
          await new Promise((wait) => setTimeout(wait, 50));
          return undefined;
        });
      expect(init?.session).toBeDefined();
      const session = init?.session;
      await rpc(url, { jsonrpc: "2.0", method: "notifications/initialized" }, session).catch(
        () => undefined,
      );
      const call = (id: number, name: string, args: object) =>
        rpc(
          url,
          { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } },
          session,
        );
      const written = await call(2, "memory_write", {
        scope: "person:ada",
        content: "Ada prefers short reviews.",
      });
      expect(written.message.result?.isError).toBeUndefined();
      const event = s.workspace.plane
        .events()
        .find((e) => e.op === "write" && e.actor === "person:ada");
      expect(event?.decision).toBe("allow");
      const item = itemById(s.workspace.deps.db, event?.item_id ?? WRITTEN);
      expect(item?.provenance.kind).toBe("model");
      // Card E8.18: the agent profile asks a confirm token first; with it, the
      // plane's deny (no ENGRAM_AUTHORITY_TOKEN, so governance is the model's).
      const plan = await call(3, "memory_approve", { item_id: HELD, to: "team:platform" });
      expect(answerFields(plan.message.result ?? {})?.outcome).toBe("plan");
      const approve = await call(4, "memory_approve", {
        item_id: HELD,
        to: "team:platform",
        confirm: answerFields(plan.message.result ?? {})?.confirm,
      });
      expect(approve.message.result?.isError).toBe(true);
      expect(JSON.stringify(approve.message.result)).toContain("engram/promote/reviewer");
      expect(itemById(s.workspace.deps.db, HELD)?.status).toBe("candidate");
    } finally {
      stop.abort();
      await running;
      await s.close();
    }
  });
});

/** A transport answering GET /viewer with `answer` and nothing else: a stub server. */
const stub =
  (answer: object) => (): ((request: Request) => Promise<Response>) => async (request) => {
    if (new URL(request.url).pathname !== "/api/v1/viewer")
      return new Response("{}", { status: 404 });
    return new Response(JSON.stringify(answer), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
const STUB = "http://127.0.0.1:1";
const adaWith = (source: string) => ({
  id: "person:ada",
  level: "person",
  memberships: ["person:ada"],
  source,
});

describe("the startup check fails closed (verification N1 and N2)", () => {
  it("refuses a server whose /viewer says nothing of a credential: it predates the check", async () => {
    const old = await cli(["mcp", "--as", "person:ada", "--server", STUB], {
      transport: stub({ viewer: adaWith("user") }),
    });
    expect(old.code).toBe(2);
    expect(old.err).toContain("predates");
    expect(old.err).toContain("upgrade");
  });

  it("refuses a credential whose actor is not the --as actor, naming both", async () => {
    const other = await cli(["mcp", "--as", "person:omar", "--server", STUB], {
      transport: stub({ viewer: adaWith("model"), credential: true }),
    });
    expect(other.code).toBe(2);
    expect(other.err).toContain("person:omar");
    expect(other.err).toContain("person:ada");
  });

  it("control: a model credential of the --as actor, and a waiver server, pass the check", async () => {
    for (const answer of [
      { viewer: adaWith("model"), credential: true },
      { viewer: null, credential: false },
    ]) {
      const ok = await cli(["mcp", "--as", "person:ada", "--server", STUB], {
        transport: stub(answer),
      });
      // Past the check, stdio needs a terminal the test does not give: that is the refusal seen.
      expect(ok.err, JSON.stringify(answer)).toContain("standard input");
    }
  });
});

/**
 * A stub /viewer answering each call with the next answer in order (card
 * E8.18): the first is ENGRAM_TOKEN's check, the second the authority key's.
 * A test transport sees the request before the client adds its bearer, so
 * the order stands for the credential.
 */
const stubSeq = (answers: object[]) => {
  // One count across every client the command builds, each of which wraps its own fetch.
  let n = 0;
  return (): ((request: Request) => Promise<Response>) => async (request) => {
    if (new URL(request.url).pathname !== "/api/v1/viewer")
      return new Response("{}", { status: 404 });
    const answer = answers[n++];
    if (answer === undefined) return new Response("{}", { status: 401 });
    return new Response(JSON.stringify(answer), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
};

describe("card E8.18: --tools, --authority and --toolsets", () => {
  it("refuses a profile, a mode or a toolset it does not know, and the agent flags with --tools c7", async () => {
    const base = ["mcp", "--as", "person:ada", "--db", ":memory:"];
    for (const [args, says] of [
      [["--tools", "all"], "--tools all is not a profile"],
      [["--authority", "root"], "--authority root is not delegated or model"],
      [["--toolsets", "audit,nope"], "--toolsets nope: no such toolset"],
      [["--tools", "c7", "--authority", "model"], "apply to the agent profile"],
      [["--tools", "c7", "--toolsets", "audit"], "apply to the agent profile"],
    ] as const) {
      const r = await cli([...base, ...args]);
      expect(r.code, args.join(" ")).toBe(2);
      expect(r.err).toContain(says);
    }
  });

  it("refuses --authority delegated over --http with credentials (backlog row)", async () => {
    const dir = await tempDir();
    const keys = join(dir, "keys.json");
    const made = await cli([
      ...["key", "create", "--keys", keys, "--as", "person:ada"],
      ...["--source", "model", "--expires", EXPIRES],
    ]);
    expect(made.code).toBe(0);
    const r = await cli([
      ...["mcp", "--http", "0", "--keys", keys, "--db", ":memory:"],
      ...["--authority", "delegated"],
    ]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("Delegated authority over the MCP's HTTP transport");
  });

  const MODEL = { viewer: adaWith("model"), credential: true };
  const USER = { viewer: adaWith("user"), credential: true, delegate: true };
  const ARGS = ["mcp", "--as", "person:ada", "--server", STUB];

  it("over --server with credentials, delegates to ENGRAM_AUTHORITY_TOKEN when it is ada's user key", async () => {
    const ok = await cli(ARGS, {
      env: { ENGRAM_TOKEN: "m", ENGRAM_AUTHORITY_TOKEN: "u" },
      transport: stubSeq([MODEL, USER]),
    });
    expect(ok.err).not.toContain("ENGRAM_AUTHORITY_TOKEN is not set");
    expect(ok.err).toContain("standard input");
  });

  it("without ENGRAM_AUTHORITY_TOKEN, falls back to --authority model and says so; refuses when delegated was asked for", async () => {
    const fallback = await cli(ARGS, {
      env: { ENGRAM_TOKEN: "m" },
      transport: stubSeq([MODEL]),
    });
    expect(fallback.err).toContain("ENGRAM_AUTHORITY_TOKEN is not set");
    expect(fallback.err).toContain("standard input");
    const asked = await cli([...ARGS, "--authority", "delegated"], {
      env: { ENGRAM_TOKEN: "m" },
      transport: stubSeq([MODEL]),
    });
    expect(asked.code).toBe(2);
    expect(asked.err).toContain("needs ENGRAM_AUTHORITY_TOKEN");
  });

  it("refuses an authority key that is not user-sourced, or not the same actor's", async () => {
    const model = await cli(ARGS, {
      env: { ENGRAM_TOKEN: "m", ENGRAM_AUTHORITY_TOKEN: "m2" },
      transport: stubSeq([MODEL, MODEL]),
    });
    expect(model.code).toBe(2);
    expect(model.err).toContain("must be a user-sourced credential");
    const other = await cli(ARGS, {
      env: { ENGRAM_TOKEN: "m", ENGRAM_AUTHORITY_TOKEN: "o" },
      transport: stubSeq([
        MODEL,
        { viewer: { ...adaWith("user"), id: "person:omar" }, credential: true, delegate: true },
      ]),
    });
    expect(other.code).toBe(2);
    expect(other.err).toContain("person:omar");
    expect(other.err).toContain("person:ada");
  });

  it("refuses a user-sourced authority key that is not marked for delegation, naming the command that makes one (finding 3)", async () => {
    const plain = await cli(ARGS, {
      env: { ENGRAM_TOKEN: "m", ENGRAM_AUTHORITY_TOKEN: "u" },
      transport: stubSeq([MODEL, { viewer: adaWith("user"), credential: true, delegate: false }]),
    });
    expect(plain.code).toBe(2);
    expect(plain.err).toContain("not marked for delegated acts");
    expect(plain.err).toContain("--source user --delegate");
  });

  it("card TW62's second review, finding E: refuses a key an agent made for its person as the authority token, saying what it is", async () => {
    const minted = await cli(ARGS, {
      env: { ENGRAM_TOKEN: "m", ENGRAM_AUTHORITY_TOKEN: "k" },
      transport: stubSeq([
        MODEL,
        { viewer: adaWith("user"), credential: true, delegate: false, minted: true },
      ]),
    });
    expect(minted.code).toBe(2);
    expect(minted.err).toContain("a key an agent made for person:ada");
    expect(minted.err).not.toContain("as the person's own");
    expect(minted.err).toContain("--source user --delegate");
  });

  it("accepts --toolsets naming a toolset the CLI's extra tools declare (finding 9)", async () => {
    const off = registerMcpTools({
      name: "engram_dummy",
      title: "Dummy",
      description: "A stand-in for a CLI-supplied tool.",
      // An empty object schema, borrowed: the CLI has no TypeBox of its own.
      parameters: (
        AGENT_TOOLS.find((t) => t.name === "memory_policy") as (typeof AGENT_TOOLS)[number]
      ).parameters,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      // A toolset no tool of card E8.20 declares, so its removal is seen.
      toolset: "stand-in",
      acts: "none",
      example: {},
      run: async () => ({ text: "ok" }),
    });
    try {
      const ok = await cli([
        "mcp",
        "--as",
        "person:ada",
        "--db",
        ":memory:",
        "--toolsets",
        "stand-in",
      ]);
      expect(ok.err).not.toContain("no such toolset");
      expect(ok.err).toContain("standard input");
    } finally {
      off();
    }
    const gone = await cli([
      "mcp",
      "--as",
      "person:ada",
      "--db",
      ":memory:",
      "--toolsets",
      "stand-in",
    ]);
    expect(gone.code).toBe(2);
    expect(gone.err).toContain("no such toolset");
  });

  it("over --http with credentials, says that governance falls back to model (finding 9)", async () => {
    const dir = await tempDir();
    const keys = join(dir, "keys.json");
    const made = await cli([
      ...["key", "create", "--keys", keys, "--as", "person:ada"],
      ...["--source", "model", "--expires", EXPIRES],
    ]);
    expect(made.code).toBe(0);
    const stop = new AbortController();
    stop.abort();
    const r = await cli(["mcp", "--http", "0", "--keys", keys, "--db", ":memory:"], {
      stop: stop.signal,
    });
    expect(r.err).toContain("governance acts are made with source model (--authority model)");
  });

  it("end to end: with both keys, ada's agent approves omar's held write, attested on the server as the delegation key", async () => {
    const s = await served("model", true);
    const port = await freePort();
    const stop = new AbortController();
    const running = cli(
      [
        ...["mcp", "--http", String(port), "--insecure-loopback", ...ADA, "--member", "person:ada"],
        ...["--server", s.url],
      ],
      {
        env: { ENGRAM_TOKEN: s.key, ENGRAM_AUTHORITY_TOKEN: s.authorityKey ?? "" },
        stop: stop.signal,
      },
    );
    try {
      const url = `http://127.0.0.1:${port}/mcp`;
      let init: Awaited<ReturnType<typeof rpc>> | undefined;
      for (let i = 0; i < 200 && init === undefined; i++)
        init = await rpc(url, {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "t", version: "0" },
          },
        }).catch(async () => {
          await new Promise((wait) => setTimeout(wait, 50));
          return undefined;
        });
      const session = init?.session;
      expect(session).toBeDefined();
      await rpc(url, { jsonrpc: "2.0", method: "notifications/initialized" }, session).catch(
        () => undefined,
      );
      const call = (id: number, name: string, args: object) =>
        rpc(
          url,
          { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } },
          session,
        );
      const context = await call(2, "memory_context", {});
      expect(answerFields(context.message.result ?? {})).toMatchObject({
        authority: "delegated",
        sources: { content: "model", governance: "user" },
        credential: true,
      });
      // An approval takes a confirm token: the plan first, then the act.
      const plan = await call(3, "memory_approve", { item_id: HELD, to: "team:platform" });
      expect(answerFields(plan.message.result ?? {})?.outcome).toBe("plan");
      const approve = await call(5, "memory_approve", {
        item_id: HELD,
        to: "team:platform",
        confirm: answerFields(plan.message.result ?? {})?.confirm,
      });
      expect(approve.message.result?.isError).toBeUndefined();
      expect(itemById(s.workspace.deps.db, HELD)?.status).toBe("active");
      const written = await call(4, "memory_write", {
        scope: "person:ada",
        content: "Ada's note.",
      });
      expect(written.message.result?.isError).toBeUndefined();
      const event = s.workspace.plane
        .events()
        .find((e) => e.op === "write" && e.actor === "person:ada");
      expect(itemById(s.workspace.deps.db, event?.item_id ?? WRITTEN)?.provenance.kind).toBe(
        "model",
      );
      // The server attests each act with the key that made it: the approval
      // with ada's user key, the write with her model key (ADR 0042).
      const approval = s.workspace.plane
        .events()
        .find((e) => e.item_id === HELD && e.actor === "person:ada" && e.decision === "allow");
      const rows = attestations(s.workspace.deps.db);
      const of = (id: string | undefined) => rows.find((r) => r.event_id === id);
      expect(of(approval?.id)).toMatchObject({ method: "delegated", actor: "person:ada" });
      expect(of(event?.id)).toMatchObject({ method: "api_key", actor: "person:ada" });
      expect(of(approval?.id)?.subject).not.toBe(of(event?.id)?.subject);
    } finally {
      stop.abort();
      await running;
      await s.close();
    }
  });
});
