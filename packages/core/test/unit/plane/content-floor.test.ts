// Card TW61: the two pure helpers of the content floor (plane/write.ts),
// `contentFloor` over a real log and `withContentFloor` on its own, and the
// opaque refusal, which must say nothing of an item's history.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { appendEvent } from "../../../src/events.ts";
import { itemById } from "../../../src/items.ts";
import { contentFloor, withContentFloor } from "../../../src/plane/write.ts";
import type { Actor } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { twinProfile } from "../../../src/twin/profile.ts";
import { fresh, id } from "./helpers.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const PERSON = "person:dana";
const dana: Actor = { id: PERSON, level: "person", memberships: [PERSON], source: "user" };
const agent: Actor = { ...dana, source: "model" };
const lee: Actor = {
  id: "person:lee",
  level: "person",
  memberships: ["person:lee"],
  source: "user",
};
const AT = ["2026-12-01T09:00:00Z", "2026-12-01T10:00:00Z", "2026-12-01T11:00:00Z"] as const;
const TEA = "Dana likes green tea in the afternoon.";
const COFFEE = "I drink coffee, thanks.";

const note = (over: Partial<MemoryItem> = {}) =>
  ({
    id: id(1),
    class: "semantic",
    scope: PERSON,
    owner: PERSON,
    content: TEA,
    provenance: {
      kind: "model",
      ref: "session/1",
      hash: `sha256:${"0".repeat(64)}`,
      actor: PERSON,
      model: "scripted/agent",
    },
    confidence: 0.8,
    valid_from: "2026-11-30T09:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
    ...over,
  }) as MemoryItem;

const next = (env: ReturnType<typeof fresh>, over: Partial<MemoryItem> = {}) => {
  const held = itemById(env.db, id(1)) as MemoryItem;
  return { ...held, version: held.version + 1, ...over } as MemoryItem;
};

describe("contentFloor", () => {
  test("null for an id never written, and for content no version held", async () => {
    const env = fresh(TWIN);
    expect(contentFloor(env.db, id(1), TEA)).toBeNull();
    await env.plane.write(agent, note(), AT[0]);
    expect(contentFloor(env.db, id(1), COFFEE)).toBeNull();
  });

  test("the first version that held the words, by the words form; a later version holding them again is not it", async () => {
    const env = fresh(TWIN);
    await env.plane.write(agent, note(), AT[0]);
    await env.plane.write(dana, next(env, { content: COFFEE }), AT[1]);
    await env.plane.write(agent, next(env, { content: TEA, confidence: 0.6 }), AT[2]);
    // Case, spacing and punctuation aside: the agent's version 1 said them first.
    expect(contentFloor(env.db, id(1), `  ${TEA.toUpperCase().replace(".", "!")} `)).toEqual({
      kind: "model",
      item: id(1),
      version: 1,
      seq: 0,
      actor: PERSON,
      model: "scripted/agent",
    });
    expect(contentFloor(env.db, id(1), COFFEE)).toMatchObject({ kind: "user", version: 2 });
  });

  test("an item the lineage names counts, transitively, only where the writer may read it", async () => {
    const env = fresh(TWIN);
    await env.plane.write(agent, note(), AT[0]);
    const child = { ...note(), id: id(2), content: COFFEE, lineage: [id(1)] } as MemoryItem;
    await env.plane.write(
      dana,
      { ...child, provenance: { ...child.provenance, kind: "user" } },
      AT[1],
    );
    // id(3) names id(2), which names id(1), the agent's.
    expect(contentFloor(env.db, id(3), TEA, [id(2)])).toMatchObject({ item: id(1), kind: "model" });
    expect(contentFloor(env.db, id(3), TEA, [id(2)], () => false)).toBeNull();
    // A lineage entry naming no item is passed over.
    expect(contentFloor(env.db, id(3), TEA, ["docs/a.md"])).toBeNull();
  });

  test("a version a withdrawal took back is not read", () => {
    const env = fresh(TWIN);
    const base = {
      ts: AT[0],
      op: "write" as const,
      item_id: id(1),
      actor: PERSON,
      scope_from: null,
      scope_to: PERSON,
      decision: "allow" as const,
      schema_version: 1 as const,
    };
    const adopted = appendEvent(env.db, {
      ...base,
      id: id(801),
      reason: "adopted from store fake",
      policy_id: "engram/adopt/import",
      item: note({ provenance: { ...note().provenance, kind: "import" } }),
    });
    expect(contentFloor(env.db, id(1), TEA)).toMatchObject({ kind: "import" });
    appendEvent(env.db, {
      ...base,
      id: id(802),
      ts: AT[1],
      reason: `the store write failed; nothing changed the item since, and it did not exist before, so this withdraws the adoption at event ${adopted.id} and retires the adopted item`,
      policy_id: "engram/adopt/withdrawn",
      item: note({
        status: "retired",
        version: 2,
        provenance: { ...note().provenance, kind: "user" },
      }),
    });
    // The withdrawal's own version holds the content at user, the adoption is gone.
    expect(contentFloor(env.db, id(1), TEA)).toMatchObject({ kind: "user", version: 2 });
  });
});

describe("withContentFloor", () => {
  const floor = {
    kind: "model" as const,
    item: id(1),
    version: 3,
    seq: 7,
    actor: "person:x",
    model: "scripted/agent",
  };
  const user = note({ provenance: { ...note().provenance, kind: "user", actor: PERSON } });

  test("no floor, or one no less trusted than the kind set, changes nothing", () => {
    expect(withContentFloor(user, "n", null)).toEqual([user, "n"]);
    expect(withContentFloor(user, "n", undefined)).toEqual([user, "n"]);
    expect(withContentFloor(user, "n", { ...floor, kind: "user" })).toEqual([user, "n"]);
    const external = note({ provenance: { ...note().provenance, kind: "external" } });
    expect(withContentFloor(external, "n", floor)).toEqual([external, "n"]);
  });

  test("a more trusted kind is lowered to the floor, its actor and model named; the note says why, without content", () => {
    const [it, note2] = withContentFloor(user, "provenance set by the plane", floor);
    expect(it.provenance).toMatchObject({
      kind: "model",
      actor: "person:x",
      model: "scripted/agent",
    });
    expect(it.content).toBe(user.content);
    expect(note2).toMatch(
      /^provenance set by the plane; provenance kind model kept: these words were first recorded on this item as model content by version 3 \(actor person:x\)/,
    );
    expect(note2).toMatch(/not at user \(card TW61, ADR 0004\); next: /);
    expect(note2).not.toContain(TEA);
    // The writer's ref stays; another item named by lineage is named as such.
    expect(it.provenance.ref).toBe(user.provenance.ref);
    const [, viaLineage] = withContentFloor(user, "n", { ...floor, item: id(9) });
    expect(viaLineage).toMatch(
      /on an item this item's lineage names as model content by version 3 of item/,
    );
  });

  test("a floor to a kind that is not a model's names no model, whatever the writer sent", () => {
    const sent = note({
      provenance: { ...note().provenance, kind: "user", model: "scripted/agent" },
    });
    const [it] = withContentFloor(sent, "n", { ...floor, kind: "import", model: undefined });
    expect(it.provenance.kind).toBe("import");
    expect(it.provenance.model).toBeUndefined();
    // A model floor with no model of its own keeps the writer's.
    const [m] = withContentFloor(sent, "n", { ...floor, model: undefined });
    expect(m.provenance.model).toBe("scripted/agent");
  });
});

describe("the opaque refusal", () => {
  test("a writer who may not read the item's scope learns nothing of its history", async () => {
    const env = fresh(TWIN);
    await env.plane.write(agent, note(), AT[0]);
    const w = await env.plane.write(lee, next(env, { scope: "person:lee", owner: lee.id }), AT[1]);
    expect(w.event.decision).toBe("deny");
    expect(w.event.reason).not.toMatch(/card TW61|first recorded/);
  });
});

// Card TW6's profile reads a fact's standing from its kind: before card TW61
// the person's re-save of her agent's guess showed it as "confirmed".
describe("the twin profile (card TW6)", () => {
  test("a guess the person saves again, unchanged, stays guessed; her own words are confirmed", async () => {
    const env = fresh(TWIN);
    const record = { facet: "preferences", key: "name", value: "Danny" };
    await env.plane.write(agent, note({ content: record }), AT[0]);
    const again = await env.plane.write(dana, next(env), AT[1]);
    expect(again.item?.provenance.kind).toBe("model");
    const p = await twinProfile(env.plane, dana, PERSON, { at: AT[1] });
    expect(p.facets.preferences.guessed.map((e) => e.item_id)).toEqual([id(1)]);
    expect(p.facets.preferences.confirmed).toEqual([]);
    await env.plane.write(dana, next(env, { content: { ...record, value: "Dana" } }), AT[2]);
    const mine = await twinProfile(env.plane, dana, PERSON, { at: AT[2] });
    expect(mine.facets.preferences.confirmed.map((e) => e.item_id)).toEqual([id(1)]);
  });
});

// Card TW31's export classes a row by its kind: before card TW61 the
// person's re-save of her agent's text exported as "provided".
describe("the portable export (card TW31)", () => {
  test("a guess the person saves again, unchanged, exports as inferred and stays out of a portable bundle", async () => {
    const env = fresh(TWIN);
    await env.plane.write(agent, note(), AT[0]);
    await env.plane.write(dana, next(env), AT[1]);
    const all = await env.plane.export(dana, AT[2]);
    expect(all.rows.map((r) => [r.item.id, r.portability])).toEqual([[id(1), "inferred"]]);
    const portable = await env.plane.export(dana, AT[2], { portable: true });
    expect(portable.rows).toEqual([]);
  });
});
