// Card TW11 on the MCP agent profile (ADR 0069): the withhold tools, in the
// twin toolset. Under delegated authority the agent withholds a facet and
// pauses for its person, governance acts attested as delegated, each with an
// end; with no end it is refused under engram/withhold/agent-bound; its
// release and resume are refused (an agent narrows who reads and never
// widens it again), with a next line that leaves them to the person and
// names no command. Under --authority model the withhold is refused too.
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
      ["twin_withholds", "twin", "content"],
      ["twin_withhold", "twin", "authority"],
    ]);
    // A release or a resume appends an event, refused or not: neither tool
    // is announced as read-only.
    for (const t of tools) expect(t.annotations.readOnlyHint, t.name).toBe(false);
  });

  it("under delegation, withholds and pauses for the person with an end (attested as delegated), and refuses the agent's release and resume", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    const open = await call("twin_withhold", { facet: "preferences" });
    expect(open.isError).toBe(true);
    expect(open.text).toContain("engram/withhold/agent-bound");
    const held = await call("twin_withhold", { facet: "preferences", for_minutes: 120 });
    expect(held.isError, held.text).toBe(false);
    const event = held.structured.event as { id: string; policy_id: string; actor: string };
    expect(event).toMatchObject({ policy_id: "engram/withhold/set", actor: "person:dana" });
    expect(attestations(ws.raw).find((a) => a.event_id === event.id)?.method).toBe("delegated");
    const id = (held.structured.withhold as { id: string; agent: boolean }).id;
    expect(held.structured.withhold).toMatchObject({ agent: true, facet: "preferences" });

    const paused = await call("twin_withhold", { pause: true, for_minutes: 60 });
    expect(paused.isError, paused.text).toBe(false);
    expect((paused.structured.event as { policy_id: string }).policy_id).toBe(
      "engram/withhold/pause",
    );

    const listed = await call("twin_withholds");
    expect(listed.isError).toBe(false);
    expect(listed.structured).toMatchObject({ answered: true, paused: true });

    for (const args of [{ release: id }, { resume: true }]) {
      const lifted = await call("twin_withholds", args);
      expect(lifted.isError).toBe(true);
      expect(lifted.text).toContain("engram/withhold/owner");
      const next = lifted.text.split(/\r?\n/).find((l) => l.startsWith("next: ")) ?? "";
      expect(next).toContain("only your person lifts a withhold or a pause");
      // No way round handed to an agent with a shell.
      expect(next).not.toMatch(/engram |--as|withhold release|resume|`/);
    }
    const after = (await call("twin_withholds")).structured.withholds as unknown[];
    expect(after).toHaveLength(2);
  });

  it("under --authority model, the withhold is refused: the plane takes it from the person only", async () => {
    const { call } = await agentClient(await agentWorkspace(), DANA_X, { authority: "model" });
    const held = await call("twin_withhold", { facet: "preferences", for_minutes: 60 });
    expect(held.isError).toBe(true);
    expect(held.text).toContain("engram/withhold/owner");
  });
});
