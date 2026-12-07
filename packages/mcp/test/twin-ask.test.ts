// Card TW13 over MCP: twin_ask on the agent profile's twin toolset. It asks a
// person's twin as the session's own content actor, answers the evidence in
// the memory tag and only ids, rules and the disclosure in structured content
// (ADR 0060, decision 6), refuses alike for a person who shared nothing and
// one who does not exist, and is refused when the launch actor is
// self-asserted over HTTP (ADR 0063, decision 6).
import { describe, expect, it } from "vitest";
import { agentTools } from "../src/agent/profile.ts";
import { agentClient, agentWorkspace, DANA_X, SAM } from "./agent-helpers.ts";
import { FIXTURE } from "./helpers.ts";

describe("twin_ask", () => {
  it("is the twin toolset's, read-only, listed by default and trimmed by --toolsets", () => {
    const tool = agentTools().find((t) => t.name === "twin_ask");
    expect(tool?.toolset).toBe("twin");
    expect(tool?.annotations.readOnlyHint).toBe(true);
    expect(tool?.acts).toBe("content");
    expect(agentTools({ toolsets: [] }).map((t) => t.name)).not.toContain("twin_ask");
  });

  it("answers a colleague the person's item it may read, in the tag; structured content names ids and rules only", async () => {
    const ws = await agentWorkspace();
    const sam = await agentClient(ws, SAM);
    const r = await sam.call("twin_ask", {
      person: "person:dana",
      question: "When does the team ship?",
    });
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/^twin of person:dana asked as person:sam: 1 item of evidence\n/);
    expect(r.text).toContain("Evidence from person:dana's twin, read as person:sam");
    expect(r.text).toContain("<engram:memory read_id=");
    expect(r.text).toContain("by membership");
    expect(r.text).toContain("The team ships on Thursdays.");
    for (const f of FIXTURE) expect(r.text).not.toContain(f);
    expect(r.structured).toMatchObject({ outcome: "evidence", person: "person:dana" });
    const items = r.structured.items as { scope: string; admitted_by: string }[];
    expect(items).toEqual([
      expect.objectContaining({ scope: "team:x", admitted_by: "membership" }),
    ]);
    expect(JSON.stringify(r.structured)).not.toContain("Thursdays");
    // The read id explains, to the asker only.
    const explained = await sam.call("memory_explain", { read_id: String(r.structured.read_id) });
    expect(explained.isError).toBe(false);
  });

  it("refuses alike a person who shared nothing and a person no one holds", async () => {
    const ws = await agentWorkspace();
    const sam = await agentClient(ws, SAM);
    const neutral = (text: string, who: string) =>
      text
        .replaceAll(who, "<person>")
        .replace(/read_id="[^"]+"/, 'read_id="<read>"')
        .replace(/"read_id":"[^"]+"/, '"read_id":"<read>"');
    const dana = await sam.call("twin_ask", { person: "person:dana", question: "secret plans" });
    const nobody = await sam.call("twin_ask", {
      person: "person:nobody",
      question: "secret plans",
    });
    expect(dana.structured.outcome).toBe("refused");
    expect(dana.text).toContain("does not say whether");
    expect(neutral(dana.text, "person:dana")).toBe(neutral(nobody.text, "person:nobody"));
    expect(neutral(JSON.stringify(dana.structured), "person:dana")).toBe(
      neutral(JSON.stringify(nobody.structured), "person:nobody"),
    );
  });

  it("refuses an invalid person or an empty question before anything is read", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    const before = ws.workspace.plane.events().length;
    for (const args of [
      { person: "team:x", question: "ship" },
      { person: "person:sam", question: "" },
    ]) {
      const r = await call("twin_ask", args);
      expect(r.isError, JSON.stringify(args)).toBe(true);
      expect(r.structured.outcome).toBe("invalid");
    }
    expect(ws.workspace.plane.events()).toHaveLength(before);
  });

  it("is refused when the launch actor is self-asserted over HTTP (ADR 0063, decision 6)", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws, DANA_X, { selfAsserted: true });
    const before = ws.workspace.plane.events().length;
    const r = await call("twin_ask", { person: "person:sam", question: "ship" });
    expect(r.isError).toBe(true);
    expect(r.structured.outcome).toBe("deny");
    expect(r.text).toMatch(/verified asker/);
    expect(ws.workspace.plane.events()).toHaveLength(before);
  });
});
