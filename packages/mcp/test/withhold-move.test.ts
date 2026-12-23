// Card GV50, item 2 on the MCP agent profile (ADR 0069's amendment of
// 2026-12-23): a withheld item cannot leave its withhold without a release.
// Under delegated authority the agent withholds one of its person's items,
// then tries to move it into a team through memory_resolve_finding's
// edit-scope: the plane refuses it under engram/withhold/widen, with one deny
// event, and the item stays in the person scope; once the withhold is
// released (twin_withholds, a person act on a plan), the same move lands.
import { appendEvent, itemById } from "@engram/core";
import { describe, expect, it } from "vitest";
import { agentClient, agentWorkspace } from "./agent-helpers.ts";
import { id, NOW } from "./helpers.ts";

describe("card GV50, item 2: a withheld item stays in its withhold until a release", () => {
  it("memory_resolve_finding edit-scope is refused under engram/withhold/widen, and allowed after the release", async () => {
    const ws = await agentWorkspace();
    // A lint's finding on dana's item, as Plane.lint appends one.
    appendEvent(ws.db, {
      id: id(990),
      ts: NOW,
      op: "lint",
      item_id: id(100),
      actor: "person:dana",
      scope_from: "person:dana",
      scope_to: "person:dana",
      decision: "allow",
      reason: "duplicate (warn): a message; evidence: e1",
      policy_id: "engram/lint/duplicate",
      schema_version: 1,
    });
    const { call, act } = await agentClient(ws);
    const finding = (
      (await call("memory_findings")).structured.findings as { id: string; item_id: string }[]
    ).find((f) => f.item_id === id(100));
    expect(finding).toBeDefined();
    const held = await call("twin_withhold", { item_id: id(100), for_minutes: 60 });
    expect(held.isError, held.text).toBe(false);
    const withholdId = (held.structured.withhold as { id: string }).id;

    const move = { finding_id: finding?.id, action: "edit-scope", scope: "team:x" };
    const before = ws.workspace.plane.events().length;
    const refused = await act("memory_resolve_finding", move);
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain("engram/withhold/widen");
    expect(refused.text).toContain("release it first");
    expect(ws.workspace.plane.events()).toHaveLength(before + 1);
    expect(ws.workspace.plane.events().at(-1)).toMatchObject({
      decision: "deny",
      policy_id: "engram/withhold/widen",
    });
    expect(itemById(ws.db, id(100))?.scope).toBe("person:dana");

    const released = await act("twin_withholds", { release: withholdId });
    expect(released.isError, released.text).toBe(false);
    const moved = await act("memory_resolve_finding", move);
    expect(moved.isError, moved.text).toBe(false);
    expect(itemById(ws.db, id(100))?.scope).toBe("team:x");
  });
});
