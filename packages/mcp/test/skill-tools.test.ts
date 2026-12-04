// Card E8.19, phase B: the skill and the agent profile agree. The tool
// reference is what `make skill` writes from the profile's tool list; every
// tool the skill names is one the profile lists, and every listed tool is in
// the reference.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TOOLS_MD, toolsMarkdown } from "../scripts/skill-tools.ts";
import { AGENT_TOOLS } from "../src/agent/tools.ts";
import { SKILL_DIR, skillFiles } from "./skill-calls.ts";

const listed = new Set(AGENT_TOOLS.map((t) => t.name));
const texts = skillFiles().map((f) => [f, readFileSync(join(SKILL_DIR, f), "utf8")] as const);

describe("the skill and the agent profile", () => {
  it("commits the tool reference make skill writes, byte for byte", () => {
    expect(readFileSync(TOOLS_MD, "utf8")).toBe(toolsMarkdown());
  });

  it("names only tools the agent profile lists", () => {
    for (const [file, text] of texts)
      for (const m of text.matchAll(/\bmemory_[a-z_]+\b/g))
        expect(listed, `${file} names ${m[0]}`).toContain(m[0]);
  });

  it("has every listed tool in its tool reference, and the core loops in SKILL.md", () => {
    const reference = readFileSync(TOOLS_MD, "utf8");
    for (const name of listed) expect(reference).toContain(`### \`${name}\``);
    const skill = texts.find(([f]) => f === "SKILL.md")?.[1] ?? "";
    for (const name of [
      "memory_context",
      "memory_read",
      "memory_get",
      "memory_check",
      "memory_write",
      "memory_supersede",
      "memory_explain",
      "memory_why_not",
    ])
      expect(skill).toContain(`\`${name}\``);
  });
});
