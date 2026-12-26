// Card GV62 over the served routes and the MCP tools: which of them can put a
// label on an item, and that none that makes a version of one drops it. One
// test per path, so a failing name is a path that dropped a label (run on the
// tree before the card, that is its log entry's table). The console's actions
// are these routes: its queue, findings, conflicts, grants and interview post
// to them, and it holds no write of its own.
import { currentItems, itemById, type MemoryItem } from "@engram/core";
import { describe, expect, it } from "vitest";
import {
  type AgentWorkspace,
  agentClient,
  agentWorkspace,
  askingAgentClient,
  DANA_X,
  SAM,
  userItem,
} from "./agent-helpers.ts";
import { id } from "./helpers.ts";

const HIGH = { sensitivity: "sensitive", category: "health", schema_version: 2 } as const;
const USER = { ...DANA_X, source: "user" as const };
const AGENT = { ...DANA_X, source: "model" as const };
const OWN = id(500);
const TEAM = id(501);
const _FACT = { facet: "preferences", key: "meetings", value: "after the clinic" };

const post = async (ws: AgentWorkspace, path: string, body: unknown) => {
  const r = await ws.app.request(`http://127.0.0.1:7313/api/v1${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json()) as Record<string, never> };
};
const held = (ws: AgentWorkspace, itemId: string) => itemById(ws.db, itemId) as MemoryItem;
const label = (ws: AgentWorkspace, itemId: string) => {
  const i = held(ws, itemId);
  return `${i.sensitivity ?? "none"} ${i.category ?? "none"}`;
};
/** A workspace with one labelled item of dana's in her scope and one in the team's, each written over POST /items. */
async function labelled() {
  const ws = await agentWorkspace();
  for (const [itemId, scope] of [
    [OWN, "person:dana"],
    [TEAM, "team:x"],
  ] as const) {
    const w = await post(ws, "/items", {
      actor: USER,
      item: { ...userItem(1, scope, `words of ${scope}`), id: itemId, ...HIGH },
    });
    expect(w.status, JSON.stringify(w.body)).toBe(200);
    expect(label(ws, itemId)).toBe("sensitive health");
  }
  return ws;
}
/** The item as a caller that knows of no label sends its next version. */
const unlabelled = (i: MemoryItem, over: Partial<MemoryItem> = {}) => {
  const { sensitivity: _s, category: _c, ...bare } = i;
  return { ...bare, version: i.version + 1, store_ref: null, schema_version: 1, ...over };
};
const text = (r: { text: string }) => r.text.slice(0, 600);

describe("what can put a label on an item", () => {
  it("POST /items does, as a new item and as a new version", async () => {
    const ws = await labelled();
    const v = await post(ws, "/items", {
      actor: USER,
      item: { ...held(ws, id(100)), version: 2, store_ref: null, ...HIGH },
    });
    expect(v.status).toBe(200);
    expect(label(ws, id(100))).toBe("sensitive health");
  });

  it("memory_write takes none, and no id: it never writes a version of an item", async () => {
    const ws = await labelled();
    const { mcp, call } = await agentClient(ws);
    const tool = (await mcp.listTools()).tools.find((t) => t.name === "memory_write");
    const takes = Object.keys(tool?.inputSchema.properties ?? {});
    expect(takes).not.toEqual(expect.arrayContaining(["sensitivity"]));
    expect(takes).not.toEqual(expect.arrayContaining(["category"]));
    expect(takes).not.toEqual(expect.arrayContaining(["id"]));
    const w = await call("memory_write", {
      scope: "person:dana",
      content: "a fact with fields the tool does not name",
      id: OWN,
      ...HIGH,
    });
    const made = w.structured.item_id as string | undefined;
    if (made !== undefined) {
      expect(made).not.toBe(OWN);
      expect(label(ws, made)).toBe("none none");
    }
    expect(held(ws, OWN).version).toBe(1);
  });
});

describe("a new version over POST /items keeps the label", () => {
  for (const [who, actor] of [
    ["the person", USER],
    ["their agent", AGENT],
  ] as const) {
    it(`${who}, new words and no label stated`, async () => {
      const ws = await labelled();
      const w = await post(ws, "/items", {
        actor,
        item: unlabelled(held(ws, OWN), { content: "new words" } as Partial<MemoryItem>),
      });
      expect(w.status, JSON.stringify(w.body)).toBe(200);
      expect([held(ws, OWN).version, label(ws, OWN)]).toEqual([2, "sensitive health"]);
    });

    it(`${who}, a close and no label stated: the words stay the person's too`, async () => {
      const ws = await labelled();
      await post(ws, "/items", {
        actor,
        item: unlabelled(held(ws, OWN), { valid_to: "2026-10-20T00:00:00Z" }),
      });
      expect([held(ws, OWN).version, label(ws, OWN), held(ws, OWN).provenance.kind]).toEqual([
        2,
        "sensitive health",
        "user",
      ]);
    });
  }

  it("a colleague, in the team's scope", async () => {
    const ws = await labelled();
    await post(ws, "/items", {
      actor: { ...SAM, source: "user" },
      item: unlabelled(held(ws, TEAM), { content: "sam's words" } as Partial<MemoryItem>),
    });
    expect([held(ws, TEAM).version, label(ws, TEAM)]).toEqual([2, "sensitive health"]);
  });
});

describe("the MCP tools that make a version of an item keep its label", () => {
  it("memory_grants", async () => {
    const ws = await labelled();
    const { call } = await askingAgentClient(ws, "accept");
    const args = {
      item_id: OWN,
      add: [{ to: "person:sam", class: "semantic", mode: "read", expires: "2026-12-01T00:00:00Z" }],
    };
    let r = await call("memory_grants", args);
    if (r.structured.confirm !== undefined)
      r = await call("memory_grants", { ...args, confirm: r.structured.confirm });
    expect([held(ws, OWN).version, label(ws, OWN)], text(r)).toEqual([2, "sensitive health"]);
  });

  it("memory_supersede's close of the older item", async () => {
    const ws = await labelled();
    const { call, act } = await agentClient(ws);
    const w = await call("memory_write", {
      scope: "person:dana",
      content: "words of person:dana, corrected",
      supersedes: OWN,
    });
    const made = w.structured.item_id as string;
    const r = await act("memory_supersede", { item_id: made, accept: [OWN] });
    expect(held(ws, OWN).valid_to, text(r)).not.toBeNull();
    expect([label(ws, OWN), held(ws, OWN).provenance.kind]).toEqual(["sensitive health", "user"]);
  });

  it("memory_promote, to the team", async () => {
    const ws = await labelled();
    const sam = { ...SAM, memberships: [...SAM.memberships, "person:dana"] };
    const { act } = await agentClient(ws, sam);
    const r = await act("memory_promote", { item_id: OWN, to: "team:x", review: true });
    const made = currentItems(ws.db).find((i) => i.scope === "team:x" && i.lineage.includes(OWN));
    expect(made, text(r)).toBeDefined();
    expect(label(ws, (made as MemoryItem).id), text(r)).toBe("sensitive health");
  });

  for (const [who, actor] of [
    ["the person (the console's and the CLI's interview)", USER],
    ["their agent (twin_interview_answer)", AGENT],
  ] as const)
    it(`an interview answer in other words, by ${who}`, async () => {
      const ws = await labelled();
      const answer = (words: string) =>
        post(ws, "/twin/interview/answer", { actor, question: "skills", answer: [words] });
      const first = await answer("TypeScript");
      const answered = (first.body as unknown as { item: { id: string } | null }).item;
      expect(answered, JSON.stringify(first.body).slice(0, 500)).not.toBeNull();
      const factId = (answered as { id: string }).id;
      await post(ws, "/items", { actor: USER, item: unlabelled(held(ws, factId), HIGH) });
      expect(label(ws, factId)).toBe("sensitive health");
      const again = await answer("Postgres");
      expect(held(ws, factId).version, JSON.stringify(again.body).slice(0, 500)).toBe(3);
      expect(label(ws, factId)).toBe("sensitive health");
    });

  for (const [action, args] of [
    ["add-provenance", { action: "add-provenance", ref: "https://example.com/source" }],
    ["edit-scope", { action: "edit-scope", scope: "team:x" }],
    ["retire", { action: "retire" }],
  ] as const)
    it(`memory_resolve_finding, ${action} (the console's findings page)`, async () => {
      const ws = await labelled();
      const bare = id(510);
      await post(ws, "/items", {
        actor: USER,
        item: {
          ...userItem(1, "person:dana", "a claim with an empty source"),
          id: bare,
          provenance: { ...userItem(1, "person:dana", "x").provenance, ref: "unknown" },
          valid_to: "2026-10-20T00:00:00Z",
          ...HIGH,
        },
      });
      const { call, act } = await agentClient(ws);
      await call("memory_lint", { scope: "person:dana" });
      const f = await call("memory_findings");
      const listed = f.structured.findings as { id: string; item_id: string }[];
      const found = listed.find((x) => x.item_id === bare || x.item_id === OWN);
      expect(found, `${text(f)} ${JSON.stringify(listed).slice(0, 400)}`).toBeDefined();
      const { id: finding_id, item_id } = found as { id: string; item_id: string };
      const r = await act("memory_resolve_finding", { finding_id, ...args });
      expect(held(ws, item_id).version, text(r)).toBe(2);
      expect(label(ws, item_id)).toBe("sensitive health");
    });
});
