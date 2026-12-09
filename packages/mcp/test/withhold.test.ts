// Card TW11 on the MCP agent profile (ADR 0069), as card TW62 opens it: the
// withhold tools, in the twin toolset. Under delegated authority the agent
// withholds a facet and pauses for its person, governance acts attested as
// delegated; within an agent's bound (an end at most 30 days on) with no
// plan, beyond it (no end) as a person act on a plan and a confirm token.
// Since card TW62 it releases and resumes for its person too, each on a plan
// naming the row and its seq, named as its act. Under --authority model the
// withhold and the lifts are refused as before.
import { attestations } from "@engram/server";
import { describe, expect, it } from "vitest";
import { agentTools } from "../src/agent/profile.ts";
import { agentClient, agentWorkspace, DANA_X } from "./agent-helpers.ts";

describe("the withhold tools (card TW11)", () => {
  it("lists two tools in the twin toolset, each on its routes' side", () => {
    const tools = agentTools({ toolsets: ["twin"] }).filter((t) =>
      t.name.startsWith("twin_withhold"),
    );
    expect(tools.map((t) => [t.name, t.toolset, t.acts])).toEqual([
      ["twin_withholds", "twin", "authority"],
      ["twin_withhold", "twin", "authority"],
    ]);
    // A release or a resume appends an event, refused or not: neither tool
    // is announced as read-only.
    for (const t of tools) expect(t.annotations.readOnlyHint, t.name).toBe(false);
  });

  it("under delegation, withholds and pauses for the person (attested as delegated), beyond the bound on a plan, and releases and resumes on a plan (card TW62)", async () => {
    const ws = await agentWorkspace();
    const { call, act } = await agentClient(ws);
    // No end: beyond an agent's bound, a person act on a plan.
    const unbounded = await call("twin_withhold", { facet: "preferences" });
    expect(unbounded.structured.outcome, unbounded.text).toBe("plan");
    expect(String(unbounded.structured.plan)).toContain("with no end, beyond an agent's bound");
    const forGood = await act("twin_withhold", { facet: "preferences" });
    expect(forGood.isError, forGood.text).toBe(false);
    expect((forGood.structured.event as { reason: string }).reason).toContain(
      "an agent's act for person:dana under its delegated authority",
    );
    // Within the bound: no plan, as before.
    const held = await call("twin_withhold", { facet: "tone", for_minutes: 120 });
    expect(held.isError, held.text).toBe(false);
    const event = held.structured.event as { id: string; policy_id: string; actor: string };
    expect(event).toMatchObject({ policy_id: "engram/withhold/set", actor: "person:dana" });
    expect(attestations(ws.raw).find((a) => a.event_id === event.id)?.method).toBe("delegated");
    const id = (held.structured.withhold as { id: string; agent: boolean }).id;
    expect(held.structured.withhold).toMatchObject({ agent: true, facet: "tone" });

    const paused = await call("twin_withhold", { pause: true, for_minutes: 60 });
    expect(paused.isError, paused.text).toBe(false);
    expect((paused.structured.event as { policy_id: string }).policy_id).toBe(
      "engram/withhold/pause",
    );

    const listed = await call("twin_withholds");
    expect(listed.isError).toBe(false);
    expect(listed.structured).toMatchObject({ answered: true, paused: true });

    for (const [args, rule] of [
      [{ release: id }, "engram/withhold/release"],
      [{ resume: true }, "engram/withhold/resume"],
    ] as const) {
      const lifted = await act("twin_withholds", args);
      expect(lifted.isError, lifted.text).toBe(false);
      expect(lifted.plan).toBeDefined();
      const e = lifted.structured.event as { id: string; policy_id: string; reason: string };
      expect(e.policy_id).toBe(rule);
      expect(e.reason).toContain(JSON.stringify(lifted.plan));
      expect(attestations(ws.raw).find((a) => a.event_id === e.id)?.method).toBe("delegated");
    }
    const after = (await call("twin_withholds")).structured.withholds as unknown[];
    expect(after).toHaveLength(1);
    const notices = (await call("twin_notices")).structured.notices as { act: string }[];
    expect(notices.map((n) => n.act)).toEqual([
      "withhold-set",
      "withhold-release",
      "withhold-resume",
    ]);
  });

  it("under --authority model, the withhold is refused: the plane takes it from the person only", async () => {
    const { call } = await agentClient(await agentWorkspace(), DANA_X, { authority: "model" });
    const held = await call("twin_withhold", { facet: "preferences", for_minutes: 60 });
    expect(held.isError).toBe(true);
    expect(held.text).toContain("engram/withhold/owner");
  });
});
