// Card E9.3 through the routes: POST /knowledge/sources and /knowledge/lineage
// answer a source's lineage as the actor may see it (core's listSources and
// sourceLineage), POST /knowledge/conflicts lists the open contradiction
// findings with both sides (core's listConflicts), and POST
// /knowledge/conflicts/resolve supersedes the earlier side through the write
// gate (core's resolveConflict). The routes decide nothing themselves
// (AGENTS.md rule 1). The contradiction finding is appended as Plane.lint
// records one (card L3's reason and policy id), since this workspace has no
// lint model.
import { appendEvent, loadPreset } from "@engram/core";
import { describe, expect, it } from "vitest";
import * as C from "../src/contract.ts";
import { id, itemFor, NOW, testWorkspace } from "./helpers.ts";

const dana = {
  id: "person:dana",
  level: "person" as const,
  memberships: ["person:dana", "team:x"],
  source: "user" as const,
};
const sam = {
  id: "person:sam",
  level: "person" as const,
  memberships: ["person:sam", "team:x"],
  source: "user" as const,
};
const eve = { id: "person:eve", level: "person" as const, memberships: ["person:eve"] };
const DOC = "docs/release-policy.md";
const doc = (n: number) => ({
  kind: "document" as const,
  ref: DOC,
  hash: `sha256:${String(n).repeat(64)}`,
  actor: "person:dana",
});

/** Two team items from one document, sam's own note on it, reads by dana and sam, one conflict. */
async function knowledge() {
  const t = testWorkspace({ policy: loadPreset("medium") });
  const write = async (actor: typeof dana, n: number, over: Parameters<typeof itemFor>[1]) => {
    const { data } = await t.client.POST("/api/v1/items", {
      body: { actor, item: itemFor(n, { provenance: doc(n), ...over }) },
    });
    expect(C.WriteResponse.parse(data).event.decision).toBe("allow");
  };
  await write(dana, 1, { scope: "team:x", content: "The freeze starts on Friday." });
  await write(dana, 2, {
    scope: "team:x",
    content: "The freeze starts on Thursday.",
    valid_from: "2026-10-10T00:00:00.000Z",
  });
  await write(sam, 3, { scope: "person:sam", owner: "person:sam", content: "Sam's note." });
  const read = async (actor: typeof dana) => {
    const { data } = await t.client.POST("/api/v1/read", { body: { actor, text: "freeze" } });
    return C.ReadResponse.parse(data).event;
  };
  const danaRead = await read(dana);
  const samRead = await read(sam);
  // A contradiction finding on the later item, as Plane.lint records one (card L3).
  const finding = appendEvent(t.db, {
    id: id(9001),
    ts: NOW,
    op: "lint",
    item_id: id(502),
    actor: dana.id,
    scope_from: null,
    scope_to: "team:x",
    decision: "allow",
    reason: `contradiction (warn): it contradicts ${id(501)}, an earlier active semantic item in team:x, as scripted/judge judged it; evidence: contradicts ${id(501)}; model scripted/judge, seed 1; reason: scripted`,
    policy_id: "preset.medium/lint/contradiction",
    schema_version: 1,
  });
  return { ...t, danaRead, samRead, finding };
}

describe("POST /api/v1/knowledge/sources and /knowledge/lineage (card E9.3)", () => {
  it("lists the sources and a source's lineage the actor may see, with its own reads only, appending nothing", async () => {
    const { client, workspace, danaRead, samRead } = await knowledge();
    const logged = workspace.plane.events().length;
    const sources = await client.POST("/api/v1/knowledge/sources", { body: { actor: dana } });
    expect(sources.response.status).toBe(200);
    expect(C.SourcesResponse.parse(sources.data).sources).toEqual([
      {
        ref: DOC,
        // The writer acts as source user, which the plane records as the kind.
        kinds: ["user"],
        hashes: [doc(1).hash, doc(2).hash],
        items: 2,
      },
    ]);
    const lineage = await client.POST("/api/v1/knowledge/lineage", {
      body: { actor: dana, ref: DOC },
    });
    const body = C.LineageResponse.parse(lineage.data);
    expect(body.items.map((i) => i.item.id)).toEqual([id(501), id(502)]);
    for (const i of body.items) {
      expect(i.reads.map((r) => r.event_id)).toEqual([danaRead.id]);
      expect(i.versions.map((v) => [v.op, v.version])).toEqual([["write", 1]]);
    }
    expect(JSON.stringify(body)).not.toContain(samRead.id);
    expect(JSON.stringify(body)).not.toContain("Sam's note");
    expect(workspace.plane.events()).toHaveLength(logged);
  });

  it("answers an outsider and an unknown ref alike, with nothing; an empty ref is 400", async () => {
    const { client } = await knowledge();
    for (const [actor, ref] of [
      [eve, DOC],
      [eve, "docs/never.md"],
    ] as const) {
      const { data } = await client.POST("/api/v1/knowledge/lineage", { body: { actor, ref } });
      expect(C.LineageResponse.parse(data)).toEqual({ ref, hashes: [], items: [] });
    }
    const sources = await client.POST("/api/v1/knowledge/sources", { body: { actor: eve } });
    expect(C.SourcesResponse.parse(sources.data).sources).toEqual([]);
    const empty = await client.POST("/api/v1/knowledge/lineage", {
      body: { actor: dana, ref: "" },
    });
    expect(empty.response.status).toBe(400);
  });
});

describe("POST /api/v1/knowledge/conflicts and /conflicts/resolve (card E9.3)", () => {
  it("lists the conflict with both sides, resolves it by superseding the earlier, then lists none", async () => {
    const { client, workspace, finding } = await knowledge();
    const listed = await client.POST("/api/v1/knowledge/conflicts", { body: { actor: dana } });
    const { conflicts, policy } = C.ConflictsResponse.parse(listed.data);
    expect(policy).toBe("preset.medium v1");
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({
      finding: { id: finding.id, lint_id: "contradiction" },
      flagged: { item_id: id(502), item: { content: "The freeze starts on Thursday." } },
      other: { item_id: id(501), item: { content: "The freeze starts on Friday." } },
      supersede: { item_id: id(501), action: "close", valid_to: "2026-10-10T00:00:00.000Z" },
    });
    const logged = workspace.plane.events().length;
    const resolved = await client.POST("/api/v1/knowledge/conflicts/resolve", {
      body: { actor: dana, finding_id: finding.id, resolution: { kind: "supersede" } },
    });
    expect(resolved.response.status).toBe(200);
    const answer = C.ResolveConflictResponse.parse(resolved.data);
    expect(answer.event).toMatchObject({
      op: "write",
      decision: "allow",
      item_id: id(501),
      ts: NOW,
    });
    expect(answer.proposal).toMatchObject({ action: "close" });
    expect(
      workspace.plane
        .events()
        .slice(logged)
        .map((e) => e.id),
    ).toEqual([answer.event.id]);
    const after = await client.POST("/api/v1/knowledge/conflicts", { body: { actor: dana } });
    expect(C.ConflictsResponse.parse(after.data).conflicts).toEqual([]);
  });

  it("an outsider sees no conflict, and its resolve is 404 as an unknown id's is", async () => {
    const { client, finding, workspace } = await knowledge();
    const listed = await client.POST("/api/v1/knowledge/conflicts", { body: { actor: eve } });
    expect(C.ConflictsResponse.parse(listed.data).conflicts).toEqual([]);
    const logged = workspace.plane.events().length;
    const statuses: number[] = [];
    const messages = new Set<string>();
    for (const findingId of [finding.id, id(7777)]) {
      const { response, error } = await client.POST("/api/v1/knowledge/conflicts/resolve", {
        body: { actor: eve, finding_id: findingId, resolution: { kind: "supersede" } },
      });
      statuses.push(response.status);
      messages.add(
        String((error as { error: { message: string } }).error.message).replace(findingId, "<id>"),
      );
    }
    expect(statuses).toEqual([404, 404]);
    expect(messages.size).toBe(1);
    expect(workspace.plane.events()).toHaveLength(logged);
  });

  it("a malformed resolution is 400", async () => {
    const { client, finding } = await knowledge();
    const { response } = await client.POST("/api/v1/knowledge/conflicts/resolve", {
      body: { actor: dana, finding_id: finding.id, resolution: { kind: "merge" } as never },
    });
    expect(response.status).toBe(400);
  });
});
