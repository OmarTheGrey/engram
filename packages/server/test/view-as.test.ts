// Card GV24 over the HTTP API: POST /guard/view-as and POST /guard/withheld.
// View as answers inside the viewer's own read, names its event by id alone,
// records one read event in the viewer's name, and is refused (403
// unverified_actor) under --insecure-loopback, where the viewer is
// self-asserted. The withheld-recall counts are the operator's, answered as
// the guard statistics are (in process, under the waiver, and with
// credentials only to a --stats-reader), and refused (400) under
// responses.noninterference.
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  loadPreset,
  migrate,
  openSqlite,
  type Policy,
  readViewedAs,
} from "@engram/core";
import { describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { ViewAsResponse, WithheldResponse } from "../src/contract.ts";
import { workspaceOf } from "../src/workspace.ts";
import { AGENT, credentials, tempDir } from "./auth-helpers.ts";
import { id, itemFor, NOW, PORT } from "./helpers.ts";

const lead: Actor = {
  id: "person:lead",
  level: "person",
  memberships: ["person:lead", "team:a", "team:b"],
  source: "user",
};
const sam: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam", "team:a", "team:c"],
  source: "user",
};
const writer: Actor = {
  id: "person:w",
  level: "person",
  memberships: ["person:w", "team:a", "team:b", "team:c"],
  source: "user",
};

function app(
  options: { auth?: AppAuth; readers?: string[]; noninterference?: boolean; policy?: Policy } = {},
) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const workspace = workspaceOf(
    {
      db,
      adapter: createFakeAdapter(),
      policy: options.policy ?? loadPreset("medium"),
      newId: () => id(++n),
    },
    options.noninterference === true ? { responses: { noninterference: true } } : {},
  );
  const served = createApp(workspace, {
    port: PORT,
    now: () => NOW,
    ...(options.auth === undefined ? {} : { auth: options.auth }),
    ...(options.readers === undefined ? {} : { statsReaders: options.readers }),
  });
  const send = async (path: string, body: unknown, token?: string) => {
    const response = await served.fetch(
      new Request(`http://127.0.0.1:${PORT}/api/v1${path}`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: {
          "content-type": "application/json",
          ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
        },
      }),
    );
    const text = await response.text();
    return { status: response.status, text, body: JSON.parse(text) as Record<string, unknown> };
  };
  const seed = async () => {
    const items = [
      [1, "team:a", "deploy runbook"],
      [2, "team:b", "deploy budget for b"],
      [3, "team:c", "deploy secret of c"],
    ] as const;
    for (const [k, scope, content] of items) {
      const r = await send("/items", {
        actor: writer,
        item: itemFor(k, {
          scope,
          owner: writer.id,
          content,
          provenance: {
            kind: "user",
            ref: "test",
            hash: `sha256:${"0".repeat(64)}`,
            actor: writer.id,
          },
        }),
      });
      expect(r.status, r.text).toBe(200);
    }
  };
  return { workspace, send, seed };
}

describe("card GV24: POST /guard/view-as", () => {
  it("answers the intersection in process, names the viewer's read by id, and records nothing in the viewed actor's name", async () => {
    const { workspace, send, seed } = app();
    await seed();
    const before = workspace.plane.events().length;
    const r = await send("/guard/view-as", { actor: lead, as: sam, question: "deploy" });
    expect(r.status, r.text).toBe(200);
    const body = ViewAsResponse.parse(r.body);
    expect(body.rows.map((row) => row.item.id)).toEqual([itemFor(1).id]);
    expect(body.rows[0]).toMatchObject({ level: "normal", category: "general", rank: 1 });
    expect(r.text).not.toContain("secret");
    expect(r.text).not.toContain(itemFor(3).id);
    expect(r.text).not.toContain('"seq"');
    const added = workspace.plane.events().slice(before);
    expect(added.map((e) => [e.op, e.actor, e.id])).toEqual([["read", lead.id, body.decision_id]]);
    expect(body.viewed).toEqual({ id: sam.id, level: "person", memberships: sam.memberships });
    expect(readViewedAs(added[0] as never)).toEqual({
      actor: sam.id,
      level: "person",
      memberships: sam.memberships,
      purpose: null,
    });
  });

  it("is refused with 403 unverified_actor under --insecure-loopback, before anything is read or recorded", async () => {
    const { workspace, send, seed } = app({ auth: { mode: "insecure-loopback" } });
    await seed();
    const before = workspace.plane.events().length;
    const r = await send("/guard/view-as", { actor: lead, as: sam, question: "deploy" });
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ error: { code: "unverified_actor" } });
    expect(r.text).toContain("only a verified viewer");
    expect(workspace.plane.events()).toHaveLength(before);
  });

  it("a purpose the policy does not list is refused (400)", async () => {
    const { send, seed } = app();
    await seed();
    const r = await send("/guard/view-as", {
      actor: lead,
      as: sam,
      question: "deploy",
      purpose: "payroll",
    });
    expect(r.status).toBe(400);
  });
});

describe("card GV24: POST /guard/withheld", () => {
  it("answers in process and under the waiver, counts only", async () => {
    const { send, seed } = app();
    await seed();
    for (let n = 0; n < 5; n++) await send("/guard", { actor: lead, question: "deploy" });
    const r = await send("/guard/withheld", {});
    expect(r.status, r.text).toBe(200);
    const body = WithheldResponse.parse(r.body);
    expect(body.minimum).toBe(5);
    expect(body.purposes).toEqual([
      { purpose: null, shown: true, guards: 5, released_nothing: 0, cut_by_clearance: [] },
    ]);
    for (const word of ["person:", "team:", "deploy"]) expect(r.text).not.toContain(word);
    // One more guard moves nothing: counts go in steps of five.
    await send("/guard", { actor: lead, question: "deploy" });
    expect((await send("/guard/withheld", {})).text).toBe(r.text);
    // What the counts can still tell is said, and not that they tell nothing.
    const said = body.notes.join(" ");
    expect(said).not.toContain("tells nobody");
    expect(said).toMatch(/one act can still move a count across a step/);
    expect(said).toMatch(/trusted as a reader of the decision export is/);
    // Any minimum but a multiple of the step would let a caller narrow a count.
    expect((await send("/guard/withheld", { minimum: 7 })).status).toBe(400);
    expect((await send("/guard/withheld", { minimum: 10 })).status).toBe(200);
    const waiver = app({ auth: { mode: "insecure-loopback" } });
    expect((await waiver.send("/guard/withheld", {})).status).toBe(200);
    // A minimum below the floor is refused by the route's schema.
    expect((await send("/guard/withheld", { minimum: 2 })).status).toBe(400);
  });

  it("with credentials only a --stats-reader reads it; anyone else gets the statistics' one 403", async () => {
    const dir = await tempDir();
    const { creds, keys } = await credentials(dir);
    const auth: AppAuth = {
      mode: "credentials",
      credentials: creds,
      resource: `http://127.0.0.1:${PORT}`,
    };
    const named = app({ auth, readers: [AGENT.id] });
    expect((await named.send("/guard/withheld", {}, keys.agent)).status).toBe(200);
    const refused = await named.send("/guard/withheld", {}, keys.dana);
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ error: { code: "forbidden_actor" } });
    const stats = await named.send("/guard/stats", {}, keys.dana);
    expect(refused.text).toBe(stats.text);
  });

  it("is refused (400) under responses.noninterference, saying where the operator reads it", async () => {
    const { send } = app({ noninterference: true });
    const r = await send("/guard/withheld", {});
    expect(r.status).toBe(400);
    expect(r.text).toContain("withheld-recall counts");
    expect(r.text).toContain("memory_withheld_counts");
  });
});
