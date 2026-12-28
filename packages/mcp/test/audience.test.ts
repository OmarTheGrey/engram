// Card GV34 over MCP (plan rule 8): memory_guard takes an `audience`, the
// actor ids of everyone who will see or hear the answer. The server resolves
// each id from the credentials it holds (here the workspace's directory, as
// engram mcp --audience-keys gives one), never from the call, and returns
// only what dana and every one of them may read, at the lowest clearance
// among them. An id it cannot resolve refuses the call in the same words
// whichever id it was, with a next line sending the agent to the user. The
// answer says for how many others it was answered and names none of them.
import type { Actor, MemoryItem, Policy } from "@engram/core";
import { loadPreset } from "@engram/core";
import type { AudienceDirectory } from "@engram/server";
import { describe, expect, it } from "vitest";
import { agentClient, agentWorkspace, DANA_X, userItem } from "./agent-helpers.ts";
import { id, NOW } from "./helpers.ts";

const SAM_HELD = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam", "team:x", "org"],
};
const LI_HELD = { id: "person:li", level: "person", memberships: ["person:li", "team:x"] };
const KIM_HELD = { id: "person:kim", level: "person", memberships: ["person:kim", "org"] };

/** The actors this workspace holds credentials for: sam and li in team:x (li not in org), kim outside it. */
const directory: AudienceDirectory = {
  actorsOf: (who) =>
    [SAM_HELD, LI_HELD, KIM_HELD]
      .filter((a) => who.has(a.id))
      .map((a) => ({ ...a, source: "user" }) as ReturnType<AudienceDirectory["actorsOf"]>[number]),
};

const ids = (structured: Record<string, unknown>) =>
  ((structured.items as { item_id: string }[] | undefined) ?? []).map((i) => i.item_id);

const TEAM = id(103);
const OWN = id(101);
/** A question whose words both hold: the team's note, and dana's own on the release freeze. */
const ABOUT_BOTH = "Is the release freeze before the team ships?";

describe("memory_guard with an audience (card GV34)", () => {
  it("returns only what dana and every member may read, and says for how many others", async () => {
    const ws = await agentWorkspace(loadPreset("medium"), { audience: directory });
    const { call } = await agentClient(ws);
    const alone = await call("memory_guard", { question: ABOUT_BOTH });
    expect(alone.isError, alone.text).toBe(false);
    expect(ids(alone.structured)).toContain(TEAM);
    expect(ids(alone.structured)).toContain(OWN);
    const heard = await call("memory_guard", { question: ABOUT_BOTH, audience: ["person:sam"] });
    expect(heard.isError, heard.text).toBe(false);
    expect(ids(heard.structured)).toEqual([TEAM]);
    expect(heard.text).toContain("answered for you and 1 other person");
    expect(heard.text).not.toContain("person:sam");
    // dana's own notes, which sam may not read, are out of reach, not filtered.
    expect(heard.structured.filtered).toEqual(alone.structured.filtered);
    // kim reaches no team:x note, so nothing is left.
    const both = await call("memory_guard", {
      question: ABOUT_BOTH,
      audience: ["person:sam", "person:kim", "person:sam"],
    });
    expect(ids(both.structured)).toEqual([]);
    expect(both.text).toContain("answered for you and 2 other people");
    // dana's own id is dana: the answer is the guard without an audience.
    const self = await call("memory_guard", { question: ABOUT_BOTH, audience: [DANA_X.id] });
    expect(ids(self.structured)).toEqual(ids(alone.structured));
    expect(self.text).not.toContain("audience:");
    // An empty list is the guard without one, and says that no one was considered.
    const none = await call("memory_guard", { question: ABOUT_BOTH, audience: [] });
    expect(ids(none.structured)).toEqual(ids(alone.structured));
    expect(none.text).toContain("audience: the list was empty");
  });

  // Found while the card was stacked on card GV35, whose session workload
  // replays each guard: replayed without its audience, this one would show
  // dana's own notes as returned, which the audience kept out.
  it("memory_simulate leaves a guard that named an audience out of its replay, and says so", async () => {
    const ws = await agentWorkspace(loadPreset("medium"), { audience: directory });
    const { call } = await agentClient(ws);
    await call("memory_guard", { question: ABOUT_BOTH, audience: ["person:sam"] });
    // dana alone, and an empty list, are guards for the asker: replayed as any.
    await call("memory_guard", { question: ABOUT_BOTH });
    await call("memory_guard", { question: ABOUT_BOTH, audience: [] });
    const r = await call("memory_simulate", {});
    expect(r.isError, r.text).toBe(false);
    const outcomes = (r.structured.baseline as { outcomes: { op: string }[] }).outcomes;
    expect(outcomes.map((o) => o.op)).toEqual(["read", "read"]);
    expect(r.structured.left_out).toMatchObject({ guards_with_an_audience: 1 });
    expect(r.text).toContain("guards_with_an_audience");
    const plain = await agentClient(ws);
    await plain.call("memory_guard", { question: ABOUT_BOTH });
    expect((await plain.call("memory_simulate", {})).structured).not.toHaveProperty("left_out");
  });

  it("refuses an id the server holds no credential for, alike whichever, and decides nothing", async () => {
    const ws = await agentWorkspace(loadPreset("medium"), { audience: directory });
    const { call } = await agentClient(ws);
    const before = ws.workspace.plane.events().length;
    const a = await call("memory_guard", { question: ABOUT_BOTH, audience: ["person:nobody"] });
    const b = await call("memory_guard", {
      question: ABOUT_BOTH,
      audience: ["person:sam", "person:zed"],
    });
    for (const r of [a, b]) {
      expect(r.isError).toBe(true);
      expect(r.structured.outcome).toBe("invalid");
      expect(r.text).toContain("ask the user who will see or hear the answer");
    }
    expect(a.text).toBe(b.text);
    expect(a.text).not.toContain("nobody");
    expect(b.text).not.toContain("zed");
    expect(ws.workspace.plane.events().length).toBe(before);
    // With no directory at all, every audience is refused alike.
    const bare = await agentWorkspace(loadPreset("medium"));
    const c = await (await agentClient(bare)).call("memory_guard", {
      question: ABOUT_BOTH,
      audience: ["person:sam"],
    });
    expect(c.text).toBe(a.text);
  });

  it("under clearance, judges an item at the lowest clearance among dana and the audience", async () => {
    // A person reaches general at normal; a member of org at sensitive.
    const policy = {
      ...loadPreset("medium"),
      id: "test.gv34-mcp",
      sensitivity: {
        categories: ["general"],
        clearance: [
          { reader: "person", reach: { general: "normal" } },
          { member: "org", reach: { general: "sensitive" } },
        ],
      },
    } as Policy;
    const ws = await agentWorkspace(policy, { audience: directory });
    const dana: Actor = { ...DANA_X, source: "user" };
    const privateNote = {
      ...userItem(120, "team:x", "The team offsite budget is private."),
      sensitivity: "private",
      category: "general",
      schema_version: 2,
    } as MemoryItem;
    const w = await ws.workspace.plane.write(dana, privateNote, NOW);
    expect(w.event.decision, w.event.reason).toBe("allow");
    const { call } = await agentClient(ws);
    const alone = await call("memory_guard", { question: "offsite" });
    expect(ids(alone.structured), alone.text).toEqual([id(120)]);
    const withSam = await call("memory_guard", { question: "offsite", audience: ["person:sam"] });
    expect(ids(withSam.structured)).toEqual([id(120)]);
    // li reads team:x, but only at normal (no org membership): the private note is left out.
    const withLi = await call("memory_guard", { question: "offsite", audience: ["person:li"] });
    expect(withLi.isError, withLi.text).toBe(false);
    expect(ids(withLi.structured)).toEqual([]);
  });
});
