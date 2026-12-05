// Card TW7's property: keyed slots. After any sequence of keyed writes by the
// person, by the person's agent and by a co-holder, with clock advances
// (none, so writes at one instant), backdated and bounded windows and
// replacements of a named fact, on the real Plane under the twin profile:
//
// 1. one open window: no two active facts of a single-valued slot (person,
//    scope, facet, key) have overlapping validity windows;
// 2. no superseding event without the person's own act: every allowed event
//    a keyed write appends on an item other than the one it writes is a
//    close (only valid_to moves, earlier) of a fact of the writer's own slot,
//    by a user-sourced writer who owns it; an agent's or a co-holder's write
//    changes no other item;
// 3. lineage carries no taint: no allowed write of a fact of a trusted kind
//    (the person's own) names in its lineage an item that ever held model,
//    compaction or external content, read from the log by this test's own
//    walk, so every fact the person wrote can still be granted. (A model's
//    proposal names what it would replace; it is model content, never
//    granted, whatever its lineage.)
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { currentItems } from "../../src/events.ts";
import { createPlane, type PlaneDeps } from "../../src/plane.ts";
import { parsePolicy } from "../../src/policy/load.ts";
import type { MemoryEvent, MemoryItem } from "../../src/schema.ts";
import { factOf } from "../../src/twin/facets.ts";
import { cardinalityOf, writeFact } from "../../src/twin/slots.ts";
import { sqliteBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";

const PROFILE = new URL("../../../pi-package/profiles/twin.yaml", import.meta.url);
const POLICY = parsePolicy(readFileSync(PROFILE, "utf8"), "twin.yaml");
const RUNS = Number(process.env.ENGRAM_SLOTS_RUNS ?? 120);
const ID = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;
/** Instant n: n hours after 2026-10-01. */
const t = (n: number) => new Date(Date.UTC(2026, 9, 1, n)).toISOString().replace(".000Z", "Z");

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "role:lead"],
  source: "user",
};
const WRITERS: Record<string, Actor> = {
  dana: DANA,
  agent: { ...DANA, source: "model" },
  // Since the review fix pass: the person's import actor writes her slot, as a proposal.
  import: { ...DANA, id: "import:person:dana", source: "import" },
  sam: {
    id: "person:sam",
    level: "person",
    memberships: ["person:sam", "role:lead"],
    source: "user",
  },
};

const SLOTS = [
  { facet: "preferences", key: "meetings" },
  { facet: "identity", key: "role" },
  { facet: "expertise", key: "work_skills" },
] as const;

interface Op {
  who: keyof typeof WRITERS;
  slot: number;
  value: string;
  scope: "own" | "role:lead";
  /** Hours the clock moves before the write: 0 writes at the same instant as the last. */
  advance: number;
  /** Hours the new fact's start lies before the call (a backdated write), if any. */
  backdate: number | null;
  /** Hours its window lasts, if bounded. */
  bounded: number | null;
  /** Replace the n-th fact written so far, if any. */
  replaces: number | null;
}

const arbOp: fc.Arbitrary<Op> = fc.record({
  who: fc.constantFrom("dana", "dana", "dana", "agent", "agent", "sam", "import"),
  slot: fc.integer({ min: 0, max: SLOTS.length - 1 }),
  value: fc.constantFrom("a", "b", "c", "d"),
  scope: fc.constantFrom("own", "own", "own", "role:lead"),
  advance: fc.constantFrom(0, 1, 1, 2, 24),
  backdate: fc.option(fc.integer({ min: 1, max: 30 }), { freq: 6 }),
  bounded: fc.option(fc.integer({ min: 1, max: 30 }), { freq: 6 }),
  replaces: fc.option(fc.integer({ min: 0, max: 12 }), { freq: 4 }),
});

const UNTRUSTED = new Set(["model", "compaction", "external"]);

/** Whether an id ever held untrusted content in an allowed version, or names one that did, transitively. */
function tainted(events: readonly MemoryEvent[], id: string, seen = new Set<string>()): boolean {
  if (seen.has(id)) return false;
  seen.add(id);
  const versions = events.filter((e) => e.decision === "allow" && e.item?.id === id);
  if (versions.some((e) => UNTRUSTED.has(e.item?.provenance.kind ?? ""))) return true;
  return versions.some((e) => (e.item?.lineage ?? []).some((l) => tainted(events, l, seen)));
}

const overlap = (a: MemoryItem, b: MemoryItem) =>
  (a.valid_to === null || b.valid_from < a.valid_to) &&
  (b.valid_to === null || a.valid_from < b.valid_to) &&
  (a.valid_to === null || a.valid_from < a.valid_to) &&
  (b.valid_to === null || b.valid_from < b.valid_to);

const ONE_OPEN =
  "after any sequence of keyed writes, a single-valued slot has one open window at any time";

describe("keyed slots (card TW7)", () => {
  test(ONE_OPEN, async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(arbOp, { minLength: 1, maxLength: 14 }), async (ops) => {
        const db = openSqlite(":memory:");
        migrate(db);
        let n = 0;
        const deps: PlaneDeps = {
          db,
          adapter: createFakeAdapter(),
          policy: POLICY,
          newId: () => ID(++n),
        };
        const plane = createPlane(deps);
        const written: string[] = [];
        let hour = 0;
        for (const op of ops) {
          hour += op.advance;
          const at = t(hour);
          const actor = WRITERS[op.who] as Actor;
          const slot = SLOTS[op.slot] as (typeof SLOTS)[number];
          const start = op.backdate === null ? hour : hour - op.backdate;
          const target = op.replaces === null ? undefined : written[op.replaces];
          const mark = plane.events().length;
          const before = new Map(
            plane
              .events()
              .filter((e) => e.decision === "allow" && e.item)
              .map((e) => [e.item?.id as string, e.item as MemoryItem]),
          );
          let answer: Awaited<ReturnType<typeof writeFact>> | undefined;
          try {
            answer = await writeFact(
              deps,
              actor,
              {
                fact: { facet: slot.facet, key: slot.key, value: op.value },
                ...(op.scope === "own" ? {} : { scope: op.scope }),
                ...(op.backdate === null ? {} : { valid_from: t(start) }),
                ...(op.bounded === null ? {} : { valid_to: t(start + op.bounded) }),
                ...(target === undefined ? {} : { replaces: [target] }),
              },
              at,
            );
          } catch (e) {
            // A refused call (a replaced id that is no open fact of the slot) touches nothing.
            expect((e as Error).name).toBe("InvalidCallError");
            expect(plane.events().length).toBe(mark);
            continue;
          }
          if (answer.item !== null) written.push(answer.item.id);

          // 2. Every allowed event on another item is a close by its user-sourced owner.
          for (const e of plane.events().slice(mark)) {
            if (e.decision !== "allow" || !e.item || e.item.id === answer.item?.id) continue;
            const was = before.get(e.item.id);
            expect(was, "an allowed event on an item the call did not write").toBeDefined();
            expect(actor.source, "a close by an actor not user-sourced").toBe("user");
            expect(e.item.owner).toBe(actor.id.replace(/^import:/, ""));
            expect(e.actor).toBe(actor.id);
            // A close (only valid_to moves, earlier) or, since the review fix
            // pass, a retirement: of a guess that starts after the new fact,
            // or of a pending proposal the person's write answered.
            if (e.item.status === "retired") {
              const { status: _s, version: _v, store_ref: _r, ...rest } = e.item;
              const { status: _ws, version: _wv, store_ref: _wr, ...wasRest } = was as MemoryItem;
              expect(rest).toEqual(wasRest);
              continue;
            }
            const { valid_to: to, version: _v, store_ref: _r, ...rest } = e.item;
            const { valid_to: wasTo, version: _wv, store_ref: _wr, ...wasRest } = was as MemoryItem;
            expect(rest).toEqual(wasRest);
            expect(to).not.toBeNull();
            if (wasTo !== null) expect((to as string) < wasTo).toBe(true);
          }
        }

        const events = plane.events();
        const current = new Map<string, MemoryItem>();
        for (const e of events)
          if (e.decision === "allow" && e.item) current.set(e.item.id, e.item);
        // 1. One open window per single-valued slot.
        const facts = [...current.values()].filter((i) => i.status === "active" && factOf(i).ok);
        for (const a of facts)
          for (const b of facts) {
            if (a.id >= b.id) continue;
            const fa = factOf(a);
            const fb = factOf(b);
            if (!fa.ok || !fb.ok) continue;
            if (a.owner !== b.owner || a.scope !== b.scope) continue;
            if (fa.fact.facet !== fb.fact.facet || fa.fact.key !== fb.fact.key) continue;
            if (cardinalityOf(fa.fact.facet, fa.fact.key) !== "single") continue;
            expect(overlap(a, b), `${a.id} and ${b.id} overlap in one slot`).toBe(false);
          }
        // 3. No allowed write of a trusted fact names a tainted item in its lineage.
        for (const e of events) {
          if (e.decision !== "allow" || !e.item || !factOf(e.item).ok) continue;
          if (UNTRUSTED.has(e.item.provenance.kind)) continue;
          for (const l of e.item.lineage)
            expect(tainted(events, l), `${e.item.id} names ${l}`).toBe(false);
        }
      }),
      { numRuns: RUNS, seed: seedFor(ONE_OPEN) },
    );
  }, 240_000);
});

const TWO_HANDLES =
  "keyed writes racing on two handles of one log leave one open window in a single-valued slot";

describe("keyed slots on two handles (card TW7's review fix pass, finding 1)", () => {
  test(TWO_HANDLES, async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            who: fc.constantFrom("dana", "dana", "agent"),
            value: fc.constantFrom("a", "b", "c"),
            handle: fc.boolean(),
          }),
          { minLength: 2, maxLength: 8 },
        ),
        async (ops) => {
          const [one, two] = sqliteBackend.pair();
          migrate(one);
          const store = createFakeAdapter();
          let n = 0;
          const deps = (db: typeof one, base: number): PlaneDeps => ({
            db,
            adapter: store,
            policy: POLICY,
            newId: () => ID(base + ++n),
          });
          const a = deps(one, 100_000);
          const b = deps(two, 200_000);
          createPlane(a);
          createPlane(b);
          try {
            // Two at a time, each at its own instant, one on each handle it names.
            for (let i = 0; i < ops.length; i += 2)
              await Promise.all(
                ops
                  .slice(i, i + 2)
                  .map((op, j) =>
                    writeFact(
                      op.handle ? a : b,
                      WRITERS[op.who] as Actor,
                      {
                        fact: {
                          facet: "preferences",
                          key: "meetings",
                          value: `${op.value}${i + j}`,
                        },
                      },
                      t(i + j),
                    ),
                  ),
              );
            const facts = [...currentItems(one)].filter(
              (i) => i.status === "active" && factOf(i).ok,
            );
            for (const x of facts)
              for (const y of facts)
                if (x.id < y.id) expect(overlap(x, y), `${x.id} and ${y.id} overlap`).toBe(false);
          } finally {
            one.close();
            two.close();
          }
        },
      ),
      { numRuns: Number(process.env.ENGRAM_SLOTS_RUNS ?? 60), seed: seedFor(TWO_HANDLES) },
    );
  }, 600_000);
});
