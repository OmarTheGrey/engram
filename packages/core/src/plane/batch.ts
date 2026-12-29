// Guards decided on a read snapshot and committed in a batch (card GV6; ADR
// 0072 decisions 5, 6 and 11; ADR 0073 decision 9; the plan's section 5,
// stage 5, and its rule 5: batching may amortise the commit, never skip it).
//
// Without this option every guard decides under the log's write lock and
// commits alone (plane/read.ts readOnce), so concurrent askers queue on the
// lock for their whole decision. Under `commit: { batch }` (PlaneDeps; absent
// by default and from every registered run) guards that arrive together are
// collected, up to `max_size` of them and for at most `max_wait_ms` after the
// first, and then:
//
// 1. Before any lock, each guard is made ready as a single guard is
//    (prepareRead: its reach from the asker's principal snapshot, card GV4,
//    and the store's hits; nothing on the text index, card GV59d1); a guard that fails here is refused alone.
// 2. All of them are decided in one read snapshot (Db.snapshot, ADR 0024's
//    amendment of 2026-12-24), outside the lock: one view of the log, so one
//    reach epoch for the batch, and the snapshot's head seq is read in it.
//    The decision is decideRead's, the code a single guard runs under the
//    lock, statement for statement; nothing is written.
// 3. Under the lock, in one transaction: if an event other than a read has
//    appended since the snapshot's head (a write, grant change, promotion,
//    retirement, eviction, offboarding step, withhold or adoption: anything
//    that can change an item, a reach or a withhold, judged conservatively by
//    its op alone), or a read since has moved a guard's access time (the
//    log's head ts, plane/read.ts accessTime), the transaction appends
//    nothing and the whole batch is decided again, each guard by the single
//    path under the lock. Otherwise every guard's read event and explanation
//    rows are appended, in order of the time each asked for (stable in
//    arrival order; each one's access time is then no earlier than the one
//    before it, so no read event's ts is earlier than one before it), and
//    committed.
// 4. Only then is any guard answered. A guard's answer is thus the one the
//    single path gives it run serially, in that order, after the commits the
//    snapshot saw: the same items, explanations, reason and event.
//
// No record is held only in memory: a batch that cannot commit (the
// commit throws, the handle dies) answers every guard in it with the
// error, releases no context and queues nothing for a later append (one
// guard's record throwing instead rolls the transaction back and sends the
// batch to the single path, so that guard's failure is its own); a served
// guard's failure is counted by card GV23's statistics (released nothing,
// unavailable). A stale decision is never released, in part or in whole.
//
// A handle without a read snapshot (a Db wrapper that does not forward it)
// decides each batch under the lock, by the single path: correct, and no
// faster. A plain Plane.read is never batched.
import { AsyncResource } from "node:async_hooks";
import { type Actor, InvalidCallError } from "../actor.ts";
import type { Db } from "../db/db.ts";
import { type LogUnavailable, logUnavailable } from "../db/unavailable.ts";
import type { PlaneDeps, ReadQuery, ReadResult } from "../plane.ts";
import { compareTimestamps } from "../time.ts";
import { StaleSnapshotError } from "./principal.ts";
import {
  type DecidedRead,
  decideRead,
  filteredRead,
  logHead,
  type PreparedRead,
  prepareRead,
  type ReadHooks,
} from "./read.ts";

/** The batch option (PlaneDeps.commit.batch; `engram serve --guard-batch`). */
export interface CommitBatch {
  /** How long after the first guard a batch waits for more, in milliseconds: 0 to BATCH_WAIT_MAX_MS, default BATCH_WAIT_DEFAULT_MS. */
  max_wait_ms?: number;
  /** The most guards one batch decides and commits: 1 to BATCH_SIZE_MAX, default BATCH_SIZE_DEFAULT. */
  max_size?: number;
}

/** The window a batch waits when the option names none (card GV6's decision entry). */
export const BATCH_WAIT_DEFAULT_MS = 2;
/** The size a batch takes when the option names none. */
export const BATCH_SIZE_DEFAULT = 32;
/** The longest window allowed: card GV7's deadline bounds what a caller waits. */
export const BATCH_WAIT_MAX_MS = 1000;
/** The largest batch allowed. */
export const BATCH_SIZE_MAX = 256;

/** The last seq a snapshot holds (the same statement the failpoints and GV3's head read use). */
const HEAD_SQL = "SELECT coalesce(max(seq), -1) AS seq FROM events";
/**
 * The commit's check: the first event after the snapshot's head that is not
 * a read. A seek of the events' primary key from the head (guard-plans.test.ts
 * plans it on both backends).
 */
export const NOT_A_READ_SINCE_SQL =
  "SELECT seq FROM events WHERE seq > ? AND op <> 'read' ORDER BY seq LIMIT 1";

/** The option checked, with its defaults; a malformed one is refused with InvalidCallError. */
export function checkBatch(batch: unknown): Required<CommitBatch> {
  if (batch === null || typeof batch !== "object" || Array.isArray(batch))
    throw new InvalidCallError("commit.batch must be an object: { max_wait_ms?, max_size? }");
  const b = batch as Record<string, unknown>;
  for (const key of Object.keys(b))
    if (key !== "max_wait_ms" && key !== "max_size")
      throw new InvalidCallError(`commit.batch: no option ${JSON.stringify(key)}`);
  const whole = (v: unknown, lo: number, hi: number, name: string, fallback: number): number => {
    if (v === undefined) return fallback;
    if (typeof v !== "number" || !Number.isInteger(v) || v < lo || v > hi)
      throw new InvalidCallError(
        `commit.batch.${name} must be a whole number from ${lo} to ${hi}, not ${JSON.stringify(v)}`,
      );
    return v;
  };
  return {
    max_wait_ms: whole(b.max_wait_ms, 0, BATCH_WAIT_MAX_MS, "max_wait_ms", BATCH_WAIT_DEFAULT_MS),
    max_size: whole(b.max_size, 1, BATCH_SIZE_MAX, "max_size", BATCH_SIZE_DEFAULT),
  };
}

/**
 * What one plane's batches did since it was built: read in process only
 * (batchStats), by tests today. No surface serves it; card GV54 states it on
 * one, with card GV31's disclosure class, since the counts are other actors'
 * acts and the record error's message may quote one.
 */
export interface BatchStats {
  /** Batches run. */
  batches: number;
  /** Guards submitted to them. */
  guards: number;
  /** Guards committed from the snapshot's decision. */
  committed: number;
  /** Guards decided again under the lock (a non-read event or a moved access time since the snapshot, a principal snapshot refused, or no read snapshot). */
  redecided: number;
  /** Guards answered with an error: nothing released, nothing queued. */
  failed: number;
  /**
   * Batches decided again because a guard's record threw inside the batch's
   * commit (card GV6's review, closed by card GV53): counted even when the
   * single path then records that guard, so a failure only the batch meets
   * is not lost.
   */
  recordFailures: number;
  /** The last such record error's message, kept as RecordFailed's cause; absent before the first. */
  lastRecordFailure?: string;
  /** The most guards one batch held. */
  largest: number;
}

interface Member {
  actor: Actor;
  query: ReadQuery;
  hooks: ReadHooks;
  resolve: (r: ReadResult) => void;
  reject: (e: unknown) => void;
  /**
   * The guard's own async context, taken when it was submitted: its decision
   * and its record run in it, so what a surface keeps per call (the reason's
   * tail of a delegated key, the clauses core worded, the server's
   * attestation of the event) is this guard's and never another's in the
   * batch.
   */
  scope: AsyncResource;
}

class Collector {
  readonly #deps: PlaneDeps;
  readonly #opts: Required<CommitBatch>;
  #queue: Member[] = [];
  #timer: ReturnType<typeof setTimeout> | undefined;
  readonly stats: BatchStats = {
    batches: 0,
    guards: 0,
    committed: 0,
    redecided: 0,
    failed: 0,
    recordFailures: 0,
    largest: 0,
  };

  constructor(deps: PlaneDeps, opts: Required<CommitBatch>) {
    this.#deps = deps;
    this.#opts = opts;
  }

  submit(actor: Actor, query: ReadQuery, hooks: ReadHooks): Promise<ReadResult> {
    return new Promise<ReadResult>((resolve, reject) => {
      this.#queue.push({
        actor,
        query,
        hooks,
        resolve,
        reject,
        scope: new AsyncResource("engram.guard.batch"),
      });
      this.#schedule();
    });
  }

  /** A full batch runs now; otherwise the first guard of the next batch starts its window. */
  #schedule(): void {
    if (this.#queue.length >= this.#opts.max_size) {
      this.#flush();
      return;
    }
    if (this.#queue.length > 0 && this.#timer === undefined)
      this.#timer = setTimeout(() => this.#flush(), this.#opts.max_wait_ms);
  }

  #flush(): void {
    if (this.#timer !== undefined) clearTimeout(this.#timer);
    this.#timer = undefined;
    const batch = this.#queue.splice(0, this.#opts.max_size);
    this.#schedule();
    if (batch.length > 0) void runBatch(this.#deps, batch, this.stats);
  }
}

const collectors = new WeakMap<PlaneDeps, Collector>();

function collectorOf(deps: PlaneDeps): Collector {
  let c = collectors.get(deps);
  if (c === undefined) {
    c = new Collector(deps, checkBatch(deps.commit?.batch));
    collectors.set(deps, c);
  }
  return c;
}

/**
 * A guard's read under the batch option (plane/guard.ts calls it when
 * `deps.commit.batch` is set): resolved once its batch has committed, with
 * what the single path would answer it (see the module comment).
 */
export function batchedRead(
  deps: PlaneDeps,
  actor: Actor,
  query: ReadQuery,
  hooks: ReadHooks,
): Promise<ReadResult> {
  return collectorOf(deps).submit(actor, query, hooks);
}

/** The counts of a plane's batches (by its deps); zeros before its first guard. */
export function batchStats(deps: PlaneDeps): BatchStats {
  return { ...collectorOf(deps).stats };
}

/** The access time a read asking for `requested` is judged at, given the log's head ts (plane/read.ts accessTime). */
function timeAt(head: string | undefined, requested: string): string {
  return head !== undefined && compareTimestamps(head, requested) > 0 ? head : requested;
}

/**
 * A guard's record threw inside the batch's transaction: rolled back, the
 * batch decided again. The record's own error is its cause (card GV53).
 */
class RecordFailed extends Error {
  constructor(cause: unknown) {
    super("a guard's record failed in the batch's commit", { cause });
  }
}
async function runBatch(deps: PlaneDeps, members: Member[], stats: BatchStats): Promise<void> {
  stats.batches++;
  stats.guards += members.length;
  stats.largest = Math.max(stats.largest, members.length);
  const failed = new Set<Member>();
  const fail = (m: Member, e: unknown) => {
    failed.add(m);
    stats.failed++;
    m.reject(e);
  };
  // Card GV21's second review: a log that cannot answer (its connection lost,
  // its lease another server's) is the batch's loss, never one guard's: the
  // guards share one connection, and each asked again by itself would wait the
  // same outage out in its turn, up to a batch of them, the process answering
  // nothing meanwhile. The first loss is every remaining guard's answer.
  let gone: LogUnavailable | undefined;
  const alive = async <T>(call: () => Promise<T>): Promise<T> => {
    if (gone !== undefined) throw gone;
    try {
      return await call();
    } catch (e) {
      if (logUnavailable(e)) gone ??= e;
      throw e;
    }
  };
  // 1. Each guard made ready before any lock, as a single guard is.
  const settled = await Promise.allSettled(
    members.map((m) =>
      m.scope.runInAsyncScope(() =>
        alive(() => prepareRead(deps, m.actor, m.query, undefined, m.hooks, true)),
      ),
    ),
  );
  const ready: { m: Member; p: PreparedRead }[] = [];
  settled.forEach((s, i) => {
    const m = members[i] as Member;
    if (s.status === "fulfilled") ready.push({ m, p: s.value });
    else fail(m, s.reason);
  });
  if (ready.length === 0) return;
  let db: Db;
  try {
    db = deps.db;
  } catch (e) {
    for (const { m } of ready) fail(m, e);
    return;
  }

  // 2. Decided in one snapshot, outside the lock.
  let stale = db.snapshot === undefined;
  let head = -1;
  const decided: { m: Member; d: DecidedRead }[] = [];
  if (!stale) {
    try {
      (db as Required<Pick<Db, "snapshot">>).snapshot(() => {
        head = Number(db.prepare(HEAD_SQL).get()?.seq ?? -1);
        for (const { m, p } of ready) {
          try {
            decided.push({ m, d: m.scope.runInAsyncScope(() => decideRead(deps, p)) });
          } catch (e) {
            if (e instanceof StaleSnapshotError) stale = true;
            else fail(m, e);
          }
        }
      });
    } catch (e) {
      // The snapshot itself failed (the handle died, the view could not
      // end): no guard in it is answered with a decision.
      for (const { m } of ready) if (!failed.has(m)) fail(m, e);
      return;
    }
  }
  const pending = (stale ? ready : decided).map(({ m }) => m).filter((m) => !failed.has(m));

  // 3. Under the lock: committed from the snapshot, or decided again.
  if (!stale && decided.length > 0) {
    const order = [...decided].sort((a, b) => compareTimestamps(a.d.requested, b.d.requested));
    let results: { m: Member; r: ReadResult }[] | null;
    try {
      results = db.transaction(() => {
        if (db.prepare(NOT_A_READ_SINCE_SQL).get(head) !== undefined) return null;
        const max = logHead(db);
        if (order.some(({ d }) => timeAt(max, d.requested) !== d.at)) return null;
        return order.map(({ m, d }) => {
          try {
            return { m, r: m.scope.runInAsyncScope(() => d.record()) };
          } catch (e) {
            if (logUnavailable(e)) throw e;
            throw new RecordFailed(e);
          }
        });
      });
    } catch (e) {
      // Review of card GV6: one guard's record throwing (its own event's
      // parse or consistency check) rolls the transaction back whole, and
      // the batch is decided again by the single path, where each guard's
      // failure is its own; any other failure of the transaction (the commit
      // itself, the handle) answers every guard with it, since whether the
      // commit landed may not be known and nothing is appended twice.
      if (!(e instanceof RecordFailed)) {
        for (const { m } of order) fail(m, e);
        return;
      }
      // Card GV53: counted, and its cause kept, before the single path runs.
      stats.recordFailures++;
      stats.lastRecordFailure = e.cause instanceof Error ? e.cause.message : String(e.cause);
      results = null;
    }
    if (results !== null) {
      // 4. Committed: only now is any guard answered.
      stats.committed += results.length;
      for (const { m, r } of results) {
        m.scope.runInAsyncScope(() => m.hooks.mark?.("record"));
        m.resolve(r);
      }
      return;
    }
  }
  // Decided again, each by the single path under the lock, one after another
  // in order of the time each asked for (stable in arrival order), as a
  // committed batch is recorded, so the outcome does not hang on which
  // store search returned first.
  stats.redecided += pending.length;
  const again = pending
    .map((m, i) => ({ m, i }))
    .sort((a, b) => compareTimestamps(a.m.query.at, b.m.query.at) || a.i - b.i);
  for (const { m } of again) {
    try {
      m.resolve(
        await m.scope.runInAsyncScope(() =>
          alive(() => filteredRead(deps, m.actor, m.query, undefined, m.hooks)),
        ),
      );
    } catch (e) {
      fail(m, e);
    }
  }
}
