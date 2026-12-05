// Card TW7 over MCP: the agent profile's twin_fact, and memory_write with a
// facet and key, are the keyed write (POST /twin/facts) as source model. An
// agent never replaces the person's fact: into an empty slot its fact is the
// twin's guess; for a slot the person holds it waits as a candidate update
// naming what it would replace; the same value writes nothing. Structured
// content names ids and the proposal's action, never a value (ADR 0060,
// decision 6).
import { writeFact } from "@engram/core";
import { describe, expect, it } from "vitest";
import { agentTools } from "../src/agent/profile.ts";
import { agentClient, agentWorkspace } from "./agent-helpers.ts";

const DANA = {
  id: "person:dana",
  level: "person" as const,
  memberships: ["person:dana", "team:x"],
  source: "user" as const,
};

describe("twin_fact", () => {
  it("is the twin toolset's, beside twin_profile", () => {
    expect(agentTools().find((t) => t.name === "twin_fact")?.toolset).toBe("twin");
    expect(agentTools({ toolsets: [] }).map((t) => t.name)).not.toContain("twin_fact");
  });

  it("appends a guess into an empty slot, then waits as a candidate update; the same value writes nothing", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    const meetings = { facet: "preferences", key: "meetings" };
    const guess = await call("twin_fact", { ...meetings, value: "no meetings before ten" });
    expect(guess.isError, guess.text).toBe(false);
    expect(guess.structured).toMatchObject({
      slot_outcome: "appended",
      decision: "allow",
      proposal: { action: "append", replaces: [] },
    });
    expect(guess.text).toContain("- APPEND::APPEND");
    const guessId = String(guess.structured.item_id);

    const update = await call("twin_fact", { ...meetings, value: "no meetings before eleven" });
    expect(update.isError).toBe(false);
    expect(update.structured).toMatchObject({
      slot_outcome: "proposed",
      status: "candidate",
      proposal: { action: "update", replaces: [guessId] },
      open: [guessId],
    });
    expect(JSON.stringify(update.structured)).not.toContain("eleven");

    const same = await call("twin_fact", { ...meetings, value: "no meetings before ten" });
    expect(same.isError).toBe(true);
    expect(same.structured).toMatchObject({
      outcome: "deny",
      slot_outcome: "unchanged",
      policy_id: "engram/twin/slot/unchanged",
      proposal: { action: "abort", same_as: guessId },
    });
  });

  it("memory_write with a facet and key is the same keyed write: the person's fact is not replaced", async () => {
    const ws = await agentWorkspace();
    const held = await writeFact(
      ws.workspace.deps,
      DANA,
      {
        fact: { facet: "tone", key: "register", value: "plain" },
        valid_from: "2026-10-01T00:00:00Z",
      },
      "2026-10-01T00:00:00Z",
    );
    const { call } = await agentClient(ws);
    const r = await call("memory_write", {
      scope: "person:dana",
      content: "formal",
      facet: "tone",
      key: "register",
    });
    expect(r.isError).toBe(false);
    expect(r.structured).toMatchObject({
      slot_outcome: "proposed",
      status: "candidate",
      proposal: { action: "update", replaces: [held.item?.id] },
    });
    const events = ws.workspace.plane.events();
    expect(events.filter((e) => e.item?.id === held.item?.id)).toHaveLength(1);
  });

  it("refuses a bad fact before anything is sent, and an id no fact of the slot holds as invalid", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    const before = ws.workspace.plane.events().length;
    const bad = await call("twin_fact", { facet: "tone", key: "Register", value: "x" });
    expect(bad.structured.outcome).toBe("invalid");
    expect(ws.workspace.plane.events()).toHaveLength(before);
    const unknown = await call("twin_fact", {
      facet: "expertise",
      key: "work_skills",
      value: "Go",
      replaces: ["01930000-0000-7000-8000-000000009999"],
    });
    expect(unknown.structured.outcome).toBe("invalid");
    expect(ws.workspace.plane.events()).toHaveLength(before);
  });
});
