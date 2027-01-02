// Card GV68: what a cut holds in memory is bounded by its files, not by the
// log, shown by a process whose heap is smaller than the range it cuts
// (test/helpers/cut-heap.ts); and a process killed inside a part, or between
// two, leaves a log that verifies and that the next run goes on from.
//
// The log is the scale test's (bench/seed-loader.ts), at 24,000 events: about
// 64 million characters of JSON over its rollup and seal, against a heap of 54
// MB. The control is the same process and heap with one file for the range,
// which ends out of memory, as every cut of a long log did before the card.
// Since card GV59d6 a rollup keeps its file's rows as bytes outside the heap (at
// most CUT_LIMITS.chars of them), so the control's two cuts are made even as one
// file each, and it is reading such a file back, as its verification must, that
// ends it.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createFakeAdapter } from "@engram/adapters";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { tempFolder } from "../../../../../scripts/test/temp.ts";
import { seedItems, seedReads } from "../../../bench/seed-loader.ts";
import {
  GUARD_SEED_EVENT_RANGE,
  guardAskers,
  guardHistory,
  guardPopulation,
  guardWorkloadOf,
  itemId,
  topicWord,
} from "../../../bench/workload.ts";
import type { Actor } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { appendEvent } from "../../../src/events.ts";
import { keepChain } from "../../../src/log/chain.ts";
import { decompressCut, type SegmentFile, verifyCutFiles } from "../../../src/log/cut.ts";
import { rollupReads } from "../../../src/log/rollup.ts";
import { sealSegment } from "../../../src/log/segment.ts";
import { verifyChain, walkChain } from "../../../src/log/verify.ts";
import { createPlane } from "../../../src/plane.ts";
import { loadPreset } from "../../../src/policy/load.ts";
import type { Policy } from "../../../src/schema.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../../helpers/chain.ts";
import { AT, id, item, testPolicy } from "../plane/helpers.ts";

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:core"],
  source: "user",
};
const EVENTS = 24_000;
const ITEMS = 1200;
const WORKLOAD = new URL("../../../../../research/configs/guard-workload.json", import.meta.url);
const HELPER = fileURLToPath(new URL("../../helpers/cut-heap.ts", import.meta.url));

const dir = tempFolder("engram-gv68-");
const built = join(dir, "log.sqlite");

beforeAll(async () => {
  const workload = guardWorkloadOf(JSON.parse(readFileSync(WORKLOAD, "utf8")));
  const policy = { ...loadPreset(workload.policy), erasure: { mode: "shred" } } as Policy;
  const db = openSqlite(built);
  try {
    migrate(db);
    keepChain(db, seededKeeper(68));
    let ids = 0;
    const options = {
      at: workload.at,
      newId: () => itemId(GUARD_SEED_EVENT_RANGE, ++ids),
      batch: 1000,
    };
    const deps = { db, adapter: createFakeAdapter({ search: false }), policy };
    await seedItems(deps, guardPopulation(workload, ITEMS), options);
    const askers = guardAskers(workload);
    const reads = guardHistory(workload, EVENTS - ITEMS).map((a) => ({
      actor: askers[a.asker] as Actor,
      question: topicWord(workload, a.topic),
      k: 3,
    }));
    await seedReads(deps, reads, options);
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  } finally {
    db.close();
  }
}, 120_000);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const SMALL_HEAP = ["--max-old-space-size=48", "--max-semi-space-size=2"];

/** The helper on a copy of the log, with files of `events` entries. */
function run(name: string, node: string[], events: number, ...rest: string[]) {
  return runOn(built, name, node, events, ...rest);
}

function runOn(from: string, name: string, node: string[], events: number, ...rest: string[]) {
  const folder = mkdtempSync(join(dir, `${name}-`));
  const path = join(folder, "log.sqlite");
  copyFileSync(from, path);
  const r = spawnSync(
    process.execPath,
    [...node, "--no-warnings", HELPER, path, String(events), ...rest],
    { encoding: "utf8", timeout: 110_000 },
  );
  return { ...r, path, cuts: join(folder, "cuts") };
}

describe("a cut in a small heap (card GV68)", () => {
  test("a range larger than the heap is rolled up, sealed, verified and rebuilt from", () => {
    const r = run("parts", SMALL_HEAP, 1000);
    expect(r.status, r.stderr).toBe(0);
    const did = JSON.parse(r.stdout);
    expect(did).toMatchObject({
      rollups: Math.ceil((EVENTS - ITEMS) / 1000),
      moved: EVENTS - ITEMS,
      held: EVENTS,
      first_break: null,
      files_ok: true,
      projection: "OK",
      from: "snapshot",
      replayed: EVENTS,
    });
    expect(did.segments).toBeGreaterThan(EVENTS / 1000);
    expect(did.heap_limit).toBeLessThan(60 * 2 ** 20);
    expect(did.raw_bytes, "the range's JSON against the heap").toBeGreaterThan(did.heap_limit);
  }, 120_000);

  test("the control: the same range as one file ends the same process out of memory", () => {
    const r = run("whole", SMALL_HEAP, 50_000);
    expect(r.status).not.toBe(0);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("heap out of memory");
    // Each cut is one transaction: those made stand, whole. Whether the seal,
    // the larger, is made before the heap ends is near its bound either way.
    const db = openSqlite(r.path);
    try {
      const made = verifyChain(db);
      expect(made.first_break).toBeNull();
      expect(made.counts.rollups).toBe(1);
      expect(made.counts.seals).toBeLessThanOrEqual(1);
    } finally {
      db.close();
    }
  }, 120_000);
});

// The review's finding 3: a page was five hundred rows whatever they held, so
// wide entries were half a gigabyte in memory at once.
describe("wide entries in a small heap (card GV68's review, finding 3)", () => {
  // Retired too (the review of card GV59d6): a page of small events then names
  // every one of the wide items.
  test.each([
    ["", false],
    [", each then retired,", true],
  ])(
    "120 items of half a million characters%s are sealed, verified and rebuilt from in a heap smaller than they are",
    async (_, retired) => {
      const wide = join(dir, `wide-${retired}.sqlite`);
      const WIDE = 120;
      const CHARS = 500_000;
      const db = openSqlite(wide);
      try {
        migrate(db);
        keepChain(db, seededKeeper(69));
        let n = 0;
        const plane = createPlane({
          db,
          adapter: createFakeAdapter(),
          policy: testPolicy({}),
          newId: () => id(550_000 + ++n),
        });
        for (let i = 1; i <= WIDE; i++) {
          const w = await plane.write(
            DANA,
            item(i, {
              scope: "team:core",
              owner: DANA.id,
              // Long words, so the text index the check rebuilds has few of them.
              content: `note ${i} ${`${"w".repeat(999)} `.repeat(CHARS / 1000)}`,
            }),
            AT,
          );
          expect(w.event.decision).toBe("allow");
        }
        await plane.read(DANA, { at: AT, text: "note" });
        if (retired)
          for (let i = 1; i <= WIDE; i++)
            appendEvent(db, {
              ...{ id: id(560_000 + i), ts: AT, op: "retire", actor: DANA.id, item_id: id(i) },
              ...{ scope_from: "team:core", scope_to: null, decision: "allow", reason: "retired" },
              ...{ policy_id: "engram/test/retire", schema_version: 1 },
            });
        db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
      } finally {
        db.close();
      }
      const events = WIDE + 1 + (retired ? WIDE : 0);
      const r = runOn(wide, "wide", SMALL_HEAP, 1000, "", String(2 ** 21), "1000000");
      expect(r.status, r.stderr.slice(-2000)).toBe(0);
      const did = JSON.parse(r.stdout);
      expect(did).toMatchObject({
        moved: 1,
        held: events,
        first_break: null,
        files_ok: true,
        projection: "OK",
        // Its projection is wider than the snapshot allowed here, so none was saved.
        from: "events",
        replayed: events,
      });
      expect(did.segments).toBeGreaterThan(20);
      expect(did.raw_bytes).toBeGreaterThan(WIDE * CHARS);
      expect(did.heap_limit).toBeLessThan(WIDE * CHARS);
    },
    240_000,
  );
});

describe("a run killed (card GV68)", () => {
  for (const [where, standing] of [
    ["write:3", 2],
    ["committed:2", 2],
  ] as const)
    test(`at ${where} leaves ${standing} files' cuts in a log that verifies, and the next run goes on`, () => {
      const r = run(where.replace(":", "-"), [], 5000, where);
      expect(r.stdout).toBe("");
      expect(r.status === 0, "the process was killed").toBe(false);
      const db = openSqlite(r.path);
      try {
        keepChain(db, seededKeeper(1));
        const signer = fixedSigner();
        const pinned = { verify: ed25519Check, pin: signer.key };
        const before = verifyChain(db, pinned);
        expect(before.first_break).toBeNull();
        expect(before.counts).toMatchObject({ rollups: standing, rolled_up: standing * 5000 });
        const files = readdirSync(r.cuts)
          .sort()
          .map((name) => ({ name, bytes: readFileSync(join(r.cuts, name)) as Uint8Array }));
        // A file whose transaction never committed is no cut of the log: the
        // CLI writes it under a temporary name (cutWriter), and here, under
        // its own, the check against the log names it.
        const held = files.slice(0, standing);
        expect(files.length).toBe(where.startsWith("write") ? standing + 1 : standing);
        const stray = files[standing];
        if (stray !== undefined)
          expect(
            verifyCutFiles([stray], { ...pinned, walk: walkChain(db) }).first_break?.check,
          ).toBe("log");
        const rest = rollupReads(db, {
          at: "2026-10-25T12:00:00Z",
          signer,
          verify: ed25519Check,
          limits: { events: 5000 },
          write: (name, bytes) => held.push({ name, bytes }),
        });
        expect(rest.cuts[0]?.n).toBe(standing + 1);
        const done = verifyCutFiles(held, { ...pinned, walk: walkChain(db) });
        expect(done.first_break).toBeNull();
        expect(verifyChain(db, pinned).counts).toMatchObject({
          rollups: held.length,
          rolled_up: EVENTS - ITEMS,
        });
      } finally {
        db.close();
      }
    }, 120_000);

  // The rollup's five files first, then the seal's: the seventh is its second.
  for (const [where, segments] of [
    ["write:7", 1],
    ["committed:7", 2],
  ] as const)
    test(`at ${where}, in the seal, leaves the rollup and ${segments} segments in a log that verifies, and the next seal goes on`, () => {
      const r = run(where.replace(":", "-"), [], 5000, where);
      expect(r.stdout).toBe("");
      expect(r.status === 0, "the process was killed").toBe(false);
      const db = openSqlite(r.path);
      try {
        keepChain(db, seededKeeper(1));
        const signer = fixedSigner();
        const pinned = { verify: ed25519Check, pin: signer.key };
        const before = verifyChain(db, pinned);
        expect(before.first_break).toBeNull();
        expect(before.counts).toMatchObject({ rollups: 5, seals: segments });
        const held = readdirSync(r.cuts)
          .sort()
          .filter((name) => !name.includes("-segment-") || Number(name.slice(-14, -9)) <= segments)
          .map((name) => ({ name, bytes: readFileSync(join(r.cuts, name)) as Uint8Array }));
        expect(held).toHaveLength(5 + segments);
        const rest = sealSegment(db, {
          at: "2026-10-25T12:00:00Z",
          signer,
          verify: ed25519Check,
          policy: { erasure: { mode: "shred" } },
          limits: { events: 5000 },
          write: (name, bytes) => held.push({ name, bytes }),
        });
        expect(rest.cuts[0]?.n).toBe(segments + 1);
        expect(verifyCutFiles(held, { ...pinned, walk: walkChain(db) }).first_break).toBeNull();
        const positions = held
          .filter((f) => f.name.includes("-segment-"))
          .flatMap((f) => (JSON.parse(decompressCut(f.bytes).text) as SegmentFile).entries.length);
        expect(positions.reduce((a, b) => a + b, 0)).toBe(walkChain(db).size);
      } finally {
        db.close();
      }
    }, 120_000);
});
