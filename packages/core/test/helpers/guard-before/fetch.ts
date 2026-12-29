// Card GV59d1's oracle: the text index's fetch (plane/text-index.ts) as it stood at 1eaaf4626, before the card,
// its comments left out (they are in that commit) and its imports from src for
// everything the card did not change. The guard it gives resolves the asker's
// reach from its principal snapshot and reads every candidate whole.
// Frozen: test/property/guard-hits.test.ts holds src's guard to its answers,
// byte for byte. Never edited to follow src.
import type { Db } from "../../../src/db/db.ts";
import { instantKey, postingOf } from "../../../src/plane/text-index.ts";
import { compareTimestamps } from "../../../src/time.ts";

const ftsString = (posting: string) => `"${posting}"`;

export interface Fetched {
  id: string;
  hits: number;
  live: boolean;
  valid_from: string;
}

export function fetchOrder(a: Fetched, b: Fetched): number {
  const byCode = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
  return (
    Number(b.live) - Number(a.live) ||
    b.hits - a.hits ||
    compareTimestamps(b.valid_from, a.valid_from) ||
    byCode(a.id, b.id)
  );
}

const keySql = (x: string) =>
  `substr(${x}, 1, 19) || ltrim(rtrim(rtrim(substr(${x}, 20), 'Z'), '0'), '.')`;

export interface FetchTimes {
  at: string;
  validAt: string;
}

export interface FetchedRow extends Fetched {
  scope: string;
  class: string;
}

export function fetchStatement(
  db: Pick<Db, "dialect">,
  partitions: readonly string[],
  terms: readonly string[],
  limit: number,
  times: FetchTimes,
): { sql: string; params: (string | number)[] } | undefined {
  if (partitions.length === 0 || terms.length === 0) return undefined;
  const postings = partitions.flatMap((p) => terms.map((t) => postingOf(p, t)));
  const at = instantKey(times.at);
  const validAt = instantKey(times.validAt);
  if (db.dialect === "postgres") {
    const c = (x: string) => `${keySql(x)} COLLATE "C"`;
    return {
      sql: `SELECT h.item_id, h.hits, i.live, i.valid_from, i.scope, i.class FROM (
             SELECT p.item_id, count(*) AS hits FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS q(value)
             CROSS JOIN LATERAL (SELECT item_id FROM item_text WHERE posting = q.value COLLATE "C" OFFSET 0) p
             GROUP BY p.item_id) h
           CROSS JOIN LATERAL (SELECT CASE WHEN status = 'active'
               AND (ttl_expires IS NULL OR ${c("ttl_expires")} > CAST(? AS text) COLLATE "C")
               AND ${c("valid_from")} <= CAST(? AS text) COLLATE "C"
               AND (valid_to IS NULL OR ${c("valid_to")} > CAST(? AS text) COLLATE "C")
               THEN 1 ELSE 0 END AS live, valid_from, ${keySql("valid_from")} AS from_key, scope, class
             FROM items WHERE id = h.item_id OFFSET 0) i
           ORDER BY i.live DESC, h.hits DESC, i.from_key COLLATE "C" DESC, h.item_id LIMIT ?`,
      params: [JSON.stringify(postings), at, validAt, validAt, limit],
    };
  }
  return {
    sql: `SELECT h.item_id, h.hits, i.valid_from, i.scope, i.class,
           CASE WHEN i.status = 'active'
             AND (i.ttl_expires IS NULL OR ${keySql("i.ttl_expires")} > ?)
             AND ${keySql("i.valid_from")} <= ?
             AND (i.valid_to IS NULL OR ${keySql("i.valid_to")} > ?)
             THEN 1 ELSE 0 END AS live
         FROM (SELECT r.item_id, count(*) AS hits FROM json_each(?) AS q
           JOIN item_text ON item_text MATCH q.value JOIN item_text_rows r ON r.n = item_text.rowid
           GROUP BY r.item_id) h
         JOIN items i ON i.id = h.item_id
         ORDER BY live DESC, h.hits DESC, ${keySql("i.valid_from")} DESC, h.item_id LIMIT ?`,
    params: [at, validAt, validAt, JSON.stringify(postings.map(ftsString)), limit],
  };
}

export function fetchIndexed(
  db: Db,
  partitions: readonly string[],
  terms: readonly string[],
  limit: number,
  times: FetchTimes,
): FetchedRow[] {
  const statement = fetchStatement(db, partitions, terms, limit, times);
  if (statement === undefined) return [];
  return db
    .prepare(statement.sql)
    .all(...statement.params)
    .map((r) => ({
      id: String(r.item_id),
      hits: Number(r.hits),
      live: Number(r.live) === 1 || r.live === true,
      valid_from: String(r.valid_from),
      scope: String(r.scope),
      class: String(r.class),
    }));
}
