// What the approval queue reads of the log (card GV59d2, ADR 0078). The queue
// stays a pure projection of events (approvals.ts approvalQueue); this file
// decides which events it is given, so that no caller reads the log whole.
//
// Two facts make that possible. A request belongs to one item: it opens by an
// event of the item, and closes by one, or by the promotion of an item whose
// lineage starts at it (requestEvents). So the queue of an item is the queue
// of those events, and a list is the queues of its items, ordered by the seq
// that opened each request. And an
// opening is told by its columns and one substring of its body
// (`opensRequest`), so the items with a request in a set of scopes are found
// without parsing an event.
//
// Where a reader asks (`reader`), one rule holds: a request the reader may
// not be told of never leaves the database, whether it lies in another scope,
// on an item above its clearance or withheld from it, or is another person's
// question or held answer. The statements are the same text, and the same
// number of them, whatever is hidden. What sealed content alone can tell (a
// facet withheld by its owner, under erasure.mode shred) is dropped once
// opened, as ADR 0076 states for a guard.
import type { Actor } from "../actor.ts";
import { parseEvent } from "../crypto/sealed.ts";
import type { Db, Param } from "../db/db.ts";
import { storedField, storedJson } from "../db/stored-json.ts";
import { valueList } from "../db/values.ts";
import type { ClearSql } from "../policy/clearance.ts";
import { APPROVAL_EXPIRED_ID, APPROVAL_REFUSED_ID } from "../policy/promotion.ts";
import type { MemoryEvent, Policy } from "../schema.ts";
import {
  HELD_EDIT_WORDS,
  TWIN_ANSWER_ASK_MARK,
  TWIN_ANSWER_REF,
  TWIN_ANSWER_WORDS,
} from "./answer-record.ts";
import { approvalsReady, byTables } from "./approval-events.ts";
import { type ApprovalRequest, approvalQueue } from "./approvals.ts";
import { ASK_OPEN_ID } from "./ask-mark.ts";
import { keptFrom, lossy } from "./hits.ts";

type Dialect = Pick<Db, "dialect">;

/** Whether the text of the column `body` holds `text`, a constant of this file. */
const holds = (db: Dialect, body: string, text: string): string =>
  db.dialect === "postgres"
    ? `strpos(${body}, '${text.replaceAll("'", "''")}') > 0`
    : `instr(${body}, '${text.replaceAll("'", "''")}') > 0`;

/**
 * Whether the event `p` names (an alias and a dot, or nothing) can open a
 * request: a gate's ask, or an allowed write or update whose item landed as a
 * candidate. True of every event approvalQueue opens one at, and of a few
 * more (an ask naming no item; a body holding the words elsewhere), which the
 * queue then passes over. The status is read as the body's text, in both
 * forms a body was ever stored in: as JSON.stringify writes it, and as
 * Postgres rewrote the bodies of a version 0 log (migration 4), with a space
 * after the colon. No body is parsed, so an edited one cannot fail it.
 */
export function opensRequest(db: Dialect, p: string): string {
  const candidate = ['"status":"candidate"', '"status": "candidate"']
    .map((t) => holds(db, `${p}body`, t))
    .join(" OR ");
  return `((${p}op = 'gate' AND ${p}decision = 'ask') OR (${p}op IN ('write', 'update') AND ${p}decision = 'allow' AND (${candidate})))`;
}

/**
 * The string at a path of a stored body, whatever else the body holds. Asked
 * only for a scope and an id, whose own form leaves no escape to change, and
 * only to choose (db/stored-json.ts, case b): approvalQueue judges every event
 * chosen on its true row.
 */
const valueAt = (db: Dialect, body: string, ...path: (string | number)[]): string =>
  db.dialect === "postgres"
    ? `(${storedJson(db, body)} #>> '{${path.join(",")}}')`
    : `json_extract(${storedJson(db, body)}, '$${path.map((p) => (typeof p === "number" ? `[${p}]` : `.${p}`)).join("")}')`;

/**
 * The scope a request opened at the event `p` names lies in: the item's own
 * as the event carries it, or, for an ask, the scope it was asked from. Not a
 * write's `scope_to`, which a withdrawal (commit.ts settle) may name another by.
 */
export const requestScope = (db: Dialect, p: string): string =>
  `(CASE WHEN ${p}op = 'gate' THEN ${p}scope_from ELSE ${valueAt(db, `${p}body`, "item", "scope")} END)`;

/**
 * Whether the opening `e`, in a scope other than the reader's own, is a
 * question or a held answer, which only the person whose scope it is in is
 * shown (approvals.ts): by the words only the plane writes, and the ref.
 */
function ownersAlone(db: Dialect): string {
  const at = (...path: [string, ...string[]]) => storedField(db, "e.body", ...path);
  const words = [`; ${TWIN_ANSWER_WORDS}: `, `; ${HELD_EDIT_WORDS}: `]
    .map((w) => holds(db, at("reason"), w))
    .join(" OR ");
  // An ask carries no item, so its ref is null: neither, not unknown.
  return `coalesce(${at("policy_id")} = '"${ASK_OPEN_ID}"' OR (${at("item", "provenance", "ref")} LIKE '"${TWIN_ANSWER_REF}${TWIN_ANSWER_ASK_MARK}%' AND ${at("item", "owner")} = ${at("item", "scope")} AND (${words})), ${db.dialect === "postgres" ? "false" : "0"})`;
}

/** Whose sight a list is limited to: the reader, the log's access time, and its clearance (clearSqlOf). */
export interface RequestReader {
  actor: Actor;
  /** An access time (read.ts accessTime): withholds are judged at it. */
  at: string;
  clear: ClearSql | undefined;
}

/** Which requests are asked for. */
export interface RequestsAsk {
  /** The scopes the requests lie in: a request of any other is not returned. */
  scopes: readonly string[];
  /** The actor the answer is for; absent for the plane's own acts over a scope. */
  reader?: RequestReader;
  /** Only on these items. */
  items?: readonly string[];
  /**
   * Only the items that can hold a pending request now: those projected,
   * and, for a held write, at the version it was held at, since any other
   * version closed it. Not by its status: the same version may since have been
   * written into a scope that asks for no review, where it is active and its
   * request still waits. Their closed requests come with them.
   */
  standing?: true;
  /** Only on items this actor owns now. */
  owner?: string;
  /** Only on items a request was opened on by this actor's own event. */
  by?: string;
  /** Only on items whose stored body holds this text. */
  holding?: string;
}

/** The requests asked for, and the events they were read from, by id. */
export interface RequestsRead {
  requests: ApprovalRequest[];
  events: ReadonlyMap<string, MemoryEvent>;
  /**
   * The items named that lie in one of the scopes now, each with every
   * request the log opened on it, whatever scope it lay in then: what a
   * decision on the item asks (evidence.ts).
   */
  whole: ReadonlyMap<string, readonly ApprovalRequest[]>;
  /**
   * The items named of which only the record tells whether the reader may be
   * told: its owner keeps a facet back, which a sealed content alone shows, or
   * its owner's id is one a database may take for another's (hits.ts lossy).
   * The caller opens them and asks again (withheld.ts unlessHeld).
   */
  untold: ReadonlySet<string>;
}

const list = (values: readonly string[]) =>
  JSON.stringify([...new Set(values)].map((v) => v.toWellFormed()));

/** An item a request of the scopes was opened on. */
interface Opened {
  id: string;
  /** Whether it lies in one of them now. */
  here: boolean;
  /** RequestsRead.untold. */
  untold: boolean;
}

/**
 * The items a request of the scopes was opened on, each once. `ready`: the
 * openings are sought by their scope in the table that holds them
 * (approval-events.ts); otherwise the database goes over the log for them. Each
 * is asked the same of its event either way.
 */
function openedOn(db: Db, ask: RequestsAsk, ready: boolean): Opened[] {
  const { reader } = ask;
  const key = requestScope(db, "e.");
  const values = valueList(db);
  const params: Param[] = [list(ask.scopes)];
  let from = "events e";
  if (ask.items === undefined && ready) {
    params.push(list(ask.scopes));
    from =
      db.dialect === "postgres"
        ? `jsonb_array_elements_text(CAST(? AS text)::jsonb) AS s(value) CROSS JOIN LATERAL (SELECT seq FROM approval_events WHERE kind = 'open' AND key = s.value COLLATE "C" OFFSET 0) a CROSS JOIN LATERAL (SELECT * FROM events WHERE seq = a.seq OFFSET 0) e`
        : "json_each(?) s CROSS JOIN approval_events a ON a.kind = 'open' AND a.key = s.value CROSS JOIN events e ON e.seq = a.seq";
  }
  if (ask.items !== undefined) {
    params.push(list(ask.items));
    from =
      db.dialect === "postgres"
        ? 'jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value) CROSS JOIN LATERAL (SELECT * FROM events WHERE item_id = t.value COLLATE "C" OFFSET 0) e'
        : "json_each(?) t CROSS JOIN events e ON e.item_id = t.value";
  }
  const where = [`e.item_id IS NOT NULL`, opensRequest(db, "e."), `${key} IN ${values}`];
  params.push(list(ask.scopes));
  if (ask.standing === true)
    where.push(
      `i.id IS NOT NULL AND (e.op = 'gate' OR ${storedField(db, "e.body", "item", "version")} = ${storedField(db, "i.body", "version")})`,
    );
  if (ask.owner !== undefined) {
    where.push("i.owner = ?");
    params.push(ask.owner);
  }
  if (ask.by !== undefined) {
    where.push("e.actor = ?");
    params.push(ask.by);
  }
  if (ask.holding !== undefined) {
    where.push(
      db.dialect === "postgres" ? "strpos(i.body, CAST(? AS text)) > 0" : "instr(i.body, ?) > 0",
    );
    params.push(ask.holding);
  }
  if (reader !== undefined) {
    where.push(
      db.dialect === "postgres"
        ? `(${key} = CAST(? AS text) OR NOT ${ownersAlone(db)})`
        : `(${key} = ? OR NOT ${ownersAlone(db)})`,
    );
    params.push(reader.actor.id);
  }
  // On Postgres each item is a seek of its own, whatever the statistics say (db/values.ts).
  const itemOf = (id: string) =>
    db.dialect === "postgres"
      ? `LEFT JOIN LATERAL (SELECT * FROM items WHERE id = ${id} OFFSET 0) i ON true`
      : `LEFT JOIN items i ON i.id = ${id}`;
  const found = `SELECT DISTINCT e.item_id AS id, i.scope, i.owner FROM ${from} ${itemOf("e.item_id")} WHERE ${where.join(" AND ")}`;
  const here = `CASE WHEN found.scope IN ${values} THEN 1 ELSE 0 END AS here`;
  const scopes = params.shift() as Param;
  const run = (sql: string, ...all: Param[]) =>
    db
      .prepare(sql)
      .all(...all)
      .map((r) => ({
        id: String(r.id),
        here: Number(r.here) === 1,
        untold: String(r.facets ?? "").includes("1") || lossy(String(r.owner ?? "")),
      }));
  if (reader === undefined)
    return run(`SELECT found.id, ${here} FROM (${found}) found`, scopes, ...params);
  const kept = keptFrom(db, reader.actor, reader.at, reader.clear, {
    sql: "SELECT DISTINCT owner AS person FROM found WHERE scope = owner",
    params: [],
  });
  return run(
    `WITH found AS MATERIALIZED (${found}), ${kept.with.sql}
     SELECT found.id, found.owner, ${here}, ${kept.facets} AS facets FROM found ${itemOf("found.id")} WHERE i.id IS NULL OR (1 = 1${kept.not.sql})`,
    ...params,
    ...kept.with.params,
    scopes,
    ...kept.not.params,
  );
}

/** Whether the event `e` can open, close or change a request (approvals.ts closing, events.ts applyEvent). */
const TELLS =
  "((e.decision = 'allow' AND e.op IN ('write', 'update', 'promote', 'retire', 'evict')) OR (e.decision = 'deny' AND e.op = 'promote') OR (e.decision = 'ask' AND e.op = 'gate'))";

/**
 * Whether the event `e` is of its item while it lay in one of the scopes
 * (one parameter, several times over): into it, out of it, or within it. For an
 * item that has since left them, so that what became of it elsewhere is not read.
 */
const whileHere = (values: string): string =>
  `(CASE WHEN e.op = 'gate' THEN e.scope_from IN ${values}
    WHEN e.op IN ('retire', 'evict') THEN coalesce(e.scope_from, e.scope_to) IN ${values}
    WHEN e.op = 'promote' THEN e.scope_from IN ${values} OR e.scope_to IN ${values}
    ELSE e.scope_to IN ${values} OR (SELECT p.scope_to FROM events p WHERE p.item_id = e.item_id AND p.seq < e.seq
      AND p.decision = 'allow' AND p.op IN ('write', 'update', 'promote') ORDER BY p.seq DESC LIMIT 1) IN ${values} END)`;

/** The id a promotion's item starts its lineage at, as SQL. */
const cameFrom = (db: Dialect): string => valueAt(db, "e.body", "item", "lineage", 0);

/** Whether `e` can open a request (approvalQueue), told of its columns and its item. */
const opens = (e: MemoryEvent): boolean =>
  e.op === "gate"
    ? e.decision === "ask"
    : (e.op === "write" || e.op === "update") &&
      e.decision === "allow" &&
      e.item?.status === "candidate";

/**
 * The events that tell the queue of the items under `ids`, in log order: each
 * item's own, by the events' item index, and every promotion of an item whose
 * lineage starts at one of them (ADR 0053, decision 3). That is the new
 * version a promotion made of it, and also another item naming it as its
 * source, wherever that was promoted. Those are sought in the table that holds
 * them (approval-events.ts) when it is `ready`, and else the log's promotions
 * are looked through from the first request on the items to the end; not at all
 * for items with no request. With `within`, an item's own events are only
 * those of the time it lay in those scopes.
 */
export function requestEvents(
  db: Db,
  ids: readonly string[],
  within?: readonly string[],
  ready: boolean = approvalsReady(db),
): MemoryEvent[] {
  if (ids.length === 0) return [];
  const from =
    db.dialect === "postgres"
      ? 'jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value) CROSS JOIN LATERAL (SELECT * FROM events WHERE item_id = t.value COLLATE "C" OFFSET 0) e'
      : "json_each(?) t CROSS JOIN events e ON e.item_id = t.value";
  const here = within === undefined ? "" : ` AND ${whileHere(valueList(db))}`;
  const params =
    within === undefined
      ? []
      : Array.from({ length: here.split("?").length - 1 }, () => list(within));
  const own = db
    .prepare(`SELECT e.body FROM ${from} WHERE ${TELLS}${here} ORDER BY e.seq`)
    .all(list(ids), ...params)
    .map((r) => parseEvent(db, r.body));
  const first = own.find(opens);
  if (first === undefined) return own;
  const read = new Set(own.map((e) => e.seq));
  const sought =
    db.dialect === "postgres"
      ? `jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value) CROSS JOIN LATERAL (SELECT seq FROM approval_events WHERE kind = 'from' AND key = t.value COLLATE "C" OFFSET 0) a CROSS JOIN LATERAL (SELECT * FROM events WHERE seq = a.seq OFFSET 0) e WHERE`
      : "json_each(?) t CROSS JOIN approval_events a ON a.kind = 'from' AND a.key = t.value CROSS JOIN events e ON e.seq = a.seq WHERE";
  const promotions = db
    .prepare(
      `SELECT e.body FROM ${ready ? sought : "events e WHERE"} e.seq > ? AND e.op = 'promote' AND e.decision = 'allow'
         AND ${cameFrom(db)} IN ${valueList(db)} ORDER BY e.seq`,
    )
    .all(...(ready ? [list(ids)] : []), first.seq, list(ids))
    .map((r) => parseEvent(db, r.body))
    .filter((e) => !read.has(e.seq));
  return [...own, ...promotions].sort((a, b) => a.seq - b.seq);
}
/**
 * The events of the item of `r` after `seq`, up to the first that closes the
 * request (approvals.ts closing); none when nothing has.
 */
function closedElsewhere(db: Db, r: ApprovalRequest, seq: number): MemoryEvent[] {
  const text = db.dialect === "postgres" ? "CAST(? AS text)" : "?";
  const closes = `((c.decision = 'allow' AND (c.op IN ('promote', 'retire', 'evict')
      OR (c.op IN ('write', 'update') AND ${storedField(db, "c.body", "item", "version")} <> ${text})))
    OR (c.decision = 'deny' AND c.op = 'promote' AND ${storedField(db, "c.body", "policy_id")} IN ('"${APPROVAL_EXPIRED_ID}"', '"${APPROVAL_REFUSED_ID}"')))`;
  return db
    .prepare(
      `SELECT e.body FROM events e WHERE e.item_id = ? AND e.seq > ? AND ${TELLS}
         AND e.seq <= (SELECT min(c.seq) FROM events c WHERE c.item_id = ? AND c.seq > ? AND ${closes}) ORDER BY e.seq`,
    )
    .all(r.item_id, seq, r.item_id, seq, String(r.version))
    .map((x) => parseEvent(db, x.body));
}

/** Every request the log opened on the items under `ids`, in the order they opened, at `now`. */
export function requestsOn(
  db: Db,
  policy: Policy,
  ids: readonly string[],
  now: string,
): ApprovalRequest[] {
  const events = byTables(db, (ready) => requestEvents(db, ids, undefined, ready));
  return approvalQueue(policy, events, now);
}

/**
 * The requests `ask` names, in the order they opened, at `now`: a statement
 * for the items, one for their events and one for the promotions that came
 * from them, twice over where an item has since left the scopes;
 * however many requests there are.
 */
export function requestsIn(db: Db, policy: Policy, ask: RequestsAsk, now: string): RequestsRead {
  // Asked for the whole answer, so that every part of it is read the one way or the other.
  return byTables(db, (ready) => readRequests(db, policy, ask, now, ready));
}

function readRequests(
  db: Db,
  policy: Policy,
  ask: RequestsAsk,
  now: string,
  ready: boolean,
): RequestsRead {
  const found = ask.scopes.length === 0 ? [] : openedOn(db, ask, ready);
  const here = found.flatMap((f) => (f.here ? [f.id] : []));
  const gone = found.flatMap((f) => (f.here ? [] : [f.id]));
  // Once each: a promotion may be read both as its item's own and as what superseded another.
  const read = new Map(
    [
      ...requestEvents(db, here, undefined, ready),
      ...requestEvents(db, gone, ask.scopes, ready),
    ].map((e) => [e.seq, e]),
  );
  let events = [...read.values()].sort((a, b) => a.seq - b.seq);
  const scopes = new Set(ask.scopes);
  let all = approvalQueue(policy, events, now);
  // A version moved out of the scopes under its own number leaves its request
  // open, and what closes it happens elsewhere, even if the item is back since
  // or something in the scopes would close it later: the state of its request
  // is the reader's to know, and nothing after it.
  const left = new Set(gone);
  const asked = new Set<string>();
  for (;;) {
    const seqs = new Map(events.map((e) => [e.id, e.seq]));
    const more = all.flatMap((r) => {
      if (!left.has(r.item_id) || !scopes.has(r.scope) || asked.has(r.opened_by)) return [];
      const opened = seqs.get(r.opened_by) as number;
      const closed = seqs.get(r.closed_by ?? "") ?? Number.POSITIVE_INFINITY;
      const out = events.find(
        (e) =>
          e.item_id === r.item_id &&
          e.seq > opened &&
          e.seq < closed &&
          e.decision === "allow" &&
          e.item !== undefined &&
          e.item !== null &&
          !scopes.has(e.item.scope),
      );
      if (out === undefined) return [];
      asked.add(r.opened_by);
      return closedElsewhere(db, r, out.seq);
    });
    if (more.length === 0) break;
    for (const e of more) read.set(e.seq, e);
    events = [...read.values()].sort((a, b) => a.seq - b.seq);
    all = approvalQueue(policy, events, now);
  }
  const whole = new Map<string, ApprovalRequest[]>(here.map((id) => [id, []]));
  for (const r of all) whole.get(r.item_id)?.push(r);
  return {
    requests: all.filter((r) => scopes.has(r.scope)),
    events: new Map(events.map((e) => [e.id, e])),
    whole,
    untold: new Set(found.flatMap((f) => (f.untold ? [f.id] : []))),
  };
}
