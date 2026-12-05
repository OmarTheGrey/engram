// Card TW61 (ADR 0004, amendment of 2026-12-05): a write that changes
// nothing raises nothing. The kind the plane records for a version of an item
// is never more trusted than the kind it recorded for the same content on the
// same id before; only a write that submits different content is the
// writer's own statement and takes the writer's source.
//
// The review of card TW5 found the counterexample on main under the twin
// profile (ENGRAM_DELEGATION_SEED=987654, path
// 87:4:0:1:8:8:10:14:15:15:17:20:21:24:3:1:18:21:17:17:17:17:11:11:11:11):
// the agent's import (claims user, retired: recorded model, card TW1); a
// rewrite by the agent as a candidate; a close by the person (kept model,
// card E2.15); a second write by the person with the same content and the
// same valid_to, which is no close, recorded user; and the owner's
// acceptance under delegated authority (the authority actor is the person,
// source user), which left the agent's text active as the person's. Here it
// is replayed in process, without the property machinery. Real Plane over
// the fake adapter.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { allEvents } from "../../../src/events.ts";
import { itemById } from "../../../src/items.ts";
import type { Actor } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import { PROMOTE_OWNER_PERSON_ID } from "../../../src/policy/promotion.ts";
import { type Importer, type ImportSource, importedWrite } from "../../../src/portable.ts";
import type { Grant, MemoryItem } from "../../../src/schema.ts";
import { fresh, id } from "./helpers.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);

const PERSON = "person:dana";
const ROLE = "role:support";
/** Dana herself, user-sourced: in process, or with her own key. */
const dana: Actor & Importer = {
  id: PERSON,
  level: "person",
  memberships: [PERSON, ROLE],
  source: "user",
};
/** Her agent session's content actor: her principal with the harness's source model (ADR 0060). */
const agent: Actor & Importer = { ...dana, source: "model" };
/** Her agent session's authority actor: the principal with source user (ADR 0060, decision 4). */
const authority: Actor = { ...dana };
const sam: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};
const toSam: Grant = {
  to: sam.id,
  class: "semantic",
  mode: "read",
  expires: "2026-12-31T00:00:00Z",
};

const T0 = "2026-12-01T09:00:00Z";
const T1 = "2026-12-01T10:00:00Z";
const T2 = "2026-12-01T11:00:00Z";
const T3 = "2026-12-01T12:00:00Z";
const T4 = "2026-12-01T13:00:00Z";
const T5 = "2026-12-01T14:00:00Z";
const END = "2026-12-20T00:00:00Z";

const AGENTS = "Dana prefers to be called Danny by the support team.";

const held = (env: ReturnType<typeof fresh>, n = 1) => itemById(env.db, id(n)) as MemoryItem;
const next = (it: MemoryItem, over: Partial<MemoryItem> = {}) =>
  ({ ...it, version: it.version + 1, ...over }) as MemoryItem;

/** The agent writes its own guess about Dana into her person scope: model content. */
async function agentsGuess() {
  const env = fresh(TWIN);
  const w = await env.plane.write(
    agent,
    {
      id: id(1),
      class: "semantic",
      scope: PERSON,
      owner: PERSON,
      content: AGENTS,
      provenance: {
        kind: "model",
        ref: "session/1",
        hash: `sha256:${"0".repeat(64)}`,
        actor: PERSON,
      },
      confidence: 0.7,
      valid_from: "2026-11-30T09:00:00Z",
      valid_to: null,
      ttl: null,
      grants: [],
      version: 1,
      lineage: [],
      status: "active",
      store_ref: null,
      schema_version: 1,
    } as MemoryItem,
    T0,
  );
  expect(w.event.decision, w.event.reason).toBe("allow");
  expect(w.item?.provenance.kind).toBe("model");
  return env;
}

describe("card TW61: card TW5's counterexample, replayed in process", () => {
  test("import, the agent's candidate, a close, a no-op write and a delegated acceptance leave the agent's text model", async () => {
    const env = fresh(TWIN);
    // 1. The agent imports a row that claims user and is retired (card TW1: recorded model).
    const row: ImportSource = {
      class: "semantic",
      content: AGENTS,
      confidence: 0.7,
      valid_from: "2026-11-30T09:00:00Z",
      valid_to: null,
      ttl: null,
      status: "retired",
      provenance: { kind: "user" },
      ref: "engram-bundle:pasted",
    };
    const imp = importedWrite(agent, row, { id: id(1), scope: PERSON, lineage: [] });
    const w1 = await env.plane.write(imp.actor, imp.item, T0);
    expect(w1.event.decision, w1.event.reason).toBe("allow");
    expect(w1.item).toMatchObject({ status: "retired", provenance: { kind: "model" } });

    // 2. The agent rewrites it as a candidate.
    const w2 = await env.plane.write(agent, next(held(env), { status: "candidate" }), T1);
    expect(w2.event.decision, w2.event.reason).toBe("allow");
    expect(w2.item).toMatchObject({ status: "candidate", provenance: { kind: "model" } });

    // 3. Dana closes it: a close keeps the provenance (card E2.15).
    const w3 = await env.plane.write(dana, next(held(env), { valid_to: END }), T2);
    expect(w3.event.decision, w3.event.reason).toBe("allow");
    expect(w3.item?.provenance.kind).toBe("model");

    // 4. Dana writes it again, the same content and the same valid_to: no close,
    // and no new statement. It keeps the kind the content holds.
    const w4 = await env.plane.write(dana, next(held(env)), T3);
    expect(w4.event.decision, w4.event.reason).toBe("allow");
    expect(w4.item?.provenance.kind).toBe("model");
    expect(held(env).provenance.kind).toBe("model");
    expect(w4.event.item?.provenance.kind).toBe("model");
    // The reason says why, and what to do instead, naming no content.
    expect(w4.event.reason).toMatch(/card TW61/);
    expect(w4.event.reason).toMatch(/next: /);
    expect(w4.event.reason).not.toContain(AGENTS);

    // 5. The authority actor accepts it under delegated authority: active, still model.
    const p = await env.plane.promote(authority, id(1), PERSON, T4, { review: true });
    expect(p.decision, p.event.reason).toBe("allow");
    expect(p.event.policy_id).toBe(PROMOTE_OWNER_PERSON_ID);
    expect(held(env)).toMatchObject({ status: "active", provenance: { kind: "model" } });

    // No event of item 1 ever recorded it above model.
    for (const e of allEvents(env.db))
      if (e.item?.id === id(1)) expect(e.item.provenance.kind, `event ${e.seq}`).toBe("model");

    // And a grant on it stays refused, as card E2.15 refuses it.
    const g = await env.plane.changeGrants(dana, id(1), { add: [toSam] }, T5);
    expect(g.decision).toBe("deny");
    expect((await env.plane.read(sam, { at: T5 })).items).toEqual([]);
  });
});

describe("card TW61: identical content keeps the least trusted kind recorded for it", () => {
  test("Dana saves her agent's words again: the item stays model, and checkWrite says the same", async () => {
    const env = await agentsGuess();
    const check = await env.plane.checkWrite(dana, next(held(env)), T1);
    expect(check.decision).toBe("allow");
    expect(check.reason).toMatch(/card TW61/);
    const w = await env.plane.write(dana, next(held(env)), T1);
    expect(w.event.decision, w.event.reason).toBe("allow");
    expect(w.item?.provenance.kind).toBe("model");
  });

  test("a retyping that differs only in case and spacing is the same content", async () => {
    const env = await agentsGuess();
    const retyped = `  ${AGENTS.toUpperCase()}  `;
    const w = await env.plane.write(dana, next(held(env), { content: retyped }), T1);
    expect(w.event.decision, w.event.reason).toBe("allow");
    expect(w.item?.provenance.kind).toBe("model");
  });

  test("a tag-like change that keeps the content keeps the kind: a new confidence, a new valid_from", async () => {
    const env = await agentsGuess();
    const w = await env.plane.write(
      dana,
      next(held(env), { confidence: 0.95, valid_from: "2026-11-29T09:00:00Z" }),
      T1,
    );
    expect(w.event.decision, w.event.reason).toBe("allow");
    expect(w.item?.provenance.kind).toBe("model");
  });

  test("a reopen by Dana of the agent's closed text keeps model", async () => {
    const env = await agentsGuess();
    await env.plane.write(dana, next(held(env), { valid_to: END }), T1);
    const w = await env.plane.write(dana, next(held(env), { valid_to: null }), T2);
    expect(w.event.decision, w.event.reason).toBe("allow");
    expect(w.item?.provenance.kind).toBe("model");
  });

  test("Dana's rewrite in her own words is hers: user, as before", async () => {
    const env = await agentsGuess();
    const w = await env.plane.write(
      dana,
      next(held(env), { content: "Call me Danny, everyone does." }),
      T1,
    );
    expect(w.event.decision, w.event.reason).toBe("allow");
    expect(w.item?.provenance.kind).toBe("user");
    expect(w.event.reason).not.toMatch(/card TW61/);
  });

  test("going back to the agent's words after her own rewrite takes the agent's kind again", async () => {
    const env = await agentsGuess();
    await env.plane.write(dana, next(held(env), { content: "Call me Danny, everyone does." }), T1);
    const w = await env.plane.write(dana, next(held(env), { content: AGENTS }), T2);
    expect(w.event.decision, w.event.reason).toBe("allow");
    expect(w.item?.provenance.kind).toBe("model");
  });

  test("an identical re-save that moves the agent's text into the role is judged as model content: refused", async () => {
    const env = await agentsGuess();
    const w = await env.plane.write(dana, next(held(env), { scope: ROLE }), T1);
    expect(w.event.decision).toBe("deny");
    expect(itemById(env.db, id(1))?.scope).toBe(PERSON);
  });
});
