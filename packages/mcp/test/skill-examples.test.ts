// Card E8.19, phase B: every example call in the Engram skill runs. Each
// loop (a `##` section holding ```engram-call blocks) gets a fresh scratch
// workspace (the agent profile's test workspace: an in-memory log, the fake
// store, the medium preset, a fixed clock, ids from a counter, dana's fixture
// memories) and a fresh MCP session as dana under delegated authority; its
// blocks run in order through the MCP client, each answer's outcome class
// checked against the block's `expect`, and values saved for later blocks
// (a read_id, an item id, a confirm token). A skill example that stops
// working fails the build.
import { loadPreset, type Policy } from "@engram/core";
import { describe, expect, it } from "vitest";
import { AGENT_TOOLS } from "../src/agent/tools.ts";
import { agentClient, agentWorkspace } from "./agent-helpers.ts";
import { at, classify, fill, skillLoops } from "./skill-calls.ts";

const loops = skillLoops();

describe("the skill's examples", () => {
  it("has examples, and every loop's calls each name a tool and an outcome", () => {
    expect(loops.length).toBeGreaterThanOrEqual(8);
    expect(loops.flatMap((l) => l.calls).length).toBeGreaterThanOrEqual(25);
    // The token flow is shown: a plan, then its confirm.
    const all = loops.flatMap((l) => l.calls);
    expect(all.some((c) => c.expect === "plan")).toBe(true);
    expect(all.some((c) => c.args.includes('"confirm"'))).toBe(true);
  });

  for (const loop of loops)
    it(`runs ${loop.file}, ${loop.name}`, async () => {
      const policy = { ...loadPreset("medium"), ...loop.policy } as unknown as Policy;
      const ws = await agentWorkspace(policy);
      const { call } = await agentClient(ws);
      const saved: Record<string, unknown> = {};
      for (const c of loop.calls) {
        const args = JSON.parse(fill(c.args, saved)) as Record<string, unknown>;
        const r = await call(c.tool, args);
        const where = `${c.file}:${c.line} ${c.tool} ${JSON.stringify(args)}\n${r.text}`;
        const readOnly =
          AGENT_TOOLS.find((t) => t.name === c.tool)?.annotations.readOnlyHint === true;
        expect(classify(r, readOnly), where).toBe(c.expect);
        for (const s of c.save) {
          const v = at(r.structured, s.path);
          expect(v, `${where}\nsave ${s.name}=${s.path}`).toBeDefined();
          saved[s.name] = v;
        }
      }
    });
});
