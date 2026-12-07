// Card TW46's acceptance test: the temporal helpers ported from Graphiti
// (getzep/graphiti at 736cc2a1, Apache-2.0). Pure functions that propose and
// never write:
//
// - contradiction between dated facts of one slot: a close of the older at
//   the newer's start only when their windows overlap, nothing when they are
//   disjoint, review for a fact that starts later (card L6's proposals);
// - stated time: a plan or a promise keeps the time it was stated, and a
//   soft deadline is not an end date (Graphiti's own four cases, ported);
// - near-duplicate names: MinHash with 32 permutations, bands of 4 and a
//   Jaccard threshold of 0.9, from a fixed seed, proposing review only.
//
// The property: no proposal closes a fact whose window does not overlap the
// newer fact's.

import { createHash } from "node:crypto";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { overlaps, windowOf } from "../../../src/lint/intervals.ts";
import { jaccard } from "../../../src/lint/near-duplicate.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import {
  buildNameIndex,
  type DatedFact,
  MINHASH,
  minhashSignature,
  nameShingles,
  proposeFactContradictions,
  proposeNearDuplicates,
  statedTimeBounds,
} from "../../../src/twin/temporal.ts";

const ID = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const DAY = (d: number) => new Date(Date.UTC(2026, 0, 1) + d * 86_400_000).toISOString();

const fact = (
  n: number,
  valid_from: string,
  valid_to: string | null,
  over: Partial<Pick<MemoryItem, "status" | "owner" | "scope" | "content">> = {},
): DatedFact => ({
  id: ID(n),
  class: "semantic",
  status: "active",
  owner: "person:dana",
  scope: "person:dana",
  content: { facet: "employment", key: "employer", value: `Employer ${n}` },
  valid_from,
  valid_to,
  ...over,
});

describe("contradiction between dated facts", () => {
  test("an older fact overlapping the newer one is proposed a close at the newer's start", () => {
    const older = fact(1, DAY(0), null);
    const newer = fact(2, DAY(10), null);
    const proposals = proposeFactContradictions(newer, [older]);
    expect(proposals).toEqual([
      expect.objectContaining({ item_id: older.id, action: "close", valid_to: DAY(10) }),
    ]);
  });

  test("disjoint windows propose nothing", () => {
    const older = fact(1, DAY(0), DAY(5));
    const newer = fact(2, DAY(10), null);
    expect(proposeFactContradictions(newer, [older])).toEqual([]);
  });

  test("a fact that starts later than the new one goes to review, never to an expiry", () => {
    const later = fact(1, DAY(20), null);
    const newer = fact(2, DAY(10), null);
    const proposals = proposeFactContradictions(newer, [later]);
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({ item_id: later.id, action: "review", valid_to: null });
  });

  test("only facts of the same slot are candidates", () => {
    const newer = fact(2, DAY(10), null);
    const otherKey = fact(3, DAY(0), null, {
      content: { facet: "employment", key: "title", value: "Engineer" },
    });
    const otherPerson = fact(4, DAY(0), null, { owner: "person:omar" });
    const otherScope = fact(5, DAY(0), null, { scope: "role:lead" });
    const notAFact = fact(6, DAY(0), null, { content: "Dana works at Employer 6" });
    expect(proposeFactContradictions(newer, [otherKey, otherPerson, otherScope, notAFact])).toEqual(
      [],
    );
  });

  test("a list-valued slot keeps its facts open side by side: dates alone propose nothing", () => {
    const list = { facet: "expertise", key: "languages" };
    const older = fact(1, DAY(0), null, { content: { ...list, value: ["TypeScript"] } });
    const newer = fact(2, DAY(10), null, { content: { ...list, value: ["Python"] } });
    expect(proposeFactContradictions(newer, [older])).toEqual([]);
  });

  test("a new item that is not a profile fact proposes nothing", () => {
    const older = fact(1, DAY(0), null);
    const note = fact(2, DAY(10), null, { content: "a note, not a record" });
    expect(proposeFactContradictions(note, [older])).toEqual([]);
  });

  test("property: no proposal closes a fact whose window does not overlap the newer one", () => {
    const window = fc
      .tuple(fc.integer({ min: 0, max: 60 }), fc.option(fc.integer({ min: 0, max: 60 })))
      .map(([from, len]) => [DAY(from), len === null ? null : DAY(from + len)] as const);
    fc.assert(
      fc.property(
        window,
        fc.array(fc.tuple(window, fc.constantFrom("active", "candidate", "retired")), {
          maxLength: 6,
        }),
        ([nf, nt], olds) => {
          const newer = fact(100, nf, nt);
          const candidates = olds.map(([[f, t], status], i) =>
            fact(i + 1, f, t, { status: status as MemoryItem["status"] }),
          );
          for (const p of proposeFactContradictions(newer, candidates)) {
            if (p.action !== "close") continue;
            const c = candidates.find((x) => x.id === p.item_id);
            expect(c).toBeDefined();
            expect(overlaps(windowOf(c as DatedFact), windowOf(newer))).toBe(true);
            expect(p.valid_to).toBe(newer.valid_from);
          }
        },
      ),
      { numRuns: 500, seed: 46 },
    );
  });
});

describe("stated time", () => {
  const STATED = "2020-01-01T00:00:00.000Z";

  // Graphiti's test_future_assertions_are_valid_at_reference_time.
  test.each([
    ["Emma will relocate to Tokyo on December 25, 2022", "2022-12-25T00:00:00.000Z", null],
    [
      "David will launch the TechNova mobile app on September 1, 2026",
      "2026-09-01T00:00:00.000Z",
      null,
    ],
    ["The team will ship version 2.0 by the end of Q3 2025", "2025-09-30T00:00:00.000Z", null],
    ["Maria will pay back the loan by March 2026", null, null],
  ])("a plan keeps the time it was stated: %s", (text, valid_from, valid_to) => {
    const out = statedTimeBounds({ text, stated_at: STATED, valid_from, valid_to });
    expect(out.valid_from).toBe(STATED);
    expect(out.valid_to).toBe(valid_to);
    expect(out.future).toBe(true);
  });

  // Graphiti's test_future_soft_deadline_is_not_invalid_at.
  test("a soft deadline is not an end date", () => {
    const out = statedTimeBounds({
      text: "Alice will complete the project by July 30, 2024",
      stated_at: STATED,
      valid_from: "2024-07-30T00:00:00.000Z",
      valid_to: "2024-07-30T00:00:00.000Z",
    });
    expect(out).toMatchObject({ valid_from: STATED, valid_to: null, deadline_dropped: true });
  });

  test('"by Friday" is not an end date', () => {
    const out = statedTimeBounds({
      text: "I'll send the review by Friday",
      stated_at: "2026-12-07T09:00:00Z",
      valid_from: null,
      valid_to: "2026-12-11T17:00:00Z",
    });
    expect(out).toMatchObject({
      valid_from: "2026-12-07T09:00:00Z",
      valid_to: null,
      deadline_dropped: true,
    });
  });

  // Graphiti's test_future_ongoing_state_end_keeps_invalid_at.
  test("an ongoing state's end is kept", () => {
    const out = statedTimeBounds({
      text: "TinyBirds styles will be unavailable until December 25, 2024",
      stated_at: STATED,
      valid_from: null,
      valid_to: "2024-12-25T00:00:00.000Z",
    });
    expect(out).toMatchObject({
      valid_from: STATED,
      valid_to: "2024-12-25T00:00:00.000Z",
      deadline_dropped: false,
    });
  });

  // Graphiti's test_completed_event_date_is_unchanged.
  test("a completed event keeps its date", () => {
    const out = statedTimeBounds({
      text: "David launched the TechNova mobile app on September 1, 2024",
      stated_at: STATED,
      valid_from: "2024-09-01T00:00:00.000Z",
      valid_to: null,
    });
    expect(out).toMatchObject({
      valid_from: "2024-09-01T00:00:00.000Z",
      valid_to: null,
      future: false,
    });
  });

  test("with no statement time nothing is changed", () => {
    const out = statedTimeBounds({
      text: "Maria will pay back the loan by March 2026",
      stated_at: null,
      valid_from: "2026-03-01T00:00:00Z",
      valid_to: "2026-03-31T00:00:00Z",
    });
    expect(out).toMatchObject({
      valid_from: "2026-03-01T00:00:00Z",
      valid_to: "2026-03-31T00:00:00Z",
      deadline_dropped: false,
    });
  });

  test("a window the rule would end before it starts is left unchanged, with the reason", () => {
    const input = {
      text: "Dana will stay on the team until June 2019",
      stated_at: "2020-01-01T00:00:00Z",
      valid_from: null,
      valid_to: "2019-06-01T00:00:00Z",
    };
    const out = statedTimeBounds(input);
    expect(out).toMatchObject({ valid_from: null, valid_to: "2019-06-01T00:00:00Z" });
    expect(out.reason).toContain("ending at or before it starts");
  });

  test("a timestamp that is not UTC with a Z leaves the window unchanged instead of throwing", () => {
    const out = statedTimeBounds({
      text: "I'll send the review by Friday",
      stated_at: "2026-12-07T09:00:00+02:00",
      valid_from: null,
      valid_to: "2026-12-11T17:00:00Z",
    });
    expect(out).toMatchObject({ valid_from: null, valid_to: "2026-12-11T17:00:00Z" });
    expect(out.reason).toContain("not a UTC timestamp with a Z");
  });
});

describe("near-duplicate names", () => {
  test("the parameters are Graphiti's", () => {
    expect(MINHASH).toMatchObject({ permutations: 32, band: 4, threshold: 0.9 });
  });

  test("the signature is fixed by its seed: 32 values, the same every time", () => {
    const s = nameShingles("Acme Corporation International");
    const a = minhashSignature(s);
    expect(a).toHaveLength(32);
    expect(minhashSignature(new Set([...s].reverse()))).toEqual(a);
    // Pinned: a change of seed or hash changes every band key callers keep.
    expect(a[0]).toBe(393766969438220970n);
    expect(createHash("sha256").update(a.join(",")).digest("hex")).toBe(
      "bb8ec6f4370a6e8e2c9d2802c3ab15d999c0d3a28a0b37908dcd3d2248456d44",
    );
  });

  test("two names at or above Jaccard 0.9 are proposed as duplicates, for review", () => {
    const a = "Acme Corporation International";
    const b = "Acme Corporation Internationals";
    expect(jaccard(nameShingles(a), nameShingles(b))).toBeGreaterThanOrEqual(0.9);
    const out = proposeNearDuplicates(b, [
      { id: ID(1), name: a },
      { id: ID(2), name: "Globex Holdings Limited" },
    ]);
    expect(out.outcome).toBe("fuzzy");
    expect(out.proposals).toEqual([
      expect.objectContaining({ item_id: ID(1), action: "review", match: "fuzzy" }),
    ]);
  });

  test("two names below Jaccard 0.9 are distinct", () => {
    const a = "Acme Corporation International";
    const b = "Acme Incorporated Worldwide";
    expect(jaccard(nameShingles(a), nameShingles(b))).toBeLessThan(0.9);
    const out = proposeNearDuplicates(b, [{ id: ID(1), name: a }]);
    expect(out).toEqual({ outcome: "none", proposals: [] });
  });

  test("an exact match after case and spacing is proposed whatever its length", () => {
    const out = proposeNearDuplicates("  bob ", [{ id: ID(1), name: "Bob" }]);
    expect(out.outcome).toBe("exact");
    expect(out.proposals).toEqual([
      expect.objectContaining({ item_id: ID(1), action: "review", match: "exact", jaccard: 1 }),
    ]);
  });

  test("several exact matches are ambiguous: each goes to review", () => {
    const out = proposeNearDuplicates("Dana Smith", [
      { id: ID(2), name: "dana smith" },
      { id: ID(1), name: "DANA  SMITH" },
    ]);
    expect(out.outcome).toBe("ambiguous");
    expect(out.proposals.map((p) => p.item_id)).toEqual([ID(1), ID(2)]);
  });

  test("a short or low-entropy name is not matched fuzzily", () => {
    expect(proposeNearDuplicates("Bobb", [{ id: ID(1), name: "Bobby" }])).toEqual({
      outcome: "low_entropy",
      proposals: [],
    });
  });

  test("Arabic names are matched, not emptied", () => {
    const a = "محمد عبد الرحمن السيد";
    const b = "محمد عبد الرحمن السيدة";
    expect(nameShingles(a).size).toBeGreaterThan(0);
    expect(jaccard(nameShingles(a), nameShingles(b))).toBeGreaterThanOrEqual(0.9);
    const out = proposeNearDuplicates(b, [{ id: ID(1), name: a }]);
    expect(out.outcome).toBe("fuzzy");
    expect(out.proposals[0]?.item_id).toBe(ID(1));
  });

  test("a blank name matches nothing, and a blank candidate is never proposed", () => {
    expect(proposeNearDuplicates("   ", [{ id: ID(1), name: "" }])).toEqual({
      outcome: "none",
      proposals: [],
    });
    expect(proposeNearDuplicates("Bob", [{ id: ID(1), name: "  " }]).proposals).toEqual([]);
  });

  test("an index built once answers as the list does", () => {
    const list = [
      { id: ID(2), name: "Globex Holdings Limited" },
      { id: ID(1), name: "Acme Corporation International" },
      { id: ID(3), name: "dana smith" },
    ];
    const index = buildNameIndex(list);
    for (const name of ["Acme Corporation Internationals", "Dana Smith", "Initech", "Bobb"])
      expect(proposeNearDuplicates(name, index)).toEqual(proposeNearDuplicates(name, list));
  });
});
