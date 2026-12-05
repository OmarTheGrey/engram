// Card TW7's acceptance test: keyed slots, a preference replaces its
// predecessor (ADR 0063, decisions 5 and 11). A profile fact's slot is its
// person (the owner), its scope, its facet and its key. Through the real
// Plane under the twin profile with a fixed clock:
//
// - Dana's keyed write closes her earlier fact of the same slot at the new
//   fact's start (card L6's close), each step its own allowed event with a
//   reason, and a read at a past valid_at still finds the old value;
// - a model's guess in the slot is closed by her write with no lineage link,
//   so her new fact can be granted while the guess never can;
// - a model's proposal for an occupied slot is a candidate that closes
//   nothing, and the profile shows it waiting, with what it would replace;
// - a co-holder's write, and an agent's, close nothing;
// - identical content is no new statement: nothing is written (a success,
//   no event, since the review fix pass);
// - the cases card L6 sends to review refuse the keyed write, each with one
//   deny event naming the case;
// - a list-valued key keeps several facts open, and closes only one named.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { type Actor, InvalidCallError } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { createPlane, type Plane, type PlaneDeps } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { MemoryEvent, MemoryItem } from "../../../src/schema.ts";
import { readTwinProfile } from "../../../src/twin/profile.ts";
import {
  cardinalityOf,
  type FactWritten,
  SLOT_REVIEW_ID,
  writeFact,
} from "../../../src/twin/slots.ts";

const PROFILE = new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url);
const ID = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const OCT = "2026-10-01T09:00:00Z";
const MID_OCT = "2026-10-15T09:00:00Z";
const NOV = "2026-11-01T09:00:00Z";
const DEC = "2026-12-05T10:00:00Z";
const LATER = "2026-12-06T10:00:00Z";

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "role:lead", "team:x"],
  source: "user",
};
/** Dana's agent: the same principal, source model (ADR 0060). */
const AGENT: Actor = { ...DANA, source: "model" };
/** Sam, Dana's co-holder of role:lead. */
const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam", "role:lead"],
  source: "user",
};

const MEETINGS = (value: string | string[]) => ({
  facet: "preferences" as const,
  key: "meetings",
  value,
});
const SKILLS = (value: string) => ({ facet: "expertise" as const, key: "work_skills", value });

function twin(): { plane: Plane; deps: PlaneDeps } {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy: parsePolicy(readFileSync(PROFILE, "utf8"), "twin.yaml"),
    newId: () => ID(++n),
  };
  return { plane: createPlane(deps), deps };
}

/** The items of the projection Plane.read returns to `actor` at `at`, validity judged at `validAt`. */
async function readIds(plane: Plane, actor: Actor, at: string, validAt?: string) {
  const r = await plane.read(actor, {
    at,
    ...(validAt === undefined ? {} : { valid_at: validAt }),
  });
  return r.items.map((i) => i.id).sort();
}

const landed = (w: FactWritten) => {
  expect(w.event?.decision, w.event?.reason).toBe("allow");
  expect(w.item).not.toBeNull();
  return w.item as MemoryItem;
};

/** No reason names a fact's key or value: a reason may be exported where content may not. */
function reasonsKeepContent(events: readonly MemoryEvent[], words: readonly string[]) {
  for (const e of events) for (const w of words) expect(e.reason).not.toContain(w);
}

describe("a keyed write by the person supersedes the slot's open fact", () => {
  test("Dana's new preference closes her earlier one at its start, each step an allowed, explained event", async () => {
    const { plane, deps } = twin();
    const first = landed(await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, OCT));
    const w = await writeFact(deps, DANA, { fact: MEETINGS("afternoons only") }, NOV);
    expect(w.outcome).toBe("superseded");
    expect(w.slot).toEqual({
      person: DANA.id,
      scope: DANA.id,
      facet: "preferences",
      key: "meetings",
      cardinality: "single",
    });
    const next = landed(w);
    expect(next.valid_from).toBe(NOV);
    expect(next.lineage).toEqual([first.id]);
    expect(next.provenance.kind).toBe("user");
    expect(w.proposal.action).toBe("update");
    expect(w.proposal.replaces.map((r) => r.item_id)).toEqual([first.id]);

    expect(w.closes).toHaveLength(1);
    const [close] = w.closes;
    expect(close?.item_id).toBe(first.id);
    expect(close?.linked).toBe(true);
    expect(close?.event.decision, close?.event.reason).toBe("allow");
    expect(close?.item?.valid_to).toBe(NOV);
    expect(close?.item?.version).toBe(2);
    expect(close?.item?.status).toBe("active");
    // Each step names the other and the card; neither names the key or a value.
    expect(w.event?.reason).toContain(first.id);
    expect(w.event?.reason).toContain("card TW7");
    expect(close?.event.reason).toContain(next.id);
    expect(close?.event.reason).toContain("card TW7");
    reasonsKeepContent(
      [w.event as MemoryEvent, close?.event as MemoryEvent],
      ["meetings", "mornings", "afternoons"],
    );

    // The open profile holds the new value; October still holds the old one.
    expect(await readIds(plane, DANA, DEC)).toEqual([next.id]);
    expect(await readIds(plane, DANA, DEC, MID_OCT)).toEqual([first.id]);
    const { profile } = await readTwinProfile(plane, DANA, DANA.id, { at: DEC });
    expect(profile.facets.preferences.confirmed.map((e) => e.value)).toEqual(["afternoons only"]);
  });

  test("a model's guess in the slot is closed with no lineage link: her fact can be granted, the guess never", async () => {
    const { plane, deps } = twin();
    const guess = landed(
      await writeFact(deps, AGENT, { fact: MEETINGS("no meetings before ten") }, OCT),
    );
    expect(guess.provenance.kind).toBe("model");
    const w = await writeFact(deps, DANA, { fact: MEETINGS("no meetings before eleven") }, NOV);
    expect(w.outcome).toBe("superseded");
    const fact = landed(w);
    expect(fact.lineage).toEqual([]);
    expect(w.closes.map((c) => [c.item_id, c.linked, c.held])).toEqual([
      [guess.id, false, "model"],
    ]);
    expect(w.closes[0]?.event.decision).toBe("allow");
    // The link is recorded in the reasons instead.
    expect(w.event?.reason).toContain(guess.id);
    expect(w.closes[0]?.event.reason).toContain(fact.id);
    expect(w.closes[0]?.event.reason).toContain("model");

    const grant = {
      to: "person:sam",
      class: "semantic" as const,
      mode: "read" as const,
      expires: "2027-03-01T00:00:00Z",
    };
    const granted = await plane.changeGrants(DANA, fact.id, { add: [grant] }, DEC);
    expect(granted.decision, granted.event.reason).toBe("allow");
    const refused = await plane.changeGrants(DANA, guess.id, { add: [grant] }, DEC);
    expect(refused.decision).toBe("deny");
  });

  test("identical content is no new statement: nothing is written and no event, a success that names the fact", async () => {
    const { plane, deps } = twin();
    const first = landed(await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, OCT));
    const before = plane.events().length;
    const w = await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, NOV);
    expect(w.outcome).toBe("unchanged");
    expect(w.item).toBeNull();
    expect(w.closes).toEqual([]);
    // Review fix pass, finding 6: an unchanged value is a success with no event.
    expect(w.event).toBeNull();
    expect(w.message).toContain(first.id);
    expect(w.proposal.action).toBe("abort");
    expect(plane.events().length).toBe(before);
    expect(await readIds(plane, DANA, DEC)).toEqual([first.id]);
  });
});

describe("only the person's own user-sourced write supersedes", () => {
  test("an agent's write for an occupied slot is a candidate proposal (update) that closes nothing", async () => {
    const { plane, deps } = twin();
    const fact = landed(await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, OCT));
    const w = await writeFact(deps, AGENT, { fact: MEETINGS("afternoons") }, NOV);
    expect(w.outcome).toBe("proposed");
    const proposal = landed(w);
    expect(proposal.status).toBe("candidate");
    expect(proposal.provenance.kind).toBe("model");
    // It names what it would replace in its lineage, as card L6's path does.
    expect(proposal.lineage).toEqual([fact.id]);
    expect(w.closes).toEqual([]);
    expect(w.proposal.action).toBe("update");
    expect(w.proposal.replaces.map((r) => [r.item_id, r.version])).toEqual([[fact.id, 1]]);
    expect(await readIds(plane, DANA, DEC)).toEqual([fact.id]);

    // The profile shows it waiting for Dana, with what it would replace.
    const { profile } = await readTwinProfile(plane, DANA, DANA.id, { at: DEC });
    expect(profile.waiting?.map((e) => e.item_id)).toEqual([proposal.id]);
    expect(profile.waiting?.[0]?.proposal?.action).toBe("update");
    expect(profile.waiting?.[0]?.proposal?.replaces.map((r) => r.item_id)).toEqual([fact.id]);
  });

  test("an agent's write of what the slot holds is an abort, and into an empty slot an append, the twin's guess", async () => {
    const { deps } = twin();
    const fact = landed(await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, OCT));
    const same = await writeFact(deps, AGENT, { fact: MEETINGS("mornings") }, NOV);
    expect(same.outcome).toBe("unchanged");
    expect(same.proposal.action).toBe("abort");
    expect(same.proposal.same_as?.item_id).toBe(fact.id);
    expect(same.event).toBeNull();

    const empty = await writeFact(
      deps,
      AGENT,
      { fact: { facet: "tone", key: "sign_off", value: "Best, D." } },
      NOV,
    );
    expect(empty.outcome).toBe("appended");
    expect(empty.proposal.action).toBe("append");
    expect(landed(empty).status).toBe("active");
    expect(empty.item?.provenance.kind).toBe("model");
  });

  test("a co-holder's write of the same facet and key in a shared role scope is their own slot", async () => {
    const { plane, deps } = twin();
    const dana = landed(
      await writeFact(deps, DANA, { fact: MEETINGS("standup at nine"), scope: "role:lead" }, OCT),
    );
    const w = await writeFact(
      deps,
      SAM,
      { fact: MEETINGS("standup at ten"), scope: "role:lead" },
      NOV,
    );
    expect(w.outcome).toBe("appended");
    expect(w.slot.person).toBe(SAM.id);
    expect(w.closes).toEqual([]);
    const sam = landed(w);
    expect(await readIds(plane, DANA, DEC)).toEqual([dana.id, sam.id].sort());
  });
});

describe("the cases card L6 sends to review refuse the keyed write", () => {
  test("a second write at the same instant: the windows do not say which is newer", async () => {
    const { plane, deps } = twin();
    const first = landed(await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, OCT));
    const w = await writeFact(deps, DANA, { fact: MEETINGS("afternoons") }, OCT);
    expect(w.outcome).toBe("review");
    expect(w.item).toBeNull();
    expect(w.event?.decision).toBe("deny");
    expect(w.event?.policy_id).toBe(SLOT_REVIEW_ID);
    expect(w.event?.reason).toContain(first.id);
    expect(await readIds(plane, DANA, DEC)).toEqual([first.id]);
  });

  test("a backdated write before the open fact's start: the helper never ends the newer fact", async () => {
    const { deps } = twin();
    landed(await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, NOV));
    const w = await writeFact(deps, DANA, { fact: MEETINGS("afternoons"), valid_from: OCT }, DEC);
    expect(w.outcome).toBe("review");
    expect(w.event?.policy_id).toBe(SLOT_REVIEW_ID);
  });

  test("a bounded fact inside an open one: closing it would end it after the new one stops", async () => {
    const { deps } = twin();
    landed(await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, OCT));
    const w = await writeFact(
      deps,
      DANA,
      { fact: MEETINGS("none this week"), valid_to: "2026-11-08T09:00:00Z" },
      NOV,
    );
    expect(w.outcome).toBe("review");
    expect(w.event?.policy_id).toBe(SLOT_REVIEW_ID);
  });

  test("a new fact the gate holds as a candidate closes nothing", async () => {
    const { plane, deps } = twin();
    // The twin profile reviews every team write.
    const first = await writeFact(deps, DANA, { fact: MEETINGS("mornings"), scope: "team:x" }, OCT);
    expect(first.outcome).toBe("held");
    expect(first.item?.status).toBe("candidate");
    expect(first.closes).toEqual([]);
    expect(await readIds(plane, DANA, DEC)).toEqual([]);
  });
});

describe("a list-valued key keeps several facts", () => {
  test("two skills both stay open; replacing one names it", async () => {
    const { plane, deps } = twin();
    expect(cardinalityOf("expertise", "work_skills")).toBe("list");
    expect(cardinalityOf("preferences", "meetings")).toBe("single");
    const ts = landed(await writeFact(deps, DANA, { fact: SKILLS("TypeScript") }, OCT));
    const rust = await writeFact(deps, DANA, { fact: SKILLS("Rust") }, NOV);
    expect(rust.outcome).toBe("appended");
    expect(rust.closes).toEqual([]);
    const r = landed(rust);
    expect(await readIds(plane, DANA, DEC)).toEqual([ts.id, r.id].sort());

    const go = await writeFact(deps, DANA, { fact: SKILLS("Go"), replaces: [ts.id] }, DEC);
    expect(go.outcome).toBe("superseded");
    expect(go.closes.map((c) => c.item_id)).toEqual([ts.id]);
    expect(await readIds(plane, DANA, LATER)).toEqual([r.id, landed(go).id].sort());
  });

  test("replacing an id that is no open fact of the slot is refused before the log is touched", async () => {
    const { plane, deps } = twin();
    const before = plane.events().length;
    await expect(
      writeFact(deps, DANA, { fact: SKILLS("Go"), replaces: [ID(4242)] }, OCT),
    ).rejects.toBeInstanceOf(InvalidCallError);
    expect(plane.events().length).toBe(before);
  });
});
