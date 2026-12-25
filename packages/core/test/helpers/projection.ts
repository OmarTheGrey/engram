// Card GV3's oracle: the unindexed projection reads, as the plane made them
// before the card (a scan of the projection filtered by the rule, the
// retired content of a scope from every item and its last change event, the
// read counts from every read event, the log's head from every event), and
// the indexed projection's side state as the log and the projection say it
// must be. A test registers UNINDEXED on a handle (useProjectionReads) to run
// the plane over the scans, and compares side state with expectedSideState.
import { createHash, createHmac } from "node:crypto";
import type { Actor } from "../../src/actor.ts";
import { contentHash, strictContentHash } from "../../src/content-hash.ts";
import { projectionKey } from "../../src/crypto/digest-key.ts";
import { parseItem } from "../../src/crypto/sealed.ts";
import type { Db } from "../../src/db/db.ts";
import { allEvents, currentItems } from "../../src/events.ts";
import { reachable } from "../../src/policy/evaluate.ts";
import { ITEM_TTL_ID, type RetentionUsage } from "../../src/policy/retention.ts";
import { WITHHOLD_PAUSE_ID, WITHHOLD_SET_ID, type Withheld } from "../../src/policy/withhold.ts";
import {
  type Match,
  PROJECTION_OVERRIDES,
  type ProjectionReads,
  type Reach,
  type ReachNow,
} from "../../src/projection-seam.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../../src/schema.ts";
import { addSeconds, compareTimestamps } from "../../src/time.ts";

/** Recency and utility from every item's seq and every read event (retention.ts before the card). */
export function usageScan(db: Db): RetentionUsage {
  const lastChanged = new Map<string, number>();
  for (const row of db.prepare("SELECT id, seq FROM items").all())
    if (row.seq !== null && row.seq !== undefined) lastChanged.set(String(row.id), Number(row.seq));
  const reads = new Map<string, number>();
  for (const row of db.prepare("SELECT body FROM events WHERE op = 'read'").all())
    for (const id of (JSON.parse(String(row.body)) as MemoryEvent).item_ids ?? [])
      reads.set(id, (reads.get(id) ?? 0) + 1);
  return { lastChanged, reads };
}

/** The retired content of `scope` from every projected item and its last change (write.ts before the card). */
export function retiredScan(db: Db, scope: string): Map<string, string> {
  const out = new Map<string, string>();
  const rows = db.prepare("SELECT body FROM items ORDER BY id").all();
  const lastChange = db.prepare(
    `SELECT op, body FROM events WHERE item_id = ? AND decision = 'allow'
     AND op IN ('write', 'update', 'promote', 'retire', 'evict') ORDER BY seq DESC LIMIT 1`,
  );
  const live = new Set<string>();
  const retired: MemoryItem[] = [];
  for (const row of rows) {
    const it = parseItem(db, row.body);
    if (it.scope !== scope) continue;
    if (it.status === "active") live.add(contentHash(it.content));
    if (it.status !== "retired") continue;
    const last = lastChange.get(it.id);
    if (last?.op !== "retire" && last?.op !== "evict") continue;
    const policyId = (JSON.parse(String(last.body)) as { policy_id: string }).policy_id;
    if (policyId === ITEM_TTL_ID) continue;
    if (policyId.endsWith("/promotion/superseded")) continue;
    retired.push(it);
  }
  for (const it of retired) {
    const hash = contentHash(it.content);
    if (!live.has(hash) && !out.has(hash)) out.set(hash, it.id);
  }
  return out;
}

/** The log's highest ts and whether it ever held an allowed withhold or pause, from every event (read.ts before the card). */
export function headScan(db: Db): { max: string | undefined; withheld: boolean } {
  let max: string | undefined;
  let withheld = false;
  for (const row of db.prepare("SELECT body FROM events ORDER BY seq").all()) {
    const body = JSON.parse(String(row.body)) as Partial<MemoryEvent>;
    const ts = body.ts;
    if (typeof ts === "string" && (max === undefined || compareTimestamps(ts, max) > 0)) max = ts;
    if (
      body.decision === "allow" &&
      (body.policy_id === WITHHOLD_SET_ID || body.policy_id === WITHHOLD_PAUSE_ID)
    )
      withheld = true;
  }
  return { max, withheld };
}

/** read.ts termShare before the card, verbatim. */
function termShare(items: MemoryItem[], terms: string[]): Map<string, number> {
  const contentText = (item: MemoryItem) =>
    (typeof item.content === "string" ? item.content : JSON.stringify(item.content)).toLowerCase();
  const share = new Map<string, number>();
  for (const item of items) {
    const body = contentText(item);
    const matched = terms.filter((t) => body.includes(t)).length;
    if (matched > 0) share.set(item.id, matched / terms.length);
  }
  return share;
}

/**
 * read.ts current before the card, verbatim: the match restated against the
 * projection read under the lock, `snapshot` the whole projection read
 * before the store's search (review of card GV3, finding 1: the oracle must
 * feed it the whole projection, as the read did).
 */
function current(
  searched: Match | undefined,
  snapshot: MemoryItem[],
  live: MemoryItem[],
  text: string | undefined,
): Match | undefined {
  if (!searched) return undefined;
  const before = new Map(snapshot.map((i) => [i.id, strictContentHash(i.content)]));
  const changed = live.filter((i) => before.get(i.id) !== strictContentHash(i.content));
  const stale = new Set(changed.map((i) => i.id));
  const terms = (text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const share = new Map([...searched.share].filter(([id]) => !stale.has(id)));
  for (const [id, s] of termShare(changed, terms)) share.set(id, s);
  const hits = searched.order.filter((id) => !searched.share.has(id) && !stale.has(id));
  return { order: [...hits, ...share.keys()], share };
}

/** The projection under the lock as the read used it before the card: whole, filtered by the rule. */
function wholeNow(
  db: Db,
  policy: Policy,
  actor: Actor,
  withheld: Withheld | undefined,
  snapshot: MemoryItem[],
): ReachNow {
  const projected = currentItems(db);
  const live = projected.filter(
    (i) => reachable(policy, actor, i) && (withheld === undefined || !withheld(actor, i)),
  );
  const byItem = new Map(projected.map((i) => [i.id, i]));
  return {
    live,
    outOfReach: projected.length - live.length,
    whole: (ids) =>
      new Map(ids.flatMap((id) => (byItem.has(id) ? [[id, byItem.get(id) as MemoryItem]] : []))),
    current: (id) => byItem.get(id),
    restate: (searched, text) => current(searched, snapshot, live, text),
  };
}

/**
 * The reach as the read made it before the card: the whole projection read
 * (the snapshot), filtered by the rule; matching's map of every reached
 * item's strict content hash; under the lock the whole projection read again.
 */
function scanReach(db: Db, policy: Policy, actor: Actor): Reach {
  const snapshot = currentItems(db);
  const items = snapshot.filter((i) => reachable(policy, actor, i));
  const held = new Map(items.map((i) => [i.id, strictContentHash(i.content)]));
  const byItem = new Map(snapshot.map((i) => [i.id, i]));
  return {
    items,
    contents: (ids) =>
      new Map(
        ids.flatMap((id) => {
          const i = byItem.get(id);
          return i === undefined ? [] : [[id, i.content] as const];
        }),
      ),
    hashOf: (id) => held.get(id),
    now: (withheld) => wholeNow(db, policy, actor, withheld, snapshot),
  };
}

/** Registers `reads` on `db` in place of the indexed reads (projection-seam.ts): the oracle's only entry. */
export function useProjectionReads(db: Db, reads: Partial<ProjectionReads>): void {
  PROJECTION_OVERRIDES.set(db, reads);
}

/** The unindexed reads: every one a scan of the projection or the log, as before the card. */
export const UNINDEXED: ProjectionReads = {
  reach: scanReach,
  // A read by id read the whole projection under the lock, and kept its item.
  one: (db, policy, actor, _id, withheld) => wholeNow(db, policy, actor, withheld, []),
  // Every projected item, as a budget check read them before the card (the
  // evaluator keeps its scope's and class's), and never null: the indexed
  // read's skip when the counts show nothing over budget is not the oracle's.
  retention: (db) => ({ items: currentItems(db), usage: usageScan(db) }),
  retired: retiredScan,
  head: headScan,
};

const text = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

/** The indexed projection's side state as stored, numbers as numbers on both backends. */
export function sideState(db: Db) {
  return {
    items: db
      .prepare(
        `SELECT id, status, scope, owner, class, valid_from, valid_to, ttl_expires, content_digest,
           retired_by, sensitivity, category, seq FROM items ORDER BY id`,
      )
      .all()
      .map((r) => ({
        id: String(r.id),
        status: String(r.status),
        scope: text(r.scope),
        owner: text(r.owner),
        class: text(r.class),
        valid_from: text(r.valid_from),
        valid_to: text(r.valid_to),
        ttl_expires: text(r.ttl_expires),
        content_digest: text(r.content_digest),
        retired_by: text(r.retired_by),
        sensitivity: text(r.sensitivity),
        category: text(r.category),
        seq: r.seq === null || r.seq === undefined ? null : Number(r.seq),
      })),
    grants: db
      .prepare("SELECT item_id, pos, holder, class, expires FROM item_grants ORDER BY item_id, pos")
      .all()
      .map((r) => ({
        item_id: String(r.item_id),
        pos: Number(r.pos),
        holder: String(r.holder),
        class: text(r.class),
        expires: text(r.expires),
      })),
    counts: db
      .prepare(
        "SELECT scope, class, status, sensitivity, category, n FROM item_counts ORDER BY scope, class, status, sensitivity, category",
      )
      .all()
      .map((r) => ({
        scope: String(r.scope),
        class: String(r.class),
        status: String(r.status),
        n: Number(r.n),
      })),
    reads: db
      .prepare("SELECT item_id, n FROM read_counts ORDER BY item_id")
      .all()
      .map((r) => ({ item_id: String(r.item_id), n: Number(r.n) })),
    head: (() => {
      const r = db
        .prepare(
          "SELECT seq, event_id, max_ts, withheld, items, digest_key, unkeyed FROM projection_head WHERE k = 0",
        )
        .get();
      return r === undefined
        ? null
        : {
            seq: Number(r.seq),
            event_id: String(r.event_id),
            max_ts: text(r.max_ts),
            withheld: Number(r.withheld),
            items: Number(r.items),
            digest_key: text(r.digest_key),
            unkeyed: Number(r.unkeyed),
          };
    })(),
    // Card GV4: the reach epoch, or null while the log holds no row.
    epoch: (() => {
      const r = db.prepare("SELECT seq FROM reach_epoch WHERE k = 0").get();
      return r === undefined ? null : Number(r.seq);
    })(),
  };
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The side state the log and the projection's bodies say the indexed
 * projection must hold, computed by scans, never from the side tables: each
 * column from its body, the digest from the opened content under the key the
 * head names (`digestKey`), the rule of each item's last change event, the
 * grants, the counts, the read counts from every read event and the head
 * from every event.
 */
export function expectedSideState(db: Db, digestKey: string | null) {
  const events = allEvents(db);
  const last = new Map<string, MemoryEvent>();
  for (const e of events)
    if (
      e.decision === "allow" &&
      e.item_id !== null &&
      ["write", "update", "promote", "retire", "evict"].includes(e.op)
    )
      last.set(e.item_id, e);
  const key = digestKey === null ? undefined : projectionKey(db, digestKey);
  const digest = (content: MemoryItem["content"]) => {
    const input = `engram.content-digest.v1\u0000${contentHash(content)}`;
    if (digestKey === null) return `sha256:${createHash("sha256").update(input).digest("hex")}`;
    if (key === undefined) return null;
    return `hmac-sha256:${digestKey}:${createHmac("sha256", key.key).update(input).digest("hex")}`;
  };
  const stored = db
    .prepare("SELECT id, body, seq FROM items ORDER BY id")
    .all()
    .map((r) => ({
      raw: JSON.parse(String(r.body)) as MemoryItem,
      opened: parseItem(db, r.body),
      seq: r.seq === null || r.seq === undefined ? null : Number(r.seq),
    }));
  const items = stored.map(({ raw, opened, seq }) => {
    const e = last.get(raw.id);
    return {
      id: raw.id,
      status: raw.status,
      scope: raw.scope,
      owner: raw.owner,
      class: raw.class,
      valid_from: raw.valid_from,
      valid_to: raw.valid_to,
      ttl_expires: raw.ttl === null ? null : addSeconds(raw.valid_from, raw.ttl),
      content_digest: digest(opened.content),
      retired_by: e && (e.op === "retire" || e.op === "evict") ? e.policy_id : null,
      sensitivity: raw.sensitivity ?? null,
      category: raw.category ?? null,
      seq,
    };
  });
  const grants = stored.flatMap(({ raw }) =>
    raw.grants.map((g, pos) => ({
      item_id: raw.id,
      pos,
      holder: g.to,
      class: g.class ?? null,
      expires: g.expires ?? null,
    })),
  );
  const groups = new Map<string, number>();
  for (const { raw } of stored) {
    const k = JSON.stringify([raw.scope, raw.class, raw.status]);
    groups.set(k, (groups.get(k) ?? 0) + 1);
  }
  const counts = [...groups]
    .map(([k, n]) => {
      const [scope, cls, status] = JSON.parse(k) as [string, string, string];
      return { scope, class: cls, status, n };
    })
    .sort((a, b) => cmp(a.scope, b.scope) || cmp(a.class, b.class) || cmp(a.status, b.status));
  const reads = [...usageScan(db).reads]
    .map(([item_id, n]) => ({ item_id, n }))
    .sort((a, b) => cmp(a.item_id, b.item_id));
  const h = headScan(db);
  const lastEvent = events.at(-1);
  const head =
    lastEvent === undefined && digestKey === null
      ? null
      : {
          seq: lastEvent?.seq ?? -1,
          event_id: lastEvent?.id ?? "",
          max_ts: h.max ?? null,
          withheld: h.withheld ? 1 : 0,
          items: stored.length,
          digest_key: digestKey,
          unkeyed: items.filter((i) => i.content_digest === null).length,
        };
  // Card GV4: the last allowed event of an op that can change reach, by a
  // list written here, not read from events.ts REACH_CHANGING.
  const reaching = events.filter(
    (e) =>
      e.decision === "allow" &&
      ["write", "update", "evict", "promote", "retire", "gate"].includes(e.op),
  );
  // -1 for a log of events none of which can; no row for an empty log.
  const epoch = events.length === 0 ? null : (reaching.at(-1)?.seq ?? -1);
  return { items, grants, counts, reads, head, epoch };
}
