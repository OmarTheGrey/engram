// Card GV22 (ADR 0073 decisions 9 and 15; card GV18's cuts, card GV19's
// snapshot at open): a log of one million events, built through card GV2's
// bulk loader (bench/seed-loader.ts: the events Plane.write and Plane.guard
// append, the hash chain kept) in seeded batches, on SQLite under erasure
// shred so a content seal is allowed:
//
// - appending stays constant in the log's length (proposed): the mean time
//   to append a thousand read events over the last tenth of the history is
//   within APPEND_RATIO of the first tenth's;
// - a read rollup and a content seal, each in as many files as their bounds
//   ask for (card GV68, log/run.ts CUT_LIMITS), compress (each file smaller
//   than its JSON), hold every read event and every chain entry between them
//   without a gap, and verify, each file alone and against the log; and the
//   chain verifies after both, within a stated time (VERIFY_MS_PER_MILLION,
//   proposed);
// - opening from the latest snapshot replays only the events after it,
//   against a full replay of every event (counted, and both timed), and the
//   snapshot's size is stated beside the cap it must stay under (card GV19's
//   backlog);
// - the disk used is measured and printed: the database, its write-ahead
//   log and the cut files.
//
// One million events take a long time and some gigabytes of disk, so it
// runs only with ENGRAM_SCALE=1 (`make test-scale`); ENGRAM_LOG_EVENTS
// names a smaller count for a smoke run (at least 20,000). ENGRAM_SCALE_OUT
// names a file the figures are also written to.
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { seedItems, seedReads } from "../../bench/seed-loader.ts";
import {
  GUARD_SEED_EVENT_RANGE,
  guardAskers,
  guardHistory,
  guardPopulation,
  guardWorkloadOf,
  itemId,
  topicWord,
} from "../../bench/workload.ts";
import type { Actor } from "../../src/actor.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { lastSeq, rebuild } from "../../src/events.ts";
import { keepChain } from "../../src/log/chain.ts";
import { verifyCutFiles } from "../../src/log/cut.ts";
import { CUT_LIMITS, rollupReads } from "../../src/log/rollup.ts";
import { sealSegment } from "../../src/log/segment.ts";
import { SNAPSHOT_MAX_CHARS, snapshotRows } from "../../src/log/snapshot.ts";
import { verifyChain, walkChain } from "../../src/log/verify.ts";
import { loadPreset } from "../../src/policy/load.ts";
import type { Policy } from "../../src/schema.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../helpers/chain.ts";

/** The events the log holds at the end; one million unless ENGRAM_LOG_EVENTS names fewer. */
const EVENTS = Number(process.env.ENGRAM_LOG_EVENTS ?? 1_000_000);
/** The items among them: a twentieth, at most 50,000, a multiple of the workload's 25 team scopes. */
const ITEMS = Math.min(50_000, Math.floor(EVENTS / 20 / 25) * 25);
const READS = EVENTS - ITEMS;
/** Events per transaction, as card GV2's loader appends them. */
const BATCH = 1000;
/** The cap of each seeded guard: three items, so the explanation rows stay a few gigabytes at most. */
const K = 3;
/** Proposed: the last tenth's mean time per thousand events within this multiple of the first tenth's. */
const APPEND_RATIO = 2;
/** Proposed: the whole chain verifies in at most this many milliseconds per million events, plus a floor. */
const VERIFY_MS_PER_MILLION = 600_000;
const VERIFY_FLOOR_MS = 30_000;

const WORKLOAD = new URL("../../../../research/configs/guard-workload.json", import.meta.url);

describe.runIf(process.env.ENGRAM_SCALE === "1")("card GV22: a log of one million events", () => {
  test(`${EVENTS} events append in constant time, cut, verify and open from a snapshot`, {
    timeout: 0,
  }, async () => {
    expect(EVENTS, "ENGRAM_LOG_EVENTS").toBeGreaterThanOrEqual(20_000);
    const workload = guardWorkloadOf(JSON.parse(readFileSync(WORKLOAD, "utf8")));
    const policy: Policy = {
      ...loadPreset(workload.policy),
      erasure: { mode: "shred" },
    } as Policy;
    const dir = mkdtempSync(join(tmpdir(), "engram-gv22-scale-"));
    const cuts = join(dir, "cuts");
    const path = join(dir, "log.sqlite");
    const db = openSqlite(path);
    try {
      migrate(db);
      keepChain(db, seededKeeper(20261225));
      let ids = 0;
      const newId = () => itemId(GUARD_SEED_EVENT_RANGE, ++ids);
      const adapter = createFakeAdapter({ search: false });
      const deps = { db, adapter, policy };

      // The items, then the read history, each batch timed as it commits.
      const t0 = performance.now();
      await seedItems(deps, guardPopulation(workload, ITEMS), {
        at: workload.at,
        newId,
        batch: BATCH,
      });
      const seedItemsMs = performance.now() - t0;
      const askers = guardAskers(workload);
      const reads = guardHistory(workload, READS).map((a) => ({
        actor: askers[a.asker] as Actor,
        question: topicWord(workload, a.topic),
        k: K,
      }));
      const batches: number[] = [];
      let last = performance.now();
      const r0 = last;
      await seedReads(deps, reads, {
        at: workload.at,
        newId,
        batch: BATCH,
        progress: () => {
          const now = performance.now();
          batches.push(now - last);
          last = now;
        },
      });
      const seedReadsMs = performance.now() - r0;
      expect(lastSeq(db) + 1).toBe(EVENTS);

      // Appending stays constant in the log's length (proposed).
      const tenth = Math.max(1, Math.floor(batches.length / 10));
      const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
      // The first batch pays the distinct guards' computation, so the first tenth starts after it.
      const first = mean(batches.slice(1, tenth + 1));
      const end = mean(batches.slice(-tenth));
      const appendRatio = end / first;

      // A read rollup, then a content seal, each file compressed.
      const files: { name: string; bytes: number }[] = [];
      const signer = fixedSigner();
      mkdirSync(cuts, { recursive: true });
      const write = (name: string, bytes: Uint8Array) => {
        writeFileSync(join(cuts, name), bytes);
        files.push({ name, bytes: bytes.length });
      };
      const options = { at: workload.at, signer, verify: ed25519Check, write };
      let rollup!: ReturnType<typeof rollupReads>;
      const rollupMs = time(() => {
        rollup = rollupReads(db, options);
      });
      let seal!: ReturnType<typeof sealSegment>;
      const sealMs = time(() => {
        seal = sealSegment(db, { ...options, policy });
      });
      expect(rollup.bytes).toBeLessThan(rollup.raw_bytes);
      expect(seal.bytes).toBeLessThan(seal.raw_bytes);
      // Each file (card GV68): numbered from 1, within its bounds, compressed,
      // beginning where the one before it ended, and all of them the whole.
      for (const run of [rollup, seal]) {
        expect(run.n).toBe(run.cuts.length);
        expect(run.cuts.map((c) => c.n)).toEqual(run.cuts.map((_, i) => i + 1));
        let next = 0;
        for (const c of run.cuts) {
          expect(c.from, `${run.kind} ${c.n} begins`).toBe(next);
          expect(c.bytes, `${run.kind} ${c.n} compresses`).toBeLessThan(c.raw_bytes);
          expect(c.events).toBeLessThanOrEqual(CUT_LIMITS.events);
          expect(c.raw_bytes).toBeLessThanOrEqual(CUT_LIMITS.chars);
          next = c.through + 1;
        }
      }
      expect(rollup.events).toBe(READS);
      expect(rollup.through).toBe(EVENTS - 1);
      expect(seal.events).toBe(EVENTS);
      expect(rollup.cuts.length).toBeGreaterThanOrEqual(Math.ceil(READS / CUT_LIMITS.events));
      expect(files.map((f) => f.name)).toEqual([...rollup.cuts, ...seal.cuts].map((c) => c.file));

      // The whole chain verifies, within the stated time.
      let report!: ReturnType<typeof verifyChain>;
      const verifyMs = time(() => {
        report = verifyChain(db, { verify: ed25519Check, pin: signer.key });
      });
      expect(report.first_break).toBeNull();
      expect(report.counts).toMatchObject({
        events: EVENTS,
        rolled_up: READS,
        rollups: rollup.cuts.length,
        seals: seal.cuts.length,
      });
      // Every file, read one at a time: alone, in order, and as the cut the log chains.
      let checked!: ReturnType<typeof verifyCutFiles>;
      const filesMs = time(() => {
        checked = verifyCutFiles(
          files.map((f) => ({
            name: f.name,
            get bytes() {
              return readFileSync(join(cuts, f.name));
            },
          })),
          { verify: ed25519Check, pin: signer.key, walk: walkChain(db) },
        );
      });
      expect(checked.first_break).toBeNull();
      expect(checked.files.every((f) => f.ok && f.signed)).toBe(true);
      expect(checked.files).toHaveLength(rollup.cuts.length + seal.cuts.length);
      const verifyBudget = (VERIFY_MS_PER_MILLION * EVENTS) / 1_000_000 + VERIFY_FLOOR_MS;

      // Open from the snapshot against a full replay.
      let fromSnapshot!: ReturnType<typeof rebuild>;
      const snapshotMs = time(() => {
        fromSnapshot = rebuild(db);
      });
      let full!: ReturnType<typeof rebuild>;
      const fullMs = time(() => {
        full = rebuild(db, { snapshots: false });
      });
      expect(fromSnapshot.from).toBe("snapshot");
      expect(full.from).toBe("events");
      expect(fromSnapshot.replayed).toBeLessThan(full.replayed);
      const snapshots = snapshotRows(db);
      const snapshotChars = Math.max(0, ...snapshots.map((s) => s.raw_bytes));

      db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
      const disk = {
        database: size(path),
        wal: size(`${path}-wal`),
        cuts: files.reduce((a, f) => a + f.bytes, 0),
      };
      const figures = {
        card: "GV22",
        events: EVENTS,
        items: ITEMS,
        reads: READS,
        k: K,
        batch: BATCH,
        seed_items_ms: seedItemsMs,
        seed_reads_ms: seedReadsMs,
        append_ms_per_thousand: { first_tenth: first, last_tenth: end, ratio: appendRatio },
        append_ratio_limit: APPEND_RATIO,
        rollup: {
          ms: rollupMs,
          files: rollup.cuts.length,
          events: rollup.events,
          explanations: rollup.explanations,
          bytes: rollup.bytes,
          raw_bytes: rollup.raw_bytes,
          codec: rollup.codec,
        },
        seal: {
          ms: sealMs,
          files: seal.cuts.length,
          events: seal.events,
          bytes: seal.bytes,
          raw_bytes: seal.raw_bytes,
          codec: seal.codec,
        },
        verify: { ms: verifyMs, budget_ms: verifyBudget, verdict: report.verdict },
        verify_files: { ms: filesMs, files: checked.files.length, ok: checked.ok },
        max_rss_bytes: process.resourceUsage().maxRSS * 1024,
        open: {
          snapshot_ms: snapshotMs,
          snapshot_replayed: fromSnapshot.replayed,
          full_ms: fullMs,
          full_replayed: full.replayed,
          snapshot_chars: snapshotChars,
          snapshot_cap_chars: SNAPSHOT_MAX_CHARS,
        },
        disk_bytes: disk,
      };
      console.log(`engram gv22 scale: ${JSON.stringify(figures)}`);
      if (process.env.ENGRAM_SCALE_OUT !== undefined)
        writeFileSync(process.env.ENGRAM_SCALE_OUT, `${JSON.stringify(figures, null, 2)}\n`);
      expect(appendRatio, "append time per thousand, last tenth over first").toBeLessThanOrEqual(
        APPEND_RATIO,
      );
      expect(verifyMs, "verify of the whole chain").toBeLessThanOrEqual(verifyBudget);
      expect(snapshotChars).toBeLessThan(SNAPSHOT_MAX_CHARS);
      expect(readdirSync(cuts).length).toBe(files.length);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

function time(fn: () => void): number {
  const t = performance.now();
  fn();
  return performance.now() - t;
}

function size(path: string): number {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
}
