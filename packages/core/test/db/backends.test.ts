// The test backends themselves (backends.ts): a pooled Postgres Db must not
// leak session state into the next test that reuses its connection (review
// finding P2-13), and logEmptier leaves a used log as a freshly migrated one
// and refuses a handle whose state lives beside its tables (card FLAKE).
import { describe, expect, test } from "vitest";
import { useSealing } from "../../src/crypto/sealed.ts";
import type { Db } from "../../src/db/db.ts";
import { MIGRATIONS, migrate } from "../../src/db/migrate.ts";
import { appendEvent, currentItems } from "../../src/events.ts";
import { keepChain } from "../../src/log/chain.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import { seededKeeper } from "../helpers/chain.ts";
import { BACKENDS, forEachBackend, logEmptier } from "./backends.ts";

const postgres = BACKENDS.find((b) => b.name === "postgres");

describe.skipIf(postgres?.skip !== undefined)("the pooled Postgres backend", () => {
  test("a setting made on a pooled Db is back to its default when the connection is reused", () => {
    if (!postgres) throw new Error("no postgres backend");
    const first = postgres.open();
    const pid = first.prepare("SELECT pg_backend_pid() AS pid").get()?.pid;
    const before = first.prepare("SHOW lock_timeout").get();
    first.exec("SET lock_timeout = '1234ms'");
    first.close();
    const second = postgres.open();
    try {
      // The same session, so the reset is what is tested.
      expect(second.prepare("SELECT pg_backend_pid() AS pid").get()?.pid).toBe(pid);
      expect(second.prepare("SHOW lock_timeout").get()).toEqual(before);
    } finally {
      second.close();
    }
  });
});

const ITEM = "01920000-0000-7000-8000-000000000001";
const READ = "01920000-0000-7000-8000-000000000102";

/** Every table's row count, by name. */
function counts(db: Db): Record<string, number> {
  const sql =
    db.dialect === "sqlite"
      ? "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
      : "SELECT tablename AS name FROM pg_tables WHERE schemaname = current_schema() ORDER BY tablename";
  const out: Record<string, number> = {};
  for (const r of db.prepare(sql).all()) {
    const t = String(r.name);
    out[t] = Number(db.prepare(`SELECT count(*) AS n FROM ${t}`).get()?.n);
  }
  return out;
}

forEachBackend((backend) => {
  test("logEmptier leaves a used log as a freshly migrated one, the tables that reference others first", () => {
    const fresh = backend.open();
    const used = backend.open();
    try {
      migrate(fresh);
      migrate(used);
      const empty = logEmptier(used);
      // Rows in the projection, the log and both tables that reference events.
      appendEvent(used, {
        id: "01920000-0000-7000-8000-000000000101",
        ts: "2026-12-03T09:00:00Z",
        actor: "agent:pi",
        reason: "fixture",
        schema_version: 1,
        op: "write",
        item_id: ITEM,
        scope_from: null,
        scope_to: "person:omar",
        decision: "allow",
        policy_id: "p/write",
        item: {
          id: ITEM,
          class: "episodic",
          scope: "person:omar",
          owner: "person:omar",
          content: "observation",
          provenance: {
            kind: "tool",
            ref: "tool/3",
            hash: `sha256:${"ef".repeat(32)}`,
            actor: "agent:pi",
          },
          confidence: 0.8,
          valid_from: "2026-12-03T09:00:00Z",
          valid_to: null,
          ttl: null,
          grants: [],
          version: 1,
          lineage: [],
          status: "active",
          store_ref: { adapter: "fake", key: ITEM },
          schema_version: 1,
        },
      });
      appendEvent(used, {
        id: READ,
        ts: "2026-12-03T09:01:00Z",
        actor: "agent:pi",
        reason: "fixture",
        schema_version: 1,
        op: "read",
        item_id: null,
        scope_from: "person:omar",
        scope_to: null,
        decision: "allow",
        policy_id: "p/read",
        item_ids: [ITEM],
      });
      used
        .prepare("INSERT INTO explanations (read_id, rank, item_id, body) VALUES (?, 0, ?, '{}')")
        .run(READ, ITEM);
      used
        .prepare(
          "INSERT INTO event_attestations (seq, event_id, surface, method, actor) VALUES (1, ?, 'serve', 'api_key', 'agent:pi')",
        )
        .run(READ);
      // One row in each side table too, as plain inserts: every table the
      // migrations made but schema_migrations holds a row before emptying, so
      // an emptier that skips any table, or one a later migration adds and
      // this test does not fill, fails here.
      used.exec(`
        INSERT INTO chain (pos, kind, seq, data, hash) VALUES (0, 'genesis', NULL, '{}', 'h0');
        INSERT INTO chain_salts (seq, salt) VALUES (0, 's0');
        INSERT INTO chain_head (id, size, hash, seq) VALUES (0, 1, 'h0', 0);
        INSERT INTO chain_checkpoints (n, size, root, head, at, note) VALUES (0, 1, 'r0', 'h0', '2026-12-03T09:00:00Z', 'n');
        INSERT INTO data_keys (scope, version, kek, alg, wrapped, created_at) VALUES ('person:omar', 1, 'k', 'a', 'w', '2026-12-03T09:00:00Z');
        INSERT INTO digest_keys (pos, id, key) VALUES (0, 'd0', 'ab');
        INSERT INTO consent_opt_outs (id, scope, declared_by, declared_at, declared_seq) VALUES ('c0', 'person:omar', 'person:omar', '2026-12-03T09:00:00Z', 1);
        INSERT INTO withholds (id, person, target, level, set_by, set_at, set_seq) VALUES ('w0', 'person:omar', 'pause', 'private', 'person:omar', '2026-12-03T09:00:00Z', 1);
        INSERT INTO voice_locks (person, locked, agent, seen, set_at, set_seq) VALUES ('person:omar', 1, 0, 1, '2026-12-03T09:00:00Z', 1);
        INSERT INTO review_marks (id, person, target, set_by, set_at, set_seq) VALUES ('m0', 'person:omar', 'all', 'person:omar', '2026-12-03T09:00:00Z', 1);
        INSERT INTO item_grants (item_id, pos, holder) VALUES ('${ITEM}', 0, 'person:sam');
        INSERT INTO rollups (n, from_seq, through_seq, events, explanations, pos, size, root, file, sha256, at) VALUES (1, 0, 1, 1, 0, 2, 3, 'r', 'f', 's', '2026-12-03T09:00:00Z');
        INSERT INTO segments (n, from_pos, through_pos, events, size, root, file, sha256, at) VALUES (1, 0, 3, 1, 4, 'r', 'f', 's', '2026-12-03T09:00:00Z');
        INSERT INTO governance_heads (kind, subject, digest, state, seq) VALUES ('policy', '', 'd', '{}', 1);
        INSERT INTO projection_snapshots (n, cut, cut_n, pos, size, root, head, seq, digest, codec, raw_bytes, bytes, items, sha256, body, at) VALUES (1, 'rollup', 1, 2, 3, 'r', 'h', 1, 'd', 'zstd', 1, 1, 1, 's', 'b', '2026-12-03T09:00:00Z');
        INSERT INTO store_marks (store, part, body) VALUES ('s', -1, '{}');
        INSERT INTO approval_events (kind, key, seq, item_id) VALUES ('open', 'person:omar', 0, '${ITEM}');
        INSERT INTO former_contents (seq, own, item_id, scope, digest, sealed) VALUES (0, 0, '${ITEM}', 'person:omar', 'd', 0);
        INSERT INTO approval_fill (k, item_id, seq, upto) VALUES (0, '', -1, 1);
        INSERT INTO timeline_lanes (lane, seq) VALUES ('out:team:x', 0);
        INSERT INTO timeline_apart (scope, item_id, carried) VALUES ('team:x', '${ITEM}', 1);
        INSERT INTO writer_lease (k, epoch, token, holder, taken_at) VALUES (0, 1, 't', 'engram serve', '2026-12-03T09:00:00Z');
      `);
      expect(
        Object.entries(counts(used)).filter(([t, n]) => t !== "schema_migrations" && n === 0),
      ).toEqual([]);

      empty();

      expect(counts(used)).toEqual(counts(fresh));
      expect(counts(used).schema_migrations).toBe(MIGRATIONS.length);
      expect(currentItems(used)).toEqual([]);
      expect(migrate(used)).toEqual([]);
      // The next event is numbered from 0 again, as on a fresh log.
      const next = appendEvent(used, {
        id: "01920000-0000-7000-8000-000000000103",
        ts: "2026-12-03T09:02:00Z",
        actor: "agent:pi",
        reason: "fixture",
        schema_version: 1,
        op: "lint",
        item_id: null,
        scope_from: "person:omar",
        scope_to: null,
        decision: "allow",
        policy_id: "p/lint",
      });
      expect(next.seq).toBe(0);
    } finally {
      fresh.close();
      used.close();
    }
  });

  test("logEmptier refuses a handle that keeps the chain or seals, whose state outlives the delete", () => {
    const chained = backend.open();
    const sealed = backend.open();
    try {
      migrate(chained);
      migrate(sealed);
      const empty = logEmptier(chained);
      keepChain(chained, seededKeeper(1));
      expect(() => empty()).toThrow(/keeps the chain/);
      expect(() => logEmptier(chained)).toThrow(/keeps the chain/);
      useSealing(sealed, fakeKeyProvider(), true);
      expect(() => logEmptier(sealed)).toThrow(/seals/);
    } finally {
      chained.close();
      sealed.close();
    }
  });
});
