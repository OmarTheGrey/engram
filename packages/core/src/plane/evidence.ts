// The evidence a promotion is decided on (card GV59d2, ADR 0078), read by
// index and once: what `promotionDecision` (promote.ts) and the reviewer rule
// (approvals.ts deciderProblem) ask of the log about an item. One `Evidence`
// belongs to one decision, or to one list or plan of decisions taken at the
// same moment with nothing written between them, and is dropped with it. It
// is never kept on a handle, so there is nothing to invalidate. Under the
// log's lock a promotion asks again for the item's requests, and its staleness
// check (commit.ts) tells whether the item changed or a scope is being erased.
// Who confirmed the item, who wrote its ancestors and whether another item
// holds its words are taken as the decision read them, as they always were.
//
// Before the card each question was a scan of the log or the projection, and
// a list asked four of them again for every request it could decide. Now:
//   authors       whether the actor wrote the item or an ancestor of it, by
//                 the item index, every ancestor walked in the database: what
//                 an item's lineage names may be kept from the actor, and then
//                 neither adds a row nor a statement (card GV73);
//   a duplicate   the scope's items by their content digest;
//   requests      the item's own events (request-events.ts);
//   confirmations the items that hold the content in the scope, or held it
//                 there once (plane/former-contents.ts), and their own writes.
// Where that table does not answer for the whole log (it is being filled, or
// this handle cannot open the log's digest key), confirmations are counted
// from every allowed write of the scope, once for all the items of the scope
// a list decides (`writesByScan`), which is what the table is held to by test.
import type { Actor } from "../actor.ts";
import { contentHash, strictContent, strictContentHash } from "../content-hash.ts";
import { formerDigest, hashDigest, projectionKey } from "../crypto/digest-key.ts";
import { parseEvent, parseItem, sealingProvider } from "../crypto/sealed.ts";
import type { Db, Param } from "../db/db.ts";
import { storedJson } from "../db/stored-json.ts";
import { listOf, soughtAs, valueList } from "../db/values.ts";
import { storedHead } from "../events.ts";
import { byCode, itemsById } from "../items.ts";
import type { PlaneDeps } from "../plane.ts";
import { clearSqlOf } from "../policy/clearance.ts";
import type { Confirmation } from "../policy/promotion.ts";
import type { MemoryItem } from "../schema.ts";
import { approvalsNow, stillThose } from "./approval-events.ts";
import type { ApprovalRequest } from "./approvals.ts";
import { memoMarks } from "./commit.ts";
import { type DeclaredReading, declaredLookup } from "./consent.ts";
import { formerKey } from "./former-contents.ts";
import { lossy, reachedItems } from "./hits.ts";
import { accessTime } from "./read.ts";
import { requestsOn } from "./request-events.ts";

/**
 * The item under `id` as an act that names it by id takes it: whole when the
 * actor reaches it (a scope it reads as a member, or a grant naming it) and
 * neither its clearance nor a withhold keeps it, else undefined, whether the
 * log holds it or never did (card TW11, as withheld.ts unlessHeld; card
 * GV59d2: by the same statements and rows either way).
 */
export function reachedItem(
  deps: Pick<PlaneDeps, "db" | "policy">,
  actor: Actor,
  id: string,
  at: string,
): MemoryItem | undefined {
  const { db, policy } = deps;
  const clear = clearSqlOf(policy, actor, undefined);
  return reachedItems(db, policy, actor, accessTime(db, at), clear, [id]).get(id);
}

/** One allowed write that held a content, as the log recorded it. */
type Written = Pick<Confirmation, "item_id" | "actor" | "kind">;

/** Events a scan of a scope's writes reads at a time. */
const PAGE = 500;

/**
 * Every allowed write into `scope`, by the strict hash of what it wrote, each
 * in log order: the scope's events by their scope index, a page at a time.
 */
export function writesByScan(db: Db, scope: string): Map<string, Written[]> {
  const out = new Map<string, Written[]>();
  const page = db.prepare(
    `SELECT seq, body FROM events WHERE scope_to = ? AND seq > ? AND op = 'write' AND decision = 'allow' ORDER BY seq LIMIT ${PAGE}`,
  );
  for (let after = -1; ; ) {
    const rows = page.all(scope, after);
    for (const r of rows) {
      const e = parseEvent(db, r.body);
      if (!e.item || e.item.scope !== scope) continue;
      const hash = strictContentHash(e.item.content);
      const written = { item_id: e.item.id, actor: e.actor, kind: e.item.provenance.kind };
      const had = out.get(hash);
      if (had === undefined) out.set(hash, [written]);
      else had.push(written);
    }
    if (rows.length < PAGE) return out;
    after = Number(rows[rows.length - 1]?.seq);
  }
}

/**
 * Whether `actor` made an allowed write or update of `item` or of any item
 * its lineage reaches in the projection (items.ts lineage). One statement,
 * which returns the actor's own writes alone, however the lineage goes and
 * whatever it names. By the events' column, but where that may stand for
 * another id (hits.ts lossy) by the event itself: an author is barred from
 * approving, so no one may be taken for another here.
 */
function wrote(db: Db, item: Pick<MemoryItem, "id">, actor: string): boolean {
  const pg = db.dialect === "postgres";
  // On Postgres each step is a seek of its own, whatever the statistics say (db/values.ts).
  const named = pg
    ? `SELECT CAST(? AS text) COLLATE "C" UNION
         SELECT i.id FROM named n CROSS JOIN LATERAL (SELECT body FROM items WHERE id = n.id OFFSET 0) s
           CROSS JOIN LATERAL json_array_elements_text(${storedJson(db, "s.body")} -> 'lineage') AS l(value)
           CROSS JOIN LATERAL (SELECT id FROM items WHERE id = l.value COLLATE "C" OFFSET 0) i`
    : `SELECT ? UNION
         SELECT i.id FROM named n CROSS JOIN items s ON s.id = n.id
           CROSS JOIN json_each(${storedJson(db, "s.body")}, '$.lineage') l CROSS JOIN items i ON i.id = l.value`;
  const events = pg
    ? "named n CROSS JOIN LATERAL (SELECT op, decision, actor, body FROM events WHERE item_id = n.id OFFSET 0) e"
    : "named n CROSS JOIN events e ON e.item_id = n.id";
  // The actor is no term for SQLite's planner (+): an index of a busy actor's
  // events is not the way to an item's few.
  // The mark of a lost character is asked for by no name on Postgres, which
  // refuses a character its database's encoding lacks: with the body of any id
  // beyond ASCII, which an encoding of single bytes could not hold the mark in.
  const [marked, mark] = pg
    ? ["octet_length(e.actor) <> length(e.actor)", []]
    : ["instr(e.actor, ?) > 0", ["\ufffd"]];
  return db
    .prepare(
      `WITH RECURSIVE named(id) AS (${named})
       SELECT DISTINCT e.actor, CASE WHEN ${marked} THEN e.body END AS body FROM ${events}
         WHERE e.op IN ('write', 'update') AND e.decision = 'allow' AND ${pg ? "e.actor = CAST(? AS text)" : "+e.actor = ?"}`,
    )
    .all(item.id, ...mark, soughtAs(db, actor))
    .some((r) => (lossy(String(r.actor)) ? parseEvent(db, r.body).actor : r.actor) === actor);
}

/**
 * The lowest id of an active item of `cls` in `scope`, other than `item`,
 * that holds its content under the strict form, if any (P5-5). Sought by the
 * content digest the projection keeps (card GV3), which is of the merging
 * form: every content equal under the strict form has the digest of
 * strictContent, but one that holds a byte order mark, which is looked for in
 * the bodies, and one whose digest this handle could not compute. Each is
 * then compared by its content. Sealed content shows no mark, so on a log
 * that seals, a person scope's items of the class are each compared.
 */
export function duplicateIn(
  db: Db,
  item: MemoryItem,
  scope: string,
  cls: MemoryItem["class"],
): string | undefined {
  const keyId = storedHead(db)?.key ?? null;
  const key = keyId === null ? undefined : projectionKey(db, keyId);
  const sought =
    (keyId === null || key !== undefined) &&
    !(sealingProvider(db) !== undefined && scope.startsWith("person:"));
  const among = "scope = ? AND class = ? AND status = 'active'";
  const params: Param[] = [scope, cls];
  let sql = `SELECT id, body FROM items WHERE ${among}`;
  if (sought) {
    const hashes = [contentHash(item.content), contentHash(strictContent(item.content))];
    const digests = hashes.flatMap((h) => [hashDigest(key, h), hashDigest(undefined, h)]);
    // On Postgres by its bytes, never sent: writersOf says why.
    const [marked, mark] =
      db.dialect === "postgres"
        ? ["position(decode('efbbbf', 'hex') IN convert_to(body, 'UTF8')) > 0", []]
        : ["instr(body, ?) > 0", ["\uFEFF"]];
    sql = `${sql} AND content_digest IN ${valueList(db)}
      UNION SELECT id, body FROM items WHERE ${among} AND content_digest IS NULL
      UNION SELECT id, body FROM items WHERE ${among} AND ${marked}`;
    params.push(JSON.stringify([...new Set(digests)]), scope, cls, scope, cls, ...mark);
  }
  const hash = strictContentHash(item.content);
  for (const r of db.prepare(`${sql} ORDER BY id`).all(...params)) {
    const found = parseItem(db, r.body);
    if (found.id !== item.id && strictContentHash(found.content) === hash) return found.id;
  }
  return undefined;
}

/**
 * The items that may hold `content` in `scope` under the strict form, now or
 * at some time, with each one's status now: those the digests propose
 * (duplicateIn says why the merging one is asked for the strict form too), and
 * those whose digest a handle could not compute. Only active ones, and
 * `also`, whatever its status. Undefined where the table does not answer for
 * the whole log (former-contents.ts formerKey).
 */
function holdersOf(
  db: Db,
  scope: string,
  content: MemoryItem["content"],
  also: string,
): Map<string, MemoryItem["status"]> | undefined {
  const was = approvalsNow(db);
  const found = formerKey(db, was);
  if (found === undefined) return undefined;
  const key = found ?? undefined;
  const merging = [contentHash(content), contentHash(strictContent(content))];
  const now = merging.flatMap((h) => [hashDigest(key, h), hashDigest(undefined, h)]);
  const strict = strictContentHash(content);
  const then = [formerDigest(key, strict), formerDigest(undefined, strict)];
  // On Postgres each item is a seek of its own, whatever the statistics say (db/values.ts).
  const item =
    db.dialect === "postgres"
      ? "CROSS JOIN LATERAL (SELECT id, status FROM items WHERE id = c.id OFFSET 0) i"
      : "CROSS JOIN items i ON i.id = c.id";
  const rows = db
    .prepare(
      `SELECT i.id, i.status FROM (
         SELECT id FROM items WHERE scope = ? AND content_digest IN (?, ?, ?, ?)
         UNION SELECT id FROM items WHERE scope = ? AND content_digest IS NULL
         UNION SELECT item_id AS id FROM former_contents WHERE scope = ? AND digest IN (?, ?)
         UNION SELECT item_id AS id FROM former_contents WHERE scope = ? AND digest IS NULL
       ) c ${item} WHERE i.status = 'active' OR i.id = ?`,
    )
    .all(scope, ...now, scope, scope, ...then, scope, also);
  // Emptied by another process meanwhile, as approval-events.ts byTables says.
  if (!stillThose(db, was)) return undefined;
  return new Map(rows.map((r) => [String(r.id), String(r.status) as MemoryItem["status"]]));
}

/** The allowed writes of the items under `ids` into `scope` that held the content `hash`, in log order. */
function writesOfItems(db: Db, ids: readonly string[], scope: string, hash: string): Written[] {
  const from =
    db.dialect === "postgres"
      ? 'jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value) CROSS JOIN LATERAL (SELECT seq, op, decision, scope_to, body FROM events WHERE item_id = t.value COLLATE "C" OFFSET 0) e'
      : "json_each(?) t CROSS JOIN events e ON e.item_id = t.value";
  const rows = db
    .prepare(
      `SELECT e.body FROM ${from} WHERE e.op = 'write' AND e.decision = 'allow' AND e.scope_to = ? ORDER BY e.seq`,
    )
    .all(listOf(ids), scope);
  return rows.flatMap((r) => {
    const e = parseEvent(db, r.body);
    if (!e.item || e.item.scope !== scope || strictContentHash(e.item.content) !== hash) return [];
    return [{ item_id: e.item.id, actor: e.actor, kind: e.item.provenance.kind }];
  });
}

/** What the decisions of one moment ask of the log (see the module comment). */
export class Evidence {
  readonly #deps: Pick<PlaneDeps, "db" | "policy">;
  readonly #at: string;
  readonly #authors = new Map<string, readonly string[]>();
  readonly #writes = new Map<string, Map<string, Written[]>>();
  readonly #holders = new Map<string, Map<string, MemoryItem["status"]> | undefined>();
  readonly #requests: Map<string, readonly ApprovalRequest[]>;
  /** The declared opt-outs the decisions consulted, each scope read once (card TW40). */
  readonly consent: DeclaredReading;

  /**
   * `at` is the time the decisions are taken at. `requests` are the requests
   * of items already read, each item's every one (request-events.ts
   * RequestsRead.whole); `consent` is a reading the caller shares.
   */
  constructor(
    deps: Pick<PlaneDeps, "db" | "policy">,
    at: string,
    requests: ReadonlyMap<string, readonly ApprovalRequest[]> = new Map(),
    consent?: DeclaredReading,
  ) {
    this.#deps = deps;
    this.#at = at;
    this.#requests = new Map(requests);
    this.consent = consent ?? declaredLookup(deps.db, memoMarks(deps.db));
  }

  /** Every request the log opened on `item`. */
  requests(item: Pick<MemoryItem, "id">): readonly ApprovalRequest[] {
    let got = this.#requests.get(item.id);
    if (got === undefined) {
      got = requestsOn(this.#deps.db, this.#deps.policy, [item.id], this.#at);
      this.#requests.set(item.id, got);
    }
    return got;
  }

  /** Of `item`'s authors, every actor of an allowed write or update of it or any version in its lineage (P5-1), `actor` if it is one. */
  authors(item: Pick<MemoryItem, "id">, actor: string): readonly string[] {
    const key = `${item.id} ${actor}`;
    let got = this.#authors.get(key);
    if (got === undefined) {
      got = wrote(this.#deps.db, item, actor) ? [actor] : [];
      this.#authors.set(key, got);
    }
    return got;
  }

  /** holdersOf, asked once for an item and a scope: its confirmations and its duplicate share it. */
  #holding(item: MemoryItem, scope: string): Map<string, MemoryItem["status"]> | undefined {
    const key = `${scope} ${item.id}`;
    if (!this.#holders.has(key))
      this.#holders.set(key, holdersOf(this.#deps.db, scope, item.content, item.id));
    return this.#holders.get(key);
  }

  /**
   * Every allowed write of `item`'s content in its scope, in log order (ADR
   * 0026, item 2), of `item` and of the items active now; by the scan, of the
   * others too, which the evaluator passes over (policy/promotion.ts
   * countConfirmations).
   */
  confirmations(item: MemoryItem): Confirmation[] {
    const { db } = this.#deps;
    const holders = this.#holding(item, item.scope);
    if (holders !== undefined) {
      const hash = strictContentHash(item.content);
      return writesOfItems(db, [...holders.keys()], item.scope, hash).map((w) => ({
        ...w,
        status: holders.get(w.item_id) as MemoryItem["status"],
      }));
    }
    let writes = this.#writes.get(item.scope);
    if (writes === undefined) {
      writes = writesByScan(db, item.scope);
      this.#writes.set(item.scope, writes);
    }
    const found = writes.get(strictContentHash(item.content)) ?? [];
    const ids = found.map((w) => w.item_id);
    const now = itemsById(db, ids);
    return found.map((w) => ({ ...w, status: now.get(w.item_id)?.status ?? "retired" }));
  }

  /** An active item of `cls` in `scope`, other than `item`, holding its content (duplicateIn). */
  duplicate(item: MemoryItem, scope: string, cls: MemoryItem["class"]): string | undefined {
    const { db } = this.#deps;
    const holders = this.#holding(item, scope);
    if (holders === undefined) return duplicateIn(db, item, scope, cls);
    const active = [...holders].flatMap(([id, s]) =>
      s === "active" && id !== item.id ? [id] : [],
    );
    const hash = strictContentHash(item.content);
    return [...itemsById(db, active).values()]
      .filter((i) => i.scope === scope && i.class === cls && strictContentHash(i.content) === hash)
      .map((i) => i.id)
      .sort(byCode)[0];
  }
}
