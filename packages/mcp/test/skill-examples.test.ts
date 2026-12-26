// Card E8.19, phase B: every example call in the Engram skill runs. Each
// loop (a `##` section holding ```engram-call blocks) gets a fresh scratch
// workspace (the agent profile's test workspace: an in-memory log, the fake
// store, the medium preset, a fixed clock, ids from a counter, dana's fixture
// memories) and a fresh MCP session as dana under delegated authority; its
// blocks run in order through the MCP client, each answer's outcome class
// checked against the block's `expect`, and values saved for later blocks
// (a read_id, an item id, a confirm token). A skill example that stops
// working fails the build.
import {
  itemById,
  loadPreset,
  type MemoryItem,
  type Policy,
  strictContentHash,
  twinEvidence,
} from "@engram/core";
import { describe, expect, it } from "vitest";
import { AGENT_TOOLS } from "../src/agent/tools.ts";
import { agentClient, agentWorkspace, DANA_X, userItem } from "./agent-helpers.ts";
import { NOW } from "./helpers.ts";
import { at, classify, fill, type SkillLoop, skillLoops } from "./skill-calls.ts";

const loops = skillLoops();
/** Dana at her own terminal: the person, source user. */
const DANA_USER = { ...DANA_X, source: "user" as const };

/** Runs one loop's calls in a fresh workspace and session; returns the values saved and each answer. */
async function runLoop(loop: SkillLoop) {
  const answers: { tool: string; text: string; structured: Record<string, unknown> }[] = [];
  const policy = { ...loadPreset("medium"), ...loop.policy } as unknown as Policy;
  // Card GV5: a loop on the plane's text index.
  // Card GV7: a timer, as engram mcp's opener injects one, so a deadline is answered.
  const ws = await agentWorkspace(policy, {
    timer: () => 0,
    ...(loop.retrieval === undefined ? {} : { retrieval: loop.retrieval }),
    // Card GV34: the actors the loop's workspace holds credentials for.
    ...(loop.audience === undefined
      ? {}
      : {
          audience: {
            actorsOf: (ids: ReadonlySet<string>) =>
              (loop.audience ?? [])
                .filter((a) => ids.has(a.id))
                .map((a) => ({ ...a, source: "user" as const }) as never),
          },
        }),
  });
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
    const asked = await twinEvidence(ws.workspace.plane, asker, "person:dana", ask.question, NOW);
    saved[`ask${i + 1}`] = asked.evidence.read_id;
  }
  // Card TW62: a colleague's question to dana, asked before the loop.
  if (loop.asked !== undefined) {
    const by = {
      id: loop.asked.by,
      level: "person" as const,
      memberships: [loop.asked.by, "org"],
      source: "user" as const,
    };
    const sent = await ws.workspace.plane.askPerson(by, DANA_X.id, loop.asked.question, NOW);
    expect(sent.decision, `${loop.file}, ${loop.name}: ${sent.event.reason}`).toBe("allow");
    saved.question = sent.ask_id;
  }
  // Card TW42: a procedural candidate of dana's agent, and a replay of it that passes.
  if (loop.procedure !== undefined) {
    const candidate = {
      ...userItem(300, "person:dana", ""),
      class: "procedural",
      status: "candidate",
      content: loop.procedure,
      provenance: {
        kind: "model",
        ref: "agent:distilled",
        hash: strictContentHash(loop.procedure as MemoryItem["content"]),
        actor: "person:dana",
      },
    } as unknown as MemoryItem;
    const w = await ws.workspace.plane.write({ ...DANA_X, source: "model" }, candidate, NOW);
    expect(w.item?.status, `${loop.file}, ${loop.name}: ${w.event.reason}`).toBe("candidate");
    const held = itemById(ws.db, candidate.id) as MemoryItem;
    saved.procedure = candidate.id;
    saved.replay = {
      item_id: candidate.id,
      content_hash: strictContentHash(held.content),
      induced_from: [],
      threshold: 2 / 3,
      outcomes: [1, 2, 3, 4, 5].flatMap((t) =>
        [1, 2, 3].map((seed) => ({ task: `t${t}`, seed, without: 0, with: 1 })),
      ),
    };
  }
  for (const c of loop.calls) {
    const args = JSON.parse(fill(c.args, saved)) as Record<string, unknown>;
    const r = await call(c.tool, args);
    answers.push({ tool: c.tool, text: r.text, structured: r.structured });
    const where = `${c.file}:${c.line} ${c.tool} ${JSON.stringify(args)}\n${r.text}`;
    const readOnly = AGENT_TOOLS.find((t) => t.name === c.tool)?.annotations.readOnlyHint === true;
    expect(classify(r, readOnly), where).toBe(c.expect);
    for (const s of c.save) {
      const v = at(r.structured, s.path);
      expect(v, `${where}\nsave ${s.name}=${s.path}`).toBeDefined();
      saved[s.name] = v;
    }
  }
  return { saved, answers };
}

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
      await runLoop(loop);
    });

  // Card TW42's review fix pass: the refusal's example is held under its own
  // rule, which an outcome class alone does not show.
  it("the person-content example is held under engram/promote/person-content, the check first", async () => {
    const loop = loops.find((l) => l.name === "A procedure that holds your own content");
    if (loop === undefined) throw new Error("refusals.md lost its person-content example");
    const { saved, answers } = await runLoop(loop);
    expect(saved.held).toBe("engram/promote/person-content");
    expect(answers.at(-1)?.text).toContain("(engram/promote/person-content)");
    expect(answers.at(-1)?.text).toContain("never reword");
  });

  // Card GV5: the text index's example names each item's matched words.
  it("the text index example's guard names each item's matched words", async () => {
    const loop = loops.find((l) => l.retrieval === "index" && l.audience === undefined);
    if (loop === undefined) throw new Error("loops.md lost its text index example");
    const { answers } = await runLoop(loop);
    const items = answers[0]?.structured.items as { matched?: string[] }[];
    expect(items.length).toBeGreaterThan(0);
    for (const i of items) expect(i.matched?.length).toBeGreaterThan(0);
  });

  // Card GV34: the audience example's guard returns only what sam may read too.
  it("the audience example's guard returns only the team's note, its reason naming the audience by size and digest", async () => {
    const loop = loops.find((l) => l.audience !== undefined);
    if (loop === undefined) throw new Error("loops.md lost its audience example");
    const { answers } = await runLoop(loop);
    const items = answers[0]?.structured.items as { scope: string }[];
    expect(items.length).toBeGreaterThan(0);
    for (const i of items) expect(i.scope).toBe("team:x");
    // Without the audience, dana is also given her own note on the freeze.
    const ws = await agentWorkspace(loadPreset("medium") as Policy, { retrieval: "index" });
    const { call } = await agentClient(ws);
    const alone = await call("memory_guard", {
      question: "Is the release freeze before the team ships?",
    });
    const scopes = (alone.structured.items as { scope: string }[]).map((i) => i.scope);
    expect(scopes).toContain("person:dana");
    expect(answers[0]?.text).toContain("answered for you and 1 other person");
    expect(answers[0]?.text).not.toContain("person:sam");
    // The refusal names no id.
    expect(answers[2]?.text).not.toContain("person:nobody");
    expect(answers[2]?.text).toContain("ask the user who will see or hear the answer");
  });
});
