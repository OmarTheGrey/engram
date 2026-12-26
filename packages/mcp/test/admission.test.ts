// Card GV22 over MCP (plan rule 8; the card's MCP line): a refusal by the
// server's admission control reaches memory_guard as its reason, end to end:
// the agent profile's tool over the generated client to `engram serve`'s app
// listening on loopback (listen(), as engram mcp --server reaches it), with
// admission control on. The refused call answers an empty context, says why
// in words the model reads, carries no memory tag (nothing was decided) and
// appends nothing; memory_guard_stats counts it.
import {
  type Actor,
  allEvents,
  GUARD_OVERLOADED_ID,
  GUARD_RATE_ID,
  type GuardQuery,
  type GuardResult,
} from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import { Admission, listen } from "@engram/server";
import { afterAll, describe, expect, it } from "vitest";
import { agentClient, agentWorkspace, DANA_X } from "./agent-helpers.ts";
import { NOW } from "./helpers.ts";

const closing: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const close of closing) await close();
});

async function served(admission: Admission) {
  const ws = await agentWorkspace();
  const listening = await listen(ws.workspace, {
    host: "127.0.0.1",
    port: 0,
    auth: { insecureLoopback: true },
    now: () => NOW,
    ui: null,
    admission,
  });
  closing.push(() => listening.close());
  const client = createEngramClient({
    baseUrl: listening.url,
    fetch: (request) => globalThis.fetch(request),
  });
  return { ws, client };
}

describe("memory_guard under the server's admission control (card GV22)", () => {
  it("an actor past its rate gets an empty context and the reason, nothing recorded", async () => {
    const t = 0;
    const { ws, client } = await served(
      new Admission(
        { queue: 8, share: 100, rate: { per_second: 1, burst: 1 }, wait_ms: null },
        () => t,
      ),
    );
    const mcp = await agentClient(ws, DANA_X, { client });
    const first = await mcp.call("memory_guard", {
      question: "When does the release freeze start?",
    });
    expect(first.isError, first.text).toBe(false);
    expect(first.structured.decision_id).not.toBeNull();
    const before = allEvents(ws.raw).length;
    const refused = await mcp.call("memory_guard", {
      question: "When does the release freeze start?",
    });
    expect(refused.isError, refused.text).toBe(false);
    expect(refused.structured).toMatchObject({
      decision_id: null,
      policy_id: GUARD_RATE_ID,
      count: 0,
      items: [],
      complete: false,
      cut: { rule: GUARD_RATE_ID, stage: "admission" },
    });
    expect(refused.text).toMatch(/nothing decided: this actor is past its rate of guards/);
    expect(refused.text).toMatch(/engram\/guard\/rate/);
    expect(refused.text).not.toMatch(/<memory/);
    // With a deadline too, the refusal is the server's and never told as the deadline's (card GV35).
    const dated = await mcp.call("memory_guard", { question: "release freeze", deadline_ms: 50 });
    expect(dated.structured).toMatchObject({ policy_id: GUARD_RATE_ID });
    expect(dated.text).toMatch(/this actor is past its rate of guards/);
    expect(dated.text).not.toMatch(/deadline/);
    expect(allEvents(ws.raw).length).toBe(before);
    const stats = await mcp.call("memory_guard_stats", {});
    expect(stats.text).toMatch(/overload 0; rate 2/);
  });

  it("a full queue is an overload, worded as the server at capacity", async () => {
    // A queue of one, held by a guard the test keeps waiting on a slow plane.
    const admission = new Admission({ queue: 1, share: 100, rate: null, wait_ms: null }, () => 0);
    const { ws, client } = await served(admission);
    const plane = ws.workspace.plane;
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    type Guard = (actor: Actor, query: GuardQuery) => Promise<GuardResult>;
    const guard: Guard = plane.guard.bind(plane);
    let first = true;
    (plane as unknown as { guard: Guard }).guard = async (actor, query) => {
      if (first) {
        first = false;
        await gate;
      }
      return guard(actor, query);
    };
    const mcp = await agentClient(ws, DANA_X, { client });
    const held = mcp.call("memory_guard", { question: "release freeze" });
    // Counted, not timed: wait until the first guard holds the queue.
    while (admission.counts().in_flight < 1) await new Promise((r) => setImmediate(r));
    const refused = await mcp.call("memory_guard", { question: "release freeze" });
    release();
    expect((await held).structured.decision_id).not.toBeNull();
    expect(refused.structured).toMatchObject({
      decision_id: null,
      policy_id: GUARD_OVERLOADED_ID,
      cut: { rule: GUARD_OVERLOADED_ID, stage: "admission" },
    });
    expect(refused.text).toMatch(/the server is at capacity/);
  });
});

describe("memory_guard_stats after a start under a changed policy (card GV32b)", () => {
  it("says the first guard was served under it, in words and in the structured content", async () => {
    const ws = await agentWorkspace();
    // What openWorkspace answers once after an open that recorded a policy change.
    let changed = true;
    Object.assign(ws.workspace, {
      governance: {
        auditScope: "role:audit",
        recorder: "process:engram",
        records: true,
        policy: () => undefined,
        takePolicyChange: () => {
          const was = changed;
          changed = false;
          return was;
        },
      },
    });
    const listening = await listen(ws.workspace, {
      host: "127.0.0.1",
      port: 0,
      auth: { insecureLoopback: true },
      now: () => NOW,
      ui: null,
    });
    closing.push(() => listening.close());
    const client = createEngramClient({
      baseUrl: listening.url,
      fetch: (request) => globalThis.fetch(request),
    });
    const mcp = await agentClient(ws, DANA_X, { client });
    for (let i = 0; i < 2; i++) await mcp.call("memory_guard", { question: "release freeze" });
    const stats = await mcp.call("memory_guard_stats", {});
    expect(stats.structured).toMatchObject({ first_after_start: 0, after_policy_reload: 1 });
    expect(stats.text).toMatch(
      /first after start 0; first after a start under a changed policy 1, served/,
    );
  });
});
