// Card TW12 over MCP: twin_grant_facet is the facet grant (POST /twin/grants)
// as the authority actor, as every grant change is (ADR 0060, decision 4).
// Its first call is the plan and a confirm token that binds the plan's items
// and versions with the arguments (ADR 0060's amendment of card TW12), so
// the act changes exactly what the plan showed: an item that changed between
// the two calls makes the token fail and nothing is granted. Each grant is
// its own event, attested as delegated; no answer names a fact's value
// (ADR 0060, decision 7).
import { itemById, type MemoryItem } from "@engram/core";
import { attestations } from "@engram/server";
import { describe, expect, it } from "vitest";
import { agentTools } from "../src/agent/profile.ts";
import { agentClient, agentWorkspace, DANA_X, userItem } from "./agent-helpers.ts";
import { NOW } from "./helpers.ts";

const DANA = { ...DANA_X, source: "user" as const };
const GRANT = { to: "person:sam", mode: "read", expires: "2027-06-01T00:00:00.000Z" };
const VALUES = ["TypeScript", "Postgres", "billing"];

/** A workspace where Dana stated two expertise facts herself and her agent guessed one. */
async function facets() {
  const ws = await agentWorkspace();
  const stated = async (n: number, key: string, value: string) => {
    const it = {
      ...userItem(n, "person:dana", ""),
      content: { facet: "expertise", key, value },
    } as MemoryItem;
    const w = await ws.workspace.plane.write(DANA, it, NOW);
    expect(w.event.decision, w.event.reason).toBe("allow");
    return w.item as MemoryItem;
  };
  const languages = await stated(200, "languages", "TypeScript");
  const databases = await stated(201, "databases", "Postgres");
  return { ws, languages, databases };
}

describe("twin_grant_facet", () => {
  it("is the twin toolset's, destructive, and acts as the authority actor", () => {
    const t = agentTools().find((x) => x.name === "twin_grant_facet");
    expect(t?.toolset).toBe("twin");
    expect(t?.acts).toBe("authority");
    expect(t?.annotations.destructiveHint).toBe(true);
    expect(t?.confirm).toBeDefined();
  });

  it("plans, then grants each planned fact as its own event, attested as delegated; the agent's guess is refused by rule", async () => {
    const { ws, languages, databases } = await facets();
    const { call } = await agentClient(ws);
    const guess = await call("twin_fact", { facet: "expertise", key: "domains", value: "billing" });
    expect(guess.isError, guess.text).toBe(false);
    const guessId = String(guess.structured.item_id);

    const plan = await call("twin_grant_facet", { facet: "expertise", add: [GRANT] });
    expect(plan.structured.outcome).toBe("plan");
    const words = String(plan.structured.plan);
    expect(words).toContain(`${languages.id} v1 languages`);
    expect(words).toContain(`${databases.id} v1 databases`);
    expect(words).toContain(`${guessId} v1 domains (person:dana): engram/write/grant`);
    for (const v of VALUES) expect(plan.text).not.toContain(v);

    const log = ws.workspace.plane.events().length;
    const done = await call("twin_grant_facet", {
      facet: "expertise",
      add: [GRANT],
      confirm: plan.structured.confirm,
    });
    expect(done.isError, done.text).toBe(false);
    expect(done.structured).toMatchObject({
      decision: "allow",
      counts: { granted: 2, refused: 0, skipped: 1 },
      content_withheld: true,
    });
    for (const v of VALUES)
      expect(`${done.text}${JSON.stringify(done.structured)}`).not.toContain(v);
    const events = ws.workspace.plane.events().slice(log);
    expect(events.map((e) => [e.item_id, e.policy_id])).toEqual([
      [databases.id, "engram/grant/change"],
      [languages.id, "engram/grant/change"],
    ]);
    for (const e of events)
      expect(attestations(ws.raw).filter((a) => a.event_id === e.id)).toEqual([
        expect.objectContaining({ surface: "mcp_stdio", method: "delegated", actor: DANA.id }),
      ]);
    expect(itemById(ws.db, guessId)?.grants).toEqual([]);
  });

  it("binds the plan: a fact rewritten between the two calls spends the token and grants nothing", async () => {
    const { ws, languages } = await facets();
    const { call } = await agentClient(ws);
    const plan = await call("twin_grant_facet", { facet: "expertise", add: [GRANT] });
    expect(plan.structured.outcome).toBe("plan");
    // Dana rewrites one fact at her terminal meanwhile: text the plan never showed.
    const w = await ws.workspace.plane.write(
      DANA,
      {
        ...languages,
        content: { facet: "expertise", key: "languages", value: "TypeScript and Rust" },
        version: 2,
        store_ref: null,
      } as MemoryItem,
      NOW,
    );
    expect(w.event.decision).toBe("allow");
    const log = ws.workspace.plane.events().length;
    const done = await call("twin_grant_facet", {
      facet: "expertise",
      add: [GRANT],
      confirm: plan.structured.confirm,
    });
    expect(done.isError).toBe(true);
    expect(done.structured.outcome).toBe("confirm");
    expect(done.text).toContain("nothing was done");
    expect(ws.workspace.plane.events()).toHaveLength(log);
    // A fresh plan shows the new version, and confirming it grants it.
    const fresh = await call("twin_grant_facet", { facet: "expertise", add: [GRANT] });
    expect(String(fresh.structured.plan)).toContain(`${languages.id} v2 languages`);
    const ok = await call("twin_grant_facet", {
      facet: "expertise",
      add: [GRANT],
      confirm: fresh.structured.confirm,
    });
    expect(ok.structured).toMatchObject({ counts: { granted: 2 } });
  });

  it("under --authority model, nothing can be granted: the plan is the plane's refusal of every fact", async () => {
    const { ws } = await facets();
    const { call } = await agentClient(ws, DANA_X, { authority: "model" });
    const r = await call("twin_grant_facet", { facet: "expertise", add: [GRANT] });
    expect(r.isError).toBe(true);
    expect(r.structured).toMatchObject({
      outcome: "deny",
      counts: { will: 0, cannot: 2, by_rule: { "engram/grant/source": 2 } },
    });
    expect(r.text).toContain("next:");
  });

  it("a facet with no fact of the person's is no error and grants nothing", async () => {
    const { ws } = await facets();
    const { call } = await agentClient(ws);
    const log = ws.workspace.plane.events().length;
    const r = await call("twin_grant_facet", { facet: "tone", add: [GRANT] });
    expect(r.isError).toBe(false);
    expect(r.structured).toMatchObject({ counts: { will: 0, cannot: 0 } });
    expect(ws.workspace.plane.events()).toHaveLength(log);
  });

  it("a token from dana's session does not confirm in sam's: tokens are the session's, and nothing is granted", async () => {
    const { ws } = await facets();
    const dana = await agentClient(ws);
    const plan = await dana.call("twin_grant_facet", { facet: "expertise", add: [GRANT] });
    expect(plan.structured.outcome).toBe("plan");
    // Sam holds a fact of his own, so his session plans and asks for a token too.
    const SAM_X = { id: "person:sam", level: "person" as const, memberships: ["person:sam"] };
    const base = userItem(300, "person:sam", "");
    const own = {
      ...base,
      owner: SAM_X.id,
      provenance: { ...base.provenance, actor: SAM_X.id },
      content: { facet: "expertise", key: "languages", value: "Rust" },
    } as MemoryItem;
    const w = await ws.workspace.plane.write({ ...SAM_X, source: "user" }, own, NOW);
    expect(w.event.decision, w.event.reason).toBe("allow");
    const sam = await agentClient(ws, SAM_X);
    const log = ws.workspace.plane.events().length;
    const r = await sam.call("twin_grant_facet", {
      facet: "expertise",
      add: [GRANT],
      confirm: plan.structured.confirm,
    });
    expect(r.isError).toBe(true);
    expect(r.structured.outcome).toBe("confirm");
    expect(ws.workspace.plane.events()).toHaveLength(log);
  });

  it("revoke removes every grant to one holder; include_closed marks closed facts in the plan", async () => {
    const { ws, languages, databases } = await facets();
    const { call } = await agentClient(ws);
    const plan = await call("twin_grant_facet", { facet: "expertise", add: [GRANT] });
    await call("twin_grant_facet", {
      facet: "expertise",
      add: [GRANT],
      confirm: plan.structured.confirm,
    });
    const rp = await call("twin_grant_facet", { facet: "expertise", revoke: "person:sam" });
    expect(rp.structured.outcome).toBe("plan");
    expect(String(rp.structured.plan)).toContain("remove every grant to person:sam");
    const done = await call("twin_grant_facet", {
      facet: "expertise",
      revoke: "person:sam",
      confirm: rp.structured.confirm,
    });
    expect(done.structured).toMatchObject({ counts: { granted: 2 } });
    for (const it of [languages, databases]) expect(itemById(ws.db, it.id)?.grants).toEqual([]);
    // A replaced value: closed, left out by default, marked with include_closed.
    const closed = await ws.workspace.plane.write(
      DANA,
      { ...languages, valid_to: NOW, version: 3, store_ref: null } as MemoryItem,
      NOW,
    );
    expect(closed.event.decision, closed.event.reason).toBe("allow");
    const now = await call("twin_grant_facet", { facet: "expertise", add: [GRANT] });
    expect(String(now.structured.plan)).not.toContain(languages.id);
    const all = await call("twin_grant_facet", {
      facet: "expertise",
      add: [GRANT],
      include_closed: true,
    });
    expect(String(all.structured.plan)).toContain(
      `${languages.id} v3 languages (person:dana) (closed ${NOW})`,
    );
  });
});
