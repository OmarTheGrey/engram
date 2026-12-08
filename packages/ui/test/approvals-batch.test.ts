// Batch review in the inspector's queue (card TW24) below the browser: the
// plan and the act the Queue screen's batch panel makes (data.ts), through
// the generated client against the app in process. The plan appends no
// event; accept sends exactly the plan's will list, reject every request it
// listed, each one event; a request opened after the plan is not decided.
import { createFakeAdapter } from "@engram/adapters";
import { importedWrite, ingestRef, loadPreset, migrate, openSqlite } from "@engram/core";
import { createApp, workspaceOf } from "@engram/server";
import { describe, expect, it } from "vitest";
import type { Actor } from "../src/api/index.ts";
import { actBatchReview, fetchApprovals, planBatchReview } from "../src/data.ts";
import { clientOf } from "./workspace.ts";

const NOW = "2026-10-29T12:00:00.000Z";
const id = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const dana: Actor = { id: "person:dana", level: "person", memberships: ["person:dana"] };

function staged() {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 100;
  const workspace = workspaceOf(
    { db, adapter: createFakeAdapter(), policy: loadPreset("medium"), newId: () => id(++n) },
    { viewer: dana },
  );
  const client = clientOf(createApp(workspace, { port: 7313, now: () => NOW }));
  const stage = async (k: number, batch: string) => {
    const { actor, item } = importedWrite(
      { ...dana, source: "user" },
      {
        class: "semantic",
        content: `staged prompt ${k}`,
        confidence: 0.7,
        valid_from: "2026-10-01T00:00:00Z",
        valid_to: null,
        ttl: null,
        status: "active",
        provenance: { kind: "user" },
        ref: ingestRef({
          batch,
          source: "codex",
          sha256: "b".repeat(64),
          locator: `file:s.jsonl/line:${k}`,
        }),
      },
      { id: id(k), scope: "person:dana", lineage: [] },
    );
    const written = await workspace.plane.write(actor, item, NOW);
    expect(written.item?.status).toBe("candidate");
  };
  return { workspace, client, stage };
}

describe("the queue's batch review (card TW24)", () => {
  it("plans first and appends nothing; accept is one promote per planned request, nothing later", async () => {
    const { workspace, client, stage } = staged();
    await stage(1, "b1");
    await stage(2, "b1");
    await stage(3, "b2");
    const before = workspace.plane.events().length;
    const plan = await planBatchReview(client, dana, { batch: "b1" });
    expect(plan.counts).toMatchObject({ requests: 2, will: 2, cannot: 0, by_kind: { import: 2 } });
    expect(plan.will.map((w) => w.item_id)).toEqual([id(1), id(2)]);
    expect(workspace.plane.events()).toHaveLength(before);
    // A row staged into the batch after the plan is not decided by its act.
    await stage(4, "b1");
    const done = await actBatchReview(client, dana, plan, "accept");
    expect(done.entries.map((e) => [e.item_id, e.outcome])).toEqual([
      [id(1), "accepted"],
      [id(2), "accepted"],
    ]);
    const ops = workspace.plane
      .events()
      .slice(before)
      .map((e) => [e.op, e.item_id]);
    expect(ops).toEqual([
      ["write", id(4)],
      ["promote", id(1)],
      ["promote", id(2)],
    ]);
    const left = (await fetchApprovals(client, dana)).requests.filter((r) => r.state === "pending");
    expect(left.map((r) => r.item_id).sort()).toEqual([id(3), id(4)]);
  });

  it("under a policy with no approval block the plan says refusal is off, and a reject is one deny each", async () => {
    const { workspace, client, stage } = staged();
    await stage(5, "b3");
    await stage(6, "b3");
    const plan = await planBatchReview(client, dana, { batch: "b3", source: "codex" });
    // The panel offers Reject only when the plan says refusal is on.
    expect(plan.refusal).toBe("off");
    const before = workspace.plane.events().length;
    const done = await actBatchReview(client, dana, plan, "reject", "not mine to keep");
    expect(done.act).toBe("reject");
    expect(done.entries.map((e) => e.outcome)).toEqual(["refused", "refused"]);
    const events = workspace.plane.events().slice(before);
    expect(events.map((e) => [e.op, e.decision, e.policy_id])).toEqual([
      ["promote", "deny", "engram/approval/off"],
      ["promote", "deny", "engram/approval/off"],
    ]);
  });

  it("a filter that matches nothing plans nothing", async () => {
    const { client, stage } = staged();
    await stage(7, "b4");
    const plan = await planBatchReview(client, dana, { batch: "nope" });
    expect(plan.counts.requests).toBe(0);
    expect(plan.will).toEqual([]);
  });
});
