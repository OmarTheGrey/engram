// Where the approval queue's events stand in the log (card GV59d2, ADR 0078):
// for each event that can open a request, the scope the request lies in.
// `request-events.ts` finds a request by a seek here where it went over the
// log. The rows of kind `from`, the item each allowed promotion's own names as
// its source, are still made, since the tables are compared with a replay, and
// nothing reads them: a lineage is what its writer states, so a request is
// closed by its own item's events alone (card GV73).
//
// A row is a function of its event alone, and holds nothing the event does not
// keep after an erasure (log/redact.ts): a scope, two ids and a place. So no
// act takes a row away, a replay makes the same ones, and `engram log verify
// --projection` compares the two (log/projection-verify.ts). A row only
// chooses an event: the queue judges the event itself, so a row too many
// changes no answer, and a missing one, which would, the check names.
//
// The rows are made in JavaScript, from the event as appended, so nothing a
// person writes can fail the making of one, on either backend
// (db/stored-json.ts), and any program can still read the log.
//
// The tables say what they are complete to: `projection_head.approvals` holds
// the id of the last event of the log up to which every row is made. An append
// moves it on only when it stood at the event before (events.ts project), in
// the write of the head it makes anyway. An answer uses the tables only when it
// names the log's last event. So an event put in the log by anything that does
// not know the tables, a process of an older Engram that had the log open when
// it was migrated, or a hand, is seen by the next answer, which goes over the
// log as it did before the tables (request-events.ts, evidence.ts): one way or
// the other, never both. An id and not a seq, since a log cut back and written
// again holds other events at the same places. `approval-fill.ts` goes on from
// where it stands, and fills a log from before the tables.
import type { Db, Param } from "../db/db.ts";
import type { MemoryEvent } from "../schema.ts";

export interface ApprovalEventRow {
  /** `open`: it can open a request; `from`: it is a promotion of an item that came from another. */
  kind: "open" | "from";
  /** The scope the request lies in; the item the promoted one came from. */
  key: string;
  seq: number;
  item_id: string;
}

/** The row of the event `e`, if it has one. */
export function approvalEventRow(e: MemoryEvent): ApprovalEventRow | undefined {
  if (e.item_id === null) return undefined;
  const row = (kind: ApprovalEventRow["kind"], key: string | null | undefined) =>
    key ? { kind, key, seq: e.seq, item_id: e.item_id as string } : undefined;
  if (e.op === "gate" && e.decision === "ask") return row("open", e.scope_from);
  if (e.decision !== "allow" || !e.item) return undefined;
  if (e.op === "promote") return row("from", e.item.lineage?.[0]);
  if ((e.op === "write" || e.op === "update") && e.item.status === "candidate")
    return row("open", e.item.scope);
  return undefined;
}

/** How the plane words the retirement of an item its promotion made a new version of (promote.ts). */
const SUCCESSOR = /^superseded by (\S+), its promotion to /;

/**
 * The id of the new version, where `e` is the retirement of an item that its
 * own promotion made one of (card GV73). The promotion is the event before it:
 * one transaction appends both (promote.ts). Only the plane words a
 * retirement, so this tells a request's own promotion from that of any item
 * that merely names the request's as its source.
 */
export function successorOf(e: MemoryEvent): string | undefined {
  if (e.op !== "retire" || e.decision !== "allow") return undefined;
  if (!e.policy_id.endsWith("/promotion/superseded")) return undefined;
  return SUCCESSOR.exec(e.reason)?.[1];
}

/** Whether `db` holds the tables; present ones are cached per handle. */
const present = new WeakMap<Db, boolean>();
export function approvalTables(db: Db): boolean {
  if (present.get(db)) return true;
  const sql =
    db.dialect === "postgres"
      ? "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = 'approval_events'"
      : "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'approval_events'";
  const found = Number(db.prepare(sql).get()?.n) > 0;
  if (found) present.set(db, true);
  return found;
}

/** The statement that stores rows, before and after their cells (projection-rows.ts putRows), and a row's cells. */
export const PUT_PLACES = "INSERT INTO approval_events (kind, key, seq, item_id) VALUES ";
export const OVER_PLACES = " ON CONFLICT (kind, key, seq) DO NOTHING";
export const placeCells = (r: ApprovalEventRow): Param[] => [r.kind, r.key, r.seq, r.item_id];

/** Stores `rows`, one already there left as it is (a fill that meets a replay's). */
export function insertApprovalEvents(db: Db, rows: readonly ApprovalEventRow[]): void {
  if (rows.length === 0) return;
  const s = db.prepare(`${PUT_PLACES}(?, ?, ?, ?)${OVER_PLACES}`);
  for (const r of rows) s.run(...placeCells(r));
}

/**
 * The mark as it stands, the log's last event, the digest key of the
 * projection, and its generation, which every rebuild moves (events.ts
 * moveGeneration).
 */
function standing(db: Db): {
  mark: string | null;
  last: string | null;
  key: string | null;
  gen: string | null;
} {
  const text = (v: unknown) => (v === null || v === undefined ? null : String(v));
  const r = db
    .prepare(
      `SELECT h.approvals AS mark, h.digest_key AS digest_key,
         (SELECT id FROM events WHERE seq = (SELECT max(seq) FROM events)) AS last,
         (SELECT gen FROM reach_epoch WHERE k = 0) AS gen
       FROM (SELECT 0 AS k) one LEFT JOIN projection_head h ON h.k = one.k`,
    )
    .get();
  return { mark: text(r?.mark), last: text(r?.last), key: text(r?.digest_key), gen: text(r?.gen) };
}

const WANTED = new WeakMap<Db, Set<() => void>>();

/** Has `fn` called when an answer on `db` finds the tables behind the log; returns what ends it. */
export function onApprovalsBehind(db: Db, fn: () => void): () => void {
  const all = WANTED.get(db) ?? new Set();
  WANTED.set(db, all.add(fn));
  return () => void all.delete(fn);
}

/** Whether the tables answer now, and what they were made of: the digest key, and the projection's generation. */
export interface TablesNow {
  ready: boolean;
  key: string | null;
  gen: string | null;
}

/**
 * Whether the tables answer for every event of the log now, and under which
 * digest key. Read each time it is asked, never kept: another process, of this
 * Engram or an older one, may have appended or keyed the log since.
 */
export function approvalsNow(db: Db): TablesNow {
  if (!approvalTables(db)) return { ready: false, key: null, gen: null };
  const { mark, last, key, gen } = standing(db);
  if (last === null || mark === last) return { ready: true, key, gen };
  for (const fn of WANTED.get(db) ?? []) fn();
  return { ready: false, key, gen };
}
export const approvalsReady = (db: Db): boolean => approvalsNow(db).ready;

/**
 * What `read` answers, from the tables when they are `ready` and else from the
 * log. Its statements are not one snapshot, and another process may commit
 * between them what empties the tables (a rebuild from a snapshot, a new
 * digest key) and even fill them again. So where they stand is asked again
 * after it (stillThose), and an answer read meanwhile is read again from the log.
 */
export function byTables<T>(db: Db, read: (ready: boolean) => T): T {
  const was = approvalsNow(db);
  if (!was.ready) return read(false);
  const answer = read(true);
  return stillThose(db, was) ? answer : read(false);
}

/**
 * Whether the tables answered all along since `was`: they do now, and nothing
 * emptied them between, since a rebuild moves the generation and a new key is
 * another. An event appended meanwhile only adds its rows.
 */
export function stillThose(db: Db, was: TablesNow): boolean {
  const now = approvalsNow(db);
  return now.ready && now.gen === was.gen && now.key === was.key;
}

/** Where the tables are complete to, for their fill: `done`, or the event they stand at, if any. */
export function approvalsMark(db: Db): { done: boolean; mark: string | null } {
  const { mark, last } = standing(db);
  return { done: last === null || mark === last, mark };
}

/** Notes that the tables are complete to the event `id`. */
export function markApprovals(db: Db, id: string): void {
  db.prepare("UPDATE projection_head SET approvals = ? WHERE k = 0").run(id);
}

/** Empties the tables, for a replay from the first event (events.ts rebuild), which makes them again. */
export function clearApprovals(db: Db): void {
  if (approvalTables(db))
    db.exec("DELETE FROM approval_events; DELETE FROM former_contents; DELETE FROM approval_fill;");
}

/**
 * Empties the tables and has them filled from the log's first event
 * (approval-fill.ts): their digests are to be made under another key, or where
 * they stand is no event of the log.
 */
export function refillApprovals(db: Db): void {
  if (!approvalTables(db)) return;
  clearApprovals(db);
  db.exec(
    `UPDATE projection_head SET approvals = CASE WHEN event_id = '' THEN '' END WHERE k = 0;
     INSERT INTO approval_fill (k, item_id, seq, upto)
       SELECT 0, '', -1, t.s FROM (SELECT max(seq) AS s FROM events) t WHERE t.s IS NOT NULL;`,
  );
}
