// Card GV50, item 5: single-item governance acts are pinned to the version
// their plan showed. memory_promote, memory_approve, memory_reject and
// memory_grants bind the item's version into the confirm token and send it
// with the act (reviewed_version, or a grant change's version), so a write
// between the plan and the confirm is refused (the token's plan no longer
// stands) and nothing changes; and the served routes refuse a pinned version
// that moved as stale (engram/approval/stale, engram/grant/stale), the case
// a write lands between the confirm and the act. memory_resolve_finding's
// edit-scope takes a token too. On the medium preset and a routed variant.
import { itemById, loadPreset, type MemoryItem, type Policy } from "@engram/core";
import { describe, expect, it } from "vitest";
import { agentClient, agentWorkspace, DANA_X, SAM, userItem } from "./agent-helpers.ts";
import { id, NOW } from "./helpers.ts";

/** Medium with team writes held for review and routed to role:lead (as agent-fixes.test.ts). */
const ROUTED = (() => {
  const medium = loadPreset("medium");
  return {
    ...medium,
    id: "fixture.gv50-routed",
    write: medium.write.map((r) => (r.scope === "team" ? { ...r, requires_review: true } : r)),
    approval: { routes: [{ scope: "team", approvers: ["role:lead"] }] },
  } as unknown as Policy;
})();
const dana = { ...DANA_X, source: "user" as const };
const lead = { ...SAM, memberships: [...SAM.memberships, "role:lead"] };
const TO_SAM = {
  to: "person:sam",
  class: "semantic",
  mode: "read",
  expires: "2027-01-01T00:00:00.000Z",
} as const;

/** The item's next version, its words changed, as its owner writes it. */
const rewritten = (item: MemoryItem, content: string) =>
  ({ ...item, content, version: item.version + 1, store_ref: null }) as MemoryItem;

describe("card GV50, item 5: a plan pins the version it showed", () => {
  it("memory_grants: a write between the plan and the confirm refuses the confirm; nothing granted", async () => {
    const ws = await agentWorkspace();
    const { call, act } = await agentClient(ws);
    const args = { item_id: id(100), add: [TO_SAM] };
    const plan = await call("memory_grants", args);
    expect(plan.structured.outcome).toBe("plan");
    expect(String(plan.structured.plan)).toContain(`on item ${id(100)} version 1:`);
    const held = itemById(ws.db, id(100)) as MemoryItem;
    await ws.workspace.plane.write(dana, rewritten(held, "Changed after the plan."), NOW);
    const late = await call("memory_grants", { ...args, confirm: plan.structured.confirm });
    expect(late.isError).toBe(true);
    expect(late.text).toContain("what it rests on changed since it was shown");
    expect(itemById(ws.db, id(100))?.grants).toEqual([]);
    // A fresh plan names the new version, and its act lands on it.
    const fresh = await act("memory_grants", args);
    expect(fresh.plan).toContain(`on item ${id(100)} version 2:`);
    expect(fresh.isError, fresh.text).toBe(false);
    expect(itemById(ws.db, id(100))?.grants).toHaveLength(1);
  });

  it("memory_promote: a write between the plan and the confirm refuses the confirm; nothing promoted", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    const args = { item_id: id(101), to: "team:x" };
    const plan = await call("memory_promote", args);
    expect(String(plan.structured.plan)).toContain(`promote item ${id(101)} version 1`);
    const before = ws.workspace.plane.events().length;
    const held = itemById(ws.db, id(101)) as MemoryItem;
    await ws.workspace.plane.write(dana, rewritten(held, "Changed after the plan."), NOW);
    const late = await call("memory_promote", { ...args, confirm: plan.structured.confirm });
    expect(late.isError).toBe(true);
    expect(late.text).toContain("what it rests on changed since it was shown");
    expect(ws.workspace.plane.events()).toHaveLength(before + 1);
    expect(itemById(ws.db, id(101))?.scope).toBe("person:dana");
  });

  for (const tool of ["memory_approve", "memory_reject"] as const)
    it(`${tool}: a write between the plan and the confirm refuses the confirm; the request stands`, async () => {
      const ws = await agentWorkspace(ROUTED);
      const written = await ws.workspace.plane.write(
        dana,
        userItem(300, "team:x", "The team freezes on Fridays."),
        NOW,
      );
      expect(written.item?.status).toBe("candidate");
      const { call } = await agentClient(ws, lead);
      const args =
        tool === "memory_approve"
          ? { item_id: id(300), to: "team:x" }
          : { item_id: id(300), reason: "not agreed" };
      const plan = await call(tool, args);
      expect(plan.structured.outcome).toBe("plan");
      expect(String(plan.structured.plan)).toContain("version 1");
      const held = itemById(ws.db, id(300)) as MemoryItem;
      await ws.workspace.plane.write(dana, rewritten(held, "The team freezes on Mondays."), NOW);
      const late = await call(tool, { ...args, confirm: plan.structured.confirm });
      expect(late.isError).toBe(true);
      expect(late.text).toContain("what it rests on changed since it was shown");
      expect(itemById(ws.db, id(300))?.status).toBe("candidate");
    });

  it("the routes refuse a pinned version that moved: a write between the confirm and the act lands nothing", async () => {
    const ws = await agentWorkspace(ROUTED);
    const held = itemById(ws.db, id(100)) as MemoryItem;
    await ws.workspace.plane.write(dana, rewritten(held, "Version two."), NOW);
    const grant = await ws.client.POST("/api/v1/grants", {
      body: { actor: dana, item_id: id(100), add: [TO_SAM], version: 1 },
    });
    expect(grant.data?.event).toMatchObject({ decision: "deny", policy_id: "engram/grant/stale" });
    expect(itemById(ws.db, id(100))?.grants).toEqual([]);
    const promote = await ws.client.POST("/api/v1/promote", {
      body: { actor: dana, item_id: id(100), to: "team:x", reviewed_version: 1 },
    });
    expect(promote.data?.event).toMatchObject({
      decision: "deny",
      policy_id: "engram/approval/stale",
    });
    expect(itemById(ws.db, id(100))?.scope).toBe("person:dana");
    // The version the plan showed lands.
    const pinned = await ws.client.POST("/api/v1/grants", {
      body: { actor: dana, item_id: id(100), add: [TO_SAM], version: 2 },
    });
    expect(pinned.data?.event.decision).toBe("allow");
  });

  it("memory_resolve_finding: edit-scope takes a confirm token whose plan names the move", async () => {
    const ws = await agentWorkspace();
    const { call, act } = await agentClient(ws);
    await call("memory_write", { scope: "person:dana", content: "A twice-told note." });
    await call("memory_write", { scope: "person:dana", content: "A twice-told note." });
    await call("memory_lint", { scope: "person:dana" });
    const dup = (
      (await call("memory_findings")).structured.findings as {
        id: string;
        lint_id: string;
        item_id: string;
      }[]
    ).find((f) => f.lint_id === "duplicate");
    expect(dup).toBeDefined();
    const args = { finding_id: dup?.id, action: "edit-scope", scope: "team:x" };
    const plan = await call("memory_resolve_finding", args);
    expect(plan.structured.outcome).toBe("plan");
    expect(String(plan.structured.plan)).toContain(
      `moving item ${dup?.item_id} into team:x, so its readers change`,
    );
    expect(itemById(ws.db, dup?.item_id as string)?.scope).toBe("person:dana");
    // With the token the move reaches the gate, which decides it: the agent's
    // own words (model content) are refused in the team scope by the preset.
    const moved = await act("memory_resolve_finding", args);
    expect(moved.plan).toBeDefined();
    expect(moved.text).toContain("(preset.medium/write/team)");
    expect(itemById(ws.db, dup?.item_id as string)?.scope).toBe("person:dana");
  });
});
