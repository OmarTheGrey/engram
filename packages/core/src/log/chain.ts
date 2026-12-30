// The tamper-evident event log (card E1.6, ADR 0038): a hash chain in side
// tables (migration 5), over a skeleton of each event that holds no content,
// so an offboarding's erasure leaves it verifiable.
//
// The skeleton is the whole event body in canonical form with exactly the
// parts an erasure rewrites (log/redact.ts) swapped for salted commitments:
// in an event carrying an item, its content and its provenance ref, hash and
// session entry id, and since card GV9 its sensitivity and category, each
// only when the item holds it (ADR 0038's amendment of 2026-12-23); in a lint
// event, the evidence after its reason's `<lint id> (<severity>): ` head (the
// whole reason when it has none).
// Everything else, every other reason included, is hashed as it is. Each
// event with committed parts gets one random salt, injected (core draws no
// randomness), kept until an erasure deletes it; the commitments stay in the
// chain, so the chain still verifies, and without the salt a commitment
// confirms no guess of a short value.
//
// The chain is a sequence of entries: a genesis (the backfill checkpoint:
// the log's random id and the seq the chain starts at; events before it are
// stated as unchained), one entry per event in seq order, and one manifest
// per offboarding (the sorted seqs of every event it redacted, and its erase
// events). Leaf i is SHA-256(0x00 || canonical(record i)) and the chain hash
// after it SHA-256(0x02 || hash(i-1) || leaf i): RFC 6962's leaf prefix, and a
// link prefix of its own (0x01 stays RFC 6962's interior node, used by the
// checkpoint's root, log/merkle.ts), with hash(-1) a constant of this format. A meta row (chain_head)
// anchors the head hash, the entry count and the last chained seq, so a tail
// cut with the row left stale is detected; one cut with the row rewritten is
// detected only by a checkpoint held outside the database (log/verify.ts).
//
// Which handles keep the chain: a handle registered with keepChain. The
// shared opener, openWorkspace().open() in packages/server, registers every
// log it opens with node:crypto salts, so the CLI, serve, mcp, the hook and
// the pi package all chain (review fix pass, E1.6-1). A handle not
// registered (the runner's and the bench's own) appends no link, so research
// runs pay nothing and change nothing; an event such a handle appends to a
// chained log verifies FAILED at the anchor ("not chained"), so a writer that
// skips the chain is visible, never trusted. `counts.unchained` counts only
// the events before the genesis.
// Appends run inside appendEvent's transaction, under the log's lock (card
// E2.6), so writers on several handles chain in seq order.
//
// Chain versions (card E1.9). Version 1 chains the event bodies only.
// Version 2 also chains each event's attestation (card E8.12's
// event_attestations row, migration 6, which a served surface writes in the
// statement call that appends the event, before this module links it): its
// digest joins the entry's data, beside the commitments, under the key
// `attestation`, and so the record its leaf hashes; an event with no row has
// no such key, and its record is version 1's. A new chain begins at version
// 2. A chain begun under version 1 still verifies as it is; the first event a
// keeping handle appends to it is preceded by one version entry
// ({kind: "version", version: 2}), from which on its attestations are
// chained. What version 1 chained before that entry vouches for no
// attestation row, and the verifier counts those rows as uncovered.
//
// A token's `act` claim (card TW34, migration 11) is a column of the row,
// digested as a key of the record only when it is not null, so a row
// without one, and every row chained before the column existed, digests
// byte for byte as before; no chain version moves. A log before migration
// 11 has no such column and is read as rows without one.
//
// Ported in part from huqan (https://github.com/ali-ulu/huqan, commit
// 0cbc5ec8a67407a432d6a4ec3b41082a1c0f118f, lib/hash-chain.js, Apache-2.0):
// one canonical serialisation and digest shared by the writer and the
// verifier, a genesis marker per chain so no other chain's records verify in
// its place, and the stored hash recomputed from its own record. The RFC 6962
// prefixes follow world-model-mcp (MIT, merkle.py, see log/merkle.ts); the
// timestamp and number rules are caura's and Compartment's lessons as the
// research reports them (docs/research/absorb/19-github-scout.md).
import { createHash, hash as digestOf } from "node:crypto";
import type { Db } from "../db/db.ts";
import { rowsBySeqSql } from "../db/values.ts";
import type { MemoryEvent, MemoryItem } from "../schema.ts";
import { keptAs } from "../text.ts";
import { normalTimestamp } from "../time.ts";
import { lintHead } from "./redact.ts";

/** The chain format's version a writer begins and keeps a chain at (card E1.9: 2 chains attestations). */
export const CHAIN_VERSION = 2;

/**
 * The chain version of a log that was cut (card GV18, ADR 0038's amendment
 * of 2026-12-23): 3 adds two kinds of entry, a rollup's boundary and a
 * segment's boundary, and the stub a rolled-up read event leaves in the
 * events table. A chain moves to it only at its first cut, by one version
 * entry; a log never cut stays at CHAIN_VERSION, appending and verifying
 * byte for byte as before.
 */
export const CUT_VERSION = 3;

/** The highest chain version this code reads. */
export const MAX_CHAIN_VERSION = CUT_VERSION;

/** The key of an event entry's data that holds its attestation's digest, from chain version 2. */
export const ATTESTATION_KEY = "attestation";

/** hash(-1): the constant the genesis links from (a genesis per log, huqan). */
export const CHAIN_SEED = createHash("sha256").update("engram event log chain v1").digest("hex");

/** Keys whose string values are timestamps (schema.ts Timestamp), canonicalised at nanosecond precision. */
const TIMESTAMP_KEYS = new Set(["ts", "valid_from", "valid_to", "expires"]);

/** The record's own keys by UTF-16 code unit; most come in that order already, as the chain wrote them. */
function sortedKeys(record: Record<string, unknown>): string[] {
  const keys = Object.keys(record);
  for (let i = 1; i < keys.length; i++)
    if ((keys[i - 1] as string) > (keys[i] as string)) return keys.sort();
  return keys;
}

/** A key as JSON writes it, kept for the few hundred the log's own records use. */
const KEY_TEXTS = new Map<string, string>();
function keyText(key: string): string {
  const known = KEY_TEXTS.get(key);
  if (known !== undefined) return known;
  const text = JSON.stringify(key);
  if (KEY_TEXTS.size < 512) KEY_TEXTS.set(key, text);
  return text;
}

function canon(value: unknown, key: string | null): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number":
      if (!Number.isFinite(value)) throw new TypeError(`chainCanonical: ${value} is not finite`);
      // ECMAScript's shortest round-trip form, as RFC 8785 uses; -0 is 0.
      return Object.is(value, -0) ? "0" : JSON.stringify(value);
    case "string": {
      if (key !== null && TIMESTAMP_KEYS.has(key)) {
        try {
          return JSON.stringify(normalTimestamp(value));
        } catch {
          // not a timestamp: hashed as it is
        }
      }
      return JSON.stringify(value);
    }
    case "object": {
      if (Array.isArray(value)) {
        let list = "";
        for (let i = 0; i < value.length; i++) list += (i === 0 ? "" : ",") + canon(value[i], null);
        return `[${list}]`;
      }
      const record = value as Record<string, unknown>;
      const keys = sortedKeys(record);
      let members = "";
      for (const k of keys) {
        const v = record[k];
        if (v !== undefined) members += `${members === "" ? "" : ","}${keyText(k)}:${canon(v, k)}`;
      }
      return `{${members}}`;
    }
    default:
      throw new TypeError(`chainCanonical: a ${typeof value} has no canonical form`);
  }
}

/**
 * The one canonical JSON the chain's writer and its verifier share: keys
 * sorted by UTF-16 code unit at every level, no whitespace, numbers in
 * ECMAScript's shortest round-trip form (integral numbers as integers, -0 as
 * 0, never NaN or an infinity), and the timestamps of `ts`, `valid_from`,
 * `valid_to` and `expires` at nanosecond precision in UTC (time.ts
 * normalTimestamp), so two writings of one instant hash alike. An undefined
 * object member is dropped, as JSON drops it; anything else not JSON throws.
 */
export function chainCanonical(value: unknown): string {
  return canon(value, null);
}

/** SHA-256 of the parts one after another, a string as its UTF-8, in hex. */
const sha256 = (...parts: (string | Uint8Array)[]): string =>
  digestOf("sha256", Buffer.concat(parts.map((p) => (typeof p === "string" ? Buffer.from(p) : p))));

/**
 * RFC 6962 leaf hash, SHA-256(0x00 || record), in hex. Hashed in one call
 * (card GV59d6: Node makes no hash object for it, and a log's every entry is
 * hashed three times over); the 0x00 is the character U+0000, whose UTF-8 is
 * that byte.
 */
export function leafHash(record: string): string {
  return digestOf("sha256", `\0${record}`);
}

/** A prefix and two hashes, written over at each call: no call keeps it. */
const PAIR = Buffer.alloc(65);

/** SHA-256(prefix || left || right), of two hex hashes, in hex. */
function pairHash(prefix: number, left: string, right: string): string {
  if (left.length === 64 && right.length === 64) {
    PAIR[0] = prefix;
    // Fewer than 32 bytes are written of a text that is not hex throughout.
    if (PAIR.write(left, 1, "hex") === 32 && PAIR.write(right, 33, "hex") === 32)
      return digestOf("sha256", PAIR);
  }
  return sha256(Uint8Array.of(prefix), Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

/** RFC 6962 node hash, SHA-256(0x01 || left || right), of two hex hashes, in hex. */
export function nodeHash(left: string, right: string): string {
  return pairHash(1, left, right);
}

/**
 * The chain hash after an entry, SHA-256(0x02 || previous || leaf), of two
 * hex hashes, in hex. Its own prefix, distinct from RFC 6962's 0x00 and 0x01
 * (review of card E1.6, E1.6-10), so no chain hash is a well-formed Merkle
 * interior node, and inclusion or consistency proofs over the RFC 6962 root
 * can be added without changing a chain.
 */
export function chainLink(prev: string, leaf: string): string {
  return pairHash(2, prev, leaf);
}

/** A part of an event that an erasure may rewrite, and so is committed rather than hashed. */
export type Part =
  | "content"
  | "provenance.ref"
  | "provenance.hash"
  | "provenance.session_entry_id"
  | "reason.evidence"
  // Card GV9: an item's label, committed only when the item holds it.
  | "sensitivity"
  | "category";

/**
 * The label's parts (card GV9). Each is committed only when the item holds
 * it, so the commitments and skeleton of an event with no label are what they
 * were before the card, and no chain version moves: no labelled event
 * predates them. An erasure drops the label (log/redact.ts); the skeleton
 * keeps the commitment, since its entry names the part.
 */
export const LABEL_PARTS = ["sensitivity", "category"] as const;

/** A part's value, or its absence (session_entry_id is optional, and an erasure removes it). */
type PartValue = { present: true; value: unknown } | { present: false };

/**
 * Whether the event carries an item, in the sense of the skeleton: an object.
 * A body edited to hold anything else is hashed as it is, so the verifier
 * reports it rather than throwing.
 */
function carriesItem(event: MemoryEvent): event is MemoryEvent & { item: MemoryItem } {
  return typeof event.item === "object" && event.item !== null && !Array.isArray(event.item);
}

/** The parts of `event` the skeleton commits to, by name. */
export function committedParts(event: MemoryEvent): Map<Part, PartValue> {
  const parts = new Map<Part, PartValue>();
  if (carriesItem(event)) {
    const provenance = (event.item.provenance ?? {}) as Partial<MemoryItem["provenance"]>;
    parts.set("content", { present: true, value: event.item.content });
    parts.set("provenance.ref", { present: true, value: provenance.ref });
    parts.set("provenance.hash", { present: true, value: provenance.hash });
    parts.set(
      "provenance.session_entry_id",
      provenance.session_entry_id === undefined
        ? { present: false }
        : { present: true, value: provenance.session_entry_id },
    );
    const held = event.item as Partial<Record<(typeof LABEL_PARTS)[number], unknown>>;
    for (const part of LABEL_PARTS)
      if (held[part] !== undefined) parts.set(part, { present: true, value: held[part] });
  }
  if (event.op === "lint" && typeof event.reason === "string") {
    const head = lintHead(event.reason);
    parts.set("reason.evidence", {
      present: true,
      value: head === null ? event.reason : event.reason.slice(head.length),
    });
  }
  return parts;
}

/** A salted commitment to one part: SHA-256 of a domain tag, the salt and the part, in canonical form. */
export function commitment(salt: Uint8Array, part: Part, value: PartValue): string {
  const digest = sha256(
    "engram.commitment.v1\n",
    salt,
    chainCanonical(
      value.present ? { part, present: true, value: value.value } : { part, present: false },
    ),
  );
  return `sha256:${digest}`;
}

/** The commitments to every committed part of `event` under `salt`. */
export function commitments(event: MemoryEvent, salt: Uint8Array): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [part, value] of committedParts(event)) out[part] = commitment(salt, part, value);
  return out;
}

/**
 * The skeleton of `event`: its body with each committed part replaced by its
 * commitment in `given` (a part missing from `given` becomes null, which the
 * verifier reports). It holds no content.
 */
export function skeleton(event: MemoryEvent, given: Readonly<Record<string, string>>): unknown {
  const c = (part: Part) => given[part] ?? null;
  const out: Record<string, unknown> = { ...event };
  if (carriesItem(event)) {
    const {
      content: _content,
      provenance,
      sensitivity: _level,
      category: _category,
      ...item
    } = event.item;
    const { ref: _ref, hash: _hash, session_entry_id: _entry, ...rest } = provenance ?? {};
    // A label part stands where the item holds it or its entry committed it
    // (an erasure drops it, the commitment stays); absent from both, no key,
    // so an unlabelled event's skeleton is as before card GV9. A label added
    // to such an event stands as null, which changes its skeleton.
    const label: Record<string, string | null> = {};
    for (const part of LABEL_PARTS)
      if (event.item[part] !== undefined || given[part] !== undefined) label[part] = c(part);
    out.item = {
      ...item,
      ...label,
      content: c("content"),
      provenance: {
        ...rest,
        ref: c("provenance.ref"),
        hash: c("provenance.hash"),
        session_entry_id: c("provenance.session_entry_id"),
      },
    };
  }
  if (event.op === "lint" && typeof event.reason === "string")
    out.reason = { head: lintHead(event.reason), evidence: c("reason.evidence") };
  return out;
}

/**
 * The chain record of an event entry, in canonical form: what its leaf
 * hashes. `given` is the entry's data: the commitments, and from chain
 * version 2 the attestation's digest when the event has one; without one the
 * record is version 1's.
 */
export function eventRecord(event: MemoryEvent, given: Readonly<Record<string, string>>): string {
  return chainCanonical({
    kind: "event",
    skeleton: skeleton(event, given),
    attestation: given[ATTESTATION_KEY],
  });
}

/** The skeleton hash of `event` under `given` commitments: the leaf of its chain entry. */
export function skeletonHash(event: MemoryEvent, given: Readonly<Record<string, string>>): string {
  return leafHash(eventRecord(event, given));
}

/** A genesis record: the backfill checkpoint. */
export interface Genesis {
  kind: "genesis";
  version: number;
  /** The log's random id, so no other log's chain verifies in its place. */
  log: string;
  /** The first chained seq; events before it were appended before the chain began. */
  start: number;
}

/** A version entry: the chain's format moves up to `version` from the next entry on. */
export interface VersionRecord {
  kind: "version";
  version: number;
}

/** An attestation row as the chain digests it (card E8.12, migration 6). */
export interface AttestationRecord {
  seq: number;
  event_id: string;
  surface: string;
  method: string;
  actor: string;
  issuer: string | null;
  subject: string | null;
  /** A token's `act` claim as canonical JSON (card TW34); absent when the row holds none. */
  act?: string;
}

const ATTESTATION_COLUMNS = "seq, event_id, surface, method, actor, issuer, subject";

const text = (v: unknown) => (v === null || v === undefined ? null : String(v));

/** A row of event_attestations as the chain digests it: the seq a number, every other column text or null. */
export function attestationRecord(
  row: AttestationRecord | Readonly<Record<string, unknown>>,
): AttestationRecord {
  const r = row as Readonly<Record<string, unknown>>;
  return {
    seq: Number(r.seq),
    event_id: String(r.event_id),
    surface: String(r.surface),
    method: String(r.method),
    actor: String(r.actor),
    issuer: text(r.issuer),
    subject: text(r.subject),
    ...(r.act === null || r.act === undefined ? {} : { act: String(r.act) }),
  };
}

/** The digest of an attestation row: SHA-256 of a domain tag and the row in canonical form. */
export function attestationDigest(
  row: AttestationRecord | Readonly<Record<string, unknown>>,
): string {
  return `sha256:${digestOf("sha256", `engram.attestation.v1\n${chainCanonical(attestationRecord(row))}`)}`;
}

/** Whether `db` holds migration 6's event_attestations; a present table is cached per handle. */
const hasAttestations = new WeakMap<Db, boolean>();

export function attestationTable(db: Db): boolean {
  if (hasAttestations.get(db)) return true;
  const sql =
    db.dialect === "postgres"
      ? "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = 'event_attestations'"
      : "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'event_attestations'";
  const present = Number(db.prepare(sql).get()?.n) > 0;
  if (present) hasAttestations.set(db, true);
  return present;
}

/** Whether `db`'s event_attestations holds migration 11's `act` column; a present column is cached per handle. */
const hasActColumn = new WeakMap<Db, boolean>();

function actColumn(db: Db): boolean {
  if (hasActColumn.get(db)) return true;
  const sql =
    db.dialect === "postgres"
      ? "SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'event_attestations' AND column_name = 'act'"
      : "SELECT count(*) AS n FROM pragma_table_info('event_attestations') WHERE name = 'act'";
  const present = Number(db.prepare(sql).get()?.n) > 0;
  if (present) hasActColumn.set(db, true);
  return present;
}

/** The SELECT of the rows as the chain digests them: with `act` where the column exists. */
const attestationSelect = (db: Db) =>
  `SELECT ${ATTESTATION_COLUMNS}${actColumn(db) ? ", act" : ""} FROM event_attestations`;

/** Every attestation row, by seq; none when the table is absent. */
export function readAttestations(db: Db): Map<number, AttestationRecord> {
  const out = new Map<number, AttestationRecord>();
  if (!attestationTable(db)) return out;
  for (const row of db.prepare(`${attestationSelect(db)} ORDER BY seq`).all())
    out.set(Number(row.seq), attestationRecord(row));
  return out;
}

/** The attestation rows of `seqs`, by seq: a seek of the key each (card GV59d4). */
export function attestationsOf(db: Db, seqs: readonly number[]): Map<number, AttestationRecord> {
  const out = new Map<number, AttestationRecord>();
  if (seqs.length === 0 || !attestationTable(db)) return out;
  const columns = [...ATTESTATION_COLUMNS.split(", "), ...(actColumn(db) ? ["act"] : [])];
  for (const row of db
    .prepare(rowsBySeqSql(db, "event_attestations", columns))
    .all(JSON.stringify([...seqs])))
    out.set(Number(row.seq), attestationRecord(row));
  return out;
}

/**
 * The attestation rows of the seqs `from` to `through`, by seq, at most
 * `limit` of them (card GV68: a walk of the log reads them a page at a time).
 */
export function attestationsBetween(
  db: Db,
  from: number,
  through: number,
  limit?: number,
): Map<number, AttestationRecord> {
  const out = new Map<number, AttestationRecord>();
  if (through < from || !attestationTable(db)) return out;
  for (const row of db
    .prepare(
      `${attestationSelect(db)} WHERE seq >= ? AND seq <= ? ORDER BY seq${limit === undefined ? "" : ` LIMIT ${limit}`}`,
    )
    .all(from, through))
    out.set(Number(row.seq), attestationRecord(row));
  return out;
}

/** An offboarding's manifest record. */
export interface Manifest {
  kind: "manifest";
  /** The sorted seqs of every event the offboarding redacted, item and lint events alike. */
  redacted: number[];
  /** The seqs of its erase events (engram/offboard/erase), chained before the manifest. */
  erase: number[];
}

/** What a handle that keeps the chain is given: its source of salts. */
export interface ChainKeeper {
  /** Fresh random bytes, at least 16 (the CLI gives 32 from node:crypto). */
  salt(): Uint8Array;
}

/** The anchor: the chain's size, last hash and last chained seq. */
export interface ChainHead {
  size: number;
  hash: string;
  seq: number;
}

const keepers = new WeakMap<Db, ChainKeeper>();

/** Handles that saw their chain at CHAIN_VERSION; a chain's version never goes down. */
const current = new WeakSet<Db>();

/** Whether `db` holds migration 5's chain tables; cached per handle. */
const hasTables = new WeakMap<Db, boolean>();

export function chainTables(db: Db): boolean {
  const known = hasTables.get(db);
  if (known !== undefined) return known;
  const sql =
    db.dialect === "postgres"
      ? "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = 'chain_head'"
      : "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'chain_head'";
  const present = Number(db.prepare(sql).get()?.n) > 0;
  if (present) hasTables.set(db, true);
  return present;
}

/** The chain head's statement (readHead; card GV21: a guard prefetches it). */
export const CHAIN_HEAD_SQL = "SELECT size, hash, seq FROM chain_head WHERE id = 0";

/**
 * Card GV21: the statement linkEvent reads an event's attestation with, or
 * undefined when the log has no attestation table (each asked once per handle).
 */
export function attestationBySeqSql(db: Db): string | undefined {
  return attestationTable(db) ? `${attestationSelect(db)} WHERE seq = ?` : undefined;
}

/**
 * Card GV21: the attestation row a handle has just inserted in this
 * transaction (the served surfaces' attesting handle, packages/server's
 * attest.ts), noted with the values it inserted, so linkEvent digests it
 * without reading it back: on Postgres a read after that write would cost a
 * round trip of its own. The digest is the same either way (attestationRecord
 * normalises both), and a note is used only for the event it names, once.
 */
const noted = new WeakMap<Db, AttestationRecord>();
export function noteAttestation(db: Db, row: AttestationRecord): void {
  // Card GV72: as the column gives it back, so what is digested here is what a
  // verification reads.
  noted.set(db, attestationRecord({ ...row, actor: keptAs(row.actor, db.dialect) }));
}

/**
 * Whether `row`, as the table gives it back, is the one `digest` was made of,
 * beside an event by `actor` (card GV72). A log served between cards GV21 and
 * GV72 digested an actor's id as it was given, where a column may keep it
 * otherwise (text.ts keptAs): then, and only when the row holds exactly what a
 * column keeps of the event's own actor, that actor stands in its place. The
 * chain commits to the event's actor itself, so no other row passes by it.
 * `kept` gives that form: the log's own database's, or either in a file,
 * which does not say which it was cut from.
 */
export function attestationMatches(
  row: AttestationRecord,
  digest: string,
  actor: unknown,
  kept: (id: string) => readonly string[],
): boolean {
  if (attestationDigest(row) === digest) return true;
  return (
    typeof actor === "string" &&
    row.actor !== actor &&
    kept(actor).includes(row.actor) &&
    attestationDigest({ ...row, actor }) === digest
  );
}
function notedAttestation(db: Db, event: MemoryEvent): AttestationRecord | undefined {
  const row = noted.get(db);
  if (row === undefined) return undefined;
  noted.delete(db);
  return row.seq === event.seq && row.event_id === event.id ? row : undefined;
}

export function readHead(db: Db): ChainHead | undefined {
  const row = db.prepare(CHAIN_HEAD_SQL).get();
  return row ? { size: Number(row.size), hash: String(row.hash), seq: Number(row.seq) } : undefined;
}

/** The log's genesis record, or undefined when its chain never began. */
export function readGenesis(db: Db): Genesis | undefined {
  const row = db.prepare("SELECT kind, data FROM chain WHERE pos = 0").get();
  if (row?.kind !== "genesis") return undefined;
  return JSON.parse(String(row.data)) as Genesis;
}

function append(db: Db, kind: string, seq: number | null, data: string, record: string): void {
  const head = readHead(db);
  if (!head)
    throw new Error(
      "the event log's chain has no head row (chain_head): it was deleted, or the chain never began",
    );
  const hash = chainLink(head.hash, leafHash(record));
  db.prepare("INSERT INTO chain (pos, kind, seq, data, hash) VALUES (?, ?, ?, ?, ?)").run(
    head.size,
    kind,
    seq,
    data,
    hash,
  );
  db.prepare("UPDATE chain_head SET size = ?, hash = ?, seq = ? WHERE id = 0").run(
    head.size + 1,
    hash,
    seq ?? head.seq,
  );
}

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

function freshSalt(keeper: ChainKeeper): Uint8Array {
  const salt = keeper.salt();
  if (!(salt instanceof Uint8Array) || salt.length < 16)
    throw new Error("a chain keeper's salt must be at least 16 random bytes");
  return salt;
}

/**
 * Registers `db` as a handle that keeps the chain, with `keeper` as its
 * source of salts, and begins the chain if it has not begun: the genesis,
 * recording the next seq as where the chain starts (the backfill checkpoint;
 * nothing before it is chained, so a migration that rewrote bodies in place
 * cannot break it). Requires migration 5. Returns the genesis.
 */
export function keepChain(db: Db, keeper: ChainKeeper): Genesis {
  if (!chainTables(db))
    throw new Error("the event log has no chain tables; migrate it first (migration 5)");
  const genesis = db.transaction(() => {
    const found = readGenesis(db);
    if (found) return found;
    if (readHead(db) || db.prepare("SELECT pos FROM chain LIMIT 1").get())
      throw new Error("the event log's chain has entries but no genesis: it was tampered with");
    const start = Number(
      db.prepare("SELECT coalesce(max(seq) + 1, 0) AS n FROM events").get()?.n ?? 0,
    );
    const record: Genesis = {
      kind: "genesis",
      version: CHAIN_VERSION,
      log: hex(freshSalt(keeper)),
      start,
    };
    const text = chainCanonical(record);
    const hash = chainLink(CHAIN_SEED, leafHash(text));
    db.prepare(
      "INSERT INTO chain (pos, kind, seq, data, hash) VALUES (0, 'genesis', NULL, ?, ?)",
    ).run(text, hash);
    db.prepare("INSERT INTO chain_head (id, size, hash, seq) VALUES (0, 1, ?, ?)").run(
      hash,
      start - 1,
    );
    return record;
  });
  keepers.set(db, keeper);
  return genesis;
}

/** Whether this handle keeps the chain (keepChain). */
export function keepsChain(db: Db): boolean {
  return keepers.has(db);
}

/**
 * The chain's version at its head: its genesis's, or the last version
 * entry's. Undefined when the chain never began.
 */
export function chainVersion(db: Db): number | undefined {
  const genesis = readGenesis(db);
  if (!genesis) return undefined;
  return versionAfter(db, genesis);
}

/** The version a chain begun at `genesis` is at: the genesis's, or its last version entry's. */
function versionAfter(db: Db, genesis: Genesis): number {
  // Only a genesis below the highest version can be followed by version
  // entries; one at it is read without walking the chain table.
  if (genesis.version >= MAX_CHAIN_VERSION) return genesis.version;
  const row = db
    .prepare("SELECT data FROM chain WHERE kind = 'version' ORDER BY pos DESC LIMIT 1")
    .get();
  if (!row) return genesis.version;
  return (JSON.parse(String(row.data)) as VersionRecord).version;
}

/**
 * Brings the chain to CHAIN_VERSION, inside the caller's transaction, before
 * a keeping handle's next entry: one version entry per version it moves up.
 * Read under the log's lock, so another process's upgrade is seen. A handle
 * is cached as current only when it read the current version from the log,
 * that is, from committed state or its own transaction's: a version entry it
 * appends itself may still be rolled back with the caller's transaction
 * (review of card E1.9, finding 1), so the next append reads again.
 */
function upgrade(db: Db): void {
  if (current.has(db)) return;
  // A genesis at CHAIN_VERSION or above needs no upgrade, and is read
  // without walking the chain table, as before card GV18: a cut's version
  // entry (CUT_VERSION) never makes an append read more.
  const genesis = readGenesis(db);
  let version =
    genesis === undefined
      ? CHAIN_VERSION
      : genesis.version >= CHAIN_VERSION
        ? genesis.version
        : versionAfter(db, genesis);
  if (version >= CHAIN_VERSION) {
    current.add(db);
    return;
  }
  while (version < CHAIN_VERSION) {
    version++;
    const record = chainCanonical({ kind: "version", version } satisfies VersionRecord);
    append(db, "version", null, record, record);
  }
}

/**
 * Chains `event`, just appended inside the caller's transaction (appendEvent),
 * when this handle keeps the chain: its salt, its commitments, its
 * attestation's digest when a served surface recorded one (chain version 2),
 * and its entry. A handle that keeps none returns at once.
 */
export function linkEvent(db: Db, event: MemoryEvent): void {
  const keeper = keepers.get(db);
  if (!keeper) return;
  upgrade(db);
  const parts = committedParts(event);
  let given: Record<string, string> = {};
  if (parts.size > 0) {
    const salt = freshSalt(keeper);
    given = commitments(event, salt);
    db.prepare("INSERT INTO chain_salts (seq, salt) VALUES (?, ?)").run(event.seq, hex(salt));
  }
  const bySeq = attestationBySeqSql(db);
  if (bySeq !== undefined) {
    const row = notedAttestation(db, event) ?? db.prepare(bySeq).get(event.seq);
    if (row) given[ATTESTATION_KEY] = attestationDigest(row);
  }
  append(db, "event", event.seq, chainCanonical(given), eventRecord(event, given));
}

/**
 * Deletes the salts of the events an erasure redacted, on every handle that
 * holds the chain tables, kept or not: with its salt, a commitment would
 * confirm a guess of the erased content.
 */
export function forgetSalts(db: Db, seqs: readonly number[]): void {
  if (seqs.length === 0 || !chainTables(db)) return;
  const remove = db.prepare("DELETE FROM chain_salts WHERE seq = ?");
  for (const seq of seqs) remove.run(seq);
}

// Cuts (card GV18, ADR 0038's amendment of 2026-12-23; log/rollup.ts and
// log/segment.ts). A rollup moves the bodies of a range's read events into a
// file, with their explanation rows, and leaves in the events table, for
// each, a stub: the body with its reason replaced by a line naming the
// rollup and the leaf its entry hashes. Every other field stays, the
// returned ids included (ids, not content), so the columns, the time, the
// rule and the read counts a budget, retention, an audit or the projection's
// rebuild reads are unchanged by construction. The chain's entry for the
// event is not touched: its leaf, computed from the body when it was
// chained, is now read from the stub, and the rollup's boundary entry,
// chained after it, commits to every stub and every leaf it moved, so a stub
// no rollup made, or a body put back, fails verification. A segment's
// boundary closes the run of entries a content segment holds.

/** A rolled-up read event's reason: the rollup that holds its body and the leaf its chain entry hashes. */
const STUB_REASON =
  /^rolled up into rollup ([1-9][0-9]*); its reason and explanations are in the rollup file, leaf ([0-9a-f]{64})$/;

/** The stub a rolled-up read event leaves in the events table (see above). */
export function stubOf(body: MemoryEvent, rollup: number, leaf: string): MemoryEvent {
  return {
    ...body,
    reason: `rolled up into rollup ${rollup}; its reason and explanations are in the rollup file, leaf ${leaf}`,
  };
}

/** The rollup and leaf a stub names, or null when `event` is not a rolled-up read event's stub. */
export function stubMark(
  event: Pick<MemoryEvent, "op" | "reason">,
): { rollup: number; leaf: string } | null {
  if (event.op !== "read" || typeof event.reason !== "string") return null;
  const m = STUB_REASON.exec(event.reason);
  return m ? { rollup: Number(m[1]), leaf: m[2] as string } : null;
}

/** What a reader is shown for a rolled-up read's reason (shownStubReason). */
export const SHOWN_STUB_REASON =
  "rolled up; its reason and explanations are in a rollup file, which the operator finds by the read's seq";

/**
 * A stub's reason as a reader is shown it: one fixed line, naming neither
 * the leaf nor the rollup. The leaf (card GV18's third review) hashes the
 * read's original body, whose reason holds the out-of-reach count card RD2
 * never shows a reader, unsalted for a read made in process, so a reader who
 * was shown the rest of its read could hash each guess of the count and
 * match it; it also commits to the seq. The number (the fourth review) counts
 * the rollups before it, and a rollup that moves no read writes nothing, so
 * it told a reader how many earlier rollups held another actor's read. The
 * operator finds the file by the read's seq (the rollups table's ranges);
 * the stored stub keeps both for the verifier. Null for any other text.
 */
export function shownStubReason(reason: string): string | null {
  return STUB_REASON.test(reason) ? SHOWN_STUB_REASON : null;
}

/** A checkpoint a cut is linked to: its size and RFC 6962 root. */
export interface CutPoint {
  size: number;
  root: string;
}

/** A rollup's boundary entry (chain version 3). */
export interface RollupBoundary {
  kind: "rollup";
  /** The rollup's number, from 1. */
  n: number;
  /** The seq range it covered, both ends included. */
  from: number;
  through: number;
  /** How many read events it moved. */
  events: number;
  /** RFC 6962 root over the moved events' chain leaves, in seq order. */
  leaves: string;
  /** RFC 6962 root over the stubs left in their place, each leafHash of its canonical form. */
  stubs: string;
  /** RFC 6962 root over the explanation rows it moved, in seq and rank order. */
  explanations: string;
  /** The previous cut's checkpoint, of either kind; null for the first. */
  prev: CutPoint | null;
  /**
   * The digest of the projection snapshot saved with the cut (card GV19,
   * log/snapshot.ts snapshotDigest), so the chain commits to the snapshot's
   * bytes, which the cut saved only after comparing them with the events
   * (log/run.ts projectionAtCut); absent from a boundary card GV18 wrote
   * before snapshots existed, and from a cut that saved none.
   */
  projection?: string;
}

/**
 * A segment's boundary entry (chain version 3): it closes the entries its
 * segment holds. Card GV68: a seal of more entries than one file may hold is
 * made in parts. Every part but the last ends before entries that are in the
 * chain already, so its boundary names where it ends (`through`) and the root
 * of what it holds (`leaves`); the last, and a seal of one file, is written as
 * before the card, with neither.
 */
export interface SealBoundary {
  kind: "seal";
  n: number;
  /** The first chain position the segment holds; the boundary is its last, unless `through` names it. */
  from: number;
  /** A part's last chain position held (card GV68). */
  through?: number;
  /** RFC 6962 root over the chain leaves of a part's entries, in chain order (card GV68). */
  leaves?: string;
  /** How many event entries it holds. */
  events: number;
  /** The first and last event seq it holds; null when it holds none. */
  seqs: { from: number; through: number } | null;
  /** The digest of its manifest of the segments before it (sha256 of its canonical form). */
  manifest: string;
  /**
   * RFC 6962 root over its event bodies as the file holds them (each the
   * leafHash of the stored text, parts sealed in the file included), so a
   * byte of a sealed part edited in the file is detected too.
   */
  bodies: string;
  prev: CutPoint | null;
  /** The digest of the projection snapshot saved with the seal (card GV19), as a rollup's. */
  projection?: string;
}

/** The last chain position the segment of a boundary at `pos` holds: the boundary's own, or where a part ends. */
export const sealThrough = (b: SealBoundary, pos: number): number => b.through ?? pos;

/** One segment a later segment's manifest names: its number, chain positions and checkpoint. */
export interface ManifestEntry {
  n: number;
  /** Its first chain position. */
  from: number;
  /** The last chain position it holds: its boundary's, or where a part ends (card GV68). */
  through: number;
  /** Its checkpoint's size (its boundary's position + 1) and RFC 6962 root. */
  size: number;
  root: string;
}

/** The digest a segment's boundary names of its manifest. */
export const manifestDigest = (entries: readonly ManifestEntry[]): string =>
  cutDigest("segments", entries);

/** A digest of a canonical value, `sha256:<hex>`, under a domain tag. */
export function cutDigest(tag: string, value: unknown): string {
  return `sha256:${digestOf("sha256", `engram.${tag}.v1\n${chainCanonical(value)}`)}`;
}

/**
 * Appends a cut's entry (a boundary, or a version entry) as the writer
 * appends every entry, inside the caller's transaction. A cut moves the
 * chain to CUT_VERSION first, one version entry per version it moves up.
 */
export function appendCutEntry(db: Db, record: RollupBoundary | SealBoundary): void {
  if (!keepers.has(db))
    throw new Error("a cut is made only on a handle that keeps the chain (keepChain)");
  upgrade(db);
  const genesis = readGenesis(db);
  let version = genesis === undefined ? CHAIN_VERSION : versionAfter(db, genesis);
  while (version < CUT_VERSION) {
    version++;
    const text = chainCanonical({ kind: "version", version } satisfies VersionRecord);
    append(db, "version", null, text, text);
  }
  const text = chainCanonical(record);
  append(db, record.kind, null, text, text);
}

/**
 * Chains an offboarding's manifest, after its erase events, when this handle
 * keeps the chain. A redaction verifies only when a chained manifest names it.
 */
export function chainManifest(db: Db, redacted: readonly number[], erase: readonly number[]): void {
  if (!keepers.has(db)) return;
  const record: Manifest = {
    kind: "manifest",
    redacted: [...new Set(redacted)].sort((a, b) => a - b),
    erase: [...erase].sort((a, b) => a - b),
  };
  const text = chainCanonical(record);
  append(db, "manifest", null, text, text);
}
