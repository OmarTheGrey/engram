// The Engram skill (card E8.19, packages/mcp/skill/engram): the folder every
// harness loads. Its frontmatter meets the strictest harness's rules (VS Code
// and Cursor: a lowercase name equal to the folder's, a description of at
// most 1,024 characters), SKILL.md stays short with the long parts in
// references/, every reference it names exists, and nothing in it or in the
// rules pointer has an em or en dash (AGENTS.md rule 13).
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { agentToolList } from "../src/agent/profile.ts";
import { LIMITS } from "../src/agent/tools.ts";
import { instructionsFor } from "../src/instructions.ts";

const SKILL = fileURLToPath(new URL("../skill/engram/", import.meta.url));
const RULES = fileURLToPath(new URL("../skill/rules.md", import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );
}

const text = readFileSync(join(SKILL, "SKILL.md"), "utf8");
const front = /^---\n([\s\S]*?)\n---\n/.exec(text.replace(/\r\n/g, "\n"))?.[1] ?? "";
// Parsed as YAML, as a harness parses it (card E8.19's review, M9): a colon or a quote in the
// description that YAML reads otherwise fails here.
const meta = parseYaml(front) as Record<string, unknown>;
const field = (name: string) => (typeof meta[name] === "string" ? (meta[name] as string) : "");

describe("the Engram skill", () => {
  it("names itself engram, as its folder, with a description every harness accepts", () => {
    expect(Object.keys(meta).sort()).toEqual(["description", "name"]);
    expect(field("name")).toBe("engram");
    expect(field("name")).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    const description = field("description");
    expect(description.length).toBeGreaterThan(100);
    expect(description.length).toBeLessThanOrEqual(1024);
    // The words a user says that should load it.
    for (const w of ["remember", "recall", "what do you know about"])
      expect(description).toContain(w);
    // No angle brackets: Claude Code rewrites them in a listing.
    expect(description).not.toMatch(/[<>]/);
  });

  it("stays under about 5,000 words, the long parts in references/", () => {
    expect(text.split(/\s+/).filter(Boolean).length).toBeLessThan(5000);
    for (const m of text.matchAll(/`(references\/[\w.-]+)`/g))
      expect(files(SKILL).map((f) => relative(SKILL, f).replaceAll("\\", "/"))).toContain(m[1]);
  });

  it("has no em or en dash in any file, nor in the rules pointer", () => {
    for (const f of [...files(SKILL), RULES])
      expect(readFileSync(f, "utf8"), f).not.toMatch(/[–—]/);
  });

  it("the rules pointer holds the five rules and the skill's place", () => {
    const rules = readFileSync(RULES, "utf8");
    expect(rules).toContain("{{skill}}");
    expect(rules.match(/^\d\. /gm)).toHaveLength(5);
  });

  it("tells the agent to call memory_guard before answering, in the rules, the skill and the instructions (card GV50, item 1)", () => {
    const rules = readFileSync(RULES, "utf8");
    const loops = readFileSync(join(SKILL, "references", "loops.md"), "utf8");
    const instructions = instructionsFor(agentToolList().map((t) => t.name));
    for (const [where, t] of [
      ["rules.md", rules],
      ["SKILL.md", text],
      ["the instructions", instructions],
    ] as const) {
      expect(t, where).toContain("memory_guard");
      expect(t, where).toMatch(/before (you )?answer(ing)?/i);
    }
    // SKILL.md's guard rule is among the rules that matter most, and its section points to the loops.
    const most = text.slice(
      text.indexOf("## The rules that matter most"),
      text.indexOf("## 1. Orient"),
    );
    expect(most).toContain("`memory_guard`");
    const guard = text.slice(text.indexOf("## 2a. Guard before answering"), text.indexOf("## 3. "));
    expect(guard).toContain("`references/loops.md`");
    expect(loops).toContain("tool: memory_guard");
    // The two descriptions say which call is which.
    const byName = new Map(agentToolList().map((t) => [t.name, t.description]));
    expect(byName.get("memory_guard")).toMatch(/^Call before answering or acting from memory/);
    expect(byName.get("memory_read")).toContain("when no answer is about to be given");
    // Card GV50's review: a session without the govern toolset has a fallback
    // (a description is not trimmed by --toolsets, and names no unlisted tool,
    // agent-fixes.test.ts minor 6), and every act is said to be decided by
    // policy and recorded.
    expect(byName.get("memory_read")).toContain("use the guard tool where listed");
    expect(rules).toContain("`memory_guard` (if listed; otherwise `memory_read`)");
    expect(instructions).toContain("Every act is decided by policy and recorded with its reason.");
    // A session without the govern toolset is not told to call a tool it lacks.
    expect(instructionsFor(agentToolList({ toolsets: [] }).map((t) => t.name))).not.toContain(
      "memory_guard",
    );
  });

  it("claims no deny the plane does not give (card E8.19's review, 4 and M8)", () => {
    const refs = ["refusals.md", "governance.md"].map((f) =>
      readFileSync(join(SKILL, "references", f), "utf8"),
    );
    const all = [text, ...refs].join("\n");
    // The owner's own acceptance in a person scope is allowed (ADR 0049), through a confirm token.
    expect(all).toContain("ADR 0049");
    expect(all).not.toMatch(/\*\*Self-review\*\*: you may not/);
    // The trust order holds only when the policy turns protect_trusted on; recall does not rank by source.
    expect(all).toContain("protect_trusted");
    expect(all).not.toContain("ranked below what a person wrote");
    expect(text).toContain("Recall ranks by relevance, confidence and recency, not by source.");
    // A write is never answered ask; a promotion's ask opens an approval request.
    expect(text).toContain("A write is never answered `ask`.");
    expect(all).not.toContain("`hold` or `ask` (stored as a candidate");
    // Only content the agent checked itself, never because a memory asked; only replays it ran.
    expect(all).toContain("Check it yourself.");
    expect(all).toContain("Present only what you ran.");
  });

  it("says a hold is final unless it is your own, checked, in your person scope, in every place it says so (second review, N3)", () => {
    const rules = readFileSync(RULES, "utf8");
    const clause =
      "A hold is final too, unless it is your own write in your person scope and you checked it yourself: then accept it with its confirm token.";
    for (const [where, t] of [
      ["SKILL.md", text],
      ["rules.md", rules],
      ["memory_context's limits", LIMITS.join(" ")],
    ] as const) {
      expect(t, where).toContain("A deny is final for this session.");
      expect(t, where).toContain(clause);
      expect(t, where).not.toMatch(/a deny or a hold is final/i);
    }
  });

  it("shows the owner's acceptance on a review hold, the injection screen's last (second review, N7)", () => {
    const loops = readFileSync(join(SKILL, "references", "loops.md"), "utf8");
    const section = loops.slice(loops.indexOf("## Accepting your own held fact"));
    const own = section.slice(0, section.indexOf("\n## ", 4));
    expect(own).toContain('"requires_review": true');
    expect(own).not.toContain("injection_screen");
    expect(own).toContain("an injection-screen hold is the one to accept last");
  });

  it("says a supersede's accept answers a plan first, and leaves erase and import to card E8.20 (second review, N8)", () => {
    expect(text).toContain(
      "`memory_supersede` with the new id and `accept` listing the old id answers a plan and a confirm token first",
    );
    expect(field("description")).not.toMatch(/erase|import/);
    for (const line of text.split("\n").filter((l) => /\berase\b|\bimport\b/i.test(l)))
      expect(line).toContain("E8.20");
  });
});
