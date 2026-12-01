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
import { listen, openCredentials, openWorkspace } from "@engram/server";
import { describe, expect, it } from "vitest";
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

/** A server with credentials over a routed policy, omar's team write held, and ada's key of `source`. */
async function served(source: "model" | "user") {
  const dir = await tempDir();
  const keys = join(dir, "keys.json");
  const made = await cli([
    ...["key", "create", "--keys", keys, ...ADA, "--member", "person:ada"],
    ...["--source", source, "--expires", EXPIRES],
  ]);
  expect(made.code).toBe(0);
  const key = made.out.split("\n")[0] ?? "";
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
      const approve = await call(3, "memory_approve", { item_id: HELD, to: "team:platform" });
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
