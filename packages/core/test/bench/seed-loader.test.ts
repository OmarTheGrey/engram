// Card GV2: the bulk seeding loader appends the events Plane.write appends.
// On 1,000 items of the guard workload (research/configs/guard-workload.json),
// a log built by the loader and one built through Plane.write, with the same
// ids, clock and chain salts, hold the same events, the same projection, the
// same chain and the same store, row for row and byte for byte, and the
// loader's chain verifies (verifyChain, what `engram log verify` runs). A
// write the loader cannot append exactly as the Plane would is refused before
// anything is written. Card GV2's fix pass (finding 1): the same holds for a
// log with a read history, each read event and its explanation rows the ones
// Plane.guard appends for the same guards.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { SeedRefused, seedItems, seedReads } from "../../bench/seed-loader.ts";
import {
  GUARD_SEED_EVENT_RANGE,
  guardAskers,
  guardHistory,
  guardPopulation,
  guardWorkloadOf,
  itemId,
  orgScope,
  topicWord,
} from "../../bench/workload.ts";
import type { Adapter } from "../../src/adapter.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { keepChain } from "../../src/log/chain.ts";
import { verifyChain } from "../../src/log/verify.ts";
import { createPlane } from "../../src/plane.ts";
import { loadPreset } from "../../src/policy/load.ts";
import { forEachBackend } from "../db/backends.ts";

const REPO = join(import.meta.dirname, "../../../..");
const workload = guardWorkloadOf(
  JSON.parse(readFileSync(join(REPO, "research/configs/guard-workload.json"), "utf8")),
);
const policy = loadPreset(workload.policy);

/** A chain keeper whose salts are a counter, so two logs can be compared byte for byte. */
function countingSalts() {
  let n = 0;
  return {
    salt: () => {
      n++;
      const bytes = new Uint8Array(32);
      new DataView(bytes.buffer).setUint32(0, n);
      return bytes;
    },
  };
}

/** Event ids from a counter, as a Plane's newId gives them. */
const counter = () => {
  let n = 0;
  return () => itemId(GUARD_SEED_EVENT_RANGE, ++n);
};

/** Every table of the log but the migrations' own, each table's rows in a stated order. */
function dump(db: Db): Record<string, unknown[]> {
  const names =
    db.dialect === "sqlite"
      ? db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
          )
          .all()
      : db
          .prepare(
            "SELECT tablename AS name FROM pg_tables WHERE schemaname = current_schema() ORDER BY tablename",
          )
          .all();
  const out: Record<string, unknown[]> = {};
  for (const { name } of names) {
    if (name === "schema_migrations") continue;
    const rows = db.prepare(`SELECT * FROM ${String(name)}`).all();
    out[String(name)] = rows
      .map((r) => JSON.stringify(r, (_k, v) => (typeof v === "bigint" ? v.toString() : v)))
      .sort();
  }
  return out;
}

async function storeOf(adapter: Adapter): Promise<string[]> {
  const scopes = Array.from({ length: workload.organisation.team_scopes }, (_, s) => orgScope(s));
  return (await Promise.all(scopes.map((s) => adapter.list(s))))
    .flat()
    .map((i) => JSON.stringify(i))
    .sort();
}

forEachBackend((backend) => {
  // Plane.write reads the whole projection on every write, so 1,000 writes
  // through it take seconds, longer on Postgres.
  const size = 1000;
  const population = guardPopulation(workload, size);

  test(`on ${size} items the loader's log is Plane.write's, byte for byte, and its chain verifies`, async () => {
    const viaPlane = backend.open();
    const viaLoader = backend.open();
    migrate(viaPlane);
    migrate(viaLoader);
    keepChain(viaPlane, countingSalts());
    keepChain(viaLoader, countingSalts());
    const planeStore = createFakeAdapter({ search: false });
    const loaderStore = createFakeAdapter({ search: false });
    const plane = createPlane({ db: viaPlane, adapter: planeStore, policy, newId: counter() });
    for (const { actor, item } of population) {
      const { event } = await plane.write(actor, item, workload.at);
      expect(event.decision, event.reason).toBe("allow");
    }
    const report = await seedItems({ db: viaLoader, adapter: loaderStore, policy }, population, {
      at: workload.at,
      newId: counter(),
      batch: 97,
    });
    expect(report).toEqual({ items: size, events: size, batches: Math.ceil(size / 97) });
    const expected = dump(viaPlane);
    const got = dump(viaLoader);
    expect(Object.keys(got)).toEqual(Object.keys(expected));
    for (const table of Object.keys(expected)) expect(got[table], table).toEqual(expected[table]);
    expect(got.events).toHaveLength(size);
    expect(got.items).toHaveLength(size);
    expect(await storeOf(loaderStore)).toEqual(await storeOf(planeStore));
    // Intact (no broken link) and unsigned: no checkpoint is kept outside the
    // log, so `engram log verify` exits 3, as on any log without one.
    const verified = verifyChain(viaLoader);
    expect(verified.first_break, JSON.stringify(verified.checks)).toBeNull();
    expect(verified.verdict).toBe("UNSIGNED");
    expect(verified.counts.events).toBe(size);
    expect(verified).toEqual(verifyChain(viaPlane));
    viaPlane.close();
    viaLoader.close();
  }, 600_000);

  test("with a read history: the loader's reads are Plane.guard's, byte for byte, and the chain verifies", async () => {
    const askers = guardAskers(workload);
    // 400 guards of the population's history over 1,000 items: repeats and all reach sizes.
    const reads = guardHistory(workload, 400).map((a) => ({
      actor: askers[a.asker] as (typeof askers)[number],
      question: topicWord(workload, a.topic),
      k: workload.questions.k,
    }));
    const viaPlane = backend.open();
    const viaLoader = backend.open();
    migrate(viaPlane);
    migrate(viaLoader);
    keepChain(viaPlane, countingSalts());
    keepChain(viaLoader, countingSalts());
    const planeStore = createFakeAdapter({ search: false });
    const loaderStore = createFakeAdapter({ search: false });
    const planeIds = counter();
    const plane = createPlane({ db: viaPlane, adapter: planeStore, policy, newId: planeIds });
    for (const { actor, item } of population) await plane.write(actor, item, workload.at);
    for (const r of reads)
      await plane.guard(r.actor, { question: r.question, k: r.k, at: workload.at });
    const loaderIds = counter();
    const deps = { db: viaLoader, adapter: loaderStore, policy };
    await seedItems(deps, population, { at: workload.at, newId: loaderIds });
    const report = await seedReads(deps, reads, { at: workload.at, newId: loaderIds, batch: 64 });
    expect(report.events).toBe(reads.length);
    expect(report.distinct).toBeLessThan(reads.length);
    const expected = dump(viaPlane);
    const got = dump(viaLoader);
    for (const table of Object.keys(expected)) expect(got[table], table).toEqual(expected[table]);
    expect(got.explanations?.length).toBeGreaterThan(reads.length);
    const verified = verifyChain(viaLoader);
    expect(verified.first_break).toBeNull();
    expect(verified.counts.events).toBe(size + reads.length);
    viaPlane.close();
    viaLoader.close();
  }, 600_000);

  test("the loader refuses reads over a store with its own search", async () => {
    const db = backend.open();
    migrate(db);
    const [one] = guardHistory(workload, 1);
    const asker = guardAskers(workload)[one?.asker ?? 0] as ReturnType<typeof guardAskers>[number];
    await expect(
      seedReads(
        { db, adapter: createFakeAdapter({ search: true }), policy },
        [{ actor: asker, question: topicWord(workload, 0), k: 10 }],
        { at: workload.at, newId: counter() },
      ),
    ).rejects.toThrow(/its own search/);
    expect(dump(db).events).toEqual([]);
    db.close();
  });

  describe("what the loader refuses, before anything is written", () => {
    const fresh = () => {
      const db = backend.open();
      migrate(db);
      return { db, adapter: createFakeAdapter({ search: false }) };
    };
    const first = population.slice(0, 3);

    test("an id the log already holds", async () => {
      const deps = { ...fresh(), policy };
      await seedItems(deps, first, { at: workload.at, newId: counter() });
      const before = dump(deps.db);
      await expect(
        seedItems(deps, [population[5] as (typeof population)[number], ...first], {
          at: workload.at,
          newId: counter(),
        }),
      ).rejects.toThrow(SeedRefused);
      expect(dump(deps.db)).toEqual(before);
      deps.db.close();
    });

    test("a write the gate does not allow: model content in a team scope under medium", async () => {
      const deps = { ...fresh(), policy };
      const [one] = first;
      if (one === undefined) throw new Error("no population");
      await expect(
        seedItems(deps, [{ ...one, actor: { ...one.actor, source: "model" } }], {
          at: workload.at,
          newId: counter(),
        }),
      ).rejects.toThrow(/the gate gives deny/);
      expect(dump(deps.db).events).toEqual([]);
      deps.db.close();
    });

    test("an item with a lineage, and a population past the scope's budget", async () => {
      const deps = { ...fresh(), policy };
      const [one, two] = first;
      if (one === undefined || two === undefined) throw new Error("no population");
      await expect(
        seedItems(deps, [{ ...one, item: { ...one.item, lineage: [two.item.id] } }], {
          at: workload.at,
          newId: counter(),
        }),
      ).rejects.toThrow(/lineage/);
      const tight = {
        ...policy,
        retention: policy.retention.map((r) =>
          r.scope === "team" && r.class === "semantic" ? { ...r, budget: 2 } : r,
        ),
      };
      await expect(
        seedItems({ ...deps, policy: tight }, first, { at: workload.at, newId: counter() }),
      ).rejects.toThrow(/past the policy's budget of 2/);
      expect(dump(deps.db).events).toEqual([]);
      deps.db.close();
    });
  });
});
