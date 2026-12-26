// The read event's reason round-trips (plan docs/tasks/gate-b-plan.md,
// decision 5; card E8.6): the counts the read path writes into the reason are
// exactly what readCounts parses back, for any counts, so no surface parses
// the reason by hand. And the reason a real read records parses to the counts
// that read returned. A plane built with the core retrieval pipeline and a
// read limit also records how many admitted items the limit cut (PR #25
// review round 3, V-6); a reason without that clause still parses, to counts
// without `cut`.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
  formatReadReason,
  parseReadReason,
  type ReadCounts,
  readCounts,
  readerCounts,
  readGuard,
  readPurpose,
  readViewedAs,
  shownReadReason,
} from "../../src/plane/read-reason.ts";
import { type Actor, createPlane } from "../../src/plane.ts";
import { seedFor } from "../generators.ts";
import { AT, fresh, id, item } from "../unit/plane/helpers.ts";

const RUNS = 1000;
// Any safe integer; a filtered category at most a quarter of the largest, so
// the filtered total, their sum, is a safe integer too.
const count = fc.maxSafeNat();
const QUARTER = Math.floor(Number.MAX_SAFE_INTEGER / 4);
const category = fc.nat({ max: QUARTER });

const arbCounts: fc.Arbitrary<ReadCounts> = fc
  .record({
    returned: count,
    candidates: count,
    outside_validity: category,
    not_active: category,
    expired: category,
    excluded: category,
    // Absent in the form a reader is shown (card RD2).
    out_of_reach: fc.option(count, { nil: undefined }),
  })
  .chain(({ out_of_reach, ...c }) =>
    fc.option(count, { nil: undefined }).map((cut) => ({
      ...c,
      filtered: c.outside_validity + c.not_active + c.expired + c.excluded,
      ...(cut === undefined ? {} : { cut }),
      ...(out_of_reach === undefined ? {} : { out_of_reach }),
    })),
  );

describe("the read reason", () => {
  const roundTrip = "parses back to exactly the counts it was written from";
  test(roundTrip, () => {
    fc.assert(
      fc.property(arbCounts, (counts) => {
        expect(parseReadReason(formatReadReason(counts))).toEqual(counts);
      }),
      { numRuns: RUNS, seed: seedFor(roundTrip) },
    );
  });

  const shown = "a reader is shown the same reason but the out-of-reach count (card RD2)";
  test(shown, () => {
    fc.assert(
      fc.property(
        arbCounts,
        fc.option(fc.constant("2026-10-01T00:00:00Z"), { nil: undefined }),
        fc.option(fc.constant(id(7)), { nil: undefined }),
        (counts, validAt, byId) => {
          const { out_of_reach: _hidden, ...rest } = counts;
          const logged = formatReadReason(counts, validAt, byId);
          const reader = shownReadReason(logged);
          expect(reader).toBe(formatReadReason(rest, validAt, byId));
          expect(reader).not.toMatch(/\d+ projected items? outside/);
          expect(parseReadReason(reader)).toEqual(rest);
          expect(readerCounts({ op: "read", reason: logged })).toEqual(rest);
          expect(shownReadReason(reader)).toBe(reader);
        },
      ),
      { numRuns: RUNS, seed: seedFor(shown) },
    );
  });

  test("round-trips all zeros and the largest counts", () => {
    const zero = {
      returned: 0,
      candidates: 0,
      filtered: 0,
      outside_validity: 0,
      not_active: 0,
      expired: 0,
      excluded: 0,
      out_of_reach: 0,
    };
    const large = {
      returned: Number.MAX_SAFE_INTEGER,
      candidates: Number.MAX_SAFE_INTEGER,
      filtered: 4 * QUARTER,
      outside_validity: QUARTER,
      not_active: QUARTER,
      expired: QUARTER,
      excluded: QUARTER,
      out_of_reach: Number.MAX_SAFE_INTEGER,
    };
    for (const counts of [zero, large])
      expect(parseReadReason(formatReadReason(counts))).toEqual(counts);
  });

  const distinct = "distinct counts give distinct reasons";
  test(distinct, () => {
    fc.assert(
      fc.property(arbCounts, arbCounts, (a, b) => {
        fc.pre(JSON.stringify(a) !== JSON.stringify(b));
        expect(formatReadReason(a)).not.toBe(formatReadReason(b));
      }),
      { numRuns: RUNS, seed: seedFor(distinct) },
    );
  });

  test("names one item and several items in the reach clause", () => {
    const base = { returned: 0, candidates: 0, filtered: 0, outside_validity: 0 };
    const rest = { not_active: 0, expired: 0, excluded: 0 };
    expect(formatReadReason({ ...base, ...rest, out_of_reach: 1 })).toMatch(/1 projected item /);
    expect(formatReadReason({ ...base, ...rest, out_of_reach: 2 })).toMatch(/2 projected items /);
  });

  test("returns null for a reason it did not write", () => {
    expect(parseReadReason("")).toBeNull();
    expect(parseReadReason("returned 1 of 2 candidates")).toBeNull();
    const ok = formatReadReason({
      returned: 1,
      candidates: 2,
      filtered: 1,
      outside_validity: 1,
      not_active: 0,
      expired: 0,
      excluded: 0,
      out_of_reach: 0,
    });
    expect(parseReadReason(`${ok}.`)).toBeNull();
    expect(parseReadReason(` ${ok}`)).toBeNull();
    // A filtered total that is not the sum of its categories was not written by the plane.
    expect(parseReadReason(ok.replace("; 1 filtered", "; 2 filtered"))).toBeNull();
  });

  test("readCounts reads a read event only", () => {
    const reason = formatReadReason({
      returned: 0,
      candidates: 0,
      filtered: 0,
      outside_validity: 0,
      not_active: 0,
      expired: 0,
      excluded: 0,
      out_of_reach: 0,
    });
    expect(readCounts({ op: "read", reason })).not.toBeNull();
    expect(readCounts({ op: "write", reason })).toBeNull();
  });

  test("a real read's event parses to the counts that read returned", async () => {
    const owner: Actor = {
      id: "person:omar",
      level: "person",
      memberships: ["person:omar", "team:platform", "team:payments"],
    };
    const reader: Actor = { id: "person:sara", level: "team", memberships: ["team:platform"] };
    const { plane } = fresh();
    const seed = [
      item(1, { scope: "team:platform" }),
      item(2, { scope: "team:platform", valid_to: "2026-10-20T00:00:00Z" }),
      item(3, { scope: "team:platform", valid_from: "2026-11-01T00:00:00Z" }),
      item(4, { scope: "team:payments" }),
    ];
    for (const it of seed) expect((await plane.write(owner, it, AT)).event.decision).toBe("allow");
    const result = await plane.read(reader, { at: AT });
    const counts = {
      returned: 1,
      candidates: 3,
      filtered: 2,
      outside_validity: 2,
      not_active: 0,
      expired: 0,
      excluded: 0,
    };
    // The log's record counts the item out of reach; the reader is shown no such count (card RD2).
    const logged = plane.events().find((e) => e.id === result.event.id);
    expect(readCounts(logged as typeof result.event)).toEqual({ ...counts, out_of_reach: 1 });
    expect(readCounts(result.event)).toEqual(counts);
    expect(readCounts(result.event)?.filtered).toBe(result.filtered);
    expect(result.items.map((i) => i.id)).toEqual([id(1)]);
  });

  test("a reason with the read limit's cut, and one without it, both parse", () => {
    const base: ReadCounts = {
      returned: 20,
      candidates: 115,
      filtered: 0,
      outside_validity: 0,
      not_active: 0,
      expired: 0,
      excluded: 0,
      out_of_reach: 3,
    };
    const cutReason = formatReadReason({ ...base, cut: 95 });
    expect(cutReason).toBe(
      "returned 20 of 115 candidates; 0 filtered (0 outside the validity window, 0 not active, 0 past their ttl, 0 by a grant's class or expiry); 95 cut by the read limit; 3 projected items outside the reader's reach were not candidates",
    );
    expect(parseReadReason(cutReason)).toEqual({ ...base, cut: 95 });
    expect(formatReadReason(base)).not.toContain("cut by the read limit");
    expect(parseReadReason(formatReadReason(base))).toEqual(base);
    expect(parseReadReason(cutReason.replace("95 cut", "95  cut"))).toBeNull();
  });

  const guarded =
    "a guard's reason (card GV1) is the plain reason with its clause after, and parses to the same counts";
  test(guarded, () => {
    fc.assert(
      fc.property(arbCounts, fc.nat({ max: 1000 }), (counts, extra) => {
        // The cut's `of` stays a safe integer.
        fc.pre(counts.returned < Number.MAX_SAFE_INTEGER - 2000);
        const plain = formatReadReason(counts);
        // Uncut: the plain reason, then `; guard`, byte for byte.
        const uncut = formatReadReason(counts, undefined, undefined, undefined, undefined, {
          cut: null,
        });
        expect(uncut).toBe(`${plain}; guard`);
        expect(parseReadReason(uncut)).toEqual(counts);
        expect(readGuard({ op: "read", reason: uncut })).toEqual({ cut: null });
        expect(readGuard({ op: "read", reason: plain })).toBeNull();
        // Cut: to what it returned, from more than that.
        const cut = { k: counts.returned, of: counts.returned + 1 + extra };
        const cutReason = formatReadReason(counts, undefined, undefined, undefined, undefined, {
          cut,
        });
        expect(cutReason).toBe(`${plain}; guard; cut to ${cut.k} of ${cut.of}`);
        expect(parseReadReason(cutReason)).toEqual(counts);
        expect(readGuard({ op: "read", reason: cutReason })).toEqual({ cut });
        expect(readCounts({ op: "read", reason: cutReason })).toEqual(counts);
        // The reader's form keeps the guard's clause.
        expect(readGuard({ op: "read", reason: shownReadReason(cutReason) })).toEqual({ cut });
        expect(readGuard({ op: "write", reason: cutReason })).toBeNull();
      }),
      { numRuns: RUNS, seed: seedFor(guarded) },
    );
  });

  test("a guard's cut that is not to what it returned, or not from more, was not written by the plane", () => {
    const counts: ReadCounts = {
      returned: 3,
      candidates: 9,
      filtered: 0,
      outside_validity: 0,
      not_active: 0,
      expired: 0,
      excluded: 0,
    };
    const plain = formatReadReason(counts);
    expect(parseReadReason(`${plain}; guard; cut to 3 of 7`)).toEqual(counts);
    expect(parseReadReason(`${plain}; guard; cut to 4 of 7`)).toBeNull();
    expect(parseReadReason(`${plain}; guard; cut to 3 of 3`)).toBeNull();
    expect(parseReadReason(`${plain}; cut to 3 of 7`)).toBeNull();
    expect(parseReadReason(`${plain}; guard; guard`)).toBeNull();
  });

  const proposed =
    "a guard's candidates clause (card GV40) round-trips: proposed and admitted, with and without a cut";
  test(proposed, () => {
    fc.assert(
      fc.property(
        arbCounts,
        fc.nat({ max: 200 }),
        fc.nat({ max: 200 }),
        fc.boolean(),
        (counts, cutExtra, proposedExtra, cutting) => {
          fc.pre(counts.returned < Number.MAX_SAFE_INTEGER - 500);
          const plain = formatReadReason(counts);
          const admitted = cutting ? counts.returned + 1 + cutExtra : counts.returned;
          const mark = {
            cut: cutting ? { k: counts.returned, of: admitted } : null,
            candidates: { proposed: admitted + proposedExtra, admitted },
          };
          const reason = formatReadReason(counts, undefined, undefined, undefined, undefined, mark);
          const noun = mark.candidates.proposed === 1 ? "id" : "ids";
          expect(reason).toBe(
            `${plain}; guard; ${mark.candidates.proposed} ${noun} proposed, ${admitted} admitted${
              mark.cut === null ? "" : `; cut to ${mark.cut.k} of ${mark.cut.of}`
            }`,
          );
          expect(parseReadReason(reason)).toEqual(counts);
          expect(readGuard({ op: "read", reason })).toEqual(mark);
          expect(readGuard({ op: "read", reason: shownReadReason(reason) })).toEqual(mark);
        },
      ),
      { numRuns: RUNS, seed: seedFor(proposed) },
    );
  });

  test("a guard's candidates clause the plane did not write parses to nothing", () => {
    const counts: ReadCounts = {
      returned: 2,
      candidates: 4,
      filtered: 0,
      outside_validity: 0,
      not_active: 0,
      expired: 0,
      excluded: 0,
    };
    const plain = formatReadReason(counts);
    expect(parseReadReason(`${plain}; guard; 5 ids proposed, 2 admitted`)).toEqual(counts);
    expect(parseReadReason(`${plain}; guard; 5 ids proposed, 3 admitted; cut to 2 of 3`)).toEqual(
      counts,
    );
    // More admitted than proposed, an admitted count that is not the returned
    // or cut one, a noun that disagrees with its count, the clause out of place.
    expect(parseReadReason(`${plain}; guard; 1 id proposed, 2 admitted`)).toBeNull();
    expect(parseReadReason(`${plain}; guard; 5 ids proposed, 3 admitted`)).toBeNull();
    expect(
      parseReadReason(`${plain}; guard; 5 ids proposed, 4 admitted; cut to 2 of 3`),
    ).toBeNull();
    expect(parseReadReason(`${plain}; guard; 2 ids proposed, 2 admitted`)).toEqual(counts);
    expect(parseReadReason(`${plain}; guard; 2 id proposed, 2 admitted`)).toBeNull();
    expect(parseReadReason(`${plain}; 5 ids proposed, 2 admitted`)).toBeNull();
    expect(
      parseReadReason(`${plain}; guard; cut to 2 of 3; 5 ids proposed, 3 admitted`),
    ).toBeNull();
  });

  const fetchCut =
    "a guard's fetch cut clause (card GV5's review) round-trips: the limit, with and without the cap's cut";
  test(fetchCut, () => {
    fc.assert(
      fc.property(
        arbCounts,
        fc.nat({ max: 5000 }),
        fc.nat({ max: 200 }),
        fc.boolean(),
        (counts, limitExtra, cutExtra, cutting) => {
          fc.pre(counts.candidates < Number.MAX_SAFE_INTEGER - 6000);
          fc.pre(counts.returned < Number.MAX_SAFE_INTEGER - 500);
          const plain = formatReadReason(counts);
          const limit = Math.max(1, counts.candidates + limitExtra);
          const mark = {
            cut: cutting ? { k: counts.returned, of: counts.returned + 1 + cutExtra } : null,
            fetch: { limit },
          };
          const reason = formatReadReason(counts, undefined, undefined, undefined, undefined, mark);
          expect(reason).toBe(
            `${plain}; guard; fetch cut at ${limit}${
              mark.cut === null ? "" : `; cut to ${mark.cut.k} of ${mark.cut.of}`
            }`,
          );
          expect(parseReadReason(reason)).toEqual(counts);
          expect(readGuard({ op: "read", reason })).toEqual(mark);
          expect(readGuard({ op: "read", reason: shownReadReason(reason) })).toEqual(mark);
        },
      ),
      { numRuns: RUNS, seed: seedFor(fetchCut) },
    );
  });

  test("a guard's fetch cut clause the plane did not write parses to nothing", () => {
    const counts: ReadCounts = {
      returned: 2,
      candidates: 4,
      filtered: 0,
      outside_validity: 0,
      not_active: 0,
      expired: 0,
      excluded: 0,
    };
    const plain = formatReadReason(counts);
    expect(parseReadReason(`${plain}; guard; fetch cut at 4`)).toEqual(counts);
    // More candidates than the limit, a limit of none, beside a retriever's
    // ids, out of place, or outside a guard.
    expect(parseReadReason(`${plain}; guard; fetch cut at 3`)).toBeNull();
    expect(parseReadReason(`${plain}; guard; fetch cut at 0`)).toBeNull();
    expect(
      parseReadReason(`${plain}; guard; 5 ids proposed, 2 admitted; fetch cut at 4`),
    ).toBeNull();
    expect(parseReadReason(`${plain}; guard; cut to 1 of 2; fetch cut at 4`)).toBeNull();
    expect(parseReadReason(`${plain}; fetch cut at 4`)).toBeNull();
  });

  const deadlineCut =
    "a guard's deadline clause (card GV7) round-trips: ranked of fetched, with and without the fetch's and the cap's cuts";
  test(deadlineCut, () => {
    fc.assert(
      fc.property(
        arbCounts,
        fc.nat({ max: 200 }),
        fc.nat({ max: 200 }),
        fc.boolean(),
        fc.boolean(),
        (counts, rankedBelow, cutExtra, fetching, cutting) => {
          fc.pre(counts.candidates < Number.MAX_SAFE_INTEGER - 6000);
          fc.pre(counts.returned < Number.MAX_SAFE_INTEGER - 500);
          const plain = formatReadReason(counts);
          const ranked = Math.max(0, counts.candidates - rankedBelow);
          const mark = {
            cut: cutting ? { k: counts.returned, of: counts.returned + 1 + cutExtra } : null,
            ...(fetching ? { fetch: { limit: Math.max(1, counts.candidates) } } : {}),
            deadline: { ranked, fetched: counts.candidates },
          };
          const reason = formatReadReason(counts, undefined, undefined, undefined, undefined, mark);
          expect(reason).toBe(
            `${plain}; guard${fetching ? `; fetch cut at ${Math.max(1, counts.candidates)}` : ""}; cut at deadline after ${ranked} of ${counts.candidates} fetched${
              mark.cut === null ? "" : `; cut to ${mark.cut.k} of ${mark.cut.of}`
            }`,
          );
          // Counts only: no clause of it names anything but a number.
          expect(reason.slice(plain.length)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
          expect(parseReadReason(reason)).toEqual(counts);
          expect(readGuard({ op: "read", reason })).toEqual(mark);
          expect(readGuard({ op: "read", reason: shownReadReason(reason) })).toEqual(mark);
        },
      ),
      { numRuns: RUNS, seed: seedFor(deadlineCut) },
    );
  });

  test("a guard's deadline clause the plane did not write parses to nothing", () => {
    const counts: ReadCounts = {
      returned: 1,
      candidates: 4,
      filtered: 0,
      outside_validity: 0,
      not_active: 0,
      expired: 0,
      excluded: 0,
    };
    const plain = formatReadReason(counts);
    expect(parseReadReason(`${plain}; guard; cut at deadline after 2 of 4 fetched`)).toEqual(
      counts,
    );
    // Fetched other than the candidates, more ranked than fetched, out of
    // place, outside a guard, or beside a retriever's ids (which the rank
    // walks in its own order: still a guard, so it parses).
    expect(parseReadReason(`${plain}; guard; cut at deadline after 2 of 5 fetched`)).toBeNull();
    expect(parseReadReason(`${plain}; guard; cut at deadline after 5 of 4 fetched`)).toBeNull();
    expect(
      parseReadReason(`${plain}; guard; cut at deadline after 2 of 4 fetched; fetch cut at 4`),
    ).toBeNull();
    expect(parseReadReason(`${plain}; cut at deadline after 2 of 4 fetched`)).toBeNull();
    // A retriever's ids under a deadline (the review's first finding): the
    // admitted count is the filter's, what it returned or cut is what was
    // ranked, never more than it admitted.
    const ids = `${plain}; guard; 4 ids proposed`;
    expect(parseReadReason(`${ids}, 4 admitted; cut at deadline after 1 of 4 fetched`)).toEqual(
      counts,
    );
    expect(
      parseReadReason(`${ids}, 4 admitted; cut at deadline after 2 of 4 fetched; cut to 1 of 2`),
    ).toEqual(counts);
    expect(parseReadReason(`${ids}, 4 admitted; cut at deadline after 2 of 4 fetched`)).toBeNull();
    expect(
      parseReadReason(`${ids}, 1 admitted; cut at deadline after 2 of 4 fetched; cut to 1 of 2`),
    ).toBeNull();
    // Without a deadline the admitted count is still what it returned or cut.
    expect(parseReadReason(`${ids}, 4 admitted`)).toBeNull();
    expect(parseReadReason(`${ids}, 1 admitted`)).toEqual(counts);
  });

  test("a plain read's reason, from the real read path, names no guard", async () => {
    const reader: Actor = { id: "person:sara", level: "team", memberships: ["team:platform"] };
    const { plane } = fresh();
    const owner: Actor = { id: "person:omar", level: "person", memberships: ["team:platform"] };
    for (const n of [1, 2, 3])
      expect((await plane.write(owner, item(n), AT)).event.decision).toBe("allow");
    const read = await plane.read(reader, { text: "fact", at: AT });
    expect(read.event.reason).toBe(
      formatReadReason({
        returned: 3,
        candidates: 3,
        filtered: 0,
        outside_validity: 0,
        not_active: 0,
        expired: 0,
        excluded: 0,
      }),
    );
    expect(readGuard(read.event)).toBeNull();
    const guard = await plane.guard(reader, { question: "fact", k: 2, at: AT });
    expect(guard.event?.reason).toBe(
      `${read.event.reason.replace("returned 3", "returned 2")}; guard; cut to 2 of 3`,
    );
  });

  test("a core-pipeline read with a limit records what the limit cut; one without a limit does not", async () => {
    const owner: Actor = {
      id: "person:omar",
      level: "person",
      memberships: ["person:omar", "team:platform"],
    };
    const reader: Actor = { id: "person:sara", level: "team", memberships: ["team:platform"] };
    const env = fresh();
    const seed = [1, 2, 3, 4, 5].map((n) =>
      item(n, { scope: "team:platform", content: `deploys ${n}` }),
    );
    seed.push(
      item(6, { scope: "team:platform", content: "deploys", valid_to: "2026-10-20T00:00:00Z" }),
    );
    for (const it of seed) {
      expect((await env.plane.write(owner, it, AT)).event.decision).toBe("allow");
    }
    let n = 0;
    const planeWith = (limit?: number) =>
      createPlane({
        db: env.db,
        adapter: env.adapter,
        policy: env.policy,
        newId: () => id(600_000 + ++n),
        retrieval: { pipeline: "core", ...(limit === undefined ? {} : { limit }) },
      });
    const capped = await planeWith(2).read(reader, { text: "deploys", at: AT });
    expect(capped.items).toHaveLength(2);
    expect(readCounts(capped.event)).toEqual({
      returned: 2,
      candidates: 6,
      filtered: 1,
      outside_validity: 1,
      not_active: 0,
      expired: 0,
      excluded: 0,
      cut: 3,
    });
    const open = await planeWith().read(reader, { text: "deploys", at: AT });
    expect(open.items).toHaveLength(5);
    expect(readCounts(open.event)).not.toHaveProperty("cut");
    expect(open.event.reason).not.toContain("cut by the read limit");
  });

  // Card GV24: a viewer's read for view as names the actor viewed, and the
  // viewed guard's purpose when it declared one; the counts parse as before,
  // the viewer is shown the clause, and no other clause reads it.
  test("a view-as clause round-trips, with and without the viewed guard's purpose", () => {
    const actor = fc.stringMatching(/^(?:person|team|role):[A-Za-z0-9._@-]{1,12}$/);
    const purpose = fc.option(fc.stringMatching(/^[a-z][a-z0-9]{0,8}(?:-[a-z0-9]{1,4})?$/), {
      nil: undefined,
    });
    const level = fc.constantFrom<"person" | "role" | "team" | "org">(
      "person",
      "role",
      "team",
      "org",
    );
    const scopes = fc.uniqueArray(
      fc.oneof(
        fc.stringMatching(/^(?:person|team|role):[A-Za-z0-9._\-/]{1,12}$/),
        fc.constant("org"),
      ),
      { maxLength: 4 },
    );
    const described = fc.record({ actor, level, memberships: scopes });
    fc.assert(
      fc.property(arbCounts, described, purpose, purpose, (counts, who, viewed, own) => {
        const viewing = { ...who, ...(viewed === undefined ? {} : { purpose: viewed }) };
        const reason = formatReadReason(
          counts,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          own,
          viewing,
        );
        expect(parseReadReason(reason)).toEqual(counts);
        const event = { op: "read" as const, reason };
        expect(readViewedAs(event)).toEqual({ ...who, purpose: viewed ?? null });
        expect(readPurpose(event)).toBe(own ?? null);
        expect(readGuard(event)).toBeNull();
        expect(
          shownReadReason(reason).endsWith(reason.slice(reason.indexOf("; viewing as "))),
        ).toBe(true);
        expect(readViewedAs({ op: "read", reason: formatReadReason(counts) })).toBeNull();
      }),
      { numRuns: RUNS, seed: seedFor("read-reason/viewing") },
    );
  });
});
