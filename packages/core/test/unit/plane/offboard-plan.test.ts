// Card GV50, item 4 (ADR 0071's amendment of 2026-12-23): an offboarding is
// a person act like the rest. Core words its plan as it stands (how many items
// of the person scope it erases, each role handed over: plans.offboard,
// served by POST /acts/plan); an offboarding made under delegated authority
// that names no plan, or one that no longer names it as it stands, is one
// deny event and erases nothing, asked after every other rule; the current
// plan erases, and the begun event's reason carries ADR 0071's clause. The
// person's own offboarding names none and reads as before. On SQLite and
// embedded Postgres.
import { createHash } from "node:crypto";
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { allEvents } from "../../../src/events.ts";
import { OFFBOARD_BEGIN_ID, offboard } from "../../../src/plane/offboard.ts";
import { planPersonAct } from "../../../src/plane/person-acts.ts";
import { createPlane, type PlaneDeps } from "../../../src/plane.ts";
import { DELEGATED_PLAN_ID, DELEGATED_STALE_ID } from "../../../src/policy/person-acts.ts";
import { forEachBackend } from "../../db/backends.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "role:lead"],
  source: "user",
};
const eve: Actor = {
  id: "person:eve",
  level: "person",
  memberships: ["person:eve"],
  source: "user",
};
const LEAVE = { person: "person:dana", roles: [{ scope: "role:lead", successor: "person:bob" }] };

forEachBackend((backend) => {
  async function world() {
    const db = backend.open();
    migrate(db);
    let n = 0;
    const deps: PlaneDeps = {
      db,
      adapter: createFakeAdapter({ history: false }),
      policy: testPolicy(),
      newId: () => id(970_000 + ++n),
    };
    const plane = createPlane(deps);
    for (const k of [1, 2])
      expect(
        (await plane.write(dana, item(k, { scope: "person:dana", owner: "person:dana" }), AT)).event
          .decision,
      ).toBe("allow");
    return { db, deps, plane };
  }
  const planOf = (w: Awaited<ReturnType<typeof world>>, actor: Actor = dana) =>
    planPersonAct(w.deps, actor, { act: "offboard", id: "person:dana", handover: LEAVE.roles }, AT)
      .plan;

  test("core words the plan as it stands, to a member of every scope it names only", async () => {
    const w = await world();
    // The ids' sha256, sorted and joined by newlines (card GV50's review).
    const ids = createHash("sha256")
      .update([id(1), id(2)].sort().join("\n"))
      .digest("hex");
    expect(planOf(w)).toBe(
      `offboard person:dana: erase 2 items of person:dana (ids sha256:${ids}), handing over role:lead to person:bob; this cannot be undone`,
    );
    expect(planOf(w, eve)).toBeNull();
    w.db.close();
  });

  test("a delegated offboarding naming no plan, or a stale one, is one deny event and erases nothing", async () => {
    const w = await world();
    const none = await offboard(w.deps, dana, LEAVE, AT, { delegated: true });
    expect(none.decision).toBe("deny");
    expect(none.events.map((e) => e.policy_id)).toEqual([DELEGATED_PLAN_ID]);
    const plan = planOf(w) as string;
    await w.plane.write(dana, item(3, { scope: "person:dana", owner: "person:dana" }), AT);
    const stale = await offboard(w.deps, dana, LEAVE, AT, { delegated: true, plan });
    expect(stale.decision).toBe("deny");
    expect(stale.events.map((e) => e.policy_id)).toEqual([DELEGATED_STALE_ID]);
    expect(stale.erased.items).toEqual([]);
    w.db.close();
  });

  // Card GV50's review: the plan names the person scope's item set, not only
  // its count, so a scope that changes while its count stays goes stale.
  test("a plan whose item set changed under the same count is stale", async () => {
    const w = await world();
    const plan = planOf(w) as string;
    const moved = await w.plane.write(
      dana,
      item(1, { scope: "role:lead", owner: "person:dana", version: 2 }),
      AT,
    );
    expect(moved.event.decision, moved.event.reason).toBe("allow");
    await w.plane.write(dana, item(3, { scope: "person:dana", owner: "person:dana" }), AT);
    const now = planOf(w) as string;
    expect(now).toMatch(/erase 2 items of person:dana/);
    expect(now).not.toBe(plan);
    const stale = await offboard(w.deps, dana, LEAVE, AT, { delegated: true, plan });
    expect(stale.events.map((e) => e.policy_id)).toEqual([DELEGATED_STALE_ID]);
    expect(stale.erased.items).toEqual([]);
    w.db.close();
  });

  test("the current plan erases, and the begun event names the agent's act; the person's own names none", async () => {
    const w = await world();
    const plan = planOf(w) as string;
    const done = await offboard(w.deps, dana, LEAVE, AT, { delegated: true, plan });
    expect(done.decision).toBe("allow");
    expect(done.erased.items).toHaveLength(2);
    const begun = allEvents(w.db).find((e) => e.policy_id === OFFBOARD_BEGIN_ID);
    expect(begun?.reason).toContain(
      `an agent's act for person:dana under its delegated authority, on the plan ${JSON.stringify(plan)}`,
    );
    w.db.close();
    const own = await world();
    const mine = await offboard(own.deps, dana, LEAVE, AT);
    expect(mine.decision).toBe("allow");
    const ownBegun = allEvents(own.db).find((e) => e.policy_id === OFFBOARD_BEGIN_ID);
    expect(ownBegun?.reason).not.toContain("an agent's act");
    own.db.close();
  });

  test("the other rules are asked first: a non-member's delegated offboarding is refused by membership", async () => {
    const w = await world();
    const r = await offboard(w.deps, eve, LEAVE, AT, { delegated: true });
    expect(r.decision).toBe("deny");
    expect(r.events.map((e) => e.policy_id)).toEqual(["engram/offboard/membership"]);
    w.db.close();
  });
});
