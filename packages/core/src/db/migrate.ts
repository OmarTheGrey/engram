// Forward-only migrations, each applied once inside its own transaction. One
// list for every backend (ADR 0024): a migration whose text differs by dialect
// gives one text per dialect, and the rest is shared.
import type { Db, Dialect } from "./db.ts";

export interface Migration {
  id: number;
  name: string;
  up: string | Readonly<Record<Dialect, string>>;
}

/** The text of `m` for a backend speaking `dialect`. */
export function migrationText(m: Migration, dialect: Dialect): string {
  return typeof m.up === "string" ? m.up : m.up[dialect];
}

export const MIGRATIONS: readonly Migration[] = [
  {
    id: 1,
    name: "event log and item projection",
    // Postgres: seq is a bigint, and ids compare bytewise (COLLATE "C"), as
    // SQLite compares text, so ORDER BY id agrees on both backends.
    up: {
      sqlite: `
      CREATE TABLE events (
        seq INTEGER PRIMARY KEY,
        id TEXT NOT NULL UNIQUE,
        op TEXT NOT NULL,
        item_id TEXT,
        actor TEXT NOT NULL,
        scope_from TEXT,
        scope_to TEXT,
        decision TEXT NOT NULL,
        body TEXT NOT NULL
      );
      CREATE INDEX events_item ON events (item_id, seq);
      CREATE INDEX events_actor ON events (actor, seq);
      CREATE INDEX events_scope_from ON events (scope_from, seq);
      CREATE INDEX events_scope_to ON events (scope_to, seq);
      CREATE TABLE items (id TEXT PRIMARY KEY, status TEXT NOT NULL, body TEXT NOT NULL);
    `,
      postgres: `
      CREATE TABLE events (
        seq BIGINT PRIMARY KEY,
        id TEXT COLLATE "C" NOT NULL UNIQUE,
        op TEXT NOT NULL,
        item_id TEXT COLLATE "C",
        actor TEXT NOT NULL,
        scope_from TEXT,
        scope_to TEXT,
        decision TEXT NOT NULL,
        body TEXT NOT NULL
      );
      CREATE INDEX events_item ON events (item_id, seq);
      CREATE INDEX events_actor ON events (actor, seq);
      CREATE INDEX events_scope_from ON events (scope_from, seq);
      CREATE INDEX events_scope_to ON events (scope_to, seq);
      CREATE TABLE items (id TEXT COLLATE "C" PRIMARY KEY, status TEXT NOT NULL, body TEXT NOT NULL);
    `,
    },
  },
  {
    id: 2,
    name: "items keyed by store_ref",
    // Several items may hold one ref: each version of an item is its own id
    // under the ref (Adapter.history), and a retired item keeps its ref, so
    // the index is not unique (decision D1 of the review fix pass). `seq` is
    // the seq of the event that last changed the item; itemByStoreRef uses it
    // to break ties between holders that lineage does not order. Rows with a
    // null ref are items not yet stored.
    up: {
      sqlite: `
      ALTER TABLE items ADD COLUMN store_adapter TEXT;
      ALTER TABLE items ADD COLUMN store_key TEXT;
      ALTER TABLE items ADD COLUMN seq INTEGER;
      UPDATE items SET
        store_adapter = json_extract(body, '$.store_ref.adapter'),
        store_key = json_extract(body, '$.store_ref.key'),
        seq = (SELECT max(e.seq) FROM events e WHERE e.item_id = items.id
               AND e.decision = 'allow'
               AND e.op IN ('write', 'update', 'promote', 'retire', 'evict'));
      CREATE INDEX items_store_ref ON items (store_adapter, store_key, seq);
    `,
      postgres: `
      ALTER TABLE items ADD COLUMN store_adapter TEXT;
      ALTER TABLE items ADD COLUMN store_key TEXT;
      ALTER TABLE items ADD COLUMN seq BIGINT;
      UPDATE items SET
        store_adapter = body::jsonb #>> '{store_ref,adapter}',
        store_key = body::jsonb #>> '{store_ref,key}',
        seq = (SELECT max(e.seq) FROM events e WHERE e.item_id = items.id
               AND e.decision = 'allow'
               AND e.op IN ('write', 'update', 'promote', 'retire', 'evict'));
      CREATE INDEX items_store_ref ON items (store_adapter, store_key, seq);
    `,
    },
  },
  {
    id: 3,
    name: "explanations keyed by read event",
    // One row per item a read returned (card E2.2, ADR 0009), written in the
    // transaction that appends the read event, so explain(readId) returns
    // exactly what that read returned. Not a projection: the query text and
    // the policy in force are not in the log, so rebuild() leaves it alone.
    up: `
      CREATE TABLE explanations (
        read_id TEXT NOT NULL REFERENCES events (id),
        rank INTEGER NOT NULL,
        item_id TEXT NOT NULL,
        body TEXT NOT NULL,
        PRIMARY KEY (read_id, rank)
      );
    `,
  },
  {
    id: 4,
    name: "schema version 1: read events carry their returned item ids",
    // Upgrades a version 0 log to schema version 1 (schema.ts): every stored
    // event, item and explanation, and the item an event carries, says
    // version 1; and every read event gets `item_ids`, the items it returned
    // in rank order, from its explanation rows (migration 3 wrote one per
    // returned item in the read's own transaction, so they are exactly what
    // it returned). Version 1 changes no other field, so nothing else is
    // rewritten. The `external` provenance kind is new and appears in no
    // version 0 record.
    up: {
      sqlite: `
      UPDATE events SET body = json_set(body, '$.schema_version', 1);
      UPDATE events SET body = json_set(body, '$.item.schema_version', 1)
        WHERE json_type(body, '$.item') = 'object';
      UPDATE events SET body = json_set(body, '$.item_ids', json((
          SELECT json_group_array(x.item_id ORDER BY x.rank)
          FROM explanations x WHERE x.read_id = events.id)))
        WHERE op = 'read';
      UPDATE items SET body = json_set(body, '$.schema_version', 1);
      UPDATE explanations SET body = json_set(body, '$.schema_version', 1);
    `,
      postgres: `
      UPDATE events SET body = jsonb_set(body::jsonb, '{schema_version}', '1')::text;
      UPDATE events SET body = jsonb_set(body::jsonb, '{item,schema_version}', '1')::text
        WHERE jsonb_typeof(body::jsonb -> 'item') = 'object';
      UPDATE events SET body = jsonb_set(body::jsonb, '{item_ids}', coalesce((
          SELECT jsonb_agg(x.item_id ORDER BY x.rank)
          FROM explanations x WHERE x.read_id = events.id), '[]'::jsonb))::text
        WHERE op = 'read';
      UPDATE items SET body = jsonb_set(body::jsonb, '{schema_version}', '1')::text;
      UPDATE explanations SET body = jsonb_set(body::jsonb, '{schema_version}', '1')::text;
    `,
    },
  },
  {
    id: 5,
    name: "the event log's hash chain",
    // Card E1.6, ADR 0038 (log/chain.ts). Side tables only: no event body,
    // item or explanation changes, and the chain begins later, when a handle
    // first keeps it (keepChain), at the next seq. `chain`: one entry per
    // position, the genesis at 0, then events (seq set, data their
    // commitments) and offboarding manifests (data the record), each with
    // its chain hash. `chain_salts`: one salt per event with committed parts,
    // deleted by an erasure. `chain_head`: the one anchor row (head hash,
    // entry count, last chained seq). `chain_checkpoints`: checkpoints of the
    // head, signed or not. Independent of every other migration's tables, so
    // it applies before or after a later one (card E8.12's 6).
    up: {
      sqlite: `
      CREATE TABLE chain (
        pos INTEGER PRIMARY KEY,
        kind TEXT NOT NULL,
        seq INTEGER UNIQUE,
        data TEXT NOT NULL,
        hash TEXT NOT NULL
      );
      CREATE TABLE chain_salts (seq INTEGER PRIMARY KEY, salt TEXT NOT NULL);
      CREATE TABLE chain_head (
        id INTEGER PRIMARY KEY CHECK (id = 0),
        size INTEGER NOT NULL,
        hash TEXT NOT NULL,
        seq INTEGER NOT NULL
      );
      CREATE TABLE chain_checkpoints (
        n INTEGER PRIMARY KEY,
        size INTEGER NOT NULL,
        root TEXT NOT NULL,
        head TEXT NOT NULL,
        at TEXT NOT NULL,
        note TEXT NOT NULL,
        key TEXT,
        signature TEXT
      );
    `,
      postgres: `
      CREATE TABLE chain (
        pos BIGINT PRIMARY KEY,
        kind TEXT NOT NULL,
        seq BIGINT UNIQUE,
        data TEXT NOT NULL,
        hash TEXT NOT NULL
      );
      CREATE TABLE chain_salts (seq BIGINT PRIMARY KEY, salt TEXT NOT NULL);
      CREATE TABLE chain_head (
        id INTEGER PRIMARY KEY CHECK (id = 0),
        size BIGINT NOT NULL,
        hash TEXT NOT NULL,
        seq BIGINT NOT NULL
      );
      CREATE TABLE chain_checkpoints (
        n BIGINT PRIMARY KEY,
        size BIGINT NOT NULL,
        root TEXT NOT NULL,
        head TEXT NOT NULL,
        at TEXT NOT NULL,
        note TEXT NOT NULL,
        key TEXT,
        signature TEXT
      );
    `,
    },
  },
  {
    // Card E8.12, ADR 0042 decision 8. Id 5 is card E1.6's (the hash chain),
    // landing in parallel; the runner applies ids in order and skips any
    // already applied, so the gap is harmless.
    id: 6,
    name: "event attestations: who a served HTTP surface authenticated",
    // One row per event appended while `engram serve` or `engram mcp --http`
    // handled a request, written in the transaction that appends the event
    // (packages/server/src/attest.ts): the surface, how the requester was
    // authenticated (`jwt`, `api_key`, or `insecure_loopback` for the
    // waiver), the requester's actor id, and the issuer and subject (an API
    // key's id). Beside the event, so the event schema does not change
    // (AGENTS.md rule 5). Not a projection: rebuild() leaves it alone. It
    // holds identifiers only, never content.
    up: {
      sqlite: `
      CREATE TABLE event_attestations (
        seq INTEGER PRIMARY KEY REFERENCES events (seq),
        event_id TEXT NOT NULL UNIQUE,
        surface TEXT NOT NULL,
        method TEXT NOT NULL,
        actor TEXT NOT NULL,
        issuer TEXT,
        subject TEXT
      );
    `,
      postgres: `
      CREATE TABLE event_attestations (
        seq BIGINT PRIMARY KEY REFERENCES events (seq),
        event_id TEXT COLLATE "C" NOT NULL UNIQUE,
        surface TEXT NOT NULL,
        method TEXT NOT NULL,
        actor TEXT NOT NULL,
        issuer TEXT,
        subject TEXT
      );
    `,
    },
  },
  {
    // Card E9.11, ADR 0051 (crypto/keys.ts). One row per data key of a person
    // scope: its version, the id of the operator key that wraps it, the wrap
    // algorithm, the wrapped bytes (hex) and when it was made. Shredding sets
    // `wrapped` to NULL and `shredded_at`, keeping the row as a content-free
    // tombstone. Never the data key itself. A side table, so no event body,
    // item or explanation changes and schema_version stays (AGENTS.md rule
    // 5). Not a projection: rebuild() leaves it alone. Independent of every
    // other migration's tables.
    id: 7,
    name: "per-person data keys for crypto-shredded erasure",
    up: {
      sqlite: `
      CREATE TABLE data_keys (
        scope TEXT NOT NULL,
        version INTEGER NOT NULL,
        kek TEXT NOT NULL,
        alg TEXT NOT NULL,
        wrapped TEXT,
        created_at TEXT NOT NULL,
        shredded_at TEXT,
        PRIMARY KEY (scope, version)
      );
    `,
      postgres: `
      CREATE TABLE data_keys (
        scope TEXT COLLATE "C" NOT NULL,
        version INTEGER NOT NULL,
        kek TEXT NOT NULL,
        alg TEXT NOT NULL,
        wrapped TEXT,
        created_at TEXT NOT NULL,
        shredded_at TEXT,
        PRIMARY KEY (scope, version)
      );
    `,
    },
  },
  {
    // Card E2.16, its review's finding E2.16-2 (crypto/digest-key.ts). The
    // key of the HMAC an adoption event's note names the store record by,
    // one row per key, the highest pos the current one: its id, and either
    // the key (hex) or, under ADR 0051's key provider, the wrapped key with
    // the operator key's id and the wrap's algorithm. Filled by the opener in
    // one transaction, insert-if-absent, as keepChain fills the genesis. A
    // side table, as migrations 6 and 7 are: no event body, item or
    // explanation changes and schema_version stays (AGENTS.md rule 5). Not a
    // projection: rebuild() leaves it alone. Never exported.
    id: 8,
    name: "the digest key of adoption notes (card E2.16)",
    up: {
      sqlite: `
      CREATE TABLE digest_keys (
        pos INTEGER PRIMARY KEY,
        id TEXT NOT NULL UNIQUE,
        key TEXT,
        kek TEXT,
        alg TEXT,
        wrapped TEXT
      );
    `,
      postgres: `
      CREATE TABLE digest_keys (
        pos INTEGER PRIMARY KEY,
        id TEXT COLLATE "C" NOT NULL UNIQUE,
        key TEXT,
        kek TEXT,
        alg TEXT,
        wrapped TEXT
      );
    `,
    },
  },
  {
    // Card TW40, ADR 0052's amendment of 2026-12-05 (plane/consent.ts). One
    // row per consent opt-out a person declared for their own person scope
    // with `engram consent declare` (or its route and tool): its id, the
    // scope, the opt-out's fields as ADR 0052 shapes them (a topic, a
    // provenance source, a window, carve-outs as a JSON array), who declared
    // it and when, and the seq of the event that records the declaration.
    // A withdrawal deletes the row; an offboarding of the person deletes
    // every row naming them (side-tables.ts). The write gate reads the rows
    // of a scope only after that scope's marks show a declaration
    // (plane/consent.ts declaredLookup). A side table, as migrations 6 to 8
    // are: no event body, item or explanation changes and schema_version
    // stays (AGENTS.md rule 5). Not a projection: rebuild() leaves it alone.
    // `agent` is 1 for a declaration an agent made under delegated authority
    // and `seen_at` the time the person saw it (card TW40's review, F6);
    // under erasure.mode shred the topic and carve-outs are sealed under the
    // person scope's data key (F4). Card TW40 merged before cards TW8 and
    // TW11, so it holds id 9.
    id: 9,
    name: "consent opt-outs a person declared (card TW40)",
    up: {
      sqlite: `
      CREATE TABLE consent_opt_outs (
        id TEXT PRIMARY KEY,
        scope TEXT NOT NULL,
        topic TEXT,
        source TEXT,
        window_since TEXT,
        window_until TEXT,
        except_topics TEXT,
        declared_by TEXT NOT NULL,
        declared_at TEXT NOT NULL,
        declared_seq INTEGER NOT NULL,
        agent INTEGER NOT NULL DEFAULT 0,
        seen_at TEXT
      );
      CREATE INDEX consent_opt_outs_scope ON consent_opt_outs (scope, declared_seq);
    `,
      postgres: `
      CREATE TABLE consent_opt_outs (
        id TEXT COLLATE "C" PRIMARY KEY,
        scope TEXT COLLATE "C" NOT NULL,
        topic TEXT,
        source TEXT,
        window_since TEXT,
        window_until TEXT,
        except_topics TEXT,
        declared_by TEXT COLLATE "C" NOT NULL,
        declared_at TEXT NOT NULL,
        declared_seq BIGINT NOT NULL,
        agent INTEGER NOT NULL DEFAULT 0,
        seen_at TEXT
      );
      CREATE INDEX consent_opt_outs_scope ON consent_opt_outs (scope, declared_seq);
    `,
    },
  },
  {
    // Card TW11, ADR 0069 (plane/withhold.ts). One row per withhold a person
    // set for their own person scope with `engram withhold` or `engram
    // pause` (or their routes and tools): its id, the person, what it holds
    // back (`target`: an item, a facet, or the whole scope, a pause), the
    // item or the facet, WeClone's level (ADR 0065), its end (exclusive;
    // null until lifted), who set it and when, the seq of the event that
    // records it, and whether an agent set it under delegated authority. A
    // release or a resume deletes the row; an offboarding of the person
    // deletes every row naming them (side-tables.ts). The read filter reads
    // the rows only once the log holds an allowed set or pause (read.ts,
    // logHead's mark), so a log that never held one runs no statement it did
    // not run before. A side table, as migrations 6 to 9 are: no event body,
    // item or explanation changes and schema_version stays (AGENTS.md rule
    // 5). Not a projection: rebuild() leaves it alone.
    id: 10,
    name: "withholds and pauses a person set (card TW11)",
    up: {
      sqlite: `
      CREATE TABLE withholds (
        id TEXT PRIMARY KEY,
        person TEXT NOT NULL,
        target TEXT NOT NULL,
        item_id TEXT,
        facet TEXT,
        level TEXT NOT NULL,
        until TEXT,
        set_by TEXT NOT NULL,
        set_at TEXT NOT NULL,
        set_seq INTEGER NOT NULL,
        agent INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX withholds_person ON withholds (person, set_seq);
    `,
      postgres: `
      CREATE TABLE withholds (
        id TEXT COLLATE "C" PRIMARY KEY,
        person TEXT COLLATE "C" NOT NULL,
        target TEXT NOT NULL,
        item_id TEXT COLLATE "C",
        facet TEXT,
        level TEXT NOT NULL,
        until TEXT,
        set_by TEXT COLLATE "C" NOT NULL,
        set_at TEXT NOT NULL,
        set_seq BIGINT NOT NULL,
        agent INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX withholds_person ON withholds (person, set_seq);
    `,
    },
  },
  {
    // Card TW34, ADR 0042's amendment of 2026-12-06. A token's `act` claim
    // (RFC 8693 section 4.1: the agent the token's issuer says acts for its
    // subject, nested for a chain), recorded beside the event a served
    // surface appends for it, as canonical JSON, or null: an API key, the
    // waiver, a token without one, or a malformed or oversized one
    // (packages/server/src/auth.ts actClaim). It decides nothing. Nullable,
    // so every existing row reads as before, and the chain digests it only
    // when it is not null (log/chain.ts attestationRecord), so every digest
    // already chained is unchanged. A side table's column: no event body
    // changes and schema_version stays (AGENTS.md rule 5).
    id: 11,
    name: "event attestations: a token's act claim (card TW34)",
    up: "ALTER TABLE event_attestations ADD COLUMN act TEXT;",
  },
  {
    // Card TW19 (ADR 0070): whether a person's voice profile is locked, so a
    // learner's proposal is refused. One row per person whose voice was ever
    // locked or unlocked: the state, whether the last change was an agent's
    // under the person's delegated authority, and whether the person has
    // seen it (a notice until then), and whether an agent hid the AI label on
    // a draft to the person, not yet seen (card TW19's review). Each change is one `gate` event; the
    // person's offboarding deletes the row (side-tables.ts). A side table, as
    // migrations 6 to 10 are: no event body, item or explanation changes and
    // schema_version stays (AGENTS.md rule 5). Not a projection: rebuild()
    // leaves it alone. Id 12: card TW34 took 11.
    id: 12,
    name: "voice profile locks (card TW19)",
    up: {
      sqlite: `
      CREATE TABLE voice_locks (
        person TEXT PRIMARY KEY,
        locked INTEGER NOT NULL,
        agent INTEGER NOT NULL DEFAULT 0,
        seen INTEGER NOT NULL DEFAULT 1,
        label_notice INTEGER NOT NULL DEFAULT 0,
        set_at TEXT NOT NULL,
        set_seq INTEGER NOT NULL
      );
    `,
      postgres: `
      CREATE TABLE voice_locks (
        person TEXT COLLATE "C" PRIMARY KEY,
        locked INTEGER NOT NULL,
        agent INTEGER NOT NULL DEFAULT 0,
        seen INTEGER NOT NULL DEFAULT 1,
        label_notice INTEGER NOT NULL DEFAULT 0,
        set_at TEXT NOT NULL,
        set_seq BIGINT NOT NULL
      );
    `,
    },
  },
  {
    // Card TW18, ADR 0053 as card TW18 amends it. A person's review-first
    // marks: answers of their twin held for their review before they leave,
    // when the ask's evidence holds a fact of a facet (`facet`), when one
    // asker asked (`asker`), or always (`all`). Each set or clear is one
    // gate event naming no scope; the row records who set it, when, at which
    // seq, and whether an agent set it under delegated authority. A clear
    // deletes the row; an offboarding deletes every row naming the person,
    // as the person, the setter or the asker (side-tables.ts). The responder
    // reads the rows only when it is about to record an answer (plane/
    // twin-answer.ts twinAnswerHold), so a log that never held a mark runs no
    // statement it did not run before but that one read. A side table, as
    // migrations 6 to 10 are: no event body, item or explanation changes and
    // schema_version stays (AGENTS.md rule 5). Not a projection: rebuild()
    // leaves it alone.
    id: 13,
    name: "review-first marks a person set on their twin's answers (card TW18)",
    up: {
      sqlite: `
      CREATE TABLE review_marks (
        id TEXT PRIMARY KEY,
        person TEXT NOT NULL,
        target TEXT NOT NULL,
        facet TEXT,
        asker TEXT,
        set_by TEXT NOT NULL,
        set_at TEXT NOT NULL,
        set_seq INTEGER NOT NULL,
        agent INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX review_marks_person ON review_marks (person, set_seq);
    `,
      postgres: `
      CREATE TABLE review_marks (
        id TEXT COLLATE "C" PRIMARY KEY,
        person TEXT COLLATE "C" NOT NULL,
        target TEXT NOT NULL,
        facet TEXT,
        asker TEXT COLLATE "C",
        set_by TEXT COLLATE "C" NOT NULL,
        set_at TEXT NOT NULL,
        set_seq BIGINT NOT NULL,
        agent INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX review_marks_person ON review_marks (person, set_seq);
    `,
    },
  },
];

/**
 * Applies pending migrations in id order; returns the ids it applied.
 *
 * Safe when several processes open one fresh log at once (card E1.9): the
 * migrations table is created, and each migration re-read and applied, inside
 * a transaction, which holds the log's lock (SQLite: BEGIN IMMEDIATE;
 * Postgres: the log's advisory lock, transaction.ts). A migration another
 * process applied after this one first read the table is skipped, not
 * applied twice, and is not in the ids returned. Every call takes the lock
 * once, for the table's creation, even on an up-to-date log; the first read
 * of the table, outside any transaction, spares such a log a lock per
 * migration. The wait is bounded: a racer behind a migration slower than the
 * busy timeout (SQLite, 5 s) or the statement timeout (Postgres) fails rather
 * than waits.
 */
export function migrate(db: Db, migrations: readonly Migration[] = MIGRATIONS): number[] {
  const create =
    "CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL)";
  const ids = () =>
    new Set(
      db
        .prepare("SELECT id FROM schema_migrations")
        .all()
        .map((r) => Number(r.id)),
    );
  // Two concurrent CREATE TABLE IF NOT EXISTS can both find the table absent
  // on Postgres, and the second then fails on the catalogue; under the lock
  // the second finds it.
  db.transaction(() => db.exec(create));
  const seen = ids();
  const applied: number[] = [];
  for (const m of [...migrations].sort((a, b) => a.id - b.id)) {
    if (seen.has(m.id)) continue;
    const ran = db.transaction(() => {
      if (ids().has(m.id)) return false;
      db.exec(migrationText(m, db.dialect));
      db.prepare("INSERT INTO schema_migrations (id, name) VALUES (?, ?)").run(m.id, m.name);
      return true;
    });
    if (ran) applied.push(m.id);
  }
  return applied;
}
