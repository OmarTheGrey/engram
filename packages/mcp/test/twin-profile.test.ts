// Card TW6 over MCP: the agent profile's twin toolset and the profile fact
// write. twin_profile answers what the twin holds by facet, the content in
// the memory tag and none of it in structured content (ADR 0060, decision
// 6); a colleague's call names nothing it was not granted. memory_write and
// memory_check take facet and key, checked by core's record check before
// anything is sent, and write the record as the model's guess.
import { describe, expect, it } from "vitest";
import { agentTools } from "../src/agent/profile.ts";
import { agentClient, agentWorkspace, SAM } from "./agent-helpers.ts";
import { FIXTURE } from "./helpers.ts";

describe("twin_profile", () => {
  it("is the twin toolset's, listed by default and trimmed by --toolsets", () => {
    expect(agentTools().find((t) => t.name === "twin_profile")?.toolset).toBe("twin");
    expect(agentTools({ toolsets: [] }).map((t) => t.name)).not.toContain("twin_profile");
    expect(agentTools({ toolsets: ["twin"] }).map((t) => t.name)).toContain("twin_profile");
  });

  it("shows the session's own profile by facet in the memory tag; structured content carries no content", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    const wrote = await call("memory_write", {
      scope: "person:dana",
      content: "TypeScript and Postgres",
      facet: "expertise",
      key: "work_skills",
    });
    expect(wrote.isError).toBe(false);
    const factId = String(wrote.structured.item_id);
    const r = await call("twin_profile");
    expect(r.isError).toBe(false);
    // Dana's three person notes and the team note she owns, which a profile includes (card TW6's review).
    expect(r.text).toMatch(
      /^twin profile of person:dana as person:dana: 1 fact \(0 confirmed, 0 adopted, 1 guessed, 0 external\), 4 notes, 0 waiting for you/,
    );
    expect(r.text).toContain("<engram:memory read_id=");
    expect(r.text).toContain("expertise.work_skills (guessed, model): TypeScript and Postgres");
    expect(r.text).toContain(FIXTURE[0]);
    const facets = r.structured.facets as Record<string, { item_id: string; standing: string }[]>;
    expect(facets.expertise).toEqual([
      expect.objectContaining({ item_id: factId, standing: "guessed", kind: "model" }),
    ]);
    const structured = JSON.stringify(r.structured);
    expect(structured).not.toContain("TypeScript");
    expect(structured).not.toContain("work_skills");
    for (const f of FIXTURE) expect(structured).not.toContain(f);
    // One read event, explained under the read id it answered with.
    const explained = await call("memory_explain", { read_id: String(r.structured.read_id) });
    expect(explained.isError).toBe(false);
  });

  it("shows a colleague only what it may read of the person: her team note, none of her person scope", async () => {
    const ws = await agentWorkspace();
    const sam = await agentClient(ws, SAM);
    const dana = await sam.call("twin_profile", { person: "person:dana" });
    expect(dana.isError).toBe(false);
    for (const f of FIXTURE) expect(dana.text).not.toContain(f);
    expect(dana.text).toContain("The team ships on Thursdays.");
    expect(dana.text).toMatch(/: 0 facts .*, 1 note, /);
    expect(dana.text).not.toContain("waiting");
    expect((dana.structured.budget as { omitted: unknown }).omitted).toBe(0);
    expect(dana.structured.not_owned).toBeNull();
    const nobody = await sam.call("twin_profile", { person: "person:nobody" });
    expect(nobody.text).toMatch(/: 0 facts .*, 0 notes, /);
  });

  it("refuses a person that is not a person scope as invalid", async () => {
    const { call } = await agentClient(await agentWorkspace());
    const r = await call("twin_profile", { person: "team:x" });
    expect(r.isError).toBe(true);
    expect(r.structured.outcome).toBe("invalid");
  });
});

describe("memory_write and memory_check with facet and key", () => {
  it("write the record {facet, key, value} as source model", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    const check = await call("memory_check", {
      scope: "person:dana",
      content: "plain and short",
      facet: "tone",
      key: "register",
    });
    expect(check.structured).toMatchObject({ decision: "allow" });
    await call("memory_write", {
      scope: "person:dana",
      content: "plain and short",
      facet: "tone",
      key: "register",
    });
    const written = ws.workspace.plane.events().at(-1)?.item;
    expect(written?.content).toEqual({ facet: "tone", key: "register", value: "plain and short" });
    expect(written?.provenance.kind).toBe("model");
  });

  it("refuse a half-named fact, a bad key or an episodic fact before anything is sent", async () => {
    const ws = await agentWorkspace();
    const { call } = await agentClient(ws);
    const before = ws.workspace.plane.events().length;
    for (const args of [
      { facet: "tone" },
      { key: "register" },
      { facet: "tone", key: "Register" },
      { facet: "tone", key: "register", class: "episodic" },
    ]) {
      const r = await call("memory_write", { scope: "person:dana", content: "x", ...args });
      expect(r.isError, JSON.stringify(args)).toBe(true);
      expect(r.structured.outcome).toBe("invalid");
      expect(r.text).toMatch(/^memory_write: /);
    }
    const unknownFacet = await call("memory_check", {
      scope: "person:dana",
      content: "x",
      facet: "hobbies",
      key: "sport",
    });
    expect(unknownFacet.structured.outcome).toBe("invalid");
    expect(ws.workspace.plane.events()).toHaveLength(before);
  });
});
