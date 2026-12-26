// Card GV7's deadline cells in card GV2's harness (card GV53): the figures and
// the pairing are pure, and the cells run tiny on SQLite and on embedded
// Postgres. A file of its own: in guard-harness.test.ts these ran after that
// file's Postgres run, which on a loaded machine passes its own limit and goes
// on working in the same process, so the cells timed out with it. Timings are
// never asserted beyond a deadline already passed and one of a minute.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import {
  type DeadlineAsk,
  deadlineFigures,
  type GuardRecord,
  pairDeadlines,
  runDeadlineBench,
} from "../../bench/guard.ts";
import { guardWorkloadOf } from "../../bench/workload.ts";
import { useServerOfItsOwn } from "../db/own-server.ts";
import { quickGuardConfig } from "./quick-config.ts";

const REPO = join(import.meta.dirname, "../../../..");
const workload = guardWorkloadOf(
  JSON.parse(readFileSync(join(REPO, "research/configs/guard-workload.json"), "utf8")),
);

describe("the deadline cells' figures (card GV53)", () => {
  test("a question not answered without a deadline is in no cell and is counted as unpaired (review of card GV53)", () => {
    const one = (ids: string[] | undefined): DeadlineAsk => ({
      sample: { outcome: ids === undefined ? "errored" : "completed" } as DeadlineAsk["sample"],
      ms: ids === undefined ? null : 1,
      answer:
        ids === undefined
          ? undefined
          : ({ items: ids.map((id) => ({ id })) } as unknown as DeadlineAsk["answer"]),
    });
    const { cells, unpaired } = pairDeadlines(
      [
        new Map([
          [undefined, one(["a", "b"])],
          [5, one(["a"])],
          [20, one(["a", "b"])],
        ]),
        new Map([
          [undefined, one(undefined)],
          [5, one(["a"])],
          [20, one(["a"])],
        ]),
        // Its call under a deadline failed: it stays in that cell, unanswered.
        new Map([
          [undefined, one(["a"])],
          [5, one(undefined)],
          [20, one(["a"])],
        ]),
      ],
      [5, 20],
    );
    expect(unpaired).toBe(1);
    expect(cells.map((c) => [c.deadline, c.rows.map((r) => r.call)])).toEqual([
      [
        5,
        [
          { route_ms: 1, cut: false, reference: 2, kept: 1 },
          { route_ms: null, cut: false, reference: 1, kept: 0 },
        ],
      ],
      [
        20,
        [
          { route_ms: 1, cut: false, reference: 2, kept: 2 },
          { route_ms: 1, cut: false, reference: 1, kept: 1 },
        ],
      ],
    ]);
  });

  const call = (o: Partial<Parameters<typeof deadlineFigures>[0][number]>) => ({
    route_ms: 4,
    cut: false,
    reference: 10,
    kept: 10,
    ...o,
  });

  test("recall is the mean over the calls whose reference holds an item; cut and late are counted apart", () => {
    expect(
      deadlineFigures(
        [
          call({}),
          call({ kept: 5, cut: true }),
          call({ reference: 0, kept: 0 }),
          call({ route_ms: 15 }),
          call({ route_ms: 15.1, kept: 0, cut: true }),
          call({ route_ms: null, kept: 0 }),
        ],
        10,
        5,
      ),
    ).toEqual({
      calls: 6,
      answered: 5,
      judged: 4,
      recall: (1 + 0.5 + 1 + 0) / 4,
      cut: 2,
      late: 1,
      tolerance_ms: 5,
      miss_rate: 1 / 5,
    });
  });

  test("with no answer or no reference item, the rates are null, never zero", () => {
    expect(deadlineFigures([call({ route_ms: null })], 10, 5)).toMatchObject({
      answered: 0,
      recall: null,
      miss_rate: null,
    });
    expect(deadlineFigures([call({ reference: 0, kept: 0 })], 10, 5)).toMatchObject({
      judged: 0,
      recall: null,
      miss_rate: 0,
    });
  });
});

describe("the deadline cells, run tiny", () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-gv53-test-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const { quick } = quickGuardConfig(dir, workload);
  // Card GV57: on a server of its own, as guard-harness.test.ts.
  const server = useServerOfItsOwn();

  // Card GV53, for card GV7: the deadline cells its card asks card GV2's
  // harness for (recall against the no-deadline answer, and the miss rate).
  for (const backend of ["sqlite", "postgres"] as const) {
    test.skipIf(backend === "postgres" && server.skip)(
      `on ${backend}: the deadline cells pair each guard with the same call without a deadline`,
      async () => {
        const pg = server.url();
        const out: GuardRecord[] = [];
        for await (const r of runDeadlineBench({
          configPath: quick,
          overrides: {
            sizes: [1000],
            backends: [backend],
            deadlines: [60_000, 0],
            probeCalls: 12,
            warmupCalls: 2,
            allowLoaded: true,
          },
          ...(backend === "postgres" && pg !== undefined ? { pgUrl: pg } : {}),
        }))
          out.push(r);
        expect(out.map((r) => [r.record, r.deadline_ms])).toEqual([
          ["guard-deadline-header", undefined],
          ["guard-deadline", 0],
          ["guard-deadline", 60_000],
        ]);
        const [header, none, ample] = out as [GuardRecord, GuardRecord, GuardRecord];
        expect(header).toMatchObject({ card: "GV7", retrieval: "index", deadlines: [0, 60_000] });
        for (const cell of [none, ample]) {
          expect(cell).toMatchObject({ backend, size: 1000, calls: 12, unpaired: 0, errors: [] });
          const g = cell.guards as Record<string, unknown[]>;
          for (const column of Object.values(g)) expect(column).toHaveLength(12);
          expect(g.route_ms?.every((x) => typeof x === "number")).toBe(true);
        }
        // The two cells were judged against the same answers, and some held an item.
        const reference = (r: GuardRecord) => (r.guards as { reference: number[] }).reference;
        expect(reference(none)).toEqual(reference(ample));
        expect(reference(none).some((n) => n > 0)).toBe(true);
        // A deadline already passed returns nothing; an ample one returns the same answer.
        expect(none.figures).toMatchObject({ recall: 0, cut: 12 });
        expect(ample.figures).toMatchObject({ recall: 1, cut: 0, late: 0 });
      },
      300_000,
    );
  }

  test("a deadline outside the guard's range is refused before anything is seeded", async () => {
    for (const deadlines of [[], [-1], [Number.NaN], [60_001]])
      await expect(
        runDeadlineBench({ configPath: quick, overrides: { deadlines } }).next(),
      ).rejects.toThrow(/deadlines/);
  });
});
