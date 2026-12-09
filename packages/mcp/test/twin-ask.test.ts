// Card TW13 over MCP: twin_ask on the agent profile's twin toolset. It asks a
// person's twin as the session's own content actor, answers the evidence in
// the memory tag and only ids, rules and the disclosure in structured content
// (ADR 0060, decision 6), refuses alike for a person who shared nothing and
// one who does not exist, and is refused when the launch actor is
// self-asserted over HTTP (ADR 0063, decision 6).
import { describe, expect, it } from "vitest";
import { TRUST_LABELS, TWIN_STAMP_FORMAT, twinLabel } from "../../tag/src/index.ts";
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
        // Card TW43: card TW15's label names the person by the id without person:.
        .replaceAll(who.replace(/^person:/, ""), "<name>")
        .replace(/read_id="[^"]+"/g, 'read_id="<read>"')
        .replace(/"read_id":"[^"]+"/g, '"read_id":"<read>"');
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

  // Card TW43, on the lead's word that the MCP carries everything a screen
  // shows: card TW15's label, the stamp and each item's trust, as the
  // inspector and the terminal show them, built by TW15's own functions from
  // the route's answer (the route itself is card TW17's to change).
  it("carries card TW15's label first in the answer, the stamp and each item's trust (card TW43)", async () => {
    const ws = await agentWorkspace();
    const sam = await agentClient(ws, SAM);
    const r = await sam.call("twin_ask", {
      person: "person:dana",
      question: "When does the team ship?",
    });
    expect(r.isError).toBe(false);
    const label = twinLabel("evidence", "dana");
    // The tool's status line, then the label before the disclosure and the evidence.
    expect(r.text.split("\n")[1]).toBe(label);
    expect(r.structured.label).toBe(label);
    expect(r.structured.stamp).toMatchObject({
      format: TWIN_STAMP_FORMAT,
      path: "evidence",
      ai_system: true,
      generated: false,
      model: null,
      on_behalf_of: "person:dana",
      audience: "person:sam",
      read_id: r.structured.read_id,
      labelled: true,
    });
    const items = r.structured.items as { item_id: string; trust: string }[];
    expect(items.every((i) => (TRUST_LABELS as readonly string[]).includes(i.trust))).toBe(true);
    expect((r.structured.stamp as { cited_item_ids: string[] }).cited_item_ids).toEqual(
      items.map((i) => i.item_id),
    );
    // No responder answered: no prose is carried (card TW17 fills it).
    expect(r.structured.prose).toBeNull();
  });

  it("labels the one refusal alike for a person who shared nothing and one no one holds (card TW43)", async () => {
    const ws = await agentWorkspace();
    const sam = await agentClient(ws, SAM);
    const dana = await sam.call("twin_ask", { person: "person:dana", question: "secret plans" });
    const nobody = await sam.call("twin_ask", {
      person: "person:nobody",
      question: "secret plans",
    });
    expect(dana.structured.label).toBe(twinLabel("refusal", "dana"));
    expect(nobody.structured.label).toBe(twinLabel("refusal", "nobody"));
    expect(dana.text.split("\n")[1]).toBe(dana.structured.label);
    expect((dana.structured.stamp as { path: string }).path).toBe("refusal");
    expect((dana.structured.stamp as { cited_item_ids: string[] }).cited_item_ids).toEqual([]);
  });
});
