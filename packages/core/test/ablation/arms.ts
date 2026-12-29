// The ablations' arms (card PC17; the pre-registration's E9, table T11): the
// guard with each of six mechanisms off in turn, each arm against the full
// system it differs from in that mechanism alone, but for the index, whose arm
// also loses the guard's asking of its reach about its hits alone (card GV59d1).
//
// TEST CODE ONLY, with the filter-after-rank build beside it: no file of any
// package's sources reaches this folder (packages/bench/test/ablation-unreachable.test.ts).
//
// Two full systems, because no one guard runs all six mechanisms: a guard
// with a deadline takes the single path, whose wait its deadline bounds, and
// never joins a batch (card GV7; plane/guard.ts). So `full-batched` holds the
// index, the read snapshot, the batched commit, the filter before the rank and
// sensitivity, and `full-deadline` the index, the filter before the rank,
// sensitivity and the deadline.
//
// How each mechanism is turned off:
//
// - index (card GV3): the projection's reads replaced by the scans the plane
//   made before the card (test/helpers/projection.ts UNINDEXED, through the
//   test-only seam of projection-seam.ts). Card GV59d1's asking of the reach
//   about the hits alone (plane/hits.ts), which needs those reads, is off
//   with it, so the guard lists all its asker reaches. The text index (card
//   GV5) stays: it is the fetch, not the projection.
// - snapshot (card GV6): the batch is decided in a transaction, under the
//   log's write lock, in place of the read snapshot, then committed as before:
//   two takings of the lock a batch, where the full system takes one.
// - batched-commit (card GV6): a batch holds one guard and waits for no other,
//   so each is still decided on a snapshot and commits alone.
// - filter-before-rank: filter-after-rank.ts in place of Plane.guard.
// - sensitivity (card GV10): the same policy without its clearance and its
//   purposes' reach, so the clearance filter is off; the labels stay.
// - deadline (card GV7): the guard asked with none, on the same single path.
import type { GuardVariant } from "../../bench/guard.ts";
import type { Db } from "../../src/db/db.ts";
import { type BatchStats, batchStats, type CommitBatch } from "../../src/plane/batch.ts";
import type { GuardQuery, GuardResult } from "../../src/plane/guard.ts";
import { type Actor, createPlane, type PlaneDeps } from "../../src/plane.ts";
import type { Policy } from "../../src/schema.ts";
import { UNINDEXED, useProjectionReads } from "../helpers/projection.ts";
import { guardAfterRank } from "./filter-after-rank.ts";

export type Mechanism =
  | "index"
  | "snapshot"
  | "batched-commit"
  | "filter-before-rank"
  | "sensitivity"
  | "deadline";

export type ArmId =
  | "full-batched"
  | "index-off"
  | "snapshot-off"
  | "batch-off"
  | "sensitivity-off"
  | "full-deadline"
  | "deadline-off"
  | "filter-after-rank";

export interface Arm {
  id: ArmId;
  /** The mechanism it turns off; null for a full system. */
  off: Mechanism | null;
  /** The full system it is read against; null for a full system. */
  against: ArmId | null;
  /** The mechanisms on. */
  on: readonly Mechanism[];
}

const BATCHED: readonly Mechanism[] = [
  "index",
  "snapshot",
  "batched-commit",
  "filter-before-rank",
  "sensitivity",
];
const DEADLINE: readonly Mechanism[] = ["index", "filter-before-rank", "sensitivity", "deadline"];
const full = (id: ArmId, on: readonly Mechanism[]): Arm => ({ id, off: null, against: null, on });
const without = (id: ArmId, off: Mechanism, against: ArmId, on: readonly Mechanism[]): Arm => ({
  id,
  off,
  against,
  on: on.filter((m) => m !== off),
});

/** The arms, each full system before the arms read against it. */
export const ARMS: readonly Arm[] = [
  full("full-batched", BATCHED),
  without("index-off", "index", "full-batched", BATCHED),
  without("snapshot-off", "snapshot", "full-batched", BATCHED),
  without("batch-off", "batched-commit", "full-batched", BATCHED),
  without("sensitivity-off", "sensitivity", "full-batched", BATCHED),
  full("full-deadline", DEADLINE),
  without("deadline-off", "deadline", "full-deadline", DEADLINE),
  without("filter-after-rank", "filter-before-rank", "full-deadline", DEADLINE),
];

export function armOf(id: ArmId): Arm {
  const arm = ARMS.find((a) => a.id === id);
  if (arm === undefined) throw new Error(`no ablation arm ${id}`);
  return arm;
}

/** What every arm shares: the policy with its clearance, the batch and the deadline. */
export interface ArmSettings {
  policy: Policy;
  batch: CommitBatch;
  deadline_ms: number;
}

/** `policy` with the clearance filter off (policy/clearance.ts clearanceOn), its labels and purposes kept. */
export function withoutClearance(policy: Policy): Policy {
  const { sensitivity, purposes, ...rest } = policy;
  const { clearance: _clearance, ...labels } = sensitivity ?? {};
  const { reach: _reach, ...listed } = purposes ?? { list: [] };
  return {
    ...rest,
    ...(sensitivity === undefined ? {} : { sensitivity: labels }),
    ...(purposes === undefined ? {} : { purposes: listed }),
  } as Policy;
}

/** A handle whose read snapshot is a transaction: decided under the log's write lock. */
function decidingUnderLock(inner: Db): Db {
  return {
    dialect: inner.dialect,
    exec: (sql) => inner.exec(sql),
    prepare: (sql) => inner.prepare(sql),
    transaction: (fn, options) => inner.transaction(fn, options),
    snapshot: (fn) => inner.transaction(fn),
    close: () => inner.close(),
  };
}

/** An arm as the latency harness runs it (bench/guard.ts), and as openArm does. */
export function armVariant(id: ArmId, s: ArmSettings): GuardVariant {
  const arm = armOf(id);
  const on = (m: Mechanism) => arm.on.includes(m);
  // The batch option: whole; of one guard, its commit alone; or none, the single path.
  const batch = on("batched-commit")
    ? s.batch
    : arm.off === "batched-commit"
      ? { max_wait_ms: 0, max_size: 1 }
      : undefined;
  return {
    name: id,
    policy: on("sensitivity") ? s.policy : withoutClearance(s.policy),
    deps: {
      retrieval: { pipeline: "index" },
      ...(batch === undefined ? {} : { commit: { batch } }),
    },
    ...(arm.off === "snapshot" ? { handle: decidingUnderLock } : {}),
    ...(arm.off === "index" ? { prepare: (db: Db) => useProjectionReads(db, UNINDEXED) } : {}),
    ...(arm.off === "filter-before-rank" ? { guard: guardAfterRank } : {}),
    ...(on("deadline") ? { deadline_ms: s.deadline_ms } : {}),
  };
}

/** An arm over a log, asked in process. */
export interface OpenArm {
  guard(actor: Actor, query: GuardQuery): Promise<GuardResult>;
  /** What its batches did (plane/batch.ts); zeros on the single path. */
  batches(): BatchStats;
}

/** `variant` over `deps`' log, its handle wrapped and its policy, options and deadline put in. */
export function openArm(deps: PlaneDeps, variant: GuardVariant): OpenArm {
  const db = variant.handle?.(deps.db) ?? deps.db;
  variant.prepare?.(db);
  const own: PlaneDeps = {
    ...deps,
    db,
    policy: variant.policy ?? deps.policy,
    ...variant.deps,
  };
  const plane = createPlane(own);
  const { guard, deadline_ms } = variant;
  return {
    guard: (actor, query) => {
      const q = deadline_ms === undefined ? query : { ...query, deadline_ms };
      return guard === undefined ? plane.guard(actor, q) : guard(own, actor, q);
    },
    batches: () =>
      own.commit?.batch === undefined
        ? {
            batches: 0,
            guards: 0,
            committed: 0,
            redecided: 0,
            failed: 0,
            recordFailures: 0,
            largest: 0,
          }
        : batchStats(own),
  };
}
