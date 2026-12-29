// The guard's reads sent ahead (card GV21; ADR 0073 decision 12; ADR 0024's
// amendment of 2026-12-25). On a backend that pays a round trip per
// statement (Postgres, Db.prefetch), a guard on the text index sends the reads
// its decision and its record will make under the lock with the transaction's
// begin, so the guard takes three round trips, an asker's first guard on a
// handle and the first after a write included (card GV59d1, which resolves no
// reach before the lock): the begin with these reads, the bodies of the items it returns,
// and the record with the commit (the writes are held to it, postgres.ts).
//
// Each read is the very statement, text and parameters, the plane runs a
// moment later, built by the same function (the statement builders of
// read.ts, items.ts, text-index.ts, events.ts and the chain), so
// an answer is handed to it only when it asks exactly that. The parameters
// that depend on the log are guesses from what this handle last saw: the
// head's seq (events.ts knownHead), the head's latest time (for the access
// time) and the partitions the asker's scopes held at its last guard. A
// handle that is its log's only writer (a served log's lease holder) guesses
// right; a wrong guess is a read no one asks for, and the statement asked runs
// as before, in a round trip of its own. Nothing here decides anything:
// postgres.ts hands an answer only to an identical statement in the same
// transaction with no write to its tables since, so every decision is the one
// the same read makes without it (test/bench/guard-round-trips.test.ts).
//
// Card GV59d5: these reads, and no other statement of the log's, are kept by
// the server with their plans (Prefetch.kept, db/postgres.ts). There are few
// of them: each is one text for every asker and question, a scope list, the
// partitions and the words of the fetch being one parameter each, but for the
// two that seek the question's words in bodies (hits.ts mayHold), which are
// one text for each number of words up to sixteen, and one past it; and each
// that judges clearance is another text under a policy that has one
// (test/db/kept-plans.test.ts counts them).
import type { Db, Prefetch } from "../db/db.ts";
import { knownHead, NEXT_SEQ_SQL, STORED_HEAD_SQL } from "../events.ts";
import { PROJECTED_TOTAL_SQL, partitionsStatement } from "../items.ts";
import { attestationBySeqSql, CHAIN_HEAD_SQL, keepsChain } from "../log/chain.ts";
import type { ClearSql } from "../policy/clearance.ts";
import { type FetchFilter, type FetchTimes, fetchStatement } from "./text-index.ts";

/** The partitions each asker's readable scopes held at its last guard on this handle. */
const seen = new WeakMap<Db, Map<string, readonly string[]>>();
/** The most kept per handle; the oldest goes first. */
const SEEN_MAX = 1024;

const scopesKey = (scopes: readonly string[], clear: ClearSql | undefined) =>
  JSON.stringify([scopes, clear?.partitions ?? null, clear?.owner ?? null]);

/** Records the partitions a guard's fetch asked about (read.ts indexCandidates). */
export function notePartitions(
  db: Db,
  scopes: readonly string[],
  clear: ClearSql | undefined,
  partitions: readonly string[],
): void {
  if (db.prefetch === undefined) return;
  let m = seen.get(db);
  if (m === undefined) {
    m = new Map();
    seen.set(db, m);
  }
  const key = scopesKey(scopes, clear);
  m.delete(key);
  m.set(key, partitions);
  if (m.size > SEEN_MAX) m.delete(m.keys().next().value as string);
}

/** What a guard's reads under the lock depend on, as the guard knows it before the lock. */
export interface GuardPlan {
  scopes: readonly string[];
  clear: ClearSql | undefined;
  /** The statements of the reach asked about hits (hits.ts hitsStatements). */
  reach: readonly Prefetch[];
  /** What the fetch keeps out (hits.ts heldFromFetch). */
  only: FetchFilter;
  words: readonly string[];
  /** The fetch's first limit (the plane's own plus one). */
  limit: number;
  /** The times the fetch judges liveness at, guessed (the access time from the head this handle last read). */
  times: FetchTimes;
}

/**
 * The reads a guard on the text index makes under the lock, for Db.prefetch:
 * the head and the events after it, the projection's count, what its asker
 * reaches beside its hits, the text index's partitions and first fetch, and
 * its record's next seq, head row, attestation and chain head. Empty when the
 * handle has no prefetch or has read no head yet.
 */
export function guardReads(db: Db, plan: GuardPlan): Prefetch[] {
  if (db.prefetch === undefined) return [];
  const head = knownHead(db);
  if (head === undefined) return [];
  const out: Prefetch[] = [
    { sql: HEAD_ROW_SQL, params: [], reads: ["projection_head", "events"] },
    { sql: EVENTS_AFTER_SQL, params: [head], reads: ["events"] },
    { sql: PROJECTED_TOTAL_SQL, params: [], reads: ["projection_head"] },
    ...plan.reach,
  ];
  if (plan.words.length > 0 && plan.scopes.length > 0) {
    const parts = partitionsStatement(db, plan.scopes, plan.clear);
    if (parts !== undefined) out.push({ ...parts, reads: ["item_counts"] });
    const partitions = seen.get(db)?.get(scopesKey(plan.scopes, plan.clear));
    const fetch =
      partitions === undefined
        ? undefined
        : fetchStatement(db, partitions, plan.words, plan.limit, plan.times, plan.only);
    if (fetch !== undefined)
      out.push({ ...fetch, reads: ["item_text", "item_text_rows", "items", "withholds"] });
  }
  out.push({ sql: NEXT_SEQ_SQL, params: [], reads: ["events"] });
  out.push({ sql: STORED_HEAD_SQL, params: [], reads: ["projection_head"] });
  if (keepsChain(db)) {
    const bySeq = attestationBySeqSql(db);
    if (bySeq !== undefined)
      out.push({ sql: bySeq, params: [head + 1], reads: ["event_attestations"] });
    out.push({ sql: CHAIN_HEAD_SQL, params: [], reads: ["chain_head"] });
  }
  return out.map((r) => ({ ...r, kept: true }));
}

/** The head row and the event it names (read.ts indexedHead). */
export const HEAD_ROW_SQL = `SELECT h.seq, h.event_id, h.max_ts, h.withheld, e.id AS at_seq FROM projection_head h
       LEFT JOIN events e ON e.seq = h.seq WHERE h.k = 0`;

/** The events after the head row's (read.ts indexedHead). */
export const EVENTS_AFTER_SQL = "SELECT seq, id, body FROM events WHERE seq > ? ORDER BY seq";
