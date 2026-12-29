// The signed audit report (card E9.15): a content-free statement of a window
// of the event log, as an in-toto Statement in a DSSE envelope (./dsse.ts),
// that an auditor keeps and `verifyAuditReport` checks against the log.
//
// What it states, and nothing more (AGENTS.md rule 12, so a report of a
// dogfood log can be sent): the log's id and its chain head (entries, hash,
// last chained seq), the latest stored checkpoint and whether it is signed,
// the policy's sha256 (the dogfood report's, src/dogfood.ts), the schema
// version, the window, the count of its chained events by decision, by
// operation and by rule (a rule id outside the dogfood report's fixed list,
// `printableRules`, is counted as `other`, since a policy of another name
// could carry anything in its id), and the invariants' oracle's violations
// among them. Never content, an item id, an actor, a scope, a grant, a
// reason or a lineage id: every field visible.ts narrows for a viewer is
// absent by construction, so no viewer is shown one.
//
// Reach (RD1, src/visible.ts: an answer never shows a viewer what they may
// not read). Built for a viewer, the statement counts only the events
// that viewer's timeline shows it (by the counting rule it names, AUDIT_COUNTING,
// as the log stood at the head), names the viewer by its shape only (its
// level and its memberships per level, as the dogfood report declares an
// actor), and leaves out the oracle, which judges every event of the log.
// Built with no viewer, it is the operator's statement of the whole log: the
// operator holds the database, whose every row `engram log verify` already
// counts.
//
// Determinism: the statement is a function of the log to its head, the
// policy, the window, the viewer and the time it is issued at, which is
// injected (core reads no clock); its canonical JSON is the payload, so the
// bytes of a report are fixed by the log, the clock and the key (Ed25519
// signatures are deterministic). The window is half-open on the events'
// own times, `from <= ts < to`, compared by core's one helper (time.ts).
//
// The Statement's layout is ported from in-toto's Attestation Framework
// (https://github.com/in-toto/attestation, commit 50bf01716982,
// spec/v1/statement.md, Apache License, Version 2.0): `_type`, a `subject`
// list of a name and a digest set, a `predicateType` URI and a `predicate`.
// The subject is the log, and its digest the chain head's SHA-256 link: a
// hash of the chain's last link, not the SHA-256 of an artefact's bytes.
//
// The oracle (review of E9.15, finding 1, the orchestrator's decision): the
// log records no memberships, so a reader the oracle is not told of would be
// judged by its own scope alone, and every read through a team or role
// membership would be signed as a violation. The count is therefore given
// only for actors declared to it (`declared`, the dogfood report's shape),
// with the declared set's sha256 in the statement, and is null otherwise.
// It is read from the dogfood report's structured `violations`, never from
// its text.
//
// What the head does not carry: its RFC 6962 root. The head is named by its
// chain hash and size, which covers every entry (the chain is linear); core
// exposes no Merkle root at a prefix, so a consistency or inclusion proof
// against another checkpoint needs the log, not the report alone.
import { createHash } from "node:crypto";
import type { Actor } from "../actor.ts";
import { openEvent, parseEvent } from "../crypto/sealed.ts";
import type { Db, Row } from "../db/db.ts";
import { checkedEvent, dogfoodReport, printableRules, reportPolicySha256 } from "../dogfood.ts";
import { applyEvent, erases } from "../events.ts";
import { type ChainHead, chainCanonical, readGenesis, readHead } from "../log/chain.ts";
import { isCopy, readFacetCommitments } from "../log/facet-commit.ts";
import {
  type ChainReport,
  type Checkpoint,
  type CheckpointSigner,
  type SignatureCheck,
  SteppedVerify,
  type Verdict,
  type VerifyOptions,
  type VerifyProgress,
  verifyChainWalk,
  verifyWalker,
} from "../log/verify.ts";
import { OFFBOARD_REPORT_ID } from "../plane/commit.ts";
import { withholdRowsAt } from "../plane/withheld.ts";
import { clearanceOn, cleared } from "../policy/clearance.ts";
import {
  covers,
  facetOfContent,
  inForce,
  ownRead,
  type RebuiltWithholdRow,
  type Withheld,
  withheldFrom,
} from "../policy/withhold.ts";
import {
  type MemoryEvent,
  type MemoryItem,
  type Policy,
  Timestamp,
  UNLABELLED_VERSION,
} from "../schema.ts";
import { compareTimestamps } from "../time.ts";
import { type EventView, eventVisibleTo, shownInLogOrder } from "../visible.ts";
import {
  type Envelope,
  envelopeSignedBy,
  IN_TOTO_PAYLOAD_TYPE,
  parseEnvelope,
  payloadBytes,
  signEnvelope,
} from "./dsse.ts";

export const AUDIT_FORMAT = "engram-audit-report/1";
export const STATEMENT_TYPE = "https://in-toto.io/Statement/v1";
export const AUDIT_PREDICATE_TYPE = "urn:engram:audit-report:v1";

/**
 * The versions of the rule a viewer's events are counted by (card GV31's
 * seventh fix pass). 1, card E9.15's: every event `eventVisibleTo` shows the
 * viewer. 2, card GV31's sixth fix pass: the timeline's own predicate
 * (visible.ts shownInLogOrder), which also counts a move out of a scope the
 * viewer reads and leaves out the events of an item withheld from it, the
 * items and withholds as they stood at the report's head. A viewer's report
 * names its version in `counting` (one counted by version 1 names none, as
 * every viewer's report signed before the field did), and verification
 * recounts by the version named, so a report signed under an earlier rule
 * still verifies. The operator's whole-log report is counted alike by both,
 * so it names none and its bytes are as before. 3, card GV49: version 2,
 * with the withholds judged at the issuing time clamped to the head's latest
 * time, as a read's access time is (plane/read.ts accessTime), and, for an
 * item whose content an offboarding after the head redacted, the facet its
 * copy held read from the commitments that offboarding chained in its erase
 * event (log/facet-commit.ts), so the report can still be recounted. The
 * report itself names nothing of it (the review of card GV49's fix pass: its
 * viewer holds it, and a list of what is kept from the viewer told it how
 * many items were and let it test any id it knew). 4, card GV10's fix pass:
 * version 3, with an item above the viewer's clearance (policy/clearance.ts,
 * the item's labels as they stood at the head, for a read declaring no
 * purpose) kept from the viewer as a withheld one is, so its events are
 * counted by neither; under a policy without clearance it counts as 3 does.
 * Card GV32b's recorded membership changes are counted for the actor each
 * changed and not for its recorder (visible.ts), under every version alike:
 * no log held such an event before the rule, so no earlier report moves.
 */
export type AuditCounting = 1 | 2 | 3 | 4;
export const AUDIT_COUNTING: AuditCounting = 4;

/** The checkpoint a report names: the latest stored one at export. */
export interface AuditCheckpoint {
  n: number;
  size: number;
  /** RFC 6962 root and chain head at its size, hex. */
  root: string;
  head: string;
  at: string;
  /** Whether it carries a signature (the export verified every stored signature under the signer's key). */
  signed: boolean;
  /** The public key it is signed under (base64 SPKI), or null. */
  key: string | null;
}

/** What the reader was: the operator's whole log, or a viewer by its shape. */
export type AuditReach =
  | { whole_log: true }
  | { whole_log: false; level: string; memberships_by_level: Record<string, number> };

export interface AuditPredicate {
  format: typeof AUDIT_FORMAT;
  /** The time the statement was issued at, injected. */
  issued_at: string;
  /** Half-open on the events' times: from <= ts < to. */
  window: { from: string; to: string };
  log: {
    id: string;
    head: ChainHead;
    checkpoint: AuditCheckpoint | null;
    /** A signed checkpoint at exactly the head: every counted event is under a signature. */
    head_signed: boolean;
  };
  policy_sha256: string;
  schema_version: number;
  reach: AuditReach;
  /** A viewer's counting rule from version 2 (AuditCounting); absent: version 1, or the whole log. */
  counting?: number;
  events: {
    /** Chained events in the window (within reach). */
    counted: number;
    first_seq: number | null;
    last_seq: number | null;
    /** Events in the window appended before the chain began: nothing vouches for them, so none is counted. */
    unchained: number;
  };
  by_decision: Record<string, number>;
  by_op: Record<string, Record<string, number>>;
  by_rule: Record<string, Record<string, number>>;
  /**
   * The invariants' oracle over the counted events, judged on the whole log's
   * history, with how many actors were declared to it (no names); null for a viewer.
   */
  oracle: {
    declared: number;
    /** The sha256 of the declared actors in canonical form, sorted by id: the set the count was judged with. */
    declared_sha256: string;
    violations: { read: number; grant_change: number; total: number };
  } | null;
  notes: string[];
}

export interface AuditStatement {
  _type: typeof STATEMENT_TYPE;
  subject: { name: string; digest: { sha256: string } }[];
  predicateType: typeof AUDIT_PREDICATE_TYPE;
  predicate: AuditPredicate;
}

/** What the pure builder is given. */
export interface AuditInput {
  /** The log's events to its head, in seq order: the window's and the history the oracle replays. */
  events: readonly MemoryEvent[];
  /** The first chained seq (the genesis's start). */
  start: number;
  log: string;
  head: ChainHead;
  checkpoint: AuditCheckpoint | null;
  policy: Policy;
  from: string;
  to: string;
  /** The issuing time, injected. */
  at: string;
  /** The reader the counts are for; absent for the operator's whole log. */
  viewer?: Actor;
  /**
   * The rule a viewer's events are counted by (AUDIT_COUNTING's versions);
   * absent, the current one. Verification passes the one the report names.
   */
  counting?: AuditCounting;
  /** The actors the oracle judges readers as (the dogfood report's declared actors); any other as --as alone builds it. */
  declared?: readonly Actor[];
  /**
   * A recount by rule 3 or later of a log an offboarding has since redacted:
   * the facet commitments it chained (log/facet-commit.ts readFacetCommitments),
   * asked only for an item an erasure after the head took.
   */
  facets?: FacetRecount;
}

/** What a rule 3 recount asks of the facet commitments, and what it found. */
export interface FacetRecount {
  /**
   * The items an erasure after the head took, from the log's erasure events
   * (never from an item's content, which its person may set to the
   * redaction marker's words): only these are judged by a commitment.
   */
  erased: ReadonlySet<string>;
  /** Whether item `id`'s copy number `copy` (from 1) held `facet`; undefined when no commitment can be read here. */
  held: (id: string, copy: number, facet: string) => boolean | undefined;
  /** Filled by the recount: the redacted items a commitment judged, and those none could. */
  judged: Set<string>;
  unknown: Set<string>;
}

/** The notes an audit statement carries, by name (a served one under card GV31's option rewords those naming the head). */
export const AUDIT_NOTES = {
  content:
    "content-free by construction: counts, rule ids from a fixed list, hashes and seqs only; no content, item id, actor, scope, grant, reason or lineage id",
  window: "the window is half-open on the events' own times: from <= ts < to",
  oracle:
    "the oracle is the invariants' (src/oracle.ts), replaying the whole log to the head with the declared actors (their set's sha256 is stated); a reader not declared is judged as the CLI builds an actor from --as alone",
  undeclared:
    "no actor was declared (--declare), so the oracle is not counted: the log records no memberships, and a reader judged by its own scope alone would count every read through a membership as a violation",
  policy:
    "the policy's sha256 confirms a policy the reader already holds or guesses (a preset), and reveals nothing else",
  root: "the head is named by its chain hash and size, not its RFC 6962 root; a consistency or inclusion proof against another checkpoint needs the log",
  viewer:
    "counted for a viewer: only the events that viewer may see; the oracle judges every event, so it is left out",
  unsigned:
    "no signed checkpoint is at the head: sign one (engram log checkpoint --key) before exporting for every counted event to be under a signature",
  limit:
    "the report vouches for the log as the chain holds it; an erasure the chain verifies may still have left content in a store (card E1.5, finding E1.5-1)",
} as const;
const NOTES = AUDIT_NOTES;

const bump = (m: Record<string, number>, k: string) => {
  m[k] = (m[k] ?? 0) + 1;
};

/** The shape of a viewer, without names (the dogfood report's `declared`). */
function shapeOf(viewer: Actor): AuditReach {
  const byLevel: Record<string, number> = { org: 0, person: 0, role: 0, team: 0 };
  for (const m of viewer.memberships)
    bump(byLevel, m === "org" ? "org" : (m.split(":")[0] ?? "other"));
  return { whole_log: false, level: viewer.level, memberships_by_level: byLevel };
}

function timestamp(what: string, ts: string): string {
  if (!Timestamp.safeParse(ts).success)
    throw new Error(`audit: ${what} ${ts} is not a UTC timestamp`);
  return ts;
}

/**
 * A viewer's view of the log as it stood at the last of `history` (the
 * events to the head, in seq order), judged at `at` (card GV31's seventh fix
 * pass): the items as the events fold them (replay.ts's rule) and the
 * withholds as the log's own events rebuild them (withholdRowsAt), never the
 * projection or the side table as they stand now, so a release, a withhold,
 * a pause, a resume or an offboarding after the head moves no count. Pure:
 * the export and its verification compute the same view from the same events.
 */
function viewAtHead(
  history: readonly MemoryEvent[],
  policy: Policy,
  at: string,
  rule3?: { facets?: FacetRecount },
  rule4 = false,
): EventView {
  const items = new Map<string, MemoryItem>();
  // Each item's copies so far (log/facet-commit.ts isCopy, numbered from 1 in
  // log order across erasures), and the number of the copy its state at the
  // head was taken from: the facet commitments are per copy.
  const copies = new Map<string, number>();
  const copy = new Map<string, number>();
  let latest: string | undefined;
  for (const e of history) {
    if (latest === undefined || compareTimestamps(e.ts, latest) > 0) latest = e.ts;
    if (!e.item_id) continue;
    if (isCopy(e)) {
      const n = (copies.get(e.item_id) ?? 0) + 1;
      copies.set(e.item_id, n);
      copy.set(e.item_id, n);
    }
    if (erases(e)) {
      items.delete(e.item_id);
      continue;
    }
    const after = applyEvent(items.get(e.item_id), e);
    if (after) items.set(e.item_id, after);
  }
  // Counting rule 3 (card GV49): the withholds judged at the issuing time
  // clamped to the head's latest time, as a read judges access (accessTime).
  const time =
    rule3 !== undefined && latest !== undefined && compareTimestamps(latest, at) > 0 ? latest : at;
  const rows = withholdRowsAt(history);
  let withheld: Withheld | undefined = withheldFrom(rows, time);
  if (rule3 !== undefined && withheld !== undefined) {
    const live = rows.filter((r) => inForce(r, time));
    const facets = rule3.facets;
    // A facet row matches an item by its content. For an item an erasure
    // after the head took (so its copies are redacted), the commitment that
    // offboarding chained for the copy at the head says which facet it held;
    // with none readable here the item is counted unknown, and verification
    // says so. Which items those are is read from the log's erasure events,
    // never from the content: a note whose words are the redaction marker's
    // is judged by its words (the second review of card GV49's fix pass).
    const covered = (r: RebuiltWithholdRow, item: MemoryItem): boolean => {
      if (r.target !== "facet" || facets?.erased.has(item.id) !== true) return covers(r, item);
      if (item.scope !== r.person || item.owner !== r.person) return false;
      const n = copy.get(item.id);
      const said =
        facets === undefined || n === undefined
          ? undefined
          : facets.held(item.id, n, r.facet as string);
      if (said === undefined) {
        facets?.unknown.add(item.id);
        return false;
      }
      facets?.judged.add(item.id);
      return said;
    };
    withheld = (reader, item) =>
      !ownRead(reader, item) && live.some((r) => r.person === item.owner && covered(r, item));
  }
  // Counting rule 4 (card GV10's fix pass): an item above the viewer's
  // clearance, by its labels at the head, is kept as a withheld one is.
  if (rule4 && clearanceOn(policy)) {
    const rows = withheld;
    withheld = (reader, item) =>
      !ownRead(reader, item) && (!cleared(policy, reader, item) || rows?.(reader, item) === true);
  }
  return {
    policy,
    at,
    current: (id) => items.get(id),
    ...(withheld === undefined ? {} : { withheld }),
  };
}

/** The sha256 of a declared set: each actor's id, level and sorted memberships, sorted by id, in canonical form. */
export function declaredSha256(declared: readonly Actor[]): string {
  const set = [...declared]
    .map((a) => ({ id: a.id, level: a.level, memberships: [...a.memberships].sort() }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return createHash("sha256").update(chainCanonical(set)).digest("hex");
}

/** The statement's predicate: pure, from the input alone. */
export function auditPredicate(input: AuditInput): AuditPredicate {
  const from = timestamp("--from", input.from);
  const to = timestamp("--to", input.to);
  const at = timestamp("the issuing time", input.at);
  if (compareTimestamps(from, to) >= 0)
    throw new Error(`audit: the window is empty: --from ${from} is not before --to ${to}`);
  const { policy, viewer } = input;
  const rules = printableRules(policy);
  const inWindow = (e: MemoryEvent) =>
    e.seq <= input.head.seq &&
    compareTimestamps(e.ts, from) >= 0 &&
    compareTimestamps(e.ts, to) < 0;
  const history = input.events.filter((e) => e.seq <= input.head.seq);
  // Card GV31's sixth fix pass: a viewer's counts are its timeline's, by the
  // timeline's own predicate (called once per event in log order), so an
  // event of an item withheld from the viewer is counted by neither; the
  // seventh: as the log stood at the head, under the version of the rule asked.
  const counting = input.counting ?? AUDIT_COUNTING;
  let shown: ((e: MemoryEvent) => boolean) | undefined;
  if (viewer !== undefined) {
    if (counting === 1) shown = (e: MemoryEvent) => eventVisibleTo(viewer, e, policy);
    else
      shown = shownInLogOrder(
        viewer,
        viewAtHead(
          history,
          policy,
          at,
          counting >= 3 ? (input.facets === undefined ? {} : { facets: input.facets }) : undefined,
          counting >= 4,
        ),
      );
  }

  const counted = new Set<number>();
  let unchained = 0;
  const byDecision: Record<string, number> = {};
  const byOp: Record<string, Record<string, number>> = {};
  const byRule: Record<string, Record<string, number>> = {};
  for (const e of input.events) {
    const seen = shown === undefined || shown(e);
    if (!inWindow(e) || !seen) continue;
    if (e.seq < input.start) {
      unchained++;
      continue;
    }
    counted.add(e.seq);
    bump(byDecision, e.decision);
    byOp[e.op] ??= {};
    bump(byOp[e.op] as Record<string, number>, e.decision);
    const rule = rules.has(e.policy_id) ? e.policy_id : "other";
    byRule[rule] ??= {};
    bump(byRule[rule] as Record<string, number>, e.decision);
  }
  const seqs = [...counted].sort((a, b) => a - b);

  // The oracle, from the dogfood report over the whole history to the head,
  // with the actors declared to it. Its replay judges every event, so it runs
  // only when its count is stated (card GV59d4): a statement for a viewer, or
  // one no actor was declared to, took it for the policy's hash alone.
  const declared = input.declared ?? [];
  let oracle: AuditPredicate["oracle"] = null;
  if (viewer === undefined && declared.length > 0) {
    const v = { read: 0, grant_change: 0, total: 0 };
    for (const found of dogfoodReport(history, policy, declared).violations) {
      if (!counted.has(found.seq)) continue;
      v[found.kind]++;
      v.total++;
    }
    oracle = {
      declared: declared.length,
      declared_sha256: declaredSha256(declared),
      violations: v,
    };
  }

  const checkpoint = input.checkpoint;
  const headSigned = checkpoint?.signed === true && checkpoint.size === input.head.size;
  const notes: string[] = [NOTES.content, NOTES.window];
  notes.push(
    viewer !== undefined ? NOTES.viewer : oracle !== null ? NOTES.oracle : NOTES.undeclared,
  );
  if (!headSigned) notes.push(NOTES.unsigned);
  notes.push(NOTES.policy, NOTES.root, NOTES.limit);
  return {
    format: AUDIT_FORMAT,
    issued_at: at,
    window: { from, to },
    log: {
      id: input.log,
      head: { size: input.head.size, hash: input.head.hash, seq: input.head.seq },
      checkpoint,
      head_signed: headSigned,
    },
    policy_sha256: reportPolicySha256(policy),
    schema_version: UNLABELLED_VERSION,
    reach: viewer === undefined ? { whole_log: true } : shapeOf(viewer),
    ...(viewer !== undefined && counting > 1 ? { counting } : {}),
    events: {
      counted: seqs.length,
      first_seq: seqs[0] ?? null,
      last_seq: seqs.at(-1) ?? null,
      unchained,
    },
    by_decision: byDecision,
    by_op: byOp,
    by_rule: byRule,
    oracle,
    notes,
  };
}

/** The in-toto Statement of a predicate: the log as its subject, the head's link as its digest. */
export function auditStatementOf(predicate: AuditPredicate): AuditStatement {
  return {
    _type: STATEMENT_TYPE,
    subject: [
      { name: `engram.log/${predicate.log.id}`, digest: { sha256: predicate.log.head.hash } },
    ],
    predicateType: AUDIT_PREDICATE_TYPE,
    predicate,
  };
}

/** The payload: the statement's canonical JSON (the chain's one canonical form), as UTF-8. */
export const statementBytes = (s: AuditStatement): Buffer => Buffer.from(chainCanonical(s), "utf8");

// Reading the log. Every read is of the chain's own tables, after the chain
// verifies, so what is read is what the chain vouches for.

/**
 * The chain head at `size` entries, from the chain's rows; undefined when
 * the chain is shorter. Shared with the erasure receipt (card E9.14).
 */
export function headAt(db: Db, size: number, start: number): ChainHead | undefined {
  if (!Number.isSafeInteger(size) || size < 1) return undefined;
  const row = db.prepare("SELECT hash FROM chain WHERE pos = ?").get(size - 1);
  if (!row) return undefined;
  const last = db
    .prepare("SELECT max(seq) AS s FROM chain WHERE kind = 'event' AND pos < ?")
    .get(size)?.s;
  return {
    size,
    hash: String(row.hash),
    seq: last === null || last === undefined ? start - 1 : Number(last),
  };
}

function checkpointRow(row: Record<string, unknown> | undefined): AuditCheckpoint | null {
  if (!row) return null;
  return {
    n: Number(row.n),
    size: Number(row.size),
    root: String(row.root),
    head: String(row.head),
    at: String(row.at),
    signed: row.signature !== null && row.signature !== undefined,
    key: row.key === null || row.key === undefined ? null : String(row.key),
  };
}

const CHECKPOINT_COLUMNS = "n, size, root, head, at, key, signature";

/**
 * A stored event as a statement checks it: opened. An event with nothing
 * sealed is the stored one itself (openEvent), so it is not written out and
 * parsed again (card GV59d4); an opened one still is, so what is checked is
 * always what JSON holds. One that does not open is checked as stored.
 */
function openedBody(db: Db, stored: MemoryEvent): unknown {
  try {
    const opened = openEvent(db, stored);
    return opened === stored ? stored : JSON.parse(JSON.stringify(opened));
  } catch {
    return stored;
  }
}

/** The events a statement counts, taken in seq order; `events` refuses when one is not an event this plane writes. */
class CountedEvents {
  readonly #db: Db;
  readonly #keep: (e: MemoryEvent) => MemoryEvent;
  readonly #events: MemoryEvent[] = [];
  readonly #bad: number[] = [];

  constructor(db: Db, keep: (e: MemoryEvent) => MemoryEvent = (e) => e) {
    this.#db = db;
    this.#keep = keep;
  }

  take(seq: number, stored: MemoryEvent): void {
    const event = checkedEvent(seq, openedBody(this.#db, stored));
    if (event !== undefined) this.#events.push(this.#keep(event));
    else this.#bad.push(seq);
  }

  /** The rows `sql` reads, each parsed and taken. */
  read(sql: string, ...params: number[]): this {
    return this.rows(this.#db.prepare(sql).all(...params));
  }

  /** Each of `rows` parsed and taken; a body that is no JSON is no event. */
  rows(rows: readonly Row[]): this {
    for (const r of rows) {
      let stored: MemoryEvent;
      try {
        stored = JSON.parse(String(r.body)) as MemoryEvent;
      } catch {
        this.#bad.push(Number(r.seq));
        continue;
      }
      this.take(Number(r.seq), stored);
    }
    return this;
  }

  /** The events taken, after those of `before` when it is given. */
  events(before?: CountedEvents): MemoryEvent[] {
    const bad = before === undefined ? this.#bad : [...before.#bad, ...this.#bad];
    if (bad.length > 0)
      throw new Error(
        `audit: ${bad.length} event rows to the head are not events this plane writes (first seq ${bad[0]})`,
      );
    return before === undefined ? this.#events : [...before.#events, ...this.#events];
  }
}

/** The events of the log up to `seq`, as a statement counts them. */
function eventsTo(db: Db, seq: number): CountedEvents {
  // Each row opened as every reader of the log sees it (crypto/sealed.ts):
  // under erasure.mode shred a person scope's content is stored sealed, which
  // the event schema refuses as stored (card GV31's kit found the statement
  // refused on every shredding log). A row that does not parse stays as
  // stored, and is counted bad below. The opened bodies live in memory for
  // the counts alone (decision, operation, rule): nothing is written back,
  // no content enters the statement, and a scope whose key an offboarding
  // shredded opens to REDACTED, never to its words.
  return new CountedEvents(db).read(
    "SELECT seq, body FROM events WHERE seq <= ? ORDER BY seq",
    seq,
  );
}

export interface AuditExportOptions {
  from: string;
  to: string;
  /** The issuing time, injected (the CLI's clock). */
  at: string;
  policy: Policy;
  viewer?: Actor;
  declared?: readonly Actor[];
  /** Checks the stored checkpoints' signatures, under `pin`. */
  verify?: SignatureCheck;
  pin?: string;
  /**
   * The verification already taken in steps under the same `verify` and `pin`
   * (card GV59d4, AuditSteps): finished here, in the statement's own
   * transaction. For an answer that is shown and not signed.
   */
  steps?: AuditSteps;
}

/** Events one page of a stepped count reads. */
const COUNT_PAGE = 500;

/**
 * What a viewer's counts take of an event, for a count taken in steps, which
 * keeps the events from one request to the next: no word of an item (of its
 * content the facet alone, which a withhold may name), and of a read neither its
 * reason nor what it returned.
 */
function countable(e: MemoryEvent): MemoryEvent {
  const { item_ids: _ids, ...rest } = e;
  const kept = e.op === "read" ? { ...rest, reason: "" } : rest;
  if (!e.item) return kept;
  const facet = facetOfContent(e.item.content);
  const content = facet === undefined ? "" : { facet };
  return { ...kept, item: { ...e.item, content } as MemoryItem };
}

/** How far a statement taken in steps is: the chain's entries verified, and then the events counted. */
export interface AuditStepped extends VerifyProgress {
  counted: number;
  done: boolean;
}

/**
 * A statement for a viewer taken in steps, so a surface answers while it runs:
 * its verification (log/verify.ts SteppedVerify), then the reading of the
 * events its counts are of, so the last step, which judges both in one
 * transaction, has only what was appended since to read.
 */
export class AuditSteps {
  readonly #db: Db;
  readonly #verify: SteppedVerify;
  #verified: VerifyProgress | undefined;
  #counted: CountedEvents | undefined;
  /** The last event read for the counts, how many were, and the log's last when that began. */
  #last = -1;
  #read = 0;
  #from = -1;

  constructor(db: Db, options: Pick<AuditExportOptions, "verify" | "pin">) {
    this.#db = db;
    this.#verify = new SteppedVerify(db, chainOptions(options));
  }

  /** Reads at least one page, of the chain and then of the events, then more until `enough`. */
  step(enough: () => boolean): AuditStepped {
    if (this.#verified === undefined) {
      const { done, ...at } = this.#verify.step(enough);
      if (!done) return { ...at, counted: 0, done: false };
      this.#verified = at;
      this.#from = Number(
        this.#db.prepare("SELECT coalesce(max(seq), -1) AS seq FROM events").get()?.seq,
      );
      if (enough()) return { ...at, counted: 0, done: false };
    }
    let more = this.#page();
    while (more && !enough()) more = this.#page();
    return { ...this.#verified, counted: this.#read, done: !more };
  }

  /** Reads the next page of events; whether it was a full one. */
  #page(): boolean {
    this.#counted ??= new CountedEvents(this.#db, countable);
    const rows = this.#db
      .prepare(`SELECT seq, body FROM events WHERE seq > ? ORDER BY seq LIMIT ${COUNT_PAGE}`)
      .all(this.#last);
    this.#counted.rows(rows);
    this.#read += rows.length;
    this.#last = Number(rows.at(-1)?.seq ?? this.#last);
    return rows.length === COUNT_PAGE;
  }

  /** The chain's report, or null when only a whole verification can say; in the caller's transaction. */
  finish(): ChainReport | null {
    return this.#verify.finish();
  }

  /**
   * The events of the log as the caller's transaction reads it, or null when
   * they must be read again: an erasure since the reading began rewrote events
   * that may have been read before it.
   */
  events(): MemoryEvent[] | null {
    while (this.#page());
    const events = (this.#counted as CountedEvents).events();
    return events.some((e) => e.seq > this.#from && erases(e)) ? null : events;
  }
}

const chainOptions = (o: Pick<AuditExportOptions, "verify" | "pin">): VerifyOptions => ({
  ...(o.verify === undefined ? {} : { verify: o.verify }),
  ...(o.pin === undefined ? {} : { pin: o.pin }),
});

/**
 * No statement is issued: the log's chain does not verify. It carries the
 * first break, so a surface that tells its caller of one verifies the log
 * once, here, and not again before it (card GV59d4).
 */
export class AuditChainError extends Error {
  override readonly name = "AuditChainError";
  readonly check: string | undefined;
  readonly detail: string | undefined;
  constructor(check: string | undefined, detail: string | undefined) {
    super(`audit export: the log does not verify (${check}: ${detail}); no report is written`);
    this.check = check;
    this.detail = detail;
  }
}

/**
 * The statement of the window of `db` at its current head. Refuses (throws
 * AuditChainError) unless the chain verifies under `options.verify` and
 * `options.pin` first: a report is never issued over a log that fails.
 */
export function auditStatement(db: Db, options: AuditExportOptions): AuditStatement {
  // One transaction: the chain check, the head, the checkpoint and the events
  // are read as one state, so no entry a writer appends between them is
  // signed unverified (review of E9.15, finding 5).
  return db.transaction(() => exportedStatement(db, options));
}

function exportedStatement(db: Db, options: AuditExportOptions): AuditStatement {
  // The events are counted from the walk that verifies them (card GV59d4), so
  // their bodies are read and parsed once; those of a chain verified in steps
  // were read in steps after it, for a viewer's counts alone (AuditSteps).
  const counted = new CountedEvents(db);
  const stepped = options.steps?.finish() ?? null;
  const chain =
    stepped ??
    verifyWalker(db, chainOptions(options), { visit: (e) => counted.take(e.seq, e.body) }).report;
  const genesis = readGenesis(db);
  const head = readHead(db);
  if (chain.first_break !== null || !genesis || !head)
    throw new AuditChainError(chain.first_break?.check, chain.first_break?.detail);
  const checkpoint = checkpointRow(
    db.prepare(`SELECT ${CHECKPOINT_COLUMNS} FROM chain_checkpoints ORDER BY n DESC LIMIT 1`).get(),
  );
  return auditStatementOf(
    auditPredicate({
      events:
        stepped === null
          ? counted.events(eventsTo(db, genesis.start - 1))
          : ((options.viewer === undefined ? null : options.steps?.events()) ??
            eventsTo(db, head.seq).events()),
      start: genesis.start,
      log: genesis.log,
      head,
      checkpoint,
      policy: options.policy,
      from: options.from,
      to: options.to,
      at: options.at,
      ...(options.viewer === undefined ? {} : { viewer: options.viewer }),
      ...(options.declared === undefined ? {} : { declared: options.declared }),
    }),
  );
}

/** The statement signed into a DSSE envelope by the operator's injected signer. */
export function signAuditStatement(statement: AuditStatement, signer: CheckpointSigner): Envelope {
  return signEnvelope(IN_TOTO_PAYLOAD_TYPE, statementBytes(statement), signer);
}

// Verifying a report against the log.

export interface AuditCheck {
  name: string;
  ok: boolean;
  detail?: string;
}

export interface AuditVerification {
  /** OK: every check holds under the pinned key; FAILED: one failed; UNSIGNED: no key pinned or no check given. */
  verdict: Verdict;
  checks: AuditCheck[];
  /** The statement the envelope carries, once it parses; null before. */
  statement: AuditStatement | null;
  notes: string[];
}

export interface AuditVerifyOptions {
  policy: Policy;
  /** Checkpoints the operator kept outside the log (log checkpoint --out): the log must extend each. */
  held?: Checkpoint[];
  viewer?: Actor;
  declared?: readonly Actor[];
  verify?: SignatureCheck;
  /** The operator's public key (base64 SPKI), pinned. */
  pin?: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** The statement in `bytes`, or why it is not one this plane issues. */
function parseStatement(bytes: Buffer): AuditStatement | string {
  let value: unknown;
  try {
    value = JSON.parse(bytes.toString("utf8"));
  } catch {
    return "the payload is not JSON";
  }
  if (!isRecord(value) || value._type !== STATEMENT_TYPE)
    return `the payload is not an in-toto Statement (${STATEMENT_TYPE})`;
  if (value.predicateType !== AUDIT_PREDICATE_TYPE)
    return `the statement's predicateType is not ${AUDIT_PREDICATE_TYPE}`;
  const p = value.predicate;
  if (
    !isRecord(p) ||
    p.format !== AUDIT_FORMAT ||
    !isRecord(p.log) ||
    !isRecord(p.log.head) ||
    !isRecord(p.window) ||
    typeof p.issued_at !== "string" ||
    typeof p.window.from !== "string" ||
    typeof p.window.to !== "string" ||
    typeof p.log.id !== "string"
  )
    return `the predicate is not an ${AUDIT_FORMAT}`;
  let canonical: string;
  try {
    canonical = chainCanonical(value);
  } catch {
    return "the payload has no canonical form";
  }
  if (canonical !== bytes.toString("utf8"))
    return "the payload is not in the canonical form the plane issues";
  return value as unknown as AuditStatement;
}

/**
 * Whether a facet withhold in force at the head (rebuilt from `history`) is
 * of a person an offboarding after the head erased (card GV31's seventh fix
 * pass): it matched items by their content (policy/withhold.ts covers),
 * which the erasure redacted in every earlier copy, so a viewer's recount can
 * no longer tell which items it held. An item withhold or a pause matches by
 * id, scope and owner, which a redaction keeps, so it recounts as signed.
 */
function facetsErased(db: Db, history: readonly MemoryEvent[], headSeq: number): boolean {
  const persons = new Set(
    withholdRowsAt(history)
      .filter((r) => r.target === "facet")
      .map((r) => r.person),
  );
  if (persons.size === 0) return false;
  return db
    .prepare("SELECT body FROM events WHERE seq > ? ORDER BY seq")
    .all(headSeq)
    .some((row) => {
      const e = parseEvent(db, row.body);
      return (
        e.op === "retire" &&
        e.decision === "allow" &&
        e.policy_id === OFFBOARD_REPORT_ID &&
        e.scope_from !== null &&
        persons.has(e.scope_from)
      );
    });
}

/** The top-level predicate fields where two statements differ, sorted. */
function differences(a: AuditStatement, b: AuditStatement): string[] {
  const out: string[] = [];
  if (chainCanonical(a.subject) !== chainCanonical(b.subject)) out.push("subject");
  const pa = a.predicate as unknown as Record<string, unknown>;
  const pb = b.predicate as unknown as Record<string, unknown>;
  for (const k of [...new Set([...Object.keys(pa), ...Object.keys(pb)])].sort())
    if (chainCanonical(pa[k] ?? null) !== chainCanonical(pb[k] ?? null)) out.push(k);
  return out;
}

/**
 * The counting rule a report's statement names, read before it is verified
 * (card GV50, item 9): `engram audit verify` asks for the operator key up
 * front only when a recount could need it, a viewer's report counted by rule
 * 3 or later opening the facet commitments an offboarding chained. 1 for a
 * statement that names none; undefined for anything that is not a statement
 * this plane issues (verification then fails on it as before).
 */
export function statedCounting(envelope: unknown): number | undefined {
  const e = parseEnvelope(envelope);
  if (typeof e === "string" || e.payloadType !== IN_TOTO_PAYLOAD_TYPE) return undefined;
  const s = parseStatement(payloadBytes(e));
  if (typeof s === "string") return undefined;
  return s.predicate.counting === undefined ? 1 : s.predicate.counting;
}

/**
 * Checks a report against the log, in order, stopping at the first failure:
 * envelope (a DSSE envelope of an in-toto Statement), signature (over PAE,
 * under the pinned key), statement (an audit report in the plane's canonical
 * form), chain (the log verifies under the pinned key, and is the report's
 * log), head (the report's head is in the chain: an edited, cut or rewritten
 * log fails here or at chain), checkpoint (the checkpoint it names is the one
 * stored), counts (the statement recomputed from the log at that head, the
 * policy and the viewer given, is the one signed). The log may have grown
 * since: only the events to the report's head are read.
 */
export function verifyAuditReport(
  db: Db,
  envelope: unknown,
  options: AuditVerifyOptions,
): AuditVerification {
  const checks: AuditCheck[] = [];
  const notes: string[] = [];
  const out: AuditVerification = { verdict: "FAILED", checks, statement: null, notes };
  const fail = (name: string, detail: string) => {
    checks.push({ name, ok: false, detail });
    return out;
  };
  const pass = (name: string) => checks.push({ name, ok: true });

  const e = parseEnvelope(envelope);
  if (typeof e === "string") return fail("envelope", e);
  if (e.payloadType !== IN_TOTO_PAYLOAD_TYPE)
    return fail("envelope", `the payloadType is ${e.payloadType}, not ${IN_TOTO_PAYLOAD_TYPE}`);
  pass("envelope");

  const pinned = options.pin !== undefined && options.verify !== undefined;
  if (pinned) {
    if (!envelopeSignedBy(e, options.pin as string, options.verify as SignatureCheck))
      return fail(
        "signature",
        "no signature of the envelope verifies under the pinned key: the statement was changed, or signed by another key",
      );
    pass("signature");
  } else
    notes.push(
      "no public key is pinned (--key) or no signature check given, so the signature is not checked and the verdict is UNSIGNED",
    );

  const s = parseStatement(payloadBytes(e));
  if (typeof s === "string") return fail("statement", s);
  out.statement = s;
  pass("statement");
  const p = s.predicate;
  // The counting rule the report names (card GV31's seventh fix pass): none
  // is version 1, every viewer's report signed before the field was.
  const counting = p.counting === undefined ? 1 : p.counting;
  if (counting !== 1 && counting !== 2 && counting !== 3 && counting !== 4)
    return fail(
      "statement",
      `the statement names counting rule ${String(p.counting)}, which this plane does not know (it counts by 1 to ${AUDIT_COUNTING})`,
    );

  // The events the report counts are taken from the walk that verifies them
  // (card GV59d6, as the export's are), to the seq the report states, which is
  // checked against the chain below before they are used.
  const counted = new CountedEvents(db);
  const last = p.log.head.seq;
  const { report: chain } = verifyChainWalk(
    db,
    { ...chainOptions(options), ...(options.held === undefined ? {} : { held: options.held }) },
    {
      visit: (v) => {
        if (v.seq <= last) counted.take(v.seq, v.body);
      },
    },
  );
  const genesis = readGenesis(db);
  if (chain.first_break !== null || !genesis)
    return fail(
      "chain",
      `the log does not verify: ${chain.first_break?.check}: ${chain.first_break?.detail}`,
    );
  if (genesis.log !== p.log.id)
    return fail("chain", `the report is of log ${p.log.id}, not this log (${genesis.log})`);
  pass("chain");

  const stated = p.log.head;
  const head = headAt(db, Number(stated.size), genesis.start);
  if (!head)
    return fail(
      "head",
      `the report's head at ${String(stated.size)} entries is beyond the chain: its tail was cut`,
    );
  if (head.hash !== stated.hash || head.seq !== stated.seq)
    return fail(
      "head",
      `the chain at ${head.size} entries is not the report's head: the log was rewritten`,
    );
  pass("head");

  const c = p.log.checkpoint;
  let checkpoint: AuditCheckpoint | null = null;
  if (c !== null) {
    checkpoint = checkpointRow(
      db.prepare(`SELECT ${CHECKPOINT_COLUMNS} FROM chain_checkpoints WHERE n = ?`).get(c.n),
    );
    if (checkpoint === null || chainCanonical(checkpoint) !== chainCanonical(c))
      return fail(
        "checkpoint",
        `checkpoint ${String(c.n)} as the report names it is not the one the log stores`,
      );
  }
  pass("checkpoint");

  let recomputed: AuditStatement;
  let history: MemoryEvent[] = [];
  // Rule 3's recount of an item an offboarding after the head redacted reads
  // the facet commitments that offboarding chained (log/facet-commit.ts).
  const facets: FacetRecount | undefined =
    options.viewer !== undefined && counting >= 3
      ? {
          ...readFacetCommitments(db, head.seq, (body) => parseEvent(db, body)),
          judged: new Set(),
          unknown: new Set(),
        }
      : undefined;
  try {
    // Before the chain began, no entry holds an event: those are read by themselves.
    history = counted.events(eventsTo(db, Math.min(genesis.start - 1, head.seq)));
    recomputed = auditStatementOf(
      auditPredicate({
        events: history,
        start: genesis.start,
        log: genesis.log,
        head,
        checkpoint,
        policy: options.policy,
        from: p.window.from,
        to: p.window.to,
        at: p.issued_at,
        ...(options.viewer === undefined ? {} : { viewer: options.viewer, counting }),
        ...(facets === undefined ? {} : { facets }),
        ...(options.declared === undefined ? {} : { declared: options.declared }),
      }),
    );
  } catch (err) {
    return fail("counts", (err as Error).message);
  }
  const unrecountable =
    "a facet withhold of a person offboarded after the report's head held items by their content, which the erasure took, so which of them it held cannot be recounted";
  // Rule 3: an item the recount asked about that no commitment could judge
  // (none recorded: a log with no digest key at the offboarding; or its key
  // does not open here) leaves the counts unchecked, never OK, whether or
  // not they happened to agree (the review of card GV49's fix pass).
  if (facets !== undefined && facets.unknown.size > 0)
    return fail(
      "counts",
      `${unrecountable} for ${facets.unknown.size} item${facets.unknown.size === 1 ? "" : "s"}: no facet commitment of ${facets.unknown.size === 1 ? "it" : "them"} opens here (the offboarding's log kept no digest key, or this handle cannot open it: name the operator key file with ENGRAM_OPERATOR_KEY); this report cannot be checked against the log as it now stands`,
    );
  const differ = differences(recomputed, s);
  if (differ.length > 0)
    return fail(
      "counts",
      `the statement recomputed from the log differs in ${differ.join(", ")}: ${
        options.viewer !== undefined && counting === 2 && facetsErased(db, history, head.seq)
          ? `${unrecountable}; this report cannot be checked against the log as it now stands`
          : "the log was edited, or another policy or viewer is given"
      }`,
    );
  pass("counts");
  if (facets !== undefined && facets.judged.size > 0)
    notes.push(
      `${facets.judged.size} item${facets.judged.size === 1 ? "" : "s"} an offboarding after the report's head erased ${facets.judged.size === 1 ? "was" : "were"} judged by the facet commitment${facets.judged.size === 1 ? "" : "s"} that offboarding chained in the log under its digest key, the facet ${facets.judged.size === 1 ? "it" : "they"} held being erased`,
    );

  out.verdict = pinned ? "OK" : "UNSIGNED";
  if (!p.log.head_signed)
    notes.push(
      "no signed checkpoint was at the report's head when it was issued; the chain verified here vouches for it",
    );
  return out;
}
