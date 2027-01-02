// Card GV51, GV50 item 7: a guard on the text index ranks its candidates from
// the index's hit counts, its totals made by the float additions the sum of
// each item's components makes, and builds the components (which tokenise
// the content again) only for the items it shows. Bit for bit:
//
// 1. totalFromHits equals the sum of the components card GV5 built for every
//    admitted candidate, over generated items, questions and confidences
//    (Object.is, so even a last bit apart fails).
// 2. A generated test on SQLite and embedded Postgres: over random corpora
//    (items in the asker's scopes, items granted to it with a live or an
//    expired grant, items it does not reach, candidates awaiting review,
//    items whose validity has ended, under erasure.mode shred or not, so a
//    person scope's items are sealed), questions, fetch limits and caps
//    (above and below one another), a guard's ranked ids, ranks, totals and
//    components equal the pre-card formulation computed here from the
//    projection: the fetch's order and limit, the read filter, the total as
//    the sum of components, a stable sort by total, the cap.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { sealableOn } from "../../../src/crypto/sealed.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { currentItems } from "../../../src/events.ts";
import { scoreComponents } from "../../../src/plane/retrieve.ts";
import {
  type Fetched,
  fetchOrder,
  matchedTerms,
  termComponents,
  totalFromHits,
  wordTerms,
} from "../../../src/plane/text-index.ts";
import { createPlane, type PlaneDeps } from "../../../src/plane.ts";
import { evaluateRead, readableScope } from "../../../src/policy/evaluate.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const WORDS = ["release", "freeze", "budget", "rota", "deploy", "rollback", "the", "café", "Q3"];

/** The pre-card total: the sum of the components card GV5 built, added up from 0 in their order. */
function sumOfParts(
  item: MemoryItem,
  words: readonly string[],
  sealed: boolean,
  at: string,
): { parts: Record<string, number>; total: number } {
  const parts = {
    ...termComponents(matchedTerms(item.content, words), words, sealed),
    ...scoreComponents(item, at, undefined),
  };
  return { parts, total: Object.values(parts).reduce((a, b) => a + b, 0) };
}

describe("totalFromHits", () => {
  test("is the sum of an item's components, bit for bit", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 6 }),
        fc.array(fc.constantFrom(...WORDS), { minLength: 0, maxLength: 8 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.integer({ min: 0, max: 400 }),
        fc.boolean(),
        (question, body, confidence, days, sealed) => {
          const words = wordTerms(question.join(" "));
          const it = item(1, {
            content: body.join(" "),
            confidence,
            valid_from: new Date(Date.parse(AT) - days * 86_400_000).toISOString(),
          });
          const want = sumOfParts(it, words, sealed, AT);
          const got = totalFromHits(
            matchedTerms(it.content, words).length,
            words.length,
            scoreComponents(it, AT, undefined),
          );
          expect(Object.is(got, want.total), `${got} against ${want.total}`).toBe(true);
        },
      ),
      { numRuns: 2000, seed: 51 },
    );
  });
});

const READER: Actor = {
  id: "person:r",
  level: "person",
  memberships: ["person:r", "team:a", "org:acme"],
  source: "user",
};
const WRITER: Actor = {
  id: "person:w",
  level: "person",
  memberships: ["person:w", "team:a", "team:b", "org:acme"],
  source: "user",
};

interface Spec {
  scope: "team:a" | "team:b" | "person:r" | "org:acme";
  words: string[];
  confidence: number;
  day: number;
  grant: "none" | "live" | "expired" | "episodic";
  ended: boolean;
}

const spec: fc.Arbitrary<Spec> = fc.record({
  scope: fc.constantFrom("team:a", "team:b", "person:r", "org:acme"),
  words: fc.array(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 5 }),
  confidence: fc.constantFrom(0.5, 0.6, 0.7, 0.8, 0.9, 1, 0.55, 0.65),
  day: fc.integer({ min: 1, max: 20 }),
  grant: fc.constantFrom("none", "live", "expired", "episodic"),
  ended: fc.boolean(),
});

/**
 * What the guard returns, computed from the projection as the code before card
 * GV51 ranked it; a question of common words alone offers nothing since card
 * GV35's second review, where card GV5 offered every reached item.
 */
function expected(
  items: readonly MemoryItem[],
  policy: Policy,
  question: string,
  fetch: number,
  k: number,
  at: string,
  sealed: (scope: string) => boolean,
): { id: string; rank: number; total: number; parts: Record<string, number> }[] {
  const words = wordTerms(question);
  const reached = items.filter((i) =>
    readableScope(policy, READER, i.scope) && READER.memberships.includes(i.scope)
      ? true
      : i.grants.some((g) => g.to === READER.id),
  );
  const offered: Fetched[] = reached.flatMap((i) => {
    const hits = matchedTerms(i.content, words).length;
    return hits > 0
      ? [
          {
            id: i.id,
            hits,
            // Card GV7: live is what the read filter admits at the guard's times.
            live: evaluateRead(policy, READER, i, at, at).admitted,
            valid_from: i.valid_from,
          },
        ]
      : [];
  });
  const chosen = new Set(
    [...offered]
      .sort(fetchOrder)
      .slice(0, fetch)
      .map((f) => f.id),
  );
  const candidates = reached.filter((i) => chosen.has(i.id));
  const admitted = candidates
    .filter((i) => evaluateRead(policy, READER, i, at, at).admitted)
    .map((i) => ({ i, ...sumOfParts(i, words, sealed(i.scope), at) }));
  admitted.sort((a, b) => b.total - a.total);
  return admitted
    .slice(0, k)
    .map(({ i, parts, total }, r) => ({ id: i.id, rank: r + 1, total, parts }));
}

forEachBackend((backend: Backend) => {
  describe(`card GV51's ranking on ${backend.name}`, () => {
    test("a guard's ranking from the hit counts is the pre-card ranking, bit for bit", async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(spec, { minLength: 1, maxLength: 24 }),
          fc.array(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 4 }),
          fc.integer({ min: 1, max: 12 }),
          fc.integer({ min: 1, max: 12 }),
          fc.boolean(),
          async (specs, q, fetch, k, shred) => {
            const db = backend.migrated();
            try {
              migrate(db);
              const policy: Policy = shred
                ? testPolicy({ id: "test+shred", erasure: { mode: "shred" } })
                : testPolicy();
              let n = 0;
              const deps: PlaneDeps = {
                db,
                adapter: createFakeAdapter(),
                policy,
                newId: () => id(900_000 + ++n),
                retrieval: { pipeline: "index", fetch },
                ...(shred ? { keyProvider: fakeKeyProvider({ seed: "gv51" }) } : {}),
              };
              const plane = createPlane(deps);
              for (const [j, s] of specs.entries()) {
                const owner = s.scope === "person:r" ? READER : WRITER;
                const grants =
                  s.grant === "none"
                    ? []
                    : [
                        {
                          to: READER.id,
                          class:
                            s.grant === "episodic" ? ("episodic" as const) : ("semantic" as const),
                          mode: "read" as const,
                          expires:
                            s.grant === "expired" ? "2026-10-02T00:00:00Z" : "2027-06-01T00:00:00Z",
                        },
                      ];
                const valid_from = `2026-10-${String(s.day).padStart(2, "0")}T00:00:00Z`;
                await plane.write(
                  owner,
                  item(j + 1, {
                    scope: s.scope,
                    owner: owner.id,
                    content: s.words.join(" "),
                    confidence: s.confidence,
                    valid_from,
                    valid_to: s.ended ? "2026-10-21T00:00:00Z" : null,
                    grants,
                  } as Partial<MemoryItem>),
                  AT,
                );
              }
              const question = q.join(" ");
              const got = await plane.guard(READER, { question, k, at: AT });
              const want = expected(
                currentItems(db),
                policy,
                question,
                fetch,
                k,
                got.event.ts,
                (scope) => sealableOn(db, scope),
              );
              const shown = got.explanations.map((e) => ({
                id: e.item_id,
                rank: e.rank,
                total: e.score.total,
                parts: e.score.components,
              }));
              expect(shown.map((e) => e.id)).toEqual(want.map((e) => e.id));
              for (const [j, e] of shown.entries()) {
                const w = want[j] as (typeof want)[number];
                expect(e.rank).toBe(w.rank);
                expect(Object.is(e.total, w.total), `${e.id}: ${e.total} against ${w.total}`).toBe(
                  true,
                );
                expect(Object.entries(e.parts)).toEqual(Object.entries(w.parts));
              }
            } finally {
              db.close();
            }
          },
        ),
        { numRuns: backend.runs(40), seed: 51 },
      );
    }, 300_000);
  });
});
