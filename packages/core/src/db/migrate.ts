// Forward-only migrations, each applied once inside its own transaction. One
// list for every backend (ADR 0024): a migration whose text differs by dialect
// gives one text per dialect, and the rest is shared.
import { fillIndexedProjection, fillReachEpoch } from "../events.ts";
import { clearTextIndex, fillTextIndex, reindexSigma } from "../plane/text-index.ts";
import type { Db, Dialect } from "./db.ts";
import {
  overReadableBodies,
  principalColumns,
  type ReadsBodies,
  rewrittenVersionOne,
  storeRefColumns,
} from "./migrate-bodies.ts";

export interface Migration {
  id: number;
  name: string;
  up: string | Readonly<Record<Dialect, string>>;
  /**
   * What the SQL cannot compute, run after it in the same transaction (card
   * GV3): code over the rows the SQL left, a batch at a time, never the whole
   * table at once.
   */
  fill?: (db: Db) => void;
  /**
   * The stored bodies its SQL reads, when it reads any: one its database's
   * JSON reader refuses steps aside while it runs (card GV72, migrate-bodies.ts).
   */
  reads?: ReadsBodies;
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
    reads: { tables: ["items"], columns: storeRefColumns },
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
    reads: { tables: ["events", "items", "explanations"], rewrite: rewrittenVersionOne },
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
  {
    // Card GV3 (ADR 0072, decision 7): the indexed projection, so a read and
    // a write touch only the rows they need. The item projection gains
    // columns copied from each body (scope, owner, class, validity, the
    // expiry of the item's own ttl), the keyed digest of its content (an
    // HMAC under the log's first digest key, `hmac-sha256:<id>:<hex>`, or a
    // plain `sha256:<hex>` on a log that keeps no key, as adoption notes are
    // written; null where this handle cannot open the key or the content,
    // which a lookup then reads from the body) and the rule of the retire or
    // evict event that last changed it (null after any other change). Four
    // side tables: `item_grants`, one row per grant on a projected item;
    // `item_counts`, the projected items per scope, class and status;
    // `read_counts`, how many read events returned each item (their
    // `item_ids`, the input retention's utility counts); and
    // `projection_head`, one row: the log's last event, its highest ts
    // compared as instants, whether it ever held an allowed withhold or
    // pause, the projected items in all, the digest key the column is keyed
    // under, and how many rows hold no digest yet (unkeyed, which a handle
    // that opens the key fills a batch at a time; items_unkeyed finds them).
    // Every one is a projection of the log: written by
    // events.ts `project` in appendEvent's transaction and recomputed by
    // rebuild(). The SQL copies what it can from the bodies; `fill` computes
    // the ttl expiries, the digests and the head a batch at a time. A side
    // table and columns: no event body, item or explanation changes and
    // schema_version stays (AGENTS.md rule 5, ADR 0038's pattern).
    id: 14,
    name: "the indexed projection (card GV3)",
    reads: { tables: ["events", "items"], columns: principalColumns },
    up: {
      sqlite: `
      ALTER TABLE items ADD COLUMN scope TEXT;
      ALTER TABLE items ADD COLUMN owner TEXT;
      ALTER TABLE items ADD COLUMN class TEXT;
      ALTER TABLE items ADD COLUMN valid_from TEXT;
      ALTER TABLE items ADD COLUMN valid_to TEXT;
      ALTER TABLE items ADD COLUMN ttl_expires TEXT;
      ALTER TABLE items ADD COLUMN content_digest TEXT;
      ALTER TABLE items ADD COLUMN retired_by TEXT;
      UPDATE items SET
        scope = json_extract(body, '$.scope'),
        owner = json_extract(body, '$.owner'),
        class = json_extract(body, '$.class'),
        valid_from = json_extract(body, '$.valid_from'),
        valid_to = json_extract(body, '$.valid_to'),
        retired_by = (SELECT CASE WHEN e.op IN ('retire', 'evict')
                        THEN json_extract(e.body, '$.policy_id') END
                      FROM events e WHERE e.item_id = items.id AND e.decision = 'allow'
                        AND e.op IN ('write', 'update', 'promote', 'retire', 'evict')
                      ORDER BY e.seq DESC LIMIT 1);
      CREATE INDEX items_scope ON items (scope, class, status, id);
      CREATE INDEX items_digest ON items (scope, content_digest);
      CREATE INDEX items_unkeyed ON items (id) WHERE content_digest IS NULL;
      CREATE TABLE item_grants (
        item_id TEXT NOT NULL,
        pos INTEGER NOT NULL,
        holder TEXT NOT NULL,
        class TEXT,
        expires TEXT,
        PRIMARY KEY (item_id, pos)
      );
      CREATE INDEX item_grants_holder ON item_grants (holder, item_id);
      INSERT INTO item_grants (item_id, pos, holder, class, expires)
        SELECT items.id, g.key, json_extract(g.value, '$.to'),
               json_extract(g.value, '$.class'), json_extract(g.value, '$.expires')
        FROM items, json_each(items.body, '$.grants') g;
      CREATE TABLE item_counts (
        scope TEXT NOT NULL,
        class TEXT NOT NULL,
        status TEXT NOT NULL,
        n INTEGER NOT NULL,
        PRIMARY KEY (scope, class, status)
      );
      INSERT INTO item_counts (scope, class, status, n)
        SELECT scope, class, status, count(*) FROM items GROUP BY scope, class, status;
      CREATE TABLE read_counts (item_id TEXT PRIMARY KEY, n INTEGER NOT NULL);
      INSERT INTO read_counts (item_id, n)
        SELECT j.value, count(*) FROM events, json_each(events.body, '$.item_ids') j
        WHERE events.op = 'read' AND json_type(events.body, '$.item_ids') = 'array'
        GROUP BY j.value;
      CREATE TABLE projection_head (
        k INTEGER PRIMARY KEY CHECK (k = 0),
        seq INTEGER NOT NULL,
        event_id TEXT NOT NULL,
        max_ts TEXT,
        withheld INTEGER NOT NULL,
        items INTEGER NOT NULL,
        digest_key TEXT,
        unkeyed INTEGER NOT NULL DEFAULT 0
      );
    `,
      postgres: `
      ALTER TABLE items ADD COLUMN scope TEXT COLLATE "C";
      ALTER TABLE items ADD COLUMN owner TEXT COLLATE "C";
      ALTER TABLE items ADD COLUMN class TEXT;
      ALTER TABLE items ADD COLUMN valid_from TEXT;
      ALTER TABLE items ADD COLUMN valid_to TEXT;
      ALTER TABLE items ADD COLUMN ttl_expires TEXT;
      ALTER TABLE items ADD COLUMN content_digest TEXT COLLATE "C";
      ALTER TABLE items ADD COLUMN retired_by TEXT;
      UPDATE items SET
        scope = body::jsonb ->> 'scope',
        owner = body::jsonb ->> 'owner',
        class = body::jsonb ->> 'class',
        valid_from = body::jsonb ->> 'valid_from',
        valid_to = body::jsonb ->> 'valid_to',
        retired_by = (SELECT CASE WHEN e.op IN ('retire', 'evict')
                        THEN e.body::jsonb ->> 'policy_id' END
                      FROM events e WHERE e.item_id = items.id AND e.decision = 'allow'
                        AND e.op IN ('write', 'update', 'promote', 'retire', 'evict')
                      ORDER BY e.seq DESC LIMIT 1);
      CREATE INDEX items_scope ON items (scope, class, status, id);
      CREATE INDEX items_digest ON items (scope, content_digest);
      CREATE INDEX items_unkeyed ON items (id) WHERE content_digest IS NULL;
      CREATE TABLE item_grants (
        item_id TEXT COLLATE "C" NOT NULL,
        pos INTEGER NOT NULL,
        holder TEXT COLLATE "C" NOT NULL,
        class TEXT,
        expires TEXT,
        PRIMARY KEY (item_id, pos)
      );
      CREATE INDEX item_grants_holder ON item_grants (holder, item_id);
      INSERT INTO item_grants (item_id, pos, holder, class, expires)
        SELECT items.id, (g.ord - 1)::int, g.value ->> 'to', g.value ->> 'class', g.value ->> 'expires'
        FROM items, jsonb_array_elements(CASE WHEN jsonb_typeof(items.body::jsonb -> 'grants') = 'array'
            THEN items.body::jsonb -> 'grants' ELSE '[]'::jsonb END)
          WITH ORDINALITY AS g(value, ord);
      CREATE TABLE item_counts (
        scope TEXT COLLATE "C" NOT NULL,
        class TEXT NOT NULL,
        status TEXT NOT NULL,
        n BIGINT NOT NULL,
        PRIMARY KEY (scope, class, status)
      );
      INSERT INTO item_counts (scope, class, status, n)
        SELECT scope, class, status, count(*) FROM items GROUP BY scope, class, status;
      CREATE TABLE read_counts (item_id TEXT COLLATE "C" PRIMARY KEY, n BIGINT NOT NULL);
      INSERT INTO read_counts (item_id, n)
        SELECT j.value, count(*) FROM events,
          jsonb_array_elements_text(CASE WHEN jsonb_typeof(events.body::jsonb -> 'item_ids') = 'array'
            THEN events.body::jsonb -> 'item_ids' ELSE '[]'::jsonb END) AS j(value)
        WHERE events.op = 'read' GROUP BY j.value;
      CREATE TABLE projection_head (
        k INTEGER PRIMARY KEY CHECK (k = 0),
        seq BIGINT NOT NULL,
        event_id TEXT COLLATE "C" NOT NULL,
        max_ts TEXT,
        withheld INTEGER NOT NULL,
        items BIGINT NOT NULL,
        digest_key TEXT,
        unkeyed BIGINT NOT NULL DEFAULT 0
      );
    `,
    },
    fill: fillIndexedProjection,
  },
  {
    // Card GV4 (ADR 0072 decision 7, the plan's rule 6): the reach epoch,
    // one row, the seq of the last event that can change what any actor
    // reaches (events.ts REACH_CHANGING), -1 while none has appended, and no
    // row for an empty log (the log's first event writes it). A principal snapshot
    // (plane/principal.ts) is keyed by it, never by the log's head, which
    // every read moves. Written by events.ts `project` in appendEvent's
    // transaction and recomputed by rebuild(); `fill` computes it from the
    // events' op and decision columns. A side table: no event body, item or
    // explanation changes and schema_version stays (AGENTS.md rule 5, ADR
    // 0038's pattern).
    id: 15,
    name: "the reach epoch (card GV4)",
    up: {
      sqlite: `
      CREATE TABLE reach_epoch (
        k INTEGER PRIMARY KEY CHECK (k = 0),
        seq INTEGER NOT NULL
      );
    `,
      postgres: `
      CREATE TABLE reach_epoch (
        k INTEGER PRIMARY KEY CHECK (k = 0),
        seq BIGINT NOT NULL
      );
    `,
    },
    fill: fillReachEpoch,
  },
  {
    // Card GV5: the plane's text index (plane/text-index.ts), over which
    // Plane.guard finds its candidates when the plane is built with
    // retrieval.pipeline index. `item_text_rows` holds one row per projected
    // item: its scope (the partition), whether its stored content is sealed
    // (then it holds no word: decision entry 2026-12-23-gv5-decision-shred).
    // `item_text` holds the postings: on SQLite an FTS5 table keyed by the
    // row's number, contentless (no copy of the text), deletes and
    // secure-delete on, under FTS5's ascii tokenizer, which leaves the
    // plane's words as they are; on Postgres a table under a btree key
    // (posting, item), sought per posting at every size. A posting is a word
    // prefixed by its scope's partition, so a query names only the
    // partitions it may read. A projection of the log: written by
    // events.ts `project` in appendEvent's transaction and recomputed by
    // rebuild(); `fill` builds it from the projected items a batch at a time.
    // Side tables: no event body, item or explanation changes and
    // schema_version stays (AGENTS.md rule 5, ADR 0038's pattern).
    id: 16,
    name: "the text index (card GV5)",
    up: {
      sqlite: `
      CREATE TABLE item_text_rows (
        n INTEGER PRIMARY KEY,
        item_id TEXT NOT NULL UNIQUE,
        scope TEXT NOT NULL,
        sealed INTEGER NOT NULL
      );
      CREATE INDEX item_text_rows_sealed ON item_text_rows (scope) WHERE sealed = 1;
      CREATE VIRTUAL TABLE item_text USING fts5(
        terms, content='', contentless_delete=1, tokenize='ascii', detail='none'
      );
      INSERT INTO item_text (item_text, rank) VALUES ('secure-delete', 1);
    `,
      postgres: `
      CREATE TABLE item_text_rows (
        item_id TEXT COLLATE "C" PRIMARY KEY,
        scope TEXT COLLATE "C" NOT NULL,
        sealed INTEGER NOT NULL
      );
      CREATE INDEX item_text_rows_sealed ON item_text_rows (scope) WHERE sealed = 1;
      CREATE TABLE item_text (
        posting TEXT COLLATE "C" NOT NULL,
        item_id TEXT COLLATE "C" NOT NULL,
        PRIMARY KEY (posting, item_id)
      );
      CREATE INDEX item_text_item ON item_text (item_id);
    `,
    },
    fill: fillTextIndex,
  },
  {
    // Card GV9 (ADR 0072, decision 10; ADR 0073, decision 30): schema
    // version 2, the sensitivity label on items. The item projection gains
    // two columns copied from each body, the stated level (`sensitivity`)
    // and category (`category`), null where the body states none, and an
    // index over them by scope for the clearance filter card GV10 builds.
    // No stored body is rewritten: the hash chain commits to stored bodies
    // and starts after the migrations that rewrote them (ADR 0038, decision
    // 6). A version 1 item's columns stay null rather than holding a
    // default, since the default is the policy's for its scope level and
    // class and a policy may change (card GV10 resolves it at read). Both
    // columns are a projection of the log: events.ts `project` writes them
    // in appendEvent's transaction and rebuild() recomputes them.
    id: 17,
    name: "the sensitivity label's projection columns (card GV9)",
    reads: { tables: ["items"] },
    up: {
      sqlite: `
      ALTER TABLE items ADD COLUMN sensitivity TEXT;
      ALTER TABLE items ADD COLUMN category TEXT;
      UPDATE items SET
        sensitivity = json_extract(body, '$.sensitivity'),
        category = json_extract(body, '$.category')
      WHERE json_extract(body, '$.sensitivity') IS NOT NULL
         OR json_extract(body, '$.category') IS NOT NULL;
      CREATE INDEX items_label ON items (scope, sensitivity, category, id);
    `,
      // Both label columns compare bytewise (COLLATE "C"), as every key
      // column of the log does, so an index range or order over the label is
      // the same on Postgres as on SQLite (GV9 review).
      postgres: `
      ALTER TABLE items ADD COLUMN sensitivity TEXT COLLATE "C";
      ALTER TABLE items ADD COLUMN category TEXT COLLATE "C";
      UPDATE items SET
        sensitivity = body::jsonb ->> 'sensitivity',
        category = body::jsonb ->> 'category'
      WHERE body::jsonb ->> 'sensitivity' IS NOT NULL
         OR body::jsonb ->> 'category' IS NOT NULL;
      CREATE INDEX items_label ON items (scope, sensitivity, category, id);
    `,
    },
  },
  {
    // Card GV18 (ADR 0038's amendment of 2026-12-23): the cuts of the log.
    // `rollups`, one row per read-event rollup (log/rollup.ts): its seq
    // range, how many read events and explanation rows it moved, its
    // boundary's chain position, its checkpoint's size and root, and its
    // file's name and sha256; `segments`, one row per content segment
    // (log/segment.ts): its chain positions, its events' first and last seq,
    // its checkpoint and its file. Neither is read by a verification, which
    // reads the boundaries the chain holds; they name the files a cut wrote.
    // The log's own tables, no person's (side-tables.ts). A side table: no
    // event body, item or explanation changes and schema_version stays
    // (AGENTS.md rule 5, ADR 0038's pattern).
    id: 18,
    name: "the cuts of the log: rollups and segments (card GV18)",
    up: {
      sqlite: `
      CREATE TABLE rollups (
        n INTEGER PRIMARY KEY,
        from_seq INTEGER NOT NULL,
        through_seq INTEGER NOT NULL,
        events INTEGER NOT NULL,
        explanations INTEGER NOT NULL,
        pos INTEGER NOT NULL,
        size INTEGER NOT NULL,
        root TEXT NOT NULL,
        file TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        at TEXT NOT NULL
      );
      CREATE TABLE segments (
        n INTEGER PRIMARY KEY,
        from_pos INTEGER NOT NULL,
        through_pos INTEGER NOT NULL,
        events INTEGER NOT NULL,
        first_seq INTEGER,
        last_seq INTEGER,
        size INTEGER NOT NULL,
        root TEXT NOT NULL,
        file TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        at TEXT NOT NULL
      );
    `,
      postgres: `
      CREATE TABLE rollups (
        n INTEGER PRIMARY KEY,
        from_seq BIGINT NOT NULL,
        through_seq BIGINT NOT NULL,
        events BIGINT NOT NULL,
        explanations BIGINT NOT NULL,
        pos BIGINT NOT NULL,
        size BIGINT NOT NULL,
        root TEXT NOT NULL,
        file TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        at TEXT NOT NULL
      );
      CREATE TABLE segments (
        n INTEGER PRIMARY KEY,
        from_pos BIGINT NOT NULL,
        through_pos BIGINT NOT NULL,
        events BIGINT NOT NULL,
        first_seq BIGINT,
        last_seq BIGINT,
        size BIGINT NOT NULL,
        root TEXT NOT NULL,
        file TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        at TEXT NOT NULL
      );
    `,
    },
  },
  {
    // Card GV32, pull request 1 (schema version 3, ADR 0002's amendment of
    // card GV32): the governance heads. One row per thing governed: the
    // policy (kind `policy`, subject the empty string) and each actor's
    // memberships, level and source as the served surfaces configured them
    // (kind `membership`, subject the actor's id): the digest and canonical
    // state last recorded, and the seq of the governance event that recorded
    // it. Card GV32b's `recordPolicy` and `recordMembership` read a head by
    // its key, one index seek, and replace it in the transaction that
    // appends their event, so a change is recorded once and an unchanged
    // reread appends nothing. A projection of those events: the state each
    // names is in the event's own body. The log's own table (side-tables.ts).
    // Nothing writes it before card GV32b. No event body, item or
    // explanation changes: the stored bodies stay at the versions they were
    // written at, and only a new event naming its policy's sha256 is version
    // 3 (AGENTS.md rule 5).
    id: 19,
    name: "the governance heads: the policy and memberships last recorded (card GV32)",
    up: {
      sqlite: `
      CREATE TABLE governance_heads (
        kind TEXT NOT NULL CHECK (kind IN ('policy', 'membership')),
        subject TEXT NOT NULL,
        digest TEXT NOT NULL,
        state TEXT NOT NULL,
        seq INTEGER NOT NULL,
        PRIMARY KEY (kind, subject)
      );
    `,
      // Keys compare bytewise (COLLATE "C"), as every key column of the log does.
      postgres: `
      CREATE TABLE governance_heads (
        kind TEXT COLLATE "C" NOT NULL CHECK (kind IN ('policy', 'membership')),
        subject TEXT COLLATE "C" NOT NULL,
        digest TEXT NOT NULL,
        state TEXT NOT NULL,
        seq BIGINT NOT NULL,
        PRIMARY KEY (kind, subject)
      );
    `,
    },
  },
  {
    // Card GV19 (ADR 0072 decision 7, ADR 0073 decision 21): the snapshot at
    // open. `projection_snapshots`, one row per snapshot a cut saved
    // (log/snapshot.ts): the cut (rollup or seal) and its number, the chain
    // position of its boundary, the checkpoint it is bound to (size, root
    // and the chain's hash at the boundary), the last event the projection
    // covers, the digest the boundary commits to, the codec, the sizes, the
    // sha256 of the compressed bytes and the bytes themselves as base64
    // (both backends keep text alike). At most two are kept; an offboarding
    // that erases deletes every one. `reach_epoch.gen` counts the rebuilds
    // of the projection (card GV52, row 9): a rebuild on another handle or
    // process moves the principal snapshot's key though no event appends.
    // The fill re-indexes the items whose words the final sigma's fold
    // changes (card GV52, row 40). Side tables and a column of one: no event
    // body, item or explanation changes and schema_version stays (AGENTS.md
    // rule 5, ADR 0038's pattern).
    id: 20,
    name: "the snapshot at open (card GV19)",
    up: {
      sqlite: `
      CREATE TABLE projection_snapshots (
        n INTEGER PRIMARY KEY,
        cut TEXT NOT NULL,
        cut_n INTEGER NOT NULL,
        pos INTEGER NOT NULL,
        size INTEGER NOT NULL,
        root TEXT NOT NULL,
        head TEXT NOT NULL,
        seq INTEGER NOT NULL,
        digest TEXT NOT NULL,
        codec TEXT NOT NULL,
        raw_bytes INTEGER NOT NULL,
        bytes INTEGER NOT NULL,
        items INTEGER NOT NULL,
        sha256 TEXT NOT NULL,
        body TEXT NOT NULL,
        at TEXT NOT NULL
      );
      ALTER TABLE reach_epoch ADD COLUMN gen INTEGER NOT NULL DEFAULT 0;
    `,
      postgres: `
      CREATE TABLE projection_snapshots (
        n INTEGER PRIMARY KEY,
        cut TEXT NOT NULL,
        cut_n INTEGER NOT NULL,
        pos BIGINT NOT NULL,
        size BIGINT NOT NULL,
        root TEXT NOT NULL,
        head TEXT NOT NULL,
        seq BIGINT NOT NULL,
        digest TEXT NOT NULL,
        codec TEXT NOT NULL,
        raw_bytes BIGINT NOT NULL,
        bytes BIGINT NOT NULL,
        items BIGINT NOT NULL,
        sha256 TEXT NOT NULL,
        body TEXT NOT NULL,
        at TEXT NOT NULL
      );
      ALTER TABLE reach_epoch ADD COLUMN gen BIGINT NOT NULL DEFAULT 0;
    `,
    },
    fill: reindexSigma,
  },
  {
    // Card GV10 (ADR 0073, decision 8 and its amendment's decision 30): the
    // text index partitioned by class and stated label as well as scope
    // (plane/text-index.ts partitionOf), so a guard reads no posting of an
    // item above the asker's clearance. The index is
    // emptied and filled again from the projected items as stored, every
    // posting in its item's new partition. A projection of the log, as
    // migration 16's fill is; no event body, item or explanation changes and
    // schema_version stays (AGENTS.md rule 5, ADR 0038's pattern).
    // Card GV10's fix pass: `item_counts` keyed by stated level and stated
    // category too ('' for a label absent), so the items of one partition
    // are counted apart, and an index of the items by owner: a read by id or
    // a guard over candidates under clearance counts what its reader reaches
    // from the counts of the partitions it is cleared for and a seek of its
    // own items, never a count of a scope's items (items.ts reachableCount).
    // The table is dropped and made again from the items, as migration 14
    // made it; a write runs the statements it ran before. A projection of
    // the log, kept by events.ts project.
    id: 21,
    name: "the text index partitioned by class and label, and the items counted per label (card GV10)",
    up: {
      sqlite: `
      DROP TABLE item_counts;
      CREATE TABLE item_counts (
        scope TEXT NOT NULL,
        class TEXT NOT NULL,
        status TEXT NOT NULL,
        sensitivity TEXT NOT NULL,
        category TEXT NOT NULL,
        n INTEGER NOT NULL,
        PRIMARY KEY (scope, class, status, sensitivity, category)
      );
      INSERT INTO item_counts (scope, class, status, sensitivity, category, n)
        SELECT scope, class, status, coalesce(sensitivity, ''), coalesce(category, ''), count(*)
        FROM items GROUP BY scope, class, status, coalesce(sensitivity, ''), coalesce(category, '');
      CREATE INDEX items_owner ON items (owner, scope);
    `,
      postgres: `
      DROP TABLE item_counts;
      CREATE TABLE item_counts (
        scope TEXT COLLATE "C" NOT NULL,
        class TEXT NOT NULL,
        status TEXT NOT NULL,
        sensitivity TEXT COLLATE "C" NOT NULL,
        category TEXT COLLATE "C" NOT NULL,
        n BIGINT NOT NULL,
        PRIMARY KEY (scope, class, status, sensitivity, category)
      );
      INSERT INTO item_counts (scope, class, status, sensitivity, category, n)
        SELECT scope, class, status, coalesce(sensitivity, ''), coalesce(category, ''), count(*)
        FROM items GROUP BY scope, class, status, coalesce(sensitivity, ''), coalesce(category, '');
      CREATE INDEX items_owner ON items (owner, scope);
    `,
    },
    fill: (db) => {
      clearTextIndex(db);
      fillTextIndex(db);
    },
  },
  {
    // Card GV21 (ADR 0072 decision 14; ADR 0073 decision 12; ADR 0024's
    // amendment of 2026-12-25): the writer lease of a served log (db/lease.ts).
    // At most one row, written by the first lease taken (none before it, so an
    // emptied log is a freshly migrated one; epoch 0 then): the fencing epoch,
    // raised by one each time a server takes the lease, the holder's own random
    // token, who holds it and since when, and when it was let go. The token is
    // there for a failover or a restore that lost the row: the next server then
    // takes an epoch another one holds already, and only the token tells the two
    // apart (the card's third review). The lease's
    // exclusion is not in the row (a session-level advisory lock on Postgres,
    // an exclusive lock file on SQLite): the row holds the epoch, which every
    // transaction of the holding handle checks, with the token, under the log's
    // lock, so a writer whose epoch or token is not the row's commits nothing. On Postgres the
    // check is a function, engram_fence, which fails the transaction with
    // SQLSTATE EL001, so it costs no round trip of its own. A side table that
    // names no person (side-tables.ts); no event body, item or explanation
    // changes and schema_version stays (AGENTS.md rule 5, ADR 0038's pattern).
    id: 22,
    name: "the writer lease and its fencing epoch (card GV21)",
    up: {
      sqlite: `
      CREATE TABLE writer_lease (
        k INTEGER PRIMARY KEY CHECK (k = 0),
        epoch INTEGER NOT NULL,
        token TEXT NOT NULL,
        holder TEXT,
        taken_at TEXT,
        released_at TEXT
      );
    `,
      postgres: `
      CREATE TABLE writer_lease (
        k INTEGER PRIMARY KEY CHECK (k = 0),
        epoch BIGINT NOT NULL,
        token TEXT NOT NULL,
        holder TEXT,
        taken_at TEXT,
        released_at TEXT
      );
      CREATE FUNCTION engram_fence(held BIGINT, own TEXT) RETURNS INTEGER LANGUAGE plpgsql AS $fence$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM writer_lease WHERE k = 0 AND epoch = held AND token = own) THEN
          RAISE EXCEPTION 'the writer lease moved past epoch %: another server holds this log', held
            USING ERRCODE = 'EL001';
        END IF;
        RETURN 1;
      END
      $fence$;
    `,
    },
  },
  {
    // Card GV59d3, ADR 0077 (plane/store-marks.ts). What the plane remembers of
    // each store between two adoptions, so a store nobody changed is not read
    // again: `store`, a keyed digest of the store's canonical place, its
    // adapter's options and the scope adopted; `part` -1, the head (JSON), or
    // 0 to 255, the marks of the units whose digest starts with that byte (a
    // stamp each, and the ids of the records they hold). No content, file name
    // or path. Every row goes at an erasure. The table alone is made, whatever
    // the log's size: the first adoption after it checks the store whole and
    // fills it. A side table, as migrations 6 to 10 are: no event body, item
    // or explanation changes and schema_version stays (AGENTS.md rule 5). Not
    // a projection: rebuild() leaves it alone, and its new generation ends it.
    id: 23,
    name: "the marks of a store between adoptions (card GV59d3)",
    up: {
      sqlite: `
      CREATE TABLE store_marks (
        store TEXT NOT NULL,
        part INTEGER NOT NULL,
        body TEXT NOT NULL,
        PRIMARY KEY (store, part)
      );
    `,
      postgres: `
      CREATE TABLE store_marks (
        store TEXT COLLATE "C" NOT NULL,
        part INTEGER NOT NULL,
        body TEXT NOT NULL,
        PRIMARY KEY (store, part)
      );
    `,
    },
  },
  {
    // Card GV59d2 (ADR 0078): the approval queue by index. `approval_events`
    // holds, for each event that can open an approval request, the scope the
    // request lies in, and for each allowed promotion the item its own came
    // from, whose request it closes (plane/approval-events.ts).
    // `former_contents` holds a digest of what an item said before it was
    // rewritten or moved (plane/former-contents.ts), for a promotion's
    // confirmations. Both are projections of the log, kept by events.ts
    // project and compared by `engram log verify --projection`, and used only
    // while `projection_head.approvals`, the event they are complete to, is the
    // log's last. This makes them empty and notes the last event of a log that has any, so it takes
    // no longer on a long log; the rows of the events up to it are made
    // afterwards, beside the work (plane/approval-fill.ts), and until then
    // every reader goes over the log as it did. No event body, item or
    // explanation changes and schema_version stays (AGENTS.md rule 5, ADR
    // 0038's pattern).
    id: 24,
    name: "the approval queue's events and the former contents (card GV59d2)",
    up: {
      sqlite: `
      CREATE TABLE approval_events (
        kind TEXT NOT NULL,
        key TEXT NOT NULL,
        seq INTEGER NOT NULL,
        item_id TEXT NOT NULL,
        PRIMARY KEY (kind, key, seq)
      ) WITHOUT ROWID;
      CREATE TABLE former_contents (
        seq INTEGER NOT NULL,
        own INTEGER NOT NULL,
        item_id TEXT NOT NULL,
        scope TEXT NOT NULL,
        digest TEXT,
        sealed INTEGER NOT NULL,
        PRIMARY KEY (item_id, seq, own)
      ) WITHOUT ROWID;
      CREATE INDEX former_contents_digest ON former_contents (scope, digest);
      CREATE TABLE approval_fill (
        k INTEGER PRIMARY KEY CHECK (k = 0),
        item_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        upto INTEGER NOT NULL
      );
      INSERT INTO approval_fill (k, item_id, seq, upto)
        SELECT 0, '', -1, t.s FROM (SELECT max(seq) AS s FROM events) t WHERE t.s IS NOT NULL;
      ALTER TABLE projection_head ADD COLUMN approvals TEXT;
      UPDATE projection_head SET approvals = '' WHERE event_id = '';
    `,
      postgres: `
      CREATE TABLE approval_events (
        kind TEXT COLLATE "C" NOT NULL,
        key TEXT COLLATE "C" NOT NULL,
        seq BIGINT NOT NULL,
        item_id TEXT COLLATE "C" NOT NULL,
        PRIMARY KEY (kind, key, seq)
      );
      CREATE TABLE former_contents (
        seq BIGINT NOT NULL,
        own INTEGER NOT NULL,
        item_id TEXT COLLATE "C" NOT NULL,
        scope TEXT COLLATE "C" NOT NULL,
        digest TEXT COLLATE "C",
        sealed INTEGER NOT NULL,
        PRIMARY KEY (item_id, seq, own)
      );
      CREATE INDEX former_contents_digest ON former_contents (scope, digest);
      CREATE TABLE approval_fill (
        k INTEGER PRIMARY KEY CHECK (k = 0),
        item_id TEXT COLLATE "C" NOT NULL,
        seq BIGINT NOT NULL,
        upto BIGINT NOT NULL
      );
      INSERT INTO approval_fill (k, item_id, seq, upto)
        SELECT 0, '', -1, t.s FROM (SELECT max(seq) AS s FROM events) t WHERE t.s IS NOT NULL;
      ALTER TABLE projection_head ADD COLUMN approvals TEXT;
      UPDATE projection_head SET approvals = '' WHERE event_id = '';
    `,
    },
  },
  {
    // Card GV59d4 (ADR 0080): the timeline's lanes and totals, which let a page
    // of the events a viewer may see and their counts be read without reading
    // the log (plane/timeline-table.ts says what each row is). This migration
    // makes the tables alone and fills nothing: `projection_head.timeline`,
    // the id of the last event they hold, names none, and whoever has the log
    // open fills them from the events in transactions of their own
    // (plane/timeline-fill.ts), so nobody waits and a stop half way costs a
    // batch. Until then a page is read the long way. Derived from the events, kept by events.ts project,
    // emptied by rebuild() and filled again after it; never evidence. Side tables: no
    // event body, item or explanation changes and schema_version stays
    // (AGENTS.md rule 5, ADR 0038's pattern).
    id: 25,
    name: "the timeline's lanes and totals (card GV59d4)",
    up: {
      sqlite: `
      CREATE TABLE timeline_lanes (
        lane TEXT NOT NULL,
        seq INTEGER NOT NULL,
        PRIMARY KEY (lane, seq)
      ) WITHOUT ROWID;
      CREATE TABLE timeline_apart (
        scope TEXT NOT NULL,
        item_id TEXT NOT NULL,
        carried INTEGER NOT NULL,
        PRIMARY KEY (scope, item_id)
      ) WITHOUT ROWID;
      CREATE TABLE timeline_totals (
        scope TEXT NOT NULL,
        day TEXT NOT NULL,
        side TEXT NOT NULL,
        other TEXT NOT NULL,
        op TEXT NOT NULL,
        decision TEXT NOT NULL,
        policy_id TEXT NOT NULL,
        actor TEXT NOT NULL,
        kind TEXT NOT NULL,
        n INTEGER NOT NULL,
        PRIMARY KEY (scope, day, side, other, op, decision, policy_id, actor, kind)
      ) WITHOUT ROWID;
      CREATE TABLE timeline_marks (
        key TEXT PRIMARY KEY,
        seq INTEGER NOT NULL
      ) WITHOUT ROWID;
      ALTER TABLE projection_head ADD COLUMN timeline TEXT NOT NULL DEFAULT '';
    `,
      // Every key compares bytewise (COLLATE "C"), as every key column of the log does.
      postgres: `
      CREATE TABLE timeline_lanes (
        lane TEXT COLLATE "C" NOT NULL,
        seq BIGINT NOT NULL,
        PRIMARY KEY (lane, seq)
      );
      CREATE TABLE timeline_apart (
        scope TEXT COLLATE "C" NOT NULL,
        item_id TEXT COLLATE "C" NOT NULL,
        carried SMALLINT NOT NULL,
        PRIMARY KEY (scope, item_id)
      );
      CREATE TABLE timeline_totals (
        scope TEXT COLLATE "C" NOT NULL,
        day TEXT COLLATE "C" NOT NULL,
        side TEXT COLLATE "C" NOT NULL,
        other TEXT COLLATE "C" NOT NULL,
        op TEXT COLLATE "C" NOT NULL,
        decision TEXT COLLATE "C" NOT NULL,
        policy_id TEXT COLLATE "C" NOT NULL,
        actor TEXT COLLATE "C" NOT NULL,
        kind TEXT COLLATE "C" NOT NULL,
        n BIGINT NOT NULL,
        PRIMARY KEY (scope, day, side, other, op, decision, policy_id, actor, kind)
      );
      CREATE TABLE timeline_marks (
        key TEXT COLLATE "C" PRIMARY KEY,
        seq BIGINT NOT NULL
      );
      ALTER TABLE projection_head ADD COLUMN timeline TEXT COLLATE "C" NOT NULL DEFAULT '';
    `,
    },
  },
];

/**
 * A log that holds a migration this Engram does not know, or knows by another
 * name: a newer Engram's, or another program's (GV54 item 23). Its tables may
 * hold what this one would leave empty or read wrongly, so nothing is applied.
 */
export class LogNewerError extends Error {
  override readonly name = "LogNewerError";
  readonly unknown: readonly number[];
  constructor(unknown: readonly number[]) {
    super(
      `this log holds ${unknown.length === 1 ? "a migration" : "migrations"} this Engram does not know (${unknown.join(", ")}), so a newer Engram wrote it; update Engram; nothing was changed`,
    );
    this.unknown = unknown;
  }
}

/**
 * Applies pending migrations in id order; returns the ids it applied. Refuses,
 * having applied nothing, a log that holds one it does not know
 * (LogNewerError): every surface's opener refuses such a log already
 * (packages/server/src/workspace.ts logRefusal), and this holds for a script
 * that calls `migrate` alone. It is judged again under the lock of each
 * migration, since a newer Engram may be migrating the same log.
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
  const known = new Map([...MIGRATIONS, ...migrations].map((m) => [m.id, m.name]));
  const ids = () => {
    const rows = db.prepare("SELECT id, name FROM schema_migrations ORDER BY id").all();
    const unknown = rows.filter((r) => known.get(Number(r.id)) !== String(r.name));
    if (unknown.length > 0) throw new LogNewerError(unknown.map((r) => Number(r.id)));
    return new Set(rows.map((r) => Number(r.id)));
  };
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
      const sql = () => db.exec(migrationText(m, db.dialect));
      if (m.reads === undefined) sql();
      else overReadableBodies(db, m.reads, sql);
      m.fill?.(db);
      db.prepare("INSERT INTO schema_migrations (id, name) VALUES (?, ?)").run(m.id, m.name);
      return true;
    });
    if (ran) applied.push(m.id);
  }
  return applied;
}
