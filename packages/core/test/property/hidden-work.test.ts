// Card GV59d1's parity arm, beside timing-parity.test.ts: what a guard on the
// text index asks of the log is the same whether something its asker may not
// be told of exists or not. The first build of the card failed it four ways
// (its review, B1 to B4), so each is a case here. On SQLite and embedded
// Postgres, under redaction and under erasure.mode shred, where a person
// scope's content is sealed:
//
// The pair. Two logs hold one shared history: items the asker (person:sam)
// may read, of its own, of a team, of person:dana's scope when the case makes
// it a member there, and granted to it by dana, live, ended or for another
// class, most of them holding the question's words, some naming other ids in
// their lineage. Log B then holds what log A does not, all of it kept from
// the asker:
// - items above its clearance, in the team, in dana's scope or granted to it;
// - items dana withholds, one by one or by a facet, in dana's scope or granted
//   to it, and items of a person who is paused;
// - an item under the id a returned item's lineage names, hidden any of these
//   ways or out of the asker's reach;
// - withholds and a pause that cover nothing the asker reaches, by dana, by a
//   person who granted it nothing, and by the asker of its own items, one and
//   many.
// A guard's statements, prepares, transactions, rows, bodies opened and
// hashes, how wide the rows are that say anything of a withhold, its answer,
// and on Postgres its round trips and how many of its reads ran by a kept plan
// (card GV59d5), are equal on both, for
// an asker's first guard and the next, for a question with words and one with
// none.
//
// Stated, and so left out here (ADR 0076): of sealed content only its opening
// tells the facet, so under shred an item its owner withholds by a facet is
// one row and one body more, to an asker who is a member of that person's
// scope or was granted it; and a class, status and label that only withheld
// items of a scope hold is one row more to a member of that scope.
//
// ENGRAM_HIDDEN_WORK_RUNS sets the run count on SQLite (Postgres runs
// backend.runs of it). A failure prints fast-check's seed and path.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test, vi } from "vitest";
import { countingDb } from "../../bench/count.ts";
import type { Actor } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { postgresWire } from "../../src/db/postgres.ts";
import type { GuardResult } from "../../src/plane/guard.ts";
import { createPlane, type Plane, type PlaneDeps } from "../../src/plane.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";
import { FACETS } from "../../src/twin/facets.ts";
import {
  type Backend,
  forEachBackend,
  freshSchema,
  openInSchema,
  postgresUrl,
} from "../db/backends.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import { seedFor } from "../generators.ts";
import { testPolicy } from "../unit/plane/helpers.ts";

const work = vi.hoisted(() => ({ parsed: 0, hashed: 0 }));
vi.mock("../../src/crypto/sealed.ts", async (original) => {
  const m = await original<typeof import("../../src/crypto/sealed.ts")>();
  return {
    ...m,
    parseItem: (...a: Parameters<typeof m.parseItem>) => {
      work.parsed++;
      return m.parseItem(...a);
    },
  };
});
vi.mock("../../src/content-hash.ts", async (original) => {
  const m = await original<typeof import("../../src/content-hash.ts")>();
  return {
    ...m,
    strictContentHash: (...a: Parameters<typeof m.strictContentHash>) => {
      work.hashed++;
      return m.strictContentHash(...a);
    },
  };
});

const RUNS = Number(process.env.ENGRAM_HIDDEN_WORK_RUNS ?? 80);
const T_SHARED = "2026-12-01T00:00:00Z";
const T_HIDDEN = "2026-12-10T00:00:00Z";
const AT = "2026-12-20T10:00:00Z";
const LIVE = "2027-06-01T00:00:00Z";
const ENDED = "2026-12-05T00:00:00Z";
const uuid = (space: number, n: number) =>
  `0198${space.toString(16).padStart(4, "0")}-0000-7000-8000-${n.toString(16).padStart(12, "0")}`;

const person = (id: string, more: string[] = []): Actor => ({
  id,
  level: "person",
  memberships: [id, ...more],
  source: "user",
});
const DANA = person("person:dana", ["team:x"]);
const ZED = person("person:zed");
/** The facet dana withholds, and one nobody does. */
const HELD = "projects";
const FREE = "tone";

const POLICY: Policy = testPolicy({
  id: "gv59d1-hidden",
  sensitivity: {
    categories: ["general", "pay"],
    clearance: [{ reader: "person", reach: { general: "private" } }],
  },
});

type Place = "own" | "team" | "dana" | "live" | "ended" | "class";
interface Shown {
  place: Place;
  match: boolean;
  facet: boolean;
  /** What its lineage names: nothing, the id the hidden part may hold, or an item both logs hold. */
  lineage: "none" | "hidden" | "shared";
}
interface Hidden {
  how: "clearance" | "item" | "facet" | "out";
  place: "team" | "dana" | "live" | "ended";
  match: boolean;
}
interface Case {
  /** Whether the asker is a member of dana's scope. */
  member: boolean;
  shred: boolean;
  shown: Shown[];
  hidden: Hidden[];
  /** Whether the hidden part's first item has the id lineages name. */
  named: boolean;
  /** Withholds that cover nothing the asker reaches, in log B alone. */
  idle: ("facet" | "facets" | "items" | "item" | "zed" | "own" | "own-facet")[];
  /** Whether dana is paused, in both logs. */
  paused: boolean;
  words: boolean;
  k: number;
}
const arbCase: fc.Arbitrary<Case> = fc.record({
  member: fc.boolean(),
  shred: fc.boolean(),
  shown: fc.array(
    fc.record({
      place: fc.constantFrom<Place>("own", "team", "dana", "live", "live", "ended", "class"),
      match: fc.integer({ min: 0, max: 3 }).map((n) => n > 0),
      facet: fc.boolean(),
      lineage: fc.constantFrom<Shown["lineage"]>("none", "hidden", "hidden", "shared"),
    }),
    { minLength: 1, maxLength: 8 },
  ),
  hidden: fc.array(
    fc.record({
      how: fc.constantFrom<Hidden["how"]>("clearance", "item", "facet", "out"),
      place: fc.constantFrom<Hidden["place"]>("team", "dana", "live", "ended"),
      match: fc.boolean(),
    }),
    { maxLength: 8 },
  ),
  named: fc.boolean(),
  idle: fc.subarray([
    ...["facet", "facets", "items", "item", "zed", "own", "own-facet"],
  ] as Case["idle"]),
  paused: fc.integer({ min: 0, max: 4 }).map((n) => n === 0),
  words: fc.integer({ min: 0, max: 4 }).map((n) => n > 0),
  k: fc.integer({ min: 1, max: 6 }),
});

const LINEAGE_ID = uuid(2, 0);

function itemOf(
  id: string,
  owner: string,
  scope: string,
  over: {
    match: boolean;
    facet?: string;
    grants?: "live" | "ended" | "class";
  } & Partial<MemoryItem>,
): MemoryItem {
  const { match, facet, grants, ...rest } = over;
  const text = `${match ? "amber" : "other"} note ${id.slice(-4)}`;
  return {
    id,
    class: "semantic",
    scope,
    owner,
    content: facet === undefined ? text : { facet, key: "k", value: text },
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: owner },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants:
      grants === undefined
        ? []
        : [
            {
              to: "person:sam",
              class: grants === "class" ? "procedural" : "semantic",
              mode: "read",
              expires: grants === "ended" ? ENDED : LIVE,
            },
          ],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: rest.sensitivity === undefined ? 1 : 2,
    ...rest,
  } as MemoryItem;
}

/** `db`, adding up how wide the rows are that the statements judging withholds return: no other row says anything of one. */
function weighed(db: Db, bytes: { of: number }): Db {
  return {
    ...db,
    prepare(sql) {
      const s = db.prepare(sql);
      if (!sql.includes("facets_held")) return s;
      const weigh = <T>(rows: T): T => {
        bytes.of += JSON.stringify(rows ?? null).length;
        return rows;
      };
      return { ...s, get: (...p) => weigh(s.get(...p)), all: (...p) => weigh(s.all(...p)) };
    },
  };
}

/** One log: its handle, a plane over a counting one, and on Postgres a plane whose reads go ahead. */
interface Log {
  db: Db;
  bytes: { of: number };
  counter: ReturnType<typeof countingDb>;
  plane: Plane;
  ahead: Plane | undefined;
  ids: { space: number; n: number };
}
function openLog(backend: Backend, shred: boolean): Log {
  const db =
    backend.name === "postgres"
      ? openInSchema(postgresUrl() as string, freshSchema())
      : backend.migrated();
  migrate(db);
  const bytes = { of: 0 };
  const counter = countingDb(weighed(db, bytes));
  const ids = { space: 9, n: 0 };
  const deps: PlaneDeps = {
    db: counter.db,
    adapter: createFakeAdapter({ search: false }),
    policy: shred ? { ...POLICY, erasure: { mode: "shred" } } : POLICY,
    newId: () => uuid(ids.space, ++ids.n),
    retrieval: { pipeline: "index" },
    ...(shred ? { keyProvider: fakeKeyProvider({ seed: "gv59d1-hidden" }) } : {}),
  };
  return {
    db,
    bytes,
    counter,
    plane: createPlane(deps),
    ahead: backend.name === "postgres" ? createPlane({ ...deps, db }) : undefined,
    ids,
  };
}

const write = async (log: Log, item: MemoryItem, at: string) => {
  const by = item.owner === DANA.id ? DANA : person(item.owner);
  const { event } = await log.plane.write(by, item, at);
  expect(event.decision, event.reason).toBe("allow");
};
const allowed = async (act: Promise<{ decision: string; event?: { reason: string } | null }>) => {
  const r = await act;
  expect(r.decision, r.event?.reason).toBe("allow");
};

/** Where an item of `place` lies, and the grant that reaches it there. */
const laid = (place: Place | Hidden["place"]) =>
  place === "own"
    ? { owner: "person:sam", scope: "person:sam" }
    : place === "team"
      ? { owner: DANA.id, scope: "team:x" }
      : place === "dana"
        ? { owner: DANA.id, scope: DANA.id }
        : { owner: DANA.id, scope: DANA.id, grants: place };

async function shared(log: Log, c: Case): Promise<void> {
  // One unwithheld item of dana's and of the asker's, so that no hidden item
  // is alone in its class, status and label there (the stated row).
  await write(log, itemOf(uuid(1, 900), DANA.id, DANA.id, { match: false }), T_SHARED);
  await write(log, itemOf(uuid(1, 901), "person:sam", "person:sam", { match: true }), T_SHARED);
  // Something dana withholds that neither log lets the asker reach.
  await write(log, itemOf(uuid(1, 902), DANA.id, DANA.id, { match: true }), T_SHARED);
  await allowed(log.plane.withhold(DANA, { item_id: uuid(1, 902) }, T_SHARED));
  for (const [n, s] of c.shown.entries()) {
    const { owner, scope, ...grant } = laid(s.place);
    await write(
      log,
      itemOf(uuid(1, n + 1), owner, scope, {
        match: s.match,
        ...(s.facet ? { facet: FREE } : {}),
        ...grant,
        lineage: s.lineage === "none" ? [] : s.lineage === "hidden" ? [LINEAGE_ID] : [uuid(1, 901)],
      } as Parameters<typeof itemOf>[3]),
      T_SHARED,
    );
  }
  if (c.paused) await allowed(log.plane.pause(DANA, T_SHARED));
}

/** What log B holds and log A does not; how many of each kind. */
async function hide(log: Log, c: Case, seen: Seen): Promise<void> {
  log.ids.space = 10;
  let facet = false;
  for (const [n, h] of c.hidden.entries()) {
    const id = n === 0 && c.named ? LINEAGE_ID : uuid(2, n + 1);
    // Under shred only opening tells a facet (stated above), so it is a withheld item.
    const how =
      h.how !== "clearance" && h.place === "team"
        ? "out"
        : h.how === "facet" && c.shred
          ? "item"
          : h.how;
    if (how === "out") {
      await write(log, itemOf(id, ZED.id, ZED.id, { match: h.match }), T_HIDDEN);
      seen.out++;
      continue;
    }
    const { owner, scope, ...grant } = laid(h.place);
    await write(
      log,
      itemOf(id, owner, scope, {
        match: h.match,
        ...grant,
        ...(how === "facet" ? { facet: HELD } : {}),
        ...(how === "clearance" ? { sensitivity: "sensitive", category: "general" } : {}),
      } as Parameters<typeof itemOf>[3]),
      T_HIDDEN,
    );
    if (how === "item") await allowed(log.plane.withhold(DANA, { item_id: id }, T_HIDDEN));
    if (how === "facet") facet = true;
    seen[how]++;
    if (c.shred && scope === DANA.id && (c.member || h.place !== "dana")) seen.sealed++;
    if (n === 0 && c.named) seen.named++;
  }
  if (facet || c.idle.includes("facet"))
    await allowed(log.plane.withhold(DANA, { facet: HELD }, T_HIDDEN));
  if (c.idle.includes("facet")) seen.idleFacet++;
  // How much else dana keeps back: every facet no item here has, and twelve
  // items, each withheld.
  if (c.idle.includes("facets"))
    for (const f of FACETS)
      if (f !== HELD && f !== FREE) await allowed(log.plane.withhold(DANA, { facet: f }, T_HIDDEN));
  if (c.idle.includes("items"))
    for (let i = 0; i < 12; i++) {
      await write(
        log,
        itemOf(uuid(2, 700 + i), DANA.id, DANA.id, { match: i % 2 === 0 }),
        T_HIDDEN,
      );
      await allowed(log.plane.withhold(DANA, { item_id: uuid(2, 700 + i) }, T_HIDDEN));
    }
  if (c.idle.includes("item")) {
    await write(log, itemOf(uuid(2, 800), ZED.id, ZED.id, { match: true }), T_HIDDEN);
    await allowed(log.plane.withhold(ZED, { item_id: uuid(2, 800) }, T_HIDDEN));
  }
  if (c.idle.includes("zed")) await allowed(log.plane.pause(ZED, T_HIDDEN));
  if (c.idle.includes("own")) {
    await allowed(log.plane.withhold(person("person:sam"), { item_id: uuid(1, 901) }, T_HIDDEN));
    seen.own++;
  }
  if (c.idle.includes("own-facet"))
    await allowed(log.plane.withhold(person("person:sam"), { facet: FREE }, T_HIDDEN));
}

interface Seen {
  clearance: number;
  item: number;
  facet: number;
  out: number;
  sealed: number;
  named: number;
  idleFacet: number;
  own: number;
  paused: number;
  returned: number;
  noWords: number;
}
const nothing = (): Seen => ({
  clearance: 0,
  item: 0,
  facet: 0,
  out: 0,
  sealed: 0,
  named: 0,
  idleFacet: 0,
  own: 0,
  paused: 0,
  returned: 0,
  noWords: 0,
});

/** What the asker is shown: everything but the seq, which counts every event. */
function shown(g: GuardResult) {
  if (g.event === null) throw new Error("a guard with no event");
  const { seq: _seq, ...event } = g.event;
  return { items: g.items, explanations: g.explanations, filtered: g.filtered, event, cut: g.cut };
}

async function asked(log: Log, c: Case) {
  const sam = person("person:sam", ["team:x", ...(c.member ? [DANA.id] : [])]);
  const query = { question: c.words ? "amber" : "why?", k: c.k, at: AT };
  log.ids.space = 11;
  log.ids.n = 0;
  const out: unknown[] = [];
  for (const name of ["first", "next"]) {
    log.counter.reset();
    work.parsed = 0;
    work.hashed = 0;
    log.bytes.of = 0;
    const g = await log.plane.guard(sam, query);
    out.push({ name, shown: shown(g), counts: log.counter.counts(), ...work, bytes: log.bytes.of });
  }
  if (log.ahead !== undefined)
    for (const name of ["first, sent ahead", "next, sent ahead"]) {
      const before = postgresWire(log.db)?.roundTrips ?? 0;
      const kept = postgresWire(log.db)?.plansKept ?? 0;
      const g = await log.ahead.guard(sam, query);
      const trips = (postgresWire(log.db)?.roundTrips ?? 0) - before;
      // By plans the session keeps (card GV59d5), as a served guard's are.
      expect(postgresWire(log.db)?.unnamed).toBe(false);
      out.push({
        name,
        shown: shown(g),
        trips,
        kept: (postgresWire(log.db)?.plansKept ?? 0) - kept,
      });
    }
  return out;
}

async function run(backend: Backend, c: Case, seen: Seen): Promise<void> {
  const a = openLog(backend, c.shred);
  const b = openLog(backend, c.shred);
  try {
    for (const log of [a, b]) await shared(log, c);
    await hide(b, c, seen);
    const left = await asked(a, c);
    const right = await asked(b, c);
    expect(right).toEqual(left);
    if (c.paused) seen.paused++;
    if (!c.words) seen.noWords++;
    if ((left[0] as { shown: { items: unknown[] } }).shown.items.length > 0) seen.returned++;
  } finally {
    a.db.close();
    b.db.close();
  }
}

/** The review's own cases, each the smallest that showed the leak. */
const bare: Case = {
  member: false,
  shred: false,
  shown: [{ place: "team", match: true, facet: false, lineage: "none" }],
  hidden: [],
  named: false,
  idle: [],
  paused: false,
  words: true,
  k: 5,
};
const many = (h: Hidden, n: number) => Array.from({ length: n }, () => h);
const CASES: readonly [string, Case][] = [
  [
    "B1: forty sealed items withheld in a scope the asker is a member of",
    {
      ...bare,
      member: true,
      shred: true,
      hidden: many({ how: "item", place: "dana", match: true }, 40),
    },
  ],
  [
    "B1: sealed items above clearance, in a scope and granted",
    {
      ...bare,
      member: true,
      shred: true,
      hidden: [
        ...many({ how: "clearance", place: "dana", match: true }, 10),
        ...many({ how: "clearance", place: "live", match: true }, 10),
      ],
    },
  ],
  [
    "B1, B2: a returned item whose lineage names an item above clearance",
    {
      ...bare,
      shown: [{ place: "team", match: true, facet: false, lineage: "hidden" }],
      hidden: [{ how: "clearance", place: "team", match: false }],
      named: true,
    },
  ],
  [
    "B3: a facet withheld by a person who granted the asker an item, covering nothing it reaches",
    {
      ...bare,
      shown: [{ place: "live", match: true, facet: false, lineage: "none" }],
      idle: ["facet"],
    },
  ],
  [
    "B3: the same, for a question with no indexed word",
    {
      ...bare,
      shown: [{ place: "live", match: true, facet: false, lineage: "none" }],
      idle: ["facet"],
      words: false,
    },
  ],
  [
    "a person who keeps back much else, sealed content of theirs granted and in their scope",
    {
      ...bare,
      member: true,
      shred: true,
      shown: [
        { place: "live", match: true, facet: false, lineage: "none" },
        { place: "dana", match: true, facet: true, lineage: "shared" },
      ],
      idle: ["facets", "items"],
    },
  ],
  [
    "B4: the asker withholds its own items",
    { ...bare, shown: many2("own", 12), idle: ["own", "own-facet"] },
  ],
  [
    "B4: items of a paused person whose scope the asker is a member of",
    {
      ...bare,
      member: true,
      paused: true,
      hidden: many({ how: "item", place: "dana", match: true }, 20),
    },
  ],
];
function many2(place: Place, n: number): Shown[] {
  return Array.from({ length: n }, () => ({ place, match: true, facet: true, lineage: "none" }));
}

forEachBackend((backend) => {
  describe(`what is hidden adds no work to a guard, on ${backend.name}`, () => {
    for (const [name, c] of CASES)
      for (const shred of c.shred ? [true] : [false, true])
        test(
          `${name}${shred ? ", sealed" : ""}`,
          () => run(backend, { ...c, shred }, nothing()),
          120_000,
        );

    // Whether a returned item's lineage names nothing, an id out of reach or
    // one never held is no different either (B2).
    test("B2: a lineage of nothing, of a hidden id and of an id never held cost the same", async () => {
      const costs: unknown[] = [];
      for (const lineage of ["none", "hidden", "hidden-held"] as const) {
        const c: Case = {
          ...bare,
          shown: [
            {
              place: "team",
              match: true,
              facet: false,
              lineage: lineage === "none" ? "none" : "hidden",
            },
          ],
          hidden: [{ how: "clearance", place: "team", match: false }],
          named: lineage === "hidden-held",
        };
        const log = openLog(backend, false);
        await shared(log, c);
        await hide(log, c, nothing());
        const answers = (await asked(log, c)) as Record<string, unknown>[];
        // The returned item is wider by the id its own lineage names.
        costs.push(answers.map(({ shown: _shown, bytes: _bytes, ...cost }) => cost));
        log.db.close();
      }
      expect(costs[1]).toEqual(costs[0]);
      expect(costs[2]).toEqual(costs[0]);
    }, 120_000);

    const name = "over random pairs of logs, statements, rows, bodies and round trips are equal";
    test(name, async () => {
      const seen = nothing();
      await fc.assert(
        fc.asyncProperty(arbCase, (c) => run(backend, c, seen)),
        {
          numRuns: backend.runs(RUNS),
          seed: seedFor(`${backend.name} ${name}`),
        },
      );
      process.stdout.write(`GV59d1 hidden ${backend.name} seen ${JSON.stringify(seen)}\n`);
      for (const [what, n] of Object.entries(seen))
        expect(n, `${what}: ${JSON.stringify(seen)}`).toBeGreaterThan(0);
    }, 900_000);
  });
});
