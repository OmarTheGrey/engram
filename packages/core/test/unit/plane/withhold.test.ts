// Acceptance for card TW11 (ADR 0069): a person withholds an item or a facet
// of their person scope from every reader but themself until a date, and
// pauses their twin, so that no one but them reads any of it until they
// resume. Real Plane over the fake adapter under the twin profile.
//
// - Dana grants Sam an item and withholds it until a date: Sam's read, with
//   text and by id, returns nothing, with the same answer shape and counts
//   as for an item never granted to him; Dana still reads it; after the date
//   Sam reads it again.
// - Withholding a facet (card TW6's record) covers each of its items, and
//   no other facet's.
// - A pause covers every item of Dana's person scope; resume restores them.
//   Another member of her scope reads none of it meanwhile either.
// - Each set and clear is one `gate` event naming no item and no scope, so
//   no one but its maker is shown it.
// - Only the person withholds and lifts; an agent under delegated authority
//   may withhold or pause for her with an end within 30 days, never lift.
// - WeClone's four levels name what a row holds back; `sensitive` has no end
//   and outranks a live grant, even one made after it.
// - The other callers of the read filter (who-can-read, explain-absent, the
//   supersede plan, the scope list, the timeline) answer a withheld item as
//   an item the asker cannot reach.
// - With no withhold row, the workload of withhold-workload.ts gives answers
//   and events byte for byte equal to main's (withhold.golden.json).
// - After Dana withholds an item and pauses, then is offboarded, no row of a
//   person-keyed side table names her, and the report counts what went.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { migrate } from "../../../src/db/migrate.ts";
import { allEvents, appendEvent } from "../../../src/events.ts";
import { itemById } from "../../../src/items.ts";
import { listFindings, resolveFinding } from "../../../src/plane/findings.ts";
import { offboard } from "../../../src/plane/offboard.ts";
import { withholdRowsAt } from "../../../src/plane/withheld.ts";
import { withholdRows } from "../../../src/plane/withhold-table.ts";
import { createPlane, InvalidCallError, type ReadResult } from "../../../src/plane.ts";
import {
  WITHHOLD_AGENT_BOUND_ID,
  WITHHOLD_LEVELS,
  WITHHOLD_OWNER_ID,
  WITHHOLD_PAUSE_ID,
  WITHHOLD_RELEASE_ID,
  WITHHOLD_RESUME_ID,
  WITHHOLD_SET_ID,
  WITHHOLD_UNKNOWN_ID,
  WITHHOLD_WIDEN_ID,
  type WithholdRow,
} from "../../../src/policy/withhold.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { PERSON_TABLES } from "../../../src/side-tables.ts";
import { planSupersession } from "../../../src/supersede.ts";
import { readTwinProfile } from "../../../src/twin/profile.ts";
import { visibleEvents } from "../../../src/visible.ts";
import { forEachBackend } from "../../db/backends.ts";
import { id, item } from "./helpers.ts";
import {
  dana,
  danaAgent,
  hana,
  noWithholdGolden,
  sam,
  seeded,
  T1,
  T2,
  T3,
  T4,
  TWIN,
  toSam,
} from "./withhold-workload.ts";

/** A read's answer with its event's own id and seq made neutral: what two logs may differ in. */
const neutral = (r: ReadResult) => ({
  ...r,
  event: { ...r.event, id: "<event>", seq: 0 },
});

/** The facets a profile answer holds a fact of, in the profile's order. */
const facetsOf = async (made: Awaited<ReturnType<typeof seeded>>, who: typeof sam, at: string) =>
  Object.entries((await readTwinProfile(made.plane, who, "person:dana", { at })).profile.facets)
    .filter(([, section]) => Object.values(section).some((entries) => entries.length > 0))
    .map(([facet]) => facet);

/** A world in which Dana never granted Sam item 1: the answer a withheld item must match. */
async function neverGranted() {
  const made = await seeded();
  await made.plane.changeGrants(dana, id(1), { remove: [toSam] }, T1);
  return made;
}

describe("card TW11: withhold an item until a date", () => {
  test("Sam's read, with text and by id, answers a withheld item as one never granted to him; Dana reads it; after the date Sam does", async () => {
    const made = await seeded();
    const before = made.plane.events().length;
    const held = await made.plane.withhold(dana, { item_id: id(1), until: T3 }, T2);
    expect(held.decision, held.event.reason).toBe("allow");
    expect(held.withhold).toMatchObject({
      target: "item",
      item_id: id(1),
      until: T3,
      level: "private",
      agent: false,
    });
    expect(made.plane.events()).toHaveLength(before + 1);
    expect(held.event).toMatchObject({
      op: "gate",
      item_id: null,
      scope_from: null,
      scope_to: null,
      actor: "person:dana",
      decision: "allow",
      policy_id: WITHHOLD_SET_ID,
    });

    const control = await neverGranted();
    // The never-granted world has one event fewer before its reads: the
    // remove; the withheld world has the withhold. Both read at T2.
    const asked = [
      [
        await made.plane.read(sam, { text: "Lisbon summit", at: T2 }),
        await control.plane.read(sam, { text: "Lisbon summit", at: T2 }),
      ],
      [await made.plane.read(sam, { at: T2 }), await control.plane.read(sam, { at: T2 })],
      [
        await made.plane.readById(sam, id(1), { at: T2 }),
        await control.plane.readById(sam, id(1), { at: T2 }),
      ],
    ] as const;
    for (const [withheld, never] of asked) {
      expect(withheld.items.map((i) => i.id)).not.toContain(id(1));
      expect(neutral(withheld)).toEqual(neutral(never));
    }
    // The by-id read answers as for an id the log never held.
    const unknown = await made.plane.readById(sam, id(99), { at: T2 });
    const byId = asked[2][0];
    expect(byId.items).toEqual([]);
    expect(byId.filtered).toBe(unknown.filtered);
    expect(byId.event.reason).toBe(unknown.event.reason.replace(id(99), id(1)));

    // Dana, and her agent, still read it.
    for (const own of [dana, danaAgent]) {
      const mine = await made.plane.readById(own, id(1), { at: T2 });
      expect(mine.items.map((i) => i.id)).toEqual([id(1)]);
    }

    // At the date it ends: Sam reads it again.
    const after = await made.plane.readById(sam, id(1), { at: T3 });
    expect(after.items.map((i) => i.id)).toEqual([id(1)]);
  });

  test("withholding a facet covers each of its items and no other facet's", async () => {
    const made = await seeded();
    expect(await facetsOf(made, sam, T2)).toEqual(["expertise", "preferences"]);
    const held = await made.plane.withhold(dana, { facet: "expertise" }, T2);
    expect(held.decision, held.event.reason).toBe("allow");
    expect(held.withhold).toMatchObject({ target: "facet", facet: "expertise" });
    expect(await facetsOf(made, sam, T2)).toEqual(["preferences"]);
    expect((await made.plane.readById(sam, id(2), { at: T2 })).items).toEqual([]);
    expect((await made.plane.readById(sam, id(3), { at: T2 })).items).toHaveLength(1);
    // Dana's own profile keeps it.
    expect(await facetsOf(made, dana, T2)).toEqual(["expertise", "preferences"]);
    const released = await made.plane.release(dana, held.withhold?.id as string, T2);
    expect(released.decision, released.event.reason).toBe("allow");
    expect(released.event).toMatchObject({
      op: "gate",
      item_id: null,
      scope_to: null,
      policy_id: WITHHOLD_RELEASE_ID,
    });
    expect(await facetsOf(made, sam, T2)).toEqual(["expertise", "preferences"]);
  });

  test("a withheld item is kept from another member of the owner's scope too", async () => {
    const made = await seeded();
    expect((await made.plane.readById(hana, id(1), { at: T2 })).items).toHaveLength(1);
    await made.plane.withhold(dana, { item_id: id(1) }, T2);
    expect((await made.plane.readById(hana, id(1), { at: T2 })).items).toEqual([]);
    const all = await made.plane.read(hana, { at: T2 });
    expect(all.items.map((i) => i.id)).not.toContain(id(1));
  });
});

describe("card TW11: pause and resume", () => {
  test("a pause answers Sam as no grant would; resume restores every item; each is one event", async () => {
    const made = await seeded();
    const control = await seeded();
    for (const n of [1, 2, 3, 4])
      await control.plane.changeGrants(dana, id(n), { remove: [toSam] }, T1);
    const before = made.plane.events().length;
    const paused = await made.plane.pause(dana, T2);
    expect(paused.decision, paused.event.reason).toBe("allow");
    expect(paused.withhold).toMatchObject({ target: "pause" });
    expect(paused.event).toMatchObject({
      op: "gate",
      item_id: null,
      scope_from: null,
      scope_to: null,
      policy_id: WITHHOLD_PAUSE_ID,
    });
    expect(made.plane.events()).toHaveLength(before + 1);

    const read = await made.plane.read(sam, { at: T2 });
    expect(read.items.filter((i) => i.scope === "person:dana")).toEqual([]);
    expect(neutral(read)).toEqual(neutral(await control.plane.read(sam, { at: T2 })));
    expect(await facetsOf(made, sam, T2)).toEqual([]);
    // Sam's scope list no longer names Dana's scope, as with no grant.
    expect((await made.plane.listScopes(sam, T2)).scopes).toEqual(
      (await control.plane.listScopes(sam, T2)).scopes,
    );
    // Hana, a member of Dana's scope, reads nothing of it either.
    const hanas = await made.plane.read(hana, { at: T2 });
    expect(hanas.items.filter((i) => i.scope === "person:dana")).toEqual([]);
    // Dana reads all of it (her team item is a candidate, which no read returns).
    const own = await made.plane.read(dana, { at: T2 });
    expect(own.items.map((i) => i.id).sort()).toEqual([1, 2, 3, 4].map(id));

    const second = await made.plane.pause(dana, T2);
    expect(second.decision).toBe("deny");

    const mark = made.plane.events().length;
    const resumed = await made.plane.resume(dana, T2);
    expect(resumed.decision, resumed.event.reason).toBe("allow");
    expect(resumed.event).toMatchObject({
      op: "gate",
      item_id: null,
      scope_to: null,
      policy_id: WITHHOLD_RESUME_ID,
    });
    expect(made.plane.events()).toHaveLength(mark + 1);
    const back = await made.plane.read(sam, { at: T2 });
    expect(back.items.map((i) => i.id).sort()).toEqual([1, 2, 3, 4].map(id));
  });

  test("the list shows the person what is held back and whether the twin is paused, and no one else anything", async () => {
    const made = await seeded();
    await made.plane.withhold(dana, { item_id: id(1), until: T3 }, T2);
    await made.plane.pause(dana, T2);
    const list = await made.plane.withholds(dana, T2);
    expect(list.answered).toBe(true);
    expect(list.paused).toBe(true);
    expect(list.withholds.map((w) => [w.target, w.in_force])).toEqual([
      ["item", true],
      ["pause", true],
    ]);
    expect((await made.plane.withholds(dana, T4)).withholds.map((w) => w.in_force)).toEqual([
      false,
      true,
    ]);
    const sams = await made.plane.withholds(sam, T2);
    expect(sams).toMatchObject({ answered: true, paused: false, withholds: [] });
  });
});

describe("card TW11: who may withhold and lift", () => {
  test("Sam cannot withhold Dana's item, answered as for an id the log never held, naming no scope", async () => {
    const made = await seeded();
    const theirs = await made.plane.withhold(sam, { item_id: id(1) }, T2);
    const none = await made.plane.withhold(sam, { item_id: id(99) }, T2);
    for (const r of [theirs, none]) {
      expect(r.decision).toBe("deny");
      expect(r.event.policy_id).toBe(WITHHOLD_UNKNOWN_ID);
      expect([r.event.scope_from, r.event.scope_to]).toEqual([null, null]);
    }
    expect(theirs.event.reason).toBe(none.event.reason.replace(id(99), id(1)));
    // Nor her team item: a withhold covers her person scope only.
    const team = await made.plane.withhold(dana, { item_id: id(5) }, T2);
    expect(team.event.policy_id).toBe(WITHHOLD_UNKNOWN_ID);
  });

  test("an agent under delegated authority withholds and pauses only with an end within 30 days, and never lifts", async () => {
    const made = await seeded();
    const open = await made.plane.withhold(dana, { item_id: id(1) }, T2, { delegated: true });
    expect(open.decision).toBe("deny");
    expect(open.event.policy_id).toBe(WITHHOLD_AGENT_BOUND_ID);
    const bounded = await made.plane.withhold(dana, { item_id: id(1) }, T2, {
      delegated: true,
      forSeconds: 3_600,
    });
    expect(bounded.decision, bounded.event.reason).toBe("allow");
    expect(bounded.withhold).toMatchObject({ agent: true });
    const pausedOpen = await made.plane.pause(dana, T2, { delegated: true });
    expect(pausedOpen.event.policy_id).toBe(WITHHOLD_AGENT_BOUND_ID);
    const paused = await made.plane.pause(dana, T2, { delegated: true, forSeconds: 86_400 });
    expect(paused.decision, paused.event.reason).toBe("allow");
    // The agent's content actor (source model) lifts nothing.
    const lifted = await made.plane.release(danaAgent, bounded.withhold?.id as string, T2);
    expect(lifted.decision).toBe("deny");
    expect(lifted.event.policy_id).toBe(WITHHOLD_OWNER_ID);
    const resumed = await made.plane.resume(danaAgent, T2);
    expect(resumed.decision).toBe("deny");
    expect(resumed.event.policy_id).toBe(WITHHOLD_OWNER_ID);
    // Her content actor cannot set one either: only the person, as user.
    const asModel = await made.plane.withhold(danaAgent, { item_id: id(2) }, T2);
    expect(asModel.event.policy_id).toBe(WITHHOLD_OWNER_ID);
    // Sam's release of Dana's row answers as for none.
    const samLift = await made.plane.release(sam, bounded.withhold?.id as string, T2);
    const samNone = await made.plane.release(sam, id(98), T2);
    expect(samLift.event.policy_id).toBe(WITHHOLD_UNKNOWN_ID);
    expect(samLift.event.reason).toBe(
      samNone.event.reason.replace(id(98), bounded.withhold?.id as string),
    );
  });
});

describe("card TW11: the four levels (ADR 0065, decision 2)", () => {
  test("WeClone's four names, in order; public holds nothing back and sensitive has no end", async () => {
    expect(WITHHOLD_LEVELS).toEqual(["public", "normal", "private", "sensitive"]);
    const made = await seeded();
    await expect(
      made.plane.withhold(dana, { item_id: id(1), level: "public" }, T2),
    ).rejects.toBeInstanceOf(InvalidCallError);
    await expect(
      made.plane.withhold(dana, { item_id: id(1), level: "sensitive", until: T3 }, T2),
    ).rejects.toBeInstanceOf(InvalidCallError);
    await expect(
      made.plane.withhold(dana, { item_id: id(1), level: "normal" }, T2),
    ).rejects.toBeInstanceOf(InvalidCallError);
    const agentSensitive = await made.plane.withhold(
      dana,
      { item_id: id(1), level: "sensitive" },
      T2,
      { delegated: true },
    );
    expect(agentSensitive.event.policy_id).toBe(WITHHOLD_AGENT_BOUND_ID);
  });

  test("a sensitive withhold outranks a live grant, even one the owner makes after it", async () => {
    const made = await seeded();
    const held = await made.plane.withhold(dana, { item_id: id(1), level: "sensitive" }, T2);
    expect(held.decision, held.event.reason).toBe("allow");
    const regrant = await made.plane.changeGrants(
      dana,
      id(1),
      { add: [{ ...toSam, expires: "2027-07-01T00:00:00Z" }] },
      T2,
    );
    expect(regrant.decision, regrant.event.reason).toBe("allow");
    expect((await made.plane.readById(sam, id(1), { at: T4 })).items).toEqual([]);
    expect((await made.plane.readById(dana, id(1), { at: T4 })).items).toHaveLength(1);
  });
});

describe("card TW11: the side doors answer as for an item out of reach", () => {
  test("who-can-read, explain-absent, the supersede plan and the timeline", async () => {
    const made = await seeded();
    const control = await neverGranted();
    await made.plane.withhold(dana, { item_id: id(1) }, T2);
    // Who can read: refused as for an unknown id.
    const who = await made.plane.whoCanReadItem(sam, id(1), T2);
    const whoNone = await made.plane.whoCanReadItem(sam, id(99), T2);
    expect(who.answered).toBe(false);
    expect(who.reason).toBe(whoNone.reason.replace(id(99), id(1)));
    // Explain-absent: as in the world where it was never granted.
    const absent = await made.plane.explainAbsent(sam, id(1), { text: "Lisbon", at: T2 });
    const absentNever = await control.plane.explainAbsent(sam, id(1), { text: "Lisbon", at: T2 });
    expect(absent).toEqual(absentNever);
    // The supersede plan of the newer note names no ancestor Sam cannot read.
    const plan = planSupersession(made.db, made.policy, sam, id(4), T2);
    const planNever = planSupersession(control.db, control.policy, sam, id(4), T2);
    expect(plan).toEqual(planNever);
    // The timeline: Sam and Hana are shown no withhold event, and no event's item 1.
    const view = { policy: TWIN, at: T2, current: () => undefined };
    for (const who of [sam, hana]) {
      const shown = visibleEvents(who, made.plane.events(), view);
      expect(shown.some((e) => e.policy_id === WITHHOLD_SET_ID)).toBe(false);
    }
    const danas = visibleEvents(dana, made.plane.events(), view);
    expect(danas.some((e) => e.policy_id === WITHHOLD_SET_ID)).toBe(true);
  });
});

describe("card TW11: a read with no withhold row is what it was", () => {
  test("the workload's answers and events are byte for byte main's", async () => {
    const golden = readFileSync(new URL("./withhold.golden.json", import.meta.url), "utf8");
    expect(await noWithholdGolden()).toBe(golden);
  });
});

describe("card TW11: erased with the person (the plan's rule 10)", () => {
  test("after Dana withholds an item and pauses, then is offboarded, no person-keyed row names her", async () => {
    const made = await seeded();
    await made.plane.withhold(dana, { item_id: id(1), until: T3 }, T2);
    await made.plane.pause(dana, T2);
    await made.plane.withhold(sam, { item_id: id(1) }, T2);
    expect(PERSON_TABLES.map((t) => t.table)).toContain("withholds");
    const naming = (who: string) =>
      PERSON_TABLES.flatMap((t) =>
        made.db
          .prepare(`SELECT * FROM ${t.table}`)
          .all()
          .filter((row) => Object.values(row).some((v) => String(v).includes(who))),
      );
    expect(naming("person:dana")).toHaveLength(2);
    const report = await offboard(made.deps, dana, { person: "person:dana", roles: [] }, T2);
    expect(report.decision, report.reason).toBe("allow");
    expect(naming("person:dana")).toEqual([]);
    expect(report.erased.side_table_rows).toMatchObject({ withholds: 2 });
  });
});

// Card GV31's seventh fix pass: a signed audit report is recounted with the
// rows as they stood at its head, rebuilt from the log's own events. After
// every act the rebuilt rows are the side table's, but for `agent`, which
// the events' words do not carry, so a rebuilt row has no such field (card
// GV49: it read false before, a value no event stated).
describe("card GV31: the withhold rows rebuilt from the log", () => {
  test("equal the side table after each set, pause, release, resume and the offboarding", async () => {
    const made = await seeded();
    const { plane, db } = made;
    const same = () => {
      const strip = (rows: readonly WithholdRow[]) => rows.map(({ agent: _agent, ...r }) => r);
      const rebuilt = withholdRowsAt(allEvents(db));
      for (const r of rebuilt) expect(r).not.toHaveProperty("agent");
      expect(rebuilt).toEqual(strip(withholdRows(db)));
    };
    const one = await plane.withhold(dana, { item_id: id(1) }, T2);
    same();
    await plane.withhold(dana, { facet: "expertise", level: "sensitive" }, T2);
    same();
    await plane.withhold(dana, { item_id: id(3), level: "normal", until: T4 }, T2);
    same();
    await plane.withhold(dana, { item_id: id(4) }, T2, { delegated: true, forSeconds: 3_600 });
    same();
    await plane.pause(dana, T2, { until: T3 });
    same();
    // A refused act changes nothing in either.
    expect((await plane.release(sam, one.withhold?.id as string, T2)).decision).toBe("deny");
    same();
    expect((await plane.release(dana, one.withhold?.id as string, T2)).decision).toBe("allow");
    same();
    expect((await plane.resume(dana, T2)).decision).toBe("allow");
    same();
    expect(withholdRows(db).length).toBe(3);
    const report = await offboard(made.deps, dana, { person: "person:dana", roles: [] }, T3);
    expect(report.decision, report.reason).toBe("allow");
    same();
    expect(withholdRowsAt(allEvents(db))).toEqual([]);
  });
});

// Card GV50, item 2 (ADR 0069's amendment of 2026-12-23): a withhold covers
// only items of its person scope, so a version of a withheld item in another
// scope, or a promotion that widens it, would take it out of the withhold.
// Refused for every actor, one deny event under engram/withhold/widen, until
// the person releases it; a version in the same scope stands, and so does
// the move after a release. On SQLite and embedded Postgres.
describe("card GV50: a withheld item cannot leave its withhold without a release", () => {
  forEachBackend((backend) => {
    /** Dana's items on `backend`: a note and two facts of two facets, as seeded writes them. */
    async function world() {
      const db = backend.open();
      migrate(db);
      let n = 0;
      const deps = {
        db,
        adapter: createFakeAdapter({ history: false }),
        policy: TWIN,
        newId: () => id(950_000 + ++n),
      };
      const plane = createPlane(deps);
      const mine = (k: number, content: MemoryItem["content"]) =>
        item(k, { scope: "person:dana", owner: "person:dana", content } as Parameters<
          typeof item
        >[1]);
      for (const [k, content] of [
        [1, "Dana travels to Lisbon in May for the summit."],
        [2, { facet: "expertise", key: "databases", value: "Postgres tuning" }],
        [3, { facet: "preferences", key: "meetings", value: "mornings only" }],
      ] as const)
        expect((await plane.write(dana, mine(k, content), T1)).event.decision).toBe("allow");
      return { db, deps, plane };
    }
    /** Item `k` as the projection holds it, moved to `scope` as its next version. */
    const moved = (w: Awaited<ReturnType<typeof world>>, k: number, scope: string) => {
      const now = itemById(w.db, id(k)) as MemoryItem;
      return { ...now, scope, version: now.version + 1 } as MemoryItem;
    };

    test("an item withhold: the owner's move into her team is one deny event; after a release it lands", async () => {
      const w = await world();
      const held = await w.plane.withhold(dana, { item_id: id(1) }, T2);
      expect(held.decision, held.event.reason).toBe("allow");
      const before = w.plane.events().length;
      const refused = await w.plane.write(dana, moved(w, 1, "team:core"), T2);
      expect(refused.event).toMatchObject({
        decision: "deny",
        op: "write",
        item_id: id(1),
        policy_id: WITHHOLD_WIDEN_ID,
      });
      expect(refused.event.reason).toContain(`withhold ${held.withhold?.id}`);
      expect(refused.event.reason).toContain("release it first");
      expect(refused.item).toBeNull();
      expect(w.plane.events()).toHaveLength(before + 1);
      expect(itemById(w.db, id(1))?.scope).toBe("person:dana");
      // The check says the same and appends nothing.
      const checked = await w.plane.checkWrite(dana, moved(w, 1, "team:core"), T2);
      expect(checked).toMatchObject({ decision: "deny", policy_id: WITHHOLD_WIDEN_ID });
      expect(w.plane.events()).toHaveLength(before + 1);
      // A version in her own scope stands: the withhold still holds it.
      const edited = {
        ...(itemById(w.db, id(1)) as MemoryItem),
        content: "Dana travels to Lisbon in June for the summit.",
        version: 2,
      } as MemoryItem;
      expect((await w.plane.write(dana, edited, T2)).event.decision).toBe("allow");
      expect((await w.plane.readById(sam, id(1), { at: T2 })).items).toEqual([]);
      // Released, the move lands.
      const released = await w.plane.release(dana, held.withhold?.id as string, T2);
      expect(released.decision, released.event.reason).toBe("allow");
      const landed = await w.plane.write(dana, moved(w, 1, "team:core"), T2);
      expect(landed.event.decision, landed.event.reason).toBe("allow");
      expect(itemById(w.db, id(1))?.scope).toBe("team:core");
      w.db.close();
    });

    test("a facet withhold holds each of its items in place and no other facet's; a pause holds every item", async () => {
      const w = await world();
      await w.plane.withhold(dana, { facet: "expertise" }, T2);
      expect((await w.plane.write(dana, moved(w, 2, "team:core"), T2)).event.policy_id).toBe(
        WITHHOLD_WIDEN_ID,
      );
      const other = await w.plane.write(dana, moved(w, 3, "team:core"), T2);
      expect(other.event.decision, other.event.reason).toBe("allow");
      const paused = await w.plane.pause(dana, T2);
      expect(paused.decision, paused.event.reason).toBe("allow");
      expect((await w.plane.write(dana, moved(w, 1, "team:core"), T2)).event.policy_id).toBe(
        WITHHOLD_WIDEN_ID,
      );
      // An agent acting for her is refused alike.
      expect((await w.plane.write(danaAgent, moved(w, 1, "team:core"), T2)).event.decision).toBe(
        "deny",
      );
      expect((await w.plane.resume(dana, T2)).decision).toBe("allow");
      const after = await w.plane.write(dana, moved(w, 1, "team:core"), T2);
      expect(after.event.decision, after.event.reason).toBe("allow");
      w.db.close();
    });

    test("a promotion that widens a withheld item is refused; the same promotion of an item not held is not", async () => {
      const w = await world();
      const control = await w.plane.promote(dana, id(3), "team:core", T2);
      expect(control.event.policy_id).not.toBe(WITHHOLD_WIDEN_ID);
      await w.plane.withhold(dana, { item_id: id(1) }, T2);
      const before = w.plane.events().length;
      const refused = await w.plane.promote(dana, id(1), "team:core", T2);
      expect(refused.decision).toBe("deny");
      expect(refused.event).toMatchObject({ op: "promote", policy_id: WITHHOLD_WIDEN_ID });
      expect(w.plane.events()).toHaveLength(before + 1);
      w.db.close();
    });

    test("another member of her scope is refused as for an item it cannot reach, never told of the withhold", async () => {
      const w = await world();
      await w.plane.withhold(dana, { item_id: id(1) }, T2);
      const theirs = await w.plane.write(hana, moved(w, 1, "person:hana"), T2);
      expect(theirs.event.decision).toBe("deny");
      expect(theirs.event.policy_id).not.toBe(WITHHOLD_WIDEN_ID);
      expect(theirs.event.reason).not.toContain("withhold");
      w.db.close();
    });

    test("a finding's edit-scope goes through the same check", async () => {
      const w = await world();
      // A lint's finding on item 1, as Plane.lint appends one.
      appendEvent(w.db, {
        id: id(960_001),
        ts: T1,
        op: "lint",
        item_id: id(1),
        actor: dana.id,
        scope_from: "person:dana",
        scope_to: "person:dana",
        decision: "allow",
        reason: "duplicate (warn): a message; evidence: e1",
        policy_id: "engram/lint/duplicate",
        schema_version: 1,
      });
      const on1 = listFindings(w.deps, dana, T2).find((f) => f.item_id === id(1));
      expect(on1).toBeDefined();
      await w.plane.withhold(dana, { item_id: id(1) }, T2);
      const resolved = await resolveFinding(
        w.deps,
        dana,
        on1?.id as string,
        { kind: "edit-scope", scope: "team:core" },
        T2,
      );
      expect(resolved.event).toMatchObject({ decision: "deny", policy_id: WITHHOLD_WIDEN_ID });
      expect(itemById(w.db, id(1))?.scope).toBe("person:dana");
      w.db.close();
    });
  });
});
