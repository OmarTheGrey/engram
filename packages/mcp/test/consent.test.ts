// Card TW40 on the MCP agent profile (ADR 0052's amendment of 2026-12-05):
// the consent tools, in the twin toolset. Under delegated authority the agent declares an
// opt-out for its person, a governance act attested as delegated; its own
// write of covered content is then refused naming the declared opt-out; its
// withdrawal is refused (an agent narrows its person's memory and never
// widens it), with a next line naming the command the person runs. Under
// --authority model the declaration is refused too. The three tools are
// the twin toolset's (card TW6), under its budget of descriptions.
import { attestations } from "@engram/server";
import { describe, expect, it } from "vitest";
import { agentTools } from "../src/agent/profile.ts";
import { agentClient, agentWorkspace, DANA_X } from "./agent-helpers.ts";

describe("the consent tools (card TW40)", () => {
  it("lists three tools in the twin toolset, each on its route's side", () => {
    const tools = agentTools({ toolsets: ["twin"] }).filter((t) =>
      t.name.startsWith("memory_consent"),
    );
    expect(tools.map((t) => [t.name, t.toolset, t.acts])).toEqual([
      ["memory_consent", "twin", "content"],
      ["memory_consent_declare", "twin", "authority"],
      ["memory_consent_withdraw", "twin", "content"],
    ]);
  });

  it("under delegation, declares for the person (attested as delegated), refuses the covered write and the agent's withdrawal", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    const declared = await call("memory_consent_declare", { topic: "salary" });
    expect(declared.isError, declared.text).toBe(false);
    const event = declared.structured.event as { id: string; policy_id: string; actor: string };
    expect(event).toMatchObject({ policy_id: "engram/consent/declare", actor: "person:dana" });
    expect(attestations(ws.raw).find((a) => a.event_id === event.id)?.method).toBe("delegated");
    const optOut = (declared.structured.opt_out as { id: string }).id;

    const written = await call("memory_write", {
      scope: "person:dana",
      content: "Dana's salary review is in March.",
    });
    expect(written.isError).toBe(true);
    expect(written.text).toContain("engram/write/consent");
    expect(written.text).toContain(`declared opt-out ${optOut}`);

    const listed = await call("memory_consent");
    expect(listed.isError).toBe(false);
    expect(listed.structured.declared).toMatchObject([{ id: optOut, topic: "salary" }]);

    const withdrawn = await call("memory_consent_withdraw", { id: optOut });
    expect(withdrawn.isError).toBe(true);
    expect(withdrawn.text).toContain("engram/consent/owner");
    expect(withdrawn.text).toContain(`next: only your person lifts an opt-out`);
    expect(withdrawn.text).toContain(`engram consent withdraw ${optOut}`);
    // Still in force.
    expect((await call("memory_consent")).structured.declared).toHaveLength(1);
  });

  it("under --authority model, the declaration is refused: the plane takes it from the person only", async () => {
    const { call } = await agentClient(await agentWorkspace(), DANA_X, { authority: "model" });
    const declared = await call("memory_consent_declare", { topic: "salary" });
    expect(declared.isError).toBe(true);
    expect(declared.text).toContain("engram/consent/owner");
  });

  it("answers a list of another person's scope as unknown", async () => {
    const { call } = await agentClient(await agentWorkspace());
    const r = await call("memory_consent", { scope: "person:sam" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("may not read person:sam");
  });
});
