// Card TW24 over MCP: memory_approve_batch plans first (the counts by kind,
// the holds, what it decides) and acts only with the plan's confirm token, one
// event per planned request; under delegated authority each acceptance is the
// principal's own act, attested as delegated; under --authority model the
// plan admits no acceptance (the reviewer rule), so an agent alone never finishes a batch.

import { importedWrite, ingestRef } from "@engram/core";
import { attestations } from "@engram/server";
import { describe, expect, it } from "vitest";
import { type AgentWorkspace, agentClient, agentWorkspace, DANA_X } from "./agent-helpers.ts";
import { id, NOW } from "./helpers.ts";

async function stage(ws: AgentWorkspace, n: number, batch: string) {
  const { actor, item } = importedWrite(
    { ...DANA_X, source: "user" },
    {
      class: "semantic",
      content: `staged prompt ${n}`,
      confidence: 0.7,
      valid_from: "2026-10-01T00:00:00Z",
      valid_to: null,
      ttl: null,
      status: "active",
      provenance: { kind: "user" },
      ref: ingestRef({
        batch,
        source: "codex",
        sha256: "d".repeat(64),
        locator: `file:s.jsonl/line:${n}`,
      }),
    },
    { id: id(n), scope: "person:dana", lineage: [] },
  );
  const written = await ws.workspace.plane.write(actor, item, NOW);
  expect(written.item?.status).toBe("candidate");
}

describe("memory_approve_batch (card TW24)", () => {
  it("plans first with counts and no event; the confirm accepts exactly the plan, one delegated event each", async () => {
    const ws = await agentWorkspace();
    await stage(ws, 301, "b1");
    await stage(ws, 302, "b1");
    await stage(ws, 303, "b2");
    const { call } = await agentClient(ws);
    const before = ws.workspace.plane.events().length;
    const first = await call("memory_approve_batch", { act: "accept", batch: "b1" });
    expect(first.structured.outcome).toBe("plan");
    expect(first.text).toContain('by kind {"import":2}');
    expect(ws.workspace.plane.events()).toHaveLength(before);
    const done = await call("memory_approve_batch", {
      act: "accept",
      batch: "b1",
      confirm: first.structured.confirm,
    });
    expect(done.isError).toBe(false);
    expect(done.structured.decision).toBe("allow");
    const added = ws.workspace.plane.events().slice(before);
    expect(added.map((e) => [e.op, e.decision, e.item_id])).toEqual([
      ["promote", "allow", id(301)],
      ["promote", "allow", id(302)],
    ]);
    for (const e of added)
      expect(attestations(ws.raw).filter((a) => a.event_id === e.id)).toEqual([
        expect.objectContaining({ method: "delegated", actor: "person:dana" }),
      ]);
  });

  it("without a batch, source or facet it is refused before anything is read", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    const r = await call("memory_approve_batch", { act: "accept" });
    expect(r.isError).toBe(true);
    expect(r.structured.outcome).toBe("invalid");
  });

  it("under --authority model the plan accepts nothing, each acceptance the reviewer rule's refusal, and no event", async () => {
    const ws = await agentWorkspace();
    await stage(ws, 311, "b3");
    await stage(ws, 312, "b3");
    const { call } = await agentClient(ws, DANA_X, { authority: "model" });
    const before = ws.workspace.plane.events().length;
    const got = await call("memory_approve_batch", { act: "accept", batch: "b3" });
    expect(got.text).toMatch(/^engram: nothing to decide:/);
    expect(got.text).toContain("would accept 0 request(s)");
    expect(got.text.match(/engram\/promote\/reviewer/g)).toHaveLength(2);
    expect(ws.workspace.plane.events()).toHaveLength(before);
  });
});
