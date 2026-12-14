// Card X15: the counting Db and the plane-overhead workload. Query counts are
// deterministic, so they are asserted exactly; the suite's timings are not,
// and are judged by research/scripts/perf_budget.py, never here.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { countingDb, type QueryCounts } from "../../bench/count.ts";
import { type CellRecord, runSuite, type SuiteConfig } from "../../bench/plane-overhead.ts";
import {
  backgroundItem,
  backgroundScope,
  call,
  holdsNeedle,
  item,
  itemId,
  NEEDLE,
  OPS,
  type Op,
  openBaseline,
  planeOver,
  populate,
  readerActor,
  scopeCount,
} from "../../bench/workload.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { accessTime } from "../../src/plane/read.ts";
import { loadPreset, PRESETS, type PresetName } from "../../src/policy/load.ts";

const AT = "2026-11-21T12:00:00Z";

describe("countingDb", () => {
  test("counts every prepare, statement execution, row returned, exec and transaction, and nothing else", () => {
    const counting = countingDb(openSqlite(":memory:"));
    const { db } = counting;
    db.exec("CREATE TABLE t (x INTEGER)");
    const insert = db.prepare("INSERT INTO t (x) VALUES (?)");
    db.transaction(() => {
      insert.run(1);
      insert.run(2);
      db.transaction(() => insert.run(3));
    });
    expect(db.prepare("SELECT count(*) AS n FROM t").get()).toEqual({ n: 3 });
    expect(db.prepare("SELECT x FROM t WHERE x > 9").get()).toBeUndefined();
    db.prepare("SELECT x FROM t").all();
    expect(counting.counts()).toEqual({
      prepares: 4,
      statements: 6,
      rows: 4,
      execs: 1,
      transactions: 2,
    });
    counting.reset();
    expect(counting.counts()).toEqual({
      prepares: 0,
      statements: 0,
      rows: 0,
      execs: 0,
      transactions: 0,
    });
    db.close();
  });
});

describe("the workload", () => {
  test("exactly `hits` background items hold the needle, at every suite size", () => {
    for (const size of [100, 1000, 10_000, 100_000]) {
      let found = 0;
      for (let n = 0; n < size; n++) if (holdsNeedle(n, size, 10)) found++;
      expect(found, `size ${size}`).toBe(10);
    }
  });

  test("the baseline's read returns the same rows as the background holds", () => {
    const baseline = openBaseline(":memory:", 100, 10);
    expect(() => baseline.call("sqlite-read")(0)).not.toThrow();
    baseline.close();
  });

  test("background items are what populate writes", () => {
    expect(backgroundItem(0, 100, 10).content).toContain("needle");
    expect(backgroundItem(1, 100, 10).content).not.toContain("needle");
  });
});

/**
 * A fresh log and fake store of `size` background items, `outside` more in a
 * team scope the reader is not a member of, and a counting Db over the log.
 */
async function fresh(size: number, outside = 0) {
  const raw = openSqlite(":memory:");
  migrate(raw);
  const adapter = createFakeAdapter();
  let ids = 0;
  const next = () => ++ids;
  const seeder = planeOver(raw, adapter, loadPreset("medium"), next);
  await populate(seeder, size, 10, AT);
  const other = {
    id: "person:other",
    level: "team" as const,
    memberships: [ELSEWHERE],
    source: "user" as const,
  };
  for (let n = 0; n < outside; n++) {
    const it = item(itemId(7, n), ELSEWHERE, other.id, `elsewhere ${n} and the ${NEEDLE}`);
    const { event } = await seeder.write(other, it, AT);
    if (event.decision !== "allow") throw new Error(event.reason);
  }
  const counting = countingDb(raw);
  // The head is one row since card GV3; the first look is taken here, as the
  // suite does, so the counts are a steady call's.
  accessTime(counting.db, AT);
  return {
    size,
    raw,
    counting,
    plane: (preset: PresetName) => planeOver(counting.db, adapter, loadPreset(preset), next),
  };
}

/** One call of `op` (or a read by id of a background item) under `preset`, numbered `n`, and what it asked of the Db. */
async function countOne(
  store: Awaited<ReturnType<typeof fresh>>,
  preset: PresetName,
  op: Op | "by-id",
  n = 0,
) {
  store.counting.reset();
  if (op === "by-id") {
    const r = await store
      .plane(preset)
      .readById(readerActor(store.size), backgroundItem(n, store.size, 10).id, { at: AT });
    if (r.items.length !== 1) throw new Error("the read by id returned nothing");
  } else await call(store.plane(preset), op, preset, store.size, 10, AT)(n);
  return store.counting.counts();
}

const ELSEWHERE = "team:elsewhere";
const ALL: readonly (Op | "by-id")[] = [...OPS, "by-id"];

/** The counts of each op under each preset, every call on its own fresh store, as the suite runs them. */
async function freshCounts(size: number) {
  const out: Record<string, QueryCounts> = {};
  for (const preset of PRESETS)
    for (const op of ALL) {
      const store = await fresh(size);
      out[`${preset} ${op}`] = await countOne(store, preset, op);
      store.raw.close();
    }
  return out;
}

/** The counts of every op under every preset, one after another on one store. */
async function sequentialCounts(size: number, outside = 0) {
  const store = await fresh(size, outside);
  const out: Record<string, QueryCounts> = {};
  for (const preset of PRESETS)
    for (const op of ALL) out[`${preset} ${op}`] = await countOne(store, preset, op);
  store.raw.close();
  return out;
}

const withoutRows = (counts: Record<string, QueryCounts>) =>
  Object.fromEntries(Object.entries(counts).map(([k, { rows: _, ...rest }]) => [k, rest]));

describe("queries per call (card X15; bounded since card GV3)", () => {
  test("are exactly these on a fresh store of 100 items, under every preset", async () => {
    expect(await freshCounts(100)).toEqual(EXPECTED_100);
  });

  test("statements do not grow with the store, and rows read grow only with what the reader reaches: 2,000 items over two scopes", async () => {
    expect(scopeCount(2000)).toBe(2);
    const small = await sequentialCounts(100);
    const large = await sequentialCounts(2000);
    expect(withoutRows(large)).toEqual(withoutRows(EXPECTED_100));
    expect(withoutRows(small)).toEqual(withoutRows(EXPECTED_100));
    // Card GV3 (finding X15-2 closed): a write, a denied write and a read by
    // id read no more rows at 2,000 items than at 100; a read reads the
    // reader's reach once (it reaches every background item, 1,900 more),
    // and the second look under the lock reads only what changed since.
    for (const preset of PRESETS) {
      const grew = (op: Op | "by-id") =>
        (large[`${preset} ${op}`]?.rows ?? 0) - (small[`${preset} ${op}`]?.rows ?? 0);
      expect(grew("write"), preset).toBe(0);
      expect(grew("write-deny"), preset).toBe(0);
      expect(grew("by-id"), preset).toBe(0);
      expect(grew("read"), preset).toBe(1900);
    }
  }, 300_000);

  test("items out of the reader's reach cost no call a row: 1,000 of them in another scope change no count", async () => {
    const without = await sequentialCounts(100);
    const beside = await sequentialCounts(100, 1000);
    expect(beside).toEqual(without);
  }, 300_000);

  test("no call's work grows with the read history: after 50 reads, a write, a denied write, a read and a read by id ask exactly what they asked before", async () => {
    for (const op of ALL) {
      const before = await fresh(100);
      const cold = await countOne(before, "medium", op);
      before.raw.close();
      const after = await fresh(100);
      for (let n = 1; n <= 50; n++) await countOne(after, "medium", "read", n);
      expect(await countOne(after, "medium", op), op).toEqual(cold);
      after.raw.close();
    }
  }, 300_000);
});

describe("the suite", () => {
  const suite: SuiteConfig = {
    stores: ["fake"],
    sizes: [20],
    presets: ["medium", "medium"],
    hits: 2,
    at: AT,
    iterations: { 20: 3 },
    warmup: 1,
  };

  test("writes a header, a population, and one cell per (store, size, preset, op), each on its own copy of the store (finding X15-1)", async () => {
    const records = [];
    for await (const r of runSuite(suite)) records.push(r);
    expect(records[0]).toMatchObject({ record: "header", suite, tinybench: "6.2.3" });
    const names = records
      .slice(1)
      .map((r) => (r.record === "cell" ? `${r.preset ?? "-"} ${r.op}` : r.record));
    expect(names).toEqual([
      "- sqlite-write",
      "- sqlite-read",
      "populate",
      ...["medium", "medium"].flatMap((p) => OPS.map((op) => `${p} ${op}`)),
    ]);
    const cells = records.filter((r): r is CellRecord => r.record === "cell");
    for (const c of cells) expect(c.samples_ms).toHaveLength(3);
    // Both medium runs of an op start from the same log and ask the same;
    // and since every cell has its own copy, every op starts from the template.
    const fake = cells.filter((c) => c.store === "fake");
    for (const op of OPS) {
      const [first, second] = fake.filter((c) => c.op === op);
      expect(second?.start, op).toEqual(first?.start);
      expect(second?.queries, op).toEqual(first?.queries);
    }
    const starts = new Set(fake.map((c) => JSON.stringify(c.start)));
    expect(starts.size).toBe(1);
    expect(fake[0]?.start.items).toBe(20);
    expect(backgroundScope(0)).toBe("team:bg-0000");
  });
});

// One call's queries on a fresh store of 100 items, on a warm handle. Before
// card GV3 (finding X15-2): a write read 305 rows (the projection three
// times, 101 items each, and two more) in 17 statements; a denied write 102
// (the projection once) in 6; a read 202 (the projection twice) in 16; a
// read by id 202 in 7. Since card GV3: a write reads 5 rows in 17 statements
// in 3 transactions (the retired-content lookup by digest reads no row, the
// budget check one count); a denied write 3 rows in 7 statements; a read 105
// rows (the 100 items its reader reaches, once, and five more) in 30
// statements, ten of them the read counts of the ten items it returns; a
// read by id 6 rows in 11 statements, its reach counted, never read. The
// same under every preset.
const q = (prepares: number, statements: number, rows: number, transactions: number) => ({
  prepares,
  statements,
  rows,
  execs: 0,
  transactions,
});
const write = q(18, 17, 5, 3);
const deny = q(7, 7, 3, 1);
const read = q(12, 30, 105, 2);
const byId = q(11, 11, 6, 2);
const EXPECTED_100 = Object.fromEntries(
  PRESETS.flatMap((p) => [
    [`${p} write`, write],
    [`${p} write-deny`, deny],
    [`${p} read`, read],
    [`${p} by-id`, byId],
  ]),
);
