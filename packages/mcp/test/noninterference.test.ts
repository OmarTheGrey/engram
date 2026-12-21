// Card GV31's fix pass: memory_events on a workspace under the opener's
// responses.noninterference. The events carry no seq and a page after a seq
// is refused, so the tool pages with next_after_id, the last event's id,
// which after_id takes; it pages past its 500-event limit, every event once,
// each with its own attestation.
import { describe, expect, it } from "vitest";
import { agentClient, agentWorkspace, DANA_X } from "./agent-helpers.ts";
import { NOW } from "./helpers.ts";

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
