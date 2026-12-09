// Card TW14 over MCP: twin_disclosures on the agent profile's twin toolset.
// The person's agent reads the person's own record of what was told to
// whom, as the session's content actor under the person's id: each read by
// someone else through the person's grants, and each ask of the person's
// twin, the items told inside the memory tag and only ids, readers, times,
// verification, rules and grants in structured content (ADR 0060, decision
// 6). A colleague's session reads its own record, which holds nothing of the
// person's; nothing is appended.
import { describe, expect, it } from "vitest";
import { agentTools } from "../src/agent/profile.ts";
import { agentClient, agentWorkspace, DANA_X, SAM, userItem } from "./agent-helpers.ts";

const SHARED = "The deploy key rotates on the first Monday.";

/** The agent workspace with one of dana's notes granted to sam, read by sam's session. */
async function told() {
  const ws = await agentWorkspace();
  const note = {
    ...userItem(110, "person:dana", SHARED),
    grants: [
      {
        to: SAM.id,
        class: "semantic" as const,
        mode: "read" as const,
        expires: "2027-03-01T00:00:00.000Z",
      },
    ],
  };
  const w = await ws.workspace.plane.write(
    { ...DANA_X, source: "user" },
    note,
    "2026-11-01T00:00:00.000Z",
  );
  expect(w.event.decision, w.event.reason).toBe("allow");
  const sam = await agentClient(ws, SAM);
  const read = await sam.call("memory_read", { query: "deploy key" });
  expect(read.isError).toBe(false);
  return { ws, sam, note };
}

describe("twin_disclosures", () => {
  it("is the twin toolset's, read-only and a content act, listed by default and trimmed by --toolsets", () => {
    const tool = agentTools().find((t) => t.name === "twin_disclosures");
    expect(tool?.toolset).toBe("twin");
    expect(tool?.annotations.readOnlyHint).toBe(true);
    expect(tool?.acts).toBe("content");
    expect(agentTools({ toolsets: [] }).map((t) => t.name)).not.toContain("twin_disclosures");
  });

  it("shows the person's agent sam's read through her grant: content in the tag, ids and grants in structured content", async () => {
    const { ws, note } = await told();
    const dana = await agentClient(ws, DANA_X);
    const before = ws.workspace.plane.events().length;
    const r = await dana.call("twin_disclosures", {});
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(
      /^person:dana's record of what was told to whom: 1 read through your grants/,
    );
    expect(r.text).toContain("person:sam read, unattested");
    expect(r.text).toContain("<engram:memory read_id=");
    expect(r.text).toContain(SHARED);
    expect(r.text).toContain("by a grant to person:sam, held now");
    const entries = r.structured.entries as { reader: string; items: { item_id: string }[] }[];
    expect(entries.map((e) => [e.reader, e.items.map((i) => i.item_id)])).toEqual([
      [SAM.id, [note.id]],
    ]);
    expect(JSON.stringify(r.structured)).not.toContain("first Monday");
    // Dana's other notes, which sam was not given, are nowhere.
    expect(r.text).not.toContain("ships on Thursdays");
    // Reading the record appends nothing.
    expect(ws.workspace.plane.events()).toHaveLength(before);
    // One item's record names that item only.
    const one = await dana.call("twin_disclosures", { item_id: note.id });
    expect(one.structured.entries).toHaveLength(1);
  });

  it("a colleague's session reads only its own record, which holds nothing of dana's", async () => {
    const { sam, note } = await told();
    const r = await sam.call("twin_disclosures", {});
    expect(r.isError).toBe(false);
    expect(r.structured.entries).toEqual([]);
    expect(r.text).not.toContain(note.id);
    expect(r.text).not.toContain(SHARED);
    const named = await sam.call("twin_disclosures", { item_id: note.id });
    expect(named.structured.entries).toEqual([]);
  });

  it("answers an actor that is not its own person context with the record's refusal", async () => {
    const ws = await agentWorkspace();
    const role = await agentClient(ws, { id: "role:x", level: "role", memberships: ["team:x"] });
    const r = await role.call("twin_disclosures", {});
    expect(r.isError).toBe(true);
    expect(r.text).toContain("only from its own person context");
  });
});
