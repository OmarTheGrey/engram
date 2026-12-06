// The workload of card TW11's byte-for-byte case (its Guard): a run through
// the real Plane under the twin profile that sets no withhold and no pause.
// Its answers and events were written to withhold.golden.json by main's
// code, at origin/main 21f37396 (before card TW11 changed anything), with
// only this file present; the acceptance test runs it again on the card's
// code and compares the two byte for byte. It touches every caller of the
// read filter the card changes (a read with and without text, a by-id read,
// the twin profile, the scope list, who-can-read, explain-absent, the
// supersede plan, the scope diff, the lints, the timeline), as the owner, a
// grantee and another member of the owner's scope. It uses only what main
// exports, so the golden can be made again from any commit before the card.
import { readFileSync } from "node:fs";
import type { Actor } from "../../../src/actor.ts";
import { scopeDiff } from "../../../src/diff.ts";
import { currentItems } from "../../../src/events.ts";
import { accessTime } from "../../../src/plane/read.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { Grant, MemoryItem, Policy } from "../../../src/schema.ts";
import { planSupersession } from "../../../src/supersede.ts";
import { readTwinProfile } from "../../../src/twin/profile.ts";
import { visibleEvents } from "../../../src/visible.ts";
import { fresh, id, item } from "./helpers.ts";

export const TWIN: Policy = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);

export const T1 = "2026-11-10T09:00:00Z";
export const T2 = "2026-11-11T09:00:00Z";
export const T3 = "2026-11-20T09:00:00Z";
export const T4 = "2026-12-01T12:00:00Z";

/** Dana as herself, user-sourced, a member of her own scope and her team's. */
export const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:core"],
  source: "user",
};
/** Dana's agent: the same principal, source model (ADR 0060's content actor). */
export const danaAgent: Actor = { ...dana, source: "model" };
/** Sam, a colleague Dana grants items to. */
export const sam: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam", "team:core"],
  source: "user",
};
/** Hana, another person the harness makes a member of Dana's scope (as card TW5's HR is). */
export const hana: Actor = {
  id: "person:hana",
  level: "person",
  memberships: ["person:hana", "person:dana"],
  source: "user",
};

/** A read grant to Sam, for semantic items, until mid 2027. */
export const toSam: Grant = {
  to: "person:sam",
  class: "semantic",
  mode: "read",
  expires: "2027-06-01T00:00:00Z",
};

const mine = (n: number, content: MemoryItem["content"], over: Partial<MemoryItem> = {}) =>
  item(n, { scope: "person:dana", owner: "person:dana", content, ...over } as Parameters<
    typeof item
  >[1]);

/** Dana's items: a note, two facts of two facets, a newer note superseding the first, a team item. */
export const ITEMS = {
  note: 1,
  expertise: 2,
  preferences: 3,
  newer: 4,
  team: 5,
} as const;

/** Writes Dana's items and grants Sam the four in her person scope; returns the plane. */
export async function seeded(policy: Policy = TWIN) {
  const made = fresh(policy);
  const { plane } = made;
  const writes = [
    await plane.write(dana, mine(1, "Dana travels to Lisbon in May for the summit."), T1),
    await plane.write(
      dana,
      mine(2, { facet: "expertise", key: "databases", value: "Postgres tuning" }),
      T1,
    ),
    await plane.write(
      dana,
      mine(3, { facet: "preferences", key: "meetings", value: "mornings only" }),
      T1,
    ),
    await plane.write(
      dana,
      mine(4, "Dana travels to Lisbon in June for the summit.", {
        lineage: [id(1)],
        valid_from: "2026-10-02T00:00:00Z",
      }),
      T1,
    ),
    await plane.write(
      dana,
      item(5, {
        scope: "team:core",
        owner: "person:dana",
        content: "The core team ships Fridays.",
      }),
      T1,
    ),
  ];
  const grants = [];
  for (const n of [1, 2, 3, 4])
    grants.push(await plane.changeGrants(dana, id(n), { add: [toSam] }, T1));
  return { ...made, writes, grants };
}

/** Everything `who` is answered by every caller of the read filter, at `at`. */
export async function answersOf(made: Awaited<ReturnType<typeof seeded>>, who: Actor, at: string) {
  const { plane, db, policy } = made;
  const items = new Map(currentItems(db).map((i) => [i.id, i]));
  const view = { policy, at: accessTime(db, at), current: (i: string) => items.get(i) };
  return {
    read_text: await plane.read(who, { text: "Lisbon summit", at }),
    read_all: await plane.read(who, { at }),
    by_id: await plane.readById(who, id(1), { at }),
    by_id_fact: await plane.readById(who, id(2), { at }),
    by_id_unknown: await plane.readById(who, id(99), { at }),
    profile: await readTwinProfile(plane, who, "person:dana", { at }),
    scopes: await plane.listScopes(who, at),
    who_item: await plane.whoCanReadItem(who, id(1), at),
    who_unknown: await plane.whoCanReadItem(who, id(99), at),
    who_scope: await plane.whoCanRead(who, "person:dana", at),
    absent: await plane.explainAbsent(who, id(1), { text: "Lisbon", at }),
    absent_unknown: await plane.explainAbsent(who, id(99), { text: "Lisbon", at }),
    supersede: planSupersession(db, policy, who, id(4), at),
    diff: scopeDiff(db, policy, who, { scope: "person:dana", from: { at: T1 }, to: { at } }, at),
    lint: await plane.lint(who, at, "person:dana"),
    timeline: visibleEvents(who, plane.events(), view),
  };
}

/** The workload: Dana's items granted to Sam, then every answer to Dana, Sam and Hana, at T2 and T4. */
export async function noWithholdRun() {
  const made = await seeded();
  const answers = {
    dana_t2: await answersOf(made, dana, T2),
    agent_t2: await answersOf(made, danaAgent, T2),
    sam_t2: await answersOf(made, sam, T2),
    hana_t2: await answersOf(made, hana, T2),
    sam_t4: await answersOf(made, sam, T4),
  };
  return { answers, events: made.plane.events() };
}

/** The golden's whole text, as main wrote it. */
export async function noWithholdGolden(): Promise<string> {
  return `${JSON.stringify(await noWithholdRun(), null, 2)}\n`;
}
