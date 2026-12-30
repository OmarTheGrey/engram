// The fill of `approval_events` and `former_contents` (card GV59d2, ADR 0078):
// whatever they lack of the log, a page at a time, each a transaction of its
// own that notes how far it got. It can stop after any page and go on at the
// next open, and holds the log's lock for one page at a time.
//
// Two ways, one after the other:
// - a log from before the tables. The migration makes them empty and notes the
//   log's last event in `approval_fill`, which takes no longer on a long log.
//   This goes once over the events up to there that name an item, by the items'
//   index, so a log's reads, most of a long one, are not visited.
// - the events after the one the tables are complete to (approval-events.ts),
//   in the log's order: those appended while the first went on, and those a
//   writer put there that does not know the tables.
//
// No one waits for it. A server does a page at a time beside its requests, a
// command a part of a second of it (packages/server openWorkspace), and until
// it is done every answer is made as before the tables.
//
// A row is made as its event's own append would have made it, and a former
// content's left out where what came after has since taken it away: an item's
// erasure, or the report of the offboarding of the person whose sealed words
// it was of, where it says their key is gone. An event that is no JSON object,
// which only an edited log holds, is passed over: the log's check names it.
import { projectionKey } from "../crypto/digest-key.ts";
import { plainContent } from "../crypto/sealed.ts";
import type { Db, Row } from "../db/db.ts";
import { listOf } from "../db/values.ts";
import { ERASURE_ID, erases, storedHead } from "../events.ts";
import type { MemoryEvent, MemoryItem } from "../schema.ts";
import {
  type ApprovalEventRow,
  approvalEventRow,
  approvalsMark,
  approvalTables,
  insertApprovalEvents,
  markApprovals,
  refillApprovals,
} from "./approval-events.ts";
import { OFFBOARD_REPORT_ID } from "./commit.ts";
import {
  dropFormer,
  dropSealedFormer,
  type FormerRow,
  formerRows,
  insertFormer,
  saysShredded,
} from "./former-contents.ts";

/** What one call of the fill did. */
export interface ApprovalFill {
  /** Whether every event up to the noted one has been read. */
  done: boolean;
  /** Pages read by this call; none, with `done` false, on a log that cannot be filled as it is. */
  pages: number;
}

/** Events a page reads: some tens of milliseconds of work beside the commit of its transaction. */
export const FILL_ROWS = 500;

const CONTENT = "decision = 'allow' AND op IN ('write', 'update', 'promote')";
const list = (values: readonly string[]) => listOf(new Set(values));
/** The event a stored text is; undefined for one that is no JSON object. */
const parse = (body: unknown): MemoryEvent | undefined => {
  try {
    const e: unknown = JSON.parse(String(body));
    return e !== null && typeof e === "object" ? (e as MemoryEvent) : undefined;
  } catch {
    return undefined;
  }
};

/** Whether an offboarding's report says the key of the person it is of is gone (former-contents.ts). */
const shreds = (e: MemoryEvent): boolean =>
  e.scope_from !== null && saysShredded(e.reason, e.scope_from);

/** Whether an event's stored body names the rule `id`, before it is parsed; each match is parsed and asked again. */
const names = (db: Pick<Db, "dialect">, id: string) =>
  db.dialect === "postgres" ? `strpos(body, '"${id}"') > 0` : `instr(body, '"${id}"') > 0`;

/** The last event of each key (a column) that `is` one, by key. */
function lastOf(
  db: Db,
  column: "item_id" | "scope_from",
  keys: readonly string[],
  rule: string,
  is: (e: MemoryEvent) => boolean,
): Map<string, number> {
  const out = new Map<string, number>();
  if (keys.length === 0) return out;
  const where = `op = 'retire' AND decision = 'allow' AND ${names(db, rule)}`;
  const sql =
    db.dialect === "postgres"
      ? `SELECT e.body FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)
          CROSS JOIN LATERAL (SELECT body FROM events WHERE ${column} = t.value AND ${where} OFFSET 0) e`
      : `SELECT e.body FROM json_each(?) t CROSS JOIN events e ON e.${column} = t.value WHERE ${where}`;
  for (const r of db.prepare(sql).all(list(keys))) {
    const e = parse(r.body);
    const key = e?.[column];
    if (e !== undefined && key && is(e)) out.set(key, Math.max(e.seq, out.get(key) ?? -1));
  }
  return out;
}

/** What the item `id` held just before the event `seq`, as its last event to say so stored it; none after an erasure. */
function heldBefore(db: Db, id: string, seq: number): MemoryEvent | undefined {
  const last = db.prepare(
    `SELECT seq, body FROM events WHERE item_id = ? AND seq < ? AND ((${CONTENT})
       OR (op = 'retire' AND decision = 'allow' AND ${names(db, ERASURE_ID)})) ORDER BY seq DESC LIMIT 1`,
  );
  for (let at = seq; ; ) {
    const r = last.get(id, at);
    if (r === undefined) return undefined;
    const e = parse(r.body);
    if (e?.item) return e;
    if (e !== undefined && erases(e)) return undefined;
    at = Number(r.seq);
  }
}

/**
 * A page of the events after the one the tables stand at, each as its append
 * would have kept it (events.ts project), and where they stand then.
 */
function catchUpPage(db: Db, after: number, rows: number): void {
  const page = db
    .prepare(`SELECT id, body FROM events WHERE seq > ? ORDER BY seq LIMIT ${rows}`)
    .all(after);
  const keyId = storedHead(db)?.key ?? null;
  const key = keyId === null ? null : projectionKey(db, keyId);
  /** What each item met holds now, as the events of the page leave it. */
  const holds = new Map<string, MemoryEvent | undefined>();
  for (const r of page) {
    const e = parse(r.body);
    if (e === undefined) continue;
    const place = approvalEventRow(e);
    if (place !== undefined) insertApprovalEvents(db, [place]);
    if (e.decision !== "allow") continue;
    if (e.item_id !== null && erases(e)) {
      dropFormer(db, e.item_id);
      holds.set(e.item_id, undefined);
    } else if (e.item && (e.op === "write" || e.op === "update" || e.op === "promote")) {
      const id = e.item.id;
      const was = holds.has(id) ? holds.get(id) : heldBefore(db, id, e.seq);
      insertFormer(
        db,
        formerRows(e.seq, was?.item ?? undefined, e.item, plainContent(db, e.item), key),
      );
      holds.set(id, e);
    } else if (e.item_id === null && e.policy_id === OFFBOARD_REPORT_ID && shreds(e))
      dropSealedFormer(db, e.scope_from as string);
  }
  const last = page.at(-1);
  if (last !== undefined) markApprovals(db, String(last.id));
}

/**
 * One page, in the caller's transaction: whether the tables are complete after
 * it. Undefined where the log has no head row to say so in, which only an
 * edited one lacks: its next append writes one.
 */
function fillPage(db: Db, rows: number): boolean | undefined {
  const now = approvalsMark(db);
  if (now.done) return true;
  if (storedHead(db) === undefined) return undefined;
  const at = db.prepare("SELECT item_id, seq, upto FROM approval_fill WHERE k = 0").get();
  if (at !== undefined) fromBefore(db, at, rows);
  else {
    const seq = db.prepare("SELECT seq FROM events WHERE id = ?").get(now.mark)?.seq;
    // Where they stand is no event of the log: it was cut back, or its projection made by an older Engram.
    if (seq === undefined) refillApprovals(db);
    else catchUpPage(db, Number(seq), rows);
  }
  return approvalsMark(db).done;
}

/** A page of the events of a log from before the tables that name an item, by item. */
function fromBefore(db: Db, at: Row, rows: number): void {
  const [from, after, upto] = [String(at.item_id), Number(at.seq), Number(at.upto)];
  const page = db
    .prepare(
      `SELECT item_id, seq, body FROM events WHERE (item_id, seq) > (?, ?)
         AND ((${CONTENT}) OR (decision = 'ask' AND op = 'gate')) ORDER BY item_id, seq LIMIT ${rows}`,
    )
    .all(from, after);
  const events = page.flatMap((r) => {
    const e = Number(r.seq) <= upto ? parse(r.body) : undefined;
    return e === undefined ? [] : [e];
  });
  insertApprovalEvents(
    db,
    events.map(approvalEventRow).filter((r): r is ApprovalEventRow => r !== undefined),
  );
  const contents = events.filter(
    (e): e is MemoryEvent & { item: MemoryItem } => e.decision === "allow" && Boolean(e.item),
  );
  const erased = lastOf(
    db,
    "item_id",
    contents.map((e) => e.item.id),
    ERASURE_ID,
    erases,
  );
  const keyId = storedHead(db)?.key ?? null;
  const key = keyId === null ? null : projectionKey(db, keyId);
  const made: FormerRow[] = [];
  let was: MemoryEvent | undefined;
  for (const e of contents) {
    const gone = erased.get(e.item.id) ?? -1;
    // A page may begin in the middle of an item's events.
    if (was?.item?.id !== e.item.id)
      was = e.item.id === from ? heldBefore(db, e.item.id, e.seq) : undefined;
    // What it held before its erasure is not what this event replaced.
    const before = !was?.item || was.seq < gone ? undefined : was.item;
    if (e.seq >= gone)
      made.push(...formerRows(e.seq, before, e.item, plainContent(db, e.item), key));
    was = e;
  }
  const reported = lastOf(
    db,
    "scope_from",
    made.flatMap((r) => (r.sealed === 1 ? [r.scope] : [])),
    OFFBOARD_REPORT_ID,
    (e) => e.item_id === null && e.policy_id === OFFBOARD_REPORT_ID && shreds(e),
  );
  insertFormer(
    db,
    made.filter((r) => r.sealed === 0 || r.seq > (reported.get(r.scope) ?? -1)),
  );
  const last = page.at(-1);
  if (last !== undefined && page.length === rows) {
    db.prepare("UPDATE approval_fill SET item_id = ?, seq = ? WHERE k = 0").run(
      String(last.item_id),
      Number(last.seq),
    );
    return;
  }
  // Complete to the noted event; what came after is gone over in its order.
  db.exec("DELETE FROM approval_fill");
  const noted = db.prepare("SELECT id FROM events WHERE seq = ?").get(upto)?.id;
  if (noted !== undefined) markApprovals(db, String(noted));
}

/**
 * Fills the tables until it is done, or `pages` have been read, or `more`,
 * asked before each page, says no (core reads no clock: a caller with one says
 * when its time is up). Safe to call from several processes at once and at any
 * time: each page is read and noted under the log's lock.
 */
export function fillApprovals(
  db: Db,
  options: { pages?: number; rows?: number; more?: () => boolean } = {},
): ApprovalFill {
  const { pages = Number.POSITIVE_INFINITY, rows = FILL_ROWS, more = () => true } = options;
  if (!approvalTables(db)) return { done: false, pages: 0 };
  if (approvalsMark(db).done) return { done: true, pages: 0 };
  let n = 0;
  while (n < pages && more()) {
    const done = db.transaction(() => fillPage(db, rows));
    if (done === undefined) break;
    n++;
    if (done) return { done, pages: n };
  }
  return { done: false, pages: n };
}
