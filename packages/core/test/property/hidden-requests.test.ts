// Card GV59d2's parity arm, beside GV59d1's hidden-work.test.ts: what the
// approval queue, and an approval, a refusal or a timeline that names an item
// by its id, ask of the log is the same whether a request the asker may not
// be told of exists or not. On SQLite and embedded Postgres, under redaction
// and under erasure.mode shred.
//
// The pair. Two logs hold one shared history: requests sam may see, in a team
// and, when the case makes it a member there, in dana's scope, waiting,
// approved and refused. Log B then holds what log A does not, every one kept
// from sam:
// - requests in a scope it does not read, on items that were in no other;
// - requests above its clearance, in the team and in dana's scope;
// - requests on items dana withholds, one by one or by a facet;
// - a question asked of dana and an answer of dana's twin held for her, which
//   only she is shown, whoever else is a member of her scope;
// - what became of an item of the team once it was moved out of sam's reach;
// - what else dana withholds, of items sam may see and of others: more rows
//   for items, and other facets;
// - items of zed's own that name one sam may see as their source, each accepted
//   by zed (card GV73).
// What sam may see names some of the hidden ids as its source, in both logs.
// Statements, rows, the characters they return, transactions, bodies opened
// and, on Postgres, round trips are equal on both, and so is every answer. The ids the acts name are the
// hidden ones: in log A no item has them, so the pair says too that a held
// item is refused as an id the log never held.
//
// Stated, as ADR 0076 states it for a guard, and left out here: under shred,
// an item its owner withholds by a facet is told only by opening it.
//
// ENGRAM_HIDDEN_REQUESTS_RUNS sets the run count (Postgres: backend.runs of it).
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { expect, test, vi } from "vitest";
import { countingDb } from "../../bench/count.ts";
import { migrate } from "../../src/db/migrate.ts";
import { postgresWire } from "../../src/db/postgres.ts";
import { appendEvent } from "../../src/events.ts";
import {
  TWIN_ANSWER_ASK_MARK,
  TWIN_ANSWER_FORMAT,
  TWIN_ANSWER_REF,
  TWIN_ANSWER_WORDS,
} from "../../src/plane/answer-record.ts";
import { itemEvents } from "../../src/plane/item-events.ts";
import { type Actor, createPlane, type Plane, type PlaneDeps } from "../../src/plane.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";
import {
  type Backend,
  forEachBackend,
  freshSchema,
  openInSchema,
  postgresUrl,
} from "../db/backends.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import { seedFor } from "../generators.ts";
import { id, item, testPolicy } from "../unit/plane/helpers.ts";

const work = vi.hoisted(() => ({ parsed: 0 }));
vi.mock("../../src/crypto/sealed.ts", async (original) => {
  const m = await original<typeof import("../../src/crypto/sealed.ts")>();
  return {
    ...m,
    parseItem: (...a: Parameters<typeof m.parseItem>) => {
      work.parsed++;
      return m.parseItem(...a);
    },
    parseEvent: (...a: Parameters<typeof m.parseEvent>) => {
      work.parsed++;
      return m.parseEvent(...a);
    },
  };
});

const RUNS = Number(process.env.ENGRAM_HIDDEN_REQUESTS_RUNS ?? 60);
const T_SHARED = "2026-12-01T00:00:00Z";
const T_HIDDEN = "2026-12-10T00:00:00Z";
const AT = "2026-12-20T10:00:00Z";
const HELD_FACET = "projects";

const person = (name: string, more: string[] = []): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...more],
  source: "user",
});
const DANA = person("dana", ["team:x"]);
const ADA = person("ada", ["team:x", "team:far"]);
const ZED = person("zed", ["team:far"]);

const POLICY: Policy = (() => {
  const base = testPolicy({ id: "gv59d2-hidden" });
  return {
    ...base,
    write: base.write.map((r) => ({ ...r, requires_review: true })),
    sensitivity: {
      categories: ["general"],
      clearance: [{ reader: "person", reach: { general: "private" } }],
    },
    approval: {
      routes: [
        { scope: "team", approvers: ["person:ada", "person:sam"], expires_after: 90 * 86_400 },
        { scope: "person", approvers: ["owner"], expires_after: 90 * 86_400 },
      ],
    },
  } as Policy;
})();

type Hidden = "far" | "clearance-team" | "clearance-dana" | "withheld" | "facet" | "ask" | "hold";
interface Case {
  /** Whether sam is a member of dana's scope. */
  member: boolean;
  shred: boolean;
  shown: { place: "team" | "dana"; fate: "waits" | "approved" | "refused" }[];
  hidden: { how: Hidden; fate: "waits" | "refused" }[];
  /** An item of the team that left it for a scope sam does not read, and how often it changed there. */
  moved: number;
  /** How many more withholds dana set. */
  kept: number;
  /** How many items of zed's own name an item sam may see as their source. */
  named: number;
}
const arbCase: fc.Arbitrary<Case> = fc.record({
  member: fc.boolean(),
  shred: fc.boolean(),
  shown: fc.array(
    fc.record({
      place: fc.constantFrom<"team" | "dana">("team", "dana"),
      fate: fc.constantFrom<"waits" | "approved" | "refused">(
        "waits",
        "waits",
        "approved",
        "refused",
      ),
    }),
    { minLength: 1, maxLength: 4 },
  ),
  hidden: fc.array(
    fc.record({
      how: fc.constantFrom<Hidden>(
        "far",
        "clearance-team",
        "clearance-dana",
        "withheld",
        "facet",
        "ask",
        "hold",
      ),
      fate: fc.constantFrom<"waits" | "refused">("waits", "waits", "refused"),
    }),
    { minLength: 1, maxLength: 6 },
  ),
  moved: fc.integer({ min: 0, max: 3 }),
  kept: fc.integer({ min: 0, max: 4 }),
  named: fc.integer({ min: 0, max: 3 }),
});

interface Log {
  db: ReturnType<Backend["open"]>;
  counter: ReturnType<typeof countingDb>;
  /** The characters the statements' rows returned since it was last set to none. */
  returned: { n: number };
  deps: PlaneDeps;
  plane: Plane;
  ids: { from: number; n: number };
}
function openLog(backend: Backend, shred: boolean): Log {
  const db =
    backend.name === "postgres"
      ? openInSchema(postgresUrl() as string, freshSchema())
      : backend.migrated();
  migrate(db);
  const returned = { n: 0 };
  const wide = (row: object | undefined) => {
    for (const v of Object.values(row ?? {})) returned.n += String(v).replaceAll(/\d+/g, "").length;
  };
  // Without its digits: the longer log's head and its events' places are longer numbers.
  const counter = countingDb({
    ...{ dialect: db.dialect, close: () => db.close(), exec: (sql: string) => db.exec(sql) },
    transaction: (fn, options) => db.transaction(fn, options),
    prepare: (sql) => {
      const s = db.prepare(sql);
      return {
        run: (...p) => s.run(...p),
        get: (...p) => {
          const row = s.get(...p);
          wide(row);
          return row;
        },
        all: (...p) => {
          const rows = s.all(...p);
          rows.forEach(wide);
          return rows;
        },
      };
    },
  });
  const ids = { from: 700_000, n: 0 };
  const deps: PlaneDeps = {
    db: counter.db,
    adapter: createFakeAdapter({ search: false }),
    policy: shred ? { ...POLICY, erasure: { mode: "shred" } } : POLICY,
    newId: () => id(ids.from + ++ids.n),
    ...(shred ? { keyProvider: fakeKeyProvider({ seed: "gv59d2-hidden" }) } : {}),
  };
  return { db, counter, returned, deps, plane: createPlane(deps), ids };
}

const allowed = async (
  act: Promise<{ decision?: string; event: { decision: string; reason: string } }>,
) => {
  const { event } = await act;
  expect(event.decision, event.reason).toBe("allow");
};
const held = (log: Log, n: number, by: Actor, over: Partial<MemoryItem>, at: string) =>
  allowed(log.plane.write(by, item(n, { owner: by.id, ...over } as Partial<MemoryItem>), at));

async function shared(log: Log, c: Case): Promise<void> {
  for (const [i, s] of c.shown.entries()) {
    const scope = s.place === "team" ? "team:x" : DANA.id;
    // A held answer is shown to a co-member of its scope in the timeline, so its id is no secret there.
    const lineage = c.hidden.flatMap((h, k) => (c.member && h.how === "hold" ? [] : [id(100 + k)]));
    await held(log, i + 1, DANA, { scope, lineage }, T_SHARED);
    const by = s.place === "team" ? ADA : DANA;
    if (s.fate === "approved")
      await allowed(log.plane.promote(by, id(i + 1), scope, T_SHARED, { review: true }));
    if (s.fate === "refused") await allowed(log.plane.refuse(by, id(i + 1), "no", T_SHARED));
  }
  // An item that leaves the team in both logs; what follows is log B's alone.
  await held(log, 50, ADA, { scope: "team:x" }, T_SHARED);
  await held(log, 50, ADA, { scope: "team:far", version: 2 }, T_SHARED);
  // Dana withholds an item and a facet in both, so that no row of hers is news.
  await held(log, 51, DANA, { scope: DANA.id }, T_SHARED);
  await allowed(log.plane.withhold(DANA, { item_id: id(51) }, T_SHARED) as never);
  await allowed(log.plane.withhold(DANA, { facet: HELD_FACET }, T_SHARED) as never);
}

const seen: Record<Hidden | "moved" | "kept" | "sealed" | "member" | "named", number> = {
  far: 0,
  "clearance-team": 0,
  "clearance-dana": 0,
  withheld: 0,
  facet: 0,
  ask: 0,
  hold: 0,
  moved: 0,
  kept: 0,
  sealed: 0,
  member: 0,
  named: 0,
};

/** What log B holds and log A does not: the ids of its items. */
async function hide(log: Log, c: Case): Promise<number[]> {
  log.ids.from = 800_000;
  const out: number[] = [];
  let asked = false;
  for (const [i, h] of c.hidden.entries()) {
    const n = 100 + i;
    const label = { sensitivity: "sensitive", category: "general", schema_version: 2 } as const;
    // Under shred only opening tells a facet (stated above), so it is a withheld item.
    const how = h.how === "facet" && c.shred ? "withheld" : h.how;
    if (how === "ask" && asked) continue;
    if (how === "far") await held(log, n, ZED, { scope: "team:far" }, T_HIDDEN);
    if (how === "clearance-team") await held(log, n, DANA, { scope: "team:x", ...label }, T_HIDDEN);
    if (how === "clearance-dana") await held(log, n, DANA, { scope: DANA.id, ...label }, T_HIDDEN);
    if (how === "withheld") {
      await held(log, n, DANA, { scope: DANA.id }, T_HIDDEN);
      await allowed(log.plane.withhold(DANA, { item_id: id(n) }, T_HIDDEN) as never);
    }
    if (how === "facet")
      await held(
        log,
        n,
        DANA,
        { scope: DANA.id, content: { facet: HELD_FACET, key: "current", value: `v${n}` } },
        T_HIDDEN,
      );
    if (how === "ask") {
      asked = true;
      await allowed(log.plane.askPerson(ZED, DANA.id, "which team owns it?", T_HIDDEN));
    }
    if (how === "hold") holdAnswer(log, n);
    if (how !== "ask") {
      // A held answer is left out of a co-member's list, not of the timeline
      // it reads the scope by, so there its id is no secret (visible.ts).
      if (how !== "hold" || !c.member) out.push(n);
      if (h.fate === "refused" && how !== "hold" && how !== "clearance-team")
        await allowed(log.plane.refuse(how === "far" ? ADA : DANA, id(n), "no", T_HIDDEN));
    }
    seen[how]++;
    if (c.shred && how !== "far" && how !== "clearance-team") seen.sealed++;
  }
  for (let v = 0; v < c.moved; v++) {
    await held(log, 50, ADA, { scope: "team:far", version: 3 + v }, T_HIDDEN);
    seen.moved++;
  }
  for (let k = 0; k < c.named; k++) {
    const mine = { scope: ZED.id, lineage: [id((k % c.shown.length) + 1)] };
    await held(log, 70 + k, ZED, mine, T_HIDDEN);
    await allowed(log.plane.promote(ZED, id(70 + k), ZED.id, T_HIDDEN, { review: true }));
    seen.named++;
  }
  for (let k = 0; k < c.kept; k++) {
    const what =
      k % 2 === 0 ? { item_id: id(60 + k) } : { facet: k === 1 ? "people" : "decisions" };
    if (k % 2 === 0) await held(log, 60 + k, DANA, { scope: DANA.id }, T_HIDDEN);
    await allowed(log.plane.withhold(DANA, what as never, T_HIDDEN) as never);
    seen.kept++;
  }
  return out;
}

/** An answer of dana's twin held for her, as the responder records one (plane/twin-answer.ts). */
function holdAnswer(log: Log, n: number): void {
  const read = id(600_000 + n);
  const record = {
    twin_answer: {
      format: TWIN_ANSWER_FORMAT,
      path: "answer",
      asker: ZED.id,
      read_id: read,
      cited_item_ids: [],
      model: null,
      text: "the platform team",
      stamp: {},
    },
  };
  const it = item(n, {
    scope: DANA.id,
    owner: DANA.id,
    class: "episodic",
    content: record,
    status: "candidate",
    provenance: {
      kind: "model",
      ref: `${TWIN_ANSWER_REF}${TWIN_ANSWER_ASK_MARK}${read}`,
      hash: `sha256:${"0".repeat(64)}`,
      actor: DANA.id,
    },
  } as Partial<MemoryItem>);
  appendEvent(log.deps.db, {
    id: log.deps.newId(),
    ts: T_HIDDEN,
    op: "write",
    item_id: it.id,
    actor: DANA.id,
    scope_from: null,
    scope_to: DANA.id,
    decision: "allow",
    reason: `allowed; ${TWIN_ANSWER_WORDS}: held for review`,
    policy_id: "engram/twin/answer",
    item: it,
    schema_version: 1,
  });
}

/** Everything sam asks, with what each call cost; the ids named are the hidden ones. */
async function asked(log: Log, c: Case, hidden: readonly number[]) {
  const sam = person("sam", ["team:x", ...(c.member ? [DANA.id] : [])]);
  log.ids.from = 850_000;
  log.ids.n = 0;
  const out: unknown[] = [];
  const ask = async (name: string, call: () => unknown) => {
    log.counter.reset();
    log.returned.n = 0;
    work.parsed = 0;
    const trips = postgresWire(log.db)?.roundTrips ?? 0;
    const answer = JSON.stringify(await call(), (k, v) => (k === "seq" ? undefined : v));
    out.push({
      name,
      answer,
      counts: log.counter.counts(),
      returned: log.returned.n,
      parsed: work.parsed,
      trips: (postgresWire(log.db)?.roundTrips ?? 0) - trips,
    });
  };
  await ask("the list", () => log.plane.approvals(sam, AT));
  // What sam may see, dana's own among it where sam reads her scope. An
  // approval of one too, which sam is refused: who confirmed the item was once
  // asked of every write of its scope, the hidden ones among them.
  for (const [i] of c.shown.entries()) {
    await ask(`the events of ${i + 1}`, () => itemEvents(log.deps, sam, id(i + 1), AT));
    await ask(`an approval of ${i + 1}`, () =>
      log.plane.promote(sam, id(i + 1), "team:x", AT, { review: true, reviewedVersion: 9 }),
    );
    await ask(`a refusal of ${i + 1}`, () => log.plane.refuse(sam, id(i + 1), "no", AT));
  }
  for (const n of [...hidden, 999]) {
    await ask(`the requests on ${n}`, () => log.plane.approvals(sam, AT, [id(n)]));
    await ask(`the events of ${n}`, () => itemEvents(log.deps, sam, id(n), AT));
    await ask(`an approval of ${n}`, () =>
      log.plane.promote(sam, id(n), "team:x", AT, { review: true, reviewedVersion: 1 }),
    );
    await ask(`a refusal of ${n}`, () => log.plane.refuse(sam, id(n), "no", AT));
  }
  await ask("the list again", () => log.plane.approvals(sam, AT));
  return out;
}

async function run(backend: Backend, c: Case): Promise<void> {
  const a = openLog(backend, c.shred);
  const b = openLog(backend, c.shred);
  try {
    await shared(a, c);
    await shared(b, c);
    const hidden = await hide(b, c);
    if (c.member) seen.member++;
    expect(await asked(b, c, hidden)).toEqual(await asked(a, c, hidden));
  } finally {
    a.db.close();
    b.db.close();
  }
}

const NAME = "a request the asker may not be told of adds no statement, row, body or round trip";
forEachBackend((backend) => {
  // Each way to be hidden on its own, to a member of the person's scope and to one of the team alone.
  for (const how of [
    "far",
    "clearance-team",
    "clearance-dana",
    "withheld",
    "facet",
    "ask",
    "hold",
  ] as const)
    for (const member of [true, false])
      test(`${how} is hidden from ${member ? "a member" : "an outsider"} without a trace`, () =>
        run(backend, {
          member,
          shred: false,
          shown: [
            { place: "team", fate: "waits" },
            { place: "dana", fate: "waits" },
          ],
          hidden: [
            { how, fate: "waits" },
            { how, fate: "refused" },
          ],
          moved: 0,
          kept: 0,
          named: 0,
        }));

  for (const shred of [false, true])
    test(`what else a person withholds is no work of who reads their scope${shred ? ", under shred" : ""}`, () =>
      run(backend, {
        ...{
          member: true,
          shred,
          hidden: [{ how: "far", fate: "waits" }],
          moved: 0,
          kept: 4,
          named: 0,
        },
        shown: [
          { place: "dana", fate: "waits" },
          { place: "dana", fate: "approved" },
        ],
      }));

  test("what became of an item once it left the reader's scopes is no work of the reader's", () =>
    run(backend, {
      member: false,
      shred: false,
      shown: [{ place: "team", fate: "waits" }],
      hidden: [{ how: "far", fate: "waits" }],
      moved: 5,
      kept: 0,
      named: 0,
    }));

  test("an item another names as its source is none of the work, nor of the answer, of who reads it", () =>
    run(backend, {
      member: false,
      shred: false,
      shown: [
        { place: "team", fate: "waits" },
        { place: "team", fate: "approved" },
      ],
      hidden: [{ how: "far", fate: "waits" }],
      moved: 0,
      kept: 0,
      named: 3,
    }));

  for (const shred of [false, true])
    test(`a new version promoted out of the reader's sight answers as an id the log never held${shred ? ", under shred" : ""}`, async () => {
      const log = openLog(backend, shred);
      try {
        const ada = person("ada", ["team:x", "org"]);
        const sam = person("sam", ["team:x"]);
        await held(log, 1, DANA, { scope: "team:x" }, T_SHARED);
        const done = await log.plane.promote(ada, id(1), "org", T_SHARED, { review: true });
        expect(done.decision, done.event.reason).toBe("allow");
        const next = done.item?.id as string;
        const cost = (who: Actor, x: string) => {
          log.counter.reset();
          work.parsed = 0;
          const trips = postgresWire(log.db)?.roundTrips ?? 0;
          const events = itemEvents(log.deps, who, x, AT);
          const spent = (postgresWire(log.db)?.roundTrips ?? 0) - trips;
          return { events, parsed: work.parsed, spent, ...log.counter.counts() };
        };
        // Sam's timeline shows the promotion with no id, so the id finds nothing.
        expect(cost(sam, next)).toEqual(cost(sam, id(999)));
        expect(cost(ada, next).events).toHaveLength(1);
      } finally {
        log.db.close();
      }
    });

  test(NAME, async () => {
    await fc.assert(
      fc.asyncProperty(arbCase, (c) => run(backend, c)),
      { numRuns: backend.runs(RUNS), seed: seedFor(NAME) },
    );
    for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(0);
  }, 900_000);
});
