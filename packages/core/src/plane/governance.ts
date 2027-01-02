// Card GV32b (ADR 0073, decisions 13 and 17; the plan's section 9): the
// governors governed. Who governs a log is its policy file and the key,
// subjects and group files that say who each actor is; card GV32 gave the
// log the place to record them (MemoryEvent.policy_sha256 and migration 19's
// side table `governance_heads`). This file records them.
//
// The policy. When the opener opens a log under a policy whose sha256 (the
// canonical JSON hashed, as receipts and audit reports write it,
// audit/ropa.ts policySha256) differs from the policy head, it appends one
// `gate` event under `engram/policy/change` naming the old and new sha256,
// the policy's id and version and the actor who started the process, and
// replaces the head, in one transaction (recordPolicyNow).
//
// The memberships. When the server rereads a key file, a subjects file or a
// group map, every actor whose configured credentials (each one's level,
// memberships and source) differ from its membership head gets one `gate`
// event under `engram/membership/change` naming the actor, the scopes added
// and removed and any change of level or source, and its head is replaced,
// in one transaction (recordMembershipsNow). An actor no file names any more
// is recorded with everything removed, and its head kept empty, so its
// return is recorded too.
//
// The baseline. A log with no policy head (one never opened under the
// option) takes the policy it is opened under as its baseline: the head is
// written with seq -1 and no event, since nothing changed; every event after
// it names that policy's sha256, and the first change names it as the old
// one. Likewise the first reread of a log with no membership head at all
// writes every configured actor's head as the baseline, or, when the files
// configure no one, one head of no actor (NO_ACTOR), so the baseline is taken
// once. After that an actor with no head is a new actor, recorded as added.
//
// Who is named. A governance event's actor is the actor that started the
// process (the opener's `--as`), else the stated process principal
// PROCESS_PRINCIPAL; never a key, a key's id, a file's path or a file's
// content (card GV32's Decision field). A membership event names the actor
// whose memberships changed in its reason and in its record.
//
// The record. Each reason is a sentence for a person, ending with the
// change as canonical JSON in a `[record ...]` clause, which policyHistory
// reads back (parseGovernanceRecord): the structure of a change is never
// read out of free words.
//
// Who is shown it. Every governance event names no scope. A membership change
// is shown by the timeline to the actor whose memberships changed and never
// to its recorder as such, who only started the process (visible.ts
// eventVisibleTo, which the scope diff and a viewer's audit statement count
// by too, and which a subject access report's count follows: portable.ts);
// a policy change to its recorder, whose act it was. policyHistory
// shows an auditor (a member of the audit scope the opener names) every
// policy and membership change, and anyone else its own membership changes.
//
// What else a change moves. A gate event moves card GV4's reach epoch
// (events.ts REACH_CHANGING), so a membership change drops every principal
// snapshot taken before it. Card GV10's text index needs no rebuild on a
// policy change: an item's partition holds its scope, class and stated
// labels only, never a policy input (text-index.ts partitionOf), and the
// policy change event says so. Card GV18's rollup moves read events only,
// whose stubs keep every field but the reason, `policy_sha256` included.
import { createHash } from "node:crypto";
import { policySha256 } from "../audit/ropa.ts";
import { parseEvent } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import { appendEvent } from "../events.ts";
import { canonicalJson } from "../model.ts";
import { outsideReasonContext } from "../reason-context.ts";
import type { Policy, Provenance, ScopeLevel } from "../schema.ts";
import { type MemoryEvent, POLICY_HASH_VERSION } from "../schema.ts";
import { inWriteQueue } from "./queue.ts";
import { GOVERNANCE_LANE, ofLane, oneView, timelineGap } from "./timeline-table.ts";

/** The rule a recorded policy change is appended under. */
export const POLICY_CHANGE_ID = "engram/policy/change";
/** The rule a recorded membership change is appended under. */
export const MEMBERSHIP_CHANGE_ID = "engram/membership/change";
/**
 * The principal a governance event names when the process was started with
 * no named actor (no `--as`): the process itself, stated, never a key or a
 * file.
 */
export const PROCESS_PRINCIPAL = "process:engram";
/**
 * The scope whose members are shown every policy and membership change
 * (policyHistory) unless the opener names another (`--audit-scope`): a role
 * an operator grants by membership in the key or subjects file.
 */
export const DEFAULT_AUDIT_SCOPE = "role:audit";
/** The policy head's subject: a log has one policy. */
const POLICY_SUBJECT = "policy";
/** The seq a baseline head records: no event recorded it. */
const BASELINE_SEQ = -1;
/** The subject of the head a baseline of no one writes: no actor's id is empty. */
const NO_ACTOR = "";

/** One credential's grant of an actor, as a key file or a subjects file states it. */
export interface CredentialGrant {
  level: ScopeLevel;
  memberships: readonly string[];
  source: Provenance["kind"];
}

/** Each configured actor's credential grants, by actor id. */
export type ConfiguredMemberships = ReadonlyMap<string, readonly CredentialGrant[]>;

/** A recorded policy change, as its record clause holds it. */
export interface PolicyChangeRecord {
  kind: "policy";
  from: string;
  to: string;
  policy_id: string;
  policy_version: number;
}

/** A recorded membership change, as its record clause holds it. */
export interface MembershipChangeRecord {
  kind: "membership";
  /** The actor whose memberships changed. */
  subject: string;
  added: string[];
  removed: string[];
  levels: { from: string[]; to: string[] };
  sources: { from: string[]; to: string[] };
  /** Which files the reread read (`key file`, `subjects file`, `group map`): labels, never paths. */
  files: string[];
}

export type GovernanceRecord = PolicyChangeRecord | MembershipChangeRecord;

/** What recordPolicyNow did: the event it appended, or none, and whether it took the baseline. */
export interface PolicyRecorded {
  event: MemoryEvent | null;
  baseline: boolean;
  sha256: string;
}

/** What recordMembershipsNow did: one event per changed actor, and whether it took the baseline. */
export interface MembershipsRecorded {
  events: MemoryEvent[];
  baseline: boolean;
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const sortedUnique = (xs: Iterable<string>) => [...new Set(xs)].sort();

/** The canonical state of an actor's grants: each grant's memberships sorted, the grants deduplicated and sorted. */
export function canonicalGrants(grants: readonly CredentialGrant[]): CredentialGrant[] {
  const byText = new Map<string, CredentialGrant>();
  for (const g of grants) {
    const one = { level: g.level, memberships: sortedUnique(g.memberships), source: g.source };
    byText.set(canonicalJson(one), one);
  }
  return [...byText.keys()].sort().map((k) => byText.get(k) as CredentialGrant);
}

/** The record clause a governance reason ends with. */
const RECORD_OPEN = " [record ";

/**
 * The reason: the sentence, with any `[record` an actor id or a policy id
 * brought into it written `(record`, so the first record clause is the
 * reason's own, then the record as canonical JSON to the reason's end.
 */
function withRecord(sentence: string, record: GovernanceRecord): string {
  return `${sentence.replaceAll("[record", "(record")}${RECORD_OPEN}${canonicalJson(record)}]`;
}

/**
 * The record a governance event's reason carries (see the header), or null
 * when the reason holds none (any other event, or a reason edited out of
 * shape): the text from the first record clause to the reason's closing
 * bracket, which must parse whole.
 */
export function parseGovernanceRecord(reason: string): GovernanceRecord | null {
  const at = reason.indexOf(RECORD_OPEN);
  if (at < 0 || !reason.endsWith("]")) return null;
  try {
    const value = JSON.parse(reason.slice(at + RECORD_OPEN.length, -1)) as GovernanceRecord;
    return value?.kind === "policy" || value?.kind === "membership" ? value : null;
  } catch {
    return null;
  }
}

/**
 * Whose a recorded membership change is: the actor whose memberships changed,
 * or null when its record does not read back; undefined for any other event.
 * Every rule that shows or counts an actor its own events asks this first,
 * since the event's `actor` is only whoever started the process that found
 * the change (visible.ts eventVisibleTo, portable.ts subjectAccessReport).
 */
export function membershipSubject(
  event: Pick<MemoryEvent, "op" | "policy_id" | "reason">,
): string | null | undefined {
  if (event.op !== "gate" || event.policy_id !== MEMBERSHIP_CHANGE_ID) return undefined;
  const record = parseGovernanceRecord(event.reason);
  return record?.kind === "membership" ? record.subject : null;
}

/** The head of `kind` and `subject`: one seek on governance_heads' primary key. */
function headOf(
  db: Db,
  kind: "policy" | "membership",
  subject: string,
): { digest: string; state: string; seq: number } | undefined {
  const row = db
    .prepare("SELECT digest, state, seq FROM governance_heads WHERE kind = ? AND subject = ?")
    .get(kind, subject);
  return row === undefined
    ? undefined
    : { digest: String(row.digest), state: String(row.state), seq: Number(row.seq) };
}

function writeHead(
  db: Db,
  kind: "policy" | "membership",
  subject: string,
  digest: string,
  state: string,
  seq: number,
): void {
  db.prepare(
    `INSERT INTO governance_heads (kind, subject, digest, state, seq) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (kind, subject) DO UPDATE SET digest = excluded.digest, state = excluded.state, seq = excluded.seq`,
  ).run(kind, subject, digest, state, seq);
}

/** A governance event's common fields: a gate act of the process's starting actor, naming no item or scope. */
const governanceEvent = (recorder: string, at: string, sha: string) => ({
  ts: at,
  op: "gate" as const,
  item_id: null,
  actor: recorder,
  scope_from: null,
  scope_to: null,
  decision: "allow" as const,
  policy_sha256: sha,
  schema_version: POLICY_HASH_VERSION as typeof POLICY_HASH_VERSION,
});

/** What recordPolicyNow is given. */
export interface PolicyRecording {
  policy: Policy;
  /** The actor who started the process (the opener's `--as`), else PROCESS_PRINCIPAL. */
  recorder: string;
  at: string;
  newId: () => string;
}

/**
 * Records the policy `policy` the log is opened under (see the header): the
 * head read by key and, when it differs, one event and the head's
 * replacement, in one transaction. Synchronous, for the opener, which runs
 * it on a handle it has just opened, before any call is queued on it;
 * recordPolicy runs it in the write queue.
 */
export function recordPolicyNow(db: Db, r: PolicyRecording): PolicyRecorded {
  const sha = policySha256(r.policy);
  const state = canonicalJson({ id: r.policy.id, version: r.policy.version });
  return outsideReasonContext(() =>
    db.transaction(() => {
      const head = headOf(db, "policy", POLICY_SUBJECT);
      if (head === undefined) {
        writeHead(db, "policy", POLICY_SUBJECT, sha, state, BASELINE_SEQ);
        return { event: null, baseline: true, sha256: sha };
      }
      if (head.digest === sha) return { event: null, baseline: false, sha256: sha };
      const record: PolicyChangeRecord = {
        kind: "policy",
        from: head.digest,
        to: sha,
        policy_id: r.policy.id,
        policy_version: r.policy.version,
      };
      const event = appendEvent(db, {
        ...governanceEvent(r.recorder, r.at, sha),
        id: r.newId(),
        reason: withRecord(
          `the log was opened under policy ${r.policy.id} v${r.policy.version} (sha256 ${sha}), not the policy it last recorded (sha256 ${head.digest}); recorded by ${r.recorder}, who started the process; the text index stands, since no partition holds a policy input (card GV10)`,
          record,
        ),
        policy_id: POLICY_CHANGE_ID,
      });
      writeHead(db, "policy", POLICY_SUBJECT, sha, state, event.seq);
      return { event, baseline: false, sha256: sha };
    }),
  );
}

/** recordPolicyNow in the write queue of `db`. */
export function recordPolicy(db: Db, r: PolicyRecording): Promise<PolicyRecorded> {
  return inWriteQueue(db, () => recordPolicyNow(db, r));
}

/** What recordMembershipsNow is given. */
export interface MembershipRecording {
  /** Every actor the files configure, with its credentials' grants. */
  configured: ConfiguredMemberships;
  /** The actor who started the process, else PROCESS_PRINCIPAL. */
  recorder: string;
  /** The sha256 of the policy in force, which every governance event names. */
  policy: Policy;
  /** Labels of the files read (`key file`, `subjects file`, `group map`). */
  files: readonly string[];
  at: string;
  newId: () => string;
}

const words = (xs: readonly string[]) => (xs.length === 0 ? "nothing" : xs.join(", "));
const union = (grants: readonly CredentialGrant[], f: (g: CredentialGrant) => readonly string[]) =>
  sortedUnique(grants.flatMap((g) => [...f(g)]));

/**
 * Records each configured actor's memberships against its head (see the
 * header), in one transaction: one event per actor whose grants changed,
 * with its head replaced; on a log with no membership head, the baseline.
 * Synchronous; recordMemberships runs it in the write queue.
 */
export function recordMembershipsNow(db: Db, r: MembershipRecording): MembershipsRecorded {
  const sha = policySha256(r.policy);
  const files = sortedUnique(r.files);
  return outsideReasonContext(() =>
    db.transaction(() => {
      // The membership heads: a range of the primary key (kind first).
      const heads = new Map(
        db
          .prepare("SELECT subject, digest, state FROM governance_heads WHERE kind = ?")
          .all("membership")
          .map((row) => [
            String(row.subject),
            {
              digest: String(row.digest),
              grants: JSON.parse(String(row.state)) as CredentialGrant[],
            },
          ]),
      );
      const now = new Map<string, CredentialGrant[]>();
      for (const [actor, grants] of r.configured) now.set(actor, canonicalGrants(grants));
      if (heads.size === 0) {
        for (const actor of now.size === 0 ? [NO_ACTOR] : [...now.keys()].sort()) {
          const state = canonicalJson(now.get(actor) ?? []);
          writeHead(db, "membership", actor, sha256(state), state, BASELINE_SEQ);
        }
        return { events: [], baseline: true };
      }
      const events: MemoryEvent[] = [];
      for (const actor of sortedUnique([...now.keys(), ...heads.keys()])) {
        const after = now.get(actor) ?? [];
        const state = canonicalJson(after);
        const digest = sha256(state);
        const held = heads.get(actor);
        if (held?.digest === digest) continue;
        // No head and nothing configured: nothing to record.
        if (held === undefined && after.length === 0) continue;
        const before = held?.grants ?? [];
        const was = union(before, (g) => g.memberships);
        const is = union(after, (g) => g.memberships);
        const record: MembershipChangeRecord = {
          kind: "membership",
          subject: actor,
          added: is.filter((m) => !was.includes(m)),
          removed: was.filter((m) => !is.includes(m)),
          levels: { from: union(before, (g) => [g.level]), to: union(after, (g) => [g.level]) },
          sources: { from: union(before, (g) => [g.source]), to: union(after, (g) => [g.source]) },
          files,
        };
        const level =
          canonicalJson(record.levels.from) === canonicalJson(record.levels.to)
            ? ""
            : `; level ${words(record.levels.from)} to ${words(record.levels.to)}`;
        const source =
          canonicalJson(record.sources.from) === canonicalJson(record.sources.to)
            ? ""
            : `; source ${words(record.sources.from)} to ${words(record.sources.to)}`;
        const same =
          record.added.length === 0 && record.removed.length === 0 && level === "" && source === ""
            ? "; the same scopes, levels and sources, held under other credentials"
            : "";
        const event = appendEvent(db, {
          ...governanceEvent(r.recorder, r.at, sha),
          id: r.newId(),
          reason: withRecord(
            `the memberships configured for ${actor} changed at a reread of the ${words(files)}: added ${words(record.added)}; removed ${words(record.removed)}${level}${source}${same}; recorded by ${r.recorder}, who started the process`,
            record,
          ),
          policy_id: MEMBERSHIP_CHANGE_ID,
        });
        writeHead(db, "membership", actor, digest, state, event.seq);
        events.push(event);
      }
      return { events, baseline: false };
    }),
  );
}

/** recordMembershipsNow in the write queue of `db`. */
export function recordMemberships(db: Db, r: MembershipRecording): Promise<MembershipsRecorded> {
  return inWriteQueue(db, () => recordMembershipsNow(db, r));
}

/** One recorded change as policyHistory shows it. */
export interface GovernanceChange {
  seq: number;
  id: string;
  ts: string;
  /** Who started the process that recorded it. */
  recorded_by: string;
  /** The sha256 of the policy in force when it was recorded. */
  policy_sha256: string | null;
  change: GovernanceRecord;
}

/** What policyHistory answers. */
export interface PolicyHistory {
  /** Whether the viewer is an auditor (a member of `audit_scope`): shown every change. */
  auditor: boolean;
  audit_scope: string;
  /**
   * The policy head, to an auditor only: the policy the log last recorded a
   * governed workspace opening it under, its sha256 and the seq of the event
   * that recorded it (null for the baseline). Null to an auditor when no
   * governed workspace has recorded one. Never a claim about what a process
   * running now decides under.
   */
  policy: { sha256: string; seq: number | null } | null;
  changes: GovernanceChange[];
}

/** The viewer policyHistory answers: an id and its memberships. */
export interface HistoryViewer {
  id: string;
  memberships: readonly string[];
}

/** The two rules' bodies as stored, matched before a row is parsed. */
const RULE_MARKS = [POLICY_CHANGE_ID, MEMBERSHIP_CHANGE_ID].map((id) => `%"policy_id":"${id}"%`);

/**
 * The recorded policy and membership changes `viewer` may see (see the
 * header), oldest first: every one to an auditor, its own membership changes
 * to anyone else. Read by the timeline's lanes (card GV59d4) or, until those may
 * answer, from the gate events whose body names one of the two rules; appends
 * nothing.
 */
export function policyHistory(
  db: Db,
  viewer: HistoryViewer,
  options: { auditScope?: string } = {},
): PolicyHistory {
  const auditScope = options.auditScope ?? DEFAULT_AUDIT_SCOPE;
  const auditor = viewer.memberships.includes(auditScope);
  const lane = auditor ? GOVERNANCE_LANE : ofLane(viewer.id);
  const read = () =>
    timelineGap(db).ready && !lane.includes("\u0000")
      ? db
          .prepare(
            "SELECT e.body FROM timeline_lanes l JOIN events e ON e.seq = l.seq WHERE l.lane = ? ORDER BY l.seq",
          )
          .all(lane)
      : db
          .prepare(
            "SELECT body FROM events WHERE op = 'gate' AND (body LIKE ? OR body LIKE ?) ORDER BY seq",
          )
          .all(...RULE_MARKS);
  const rows = oneView(db, read);
  const changes: GovernanceChange[] = [];
  for (const row of rows) {
    const event = parseEvent(db, row.body);
    if (event.policy_id !== POLICY_CHANGE_ID && event.policy_id !== MEMBERSHIP_CHANGE_ID) continue;
    const change = parseGovernanceRecord(event.reason);
    if (change === null) continue;
    const shown = auditor || (change.kind === "membership" && change.subject === viewer.id);
    if (!shown) continue;
    changes.push({
      seq: event.seq,
      id: event.id,
      ts: event.ts,
      recorded_by: event.actor,
      policy_sha256: event.policy_sha256 ?? null,
      change,
    });
  }
  const head = auditor ? headOf(db, "policy", POLICY_SUBJECT) : undefined;
  return {
    auditor,
    audit_scope: auditScope,
    policy:
      head === undefined
        ? null
        : { sha256: head.digest, seq: head.seq === BASELINE_SEQ ? null : head.seq },
    changes,
  };
}
