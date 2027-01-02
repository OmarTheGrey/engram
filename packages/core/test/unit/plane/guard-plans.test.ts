// Card GV3's review, finding 2: every statement a read and a write run (the
// guard path) is planned as an index seek, never a full scan of the items,
// the events, the grant index, the read counts or the explanations, on
// SQLite and on embedded Postgres, at a few thousand items, before and after
// the backend gathers statistics (ANALYZE). A count of rows returned cannot
// see a scan that returns little; the plan does.
//
// GUARD_PATH lists every statement those calls prepare, in one place: a
// statement a change adds to the path fails this test until it is listed
// here, and so planned and checked; one listed and no longer run fails too.
// A list of ids or values (`IN (?, ?, ...)`, `VALUES (?, ?), (?, ?)`) is
// written as one; a statement one backend alone runs starts with its name
// (`postgres: `).
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { type Db, forwardSnapshot, type Param, type Statement } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { rewritePlaceholders } from "../../../src/db/postgres.ts";
import { appendEvent } from "../../../src/events.ts";
import { batchStats } from "../../../src/plane/batch.ts";
import { syncBeforeRead } from "../../../src/plane/before-read.ts";
import { principalStats, setPrincipalCarry } from "../../../src/plane/principal.ts";
import { twinEvidence } from "../../../src/plane/twin.ts";
import { insertWithhold } from "../../../src/plane/withhold-table.ts";
import { createPlane } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { analyse, type Backend, forEachBackend } from "../../db/backends.ts";

const POLICY = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
/** The twin profile with a team's semantic budget of `budget`, so a write or a sweep there evicts (card GV49). */
const tightTo = (budget: number) => ({
  ...POLICY,
  retention: POLICY.retention.map((r) =>
    r.scope === "team" && r.class === "semantic" ? { ...r, budget } : r,
  ),
});
const TEAMS = 30;
const PER_TEAM = 100;
const PERSONS = 30;
const PER_PERSON = 10;
const READS = 600;
const AT = "2026-11-02T09:00:00Z";
const uuid = (n: number) => `01960000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const READER: Actor = {
  id: "person:p3",
  level: "person",
  memberships: ["person:p3", "team:t3"],
  source: "user",
};
/** Reaches only what grants name. */
const GRANTEE: Actor = {
  id: "person:g1",
  level: "person",
  memberships: ["person:g1"],
  source: "user",
};

function item(n: number, scope: string, owner: string, over: Partial<MemoryItem> = {}): MemoryItem {
  return {
    id: uuid(n),
    class: "semantic",
    scope,
    owner,
    content: `note ${n} about release ${n % 17}`,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: owner },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: n % 7 === 0 ? 86_400 * 400 : null,
    // A grant on every item, to one of 300 holders, and on every tenth to a
    // grantee of five, so the grant index is as large as the projection.
    grants: [
      {
        to: `person:h${n % 300}`,
        class: "semantic",
        mode: "read",
        expires: "2027-06-01T00:00:00Z",
      },
      ...(n % 10 === 0
        ? [
            {
              to: `person:g${n % 5}`,
              class: "semantic" as const,
              mode: "read" as const,
              expires: "2027-06-01T00:00:00Z",
            },
          ]
        : []),
    ],
    version: 1,
    lineage: [],
    status: n % 13 === 0 ? "retired" : "active",
    store_ref: null,
    schema_version: 1,
    ...over,
  } as MemoryItem;
}

/** A log of TEAMS x PER_TEAM team items, PERSONS x PER_PERSON person items and READS read events, appended as the plane appends. */
function seeded(db: Db): void {
  migrate(db);
  let seq = 0;
  const append = (e: Parameters<typeof appendEvent>[1]) => appendEvent(db, e);
  db.transaction(() => {
    const ids: string[] = [];
    const write = (it: MemoryItem) => {
      ids.push(it.id);
      append({
        id: uuid(1_000_000 + seq++),
        ts: "2026-11-01T09:00:00Z",
        op: "write",
        item_id: it.id,
        actor: it.owner,
        scope_from: null,
        scope_to: it.scope,
        decision: "allow",
        reason: "seeded",
        policy_id: "seed/write",
        item: it,
        schema_version: 1,
      });
    };
    let n = 0;
    for (let t = 0; t < TEAMS; t++)
      for (let i = 0; i < PER_TEAM; i++) write(item(n++, `team:t${t}`, `person:p${i % PERSONS}`));
    for (let p = 0; p < PERSONS; p++)
      for (let i = 0; i < PER_PERSON; i++) write(item(n++, `person:p${p}`, `person:p${p}`));
    // Card GV8: withholds of 1,000 persons who hold no item, three each, so
    // the withholds table is large enough for a scan of it to show in a plan.
    for (let p = 0; p < 1_000; p++)
      for (let k = 0; k < 3; k++)
        insertWithhold(db, {
          id: uuid(2_000_000 + p * 3 + k),
          person: `person:w${p}`,
          target: "item",
          item_id: uuid(3_000_000 + p * 3 + k),
          level: "private",
          set_by: `person:w${p}`,
          set_at: "2026-11-01T09:00:00Z",
          set_seq: 0,
          agent: false,
        });
    for (let r = 0; r < READS; r++)
      append({
        id: uuid(1_000_000 + seq++),
        ts: "2026-11-01T10:00:00Z",
        op: "read",
        item_id: null,
        actor: READER.id,
        scope_from: null,
        scope_to: null,
        decision: "allow",
        reason: "seeded",
        policy_id: "seed/read",
        item_ids: [ids[r % ids.length] as string, ids[(r * 7) % ids.length] as string],
        schema_version: 1,
      });
  });
}

/** A Db that records each statement prepared, with the parameters of its first run. */
function recording(db: Db) {
  const seen = new Map<string, Param[]>();
  const note = (sql: string, params: Param[]) => {
    if (!seen.has(sql)) seen.set(sql, params);
  };
  const wrapped: Db = {
    dialect: db.dialect,
    exec: (sql) => db.exec(sql),
    transaction: (fn, options) => db.transaction(fn, options),
    // Card GV6: a batch's decision runs in the backend's read snapshot.
    ...forwardSnapshot(db),
    close: () => db.close(),
    prepare(sql): Statement {
      const s = db.prepare(sql);
      return {
        run: (...p) => {
          note(sql, p);
          return s.run(...p);
        },
        get: (...p) => {
          note(sql, p);
          return s.get(...p);
        },
        all: (...p) => {
          note(sql, p);
          return s.all(...p);
        },
      };
    },
  };
  return { db: wrapped, seen };
}

/** A statement's text with lists of marks written as one, and spacing as one space. */
export function shape(sql: string): string {
  return sql
    .replace(/\s+/g, " ")
    .replace(/\(\?(, \?)+\)/g, "(?)")
    .replace(/\(\?\)(, \(\?\))+/g, "(?)")
    .replace(/\(\?, \?\)(, \(\?, \?\))+/g, "(?, ?)")
    .trim();
}

/**
 * Every statement a read (with text, without, by id, a guard's, a guard's over
 * an external retriever's ids) and a write
 * (allowed, denied) prepares on this log, by shape. Add a statement here when
 * a change puts it on the path; this test then plans it.
 */
const GUARD_PATH: readonly string[] = [
  "SELECT coalesce(max(seq), -1) AS seq FROM events",
  // Card GV51: the reach's two parts by their two seeks (items.ts columnRows
  // and grantedRows), merged in id order, so a scope's rows can be shared.
  "SELECT id, scope, owner, class, status, sensitivity, category FROM items WHERE scope IN (?) ORDER BY id",
  "sqlite: SELECT i.id, i.body FROM item_grants g JOIN items i ON i.id = g.item_id AND g.holder IN (?) WHERE i.scope NOT IN (?) ORDER BY i.id",
  "postgres: SELECT i.id, i.body FROM (VALUES (?)) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder OFFSET 0) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope NOT IN (?) ORDER BY i.id",
  // Card GV51 with card GV8's narrowing: the granted rows in the scopes of
  // the withheld persons the asker reaches only through grants.
  "sqlite: SELECT i.id, i.body FROM item_grants g JOIN items i ON i.id = g.item_id AND g.holder IN (?) WHERE i.scope IN (?) ORDER BY i.id",
  "postgres: SELECT i.id, i.body FROM (VALUES (?)) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder OFFSET 0) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope IN (?) ORDER BY i.id",
  // Card GV51: a carry's check of the shell's head event and the epoch's.
  "SELECT seq, id, op, decision FROM events WHERE seq IN (?)",
  "sqlite: SELECT (SELECT coalesce(sum(n), 0) FROM item_counts WHERE scope IN (?)) + (SELECT count(DISTINCT i.id) FROM item_grants g JOIN items i ON i.id = g.item_id AND g.holder IN (?) WHERE i.scope NOT IN (?)) AS n",
  'postgres: SELECT (SELECT coalesce(sum(n), 0) FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS s(value) CROSS JOIN LATERAL (SELECT scope, class, sensitivity, category, n FROM item_counts WHERE scope = s.value COLLATE "C" OFFSET 0) c WHERE true) + (SELECT count(DISTINCT i.id) FROM (VALUES (?)) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder OFFSET 0) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope NOT IN (?)) AS n',
  "postgres: WITH held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT value AS person FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value)) keeper CROSS JOIN LATERAL (SELECT person, target, item_id, facet, until FROM withholds WHERE person = keeper.person COLLATE \"C\" OFFSET 0) w WHERE w.person <> CAST(? AS text) COLLATE \"C\" AND (w.until IS NULL OR (CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\")), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT (SELECT coalesce(sum(n), 0) FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS s(value) CROSS JOIN LATERAL (SELECT scope, class, sensitivity, category, n FROM item_counts WHERE scope = s.value COLLATE \"C\" OFFSET 0) c WHERE true) - (SELECT count(*) FROM ( SELECT i.id FROM held keeps CROSS JOIN LATERAL (SELECT * FROM items WHERE id = keeps.item_id OFFSET 0) i WHERE keeps.target = 'item' AND i.owner = keeps.person AND i.scope = keeps.person UNION SELECT i.id FROM (SELECT DISTINCT person FROM held WHERE target <> 'item') keeper CROSS JOIN LATERAL (SELECT * FROM items WHERE owner = keeper.person AND scope = keeper.person OFFSET 0) i WHERE NOT (1 = 1 AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(CAST(CAST(replace(replace(i.body, '\\\\', '~~'), '\\u', '~u') AS json) -> 'content' -> 'facet' AS text), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))))) k) AS n",
  'postgres: SELECT scope, class, sensitivity, category FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS s(value) CROSS JOIN LATERAL (SELECT scope, class, sensitivity, category, n FROM item_counts WHERE scope = s.value COLLATE "C" OFFSET 0) c WHERE true ORDER BY scope, class, sensitivity, category',
  "postgres: SELECT ((SELECT coalesce(sum(n), 0) FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS s(value) CROSS JOIN LATERAL (SELECT scope, class, sensitivity, category, n FROM item_counts WHERE scope = s.value COLLATE \"C\" OFFSET 0) c WHERE true AND (split_part(scope, ':', 1) || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))) + (SELECT count(*) FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS s(value) CROSS JOIN LATERAL (SELECT scope, class, sensitivity, category FROM items WHERE scope = s.value COLLATE \"C\" AND owner = CAST(? AS text) COLLATE \"C\" OFFSET 0) i WHERE true AND NOT (split_part(scope, ':', 1) || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)))) + (SELECT count(DISTINCT i.id) FROM (VALUES (?)) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder OFFSET 0) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope NOT IN (?) AND (i.owner = ? OR (split_part(i.scope, ':', 1) || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)))) AS n",
  "postgres: WITH held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT value AS person FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value)) keeper CROSS JOIN LATERAL (SELECT person, target, item_id, facet, until FROM withholds WHERE person = keeper.person COLLATE \"C\" OFFSET 0) w WHERE w.person <> CAST(? AS text) COLLATE \"C\" AND (w.until IS NULL OR (CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\")), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT ((SELECT coalesce(sum(n), 0) FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS s(value) CROSS JOIN LATERAL (SELECT scope, class, sensitivity, category, n FROM item_counts WHERE scope = s.value COLLATE \"C\" OFFSET 0) c WHERE true AND (split_part(scope, ':', 1) || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))) + (SELECT count(*) FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS s(value) CROSS JOIN LATERAL (SELECT scope, class, sensitivity, category FROM items WHERE scope = s.value COLLATE \"C\" AND owner = CAST(? AS text) COLLATE \"C\" OFFSET 0) i WHERE true AND NOT (split_part(scope, ':', 1) || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)))) - (SELECT count(*) FROM ( SELECT i.id FROM held keeps CROSS JOIN LATERAL (SELECT * FROM items WHERE id = keeps.item_id OFFSET 0) i WHERE keeps.target = 'item' AND i.owner = keeps.person AND i.scope = keeps.person AND (i.owner = ? OR (split_part(i.scope, ':', 1) || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))) UNION SELECT i.id FROM (SELECT DISTINCT person FROM held WHERE target <> 'item') keeper CROSS JOIN LATERAL (SELECT * FROM items WHERE owner = keeper.person AND scope = keeper.person OFFSET 0) i WHERE NOT (1 = 1 AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(CAST(CAST(replace(replace(i.body, '\\\\', '~~'), '\\u', '~u') AS json) -> 'content' -> 'facet' AS text), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet'))))) AND (i.owner = ? OR (split_part(i.scope, ':', 1) || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)))) k) AS n",
  "postgres: SELECT scope, class, sensitivity, category FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS s(value) CROSS JOIN LATERAL (SELECT scope, class, sensitivity, category, n FROM item_counts WHERE scope = s.value COLLATE \"C\" OFFSET 0) c WHERE true AND (split_part(scope, ':', 1) || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) ORDER BY scope, class, sensitivity, category",
  "SELECT h.seq, h.event_id, h.max_ts, h.withheld, e.id AS at_seq FROM projection_head h LEFT JOIN events e ON e.seq = h.seq WHERE h.k = 0",
  "SELECT seq, id, body FROM events WHERE seq \u003e ? ORDER BY seq",
  "SELECT seq, item_id FROM events WHERE seq \u003e ? ORDER BY seq LIMIT 500",
  "SELECT items FROM projection_head WHERE k = 0",
  "SELECT coalesce(max(seq) + 1, 0) AS seq FROM events",
  "INSERT INTO events (seq, id, op, item_id, actor, scope_from, scope_to, decision, body) VALUES (?)",
  "SELECT * FROM projection_head WHERE k = 0",
  "INSERT INTO projection_head (k, seq, event_id, max_ts, withheld, items, digest_key, unkeyed, approvals, timeline) VALUES (0, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (k) DO UPDATE SET seq = excluded.seq, event_id = excluded.event_id, max_ts = excluded.max_ts, withheld = excluded.withheld, items = excluded.items, digest_key = excluded.digest_key, unkeyed = excluded.unkeyed, approvals = excluded.approvals, timeline = excluded.timeline",
  // Card GV59d4: an event that names a scope, added to the timeline's tables by an append that writes the head row above.
  "INSERT INTO timeline_totals (scope, day, side, other, op, decision, policy_id, actor, kind, n) VALUES (?) ON CONFLICT (scope, day, side, other, op, decision, policy_id, actor, kind) DO UPDATE SET n = timeline_totals.n + excluded.n",
  "INSERT INTO timeline_apart (scope, item_id, carried) VALUES (?) ON CONFLICT (scope, item_id) DO UPDATE SET carried = excluded.carried WHERE timeline_apart.carried < excluded.carried",
  "INSERT INTO timeline_lanes (lane, seq) VALUES (?) ON CONFLICT (lane, seq) DO NOTHING",
  "sqlite: SELECT id, body FROM items WHERE id IN (SELECT value FROM json_each(?))",
  "sqlite: SELECT id, seq, body FROM items WHERE id IN (SELECT value FROM json_each(?))",
  "sqlite: INSERT INTO read_counts (item_id, n) SELECT v.value, count(*) FROM (SELECT value FROM json_each(?)) AS v WHERE true GROUP BY v.value ON CONFLICT (item_id) DO UPDATE SET n = read_counts.n + excluded.n",
  'postgres: SELECT i.id, i.body FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value) CROSS JOIN LATERAL (SELECT id, body FROM items WHERE id = t.value COLLATE "C" OFFSET 0) i',
  'postgres: SELECT i.id, i.seq, i.body FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value) CROSS JOIN LATERAL (SELECT id, seq, body FROM items WHERE id = t.value COLLATE "C" OFFSET 0) i',
  "postgres: INSERT INTO read_counts (item_id, n) SELECT v.value, count(*) FROM (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) AS v WHERE true GROUP BY v.value ON CONFLICT (item_id) DO UPDATE SET n = read_counts.n + excluded.n",
  "INSERT INTO explanations (read_id, rank, item_id, body) VALUES (?)",
  "SELECT body FROM items WHERE id = ?",
  "SELECT body FROM events WHERE scope_from = ? AND op IN (\u0027retire\u0027, \u0027gate\u0027) AND item_id IS NULL AND decision = \u0027allow\u0027 ORDER BY seq",
  "SELECT body FROM events WHERE item_id = ? ORDER BY seq",
  "SELECT body FROM events WHERE item_id = ? AND seq \u003e ? AND op IN (\u0027write\u0027, \u0027update\u0027, \u0027promote\u0027, \u0027retire\u0027, \u0027evict\u0027)",
  "SELECT body FROM items WHERE store_adapter = ? AND store_key = ? ORDER BY seq DESC NULLS LAST",
  "SELECT body, content_digest FROM items WHERE id = ?",
  "INSERT INTO items (id, status, body, store_adapter, store_key, seq, scope, owner, class, valid_from, valid_to, ttl_expires, content_digest, retired_by, sensitivity, category) VALUES (?) ON CONFLICT (id) DO UPDATE SET status = excluded.status, body = excluded.body, store_adapter = excluded.store_adapter, store_key = excluded.store_key, seq = excluded.seq, scope = excluded.scope, owner = excluded.owner, class = excluded.class, valid_from = excluded.valid_from, valid_to = excluded.valid_to, ttl_expires = excluded.ttl_expires, content_digest = excluded.content_digest, retired_by = excluded.retired_by, sensitivity = excluded.sensitivity, category = excluded.category",
  "INSERT INTO item_counts (scope, class, status, sensitivity, category, n) VALUES (?) ON CONFLICT (scope, class, status, sensitivity, category) DO UPDATE SET n = item_counts.n + excluded.n",
  "SELECT sum(n) AS n FROM item_counts WHERE scope = ? AND class = ? AND status = \u0027active\u0027 HAVING count(*) \u003e 0",
  // Card GV59d3: whether a sweep has anything past its ttl, by the scope index.
  "sqlite: SELECT id FROM items WHERE scope = ? AND status <> \u0027retired\u0027 AND (substr(ttl_expires, 1, 19) <= ? OR (class = ? AND substr(valid_from, 1, 19) <= ?)) LIMIT 1",
  "sqlite: SELECT id FROM items WHERE scope = ? AND status <> \u0027retired\u0027 AND (substr(ttl_expires, 1, 19) <= ?) LIMIT 1",
  'postgres: SELECT id FROM items WHERE scope = ? AND status <> \'retired\' AND (substr(ttl_expires, 1, 19) COLLATE "C" <= ? OR (class = ? AND substr(valid_from, 1, 19) COLLATE "C" <= ?)) LIMIT 1',
  "postgres: SELECT id FROM items WHERE scope = ? AND status <> 'retired' AND (substr(ttl_expires, 1, 19) COLLATE \"C\" <= ?) LIMIT 1",
  "SELECT seq, id, body FROM events WHERE item_id = ? AND decision = \u0027allow\u0027 AND op IN (\u0027write\u0027, \u0027promote\u0027) ORDER BY seq",
  "SELECT id, status, retired_by, content_digest, NULL AS body FROM items WHERE scope = ? AND content_digest IN (?) UNION ALL SELECT id, status, retired_by, content_digest, body FROM items WHERE scope = ? AND content_digest IS NULL ORDER BY id",
  // Card GV4: the reach key (plane/principal.ts REACH_KEY_SQL), and the reach
  // epoch written by an append that can change reach.
  // Card GV50, item 3: with the epoch event's identity, its chain hash by the
  // chain's unique seq, else its id by the events' primary key.
  "SELECT (SELECT seq FROM reach_epoch WHERE k = 0) AS epoch, (SELECT coalesce(max(seq), -1) FROM events) AS head, (SELECT coalesce((SELECT c.hash FROM chain c WHERE c.seq = r.seq AND c.kind = \u0027event\u0027), (SELECT e.id FROM events e WHERE e.seq = r.seq)) FROM reach_epoch r WHERE r.k = 0) AS ident, (SELECT gen FROM reach_epoch WHERE k = 0) AS gen, (SELECT h.id FROM events h WHERE h.seq = (SELECT max(seq) FROM events)) AS head_id",
  "INSERT INTO reach_epoch (k, seq) VALUES (0, ?) ON CONFLICT (k) DO UPDATE SET seq = excluded.seq",
  // Card GV6: a batch's commit checks that no event but reads appended since
  // its snapshot's head (plane/batch.ts NOT_A_READ_SINCE_SQL).
  "SELECT seq FROM events WHERE seq \u003e ? AND op \u003c\u003e \u0027read\u0027 ORDER BY seq LIMIT 1",
  // Card GV5: the text index, kept by every write and asked by a guard on it.
  // Card GV59d1: what a guard on the text index reaches beside its hits, counted without its granted
  // items (read by the grant index above), and the ids its returned items' lineages name.
  // Card GV7: the fetch orders by liveness at the guard's times and valid_from as an instant. Card GV59d1:
  // with the columns the filter and the rank read, and the confidence the body holds.
  "sqlite: INSERT INTO item_text_rows (item_id, scope, sealed) VALUES (?) RETURNING n",
  "sqlite: INSERT INTO item_text (rowid, terms) VALUES (?)",
  "sqlite: DELETE FROM item_text WHERE rowid = ?",
  "sqlite: UPDATE item_text_rows SET scope = ?, sealed = ? WHERE item_id = ? RETURNING n",
  "postgres: INSERT INTO item_text_rows (item_id, scope, sealed) VALUES (?) ON CONFLICT (item_id) DO UPDATE SET scope = excluded.scope, sealed = excluded.sealed",
  "postgres: DELETE FROM item_text WHERE item_id = ?",
  "postgres: INSERT INTO item_text (posting, item_id) SELECT t.value, CAST(? AS text) FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)",
  // Card GV49: withholds, narrowed reads and a twin's ask, the store's sweep
  // and adoption, and a scope over its budget.
  // Card GV59d2: a rewrite keeps a digest of what it replaces; a handle looks once for the queue's tables.
  "INSERT INTO former_contents (seq, own, item_id, scope, digest, sealed) VALUES (?) ON CONFLICT (item_id, seq, own) DO NOTHING",
  "sqlite: SELECT count(*) AS n FROM sqlite_master WHERE type = \u0027table\u0027 AND name = \u0027approval_events\u0027",
  "postgres: SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = \u0027approval_events\u0027",
  "sqlite: SELECT count(*) AS n FROM sqlite_master WHERE type = \u0027table\u0027 AND name = \u0027withholds\u0027",
  "sqlite: SELECT count(*) AS n FROM sqlite_master WHERE type = \u0027table\u0027 AND name = ?",
  "postgres: SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = \u0027withholds\u0027",
  "postgres: SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = ?",
  "SELECT id, person, target, item_id, facet, level, until, set_by, set_at, set_seq, agent FROM withholds WHERE person = ? ORDER BY set_seq",
  "INSERT INTO withholds (id, person, target, item_id, facet, level, until, set_by, set_at, set_seq, agent) VALUES (?)",
  "SELECT 1 AS k FROM digest_keys LIMIT 1",
  "SELECT body FROM items WHERE scope = ? ORDER BY id",
  "SELECT seq, body FROM events WHERE scope_from = ? AND op = \u0027retire\u0027 AND seq \u003e ? ORDER BY seq",
  "sqlite: SELECT i.id, i.body, i.seq, r.n FROM items i LEFT JOIN read_counts r ON r.item_id = i.id WHERE i.scope = ? ORDER BY i.id",
  "sqlite: SELECT i.id, i.body, i.seq, r.n FROM items i LEFT JOIN read_counts r ON r.item_id = i.id WHERE i.scope = ? AND i.class = ? ORDER BY i.id",
  "postgres: SELECT i.id, i.body, i.seq, r.n FROM items i LEFT JOIN LATERAL (SELECT n FROM read_counts WHERE item_id = i.id OFFSET 0) r ON true WHERE i.scope = ? ORDER BY i.id",
  "postgres: SELECT i.id, i.body, i.seq, r.n FROM items i LEFT JOIN LATERAL (SELECT n FROM read_counts WHERE item_id = i.id OFFSET 0) r ON true WHERE i.scope = ? AND i.class = ? ORDER BY i.id",
  "UPDATE items SET status = ?, body = ?, seq = ?, retired_by = ? WHERE id = ?",
  "DELETE FROM item_counts WHERE scope = ? AND class = ? AND status = ? AND sensitivity = ? AND category = ? AND n \u003c= 0",
  // Card GV8: the withhold rows of the persons a reader's reach touches (card
  // GV52, rows 12 and 32), never the whole table; the reach narrowed to the
  // withheld persons' scopes when a read by id or a guard over candidates
  // counts what they take (card GV51: by the reach's two seeks, listed
  // above); and an id a lineage names, sought within reach.
  "sqlite: SELECT w.id, w.person, w.target, w.item_id, w.facet, w.level, w.until, w.set_by, w.set_at, w.set_seq, w.agent FROM json_each(?) AS t CROSS JOIN withholds AS w ON w.person = t.value UNION SELECT w.id, w.person, w.target, w.item_id, w.facet, w.level, w.until, w.set_by, w.set_at, w.set_seq, w.agent FROM (SELECT DISTINCT i.scope FROM item_grants g JOIN items i ON i.id = g.item_id WHERE g.holder IN (SELECT value FROM json_each(?))) AS s CROSS JOIN withholds AS w ON w.person = s.scope WHERE w.target <> 'item' OR EXISTS (SELECT 1 FROM item_grants x WHERE x.item_id = w.item_id AND x.holder IN (SELECT value FROM json_each(?))) UNION SELECT id, person, target, item_id, facet, level, until, set_by, set_at, set_seq, agent FROM withholds WHERE person = ? AND target = 'pause' ORDER BY set_seq",
  "sqlite: SELECT body FROM items WHERE id = ? AND (scope IN (SELECT value FROM json_each(?)) OR EXISTS (SELECT 1 FROM item_grants g WHERE g.item_id = items.id AND g.holder IN (SELECT value FROM json_each(?))))",
  "postgres: SELECT w.id, w.person, w.target, w.item_id, w.facet, w.level, w.until, w.set_by, w.set_at, w.set_seq, w.agent FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value) CROSS JOIN LATERAL (SELECT id, person, target, item_id, facet, level, until, set_by, set_at, set_seq, agent FROM withholds WHERE person = t.value COLLATE \"C\" OFFSET 0) w UNION SELECT w.id, w.person, w.target, w.item_id, w.facet, w.level, w.until, w.set_by, w.set_at, w.set_seq, w.agent FROM (SELECT DISTINCT i.scope FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder OFFSET 0) g CROSS JOIN LATERAL (SELECT scope FROM items WHERE id = g.item_id OFFSET 0) i) s CROSS JOIN LATERAL (SELECT id, person, target, item_id, facet, level, until, set_by, set_at, set_seq, agent FROM withholds WHERE person = s.scope COLLATE \"C\" OFFSET 0) w WHERE w.target <> 'item' OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS x(holder) CROSS JOIN LATERAL (SELECT 1 FROM item_grants WHERE holder = x.holder AND item_id = w.item_id OFFSET 0) y) UNION SELECT id, person, target, item_id, facet, level, until, set_by, set_at, set_seq, agent FROM withholds WHERE person = ? AND target = 'pause' ORDER BY set_seq",
  "postgres: SELECT body FROM items WHERE id = ? AND (scope IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) OR EXISTS (SELECT 1 FROM item_grants g WHERE g.item_id = items.id AND g.holder IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))))",
  // Card GV10: under clearance, the reach and its counts carry the clearance
  // condition (items.ts clearCond), a residual on rows the scope or grant
  // index sought.
  "sqlite: SELECT id, scope, owner, class, status, sensitivity, category FROM items WHERE scope IN (?) AND (owner = ? OR (CASE WHEN instr(scope, ':') = 0 THEN scope ELSE substr(scope, 1, instr(scope, ':') - 1) END || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) IN (SELECT value FROM json_each(?))) ORDER BY id",
  "sqlite: SELECT i.id, i.body FROM item_grants g JOIN items i ON i.id = g.item_id AND g.holder IN (?) WHERE i.scope NOT IN (?) AND (i.owner = ? OR (CASE WHEN instr(i.scope, ':') = 0 THEN i.scope ELSE substr(i.scope, 1, instr(i.scope, ':') - 1) END || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) IN (SELECT value FROM json_each(?))) ORDER BY i.id",
  "postgres: SELECT id, scope, owner, class, status, sensitivity, category FROM items WHERE scope IN (?) AND (owner = ? OR (split_part(scope, ':', 1) || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))) ORDER BY id",
  "postgres: SELECT i.id, i.body FROM (VALUES (?)) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder OFFSET 0) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope NOT IN (?) AND (i.owner = ? OR (split_part(i.scope, ':', 1) || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))) ORDER BY i.id",
  // Card GV10 after card GV51: a guard on the text index reads the partitions its
  // readable scopes hold from item_counts, and its asker's own items by the owner index.
  "sqlite: SELECT scope, class, sensitivity, category FROM item_counts WHERE scope IN (?) ORDER BY scope, class, sensitivity, category",
  "sqlite: SELECT scope, class, sensitivity, category FROM item_counts WHERE scope IN (?) AND (CASE WHEN instr(scope, ':') = 0 THEN scope ELSE substr(scope, 1, instr(scope, ':') - 1) END || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) IN (SELECT value FROM json_each(?)) ORDER BY scope, class, sensitivity, category",
  "sqlite: SELECT ((SELECT coalesce(sum(n), 0) FROM item_counts WHERE scope IN (?) AND (CASE WHEN instr(scope, ':') = 0 THEN scope ELSE substr(scope, 1, instr(scope, ':') - 1) END || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) IN (SELECT value FROM json_each(?))) + (SELECT count(*) FROM items WHERE owner = ? AND scope IN (?) AND NOT (CASE WHEN instr(scope, ':') = 0 THEN scope ELSE substr(scope, 1, instr(scope, ':') - 1) END || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) IN (SELECT value FROM json_each(?)))) + (SELECT count(DISTINCT i.id) FROM item_grants g JOIN items i ON i.id = g.item_id AND g.holder IN (?) WHERE i.scope NOT IN (?) AND (i.owner = ? OR (CASE WHEN instr(i.scope, ':') = 0 THEN i.scope ELSE substr(i.scope, 1, instr(i.scope, ':') - 1) END || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) IN (SELECT value FROM json_each(?)))) AS n",
  // Card GV34: a guard naming an audience: the items outside the scopes every
  // member reads that a witness is granted and the asker reaches; the count
  // of what is reached, from item_counts over the scopes all read and from
  // the grant index where only the asker does not; and a recipient's own
  // items above the lowest clearance, by the owner index.
  "sqlite: SELECT i.id, i.body FROM json_each(?) AS h CROSS JOIN item_grants AS g ON g.holder = h.value CROSS JOIN items AS i ON i.id = g.item_id WHERE i.scope NOT IN (SELECT value FROM json_each(?)) AND (i.scope IN (SELECT value FROM json_each(?)) OR EXISTS (SELECT 1 FROM item_grants x WHERE x.item_id = i.id AND x.holder IN (SELECT value FROM json_each(?)))) ORDER BY i.id",
  "SELECT coalesce(sum(n), 0) AS n FROM item_counts WHERE scope IN (?)",
  "sqlite: SELECT count(DISTINCT i.id) AS n FROM item_grants g JOIN items i ON i.id = g.item_id AND g.holder IN (?) WHERE i.scope IN (?)",
  "sqlite: SELECT i.id, i.body FROM json_each(?) AS h CROSS JOIN item_grants AS g ON g.holder = h.value CROSS JOIN items AS i ON i.id = g.item_id WHERE i.scope NOT IN (SELECT value FROM json_each(?)) AND (i.scope IN (SELECT value FROM json_each(?)) OR EXISTS (SELECT 1 FROM item_grants x WHERE x.item_id = i.id AND x.holder IN (SELECT value FROM json_each(?)))) AND (i.owner = ? OR (CASE WHEN instr(i.scope, ':') = 0 THEN i.scope ELSE substr(i.scope, 1, instr(i.scope, ':') - 1) END || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) IN (SELECT value FROM json_each(?))) ORDER BY i.id",
  "sqlite: SELECT id, scope, owner, class, status, sensitivity, category FROM items WHERE owner IN (?) AND scope IN (SELECT value FROM json_each(?)) AND NOT (CASE WHEN instr(scope, ':') = 0 THEN scope ELSE substr(scope, 1, instr(scope, ':') - 1) END || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) IN (SELECT value FROM json_each(?)) AND (scope IN (SELECT value FROM json_each(?)) OR EXISTS (SELECT 1 FROM item_grants x WHERE x.item_id = items.id AND x.holder IN (SELECT value FROM json_each(?)))) AND (owner = ? OR (CASE WHEN instr(scope, ':') = 0 THEN scope ELSE substr(scope, 1, instr(scope, ':') - 1) END || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) IN (SELECT value FROM json_each(?))) ORDER BY id",
  "sqlite: SELECT coalesce(sum(n), 0) AS n FROM item_counts WHERE scope IN (?) AND (CASE WHEN instr(scope, ':') = 0 THEN scope ELSE substr(scope, 1, instr(scope, ':') - 1) END || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) IN (SELECT value FROM json_each(?))",
  "sqlite: SELECT count(DISTINCT i.id) AS n FROM item_grants g JOIN items i ON i.id = g.item_id AND g.holder IN (?) WHERE i.scope IN (?) AND (CASE WHEN instr(i.scope, ':') = 0 THEN i.scope ELSE substr(i.scope, 1, instr(i.scope, ':') - 1) END || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) IN (SELECT value FROM json_each(?))",
  'postgres: SELECT i.id, i.body FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder COLLATE "C" OFFSET 0) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope NOT IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) AND (i.scope IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS x(holder) CROSS JOIN LATERAL (SELECT 1 FROM item_grants WHERE holder = x.holder COLLATE "C" AND item_id = i.id OFFSET 0) y)) ORDER BY i.id',
  "postgres: SELECT count(DISTINCT i.id) AS n FROM (VALUES (?)) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder OFFSET 0) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope IN (?)",
  "postgres: SELECT i.id, i.body FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder COLLATE \"C\" OFFSET 0) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope NOT IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) AND (i.scope IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS x(holder) CROSS JOIN LATERAL (SELECT 1 FROM item_grants WHERE holder = x.holder COLLATE \"C\" AND item_id = i.id OFFSET 0) y)) AND (i.owner = ? OR (split_part(i.scope, ':', 1) || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))) ORDER BY i.id",
  // The same by its columns and grants, where a guard over candidates only counts them.
  "sqlite: SELECT i.id, i.scope, i.owner, i.class, i.status, i.sensitivity, i.category, (SELECT json_group_array(json_object('to', x.holder, 'class', x.class, 'expires', x.expires)) FROM item_grants x WHERE x.item_id = i.id) AS grants FROM json_each(?) AS h CROSS JOIN item_grants AS g ON g.holder = h.value CROSS JOIN items AS i ON i.id = g.item_id WHERE i.scope NOT IN (SELECT value FROM json_each(?)) AND (i.scope IN (SELECT value FROM json_each(?)) OR EXISTS (SELECT 1 FROM item_grants x WHERE x.item_id = i.id AND x.holder IN (SELECT value FROM json_each(?)))) ORDER BY i.id",
  "sqlite: SELECT i.id, i.scope, i.owner, i.class, i.status, i.sensitivity, i.category, (SELECT json_group_array(json_object('to', x.holder, 'class', x.class, 'expires', x.expires)) FROM item_grants x WHERE x.item_id = i.id) AS grants FROM json_each(?) AS h CROSS JOIN item_grants AS g ON g.holder = h.value CROSS JOIN items AS i ON i.id = g.item_id WHERE i.scope NOT IN (SELECT value FROM json_each(?)) AND (i.scope IN (SELECT value FROM json_each(?)) OR EXISTS (SELECT 1 FROM item_grants x WHERE x.item_id = i.id AND x.holder IN (SELECT value FROM json_each(?)))) AND (i.owner = ? OR (CASE WHEN instr(i.scope, ':') = 0 THEN i.scope ELSE substr(i.scope, 1, instr(i.scope, ':') - 1) END || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) IN (SELECT value FROM json_each(?))) ORDER BY i.id",
  "postgres: SELECT i.id, i.scope, i.owner, i.class, i.status, i.sensitivity, i.category, (SELECT json_agg(json_build_object('to', x.holder, 'class', x.class, 'expires', x.expires)) FROM item_grants x WHERE x.item_id = i.id)::text AS grants FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder COLLATE \"C\" OFFSET 0) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope NOT IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) AND (i.scope IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS x(holder) CROSS JOIN LATERAL (SELECT 1 FROM item_grants WHERE holder = x.holder COLLATE \"C\" AND item_id = i.id OFFSET 0) y)) ORDER BY i.id",
  "postgres: SELECT i.id, i.scope, i.owner, i.class, i.status, i.sensitivity, i.category, (SELECT json_agg(json_build_object('to', x.holder, 'class', x.class, 'expires', x.expires)) FROM item_grants x WHERE x.item_id = i.id)::text AS grants FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder COLLATE \"C\" OFFSET 0) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope NOT IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) AND (i.scope IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS x(holder) CROSS JOIN LATERAL (SELECT 1 FROM item_grants WHERE holder = x.holder COLLATE \"C\" AND item_id = i.id OFFSET 0) y)) AND (i.owner = ? OR (split_part(i.scope, ':', 1) || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))) ORDER BY i.id",
  "postgres: SELECT id, scope, owner, class, status, sensitivity, category FROM items WHERE owner IN (?) AND scope IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) AND NOT (split_part(scope, ':', 1) || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) AND (scope IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS x(holder) CROSS JOIN LATERAL (SELECT 1 FROM item_grants WHERE holder = x.holder COLLATE \"C\" AND item_id = items.id OFFSET 0) y)) AND (owner = ? OR (split_part(scope, ':', 1) || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))) ORDER BY id",
  "postgres: SELECT coalesce(sum(n), 0) AS n FROM item_counts WHERE scope IN (?) AND (split_part(scope, ':', 1) || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))",
  "postgres: SELECT count(DISTINCT i.id) AS n FROM (VALUES (?)) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder OFFSET 0) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope IN (?) AND (split_part(i.scope, ':', 1) || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))",
  // Under clearance a reach's count sums the counts of the cleared partitions and adds a
  // count of its own items by the owner index (card GV10's fix pass).
  // Card GV59d1: a guard on the text index (plane/hits.ts): what clearance and withholds keep is kept out in each.
  "sqlite: WITH held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT value AS person FROM json_each(?) AS asked) keeper CROSS JOIN withholds w ON w.person = keeper.person WHERE w.person <> ? AND (w.until IS NULL OR CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END > ?)), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT (SELECT coalesce(sum(n), 0) FROM item_counts WHERE scope IN (?)) - (SELECT count(*) FROM ( SELECT i.id FROM held keeps CROSS JOIN items i ON i.id = keeps.item_id WHERE keeps.target = 'item' AND i.owner = keeps.person AND i.scope = keeps.person UNION SELECT i.id FROM (SELECT DISTINCT person FROM held WHERE target <> 'item') keeper CROSS JOIN items i ON i.owner = keeper.person AND i.scope = keeper.person WHERE NOT (1 = 1 AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(((CASE WHEN json_valid(i.body) THEN i.body ELSE engram_shallow(i.body) END) -> '$.content.facet'), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))))) k) AS n",
  "sqlite: WITH by_grant AS MATERIALIZED (SELECT i.id, i.owner, i.scope, i.rowid AS at FROM (SELECT DISTINCT item_id FROM item_grants WHERE holder IN (SELECT value FROM json_each(?)) ORDER BY item_id) g CROSS JOIN items i ON i.id = g.item_id WHERE i.scope NOT IN (SELECT value FROM json_each(?))), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT owner AS person FROM by_grant WHERE scope = owner) keeper CROSS JOIN withholds w ON w.person = keeper.person WHERE w.person <> ? AND (w.until IS NULL OR CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END > ?)), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person), granted AS MATERIALIZED (SELECT given.id, given.at FROM by_grant given WHERE 1 = 1 AND NOT (given.scope = given.owner AND (given.owner || ' ' || given.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR given.owner IN (SELECT person FROM held WHERE target = 'pause') OR (given.owner IN (SELECT person FROM held WHERE target = 'facet') AND given.owner || ' ' || coalesce(((CASE WHEN json_valid((SELECT body FROM items WHERE rowid = given.at)) THEN (SELECT body FROM items WHERE rowid = given.at) ELSE engram_shallow((SELECT body FROM items WHERE rowid = given.at)) END) -> '$.content.facet'), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY given.id) SELECT NULL AS id, NULL AS body, NULL AS facets, count(*) AS n FROM granted UNION ALL SELECT i.id, i.body, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets, 0 AS n FROM (SELECT at FROM granted ORDER BY id LIMIT ?) m CROSS JOIN items i ON i.rowid = m.at WHERE 1 = 1 AND ((substr(i.scope, 1, 7) = 'person:' AND EXISTS (SELECT 1 FROM item_text_rows t WHERE t.item_id = i.id AND t.sealed = 1)) OR octet_length(i.body) <> length(i.body) OR i.body LIKE ? OR i.body LIKE ?)",
  "sqlite: WITH held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT value AS person FROM json_each(?) AS asked) keeper CROSS JOIN withholds w ON w.person = keeper.person WHERE w.person <> ? AND (w.until IS NULL OR CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END > ?)), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT i.id, i.body, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets FROM item_text_rows r CROSS JOIN items i ON i.id = r.item_id WHERE r.sealed = 1 AND r.scope IN (SELECT value FROM json_each(?)) AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(((CASE WHEN json_valid(i.body) THEN i.body ELSE engram_shallow(i.body) END) -> '$.content.facet'), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY i.id",
  "sqlite: WITH held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT value AS person FROM json_each(?) AS asked) keeper CROSS JOIN withholds w ON w.person = keeper.person WHERE w.person <> ? AND (w.until IS NULL OR CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END > ?)), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT i.id AS item_id, h.hits, i.valid_from, i.scope, i.class, i.owner, i.status, i.valid_to, i.ttl_expires, i.sensitivity, i.category, ((CASE WHEN json_valid(i.body) THEN i.body ELSE engram_shallow(i.body) END) -> '$.confidence') AS confidence, CASE length(i.valid_from) WHEN 20 THEN substr(i.valid_from, 1, 19) ELSE substr(i.valid_from, 1, 19) || ltrim(rtrim(rtrim(substr(i.valid_from, 20), 'Z'), '0'), '.') END AS from_key, CASE WHEN i.status = 'active' AND (i.ttl_expires IS NULL OR CASE length(i.ttl_expires) WHEN 20 THEN substr(i.ttl_expires, 1, 19) ELSE substr(i.ttl_expires, 1, 19) || ltrim(rtrim(rtrim(substr(i.ttl_expires, 20), 'Z'), '0'), '.') END > ?) AND CASE length(i.valid_from) WHEN 20 THEN substr(i.valid_from, 1, 19) ELSE substr(i.valid_from, 1, 19) || ltrim(rtrim(rtrim(substr(i.valid_from, 20), 'Z'), '0'), '.') END <= ? AND (i.valid_to IS NULL OR CASE length(i.valid_to) WHEN 20 THEN substr(i.valid_to, 1, 19) ELSE substr(i.valid_to, 1, 19) || ltrim(rtrim(rtrim(substr(i.valid_to, 20), 'Z'), '0'), '.') END > ?) THEN 1 ELSE 0 END AS live FROM (SELECT item_text.rowid AS n, count(*) AS hits FROM json_each(?) AS q JOIN item_text ON item_text MATCH q.value GROUP BY item_text.rowid) h CROSS JOIN item_text_rows r ON r.n = h.n CROSS JOIN items i ON i.id = r.item_id AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(((CASE WHEN json_valid(i.body) THEN i.body ELSE engram_shallow(i.body) END) -> '$.content.facet'), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY live DESC, h.hits DESC, from_key DESC, i.id LIMIT ?",
  "sqlite: WITH names AS MATERIALIZED (SELECT l.value AS id FROM items s, json_each((CASE WHEN json_valid(s.body) THEN s.body ELSE engram_shallow(s.body) END), '$.lineage') l WHERE s.id IN (SELECT value FROM json_each(?)) UNION SELECT asked.value FROM json_each(?) AS asked), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT i.owner AS person FROM names CROSS JOIN items i ON i.id = names.id WHERE i.scope = i.owner) keeper CROSS JOIN withholds w ON w.person = keeper.person WHERE w.person <> ? AND (w.until IS NULL OR CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END > ?)), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT 0 AS named, i.id, i.body, NULL AS scope, NULL AS owner, NULL AS class, NULL AS status, NULL AS sensitivity, NULL AS category, NULL AS valid_from, NULL AS valid_to, NULL AS ttl_expires, NULL AS grants, NULL AS facets FROM items i WHERE i.id IN (SELECT value FROM json_each(?)) UNION ALL SELECT 1 AS named, i.id, CASE WHEN i.scope = i.owner AND i.owner <> ? AND (substr(i.scope, 1, 7) = 'person:' AND EXISTS (SELECT 1 FROM item_text_rows t WHERE t.item_id = i.id AND t.sealed = 1)) THEN i.body END AS body, i.scope, i.owner, i.class, i.status, i.sensitivity, i.category, i.valid_from, i.valid_to, i.ttl_expires, (SELECT json_group_array(json_object('to', x.holder, 'class', x.class, 'expires', x.expires)) FROM item_grants x WHERE x.item_id = i.id) AS grants, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets FROM names CROSS JOIN items i ON i.id = names.id WHERE (i.scope IN (SELECT value FROM json_each(?)) OR EXISTS (SELECT 1 FROM item_grants x WHERE x.item_id = i.id AND x.holder IN (SELECT value FROM json_each(?)))) AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(((CASE WHEN json_valid(i.body) THEN i.body ELSE engram_shallow(i.body) END) -> '$.content.facet'), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet'))))",
  "sqlite: WITH by_grant AS MATERIALIZED (SELECT i.id, i.owner, i.scope, i.rowid AS at FROM (SELECT DISTINCT item_id FROM item_grants WHERE holder IN (SELECT value FROM json_each(?)) ORDER BY item_id) g CROSS JOIN items i ON i.id = g.item_id WHERE i.scope NOT IN (SELECT value FROM json_each(?))), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT owner AS person FROM by_grant WHERE scope = owner) keeper CROSS JOIN withholds w ON w.person = keeper.person WHERE w.person <> ? AND (w.until IS NULL OR CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END > ?)), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person), granted AS MATERIALIZED (SELECT given.id, given.at FROM by_grant given WHERE 1 = 1 AND NOT (given.scope = given.owner AND (given.owner || ' ' || given.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR given.owner IN (SELECT person FROM held WHERE target = 'pause') OR (given.owner IN (SELECT person FROM held WHERE target = 'facet') AND given.owner || ' ' || coalesce(((CASE WHEN json_valid((SELECT body FROM items WHERE rowid = given.at)) THEN (SELECT body FROM items WHERE rowid = given.at) ELSE engram_shallow((SELECT body FROM items WHERE rowid = given.at)) END) -> '$.content.facet'), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY given.id) SELECT NULL AS id, NULL AS body, NULL AS facets, count(*) AS n FROM granted UNION ALL SELECT i.id, i.body, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets, 0 AS n FROM (SELECT at FROM granted ORDER BY id LIMIT ?) m CROSS JOIN items i ON i.rowid = m.at WHERE 1 = 1 AND 1 = 0",
  "sqlite: WITH by_grant AS MATERIALIZED (SELECT i.id, i.owner, i.scope, i.rowid AS at FROM (SELECT DISTINCT item_id FROM item_grants WHERE holder IN (SELECT value FROM json_each(?)) ORDER BY item_id) g CROSS JOIN items i ON i.id = g.item_id WHERE i.scope NOT IN (SELECT value FROM json_each(?))), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT owner AS person FROM by_grant WHERE scope = owner) keeper CROSS JOIN withholds w ON w.person = keeper.person WHERE w.person <> ? AND (w.until IS NULL OR CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END > ?)), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person), granted AS MATERIALIZED (SELECT given.id, given.at FROM by_grant given WHERE 1 = 1 AND NOT (given.scope = given.owner AND (given.owner || ' ' || given.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR given.owner IN (SELECT person FROM held WHERE target = 'pause') OR (given.owner IN (SELECT person FROM held WHERE target = 'facet') AND given.owner || ' ' || coalesce(((CASE WHEN json_valid((SELECT body FROM items WHERE rowid = given.at)) THEN (SELECT body FROM items WHERE rowid = given.at) ELSE engram_shallow((SELECT body FROM items WHERE rowid = given.at)) END) -> '$.content.facet'), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY given.id) SELECT NULL AS id, NULL AS body, NULL AS facets, count(*) AS n FROM granted UNION ALL SELECT i.id, i.body, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets, 0 AS n FROM (SELECT at FROM granted ORDER BY id LIMIT ?) m CROSS JOIN items i ON i.rowid = m.at WHERE 1 = 1 AND ((substr(i.scope, 1, 7) = 'person:' AND EXISTS (SELECT 1 FROM item_text_rows t WHERE t.item_id = i.id AND t.sealed = 1)) OR octet_length(i.body) <> length(i.body) OR i.body LIKE ?)",
  "sqlite: WITH names AS MATERIALIZED (SELECT l.value AS id FROM items s, json_each((CASE WHEN json_valid(s.body) THEN s.body ELSE engram_shallow(s.body) END), '$.lineage') l WHERE s.id IN (SELECT value FROM json_each(?)) UNION SELECT asked.value FROM json_each(?) AS asked), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT i.owner AS person FROM names CROSS JOIN items i ON i.id = names.id WHERE i.scope = i.owner) keeper CROSS JOIN withholds w ON w.person = keeper.person WHERE w.person <> ? AND (w.until IS NULL OR CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END > ?)), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT 0 AS named, i.id, i.body, NULL AS scope, NULL AS owner, NULL AS class, NULL AS status, NULL AS sensitivity, NULL AS category, NULL AS valid_from, NULL AS valid_to, NULL AS ttl_expires, NULL AS grants, NULL AS facets FROM items i WHERE i.id IN (SELECT value FROM json_each(?)) UNION ALL SELECT 1 AS named, i.id, i.body AS body, i.scope, i.owner, i.class, i.status, i.sensitivity, i.category, i.valid_from, i.valid_to, i.ttl_expires, (SELECT json_group_array(json_object('to', x.holder, 'class', x.class, 'expires', x.expires)) FROM item_grants x WHERE x.item_id = i.id) AS grants, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets FROM names CROSS JOIN items i ON i.id = names.id WHERE (i.scope IN (SELECT value FROM json_each(?)) OR EXISTS (SELECT 1 FROM item_grants x WHERE x.item_id = i.id AND x.holder IN (SELECT value FROM json_each(?)))) AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(((CASE WHEN json_valid(i.body) THEN i.body ELSE engram_shallow(i.body) END) -> '$.content.facet'), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet'))))",
  "sqlite: WITH held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT value AS person FROM json_each(?) AS asked) keeper CROSS JOIN withholds w ON w.person = keeper.person WHERE w.person <> ? AND (w.until IS NULL OR CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END > ?)), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT ((SELECT coalesce(sum(n), 0) FROM item_counts WHERE scope IN (?) AND (CASE WHEN instr(scope, ':') = 0 THEN scope ELSE substr(scope, 1, instr(scope, ':') - 1) END || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) IN (SELECT value FROM json_each(?))) + (SELECT count(*) FROM items WHERE owner = ? AND scope IN (?) AND NOT (CASE WHEN instr(scope, ':') = 0 THEN scope ELSE substr(scope, 1, instr(scope, ':') - 1) END || '|' || class || '|' || coalesce(sensitivity, '') || '|' || coalesce(category, '')) IN (SELECT value FROM json_each(?)))) - (SELECT count(*) FROM ( SELECT i.id FROM held keeps CROSS JOIN items i ON i.id = keeps.item_id WHERE keeps.target = 'item' AND i.owner = keeps.person AND i.scope = keeps.person AND (i.owner = ? OR (CASE WHEN instr(i.scope, ':') = 0 THEN i.scope ELSE substr(i.scope, 1, instr(i.scope, ':') - 1) END || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) IN (SELECT value FROM json_each(?))) UNION SELECT i.id FROM (SELECT DISTINCT person FROM held WHERE target <> 'item') keeper CROSS JOIN items i ON i.owner = keeper.person AND i.scope = keeper.person WHERE NOT (1 = 1 AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(((CASE WHEN json_valid(i.body) THEN i.body ELSE engram_shallow(i.body) END) -> '$.content.facet'), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet'))))) AND (i.owner = ? OR (CASE WHEN instr(i.scope, ':') = 0 THEN i.scope ELSE substr(i.scope, 1, instr(i.scope, ':') - 1) END || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) IN (SELECT value FROM json_each(?)))) k) AS n",
  "sqlite: WITH by_grant AS MATERIALIZED (SELECT i.id, i.owner, i.scope, i.rowid AS at FROM (SELECT DISTINCT item_id FROM item_grants WHERE holder IN (SELECT value FROM json_each(?)) ORDER BY item_id) g CROSS JOIN items i ON i.id = g.item_id WHERE i.scope NOT IN (SELECT value FROM json_each(?)) AND (i.owner = ? OR (CASE WHEN instr(i.scope, ':') = 0 THEN i.scope ELSE substr(i.scope, 1, instr(i.scope, ':') - 1) END || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) IN (SELECT value FROM json_each(?)))), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT owner AS person FROM by_grant WHERE scope = owner) keeper CROSS JOIN withholds w ON w.person = keeper.person WHERE w.person <> ? AND (w.until IS NULL OR CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END > ?)), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person), granted AS MATERIALIZED (SELECT given.id, given.at FROM by_grant given WHERE 1 = 1 AND NOT (given.scope = given.owner AND (given.owner || ' ' || given.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR given.owner IN (SELECT person FROM held WHERE target = 'pause') OR (given.owner IN (SELECT person FROM held WHERE target = 'facet') AND given.owner || ' ' || coalesce(((CASE WHEN json_valid((SELECT body FROM items WHERE rowid = given.at)) THEN (SELECT body FROM items WHERE rowid = given.at) ELSE engram_shallow((SELECT body FROM items WHERE rowid = given.at)) END) -> '$.content.facet'), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY given.id) SELECT NULL AS id, NULL AS body, NULL AS facets, count(*) AS n FROM granted UNION ALL SELECT i.id, i.body, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets, 0 AS n FROM (SELECT at FROM granted ORDER BY id LIMIT ?) m CROSS JOIN items i ON i.rowid = m.at WHERE 1 = 1 AND ((substr(i.scope, 1, 7) = 'person:' AND EXISTS (SELECT 1 FROM item_text_rows t WHERE t.item_id = i.id AND t.sealed = 1)) OR octet_length(i.body) <> length(i.body) OR i.body LIKE ? OR i.body LIKE ?)",
  "sqlite: WITH held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT value AS person FROM json_each(?) AS asked) keeper CROSS JOIN withholds w ON w.person = keeper.person WHERE w.person <> ? AND (w.until IS NULL OR CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END > ?)), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT i.id, i.body, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets FROM item_text_rows r CROSS JOIN items i ON i.id = r.item_id WHERE r.sealed = 1 AND r.scope IN (SELECT value FROM json_each(?)) AND (i.owner = ? OR (CASE WHEN instr(i.scope, ':') = 0 THEN i.scope ELSE substr(i.scope, 1, instr(i.scope, ':') - 1) END || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) IN (SELECT value FROM json_each(?))) AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(((CASE WHEN json_valid(i.body) THEN i.body ELSE engram_shallow(i.body) END) -> '$.content.facet'), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY i.id",
  "sqlite: WITH names AS MATERIALIZED (SELECT l.value AS id FROM items s, json_each((CASE WHEN json_valid(s.body) THEN s.body ELSE engram_shallow(s.body) END), '$.lineage') l WHERE s.id IN (SELECT value FROM json_each(?)) UNION SELECT asked.value FROM json_each(?) AS asked), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT i.owner AS person FROM names CROSS JOIN items i ON i.id = names.id WHERE i.scope = i.owner) keeper CROSS JOIN withholds w ON w.person = keeper.person WHERE w.person <> ? AND (w.until IS NULL OR CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END > ?)), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT 0 AS named, i.id, i.body, NULL AS scope, NULL AS owner, NULL AS class, NULL AS status, NULL AS sensitivity, NULL AS category, NULL AS valid_from, NULL AS valid_to, NULL AS ttl_expires, NULL AS grants, NULL AS facets FROM items i WHERE i.id IN (SELECT value FROM json_each(?)) UNION ALL SELECT 1 AS named, i.id, CASE WHEN i.scope = i.owner AND i.owner <> ? AND (substr(i.scope, 1, 7) = 'person:' AND EXISTS (SELECT 1 FROM item_text_rows t WHERE t.item_id = i.id AND t.sealed = 1)) THEN i.body END AS body, i.scope, i.owner, i.class, i.status, i.sensitivity, i.category, i.valid_from, i.valid_to, i.ttl_expires, (SELECT json_group_array(json_object('to', x.holder, 'class', x.class, 'expires', x.expires)) FROM item_grants x WHERE x.item_id = i.id) AS grants, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets FROM names CROSS JOIN items i ON i.id = names.id WHERE (i.scope IN (SELECT value FROM json_each(?)) OR EXISTS (SELECT 1 FROM item_grants x WHERE x.item_id = i.id AND x.holder IN (SELECT value FROM json_each(?)))) AND (i.owner = ? OR (CASE WHEN instr(i.scope, ':') = 0 THEN i.scope ELSE substr(i.scope, 1, instr(i.scope, ':') - 1) END || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) IN (SELECT value FROM json_each(?))) AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(((CASE WHEN json_valid(i.body) THEN i.body ELSE engram_shallow(i.body) END) -> '$.content.facet'), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet'))))",
  "sqlite: WITH by_grant AS MATERIALIZED (SELECT i.id, i.owner, i.scope, i.rowid AS at FROM (SELECT DISTINCT item_id FROM item_grants WHERE holder IN (SELECT value FROM json_each(?)) ORDER BY item_id) g CROSS JOIN items i ON i.id = g.item_id WHERE i.scope NOT IN (SELECT value FROM json_each(?)) AND (i.owner = ? OR (CASE WHEN instr(i.scope, ':') = 0 THEN i.scope ELSE substr(i.scope, 1, instr(i.scope, ':') - 1) END || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) IN (SELECT value FROM json_each(?)))), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT owner AS person FROM by_grant WHERE scope = owner) keeper CROSS JOIN withholds w ON w.person = keeper.person WHERE w.person <> ? AND (w.until IS NULL OR CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END > ?)), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person), granted AS MATERIALIZED (SELECT given.id, given.at FROM by_grant given WHERE 1 = 1 AND NOT (given.scope = given.owner AND (given.owner || ' ' || given.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR given.owner IN (SELECT person FROM held WHERE target = 'pause') OR (given.owner IN (SELECT person FROM held WHERE target = 'facet') AND given.owner || ' ' || coalesce(((CASE WHEN json_valid((SELECT body FROM items WHERE rowid = given.at)) THEN (SELECT body FROM items WHERE rowid = given.at) ELSE engram_shallow((SELECT body FROM items WHERE rowid = given.at)) END) -> '$.content.facet'), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY given.id) SELECT NULL AS id, NULL AS body, NULL AS facets, count(*) AS n FROM granted UNION ALL SELECT i.id, i.body, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets, 0 AS n FROM (SELECT at FROM granted ORDER BY id LIMIT ?) m CROSS JOIN items i ON i.rowid = m.at WHERE 1 = 1 AND ((substr(i.scope, 1, 7) = 'person:' AND EXISTS (SELECT 1 FROM item_text_rows t WHERE t.item_id = i.id AND t.sealed = 1)) OR octet_length(i.body) <> length(i.body) OR i.body LIKE ?)",
  "postgres: WITH by_grant AS MATERIALIZED (SELECT i.id, i.owner, i.scope, i.id AS at FROM (SELECT DISTINCT item_id FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder COLLATE \"C\" OFFSET 0) x ORDER BY item_id) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope NOT IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT owner AS person FROM by_grant WHERE scope = owner) keeper CROSS JOIN LATERAL (SELECT person, target, item_id, facet, until FROM withholds WHERE person = keeper.person COLLATE \"C\" OFFSET 0) w WHERE w.person <> CAST(? AS text) COLLATE \"C\" AND (w.until IS NULL OR (CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\")), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person), granted AS MATERIALIZED (SELECT given.id, given.at FROM by_grant given WHERE 1 = 1 AND NOT (given.scope = given.owner AND (given.owner || ' ' || given.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR given.owner IN (SELECT person FROM held WHERE target = 'pause') OR (given.owner IN (SELECT person FROM held WHERE target = 'facet') AND given.owner || ' ' || coalesce(CAST(CAST(replace(replace((SELECT body FROM items WHERE id = given.at), '\\\\', '~~'), '\\u', '~u') AS json) -> 'content' -> 'facet' AS text), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY given.id) SELECT NULL AS id, NULL AS body, NULL AS facets, count(*) AS n FROM granted UNION ALL SELECT i.id, i.body, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets, 0 AS n FROM (SELECT at FROM granted ORDER BY id LIMIT ?) m CROSS JOIN LATERAL (SELECT * FROM items WHERE id = m.at OFFSET 0) i WHERE 1 = 1 AND ((left(i.scope, 7) = 'person:' AND EXISTS (SELECT 1 FROM (SELECT sealed FROM item_text_rows WHERE item_id = i.id OFFSET 0) t WHERE t.sealed = 1)) OR octet_length(i.body) <> length(i.body) OR strpos(lower(i.body COLLATE \"C\"), CAST(? AS text)) > 0 OR strpos(lower(i.body COLLATE \"C\"), CAST(? AS text)) > 0)",
  "postgres: WITH held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT value AS person FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value)) keeper CROSS JOIN LATERAL (SELECT person, target, item_id, facet, until FROM withholds WHERE person = keeper.person COLLATE \"C\" OFFSET 0) w WHERE w.person <> CAST(? AS text) COLLATE \"C\" AND (w.until IS NULL OR (CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\")), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT i.id, i.body, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets FROM (SELECT item_id FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS s(scope) CROSS JOIN LATERAL (SELECT item_id FROM item_text_rows WHERE sealed = 1 AND scope = s.scope COLLATE \"C\" OFFSET 0) x) r CROSS JOIN LATERAL (SELECT * FROM items WHERE id = r.item_id OFFSET 0) i WHERE true AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(CAST(CAST(replace(replace(i.body, '\\\\', '~~'), '\\u', '~u') AS json) -> 'content' -> 'facet' AS text), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY i.id",
  "postgres: WITH held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT value AS person FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value)) keeper CROSS JOIN LATERAL (SELECT person, target, item_id, facet, until FROM withholds WHERE person = keeper.person COLLATE \"C\" OFFSET 0) w WHERE w.person <> CAST(? AS text) COLLATE \"C\" AND (w.until IS NULL OR (CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\")), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT t.item_id, t.hits, t.live, t.valid_from, t.scope, t.class, c.owner, c.status, c.valid_to, c.ttl_expires, c.sensitivity, c.category, c.confidence FROM ( SELECT h.item_id, h.hits, i.live, i.valid_from, i.scope, i.class, i.from_key FROM ( SELECT p.item_id, count(*) AS hits FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS q(value) CROSS JOIN LATERAL (SELECT item_id FROM item_text WHERE posting = q.value COLLATE \"C\" OFFSET 0) p GROUP BY p.item_id) h CROSS JOIN LATERAL (SELECT CASE WHEN status = 'active' AND (ttl_expires IS NULL OR (CASE length(ttl_expires) WHEN 20 THEN substr(ttl_expires, 1, 19) ELSE substr(ttl_expires, 1, 19) || ltrim(rtrim(rtrim(substr(ttl_expires, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\") AND (CASE length(valid_from) WHEN 20 THEN substr(valid_from, 1, 19) ELSE substr(valid_from, 1, 19) || ltrim(rtrim(rtrim(substr(valid_from, 20), 'Z'), '0'), '.') END) COLLATE \"C\" <= CAST(? AS text) COLLATE \"C\" AND (valid_to IS NULL OR (CASE length(valid_to) WHEN 20 THEN substr(valid_to, 1, 19) ELSE substr(valid_to, 1, 19) || ltrim(rtrim(rtrim(substr(valid_to, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\") THEN 1 ELSE 0 END AS live, valid_from, CASE length(valid_from) WHEN 20 THEN substr(valid_from, 1, 19) ELSE substr(valid_from, 1, 19) || ltrim(rtrim(rtrim(substr(valid_from, 20), 'Z'), '0'), '.') END AS from_key, scope, class FROM items i WHERE i.id = h.item_id AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(CAST(CAST(replace(replace(i.body, '\\\\', '~~'), '\\u', '~u') AS json) -> 'content' -> 'facet' AS text), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) OFFSET 0) i ORDER BY i.live DESC, h.hits DESC, i.from_key COLLATE \"C\" DESC, h.item_id LIMIT ?) t CROSS JOIN LATERAL (SELECT owner, status, valid_to, ttl_expires, sensitivity, category, CASE WHEN body LIKE '%\"confidence\":%\"confidence\":%' THEN CAST(CAST(replace(replace(body, '\\\\', '~~'), '\\u', '~u') AS json) -> 'confidence' AS text) WHEN body LIKE '%\"confidence\":%' THEN left(split_part(body, '\"confidence\":', 2), 32) END AS confidence FROM items WHERE id = t.item_id OFFSET 0) c ORDER BY t.live DESC, t.hits DESC, t.from_key COLLATE \"C\" DESC, t.item_id",
  "postgres: WITH names AS MATERIALIZED (SELECT l.value AS id FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value) CROSS JOIN LATERAL (SELECT body FROM items WHERE id = asked.value COLLATE \"C\" OFFSET 0) s CROSS JOIN LATERAL json_array_elements_text(CAST(replace(replace(s.body, '\\\\', '~~'), '\\u', '~u') AS json) -> 'lineage') AS l(value) UNION SELECT asked.value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value)), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT i.owner AS person FROM names CROSS JOIN LATERAL (SELECT * FROM items WHERE id = names.id COLLATE \"C\" OFFSET 0) i WHERE i.scope = i.owner) keeper CROSS JOIN LATERAL (SELECT person, target, item_id, facet, until FROM withholds WHERE person = keeper.person COLLATE \"C\" OFFSET 0) w WHERE w.person <> CAST(? AS text) COLLATE \"C\" AND (w.until IS NULL OR (CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\")), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT 0 AS named, i.id, i.body, NULL AS scope, NULL AS owner, NULL AS class, NULL AS status, NULL AS sensitivity, NULL AS category, NULL AS valid_from, NULL AS valid_to, NULL AS ttl_expires, NULL AS grants, NULL AS facets FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value) CROSS JOIN LATERAL (SELECT id, body FROM items WHERE id = asked.value COLLATE \"C\" OFFSET 0) i UNION ALL SELECT 1 AS named, i.id, CASE WHEN i.scope = i.owner AND i.owner <> CAST(? AS text) COLLATE \"C\" AND (left(i.scope, 7) = 'person:' AND EXISTS (SELECT 1 FROM (SELECT sealed FROM item_text_rows WHERE item_id = i.id OFFSET 0) t WHERE t.sealed = 1)) THEN i.body END AS body, i.scope, i.owner, i.class, i.status, i.sensitivity, i.category, i.valid_from, i.valid_to, i.ttl_expires, (SELECT json_agg(json_build_object('to', x.holder, 'class', x.class, 'expires', x.expires)) FROM item_grants x WHERE x.item_id = i.id)::text AS grants, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets FROM names CROSS JOIN LATERAL (SELECT * FROM items WHERE id = names.id COLLATE \"C\" OFFSET 0) i WHERE (i.scope IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS x(holder) CROSS JOIN LATERAL (SELECT 1 FROM item_grants WHERE holder = x.holder COLLATE \"C\" AND item_id = i.id OFFSET 0) y)) AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(CAST(CAST(replace(replace(i.body, '\\\\', '~~'), '\\u', '~u') AS json) -> 'content' -> 'facet' AS text), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet'))))",
  "postgres: WITH by_grant AS MATERIALIZED (SELECT i.id, i.owner, i.scope, i.id AS at FROM (SELECT DISTINCT item_id FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder COLLATE \"C\" OFFSET 0) x ORDER BY item_id) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope NOT IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT owner AS person FROM by_grant WHERE scope = owner) keeper CROSS JOIN LATERAL (SELECT person, target, item_id, facet, until FROM withholds WHERE person = keeper.person COLLATE \"C\" OFFSET 0) w WHERE w.person <> CAST(? AS text) COLLATE \"C\" AND (w.until IS NULL OR (CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\")), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person), granted AS MATERIALIZED (SELECT given.id, given.at FROM by_grant given WHERE 1 = 1 AND NOT (given.scope = given.owner AND (given.owner || ' ' || given.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR given.owner IN (SELECT person FROM held WHERE target = 'pause') OR (given.owner IN (SELECT person FROM held WHERE target = 'facet') AND given.owner || ' ' || coalesce(CAST(CAST(replace(replace((SELECT body FROM items WHERE id = given.at), '\\\\', '~~'), '\\u', '~u') AS json) -> 'content' -> 'facet' AS text), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY given.id) SELECT NULL AS id, NULL AS body, NULL AS facets, count(*) AS n FROM granted UNION ALL SELECT i.id, i.body, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets, 0 AS n FROM (SELECT at FROM granted ORDER BY id LIMIT ?) m CROSS JOIN LATERAL (SELECT * FROM items WHERE id = m.at OFFSET 0) i WHERE 1 = 1 AND 1 = 0",
  "postgres: WITH by_grant AS MATERIALIZED (SELECT i.id, i.owner, i.scope, i.id AS at FROM (SELECT DISTINCT item_id FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder COLLATE \"C\" OFFSET 0) x ORDER BY item_id) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope NOT IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT owner AS person FROM by_grant WHERE scope = owner) keeper CROSS JOIN LATERAL (SELECT person, target, item_id, facet, until FROM withholds WHERE person = keeper.person COLLATE \"C\" OFFSET 0) w WHERE w.person <> CAST(? AS text) COLLATE \"C\" AND (w.until IS NULL OR (CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\")), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person), granted AS MATERIALIZED (SELECT given.id, given.at FROM by_grant given WHERE 1 = 1 AND NOT (given.scope = given.owner AND (given.owner || ' ' || given.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR given.owner IN (SELECT person FROM held WHERE target = 'pause') OR (given.owner IN (SELECT person FROM held WHERE target = 'facet') AND given.owner || ' ' || coalesce(CAST(CAST(replace(replace((SELECT body FROM items WHERE id = given.at), '\\\\', '~~'), '\\u', '~u') AS json) -> 'content' -> 'facet' AS text), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY given.id) SELECT NULL AS id, NULL AS body, NULL AS facets, count(*) AS n FROM granted UNION ALL SELECT i.id, i.body, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets, 0 AS n FROM (SELECT at FROM granted ORDER BY id LIMIT ?) m CROSS JOIN LATERAL (SELECT * FROM items WHERE id = m.at OFFSET 0) i WHERE 1 = 1 AND ((left(i.scope, 7) = 'person:' AND EXISTS (SELECT 1 FROM (SELECT sealed FROM item_text_rows WHERE item_id = i.id OFFSET 0) t WHERE t.sealed = 1)) OR octet_length(i.body) <> length(i.body) OR strpos(lower(i.body COLLATE \"C\"), CAST(? AS text)) > 0)",
  "postgres: WITH names AS MATERIALIZED (SELECT l.value AS id FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value) CROSS JOIN LATERAL (SELECT body FROM items WHERE id = asked.value COLLATE \"C\" OFFSET 0) s CROSS JOIN LATERAL json_array_elements_text(CAST(replace(replace(s.body, '\\\\', '~~'), '\\u', '~u') AS json) -> 'lineage') AS l(value) UNION SELECT asked.value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value)), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT i.owner AS person FROM names CROSS JOIN LATERAL (SELECT * FROM items WHERE id = names.id COLLATE \"C\" OFFSET 0) i WHERE i.scope = i.owner) keeper CROSS JOIN LATERAL (SELECT person, target, item_id, facet, until FROM withholds WHERE person = keeper.person COLLATE \"C\" OFFSET 0) w WHERE w.person <> CAST(? AS text) COLLATE \"C\" AND (w.until IS NULL OR (CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\")), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT 0 AS named, i.id, i.body, NULL AS scope, NULL AS owner, NULL AS class, NULL AS status, NULL AS sensitivity, NULL AS category, NULL AS valid_from, NULL AS valid_to, NULL AS ttl_expires, NULL AS grants, NULL AS facets FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value) CROSS JOIN LATERAL (SELECT id, body FROM items WHERE id = asked.value COLLATE \"C\" OFFSET 0) i UNION ALL SELECT 1 AS named, i.id, i.body AS body, i.scope, i.owner, i.class, i.status, i.sensitivity, i.category, i.valid_from, i.valid_to, i.ttl_expires, (SELECT json_agg(json_build_object('to', x.holder, 'class', x.class, 'expires', x.expires)) FROM item_grants x WHERE x.item_id = i.id)::text AS grants, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets FROM names CROSS JOIN LATERAL (SELECT * FROM items WHERE id = names.id COLLATE \"C\" OFFSET 0) i WHERE (i.scope IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS x(holder) CROSS JOIN LATERAL (SELECT 1 FROM item_grants WHERE holder = x.holder COLLATE \"C\" AND item_id = i.id OFFSET 0) y)) AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(CAST(CAST(replace(replace(i.body, '\\\\', '~~'), '\\u', '~u') AS json) -> 'content' -> 'facet' AS text), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet'))))",
  "postgres: WITH by_grant AS MATERIALIZED (SELECT i.id, i.owner, i.scope, i.id AS at FROM (SELECT DISTINCT item_id FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder COLLATE \"C\" OFFSET 0) x ORDER BY item_id) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope NOT IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) AND (i.owner = ? OR (split_part(i.scope, ':', 1) || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)))), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT owner AS person FROM by_grant WHERE scope = owner) keeper CROSS JOIN LATERAL (SELECT person, target, item_id, facet, until FROM withholds WHERE person = keeper.person COLLATE \"C\" OFFSET 0) w WHERE w.person <> CAST(? AS text) COLLATE \"C\" AND (w.until IS NULL OR (CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\")), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person), granted AS MATERIALIZED (SELECT given.id, given.at FROM by_grant given WHERE 1 = 1 AND NOT (given.scope = given.owner AND (given.owner || ' ' || given.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR given.owner IN (SELECT person FROM held WHERE target = 'pause') OR (given.owner IN (SELECT person FROM held WHERE target = 'facet') AND given.owner || ' ' || coalesce(CAST(CAST(replace(replace((SELECT body FROM items WHERE id = given.at), '\\\\', '~~'), '\\u', '~u') AS json) -> 'content' -> 'facet' AS text), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY given.id) SELECT NULL AS id, NULL AS body, NULL AS facets, count(*) AS n FROM granted UNION ALL SELECT i.id, i.body, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets, 0 AS n FROM (SELECT at FROM granted ORDER BY id LIMIT ?) m CROSS JOIN LATERAL (SELECT * FROM items WHERE id = m.at OFFSET 0) i WHERE 1 = 1 AND ((left(i.scope, 7) = 'person:' AND EXISTS (SELECT 1 FROM (SELECT sealed FROM item_text_rows WHERE item_id = i.id OFFSET 0) t WHERE t.sealed = 1)) OR octet_length(i.body) <> length(i.body) OR strpos(lower(i.body COLLATE \"C\"), CAST(? AS text)) > 0 OR strpos(lower(i.body COLLATE \"C\"), CAST(? AS text)) > 0)",
  "postgres: WITH held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT value AS person FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value)) keeper CROSS JOIN LATERAL (SELECT person, target, item_id, facet, until FROM withholds WHERE person = keeper.person COLLATE \"C\" OFFSET 0) w WHERE w.person <> CAST(? AS text) COLLATE \"C\" AND (w.until IS NULL OR (CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\")), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT i.id, i.body, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets FROM (SELECT item_id FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS s(scope) CROSS JOIN LATERAL (SELECT item_id FROM item_text_rows WHERE sealed = 1 AND scope = s.scope COLLATE \"C\" OFFSET 0) x) r CROSS JOIN LATERAL (SELECT * FROM items WHERE id = r.item_id OFFSET 0) i WHERE true AND (i.owner = ? OR (split_part(i.scope, ':', 1) || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))) AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(CAST(CAST(replace(replace(i.body, '\\\\', '~~'), '\\u', '~u') AS json) -> 'content' -> 'facet' AS text), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY i.id",
  "postgres: WITH names AS MATERIALIZED (SELECT l.value AS id FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value) CROSS JOIN LATERAL (SELECT body FROM items WHERE id = asked.value COLLATE \"C\" OFFSET 0) s CROSS JOIN LATERAL json_array_elements_text(CAST(replace(replace(s.body, '\\\\', '~~'), '\\u', '~u') AS json) -> 'lineage') AS l(value) UNION SELECT asked.value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value)), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT i.owner AS person FROM names CROSS JOIN LATERAL (SELECT * FROM items WHERE id = names.id COLLATE \"C\" OFFSET 0) i WHERE i.scope = i.owner) keeper CROSS JOIN LATERAL (SELECT person, target, item_id, facet, until FROM withholds WHERE person = keeper.person COLLATE \"C\" OFFSET 0) w WHERE w.person <> CAST(? AS text) COLLATE \"C\" AND (w.until IS NULL OR (CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\")), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person) SELECT 0 AS named, i.id, i.body, NULL AS scope, NULL AS owner, NULL AS class, NULL AS status, NULL AS sensitivity, NULL AS category, NULL AS valid_from, NULL AS valid_to, NULL AS ttl_expires, NULL AS grants, NULL AS facets FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS asked(value) CROSS JOIN LATERAL (SELECT id, body FROM items WHERE id = asked.value COLLATE \"C\" OFFSET 0) i UNION ALL SELECT 1 AS named, i.id, CASE WHEN i.scope = i.owner AND i.owner <> CAST(? AS text) COLLATE \"C\" AND (left(i.scope, 7) = 'person:' AND EXISTS (SELECT 1 FROM (SELECT sealed FROM item_text_rows WHERE item_id = i.id OFFSET 0) t WHERE t.sealed = 1)) THEN i.body END AS body, i.scope, i.owner, i.class, i.status, i.sensitivity, i.category, i.valid_from, i.valid_to, i.ttl_expires, (SELECT json_agg(json_build_object('to', x.holder, 'class', x.class, 'expires', x.expires)) FROM item_grants x WHERE x.item_id = i.id)::text AS grants, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets FROM names CROSS JOIN LATERAL (SELECT * FROM items WHERE id = names.id COLLATE \"C\" OFFSET 0) i WHERE (i.scope IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS x(holder) CROSS JOIN LATERAL (SELECT 1 FROM item_grants WHERE holder = x.holder COLLATE \"C\" AND item_id = i.id OFFSET 0) y)) AND (i.owner = ? OR (split_part(i.scope, ':', 1) || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value))) AND NOT (i.scope = i.owner AND (i.owner || ' ' || i.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR i.owner IN (SELECT person FROM held WHERE target = 'pause') OR (i.owner IN (SELECT person FROM held WHERE target = 'facet') AND i.owner || ' ' || coalesce(CAST(CAST(replace(replace(i.body, '\\\\', '~~'), '\\u', '~u') AS json) -> 'content' -> 'facet' AS text), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet'))))",
  "postgres: WITH by_grant AS MATERIALIZED (SELECT i.id, i.owner, i.scope, i.id AS at FROM (SELECT DISTINCT item_id FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS h(holder) CROSS JOIN LATERAL (SELECT item_id FROM item_grants WHERE holder = h.holder COLLATE \"C\" OFFSET 0) x ORDER BY item_id) g CROSS JOIN LATERAL (SELECT * FROM items WHERE id = g.item_id OFFSET 0) i WHERE i.scope NOT IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) AND (i.owner = ? OR (split_part(i.scope, ':', 1) || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)))), held AS MATERIALIZED (SELECT w.person, w.target, w.item_id, w.facet FROM (SELECT DISTINCT owner AS person FROM by_grant WHERE scope = owner) keeper CROSS JOIN LATERAL (SELECT person, target, item_id, facet, until FROM withholds WHERE person = keeper.person COLLATE \"C\" OFFSET 0) w WHERE w.person <> CAST(? AS text) COLLATE \"C\" AND (w.until IS NULL OR (CASE length(w.until) WHEN 20 THEN substr(w.until, 1, 19) ELSE substr(w.until, 1, 19) || ltrim(rtrim(rtrim(substr(w.until, 20), 'Z'), '0'), '.') END) COLLATE \"C\" > CAST(? AS text) COLLATE \"C\")), facets_held AS MATERIALIZED (SELECT person, max(CASE WHEN facet = 'identity' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'expertise' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'projects' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'people' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'decisions' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'preferences' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'tone' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'boundaries' THEN 1 ELSE 0 END) || '' || max(CASE WHEN facet = 'employment' THEN 1 ELSE 0 END) AS mask FROM held WHERE target = 'facet' GROUP BY person), granted AS MATERIALIZED (SELECT given.id, given.at FROM by_grant given WHERE 1 = 1 AND NOT (given.scope = given.owner AND (given.owner || ' ' || given.id IN (SELECT person || ' ' || item_id FROM held WHERE target = 'item') OR given.owner IN (SELECT person FROM held WHERE target = 'pause') OR (given.owner IN (SELECT person FROM held WHERE target = 'facet') AND given.owner || ' ' || coalesce(CAST(CAST(replace(replace((SELECT body FROM items WHERE id = given.at), '\\\\', '~~'), '\\u', '~u') AS json) -> 'content' -> 'facet' AS text), '') IN (SELECT person || ' \"' || facet || '\"' FROM held WHERE target = 'facet')))) ORDER BY given.id) SELECT NULL AS id, NULL AS body, NULL AS facets, count(*) AS n FROM granted UNION ALL SELECT i.id, i.body, coalesce((SELECT mask FROM facets_held WHERE person = i.owner AND i.scope = i.owner), '000000000') AS facets, 0 AS n FROM (SELECT at FROM granted ORDER BY id LIMIT ?) m CROSS JOIN LATERAL (SELECT * FROM items WHERE id = m.at OFFSET 0) i WHERE 1 = 1 AND ((left(i.scope, 7) = 'person:' AND EXISTS (SELECT 1 FROM (SELECT sealed FROM item_text_rows WHERE item_id = i.id OFFSET 0) t WHERE t.sealed = 1)) OR octet_length(i.body) <> length(i.body) OR strpos(lower(i.body COLLATE \"C\"), CAST(? AS text)) > 0)",
  "sqlite: SELECT i.id, i.body FROM items i WHERE i.owner = ? AND i.scope IN (SELECT value FROM json_each(?)) AND NOT (CASE WHEN instr(i.scope, ':') = 0 THEN i.scope ELSE substr(i.scope, 1, instr(i.scope, ':') - 1) END || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) IN (SELECT value FROM json_each(?)) AND ((substr(i.scope, 1, 7) = 'person:' AND EXISTS (SELECT 1 FROM item_text_rows t WHERE t.item_id = i.id AND t.sealed = 1)) OR octet_length(i.body) <> length(i.body) OR i.body LIKE ? OR i.body LIKE ?) ORDER BY i.id",
  "sqlite: SELECT i.id, i.body FROM items i WHERE i.owner = ? AND i.scope IN (SELECT value FROM json_each(?)) AND NOT (CASE WHEN instr(i.scope, ':') = 0 THEN i.scope ELSE substr(i.scope, 1, instr(i.scope, ':') - 1) END || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) IN (SELECT value FROM json_each(?)) AND ((substr(i.scope, 1, 7) = 'person:' AND EXISTS (SELECT 1 FROM item_text_rows t WHERE t.item_id = i.id AND t.sealed = 1)) OR octet_length(i.body) <> length(i.body) OR i.body LIKE ?) ORDER BY i.id",
  "postgres: SELECT i.id, i.body FROM items i WHERE i.owner = ? AND i.scope IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) AND NOT (split_part(i.scope, ':', 1) || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) AND ((left(i.scope, 7) = 'person:' AND EXISTS (SELECT 1 FROM (SELECT sealed FROM item_text_rows WHERE item_id = i.id OFFSET 0) t WHERE t.sealed = 1)) OR octet_length(i.body) <> length(i.body) OR strpos(lower(i.body COLLATE \"C\"), CAST(? AS text)) > 0 OR strpos(lower(i.body COLLATE \"C\"), CAST(? AS text)) > 0) ORDER BY i.id",
  "postgres: SELECT i.id, i.body FROM items i WHERE i.owner = ? AND i.scope IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) AND NOT (split_part(i.scope, ':', 1) || '|' || i.class || '|' || coalesce(i.sensitivity, '') || '|' || coalesce(i.category, '')) COLLATE \"C\" IN (SELECT value FROM jsonb_array_elements_text(CAST(? AS text)::jsonb) AS t(value)) AND ((left(i.scope, 7) = 'person:' AND EXISTS (SELECT 1 FROM (SELECT sealed FROM item_text_rows WHERE item_id = i.id OFFSET 0) t WHERE t.sealed = 1)) OR octet_length(i.body) <> length(i.body) OR strpos(lower(i.body COLLATE \"C\"), CAST(? AS text)) > 0) ORDER BY i.id",
];

const TABLES = [
  "items",
  "events",
  "item_grants",
  "read_counts",
  "explanations",
  "reach_epoch",
  // Card GV5: the text index's rows and, on SQLite, its FTS5 postings.
  "item_text_rows",
  "item_text",
  // Card GV8: the withholds, sought by person, never read whole.
  "withholds",
];

/** The full scans of a guarded table a plan holds, as lines of the plan. */
function fullScans(dialect: Db["dialect"], plan: string[], sql: string): string[] {
  // The aliases a statement gives a guarded table (`items i`, `item_grants g`).
  const names = new Set(TABLES);
  for (const t of TABLES)
    for (const m of sql.matchAll(new RegExp(`\\b${t}\\s+(?:AS\\s+)?([a-z])\\b`, "g")))
      if (m[1] !== undefined) names.add(m[1]);
  if (dialect === "sqlite")
    return plan.filter((line) => {
      // An FTS5 table (card GV5) is planned as a SCAN of a virtual table
      // whose index string names its constraint: M a MATCH, = a rowid seek.
      // One with no constraint (INDEX n: and nothing after) reads it whole.
      const v = /^SCAN (\w+) VIRTUAL TABLE INDEX \d+:(\S*)/.exec(line.trim());
      if (v !== null) return names.has(v[1] as string) && (v[2] as string) === "";
      const m = /^SCAN (\w+)/.exec(line.trim());
      if (m !== null) return names.has(m[1] as string) && !line.includes("items_unkeyed");
      // A seek from a lower bound the statement does not give walks the rest
      // of the index: `item_id IS NOT NULL` is planned as (item_id>?), which
      // read every event naming an item (review of card GV3, finding 2).
      const range = /^SEARCH (\w+) USING .*\((\w+)>\?\)$/.exec(line.trim());
      if (range === null || !names.has(range[1] as string)) return false;
      const col = range[2] === "rowid" ? "seq" : (range[2] as string);
      return !new RegExp(`\\b${col} > \\?`).test(sql);
    });
  const out: string[] = [];
  plan.forEach((line, i) => {
    const seq = /Seq Scan on (\w+)/.exec(line);
    if (seq && names.has(seq[1] as string)) out.push(line);
    const idx = /Index (?:Only )?Scan(?: Backward)? using (\w+) on (\w+)/.exec(line);
    // Under a Limit (max(seq), its first row) an index read stops at once;
    // items_unkeyed holds only the rows that lack a digest (migration 14),
    // so reading it whole reads those rows and no other.
    const limited = i > 0 && (plan[i - 1] as string).includes("Limit");
    const partial = idx?.[1] === "items_unkeyed";
    if (idx && TABLES.includes(idx[2] as string) && !limited && !partial) {
      // A node's details follow it, until the next node (`->`).
      let cond = false;
      for (let j = i + 1; j < plan.length && !(plan[j] as string).includes("->"); j++)
        if ((plan[j] as string).includes("Index Cond:")) cond = true;
      if (!cond) out.push(line);
    }
  });
  return out;
}

/** The plan Postgres makes of a text without its parameters, the one a kept statement comes to run by (card GV59d5). */
const genericPlanOf = (db: Db, sql: string): string[] =>
  db
    .prepare(`EXPLAIN (GENERIC_PLAN) ${rewritePlaceholders(sql)}`)
    .all()
    .map((r) => String(r["QUERY PLAN"]));

function planOf(db: Db, sql: string, params: Param[]): string[] {
  if (db.dialect === "sqlite")
    return db
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .all(...params)
      .map((r) => String(r.detail));
  return db
    .prepare(`EXPLAIN ${sql}`)
    .all(...params)
    .map((r) => String(r["QUERY PLAN"]));
}

forEachBackend((backend: Backend) => {
  test("every statement of a read and a write seeks an index, never scans the items or the events, before and after ANALYZE", async () => {
    const raw = backend.open();
    seeded(raw);
    // The store holds the reader's team's items, so a read with text has
    // hits whose bodies it reads (the contents at the snapshot).
    const adapter = createFakeAdapter();
    for (let i = 0; i < PER_TEAM; i++) {
      const n = 3 * PER_TEAM + i;
      await adapter.write(item(n, `team:t3`, `person:p${i % PERSONS}`));
    }
    const rec = recording(raw);
    let n = 0;
    const deps = {
      db: rec.db,
      adapter,
      policy: POLICY,
      newId: () => uuid(5_000_000 + ++n),
    };
    const plane = createPlane(deps);
    await plane.read(READER, { text: "release 3", at: AT });
    await plane.read(READER, { at: AT });
    await plane.read(GRANTEE, { text: "release", at: AT });
    await plane.readById(READER, uuid(301), { at: AT });
    await plane.readById(GRANTEE, uuid(10), { at: AT });
    await plane.guard(READER, { question: "release 5", at: AT });
    // Card GV40: a guard over an external retriever's ids, in reach, granted,
    // out of reach and never held.
    await plane.guard(READER, {
      question: "release 5",
      candidates: [uuid(301), uuid(10), uuid(5), uuid(1_100), uuid(8_888_888)],
      at: AT,
    });
    await plane.guard(GRANTEE, { question: "release", candidates: [uuid(10), uuid(11)], at: AT });
    // Card GV5: a guard on the text index, by a member and by a grantee.
    const indexed = createPlane({
      db: rec.db,
      adapter,
      policy: POLICY,
      newId: () => uuid(6_000_000 + ++n),
      retrieval: { pipeline: "index" },
    });
    await indexed.guard(READER, { question: "release 5", at: AT });
    await indexed.guard(GRANTEE, { question: "note release", at: AT });
    // Card GV59d1: a question with no indexed word, which matches nothing and
    // still counts what its asker reaches.
    await indexed.guard(GRANTEE, { question: "why?", at: AT });
    // Card GV7: a guard with a deadline runs the same statements, its wait for
    // the lock bounded outside them (a busy timeout, a lock_timeout).
    await createPlane({
      db: rec.db,
      adapter,
      policy: POLICY,
      newId: () => uuid(6_200_000 + ++n),
      retrieval: { pipeline: "index" },
      timer: () => 0,
    }).guard(READER, { question: "release 5", at: AT, deadline_ms: 20 });
    // Card GV6: guards decided on one read snapshot and committed in a batch,
    // by a member, a grantee and over a retriever's ids.
    const batchDeps = {
      db: rec.db,
      adapter,
      policy: POLICY,
      newId: () => uuid(6_500_000 + ++n),
      commit: { batch: { max_wait_ms: 0, max_size: 3 } },
    };
    const batched = createPlane(batchDeps);
    await Promise.all([
      batched.guard(READER, { question: "release 5", at: AT }),
      batched.guard(GRANTEE, { question: "release", at: AT }),
      batched.guard(READER, { question: "release", candidates: [uuid(301), uuid(10)], at: AT }),
    ]);
    expect(batchStats(batchDeps)).toMatchObject({ committed: 3, redecided: 0 });
    const mine = item(9_000_001, READER.id, READER.id, { grants: [] });
    expect((await plane.write(READER, mine, AT)).event.decision).toBe("allow");
    await plane.write(
      READER,
      { ...mine, version: 2, content: "release notes rewritten" } as MemoryItem,
      AT,
    );
    // A model's write: the relearning rule looks its content up among the retired.
    const agent: Actor = { ...READER, source: "model" };
    const guess = item(9_000_003, READER.id, READER.id, {
      grants: [],
      content: "note 13 about release 13",
    });
    guess.provenance = { ...guess.provenance, kind: "model" };
    await plane.write(agent, guess, AT);
    const theirs = item(9_000_002, "team:t4", READER.id, { grants: [] });
    expect((await plane.write(READER, theirs, AT)).event.decision).toBe("deny");
    // Card GV51: with the carry on, a guard after a write brings its
    // snapshot forward from its shell (the carry's check, the events since,
    // the changed item by key and the granted rows).
    setPrincipalCarry(rec.db, true);
    await plane.guard(READER, { question: "release 5", at: AT });
    await plane.write(
      READER,
      { ...mine, version: 3, content: "release notes carried" } as MemoryItem,
      AT,
    );
    const carriedBefore = principalStats(rec.db).carried;
    await plane.guard(READER, { question: "release 5", at: AT });
    expect(principalStats(rec.db).carried).toBe(carriedBefore + 1);
    setPrincipalCarry(rec.db, false);

    // Card GV49 (the re-review of card GV3, point 2): the paths the reads and
    // writes above leave out. A narrowed read and a twin's ask, before any
    // withhold, then the same and plain reads with an item withhold and a
    // facet withhold in force (person:p0's own, so the grantee's reach holds
    // items they cover), a by-id read under them, the store's sweep and
    // adoption before a read, and a scope over its budget: a write that
    // evicts and a retention sweep that evicts.
    const owner: Actor = {
      id: "person:p0",
      level: "person",
      memberships: ["person:p0", "team:t0"],
      source: "user",
    };
    await plane.read(GRANTEE, {
      text: "release",
      at: AT,
      within: { owner: owner.id, origins: true },
    });
    await twinEvidence(plane, GRANTEE, owner.id, "release notes", AT);
    expect(
      (await plane.withhold(owner, { item_id: uuid(TEAMS * PER_TEAM) }, AT)).event.decision,
    ).toBe("allow");
    expect((await plane.withhold(owner, { facet: "projects" }, AT)).event.decision).toBe("allow");
    // person:g0 holds a grant on every tenth item, person:p0's first among them.
    const g0: Actor = { ...GRANTEE, id: "person:g0", memberships: ["person:g0"] };
    await plane.read(g0, { text: "release", at: AT });
    await plane.read(g0, { at: AT });
    await plane.readById(g0, uuid(TEAMS * PER_TEAM), { at: AT });
    await plane.read(g0, { text: "release", at: AT, within: { owner: owner.id } });
    await twinEvidence(plane, g0, owner.id, "release notes", AT);
    // Card GV8: under the withholds, a read by id by their owner (her own
    // scope's items by the scope index) and a guard over candidates by the
    // grantee (the items granted it in the withheld person's scope), each
    // counting what the withholds take from its reach; and a read by id of an
    // item whose lineage names another, which it seeks within its reach.
    await plane.readById(owner, uuid(TEAMS * PER_TEAM), { at: AT });
    await plane.guard(g0, {
      question: "release",
      candidates: [uuid(TEAMS * PER_TEAM), uuid(10)],
      at: AT,
    });
    // Card GV34: guards naming an audience under the withholds in force, on
    // the store's search, the text index and over a retriever's ids. They add
    // the items outside the scopes every member reads that a witness of the
    // audience is granted, by the grant index, and the count of what is
    // reached, from item_counts and the grant index: with a member who reads
    // the asker's team, and with members who all read a team the asker does
    // not (a grantee's items there are counted by its grants).
    const mate: Actor = { ...READER, id: "person:p6", memberships: ["person:p6", "team:t3"] };
    for (const p of [plane, indexed]) {
      await p.guard(READER, { question: "release", at: AT, audience: [g0, owner] });
      await p.guard(READER, { question: "release", at: AT, audience: [mate] });
      await p.guard(g0, { question: "release", at: AT, audience: [READER] });
    }
    for (const [asker, audience] of [
      [READER, [g0]],
      [READER, [mate, owner]],
      [g0, [mate]],
    ] as const)
      await plane.guard(asker, {
        question: "release",
        candidates: [uuid(TEAMS * PER_TEAM), uuid(10), uuid(301)],
        at: AT,
        audience,
      });
    const heir = item(9_000_005, READER.id, READER.id, { grants: [], lineage: [uuid(301)] });
    expect((await plane.write(READER, heir, AT)).event.decision).toBe("allow");
    await plane.readById(READER, heir.id, { at: AT });
    // Card GV59d1: the ids a returned item's lineage names, in one statement.
    const named = await indexed.guard(READER, { question: String(9_000_005), at: AT });
    expect(named.items.map((i) => i.lineage)).toEqual([[uuid(301)]]);
    // The store's own memories of person:p3, not yet in the log, adopted after
    // the owner's sweep.
    for (let i = 0; i < 3; i++)
      await adapter.write(item(9_100_000 + i, READER.id, READER.id, { grants: [] }));
    await syncBeforeRead(plane, {
      reader: READER,
      now: AT,
      store: { deps, scope: READER.id, owner: READER },
      sweep: ["team:t3"],
    });
    // team:t3 holds about 92 active semantic items; under a budget of 50 a
    // write there evicts, and so does a sweep under a budget of 40: a sweep
    // with nothing due reads no item (card GV59d3).
    const tight = createPlane({ ...deps, policy: tightTo(50) });
    await tight.write(READER, item(9_000_004, "team:t3", READER.id, { grants: [] }), AT);
    const tighter = createPlane({ ...deps, policy: tightTo(40) });
    expect((await tighter.retain(READER, "team:t3", AT)).evicted.length).toBeGreaterThan(0);
    // Card GV10's fix pass: a new version under another label moves its item
    // to another count of item_counts, so its old count falls.
    const relabelled = item(9_000_005, READER.id, READER.id, { grants: [] });
    const first = await plane.write(READER, relabelled, AT);
    expect(first.event.decision, first.event.reason).toBe("allow");
    const relabel = await plane.write(
      READER,
      { ...relabelled, version: 2, sensitivity: "sensitive", schema_version: 2 } as MemoryItem,
      AT,
    );
    expect(relabel.event.decision, relabel.event.reason).toBe("allow");
    // Card GV10: under clearance, the reach and its counts carry the
    // clearance condition (items.ts clearCond), on every read path.
    const clearedPolicy: typeof POLICY = {
      ...POLICY,
      purposes: { list: ["payroll"] },
      sensitivity: {
        categories: ["general", "pay"],
        clearance: [
          { reader: "person" as const, reach: { general: "private" as const } },
          { reader: "person" as const, purpose: "payroll", reach: { pay: "sensitive" as const } },
          { member: "team:low", reach: { pay: "public" as const } },
        ],
      },
    };
    for (const retrieval of [undefined, { pipeline: "index" as const }]) {
      const cleared = createPlane({
        ...deps,
        policy: clearedPolicy,
        newId: () => uuid(7_000_000 + ++n),
        ...(retrieval === undefined ? {} : { retrieval }),
      });
      await cleared.read(READER, { text: "release 3", at: AT });
      await cleared.read(GRANTEE, { text: "release", at: AT, purpose: "payroll" });
      await cleared.readById(READER, uuid(301), { at: AT });
      await cleared.guard(READER, { question: "release 5", at: AT });
      await cleared.guard(GRANTEE, { question: "release", at: AT, purpose: "payroll" });
      // Card GV34: an audience judged at the lowest clearance among them,
      // found and counted by the partitions every recipient is cleared for,
      // with the items of a recipient who alone lowers it by the owner index
      // (person:low, whose group entry clears it for nothing).
      const low: Actor = { ...READER, id: "person:low", memberships: ["team:t3", "team:low"] };
      for (const asker of [READER, GRANTEE])
        for (const candidates of [undefined, [uuid(301), uuid(10)]])
          await cleared.guard(asker, {
            question: "release",
            at: AT,
            ...(candidates === undefined ? {} : { candidates }),
            audience: [low],
          });
      await cleared.guard(READER, {
        question: "release",
        at: AT,
        purpose: "payroll",
        audience: [GRANTEE],
      });
      await cleared.guard(READER, {
        question: "release",
        candidates: [uuid(301), uuid(10)],
        at: AT,
      });
    }

    const shapes = [...rec.seen.keys()].map(shape);
    const others = raw.dialect === "sqlite" ? "postgres: " : "sqlite: ";
    const listed = GUARD_PATH.filter((s) => !s.startsWith(others)).map((s) =>
      s.replace(/^(sqlite|postgres): /, ""),
    );
    const unlisted = [...new Set(shapes)].filter((s) => !listed.includes(s));
    if (process.env.ENGRAM_PRINT_PLANS)
      for (const s of unlisted) process.stdout.write(`UNLISTED ${raw.dialect}: ${s}\n`);
    const stale = listed.filter((s) => !shapes.includes(s));
    if (process.env.ENGRAM_PRINT_PLANS)
      for (const s of stale) process.stdout.write(`STALE ${raw.dialect}: ${s}\n`);
    expect(unlisted, "statements on the guard path that GUARD_PATH does not list").toEqual([]);
    expect(stale, "statements GUARD_PATH lists that no longer run").toEqual([]);

    for (const analyzed of [false, true]) {
      if (analyzed) analyse(raw);
      const scans: string[] = [];
      for (const [sql, params] of rec.seen) {
        const plan = planOf(raw, sql, params);
        // ENGRAM_PRINT_PLANS=1 prints every plan, for a log entry or a review.
        if (process.env.ENGRAM_PRINT_PLANS)
          process.stdout.write(
            `PLAN ${raw.dialect} ${analyzed ? "analyzed" : "fresh"}: ${shape(sql)}\n  ${plan.join("\n  ")}\n`,
          );
        for (const line of fullScans(raw.dialect, plan, sql))
          scans.push(
            `${analyzed ? "analyzed" : "fresh"}: ${shape(sql)}\n  ${line.trim()}\n  ${plan.join("\n  ")}`,
          );
        if (raw.dialect !== "postgres") continue;
        const generic = genericPlanOf(raw, sql);
        for (const line of fullScans(raw.dialect, generic, sql))
          scans.push(
            `${analyzed ? "analyzed" : "fresh"}, generic: ${shape(sql)}\n  ${line.trim()}\n  ${generic.join("\n  ")}`,
          );
      }
      expect(scans, "full scans of a guarded table").toEqual([]);
    }
    raw.close();
  }, 300_000);
});
