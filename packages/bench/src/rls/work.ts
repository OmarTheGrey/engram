// Card GV46: the work a path does for one question, counted and never timed.
// Two counts are the caller's: the statements it sent and the rows they gave
// back (packages/core/bench/count.ts). Three are the database's own, from its
// cumulative statistics: how many rows of the items table, how many postings
// and how many grant rows it read to answer, the ones a policy or a filter
// then dropped included. The database reports them when the path's connection
// is told to flush its counters, so each is read before and after one question
// with nothing else running on the server. A path's writing is not counted
// apart: the guard's statements include the read event and the explanation
// rows it appends, which no baseline has.
import type { Db } from "@engram/core";
import { type CountingDb, countingDb } from "../../../core/bench/count.ts";

export interface Work {
  /** Prepared statements run, and the rows they returned to the caller. */
  statements: number;
  rows: number;
  /** Rows of `items`, postings and grant rows the database read. */
  items: number;
  postings: number;
  grants: number;
}

const READ = `
  SELECT
    (SELECT sum(seq_tup_read + coalesce(idx_tup_fetch, 0)) FROM pg_stat_user_tables
     WHERE relname = 'items') AS items,
    (SELECT sum(seq_tup_read) FROM pg_stat_user_tables WHERE relname = 'item_text')
      + (SELECT sum(idx_tup_read) FROM pg_stat_user_indexes WHERE relname = 'item_text') AS postings,
    (SELECT sum(seq_tup_read) FROM pg_stat_user_tables
     WHERE relname IN ('item_grants', 'rls_grants'))
      + (SELECT sum(idx_tup_read) FROM pg_stat_user_indexes
         WHERE relname IN ('item_grants', 'rls_grants')) AS grants`;

export interface WorkMeter {
  /** Counts what `db` is asked, under `name`; the wrapped handle is the path's from here on. */
  watch(name: string, db: Db): Db;
  /** The connection the database's own counters are read on; no path uses it. */
  observe(admin: Db): void;
  /** Runs one question on the path watched as `name` and gives its work. */
  measure<T>(name: string, ask: () => Promise<T>): Promise<{ result: T; work: Work }>;
}

export function workMeter(): WorkMeter {
  const watched = new Map<string, { inner: Db; counting: CountingDb }>();
  let admin: Db | undefined;
  const totals = () => {
    if (admin === undefined) throw new Error("no connection to read the counters on");
    const r = admin.prepare(READ).get();
    return { items: Number(r?.items), postings: Number(r?.postings), grants: Number(r?.grants) };
  };
  return {
    watch(name, db) {
      const counting = countingDb(db);
      watched.set(name, { inner: db, counting });
      return counting.db;
    },
    observe(db) {
      admin = db;
    },
    async measure(name, ask) {
      const path = watched.get(name);
      if (path === undefined) throw new Error(`${name} is not watched`);
      const flush = () => path.inner.prepare("SELECT pg_stat_force_next_flush()").get();
      // What the connection did before this question (a revocation) is flushed first.
      flush();
      const before = totals();
      path.counting.reset();
      const result = await ask();
      const { statements, rows } = path.counting.counts();
      flush();
      const after = totals();
      return {
        result,
        work: {
          statements,
          rows,
          items: after.items - before.items,
          postings: after.postings - before.postings,
          grants: after.grants - before.grants,
        },
      };
    },
  };
}
