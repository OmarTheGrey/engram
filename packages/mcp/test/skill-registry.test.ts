// Card E8.19, phase B: the agent profile serves the Engram skill. The
// resource engram://skill is SKILL.md; engram://skill/{file} serves each
// reference and nothing outside the references folder; the prompts for the
// main loops name only tools the session lists, and a session trimmed by
// --toolsets lists fewer; the c7 profile serves no resource and no prompt.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { createMcpServer } from "../src/server.ts";
import { SKILL_ROOT, skillReferences } from "../src/skill.ts";
import { agentClient, agentWorkspace, DANA_X } from "./agent-helpers.ts";
import { NOW, testWorkspace } from "./helpers.ts";

const textOf = (r: { contents: unknown[] }) => (r.contents[0] as { text: string }).text;

describe("the skill as resources and prompts", () => {
  it("serves SKILL.md and each reference, and refuses any other file", async () => {
    const { mcp } = await agentClient(await agentWorkspace());
    expect(textOf(await mcp.readResource({ uri: "engram://skill" }))).toBe(
      readFileSync(join(SKILL_ROOT, "SKILL.md"), "utf8"),
    );
    expect(skillReferences()).toEqual(["governance.md", "loops.md", "refusals.md", "tools.md"]);
    for (const file of skillReferences())
      expect(textOf(await mcp.readResource({ uri: `engram://skill/${file}` }))).toBe(
        readFileSync(join(SKILL_ROOT, "references", file), "utf8"),
      );
    for (const uri of [
      "engram://skill/../SKILL.md",
      "engram://skill/..%2FSKILL.md",
      "engram://skill/nothing.md",
      "engram://skill/references/tools.md",
    ])
      await expect(mcp.readResource({ uri }), uri).rejects.toThrow();
  });

  it("offers a prompt per main loop, each naming only listed tools", async () => {
    const { mcp } = await agentClient(await agentWorkspace());
    const { prompts } = await mcp.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual([
      "engram_orient",
      "engram_recall_before_acting",
      "engram_remember",
      "engram_correct_fact",
      "engram_audit_item",
      "engram_review_queue",
      // Card TW17: the twin responder, the same template pi loads as /twin-answer.
      "engram_twin_answer",
      // Card TW19: the learner and the drafting prompt.
      "engram_twin_voice",
      "engram_twin_draft",
      "engram_twin_interview",
    ]);
    const listed = new Set((await mcp.listTools()).tools.map((t) => t.name));
    for (const p of prompts) {
      const args = Object.fromEntries((p.arguments ?? []).map((a) => [a.name, `<${a.name}>`]));
      const got = await mcp.getPrompt({ name: p.name, arguments: args });
      const text = got.messages.map((m) => (m.content as { text: string }).text).join("\n");
      for (const m of text.matchAll(/\bmemory_[a-z_]+\b/g)) expect(listed, p.name).toContain(m[0]);
      expect(text, p.name).not.toMatch(/[–—]/);
    }
    const remember = await mcp.getPrompt({
      name: "engram_remember",
      arguments: { fact: "Dana likes tea." },
    });
    const said = remember.messages.map((m) => (m.content as { text: string }).text).join(" ");
    expect(said).toContain("Dana likes tea.");
  });

  it("lists only the prompts whose tools a trimmed session lists", async () => {
    const { mcp } = await agentClient(await agentWorkspace(), undefined, { toolsets: ["audit"] });
    const names = (await mcp.listPrompts()).prompts.map((p) => p.name);
    expect(names).toEqual([
      "engram_orient",
      "engram_recall_before_acting",
      "engram_remember",
      "engram_audit_item",
    ]);
  });

  it("the c7 profile serves no skill, no resource and no prompt", async () => {
    const { client } = await testWorkspace();
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer({ client, actor: DANA_X, now: () => NOW, newId: () => "x" }).connect(a);
    const mcp = new Client({ name: "c7", version: "0" });
    await mcp.connect(b);
    expect(mcp.getServerCapabilities()?.prompts).toBeUndefined();
    expect(mcp.getServerCapabilities()?.resources).toBeUndefined();
  });
});
