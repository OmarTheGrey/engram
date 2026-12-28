// Card GV24: view as. For a named actor and purpose, which of the items the
// viewer may read that actor's guard would be given, and nothing about any
// item the viewer may not read. The viewer's own read is recorded (one read
// event, its reason naming the actor viewed); the named actor's guard is
// decided over the viewer's returned ids and recorded nowhere, so nothing is
// appended in the named actor's name. The answer is the same whether items
// the viewer may not read exist or not. The route's refusal under
// --insecure-loopback is the server's (packages/server/test/view-as.test.ts).
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Adapter } from "../../../src/adapter.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { currentItems } from "../../../src/events.ts";
import { readCounts, readViewedAs } from "../../../src/plane/read-reason.ts";
import { viewAsRows } from "../../../src/plane/view-as.ts";
import { type Actor, createPlane } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { forEachBackend } from "../../db/backends.ts";
import { AT, fresh, id, item, testPolicy } from "./helpers.ts";

const VIEWER: Actor = {
  id: "person:lead",
  level: "person",
  memberships: ["person:lead", "team:a", "team:b"],
  source: "user",
};
const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam", "team:a", "team:c"],
  source: "user",
};
const WRITER: Actor = {
  id: "person:w",
  level: "person",
  memberships: ["person:w", "team:a", "team:b", "team:c"],
  source: "user",
};

/** A clearance policy: two categories, sam's level reaching general only under the support purpose. */
function clearancePolicy(): Policy {
  return testPolicy({
    id: "gv24-clearance",
    sensitivity: {
      categories: ["general", "pay"],
      clearance: [
        { reader: "person", reach: { general: "sensitive", pay: "sensitive" } },
        { reader: "person", purpose: "support", reach: { general: "private" } },
        { member: "team:b", purpose: "support", reach: { general: "sensitive", pay: "sensitive" } },
      ],
    },
    purposes: { list: ["support"] },
  } as Partial<Policy>);
}

async function seeded(policy: Policy, extra: MemoryItem[] = []) {
  const f = fresh(policy);
  const writes = [
    // Both may read: team:a.
    item(1, { scope: "team:a", owner: WRITER.id, content: "deploy runbook for the api" }),
    item(2, { scope: "team:a", owner: WRITER.id, content: "deploy freeze on fridays" }),
    // The viewer only: team:b.
    item(3, { scope: "team:b", owner: WRITER.id, content: "deploy budget for team b" }),
    ...extra,
  ];
  for (const w of writes) {
    const { event } = await f.plane.write(WRITER, w, AT);
    expect(event.decision, event.reason).toBe("allow");
  }
  return f;
}

/** Sam's own item, which the viewer may not read: team:c. */
const HIDDEN = item(4, {
  scope: "team:c",
  owner: WRITER.id,
  content: "deploy secret hidden from the lead",
});

// Card GV67's review: more newer matches the named actor cannot read than a
// guard's fetch takes (1,000), over the one its guard is given.
forEachBackend((backend) => {
  test(`card GV67: view as shows what the guard is given past any number of matches sam may not read, on ${backend.name}`, async () => {
    const db = backend.open();
    migrate(db);
    let n = 900_000;
    const plane = createPlane({
      db,
      adapter: createFakeAdapter({ search: false }),
      policy: testPolicy(),
      newId: () => id(++n),
      retrieval: { pipeline: "index" },
    });
    const put = async (i: MemoryItem) => {
      const { event } = await plane.write(WRITER, i, AT);
      expect(event.decision, event.reason).toBe("allow");
    };
    const at = (n: number, scope: string, from: string) =>
      item(n, { scope, owner: WRITER.id, content: `deploy note ${n}`, valid_from: from });
    await put(at(1, "team:a", "2026-09-01T00:00:00Z"));
    for (let k = 0; k < 1_100; k++) await put(at(10 + k, "team:b", "2026-10-01T00:00:00Z"));
    const question = "When is the deploy?";
    const guard = await plane.guard(SAM, { question, at: AT });
    expect(guard.items.map((i) => i.id)).toEqual([id(1)]);
    const r = await plane.viewAs(VIEWER, { actor: SAM, question, at: AT });
    expect(r.rows.map((row) => row.item.id)).toEqual([id(1)]);
    // The viewer's read took every match, and the guard's own limit stands.
    expect(readCounts(plane.events().at(-1) as never)?.returned).toBe(1_101);
    const own = await plane.guard(VIEWER, { question, at: AT });
    expect(own.complete).toBe(false);
  }, 120_000);
});

describe("card GV24: view as", () => {
  test("the intersection of the viewer's read and the named actor's guard, nothing of what the viewer may not read", async () => {
    const f = await seeded(testPolicy(), [HIDDEN]);
    const before = f.plane.events().length;
    const r = await f.plane.viewAs(VIEWER, { actor: SAM, question: "deploy", at: AT });
    expect(r.rows.map((row) => row.item.id)).toEqual([id(1), id(2)]);
    // The answer names the actor as it was described, which nothing checked.
    expect(r.viewed).toEqual({ id: SAM.id, level: SAM.level, memberships: SAM.memberships });
    expect(r.purpose).toBeNull();
    // Nothing of the hidden item: no id, no content, and no count anywhere.
    const text = JSON.stringify(r);
    expect(text).not.toContain(id(4));
    expect(text).not.toContain("secret");
    expect(Object.keys(r).sort()).toEqual(
      ["decision_id", "event", "policy_id", "purpose", "rows", "viewed"].sort(),
    );
    // One read event, the viewer's, naming the actor viewed; none in sam's name.
    const added = f.plane.events().slice(before);
    expect(added).toHaveLength(1);
    const [event] = added;
    expect(event?.op).toBe("read");
    expect(event?.actor).toBe(VIEWER.id);
    expect(event?.id).toBe(r.decision_id);
    const clause = "; viewing as person:sam (level person, member of person:sam, team:a, team:c)";
    expect(event?.reason.endsWith(clause)).toBe(true);
    expect(readViewedAs(event as never)).toEqual({
      actor: SAM.id,
      level: "person",
      memberships: ["person:sam", "team:a", "team:c"],
      purpose: null,
    });
    expect(readCounts(event as never)?.returned).toBe(3);
    // The event the viewer is shown keeps the clause (the viewer's own input).
    expect(r.event.reason.endsWith(clause)).toBe(true);
    expect(f.plane.events().some((e) => e.actor === SAM.id)).toBe(false);
  });

  test("card GV67: on the text index a sentence is matched as that guard would match it, over a store that asks for every word", async () => {
    const question = "When is the deploy freeze?";
    let ids = 800_000;
    const rows = async (index: boolean) => {
      const f = await seeded(testPolicy(), [HIDDEN]);
      const everyWord: Adapter = {
        ...createFakeAdapter(),
        search: async (query, scopes) =>
          currentItems(f.db).filter(
            (i) =>
              scopes.includes(i.scope) &&
              query.split(" ").every((w) => String(i.content).includes(w)),
          ),
      };
      const plane = createPlane({
        db: f.db,
        adapter: everyWord,
        policy: testPolicy(),
        newId: () => id(++ids),
        ...(index ? { retrieval: { pipeline: "index" as const } } : {}),
      });
      const r = await plane.viewAs(VIEWER, { actor: SAM, question, at: AT });
      const guard = await plane.guard(SAM, { question, at: AT });
      expect(JSON.stringify(r)).not.toContain("secret");
      return [r.rows.map((x) => x.item.id), guard.items.map((i) => i.id)];
    };
    // Sam's guard is also given the hidden item, which the viewer is told nothing of.
    expect(await rows(true)).toEqual([
      [id(2), id(1)],
      [id(2), id(1), id(4)],
    ]);
    expect(await rows(false)).toEqual([[], []]);
  });

  test("the answer is the same whether items the viewer may not read exist or not", async () => {
    const strip = (r: Awaited<ReturnType<ReturnType<typeof fresh>["plane"]["viewAs"]>>) => ({
      rows: r.rows.map((row) => [row.item.id, row.rank, row.admitted_by, row.level, row.category]),
      viewed: r.viewed,
      purpose: r.purpose,
      policy_id: r.policy_id,
    });
    const without = await seeded(testPolicy());
    const withHidden = await seeded(testPolicy(), [
      HIDDEN,
      item(5, { scope: "team:c", owner: WRITER.id, content: "deploy another hidden note" }),
    ]);
    const a = await without.plane.viewAs(VIEWER, { actor: SAM, question: "deploy", at: AT });
    const b = await withHidden.plane.viewAs(VIEWER, { actor: SAM, question: "deploy", at: AT });
    expect(strip(b)).toEqual(strip(a));
  });

  test("a purpose selects the named actor's clearance; each row shows its level and category", async () => {
    const f = await seeded(clearancePolicy(), [
      item(6, {
        scope: "team:a",
        owner: WRITER.id,
        content: "deploy pay bands",
        sensitivity: "sensitive",
        category: "pay",
        schema_version: 2,
      } as Partial<MemoryItem>),
      item(7, {
        scope: "team:a",
        owner: WRITER.id,
        content: "deploy notes private",
        sensitivity: "private",
        schema_version: 2,
      } as Partial<MemoryItem>),
    ]);
    const plain = await f.plane.viewAs(VIEWER, { actor: SAM, question: "deploy", at: AT });
    expect(plain.rows.map((r) => r.item.id).sort()).toEqual([id(1), id(2), id(6), id(7)].sort());
    const support = await f.plane.viewAs(VIEWER, {
      actor: SAM,
      question: "deploy",
      purpose: "support",
      at: AT,
    });
    // Under support sam reaches general up to private and nothing in pay.
    expect(support.rows.map((r) => r.item.id).sort()).toEqual([id(1), id(2), id(7)].sort());
    expect(support.purpose).toBe("support");
    const row7 = support.rows.find((r) => r.item.id === id(7));
    expect(row7).toMatchObject({ level: "private", category: "general" });
    const row6 = plain.rows.find((r) => r.item.id === id(6));
    expect(row6).toMatchObject({ level: "sensitive", category: "pay" });
    expect(
      f.plane
        .events()
        .at(-1)
        ?.reason.endsWith(
          "; viewing as person:sam (level person, member of person:sam, team:a, team:c) for purpose support",
        ),
    ).toBe(true);
  });

  test("the read records the actor as described, a false description too; a membership that is no scope is refused", async () => {
    const f = await seeded(testPolicy());
    // Sam is no member of team:b; the viewer says so all the same.
    const wrong = { ...SAM, level: "team" as const, memberships: ["team:b", "team:a", "team:b"] };
    const r = await f.plane.viewAs(VIEWER, { actor: wrong, question: "deploy", at: AT });
    expect(r.viewed).toEqual({ id: SAM.id, level: "team", memberships: ["team:a", "team:b"] });
    expect(readViewedAs(f.plane.events().at(-1) as never)).toEqual({
      actor: SAM.id,
      level: "team",
      memberships: ["team:a", "team:b"],
      purpose: null,
    });
    const alone = { ...SAM, memberships: [] };
    await f.plane.viewAs(VIEWER, { actor: alone, question: "deploy", at: AT });
    expect(f.plane.events().at(-1)?.reason).toMatch(
      /; viewing as person:sam \(level person, member of no scope\)$/,
    );
    const before = f.plane.events().length;
    await expect(
      f.plane.viewAs(VIEWER, {
        actor: { ...SAM, memberships: ["team:a) for purpose support"] },
        question: "deploy",
        at: AT,
      }),
    ).rejects.toThrow(/not a scope/);
    expect(f.plane.events()).toHaveLength(before);
  });

  test("a grant to the named actor is the owner's to know: another viewer sees neither the item's row nor the slot it takes", async () => {
    const grant = {
      to: "person:guest",
      class: "semantic",
      mode: "read",
      expires: "2027-01-01T00:00:00Z",
    };
    const GUEST: Actor = {
      id: "person:guest",
      level: "person",
      memberships: ["person:guest", "team:b"],
      source: "user",
    };
    const granted = await seeded(testPolicy(), [
      item(8, {
        scope: "team:a",
        owner: WRITER.id,
        content: "deploy deploy shared by grant",
        grants: [grant],
      } as Partial<MemoryItem>),
    ]);
    const plain = await seeded(testPolicy(), [
      item(8, { scope: "team:a", owner: WRITER.id, content: "deploy deploy shared by grant" }),
    ]);
    for (const k of [1, 10]) {
      const ask = { actor: GUEST, question: "deploy", k, at: AT };
      const a = await granted.plane.viewAs(VIEWER, ask);
      const b = await plain.plane.viewAs(VIEWER, ask);
      // The guest reaches team:b as a member, and that row alone is shown, whatever the cap.
      expect(a.rows.map((r) => r.item.id)).toEqual([id(3)]);
      expect(a.rows.map((r) => [r.item.id, r.rank])).toEqual(
        b.rows.map((r) => [r.item.id, r.rank]),
      );
    }
    // Its owner, who sees every grant on it, sees the row.
    const own = await granted.plane.viewAs(WRITER, { actor: GUEST, question: "deploy", at: AT });
    expect(own.rows.map((r) => r.item.id).sort()).toEqual([id(3), id(8)].sort());
  });
  test("a purpose the policy does not list, a malformed actor or a bad cap is refused before the log is touched", async () => {
    const f = await seeded(testPolicy());
    const before = f.plane.events().length;
    await expect(
      f.plane.viewAs(VIEWER, { actor: SAM, question: "deploy", purpose: "payroll", at: AT }),
    ).rejects.toThrow(/purpose/);
    await expect(
      f.plane.viewAs(VIEWER, { actor: { id: "" } as Actor, question: "deploy", at: AT }),
    ).rejects.toThrow();
    await expect(
      f.plane.viewAs(VIEWER, { actor: SAM, question: "deploy", k: 0, at: AT }),
    ).rejects.toThrow(/k must be/);
    await expect(f.plane.viewAs(VIEWER, { actor: SAM, question: " ", at: AT })).rejects.toThrow(
      /question/,
    );
    expect(f.plane.events()).toHaveLength(before);
  });

  test("viewAsRows is pure: the named actor's shown ids the viewer read, in the named actor's order", () => {
    const policy = testPolicy();
    const viewerItems = [1, 2, 3].map((n) => item(n, { scope: "team:a" }));
    const explanations = viewerItems.map((i, n) => ({
      item_id: i.id,
      rank: n + 1,
      score: { total: 1 - n / 10, components: {} },
      policy_id: "test/read/team",
      grants_used: [],
      validity: { at: AT, valid_from: i.valid_from, valid_to: i.valid_to },
      schema_version: 1 as const,
    }));
    const rows = viewAsRows(
      policy,
      { items: viewerItems, explanations },
      {
        // An id the viewer did not read is never shown, whatever the named decision says.
        shown: [id(3), id(9), id(1)],
        admittedBy: new Map([
          [id(3), "test/read/person"],
          [id(9), "test/read/person"],
          [id(1), "test/read/person"],
        ]),
      },
    );
    expect(rows.map((r) => [r.item.id, r.rank, r.admitted_by])).toEqual([
      [id(3), 3, "test/read/person"],
      [id(1), 1, "test/read/person"],
    ]);
    expect(rows.every((r) => r.level === "normal" && r.category === "general")).toBe(true);
  });
});
