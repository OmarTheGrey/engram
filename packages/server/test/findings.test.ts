// Card E8.7 through the routes: POST /findings lists the open lint findings
// the actor may see (core's listFindings, a projection over the log), and
// POST /findings/resolve resolves one with an action, the item's next version
// written through the write gate (core's resolveFinding). The routes decide
// nothing themselves (AGENTS.md rule 1): every decision is the gate's event.
import { loadPreset, type Policy } from "@engram/core";
import { describe, expect, it } from "vitest";
import * as C from "../src/contract.ts";
import { id, itemFor, NOW, testWorkspace } from "./helpers.ts";

const MEMBERS = ["person:dana", "team:x"];
const dana = {
  id: "person:dana",
  level: "person" as const,
  memberships: MEMBERS,
  source: "user" as const,
};
const sam = {
  id: "person:sam",
  level: "person" as const,
  memberships: ["person:sam", "team:x"],
  source: "user" as const,
};
const eve = { id: "person:eve", level: "person" as const, memberships: ["person:eve"] };

/** The medium preset linting duplicates. */
const linting: Policy = {
  ...loadPreset("medium"),
  lints: { enabled: ["duplicate"], thresholds: {} },
};

/** Two items of one content in team:x and one in dana's person scope, each linted: two duplicates. */
async function withFindings() {
  const t = testWorkspace({ policy: linting });
  const write = async (n: number, scope: string) => {
    const { data } = await t.client.POST("/api/v1/items", {
      body: { actor: dana, item: itemFor(n, { scope, content: "the same fact" }) },
    });
    expect(C.WriteResponse.parse(data).event.decision).toBe("allow");
  };
  await write(1, "team:x");
  await write(2, "team:x");
  await write(3, "person:dana");
  await write(4, "person:dana");
  for (const scope of ["team:x", "person:dana"]) {
    const { data } = await t.client.POST("/api/v1/lint", { body: { actor: dana, scope } });
    expect(C.LintResponse.parse(data).findings).toHaveLength(1);
  }
  const list = async (actor: unknown) => {
    const { data, response } = await t.client.POST("/api/v1/findings", {
      body: { actor } as never,
    });
    expect(response.status).toBe(200);
    return C.FindingsResponse.parse(data);
  };
  return { ...t, list };
}

describe("POST /api/v1/findings (card E8.7)", () => {
  it("lists the open findings the actor may see, each with its item, and appends nothing", async () => {
    const t = await withFindings();
    const logged = t.workspace.plane.events().length;
    const answer = await t.list(dana);
    expect(answer.policy).toBe(`${linting.id} v${linting.version}`);
    expect(answer.findings.map((f) => [f.lint_id, f.item_id, f.scope, f.item?.id])).toEqual([
      ["duplicate", id(502), "team:x", id(502)],
      ["duplicate", id(504), "person:dana", id(504)],
    ]);
    expect(answer.findings[0]).toMatchObject({
      severity: "warn",
      linter: "person:dana",
      policy_id: `${linting.id}/lint/duplicate`,
    });
    expect(answer.findings[0]?.evidence).toContain(`duplicate of ${id(501)}`);
    expect(t.workspace.plane.events()).toHaveLength(logged);
  });

  it("shows another member the team's finding only, and a non-member none", async () => {
    const t = await withFindings();
    expect((await t.list(sam)).findings.map((f) => f.item_id)).toEqual([id(502)]);
    expect((await t.list(eve)).findings).toEqual([]);
  });

  it("refuses a malformed actor with 400", async () => {
    const t = await withFindings();
    const { response } = await t.client.POST("/api/v1/findings", {
      body: { actor: { id: "", level: "person", memberships: [] } },
    });
    expect(response.status).toBe(400);
  });
});

describe("POST /api/v1/findings/resolve (card E8.7)", () => {
  const resolve = (t: Awaited<ReturnType<typeof withFindings>>, body: unknown) =>
    t.client.POST("/api/v1/findings/resolve", { body: body as never });

  it("retire: 200 with the gate's write event, the item's next version retired, the finding gone", async () => {
    const t = await withFindings();
    const [finding] = (await t.list(sam)).findings;
    const { data, response } = await resolve(t, {
      actor: sam,
      finding_id: finding?.id,
      action: { kind: "retire" },
    });
    expect(response.status).toBe(200);
    const body = C.ResolveFindingResponse.parse(data);
    expect(body).toMatchObject({ finding_id: finding?.id, action: "retire" });
    expect(body.event).toMatchObject({
      op: "write",
      decision: "allow",
      item_id: id(502),
      actor: "person:sam",
      ts: NOW,
    });
    expect(body.event.policy_id.length).toBeGreaterThan(0);
    expect(body.event.reason.length).toBeGreaterThan(0);
    // The retired version is not one the read filter returns: withheld from the answer (E8.7-1).
    expect(body.item).toBeNull();
    expect(body.event.item).toBeUndefined();
    expect(t.workspace.plane.events().at(-1)?.item).toMatchObject({
      version: 2,
      status: "retired",
    });
    expect((await t.list(sam)).findings).toEqual([]);
  });

  it("edit scope as a non-owner: 200 with the gate's deny, and the finding stays open", async () => {
    const t = await withFindings();
    const [finding] = (await t.list(sam)).findings;
    const logged = t.workspace.plane.events().length;
    const { data } = await resolve(t, {
      actor: sam,
      finding_id: finding?.id,
      action: { kind: "edit-scope", scope: "person:sam" },
    });
    const body = C.ResolveFindingResponse.parse(data);
    expect(body.event).toMatchObject({ op: "write", decision: "deny" });
    expect(body.item).toBeNull();
    expect(t.workspace.plane.events()).toHaveLength(logged + 1);
    expect((await t.list(sam)).findings.map((f) => f.id)).toEqual([finding?.id]);
  });

  it("add provenance: the ref set through the gate, the finding gone", async () => {
    const t = await withFindings();
    const [, own] = (await t.list(dana)).findings;
    const { data } = await resolve(t, {
      actor: dana,
      finding_id: own?.id,
      action: { kind: "add-provenance", ref: "doc/handbook#freeze" },
    });
    const body = C.ResolveFindingResponse.parse(data);
    expect(body.event).toMatchObject({ op: "write", decision: "allow", item_id: id(504) });
    expect(body.item?.provenance).toMatchObject({ ref: "doc/handbook#freeze", kind: "user" });
    expect((await t.list(dana)).findings.map((f) => f.item_id)).toEqual([id(502)]);
  });

  it("an id that names no open finding the actor may see answers 404 alike, with no event", async () => {
    const t = await withFindings();
    const [team, own] = (await t.list(dana)).findings;
    const logged = t.workspace.plane.events().length;
    const tries: [unknown, string | undefined][] = [
      [sam, own?.id], // dana's person scope: sam does not see it
      [eve, team?.id],
      [dana, id(999)],
      [dana, id(502)], // an item's id
    ];
    const texts: string[] = [];
    for (const [actor, findingId] of tries) {
      const { response, error } = await resolve(t, {
        actor,
        finding_id: findingId,
        action: { kind: "retire" },
      });
      expect(response.status).toBe(404);
      texts.push(JSON.stringify(error).replace(findingId ?? "", "<id>"));
    }
    expect(new Set(texts).size).toBe(1);
    expect(t.workspace.plane.events()).toHaveLength(logged);
  });

  it("a malformed action, id or extra field is 400 with no event", async () => {
    const t = await withFindings();
    const [finding] = (await t.list(dana)).findings;
    const logged = t.workspace.plane.events().length;
    for (const body of [
      { actor: dana, finding_id: finding?.id, action: { kind: "erase" } },
      { actor: dana, finding_id: finding?.id, action: { kind: "edit-scope", scope: "x" } },
      { actor: dana, finding_id: finding?.id, action: { kind: "add-provenance", ref: "" } },
      { actor: dana, finding_id: "nope", action: { kind: "retire" } },
      { actor: dana, finding_id: finding?.id, action: { kind: "retire" }, at: NOW },
      { actor: dana, finding_id: finding?.id, action: { kind: "edit-scope", scope: "team:x" } },
    ]) {
      const { response } = await resolve(t, body);
      expect(response.status, JSON.stringify(body)).toBe(400);
    }
    expect(t.workspace.plane.events()).toHaveLength(logged);
  });
});
