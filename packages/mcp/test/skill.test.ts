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

const SKILL = fileURLToPath(new URL("../skill/engram/", import.meta.url));
const RULES = fileURLToPath(new URL("../skill/rules.md", import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );
}

const text = readFileSync(join(SKILL, "SKILL.md"), "utf8");
const front = /^---\n([\s\S]*?)\n---\n/.exec(text.replace(/\r\n/g, "\n"))?.[1] ?? "";
const field = (name: string) => new RegExp(`^${name}: (.*)$`, "m").exec(front)?.[1] ?? "";

describe("the Engram skill", () => {
  it("names itself engram, as its folder, with a description every harness accepts", () => {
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
});
