// Card E8.8 over MCP: memory_approvals, memory_approve and memory_reject are
// listed only when the server is launched with `review` (the four tools stay
// condition C7's otherwise). Every call is the launch actor's with source
// model, so the queue is the one Plane.approvals gives that actor, and an
// approval or a refusal the agent attempts is decided by the plane: ADR
// 0026's reviewer rule admits only a user-sourced reviewer, so it is one
// deny event, the record of the attempt.
import { createFakeAdapter } from "@engram/adapters";
import { type Actor, loadPreset, migrate, openSqlite, type Policy } from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import { createApp, workspaceOf } from "@engram/server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { createMcpServer, toolList } from "../src/server.ts";
import { id, NOW, textOf } from "./helpers.ts";

const OMAR: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:platform"],
  source: "user",
};
const ADA: Actor = {
  id: "person:ada",
  level: "person",
  memberships: ["person:ada", "team:platform", "role:lead"],
};
const EVE: Actor = { id: "person:eve", level: "person", memberships: ["person:eve"] };
const HELD = id(501);

function routed(): Policy {
  const medium = loadPreset("medium");
  return {
    ...medium,
    write: medium.write.map((r) => (r.scope === "team" ? { ...r, requires_review: true } : r)),
    approval: { routes: [{ scope: "team", approvers: ["role:lead"], expires_after: 3600 }] },
  };
}

async function connect(review: boolean, actor: Actor = ADA) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const workspace = workspaceOf({
    db,
    adapter: createFakeAdapter(),
    policy: routed(),
    newId: () => id(++n),
  });
  const app = createApp(workspace, { port: 7313, now: () => NOW });
  const http = createEngramClient({
    baseUrl: "http://127.0.0.1:7313",
    fetch: async (request) => app.fetch(request),
  });
  const written = await workspace.plane.write(
    OMAR,
    {
      id: HELD,
      class: "semantic",
      scope: "team:platform",
      owner: OMAR.id,
      content: "The platform team deploys on Tuesdays.",
      provenance: {
        kind: "user",
        ref: "fixture",
        hash: `sha256:${"0".repeat(64)}`,
        actor: OMAR.id,
      },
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
    },
    NOW,
  );
  expect(written.item?.status).toBe("candidate");
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  await createMcpServer({
    client: http,
    actor,
    now: () => NOW,
    newId: () => id(900),
    ...(review ? { review: true } : {}),
  }).connect(serverSide);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(clientSide);
  return { workspace, client };
}

const REVIEW_TOOLS = ["memory_approvals", "memory_approve", "memory_reject"];

describe("the approval tools", () => {
  it("are listed only when asked for, after the others", async () => {
    const off = await (await connect(false)).client.listTools();
    for (const name of REVIEW_TOOLS) expect(off.tools.map((t) => t.name)).not.toContain(name);
    const on = await (await connect(true)).client.listTools();
    expect(on.tools.slice(-3).map((t) => t.name)).toEqual(REVIEW_TOOLS);
    expect(toolList().map((t) => t.name)).toHaveLength(4);
    expect(
      toolList({ review: true })
        .map((t) => t.name)
        .slice(-3),
    ).toEqual(REVIEW_TOOLS);
  });

  it("memory_approvals gives the launch actor its queue, and an outsider none; no event", async () => {
    const { workspace, client } = await connect(true);
    const logged = workspace.plane.events().length;
    const list = JSON.parse(textOf(await client.callTool({ name: "memory_approvals" })));
    expect(list.requests).toHaveLength(1);
    // A model is no reviewer (ADR 0026): it sees the request and may not decide it.
    expect(list.requests[0]).toMatchObject({
      item_id: HELD,
      target: "team:platform",
      approvers: ["role:lead"],
      state: "pending",
      may_decide: false,
    });
    const outsider = (await connect(true, EVE)).client;
    const none = JSON.parse(textOf(await outsider.callTool({ name: "memory_approvals" })));
    expect(none.requests).toEqual([]);
    expect(workspace.plane.events()).toHaveLength(logged);
  });

  it("an approval or a refusal the agent attempts is one deny event under the reviewer rule", async () => {
    const { workspace, client } = await connect(true);
    const approve = await client.callTool({
      name: "memory_approve",
      arguments: { item_id: HELD, to: "team:platform", reviewed_version: 1 },
    });
    expect(approve.isError).toBe(true);
    expect(textOf(approve)).toContain("engram/promote/reviewer");
    const reject = await client.callTool({
      name: "memory_reject",
      arguments: { item_id: HELD, reason: "the agent disagrees" },
    });
    expect(reject.isError).toBe(true);
    expect(textOf(reject)).toContain("engram/promote/reviewer");
    const last = workspace.plane.events().slice(-2);
    expect(last.map((e) => [e.actor, e.decision, e.policy_id])).toEqual([
      ["person:ada", "deny", "engram/promote/reviewer"],
      ["person:ada", "deny", "engram/promote/reviewer"],
    ]);
    // The candidate stays held: nothing was retired or promoted.
    expect(workspace.plane.events().filter((e) => e.decision === "allow")).toHaveLength(1);
  });

  it("refuses a malformed call before it reaches the plane", async () => {
    const { workspace, client } = await connect(true);
    const logged = workspace.plane.events().length;
    const r = await client.callTool({ name: "memory_reject", arguments: { item_id: HELD } });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain("invalid arguments");
    expect(workspace.plane.events()).toHaveLength(logged);
  });
});
