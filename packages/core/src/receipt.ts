// The signed erasure receipt (card E9.14): a content-free statement of one
// offboarding (card E9.7, ADR 0010; under shred, ADR 0051) that the operator
// signs and a third party keeps, and its verification, which rereads the log
// and the stores and answers valid, invalid or unchecked, naming what it
// cannot prove.
//
// What a receipt states (an in-toto Statement in card E9.15's DSSE envelope,
// audit/dsse.ts, signed with the operator's Ed25519 key through the same
// injected signer as the log's checkpoints and the audit report):
// - the subject, the erased person scope, as an HMAC-SHA256 under the log's
//   digest key (card E2.16, crypto/digest-key.ts), so the receipt alone names
//   no one and a holder of the log can check it;
// - the log's id and chain head, the offboarding's begin and report seqs and
//   its time, the policy's sha256, the schema version and the erasure mode;
// - the offboarding's results, counted from its own events: items erased and
//   kept back, items handed over and not, what happened to each erased item
//   in the store, records swept, the content hashes kept by decision 38a;
// - an RFC 6962 Merkle root over the chain links of every event the
//   offboarding redacted, its erase events and its chained manifest (ADR
//   0038, decision 3), with the counts;
// - under shred, the data key versions shredded and the operator key that
//   wrapped each, with the sha256 of each wrapped key as it stood before the
//   shred (so the verifier can find a copy in the log's bytes without the
//   receipt holding one);
// - its targets (the log and the store, with whether Engram seals the store,
//   whether it keeps a history of its own and, since card CDEL, whether
//   adoption's purge of what an erasure left there is not one step) and, per
//   target, what it cannot prove (ADR 0051's "What is not protected", stated
//   per store).
// - since card GV69, when the person was offboarded before: each earlier
//   offboarding with its own results and manifest, and its report's seq or
//   null when it made none, so what one erased before it stopped short of its
//   report, or before its own receipt could be written, has a receipt still.
//   A log where the person was never offboarded before gives none, and the
//   receipt's bytes are as before the card.
// Never content, an item id, an actor, a scope or a reason (AGENTS.md rule 12).
//
// Verification, in order; the first check that fails ends the walk, as
// E9.15's does: envelope, signature (under a trusted key set; none given is
// unchecked), statement, chain (the log verifies, and is the receipt's log),
// head (the receipt's head is in the chain: a cut tail fails), offboarding
// (its begin and report events are where the receipt says), subject (the HMAC
// recomputed under the named digest key), record (the statement recomputed
// from the log at the receipt's head, the policy given, the subject and
// targets stated: a count, root, limit or mode that differs fails), targets
// (every store an erased item's record was in is named), complete (no item
// kept back or left unhanded), log (no erased item in the projection or the
// explanations, no event of one holding content), keys (under shred: each
// shredded version a tombstone, no live key of the subject), each store
// (reread: no record the receipt states deleted, what was left or not found
// named, its own history read where it offers one), bytes (under shred: the
// log's file and write-ahead log searched for the wrapped keys; under
// redaction, a SQLite log's bytes for slack, log/sqlite-bytes.ts). Verdict:
// invalid if a check failed; unchecked if one could not be run, or found
// residue the receipt names as a limit (a record left in a store, a history,
// a wrapped key or slack in the log's bytes, a Postgres log's pages unread);
// valid only when every check ran and agreed. A store that cannot be reread,
// or cannot be told from an empty or another store (its identity, and the
// log's live records in it as a positive control), gives unchecked, never
// valid; nor does a store of another identity, which is another store or this
// one moved, never evidence against the receipt (the card's risk, and its
// review, E9.14-1 and E9.14-5; its verification, E914V-2). What no check reaches (backups, a store's own
// files, pi session files) is listed, as the receipt states it, and does not
// lower the verdict.
//
// Reading the stores. The verifier calls the adapter's list, read and
// history, in core as offboard.ts and residue.ts do, and returns no content,
// no id and no record: counts and the check's words only. It appends nothing
// and makes no policy decision; it needs the log's database and the store,
// which only the operator holds, as `engram log verify` and `engram audit
// verify` do (decision entry 2026-12-01-e9-14-decision-verify-no-event).
//
// Ported, the design and the rules, not the code (docs/absorbed.md):
// - from lethe (https://github.com/deeplethe/lethe, commit b6053b7bdacc,
//   lethe/receipt.py, MIT): a receipt as a signed statement binding a purge to
//   the event log's Merkle root at its last event, the signed bytes being the
//   canonical JSON of everything but the signature, and the two-tier verify
//   (the signature alone without the log; the root recomputed with it, a
//   missing tail named). Here the root is RFC 6962's (log/merkle.ts, an odd
//   node promoted, never duplicated) and the log's own chain is verified too;
// - from inspeximus (https://github.com/DanceNitra/inspeximus, commit
//   41a83029aa46, inspeximus/deletion_manifest.py, MIT): an outcome per target
//   and "complete" only when every target verified the data absent; the
//   header (subject, targets) bound so a target cannot be dropped; the
//   coordinator's own read outranking the target's claim; a target that
//   errors recorded, never hidden; the verdict recomputed from the evidence;
//   the key pinned, never taken from the document; and a stated scope of
//   what it does not cover.
import { createHash, createHmac } from "node:crypto";
import type { Adapter, StoreRef } from "./adapter.ts";
import {
  type Envelope,
  envelopeSignedBy,
  IN_TOTO_PAYLOAD_TYPE,
  parseEnvelope,
  payloadBytes,
  signEnvelope,
} from "./audit/dsse.ts";
import { headAt, STATEMENT_TYPE } from "./audit/report.ts";
import { policySha256 } from "./audit/ropa.ts";
import { type DigestKey, type DigestKeyring, readDigestKeyring } from "./crypto/digest-key.ts";
import type { KeyProvider } from "./crypto/keys.ts";
import { sealsStore, shredding } from "./crypto/sealed.ts";
import type { Db } from "./db/db.ts";
import { LEFT_CONTENT_CLAUSE } from "./events.ts";
import { itemsByStoreRef } from "./items.ts";
import {
  type ChainHead,
  chainCanonical,
  LABEL_PARTS,
  leafHash,
  readGenesis,
  readHead,
} from "./log/chain.ts";
import { FACET_COMMIT_CLAUSE } from "./log/facet-commit.ts";
import { merkleRoot } from "./log/merkle.ts";
import { REDACTED } from "./log/redact.ts";
import { sqliteSlack } from "./log/sqlite-bytes.ts";
import {
  type Checkpoint,
  type CheckpointSigner,
  type SignatureCheck,
  verifyChain,
} from "./log/verify.ts";
import {
  closesClause,
  OFFBOARD_BEGIN_ID,
  OFFBOARD_REPORT_ID,
  OFFBOARD_SWEPT_ID,
  offboardedBy,
  scopeMarks,
} from "./plane/commit.ts";
import {
  eventsOf,
  isErase,
  notSweptIn,
  offboardingsBefore,
  outcomeOf,
  STORE_OUTCOMES,
  type StoreOutcome,
} from "./plane/erasures.ts";
import { HANDOVER_ID, NOT_HANDED_OVER_ID } from "./plane/offboard.ts";
import { CONSENT_DECLARE_ID } from "./policy/consent.ts";
import { STORE_FAILURE_ID } from "./policy/evaluate.ts";
import { type MemoryEvent, type Policy, Timestamp, UNLABELLED_VERSION } from "./schema.ts";
import { idProblem, storable } from "./text.ts";

export { STORE_OUTCOMES, type StoreOutcome };

export const RECEIPT_FORMAT = "engram-erasure-receipt/1";
/**
 * The format of a receipt that names earlier offboardings or a scope not
 * swept (card GV69), which a verifier from before the card cannot recompute;
 * every other receipt keeps format 1, byte for byte.
 */
export const RECEIPT_FORMAT_2 = "engram-erasure-receipt/2";
const FORMATS: readonly unknown[] = [RECEIPT_FORMAT, RECEIPT_FORMAT_2];
export const RECEIPT_PREDICATE_TYPE = "urn:engram:erasure-receipt:v1";

/** What a receipt names as a place the erased data was: the log, or a store. */
export type ReceiptTarget =
  | { kind: "log"; name: "log"; backend: "sqlite" | "postgres" }
  | {
      kind: "store";
      /** The adapter's name, which is its kind (files, letta, mcp-memory, mem0). */
      name: string;
      sealed: boolean;
      native_history: boolean;
      /**
       * The store erased from, as an HMAC under the log's digest key of the
       * identity its surface gave (the CLI: the kind and the canonical root),
       * so a verifier can tell it from another store of the same kind; null
       * when the issuer was given none, and then no reread of it is valid.
       */
      identity: string | null;
      /**
       * Card CDEL (ADR 0059): how adoption's purge of a record an erasure
       * left in this store deletes it, stated only when not in one step:
       * "best-effort", a conditional delete that compares and then deletes
       * (Mem0); "none", no conditional delete, so a re-read and then a
       * delete. Absent: atomic, as on every receipt before card CDEL.
       */
      conditional_delete?: "best-effort" | "none";
    }
  | {
      /**
       * Card TW21: a store of the person's that lies outside the log, which
       * the issuer deleted after the offboarding (the ingest source cache):
       * the files it deleted, or null when the deletion failed. The receipt
       * states it and cannot prove it, since the log never held those files.
       */
      kind: "outside";
      name: "ingest-cache";
      files_deleted: number | null;
    };

/** A wrapped data key's digest, read before the shred (wrappedKeyDigests): never the key. */
export interface WrappedKeyDigest {
  version: number;
  /** SHA-256 of the wrapped key's hex text as the key table held it. */
  sha256: string;
  /** The length of that hex text. */
  hex_length: number;
}

/** A data key version an offboarding shredded. */
export interface ReceiptKey {
  version: number;
  /** The id of the operator key that wrapped it. */
  kek: string;
  /** Its wrapped form's digest, when the issuer read it before the shred. */
  wrapped: { sha256: string; hex_length: number } | null;
}

/** One thing a receipt cannot prove, by target. */
export interface ReceiptLimit {
  target: string;
  what: string;
}

export interface ReceiptResults {
  items_erased: number;
  /** Items a store failure kept back: not erased; a rerun erases them. */
  kept_back: number;
  handed_over: number;
  not_handed_over: number;
  store: Record<StoreOutcome, number>;
  swept: { deleted: number; refused: number };
  /** Scopes the store could not list, so not swept (card GV69); absent when none. */
  not_swept?: number;
  /** Erase events keeping content hashes so adoption refuses the content (ADR 0010, decision 38a). */
  content_hashes_kept: number;
}

/** An offboarding of the same person before this one (card GV69). */
export interface ReceiptEarlier {
  begin_seq: number;
  /** Its own report, or null when it stopped before making one. */
  report_seq: number | null;
  at: string;
  results: ReceiptResults;
  /** Null when it erased nothing, or the log kept no chain then. */
  manifest: ReceiptPredicate["manifest"] | null;
}

export interface ReceiptPredicate {
  format: typeof RECEIPT_FORMAT | typeof RECEIPT_FORMAT_2;
  /** The time it was issued at, injected. */
  issued_at: string;
  /** The erased person scope as `hmac-sha256:<digest key id>:<hex>`. */
  subject: string;
  erasure_mode: "redact" | "shred";
  policy_sha256: string;
  schema_version: number;
  log: { id: string; head: ChainHead; begin_seq: number; report_seq: number; at: string };
  results: ReceiptResults;
  manifest: { redacted: number; erase: number; merkle_root: string };
  /** The person's offboardings before this one, in log order (card GV69); absent when there was none. */
  earlier?: ReceiptEarlier[];
  /** Under shred: the key's state at the report and the versions shredded; null under redaction. */
  shred: { state: "shredded" | "kept" | "earlier"; keys: ReceiptKey[] } | null;
  targets: ReceiptTarget[];
  cannot_prove: ReceiptLimit[];
  notes: string[];
}

export interface ReceiptStatement {
  _type: typeof STATEMENT_TYPE;
  subject: { name: string; digest: { sha256: string } }[];
  predicateType: typeof RECEIPT_PREDICATE_TYPE;
  predicate: ReceiptPredicate;
}

const NOTES = [
  "content-free by construction: counts, hashes, seqs, versions and operator key ids; no content, item id, actor, scope or reason",
  "the subject is an HMAC-SHA256 under the log's digest key: a holder of the log can check it; a holder of the receipt alone cannot confirm a guess of who it names from the subject, but the offboarding's time and counts, which the receipt states, confirm one for anyone who knows who left when",
  "the store is named by its kind and an HMAC under the log's digest key of its identity (the CLI's: the kind and the canonical root), never by its path",
  "the manifest's root is RFC 6962's over the chain links of every event this offboarding redacted, its erase events and its chained manifest",
  "retained by decision (ADR 0010): the log keeps each erased item's id, scope, owner, class, times and every decision about it",
] as const;

// The keyed hash.

/** `value` under the digest key, as `hmac-sha256:<key id>:<hex>`, domain-separated from adoption's notes. */
export function receiptHash(key: DigestKey, kind: string, value: string): string {
  const mac = createHmac("sha256", Buffer.from(key.key))
    .update(`engram.receipt.v1\u0000${kind}\u0000${value}`)
    .digest("hex");
  return `hmac-sha256:${key.id}:${mac}`;
}

const HASH_FORM = /^hmac-sha256:([0-9a-f]+):([0-9a-f]{64})$/;

// Reading the log. Bodies are read as stored: the fields read here (ids,
// policy ids, reasons of offboarding events, items' store refs and redacted
// content) are never sealed.

const parse = (body: unknown) => JSON.parse(String(body)) as MemoryEvent;

function eventAt(db: Db, seq: number): MemoryEvent | undefined {
  const row = db.prepare("SELECT body FROM events WHERE seq = ?").get(seq);
  return row ? parse(row.body) : undefined;
}

/** One offboarding's events: its begin and report marks, and what it appended between them. */
interface Offboarding {
  person: string;
  begin: MemoryEvent;
  report: MemoryEvent;
  /** The events of this call (same actor and time), begin to report, in seq order. */
  events: MemoryEvent[];
}

/** An offboarding's events and the seqs they lie between: a finished one's, or an earlier one's (card GV69). */
interface Span {
  person: string;
  first: number;
  last: number;
  events: MemoryEvent[];
}

const spanOf = (ob: Offboarding): Span => ({
  person: ob.person,
  first: ob.begin.seq,
  last: ob.report.seq,
  events: ob.events,
});

/** The offboarding whose begin and report are at these seqs, or why there is none. */
function offboardingAt(db: Db, beginSeq: number, reportSeq: number): Offboarding | string {
  if (!Number.isSafeInteger(beginSeq) || !Number.isSafeInteger(reportSeq) || beginSeq >= reportSeq)
    return `seqs ${beginSeq} and ${reportSeq} are not an offboarding's begin and report`;
  const begin = eventAt(db, beginSeq);
  const report = eventAt(db, reportSeq);
  const person = begin === undefined ? null : offboardedBy(begin);
  if (
    !begin ||
    begin.policy_id !== OFFBOARD_BEGIN_ID ||
    begin.decision !== "allow" ||
    person === null
  )
    return `the event at seq ${beginSeq} is not an offboarding's begin mark (${OFFBOARD_BEGIN_ID})`;
  if (
    !report ||
    report.policy_id !== OFFBOARD_REPORT_ID ||
    report.decision !== "allow" ||
    report.scope_from !== begin.scope_from ||
    report.actor !== begin.actor ||
    report.ts !== begin.ts ||
    !report.reason.includes(closesClause(begin.id))
  )
    return `the event at seq ${reportSeq} is not the report of the offboarding begun at seq ${beginSeq} (${OFFBOARD_REPORT_ID})`;
  const events = db
    .prepare("SELECT body FROM events WHERE seq >= ? AND seq <= ? ORDER BY seq")
    .all(beginSeq, reportSeq)
    .map((r) => parse(r.body))
    .filter((e) => e.actor === begin.actor && e.ts === begin.ts);
  return {
    person,
    begin,
    report,
    events: eventsOf(db, person, begin, events),
  };
}

interface Erased {
  id: string;
  outcome: StoreOutcome;
  /** Every store ref the log's events gave the item, to the report. */
  refs: StoreRef[];
  /**
   * The offboarding found the record in the store after its erasure (a backup
   * restored, say) and could not delete it, or could not look: the receipt
   * says so (`swept.refused`, `not_swept`), so a record there now is what it
   * states, never evidence against it (the review of card GV69).
   */
  left?: true;
}

/** `unsaid`: what an erase event naming no outcome counts as (outcomeOf), for an earlier offboarding's. */
function erasedOf(db: Db, ob: Span, unsaid?: StoreOutcome): Erased[] {
  return ob.events
    .filter((e) => isErase(e, ob.person) && e.item_id !== null)
    .map((e) => {
      const refs = new Map<string, StoreRef>();
      for (const row of db
        .prepare("SELECT body FROM events WHERE item_id = ? AND seq <= ? ORDER BY seq")
        .all(e.item_id as string, ob.last)) {
        const ref = parse(row.body).item?.store_ref;
        if (ref) refs.set(`${ref.adapter}\u0000${ref.key}`, ref);
      }
      return { id: e.item_id as string, outcome: outcomeOf(e, unsaid), refs: [...refs.values()] };
    });
}

/**
 * What an offboarding erased and the ones before it had: each item once, by
 * the latest erasure, so a record one left and the next deleted counts as
 * deleted. An item an earlier one erased that the log has held again since
 * and that no later one erased is no longer erased (adopted once its record
 * changed, or kept back), and a ref a live item holds is that item's.
 */
function erasedThrough(db: Db, ob: Offboarding, before: readonly Span[]): Erased[] {
  const all = new Map<string, Erased>();
  for (const e of before.flatMap((b) => erasedOf(db, b, "not_found")))
    all.set(e.id, {
      ...e,
      refs: e.refs.filter((ref) => itemsByStoreRef(db, ref).length === 0),
    });
  const own = erasedOf(db, spanOf(ob));
  for (const e of own) all.delete(e.id);
  // This offboarding's own sweep alone: each run sweeps again what it finds,
  // so what an earlier one could not delete and this one did not find was gone.
  const unlooked = resultsOf(ob).not_swept !== undefined;
  const refused = new Set(
    ob.events
      .filter((e) => e.policy_id === OFFBOARD_SWEPT_ID && e.decision === "deny")
      .map((e) => e.item_id),
  );
  return [
    ...[...all.values()]
      .filter((e) => !heldAfter(db, e.id, ob))
      .map((e) => (unlooked ? { ...e, left: true as const } : e)),
    ...own,
  ].map((e) => (refused.has(e.id) ? { ...e, left: true as const } : e));
}

/** Whether the log held `item` again after it was erased, up to the report of `ob`. */
function heldAfter(db: Db, item: string, ob: Offboarding): boolean {
  const events = db
    .prepare("SELECT body FROM events WHERE item_id = ? AND seq <= ? ORDER BY seq")
    .all(item, ob.report.seq)
    .map((r) => parse(r.body));
  const erased = events.findLastIndex((e) => isErase(e, ob.person));
  return events.slice(erased + 1).some((e) => e.decision === "allow" && e.item);
}

function resultsOf(ob: Pick<Span, "person" | "events">, unsaid?: StoreOutcome): ReceiptResults {
  const store = Object.fromEntries(STORE_OUTCOMES.map((o) => [o, 0])) as Record<
    StoreOutcome,
    number
  >;
  const r: ReceiptResults = {
    items_erased: 0,
    kept_back: 0,
    handed_over: 0,
    not_handed_over: 0,
    store,
    swept: { deleted: 0, refused: 0 },
    content_hashes_kept: 0,
  };
  for (const e of ob.events) {
    if (isErase(e, ob.person)) {
      r.items_erased++;
      store[outcomeOf(e, unsaid)]++;
      if (e.reason.includes(LEFT_CONTENT_CLAUSE)) r.content_hashes_kept++;
    } else if (
      e.policy_id === STORE_FAILURE_ID &&
      e.op === "retire" &&
      e.decision === "deny" &&
      e.item_id !== null &&
      e.scope_from === ob.person
    )
      r.kept_back++;
    // One event for every scope the store could not list, naming no item (card GV69).
    else if (notSweptIn(e) > 0) r.not_swept = notSweptIn(e);
    else if (e.policy_id === HANDOVER_ID && e.decision === "allow") r.handed_over++;
    else if (e.policy_id === NOT_HANDED_OVER_ID) r.not_handed_over++;
    else if (e.policy_id === OFFBOARD_SWEPT_ID) {
      if (e.decision === "allow") r.swept.deleted++;
      else r.swept.refused++;
    }
  }
  return r;
}

const posOf = (db: Db, seq: number): number | undefined => {
  const row = db.prepare("SELECT pos FROM chain WHERE kind = 'event' AND seq = ?").get(seq);
  return row ? Number(row.pos) : undefined;
};

const linkOf = (db: Db, seq: number): string | null => {
  const row = db.prepare("SELECT hash FROM chain WHERE kind = 'event' AND seq = ?").get(seq);
  return row ? String(row.hash) : null;
};

interface ChainedManifest {
  redacted: number[];
  erase: number[];
  /** The manifest record's own chain hash. */
  hash: string;
}

/** The offboarding's chained manifest (ADR 0038): the record naming its erase events; throws when there is none. */
function chainedManifest(db: Db, ob: Span): ChainedManifest {
  const from = posOf(db, ob.first);
  const to = posOf(db, ob.last);
  if (from === undefined || to === undefined)
    throw new Error("the offboarding's begin or report is not in the chain");
  const erase = ob.events
    .filter((e) => isErase(e, ob.person))
    .map((e) => e.seq)
    .sort((a, b) => a - b);
  const want = chainCanonical(erase);
  for (const row of db
    .prepare(
      "SELECT pos, data, hash FROM chain WHERE kind = 'manifest' AND pos > ? AND pos < ? ORDER BY pos",
    )
    .all(from, to)) {
    const m = JSON.parse(String(row.data)) as { redacted: number[]; erase: number[] };
    if (chainCanonical(m.erase) !== want) continue;
    return { redacted: m.redacted, erase: m.erase, hash: String(row.hash) };
  }
  throw new Error("the offboarding has no chained manifest naming its erase events (ADR 0038)");
}

/** The offboarding's chained manifest and the Merkle root over what it names; throws when there is none. */
function manifestOf(db: Db, ob: Span): ReceiptPredicate["manifest"] {
  const m = chainedManifest(db, ob);
  const leaf = (kind: string, seq: number) =>
    leafHash(chainCanonical({ kind, link: linkOf(db, seq), seq }));
  const leaves = [
    ...m.redacted.map((s) => leaf("redacted", s)),
    ...m.erase.map((s) => leaf("erase", s)),
    leafHash(chainCanonical({ kind: "manifest", link: m.hash })),
  ];
  return { redacted: m.redacted.length, erase: m.erase.length, merkle_root: merkleRoot(leaves) };
}

/** Whether `span` erased something under a chain, so a chained manifest names it (card GV69). */
const hasManifest = (db: Db, span: Span): boolean =>
  posOf(db, span.first) !== undefined && span.events.some((e) => isErase(e, span.person));

/** The offboardings of `ob`'s person before it, as spans and as a receipt names them (card GV69). */
function earlierOf(db: Db, ob: Offboarding): { spans: Span[]; named: ReceiptEarlier[] } {
  const spans: Span[] = [];
  const named: ReceiptEarlier[] = [];
  for (const o of offboardingsBefore(db, ob.person, ob.begin.seq, ob.report.seq)) {
    const span: Span = {
      person: ob.person,
      first: o.begin.seq,
      last: o.report?.seq ?? ob.report.seq,
      events: o.events,
    };
    spans.push(span);
    named.push({
      begin_seq: o.begin.seq,
      report_seq: o.report?.seq ?? null,
      at: o.begin.ts,
      results: resultsOf(span, "not_found"),
      manifest: hasManifest(db, span) ? manifestOf(db, span) : null,
    });
  }
  return { spans, named };
}

/**
 * Whether this offboarding's redaction removed a label (card GV9): an event
 * its chained manifest names as redacted whose chain entry commits to a label
 * part. A label part is committed only where the item held it (log/chain.ts,
 * LABEL_PARTS) and the entry keeps the commitment after the erasure drops the
 * part, so the answer is read from the chain the receipt already binds, the
 * same at issue and at verification. An entry whose commitments do not parse
 * counts as none; the chain check reports it.
 *
 * An event written before the chain began (card GV50, item 10; GV9's final
 * review, point 1) has no chain entry to commit to a label, and the erasure
 * dropped the label from its body. Its redacted body keeps the item's schema
 * version (log/redact.ts: a version 2 item holds no label as well), and only
 * a label raises a record to version 2 (events.ts, `versioned`), so a body at
 * version 2 or later counts as labelled: the limit is stated, never left out.
 * A log whose chain began before every labelled write gives the same answer
 * as before, so an unlabelled log's limits keep their bytes.
 */
function labelledErased(db: Db, ob: Span): boolean {
  const entry = db.prepare("SELECT data FROM chain WHERE kind = 'event' AND seq = ?");
  const body = db.prepare("SELECT body FROM events WHERE seq = ?");
  for (const seq of chainedManifest(db, ob).redacted) {
    const row = entry.get(seq);
    if (row === undefined) {
      if (preChainLabelled(body.get(seq)?.body)) return true;
      continue;
    }
    let commits: unknown;
    try {
      commits = JSON.parse(String(row.data));
    } catch {
      continue;
    }
    if (typeof commits === "object" && commits !== null)
      if (LABEL_PARTS.some((part) => part in commits)) return true;
  }
  return false;
}

/** Whether an unchained event's redacted body held an item at a labelled schema version (labelledErased). */
function preChainLabelled(text: unknown): boolean {
  if (typeof text !== "string") return false;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return false;
  }
  if (typeof value !== "object" || value === null) return false;
  const held = (value as { item?: unknown }).item;
  if (typeof held !== "object" || held === null) return false;
  const version = (held as { schema_version?: unknown }).schema_version;
  return typeof version === "number" && version > UNLABELLED_VERSION;
}

interface KeyRow {
  version: number;
  kek: string;
  wrapped: string | null;
  shredded_at: string | null;
}

function keyRows(db: Db, scope: string): KeyRow[] {
  if (!storable(scope)) return [];
  return db
    .prepare(
      "SELECT version, kek, wrapped, shredded_at FROM data_keys WHERE scope = ? ORDER BY version",
    )
    .all(scope)
    .map((r) => ({
      version: Number(r.version),
      kek: String(r.kek),
      wrapped: r.wrapped === null || r.wrapped === undefined ? null : String(r.wrapped),
      shredded_at:
        r.shredded_at === null || r.shredded_at === undefined ? null : String(r.shredded_at),
    }));
}

/**
 * The digests of `scope`'s live wrapped data keys, for the issuer to read
 * before the offboarding shreds them; never the keys. An empty list when the
 * scope holds none.
 */
export function wrappedKeyDigests(db: Db, scope: string): WrappedKeyDigest[] {
  return keyRows(db, scope)
    .filter((r) => r.wrapped !== null)
    .map((r) => ({
      version: r.version,
      sha256: createHash("sha256")
        .update(r.wrapped as string)
        .digest("hex"),
      hex_length: (r.wrapped as string).length,
    }));
}

const SHREDDED = /data key versions? ([0-9]+(?:, [0-9]+)*) of \S+ shredded \(ADR 0051\)/;

/** Under shred, the key's state at the report, read from the report's own (chained) reason. */
function shredOf(
  db: Db,
  policy: Policy,
  ob: Offboarding,
  wrapped: ReadonlyMap<number, WrappedKeyDigest>,
): ReceiptPredicate["shred"] {
  // A person an older log names by an id no scope has (card GV72) never had a key.
  if (!shredding(policy) || idProblem(ob.person) !== null) return null;
  const named = SHREDDED.exec(ob.report.reason);
  if (named === null)
    return {
      state: ob.report.reason.includes("was shredded at an earlier offboarding")
        ? "earlier"
        : "kept",
      keys: [],
    };
  const rows = new Map(keyRows(db, ob.person).map((r) => [r.version, r]));
  const keys = (named[1] as string).split(", ").map((v) => {
    const version = Number(v);
    const w = wrapped.get(version);
    return {
      version,
      kek: rows.get(version)?.kek ?? "",
      wrapped: w ? { sha256: w.sha256, hex_length: w.hex_length } : null,
    };
  });
  return { state: "shredded", keys };
}

/** What the receipt cannot prove, per target (ADR 0051, "What is not protected", per store). */
export function receiptLimits(
  targets: readonly ReceiptTarget[],
  mode: "redact" | "shred",
  shred: ReceiptPredicate["shred"],
  declared = false,
  labelled = false,
  committed = false,
  rollups = 0,
): ReceiptLimit[] {
  const out: ReceiptLimit[] = [];
  const shredded = shred?.state === "shredded";
  for (const t of targets) {
    if (t.kind === "outside") {
      out.push({
        target: t.name,
        what:
          t.files_deleted === null
            ? "the person's ingest source cache, outside the log, could not be deleted when the person was offboarded; it still holds their staged prompts until someone deletes it by hand"
            : `the issuer deleted ${t.files_deleted} files of the person's ingest source cache, outside the log, on the machine that offboarded them; the log never held them, so the receipt states this and cannot prove it, and a cache kept on another machine (a stage run there against the same log) is not reached`,
      });
      continue;
    }
    if (t.kind === "log") {
      if (mode === "redact")
        out.push({
          target: "log",
          what: "under redaction the database's file and write-ahead log keep the redacted content in unreclaimed bytes (free pages, freed cells, the WAL) until PRAGMA secure_delete = ON, VACUUM and PRAGMA wal_checkpoint(TRUNCATE) (measured in most cases, research/results/h3-erasure-residue.json): a verifier answers unchecked until a SQLite log's bytes show none, and always for a Postgres log; any copy or backup of the log taken before the erasure keeps it",
        });
      if (shredded)
        for (const kek of [...new Set(shred.keys.map((k) => k.kek))].sort())
          out.push({
            target: "log",
            what: `a copy of the key table taken before the shred (a backup, a free page, a write-ahead log, a dead tuple) still opens what was sealed under the shredded key with operator key ${kek}, until the operator rewraps the live keys under a new operator key and destroys the old one (ADR 0051, decision 9)`,
          });
      if (shred?.state === "kept")
        out.push({
          target: "log",
          what: "the data key was kept, since items were not erased: nothing sealed under it is shredded until offboarding runs again",
        });
      if (mode === "shred" && shred === null)
        out.push({
          target: "log",
          what: "the person had no person scope and so no data key (an id no scope has, card GV72), and none was shredded: what was erased, questions they asked others, was sealed under the keys of those others, which stay, so an earlier copy of it in free pages, the write-ahead log or a backup still opens with them",
        });
      if (mode === "shred")
        out.push({
          target: "log",
          what: "provenance refs and hashes, the content hashes erase events keep, and content written before erasure.mode was shred are not sealed: their copies in free pages, the write-ahead log or a backup are reached by nothing",
        });
      // Card GV9: the offboarding erased a labelled item. The verifier
      // rebuilds this list from the log and compares it with the receipt, so
      // a line every receipt carries keeps its words (a receipt issued before
      // the card still verifies) and the label has a line of its own, added
      // only when the offboarding's redaction removed one (GV9 review, round 4).
      if (labelled)
        out.push({
          target: "log",
          what:
            mode === "redact"
              ? "the offboarding erased labelled items: their labels (sensitivity and category, card GV9), removed from the log's bodies with the content, stay with it in the database's unreclaimed bytes until the same reclaim, and in any copy or backup of the log taken before the erasure"
              : "the offboarding erased labelled items: their labels (sensitivity and category, card GV9) are not sealed in the log, so their copies in free pages, the write-ahead log or a backup taken before the erasure are reached by nothing; a store Engram seals keeps them sealed with the content",
        });
      // Card TW40's review, F4: the person declared consent opt-outs, whose
      // words (a topic, carve-outs) lived only in a side table row the
      // offboarding deleted; under redaction they are not sealed, so the
      // deleted row's bytes stay in the same unreclaimed places.
      if (declared && mode === "redact")
        out.push({
          target: "log",
          what: "the person declared consent opt-outs: their topics and carve-outs, in the rows the offboarding deleted from the side table consent_opt_outs, are not sealed under redaction, so they stay in the log database's free pages and write-ahead log until a reclaim (PRAGMA secure_delete = ON, VACUUM, PRAGMA wal_checkpoint(TRUNCATE); engram erase --reclaim) on SQLite, and in dead tuples until a vacuum on Postgres; under erasure.mode shred they are sealed under the person's data key",
        });
      // GV18's review, finding 2 (ADR 0051's list, ADR 0038's amendment of
      // 2026-12-23): a rollup moved read events and their explanation rows
      // out of the log, where the erasure did not reach them.
      if (rollups > 0)
        out.push({
          target: "log",
          what: `${rollups} rollup ${rollups === 1 ? "file" : "files"} written before the erasure (engram log rollup, card GV18) keep the read events and explanation rows they moved, which may name the person's items by id with their scores and validity windows (no content); the erasure removed those rows from the log but no erasure reaches a rollup file, so they stay there until the operator deletes the files under card GV26's retention of read events`,
        });
      if (t.backend === "sqlite" && mode === "redact")
        out.push({
          target: "log",
          what: "the check of a SQLite log's bytes reads its b-tree pages, its freelist count and its write-ahead log, not its overflow, freelist-trunk or pointer-map pages: old bytes in the unused tail of a reused overflow page are not seen (none was found in the card's search, and a reused page's other bytes trip the check first)",
        });
      if (t.backend === "postgres")
        out.push({
          target: "log",
          what: "the database server's dead tuples and archived write-ahead log keep earlier row versions until vacuum reuses them; no verifier on this side of the server reads them, so a receipt of a Postgres log is unchecked under either erasure mode",
        });
      // The second review of card GV49's fix pass: the facet commitments
      // (log/facet-commit.ts) are a keyed residue of the erased content.
      if (committed)
        out.push({
          target: "log",
          what: "the person had set a facet withhold: each erased item's erase event keeps, per copy, a commitment to which of the facets she withheld that copy held, or to none, an HMAC under the log's digest key, which no erasure removes; a holder of that key (under redaction, anyone holding the log) can test it (ADR 0010's amendment of 2026-12-23)",
        });
      out.push({
        target: "log",
        what: "each unsalted hash the log keeps (an item's provenance hash, the content hashes erase events keep) confirms a guess of short or guessable content",
      });
      continue;
    }
    if (t.native_history)
      out.push({
        target: t.name,
        what: "it keeps a history of its own (such as a git repository's objects), which the erasure does not reach: the erased records stay there until erased in the store itself",
      });
    out.push({
      target: t.name,
      what:
        t.sealed && mode === "shred" && shredded
          ? "copies of its records taken before the erasure are sealed under the shredded key and do not open"
          : "copies of its records taken before the erasure (a backup, a sync) are not reached",
    });
    out.push({
      target: t.name,
      what: "what the store keeps beyond the records it lists and reads (its own files, indexes, embeddings, caches) is not reread",
    });
    if (t.conditional_delete !== undefined)
      out.push({
        target: t.name,
        what:
          t.conditional_delete === "best-effort"
            ? "a record the erasure left in it is deleted by a later adoption only while it holds the bytes that adoption refused, but the store compares and then deletes in two calls: an edit another client makes between them is deleted with no event naming it (card CDEL)"
            : "a record the erasure left in it is deleted by a later adoption, which reads it again and then deletes it, the store having no conditional delete: an edit made between the read and the delete is deleted with no event naming it (card CDEL)",
      });
  }
  out.push(
    {
      target: "outside",
      what: "pi session files that mirrored the events, a model provider's logs, a person's own copies, derived data such as embeddings, and promotions out of the person scope are not reached (ADR 0010, ADR 0051)",
    },
    {
      target: "outside",
      what: "whether this erasure satisfies GDPR Article 17 is a legal question the receipt does not answer",
    },
  );
  return out;
}

/** The log and the store, as a receipt names them; the store's identity keyed under `key`. */
export function receiptTargets(
  db: Db,
  adapter: Adapter,
  identity?: { key: DigestKey; of: string },
): ReceiptTarget[] {
  return [
    { kind: "log", name: "log", backend: db.dialect },
    {
      kind: "store",
      name: adapter.name,
      sealed: sealsStore(adapter),
      native_history: adapter.capabilities.native_history,
      identity: identity === undefined ? null : receiptHash(identity.key, "store", identity.of),
      ...(adapter.capabilities.atomic_conditional_delete
        ? {}
        : { conditional_delete: adapter.deleteIf ? "best-effort" : "none" }),
    },
  ];
}

interface PredicateInput {
  ob: Offboarding;
  log: string;
  head: ChainHead;
  at: string;
  policy: Policy;
  subject: string;
  targets: ReceiptTarget[];
  wrapped: ReadonlyMap<number, WrappedKeyDigest>;
  /**
   * Whether the statement names the person's earlier offboardings: always at
   * issue; at verification, when the receipt does (one issued before card
   * GV69 names none, and is recomputed as it was).
   */
  earlier: boolean;
}

/** Whether the person declared a consent opt-out before this offboarding's report (card TW40's review, F4). */
function declaredBefore(db: Db, ob: Offboarding): boolean {
  return scopeMarks(db, ob.person).some(
    (e) => e.policy_id === CONSENT_DECLARE_ID && e.seq < ob.report.seq,
  );
}

/** Whether this offboarding's erase events keep facet commitments (log/facet-commit.ts). */
function committedIn(ob: Span): boolean {
  return ob.events.some(
    (e) => isErase(e, ob.person) && e.reason.includes(`; ${FACET_COMMIT_CLAUSE} `),
  );
}

/**
 * The rollups made before this offboarding began (GV18's review, finding 2):
 * each boundary chained before the begin event's entry. Such a file holds the
 * explanation rows and read events it moved, which no erasure reaches; one
 * made after the erasure holds none of the erased rows, which the offboarding
 * had removed, so it is not counted, and a receipt recomputes the same after it.
 * Counted from the chain's own rollup boundaries (GV18's second review), not
 * the unchained side table `rollups`: a row deleted from that table before an
 * erasure drops nothing, and a boundary deleted from the chain breaks it,
 * which the receipt and its verification refuse.
 */
function rollupsBefore(db: Db, ob: Offboarding): number {
  const begin = db
    .prepare("SELECT pos FROM chain WHERE kind = 'event' AND seq = ?")
    .get(ob.begin.seq);
  if (!begin) return 0;
  return Number(
    db
      .prepare("SELECT count(*) AS n FROM chain WHERE kind = 'rollup' AND pos < ?")
      .get(Number(begin.pos))?.n ?? 0,
  );
}

function predicateOf(db: Db, input: PredicateInput): ReceiptPredicate {
  const { ob, policy } = input;
  const mode = shredding(policy) ? "shred" : "redact";
  const shred = shredOf(db, policy, ob, input.wrapped);
  const own = spanOf(ob);
  const { spans, named } = input.earlier ? earlierOf(db, ob) : { spans: [], named: [] };
  const results = resultsOf(ob);
  return {
    format: named.length > 0 || results.not_swept !== undefined ? RECEIPT_FORMAT_2 : RECEIPT_FORMAT,
    issued_at: input.at,
    subject: input.subject,
    erasure_mode: mode,
    policy_sha256: policySha256(policy),
    schema_version: UNLABELLED_VERSION,
    log: {
      id: input.log,
      head: { size: input.head.size, hash: input.head.hash, seq: input.head.seq },
      begin_seq: ob.begin.seq,
      report_seq: ob.report.seq,
      at: ob.begin.ts,
    },
    results,
    manifest: manifestOf(db, own),
    ...(named.length > 0 ? { earlier: named } : {}),
    shred,
    targets: input.targets,
    cannot_prove: receiptLimits(
      input.targets,
      mode,
      shred,
      declaredBefore(db, ob),
      labelledErased(db, own) || spans.some((s) => hasManifest(db, s) && labelledErased(db, s)),
      committedIn(own) || spans.some(committedIn),
      rollupsBefore(db, ob),
    ),
    notes: [...NOTES],
  };
}

function statementOf(predicate: ReceiptPredicate): ReceiptStatement {
  return {
    _type: STATEMENT_TYPE,
    subject: [
      { name: `engram.log/${predicate.log.id}`, digest: { sha256: predicate.log.head.hash } },
    ],
    predicateType: RECEIPT_PREDICATE_TYPE,
    predicate,
  };
}

/** The payload: the statement's canonical JSON (the chain's one canonical form), as UTF-8. */
export const receiptBytes = (s: ReceiptStatement): Buffer => Buffer.from(chainCanonical(s), "utf8");

/** The stores an erased item's record was in, that the targets do not name. */
function unnamedStores(erased: readonly Erased[], targets: readonly ReceiptTarget[]): string[] {
  const named = new Set(targets.filter((t) => t.kind === "store").map((t) => t.name));
  const out = new Set<string>();
  for (const e of erased) for (const r of e.refs) if (!named.has(r.adapter)) out.add(r.adapter);
  return [...out].sort();
}

export interface ReceiptOptions {
  /** The offboarding's begin and report seqs (its DeletionReport's first and last events). */
  begin: number;
  report: number;
  /** The issuing time, injected (the CLI's clock). */
  at: string;
  /** The policy the offboarding ran under. */
  policy: Policy;
  /** The log's digest keyring: the subject is keyed under its current key. */
  digest: DigestKeyring;
  /** The store the offboarding erased from. */
  adapter: Adapter;
  /** Card TW21: the person's stores outside the log the issuer deleted after the offboarding. */
  outside?: readonly Extract<ReceiptTarget, { kind: "outside" }>[];
  /**
   * The store's identity as its surface gives it (the CLI: its kind and its
   * canonical root): bound into the receipt as an HMAC under the digest key.
   * Absent, the receipt binds no store, and no reread of one is valid.
   */
  storeIdentity?: string;
  /** The scope's wrapped keys' digests, read before the offboarding (wrappedKeyDigests). */
  wrapped?: readonly WrappedKeyDigest[];
  /**
   * Checks the stored checkpoints' signatures: each under the key it names,
   * or, with `trusted`, only under one of those keys (a rotation's old and
   * new keys together).
   */
  verify?: SignatureCheck;
  trusted?: readonly string[];
}

/** `check` limited to `trusted` keys: a signature under any other does not count. */
const trustedOnly =
  (check: SignatureCheck, trusted: readonly string[]): SignatureCheck =>
  (message, signature, key) =>
    trusted.includes(key) && check(message, signature, key);

/**
 * The receipt of the offboarding at `options.begin` to `options.report`, at
 * the log's current head. Refuses (throws) unless the chain verifies first,
 * the seqs are an offboarding's, and every store its erased items were in is
 * the one named: a receipt is never issued over a log that fails.
 */
export function erasureReceipt(db: Db, options: ReceiptOptions): ReceiptStatement {
  if (!Timestamp.safeParse(options.at).success)
    throw new Error(`erasure receipt: ${options.at} is not a UTC timestamp`);
  return db.transaction(() => {
    const chain = verifyChain(db, {
      ...(options.verify === undefined
        ? {}
        : {
            verify:
              options.trusted === undefined
                ? options.verify
                : trustedOnly(options.verify, options.trusted),
          }),
    });
    const genesis = readGenesis(db);
    const head = readHead(db);
    if (chain.first_break !== null || !genesis || !head)
      throw new Error(
        `erasure receipt: the log does not verify (${chain.first_break?.check}: ${chain.first_break?.detail}); no receipt is issued`,
      );
    const ob = offboardingAt(db, options.begin, options.report);
    if (typeof ob === "string") throw new Error(`erasure receipt: ${ob}`);
    const targets = [
      ...receiptTargets(
        db,
        options.adapter,
        options.storeIdentity === undefined
          ? undefined
          : { key: options.digest.current, of: options.storeIdentity },
      ),
      ...(options.outside ?? []),
    ];
    const unnamed = unnamedStores(erasedOf(db, spanOf(ob)), targets);
    if (unnamed.length > 0)
      throw new Error(
        `erasure receipt: erased items had records in ${unnamed.join(", ")}, which is not the store given (${options.adapter.name})`,
      );
    return statementOf(
      predicateOf(db, {
        ob,
        log: genesis.log,
        head,
        at: options.at,
        policy: options.policy,
        subject: receiptHash(options.digest.current, "subject", ob.person),
        targets,
        wrapped: new Map((options.wrapped ?? []).map((w) => [w.version, w])),
        earlier: true,
      }),
    );
  });
}

/** The receipt signed into a DSSE envelope by the operator's injected signer (E9.15's envelope). */
export function signErasureReceipt(
  statement: ReceiptStatement,
  signer: CheckpointSigner,
): Envelope {
  return signEnvelope(IN_TOTO_PAYLOAD_TYPE, receiptBytes(statement), signer);
}

// The bytes of the log (SQLite's file and write-ahead log, read by the caller).

/**
 * The digests of `digests` whose hex text occurs in `bytes`, in the order
 * given: every run of lowercase hex is searched at every offset for each
 * length named, so the wrapped key is found without the receipt holding it.
 */
export function wrappedKeysIn(
  bytes: Uint8Array,
  digests: readonly { sha256: string; hex_length: number }[],
): string[] {
  const wanted = new Set(digests.map((d) => d.sha256));
  const lengths = [...new Set(digests.map((d) => d.hex_length))].filter((n) => n > 0);
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("latin1");
  const found = new Set<string>();
  for (const m of text.matchAll(/[0-9a-f]+/g)) {
    const run = m[0];
    for (const n of lengths)
      for (let i = 0; i + n <= run.length; i++) {
        const h = createHash("sha256")
          .update(run.slice(i, i + n))
          .digest("hex");
        if (wanted.has(h)) found.add(h);
      }
  }
  return digests.map((d) => d.sha256).filter((h) => found.has(h));
}

// Verifying a receipt.

export type ReceiptVerdict = "valid" | "invalid" | "unchecked";

/** The CLI's exit code per verdict, as `log verify`'s: 0, 1, and 3 for what could not be checked. */
export const RECEIPT_EXIT: Readonly<Record<ReceiptVerdict, number>> = {
  valid: 0,
  invalid: 1,
  unchecked: 3,
};

export interface ReceiptCheck {
  name: string;
  status: "ok" | "fail" | "unchecked";
  detail?: string;
}

export interface ReceiptVerification {
  verdict: ReceiptVerdict;
  checks: ReceiptCheck[];
  /** The statement the envelope carries, once it parses; null before. */
  statement: ReceiptStatement | null;
  /** What the receipt states it cannot prove, once it parses. */
  cannot_prove: ReceiptLimit[];
  notes: string[];
}

/** A store given to the verifier, by its adapter's name. */
export interface ReceiptStore {
  name: string;
  /** The store to reread; absent when the surface could not open it (`problem` says why). */
  adapter?: Adapter;
  /** Its identity, as the issuer's surface gives it (the CLI: kind and canonical root). */
  identity?: string;
  /** Why it could not be opened, in the surface's fixed words (a missing root): unchecked. */
  problem?: string;
}

export interface ReceiptVerifyOptions {
  /** The policy the offboarding ran under. */
  policy: Policy;
  /**
   * The public keys (base64 SPKI) the receipt's signature and the log's
   * checkpoints count under: every key that signed one, old and new after a
   * rotation; none, and the signature is unchecked.
   */
  trusted: readonly string[];
  verify?: SignatureCheck;
  /** Checkpoints the operator kept outside the log: the log must extend each. */
  held?: Checkpoint[];
  /** The stores to reread; a store the receipt names and this lacks is unchecked. */
  stores?: readonly ReceiptStore[];
  /**
   * The log's own bytes, by name: `db-file` (a SQLite database file) and
   * `db-wal` (its write-ahead log, absent when there is none). Under shred they
   * are searched for the wrapped keys; under redaction for slack (log/sqlite-bytes.ts).
   */
  bytes?: readonly { name: string; bytes: Uint8Array }[];
  /** Opens a digest key held wrapped (ADR 0051's provider). */
  keyProvider?: KeyProvider;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => Number.isSafeInteger(v);

/** The statement in `bytes`, or why it is not one this plane issues. */
function parseStatement(bytes: Buffer): ReceiptStatement | string {
  let value: unknown;
  try {
    value = JSON.parse(bytes.toString("utf8"));
  } catch {
    return "the payload is not JSON";
  }
  if (!isRecord(value) || value._type !== STATEMENT_TYPE)
    return `the payload is not an in-toto Statement (${STATEMENT_TYPE})`;
  if (value.predicateType !== RECEIPT_PREDICATE_TYPE)
    return `the statement's predicateType is not ${RECEIPT_PREDICATE_TYPE}`;
  const p = value.predicate;
  const log = isRecord(p) ? p.log : undefined;
  if (
    !isRecord(p) ||
    !FORMATS.includes(p.format) ||
    typeof p.issued_at !== "string" ||
    typeof p.subject !== "string" ||
    !isRecord(log) ||
    typeof log.id !== "string" ||
    !isRecord(log.head) ||
    !isInt(log.head.size) ||
    typeof log.head.hash !== "string" ||
    !isInt(log.begin_seq) ||
    !isInt(log.report_seq) ||
    !Array.isArray(p.targets) ||
    !p.targets.every((t) => isRecord(t) && typeof t.name === "string") ||
    !Array.isArray(p.cannot_prove) ||
    !(p.shred === null || (isRecord(p.shred) && Array.isArray(p.shred.keys))) ||
    !(p.earlier === undefined || (Array.isArray(p.earlier) && p.earlier.length > 0))
  )
    return `the predicate is not an ${RECEIPT_FORMAT} or ${RECEIPT_FORMAT_2}`;
  let canonical: string;
  try {
    canonical = chainCanonical(value);
  } catch {
    return "the payload has no canonical form";
  }
  if (canonical !== bytes.toString("utf8"))
    return "the payload is not in the canonical form the plane issues";
  return value as unknown as ReceiptStatement;
}

/** The predicate fields where two statements differ, sorted. */
function differences(a: ReceiptStatement, b: ReceiptStatement): string[] {
  const out: string[] = [];
  if (chainCanonical(a.subject) !== chainCanonical(b.subject)) out.push("subject");
  const pa = a.predicate as unknown as Record<string, unknown>;
  const pb = b.predicate as unknown as Record<string, unknown>;
  for (const k of [...new Set([...Object.keys(pa), ...Object.keys(pb)])].sort())
    if (chainCanonical(pa[k] ?? null) !== chainCanonical(pb[k] ?? null)) out.push(k);
  return out;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** No erased item in the projection or the explanations, and no event of one holding content. */
function logCheck(db: Db, erased: readonly Erased[]): ReceiptCheck {
  let projected = 0;
  let explained = 0;
  let holding = 0;
  for (const e of erased) {
    if (db.prepare("SELECT id FROM items WHERE id = ?").get(e.id)) projected++;
    explained += Number(
      db.prepare("SELECT count(*) AS n FROM explanations WHERE item_id = ?").get(e.id)?.n ?? 0,
    );
    for (const row of db.prepare("SELECT body FROM events WHERE item_id = ?").all(e.id)) {
      const item = parse(row.body).item;
      if (!item) continue;
      const content = item.content as unknown;
      const blank =
        content === REDACTED || (isRecord(content) && content.body === REDACTED) || false;
      if (!blank || item.provenance.ref !== REDACTED) holding++;
    }
  }
  if (projected + explained + holding > 0)
    return {
      name: "log",
      status: "fail",
      detail: [
        projected > 0 ? `${plural(projected, "erased item")} back in the projection` : "",
        explained > 0 ? `${plural(explained, "explanation row")} of erased items` : "",
        holding > 0 ? `${plural(holding, "event")} of erased items holding content again` : "",
      ]
        .filter((s) => s !== "")
        .join("; "),
    };
  return {
    name: "log",
    status: "ok",
    detail: `${plural(erased.length, "erased item")}: none in the projection or the explanations, every event of one redacted`,
  };
}

/** Under shred: each shredded version a tombstone, and no live key of the subject. */
function keysCheck(db: Db, person: string, shred: NonNullable<ReceiptPredicate["shred"]>) {
  const rows = keyRows(db, person);
  const live = rows.filter((r) => r.wrapped !== null);
  const byVersion = new Map(rows.map((r) => [r.version, r]));
  const bad = shred.keys.filter((k) => {
    const r = byVersion.get(k.version);
    return !r || r.wrapped !== null || r.shredded_at === null || r.kek !== k.kek;
  });
  if (live.length > 0 || bad.length > 0)
    return {
      name: "keys",
      status: "fail" as const,
      detail: `${live.length > 0 ? `the subject holds ${plural(live.length, "live data key")}` : ""}${live.length > 0 && bad.length > 0 ? "; " : ""}${bad.length > 0 ? `${plural(bad.length, "shredded version")} not a tombstone in the key table` : ""}`,
    };
  return {
    name: "keys",
    status: "ok" as const,
    detail:
      shred.keys.length > 0
        ? `version ${shred.keys.map((k) => k.version).join(", ")} a tombstone, no live key of the subject`
        : "no live key of the subject",
  };
}

/** The store refs the log's live projected items hold in `adapter`'s store, read as stored. */
function liveRefs(db: Db, adapter: string): StoreRef[] {
  const out: StoreRef[] = [];
  for (const row of db.prepare("SELECT body FROM items ORDER BY id").all()) {
    const ref = (JSON.parse(String(row.body)) as { store_ref?: StoreRef | null }).store_ref;
    if (ref && ref.adapter === adapter) out.push(ref);
  }
  return out;
}

/**
 * Whether the store given is the one the receipt names: the same identity
 * under the digest key named in the target. A string says why it cannot be
 * told (unchecked); false is another store (invalid).
 */
function sameStore(
  target: Extract<ReceiptTarget, { kind: "store" }>,
  given: ReceiptStore,
  keyring: DigestKeyring | undefined,
): true | false | string {
  if (target.identity === null)
    return "the receipt binds no store identity, so the store given cannot be told from another";
  if (given.identity === undefined)
    return "the store's identity was not given, so it may not be the store erased from";
  const form = HASH_FORM.exec(target.identity);
  const key =
    form === null || keyring === undefined
      ? undefined
      : [keyring.current, ...keyring.earlier].find((k) => k.id === form[1]);
  if (key === undefined)
    return "the log's digest key the store's identity is keyed under cannot be read here";
  return receiptHash(key, "store", given.identity) === target.identity;
}

/** Rereads one store for what the receipt states of it. */
async function storeCheck(
  db: Db,
  given: ReceiptStore & { adapter: Adapter },
  target: Extract<ReceiptTarget, { kind: "store" }>,
  ob: Offboarding,
  erased: readonly Erased[],
  keyring: DigestKeyring | undefined,
): Promise<ReceiptCheck> {
  const name = `store:${target.name}`;
  const adapter = given.adapter;
  const same = sameStore(target, given, keyring);
  // Another identity is no evidence against the receipt (finding E914V-2): it
  // is another store, or this one moved or renamed, and what it holds says
  // nothing of the store erased from, so it is not reread.
  if (same === false)
    return {
      name,
      status: "unchecked",
      detail:
        "the store given has another identity than the store the receipt was issued against: another store, or this store moved or renamed; give the store's root as it was when erased from to check it",
    };
  let live = 0;
  let missing = 0;
  let back = 0;
  let shared = 0;
  let left = 0;
  let notFound = 0;
  let again = 0;
  let inHistory = 0;
  let refs = 0;
  let unaccounted = 0;
  try {
    // A positive control: the store holds what the log says it still holds,
    // so an empty folder or another store is never read as a clean erasure.
    for (const ref of liveRefs(db, adapter.name)) {
      live++;
      if ((await adapter.read(ref)) === undefined) missing++;
    }
    for (const e of erased)
      for (const ref of e.refs) {
        if (ref.adapter !== adapter.name) continue;
        refs++;
        const record = await adapter.read(ref);
        // The coordinator's own read outranks the receipt (inspeximus).
        if (record !== undefined) {
          if (e.outcome === "shared_ref") shared++;
          else if (e.outcome === "left_in_store") left++;
          else if (e.outcome === "not_found") notFound++;
          else if (e.left) again++;
          else back++;
        } else if (e.outcome === "not_found") notFound++;
        if (adapter.history && (await adapter.history(ref)).length > 0) inHistory++;
      }
    const ids = new Set(erased.map((e) => e.id));
    for (const record of await adapter.list(ob.person)) {
      if (ids.has(record.id)) continue;
      // A live item of the projection (one a store failure kept back) is the log's.
      if (db.prepare("SELECT id FROM items WHERE id = ?").get(record.id)) continue;
      const later = db
        .prepare(
          "SELECT seq FROM events WHERE item_id = ? AND seq > ? AND decision = 'allow' LIMIT 1",
        )
        .get(record.id, ob.report.seq);
      if (!later) unaccounted++;
    }
  } catch (e) {
    // The error's class only: a store's message may name a path or a record's key.
    return {
      name,
      status: "unchecked",
      detail: `the store could not be reread (${e instanceof Error ? e.name : "a thrown value"})`,
    };
  }
  if (back > 0)
    return {
      name,
      status: "fail",
      detail: `${plural(back, "record")} the receipt states deleted ${back === 1 ? "is" : "are"} in the store`,
    };
  const residue = [
    typeof same === "string" ? same : "",
    live === 0
      ? "the log names no live record in this store, so it cannot be told from an empty or another store"
      : missing > 0
        ? `${missing} of ${plural(live, "record")} the log still names ${missing === 1 ? "is" : "are"} not in the store given: it may not be the store erased from`
        : "",
    left > 0
      ? `${plural(left, "record")} left in the store, which refuses the plane's delete: the person deletes ${left === 1 ? "it" : "them"} there`
      : "",
    again > 0
      ? `${plural(again, "record")} left in the store: ${again === 1 ? "it was" : "they were"} there again after the erasure that deleted ${again === 1 ? "it" : "them"}, and the sweep this receipt states could not delete ${again === 1 ? "it" : "them"}`
      : "",
    notFound > 0
      ? `${plural(notFound, "ref")} the erasure found empty ${notFound === 1 ? "is" : "are"} not proven deleted (the store may have moved)`
      : "",
    inHistory > 0
      ? `its history of its own still holds ${plural(inHistory, "erased record")}`
      : target.native_history && !adapter.history
        ? "it keeps a history of its own that it offers no way to reread"
        : "",
    unaccounted > 0
      ? `${plural(unaccounted, "record")} in the erased person scope that the log does not account for`
      : "",
  ].filter((s) => s !== "");
  if (residue.length > 0) return { name, status: "unchecked", detail: residue.join("; ") };
  return {
    name,
    status: "ok",
    detail: `the store the receipt names; ${plural(live, "live record")} the log names all there; ${plural(refs, "erased ref")} reread, none holding an erased record${shared > 0 ? `; ${plural(shared, "record")} kept by decision, held by an item outside the person scope` : ""}`,
  };
}

const RESIDUE_ROW = "research/results/h3-erasure-residue.json";

/**
 * Under redaction: a SQLite log's file and write-ahead log hold no slack
 * where erased content can lie (log/sqlite-bytes.ts); anything else, a
 * Postgres log or bytes not given included, is unchecked (card X19's row
 * measured erased content in most such bytes).
 */
function slackCheck(backend: string, bytes: ReceiptVerifyOptions["bytes"]): ReceiptCheck {
  const file = bytes?.find((b) => b.name === "db-file");
  if (backend !== "sqlite" || file === undefined)
    return {
      name: "bytes",
      status: "unchecked",
      detail: `the log's pages and write-ahead log were not read (a Postgres log, or none given); under redaction erased content stays in unreclaimed bytes, as ${RESIDUE_ROW} measured`,
    };
  const slack = sqliteSlack(file.bytes, bytes?.find((b) => b.name === "db-wal")?.bytes);
  if (slack.unreadable !== null)
    return { name: "bytes", status: "unchecked", detail: `the log's file: ${slack.unreadable}` };
  if (!slack.clean)
    return {
      name: "bytes",
      status: "unchecked",
      detail: `the log's file and write-ahead log keep slack where erased content, and its content digest (card GV3), can lie (${slack.freelist_pages} free pages, ${slack.freeblock_pages} pages with freed cells, ${slack.fragmented_pages} with fragments, ${slack.dirty_unallocated_pages} with unallocated bytes, ${slack.wal_bytes} bytes of WAL), as ${RESIDUE_ROW} measured; PRAGMA secure_delete = ON, VACUUM and PRAGMA wal_checkpoint(TRUNCATE) clear it (engram erase --reclaim)`,
    };
  return {
    name: "bytes",
    status: "ok",
    detail: `the log's file holds no free page, freed cell, fragment or unallocated byte across ${plural(slack.pages, "page")}, and its write-ahead log is empty${slack.schema_unallocated_pages === 0 ? "" : `; ${plural(slack.schema_unallocated_pages, "page")} of the schema table keep stale bytes of its own DDL in their unallocated space after VACUUM, never a row's`}`,
  };
}

/** Under shred: the log's bytes searched for the shredded versions' wrapped keys. */
function bytesCheck(
  shred: NonNullable<ReceiptPredicate["shred"]>,
  bytes: ReceiptVerifyOptions["bytes"],
): ReceiptCheck {
  const keys = shred.keys.filter((k) => k.wrapped !== null);
  if (keys.length < shred.keys.length)
    return {
      name: "bytes",
      status: "unchecked",
      detail:
        "the receipt holds no digest of a shredded wrapped key, so its copies cannot be looked for",
    };
  if (bytes === undefined || bytes.length === 0)
    return {
      name: "bytes",
      status: "unchecked",
      detail:
        "the log's pages and write-ahead log were not read (a Postgres log, or none given), so a copy of a wrapped key there is not ruled out",
    };
  const found: string[] = [];
  for (const b of bytes) {
    const hits = new Set(
      wrappedKeysIn(
        b.bytes,
        keys.map((k) => k.wrapped as { sha256: string; hex_length: number }),
      ),
    );
    for (const k of keys)
      if (hits.has((k.wrapped as { sha256: string }).sha256))
        found.push(
          `${b.name} still holds the wrapped data key of version ${k.version}: it opens with operator key ${k.kek} until the operator rotates`,
        );
  }
  if (found.length > 0) return { name: "bytes", status: "unchecked", detail: found.join("; ") };
  return {
    name: "bytes",
    status: "ok",
    detail: `${plural(bytes.length, "file")} read (${bytes.map((b) => b.name).join(", ")}), no wrapped key of a shredded version in them`,
  };
}

/**
 * Checks a receipt against the log and the stores, in the order of the
 * header; stops at the first failure. Reads only: nothing is appended, no
 * store is written.
 */
export async function verifyErasureReceipt(
  db: Db,
  envelope: unknown,
  options: ReceiptVerifyOptions,
): Promise<ReceiptVerification> {
  const checks: ReceiptCheck[] = [];
  const notes: string[] = [];
  const out: ReceiptVerification = {
    verdict: "invalid",
    checks,
    statement: null,
    cannot_prove: [],
    notes,
  };
  const fail = (name: string, detail: string) => {
    checks.push({ name, status: "fail", detail });
    return out;
  };
  const push = (c: ReceiptCheck) => checks.push(c);

  const e = parseEnvelope(envelope);
  if (typeof e === "string") return fail("envelope", e);
  if (e.payloadType !== IN_TOTO_PAYLOAD_TYPE)
    return fail("envelope", `the payloadType is ${e.payloadType}, not ${IN_TOTO_PAYLOAD_TYPE}`);
  push({ name: "envelope", status: "ok" });

  let signer: string | undefined;
  if (options.trusted.length === 0 || options.verify === undefined)
    push({
      name: "signature",
      status: "unchecked",
      detail: "no trusted key was given (--key), so the signature is not checked",
    });
  else {
    signer = options.trusted.find((k) => envelopeSignedBy(e, k, options.verify as SignatureCheck));
    if (signer === undefined)
      return fail(
        "signature",
        "no signature of the envelope verifies under a trusted key: the receipt was changed, or signed by another key",
      );
    push({ name: "signature", status: "ok" });
  }

  const s = parseStatement(payloadBytes(e));
  if (typeof s === "string") return fail("statement", s);
  out.statement = s;
  out.cannot_prove = s.predicate.cannot_prove;
  push({ name: "statement", status: "ok" });
  const p = s.predicate;

  try {
    // A checkpoint counts under any trusted key (a rotation's old and new
    // together), never under a key outside the set.
    const chain = verifyChain(db, {
      ...(options.verify === undefined
        ? {}
        : {
            verify:
              signer === undefined ? options.verify : trustedOnly(options.verify, options.trusted),
          }),
      ...(options.held === undefined ? {} : { held: options.held }),
    });
    const genesis = readGenesis(db);
    if (chain.first_break !== null || !genesis)
      return fail(
        "chain",
        `the log does not verify: ${chain.first_break?.check}: ${chain.first_break?.detail}`,
      );
    if (genesis.log !== p.log.id)
      return fail("chain", `the receipt is of log ${p.log.id}, not this log (${genesis.log})`);
    push({ name: "chain", status: "ok" });

    const head = headAt(db, p.log.head.size, genesis.start);
    if (!head)
      return fail(
        "head",
        `the receipt's head at ${p.log.head.size} entries is beyond the chain: its tail was cut`,
      );
    if (head.hash !== p.log.head.hash || head.seq !== p.log.head.seq)
      return fail(
        "head",
        `the chain at ${head.size} entries is not the receipt's head: the log was rewritten`,
      );
    push({ name: "head", status: "ok" });

    const ob =
      p.log.report_seq > head.seq
        ? `the report at seq ${p.log.report_seq} is after the receipt's head`
        : offboardingAt(db, p.log.begin_seq, p.log.report_seq);
    if (typeof ob === "string") return fail("offboarding", ob);
    push({ name: "offboarding", status: "ok" });

    let keyring: DigestKeyring | undefined;
    try {
      keyring = readDigestKeyring(db, options.keyProvider);
    } catch {
      keyring = undefined;
    }
    const form = HASH_FORM.exec(p.subject);
    const key =
      form === null || keyring === undefined
        ? undefined
        : [keyring.current, ...keyring.earlier].find((k) => k.id === form[1]);
    if (form === null) return fail("subject", "the subject is not an hmac-sha256 of this plane's");
    if (key === undefined)
      push({
        name: "subject",
        status: "unchecked",
        detail: `the log's digest key ${form[1]} cannot be read here, so whom the receipt names is not confirmed`,
      });
    else if (receiptHash(key, "subject", ob.person) !== p.subject)
      return fail("subject", "the receipt names another subject than the offboarding's");
    else push({ name: "subject", status: "ok" });

    const wrapped = new Map<number, WrappedKeyDigest>();
    for (const k of p.shred?.keys ?? [])
      if (k.wrapped) wrapped.set(k.version, { version: k.version, ...k.wrapped });
    let recomputed: ReceiptStatement;
    try {
      recomputed = statementOf(
        predicateOf(db, {
          ob,
          log: genesis.log,
          head,
          at: p.issued_at,
          policy: options.policy,
          subject: p.subject,
          targets: p.targets,
          wrapped,
          earlier: p.earlier !== undefined,
        }),
      );
    } catch (err) {
      return fail("record", (err as Error).message);
    }
    const differ = differences(recomputed, s);
    if (differ.length > 0)
      return fail(
        "record",
        `the receipt recomputed from the log differs in ${differ.join(", ")}: the receipt or the log was changed, or another policy is given`,
      );
    push({ name: "record", status: "ok" });

    // Card GV69: what the earlier offboardings it names erased is checked
    // with its own; a receipt that names none, over a log that holds some, is
    // checked for its own and says so.
    const own = erasedOf(db, spanOf(ob));
    const erased = erasedThrough(db, ob, p.earlier === undefined ? [] : earlierOf(db, ob).spans);
    const past = offboardingsBefore(db, ob.person, ob.begin.seq, ob.report.seq).length;
    if (p.earlier === undefined && past > 0)
      notes.push(
        `the log holds ${plural(past, "earlier offboarding")} of this subject, which this receipt does not name (none did before card GV69): it is a receipt of its own offboarding alone, and one of a run made now names them`,
      );
    const logs = p.targets.filter((t) => t.kind === "log");
    const stores = p.targets.filter(
      (t): t is Extract<ReceiptTarget, { kind: "store" }> => t.kind === "store",
    );
    const unnamed = unnamedStores(own, p.targets);
    if (unnamed.length > 0)
      return fail(
        "targets",
        `erased items had records in ${unnamed.join(", ")}, which the receipt does not name`,
      );
    if (logs.length !== 1 || (logs[0] as { backend: string }).backend !== db.dialect)
      return fail("targets", `the receipt does not name this log (${db.dialect}) as its one log`);
    for (const t of stores) {
      const given = options.stores?.find((a) => a.name === t.name)?.adapter;
      if (given && given.capabilities.native_history !== t.native_history)
        return fail(
          "targets",
          `the store ${t.name} ${given.capabilities.native_history ? "keeps" : "keeps no"} history of its own, which the receipt states otherwise`,
        );
      if (given && sealsStore(given) !== t.sealed)
        return fail(
          "targets",
          `the store ${t.name} is ${sealsStore(given) ? "" : "not "}sealed by Engram, which the receipt states otherwise`,
        );
    }
    const others = unnamedStores(erased, p.targets);
    if (others.length > 0)
      push({
        name: "targets",
        status: "unchecked",
        detail: `items an earlier offboarding erased had records in ${others.join(", ")}, which this receipt does not name, so they are not reread`,
      });
    else push({ name: "targets", status: "ok" });

    const r = p.results;
    const unswept = r.not_swept ?? 0;
    if (r.kept_back > 0 || r.not_handed_over > 0 || unswept > 0)
      push({
        name: "complete",
        status: "unchecked",
        detail: [
          r.kept_back > 0
            ? `${plural(r.kept_back, "item")} kept back by a store failure, not erased`
            : "",
          r.not_handed_over > 0 ? `${plural(r.not_handed_over, "item")} not handed over` : "",
          unswept > 0
            ? `${plural(unswept, "scope")} not swept, which the store could not list`
            : "",
        ]
          .filter((x) => x !== "")
          .join("; ")
          .concat("; offboarding again completes it"),
      });
    else push({ name: "complete", status: "ok" });

    const log = logCheck(db, erased);
    push(log);
    if (log.status === "fail") return out;

    if (p.shred !== null && p.shred.state !== "kept") {
      const keys = keysCheck(db, ob.person, p.shred);
      push(keys);
      if (keys.status === "fail") return out;
    }

    for (const t of stores) {
      const given = options.stores?.find((a) => a.name === t.name);
      if (!given?.adapter) {
        push({
          name: `store:${t.name}`,
          status: "unchecked",
          detail:
            given?.problem ??
            `the store ${t.name} was not given to the verifier, so it is not reread`,
        });
        continue;
      }
      const c = await storeCheck(
        db,
        given as ReceiptStore & { adapter: Adapter },
        t,
        ob,
        erased,
        keyring,
      );
      push(c);
      if (c.status === "fail") return out;
    }

    const backend = (logs[0] as { backend: string }).backend;
    if (p.erasure_mode === "redact") push(slackCheck(backend, options.bytes));
    else if (p.shred?.state === "shredded") push(bytesCheck(p.shred, options.bytes));
    // Card GV72: no key was theirs, so no byte of the log's file answers for it.
    else if (p.shred === null)
      push({
        name: "bytes",
        status: "unchecked",
        detail:
          "the person had no data key, so none was shredded, and what was erased was sealed under others' keys: its earlier copies in the log's file are not looked for",
      });
    // Card GV69: a receipt that answers for an earlier erasure, whose key was
    // shredded before the issuer could read its wrapped form's digest.
    else if (p.shred?.state === "earlier" && p.earlier !== undefined)
      push({
        name: "bytes",
        status: "unchecked",
        detail:
          "the data key was shredded at an earlier offboarding, and this receipt holds no digest of its wrapped form, so its copies cannot be looked for",
      });
  } catch (err) {
    return fail(
      "record",
      `the log could not be read as the receipt names it: ${(err as Error).message}`,
    );
  }

  if (!checks.some((c) => c.status === "unchecked")) out.verdict = "valid";
  else out.verdict = "unchecked";
  notes.push(
    "valid means every check ran and agreed, the log's own bytes included: under redaction a SQLite log's file holds no slack and its write-ahead log is empty, and a Postgres log is never valid; what the receipt states it cannot prove (backups, a store's own files, rollup files written before the erasure, copies outside the plane) is listed and reached by no check",
  );
  return out;
}
