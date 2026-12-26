// Card E8.1's acceptance: contract tests hit every route against the fake
// adapter, through the generated client (card E8.3: a client call round-trips
// against the server), each response checked against the route's response
// schema; and every route is in the OpenAPI document. Card TW62 adds the
// person acts' five routes (POST /acts/plan, /notices, /notices/seen,
// /items/import and /keys/record), hit as Dana and as her agent through the
// MCP authority client's header.

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  appendEvent,
  clause,
  clauseIn,
  DELEGATED_PLAN_ID,
  importedWrite,
  ingestRef,
  KEY_MINTED_ID,
  KEY_OWNER_ID,
  KEY_UNKNOWN_ID,
  loadPreset,
  type MemoryEvent,
  NOTICE_SEEN_ID,
  NOTICE_UNKNOWN_ID,
  plans,
  readCounts,
  recordMembershipsNow,
  recordPolicyNow,
} from "@engram/core";
import { describe, expect, it } from "vitest";
import { DELEGATION_HEADER } from "../src/attest.ts";
import * as C from "../src/contract.ts";
import { createKey } from "../src/keys.ts";
import { openApiDocument } from "../src/openapi.ts";
import { API_PREFIX, ROUTES } from "../src/routes.ts";
import { keepLogChain } from "../src/workspace.ts";
import {
  ada,
  bob,
  dana,
  eve,
  id,
  itemFor,
  NOW,
  omar,
  routedPolicy,
  teamItem,
  testWorkspace,
} from "./helpers.ts";

/** Every route id the tests below call; checked against the table at the end. */
const hit = new Set<string>();

describe("the routes, through the generated client, on the fake store", () => {
  it("write: an allowed write is 200 with its allow event and the stored item", async () => {
    const { client } = testWorkspace();
    const { data, response } = await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    hit.add("write");
    expect(response.status).toBe(200);
    const body = C.WriteResponse.parse(data);
    expect(body.event).toMatchObject({ op: "write", decision: "allow", ts: NOW });
    expect(body.item?.store_ref?.adapter).toBe("fake");
  });

  it("write: a denied write is 200 with its deny event, not an HTTP error", async () => {
    const { client } = testWorkspace();
    const { data, response } = await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1, { scope: "person:bob" }) },
    });
    expect(response.status).toBe(200);
    const body = C.WriteResponse.parse(data);
    expect(body.item).toBeNull();
    expect(body.event).toMatchObject({ decision: "deny", policy_id: "engram/write/membership" });
  });

  it("write: an item failing the schema is a deny event from the plane", async () => {
    const { client } = testWorkspace();
    const { data } = await client.POST("/api/v1/items", {
      body: { actor: dana, item: { content: "no id" } },
    });
    expect(C.WriteResponse.parse(data).event.policy_id).toBe("engram/write/schema");
  });

  it("check: the decision a write would get, with no event", async () => {
    const { client, workspace } = testWorkspace();
    const { data } = await client.POST("/api/v1/items/check", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    hit.add("checkWrite");
    expect(C.CheckResponse.parse(data).decision).toBe("allow");
    expect(workspace.plane.events()).toEqual([]);
  });

  it("read: returns the item with its explanation and the read event", async () => {
    const { client } = testWorkspace();
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    const { data } = await client.POST("/api/v1/read", { body: { actor: dana, text: "fact" } });
    hit.add("read");
    const body = C.ReadResponse.parse(data);
    expect(body.items.map((i) => i.content)).toEqual(["fact 1"]);
    expect(body.explanations[0]?.rank).toBe(1);
    expect(body.event.op).toBe("read");
    expect(body.sync).toBeNull();
  });

  it("read: a workspace with a store sweeps and adopts as its owner first, and tells only the owner", async () => {
    const { client } = testWorkspace({ store: true });
    const { data } = await client.POST("/api/v1/read", { body: { actor: dana } });
    const body = C.ReadResponse.parse(data);
    expect(body.sync?.store.scope).toBe("person:dana");
    expect(body.sync?.retention.decision).toBe("allow");
    expect(body.sync?.adoption.listed).toBe(0);
    // Review finding R3-3: another reader learns nothing of the owner's adoption.
    const other = await client.POST("/api/v1/read", { body: { actor: eve } });
    expect(C.ReadResponse.parse(other.data).sync).toBeNull();
  });

  it("guard: the first k of the read's items, the decision id, and no event (card GV1)", async () => {
    const { client } = testWorkspace({ store: true });
    for (const n of [1, 2, 3])
      await client.POST("/api/v1/items", {
        body: { actor: { ...dana, source: "user" }, item: itemFor(n) },
      });
    const read = C.ReadResponse.parse(
      (await client.POST("/api/v1/read", { body: { actor: dana, text: "fact" } })).data,
    );
    const { data, response } = await client.POST("/api/v1/guard", {
      body: { actor: dana, question: "fact", k: 2 },
    });
    hit.add("guard");
    expect(response.status).toBe(200);
    const body = C.GuardResponse.parse(data);
    expect(body.items).toEqual(read.items.slice(0, 2));
    expect(body.explanations).toEqual(read.explanations.slice(0, 2));
    expect(body).toMatchObject({ filtered: read.filtered, complete: true, adoption: null });
    expect(body).not.toHaveProperty("event");
    expect(body).not.toHaveProperty("sync");
  });

  it("guardStats: the operator's histograms, in process, counting the guard above (card GV23)", async () => {
    const { client } = testWorkspace();
    await client.POST("/api/v1/guard", { body: { actor: dana, question: "fact" } });
    const { data, response } = await client.POST("/api/v1/guard/stats", { body: {} });
    hit.add("guardStats");
    expect(response.status).toBe(200);
    const body = C.GuardStatsResponse.parse(data);
    expect(body.guards).toBe(1);
    expect(body.surfaces).toEqual({ in_process: 1 });
    expect(body).not.toHaveProperty("slo");
    // Card GV52's row 10, for card GV24's latency panel: the snapshot's counts.
    expect(body.snapshot).not.toBeNull();
    expect(body.snapshot?.hits).toBeGreaterThanOrEqual(0);
  });

  it("guardViewAs: the viewer's own read, the named actor's guard over it, no event and no count (card GV24)", async () => {
    const { client } = testWorkspace();
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    const { data, response } = await client.POST("/api/v1/guard/view-as", {
      body: { actor: dana, as: { ...dana, id: "person:sam" }, question: "fact" },
    });
    hit.add("guardViewAs");
    expect(response.status).toBe(200);
    const body = C.ViewAsResponse.parse(data);
    expect(body.viewed).toMatchObject({ id: "person:sam" });
    expect(body).not.toHaveProperty("event");
    expect(body).not.toHaveProperty("filtered");
  });

  it("guardWithheld: the withheld-recall counts, in process, counts only (card GV24)", async () => {
    const { client } = testWorkspace();
    const { data, response } = await client.POST("/api/v1/guard/withheld", { body: {} });
    hit.add("guardWithheld");
    expect(response.status).toBe(200);
    const body = C.WithheldResponse.parse(data);
    expect(body.minimum).toBe(5);
    expect(body.purposes.map((p) => p.purpose)).toEqual([null]);
  });

  it("events: an event in a scope the read matrix keeps from the viewer is not shown (R3-4, RV-CORE-4)", async () => {
    const { client } = testWorkspace();
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    // A team-level member of person:dana: the medium preset's team row reads no person scope.
    const team = { id: "team:ops", level: "team" as const, memberships: ["person:dana"] };
    const { data } = await client.POST("/api/v1/events", { body: { actor: team } });
    // Card RV7 (RV-CORE-4): the event itself is withheld now, not only its item.
    expect(C.EventsResponse.parse(data).events).toEqual([]);
    const own = await client.POST("/api/v1/events", { body: { actor: dana } });
    expect(C.EventsResponse.parse(own.data).events[0]?.item?.content).toBe("fact 1");
  });

  it("explain: the reader gets the explanations its read recorded and its counts", async () => {
    const { client } = testWorkspace();
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    const read = C.ReadResponse.parse(
      (await client.POST("/api/v1/read", { body: { actor: dana } })).data,
    );
    const { data, response } = await client.POST("/api/v1/explain/{readId}", {
      params: { path: { readId: read.event.id } },
      body: { actor: dana },
    });
    hit.add("explain");
    expect(response.status).toBe(200);
    expect(C.ExplainResponse.parse(data)).toEqual({
      read_id: read.event.id,
      explanations: read.explanations,
      counts: readCounts(read.event),
    });
    expect(C.ExplainResponse.parse(data).counts?.filtered).toBe(read.filtered);
  });

  it("readById: the item the actor may read, with its explanation and one read event (card E8.14)", async () => {
    const { client } = testWorkspace();
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    const { data, response } = await client.POST("/api/v1/read/{itemId}", {
      params: { path: { itemId: id(501) } },
      body: { actor: dana },
    });
    hit.add("readById");
    expect(response.status).toBe(200);
    const body = C.ReadResponse.parse(data);
    expect(body.items.map((i) => i.id)).toEqual([id(501)]);
    expect(body.explanations[0]?.item_id).toBe(id(501));
    expect(body.event).toMatchObject({ op: "read", ts: NOW, item_ids: [id(501)] });
    expect(body.event.reason).toContain(`read by id ${id(501)}`);
    expect(body.policy).toBe("preset.medium v1");
  });

  it("readById: another person's item answers as an id the log never held, and a bad id is 400", async () => {
    const { client } = testWorkspace();
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    const ask = (itemId: string) =>
      client.POST("/api/v1/read/{itemId}", { params: { path: { itemId } }, body: { actor: eve } });
    const hidden = C.ReadResponse.parse((await ask(id(501))).data);
    const unknown = C.ReadResponse.parse((await ask(id(599))).data);
    expect([hidden.items, hidden.explanations, hidden.filtered]).toEqual([[], [], 0]);
    expect([unknown.items, unknown.explanations, unknown.filtered]).toEqual([[], [], 0]);
    // The whole response, the reason included, once ids are neutral (E8.14-5).
    const neutral = (r: typeof hidden, asked: string) => {
      const { id: _id, seq: _seq, ...event } = r.event;
      return JSON.parse(JSON.stringify({ ...r, event }).replaceAll(asked, "<id>"));
    };
    expect(neutral(hidden, id(501))).toEqual(neutral(unknown, id(599)));
    const bad = await ask("not-an-id");
    expect(bad.response.status).toBe(400);
  });

  it("listScopes: the member scopes the actor may read, and one read event (card E8.14)", async () => {
    const { client, workspace } = testWorkspace();
    const { data, response } = await client.POST("/api/v1/scopes", { body: { actor: dana } });
    hit.add("listScopes");
    expect(response.status).toBe(200);
    const body = C.ScopesResponse.parse(data);
    expect(body.scopes).toEqual([{ scope: "person:dana", via: "membership" }]);
    expect(body.event).toMatchObject({ op: "read", actor: dana.id, ts: NOW, item_ids: [] });
    expect(workspace.plane.events()).toEqual([body.event]);
  });

  it("listScopes: with a store, the owner's sweep and adoption run first, as for a read (E8.14-11)", async () => {
    const { client } = testWorkspace({ store: true });
    const { data } = await client.POST("/api/v1/scopes", { body: { actor: dana } });
    const body = C.ScopesResponse.parse(data);
    expect(body.sync?.store.scope).toBe("person:dana");
    expect(body.sync?.retention.decision).toBe("allow");
    const other = await client.POST("/api/v1/scopes", { body: { actor: eve } });
    expect(C.ScopesResponse.parse(other.data).sync).toBeNull();
  });

  it("explain: a read event whose reason predates the ttl category has null counts", async () => {
    const { client, db } = testWorkspace();
    // The reason the read path wrote before card E2.4 added "past their ttl".
    const old = appendEvent(db, {
      id: id(777),
      ts: NOW,
      op: "read",
      item_id: null,
      actor: dana.id,
      scope_from: null,
      scope_to: null,
      decision: "allow",
      reason:
        "returned 0 of 1 candidates; 1 filtered (1 outside the validity window, 0 not active, " +
        "0 by a grant's class or expiry); 2 projected items outside the reader's reach were not candidates",
      policy_id: "preset.medium/read/person",
      schema_version: 1,
    });
    const { data, response } = await client.POST("/api/v1/explain/{readId}", {
      params: { path: { readId: old.id } },
      body: { actor: dana },
    });
    expect(response.status).toBe(200);
    expect(C.ExplainResponse.parse(data)).toEqual({
      read_id: old.id,
      explanations: [],
      counts: null,
    });
  });

  it("promote: a promotion the gate refuses is 200 with its deny event", async () => {
    const { client } = testWorkspace();
    const { data, response } = await client.POST("/api/v1/promote", {
      body: { actor: { ...dana, source: "user" }, item_id: id(999), to: "team:x" },
    });
    hit.add("promote");
    expect(response.status).toBe(200);
    const body = C.GateResponse.parse(data);
    expect(body.decision).toBe("deny");
    expect(body.event.op).toBe("promote");
  });

  it("changeGrants: the owner's grant change is 200 with its update event and the new version", async () => {
    const { client } = testWorkspace();
    const owner = { ...dana, source: "user" as const };
    await client.POST("/api/v1/items", { body: { actor: owner, item: itemFor(1) } });
    const grant = {
      to: "person:eve",
      class: "semantic" as const,
      mode: "read" as const,
      expires: "2026-12-01T00:00:00Z",
    };
    const { data, response } = await client.POST("/api/v1/grants", {
      body: { actor: owner, item_id: id(501), add: [grant] },
    });
    hit.add("changeGrants");
    expect(response.status).toBe(200);
    const body = C.GrantResponse.parse(data);
    expect(body.decision).toBe("allow");
    expect(body.event).toMatchObject({
      op: "update",
      decision: "allow",
      policy_id: "engram/grant/change",
      ts: NOW,
    });
    expect(body.item).toMatchObject({ version: 2, grants: [grant] });
    const read = await client.POST("/api/v1/read", { body: { actor: eve } });
    expect(C.ReadResponse.parse(read.data).items.map((i) => i.id)).toEqual([id(501)]);
  });

  it("consent, declareConsent, withdrawConsent: a person declares, lists and withdraws an opt-out (card TW40)", async () => {
    const { client } = testWorkspace();
    const owner = { ...dana, source: "user" as const };
    const declared = await client.POST("/api/v1/consent/declare", {
      body: { actor: owner, opt_out: { scope: "person:dana", topic: "salary" } },
    });
    hit.add("declareConsent");
    expect(declared.response.status).toBe(200);
    const change = C.ConsentChangeResponse.parse(declared.data);
    expect(change.event).toMatchObject({
      op: "gate",
      decision: "allow",
      policy_id: "engram/consent/declare",
      ts: NOW,
    });
    const listed = await client.POST("/api/v1/consent", { body: { actor: owner } });
    hit.add("consent");
    const list = C.ConsentListResponse.parse(listed.data);
    expect(list).toMatchObject({ answered: true, scope: "person:dana" });
    expect(list.declared.map((o) => o.id)).toEqual([change.opt_out?.id]);
    const withdrawn = await client.POST("/api/v1/consent/withdraw", {
      body: { actor: owner, id: change.opt_out?.id as string },
    });
    hit.add("withdrawConsent");
    const seen = await client.POST("/api/v1/consent/seen", {
      body: { actor: owner, id: change.opt_out?.id as string },
    });
    hit.add("seeConsent");
    expect(C.ConsentChangeResponse.parse(seen.data).event.policy_id).toBe("engram/consent/unknown");
    expect(C.ConsentChangeResponse.parse(withdrawn.data).decision).toBe("allow");
    const malformed = await client.POST("/api/v1/consent/withdraw", {
      body: { actor: owner, id: "not-an-id" },
    });
    expect(malformed.response.status).toBe(400);
  });

  it("withhold, releaseWithhold, pause, resume, withholds: a person keeps an item back, pauses, and lifts both (card TW11)", async () => {
    const { client } = testWorkspace();
    const owner = { ...dana, source: "user" as const };
    const item = itemFor(111);
    const itemId = item.id as string;
    const written = await client.POST("/api/v1/items", { body: { actor: owner, item } });
    expect(written.response.status).toBe(200);
    const held = await client.POST("/api/v1/withhold", {
      body: { actor: owner, item_id: itemId, level: "private", for_seconds: 3600 },
    });
    hit.add("withhold");
    expect(held.response.status).toBe(200);
    const change = C.WithholdChangeResponse.parse(held.data);
    expect(change.event).toMatchObject({
      op: "gate",
      decision: "allow",
      policy_id: "engram/withhold/set",
      item_id: null,
      scope_to: null,
      ts: NOW,
    });
    expect(change.withhold).toMatchObject({ target: "item", item_id: itemId, agent: false });
    const paused = await client.POST("/api/v1/pause", { body: { actor: owner } });
    hit.add("pause");
    expect(C.WithholdChangeResponse.parse(paused.data).event.policy_id).toBe(
      "engram/withhold/pause",
    );
    const listed = await client.POST("/api/v1/withholds", { body: { actor: owner } });
    hit.add("withholds");
    const list = C.WithholdListResponse.parse(listed.data);
    expect(list).toMatchObject({ answered: true, paused: true, person: "person:dana" });
    expect(list.withholds.map((w) => w.target)).toEqual(["item", "pause"]);
    const resumed = await client.POST("/api/v1/resume", { body: { actor: owner } });
    hit.add("resume");
    expect(C.WithholdChangeResponse.parse(resumed.data).decision).toBe("allow");
    const released = await client.POST("/api/v1/withhold/release", {
      body: { actor: owner, id: change.withhold?.id as string },
    });
    hit.add("releaseWithhold");
    expect(C.WithholdChangeResponse.parse(released.data).event.policy_id).toBe(
      "engram/withhold/release",
    );
    // A request the plane refuses before the log: both an item and a facet, a public level.
    for (const body of [
      { actor: owner, item_id: itemId, facet: "expertise" as const },
      { actor: owner, item_id: itemId, level: "public" as const },
    ]) {
      const bad = await client.POST("/api/v1/withhold", { body });
      expect(bad.response.status).toBe(400);
    }
  });

  it("changeGrants: a change the gate refuses is 200 with its deny event", async () => {
    const { client } = testWorkspace();
    const owner = { ...dana, source: "user" as const };
    await client.POST("/api/v1/items", { body: { actor: owner, item: itemFor(1) } });
    const { data, response } = await client.POST("/api/v1/grants", {
      body: { actor: owner, item_id: id(501), add: [{ to: "*", mode: "read" }] },
    });
    expect(response.status).toBe(200);
    const body = C.GrantResponse.parse(data);
    expect(body).toMatchObject({ decision: "deny", item: null });
    expect(body.event).toMatchObject({ op: "update", policy_id: "engram/write/grant" });
  });

  it("changeGrants: a change with nothing to add or remove is 400, with no event", async () => {
    const { client, workspace } = testWorkspace();
    const { response, error } = await client.POST("/api/v1/grants", {
      body: { actor: { ...dana, source: "user" }, item_id: id(501) },
    });
    expect(response.status).toBe(400);
    expect(error).toMatchObject({ error: { code: "invalid_call" } });
    expect(workspace.plane.events()).toEqual([]);
  });

  /** Card L6: fact 1 and its replacement 2 from a later date, naming 1 in its lineage. */
  async function replaced() {
    const env = testWorkspace();
    const owner = { ...dana, source: "user" as const };
    await env.client.POST("/api/v1/items", { body: { actor: owner, item: itemFor(1) } });
    await env.client.POST("/api/v1/items", {
      body: {
        actor: owner,
        item: itemFor(2, { valid_from: "2026-10-15T00:00:00.000Z", lineage: [id(501)] }),
      },
    });
    return { ...env, owner };
  }

  it("supersede: without accept, the plan only: the head and a proposed close, no event", async () => {
    const { client, owner, workspace } = await replaced();
    const before = workspace.plane.events().length;
    const { data, response } = await client.POST("/api/v1/supersede", {
      body: { actor: owner, item_id: id(502) },
    });
    hit.add("supersede");
    expect(response.status).toBe(200);
    const body = C.SupersedeResponse.parse(data);
    expect(body.head).toEqual({ ok: true, head_id: id(502), chain: [id(502)] });
    expect(body.proposals).toEqual([
      expect.objectContaining({
        item_id: id(501),
        action: "close",
        valid_to: "2026-10-15T00:00:00.000Z",
      }),
    ]);
    expect(body.submitted).toEqual([]);
    expect(body.applied).toEqual([]);
    expect(workspace.plane.events()).toHaveLength(before);
  });

  it("supersede: an accepted close is one governed write of a new version, logged", async () => {
    const { client, owner } = await replaced();
    const { data } = await client.POST("/api/v1/supersede", {
      body: { actor: owner, item_id: id(502), accept: [id(501)] },
    });
    const body = C.SupersedeResponse.parse(data);
    expect(body.submitted).toEqual([
      expect.objectContaining({ id: id(501), version: 2, valid_to: "2026-10-15T00:00:00.000Z" }),
    ]);
    const [applied] = body.applied;
    expect(applied?.event).toMatchObject({
      op: "write",
      decision: "allow",
      item_id: id(501),
      ts: NOW,
    });
    expect(applied?.item).toMatchObject({
      id: id(501),
      version: 2,
      status: "active",
      valid_to: "2026-10-15T00:00:00.000Z",
    });
    const again = await client.POST("/api/v1/supersede", {
      body: { actor: owner, item_id: id(502) },
    });
    expect(C.SupersedeResponse.parse(again.data).proposals).toEqual([]);
  });

  it("supersede: an id with no proposed close is 400 and nothing is written", async () => {
    const { client, owner, workspace } = await replaced();
    const before = workspace.plane.events().length;
    const { response, error } = await client.POST("/api/v1/supersede", {
      body: { actor: owner, item_id: id(502), accept: [id(501), id(502)] },
    });
    expect(response.status).toBe(400);
    expect(error).toMatchObject({ error: { code: "invalid_call" } });
    expect(workspace.plane.events()).toHaveLength(before);
  });

  it("supersede: an item the actor cannot read is unknown_id, with nothing proposed", async () => {
    const { client } = await replaced();
    const { data } = await client.POST("/api/v1/supersede", {
      body: { actor: { ...eve, source: "user" }, item_id: id(502) },
    });
    expect(C.SupersedeResponse.parse(data)).toEqual({
      item_id: id(502),
      head: { ok: false, error: "unknown_id", chain: [] },
      proposals: [],
      submitted: [],
      applied: [],
      stopped: null,
    });
  });

  it("whoCanReadItem: the owner is answered with every reader; an outsider gets the unknown id's refusal; no event", async () => {
    const { client, workspace } = testWorkspace();
    const owner = { ...dana, source: "user" as const };
    await client.POST("/api/v1/items", { body: { actor: owner, item: itemFor(1) } });
    const logged = workspace.plane.events().length;
    const { data, response } = await client.POST("/api/v1/who-can-read/item", {
      body: { actor: dana, item_id: id(501) },
    });
    hit.add("whoCanReadItem");
    expect(response.status).toBe(200);
    const body = C.WhoCanReadAnswer.parse(data);
    expect(body).toMatchObject({ answered: true, target: id(501), at: NOW, grants_shown: "all" });
    expect(body.readers[0]).toMatchObject({ kind: "members", scope: "person:dana" });
    const hidden = C.WhoCanReadAnswer.parse(
      (await client.POST("/api/v1/who-can-read/item", { body: { actor: eve, item_id: id(501) } }))
        .data,
    );
    const unknown = C.WhoCanReadAnswer.parse(
      (await client.POST("/api/v1/who-can-read/item", { body: { actor: eve, item_id: id(999) } }))
        .data,
    );
    expect(hidden.answered).toBe(false);
    expect(hidden).toEqual({
      ...unknown,
      target: id(501),
      reason: unknown.reason.replace(id(999), id(501)),
    });
    const bad = await client.POST("/api/v1/who-can-read/item", {
      body: { actor: dana, item_id: "nope" },
    });
    expect(bad.response.status).toBe(400);
    expect(workspace.plane.events().length).toBe(logged);
  });

  it("explainAbsent: the owner is told the stage; an outsider gets the unknown id's refusal; no event", async () => {
    const { client, workspace } = testWorkspace();
    const owner = { ...dana, source: "user" as const };
    await client.POST("/api/v1/items", { body: { actor: owner, item: itemFor(1) } });
    const logged = workspace.plane.events().length;
    const ask = async (actor: typeof dana, item_id: string, text?: string) =>
      C.AbsenceExplanation.parse(
        (
          await client.POST("/api/v1/explain-absent", {
            body: { actor, item_id, ...(text === undefined ? {} : { text }) },
          })
        ).data,
      );
    hit.add("explainAbsent");
    expect(await ask(dana, id(501), "nothing like it")).toMatchObject({
      answered: true,
      absent: true,
      stage: "match",
      policy_id: "engram/read/match",
      at: NOW,
    });
    expect(await ask(dana, id(501), "fact")).toMatchObject({
      answered: true,
      absent: false,
      stage: null,
    });
    const hidden = await ask(eve, id(501), "fact");
    const unknown = await ask(eve, id(999), "fact");
    expect(hidden.answered).toBe(false);
    expect(hidden).toEqual({
      ...unknown,
      item_id: id(501),
      reason: unknown.reason.replace(id(999), id(501)),
    });
    const bad = await client.POST("/api/v1/explain-absent", {
      body: { actor: dana, item_id: "nope" },
    });
    expect(bad.response.status).toBe(400);
    expect(workspace.plane.events().length).toBe(logged);
  });

  it("scopeDiff: a member of the scope is answered with its counts; a non-member is refused (card E8.10)", async () => {
    const { client } = testWorkspace();
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    const { data, response } = await client.POST("/api/v1/diff", {
      body: { actor: dana, scope: "person:dana", from: { seq: -1 } },
    });
    hit.add("scopeDiff");
    expect(response.status).toBe(200);
    const body = C.ScopeDiff.parse(data);
    expect(body.counts).toEqual({ added: 1, removed: 0, changed: 0, unchanged: 0 });
    const refused = await client.POST("/api/v1/diff", {
      body: { actor: eve, scope: "person:dana" },
    });
    expect(C.ScopeDiff.parse(refused.data).answered).toBe(false);
  });

  it("whoCanRead: a member of the scope is answered by the read matrix; a non-member is refused", async () => {
    const { client } = testWorkspace();
    const { data, response } = await client.POST("/api/v1/who-can-read/scope", {
      body: { actor: dana, scope: "person:dana" },
    });
    hit.add("whoCanRead");
    expect(response.status).toBe(200);
    const body = C.WhoCanReadAnswer.parse(data);
    expect(body.answered).toBe(true);
    expect(body.readers.every((r) => r.kind === "members")).toBe(true);
    const refused = await client.POST("/api/v1/who-can-read/scope", {
      body: { actor: eve, scope: "person:dana" },
    });
    expect(C.WhoCanReadAnswer.parse(refused.data).answered).toBe(false);
  });

  it("twinProfile: the owner's facts by facet; an outsider's answer names none of them (card TW6)", async () => {
    const { client } = testWorkspace();
    const fact = itemFor(40, { content: { facet: "expertise", key: "domains", value: "billing" } });
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: fact },
    });
    const { data, response } = await client.POST("/api/v1/twin/profile", {
      body: { actor: dana, person: "person:dana" },
    });
    hit.add("twinProfile");
    expect(response.status).toBe(200);
    const body = C.TwinProfileResponse.parse(data);
    expect(body.profile.facets.expertise.confirmed.map((e) => e.item_id)).toEqual([fact.id]);
    const outsider = await client.POST("/api/v1/twin/profile", {
      body: { actor: eve, person: "person:dana" },
    });
    const shown = C.TwinProfileResponse.parse(outsider.data);
    expect(JSON.stringify(shown)).not.toContain(String(fact.id));
    expect(shown.profile.budget.left_out).toBeNull();
    expect(shown.profile.budget.omitted).toBe(0);
  });

  it("twinAsk: a grantee's evidence names the granted item and the grant; an outsider's is the refusal (card TW13)", async () => {
    const { client } = testWorkspace();
    const shared = itemFor(41, {
      content: "the deploy runbook lives in the wiki",
      grants: [{ to: eve.id, class: "semantic", mode: "read", expires: "2027-03-01T00:00:00Z" }],
    });
    const kept = itemFor(42, { content: "the deploy password rotates monthly" });
    for (const item of [shared, kept])
      await client.POST("/api/v1/items", { body: { actor: { ...dana, source: "user" }, item } });
    const { data, response } = await client.POST("/api/v1/twin/ask", {
      body: { actor: eve, person: "person:dana", question: "Where is the deploy runbook?" },
    });
    hit.add("twinAsk");
    expect(response.status).toBe(200);
    const body = C.TwinAskResponse.parse(data);
    expect(body.evidence.outcome).toBe("evidence");
    expect(body.evidence.items.map((e) => e.item_id)).toEqual([shared.id]);
    expect(body.evidence.items[0]?.grant?.to).toBe(eve.id);
    expect(JSON.stringify(body)).not.toContain(String(kept.id));
    const outsider = await client.POST("/api/v1/twin/ask", {
      body: {
        actor: { ...eve, id: "person:zed", memberships: ["person:zed"] },
        person: "person:dana",
        question: "deploy",
      },
    });
    const refused = C.TwinAskResponse.parse(outsider.data);
    expect(refused.evidence.outcome).toBe("refused");
    expect(refused.evidence.refusal).toContain("does not say whether");
    // Card TW15's label and stamp on the evidence path, wired in by card TW17.
    expect(body.answer.label).toBe(
      "An AI twin of dana gathered this from what dana shared with you. dana has not reviewed it.",
    );
    expect(body.answer.text.startsWith(body.answer.label as string)).toBe(true);
    expect(body.answer.stamp).toMatchObject({
      path: "evidence",
      generated: false,
      model: null,
      read_id: body.evidence.read_id,
      cited_item_ids: [shared.id],
    });
    expect(refused.answer.path).toBe("refusal");
    expect(refused.answer.label).toBe(
      "An AI system sent this reply about dana. dana has not reviewed it.",
    );
  });

  it("twinAnswerEvidence and twinAnswer: the person's responder composes from an ask's evidence; cited prose is labelled, stamped and recorded, the rest refused (card TW17)", async () => {
    const { client } = testWorkspace();
    const shared = itemFor(45, {
      content: "the deploy freeze starts on 20 December",
      grants: [{ to: eve.id, class: "semantic", mode: "read", expires: "2027-03-01T00:00:00Z" }],
    });
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: shared },
    });
    const asked = C.TwinAskResponse.parse(
      (
        await client.POST("/api/v1/twin/ask", {
          body: { actor: eve, person: "person:dana", question: "When is the deploy freeze?" },
        })
      ).data,
    );
    const readId = asked.evidence.read_id;
    const agent = { ...dana, source: "model" as const };
    const evidence = await client.POST("/api/v1/twin/answer/evidence", {
      body: { actor: agent, read_id: readId, question: "When is the deploy freeze?" },
    });
    hit.add("twinAnswerEvidence");
    expect(evidence.response.status).toBe(200);
    const shown = C.TwinAnswerEvidenceResponse.parse(evidence.data);
    expect(shown.answered).toBe(true);
    expect(shown.evidence?.items.map((i) => i.item_id)).toEqual([shared.id]);
    expect(shown.prompt?.system).toContain("Cite every claim");
    expect(shown.prompt?.user).toContain("When is the deploy freeze?");
    // The asker is shown nothing of it.
    const theirs = C.TwinAnswerEvidenceResponse.parse(
      (await client.POST("/api/v1/twin/answer/evidence", { body: { actor: eve, read_id: readId } }))
        .data,
    );
    expect(theirs).toMatchObject({ answered: false, evidence: null, prompt: null });

    const { data, response } = await client.POST("/api/v1/twin/answer", {
      body: {
        actor: agent,
        read_id: readId,
        reply: { answer: `Dana's twin: the freeze starts on 20 December [${shared.id}].` },
        model: "scripted/scripted-1",
      },
    });
    hit.add("twinAnswer");
    expect(response.status).toBe(200);
    const answered = C.TwinAnswerResponse.parse(data);
    expect(answered.outcome).toBe("answered");
    expect(answered.released).toBe(true);
    expect(answered.answer?.label).toBe(
      "An AI twin of dana wrote this from what dana shared with you. dana has not reviewed it.",
    );
    expect(answered.answer?.stamp.cited_item_ids).toEqual([shared.id]);
    expect(answered.decision).toBe("allow");
    const uncited = C.TwinAnswerResponse.parse(
      (
        await client.POST("/api/v1/twin/answer", {
          // One answer per ask (card TW17's review): this one supersedes the first.
          body: {
            actor: agent,
            read_id: readId,
            reply: { answer: "No idea." },
            model: "m/x",
            supersedes: answered.item_id as string,
          },
        })
      ).data,
    );
    expect(uncited.outcome).toBe("refused");
    expect(uncited.answer?.path).toBe("refusal");
    // The owner's record lists both answers after the ask.
    const record = C.DisclosureRecord.parse(
      (await client.POST("/api/v1/twin/disclosures", { body: { actor: dana } })).data,
    );
    expect(record.entries.map((e) => [e.kind, e.outcome])).toEqual([
      ["ask", "evidence"],
      ["answer", "evidence"],
      ["answer", "refused"],
    ]);
  });

  it("twinDisclosures: the owner is shown a grantee's read, the item and the grant; the grantee's own record holds none of hers (card TW14)", async () => {
    const { client } = testWorkspace();
    const shared = itemFor(43, {
      content: "the release train leaves on Thursdays",
      grants: [{ to: eve.id, class: "semantic", mode: "read", expires: "2027-03-01T00:00:00Z" }],
    });
    const kept = itemFor(44, { content: "the release password rotates monthly" });
    for (const item of [shared, kept])
      await client.POST("/api/v1/items", { body: { actor: { ...dana, source: "user" }, item } });
    await client.POST("/api/v1/read", { body: { actor: eve, text: "release" } });
    const { data, response } = await client.POST("/api/v1/twin/disclosures", {
      body: { actor: dana },
    });
    hit.add("twinDisclosures");
    expect(response.status).toBe(200);
    const record = C.DisclosureRecord.parse(data);
    expect(record.answered).toBe(true);
    expect(record.entries.map((e) => [e.kind, e.reader])).toEqual([["read", eve.id]]);
    expect(record.entries[0]?.items.map((i) => [i.item_id, i.grant?.to])).toEqual([
      [shared.id, eve.id],
    ]);
    expect(JSON.stringify(record)).not.toContain(String(kept.id));
    const eves = await client.POST("/api/v1/twin/disclosures", { body: { actor: eve } });
    expect(C.DisclosureRecord.parse(eves.data).entries).toEqual([]);
  });

  it("twinInterview and twinInterviewAnswer: the person's typed answer is a user-sourced fact, and the interview counts it (card TW9)", async () => {
    const { client } = testWorkspace();
    const user = { ...dana, source: "user" as const };
    const before = await client.POST("/api/v1/twin/interview", { body: { actor: user } });
    hit.add("twinInterview");
    expect(before.response.status).toBe(200);
    const state = C.TwinInterviewResponse.parse(before.data).state;
    expect(state.answered).toBe(0);
    expect(state.questions[0]?.id).toBe("role");
    const answered = await client.POST("/api/v1/twin/interview/answer", {
      body: { actor: user, question: "skills", answer: ["TypeScript", " Postgres "] },
    });
    hit.add("twinInterviewAnswer");
    expect(answered.response.status).toBe(200);
    const a = C.TwinInterviewAnswerResponse.parse(answered.data);
    expect(a.event).toMatchObject({ op: "write", decision: "allow", ts: NOW });
    expect(a.item?.provenance.kind).toBe("user");
    expect(a.fact).toEqual({
      facet: "expertise",
      key: "work_skills",
      value: ["TypeScript", "Postgres"],
    });
    expect(a.state.answered).toBe(1);
    // An unknown question and an actor that is no person are refused as invalid calls.
    for (const body of [
      { actor: user, question: "hobbies", answer: "climbing" },
      { actor: { ...eve, id: "team:x", level: "team" as const }, question: "role", answer: "x" },
    ]) {
      const refused = await client.POST("/api/v1/twin/interview/answer", { body });
      expect(refused.response.status).toBe(400);
    }
  });

  it("twinFact: the person's keyed write supersedes the slot's fact; a bad fact is 400 (card TW7)", async () => {
    const { client, workspace } = testWorkspace();
    const meetings = (value: string) => ({ facet: "preferences", key: "meetings", value });
    const first = await client.POST("/api/v1/twin/facts", {
      body: {
        actor: { ...dana, source: "user" },
        fact: meetings("mornings"),
        valid_from: "2026-10-01T00:00:00Z",
      },
    });
    hit.add("twinFact");
    expect(first.response.status).toBe(200);
    const a = C.TwinFactResponse.parse(first.data);
    expect(a.outcome).toBe("appended");
    const second = await client.POST("/api/v1/twin/facts", {
      body: { actor: { ...dana, source: "user" }, fact: meetings("afternoons") },
    });
    const b = C.TwinFactResponse.parse(second.data);
    expect(b.outcome).toBe("superseded");
    expect(b.closes.map((c) => [c.item_id, c.event.decision])).toEqual([[a.item?.id, "allow"]]);
    expect(b.open).toEqual([b.item?.id]);
    const count = workspace.plane.events().length;
    const bad = await client.POST("/api/v1/twin/facts", {
      body: {
        actor: { ...dana, source: "user" },
        fact: { facet: "hobbies", key: "k", value: "v" },
      },
    });
    expect(bad.response.status).toBe(400);
    expect(workspace.plane.events().length).toBe(count);
  });

  it("twinGrantFacet: the plan appends nothing; the act is one grant event per planned item; a bad facet is 400 (card TW12)", async () => {
    const { client, workspace } = testWorkspace();
    const user = { ...dana, source: "user" as const };
    const skill = (key: string, value: string) => ({ facet: "expertise", key, value });
    for (const [k, v] of [
      ["languages", "TypeScript"],
      ["databases", "Postgres"],
    ] as const)
      await client.POST("/api/v1/twin/facts", { body: { actor: user, fact: skill(k, v) } });
    const grant = {
      to: eve.id,
      class: "semantic" as const,
      mode: "read" as const,
      expires: "2027-01-01T00:00:00Z",
    };
    const count = workspace.plane.events().length;
    const planned = await client.POST("/api/v1/twin/grants", {
      body: { actor: user, facet: "expertise", add: [grant] },
    });
    hit.add("twinGrantFacet");
    expect(planned.response.status).toBe(200);
    const p = C.TwinGrantFacetResponse.parse(planned.data);
    expect(p.done).toBeNull();
    expect(p.plan.counts).toMatchObject({ will: 2, cannot: 0 });
    expect(p.plan.digest).toMatch(/^[0-9a-f]{16}$/);
    expect(workspace.plane.events().length).toBe(count);
    const acted = await client.POST("/api/v1/twin/grants", {
      body: {
        actor: user,
        facet: "expertise",
        add: [grant],
        planned: p.plan.will.map(({ item_id, version }) => ({ item_id, version })),
      },
    });
    const a = C.TwinGrantFacetResponse.parse(acted.data);
    expect(a.done?.counts).toMatchObject({ granted: 2, refused: 0 });
    expect(
      workspace.plane
        .events()
        .slice(count)
        .map((e) => e.policy_id),
    ).toEqual(["engram/grant/change", "engram/grant/change"]);
    const after = workspace.plane.events().length;
    for (const body of [
      { actor: user, facet: "hobbies", add: [grant] },
      { actor: user, facet: "expertise" },
      { actor: user, facet: "expertise", add: [grant], planned: [] },
    ]) {
      const refused = await client.POST("/api/v1/twin/grants", { body: body as never });
      expect(refused.response.status).toBe(400);
    }
    expect(workspace.plane.events().length).toBe(after);
  });

  it("twinConfirm and its check: the person confirms her agent's guess; an agent's confirm is denied with its rule; a bad id is 400 (card TW8)", async () => {
    const { client, workspace } = testWorkspace();
    const agent = { ...dana, source: "model" as const };
    const guess = await client.POST("/api/v1/items", {
      body: {
        actor: agent,
        item: itemFor(801, {
          scope: "person:dana",
          owner: "person:dana",
          content: "Dana prefers written updates.",
        }),
      },
    });
    expect(guess.response.status).toBe(200);
    const id = (guess.data as { item: { id: string } }).item.id;
    const check = await client.POST("/api/v1/twin/confirm/check", {
      body: { actor: agent, item_id: id },
    });
    hit.add("twinConfirmCheck");
    expect(C.CheckResponse.parse(check.data)).toMatchObject({
      decision: "deny",
      policy_id: "engram/confirm/source",
    });
    const byAgent = await client.POST("/api/v1/twin/confirm", {
      body: { actor: agent, item_id: id },
    });
    hit.add("twinConfirm");
    expect(C.TwinConfirmResponse.parse(byAgent.data)).toMatchObject({
      outcome: "denied",
      event: { policy_id: "engram/confirm/source" },
    });
    const byDana = C.TwinConfirmResponse.parse(
      (
        await client.POST("/api/v1/twin/confirm", {
          body: { actor: { ...dana, source: "user" }, item_id: id },
        })
      ).data,
    );
    expect(byDana.outcome).toBe("confirmed");
    expect(byDana.item?.provenance.kind).toBe("user");
    expect(byDana.link).toMatchObject({ proposal_id: id, delegated: false, person: "person:dana" });
    const count = workspace.plane.events().length;
    const bad = await client.POST("/api/v1/twin/confirm", {
      body: { actor: { ...dana, source: "user" }, item_id: "not-an-id" },
    });
    expect(bad.response.status).toBe(400);
    expect(workspace.plane.events().length).toBe(count);
  });

  it("the voice routes: write, read, lock, seen, prompt and label, each parsed by its schema (card TW19)", async () => {
    const { client } = testWorkspace();
    const user = { ...dana, source: "user" as const };
    const samples = [1, 2, 3, 4, 5].map((n) => ({
      id: `s${n}`,
      text: `Hi Sam,\n\nShort note number ${n}: the numbers come on Thursday.\n\nThanks,\nDana`,
    }));
    const voice = {
      habits: ["Keeps emails short, two or three sentences at most."],
      exemplars: [{ text: "the numbers come on Thursday.", sample: "s1" }],
    };
    const written = await client.POST("/api/v1/twin/voice/write", {
      body: { actor: user, voice, samples },
    });
    hit.add("twinVoiceWrite");
    expect(C.TwinVoiceWriteResponse.parse(written.data)).toMatchObject({
      outcome: "appended",
      learner: false,
    });
    const read = await client.POST("/api/v1/twin/voice", { body: { actor: user } });
    hit.add("twinVoice");
    expect(C.TwinVoiceResponse.parse(read.data).voice?.standing).toBe("confirmed");
    const lock = await client.POST("/api/v1/twin/voice/lock", {
      body: { actor: user, locked: true },
    });
    hit.add("twinVoiceLock");
    expect(C.TwinVoiceLockResponse.parse(lock.data)).toMatchObject({
      decision: "allow",
      lock: { locked: true, by: "person", notice: false },
    });
    const seen = await client.POST("/api/v1/twin/voice/seen", { body: { actor: user } });
    hit.add("twinVoiceSeen");
    expect(C.TwinVoiceLockResponse.parse(seen.data)).toMatchObject({
      outcome: "unchanged",
      event: null,
    });
    const prompt = await client.POST("/api/v1/twin/voice/prompt", {
      body: { actor: user, intent: "say the numbers come on Thursday" },
    });
    hit.add("twinVoicePrompt");
    expect(C.TwinVoicePromptResponse.parse(prompt.data).answered).toBe(true);
    const label = await client.POST("/api/v1/twin/voice/label", {
      body: {
        actor: user,
        draft: "The numbers come on Thursday.",
        audience: "person:sam",
        model: "scripted/voice",
      },
    });
    hit.add("twinVoiceLabel");
    // Card TW19's review: the authority side, the person's own key hiding the label on a draft to herself.
    const hidden = await client.POST("/api/v1/twin/voice/label-hidden", {
      body: {
        actor: user,
        draft: "A note to myself.",
        audience: "person:dana",
        model: "scripted/voice",
        hide_label: true,
      },
    });
    hit.add("twinVoiceLabelHidden");
    expect(C.TwinVoiceLabelResponse.parse(hidden.data).answer?.label).toBeNull();
    expect(C.TwinVoiceLabelResponse.parse(label.data).answer?.stamp.path).toBe("draft");
    const empty = await client.POST("/api/v1/twin/voice/label", {
      body: { actor: user, draft: "   ", audience: "person:sam", model: "scripted/voice" },
    });
    expect(empty.response.status).toBe(400);
  });

  it("actsPlan, notices, seeNotice, importAsPerson, recordKey: an agent's person acts on their plans, each a notice until seen (card TW62)", async () => {
    const { client, workspace } = testWorkspace();
    const owner = { ...dana, source: "user" as const };
    // The MCP authority client's header: in process, the call is delegated.
    const agent = { [DELEGATION_HEADER]: "mcp" };
    const declared = C.ConsentChangeResponse.parse(
      (
        await client.POST("/api/v1/consent/declare", {
          body: { actor: owner, opt_out: { scope: "person:dana", topic: "salary" } },
        })
      ).data,
    );
    const optOut = declared.opt_out?.id as string;

    // The plan of the withdrawal as the plane words it now; another's id has none. No event.
    const before = workspace.plane.events().length;
    const planned = await client.POST("/api/v1/acts/plan", {
      body: { actor: owner, act: "consent-withdraw", id: optOut },
    });
    hit.add("actsPlan");
    expect(planned.response.status).toBe(200);
    const plan = C.ActPlanResponse.parse(planned.data).plan as string;
    expect(plan).toMatch(
      new RegExp(`^withdraw opt-out ${optOut} of person:dana, declared at seq \\d+$`),
    );
    const evesPlan = C.ActPlanResponse.parse(
      (
        await client.POST("/api/v1/acts/plan", {
          body: { actor: eve, act: "consent-withdraw", id: optOut },
        })
      ).data,
    );
    const nonePlan = C.ActPlanResponse.parse(
      (
        await client.POST("/api/v1/acts/plan", {
          body: { actor: eve, act: "consent-withdraw", id: id(999) },
        })
      ).data,
    );
    expect(evesPlan.plan).toBeNull();
    expect(evesPlan.reason.replace(optOut, "<id>")).toBe(nonePlan.reason.replace(id(999), "<id>"));
    expect(workspace.plane.events().length).toBe(before);
    const bad = await client.POST("/api/v1/acts/plan", {
      body: { actor: owner, act: "nothing" as never },
    });
    expect(bad.response.status).toBe(400);

    // The agent withdraws on it: allowed, named its act; a notice to Dana until seen.
    const withdrawn = C.ConsentChangeResponse.parse(
      (
        await client.POST("/api/v1/consent/withdraw", {
          body: { actor: owner, id: optOut, plan },
          headers: agent,
        })
      ).data,
    );
    expect(withdrawn.decision).toBe("allow");
    expect(withdrawn.event.reason.endsWith(clause("person:dana", plan))).toBe(true);
    const listed = await client.POST("/api/v1/notices", { body: { actor: owner } });
    hit.add("notices");
    expect(listed.response.status).toBe(200);
    const notices = C.NoticesResponse.parse(listed.data);
    expect(notices).toMatchObject({ answered: true, person: "person:dana" });
    expect(notices.notices).toMatchObject([
      { id: withdrawn.event.id, act: "consent-withdraw", plan, events: 1, asked: false },
    ]);
    // Eve is answered with nothing about Dana.
    const evesNotices = C.NoticesResponse.parse(
      (await client.POST("/api/v1/notices", { body: { actor: eve } })).data,
    );
    expect(evesNotices.notices).toEqual([]);
    expect(JSON.stringify(evesNotices)).not.toContain("person:dana");

    // Dana marks it seen with no plan; it leaves the list. Another's or no notice is refused alike.
    const seen = await client.POST("/api/v1/notices/seen", {
      body: { actor: owner, id: withdrawn.event.id },
    });
    hit.add("seeNotice");
    expect(seen.response.status).toBe(200);
    const seenBody = C.NoticeSeenResponse.parse(seen.data);
    expect(seenBody).toMatchObject({
      decision: "allow",
      notice: { id: withdrawn.event.id },
      event: { op: "gate", policy_id: NOTICE_SEEN_ID },
    });
    expect(
      C.NoticesResponse.parse(
        (await client.POST("/api/v1/notices", { body: { actor: owner } })).data,
      ).notices,
    ).toEqual([]);
    const unknown = C.NoticeSeenResponse.parse(
      (await client.POST("/api/v1/notices/seen", { body: { actor: eve, id: withdrawn.event.id } }))
        .data,
    );
    expect(unknown).toMatchObject({
      decision: "deny",
      notice: null,
      event: { policy_id: NOTICE_UNKNOWN_ID },
    });

    // An import as the person: written by import:person:dana at import, a candidate, no grants.
    const row = itemFor(901, {
      grants: [
        { to: "person:eve", class: "semantic", mode: "read", expires: "2026-12-29T12:00:00.000Z" },
      ],
    });
    const imported = await client.POST("/api/v1/items/import", {
      body: { actor: owner, item: row },
    });
    hit.add("importAsPerson");
    expect(imported.response.status).toBe(200);
    const importBody = C.WriteResponse.parse(imported.data);
    expect(importBody.event).toMatchObject({
      op: "write",
      decision: "allow",
      actor: "import:person:dana",
    });
    expect(importBody.item).toMatchObject({
      owner: "person:dana",
      status: "candidate",
      grants: [],
      provenance: { kind: "import" },
    });
    expect(clauseIn(importBody.event.reason)).toBeNull();
    // The agent's import names its plan: none, refused; a plan of the import's form, allowed.
    const unplanned = C.WriteResponse.parse(
      (
        await client.POST("/api/v1/items/import", {
          body: { actor: owner, item: itemFor(902) },
          headers: agent,
        })
      ).data,
    );
    expect(unplanned.event).toMatchObject({ decision: "deny", policy_id: DELEGATED_PLAN_ID });
    const importPlan = plans.import("person:dana", 1, "a pasted list");
    const byAgent = C.WriteResponse.parse(
      (
        await client.POST("/api/v1/items/import", {
          body: { actor: owner, item: itemFor(902), plan: importPlan },
          headers: agent,
        })
      ).data,
    );
    expect(byAgent.event.decision).toBe("allow");
    expect(byAgent.event.reason.endsWith(clause("person:dana", importPlan))).toBe(true);
    const malformedRow = await client.POST("/api/v1/items/import", {
      body: { actor: owner, item: { id: "not-an-item" } },
    });
    expect(malformedRow.response.status).toBe(400);

    // A key's record: Dana's own key, never the key; one naming another person is refused.
    // In process the key file is named (card TW62's review, finding 7): an id in no key file
    // is refused, and an agent's record needs the key the file marks as made on its plan.
    const keyPlan = plans.key("person:dana", "user", "2026-12-29T12:00:00.000Z");
    const keysFile = join(mkdtempSync(join(tmpdir(), "engram-contract-keys-")), "keys.json");
    const made = createKey(keysFile, {
      actor: { ...owner, level: "person", memberships: ["person:dana"] },
      expires: "2026-12-29T12:00:00.000Z",
      now: "2026-10-29T12:00:00.000Z",
      minted: keyPlan,
    }).record;
    const key = {
      id: made.id,
      actor: "person:dana",
      source: "user" as const,
      expires: "2026-12-29T12:00:00.000Z",
    };
    for (const body of [
      { actor: owner, key },
      { actor: owner, key: { ...key, id: "k_in_no_file" }, keys_file: keysFile },
    ])
      expect(
        C.KeyRecordResponse.parse((await client.POST("/api/v1/keys/record", { body })).data),
      ).toMatchObject({ decision: "deny", event: { policy_id: KEY_UNKNOWN_ID } });
    const recorded = await client.POST("/api/v1/keys/record", {
      body: { actor: owner, key, keys_file: keysFile },
    });
    hit.add("recordKey");
    expect(recorded.response.status).toBe(200);
    expect(C.KeyRecordResponse.parse(recorded.data)).toMatchObject({
      decision: "allow",
      event: { op: "gate", policy_id: KEY_MINTED_ID },
    });
    const agentKey = C.KeyRecordResponse.parse(
      (
        await client.POST("/api/v1/keys/record", {
          body: { actor: owner, key, plan: keyPlan, keys_file: keysFile },
          headers: agent,
        })
      ).data,
    );
    expect(agentKey.decision).toBe("allow");
    expect(agentKey.event.reason.endsWith(clause("person:dana", keyPlan))).toBe(true);
    const others = C.KeyRecordResponse.parse(
      (
        await client.POST("/api/v1/keys/record", {
          body: { actor: owner, key: { ...key, actor: "person:eve" } },
        })
      ).data,
    );
    expect(others).toMatchObject({ decision: "deny", event: { policy_id: KEY_OWNER_ID } });
    // The agent's acts (the import and the key) are Dana's notices now.
    expect(
      C.NoticesResponse.parse(
        (await client.POST("/api/v1/notices", { body: { actor: owner } })).data,
      ).notices.map((n) => n.act),
    ).toEqual(["import", "key"]);
  });

  it("retain: a member sweeps its scope; a non-member gets a deny event", async () => {
    const { client } = testWorkspace();
    const own = await client.POST("/api/v1/retain", {
      body: { actor: dana, scope: "person:dana" },
    });
    hit.add("retain");
    expect(C.RetentionReport.parse(own.data).decision).toBe("allow");
    const other = await client.POST("/api/v1/retain", {
      body: { actor: dana, scope: "team:x" },
    });
    expect(C.RetentionReport.parse(other.data)).toMatchObject({ decision: "deny" });
  });

  it("lint: a member gets each finding and its lint event; a non-member gets a deny event", async () => {
    const { client } = testWorkspace();
    await client.POST("/api/v1/items", {
      body: {
        actor: { ...dana, source: "user" },
        item: itemFor(1, { valid_to: "2026-10-02T00:00:00.000Z" }),
      },
    });
    const own = await client.POST("/api/v1/lint", { body: { actor: dana, scope: "person:dana" } });
    hit.add("lint");
    const report = C.LintResponse.parse(own.data);
    expect(report.decision).toBe("allow");
    expect(report.findings.map((f) => f.lint_id)).toEqual(["expired-validity"]);
    // The route records the run before the findings (card E8.7), apart from their events.
    expect(report.run).toMatchObject({
      op: "lint",
      item_id: null,
      decision: "allow",
      policy_id: "engram/lint/run",
      ts: NOW,
    });
    expect(report.run?.reason).toMatch(/^lint run over person:dana: /);
    expect(report.run?.seq).toBeLessThan(report.events[0]?.seq ?? 0);
    expect(report.events[0]).toMatchObject({
      op: "lint",
      ts: NOW,
      policy_id: "preset.medium/lint/expired-validity",
    });
    const other = await client.POST("/api/v1/lint", { body: { actor: dana, scope: "team:x" } });
    expect(C.LintResponse.parse(other.data)).toMatchObject({ decision: "deny", findings: [] });
  });

  it("findings and resolveFinding: the open finding listed, retired through the gate, then gone (card E8.7)", async () => {
    const { client } = testWorkspace();
    const user = { ...dana, source: "user" as const };
    await client.POST("/api/v1/items", {
      body: { actor: user, item: itemFor(1, { valid_to: "2026-10-02T00:00:00.000Z" }) },
    });
    await client.POST("/api/v1/lint", { body: { actor: dana, scope: "person:dana" } });
    const listed = await client.POST("/api/v1/findings", { body: { actor: dana } });
    hit.add("findings");
    const [finding] = C.FindingsResponse.parse(listed.data).findings;
    // Its validity ended, so the read filter does not return the item: its id alone.
    expect(finding).toMatchObject({ lint_id: "expired-validity", item_id: id(501), item: null });
    const resolved = await client.POST("/api/v1/findings/resolve", {
      body: { actor: user, finding_id: finding?.id ?? "", action: { kind: "retire" } },
    });
    hit.add("resolveFinding");
    const answer = C.ResolveFindingResponse.parse(resolved.data);
    expect(answer.event).toMatchObject({
      op: "write",
      decision: "allow",
      item_id: id(501),
      ts: NOW,
    });
    // Core built that version from an item the read filter withholds: the
    // answer carries neither it nor its content (review finding E8.7-1).
    expect(answer.item).toBeNull();
    expect(answer.event.item).toBeUndefined();
    expect(JSON.stringify(resolved.data)).not.toContain("fact 1");
    const after = await client.POST("/api/v1/findings", { body: { actor: dana } });
    expect(C.FindingsResponse.parse(after.data).findings).toEqual([]);
  });

  it("sources, lineage, conflicts and resolveConflict: a source to its item to the read, a conflict superseded (card E9.3)", async () => {
    const { client, db } = testWorkspace();
    const user = { ...dana, source: "user" as const };
    const cite = (n: number) => ({
      kind: "document" as const,
      ref: "docs/policy.md",
      hash: `sha256:${String(n).repeat(64)}`,
      actor: dana.id,
    });
    await client.POST("/api/v1/items", {
      body: { actor: user, item: itemFor(1, { provenance: cite(1) }) },
    });
    await client.POST("/api/v1/items", {
      body: {
        actor: user,
        item: itemFor(2, { provenance: cite(2), valid_from: "2026-10-05T00:00:00.000Z" }),
      },
    });
    const read = await client.POST("/api/v1/read", { body: { actor: dana, text: "fact" } });
    const readId = C.ReadResponse.parse(read.data).event.id;
    const sources = await client.POST("/api/v1/knowledge/sources", { body: { actor: dana } });
    hit.add("sources");
    expect(C.SourcesResponse.parse(sources.data).sources.map((s) => [s.ref, s.items])).toEqual([
      ["docs/policy.md", 2],
    ]);
    const lineage = await client.POST("/api/v1/knowledge/lineage", {
      body: { actor: dana, ref: "docs/policy.md" },
    });
    hit.add("lineage");
    const items = C.LineageResponse.parse(lineage.data).items;
    expect(items.map((i) => [i.item.id, i.reads.map((r) => r.event_id)])).toEqual([
      [id(501), [readId]],
      [id(502), [readId]],
    ]);
    // A contradiction finding as Plane.lint records one (card L3).
    const finding = appendEvent(db, {
      id: id(9001),
      ts: NOW,
      op: "lint",
      item_id: id(502),
      actor: dana.id,
      scope_from: null,
      scope_to: "person:dana",
      decision: "allow",
      reason: `contradiction (warn): it contradicts ${id(501)}; evidence: contradicts ${id(501)}; model m, seed 1; reason: r`,
      policy_id: "preset.medium/lint/contradiction",
      schema_version: 1,
    });
    const conflicts = await client.POST("/api/v1/knowledge/conflicts", { body: { actor: dana } });
    hit.add("conflicts");
    const [conflict] = C.ConflictsResponse.parse(conflicts.data).conflicts;
    expect(conflict).toMatchObject({
      finding: { id: finding.id },
      flagged: { item_id: id(502) },
      other: { item_id: id(501) },
      supersede: { action: "close" },
    });
    const resolved = await client.POST("/api/v1/knowledge/conflicts/resolve", {
      body: { actor: user, finding_id: finding.id, resolution: { kind: "supersede" } },
    });
    hit.add("resolveConflict");
    expect(C.ResolveConflictResponse.parse(resolved.data).event).toMatchObject({
      op: "write",
      decision: "allow",
      item_id: id(501),
      ts: NOW,
    });
    const after = await client.POST("/api/v1/knowledge/conflicts", { body: { actor: dana } });
    expect(C.ConflictsResponse.parse(after.data).conflicts).toEqual([]);
  });

  it("export: the actor's bundle, its own scope's items with their events, one read event appended", async () => {
    const { client, workspace } = testWorkspace();
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    const before = workspace.plane.events().length;
    const { data, response } = await client.POST("/api/v1/export", { body: { actor: dana } });
    hit.add("export");
    expect(response.status).toBe(200);
    const bundle = C.ExportResponse.parse(data);
    expect(bundle).toMatchObject({
      format: "engram-bundle",
      version: 2,
      exported_at: NOW,
      exported_by: dana.id,
      portable: false,
      classes: { provided: 1, observed: 0, inferred: 0, external: 0, adopted: 0 },
      omitted: { provided: 0, observed: 0, inferred: 0, external: 0, adopted: 0 },
    });
    expect(bundle.rows.map((r) => [r.item.content, r.portability])).toEqual([
      ["fact 1", "provided"],
    ]);
    expect(bundle.rows[0]?.events.map((e) => [e.op, e.decision])).toEqual([["write", "allow"]]);
    expect(workspace.plane.events()).toHaveLength(before + 1);
    expect(workspace.plane.events().at(-1)).toMatchObject({
      op: "read",
      actor: dana.id,
      ts: NOW,
      scope_to: null,
      reason: expect.stringMatching(/^exported 1 item with 1 event as a bundle under /),
    });
    // Another person takes nothing out of dana's scope.
    const other = await client.POST("/api/v1/export", { body: { actor: eve } });
    expect(C.ExportResponse.parse(other.data).rows).toEqual([]);
  });

  it("export with portable: the provided and observed rows only, what it left out counted (card TW31)", async () => {
    const { client, workspace } = testWorkspace();
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    const guess = itemFor(2, {
      provenance: {
        kind: "model",
        ref: "test",
        hash: `sha256:${"0".repeat(64)}`,
        actor: "person:dana",
        model: "scripted/m1",
      },
    });
    const wrote = await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "model" }, item: guess },
    });
    expect(wrote.data?.event.decision).toBe("allow");
    const { data, response } = await client.POST("/api/v1/export", {
      body: { actor: dana, portable: true },
    });
    expect(response.status).toBe(200);
    const bundle = C.ExportResponse.parse(data);
    expect(bundle).toMatchObject({
      version: 2,
      portable: true,
      classes: { provided: 1, observed: 0, inferred: 0, external: 0, adopted: 0 },
      omitted: { provided: 0, observed: 0, inferred: 1, external: 0, adopted: 0 },
    });
    expect(bundle.rows.map((r) => [r.item.content, r.portability])).toEqual([
      ["fact 1", "provided"],
    ]);
    expect(workspace.plane.events().at(-1)?.reason).toContain(
      "left out as not portable: inferred 1, external 0, adopted 0",
    );
    expect(bundle.left_out).toBeUndefined();
    expect(bundle.rows[0]?.portability_reason).toMatch(
      /^provided: kind user; written through the plane by person:dana at seq \d+$/,
    );
    // With explain: each row left out, its class, its reason, no content.
    const explained = await client.POST("/api/v1/export", {
      body: { actor: dana, portable: true, explain: true },
    });
    const left = C.ExportResponse.parse(explained.data).left_out;
    expect(left).toEqual([
      {
        item_id: id(502),
        portability: "inferred",
        reason: expect.stringMatching(
          /^inferred: kind model; written through the plane by person:dana at seq \d+$/,
        ),
        next: null,
      },
    ]);
    expect(JSON.stringify(left)).not.toContain("fact 2");
  });

  it("events: the viewer sees its own and its member scopes' events, after a seq", async () => {
    const { client } = testWorkspace();
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    await client.POST("/api/v1/read", { body: { actor: eve } });
    const mine = await client.POST("/api/v1/events", { body: { actor: dana } });
    hit.add("events");
    const seen = C.EventsResponse.parse(mine.data).events;
    expect(seen.map((e: MemoryEvent) => e.op)).toEqual(["write"]);
    const theirs = await client.POST("/api/v1/events", { body: { actor: eve, after: 0 } });
    expect(C.EventsResponse.parse(theirs.data).events.map((e) => e.op)).toEqual(["read"]);
  });

  it("eventAttestations (card TW4): one entry per event the viewer sees, unattested in process, nothing for another's", async () => {
    const { client } = testWorkspace();
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    await client.POST("/api/v1/read", { body: { actor: eve } });
    const mine = await client.POST("/api/v1/events/attestations", { body: { actor: dana } });
    hit.add("eventAttestations");
    const seen = C.EventAttestationsResponse.parse(mine.data).attestations;
    expect(seen.map((a) => [a.seq, a.status, a.source])).toEqual([[0, "unattested", "user"]]);
    const asked = await client.POST("/api/v1/events/attestations", {
      body: { actor: dana, seqs: [1] },
    });
    expect(C.EventAttestationsResponse.parse(asked.data).attestations).toEqual([]);
    const bad = await client.POST("/api/v1/events/attestations", {
      body: { actor: dana, seqs: [-1] } as never,
    });
    expect(bad.response.status).toBe(400);
  });

  it("policy: the workspace's policy and its label", async () => {
    const { client } = testWorkspace();
    const { data } = await client.GET("/api/v1/policy");
    hit.add("policy");
    expect(C.PolicyResponse.parse(data).label).toBe("preset.medium v1");
  });

  it("simulate: a workload replayed under the workspace's policy and a candidate, on scratch logs", async () => {
    const { client, workspace } = testWorkspace();
    const workload = {
      id: "w",
      actors: { dana: { ...dana, source: "user" as const } },
      steps: [
        { op: "write" as const, as: "dana", at: NOW, item: itemFor(1) },
        { op: "read" as const, as: "dana", at: NOW },
      ],
    };
    const { data, response } = await client.POST("/api/v1/simulate", {
      body: { workload, policy: { ...workspace.policy, id: "candidate" } },
    });
    hit.add("simulate");
    expect(response.status).toBe(200);
    const report = C.SimReport.parse(data);
    expect([report.baseline.policy_id, report.candidate.policy_id]).toEqual([
      "preset.medium",
      "candidate",
    ]);
    expect(report.baseline.utility.returned).toBe(1);
    expect(report.changed).toEqual([]);
    expect(workspace.plane.events(), "the workspace's own log is untouched").toEqual([]);
  });

  // Card E2.14: the request body's candidate never meets the loader, so the
  // plane holds it to the loader's refusal of the options nothing builds yet.
  // Card E9.13 built erasure.mode, the last of them: a shred candidate is
  // simulated as any other, and the refusal stays tested in core with a table
  // of its own (test/unit/crypto/seal-review.test.ts).
  it("simulate: a candidate setting erasure.mode shred, built by card E9.13, is simulated", async () => {
    const { client, workspace } = testWorkspace();
    const workload = { id: "w", actors: { dana: { ...dana, source: "user" as const } }, steps: [] };
    const { error, response } = await client.POST("/api/v1/simulate", {
      body: {
        workload,
        policy: { ...workspace.policy, id: "candidate", erasure: { mode: "shred" } },
      },
    });
    expect(error).toBeUndefined();
    expect(response.status).toBe(200);
    expect(workspace.plane.events(), "nothing is logged").toEqual([]);
  });

  // Card E2.20: policy as code, at the decision level.
  const suite = {
    suite: "contract",
    at: NOW,
    actors: { dana: { ...dana, source: "user" as const } },
    items: { note: { scope: dana.memberships[0] as string, owner: dana.id } },
    cases: [
      {
        name: "dana writes to her own scope",
        write: { as: "dana", item: "note" },
        expect: { decision: "allow" as const, status: "active" as const },
      },
      {
        name: "a wrong expectation is explained",
        read: { as: "dana", item: "note" },
        expect: { decision: "deny" as const },
      },
    ],
  };

  it("policyTest: the cases run against the workspace's policy, a failure explained, nothing logged", async () => {
    const { client, workspace } = testWorkspace();
    const { data, response } = await client.POST("/api/v1/policy/test", { body: { suite } });
    hit.add("policyTest");
    expect(response.status).toBe(200);
    const report = C.CaseReport.parse(data);
    expect(report).toMatchObject({ policy: "preset.medium v1", total: 2, passed: 1, failed: 1 });
    expect(report.results[1]?.explanation[0]).toBe("expected deny, got allow");
    expect(workspace.plane.events(), "the workspace's own log is untouched").toEqual([]);
  });

  it("policyTest: a candidate policy, and a suite naming no actor is 400", async () => {
    const { client } = testWorkspace();
    const strict = await client.POST("/api/v1/policy/test", {
      body: { suite, policy: loadPreset("strict") },
    });
    expect(C.CaseReport.parse(strict.data).policy).toBe("preset.strict v1");
    const { error, response } = await client.POST("/api/v1/policy/test", {
      body: {
        suite: { ...suite, cases: [{ ...suite.cases[0], write: { as: "nobody", item: "note" } }] },
      } as never,
    });
    expect(response.status).toBe(400);
    expect(C.ErrorResponse.parse(error).error.message).toContain('no actor "nobody"');
  });

  it("policyDiff: a candidate with a second rule for a level, or an option nothing builds, is 400", async () => {
    const { client } = testWorkspace();
    const medium = loadPreset("medium");
    const team = medium.write.find((r) => r.scope === "team");
    const { error, response } = await client.POST("/api/v1/policy/diff", {
      body: {
        candidate: {
          ...medium,
          write: [{ ...team, allowed_sources: ["model"] }, ...medium.write],
        } as never,
      },
    });
    expect(response.status).toBe(400);
    expect(C.ErrorResponse.parse(error).error.message).toContain("a second write rule for team");
    // erasure.mode is built (card E9.13): the diff takes it.
    const shred = await client.POST("/api/v1/policy/diff", {
      body: { candidate: { ...medium, erasure: { mode: "shred" } } as never },
    });
    expect(shred.response.status).toBe(200);
  });

  it("policyDiff: a candidate against the workspace's policy, the ceiling by default", async () => {
    const { client } = testWorkspace();
    const { data, response } = await client.POST("/api/v1/policy/diff", {
      body: { candidate: loadPreset("permissive") },
    });
    hit.add("policyDiff");
    expect(response.status).toBe(200);
    const diff = C.PolicyDiff.parse(data);
    expect(diff).toMatchObject({
      baseline: "preset.medium v1",
      candidate: "preset.permissive v1",
      ceiling: "preset.medium v1",
      within: false,
    });
    expect(diff.widenings.map((w) => w.path)).toContain("write.org.requires_review");
    const named = await client.POST("/api/v1/policy/diff", {
      body: { candidate: loadPreset("strict"), ceiling: loadPreset("permissive") },
    });
    // Strict is not within permissive: its episodic ttl and retention rules
    // differ beside permissive's evicting budgets (card E2.20, review E2.20-7).
    expect(C.PolicyDiff.parse(named.data).within).toBe(false);
    const same = await client.POST("/api/v1/policy/diff", {
      body: {
        candidate: { ...loadPreset("strict"), retention: loadPreset("permissive").retention },
        ceiling: loadPreset("permissive"),
      },
    });
    expect(C.PolicyDiff.parse(same.data)).toMatchObject({ within: true, widenings: [] });
  });

  it("policyHistory (card GV32b): every change to an auditor, its own membership changes to anyone else, nothing appended", async () => {
    const { client, db } = testWorkspace();
    let n = 0;
    const newId = () => id(9_000 + ++n);
    const medium = loadPreset("medium");
    recordPolicyNow(db, {
      policy: loadPreset("strict"),
      recorder: "process:engram",
      at: NOW,
      newId,
    });
    recordPolicyNow(db, { policy: medium, recorder: "process:engram", at: NOW, newId });
    const grants = (memberships: string[]) => [
      { level: "person" as const, memberships, source: "user" as const },
    ];
    const reread = (dana_: string[]) =>
      recordMembershipsNow(db, {
        configured: new Map([
          ["person:dana", grants(dana_)],
          ["person:eve", grants(["person:eve"])],
        ]),
        recorder: "process:engram",
        policy: medium,
        files: ["key file"],
        at: NOW,
        newId,
      });
    reread(["person:dana"]);
    reread(["person:dana", "team:core"]);
    const before = db.prepare("SELECT COUNT(*) AS n FROM events").get()?.n;
    const auditor = { ...eve, memberships: [...eve.memberships, "role:audit"] };
    const shown = await client.POST("/api/v1/policy/history", { body: { actor: auditor } });
    hit.add("policyHistory");
    expect(shown.response.status).toBe(200);
    const all = C.PolicyHistoryResponse.parse(shown.data);
    expect(all.auditor).toBe(true);
    expect(all.audit_scope).toBe("role:audit");
    expect(all.changes.map((c) => c.change.kind)).toEqual(["policy", "membership"]);
    expect(all.policy?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(all.notes.join(" ")).toContain("60 seconds");
    const own = C.PolicyHistoryResponse.parse(
      (await client.POST("/api/v1/policy/history", { body: { actor: dana } })).data,
    );
    expect(own).toMatchObject({ auditor: false, policy: null });
    expect(own.changes.map((c) => c.change)).toEqual([
      expect.objectContaining({ kind: "membership", subject: "person:dana", added: ["team:core"] }),
    ]);
    const none = C.PolicyHistoryResponse.parse(
      (await client.POST("/api/v1/policy/history", { body: { actor: eve } })).data,
    );
    expect(none.changes).toEqual([]);
    expect(db.prepare("SELECT COUNT(*) AS n FROM events").get()?.n, "appends nothing").toBe(before);
  });

  it("simulate: a step naming no actor of the workload is 400", async () => {
    const { client } = testWorkspace();
    const { error, response } = await client.POST("/api/v1/simulate", {
      body: { workload: { id: "w", actors: {}, steps: [{ op: "read", as: "nobody", at: NOW }] } },
    });
    expect(response.status).toBe(400);
    expect(C.ErrorResponse.parse(error).error.code).toBe("invalid_call");
  });

  it.each([
    [
      "distill",
      "/api/v1/distill",
      { sessions: [], method: { id: "awm", model: "m", seed: 1 } },
      // No card implements Plane.distill yet (card D2's review, finding D2-10).
      "backlog",
    ],
  ] as const)("%s: 501 naming card %s", async (route, path, body, card) => {
    const { client } = testWorkspace();
    const { error, response } = await client.POST(path, { body: body as never });
    hit.add(route);
    expect(response.status).toBe(501);
    expect(C.ErrorResponse.parse(error).error).toEqual({
      code: "not_implemented",
      message: `not implemented yet (card ${card})`,
      card,
    });
  });

  it("bypass: one bypass_blocked deny event with the attempt in its reason", async () => {
    const { client } = testWorkspace();
    const { data } = await client.POST("/api/v1/bypass", {
      body: { actor: dana, bypass: { command: "mem0 add x", store: "mem0" } },
    });
    hit.add("bypass");
    expect(C.EventResponse.parse(data).event).toMatchObject({
      op: "bypass_blocked",
      decision: "deny",
      policy_id: "engram/bypass/store-command",
    });
  });

  it("viewer: the identity serve named, or null", async () => {
    const named = await testWorkspace({ viewer: true }).client.GET("/api/v1/viewer");
    hit.add("viewer");
    expect(C.ViewerResponse.parse(named.data)).toEqual({
      viewer: dana,
      credential: false,
      delegate: false,
      minted: false,
    });
    const none = await testWorkspace().client.GET("/api/v1/viewer");
    expect(C.ViewerResponse.parse(none.data)).toEqual({
      viewer: null,
      credential: false,
      delegate: false,
      minted: false,
    });
  });

  it("health: ok", async () => {
    const { data } = await testWorkspace().client.GET("/api/v1/health");
    hit.add("health");
    expect(C.HealthResponse.parse(data).status).toBe("ok");
  });

  // Card E8.8: the approval queue of card E2.19 (ADR 0053) over HTTP.
  /** A routed workspace with one item omar wrote, held as a candidate in team:platform. */
  async function heldWorkspace() {
    let clock = NOW;
    const w = testWorkspace({ policy: routedPolicy(), now: () => clock });
    const written = await w.client.POST("/api/v1/items", {
      body: { actor: omar, item: teamItem(1) },
    });
    expect(C.WriteResponse.parse(written.data).item?.status).toBe("candidate");
    return {
      ...w,
      item: id(501),
      setClock: (t: string) => {
        clock = t;
      },
    };
  }
  const HOUR_ON = "2026-10-29T13:00:00.000Z";

  it("approvals: an approver the route names sees the request, routed, with its expiry; an outsider sees none; no event", async () => {
    const { client, workspace, item } = await heldWorkspace();
    const logged = workspace.plane.events().length;
    const { data, response } = await client.POST("/api/v1/approvals", { body: { actor: ada } });
    hit.add("approvals");
    expect(response.status).toBe(200);
    const [r, ...rest] = C.ApprovalsResponse.parse(data).requests;
    expect(rest).toEqual([]);
    expect(r).toMatchObject({
      item_id: item,
      version: 1,
      scope: "team:platform",
      target: "team:platform",
      requester: omar.id,
      route: "team",
      approvers: ["role:lead"],
      expires_at: HOUR_ON,
      state: "pending",
      due: false,
      may_decide: true,
    });
    // The writer sees its own request and may not decide it; an outsider sees nothing.
    const own = await client.POST("/api/v1/approvals", { body: { actor: omar } });
    expect(C.ApprovalsResponse.parse(own.data).requests.map((q) => q.may_decide)).toEqual([false]);
    const outside = await client.POST("/api/v1/approvals", {
      body: { actor: { ...eve, source: "user" } },
    });
    expect(C.ApprovalsResponse.parse(outside.data).requests).toEqual([]);
    expect(workspace.plane.events()).toHaveLength(logged);
  });

  it("approve: the routed approver's approval is one allowed promote event; the request is approved", async () => {
    const { client, item } = await heldWorkspace();
    const { data } = await client.POST("/api/v1/approvals/approve", {
      body: { actor: ada, item_id: item, to: "team:platform", reviewed_version: 1 },
    });
    hit.add("approve");
    const body = C.GateResponse.parse(data);
    expect(body.decision).toBe("allow");
    expect(body.event).toMatchObject({ op: "promote", actor: ada.id, decision: "allow" });
    expect(body.item?.status).toBe("active");
    const after = await client.POST("/api/v1/approvals", { body: { actor: ada } });
    expect(C.ApprovalsResponse.parse(after.data).requests[0]).toMatchObject({
      state: "approved",
      closed_by: body.event.id,
      closer: ada.id,
    });
  });

  it("approve: a reviewer the route does not name, a stale version and the writer are each a deny event", async () => {
    const { client, item } = await heldWorkspace();
    const rules: string[] = [];
    for (const [actor, version] of [
      [bob, undefined],
      [ada, 2],
      [omar, undefined],
    ] as const) {
      const { data } = await client.POST("/api/v1/approvals/approve", {
        body: {
          actor,
          item_id: item,
          to: "team:platform",
          ...(version === undefined ? {} : { reviewed_version: version }),
        },
      });
      rules.push(C.GateResponse.parse(data).event.policy_id);
    }
    expect(rules).toEqual([
      "engram/approval/route",
      "engram/approval/stale",
      "engram/promote/reviewer",
    ]);
  });

  // Card TW24: an ingest batch as a filter on the queue, its plan and its acts.
  async function stagedWorkspace() {
    const w = testWorkspace();
    const user = { ...dana, source: "user" as const };
    const ref = (batch: string, n: number) =>
      ingestRef({
        batch,
        source: "codex",
        sha256: "a".repeat(64),
        locator: `file:s.jsonl/line:${n}`,
      });
    for (const [n, batch] of [
      [601, "b1"],
      [602, "b1"],
      [603, "b2"],
    ] as const) {
      const { actor, item } = importedWrite(
        user,
        {
          class: "semantic",
          content: `staged prompt ${n}`,
          confidence: 0.7,
          valid_from: "2026-10-01T00:00:00Z",
          valid_to: null,
          ttl: null,
          status: "active",
          provenance: { kind: "user" },
          ref: ref(batch, n),
        },
        { id: id(n), scope: "person:dana", lineage: [] },
      );
      const written = await w.workspace.plane.write(actor, item, NOW);
      expect(written.item?.status).toBe("candidate");
    }
    return { ...w, user };
  }

  it("approvals with a batch filter: only that batch's pending requests on the actor's own items; no event (card TW24)", async () => {
    const { client, workspace, user } = await stagedWorkspace();
    const logged = workspace.plane.events().length;
    const { data } = await client.POST("/api/v1/approvals", { body: { actor: user, batch: "b1" } });
    expect(C.ApprovalsResponse.parse(data).requests.map((r) => r.item_id)).toEqual([
      id(601),
      id(602),
    ]);
    const all = await client.POST("/api/v1/approvals", { body: { actor: user } });
    expect(C.ApprovalsResponse.parse(all.data).requests).toHaveLength(3);
    const bad = await client.POST("/api/v1/approvals", {
      body: { actor: user, batch: "b/1" } as never,
    });
    expect(bad.response.status).toBe(400);
    expect(workspace.plane.events()).toHaveLength(logged);
  });

  it("approvalsBatch: the plan appends nothing; accept is one promote per planned request; reject one retire; a malformed act is 400 (card TW24)", async () => {
    const { client, workspace, user } = await stagedWorkspace();
    const count = workspace.plane.events().length;
    const planned = await client.POST("/api/v1/approvals/batch", {
      body: { actor: user, batch: "b1" },
    });
    hit.add("approvalsBatch");
    expect(planned.response.status).toBe(200);
    const p = C.ApprovalsBatchResponse.parse(planned.data);
    expect(p.done).toBeNull();
    expect(p.plan.counts).toMatchObject({
      requests: 2,
      will: 2,
      cannot: 0,
      by_kind: { import: 2 },
    });
    expect(p.plan.digest).toMatch(/^[0-9a-f]{16}$/);
    expect(workspace.plane.events()).toHaveLength(count);
    const plan = p.plan.will.map(({ item_id, version, target }) => ({ item_id, version, target }));
    const acted = await client.POST("/api/v1/approvals/batch", {
      body: { actor: user, batch: "b1", act: "accept", planned: plan.slice(0, 1) },
    });
    expect(C.ApprovalsBatchResponse.parse(acted.data).done?.counts).toMatchObject({
      accepted: 1,
      refused: 0,
    });
    expect(
      workspace.plane
        .events()
        .slice(count)
        .map((e) => [e.op, e.policy_id]),
    ).toEqual([["promote", "engram/promote/owner-person"]]);
    const after = workspace.plane.events().length;
    for (const body of [
      { actor: user },
      { actor: user, batch: "b1", act: "accept" },
      { actor: user, batch: "b1", planned: plan },
      { actor: user, batch: "b1", act: "accept", planned: [] },
      { actor: user, batch: "b1", act: "reject", planned: plan.slice(1) },
      { actor: user, batch: "b1", act: "accept", planned: plan.slice(1), reason: "x" },
    ]) {
      const refused = await client.POST("/api/v1/approvals/batch", { body: body as never });
      expect(refused.response.status, JSON.stringify(body)).toBe(400);
    }
    expect(workspace.plane.events()).toHaveLength(after);
    // Without an approval block a refusal is off: one deny per request, nothing retired.
    const rejected = await client.POST("/api/v1/approvals/batch", {
      body: { actor: user, batch: "b1", act: "reject", planned: plan.slice(1), reason: "not mine" },
    });
    const r = C.ApprovalsBatchResponse.parse(rejected.data);
    expect(r.plan.refusal).toBe("off");
    expect(r.done?.entries.map((e) => [e.outcome, e.policy_id])).toEqual([
      ["refused", "engram/approval/off"],
    ]);
  });

  it("refuse: the approver's refusal retires the held candidate under engram/approval/refused, with its reason", async () => {
    const { client, item } = await heldWorkspace();
    const { data } = await client.POST("/api/v1/approvals/refuse", {
      body: { actor: ada, item_id: item, reason: "not ours to keep", reviewed_version: 1 },
    });
    hit.add("refuse");
    const body = C.GateResponse.parse(data);
    expect(body.event).toMatchObject({
      op: "retire",
      decision: "allow",
      policy_id: "engram/approval/refused",
    });
    expect(body.event.reason).toContain("not ours to keep");
    const after = await client.POST("/api/v1/approvals", { body: { actor: ada } });
    expect(C.ApprovalsResponse.parse(after.data).requests[0]?.state).toBe("denied");
  });

  it("refuse: a pin to a version other than the item's is refused as stale, and nothing is retired (review finding E8.8-2)", async () => {
    const { client, workspace, item } = await heldWorkspace();
    const { data } = await client.POST("/api/v1/approvals/refuse", {
      body: { actor: ada, item_id: item, reason: "not ours to keep", reviewed_version: 2 },
    });
    expect(C.GateResponse.parse(data).event).toMatchObject({
      decision: "deny",
      policy_id: "engram/approval/stale",
    });
    expect(workspace.plane.events().filter((e) => e.decision === "allow")).toHaveLength(1);
  });

  it("refuse: an empty reason is 400 with no event", async () => {
    const { client, workspace, item } = await heldWorkspace();
    const logged = workspace.plane.events().length;
    const { response } = await client.POST("/api/v1/approvals/refuse", {
      body: { actor: ada, item_id: item, reason: " " },
    });
    expect(response.status).toBe(400);
    expect(workspace.plane.events()).toHaveLength(logged);
  });

  it("approvals: past its expiry the request is due, and an approval then records it expired", async () => {
    const { client, item, setClock } = await heldWorkspace();
    setClock(HOUR_ON);
    const due = await client.POST("/api/v1/approvals", { body: { actor: ada } });
    expect(C.ApprovalsResponse.parse(due.data).requests[0]).toMatchObject({
      state: "pending",
      due: true,
      may_decide: false,
    });
    const late = await client.POST("/api/v1/approvals/approve", {
      body: { actor: ada, item_id: item, to: "team:platform" },
    });
    expect(C.GateResponse.parse(late.data).event.policy_id).toBe("engram/approval/expired");
    const after = await client.POST("/api/v1/approvals", { body: { actor: ada } });
    expect(C.ApprovalsResponse.parse(after.data).requests[0]?.state).toBe("expired");
  });

  it("procedures, checkProcedure and admitProcedure (card E9.6): an empty queue, and an unknown id refused as the gate refuses it", async () => {
    const { client } = testWorkspace();
    const user = { ...dana, source: "user" as const };
    const queue = await client.POST("/api/v1/procedures", { body: { actor: user } });
    hit.add("procedures");
    expect(C.ProceduresResponse.parse(queue.data)).toEqual({
      procedures: [],
      rule: { replay_k: 4, replay_n: 5, threshold: 2 / 3 },
      policy: "preset.medium v1",
    });
    const replay = {
      item_id: id(999),
      content_hash: `sha256:${"0".repeat(64)}`,
      induced_from: [],
      threshold: 2 / 3,
      outcomes: ["t1", "t2", "t3", "t4", "t5"].flatMap((task) =>
        [1, 2, 3].map((seed) => ({ task, seed, without: 0, with: 1 })),
      ),
    };
    const check = await client.POST("/api/v1/procedures/check", {
      body: { actor: user, item_id: id(999), replay },
    });
    hit.add("checkProcedure");
    expect(C.ProcedureCheck.parse(check.data)).toMatchObject({
      record: { k: 5, n: 5 },
      decision: { decision: "deny", policy_id: "engram/promote/membership" },
    });
    const admit = await client.POST("/api/v1/procedures/admit", {
      body: { actor: user, item_id: id(999), to: "person:dana", replay },
    });
    hit.add("admitProcedure");
    expect(admit.response.status).toBe(200);
    expect(C.GateResponse.parse(admit.data).event).toMatchObject({
      op: "promote",
      decision: "deny",
      policy_id: "engram/promote/membership",
    });
  });

  // Card E8.20: the three routes the CLI's machine-only operations gained.
  it("exportSubject: the subject's own bundle and its report; anyone else is 400", async () => {
    const { client } = testWorkspace();
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    const { data, response } = await client.POST("/api/v1/export/subject", {
      body: { actor: dana, subject: "person:dana" },
    });
    hit.add("exportSubject");
    expect(response.status).toBe(200);
    const body = C.ExportSubjectResponse.parse(data);
    expect(body.bundle.rows.map((r) => r.item.content)).toEqual(["fact 1"]);
    expect(body.bundle.exported_by).toBe("person:dana");
    expect(body.report).toMatchObject({ subject: "person:dana", items: { total: 1 } });
    const other = await client.POST("/api/v1/export/subject", {
      body: { actor: dana, subject: "person:eve" },
    });
    expect(other.response.status).toBe(400);
    expect(other.error).toMatchObject({ error: { code: "invalid_call" } });
  });

  it("erase: a user-sourced member offboards; the events by seq and rule only; no store is 503", async () => {
    const { client } = testWorkspace({ store: true });
    const user = { ...dana, source: "user" as const };
    await client.POST("/api/v1/items", { body: { actor: user, item: itemFor(1) } });
    const { data, response } = await client.POST("/api/v1/erase", {
      body: { actor: user, person: "person:dana" },
    });
    hit.add("erase");
    expect(response.status).toBe(200);
    const body = C.EraseResponse.parse(data);
    expect(body.report).toMatchObject({ decision: "allow", person: "person:dana" });
    expect((body.report.erased as { items: string[] }).items).toEqual([id(501)]);
    for (const e of body.report.events as Record<string, unknown>[])
      expect(Object.keys(e).sort()).toEqual(["decision", "id", "op", "policy_id", "seq"]);
    expect(body.statement).toBeNull();
    const none = testWorkspace();
    const refused = await none.client.POST("/api/v1/erase", {
      body: { actor: user, person: "person:dana" },
    });
    expect(refused.response.status).toBe(503);
  });

  it("auditExport: the statement for the caller as viewer, unsigned; a log with no chain is 400", async () => {
    const { client, db } = testWorkspace();
    keepLogChain(db);
    await client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(1) },
    });
    const window = { from: "2026-01-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z" };
    const { data, response } = await client.POST("/api/v1/audit/export", {
      body: { actor: dana, ...window },
    });
    hit.add("auditExport");
    expect(response.status).toBe(200);
    const { statement } = C.AuditExportResponse.parse(data);
    expect(statement).toMatchObject({
      predicate: { reach: { whole_log: false, level: "person" }, oracle: null },
    });
    const unchained = testWorkspace();
    const refused = await unchained.client.POST("/api/v1/audit/export", {
      body: { actor: dana, ...window },
    });
    expect(refused.response.status).toBe(400);
    expect(refused.error).toMatchObject({
      error: { code: "broken_chain", message: expect.stringMatching(/does not verify/) },
    });
  });

  it("twinAskPerson, twinAsks and answerAsk: a question waits in its owner's queue, is answered with a granted note, and the asker reads it (card TW16)", async () => {
    const medium = loadPreset("medium");
    const policy = {
      ...medium,
      approval: {
        routes: [{ scope: "person" as const, approvers: ["owner"], expires_after: 86_400 }],
      },
    };
    const { client } = testWorkspace({ policy });
    const asker = { ...eve, source: "user" as const };
    const owner = { ...dana, source: "user" as const };
    const sent = await client.POST("/api/v1/twin/ask-person", {
      body: { actor: asker, person: "person:dana", question: "When does the freeze start?" },
    });
    hit.add("twinAskPerson");
    expect(sent.response.status).toBe(200);
    const opened = C.AskPersonResponse.parse(sent.data);
    expect(opened.decision).toBe("allow");
    const askId = opened.ask_id as string;
    const queue = C.ApprovalsResponse.parse(
      (await client.POST("/api/v1/approvals", { body: { actor: owner } })).data,
    );
    expect(queue.requests.find((r) => r.item_id === askId)?.ask).toEqual({
      asker: eve.id,
      question: "When does the freeze start?",
      held: null,
    });
    const answered = await client.POST("/api/v1/approvals/answer", {
      body: { actor: owner, ask_id: askId, note: "On the 15th.", expires: "2027-01-01T00:00:00Z" },
    });
    hit.add("answerAsk");
    const done = C.AnswerAskResponse.parse(answered.data);
    expect(done.outcome).toBe("answered");
    const listed = await client.POST("/api/v1/twin/asks", { body: { actor: asker } });
    hit.add("twinAsks");
    const asks = C.AsksResponse.parse(listed.data).asks;
    expect(asks.map((a) => [a.ask_id, a.state, a.answer?.item_id])).toEqual([
      [askId, "answered", done.answer_id],
    ]);
    const read = await client.POST("/api/v1/read/{itemId}", {
      params: { path: { itemId: done.answer_id as string } },
      body: { actor: asker },
    });
    expect(JSON.stringify(read.data)).toContain("On the 15th.");
    // A malformed answer, a note and an item at once, is 400 with no event.
    const both = await client.POST("/api/v1/approvals/answer", {
      body: { actor: owner, ask_id: askId, note: "x", item_id: askId },
    });
    expect(both.response.status).toBe(400);
  });

  it("twinHoldMark, twinHoldMarks, twinHeld, twinHeldEdit, twinHeldRelease, twinDelivered and twinHoldUnmark: an answer held for its owner, edited, released and delivered as text (card TW18)", async () => {
    const medium = loadPreset("medium");
    const policy = {
      ...medium,
      approval: {
        routes: [{ scope: "person" as const, approvers: ["owner"], expires_after: 86_400 }],
      },
    };
    const { client } = testWorkspace({ policy });
    const owner = { ...dana, source: "user" as const };
    const asker = { ...eve, source: "user" as const };
    const shared = itemFor(46, {
      content: "the deploy freeze starts on 20 December",
      grants: [{ to: eve.id, class: "semantic", mode: "read", expires: "2027-03-01T00:00:00Z" }],
    });
    await client.POST("/api/v1/items", { body: { actor: owner, item: shared } });

    const marked = await client.POST("/api/v1/twin/hold/mark", {
      body: { actor: owner, all: true },
    });
    hit.add("twinHoldMark");
    expect(marked.response.status).toBe(200);
    const mark = C.HoldMarkResponse.parse(marked.data);
    expect(mark.decision, mark.message).toBe("allow");
    const marks = await client.POST("/api/v1/twin/hold/marks", { body: { actor: owner } });
    hit.add("twinHoldMarks");
    expect(C.HoldMarksResponse.parse(marks.data).marks.map((m) => m.target)).toEqual(["all"]);

    const asked = C.TwinAskResponse.parse(
      (
        await client.POST("/api/v1/twin/ask", {
          body: { actor: asker, person: "person:dana", question: "When is the deploy freeze?" },
        })
      ).data,
    );
    const answered = C.TwinAnswerResponse.parse(
      (
        await client.POST("/api/v1/twin/answer", {
          body: {
            actor: { ...dana, source: "model" as const },
            read_id: asked.evidence.read_id,
            reply: { answer: `Dana's twin: the freeze starts on 20 December [${shared.id}].` },
            model: "scripted/scripted-1",
          },
        })
      ).data,
    );
    expect(answered.outcome).toBe("held");
    const itemId = answered.item_id as string;

    const held = await client.POST("/api/v1/twin/held", { body: { actor: owner } });
    hit.add("twinHeld");
    expect(held.response.status).toBe(200);
    expect(C.HeldAnswersResponse.parse(held.data).held).toMatchObject([
      { item_id: itemId, asker: eve.id, state: "pending", may_decide: true },
    ]);
    const edited = await client.POST("/api/v1/twin/held/edit", {
      body: {
        actor: owner,
        item_id: itemId,
        reply: { answer: `Dana's twin: the freeze begins on 20 December [${shared.id}].` },
        reviewed_version: 1,
      },
    });
    hit.add("twinHeldEdit");
    expect(edited.response.status).toBe(200);
    const edit = C.HoldActResponse.parse(edited.data);
    expect(edit.outcome, edit.message).toBe("edited");
    // The owner's own words are hers.
    expect(edit.event.item?.provenance.kind).toBe("user");
    const released = await client.POST("/api/v1/twin/held/release", {
      body: { actor: owner, item_id: itemId, reviewed_version: 2 },
    });
    hit.add("twinHeldRelease");
    expect(released.response.status).toBe(200);
    const release = C.HoldActResponse.parse(released.data);
    expect(release.outcome, release.message).toBe("released");

    const delivered = await client.POST("/api/v1/twin/delivered", { body: { actor: asker } });
    hit.add("twinDelivered");
    expect(delivered.response.status).toBe(200);
    const deliveries = C.TwinDeliveriesResponse.parse(delivered.data).deliveries;
    expect(deliveries.map((d) => [d.state, d.text])).toEqual([
      ["released", release.delivered?.text],
    ]);
    expect(JSON.stringify(deliveries)).not.toContain(itemId);

    const unmarked = await client.POST("/api/v1/twin/hold/unmark", {
      body: { actor: owner, mark_id: mark.mark?.id as string },
    });
    hit.add("twinHoldUnmark");
    expect(unmarked.response.status).toBe(200);
    expect(C.HoldMarkResponse.parse(unmarked.data).decision).toBe("allow");
    // A mark naming two targets is 400 with no event.
    const both = await client.POST("/api/v1/twin/hold/mark", {
      body: { actor: owner, all: true, facet: "expertise" },
    });
    expect(both.response.status).toBe(400);
  });

  it("every route of the table was hit above", () => {
    expect([...hit].sort()).toEqual(ROUTES.map((r) => r.id).sort());
  });
});

describe("the OpenAPI document", () => {
  const doc = openApiDocument() as {
    openapi: string;
    paths: Record<string, Record<string, { operationId: string }>>;
    components: { schemas: Record<string, unknown> };
  };

  it("is OpenAPI 3.1 and has every route of the table, under its method and id", () => {
    expect(doc.openapi).toBe("3.1.0");
    for (const r of ROUTES)
      expect(doc.paths[`${API_PREFIX}${r.path}`]?.[r.method]?.operationId).toBe(r.id);
    const operations = Object.values(doc.paths).flatMap((p) => Object.keys(p));
    expect(operations).toHaveLength(ROUTES.length);
  });

  it("names core's contracts as sdk/schema does", () => {
    for (const name of [
      "MemoryItem",
      "MemoryEvent",
      "Policy",
      "Grant",
      "Explanation",
      "LintFinding",
      "JsonValue",
    ])
      expect(doc.components.schemas[name]).toBeDefined();
  });

  it("has no dangling reference", () => {
    const refs = JSON.stringify(doc).match(/#\/components\/schemas\/(\w+)/g) ?? [];
    for (const ref of refs)
      expect(doc.components.schemas[ref.split("/").pop() ?? ""]).toBeDefined();
  });
});
