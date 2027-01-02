// A page of the events an actor may see, and their counts, without reading the
// log (card GV59d4, ADR 0080): what POST /events answers when it is asked for a
// page, what the console's figures count, and whose act each event of a page
// was. Which events, and what of each, is visible.ts's rule and nothing here
// adds to it: a page is a slice of visibleEvents' answer over the whole log and
// the counts are a count of it, which a test holds them to on both backends.
//
// Where the events come from (plane/timeline-table.ts): for each scope the
// actor reads, the events that name it, by the events' own index, and those
// that moved an item out of it, by its lane; the membership changes made to
// the actor, by lane; and the actor's own events that name no scope. Each
// source is read from the page's edge and stops at the page's length.
//
// Hidden things. An event of an item a withhold or a clearance keeps from the
// actor is not shown (visible.ts droppedFor). The condition is in the
// statement that finds the page and in the one that counts, so such an event
// adds no statement and no row to either: it is taken off the totals inside the
// database, and what comes back is what may be told. The exception is ADR
// 0076's: a facet withheld by the owner of sealed content is told only by
// opening it, so those items are returned first and their ids given back.
//
// Until the tables have once been filled whole, and while they do not reach the
// log's end, every answer is made the long way, from the whole log and from
// nothing else, and is the same answer (timelineGap's `ready`). Whoever keeps
// the log fills them behind its answers (startTimelineFill). A short gap (an
// event written by an older version) an asking fills itself, which is a write
// made by a read: it appends no event, several processes may do it at once, and
// where it cannot be made the answer is still made the long way.
//
// Two ids a database takes for one, a field its reader changes
// (db/stored-json.ts): what a page shows is judged on the events themselves
// (shownEvent, keeps), and an answer whose asker, filter or counted rows hold
// what a database does not keep as it is, is made the long way (askable, sure).
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { parseEvent, parseItem } from "../crypto/sealed.ts";
import type { Db, Param, Row } from "../db/db.ts";
import { fixedValue, storedJson, storedText } from "../db/stored-json.ts";
import { valueList } from "../db/values.ts";
import { allEvents, currentItems } from "../events.ts";
import { grantHolders, grantNames, readableScopes } from "../items.ts";
import { facetOfContent } from "../policy/withhold.ts";
import type { MemoryEvent, Policy } from "../schema.ts";
import { FACETS } from "../twin/facets.ts";
import { MOVED_OUT_ID, shownEvent, successorNamed, visibleEvents } from "../visible.ts";
import { type Sql, sealedMark } from "./hits.ts";
import { type Asker, asking, eventsView, type NotHidden, notHidden, plain } from "./reached.ts";
import { accessTime } from "./read.ts";
import {
  ALL_TIME,
  catchUpEveryActor,
  catchUpOwn,
  dayOf,
  EVERY_ACTOR,
  fillTimeline,
  GUARD,
  GUARD_NOTHING,
  GUARDS_KEY,
  goesOn,
  guardsAfter,
  guardTotals,
  marksOf,
  notLane,
  ofLane,
  oneView,
  outLane,
  ownAfter,
  ownCond,
  ownKey,
  ownReach,
  ownTotals,
  Sums,
  type Total,
  timelineGap,
} from "./timeline-table.ts";
import { withholdLookup } from "./withheld.ts";

export interface TimelineDeps {
  db: Db;
  policy: Policy;
  /** What bounds a fill an asking makes (PlaneDeps.timer); absent, a fixed number of events does. No answer depends on it. */
  timer?: (() => number) | undefined;
}

/** Which of the events an actor may see: each field as the event is shown, so a move out is found by the scope it left. */
export interface TimelineFilter {
  /** Its source or its target. */
  scope?: string;
  op?: string;
  actor?: string;
  item_id?: string;
  /** One of these. */
  decisions?: readonly string[];
}

export interface TimelineQuery {
  /** Only events after, or before, this seq. */
  after?: number;
  before?: number;
  /** The same by the id of an event the actor may see; any other id is refused alike. */
  after_id?: string;
  before_id?: string;
  filter?: TimelineFilter;
  /** Only these events; an id the actor may not see gives nothing. */
  event_ids?: readonly string[];
  seqs?: readonly number[];
  /** The log's order, or the newest first. */
  order?: "oldest" | "newest";
  /** The most events of a page; every one when absent. */
  limit?: number;
}

/** An event as the log holds it and as the actor is shown it. */
export interface TimelineEntry {
  stored: MemoryEvent;
  shown: MemoryEvent;
}

export interface TimelinePage {
  entries: TimelineEntry[];
  /** Whether the page ends before what was asked for does. */
  more: boolean;
}

/** How many of the events the actor may see are alike in all of these. */
export interface TimelineCount {
  scope_from: string | null;
  scope_to: string | null;
  op: string;
  decision: string;
  policy_id: string;
  actor: string;
  /** Set for a guard's read: whether it was given an item. */
  guard?: "given" | "nothing";
  n: number;
}

export interface TimelineCounts {
  total: number;
  /** One row for each kind of event, in no telling order: by scope, operation, decision, rule and actor. */
  rows: TimelineCount[];
  /** The same events by the day they were recorded on (`2026-12-29`, UTC). */
  days: { day: string; op: string; decision: string; n: number }[];
  /** And by the hour (`2026-12-29T09`), where all of them lie on two days or fewer. */
  hours?: { hour: string; op: string; decision: string; n: number }[];
}

const list = (values: readonly (string | number)[]) => JSON.stringify(values);

/** Events the tables may be behind for an asking, or an open, to fill them itself; a longer gap is filled behind the answers (startTimelineFill). */
export const GAP = 20_000;
/** And how long, in milliseconds, an asking may take over it. */
const ASKING_MS = 200;
/** And one batch of it, so another process's guard waits no longer for it. */
const ASKING_HOLD_MS = 15;
/** Own events not counted yet that an asking adds up itself; more are counted in the tables first. */
const TAIL = 200;

/** The value `v` of a list as an index on `column` compares it: the events' scopes were made in the database's own collation, every other key bytewise. */
function keyed(db: Db, v: string, table: string, column: string): string {
  if (db.dialect !== "postgres") return v;
  if (column === "seq") return `CAST(${v} AS bigint)`;
  return table === "events" && column.startsWith("scope_") ? v : `${v} COLLATE "C"`;
}

/** The events as `e`, found by the index named: SQLite is told it, since its statistics take a column most events leave empty for one of few values. */
const eventsBy = (db: Db, index: string): string =>
  db.dialect === "postgres" ? "events e" : `events e INDEXED BY events_${index}`;

/**
 * `FROM <the rows of a table whose column a list (the one parameter) names>
 * <join> WHERE`: a seek for each value, in both databases' plans whatever the
 * statistics say. On Postgres each is a lateral subquery kept apart (OFFSET 0),
 * as items.ts granted explains; on SQLite a cross join keeps the order. `also`
 * is a condition on the table's own columns.
 */
function listed(
  db: Db,
  of: { table: string; column: string; as: string; also?: string },
  join = "",
): string {
  const also = of.also === undefined ? "" : ` AND ${of.also}`;
  const value = keyed(db, "k.value", of.table, of.column);
  const rows =
    of.table === "events" && of.column.startsWith("scope_")
      ? eventsBy(db, of.column)
      : `${of.table} ${of.as}`;
  return db.dialect === "postgres"
    ? `jsonb_array_elements_text(CAST(? AS text)::jsonb) AS k(value) CROSS JOIN LATERAL (SELECT * FROM ${of.table} WHERE ${of.column} = ${value}${also} OFFSET 0) ${of.as} ${join} WHERE 1 = 1`
    : `json_each(?) k CROSS JOIN ${rows} ${join.replace(/^JOIN/, "CROSS JOIN")} WHERE ${of.as}.${of.column} = ${value}${also}`;
}

/** A join to the event of the seq `of`, as `e`: a seek of its key. */
const itsEvent = (db: Db, of: string): string =>
  db.dialect === "postgres"
    ? `CROSS JOIN LATERAL (SELECT * FROM events WHERE seq = ${of} OFFSET 0) e`
    : `JOIN events e ON e.seq = ${of}`;

// ------------------------------------------------------------ what is asked of

/** Everything a statement here is made for. */
interface Asked {
  db: Db;
  policy: Policy;
  actor: Actor;
  a: Asker;
  scopes: string[];
  /** What the statements ask of an item `i`; its tables stand before each of them (hits.ts heldOf). */
  which: NotHidden;
  /** The items an opened content told to be withheld (the exception above). */
  opened: string[];
}

function asked(deps: TimelineDeps, actor: Actor, at: string): Asked {
  const { db, policy } = deps;
  const a = asking({ db, policy, actor, at });
  const scopes = plain(readableScopes(policy, actor));
  const which = notHidden(a, personsNamed(db, scopes));
  return { db, policy, actor, a, scopes, which, opened: openedHeld(db, which, scopes) };
}

/**
 * The persons whose own items an event naming one of `scopes` can be of: those
 * scopes' own, those of the items such an event names that are elsewhere now,
 * and, for an item that is gone, those of the scopes such events name beside.
 */
function personsNamed(db: Db, scopes: readonly string[]): Sql {
  const pg = db.dialect === "postgres";
  const c = pg ? ' COLLATE "C"' : "";
  const isPerson = (v: string) =>
    pg ? `left(${v}, 7) = 'person:'` : `substr(${v}, 1, 7) = 'person:'`;
  const itsItem = pg
    ? "CROSS JOIN LATERAL (SELECT owner, scope FROM items WHERE id = a.item_id OFFSET 0) i"
    : "JOIN items i ON i.id = a.item_id";
  const all = list(scopes);
  return {
    sql: `SELECT DISTINCT person FROM (
        SELECT v.value${c} AS person FROM ${pg ? "jsonb_array_elements_text(CAST(? AS text)::jsonb) AS v(value)" : "json_each(?) v"} WHERE ${isPerson("v.value")}
        UNION ALL SELECT i.owner${c} FROM ${listed(db, { table: "timeline_apart", column: "scope", as: "a" }, itsItem)} AND i.scope = i.owner
        UNION ALL SELECT t.other${c} FROM ${listed(db, { table: "timeline_totals", column: "scope", as: "t", also: "day = ''" })} AND ${isPerson("t.other")}) named`,
    params: [all, all, all],
  };
}

/** `sql` with the tables its conditions on items look up before it. */
const withHeld = (q: Pick<Asked, "which">, sql: Sql): Sql => ({
  sql: `WITH ${q.which.held.with.sql} ${sql.sql}`,
  params: [...q.which.held.with.params, ...sql.params],
});

/** Whether a database keeps `v` as it is, and no other value as it. */
const kept = (v: string): boolean => v.isWellFormed() && !/[\0\ufffd]/.test(v);

/** Whether the tables can answer this asker and this query exactly (the module comment). */
function askable(deps: TimelineDeps, actor: Actor, query: TimelineQuery): boolean {
  const f = query.filter ?? {};
  const said = [f.scope, f.op, f.actor, f.item_id, query.after_id, query.before_id];
  return (
    kept(actor.id) &&
    fixedValue(actor.id) &&
    grantHolders(deps.policy, actor).every(kept) &&
    [...said, ...(f.decisions ?? []), ...(query.event_ids ?? [])].every(
      (v) => v === undefined || kept(v),
    )
  );
}

/** Whether counted rows are what the events say: none below nothing, and no rule or actor a database may have changed. */
const sure = (totals: readonly Total[]): boolean =>
  totals.every((t) => t.n > 0 && !/[\ufffd~]/.test(t.policy_id) && !t.actor.includes("\ufffd"));

/**
 * The sealed items whose events the actor could be shown and whose owner
 * withholds a facet they turn out to hold: found by opening them.
 */
function openedHeld(db: Db, which: NotHidden, scopes: readonly string[]): string[] {
  const theirs =
    db.dialect === "postgres"
      ? "facets_held h CROSS JOIN LATERAL (SELECT * FROM items WHERE scope = h.person AND owner = h.person OFFSET 0) i WHERE"
      : "facets_held h CROSS JOIN items i WHERE i.scope = h.person AND i.owner = h.person AND";
  const ask = withHeld(
    { which },
    lit(
      `SELECT i.id, i.body, h.mask FROM ${theirs} (i.scope IN ${valueList(db)} OR EXISTS (SELECT 1 FROM ${listed(db, { table: "timeline_apart", column: "scope", as: "a", also: "item_id = i.id" })})) AND ${sealedMark(db)}`,
      list(scopes),
      list(scopes),
    ),
  );
  return db
    .prepare(ask.sql)
    .all(...ask.params)
    .flatMap((r) => {
      const facet = facetOfContent(parseItem(db, r.body).content);
      const n = (FACETS as readonly (string | undefined)[]).indexOf(facet);
      return n >= 0 && String(r.mask)[n] === "1" ? [String(r.id)] : [];
    });
}

/**
 * The item an event `e` carries, as a row of the columns the hidden condition
 * reads: words whose form the schema fixes, which its stored form keeps
 * (db/stored-json.ts), and an owner, compared only with such words.
 */
function carried(db: Db): string {
  const pg = db.dialect === "postgres";
  const of = (field: string) =>
    pg ? `(v.j ->> '${field}') COLLATE "C" AS ${field}` : `(v.j ->> '$.${field}') AS ${field}`;
  const item = `(${storedJson(db, "e.body")} -> ${pg ? "'item'" : "'$.item'"})`;
  const fields = ["id", "scope", "owner", "class", "sensitivity", "category"];
  return `(SELECT ${fields.map(of).join(", ")}, ${pg ? "CAST(v.j AS text)" : "v.j"} AS body FROM (SELECT ${item} AS j) v) i`;
}

/** Whether the item the event `e` names, as it stands now, is hidden from the actor. */
function hiddenNow(q: Asked): Sql {
  const { db, which: hidden } = q;
  const now =
    db.dialect === "postgres"
      ? "(SELECT * FROM items WHERE id = e.item_id OFFSET 0) i WHERE"
      : "items i WHERE i.id = e.item_id AND";
  return lit(
    `EXISTS (SELECT 1 FROM ${now} (NOT (1 = 1${hidden.sql}) OR i.id IN ${valueList(db)}))`,
    ...hidden.params,
    list(q.opened),
  );
}

/**
 * Whether the event `e` is dropped for the actor (visible.ts droppedFor): it is
 * of an item hidden from it, as the item stands now or, for one that is gone,
 * as the event carries it, and is not an act of the actor's own naming the id.
 */
function dropped(q: Asked): Sql {
  const { db, actor, which: hidden } = q;
  const now = hiddenNow(q);
  const gone =
    db.dialect === "postgres"
      ? "NOT EXISTS (SELECT 1 FROM items WHERE id = e.item_id OFFSET 0)"
      : "NOT EXISTS (SELECT 1 FROM items WHERE id = e.item_id)";
  return lit(
    `(e.item_id IS NOT NULL AND (e.actor <> ? OR (e.op IN ('evict', 'retire') AND e.decision = 'allow')) AND (${now.sql} OR (${gone} AND EXISTS (SELECT 1 FROM ${carried(db)} WHERE i.id IS NOT NULL AND NOT (1 = 1${hidden.sql})))))`,
    actor.id,
    ...now.params,
    ...hidden.params,
  );
}

const and = (...parts: Sql[]): Sql => ({
  sql: parts.map((p) => p.sql).join(" AND "),
  params: parts.flatMap((p) => p.params),
});
const lit = (sql: string, ...params: Param[]): Sql => ({ sql, params });

/** Whether the event `e` names a scope of the list, by either end. */
const names = (db: Db, scopes: readonly string[]): Sql =>
  lit(
    `(e.scope_to IN ${valueList(db)} OR e.scope_from IN ${valueList(db)})`,
    list(scopes),
    list(scopes),
  );
const namesNone = (db: Db, scopes: readonly string[]): Sql =>
  lit(
    `(e.scope_to IS NULL OR e.scope_to NOT IN ${valueList(db)}) AND (e.scope_from IS NULL OR e.scope_from NOT IN ${valueList(db)})`,
    list(scopes),
    list(scopes),
  );

// -------------------------------------------------------------------- a page

/** The rows one statement returns: an event's seq, its body, the scope it moved an item out of, and whether its item is hidden now. */
interface Found {
  seq: number;
  body: unknown;
  out: string | null;
  hidden: boolean;
}

/** Where a page starts, exclusive, and which way it goes. */
interface Range {
  after: number;
  before: number | null;
  newest: boolean;
}

function found(q: Asked, query: TimelineQuery, range: Range, limit: number): Found[] {
  const { db, actor, scopes } = q;
  const f = query.filter ?? {};
  const dir = range.newest ? "DESC" : "ASC";
  const cond: Sql[] = [lit("e.seq > ?", range.after)];
  if (range.before !== null) cond.push(lit("e.seq < ?", range.before));
  if (f.op !== undefined) cond.push(lit("e.op = ?", f.op));
  if (f.actor !== undefined) cond.push(lit("e.actor = ?", f.actor));
  if (f.decisions !== undefined)
    cond.push(lit(`e.decision IN ${valueList(db)}`, list(f.decisions)));
  const drop = dropped(q);
  const shownOf = lit(`NOT ${drop.sql}`, ...drop.params);
  // A few events by name: sought by the first of these, and kept by the others.
  const sought = [
    { column: "id", values: query.event_ids },
    { column: "seq", values: query.seqs },
    { column: "item_id", values: f.item_id === undefined ? undefined : [f.item_id] },
  ].filter((s) => s.values !== undefined);
  const parts: Sql[] = [];
  const LANES = `timeline_lanes l ${itsEvent(db, "l.seq")}`;
  /** One source of events, from the page's edge: `each` gives a scope `s` a row, and it is run once for each. */
  const source = (from: string, which: Sql, out: string, each?: Sql) => {
    const seq = from === LANES ? "l.seq" : "e.seq";
    const inner = `SELECT ${seq} FROM ${from} WHERE ${which.sql} ORDER BY ${seq} ${dir} LIMIT ?`;
    if (each === undefined) {
      parts.push(
        lit(
          `SELECT * FROM (SELECT ${seq}, ${out} AS moved FROM ${from} WHERE ${which.sql} ORDER BY ${seq} ${dir} LIMIT ?) x`,
          ...which.params,
          limit,
        ),
      );
    } else if (db.dialect === "postgres") {
      parts.push(
        lit(
          `SELECT x.seq, ${out} AS moved FROM ${each.sql} s CROSS JOIN LATERAL (${inner}) x`,
          ...each.params,
          ...which.params,
          limit,
        ),
      );
    } else {
      parts.push(
        lit(
          `SELECT x.seq, ${out} AS moved FROM ${each.sql} s CROSS JOIN events x ON x.seq IN (${inner})`,
          ...each.params,
          ...which.params,
          limit,
        ),
      );
    }
  };
  const none = "CAST(NULL AS text)";
  const scope = db.dialect === "postgres" ? 's.value COLLATE "C"' : "s.value";
  const named = keyed(db, "s.value", "events", "scope_to");
  const inLane = (lane: string) => lit(`l.lane = '${lane}' || ${scope}`);
  const mine = f.scope === undefined;
  const [by, ...others] = sought;
  if (by !== undefined) {
    // Each judged as it stands.
    const outs = scopes.map(outLane);
    const lane = listed(db, {
      table: "timeline_lanes",
      column: "lane",
      as: "l",
      also: "seq = e.seq",
    });
    const left = lit(`(SELECT substr(l.lane, 5) FROM ${lane})`, list(outs));
    const moved = lit(
      `EXISTS (SELECT 1 FROM ${lane})`,
      list(f.scope === undefined ? outs : outs.filter((l) => l === outLane(f.scope as string))),
    );
    const ofMe = lit(
      "EXISTS (SELECT 1 FROM timeline_lanes l WHERE l.seq = e.seq AND l.lane = ?)",
      ofLane(actor.id),
    );
    const either = names(db, scopes);
    const shownNamed =
      f.scope === undefined
        ? either
        : and(either, lit("(e.scope_to = ? OR e.scope_from = ?)", f.scope, f.scope));
    const shownMoved = and(namesNone(db, scopes), moved);
    const ownOne = lit(`(e.actor = ? AND ${ownCond(db)})`, actor.id);
    const may = lit(
      `((${shownNamed.sql}) OR (${shownMoved.sql})${mine ? ` OR ${ownOne.sql} OR ${ofMe.sql}` : ""})`,
      ...shownNamed.params,
      ...shownMoved.params,
      ...(mine ? [...ownOne.params, ...ofMe.params] : []),
    );
    const which = and(
      ...others.map((s) =>
        s.column === "seq" && db.dialect === "postgres"
          ? lit(`CAST(e.seq AS text) IN ${valueList(db)}`, list(s.values ?? []))
          : lit(`e.${s.column} IN ${valueList(db)}`, list(s.values ?? [])),
      ),
      ...(f.item_id === undefined ? [] : [namedToAsker(q)]),
      ...cond,
      may,
      shownOf,
    );
    parts.push(
      lit(
        `SELECT * FROM (SELECT e.seq, ${left.sql} AS moved FROM ${listed(db, { table: "events", column: by.column, as: "e" })} AND ${which.sql} ORDER BY e.seq ${dir} LIMIT ?) x`,
        ...left.params,
        list([...new Set<string | number>(by.values ?? [])]),
        ...which.params,
        limit,
      ),
    );
  } else {
    // A scope the actor reads is read by its own index alone; another one named
    // in the filter is looked for among the events of those it reads.
    const reads = f.scope === undefined || !scopes.includes(f.scope) ? scopes : [f.scope];
    const also =
      f.scope === undefined || scopes.includes(f.scope)
        ? []
        : [lit("(e.scope_to = ? OR e.scope_from = ?)", f.scope, f.scope)];
    const every = eachOf(db, reads);
    if (f.decisions !== undefined && !f.decisions.includes("allow")) {
      source(LANES, and(inLane(notLane("")), ...cond, ...also, shownOf), none, every);
    } else {
      // Only a scope whose totals hold such an event is looked through for one.
      const other = also.length === 0 ? undefined : f.scope;
      const holds = (end: "scope_to" | "scope_from") => eachOf(db, reads, end, f, other);
      source(
        eventsBy(db, "scope_to"),
        and(lit(`e.scope_to = ${named}`), ...cond, ...also, shownOf),
        none,
        holds("scope_to"),
      );
      source(
        eventsBy(db, "scope_from"),
        and(lit(`e.scope_from = ${named}`), ...cond, ...also, shownOf),
        none,
        holds("scope_from"),
      );
      if (also.length === 0)
        source(
          LANES,
          and(inLane(outLane("")), ...cond, namesNone(db, scopes), shownOf),
          "s.value",
          every,
        );
    }
    if (mine) {
      source(LANES, and(lit("l.lane = ?", ofLane(actor.id)), ...cond, shownOf), none);
      if (f.actor === undefined || f.actor === actor.id)
        source(
          eventsBy(db, "actor"),
          and(
            lit("e.actor = ? AND e.seq > ?", actor.id, ownFrom(db, actor.id, f)),
            lit(ownCond(db)),
            ...cond,
            shownOf,
          ),
          none,
        );
    }
  }
  const hidden = hiddenNow(q);
  const page = withHeld(
    q,
    lit(
      `SELECT e.seq, e.body, p.moved, CASE WHEN ${hidden.sql} THEN 1 ELSE 0 END AS hidden FROM (SELECT u.seq, max(u.moved) AS moved FROM (${parts.map((p) => p.sql).join(" UNION ALL ")}) u GROUP BY u.seq ORDER BY u.seq ${dir} LIMIT ?) p ${itsEvent(db, "p.seq")} ORDER BY e.seq ${dir}`,
      ...hidden.params,
      ...parts.flatMap((p) => p.params),
      limit,
    ),
  );
  return db
    .prepare(page.sql)
    .all(...page.params)
    .map((r: Row) => ({
      seq: Number(r.seq),
      body: r.body,
      hidden: Number(r.hidden) === 1,
      out: r.moved === null || r.moved === undefined ? null : String(r.moved),
    }));
}

/**
 * The scopes of `reads`, a row each; with a filter, those alone whose totals
 * hold an event it could keep that names the scope by `end` (and `other` by the
 * other end), so a scope of many events is not read through for one of a kind
 * it has none of. (SQLite would fold the condition into what reads the scopes'
 * events, and ask it last: a limit, of none, keeps it apart.)
 */
function eachOf(
  db: Db,
  reads: readonly string[],
  end?: "scope_to" | "scope_from",
  f: TimelineFilter = {},
  other?: string,
): Sql {
  const pg = db.dialect === "postgres";
  const rows = pg
    ? "jsonb_array_elements_text(CAST(? AS text)::jsonb) AS j(value)"
    : "json_each(?) j";
  const cond: Sql[] = [];
  if (f.op !== undefined) cond.push(lit("t.op = ?", f.op));
  if (f.actor !== undefined) cond.push(lit("t.actor = ?", f.actor));
  if (f.decisions !== undefined)
    cond.push(lit(`t.decision IN ${valueList(db)}`, list(f.decisions)));
  if (other !== undefined) cond.push(lit("t.other = ?", other));
  if (end === undefined || cond.length === 0)
    return lit(`(SELECT j.value FROM ${rows})`, list(reads));
  const which = and(...cond);
  return lit(
    `(SELECT j.value FROM ${rows} WHERE EXISTS (SELECT 1 FROM timeline_totals t WHERE t.scope = j.value${pg ? ' COLLATE "C"' : ""} AND t.day = '' AND t.side = '${end === "scope_to" ? "to" : "from"}' AND t.n > 0 AND ${which.sql}${pg ? " OFFSET 0" : ""})${pg ? "" : " LIMIT -1"})`,
    list(reads),
    ...which.params,
  );
}

/** The seq an actor's own events are looked through from: past those counted, when the counts hold none the filter keeps. */
function ownFrom(db: Db, actor: string, f: TimelineFilter): number {
  if (f.op === undefined && f.decisions === undefined) return -1;
  const some = keptTotals(db, ownKey(actor)).some(
    (t) =>
      t.day === ALL_TIME &&
      (f.op === undefined || t.op === f.op) &&
      (f.decisions === undefined || f.decisions.includes(t.decision)),
  );
  return some ? -1 : ownReach(db, actor);
}

/**
 * That the event `e` could be shown with its item's id: a promotion into a
 * scope the actor does not read is shown without it (visible.ts
 * withheldSuccessor) unless a grant names the actor on the item, which the
 * shown event then settles. So asking for the events of such an id returns what
 * asking for an unknown one does.
 */
function namedToAsker(q: Asked): Sql {
  const { db, actor, scopes, policy } = q;
  return lit(
    `(e.op <> 'promote' OR e.decision <> 'allow' OR e.scope_from = e.scope_to OR e.actor = ? OR e.scope_to IN ${valueList(db)} OR ${grantNames(db, "e.item_id")})`,
    actor.id,
    list(scopes),
    list(grantHolders(policy, actor)),
  );
}

/** Whether `e`, as shown, is one the filter keeps. */
function keeps(f: TimelineFilter, e: MemoryEvent): boolean {
  return (
    (f.scope === undefined || e.scope_from === f.scope || e.scope_to === f.scope) &&
    (f.op === undefined || e.op === f.op) &&
    (f.actor === undefined || e.actor === f.actor) &&
    (f.item_id === undefined || e.item_id === f.item_id) &&
    (f.decisions === undefined || f.decisions.includes(e.decision))
  );
}

/** The most events read at once for a page with no limit. */
const WHOLE_PAGE = 5000;

/** Each of `rows` as the actor is shown it; what visible.ts would not show is left out, so a statement above that found too much shows nothing. */
function entriesOf(q: Asked, rows: readonly Found[]): TimelineEntry[] {
  const { db, actor } = q;
  const events = rows.map((r): MemoryEvent => {
    const e = { ...parseEvent(db, r.body), seq: r.seq };
    if (!r.hidden || !e.item) return e;
    // The actor's own act on an item hidden from it since: shown, without the item.
    const { item: _hidden, ...rest } = e;
    return rest;
  });
  // An event's own item is judged as it stands, wherever that is; the ids its
  // lineage and its reason name only as far as the actor reaches them.
  const own = [...new Set(events.flatMap((e) => (e.item_id === null ? [] : [e.item_id])))];
  const view = eventsView(
    q.a,
    own,
    events.flatMap((e) => [...(e.item?.lineage ?? []), ...successorNamed(e)]),
  );
  return events.flatMap((stored, n) => {
    const shown = shownEvent(actor, stored, (rows[n] as Found).out ?? undefined, view);
    return shown === null ? [] : [{ stored, shown }];
  });
}

// ------------------------------------------------------------ the counts

/** The totals of the events that name a scope, as the actor may be told them, or by day. */
function scopedTotals(q: Asked, by: "kind" | "day"): Total[] {
  const { db, scopes } = q;
  const pg = db.dialect === "postgres";
  const policyId = storedText(db, "e.body", "policy_id");
  const day = timeOf(db, 10);
  const keys =
    by === "kind"
      ? ["scope_to", "scope_from", "op", "decision", "policy_id", "actor"]
      : ["day", "op", "decision"];
  /** An event `e` as its totals' key has it; one shown as a move out, as that shows it. */
  const cells = (moved: boolean, n: number) => {
    const of: Record<string, string> = {
      scope_to: moved ? "''" : "coalesce(e.scope_to, '')",
      scope_from: moved ? "substr(l.lane, 5)" : "coalesce(e.scope_from, '')",
      op: "e.op",
      decision: "e.decision",
      policy_id: moved ? "CAST(? AS text)" : policyId,
      actor: "e.actor",
      day,
    };
    return lit(
      `${keys.map((k) => `${pg ? `(${of[k]}) COLLATE "C"` : of[k]} AS ${k}`).join(", ")}, ${n} AS n`,
      ...(moved && by === "kind" ? [MOVED_OUT_ID] : []),
    );
  };
  const drop = dropped(q);
  const hidden = q.which;
  const outs = scopes.map(outLane);
  /** The rows of the moves out of those scopes, with their events. */
  const moves = listed(
    db,
    { table: "timeline_lanes", column: "lane", as: "l" },
    itsEvent(db, "l.seq"),
  );
  const theirItem = pg
    ? "LEFT JOIN LATERAL (SELECT * FROM items WHERE id = a.item_id OFFSET 0) i ON true"
    : "LEFT JOIN items i ON i.id = a.item_id";
  // The items whose events may be dropped: those hidden where the actor reads,
  // and those an event names a readable scope for that are somewhere else or gone.
  const ids = lit(
    `SELECT i.id AS id FROM ${listed(db, { table: "items", column: "scope", as: "i" })} AND (NOT (1 = 1${hidden.sql}) OR i.id IN ${valueList(db)})
     UNION
     SELECT a.item_id AS id FROM ${listed(db, { table: "timeline_apart", column: "scope", as: "a" }, theirItem)} AND ((i.id IS NULL AND a.carried = 1) OR NOT (1 = 1${hidden.sql}) OR i.id IN ${valueList(db)})`,
    list(scopes),
    ...hidden.params,
    list(q.opened),
    list(scopes),
    ...hidden.params,
    list(q.opened),
  );
  const none = namesNone(db, scopes);
  const out = cells(true, 1);
  const less = cells(false, -1);
  const lessOut = cells(true, -1);
  const named = names(db, scopes);
  // A row says which end of the event its scope is.
  const ends: Record<string, string> = {
    scope_to: "CASE WHEN t.side = 'to' THEN t.scope ELSE t.other END",
    scope_from: "CASE WHEN t.side = 'to' THEN t.other ELSE t.scope END",
  };
  const held = keys
    .map((k) => (ends[k] === undefined ? `t.${k}` : `${ends[k]} AS ${k}`))
    .join(", ");
  const span = by === "kind" ? "day = ''" : "day <> ''";
  const itsEvents = pg
    ? "CROSS JOIN LATERAL (SELECT * FROM events WHERE item_id = d.id OFFSET 0) e WHERE"
    : `CROSS JOIN ${eventsBy(db, "item")} WHERE e.item_id = d.id AND`;
  const parts: Sql[] = [
    lit(
      `SELECT ${held}, t.n FROM ${listed(db, { table: "timeline_totals", column: "scope", as: "t", also: span })} AND NOT (t.side = 'from' AND t.other IN ${valueList(db)})`,
      list(scopes),
      list(scopes),
    ),
    lit(
      `SELECT ${out.sql} FROM ${moves} AND ${none.sql}`,
      ...out.params,
      list(outs),
      ...none.params,
    ),
    lit(
      `SELECT ${less.sql} FROM (${ids.sql}) d ${itsEvents} ${named.sql} AND ${drop.sql}`,
      ...less.params,
      ...ids.params,
      ...named.params,
      ...drop.params,
    ),
    lit(
      `SELECT ${lessOut.sql} FROM ${moves} AND ${none.sql} AND ${drop.sql}`,
      ...lessOut.params,
      list(outs),
      ...none.params,
      ...drop.params,
    ),
  ];
  const sums = withHeld(
    q,
    lit(
      `SELECT ${keys.join(", ")}, CAST(sum(n) AS ${pg ? "bigint" : "integer"}) AS n FROM (${parts.map((p) => p.sql).join(" UNION ALL ")}) u GROUP BY ${keys.join(", ")} HAVING sum(n) <> 0`,
      ...parts.flatMap((p) => p.params),
    ),
  );
  return db
    .prepare(sums.sql)
    .all(...sums.params)
    .map(totalOf);
}

const totalOf = (r: Row): Total => {
  const text = (v: unknown) => (v === undefined || v === null ? "" : String(v));
  return {
    scope_to: text(r.scope_to),
    scope_from: text(r.scope_from),
    day: text(r.day),
    op: text(r.op),
    decision: text(r.decision),
    policy_id: text(r.policy_id),
    actor: text(r.actor),
    kind: text(r.kind),
    n: Number(r.n),
  };
};

/** The totals held under a key that is no scope. */
const keptTotals = (db: Db, key: string): Total[] =>
  db
    .prepare("SELECT * FROM timeline_totals WHERE scope = ? AND n <> 0")
    .all(key)
    .map((r) => ({ ...totalOf(r), scope_to: key }));

/** An actor's own events that name no scope, by kind and by hour: those counted, and the rest added up here; undefined when one of those cannot be. */
function ownCounted(db: Db, actor: string): Total[] | undefined {
  const sums = new Sums();
  for (const t of keptTotals(db, ownKey(actor))) sums.add(t);
  for (let after = ownReach(db, actor); ; ) {
    const events = ownAfter(db, actor, after, WHOLE_PAGE);
    if (events === undefined) return undefined;
    for (const e of events) for (const t of ownTotals(e)) sums.add(t);
    const last = events.at(-1);
    if (last === undefined || events.length < WHOLE_PAGE) break;
    after = last.seq;
  }
  return sums.all();
}

/** The recorded membership changes made to the actor, which name no scope. */
const changesOf = (db: Db, actor: string): MemoryEvent[] =>
  db
    .prepare(
      `SELECT e.seq, e.body FROM timeline_lanes l ${itsEvent(db, "l.seq")} WHERE l.lane = ? ORDER BY l.seq`,
    )
    .all(ofLane(actor))
    .map((r) => ({ ...(JSON.parse(String(r.body)) as MemoryEvent), seq: Number(r.seq) }));

/** A total of no scope, rule or actor. */
const NOWHERE = { scope_to: "", scope_from: "", day: ALL_TIME, policy_id: "", actor: "", kind: "" };

/** The first `n` characters of the time of the event `e`, which is a UTC time. */
const timeOf = (db: Db, n: number): string => `substr(${storedText(db, "e.body", "ts")}, 1, ${n})`;

/** Whether all that was counted lies on two days or fewer, so its hours are told too. */
const short = (counts: TimelineCounts): boolean => new Set(counts.days.map((d) => d.day)).size <= 2;

type Hours = NonNullable<TimelineCounts["hours"]>;
const inOrder = (hours: Hours): Hours =>
  hours.sort((x, y) => {
    const [a, b] = [x, y].map((h) => JSON.stringify([h.hour, h.op, h.decision])) as [
      string,
      string,
    ];
    return a < b ? -1 : a > b ? 1 : 0;
  });

/**
 * The hours of a timeline of two days or fewer, from its events themselves,
 * which are then few enough: the totals keep the day alone, so a log's length
 * does not multiply their rows.
 */
function hoursOf(q: Asked, changes: Hours): Hours {
  const { db, actor, scopes } = q;
  const drop = dropped(q);
  const kept = lit(`NOT ${drop.sql}`, ...drop.params);
  const none = namesNone(db, scopes);
  const parts: [string, Sql][] = [
    [listed(db, { table: "events", column: "scope_to", as: "e" }), and(lit("1 = 1"), kept)],
    [
      listed(db, { table: "events", column: "scope_from", as: "e" }),
      and(lit(`(e.scope_to IS NULL OR e.scope_to NOT IN ${valueList(db)})`, list(scopes)), kept),
    ],
    [
      listed(db, { table: "timeline_lanes", column: "lane", as: "l" }, itsEvent(db, "l.seq")),
      and(none, kept),
    ],
  ];
  const own = lit(`FROM ${eventsBy(db, "actor")} WHERE e.actor = ? AND ${ownCond(db)}`, actor.id);
  const cells = `${timeOf(db, 13)} AS hour, e.op, e.decision`;
  const sources = [
    ...parts.map(([from, which], n) =>
      lit(
        `FROM ${from} AND ${which.sql}`,
        list(n === 2 ? scopes.map(outLane) : scopes),
        ...which.params,
      ),
    ),
    own,
  ];
  const ask = withHeld(
    q,
    lit(
      `SELECT hour, op, decision, count(*) AS n FROM (${sources.map((s) => `SELECT ${cells} ${s.sql}`).join(" UNION ALL ")}) u GROUP BY hour, op, decision`,
      ...sources.flatMap((s) => s.params),
    ),
  );
  const rows = db.prepare(ask.sql).all(...ask.params);
  const sums = new Map<string, Hours[number]>();
  for (const h of [
    ...rows.map((r) => ({
      hour: String(r.hour),
      op: String(r.op),
      decision: String(r.decision),
      n: Number(r.n),
    })),
    ...changes,
  ]) {
    const key = JSON.stringify([h.hour, h.op, h.decision]);
    const held = sums.get(key);
    if (held === undefined) sums.set(key, { ...h });
    else held.n += h.n;
  }
  return inOrder([...sums.values()]);
}

const orNull = (s: string) => (s === "" ? null : s);

function countsOf(kinds: readonly Total[], daily: readonly Total[]): TimelineCounts {
  const order = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
  const rows = kinds.map(
    (t): TimelineCount => ({
      scope_from: orNull(t.scope_from),
      scope_to: orNull(t.scope_to),
      op: t.op,
      decision: t.decision,
      policy_id: t.policy_id,
      actor: t.actor,
      ...(t.kind === GUARD ? { guard: "given" as const } : {}),
      ...(t.kind === GUARD_NOTHING ? { guard: "nothing" as const } : {}),
      n: t.n,
    }),
  );
  const byDay = new Sums();
  for (const t of daily)
    byDay.add({ ...NOWHERE, day: t.day, op: t.op, decision: t.decision, n: t.n });
  const key = (r: TimelineCount) =>
    JSON.stringify([
      ...[r.scope_from, r.scope_to, r.op, r.decision, r.policy_id, r.actor, r.guard ?? null],
    ]);
  return {
    total: rows.reduce((n, r) => n + r.n, 0),
    rows: rows.sort((x, y) => order(key(x), key(y))),
    days: byDay
      .all()
      .map(({ day, op, decision, n }) => ({ day, op, decision, n }))
      .sort((x, y) => order(x.day, y.day) || order(x.op, y.op) || order(x.decision, y.decision)),
  };
}

/** The counts of events already shown: what the tables' are held to, and the long way's. */
export function countShown(events: readonly MemoryEvent[]): TimelineCounts {
  const kinds = new Sums();
  const daily = new Sums();
  const hourly = new Map<string, NonNullable<TimelineCounts["hours"]>[number]>();
  for (const e of events) {
    const scoped = e.scope_from !== null || e.scope_to !== null;
    const [kind] = ownTotals(e) as [Total, Total];
    kinds.add({
      ...kind,
      scope_to: e.scope_to ?? "",
      scope_from: e.scope_from ?? "",
      kind: scoped ? "" : kind.kind,
    });
    daily.add({ ...NOWHERE, day: dayOf(e.ts), op: e.op, decision: e.decision, n: 1 });
    const hour = { hour: e.ts.slice(0, 13), op: e.op, decision: e.decision, n: 1 };
    const held = hourly.get(JSON.stringify(Object.values(hour)));
    if (held === undefined) hourly.set(JSON.stringify(Object.values(hour)), hour);
    else held.n++;
  }
  const counts = countsOf(kinds.all(), daily.all());
  return short(counts) ? { ...counts, hours: inOrder([...hourly.values()]) } : counts;
}

// -------------------------------------------------------------- the answers

/** Runs a write a read makes for the next one: where it cannot be made the read goes on without it. */
function attempt(write: () => void): void {
  try {
    write();
  } catch {
    // A log opened read only, a server that may not write, a lock held too
    // long: nothing was half done (each batch is one transaction), and the
    // answer is made the long way. What is wrong with the log itself, the
    // answer's own reads say.
  }
}

/** The whole timeline of the actor, from the whole log. */
function wholeTimeline(deps: TimelineDeps, actor: Actor, at: string): TimelineEntry[] {
  const { db, policy } = deps;
  const events = allEvents(db);
  const items = new Map(currentItems(db).map((i) => [i.id, i]));
  const withheld = withholdLookup(db, at, policy);
  const stored = new Map(events.map((e) => [e.seq, e]));
  return visibleEvents(actor, events, {
    policy,
    at,
    current: (id) => items.get(id),
    ...(withheld === undefined ? {} : { withheld }),
  }).map((shown) => ({ stored: stored.get(shown.seq) as MemoryEvent, shown }));
}

const refused = (field: string, id: string) =>
  new InvalidCallError(
    `${field} ${JSON.stringify(id)} is not an event you may see; page with the id of the last event a page answered`,
  );

function checkQuery(query: TimelineQuery): void {
  const whole = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0;
  for (const field of ["after", "before"] as const)
    if (query[field] !== undefined && !whole(query[field]))
      throw new InvalidCallError(
        `timeline: invalid ${field} ${JSON.stringify(query[field])}; expected an event seq`,
      );
  if (query.limit !== undefined && (!whole(query.limit) || query.limit < 1))
    throw new InvalidCallError(
      `timeline: invalid limit ${JSON.stringify(query.limit)}; expected a whole number of at least 1`,
    );
}

export interface TimelineAnswer extends TimelinePage {
  counts?: TimelineCounts;
  /** Set while the tables of an older log are being filled: this answer was made from the events, as right and slower. */
  preparing?: true;
}

/**
 * A page of the events `actor` may see at `now`, with their counts when
 * `counts` asks for them: those of every event it may see, whatever the page
 * and its filter.
 */
export function timeline(
  deps: TimelineDeps,
  actor: Actor,
  now: string,
  query: TimelineQuery & { counts?: boolean } = {},
): TimelineAnswer {
  checkCall(actor, now, "timeline");
  checkQuery(query);
  const { db, timer } = deps;
  if (!askable(deps, actor, query))
    return oneView(db, () => theLongWay(deps, actor, accessTime(db, now), query));
  const gap = timelineGap(db);
  if (!gap.ready && !gap.unsure && Math.max(gap.scoped, gap.own) <= GAP)
    attempt(() => fillTimeline(db, { within: ASKING_MS, hold: ASKING_HOLD_MS, timer }));
  else if (
    gap.ready &&
    query.counts === true &&
    ownAfter(db, actor.id, ownReach(db, actor.id), TAIL)?.length === TAIL
  )
    attempt(() => catchUpOwn(db, actor.id));
  return oneView(db, () => {
    // Never before the log's head (card RV5, RV-CORE-3), as a read is judged.
    const at = accessTime(db, now);
    const state = timelineGap(db);
    if (!state.ready)
      return {
        ...theLongWay(deps, actor, at, query),
        ...(state.unsure ? {} : { preparing: true as const }),
      };
    const q = asked(deps, actor, at);
    const page = pageOf(q, query);
    if (query.counts !== true) return page;
    const own = ownCounted(db, actor.id);
    if (own === undefined) return theLongWay(deps, actor, at, query);
    const changes = countShown(changesOf(db, actor.id));
    const kinds = [...scopedTotals(q, "kind"), ...own.filter((t) => t.day === ALL_TIME)];
    const daily = [...scopedTotals(q, "day"), ...own.filter((t) => t.day !== ALL_TIME)];
    if (!sure(kinds) || !sure(daily)) return theLongWay(deps, actor, at, query);
    const counts = merged(kinds, daily, changes);
    return {
      ...page,
      counts: short(counts) ? { ...counts, hours: hoursOf(q, changes.hours ?? []) } : counts,
    };
  });
}

/** The counts of the totals and of the few events counted one by one. */
function merged(
  kinds: readonly Total[],
  daily: readonly Total[],
  also: TimelineCounts,
): TimelineCounts {
  const k = new Sums();
  // An actor's own events are held under its key, which is no scope.
  for (const t of kinds) k.add(t.scope_to.startsWith(ownKey("")) ? { ...t, scope_to: "" } : t);
  for (const r of also.rows)
    k.add({
      ...NOWHERE,
      scope_to: r.scope_to ?? "",
      scope_from: r.scope_from ?? "",
      op: r.op,
      decision: r.decision,
      policy_id: r.policy_id,
      actor: r.actor,
      n: r.n,
    });
  return countsOf(k.all(), [...daily, ...also.days.map((d) => ({ ...NOWHERE, ...d }))]);
}

function pageOf(q: Asked, query: TimelineQuery): TimelinePage {
  const newest = query.order === "newest";
  const range: Range = { after: query.after ?? -1, before: query.before ?? null, newest };
  for (const field of ["after_id", "before_id"] as const) {
    const id = query[field];
    if (id === undefined) continue;
    const every: Range = { after: -1, before: null, newest: false };
    const [one] = entriesOf(q, found(q, { event_ids: [id] }, every, 1));
    if (one === undefined) throw refused(field, id);
    if (field === "after_id") range.after = Math.max(range.after, one.shown.seq);
    else range.before = Math.min(range.before ?? one.shown.seq, one.shown.seq);
  }
  const wanted = query.limit ?? Number.POSITIVE_INFINITY;
  const entries: TimelineEntry[] = [];
  // Once, but for a page with no limit, or one whose filter an event met until it was shown.
  while (entries.length <= wanted) {
    const ask = Math.min(WHOLE_PAGE, wanted + 1 - entries.length);
    const rows = found(q, query, range, ask);
    entries.push(...entriesOf(q, rows).filter((e) => keeps(query.filter ?? {}, e.shown)));
    const last = rows.at(-1);
    if (last === undefined || rows.length < ask) break;
    if (newest) range.before = last.seq;
    else range.after = last.seq;
  }
  return { entries: entries.slice(0, wanted), more: entries.length > wanted };
}

function theLongWay(
  deps: TimelineDeps,
  actor: Actor,
  at: string,
  query: TimelineQuery & { counts?: boolean },
): TimelineAnswer {
  const all = wholeTimeline(deps, actor, at);
  let after = query.after ?? -1;
  let before = query.before ?? Number.POSITIVE_INFINITY;
  for (const field of ["after_id", "before_id"] as const) {
    const id = query[field];
    if (id === undefined) continue;
    const seq = all.find((e) => e.shown.id === id)?.shown.seq;
    if (seq === undefined) throw refused(field, id);
    if (field === "after_id") after = Math.max(after, seq);
    else before = Math.min(before, seq);
  }
  const ids = query.event_ids === undefined ? undefined : new Set(query.event_ids);
  const seqs = query.seqs === undefined ? undefined : new Set(query.seqs);
  const kept = all.filter(
    ({ shown: e }) =>
      e.seq > after &&
      e.seq < before &&
      (ids === undefined || ids.has(e.id)) &&
      (seqs === undefined || seqs.has(e.seq)) &&
      keeps(query.filter ?? {}, e),
  );
  if (query.order === "newest") kept.reverse();
  const wanted = query.limit ?? Number.POSITIVE_INFINITY;
  return {
    entries: kept.slice(0, wanted),
    more: kept.length > wanted,
    ...(query.counts === true ? { counts: countShown(all.map((e) => e.shown)) } : {}),
  };
}

/**
 * The guards of the log by purpose, and how many were given nothing: what the
 * operator's withheld-recall counts read (plane/withheld-counts.ts). From the
 * events alone until the tables may answer, as every answer here.
 */
export function guardTallies(
  db: Db,
  timer?: () => number,
): Map<string | null, { guards: number; empty: number }> {
  const reach = () => marksOf(db, [EVERY_ACTOR]).get(EVERY_ACTOR) ?? -1;
  if (timelineGap(db).ready && guardsAfter(db, reach(), TAIL).length === TAIL)
    attempt(() =>
      catchUpEveryActor(db, { between: goesOn(timer, ASKING_MS), hold: ASKING_HOLD_MS, timer }),
    );
  return oneView(db, () => {
    const sums = new Sums();
    const { ready } = timelineGap(db);
    if (ready) for (const t of keptTotals(db, GUARDS_KEY)) sums.add(t);
    for (let after = ready ? reach() : -1; ; ) {
      const events = guardsAfter(db, after, WHOLE_PAGE);
      for (const e of events) for (const t of guardTotals(e)) sums.add(t);
      const last = events.at(-1);
      if (last === undefined || events.length < WHOLE_PAGE) break;
      after = last.seq;
    }
    const out = new Map<string | null, { guards: number; empty: number }>();
    for (const t of sums.all()) {
      const [purpose, empty] = JSON.parse(t.kind) as [string | null, boolean];
      const g = out.get(purpose) ?? { guards: 0, empty: 0 };
      g.guards += t.n;
      if (empty) g.empty += t.n;
      out.set(purpose, g);
    }
    return out;
  });
}
