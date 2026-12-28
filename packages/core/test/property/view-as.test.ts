// Card GV24: view as, over random logs, on SQLite and embedded Postgres.
// Items of three owners in two person scopes and two team scopes, active,
// candidate or retired, labelled or not, some granted to sam; dana views as
// sam, each a member of some of the teams, with a purpose or without, under a
// clearance policy; a question of one or two words; k of 1, 2, 3 or 12. For each:
//
// 1. Soundness: every row is an item dana's own read of the question returned
//    and sam's own read by id, for the same purpose, returns; its level and
//    category are the policy's.
// 2. Completeness, at the largest cap: every item dana's read returned that
//    sam's read by id returns is a row, but those sam reaches only through a
//    grant dana does not own.
// 3. Silence: on a second log without the items dana may not read and
//    without the grants on items that are not dana's, the answer is the same
//    at every cap, but for the ids of its own events.
// 4. The record: one read event, dana's, naming sam; none in sam's name.
//
// Guards against vacuity: rows shown, rows cut by the cap, rows kept back for
// a grant, and hidden items sam reaches are each met.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { migrate } from "../../src/db/migrate.ts";
import { readViewedAs } from "../../src/plane/read-reason.ts";
import { createPlane } from "../../src/plane.ts";
import { effectiveCategory, effectiveLevel } from "../../src/policy/clearance.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";
import { type Backend, forEachBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";
import { testPolicy } from "../unit/plane/helpers.ts";

const RUNS = Number(process.env.ENGRAM_VIEW_AS_RUNS ?? 60);
const AT = "2026-12-25T10:00:00Z";
const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const SCOPES = ["person:dana", "person:sam", "team:x", "team:y"] as const;
const WORDS = ["freeze", "deploy", "budget"] as const;
const OWNERS = ["person:dana", "person:sam", "person:eve"] as const;

const POLICY: Policy = testPolicy({
  id: "gv24-property",
  sensitivity: {
    categories: ["general", "pay"],
    clearance: [
      { reader: "person", reach: { general: "sensitive", pay: "private" } },
      { reader: "person", purpose: "support", reach: { general: "normal" } },
    ],
  },
  purposes: { list: ["support"] },
} as Partial<Policy>);

interface Seed {
  scope: (typeof SCOPES)[number];
  owner: (typeof OWNERS)[number];
  status: "active" | "candidate" | "retired";
  words: string[];
  granted: boolean;
  label: { sensitivity: string; category?: string } | null;
}
interface Case {
  seeds: Seed[];
  danas: string[];
  sams: string[];
  question: string[];
  purpose: "support" | undefined;
  k: number;
  search: boolean;
  /** The plane built on the text index (card GV67), so dana's own match is a guard's. */
  index: boolean;
}

const arbSeed: fc.Arbitrary<Seed> = fc.record({
  scope: fc.constantFrom(...SCOPES, "team:x" as const, "team:x" as const, "team:y" as const),
  owner: fc.constantFrom(...OWNERS),
  status: fc.constantFrom<Seed["status"]>("active", "active", "active", "candidate", "retired"),
  words: fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 2, maxLength: 3 }),
  granted: fc.boolean(),
  label: fc.constantFrom<Seed["label"]>(
    null,
    null,
    null,
    { sensitivity: "private" },
    { sensitivity: "private", category: "pay" },
    { sensitivity: "sensitive", category: "pay" },
  ),
});
// Mostly shared teams, so the two reads overlap.
const teams = fc.constantFrom<string[]>(["team:x", "team:y"], ["team:x", "team:y"], ["team:x"], []);
const arbCase: fc.Arbitrary<Case> = fc.record({
  seeds: fc.array(arbSeed, { minLength: 4, maxLength: 14 }),
  danas: teams,
  sams: teams,
  question: fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 2 }),
  purpose: fc.constantFrom(undefined, undefined, "support" as const),
  k: fc.constantFrom(1, 1, 2, 3, 12),
  search: fc.boolean(),
  index: fc.boolean(),
});

/** Who writes for everyone: a member of every scope. */
const writerOf = (owner: string): Actor => ({
  id: owner,
  level: "person",
  memberships: [...SCOPES],
  source: "user",
});

const itemOf = (s: Seed, n: number, granted: boolean): MemoryItem =>
  ({
    id: ID(n + 1),
    class: "semantic",
    scope: s.scope,
    owner: s.owner,
    content: `${s.words.join(" ")} note ${n}`,
    provenance: { kind: "user", ref: "p", hash: `sha256:${"0".repeat(64)}`, actor: s.owner },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: granted
      ? [
          {
            to: "person:sam",
            class: "semantic",
            mode: "read",
            expires: "2027-03-01T00:00:00Z",
          },
        ]
      : [],
    version: 1,
    lineage: [],
    status: s.status,
    store_ref: null,
    schema_version: s.label === null ? 1 : 2,
    ...(s.label ?? {}),
  }) as MemoryItem;

forEachBackend((backend: Backend) => {
  describe(`card GV24: view as, on ${backend.name}`, () => {
    const title =
      "stays inside the viewer's read, tells nothing of a hidden item or another's grant";
    test(title, async () => {
      const seen = { rows: 0, cut: 0, keptForGrant: 0, hiddenToDana: 0 };
      const build = async (items: readonly MemoryItem[], { search, index }: Case) => {
        const db = backend.open();
        migrate(db);
        let n = 0;
        const plane = createPlane({
          db,
          adapter: createFakeAdapter({ search }),
          policy: POLICY,
          ...(index ? { retrieval: { pipeline: "index" as const } } : {}),
          newId: () => ID(900_000 + ++n),
        });
        for (const i of items) {
          const { event } = await plane.write(writerOf(i.owner), i, AT);
          expect(event.decision, event.reason).toBe("allow");
        }
        return { plane, close: () => db.close() };
      };
      await fc.assert(
        fc.asyncProperty(arbCase, async (c) => {
          const DANA: Actor = {
            id: "person:dana",
            level: "person",
            memberships: ["person:dana", ...c.danas],
            source: "user",
          };
          const SAM: Actor = {
            id: "person:sam",
            level: "person",
            memberships: ["person:sam", ...c.sams],
            source: "user",
          };
          const items = c.seeds.map((s, n) => itemOf(s, n, s.granted));
          const byId = new Map(items.map((i) => [i.id, i]));
          const { plane, close } = await build(items, c);
          const text = c.question.join(" ");
          const purpose = c.purpose === undefined ? {} : { purpose: c.purpose };
          const ask = (k: number) => ({ actor: SAM, question: text, k, at: AT, ...purpose });

          // What dana finds for the question as view as looks for it: as a guard
          // on this plane does, which without the index is as a read does.
          const found = c.index
            ? await plane.guard(DANA, { question: text, k: 100, at: AT })
            : await plane.read(DANA, { text, at: AT });
          const own = found.items.map((i) => i.id);
          const samReads = new Map<string, boolean>();
          for (const i of items) {
            const r = await plane.readById(SAM, i.id, { at: AT, ...purpose });
            if (r.items.length > 0)
              samReads.set(i.id, (r.explanations[0]?.grants_used.length ?? 0) > 0);
          }
          const before = plane.events().length;
          const all = await plane.viewAs(DANA, ask(100));

          // 4. The record.
          const added = plane.events().slice(before);
          expect(added.map((e) => [e.op, e.actor])).toEqual([["read", DANA.id]]);
          expect(readViewedAs(added[0] as never)).toEqual({
            actor: SAM.id,
            level: SAM.level,
            memberships: [...SAM.memberships].sort(),
            purpose: c.purpose ?? null,
          });

          // 1 and 2. Exactly what both read, but another owner's grants.
          const expected = own.filter((id) => {
            const byGrant = samReads.get(id);
            if (byGrant === undefined) return false;
            const kept = byGrant && byId.get(id)?.owner !== DANA.id;
            if (kept) seen.keptForGrant++;
            return !kept;
          });
          expect(all.rows.map((r) => r.item.id)).toEqual(expected);
          for (const r of all.rows) {
            const i = byId.get(r.item.id) as MemoryItem;
            expect([r.level, r.category]).toEqual([
              effectiveLevel(POLICY, i),
              effectiveCategory(POLICY, i),
            ]);
          }
          seen.rows += all.rows.length;
          for (const id of samReads.keys())
            if (byId.get(id)?.status === "active" && !own.includes(id)) seen.hiddenToDana++;

          // 3. Silence: the log dana could tell this one from by nothing it may read.
          const readable = new Set((await plane.read(DANA, { at: AT })).items.map((i) => i.id));
          const bare = await build(
            items
              .filter((i) => readable.has(i.id))
              .map((i) => (i.owner === DANA.id ? i : { ...i, grants: [] })),
            c,
          );
          const told = (r: Awaited<ReturnType<typeof plane.viewAs>>) =>
            r.rows.map((x) => [x.item.id, x.rank, x.admitted_by, x.level, x.category]);
          const capped = await plane.viewAs(DANA, ask(c.k));
          expect(capped.rows.map((r) => r.item.id)).toEqual(expected.slice(0, c.k));
          if (expected.length > c.k) seen.cut++;
          expect(told(await bare.plane.viewAs(DANA, ask(c.k)))).toEqual(told(capped));
          // Closed as each case passes; a failing case's are the hook's to close.
          close();
          bare.close();
        }),
        { numRuns: backend.runs(RUNS), seed: seedFor(`${backend.name} ${title}`) },
      );
      expect(
        // Postgres runs a few of the cases, so it is held to having shown rows.
        backend.name === "sqlite" ? Object.values(seen).every((n) => n > 0) : seen.rows > 0,
        `the run must show rows, cut some, keep some back for a grant and meet hidden items; it saw ${JSON.stringify(seen)}`,
      ).toBe(true);
    }, 180_000);
  });
});
