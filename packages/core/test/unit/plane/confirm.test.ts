// Card TW8 (ADR 0063, decision 5; ADR 0067): the person confirms, and a guess
// becomes the person's own statement. Plane.confirm is the owner's
// user-sourced write of a proposal's words as a new item, the proposal
// retired, the link kept in the statement's own event (its provenance ref
// and its reason; ADR 0067: a projection, no side table), never in lineage,
// so the guess's model content does not
// reach the statement and card E2.15's rule (engram/grant/held-untrusted)
// still refuses every grant of the guess. A model-sourced actor never
// confirms. Since card TW62 a delegated one confirms for its person on a
// plan naming the guess and its version, its act named as the agent's,
// unless the policy closes it (`confirmation.delegated: off`, absent from
// every registered preset). Real Plane over the fake adapter, under the twin
// profile.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { allEvents } from "../../../src/events.ts";
import { itemById } from "../../../src/items.ts";
import {
  contentKindProblem,
  floorProblem,
  priorVersion,
  protectionProblem,
} from "../../../src/oracle.ts";
import {
  CONFIRM_DELEGATED_ID,
  CONFIRM_NOT_A_GUESS_ID,
  CONFIRM_OWNER_ID,
  CONFIRM_SOURCE_ID,
  CONFIRM_UNKNOWN_ID,
  confirmationOf,
  confirmationsOf,
} from "../../../src/plane/confirm.ts";
import { GRANT_HELD_UNTRUSTED_ID } from "../../../src/plane/write.ts";
import type { Actor } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import {
  clause,
  DELEGATED_PLAN_ID,
  DELEGATED_STALE_ID,
  plans,
} from "../../../src/policy/person-acts.ts";
import type { Grant, MemoryEvent, MemoryItem, Policy } from "../../../src/schema.ts";
import { twinProfile } from "../../../src/twin/profile.ts";
import { writeFact } from "../../../src/twin/slots.ts";
import { fresh, id } from "./helpers.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
/** The twin profile with delegated confirmation turned on (card TW39's option, built here). */
const DELEGATING: Policy = { ...TWIN, confirmation: { delegated: "on" } };
/** The twin profile with delegated confirmation closed (card TW62: absent is open). */
const CLOSED: Policy = { ...TWIN, confirmation: { delegated: "off" } };
/** The twin profile with both trust options on, so invariant 8's two readings are judged. */
const TRUSTING: Policy = { ...TWIN, trust: { unattested_floor: "on", protect_trusted: "on" } };

const PERSON = "person:dana";
const ROLE = "role:support";
/** Dana herself, user-sourced. */
const dana: Actor = { id: PERSON, level: "person", memberships: [PERSON, ROLE], source: "user" };
/** Her agent session's content actor (ADR 0060): her principal, source model. */
const agent: Actor = { ...dana, source: "model" };
/** Her agent session's authority actor: the principal, source user (ADR 0060, decision 4). */
const authority: Actor = { ...dana };
/** HR, a member of Dana's scope who is not its owner. */
const hr: Actor = { id: "person:hr", level: "person", memberships: [PERSON, ROLE], source: "user" };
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

const GUESS = "Dana prefers written status updates to meetings.";

/** The agent's guess about Dana in her person scope: model content. */
function guess(n: number, over: Partial<MemoryItem> = {}): MemoryItem {
  return {
    id: id(n),
    class: "semantic",
    scope: PERSON,
    owner: PERSON,
    content: GUESS,
    provenance: {
      kind: "model",
      ref: "session/1",
      hash: `sha256:${"0".repeat(64)}`,
      actor: PERSON,
      model: "scripted/agent",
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
    ...over,
  } as MemoryItem;
}

async function withGuess(policy: Policy = TWIN) {
  const env = fresh(policy);
  const w = await env.plane.write(agent, guess(1), T0);
  expect(w.event.decision, w.event.reason).toBe("allow");
  expect(w.item?.provenance.kind).toBe("model");
  return env;
}

/** Every link the log records, by its confirmer: the projection, no table. */
const rows = (env: ReturnType<typeof fresh>) => confirmationsOf(env.db, PERSON);

describe("card TW8: the person confirms a guess", () => {
  test("Dana's confirmation is a new user item with the same words, the guess retired, the link in its event, no lineage", async () => {
    const env = await withGuess();
    const before = allEvents(env.db).length;
    const c = await env.plane.confirm(dana, id(1), T1);
    expect(c.decision, c.message).toBe("allow");
    expect(c.outcome).toBe("confirmed");
    const stated = c.item as MemoryItem;
    expect(stated.id).not.toBe(id(1));
    expect(stated.content).toBe(GUESS);
    expect(stated.provenance.kind).toBe("user");
    expect(stated.provenance.actor).toBe(PERSON);
    expect(stated.owner).toBe(PERSON);
    expect(stated.scope).toBe(PERSON);
    expect(stated.status).toBe("active");
    expect(stated.lineage).toEqual([]);
    expect(stated.grants).toEqual([]);
    // The statement's event names the guess, and says the link is not lineage.
    const event = c.event as MemoryEvent;
    expect(event.op).toBe("write");
    expect(event.item?.id).toBe(stated.id);
    expect(event.reason).toContain(id(1));
    expect(event.reason).toMatch(/not lineage|never in lineage|not in lineage/);
    // The guess is retired, its provenance kept (model, the agent's).
    const retired = itemById(env.db, id(1)) as MemoryItem;
    expect(retired.status).toBe("retired");
    expect(retired.provenance.kind).toBe("model");
    expect(c.retired?.decision).toBe("allow");
    expect(c.retired?.reason).toContain(stated.id);
    // Two events: the statement and the guess's retirement.
    expect(allEvents(env.db).length).toBe(before + 2);
    // The link: read back from the statement's event, one per confirmation.
    expect(stated.provenance.ref).toContain(`#confirms=${id(1)}`);
    expect(rows(env)).toEqual([
      {
        item_id: stated.id,
        proposal_id: id(1),
        person: PERSON,
        scope: PERSON,
        seq: event.seq,
        confirmed_at: event.ts,
        delegated: false,
        asked: null,
      },
    ]);
    expect(confirmationOf(env.db, stated.id)).toEqual(rows(env)[0]);
    // The guess itself is no confirmation.
    expect(confirmationOf(env.db, id(1))).toBeUndefined();
    expect(c.link).toMatchObject({ item_id: stated.id, proposal_id: id(1) });
  });

  test("the confirmed fact can be granted to Sam, who then reads it; the guess cannot be granted, before or after", async () => {
    const env = await withGuess();
    const refused = await env.plane.changeGrants(dana, id(1), { add: [toSam] }, T1);
    expect(refused.decision).toBe("deny");
    const c = await env.plane.confirm(dana, id(1), T2);
    const stated = c.item as MemoryItem;
    const granted = await env.plane.changeGrants(dana, stated.id, { add: [toSam] }, T3);
    expect(granted.decision, granted.event.reason).toBe("allow");
    const read = await env.plane.read(sam, { at: T3 });
    expect(read.items.map((i) => i.id)).toEqual([stated.id]);
    // The guess still holds model content for good: no grant, even after.
    const after = await env.plane.changeGrants(dana, id(1), { add: [toSam] }, T3);
    expect(after.decision).toBe("deny");
    // And a write of the guess's id carrying a grant is refused: its words stay
    // model by card TW61's floor (the gate's grant rule), and it held model
    // content for good (card E2.15's rule), whichever is reached first.
    const g = itemById(env.db, id(1)) as MemoryItem;
    const w = await env.plane.write(
      dana,
      { ...g, version: g.version + 1, status: "active", grants: [toSam] } as MemoryItem,
      T3,
    );
    expect(w.event.decision).toBe("deny");
    expect([GRANT_HELD_UNTRUSTED_ID, "engram/write/grant"]).toContain(w.event.policy_id);
  });

  test("a confirmation by Dana's content actor (source model) is denied with its rule, and writes nothing", async () => {
    const env = await withGuess();
    const c = await env.plane.confirm(agent, id(1), T1);
    expect(c.decision).toBe("deny");
    expect(c.event?.policy_id).toBe(CONFIRM_SOURCE_ID);
    expect(c.event?.reason.length).toBeGreaterThan(0);
    expect(c.item).toBeNull();
    expect((itemById(env.db, id(1)) as MemoryItem).status).toBe("active");
    expect(rows(env)).toEqual([]);
  });

  test("a delegated confirmation is the agent's act for its person on a plan (card TW62); closed under confirmation.delegated off", async () => {
    const off = await withGuess(CLOSED);
    const denied = await off.plane.confirm(authority, id(1), T1, { delegated: true });
    expect(denied.decision).toBe("deny");
    expect(denied.event?.policy_id).toBe(CONFIRM_DELEGATED_ID);
    expect(denied.event?.reason).toContain("confirmation.delegated is off");
    expect(rows(off)).toEqual([]);

    for (const policy of [TWIN, DELEGATING]) {
      const open = await withGuess(policy);
      const unplanned = await open.plane.confirm(authority, id(1), T1, { delegated: true });
      expect(unplanned.event?.policy_id).toBe(DELEGATED_PLAN_ID);
      const stale = await open.plane.confirm(authority, id(1), T1, {
        delegated: true,
        plan: "confirm guess 0 v9 as the own statement of person:dana",
      });
      expect(stale.event?.policy_id).toBe(DELEGATED_STALE_ID);
      expect(rows(open)).toEqual([]);
      const plan = plans.confirm(itemById(open.db, id(1)) as MemoryItem);
      const allowed = await open.plane.confirm(authority, id(1), T1, { delegated: true, plan });
      expect(allowed.decision, allowed.message).toBe("allow");
      expect(allowed.item?.provenance.kind).toBe("user");
      expect(allowed.event?.reason).toContain(clause(PERSON, plan));
      expect(allowed.retired?.reason).toContain(clause(PERSON, plan));
      expect(rows(open)).toHaveLength(1);
      expect(rows(open)[0]).toMatchObject({ delegated: true });
      expect(confirmationOf(open.db, allowed.item?.id as string)?.delegated).toBe(true);
    }
    // A model-sourced actor still never confirms.
    const env = await withGuess(DELEGATING);
    const model = await env.plane.confirm(agent, id(1), T1, { delegated: true });
    expect(model.event?.policy_id).toBe(CONFIRM_SOURCE_ID);
  });

  test("a confirmation by anyone but the owner is denied: a member who is not the owner by its rule, anyone else as an unknown id", async () => {
    const env = await withGuess();
    const byHr = await env.plane.confirm(hr, id(1), T1);
    expect(byHr.event?.policy_id).toBe(CONFIRM_OWNER_ID);
    const bySam = await env.plane.confirm(sam, id(1), T1);
    const none = await env.plane.confirm(sam, id(777), T1);
    expect(bySam.event?.policy_id).toBe(CONFIRM_UNKNOWN_ID);
    expect(none.event?.policy_id).toBe(CONFIRM_UNKNOWN_ID);
    // Refused alike: the reason differs only by the id asked for.
    expect(bySam.event?.reason.replaceAll(id(1), "<id>")).toBe(
      none.event?.reason.replaceAll(id(777), "<id>"),
    );
    expect(bySam.event?.scope_to ?? null).toBeNull();
    expect(rows(env)).toEqual([]);
  });

  test("only a guess is confirmed: the person's own item is refused as no guess", async () => {
    const env = fresh(TWIN);
    await env.plane.write(
      dana,
      {
        ...guess(2),
        provenance: { ...guess(2).provenance, kind: "user", model: undefined },
      } as MemoryItem,
      T0,
    );
    const c = await env.plane.confirm(dana, id(2), T1);
    expect(c.event?.policy_id).toBe(CONFIRM_NOT_A_GUESS_ID);
  });

  test("a guess closed at its own start covers no time and is refused as no guess (found by the delegation property)", async () => {
    const env = await withGuess();
    const g = itemById(env.db, id(1)) as MemoryItem;
    const closed = await env.plane.write(
      dana,
      { ...g, version: g.version + 1, valid_to: g.valid_from } as MemoryItem,
      T1,
    );
    expect(closed.event.decision, closed.event.reason).toBe("allow");
    const c = await env.plane.confirm(dana, id(1), T2);
    expect(c.event?.policy_id).toBe(CONFIRM_NOT_A_GUESS_ID);
    expect(c.event?.reason).toContain("covers no time");
  });

  test("the person's portable export carries the statement as provided, its reason naming the guess, and leaves the guess out", async () => {
    const env = await withGuess();
    const c = await env.plane.confirm(dana, id(1), T1);
    const out = await env.plane.export(dana, T2, { portable: true });
    const row = out.rows.find((r) => r.item.id === c.item?.id);
    expect(row?.portability).toBe("provided");
    expect(row?.portability_reason).toContain(
      `confirmed by its person from the twin's guess ${id(1)}`,
    );
    expect(out.rows.map((r) => r.item.id)).not.toContain(id(1));
  });

  test("checkConfirm gives the decision confirm would give, and appends nothing", async () => {
    const env = await withGuess();
    const before = allEvents(env.db).length;
    expect((await env.plane.checkConfirm(agent, id(1), T1)).policy_id).toBe(CONFIRM_SOURCE_ID);
    expect(
      (await env.plane.checkConfirm(authority, id(1), T1, { delegated: true })).policy_id,
    ).toBe(DELEGATED_PLAN_ID);
    const closed = await withGuess(CLOSED);
    expect(
      (await closed.plane.checkConfirm(authority, id(1), T1, { delegated: true })).policy_id,
    ).toBe(CONFIRM_DELEGATED_ID);
    expect((await env.plane.checkConfirm(dana, id(1), T1)).decision).toBe("allow");
    expect(allEvents(env.db).length).toBe(before);
  });

  test("the eighth invariant still holds over a log of guesses, confirmations and refusals", async () => {
    const env = await withGuess(TRUSTING);
    await env.plane.write(agent, guess(3, { content: "Dana is on call on Fridays." }), T0);
    await env.plane.confirm(agent, id(1), T1);
    await env.plane.confirm(authority, id(3), T1, { delegated: true });
    const c = await env.plane.confirm(dana, id(1), T2);
    expect(c.decision).toBe("allow");
    await env.plane.confirm(dana, id(3), T3);
    const events = allEvents(env.db);
    const state = new Map<string, MemoryItem>();
    for (const [i, e] of events.entries()) {
      const before = priorVersion(state, e);
      // Every event here is by Dana's id: the first two are her agent's writes, the rest hers.
      const actor = i < 2 ? agent : dana;
      expect(floorProblem(TRUSTING, actor, e, before)).toBeUndefined();
      expect(protectionProblem(TRUSTING, actor, before, e)).toBeUndefined();
      expect(contentKindProblem(events.slice(0, i), e)).toBeUndefined();
      if (e.decision === "allow" && e.item) state.set(e.item.id, e.item);
    }
  });

  test("a profile fact the twin guessed, once confirmed, is confirmed in the profile, names the guess, and its slot holds one value", async () => {
    const env = fresh(TWIN);
    const g = await writeFact(
      env.deps,
      agent,
      { fact: { facet: "preferences", key: "updates", value: "written, weekly" } },
      T0,
    );
    expect(g.item?.provenance.kind).toBe("model");
    const guessId = g.item?.id as string;
    const before = await twinProfile(env.plane, dana, PERSON, { at: T1 });
    expect(before.facets.preferences.guessed.map((e) => e.item_id)).toEqual([guessId]);
    const c = await env.plane.confirm(dana, guessId, T1);
    expect(c.decision, c.message).toBe("allow");
    const after = await twinProfile(env.plane, dana, PERSON, { at: T2 });
    expect(after.facets.preferences.guessed).toEqual([]);
    expect(after.facets.preferences.confirmed.map((e) => e.item_id)).toEqual([c.item?.id]);
    expect(after.facets.preferences.confirmed[0]?.confirms).toEqual([guessId]);
    expect(after.facets.preferences.confirmed[0]?.value).toBe("written, weekly");
  });
});
