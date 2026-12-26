// Card GV30 (card GV50's dropped proposal 14): the documents that state how
// many tools `engram mcp` lists state the number it lists. Five documents once
// gave five numbers, each true on the day it was written.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AGENT_TOOLS } from "@engram/mcp";
import { describe, expect, it } from "vitest";
import { CLI_TOOLS } from "../src/tools/index.ts";

const ROOT = join(import.meta.dirname, "../../..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const WORDS =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen".split(
    " ",
  );

const api = AGENT_TOOLS.length;
const cli = CLI_TOOLS.length;
const apiSets = new Set(AGENT_TOOLS.map((t) => t.toolset)).size;
const allSets = new Set([...AGENT_TOOLS, ...CLI_TOOLS].map((t) => t.toolset)).size;

describe("the tool counts the documents state (card GV30)", () => {
  it.each([
    ["README.md", `(${api + cli} tools)`],
    ["docs/features.md", `${api + cli} tools over stdio or streamable HTTP`],
    ["docs/features.md", `${api} for the operations of the HTTP API and ${cli} that run a command`],
    ["docs/features.md", `in ${WORDS[allSets]} toolsets`],
    ["packages/mcp/README.md", `(${api} tools in ${WORDS[apiSets]} toolsets)`],
    ["packages/mcp/README.md", `the agent profile's ${api} tools:`],
    ["AGENTS.md", `(${api} in ${WORDS[apiSets]} toolsets`],
  ])("%s says %s", (file, words) => {
    expect(read(file).split(words).length - 1, `${file} should say "${words}"`).toBe(1);
  });
});
