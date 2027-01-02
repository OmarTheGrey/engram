// Card GV73 over MCP, for an agent: one that stores an item naming a colleague's
// held one (memory_write's supersedes) and accepts it leaves the colleague's
// request waiting, and is answered the same whether the item it named exists
// or not.
import { loadPreset, type Policy } from "@engram/core";
import { describe, expect, it } from "vitest";
import { agentClient, agentWorkspace, DANA_X, SAM, userItem } from "./agent-helpers.ts";
import { id, NOW } from "./helpers.ts";

const ROUTED: Policy = (() => {
  const medium = loadPreset("medium");
  return {
    ...medium,
    write: medium.write.map((r) =>
      r.scope === "team" || r.scope === "person" ? { ...r, requires_review: true } : r,
    ),
    approval: {
      routes: [
        { scope: "team", approvers: ["person:sam"] },
        { scope: "person", approvers: ["owner"] },
      ],
    },
  };
})();
const EVE = { id: "person:eve", level: "person" as const, memberships: ["person:eve"] };

describe("a request whose item another's agent names as the source of its own (card GV73)", () => {
  it("stays open to its approver, and the agent is told nothing of it", async () => {
    const told: string[] = [];
    for (const named of [id(200), id(299)]) {
      const ws = await agentWorkspace(ROUTED);
      const dana = { ...DANA_X, source: "user" as const };
      const held = await ws.workspace.plane.write(
        dana,
        userItem(200, "team:x", "The team moves to trunk."),
        NOW,
      );
      expect(held.item?.status).toBe("candidate");
      const sam = await agentClient(ws, SAM);
      const waits = async () => (await sam.call("memory_approvals", { item_id: id(200) })).text;
      const before = await waits();
      expect(before).toContain("pending");
      const eve = await agentClient(ws, EVE);
      const wrote = await eve.call("memory_write", {
        ...{ scope: EVE.id, content: "My own note on branches.", supersedes: named },
      });
      expect(wrote.isError, wrote.text).toBe(false);
      const item_id = wrote.structured.item_id as string;
      const done = await eve.act("memory_approve", { item_id, to: EVE.id });
      expect(done.isError, done.text).toBe(false);
      expect(done.text).toContain("promote allow");
      expect(await waits()).toBe(before);
      told.push([wrote.text, done.plan, done.text].join("\n").replaceAll(named, "the named id"));
    }
    expect(told[0]).toBe(told[1]);
    expect(told[0]).not.toContain("team:x");
  });
});
