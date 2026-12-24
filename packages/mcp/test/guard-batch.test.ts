// Card GV6 over MCP (plan rule 8): on a workspace built with the batch option
// (engram serve or engram mcp --guard-batch), memory_guard calls that arrive
// together are decided on one read snapshot and committed in one
// transaction. The tool answers as before: the same items as without the
// option, and a decision id whose read event is committed in the log before
// the answer is sent. That each event is attested as its own call's is the
// server's test (packages/server/test/guard-batch.test.ts).
import { allEvents, batchStats } from "@engram/core";
import { describe, expect, it } from "vitest";
import { agentClient, agentWorkspace } from "./agent-helpers.ts";

const QUESTIONS = ["When does the release freeze start?", "What does the team ship?"];

describe("memory_guard under the batch option (card GV6)", () => {
  it("answers as without it, each decision committed before the answer", async () => {
    const batched = await agentWorkspace(undefined, { guardBatch: { max_wait_ms: 5 } });
    const plain = await agentWorkspace();
    const b = await agentClient(batched);
    const p = await agentClient(plain);
    const got = await Promise.all(
      QUESTIONS.map((question) => b.call("memory_guard", { question })),
    );
    for (const r of got) expect(r.isError, r.text).toBe(false);
    expect(batchStats(batched.workspace.deps)).toMatchObject({ batches: 1, committed: 2 });
    for (const [i, question] of QUESTIONS.entries()) {
      const alone = await p.call("memory_guard", { question });
      expect(got[i]?.structured.items).toEqual(alone.structured.items);
      const id = got[i]?.structured.decision_id as string;
      const event = allEvents(batched.raw).find((e) => e.id === id);
      expect(event?.op).toBe("read");
    }
  });
});
