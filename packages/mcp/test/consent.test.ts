// Card TW40 on the MCP agent profile (ADR 0052's amendment of 2026-12-05),
// as card TW62 opens it: the consent tools, in the twin toolset. Under
// delegated authority the agent declares an opt-out for its person, a
// governance act attested as delegated (beyond an agent's 30 days, a person
// act on a plan); its own write of covered content is then refused naming
// the declared opt-out; since card TW62 it withdraws an opt-out and marks an
// agent's declaration seen for its person too, each on a plan naming the
// opt-out and its seq, named as its act. Under --authority model the
// declaration is refused as before. The three tools are the twin toolset's
// (card TW6), under its budget of descriptions.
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
      ["memory_consent", "twin", "authority"],
      ["memory_consent_declare", "twin", "authority"],
      ["memory_consent_withdraw", "twin", "authority"],
    ]);
  });

  it("under delegation, declares for the person (attested as delegated), refuses the covered write, and withdraws and marks seen on a plan (card TW62)", async () => {
    const ws = await agentWorkspace();
    const { call, act } = await agentClient(ws);
    // With no end, beyond an agent's bound (card TW40's review, F6): a person act on a plan.
    const open = await call("memory_consent_declare", { topic: "pension" });
    expect(open.structured.outcome, open.text).toBe("plan");
    expect(String(open.structured.plan)).toContain("with no end, beyond an agent's bound");
    const forGood = await act("memory_consent_declare", { topic: "pension" });
    expect(forGood.isError, forGood.text).toBe(false);
    const declared = await call("memory_consent_declare", { topic: "salary", for_minutes: 120 });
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
    expect(listed.structured.declared).toMatchObject([
      { topic: "pension" },
      { id: optOut, topic: "salary" },
    ]);

    // Marked as the agent's.
    const mine = (await call("memory_consent")).structured.declared as { agent: boolean }[];
    expect(mine.every((o) => o.agent)).toBe(true);
    const withdrawn = await act("memory_consent_withdraw", { id: optOut });
    expect(withdrawn.isError, withdrawn.text).toBe(false);
    expect(withdrawn.plan).toContain(optOut);
    const w = withdrawn.structured.event as { id: string; policy_id: string; reason: string };
    expect(w.policy_id).toBe("engram/consent/withdraw");
    expect(w.reason).toContain(JSON.stringify(withdrawn.plan));
    expect(attestations(ws.raw).find((a) => a.event_id === w.id)?.method).toBe("delegated");
    // An agent's declaration of a whole source is a notice; marking it seen is its act too.
    const source = await call("memory_consent_declare", { from: "document", for_minutes: 60 });
    const sourceId = (source.structured.opt_out as { id: string }).id;
    const seen = await act("memory_consent", { seen: sourceId });
    expect(seen.isError, seen.text).toBe(false);
    expect((seen.structured.event as { policy_id: string }).policy_id).toBe("engram/consent/seen");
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
