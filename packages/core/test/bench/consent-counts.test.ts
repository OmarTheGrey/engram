// Card TW40's review, finding F2: the statements a call asks of the log when
// no opt-out was ever declared, pinned beside main's. Each scenario runs on a
// fresh in-memory log under the twin profile, through the real Plane over
// the fake store, on a warm handle (its first look at the log's head taken
// before counting, as count.test.ts does), and uses only what main exports,
// so the same file run at main gives main's column (it was, at 49cb39cc, the
// main this branch is rebased on).
//
// What the card adds with no declaration: the opt-outs a person declared are
// judged last, only on a write every other check allows, and their lookup
// shares the one read of the scope's marks with the erasure check, so a
// write, a check, a refusal and a read ask nothing more, and an owner's
// acceptance asks one less (main read the scope's marks twice, once for the
// item's scope and once for the target, the same scope). An offboarding asks
// one statement more: the DELETE of the person's rows of
// consent_opt_outs (side-tables.ts), which runs whether or not anything was
// declared, so a declaration made on another handle is never left behind.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { countingDb, type QueryCounts } from "../../bench/count.ts";
import type { Actor } from "../../src/actor.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { offboard } from "../../src/plane/offboard.ts";
import { accessTime } from "../../src/plane/read.ts";
import { createPlane } from "../../src/plane.ts";
import { parsePolicy } from "../../src/policy/load.ts";
import { importedWrite } from "../../src/portable.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";

const TWIN: Policy = parsePolicy(
  readFileSync(new URL("../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const AT = "2026-11-10T09:00:00Z";
const id = (n: number) => `01920000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const dana: Actor & { source: "user" } = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:core"],
  source: "user",
};
const agent: Actor = { ...dana, source: "model" };
const sam: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};

const item = (n: number, over: Partial<MemoryItem> = {}): MemoryItem =>
  ({
    id: id(n),
    class: "semantic",
    scope: "person:dana",
    owner: "person:dana",
    content: `fact number ${n}`,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: dana.id },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
    ...over,
  }) as MemoryItem;

/** A log holding two of dana's facts and an imported candidate, a counting handle over it, warm. */
async function seeded() {
  const raw = openSqlite(":memory:");
  migrate(raw);
  const adapter = createFakeAdapter();
  let n = 0;
  const newId = () => id(900_000 + ++n);
  const setup = createPlane({ db: raw, adapter, policy: TWIN, newId });
  await setup.write(dana, item(1), AT);
  await setup.write(dana, item(2), AT);
  const { actor, item: row } = importedWrite(
    dana,
    {
      class: "semantic",
      content: "Dana pays the invoices on Fridays.",
      confidence: 0.7,
      valid_from: "2026-10-01T00:00:00Z",
      valid_to: null,
      ttl: null,
      status: "active",
      provenance: { kind: "user" },
      ref: "engram-bundle:counts",
    },
    { id: id(3), scope: "person:dana", lineage: [] },
  );
  await setup.write(actor, row, AT);
  const counting = countingDb(raw);
  accessTime(counting.db, AT);
  const deps = { db: counting.db, adapter, policy: TWIN, newId };
  return { counting, deps, plane: createPlane(deps) };
}

type Scenario = (s: Awaited<ReturnType<typeof seeded>>) => Promise<unknown>;

/** A low-confidence write by dana's agent: denied by the person rule's floor, after every consent check. */
const lowConfidence = item(10, { confidence: 0.01 });

const SCENARIOS: Record<string, Scenario> = {
  "allowed person write": ({ plane }) => plane.write(agent, item(11), AT),
  "its check": ({ plane }) => plane.checkWrite(agent, item(12), AT),
  "team write": ({ plane }) => plane.write(dana, item(13, { scope: "team:core" }), AT),
  "person write denied after the consent check": ({ plane }) =>
    plane.write(agent, lowConfidence, AT),
  "its check, denied": ({ plane }) => plane.checkWrite(agent, lowConfidence, AT),
  "non-member denial": ({ plane }) => plane.write(sam, item(14), AT),
  "owner's acceptance": ({ plane }) =>
    plane.promote(dana, id(3), "person:dana", AT, { review: true }),
  read: ({ plane }) => plane.read(dana, { text: "fact", at: AT }),
  offboarding: ({ deps }) => offboard(deps, dana, { person: "person:dana", roles: [] }, AT),
};

/**
 * Statements per scenario at main (49cb39cc) and on card TW40's branch, and
 * since card GV3 (`now`), whose indexed projection moves them with no
 * declaration involved: each append that changes an item reads and writes
 * the projection's head and moves its counts, each read event counts the
 * reads of the items it returns, a read reads the head and what changed
 * since its snapshot, and the retired-content rule looks a content up by
 * the head's digest key; each statement reads a few rows where a scan read
 * the projection whole (count.test.ts). Its review (2026-12-21): a model's
 * write or check looks its content up among the retired by the head's key and
 * the digest index, two statements, where the map's size had read the whole
 * scope in one; a read reads its snapshot's last event again (to know the
 * snapshot whole) and counts its reads in one statement. Card GV4: each
 * append that can change reach writes the reach epoch, one statement more
 * (an offboarding appends five such events here). Card GV5: a new item's
 * write keeps the text index, two statements (its row and its words); an
 * erasure takes each item's two out, and the offboarding merges the
 * index's segments, one more. Card GV51: a read building its principal
 * snapshot reads the reach's columns and its granted rows apart, one more.
 * Card GV21: an acceptance looks up by key the items its answer names, before
 * its commit, where it read every item of the log after it, one less.
 * Card GV59d2: a refused act reads no row of the item it names, one less; an
 * acceptance asks what it is decided on by index, two more, where four of its
 * statements read every event of the log. With its migration, a held write
 * notes where its event stands, one more, and an erasure takes what each item
 * once said, one more an item and one for the scope's sealed words; and a
 * handle looks once for the tables, when it first writes to one. An answer by
 * them asks after it whether they still answered, one more an acceptance.
 * Card GV59d4: an event that names a scope adds to the timeline's totals, one
 * statement, and a refusal to its lanes and its items apart too, three.
 */
const EXPECTED: Record<string, { main: number; branch: number; now: number }> = {
  "allowed person write": { main: 17, branch: 17, now: 23 },
  "its check": { main: 5, branch: 5, now: 6 },
  "team write": { main: 15, branch: 15, now: 21 },
  "person write denied after the consent check": { main: 6, branch: 6, now: 9 },
  "its check, denied": { main: 3, branch: 3, now: 2 },
  "non-member denial": { main: 6, branch: 6, now: 9 },
  "owner's acceptance": { main: 23, branch: 22, now: 28 },
  read: { main: 8, branch: 8, now: 16 },
  // Card TW11: one more, the DELETE of the person's rows of withholds (side-tables.ts).
  // Card TW19: one more, the DELETE of the person's row of voice_locks.
  // Card TW18: one more, the DELETE of the rows of review_marks naming the person.
  // Card GV49's fix pass: one more, the log's first digest key looked up for the
  // facet commitments (log/facet-commit.ts); no key here, so nothing else.
  // Card GV19: one more, the DELETE of every projection snapshot an erasure leaves stale.
  // Card GV69: two more, the erase events of the person scope read for the records an
  // earlier offboarding left in a store, and the scope's marks for one it completes.
  // Card GV59d3: six more, with the erasure and again at the report: the
  // DELETE of every store mark, and the count of erasures read and moved.
  // Card GV59d4: eight more, for the events of it that name a scope.
  offboarding: { main: 35, branch: 39, now: 91 },
};

async function countOf(scenario: Scenario): Promise<QueryCounts> {
  const s = await seeded();
  s.counting.reset();
  await scenario(s);
  return s.counting.counts();
}

describe("statements with no declaration (card TW40's review, F2)", () => {
  for (const [name, scenario] of Object.entries(SCENARIOS))
    test(`${name}: the branch's count, beside main's`, async () => {
      const c = await countOf(scenario);
      if (process.env.ENGRAM_PRINT_COUNTS) process.stdout.write(`COUNT ${name}: ${c.statements}\n`);
      expect(c.statements).toBe(EXPECTED[name]?.now);
    });

  test("only the offboarding asks more than main, by one DELETE per person-keyed table (cards TW40, TW11, TW19 and TW18); the acceptance asks one less", () => {
    const more: Record<string, number> = { offboarding: 4, "owner's acceptance": -1 };
    for (const [name, { main, branch }] of Object.entries(EXPECTED))
      expect(branch - main, name).toBe(more[name] ?? 0);
  });
});
