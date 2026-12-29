// The other process of test/property/guard-hits.test.ts (card GV59d1): opens
// the log it is given, makes one change through the plane and leaves, so the
// change reaches the test's own handle by the log alone.
//
//   node guard-hits-actor.ts <act> sqlite <path> | postgres <url> <schema>
import { createFakeAdapter } from "@engram/adapters";
import type { Db } from "../../src/db/db.ts";
import { openPostgres } from "../../src/db/postgres.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { type Actor, createPlane, offboard, type PlaneDeps } from "../../src/plane.ts";
import type { Grant } from "../../src/schema.ts";
import { item, testPolicy } from "../unit/plane/helpers.ts";

const START = "2026-11-19T10:00:00Z";
const LATER = "2026-11-25T10:00:00Z";
const OMAR: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:a"],
  source: "user",
};
const HR: Actor = { ...OMAR, id: "person:hr", memberships: ["person:hr", "person:omar", "team:a"] };

const [act, dialect, where, schema] = process.argv.slice(2) as [string, string, string, string];
const db: Db = dialect === "sqlite" ? openSqlite(where) : openPostgres(where, { schema });
const run = Date.now();
let n = 0;
const deps: PlaneDeps = {
  db,
  adapter: createFakeAdapter({ search: false }),
  policy: testPolicy({ id: "gv59d1" }),
  // Another id each run: the acts share one log.
  newId: () =>
    `${run
      .toString(16)
      .padStart(12, "0")
      .replace(/^(.{8})(.{4})$/, "$1-$2")}-7000-8000-${String(++n).padStart(12, "0")}`,
};
const plane = createPlane(deps);
const id = (k: number) => item(k).id;
const grant = (days: number): Grant => ({
  to: "person:sam",
  class: "semantic",
  mode: "read",
  expires: new Date(Date.parse(START) + days * 86_400_000).toISOString().replace(".000Z", "Z"),
});
const note = (k: number, over: Parameters<typeof item>[1] = {}) =>
  item(k, {
    scope: "person:omar",
    content: `the release note ${k}`,
    // Alike but for their ids, so their order is the ids'.
    valid_from: START,
    ...over,
  } as Parameters<typeof item>[1]);
const allowed = async (
  what: Promise<{ event?: { decision: string; reason: string }; decision?: string }>,
) => {
  const r = await what;
  const decision = r.event?.decision ?? r.decision;
  if (decision !== "allow") throw new Error(`${act}: ${decision}: ${r.event?.reason}`);
};

switch (act) {
  case "seed":
    await allowed(plane.write(OMAR, note(1, { grants: [grant(5)] }), START));
    await allowed(plane.write(OMAR, note(2), START));
    await allowed(plane.write(OMAR, note(3, { scope: "team:a" }), START));
    break;
  case "grant":
    await allowed(plane.changeGrants(OMAR, id(2), { add: [grant(5)] }, START));
    break;
  case "revoke":
    await allowed(plane.changeGrants(OMAR, id(2), { remove: [grant(5)] }, START));
    break;
  case "withhold":
    await allowed(plane.withhold(OMAR, { item_id: id(1) }, START));
    break;
  case "release": {
    const row = (await plane.withholds(OMAR, START)).withholds[0];
    await allowed(plane.release(OMAR, row?.id as string, START));
    break;
  }
  case "withhold-a-day":
    await allowed(plane.withhold(OMAR, { item_id: id(1), until: "2026-11-20T10:00:00Z" }, START));
    break;
  case "move":
    await allowed(plane.write(OMAR, note(3, { version: 2 }), LATER));
    break;
  case "erase":
    await offboard(deps, HR, { person: "person:omar", roles: [] }, LATER);
    break;
  case "again":
    await allowed(
      plane.write(
        { ...OMAR, id: "person:lee", memberships: ["person:lee"] },
        note(4, {
          scope: "person:lee",
          owner: "person:lee",
          grants: [grant(9)],
        }),
        LATER,
      ),
    );
    break;
  default:
    throw new Error(`no act ${act}`);
}
db.close();
