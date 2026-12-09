// Card TW24 over MCP: memory_approve_batch plans first (the counts by kind,
// the holds, what it decides) and acts only with the plan's confirm token, one
// event per planned request; under delegated authority each acceptance is the
// principal's own act, attested as delegated; under --authority model the
// plan admits no acceptance (the reviewer rule), so an agent alone never finishes a batch.

import {
  BATCH_DELEGATED_ID,
  BATCH_MAX,
  type ImportSource,
  importedWrite,
  ingestRef,
  ProvenanceKind,
} from "@engram/core";
import { attestations } from "@engram/server";
import { BATCH_KINDS, BATCH_SLICE } from "@engram/view";
import { describe, expect, it } from "vitest";
import { type AgentWorkspace, agentClient, agentWorkspace, DANA_X } from "./agent-helpers.ts";
import { id, NOW } from "./helpers.ts";

async function stage(
  ws: AgentWorkspace,
  n: number,
  batch: string,
  over: Partial<ImportSource> = {},
) {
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
      ...over,
    },
    { id: id(n), scope: "person:dana", lineage: [] },
  );
  const written = await ws.workspace.plane.write(actor, item, NOW);
  expect(written.item?.status).toBe("candidate");
}

describe("memory_approve_batch (card TW24)", () => {
  it("the view's part size and kinds are core's (the surfaces send in parts of BATCH_MAX)", () => {
    expect(BATCH_SLICE).toBe(BATCH_MAX);
    expect([...BATCH_KINDS]).toEqual(ProvenanceKind.options);
  });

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
    // The two acceptances, then the notice the act leaves the person (the lead's rule of 2026-12-09).
    expect(added.map((e) => [e.op, e.decision, e.item_id, e.policy_id])).toEqual([
      ["promote", "allow", id(301), expect.any(String)],
      ["promote", "allow", id(302), expect.any(String)],
      ["gate", "allow", null, BATCH_DELEGATED_ID],
    ]);
    expect(added[2]?.reason).toContain("your agent, under your delegated authority, accepted 2");
    expect(done.text).toContain(`the person is left a notice of this act (event ${added[2]?.id})`);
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

  // The review of card TW24, finding F1 (probe M1): a plan of more than
  // BATCH_MAX requests was planned and then refused whole by the route.
  it("a batch of 501 rows is accepted whole: one token for the whole list, sent in two parts", async () => {
    const ws = await agentWorkspace();
    for (let n = 0; n < BATCH_MAX + 1; n++) await stage(ws, 1000 + n, "big");
    const { call } = await agentClient(ws);
    const first = await call("memory_approve_batch", { act: "accept", batch: "big" });
    expect(first.structured.outcome).toBe("plan");
    expect(first.text).toContain("would accept 501 request(s)");
    expect(first.text).toContain("; and 481 more of the plan");
    expect(first.text).toContain("It is sent in 2 parts of at most 500, under this one plan.");
    const before = ws.workspace.plane.events().length;
    const done = await call("memory_approve_batch", {
      act: "accept",
      batch: "big",
      confirm: first.structured.confirm,
    });
    expect(done.isError).toBe(false);
    expect(done.structured.decision).toBe("allow");
    expect(done.structured.counts).toMatchObject({ accepted: 501, refused: 0, not_planned: 0 });
    const added = ws.workspace.plane.events().slice(before);
    expect(added.filter((e) => e.op === "promote" && e.decision === "allow")).toHaveLength(501);
    // One notice per part the act was sent in, each the person's to see.
    expect(added.filter((e) => e.policy_id === BATCH_DELEGATED_ID)).toHaveLength(2);
  }, 120_000);

  it("the plan shows the owner each row's content in the memory tag, and the never-grantable ids apart", async () => {
    const ws = await agentWorkspace();
    await stage(ws, 321, "b4", { content: "I review pull requests before lunch." });
    await stage(ws, 322, "b4", {
      content: "A summary the agent wrote.",
      provenance: { kind: "model" },
    });
    const { call } = await agentClient(ws);
    const plan = await call("memory_approve_batch", { act: "reject", batch: "b4", reason: "no" });
    expect(plan.structured.outcome).toBe("plan");
    expect(plan.text).toContain(`Never grantable once accepted (1): ${id(322)}.`);
    expect(plan.text).toMatch(
      /<engram:memory[^>]*>[\s\S]*I review pull requests before lunch\.[\s\S]*<\/engram:memory>/,
    );
    expect(plan.text).toContain("A summary the agent wrote.");
  });

  it("kind narrows a batch to rows of one provenance kind", async () => {
    const ws = await agentWorkspace();
    await stage(ws, 331, "b5");
    await stage(ws, 332, "b5", { content: "The agent's words.", provenance: { kind: "model" } });
    const { call } = await agentClient(ws);
    const plan = await call("memory_approve_batch", {
      act: "reject",
      written_as: "model",
      reason: "no",
    });
    expect(plan.text).toContain("kind model");
    expect(plan.text).toContain("would refuse 1 request(s)");
    expect(plan.text).toContain(id(332));
    expect(plan.text).not.toContain(id(331));
  });
});
