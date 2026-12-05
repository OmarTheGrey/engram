// Card TW6's acceptance test: the twin profile read (ADR 0063, decision 11).
// A profile fact is a semantic item whose content is the record
// {facet, key, value}; twinProfile reads through Plane.read as the caller,
// under the twin profile with a fixed clock, and returns the person's facts
// by facet, the confirmed (user, import, document, tool) apart from the
// guessed (model), each with its id, kind, validity and the rule that
// admitted it, within a size budget. A colleague sees only the facts granted
// to it, in an answer of the same shape whether the rest exist or not; an
// item with no valid facet still reads, by class; every exclusion is
// explained to the owner by reason, and to anyone else by nothing that tells
// an ungranted fact exists.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { type Actor, InvalidCallError } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { createPlane, type Plane } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { Grant, MemoryItem } from "../../../src/schema.ts";
import { type TwinProfile, twinProfile } from "../../../src/twin/profile.ts";

const PROFILE = new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url);
const AT = "2026-12-05T10:00:00Z";
const ID = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const SAM: Actor = { id: "person:sam", level: "person", memberships: ["person:sam"] };
const TO_SAM: Grant = {
  to: "person:sam",
  class: "semantic",
  mode: "read",
  expires: "2027-03-01T00:00:00Z",
};

type Kind = "user" | "import" | "tool" | "model";

interface Seed {
  n: number;
  kind: Kind;
  content: MemoryItem["content"];
  cls?: "semantic" | "episodic";
  granted?: boolean;
  validFrom?: string;
}

// Dana's person scope: facts across facets of every confirmed kind and one
// guess, one string item and one record with an unknown facet.
const NAME: Seed = {
  n: 1,
  kind: "user",
  content: { facet: "identity", key: "name", value: "Dana Ruiz" },
};
const SKILLS: Seed = {
  n: 2,
  kind: "user",
  content: { facet: "expertise", key: "work_skills", value: ["TypeScript", "Postgres"] },
  granted: true,
};
const TITLE: Seed = {
  n: 3,
  kind: "import",
  content: { facet: "employment", key: "title", value: "Staff engineer" },
};
const PROJECT: Seed = {
  n: 4,
  kind: "tool",
  content: { facet: "projects", key: "current", value: "the billing migration" },
};
const MEETINGS: Seed = {
  n: 5,
  kind: "model",
  content: { facet: "preferences", key: "meetings", value: "no meetings before ten" },
};
const MUG: Seed = {
  n: 6,
  kind: "user",
  content: "Dana keeps a blue mug on her desk.",
  granted: true,
};
const HOBBY: Seed = {
  n: 7,
  kind: "user",
  content: { facet: "hobbies", key: "sport", value: "climbing" },
};
const ALL = [NAME, SKILLS, TITLE, PROJECT, MEETINGS, MUG, HOBBY];
const GRANTED = ALL.filter((s) => s.granted === true);

function itemOf(s: Seed): MemoryItem {
  return {
    id: ID(s.n),
    class: s.cls ?? "semantic",
    scope: "person:dana",
    owner: DANA.id,
    content: s.content,
    provenance: { kind: s.kind, ref: "fixture", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
    confidence: 0.9,
    valid_from: s.validFrom ?? "2026-11-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: s.granted === true ? [TO_SAM] : [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

/** A plane under the twin profile holding `seeds`, each written by Dana as its kind. */
async function twinWith(seeds: Seed[]): Promise<Plane> {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const plane = createPlane({
    db,
    adapter: createFakeAdapter(),
    policy: parsePolicy(readFileSync(PROFILE, "utf8"), "twin.yaml"),
    newId: () => ID(900_000 + ++n),
  });
  for (const s of seeds) {
    const written = await plane.write({ ...DANA, source: s.kind }, itemOf(s), AT);
    expect(written.event.decision, `seed ${s.n}: ${written.event.reason}`).toBe("allow");
    expect(written.item?.status, `seed ${s.n}`).toBe("active");
  }
  return plane;
}

/** The ids of every fact and unfaceted item the profile lists. */
function listed(p: TwinProfile): string[] {
  const facts = Object.values(p.facets).flatMap((f) => [
    ...f.confirmed,
    ...f.guessed,
    ...f.external,
  ]);
  const other = Object.values(p.unfaceted).flat();
  return [...facts, ...other].map((e) => e.item_id).sort();
}

/** The answer without the id of the read that made it, which differs per read. */
const shape = (p: TwinProfile) => ({ ...p, read_id: "<read>" });

describe("twinProfile: the owner's profile", () => {
  test("lists every fact by facet, confirmed apart from guessed, each with id, kind, validity and rule", async () => {
    const plane = await twinWith(ALL);
    const p = await twinProfile(plane, DANA, "person:dana", { at: AT });
    expect(p.person).toBe("person:dana");
    expect(p.reader).toBe("person:dana");
    expect(Object.keys(p.facets)).toEqual([
      "identity",
      "expertise",
      "projects",
      "people",
      "decisions",
      "preferences",
      "tone",
      "boundaries",
      "employment",
    ]);
    expect(p.facets.identity.confirmed).toEqual([
      expect.objectContaining({
        item_id: ID(1),
        kind: "user",
        standing: "confirmed",
        key: "name",
        value: "Dana Ruiz",
        valid_from: "2026-11-01T00:00:00Z",
        valid_to: null,
        policy_id: "profile.twin/read/person",
      }),
    ]);
    expect(p.facets.expertise.confirmed.map((e) => e.item_id)).toEqual([ID(2)]);
    expect(p.facets.employment.confirmed).toEqual([
      expect.objectContaining({ item_id: ID(3), kind: "import", value: "Staff engineer" }),
    ]);
    expect(p.facets.projects.confirmed).toEqual([
      expect.objectContaining({ item_id: ID(4), kind: "tool" }),
    ]);
    // The twin's guess is apart from every confirmed fact.
    expect(p.facets.preferences.confirmed).toEqual([]);
    expect(p.facets.preferences.guessed).toEqual([
      expect.objectContaining({ item_id: ID(5), kind: "model", standing: "guessed" }),
    ]);
    expect(p.facets.people).toEqual({ confirmed: [], adopted: [], guessed: [], external: [] });
  });

  test("lists an item with no valid facet apart, by class, with why it is not a fact", async () => {
    const plane = await twinWith(ALL);
    const p = await twinProfile(plane, DANA, "person:dana", { at: AT });
    expect(p.unfaceted.semantic.map((e) => e.item_id).sort()).toEqual([ID(6), ID(7)]);
    const mug = p.unfaceted.semantic.find((e) => e.item_id === ID(6));
    expect(mug).toMatchObject({
      class: "semantic",
      kind: "user",
      standing: "confirmed",
      content: MUG.content,
      policy_id: "profile.twin/read/person",
    });
    expect(mug?.problem).toMatch(/not a record/);
    expect(p.unfaceted.semantic.find((e) => e.item_id === ID(7))?.problem).toMatch(/hobbies/);
    expect(p.unfaceted.episodic).toEqual([]);
    expect(p.unfaceted.procedural).toEqual([]);
  });

  test("is one read through Plane.read, explained under its read id", async () => {
    const plane = await twinWith(ALL);
    const before = plane.events().length;
    const p = await twinProfile(plane, DANA, "person:dana", { at: AT });
    const after = plane.events();
    expect(after).toHaveLength(before + 1);
    expect(after.at(-1)).toMatchObject({ id: p.read_id, op: "read", actor: DANA.id });
    const explained = await plane.explain(DANA, p.read_id);
    expect(explained.map((e) => e.item_id).sort()).toEqual(listed(p));
  });

  test("leaves facts out over the budget in its order, and tells the owner how many and why", async () => {
    const plane = await twinWith(ALL);
    const whole = await twinProfile(plane, DANA, "person:dana", { at: AT });
    const name = whole.facets.identity.confirmed[0];
    const skills = whole.facets.expertise.confirmed[0];
    if (name === undefined || skills === undefined) throw new Error("fixture");
    // Room for the first two facts of the order: confirmed facts, by facet.
    const budget = name.chars + skills.chars;
    const cut = await twinProfile(plane, DANA, "person:dana", { at: AT, budget });
    expect(listed(cut)).toEqual([ID(1), ID(2)]);
    expect(cut.budget).toMatchObject({ unit: "characters", limit: budget, used: budget });
    expect(cut.budget.omitted).toBe(5);
    // Each left out item is named to its owner with the reason, in the order.
    expect(cut.budget.left_out?.map((l) => l.item_id)).toEqual([ID(4), ID(3), ID(5), ID(6), ID(7)]);
    for (const l of cut.budget.left_out ?? []) expect(l.reason).toMatch(/budget/);
    expect(whole.budget.omitted).toBe(0);
    expect(whole.budget.left_out).toEqual([]);
  });

  test("refuses a person that is not a person scope, and a budget that is not a positive integer", async () => {
    const plane = await twinWith([]);
    await expect(twinProfile(plane, DANA, "team:x", { at: AT })).rejects.toThrow(InvalidCallError);
    await expect(twinProfile(plane, DANA, "person:dana", { at: AT, budget: 0 })).rejects.toThrow(
      InvalidCallError,
    );
  });
});

describe("twinProfile: a colleague's profile of the person", () => {
  test("a colleague sees exactly the facts granted to it, admitted by the grant", async () => {
    const plane = await twinWith(ALL);
    const p = await twinProfile(plane, SAM, "person:dana", { at: AT });
    expect(listed(p)).toEqual(GRANTED.map((s) => ID(s.n)).sort());
    expect(p.facets.expertise.confirmed).toEqual([
      expect.objectContaining({ item_id: ID(2), kind: "user", grants_used: [expect.any(String)] }),
    ]);
    expect(p.facets.expertise.confirmed[0]?.policy_id).toMatch(/grant/);
    expect(p.unfaceted.semantic.map((e) => e.item_id)).toEqual([ID(6)]);
  });

  test("gets the same answer whether the ungranted facts exist or not", async () => {
    const full = await twinProfile(await twinWith(ALL), SAM, "person:dana", { at: AT });
    const only = await twinProfile(await twinWith(GRANTED), SAM, "person:dana", { at: AT });
    expect(shape(full)).toEqual(shape(only));
    // Nothing in it names an ungranted fact.
    const text = JSON.stringify(full);
    for (const s of ALL.filter((x) => x.granted !== true)) expect(text).not.toContain(ID(s.n));
  });

  test("over the budget a colleague is told how many of its own facts were left out, and no ids: only the owner is", async () => {
    const tight = { at: AT, budget: 10 };
    const full = await twinProfile(await twinWith(ALL), SAM, "person:dana", tight);
    const only = await twinProfile(await twinWith(GRANTED), SAM, "person:dana", tight);
    // Card TW6's review fix pass: the count is of the reader's own admitted facts, shown to all.
    expect(full.budget.omitted).toBe(GRANTED.length);
    expect(full.budget.left_out).toBeNull();
    expect(shape(full)).toEqual(shape(only));
  });

  test("asking about a person with nothing shared answers as asking about no one", async () => {
    const plane = await twinWith(ALL);
    const nobody = await twinProfile(plane, SAM, "person:nobody", { at: AT });
    const dana = await twinProfile(
      await twinWith(ALL.filter((s) => s.granted !== true)),
      SAM,
      "person:dana",
      {
        at: AT,
      },
    );
    expect(listed(nobody)).toEqual([]);
    expect({ ...shape(dana), person: "<p>" }).toEqual({ ...shape(nobody), person: "<p>" });
  });
});
