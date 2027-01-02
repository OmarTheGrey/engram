// The timeline's side tables (card GV59d4, ADR 0080, migration 25): what lets
// a page of the events a viewer may see, and their counts, be read without
// reading the log. Written here, in appendEvent's transaction (events.ts); read
// by plane/timeline.ts.
//
// `timeline_lanes`, a seq under each lane it lies in, for what the events'
// own scope and actor columns cannot find:
//   out:<scope>   a write that moved an item out of the scope while naming only
//                 the scope it went to (visible.ts moveTracker);
//   not:<scope>   an event that names the scope and was not allowed, so the
//                 few refusals of a long log are found without passing the rest;
//   of:<actor>    a recorded membership change, under whom it changed;
//   governance    a recorded policy or membership change.
// `timeline_apart`, each item an event names a scope for while it is not in it
// after the event, or was refused over: whose events may have to be taken off
// the scope's counts though the item is elsewhere, since a withhold or a
// clearance is judged where, and as, the item is now; and whether an event of
// the scope ever carried it, which is what an item that is gone is judged by.
// `timeline_totals`, how many events: by the pair of scopes they name, their
// operation, decision, rule and actor (`day` empty), and by day, operation
// and decision alone (a finer time is asked of the events, plane/timeline.ts). An event that
// names two scopes has a row under each, whose `side` says which end the scope
// is and `other` the other end, so a viewer who reads both counts it once. The events that name no scope (a
// read, a blocked bypass, a refusal before a scope was known) are shown to
// their maker alone, so they are counted under `@<actor>`, not when they are
// appended, so that a read and a guard append what they did before, but when
// the log is opened with many of them uncounted, and when their maker asks.
// `#guards` counts every guard by its purpose, for the operator's counts.
// `timeline_marks`: how far those are counted: every actor's under `*`, and
// one actor's own, when it asked later, under its key; and `ready`, set when
// the tables have once been filled whole (or the log began with them), before
// which no answer reads any of them (timelineGap). A rollup, which takes a
// guard's mark out of its reason, moves its number with it (countStubbed).
//
// How far the lanes and the scoped totals reach is `projection_head.timeline`,
// the id of the last event they hold, which an append moves on with the head
// row it writes anyway. An append adds to them only when they hold the event
// before it, so a gap (a log migrated and not yet filled, a rebuild, an event
// written by a process of an older Engram that has held the log open since
// before the migration, which knows neither the tables nor the mark) is never
// papered over: every answer compares the mark with the log's last event
// (timelineGap), and `catchUpTimeline` fills the gap from the events alone, a
// batch at a time, each in a transaction of its own, and goes on from where it
// stopped. An id and not a seq, since a log whose last events were taken away
// has others in their places: a mark that is no event of the log says that the
// tables hold what the log does not, and they are emptied and filled again.
//
// Derived data, never evidence: the chain does not cover them, and no
// verification, statement or receipt reads them. They hold scopes, actor ids,
// rules, days and numbers, which an erasure leaves in the events (ADR 0010);
// never a word of an item.
import { type Db, type Param, type Row, SnapshotUseError } from "../db/db.ts";
import { PAGE_ROWS, pageOf } from "../db/pages.ts";
import { storedText } from "../db/stored-json.ts";
import type { MemoryEvent } from "../schema.ts";
import { keptForms } from "../text.ts";
import { readCounts, readGuard, readPurpose } from "./read-reason.ts";

/** The rule of a recorded membership change (plane/governance.ts MEMBERSHIP_CHANGE_ID), which this leaf cannot import. */
const MEMBERSHIP_RULE = "engram/membership/change";
const POLICY_RULE = "engram/policy/change";
const ERASE_RULE = "engram/offboard/erase";
const CHANGES = new Set(["write", "update", "promote"]);

export const outLane = (scope: string) => `out:${scope}`;
export const notLane = (scope: string) => `not:${scope}`;
export const ofLane = (actor: string) => `of:${actor}`;
export const GOVERNANCE_LANE = "governance";
/** The totals' key of an actor's own events that name no scope. */
export const ownKey = (actor: string) => `@${actor}`;
/** The totals' key of every guard, for the operator's counts. */
export const GUARDS_KEY = "#guards";
/** The mark of the events that name no scope counted for every actor, the guards among them. */
export const EVERY_ACTOR = "*";
/** The mark that the tables were once filled whole. */
const READY = "ready";
/** The mark, on an event's seq, that a fill met one it cannot count: no answer is made from the tables then. */
const UNSURE = "unsure";
/** The mark of how many rollups the totals follow: an older Engram's moves reasons and tells them nothing. */
const ROLLED = "rolled";
/** The day of a total over all time. */
export const ALL_TIME = "";

/** The day of an event's time (UTC, as every event's is), as the totals key it. */
export const dayOf = (ts: string): string => ts.slice(0, 10);

/** One total's key and its number. */
export interface Total {
  scope_to: string;
  scope_from: string;
  day: string;
  op: string;
  decision: string;
  policy_id: string;
  actor: string;
  kind: string;
  n: number;
}

/** What one event adds; `before` is the scope its item was in when it was appended, undefined when it was in none. */
interface Added {
  lanes: string[];
  /** The scopes its item is apart from, and whether an event of theirs carried it. */
  apart: string[];
  carried: boolean;
  totals: Total[];
}

type Told = Pick<
  MemoryEvent,
  | "ts"
  | "op"
  | "decision"
  | "policy_id"
  | "actor"
  | "item_id"
  | "scope_from"
  | "scope_to"
  | "reason"
> & { item?: Pick<NonNullable<MemoryEvent["item"]>, "id" | "scope"> | null | undefined };

/** The subject a recorded membership change names in its reason's record (governance.ts parseGovernanceRecord). */
function membershipOf(reason: string): string | undefined {
  const at = reason.indexOf(" [record ");
  if (at < 0 || !reason.endsWith("]")) return undefined;
  try {
    const record = JSON.parse(reason.slice(at + " [record ".length, -1)) as {
      kind?: unknown;
      subject?: unknown;
    } | null;
    return record?.kind === "membership" && typeof record.subject === "string"
      ? record.subject
      : undefined;
  } catch {
    return undefined;
  }
}

/** Where `e`'s item is after it: undefined when it is in no scope the event says of. */
export function scopeAfter(e: Told, before: string | undefined): string | undefined {
  if (e.decision !== "allow") return undefined;
  if (e.op === "retire" && e.policy_id === ERASE_RULE) return undefined;
  return CHANGES.has(e.op) && e.item ? e.item.scope : before;
}

/** Whether `e` adds anything when it is appended: it names a scope, or it is a governance change. */
export const addsNow = (e: Told): boolean =>
  e.scope_from !== null || e.scope_to !== null || (e.op === "gate" && e.item_id === null);

/**
 * Whether `e` is an event as Engram writes one. A row edited by hand may hold
 * anything, `null` or no JSON among it. What the whole log's answer makes of it
 * is not known here, so it is counted nowhere, the fill ends, and no answer is
 * made from the tables (UNSURE). That it was edited is `log verify`'s to say.
 */
function whole(e: Partial<Told>): boolean {
  const texts = [e.ts, e.op, e.decision, e.policy_id, e.actor, e.reason];
  const maybe = [e.item_id, e.scope_from, e.scope_to];
  return (
    texts.every((t) => typeof t === "string") &&
    maybe.every((t) => t === null || typeof t === "string") &&
    (e.item === undefined || e.item === null || typeof e.item === "object")
  );
}

function added(e: Told, before: string | undefined): Added {
  const lanes: string[] = [];
  const apart: string[] = [];
  if (e.op === "gate" && (e.policy_id === MEMBERSHIP_RULE || e.policy_id === POLICY_RULE)) {
    lanes.push(GOVERNANCE_LANE);
    const subject = e.policy_id === MEMBERSHIP_RULE ? membershipOf(e.reason) : undefined;
    // Postgres holds no NUL, and an actor with one in its id is answered the long way.
    if (subject !== undefined && !subject.includes("\u0000")) lanes.push(ofLane(subject));
  }
  const named = [...new Set([e.scope_from, e.scope_to].filter((s): s is string => s !== null))];
  if (named.length === 0) return { lanes, apart, carried: false, totals: [] };
  if (e.decision !== "allow") lanes.push(...named.map(notLane));
  if (e.item_id !== null) {
    const after = scopeAfter(e, before);
    const moved =
      e.decision === "allow" &&
      e.item?.id === e.item_id &&
      before !== undefined &&
      before !== e.item.scope &&
      e.scope_from !== before;
    if (moved) {
      lanes.push(outLane(before));
      apart.push(before);
    }
    for (const s of named) if (s !== after && !(moved && s === before)) apart.push(s);
  }
  const key = {
    scope_to: e.scope_to ?? "",
    scope_from: e.scope_from ?? "",
    op: e.op,
    decision: e.decision,
    kind: "",
    n: 1,
  };
  return {
    lanes,
    apart,
    carried: e.item != null || (e.decision === "allow" && before !== undefined),
    totals: [
      { ...key, day: ALL_TIME, policy_id: e.policy_id, actor: e.actor },
      { ...key, day: dayOf(e.ts), policy_id: "", actor: "" },
    ],
  };
}

const TOTAL_COLUMNS = [
  ...["scope", "day", "side", "other", "op", "decision", "policy_id", "actor", "kind", "n"],
];

/** The rows a total is held in: one under each scope it names. */
const heldIn = (t: Total): Param[][] =>
  (
    [
      [t.scope_to, "to", t.scope_from],
      [t.scope_from, "from", t.scope_to],
    ] as const
  )
    .filter(([scope]) => scope !== "")
    .map(([scope, side, other]) => [
      ...[scope, t.day, side, other, t.op, t.decision, t.policy_id, t.actor, t.kind, t.n],
    ]);

/** What neither backend keeps as it is: a NUL Postgres refuses, and a lone surrogate, which both write as U+FFFD. */
const LOST = /[\0\ud800-\udfff]/;
/** `t` as its key is held: a total whose rule or actor was changed by it reads back as one no answer uses (timeline.ts sureOf). */
function keyedAs(t: Total): Total {
  if (!LOST.test(t.policy_id) && !LOST.test(t.actor) && !LOST.test(t.scope_to)) return t;
  const held = (s: string) => s.toWellFormed().replaceAll("\0", "\ufffd");
  return { ...t, policy_id: held(t.policy_id), actor: held(t.actor), scope_to: held(t.scope_to) };
}

const rowsOf = (width: number, n: number) =>
  Array.from({ length: n }, () => `(${Array.from({ length: width }, () => "?").join(", ")})`).join(
    ", ",
  );
/** Rows one statement writes: under either backend's bound on parameters. */
const PER_STATEMENT = 100;

/** The statement for `n` rows, made once: every append asks for one of a few. */
const perRows = (make: (n: number) => string): ((n: number) => string) => {
  const made: string[] = [];
  return (n) => {
    made[n] ??= make(n);
    return made[n];
  };
};
const totalsSql = perRows(
  (n) =>
    `INSERT INTO timeline_totals (${TOTAL_COLUMNS.join(", ")}) VALUES ${rowsOf(TOTAL_COLUMNS.length, n)}
       ON CONFLICT (scope, day, side, other, op, decision, policy_id, actor, kind) DO UPDATE SET n = timeline_totals.n + excluded.n`,
);
const lanesSql = perRows(
  (n) =>
    `INSERT INTO timeline_lanes (lane, seq) VALUES ${rowsOf(2, n)} ON CONFLICT (lane, seq) DO NOTHING`,
);
const apartSql = perRows(
  (n) =>
    `INSERT INTO timeline_apart (scope, item_id, carried) VALUES ${rowsOf(3, n)}
       ON CONFLICT (scope, item_id) DO UPDATE SET carried = excluded.carried WHERE timeline_apart.carried < excluded.carried`,
);

/** Adds `totals` to what is held. Runs, never reads, so on Postgres it goes with the next exchange. */
export function addTotals(db: Db, totals: readonly Total[]): void {
  // Two that are one once written are one row of the statement.
  const written = totals.map(keyedAs);
  const rows = (written.some((t, n) => t !== totals[n]) ? summed(written) : totals).flatMap(heldIn);
  for (let from = 0; from < rows.length; from += PER_STATEMENT) {
    const some = rows.slice(from, from + PER_STATEMENT);
    db.prepare(totalsSql(some.length)).run(...some.flat());
  }
}

function addLanes(db: Db, lanes: readonly { lane: string; seq: number }[]): void {
  for (let from = 0; from < lanes.length; from += PER_STATEMENT) {
    const some = lanes.slice(from, from + PER_STATEMENT);
    db.prepare(lanesSql(some.length)).run(...some.flatMap((l): Param[] => [l.lane, l.seq]));
  }
}

interface Apart {
  scope: string;
  item_id: string;
  carried: boolean;
}

function addApart(db: Db, apart: readonly Apart[]): void {
  for (let from = 0; from < apart.length; from += PER_STATEMENT) {
    const some = apart.slice(from, from + PER_STATEMENT);
    db.prepare(apartSql(some.length)).run(
      ...some.flatMap((a): Param[] => [a.scope, a.item_id, a.carried ? 1 : 0]),
    );
  }
}

/** Adds one appended event to the tables, in the append's transaction; the caller knows they reach the event before it. */
export function addToTimeline(db: Db, e: MemoryEvent, before: string | undefined): void {
  if (!addsNow(e)) return;
  const { lanes, apart, carried, totals } = added(e, before);
  addApart(
    db,
    apart.map((scope) => ({ scope, item_id: e.item_id as string, carried })),
  );
  addLanes(
    db,
    lanes.map((lane) => ({ lane, seq: e.seq })),
  );
  addTotals(db, totals);
}

/** Whether `db` holds the tables: a log not migrated so far does not. Present ones are remembered per handle. */
const present = new WeakSet<Db>();
export function timelineTables(db: Db): boolean {
  if (present.has(db)) return true;
  const sql =
    db.dialect === "postgres"
      ? "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = 'timeline_marks'"
      : "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'timeline_marks'";
  const found = Number(db.prepare(sql).get()?.n) > 0;
  if (found) present.add(db);
  return found;
}

/** Marks the tables of a log whose first event is being appended: they hold what it does from here on. */
export function beginTimeline(db: Db): void {
  // Whatever a log emptied by other means left in them is not of this one.
  clearTimeline(db);
  setMark(db, READY, 0);
}

/** Empties the tables: they are filled again from the events. */
export function clearTimeline(db: Db): void {
  db.exec(
    "DELETE FROM timeline_lanes; DELETE FROM timeline_apart; DELETE FROM timeline_totals; DELETE FROM timeline_marks; UPDATE projection_head SET timeline = '' WHERE k = 0",
  );
}

/** How far the lanes and the scoped totals reach, and where the log ends, by their events' seqs. */
export interface TimelineReach {
  /** -1 for none. */
  timeline: number;
  head: number;
  /** Whether the event they were filled to is no event of the log, or a rollup was made that they do not follow: they hold what it does not. */
  lost: boolean;
  /** Whether the log has a head row to keep the mark on. */
  kept: boolean;
}

/** The mark's event, the log's last and the rollups there are and are followed, as columns beside those of `also`; one parameter, ROLLED. */
const LAST = "(SELECT max(seq) FROM events)";
const MARK = "(SELECT m.seq FROM timeline_marks m WHERE m.key = ?)";
const REACH = (also = "") =>
  `SELECT h.timeline, (SELECT e.seq FROM events e WHERE e.id = h.timeline) AS at, ${LAST} AS head, (SELECT e.id FROM events e WHERE e.seq = ${LAST}) AS last,
     (SELECT max(n) FROM rollups) AS rollups, ${MARK} AS rolled${also}
   FROM (SELECT 1 AS one) o LEFT JOIN projection_head h ON h.k = 0`;

function reachOf(row: Row): TimelineReach & { ends: boolean } {
  const mark = String(row.timeline ?? "");
  const none = (v: unknown) => v === null || v === undefined;
  const followed = Number(row.rollups ?? 0) === Number(row.rolled ?? 0);
  return {
    timeline: none(row.at) ? -1 : Number(row.at),
    head: none(row.head) ? -1 : Number(row.head),
    lost: mark !== "" && (none(row.at) || !followed),
    kept: !none(row.timeline),
    ends: followed && (none(row.last) ? mark === "" : mark === String(row.last)),
  };
}

export const timelineReach = (db: Db): TimelineReach =>
  reachOf(db.prepare(REACH()).get(ROLLED) as Row);

/** How far a log's tables are from its end. */
export interface TimelineGap {
  /** Events the lanes and the scoped totals do not reach. */
  scoped: number;
  /** Events not gone over yet for every actor's own counts, which an asking adds up itself. */
  own: number;
  /**
   * Whether answers may be made from the tables: they reach the log's end and
   * have once been filled whole. Until then every answer is made from the
   * events alone, so none is made half of one and half of the other.
   */
  ready: boolean;
  /** Whether a fill met an event it cannot count, and ended: a rebuild begins again. */
  unsure: boolean;
}

/** One statement. */
export function timelineGap(db: Db): TimelineGap {
  const row = db
    .prepare(REACH(`, ${MARK} AS own, ${MARK} AS ready, ${MARK} AS unsure`))
    .get(ROLLED, EVERY_ACTOR, READY, UNSURE) as Row;
  const { timeline, head, ends } = reachOf(row);
  const held = (v: unknown) => v !== null && v !== undefined;
  const unsure = held(row.unsure);
  if (head < 0) return { scoped: 0, own: 0, ready: ends, unsure };
  return {
    scoped: head - timeline,
    own: head - Number(row.own ?? -1),
    ready: ends && held(row.ready) && !unsure,
    unsure,
  };
}

/**
 * `fn`, which only reads, over one view of the log, so the mark that says the
 * tables may answer, what they hold and what is counted beside them are of the
 * same moment. A caller in a transaction (a notice marked seen lists them in
 * its own) has one already; a handle that gives none (a wrapper that does not
 * forward it) is read under the log's lock, so another process's rebuild never
 * falls between the mark and what is read after it.
 */
export function oneView<T>(db: Db, fn: () => T): T {
  if (db.snapshot === undefined) return db.transaction(fn);
  try {
    return db.snapshot(fn);
  } catch (e) {
    if (!(e instanceof SnapshotUseError)) throw e;
    return fn();
  }
}

/** How a fill goes: `between` runs between two batches with how far it is, and false stops it there. */
export interface FillOptions {
  /** Events one batch goes over; absent, as many as `hold` lets it by `timer`, or UNTIMED_BATCH. */
  batch?: number;
  /** How long a batch may hold the log's lock by `timer`, in milliseconds; HOLD_MS when absent. */
  hold?: number;
  between?: (done: number, of: number) => boolean;
  /**
   * Batches that ask for no sync of their own (`unsynced`): for a fill that is
   * nobody's answer and runs in no one's transaction, since one that did would
   * take that transaction's sync with it.
   */
  alone?: boolean;
  /**
   * The monotonic timer a batch is held to, in milliseconds, which the boundary
   * injects (PlaneDeps.timer): core reads no clock. Absent, a fill goes by
   * numbers of events and of batches alone, the same each time.
   */
  timer?: (() => number) | undefined;
}

/** How long a batch may hold the log's lock where nobody is said to wait for it, in milliseconds. */
const HOLD_MS = 200;
/** Events a batch goes over between two looks at the clock, at the least, and at the most for each of its milliseconds: few in a short one, since those after an easy stretch may be slow ones. */
const PART_MIN = 10;
const PART_MAX_A_MS = 3;
/** Looks at the clock a batch takes at the least, so a part that is slower than the last passes its time by little. */
const PARTS = 5;

/** Events a batch goes over where no timer is given, and how many batches stand for a fill's bounded time there. */
const UNTIMED_BATCH = 500;
const UNTIMED_BATCHES = 10;

/**
 * Whether a fill that is given about `ms` may go on, asked after each batch:
 * by `timer`, or for UNTIMED_BATCHES of them without one; none but the first
 * for no time at all.
 */
export function goesOn(timer: (() => number) | undefined, ms: number): () => boolean {
  if (timer === undefined) {
    let left = ms <= 0 ? 0 : UNTIMED_BATCHES - 1;
    return () => left-- > 0;
  }
  const until = timer() + ms;
  return () => timer() < until;
}

/**
 * What the timed batches of this process took lately, by which the next keeps
 * within its time (a fill with no timer reads and writes none of it): how many events one part goes over, how long the last part took,
 * and how long a batch takes once its events are gone over (the totals, the
 * mark and the commit).
 */
const pace = { part: PART_MIN, last: 0, end: 0 };

/** The items whose scope a fill remembers from batch to batch, twice: those met lately, and those met before them. */
const REMEMBERED = 100_000;

/** The scope each item met was left in, or undefined for none; the longest unmet are forgotten. */
class Scopes {
  private lately = new Map<string, string | undefined>();
  private before = new Map<string, string | undefined>();
  has(id: string): boolean {
    return this.lately.has(id) || this.before.has(id);
  }
  get(id: string): string | undefined {
    return this.lately.has(id) ? this.lately.get(id) : this.before.get(id);
  }
  set(id: string, scope: string | undefined): void {
    this.lately.set(id, scope);
  }
  /** Between two pages of events, whose own items must all be known at once. */
  forget(): void {
    if (this.lately.size < REMEMBERED) return;
    this.before = this.lately;
    this.lately = new Map();
  }
  clear(): void {
    this.lately.clear();
    this.before.clear();
  }
}

/**
 * Goes over the events after `after` up to `head`, a part at a time, until
 * there are no more or the next part would pass the time a batch has by the
 * timer given; without one, or with a `batch`, that many at once. The seq it
 * came to, or undefined when a part met an event it cannot count.
 */
function goOver(
  db: Db,
  after: number,
  head: number,
  options: FillOptions,
  began: number,
  part: (after: number, through: number) => boolean,
): number | undefined {
  const { hold = HOLD_MS, timer } = options;
  if (timer === undefined || options.batch !== undefined) {
    const through = throughOf(db, after, options.batch ?? UNTIMED_BATCH, head);
    return part(after, through) ? through : undefined;
  }
  for (let at = after; ; ) {
    const from = timer();
    // The last part of this process may have been of a longer batch.
    const events = Math.min(pace.part, Math.max(PART_MIN, Math.ceil(hold * PART_MAX_A_MS)));
    const through = throughOf(db, at, events, head);
    if (!part(at, through)) return undefined;
    at = through;
    const now = timer();
    pace.last = now - from;
    const fits = (events * hold) / PARTS / Math.max(0.1, pace.last);
    const most = Math.max(PART_MIN, hold * PART_MAX_A_MS);
    pace.part = Math.round(Math.min(most, Math.max(PART_MIN, Math.min(2 * events, fits))));
    if (at >= head || now - began + pace.last + pace.end > hold) return at;
  }
}

/**
 * `fn`'s transactions committed without a sync of their own. What they write is
 * made from the events and lost whole or not at all, with its mark, so a power
 * cut costs a batch that is made again; and the sync, which waits for the disk,
 * is most of what a guard would wait for. No event is less safe by it: the next
 * append's commit syncs all that was committed before it, and every append
 * runs under the setting put back here (SQLite), or its own (Postgres, where
 * the setting is one transaction's).
 */
function unsynced<T>(db: Db, alone: boolean, fn: () => T): T {
  if (!alone || db.dialect === "postgres") return fn();
  const was = Number(db.prepare("PRAGMA synchronous").get()?.synchronous ?? 0);
  // 2 is FULL and 3 EXTRA; anything lower syncs no commit already.
  if (was < 2) return fn();
  // Only with a write-ahead log does NORMAL lose no more than the last commits: a file
  // system with no shared memory keeps another mode, where it may harm the log itself.
  const journal = String(db.prepare("PRAGMA journal_mode").get()?.journal_mode ?? "");
  if (journal.toLowerCase() !== "wal") return fn();
  db.exec("PRAGMA synchronous = NORMAL");
  try {
    return fn();
  } finally {
    db.exec(`PRAGMA synchronous = ${was}`);
  }
}

/** Runs `one`, a batch in a transaction of its own, until it says there is no more or a batch moved nothing. */
function inBatches(
  db: Db,
  options: FillOptions,
  one: (began: number) => number | undefined,
  start: number,
  end: number,
): number {
  const { timer, alone = false } = options;
  for (let was = Number.NEGATIVE_INFINITY; ; ) {
    let over = 0;
    const at = unsynced(db, alone, () =>
      db.transaction(() => {
        // From here on the lock is held: what the batch waited for it is not its own time.
        const began = timer?.() ?? 0;
        if (alone && db.dialect === "postgres") db.exec("SET LOCAL synchronous_commit = off");
        const to = one(began);
        over = timer?.() ?? 0;
        return to;
      }),
    );
    if (at === undefined) return Math.max(0, end - start);
    if (timer !== undefined) pace.end = timer() - over;
    // Never a turn that moves nothing, whatever the log holds: answers are right without the rest.
    if (at <= was) return at - start;
    was = at;
    if (options.between?.(at - start, end - start) === false) return at - start;
  }
}

/** The seq of the `batch`-th event after `after`, or of the log's last: seqs may be missing, any number of them. */
function throughOf(db: Db, after: number, batch: number, head: number): number {
  const row = db
    .prepare("SELECT seq FROM events WHERE seq > ? ORDER BY seq LIMIT 1 OFFSET ?")
    .get(after, batch - 1);
  return row === undefined ? head : Number(row.seq);
}

/**
 * Fills the tables up to the log's last event, a batch at a time, each its own
 * transaction, so it may be stopped anywhere and goes on from there; how many
 * events it went over. Two processes at once share the work: each batch reads
 * how far the tables reach under the log's lock.
 */
export function catchUpTimeline(db: Db, options: FillOptions = {}): number {
  const start = timelineReach(db);
  if (!start.kept || (start.timeline >= start.head && !start.lost)) return 0;
  const where = new Scopes();
  let mine = start.timeline;
  const one = (began: number) => {
    let now = timelineReach(db);
    if (!now.kept) return undefined;
    // From no mark they are filled from nothing: an older Engram's rebuild
    // makes the head row again without the mark, and leaves them full.
    if (now.lost || now.timeline < 0) {
      clearTimeline(db);
      const n = db.prepare("SELECT max(n) AS n FROM rollups").get()?.n;
      if (n !== null && n !== undefined) setMark(db, ROLLED, Number(n));
      now = timelineReach(db);
    }
    if (now.timeline >= now.head) return undefined;
    // Another fill went over events this one did not see.
    if (now.timeline !== mine) where.clear();
    const totals = new Sums();
    const through = goOver(db, now.timeline, now.head, options, began, (after, to) =>
      fillRange(db, after, to, where, totals),
    );
    if (through === undefined) return undefined;
    addTotals(db, totals.all());
    db.prepare(
      "UPDATE projection_head SET timeline = (SELECT id FROM events WHERE seq = ?) WHERE k = 0",
    ).run(through);
    mine = through;
    return through;
  };
  return inBatches(db, options, one, start.timeline, start.head);
}

/**
 * The events `e` of a range that `which` keeps, oldest first, a page of a
 * bounded size at a time (db/pages.ts), so wide ones are not in memory together;
 * none past one that cannot be counted, which is marked.
 */
function* pagesOf(
  db: Db,
  which: string,
  after: number,
  through: number,
): Generator<[MemoryEvent, ...MemoryEvent[]], boolean> {
  const range = `FROM events e WHERE e.seq > ? AND e.seq <= ? AND ${which} ORDER BY e.seq`;
  const sizes = db.prepare(`SELECT e.seq, octet_length(e.body) AS n ${range} LIMIT ${PAGE_ROWS}`);
  const bodies = db.prepare(`SELECT ${TOLD} ${range}`);
  for (let from = after; ; ) {
    const asked = sizes.all(from, through);
    const last = asked[pageOf(asked.map((r) => Number(r.n))) - 1];
    if (last === undefined) return true;
    const events = countable(db, bodies.all(from, Number(last.seq)));
    if (events === undefined) return false;
    yield events as [MemoryEvent, ...MemoryEvent[]];
    from = Number(last.seq);
  }
}

/** Writes the range's lanes and items apart, and adds to `totals`; whether every event of it could be counted: one that could not is marked, and the fill ends. */
function fillRange(db: Db, after: number, through: number, where: Scopes, totals: Sums): boolean {
  const which =
    "(e.scope_from IS NOT NULL OR e.scope_to IS NOT NULL OR (e.op = 'gate' AND e.item_id IS NULL))";
  const pages = pagesOf(db, which, after, through);
  for (let page = pages.next(); ; page = pages.next()) {
    if (page.done === true) return page.value;
    const events = page.value;
    where.forget();
    const unseen = new Set(
      events.flatMap((e) =>
        e.item_id !== null && e.decision === "allow" && !where.has(e.item_id) ? [e.item_id] : [],
      ),
    );
    const before = scopesBefore(db, [...unseen], events[0].seq);
    for (const id of unseen) where.set(id, before.get(id));
    const lanes: { lane: string; seq: number }[] = [];
    const apart = new Map<string, Apart>();
    for (const e of events) {
      const was = e.item_id === null ? undefined : where.get(e.item_id);
      const one = added(e, was);
      for (const lane of one.lanes) lanes.push({ lane, seq: e.seq });
      for (const scope of one.apart) {
        const key = `${scope} ${e.item_id}`;
        const carried = one.carried || apart.get(key)?.carried === true;
        apart.set(key, { scope, item_id: e.item_id as string, carried });
      }
      for (const t of one.totals) totals.add(t);
      if (e.item_id !== null && e.decision === "allow") where.set(e.item_id, scopeAfter(e, was));
    }
    addLanes(db, lanes);
    addApart(db, [...apart.values()]);
  }
}

/** Totals added up by their key, so a batch writes each once. */
export class Sums {
  private readonly held = new Map<string, Total>();
  add(t: Total): void {
    const key = JSON.stringify([
      ...[t.scope_to, t.scope_from, t.day, t.op, t.decision, t.policy_id, t.actor, t.kind],
    ]);
    const held = this.held.get(key);
    if (held === undefined) this.held.set(key, { ...t });
    else held.n += t.n;
  }
  /** Those that are not zero. */
  all(): Total[] {
    return [...this.held.values()].filter((t) => t.n !== 0);
  }
}

function summed(totals: readonly Total[]): Total[] {
  const sums = new Sums();
  for (const t of totals) sums.add(t);
  return sums.all();
}

// ------------------------------------- the events that name no scope

/** The kind of a guard's read that was given an item, and of one given nothing. */
export const GUARD = "guard";
export const GUARD_NOTHING = "guard, given nothing";

/** The condition of the events counted as their maker's own: those that name no scope, but a recorded membership change, which is its subject's. */
export const ownCond = (db: Pick<Db, "dialect">, e = "e"): string =>
  `${e}.scope_from IS NULL AND ${e}.scope_to IS NULL AND NOT (${e}.op = 'gate' AND ${e}.item_id IS NULL AND ${db.dialect === "postgres" ? "strpos" : "instr"}(${e}.body, '"policy_id":"${MEMBERSHIP_RULE}"') > 0)`;

type OwnEvent = Pick<
  MemoryEvent,
  "ts" | "op" | "decision" | "policy_id" | "actor" | "reason" | "item_ids"
>;

/** Whether a read is a guard's: its reason is read in full only where it holds the mark. */
const isGuard = (e: OwnEvent): boolean => e.reason.includes("; guard") && readGuard(e) !== null;

/** What an event that names no scope adds to its maker's totals. */
export function ownTotals(e: OwnEvent): Total[] {
  const kind = !isGuard(e) ? "" : (e.item_ids?.length ?? 0) > 0 ? GUARD : GUARD_NOTHING;
  const key = {
    scope_to: ownKey(e.actor),
    scope_from: "",
    op: e.op,
    decision: e.decision,
    n: 1,
  };
  return [
    { ...key, day: ALL_TIME, policy_id: e.policy_id, actor: e.actor, kind },
    { ...key, day: dayOf(e.ts), policy_id: "", actor: "", kind: "" },
  ];
}

/** What a read adds to the operator's totals of guards: none for a read that is not one. */
export function guardTotals(e: OwnEvent): Total[] {
  if (!isGuard(e)) return [];
  return [
    {
      scope_to: GUARDS_KEY,
      scope_from: "",
      day: ALL_TIME,
      op: e.op,
      decision: "",
      policy_id: "",
      actor: "",
      // Its purpose, and whether it was given nothing (withheld-counts.ts).
      kind: JSON.stringify([readPurpose(e), readCounts(e)?.returned === 0]),
      n: 1,
    },
  ];
}

/** An event's columns, which `told` reads. */
const TOLD = "e.seq, e.body, e.id, e.op, e.item_id, e.actor, e.scope_from, e.scope_to, e.decision";

/** The event of a row, when it is one whose body says what its columns do. */
function told(r: Row): MemoryEvent | undefined {
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(String(r.body));
  } catch {
    return undefined;
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return undefined;
  if (!whole(body as Partial<Told>) || body.seq !== Number(r.seq)) return undefined;
  const same = (column: string) => {
    const [held, said] = [r[column] ?? null, body[column]];
    if (held === null || typeof said !== "string") return held === said;
    // A column may keep an older log's id as another (card GV72): the body says whose it is.
    return held === said || keptForms(said).includes(String(held));
  };
  const columns = ["id", "op", "item_id", "actor", "scope_from", "scope_to", "decision"];
  return columns.every(same) ? ({ ...body, seq: Number(r.seq) } as MemoryEvent) : undefined;
}

/** The events of `rows`; undefined when one cannot be counted, which is marked where that may be written. */
function countable(db: Db, rows: readonly Row[]): MemoryEvent[] | undefined {
  const events: MemoryEvent[] = [];
  for (const r of rows) {
    const e = told(r);
    if (e === undefined) {
      setMark(db, UNSURE, Number(r.seq));
      return undefined;
    }
    events.push(e);
  }
  return events;
}

/** How far `keys` are counted, by key; -1 for one that is not. */
export function marksOf(db: Db, keys: readonly string[]): Map<string, number> {
  const rows = db
    .prepare(`SELECT key, seq FROM timeline_marks WHERE key IN (${keys.map(() => "?").join(", ")})`)
    .all(...keys);
  const held = new Map(rows.map((r) => [String(r.key), Number(r.seq)]));
  return new Map(keys.map((k) => [k, held.get(k) ?? -1]));
}

const setMark = (db: Db, key: string, seq: number) =>
  db
    .prepare(
      "INSERT INTO timeline_marks (key, seq) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET seq = excluded.seq",
    )
    .run(key, seq);

/** How far one actor's own events are counted. */
export const ownReach = (db: Db, actor: string): number =>
  Math.max(...marksOf(db, [EVERY_ACTOR, ownKey(actor)]).values());

const ownRows = (db: Db, actor: string, after: number, limit: number): Row[] =>
  db
    .prepare(
      `SELECT ${TOLD} FROM events e WHERE e.actor = ? AND e.seq > ? AND ${ownCond(db)} ORDER BY e.seq LIMIT ?`,
    )
    .all(actor, after, limit);

/** An actor's own events after `after`, at most `limit`, oldest first; undefined when one of them cannot be counted. */
export function ownAfter(
  db: Db,
  actor: string,
  after: number,
  limit: number,
): MemoryEvent[] | undefined {
  const events = ownRows(db, actor, after, limit).map(told);
  return events.includes(undefined) ? undefined : (events as MemoryEvent[]);
}

/**
 * Every actor's reads that may be guards after `after`, at most `limit`, oldest
 * first: their reasons alone, in their stored form (db/stored-json.ts), of
 * which only the clauses the plane itself wrote are read.
 */
export function guardsAfter(db: Db, after: number, limit: number): (OwnEvent & { seq: number })[] {
  const reason = storedText(db, "body", "reason");
  const holds = `${db.dialect === "postgres" ? "strpos" : "instr"}(body, '; guard') > 0`;
  return db
    .prepare(
      `SELECT seq, ${reason} AS reason FROM events WHERE seq > ? AND op = 'read' AND ${holds} ORDER BY seq LIMIT ?`,
    )
    .all(after, limit)
    .map((r) => ({ op: "read", seq: Number(r.seq), reason: String(r.reason) }) as never);
}

/** Events of one actor's own counted in one transaction: few, so the log is not held long. */
const OWN_BATCH = 500;

/** Counts an actor's own events that are not counted yet, a batch at a time, each its own transaction. */
export function catchUpOwn(db: Db, actor: string): void {
  const more = () =>
    db.transaction(() => {
      const after = ownReach(db, actor);
      const events = countable(db, ownRows(db, actor, after, OWN_BATCH));
      const last = events?.at(-1);
      if (events === undefined || last === undefined) return false;
      const sums = new Sums();
      for (const e of events) for (const t of ownTotals(e)) sums.add(t);
      addTotals(db, sums.all());
      setMark(db, ownKey(actor), last.seq);
      return events.length === OWN_BATCH;
    });
  while (more());
}

/**
 * Counts every actor's own events, and the guards, up to the log's last event,
 * a batch of the log at a time, each its own transaction; what an actor's own
 * asking counted already is passed over. As catchUpTimeline otherwise.
 */
export function catchUpEveryActor(db: Db, options: FillOptions = {}): number {
  const { head } = timelineReach(db);
  const start = marksOf(db, [EVERY_ACTOR]).get(EVERY_ACTOR) ?? -1;
  const one = (began: number) => {
    const from = marksOf(db, [EVERY_ACTOR]).get(EVERY_ACTOR) ?? -1;
    const { head } = timelineReach(db);
    if (from >= head) {
      setMark(db, READY, head);
      return undefined;
    }
    const own = new Map(
      db
        .prepare("SELECT key, seq FROM timeline_marks WHERE seq > ?")
        .all(from)
        .map((r) => [String(r.key), Number(r.seq)]),
    );
    const sums = new Sums();
    const through = goOver(db, from, head, options, began, (after, to) => {
      const pages = pagesOf(db, ownCond(db), after, to);
      for (let page = pages.next(); ; page = pages.next()) {
        if (page.done === true) return page.value;
        for (const e of page.value) {
          for (const t of guardTotals(e)) sums.add(t);
          if (e.seq > (own.get(ownKey(e.actor)) ?? -1)) for (const t of ownTotals(e)) sums.add(t);
        }
      }
    });
    if (through === undefined) return undefined;
    addTotals(db, sums.all());
    setMark(db, EVERY_ACTOR, through);
    // Gone over once to its end: with the scoped half there too, answers may be made from them.
    if (through >= head) setMark(db, READY, head);
    return through;
  };
  return start >= head && timelineGap(db).ready ? 0 : inBatches(db, options, one, start, head);
}

/**
 * Fills both halves of the tables, the scoped one first, for at most about
 * `within` milliseconds when that is given (goesOn); whether answers may now
 * be made from them. It may be stopped anywhere, and goes on from there.
 */
export function fillTimeline(db: Db, options: FillOptions & { within?: number } = {}): boolean {
  const { within, ...fill } = options;
  const more = within === undefined ? () => true : goesOn(fill.timer, within);
  const between = (done: number, of: number) => (fill.between?.(done, of) ?? true) && more();
  if (timelineGap(db).unsure) return false;
  catchUpTimeline(db, { ...fill, between });
  const { scoped, unsure } = timelineGap(db);
  if (scoped > 0 || unsure) return false;
  catchUpEveryActor(db, { ...fill, between });
  return timelineGap(db).ready;
}

/**
 * The totals after a rollup (log/rollup.ts) wrote `after` over the read
 * `before`, whose reason it moved to a file: a guard counted as one counts from
 * now on as the plain read its stub reads as, for its maker and the operator
 * alike, which is what a count of the events themselves then gives. A total
 * that comes to nothing goes, since its key names an actor or a purpose the log
 * may no longer tell of. `n` is the rollup's number, which the totals then follow.
 */
export function countStubbed(
  db: Db,
  stubbed: readonly { seq: number; before: OwnEvent; after: OwnEvent }[],
  n: number,
): void {
  // One they do not follow already is met by the fill, which begins again.
  if ((marksOf(db, [ROLLED]).get(ROLLED) ?? -1) === (n === 1 ? -1 : n - 1)) setMark(db, ROLLED, n);
  if (stubbed.length === 0) return;
  const every = marksOf(db, [EVERY_ACTOR]).get(EVERY_ACTOR) ?? -1;
  const reach = marksOf(db, [...new Set(stubbed.map((s) => ownKey(s.before.actor)))]);
  const sums = new Sums();
  const less = (ts: Total[]) => {
    for (const t of ts) sums.add({ ...t, n: -t.n });
  };
  for (const { seq, before, after } of stubbed) {
    if (seq <= every) less(guardTotals(before));
    if (seq > Math.max(every, reach.get(ownKey(before.actor)) ?? -1)) continue;
    less(ownTotals(before));
    for (const t of ownTotals(after)) sums.add(t);
  }
  addTotals(db, sums.all());
  db.prepare("DELETE FROM timeline_totals WHERE n = 0").run();
}

/** The scope each of the items `ids` was in before the event `first`: one seek of the item's events each. */
function scopesBefore(db: Db, ids: readonly string[], first: number): Map<string, string> {
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  const last = (events: string) =>
    `SELECT op, body FROM events WHERE item_id = ${events} AND seq < ? AND decision = 'allow' AND (op IN ('write', 'update', 'promote') OR (op = 'retire' AND ${db.dialect === "postgres" ? "strpos" : "instr"}(body, '"policy_id":"${ERASE_RULE}"') > 0)) ORDER BY seq DESC LIMIT 1`;
  const rows =
    db.dialect === "postgres"
      ? db
          .prepare(
            `SELECT t.value AS id, e.op, ${storedText(db, "e.body", "item", "scope")} AS scope FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value) CROSS JOIN LATERAL (${last('t.value COLLATE "C"')}) e`,
          )
          .all(JSON.stringify(ids), first)
      : db
          .prepare(
            `SELECT t.value AS id, (SELECT CASE WHEN x.op = 'retire' THEN NULL ELSE ${storedText(db, "x.body", "item", "scope")} END FROM (${last("t.value")}) x) AS scope FROM json_each(?) t`,
          )
          .all(first, JSON.stringify(ids));
  for (const r of rows)
    if (r.op !== "retire" && r.scope !== null && r.scope !== undefined)
      out.set(String(r.id), String(r.scope));
  return out;
}
