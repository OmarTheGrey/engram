// Card GV24's review, finding 1: view as does the same work whatever the
// named actor is granted. Exact and by counts, as card GV8's timing parity
// is: over pairs of logs that differ only in what the viewer may not know,
// Plane.viewAs runs the same statements, reads the same rows, parses the same
// bodies, computes the same hashes and admits as many items, and answers
// alike.
//
// Both logs hold one history the viewer (dana) reads: items in two teams and
// in dana's own scope, some of dana's own granted to sam, one of them
// withheld by dana when the log is marked. Log B then differs by:
//
// - live grants to sam on items dana reads and does not own (which the first
//   build ranked for sam and then dropped, so its time told of the grant);
// - items dana may not read: zed's, granted to sam or not, and sam's own;
// - when the log is marked, facet withholds by zed and by sam, whose scope
//   the viewer names in the actor it describes.
//
// Dana asks as sam, described as a member of some teams and of sam's own
// scope, or of zed's too, which is false and changes nothing.
//
// Not claimed, as in card GV8: the database's own work (an index's depth, the
// size of a stored body).
//
// Guards against vacuity: runs with a grant on another owner's item that sam
// reaches no other way, runs that showed a row, runs marked.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test, vi } from "vitest";
import { countingDb } from "../../bench/count.ts";
import type { Actor } from "../../src/actor.ts";
import { migrate } from "../../src/db/migrate.ts";
import { createPlane, type Plane } from "../../src/plane.ts";
import type { MemoryItem } from "../../src/schema.ts";
import { type Backend, forEachBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";
import { testPolicy } from "../unit/plane/helpers.ts";

const work = vi.hoisted(() => ({ parsed: 0, hashed: 0, admitted: 0 }));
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
// Each item the read filter admits: an item ranked only to be dropped is work.
vi.mock("../../src/policy/evaluate.ts", async (original) => {
  const m = await original<typeof import("../../src/policy/evaluate.ts")>();
  return {
    ...m,
    evaluateRead: (...a: Parameters<typeof m.evaluateRead>) => {
      const d = m.evaluateRead(...a);
      if (d.admitted) work.admitted++;
      return d;
    },
  };
});

const RUNS = Number(process.env.ENGRAM_VIEW_AS_RUNS ?? 60);
const T0 = "2026-12-01T00:00:00Z";
const AT = "2026-12-20T10:00:00Z";
const LIVE = "2027-06-01T00:00:00Z";
const DANA = "person:dana";
const SAM = "person:sam";
const ZED = "person:zed";
const WORDS = ["freeze", "deploy", "budget"] as const;
const FACETS = ["tone", "identity", "preferences"] as const;
const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const POLICY = testPolicy({ id: "gv24-parity" });

const person = (id: string, more: string[] = []): Actor => ({
  id,
  level: "person",
  memberships: [id, ...more],
  source: "user",
});
const itemOf = (n: number, scope: string, owner: string, words: string[], granted: boolean) =>
  ({
    id: ID(n),
    class: "semantic",
    scope,
    owner,
    content: `${words.join(" ")} note ${n}`,
    provenance: { kind: "user", ref: "p", hash: `sha256:${"0".repeat(64)}`, actor: owner },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: granted ? [{ to: SAM, class: "semantic", mode: "read", expires: LIVE }] : [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

interface Case {
  read: { scope: string; words: string[]; grantedInB: boolean }[];
  own: { words: string[]; granted: boolean; withheld: boolean }[];
  hidden: { owner: string; words: string[]; granted: boolean }[];
  marked: boolean;
  facets: number;
  sams: string[];
  question: string[];
  k: number;
  search: boolean;
  /** The plane built on the text index (card GV67). */
  index: boolean;
}
const words = fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 3 });
const arbCase: fc.Arbitrary<Case> = fc.record({
  read: fc.array(
    fc.record({ scope: fc.constantFrom("team:x", "team:y"), words, grantedInB: fc.boolean() }),
    { minLength: 1, maxLength: 8 },
  ),
  own: fc.array(fc.record({ words, granted: fc.boolean(), withheld: fc.boolean() }), {
    maxLength: 3,
  }),
  hidden: fc.array(fc.record({ owner: fc.constantFrom(ZED, SAM), words, granted: fc.boolean() }), {
    maxLength: 5,
  }),
  marked: fc.boolean(),
  facets: fc.integer({ min: 0, max: FACETS.length }),
  sams: fc.constantFrom<string[]>([], ["team:x"], ["team:x", "team:y"], [ZED], ["team:y", ZED]),
  question: fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 2 }),
  k: fc.constantFrom(1, 2, 10),
  search: fc.boolean(),
  index: fc.boolean(),
});

async function log(backend: Backend, c: Case, differs: boolean) {
  const raw = backend.open();
  migrate(raw);
  const counter = countingDb(raw);
  const ids = { n: 900_000 };
  const plane: Plane = createPlane({
    db: counter.db,
    adapter: createFakeAdapter({ search: c.search }),
    policy: POLICY,
    ...(c.index ? { retrieval: { pipeline: "index" as const } } : {}),
    newId: () => ID(++ids.n),
  });
  const put = async (owner: Actor, i: MemoryItem) => {
    const { event } = await plane.write(owner, i, T0);
    expect(event.decision, event.reason).toBe("allow");
  };
  let n = 0;
  for (const r of c.read)
    await put(
      person("person:w", [r.scope]),
      itemOf(++n, r.scope, "person:w", r.words, differs && r.grantedInB),
    );
  for (const o of c.own) {
    await put(person(DANA), itemOf(++n, DANA, DANA, o.words, o.granted));
    if (c.marked && o.withheld)
      expect((await plane.withhold(person(DANA), { item_id: ID(n) }, T0)).decision).toBe("allow");
  }
  // Marked in both logs, whatever dana withholds.
  if (c.marked)
    expect((await plane.withhold(person(DANA), { facet: "tone" }, T0)).decision).toBe("allow");
  if (differs) {
    for (const [j, h] of c.hidden.entries())
      await put(person(h.owner), itemOf(500 + j, h.owner, h.owner, h.words, h.granted));
    if (c.marked)
      for (const facet of FACETS.slice(0, c.facets))
        for (const p of [ZED, SAM])
          expect((await plane.withhold(person(p), { facet }, T0)).decision).toBe("allow");
  }
  ids.n = 990_000;
  return { plane, counter, close: () => raw.close() };
}

forEachBackend((backend: Backend) => {
  describe(`card GV24: view as does the same work, on ${backend.name}`, () => {
    test("whatever the named actor is granted, holds or withholds that the viewer may not know", async () => {
      const seen = { grants: 0, rows: 0, marked: 0 };
      await fc.assert(
        fc.asyncProperty(arbCase, async (c) => {
          const measured = async (differs: boolean) => {
            const l = await log(backend, c, differs);
            const dana = person(DANA, ["team:x", "team:y"]);
            const calls = [];
            for (const actor of [person(SAM, c.sams), person(SAM)]) {
              l.counter.reset();
              Object.assign(work, { parsed: 0, hashed: 0, admitted: 0 });
              const r = await l.plane.viewAs(dana, {
                actor,
                question: c.question.join(" "),
                k: c.k,
                at: AT,
              });
              const done = { counts: l.counter.counts(), ...work };
              const { seq: _seq, ...event } = r.event;
              calls.push({ shown: { ...r, event }, done });
            }
            l.close();
            return calls;
          };
          const plain = await measured(false);
          const other = await measured(true);
          expect(other.map((x) => x.shown)).toEqual(plain.map((x) => x.shown));
          expect(other.map((x) => x.done)).toEqual(plain.map((x) => x.done));
          if (c.read.some((r) => r.grantedInB && !c.sams.includes(r.scope))) seen.grants++;
          if (plain.some((x) => x.shown.rows.length > 0)) seen.rows++;
          if (c.marked && c.facets > 0) seen.marked++;
        }),
        { numRuns: backend.runs(RUNS), seed: seedFor(`view-as-parity-${backend.name}`) },
      );
      expect(
        // Postgres runs a few of the cases, so it is held to having shown rows.
        backend.name === "sqlite" ? Object.values(seen).every((n) => n > 0) : seen.rows > 0,
        `the run must meet a grant, a row and a mark; it saw ${JSON.stringify(seen)}`,
      ).toBe(true);
    }, 180_000);
  });
});
