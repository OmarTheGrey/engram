// Card GV54, item 20, over MCP: memory_read and memory_get tell the store's
// owner, and nobody else, of the records the policy keeps out of the log, and
// memory_events says why.
import { describe, expect, it } from "vitest";
import { agentClient, DANA_X, SAM, storeAgentWorkspace, userItem } from "./agent-helpers.ts";
import { id } from "./helpers.ts";

describe("what the policy keeps out of the log is told to the store's owner (card GV54, item 20)", () => {
  it("by memory_read and memory_get at every call, with what explains it, and to no one else", async () => {
    const { ws } = await storeAgentWorkspace();
    const store = ws.workspace.store?.adapter;
    const low = {
      ...userItem(301, "person:dana", "The gate code is on the fridge."),
      confidence: 0.1,
    };
    await store?.write(low);
    await store?.write(userItem(302, "person:dana", "Dana prefers short stand-ups."));
    // The server's own pass meets it first.
    await ws.workspace.adoption?.tick();
    const dana = await agentClient(ws, DANA_X);
    const said =
      "engram: 1 record of the memory store was refused when last judged: 1 under preset.medium/write/person; until its content changes and it is judged again, memory holds an earlier version or none; memory_events with item_id says why: ";
    for (let k = 0; k < 2; k++) {
      const r = await dana.call("memory_read", { query: "stand-ups" });
      expect(r.text).toContain("short stand-ups");
      expect(r.text).toContain(`${said}${id(301)}`);
      expect(r.text).not.toContain("gate code");
    }
    expect((await dana.call("memory_get", { item_id: id(302) })).text).toContain(said);
    const why = await dana.call("memory_events", { item_id: id(301) });
    expect(why.text).toContain("confidence");
    const sam = await agentClient(ws, { ...SAM, memberships: [...SAM.memberships, "person:dana"] });
    expect((await sam.call("memory_read", { query: "stand-ups" })).text).not.toContain("refused");
    // In a role context of her own she is told nothing of her person scope.
    const role = { ...DANA_X, level: "role" as const, memberships: ["role:lead"] };
    const lead = await agentClient(ws, role);
    expect((await lead.call("memory_read", { query: "stand-ups" })).text).not.toContain("refused");
    // Of many, five are named, and how many more there are.
    for (let n = 310; n < 370; n++) await store?.write({ ...low, id: id(n) });
    await dana.call("memory_read", { query: "stand-ups" });
    const many = (await dana.call("memory_read", { query: "stand-ups" })).text;
    expect(many).toContain("61 under preset.medium/write/person");
    expect(many).toContain(
      `${id(301)}, ${id(310)}, ${id(311)}, ${id(312)}, ${id(313)} and 56 more`,
    );
    for (let n = 310; n < 370; n++) await store?.delete({ adapter: "fake", key: id(n) });
    // Gone from the store, it is no longer told.
    await store?.delete({ adapter: "fake", key: id(301) });
    expect((await dana.call("memory_read", { query: "stand-ups" })).text).not.toContain("refused");
  });
});
