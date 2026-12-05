// Card E2.15 of the second absorb plan: provenance holds across rewrites,
// closes and imports. Real Plane over the fake adapter.
//
// (a) Finding E14-F3: no grant is added or widened on an item any allowed
// version of which, or of the item it was promoted from, held model,
// compaction or external content (ADR 0021, decision D4). Dana's agent
// writes a person item; Dana rewrites it in her own words, or saves the
// agent's words again, as a user; a grant on it, in that write or in a grant
// change after, is refused under engram/grant/held-untrusted, one deny event
// with its reason, and Sam reads nothing.
//
// (b) Card E9.8's finding: Plane.write caps every `import`-sourced write at
// the least trusted of the kind the item claims, the kind the plane holds
// for its id, and `import`, so a credential held at `import` cannot raise a
// row (or an agent's item) above what it claims.
//
// (c) Card L6's finding: a close, a rewrite that changes only valid_to,
// keeps the item's provenance; the closer is the event's actor, and the gate
// still judges the close at the closer's own kind.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { allEvents } from "../../../src/events.ts";
import { itemById } from "../../../src/items.ts";
import { GRANT_HELD_UNTRUSTED_ID, heldUntrustedRefusal } from "../../../src/plane/write.ts";
import type { Actor } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import { DOWNGRADE_ID } from "../../../src/policy/trust.ts";
import type { Grant, MemoryItem } from "../../../src/schema.ts";
import { closedVersion } from "../../../src/supersede.ts";
import { fresh, id, item, testPolicy } from "./helpers.ts";

const PROFILE = new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url);
const twin = () => parsePolicy(readFileSync(PROFILE, "utf8"), "twin.yaml");

const AT = "2026-11-19T10:00:00Z";
const LATER = "2026-11-19T11:00:00Z";
const END = "2026-11-19T10:30:00Z";
const UNTIL = "2026-12-19T00:00:00Z";
const PERSON = "person:dana";
const ROLE = "role:release";
const dana: Actor = { id: PERSON, level: "person", memberships: [PERSON, ROLE], source: "user" };
/** Dana's agent: her principal, with the harness's source model. */
const agent: Actor = { ...dana, source: "model" };
const lee: Actor = {
  id: "person:lee",
  level: "person",
  memberships: ["person:lee", ROLE],
  source: "user",
};
const sam: Actor = { id: "person:sam", level: "person", memberships: ["person:sam"] };
const toSam: Grant = { to: sam.id, class: "semantic", mode: "read", expires: UNTIL };

const note = (n: number, over: Partial<MemoryItem> = {}) =>
  item(n, {
    scope: PERSON,
    owner: PERSON,
    content: `the agent's note ${n}`,
    provenance: {
      kind: "user",
      ref: "doc/1",
      hash: `sha256:${"0".repeat(64)}`,
      actor: PERSON,
    },
    valid_from: "2026-11-01T00:00:00Z",
    ...over,
  } as Partial<MemoryItem>);

/** Dana's person item 1, written by her agent, then rewritten by Dana as `rewrite` gives it. */
async function agentThenDana(rewrite: (agents: MemoryItem) => MemoryItem) {
  const env = fresh(twin());
  const first = await env.plane.write(agent, note(1), AT);
  expect(first.event.decision).toBe("allow");
  expect(first.item?.provenance.kind).toBe("model");
  const held = itemById(env.db, id(1)) as MemoryItem;
  const again = await env.plane.write(dana, rewrite(held), LATER);
  return { ...env, again };
}

const samReads = async (env: ReturnType<typeof fresh>) =>
  (await env.plane.read(sam, { at: LATER })).items.map((i) => i.id);

describe("(a) no grant on an item that held untrusted content (finding E14-F3)", () => {
  test("a rewrite in Dana's own words carrying a grant is refused, one deny event with its reason", async () => {
    const env = await agentThenDana(
      (held) =>
        ({
          ...held,
          content: "Dana's own words",
          grants: [toSam],
          version: held.version + 1,
        }) as MemoryItem,
    );
    expect(env.again.event).toMatchObject({
      op: "write",
      decision: "deny",
      policy_id: GRANT_HELD_UNTRUSTED_ID,
      item_id: id(1),
    });
    expect(env.again.event.reason).toMatch(/held model content/);
    expect(env.again.item).toBeNull();
    // The refusal reaches no store and changes nothing.
    expect(itemById(env.db, id(1))).toMatchObject({ version: 1, grants: [] });
    expect(await samReads(env)).toEqual([]);
    // checkWrite reports the same decision, appending nothing.
    const held = itemById(env.db, id(1)) as MemoryItem;
    const before = allEvents(env.db).length;
    const check = await env.plane.checkWrite(
      dana,
      { ...held, content: "Dana's own words", grants: [toSam], version: 2 } as MemoryItem,
      LATER,
    );
    expect(check).toMatchObject({ decision: "deny", policy_id: GRANT_HELD_UNTRUSTED_ID });
    expect(allEvents(env.db)).toHaveLength(before);
  });

  test("a rewrite, then a grant change: the rewrite lands, the grant change is refused", async () => {
    const env = await agentThenDana(
      (held) =>
        ({
          ...held,
          content: "Dana's own words",
          version: held.version + 1,
        }) as MemoryItem,
    );
    expect(env.again.event.decision).toBe("allow");
    expect(env.again.item?.provenance.kind).toBe("user");
    const change = await env.plane.changeGrants(dana, id(1), { add: [toSam] }, LATER);
    expect(change.decision).toBe("deny");
    expect(change.event).toMatchObject({ op: "update", policy_id: GRANT_HELD_UNTRUSTED_ID });
    expect(change.event.reason).toMatch(/held model content/);
    expect(itemById(env.db, id(1))?.grants).toEqual([]);
    expect(await samReads(env)).toEqual([]);
  });

  // Since card TW61 the re-save no longer raises the item: identical content
  // keeps the least trusted kind recorded for it, so the item is still
  // model and the grant change is refused as on any model item
  // (engram/write/grant, ADR 0004 decision D4), before the held-untrusted
  // rule is reached. Before card TW61 the re-save recorded user and this
  // test expected engram/grant/held-untrusted.
  test("the agent's words saved again by Dana, then a grant change: refused", async () => {
    const env = await agentThenDana((held) => ({ ...held, version: held.version + 1 }));
    expect(env.again.event.decision).toBe("allow");
    expect(env.again.item?.provenance.kind).toBe("model");
    const change = await env.plane.changeGrants(dana, id(1), { add: [toSam] }, LATER);
    expect(change.event.decision).toBe("deny");
    expect(change.event.policy_id).toBe("engram/write/grant");
    expect(await samReads(env)).toEqual([]);
  });

  test("a promotion's new version of a once-held item takes no grant", async () => {
    const env = await agentThenDana(
      (held) => ({ ...held, content: "Dana's own words", version: held.version + 1 }) as MemoryItem,
    );
    const hr: Actor = {
      id: "person:hr",
      level: "person",
      memberships: [PERSON, ROLE],
      source: "user",
    };
    const promoted = await env.plane.promote(hr, id(1), ROLE, LATER, { review: true });
    expect(promoted.event.decision).toBe("allow");
    const made = promoted.item as MemoryItem;
    expect(made.id).not.toBe(id(1));
    expect(made.lineage[0]).toBe(id(1));
    const change = await env.plane.changeGrants(
      dana,
      made.id,
      { add: [{ ...toSam, class: made.class }] },
      LATER,
    );
    expect(change.event).toMatchObject({ decision: "deny", policy_id: GRANT_HELD_UNTRUSTED_ID });
  });

  test("a successor naming the agent's item in its lineage takes no grant, on its first write or after", async () => {
    const env = fresh(twin());
    await env.plane.write(agent, note(1), AT);
    const successor = note(2, { content: "Dana's own words", lineage: [id(1)] });
    const first = await env.plane.write(
      dana,
      { ...successor, grants: [toSam] } as MemoryItem,
      LATER,
    );
    expect(first.event).toMatchObject({ decision: "deny", policy_id: GRANT_HELD_UNTRUSTED_ID });
    const plain = await env.plane.write(dana, successor, LATER);
    expect(plain.event.decision).toBe("allow");
    const change = await env.plane.changeGrants(dana, id(2), { add: [toSam] }, LATER);
    expect(change.event.policy_id).toBe(GRANT_HELD_UNTRUSTED_ID);
    // A copy under a new id with no lineage is the stated limit: it starts clean.
    const copy = await env.plane.write(dana, note(3, { grants: [toSam] }), LATER);
    expect(copy.event.decision).toBe("allow");
  });

  test("a class change of a held item carrying a grant counts as an added grant (a log from before the card)", async () => {
    const env = fresh(twin());
    await env.plane.write(agent, note(1), AT);
    const held = itemById(env.db, id(1)) as MemoryItem;
    // Such an item carries a grant only on a log the plane wrote before card E2.15.
    const legacy = { ...held, grants: [toSam] } as MemoryItem;
    const reclassed = { ...legacy, class: "episodic" } as MemoryItem;
    expect(heldUntrustedRefusal(env.db, legacy, reclassed)?.policy_id).toBe(
      GRANT_HELD_UNTRUSTED_ID,
    );
    // Keeping the class and the grants adds nothing: no refusal.
    expect(heldUntrustedRefusal(env.db, legacy, legacy)).toBeNull();
  });

  test("controls: Dana's own item takes a grant; a held item may lose a grant or be rewritten without one", async () => {
    const env = fresh(twin());
    const own = await env.plane.write(dana, note(2, { content: "Dana's fact" }), AT);
    expect(own.event.decision).toBe("allow");
    const granted = await env.plane.write(
      dana,
      { ...(own.item as MemoryItem), grants: [toSam], version: 2 },
      LATER,
    );
    expect(granted.event.decision).toBe("allow");
    expect(await samReads(env)).toEqual([id(2)]);
    // A held item rewritten without a grant lands, as before.
    await env.plane.write(agent, note(1), AT);
    const held = itemById(env.db, id(1)) as MemoryItem;
    const rewritten = await env.plane.write(
      dana,
      { ...held, content: "Dana's own words", version: 2 } as MemoryItem,
      LATER,
    );
    expect(rewritten.event.decision).toBe("allow");
  });
});

describe("(b) the import cap in Plane.write (card E9.8's finding)", () => {
  /** An `import`-sourced actor, as a credential held at import binds it. */
  const importer: Actor = { ...dana, id: `import:${dana.id}`, source: "import" };

  test("a row claiming model is recorded model; one claiming user is recorded import", async () => {
    const env = fresh(twin());
    const model = await env.plane.write(
      importer,
      note(1, {
        provenance: { ...note(1).provenance, kind: "model", model: "faux/m1" },
        status: "candidate",
      }),
      AT,
    );
    expect(model.event.decision).toBe("allow");
    expect(model.item?.provenance).toMatchObject({ kind: "model", actor: importer.id });
    expect(model.event.reason).toMatch(/capped/);
    const user = await env.plane.write(importer, note(2, { status: "candidate" }), AT);
    expect(user.item?.provenance).toMatchObject({ kind: "import", actor: importer.id });
  });

  test("a rewrite of an agent's model item by an import key stays model", async () => {
    const env = fresh(twin());
    await env.plane.write(agent, note(1), AT);
    const held = itemById(env.db, id(1)) as MemoryItem;
    const rewrite = await env.plane.write(
      { ...importer, id: dana.id },
      { ...held, provenance: { ...held.provenance, kind: "user" }, version: 2 },
      LATER,
    );
    expect(rewrite.event.decision).toBe("allow");
    expect(rewrite.item?.provenance.kind).toBe("model");
  });

  test("a model row aimed at the role is refused as model content, not admitted as import", async () => {
    const env = fresh(twin());
    const out = await env.plane.write(
      importer,
      note(3, {
        scope: ROLE,
        provenance: { ...note(3).provenance, kind: "model" },
        status: "candidate",
      }),
      AT,
    );
    expect(out.event.decision).toBe("deny");
    expect(out.event.reason).toMatch(/source model/);
  });
});

describe("(c) a close keeps the item's provenance (card L6's finding)", () => {
  const close = (held: MemoryItem) =>
    closedVersion(held, {
      item_id: held.id,
      action: "close",
      relation: "finishedBy",
      valid_to: END,
      reason: "test",
    });

  test("the agent's close of Dana's own fact keeps kind user and Dana as its actor", async () => {
    const env = fresh(twin());
    await env.plane.write(dana, note(1, { content: "Dana's fact" }), AT);
    const held = itemById(env.db, id(1)) as MemoryItem;
    const out = await env.plane.write(agent, close(held), LATER);
    expect(out.event).toMatchObject({ decision: "allow", actor: agent.id });
    expect(out.event.reason).toMatch(/provenance kept/);
    expect(itemById(env.db, id(1))).toMatchObject({
      valid_to: END,
      version: 2,
      provenance: held.provenance,
    });
  });

  test("a co-holder's close of the owner's role fact: the closer is the event's actor, the provenance the owner's", async () => {
    const env = fresh(twin());
    await env.plane.write(dana, note(4, { scope: ROLE, content: "The train leaves at 3." }), AT);
    const held = itemById(env.db, id(4)) as MemoryItem;
    const toolLee: Actor = { ...lee, source: "tool" };
    const out = await env.plane.write(toolLee, close(held), LATER);
    expect(out.event).toMatchObject({ decision: "allow", actor: lee.id });
    expect(out.item?.provenance).toEqual(held.provenance);
  });

  test("the gate still judges a close at the closer's kind: a downgrade under protect_trusted", async () => {
    const env = fresh(testPolicy({ trust: { protect_trusted: "on" } }));
    const omar: Actor = { id: "person:omar", level: "person", memberships: ["team:platform"] };
    await env.plane.write({ ...omar, source: "user" }, item(1), AT);
    const held = itemById(env.db, id(1)) as MemoryItem;
    const out = await env.plane.write(
      { id: "person:ana", level: "person", memberships: ["team:platform"], source: "model" },
      close(held),
      LATER,
    );
    expect(out.event).toMatchObject({ decision: "deny", policy_id: DOWNGRADE_ID });
    expect(itemById(env.db, id(1))).toMatchObject({ version: 1, valid_to: null });
  });

  test("a close the gate lands as a candidate is a new candidate at the closer's provenance", async () => {
    const env = fresh(twin());
    const TEAM = "team:platform";
    const owner: Actor = { ...dana, memberships: [PERSON, TEAM] };
    const other: Actor = { ...lee, memberships: ["person:lee", TEAM] };
    await env.plane.write(owner, note(5, { scope: TEAM, content: "A team fact." }), AT);
    const promoted = await env.plane.promote(other, id(5), TEAM, AT, { review: true });
    expect(promoted.event.decision).toBe("allow");
    const held = itemById(env.db, id(5)) as MemoryItem;
    expect(held.status).toBe("active");
    const out = await env.plane.write(other, close(held), LATER);
    expect(out.event.decision).toBe("allow");
    expect(out.item?.status).toBe("candidate");
    expect(out.item?.provenance).toMatchObject({ kind: "user", actor: other.id });
    expect(out.event.reason).not.toMatch(/provenance kept/);
  });

  test("an agent's reopen of a person's closed fact is recorded at the agent's kind", async () => {
    const env = fresh(twin());
    await env.plane.write(dana, note(1, { content: "Dana's fact" }), AT);
    await env.plane.write(dana, close(itemById(env.db, id(1)) as MemoryItem), AT);
    const closed = itemById(env.db, id(1)) as MemoryItem;
    expect(closed).toMatchObject({ valid_to: END, provenance: { kind: "user" } });
    const reopened = { ...closed, valid_to: null, version: closed.version + 1, store_ref: null };
    const out = await env.plane.write(agent, reopened as MemoryItem, LATER);
    expect(out.event.decision).toBe("allow");
    expect(out.item?.provenance.kind).toBe("model");
    expect(out.event.reason).not.toMatch(/provenance kept/);
    // So is a later end of a closed fact: it makes the item valid again where it was not.
    await env.plane.write(dana, note(2, { content: "Dana's other fact" }), AT);
    await env.plane.write(dana, close(itemById(env.db, id(2)) as MemoryItem), AT);
    const two = itemById(env.db, id(2)) as MemoryItem;
    const later = { ...two, valid_to: "2026-11-20T00:00:00Z", version: two.version + 1 };
    const extended = await env.plane.write(agent, later as MemoryItem, LATER);
    expect(extended.item?.provenance.kind).toBe("model");
  });

  test("a rewrite that changes more than valid_to takes the writer's provenance, as before", async () => {
    const env = fresh(twin());
    await env.plane.write(dana, note(1, { content: "Dana's fact" }), AT);
    const held = itemById(env.db, id(1)) as MemoryItem;
    const out = await env.plane.write(
      agent,
      { ...close(held), content: "the agent's words now" } as MemoryItem,
      LATER,
    );
    expect(out.item?.provenance.kind).toBe("model");
  });
});
