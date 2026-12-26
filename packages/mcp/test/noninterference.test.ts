// Card GV31's fix pass: memory_events on a workspace under the opener's
// responses.noninterference. The events carry no seq and a page after a seq
// is refused, so the tool pages with next_after_id, the last event's id,
// which after_id takes; it pages past its 500-event limit, every event once,
// each with its own attestation.
import { loadPreset, recordPolicyNow } from "@engram/core";
import { describe, expect, it } from "vitest";
import { agentClient, agentWorkspace, DANA_X, SAM } from "./agent-helpers.ts";
import { id, NOW } from "./helpers.ts";

describe("memory_events under responses.noninterference", () => {
  it("pages past 500 events by next_after_id, every event once, none with a seq", async () => {
    const ws = await agentWorkspace(undefined, { noninterference: true });
    // Six hundred reads of dana's: each one event she may see.
    for (let i = 0; i < 600; i++) await ws.workspace.plane.read(DANA_X, { text: "ships", at: NOW });
    const { call } = await agentClient(ws);
    const seen: string[] = [];
    let after: string | undefined;
    for (let page = 0; page < 3; page++) {
      const r = await call("memory_events", {
        limit: 500,
        attested: true,
        ...(after === undefined ? {} : { after_id: after }),
      });
      expect(r.isError, r.text).toBe(false);
      const events = r.structured.events as { id: string; seq?: number; attestation: unknown }[];
      for (const e of events) {
        expect(e).not.toHaveProperty("seq");
        expect(e.attestation).not.toBeNull();
        seen.push(e.id);
      }
      expect(r.structured.next_after).toBeNull();
      after = (r.structured.next_after_id as string | null) ?? undefined;
      if (after === undefined) break;
    }
    expect(seen.length).toBeGreaterThan(600);
    expect(new Set(seen).size).toBe(seen.length);
    // A page after a seq is refused under the option.
    const bySeq = await call("memory_events", { after: 3 });
    expect(bySeq.isError).toBe(true);
    expect(bySeq.text).toContain("responses.noninterference");
  }, 120_000);
});

// Card GV32b: the option removes the history's seqs too, so a looked-up sha256
// names each change by its event's id.
describe("memory_policy_history under responses.noninterference", () => {
  it("answers no seq, and names the changes a sha256 is in by their ids", async () => {
    const ws = await agentWorkspace(undefined, { noninterference: true });
    let n = 0;
    const record = (preset: "strict" | "medium") =>
      recordPolicyNow(ws.db, {
        policy: loadPreset(preset),
        recorder: "process:engram",
        at: NOW,
        newId: () => id(9_500 + ++n),
      });
    const before = record("strict");
    const change = record("medium").event;
    const { call } = await agentClient(ws, {
      ...SAM,
      memberships: [...SAM.memberships, "role:audit"],
    });
    const r = await call("memory_policy_history", { sha256: before.sha256 });
    expect(r.isError, r.text).toBe(false);
    expect(JSON.stringify(r.structured)).not.toContain('"seq"');
    expect(r.structured.sha256_check).toMatchObject({
      last_recorded: false,
      named_by: [change?.id],
    });
  });
});
