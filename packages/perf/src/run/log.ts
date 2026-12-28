// What a log gained while an entry ran (card GV59b), looked at from outside
// the process that wrote it, and never while one is timed: the handle is
// closed before a sample starts, since a log's last handle to close folds its
// write-ahead file in, and that is part of what a command takes.
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { openPostgres } from "@engram/core";

type Rows = readonly Record<string, unknown>[];

function query(at: string, sql: string): Rows {
  if (at.startsWith("postgres")) {
    const db = openPostgres(at);
    try {
      return db.prepare(sql).all();
    } finally {
      db.close();
    }
  }
  if (!existsSync(at)) return [];
  const db = new DatabaseSync(at, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    return db.prepare(sql).all() as Rows;
  } finally {
    db.close();
  }
}

/** The number of a log's last event; 0 for one with none. */
export const last = (at: string): number => {
  try {
    return Number(query(at, "SELECT max(seq) AS n FROM events")[0]?.n ?? 0);
  } catch {
    // A log not made yet, or one a command has just replaced.
    return 0;
  }
};

/** The events after `seq` by operation: what Entry.answer's `appends` counts. */
export const gained = (at: string, seq: number): Record<string, number> => {
  try {
    const rows = query(at, `SELECT op, count(*) AS n FROM events WHERE seq > ${seq} GROUP BY op`);
    return Object.fromEntries(rows.map((r) => [String(r.op), Number(r.n)]));
  } catch {
    return {};
  }
};

/** Rows a Postgres database's tables have been read of so far, whole or by an index: the server's own count. */
export const visited = (at: string): number =>
  Number(
    query(
      at,
      "SELECT coalesce(sum(seq_tup_read), 0) + coalesce(sum(idx_tup_fetch), 0) AS n FROM pg_stat_user_tables",
    )[0]?.n ?? 0,
  );
