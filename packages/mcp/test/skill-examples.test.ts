// Card E8.19, phase B: every example call in the Engram skill runs. Each
// loop (a `##` section holding ```engram-call blocks) gets a fresh scratch
// workspace (the agent profile's test workspace: an in-memory log, the fake
// store, the medium preset, a fixed clock, ids from a counter, dana's fixture
// memories) and a fresh MCP session as dana under delegated authority; its
// blocks run in order through the MCP client, each answer's outcome class
// checked against the block's `expect`, and values saved for later blocks
// (a read_id, an item id, a confirm token). A skill example that stops
// working fails the build.
import { loadPreset, type MemoryItem, type Policy, twinEvidence } from "@engram/core";
import { describe, expect, it } from "vitest";
import { AGENT_TOOLS } from "../src/agent/tools.ts";
import { agentClient, agentWorkspace, DANA_X, userItem } from "./agent-helpers.ts";
import { NOW } from "./helpers.ts";
import { at, classify, fill, skillLoops } from "./skill-calls.ts";

const loops = skillLoops();
/** Dana at her own terminal: the person, source user. */
const DANA_USER = { ...DANA_X, source: "user" as const };

describe("the skill's examples", () => {
  it("has examples, and every loop's calls each name a tool and an outcome", () => {
    expect(loops.length).toBeGreaterThanOrEqual(8);
    expect(loops.flatMap((l) => l.calls).length).toBeGreaterThanOrEqual(25);
    // The token flow is shown: a plan, then its confirm.
    const all = loops.flatMap((l) => l.calls);
    expect(all.some((c) => c.expect === "plan")).toBe(true);
    expect(all.some((c) => c.args.includes('"confirm"'))).toBe(true);
  });

  // A loop of the CLI's tools runs in packages/cli/test/mcp-cli-tools.test.ts (card TW22).
  for (const loop of loops.filter((l) => l.cli === undefined))
    it(`runs ${loop.file}, ${loop.name}`, async () => {
      const policy = { ...loadPreset("medium"), ...loop.policy } as unknown as Policy;
      const ws = await agentWorkspace(policy);
      // Card TW12: the facts the person stated themselves before the loop.
      for (const [i, fact] of loop.facts.entries()) {
        const stated = { ...userItem(200 + i, "person:dana", ""), content: fact } as MemoryItem;
        const w = await ws.workspace.plane.write(DANA_USER, stated, NOW);
        expect(w.event.decision, `${loop.file}, ${loop.name}: ${w.event.reason}`).toBe("allow");
      }
      const { call } = await agentClient(ws);
      const saved: Record<string, unknown> = {};
      // Card TW17: colleagues' asks of dana's twin, made as each colleague, before the loop.
      for (const [i, ask] of loop.asks.entries()) {
        const asker = {
          id: ask.asker,
          level: "person" as const,
          memberships: [ask.asker, "team:x", "org"],
        };
        const asked = await twinEvidence(
          ws.workspace.plane,
          asker,
          "person:dana",
          ask.question,
          NOW,
        );
        saved[`ask${i + 1}`] = asked.evidence.read_id;
      }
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
