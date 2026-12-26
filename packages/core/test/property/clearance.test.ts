// The twelfth invariant (card GV10; ADR 0072 decisions 4 and 12; ADR 0073
// decisions 2 and 30): clearance, on SQLite and embedded Postgres. Over
// random categories, defaults, clearances by membership, by reader level, by
// purpose and by category, purpose reaches, labels, grants and memberships:
//
// 1. No read (with text, by id, narrowed), guard or guard on the text index
//    returns an item whose level exceeds its reader's clearance in the
//    item's category for the stated purpose (a category the clearance does
//    not name counting as no clearance), judged by the oracle's own reading
//    (`clearedFor`, src/oracle.ts), never by policy/clearance.ts. Every item
//    returned is also one invariant 1's `readable` admits.
// 2. The answer to the reader is the same whether such items exist or not:
//    the same log with every item above the reader's clearance left out
//    answers it alike, item for item, explanation for explanation, in its
//    `filtered` count and in the read event as the reader is shown it.
//
// 3. Card GV34: a guard naming a random audience (up to two members, of
//    random levels and memberships, one of them granted items at random)
//    returns no item that the reader or any member could not read: each
//    item returned is one invariant 1's `readable` and `clearedFor` admit
//    for every recipient (the oracle's `audienceAdmits`), clearance thus
//    judged at the lowest among them in the item's category. And its answer
//    is the same on the log without every item some recipient may not read.
//
// Guards against vacuity: the runs must hold items above clearance that the
// reader reaches by scope and by grant, admitted items, and items the reader
// may read that an audience excludes, a tenth of the runs' worth each.
//
// ENGRAM_CLEARANCE_RUNS sets the run count on SQLite (Postgres runs
// backend.runs of it). A failure prints fast-check's seed and path.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { migrate } from "../../src/db/migrate.ts";
import { appendEvent } from "../../src/events.ts";
import { createPlane, type Plane, type ReadResult } from "../../src/plane.ts";
import type { Grant, MemoryItem, Policy, SensitivityLevel } from "../../src/schema.ts";
import { type Backend, forEachBackend } from "../db/backends.ts";
import { seedFor } from "../generators.ts";
import { testPolicy } from "../unit/plane/helpers.ts";
import { audienceAdmits, clearedFor, readable } from "./oracle.ts";

const RUNS = Number(process.env.ENGRAM_CLEARANCE_RUNS ?? 60);
const AT = "2026-12-24T10:00:00Z";
const WRITTEN = "2026-12-01T00:00:00Z";
const ID = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const LEVELS: SensitivityLevel[] = ["public", "normal", "private", "sensitive"];
const CATEGORIES = ["general", "pay", "health"] as const;
const TEAMS = ["team:platform", "team:legal", "team:payroll"] as const;
const PURPOSES = ["payroll", "support"] as const;
const READER = "person:rita";
const OWNER = "person:omar";
/** The audience's members (card GV34); a seed may grant the first of them an item. */
const MEMBERS = ["person:sam", "person:li"] as const;
const WORDS = ["salary", "freeze", "audit"] as const;

const arbLevel = fc.constantFrom(...LEVELS);
const arbReach: fc.Arbitrary<Record<string, SensitivityLevel>> = fc
  .subarray([...CATEGORIES])
  .chain((cats) =>
    fc
      .tuple(...cats.map(() => arbLevel))
      .map((ls) => Object.fromEntries(cats.map((c, i) => [c, ls[i] as SensitivityLevel]))),
  );

/** A policy with clearance: every group and purpose named at most once, every category declared. */
const arbPolicy: fc.Arbitrary<Policy> = fc
  .record({
    defaults: fc.subarray(["semantic", "episodic"] as const).chain((classes) =>
      fc.tuple(
        ...classes.map((cls) =>
          fc.record({
            scope: fc.constant("team" as const),
            class: fc.constant(cls),
            level: arbLevel,
            category: fc.constantFrom(...CATEGORIES),
          }),
        ),
      ),
    ),
    groups: fc.array(
      fc.record({
        group: fc.constantFrom<string>(...TEAMS, "reader:person", "reader:team"),
        purpose: fc.constantFrom<string | undefined>(undefined, ...PURPOSES),
        reach: arbReach,
      }),
      { maxLength: 7 },
    ),
    reach: fc.array(
      fc.record({
        purpose: fc.constantFrom(...PURPOSES),
        level: arbLevel,
        category: fc.constantFrom<string | undefined>(undefined, ...CATEGORIES),
      }),
      { maxLength: 3 },
    ),
  })
  .map(({ defaults, groups, reach }) => {
    const seenGroups = new Set<string>();
    const clearance = groups.flatMap((g) => {
      const key = `${g.group}/${g.purpose ?? "*"}`;
      if (seenGroups.has(key)) return [];
      seenGroups.add(key);
      const who = g.group.startsWith("reader:")
        ? { reader: g.group.slice("reader:".length) as "person" | "team" }
        : { member: g.group };
      return [
        { ...who, ...(g.purpose === undefined ? {} : { purpose: g.purpose }), reach: g.reach },
      ];
    });
    const seenReach = new Set<string>();
    const reaches = reach.filter((r) => {
      const key = `${r.purpose}/${r.category ?? "*"}`;
      if (seenReach.has(key)) return false;
      seenReach.add(key);
      return true;
    });
    return testPolicy({
      purposes: {
        list: [...PURPOSES],
        ...(reaches.length === 0
          ? {}
          : {
              reach: reaches.map((r) => ({
                purpose: r.purpose,
                level: r.level,
                ...(r.category === undefined ? {} : { category: r.category }),
              })),
            }),
      },
      sensitivity: { categories: [...CATEGORIES], defaults: [...defaults], clearance },
    });
  });

interface Seed {
  scope: string;
  cls: "semantic" | "episodic";
  level: SensitivityLevel | undefined;
  category: string | undefined;
  mine: boolean;
  granted: boolean;
  /** Card GV34: granted to the audience's first member too. */
  samGranted: boolean;
  status: "active" | "retired";
  words: string[];
}

const arbSeed: fc.Arbitrary<Seed> = fc.record({
  scope: fc.constantFrom<string>(...TEAMS, OWNER),
  cls: fc.constantFrom("semantic" as const, "episodic" as const),
  level: fc.constantFrom<SensitivityLevel | undefined>(undefined, ...LEVELS),
  // `travel` is a category no policy here declares: no reader but its owner.
  category: fc.constantFrom<string | undefined>(undefined, undefined, ...CATEGORIES, "travel"),
  mine: fc.boolean(),
  granted: fc.boolean(),
  samGranted: fc.boolean(),
  status: fc.constantFrom("active" as const, "active" as const, "retired" as const),
  words: fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 2 }),
});

interface Case {
  policy: Policy;
  seeds: Seed[];
  memberships: string[];
  level: "person" | "team";
  purpose: string | undefined;
  question: string[];
  /** Card GV34: the audience of the guards that name one. */
  audience: Actor[];
}

/**
 * A member of the audience: the reader's like (its level and team
 * memberships, so the same clearance entries apply to it, and only the
 * owner's exception and the reader's grants tell them apart), open (a
 * person-level member of every team, so every team's clearance entries
 * decide for it), or at random.
 */
const arbMember = fc.record({
  id: fc.constantFrom(...MEMBERS),
  kind: fc.constantFrom("like" as const, "open" as const, "open" as const, "random" as const),
  level: fc.constantFrom("person" as const, "team" as const),
  memberships: fc.subarray([...TEAMS]),
});

const arbCase: fc.Arbitrary<Case> = fc
  .record({
    policy: arbPolicy,
    seeds: fc.array(arbSeed, { minLength: 1, maxLength: 8 }),
    memberships: fc.subarray([...TEAMS]),
    level: fc.constantFrom("person" as const, "person" as const, "team" as const),
    purpose: fc.constantFrom<string | undefined>(undefined, undefined, ...PURPOSES),
    question: fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 2 }),
    members: fc.array(arbMember, { minLength: 1, maxLength: 2 }),
  })
  .map(({ members, ...c }) => ({
    ...c,
    audience: members.map(
      (m): Actor =>
        m.kind === "like"
          ? { id: m.id, level: c.level, memberships: [...c.memberships] }
          : m.kind === "open"
            ? { id: m.id, level: "person", memberships: [...TEAMS] }
            : { id: m.id, level: m.level, memberships: m.memberships },
    ),
  }));

function itemOf(s: Seed, n: number): MemoryItem {
  const owner = s.mine ? READER : OWNER;
  const scope = s.scope === OWNER && s.mine ? READER : s.scope;
  const grants: Grant[] = [
    ...(s.granted
      ? [{ to: READER, class: s.cls, mode: "read" as const, expires: "2027-06-01T00:00:00Z" }]
      : []),
    ...(s.samGranted
      ? [{ to: MEMBERS[0], class: s.cls, mode: "read" as const, expires: "2027-06-01T00:00:00Z" }]
      : []),
  ];
  const labelled = s.level !== undefined || s.category !== undefined;
  return {
    id: ID(n),
    class: s.cls,
    scope,
    owner,
    content: `${s.words.join(" ")} note ${n}`,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: owner },
    confidence: 0.9,
    valid_from: "2026-11-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants,
    version: 1,
    lineage: [],
    status: s.status,
    store_ref: null,
    ...(s.level === undefined ? {} : { sensitivity: s.level }),
    ...(s.category === undefined ? {} : { category: s.category }),
    schema_version: labelled ? 2 : 1,
  } as MemoryItem;
}

/** A plane on `backend` under `policy` holding `items`, each planted in the store and the log. */
async function planeWith(backend: Backend, policy: Policy, items: readonly MemoryItem[]) {
  const db = backend.open();
  migrate(db);
  const adapter = createFakeAdapter();
  let n = 0;
  const deps = { db, adapter, policy, newId: () => ID(900_000 + ++n) };
  for (const it of items) {
    await adapter.write(it);
    appendEvent(db, {
      id: ID(800_000 + Number(it.id.slice(-6))),
      ts: WRITTEN,
      op: "write",
      item_id: it.id,
      actor: it.owner,
      scope_from: null,
      scope_to: it.scope,
      decision: "allow",
      reason: "planted",
      policy_id: `${policy.id}/write/team`,
      item: it,
      schema_version: it.schema_version,
    });
  }
  return {
    db,
    plane: createPlane(deps),
    indexed: createPlane({ ...deps, retrieval: { pipeline: "index" } }),
  };
}

const readerOf = (c: Case): Actor => ({
  id: READER,
  level: c.level,
  memberships: [READER, ...c.memberships],
  source: "user",
});

/** What the reader is shown of a read, but the event's seq (the log's length, which differs). */
const shown = (r: ReadResult) => ({
  items: r.items.map((i) => i.id),
  explanations: r.explanations,
  filtered: r.filtered,
  event: { id: r.event.id, reason: r.event.reason, item_ids: r.event.item_ids },
});

/** Every call this file makes of the reader, in a fixed order, each as the reader is shown it. */
async function answers(
  env: { plane: Plane; indexed: Plane },
  reader: Actor,
  c: Case,
  ids: readonly string[],
) {
  const question = c.question.join(" ");
  const purpose = c.purpose === undefined ? {} : { purpose: c.purpose };
  const out: { call: string; result: ReturnType<typeof shown> }[] = [];
  out.push({
    call: "read",
    result: shown(await env.plane.read(reader, { text: question, at: AT, ...purpose })),
  });
  out.push({
    call: "read all",
    result: shown(await env.plane.read(reader, { at: AT, ...purpose })),
  });
  out.push({
    call: "narrowed",
    result: shown(
      await env.plane.read(reader, {
        text: question,
        at: AT,
        within: { scopes: [...TEAMS] },
        ...purpose,
      }),
    ),
  });
  for (const id of ids)
    out.push({
      call: `by id ${id}`,
      result: shown(await env.plane.readById(reader, id, { at: AT, ...purpose })),
    });
  for (const [name, p] of [
    ["guard", env.plane],
    ["guard on the index", env.indexed],
  ] as const) {
    const g = await p.guard(reader, { question, k: 100, at: AT, ...purpose });
    out.push({
      call: name,
      result: shown({
        items: g.items,
        explanations: g.explanations,
        filtered: g.filtered,
        event: g.event,
      }),
    });
  }
  return out;
}

/**
 * Card GV34: the guards naming the case's audience, on the store's search
 * and the text index, asked every word, so every item matches and the
 * audience alone decides what is returned.
 */
async function audienceAnswers(env: { plane: Plane; indexed: Plane }, reader: Actor, c: Case) {
  const question = WORDS.join(" ");
  const purpose = c.purpose === undefined ? {} : { purpose: c.purpose };
  const out: { call: string; result: ReturnType<typeof shown> }[] = [];
  for (const [name, p] of [
    ["guard with an audience", env.plane],
    ["guard on the index with an audience", env.indexed],
  ] as const) {
    const g = await p.guard(reader, { question, k: 100, at: AT, audience: c.audience, ...purpose });
    out.push({
      call: name,
      result: shown({
        items: g.items,
        explanations: g.explanations,
        filtered: g.filtered,
        event: g.event,
      }),
    });
  }
  return out;
}

describe("the twelfth invariant: clearance (card GV10)", () => {
  forEachBackend((backend) => {
    const name =
      "no read or guard returns an item above its reader's clearance, and the answer is the same without such items";
    test(name, async () => {
      let aboveByScope = 0;
      let aboveByGrant = 0;
      let admitted = 0;
      let heardAdmitted = 0;
      let excludedByAudience = 0;
      await fc.assert(
        fc.asyncProperty(arbCase, async (c) => {
          const reader = readerOf(c);
          const items = c.seeds.map((s, i) => itemOf(s, i + 1));
          const above = items.filter((i) => !clearedFor(c.policy, reader, i, c.purpose));
          const ids = items.map((i) => i.id);
          for (const i of above) {
            if (reader.memberships.includes(i.scope)) aboveByScope++;
            else if (i.grants.length > 0) aboveByGrant++;
          }
          const full = await planeWith(backend, c.policy, items);
          const got = await answers(full, reader, c, ids);
          for (const { call, result } of got)
            for (const id of result.items) {
              const it = items.find((i) => i.id === id) as MemoryItem;
              expect(clearedFor(c.policy, reader, it, c.purpose), `${call} returned ${id}`).toBe(
                true,
              );
              expect(readable(c.policy, reader, it, AT), `${call} returned ${id}`).toBe(true);
              admitted++;
            }
          const kept = items.filter((i) => !above.includes(i));
          const without = await planeWith(backend, c.policy, kept);
          expect(await answers(without, reader, c, ids)).toEqual(got);
          // Card GV34: an audience narrows to what every recipient may read.
          const recipients = [reader, ...c.audience];
          const heard = await audienceAnswers(full, reader, c);
          for (const { call, result } of heard)
            for (const id of result.items) {
              const it = items.find((i) => i.id === id) as MemoryItem;
              expect(
                audienceAdmits(c.policy, recipients, it, AT, c.purpose),
                `${call} returned ${id}`,
              ).toBe(true);
              heardAdmitted++;
            }
          for (const i of items)
            if (
              readable(c.policy, reader, i, AT) &&
              clearedFor(c.policy, reader, i, c.purpose) &&
              !audienceAdmits(c.policy, recipients, i, AT, c.purpose)
            )
              excludedByAudience++;
          const common = items.filter((i) =>
            audienceAdmits(c.policy, recipients, i, AT, c.purpose),
          );
          const narrowed = await planeWith(backend, c.policy, common);
          // The narrowed log has answered no call before: its event ids differ.
          const idless = (rs: typeof heard) =>
            rs.map(({ call, result }) => ({
              call,
              result: { ...result, event: { ...result.event, id: "" } },
            }));
          expect(idless(await audienceAnswers(narrowed, reader, c))).toEqual(idless(heard));
          full.db.close();
          without.db.close();
          narrowed.db.close();
        }),
        { numRuns: backend.runs(RUNS), seed: seedFor(`${backend.name} ${name}`) },
      );
      const floor = Math.max(1, Math.floor(backend.runs(RUNS) / 10));
      expect(
        aboveByScope,
        "items above clearance in a scope the reader may read",
      ).toBeGreaterThanOrEqual(floor);
      expect(aboveByGrant, "items above clearance granted to the reader").toBeGreaterThanOrEqual(
        floor,
      );
      expect(admitted, "items returned").toBeGreaterThanOrEqual(floor);
      expect(heardAdmitted, "items returned to an audience").toBeGreaterThanOrEqual(floor);
      expect(
        excludedByAudience,
        "items the reader may read that an audience excludes",
      ).toBeGreaterThanOrEqual(floor);
    }, 600_000);
  });
});
