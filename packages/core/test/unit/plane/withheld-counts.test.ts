// Card GV24: the withheld-recall counts. Per purpose, the guards made and the
// guards that returned nothing, from the guards' read events as the log keeps
// them; per purpose and category, the active items no clearance for that
// purpose reaches (cut for every reader but their owner), from the policy and
// the projection. Counts only: never an item, an actor or a scope, no count
// between 1 and the minimum, and every other count in steps of five, so one act
// moves a count only when it crosses a step (card GV24's review, finding 3).
// A count is not shown either when what is left of a total the same reader
// knows would be from 1 to 4.
import { describe, expect, test } from "vitest";
import { currentItems } from "../../../src/events.ts";
import { formatReadReason } from "../../../src/plane/read-reason.ts";
import {
  WITHHELD_MINIMUM,
  WITHHELD_STEP,
  withheldCounts,
} from "../../../src/plane/withheld-counts.ts";
import type { Actor } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { AT, fresh, id, item, testPolicy } from "./helpers.ts";

const WRITER: Actor = {
  id: "person:w",
  level: "person",
  memberships: ["person:w", "team:a"],
  source: "user",
};
const asker = (n: number): Actor => ({
  id: `person:asker${n}`,
  level: "person",
  memberships: [`person:asker${n}`, "team:a"],
  source: "user",
});

function policy(): Policy {
  return testPolicy({
    id: "gv24-withheld",
    sensitivity: {
      categories: ["general", "pay", "health"],
      clearance: [
        { reader: "person", reach: { general: "sensitive", pay: "private" } },
        { reader: "person", purpose: "support", reach: { general: "normal" } },
        { reader: "person", purpose: "payroll", reach: { general: "normal", pay: "sensitive" } },
      ],
    },
    purposes: { list: ["support", "payroll"] },
  } as Partial<Policy>);
}

const labelled = (n: number, sensitivity: string, category: string): MemoryItem =>
  item(n, {
    scope: "team:a",
    owner: WRITER.id,
    content: `ticket ${n}`,
    sensitivity,
    category,
    schema_version: 2,
  } as Partial<MemoryItem>);

async function workspace() {
  const f = fresh(policy());
  const items = [
    ...[1, 2, 3, 4, 5, 6].map((n) => labelled(n, "normal", "general")),
    ...[7, 8, 9, 10, 11].map((n) => labelled(n, "private", "general")),
    ...[12, 13, 14, 15, 16, 17].map((n) => labelled(n, "sensitive", "pay")),
    labelled(18, "normal", "health"),
  ];
  for (const w of items) {
    const { event } = await f.plane.write(WRITER, w, AT);
    expect(event.decision, event.reason).toBe("allow");
  }
  // Six support guards, three of which find nothing; two payroll guards; one
  // with no purpose.
  for (let n = 1; n <= 6; n++)
    await f.plane.guard(asker(n), {
      question: n <= 3 ? "ticket" : "nothing matches this",
      purpose: "support",
      at: AT,
    });
  for (let n = 1; n <= 2; n++)
    await f.plane.guard(asker(n), { question: "ticket", purpose: "payroll", at: AT });
  await f.plane.guard(asker(9), { question: "ticket", at: AT });
  // A plain read is no guard and is not counted.
  await f.plane.read(asker(9), { text: "ticket", purpose: "support", at: AT });
  return f;
}

describe("card GV24: the withheld-recall counts", () => {
  test("per purpose: guards and those that returned nothing, shown at or above the minimum", async () => {
    const f = await workspace();
    const c = withheldCounts({
      events: f.plane.events(),
      policy: f.policy,
      items: currentItems(f.db),
    });
    expect(c.minimum).toBe(WITHHELD_MINIMUM);
    expect(c.clearance).toBe(true);
    const row = (p: string | null) => c.purposes.find((r) => r.purpose === p);
    // Nine guards in all: six is told as its step, five.
    expect(row("support")).toMatchObject({ shown: false, guards: null, released_nothing: null });
    // Three that found nothing is below the minimum of five: not shown.
    expect(row("payroll")).toMatchObject({ shown: false, guards: null, released_nothing: null });
    expect(row(null)).toMatchObject({ shown: false, guards: null, released_nothing: null });
    expect(c.purposes.map((r) => r.purpose)).toEqual([null, "support", "payroll"]);
  });

  test("per purpose and category: the items no clearance for that purpose reaches", async () => {
    const f = await workspace();
    const c = withheldCounts({
      events: f.plane.events(),
      policy: f.policy,
      items: currentItems(f.db),
      minimum: 5,
    });
    const cut = (p: string | null) =>
      Object.fromEntries(
        (c.purposes.find((r) => r.purpose === p)?.cut_by_clearance ?? []).map((x) => [
          x.category,
          x.items,
        ]),
      );
    // No purpose: general to sensitive, pay to private; health reached by nothing.
    // Six sensitive pay items cut, told as five; the one health item is below the minimum.
    expect(cut(null)).toEqual({ general: 0, pay: 5, health: null });
    // Support: general to normal (five private cut), nothing in pay or health.
    expect(cut("support")).toEqual({ general: 5, pay: 5, health: null });
    // Payroll: general to normal, pay to sensitive.
    expect(cut("payroll")).toEqual({ general: 5, pay: 0, health: null });
  });

  test("a count whose rest would name a few is not shown either", async () => {
    const f = fresh(testPolicy());
    await f.plane.write(WRITER, item(1, { scope: "team:a", owner: WRITER.id }), AT);
    // Six guards, five of which find nothing: five shown would say one found something.
    for (let n = 1; n <= 6; n++)
      await f.plane.guard(asker(n), { question: n === 1 ? "fact" : "absent", at: AT });
    const input = { events: f.plane.events(), policy: f.policy, items: currentItems(f.db) };
    expect(withheldCounts(input).purposes[0]).toMatchObject({ guards: 5, released_nothing: null });
    for (let n = 1; n <= 4; n++) await f.plane.guard(asker(n), { question: "fact", at: AT });
    expect(withheldCounts({ ...input, events: f.plane.events() }).purposes[0]).toMatchObject({
      guards: 10,
      released_nothing: 5,
    });
  });

  /** Planted guards' read events: `n` for a purpose, `empty` of them returning nothing. */
  const guards = (purpose: string | undefined, n: number, empty: number) =>
    Array.from({ length: n }, (_, i) => ({
      op: "read" as const,
      reason: formatReadReason(
        {
          returned: i < empty ? 0 : 1,
          candidates: i < empty ? 0 : 1,
          filtered: 0,
          outside_validity: 0,
          not_active: 0,
          expired: 0,
          excluded: 0,
          out_of_reach: 0,
        },
        undefined,
        undefined,
        undefined,
        undefined,
        { cut: null },
        purpose,
      ),
    }));
  const shownOf = (n: Record<string, [number, number]>, more: object = {}) =>
    Object.fromEntries(
      withheldCounts({
        events: Object.entries(n).flatMap(([p, [g, e]]) =>
          guards(p === "none" ? undefined : p, g, e),
        ),
        policy: policy(),
        items: [],
        ...more,
      }).purposes.map((r) => [r.purpose ?? "none", [r.guards, r.released_nothing]]),
    );

  test("one act moves no count but across a step: six and seven guards answer alike", () => {
    // The review's case: before, one more guard moved 6 to 7.
    for (let g = 10; g < 40; g++) {
      const a = shownOf({ support: [g, 0], payroll: [50, 50] }).support;
      expect(a, `${g} guards`).toEqual([Math.floor(g / WITHHELD_STEP) * WITHHELD_STEP, 0]);
    }
    expect(shownOf({ support: [6, 0], payroll: [50, 50] })).toEqual(
      shownOf({ support: [7, 0], payroll: [50, 50] }),
    );
    // However a caller chooses the minimum: only a multiple of five, so asking
    // with every minimum narrows a count no further than its step.
    for (const minimum of [6, 7, 11])
      expect(() => shownOf({ support: [12, 0] }, { minimum })).toThrow(/multiple of 5/);
    for (const minimum of [5, 10, 15, 20])
      expect(shownOf({ support: [12, 0], payroll: [50, 0] }, { minimum })).toEqual(
        shownOf({ support: [14, 0], payroll: [50, 0] }, { minimum }),
      );
  });

  test("zero is told as zero", () => {
    expect(shownOf({ support: [20, 0] })).toEqual({
      none: [0, 0],
      support: [20, 0],
      payroll: [0, 0],
    });
  });

  test("a count is not shown when the rest of a total its reader knows is a few", () => {
    // Twelve guards in all: ten shown for support would say two were for payroll.
    expect(shownOf({ support: [10, 0], payroll: [2, 0] })).toEqual({
      none: [10, 0].map(() => 0),
      support: [null, null],
      payroll: [null, null],
    });
    // Three in all: a zero shown for the others would say whose the three were.
    expect(shownOf({ payroll: [3, 0] })).toEqual({
      none: [null, null],
      support: [null, null],
      payroll: [null, null],
    });
    // The statistics' own total, over this server's life, is known to the same reader.
    expect(shownOf({ support: [10, 0], payroll: [30, 0] }, { totals: [12] }).support).toEqual([
      null,
      null,
    ]);
    expect(shownOf({ support: [10, 0], payroll: [30, 0] }, { totals: [40] }).support).toEqual([
      10, 0,
    ]);
  });

  test("never an item, an actor or a scope; a minimum below the floor is refused", async () => {
    const f = await workspace();
    const c = withheldCounts({
      events: f.plane.events(),
      policy: f.policy,
      items: currentItems(f.db),
      minimum: 5,
    });
    const text = JSON.stringify(c);
    for (const n of [1, 7, 12, 18]) expect(text).not.toContain(id(n));
    for (const word of ["person:", "team:", "ticket", WRITER.id]) expect(text).not.toContain(word);
    expect(() => withheldCounts({ events: [], policy: f.policy, items: [], minimum: 2 })).toThrow(
      /minimum/,
    );
    // A higher minimum hides more.
    const strict = withheldCounts({
      events: f.plane.events(),
      policy: f.policy,
      items: currentItems(f.db),
      minimum: 10,
    });
    expect(strict.purposes.find((r) => r.purpose === "support")?.guards).toBeNull();
  });

  test("a policy without clearance: guards are still counted, no item is cut", async () => {
    const f = fresh(testPolicy());
    await f.plane.write(WRITER, item(1, { scope: "team:a", owner: WRITER.id }), AT);
    for (let n = 1; n <= 5; n++) await f.plane.guard(asker(n), { question: "fact", at: AT });
    const c = withheldCounts({
      events: f.plane.events(),
      policy: f.policy,
      items: currentItems(f.db),
    });
    expect(c.clearance).toBe(false);
    expect(c.purposes).toEqual([
      { purpose: null, shown: true, guards: 5, released_nothing: 0, cut_by_clearance: [] },
    ]);
  });
});
