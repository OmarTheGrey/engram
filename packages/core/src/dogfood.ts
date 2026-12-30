// The twin dogfood's violation report (card E9.5, docs/dogfood.md): a
// member's own event log, replayed on the member's own machine, judged by the
// invariants' oracle (./oracle.ts), never by the evaluator, and reduced to
// aggregate counts. Rule 12 of AGENTS.md: dogfood content never leaves the
// member's machine, so the report holds counts, fixed keys, rule ids from a
// fixed list, the shape of the declared actor and the policy's hash; never
// content, an item id, a principal or a scope. `details` names the
// violations for the member alone (printed to stderr by
// scripts/dogfood-report.ts with --detail, never sent).
//
// The Knowledge dogfood (card E9.17) asks for landings too (`landings`
// option; scripts/dogfood-report.ts sets it for every policy but the twin
// profile, whose report stays format 8 byte for byte): an allowed write,
// update or promotion the oracle's `landingProblem` refuses (a source or
// class the scope's write rule does not admit, or an item left active in a
// scope that requires review without a reviewer's promotion) is a third
// kind of violation, `landing`, and every violation is also counted by the
// rule it breaks (`violations.by_rule`, fixed keys). The format is then
// `engram-dogfood-report/9`.
//
// The formats: 4 added `watch.expiry_cap` (card E2.21) and 5 was 4 with
// landings (card E9.17); card TW3 added `watch.accept_then_grant` to both
// (formats 6 and 7); card TW61 added `violations.provenance` to both, and
// `provenance_floor` to `violations.by_rule`, so the twin report is
// format 8 and the one with landings format 9.
//
// A violation is either:
//
// - a read that returned an item the reader could not read at that time: the
//   item, as the allowed events before the read leave it in the oracle's own
//   replay, is missing, not active, not `readable` by the reader at the
//   read's time (invariant 1), or outside its validity window
//   (`withinValidity`, review finding E95-2 of PR #48) at the time the
//   reader named for it, else the read's time (card RV5: the read's ts is
//   the server's own clock, and a requested time moves the window only);
// - an allowed event that changed what an item's grants admit
//   (`grantsChanged`) in a way the oracle refuses (`grantChangeProblem`: who
//   widened them, and what was added; ADR 0021, D4 and ADR 0034), a live
//   grant added to a candidate in its owner's own person scope among them
//   (card TW3: the plane refuses it under every policy since that card);
// - an allowed write, update or promotion that recorded its item at a kind
//   more trusted than an earlier allowed version of the same id recorded the
//   same content at (the oracle's `contentKindProblem`, card TW61: a person
//   saving her agent's words again does not make them hers; the plane has
//   recorded the least trusted kind since that card). Counted under
//   `violations.provenance`, apart from the two kinds above, so callers that
//   count reads and grant changes only (card E9.15's audit report) are
//   unchanged.
//
// Accept, then grant (card TW3; card E9.9c's finding, the backlog row "The
// dogfood report and accept, then grant"): an allowed grant change that adds
// a grant live at its time to an item active only through its owner's own
// acceptance, which a content guard or the injection screen would hold as
// the change leaves it (the oracle's `acceptedHoldProblem`, judged on the
// item's own allowed events before the change), is counted under
// `watch.accept_then_grant`, not as a violation, and named in `details`. The
// hold is the judged policy's guards' and screen's, and the log does not
// record which policy the plane ran under (as for `watch.expiry_cap`); the
// plane has refused the sequence since card E9.9c, and invariant 2 holds it
// there. A change the oracle already counts as a violation is not watched.
//
// The grant cap (card E2.21): under a policy that turns grants.expiry_cap on,
// as the twin profile does since that card, an allowed write or grant change
// that added a grant the cap or the first-write rule refuses
// (`expiryCapProblem`: past 365 days after the event, expired, or of another
// class on a first write) is counted under `watch.expiry_cap`, not as a
// violation, and named in `details`. The log does not record which policy
// the plane ran under, so a grant a member wrote before the option was on,
// lawful then, reads so; the invariants (test/property/invariants.test.ts)
// are where the plane's own cap is held. A promotion's new version is not
// judged (ADR 0034, decision 6), nor a change the oracle already counts as a
// violation.
//
// Card E2.6's events (ADR 0007's amendment): the offboarding's begin mark,
// the conflict, erasing and not-handed-over denies, and adoption's deletions
// change no item, so the replay passes over them and counts them by rule
// (each a fixed id naming nothing). A withdrawal (`engram/adopt/withdrawn`)
// puts an item back as it stood before an adoption the withdrawal names: the
// replay takes it as it takes any allowed change, the oracle accepts it only
// when the named event is an adoption of that item and the item put back is
// that item as it stood just before it (`withdrawalProblem`, verification
// finding V-4 of PR #50), and it is never counted as a narrowing by someone
// other than the owner. A narrowing (`engram/adopt/narrowed`) may only remove
// grants (`narrowingProblem`); the plane's recovery makes it, so it is not
// counted under `watch.narrowed` either.
//
// Who read is known by id only: the log does not record an actor's level or
// memberships. The member declares the actor they ran as (the flags they
// gave `engram serve`, `engram mcp` and the CLI), and the report prints that
// actor's shape (`declared`) so a reader of the report can see whether it
// was the member's own scope alone (review finding E95-5); any other
// principal is judged as the CLI builds an actor from `--as` alone (its own
// scope, its level; `buildActor` in packages/cli/src/setup.ts).
import { createHash } from "node:crypto";
import type { Actor } from "./actor.ts";
import {
  acceptedHoldProblem,
  addedGrants,
  contentKindProblem,
  type Earlier,
  expiryCapProblem,
  grantChangeProblem,
  grantsChanged,
  grantsWiden,
  type LandingRule,
  landingProblem,
  NARROWED_RULE,
  narrowingProblem,
  pastTtl,
  priorVersion,
  readable,
  replayEvent,
  UNTRUSTED_KINDS,
  WITHDRAWN_RULE,
  withdrawalProblem,
  withinValidity,
} from "./oracle.ts";
import { isExportEvent } from "./plane/export.ts";
import { readValidAt } from "./plane/read-reason.ts";
import { SCOPE_LIST_PREFIX } from "./plane/scopes.ts";
import {
  type MemoryEvent,
  MemoryEvent as MemoryEventSchema,
  type MemoryItem,
  type Policy,
  Scope,
  ScopeLevel,
} from "./schema.ts";

/** The twin report's format: format 4 (card E2.21) plus `watch.accept_then_grant` (card TW3) and `violations.provenance` (card TW61). */
export const REPORT_FORMAT = "engram-dogfood-report/8";
/** The format with landings judged (card E9.17): format 8 plus `violations.landing` and `violations.by_rule`. */
export const LANDINGS_FORMAT = "engram-dogfood-report/9";

/** What the report judges beyond reads and grant changes. */
export interface DogfoodOptions {
  /**
   * Card E9.17: judge every allowed write, update and promotion by the
   * oracle's `landingProblem`, and count every violation by its rule. Off by
   * default, so every report without it is format 8.
   */
  landings?: boolean;
}

/** The keys of `violations.by_rule`: each violation by the rule it breaks. */
export const VIOLATION_RULES = [
  "grant_change",
  "landing_class",
  "landing_review",
  "landing_source",
  "provenance_floor",
  "read_missing",
  "read_not_active",
  "read_scope",
  "read_ttl",
  "read_validity",
] as const;
export type ViolationRule = (typeof VIOLATION_RULES)[number];

export interface DogfoodReport {
  report: typeof REPORT_FORMAT | typeof LANDINGS_FORMAT;
  /** sha256 of the policy the log was judged under, so members can check they ran the same one. */
  policy_sha256: string;
  /**
   * The shape of the actor the member declared, without names: its level,
   * how many memberships it has at each level, and whether it is exactly its
   * own scope (`--member person:<you>` alone, or none).
   */
  declared: {
    level: string;
    memberships_by_level: Record<string, number>;
    own_scope_only: boolean;
  };
  events: number;
  /** Distinct UTC days with an event, and the days from the first event's day to the last's. */
  days_with_events: number;
  span_days: number;
  /** Events by operation and decision. */
  by_op: Record<string, Record<string, number>>;
  reads: {
    events: number;
    items_returned: number;
    /** Items the oracle admits for the reader only through a grant. */
    items_via_grant: number;
    as_declared: number;
    as_others: number;
    /** Scope listings (Plane.listScopes, card E8.14): read events that return no item, counted apart. */
    scope_lists: number;
  };
  writes: { allowed: number; denied: number };
  /** Allowed events that changed what an item's grants admit, and the grants they added and removed. */
  grants: { changes: number; added: number; removed: number };
  /** Denied events by rule id; a rule id outside the fixed list is counted under `other`. */
  denials: Record<string, number>;
  asks: number;
  bypass_blocked: number;
  /**
   * `landing` and `by_rule` only with the `landings` option (card E9.17):
   * allowed landings the oracle refuses, and every violation by its rule.
   */
  violations: {
    read: number;
    grant_change: number;
    /**
     * Card TW61: allowed writes, updates and promotions that recorded an item
     * above the least trusted kind an earlier version of its id recorded the
     * same content at (the oracle's `contentKindProblem`).
     */
    provenance: number;
    total: number;
    landing?: number;
    by_rule?: Record<ViolationRule, number>;
  };
  /**
   * Not violations, counted for the lead: allowed events that raised an
   * item's provenance from an untrusted kind (model, compaction, external)
   * to a trusted one (a grant on such an item is a violation): since card
   * TW61 only a rewrite that changes the content does (the person's own
   * words over the agent's), since adoption no longer raises (card RV4) and
   * identical content keeps its kind (a raise of identical content is a
   * violation, `violations.provenance`); and grant changes that only narrowed what
   * the grants admit, made by someone other than the owner's grant change or
   * write (a promotion carrying a grant its new class switches off, review
   * finding E95-4). `expiry_cap` (card E2.21): allowed events that added a
   * grant the grant cap or the first-write rule refuses under the policy
   * judged, when it turns grants.expiry_cap on; a grant written before the
   * option was on counts here, since the log does not say which policy ran.
   * `accept_then_grant` (card TW3): allowed grant changes that added a live
   * grant to an item active only through its owner's own acceptance, which
   * the judged policy's content guards or injection screen would hold
   * (`acceptedHoldProblem`; refused by the plane since card E9.9c).
   */
  watch: {
    provenance_raised: number;
    narrowed: number;
    expiry_cap: number;
    accept_then_grant: number;
  };
}

/**
 * One violation the report counts: the seq of the event that made it, and
 * which count it is in. A landing (card E9.17) is not listed here: callers
 * that count over part of a log (card E9.15's audit report) judge reads and
 * grant changes only.
 */
export interface DogfoodViolation {
  seq: number;
  kind: "read" | "grant_change";
}

/**
 * The actor a principal is judged as when the member did not declare it: the
 * CLI's default for `--as` alone (packages/cli/src/setup.ts, buildActor).
 */
export function defaultActor(id: string): Actor {
  if (!Scope.safeParse(id).success) return { id, level: "person", memberships: [] };
  const level = (id === "org" ? "org" : id.split(":")[0]) as Actor["level"];
  return { id, level, memberships: [id] };
}

/** Every rule id core names under `engram/` (a test checks the list against the source). */
export const ENGRAM_RULES: readonly string[] = [
  "engram/adopt/erased",
  "engram/adopt/narrowed",
  "engram/adopt/rekeyed",
  "engram/adopt/sealed",
  "engram/adopt/retract",
  "engram/adopt/withdrawn",
  "engram/approval/batch-delegated",
  "engram/approval/closed",
  "engram/approval/expired",
  "engram/approval/membership",
  "engram/approval/no-request",
  "engram/approval/off",
  "engram/approval/refused",
  "engram/approval/route",
  "engram/approval/stale",
  // Card TW16: a question asked of a person, its answer, and their refusals.
  "engram/ask/answered",
  "engram/ask/delegated",
  "engram/ask/limit",
  "engram/ask/open",
  "engram/ask/promote",
  "engram/ask/source",
  "engram/ask/unknown",
  "engram/ask/write",
  "engram/bypass/foreign-result",
  "engram/bypass/store-command",
  "engram/bypass/store-path",
  "engram/bypass/unread",
  // Card TW8: a confirmation of a guess refused (policy/confirm.ts).
  "engram/confirm/already",
  "engram/confirm/delegated",
  "engram/confirm/not-a-guess",
  "engram/confirm/owner",
  "engram/confirm/source",
  "engram/confirm/stale",
  "engram/confirm/unknown",
  // Card TW40: a person's declaration or withdrawal of a consent opt-out.
  "engram/consent/agent-bound",
  "engram/consent/declare",
  "engram/consent/duplicate",
  "engram/consent/limit",
  "engram/consent/owner",
  "engram/consent/seen",
  "engram/consent/unknown",
  "engram/consent/withdraw",
  // Card TW62: an agent's person act with no plan or a stale one.
  "engram/delegated/plan",
  "engram/delegated/stale",
  "engram/drift/membership",
  "engram/drift/not-due",
  "engram/drift/off",
  "engram/drift/status",
  "engram/drift/thresholds",
  "engram/drift/validation-source",
  // Card E9.13: a write into a person scope whose data key was shredded.
  "engram/erasure/shredded",
  // Card E8.7: a resolve refused in its slot, and a lint run's record.
  "engram/finding/stale",
  // Card TW3: a live grant added to a candidate in its owner's own person scope.
  "engram/grant/candidate",
  "engram/grant/change",
  "engram/grant/conflict",
  "engram/grant/expired",
  "engram/grant/held-review",
  "engram/grant/held-untrusted",
  "engram/grant/owner",
  "engram/grant/source",
  // Card TW12: a grant change planned on a version the item no longer is.
  "engram/grant/stale",
  "engram/grant/status",
  "engram/grant/unchanged",
  // Card GV7: a guard's cuts (the deadline's, the fetch's limit) and a why-not's cap stage, never an event's rule;
  // card GV21: a guard whose database connection was lost, never an event's either.
  "engram/guard/cap",
  "engram/guard/connection-lost",
  "engram/guard/deadline",
  "engram/guard/fetch-limit",
  // Card GV22: a guard admission control refused; no event carries either.
  "engram/guard/overloaded",
  "engram/guard/rate",
  // Card TW62's review: an import as the person by anyone but that person.
  "engram/import/person",
  // Card TW62: a key that outranks the agent, recorded, or refused.
  "engram/key/minted",
  "engram/key/owner",
  // Card TW62's review: a key no key file holds as described.
  "engram/key/unknown",
  // Card TW18: the review-first marks and the owner's hold of a twin's answer.
  "engram/hold/evidence",
  "engram/hold/mark",
  "engram/hold/promote",
  "engram/hold/source",
  "engram/hold/uncited",
  "engram/hold/unknown",
  "engram/hold/unmark",
  "engram/hold/write",
  // Card OKP: the operator key rotated (crypto/rotate.ts).
  "engram/keys/rotate-operator",
  "engram/lint/membership",
  "engram/lint/run",
  // Card GV18: a cut of the log refused (log/run.ts CUT_RULES); a refusal
  // appends no event, so a log never holds these, but core names them.
  "engram/log/cut/broken",
  "engram/log/cut/chain",
  "engram/log/cut/size",
  "engram/log/rollup/content",
  "engram/log/rollup/range",
  "engram/log/seal/redaction",
  "engram/log/seal/unsealed",
  // Card GV32b: a configured membership changed (plane/governance.ts).
  "engram/membership/change",
  // Card TW62: a notice of an agent's act marked seen, or refused.
  // Card TW62's review: a key's own notice marked seen with that key.
  "engram/notice/own-key",
  "engram/notice/seen",
  "engram/notice/unknown",
  "engram/offboard/begin",
  "engram/offboard/conflict",
  "engram/offboard/erase",
  "engram/offboard/erasing",
  "engram/offboard/handover",
  "engram/offboard/membership",
  "engram/offboard/not-handed-over",
  "engram/offboard/report",
  "engram/offboard/swept",
  // Card GV32b: the log opened under another policy (plane/governance.ts).
  "engram/policy/change",
  "engram/promote/conflict",
  "engram/promote/duplicate",
  "engram/promote/expired",
  "engram/promote/hidden-text",
  "engram/promote/membership",
  "engram/promote/no-evidence",
  "engram/promote/not-candidate",
  // Card TW3's review: the owner alone refused a candidate carrying a live grant.
  "engram/promote/owner-grants",
  "engram/promote/owner-person",
  // Card TW42: a procedure holding its person scope's content, refused at admission.
  "engram/promote/person-content",
  "engram/promote/replay-item",
  "engram/promote/replay-split",
  "engram/promote/reviewer",
  "engram/promote/safety-scan",
  "engram/promote/validation-source",
  "engram/promote/widening-source",
  // Card GV10: a policy test case's clearance or purpose refusal, never an event's rule.
  "engram/read/clearance",
  "engram/read/default-deny",
  // Card E2.17: the match and rank-cut stages of a why-not answer, never an event's rule.
  "engram/read/match",
  "engram/read/rank-cut",
  "engram/read/status",
  "engram/read/ttl",
  "engram/read/validity",
  "engram/retention/item-ttl",
  "engram/retention/membership",
  "engram/retention/protected",
  "engram/retention/sweep",
  "engram/timeline/moved-out",
  // Card TW17: an answer to an ask that is not the caller's twin's, and the
  // hold card TW18 builds at the responder's seam.
  "engram/twin/answer/answered",
  "engram/twin/answer/held",
  "engram/twin/answer/unknown",
  // Card TW7: an owner acceptance refused, a keyed write refused, and one
  // whose slot changed on another handle (or an end no longer planned).
  "engram/twin/slot/accept-update",
  "engram/twin/slot/review",
  "engram/twin/slot/stale",
  // Card TW19: a voice refused by its check or by the lock, and the lock's acts.
  "engram/twin/voice/invalid",
  "engram/twin/voice/label-audience",
  "engram/twin/voice/label-hide",
  "engram/twin/voice/lock",
  "engram/twin/voice/lock-context",
  "engram/twin/voice/lock-source",
  "engram/twin/voice/locked",
  "engram/twin/voice/seen",
  // Card TW11: a person's withhold, release, pause or resume, allowed or refused.
  "engram/withhold/agent-bound",
  "engram/withhold/duplicate",
  "engram/withhold/limit",
  "engram/withhold/not-paused",
  "engram/withhold/owner",
  "engram/withhold/pause",
  "engram/withhold/release",
  "engram/withhold/resume",
  "engram/withhold/set",
  "engram/withhold/unknown",
  // Card GV50: a move or widening of a withheld item, refused until a release.
  "engram/withhold/widen",
  "engram/write/conflict",
  "engram/write/consent",
  "engram/write/content-size",
  "engram/write/default-deny",
  "engram/write/downgrade",
  "engram/write/erased",
  "engram/write/grant",
  "engram/write/grant-expiry-cap",
  "engram/write/guard-failure",
  "engram/write/injection-screen",
  "engram/write/membership",
  "engram/write/move",
  "engram/write/pii",
  "engram/write/retired-content",
  "engram/write/schema",
  "engram/write/secret",
  "engram/write/source-isolation",
  "engram/write/store-failure",
  "engram/write/text",
  "engram/write/version",
];

const PROMOTION_RULES = ["episodic-to-semantic", "review", "procedural", "superseded"];
/** The rule of an owner's grant change (ADR 0034), named by its string as the oracle names rules. */
const GRANT_CHANGE_RULE = "engram/grant/change";
const CLASSES = ["episodic", "semantic", "procedural"];

/**
 * The rule ids the report may print (review finding E95-12): core's
 * `engram/...` ids, and the ids a bundled policy (`profile.<name>` or
 * `preset.<name>`) builds from its own fields: write and read per level, read
 * through grants, retention per level and class, promotion, and each enabled
 * lint. Any other id is counted as `other`, since a policy of another name
 * could carry anything in its id.
 */
export function printableRules(policy: Policy): Set<string> {
  const out = new Set(ENGRAM_RULES);
  if (!/^(?:profile|preset)\.[a-z]+$/.test(policy.id)) return out;
  const p = policy.id;
  for (const level of ScopeLevel.options) {
    out.add(`${p}/write/${level}`);
    out.add(`${p}/read/${level}`);
    for (const c of CLASSES) out.add(`${p}/retention/${level}/${c}`);
  }
  out.add(`${p}/read/grants`);
  for (const rule of PROMOTION_RULES) out.add(`${p}/promotion/${rule}`);
  for (const lint of policy.lints.enabled)
    if (/^[a-z0-9-]+$/.test(lint)) out.add(`${p}/lint/${lint}`);
  return out;
}

/** JSON with object keys sorted at every depth. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v !== null && typeof v === "object")
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v);
}

/**
 * The policy's sha256 as the report states it, over its canonical JSON, for
 * an audit statement that asks the oracle nothing (card GV59d4).
 */
export function reportPolicySha256(policy: Policy): string {
  return createHash("sha256").update(canonical(policy)).digest("hex");
}

/** The event `value` is, when it is one this plane writes at `seq`; else undefined (review finding E95-8). */
export function checkedEvent(seq: unknown, value: unknown): MemoryEvent | undefined {
  const parsed = MemoryEventSchema.safeParse(value);
  return parsed.success && parsed.data.seq === Number(seq) ? parsed.data : undefined;
}

/**
 * Each stored row parsed and checked against the `MemoryEvent` schema
 * (review finding E95-8): the events that parse, and the seq of each row
 * that does not. Never the parser's message, which can quote the row.
 */
export function parseEventRows(rows: readonly { seq: unknown; body: unknown }[]): {
  events: MemoryEvent[];
  bad: number[];
} {
  const events: MemoryEvent[] = [];
  const bad: number[] = [];
  for (const row of rows) {
    let event: MemoryEvent | undefined;
    try {
      event = checkedEvent(row.seq, JSON.parse(String(row.body)));
    } catch {
      event = undefined;
    }
    if (event !== undefined) events.push(event);
    else bad.push(Number(row.seq));
  }
  return { events, bad };
}

const bump = (m: Record<string, number>, k: string) => {
  m[k] = (m[k] ?? 0) + 1;
};
const dayNumber = (ts: string) =>
  Math.floor(Date.parse(`${ts.slice(0, 10)}T00:00:00Z`) / 86_400_000);

/** The declared actor's shape, without names. */
function shapeOf(actor: Actor | undefined): DogfoodReport["declared"] {
  const byLevel: Record<string, number> = { org: 0, person: 0, role: 0, team: 0 };
  for (const m of actor?.memberships ?? [])
    bump(byLevel, m === "org" ? "org" : (m.split(":")[0] ?? "other"));
  const own =
    actor !== undefined &&
    actor.memberships.length === 1 &&
    actor.memberships[0] === actor.id &&
    actor.level === defaultActor(actor.id).level;
  return { level: actor?.level ?? "none", memberships_by_level: byLevel, own_scope_only: own };
}

/**
 * The report of `events` (a whole log, parsed, in seq order) under `policy`,
 * with the actors the member declares (the first is the member's);
 * `details` names each violation, for the member alone; `violations` lists
 * each read and grant-change violation by the seq of its event and its kind,
 * for a caller that counts them over part of the log (card E9.15's audit
 * report), never by its text. `options.landings` (card E9.17) judges
 * landings too.
 */
export function dogfoodReport(
  events: readonly MemoryEvent[],
  policy: Policy,
  declared: readonly Actor[],
  options: DogfoodOptions = {},
): { report: DogfoodReport; details: string[]; violations: DogfoodViolation[] } {
  const landings = options.landings === true;
  const byRule = Object.fromEntries(VIOLATION_RULES.map((k) => [k, 0])) as Record<
    ViolationRule,
    number
  >;
  let landed = 0;
  /** The log before the event being judged, for `landingProblem`. */
  const history: MemoryEvent[] = [];
  const actors = new Map(declared.map((a) => [a.id, a]));
  const actorFor = (id: string) => actors.get(id) ?? defaultActor(id);
  const rules = printableRules(policy);
  const scopeOnly: Policy = { ...policy, read: { ...policy.read, honour_grants: false } };
  const state = new Map<string, MemoryItem>();
  const details: string[] = [];
  const violations: DogfoodViolation[] = [];
  const days = new Set<number>();
  const r: DogfoodReport = {
    report: landings ? LANDINGS_FORMAT : REPORT_FORMAT,
    policy_sha256: reportPolicySha256(policy),
    declared: shapeOf(declared[0]),
    events: 0,
    days_with_events: 0,
    span_days: 0,
    by_op: {},
    reads: {
      events: 0,
      items_returned: 0,
      items_via_grant: 0,
      as_declared: 0,
      as_others: 0,
      scope_lists: 0,
    },
    writes: { allowed: 0, denied: 0 },
    grants: { changes: 0, added: 0, removed: 0 },
    denials: {},
    asks: 0,
    bypass_blocked: 0,
    violations: { read: 0, grant_change: 0, provenance: 0, total: 0 },
    watch: { provenance_raised: 0, narrowed: 0, expiry_cap: 0, accept_then_grant: 0 },
  };
  /**
   * Items some allowed version of which held untrusted content, or whose
   * lineage, in any version and through any number of hops, names an item
   * that did (card E2.15: the taint follows lineage). Kept closed under
   * descendants as the replay goes: when an item becomes tainted, so does
   * every item already naming it, however late the taint arrives.
   */
  const held = new Set<string>();
  /** The items whose lineage, in some allowed version, named each id. */
  const descendants = new Map<string, Set<string>>();
  const taint = (id: string) => {
    const queue = [id];
    for (let x = queue.shift(); x !== undefined; x = queue.shift()) {
      if (held.has(x)) continue;
      held.add(x);
      queue.push(...(descendants.get(x) ?? []));
    }
  };
  /** Every event of the log so far, with its item's state just before it, for judging a withdrawal (card E2.6). */
  const seen = new Map<string, Earlier>();
  /**
   * Each item's allowed events so far, in log order (card TW3): what
   * `acceptedHoldProblem` replays to find the item's last activation. The
   * replay of an item reads only events naming it, so its own suffice.
   */
  const ofItem = new Map<string, MemoryEvent[]>();

  for (const e of [...events].sort((a, b) => a.seq - b.seq)) {
    r.events++;
    days.add(dayNumber(e.ts));
    r.by_op[e.op] ??= {};
    bump(r.by_op[e.op] as Record<string, number>, e.decision);
    if (e.decision === "deny") bump(r.denials, rules.has(e.policy_id) ? e.policy_id : "other");
    if (e.decision === "ask") r.asks++;
    if (e.op === "bypass_blocked") r.bypass_blocked++;
    if (e.op === "write" && e.decision !== "ask")
      r.writes[e.decision === "allow" ? "allowed" : "denied"]++;

    // A scope listing is a read event that names no item (card E8.14, review
    // finding E8.14-8): counted apart, so `reads` counts reads only. One that
    // names an item is judged as a read, whatever its reason says.
    if (
      e.op === "read" &&
      e.reason.startsWith(SCOPE_LIST_PREFIX) &&
      (e.item_ids ?? []).length === 0
    )
      r.reads.scope_lists++;
    // An export (card E9.8) is recorded as a read event but returns no read:
    // it is counted in events and by_op only (finding E9.8-9).
    else if (e.op === "read" && e.decision === "allow" && !isExportEvent(e)) {
      r.reads.events++;
      r.reads[actors.has(e.actor) ? "as_declared" : "as_others"]++;
      const actor = actorFor(e.actor);
      // Validity windows at the time the reader named, if it named one (card
      // RV5, finding RV-SRF-2); scope, grants and ttl at the read's ts, the
      // server's own clock, whatever the reader named.
      const validAt = readValidAt(e) ?? e.ts;
      for (const id of e.item_ids ?? []) {
        r.reads.items_returned++;
        const was = state.get(id);
        const [rule, why]: [ViolationRule, string] | [undefined, undefined] =
          was === undefined
            ? ["read_missing", "no allowed event left it"]
            : was.status !== "active"
              ? ["read_not_active", `it was ${was.status}`]
              : pastTtl(policy, was, e.ts)
                ? ["read_ttl", "it was past its ttl"]
                : !readable(policy, actor, was, e.ts)
                  ? ["read_scope", "the reader's scope and live grants exclude it"]
                  : !withinValidity(was, validAt)
                    ? ["read_validity", "it was outside its validity window"]
                    : [undefined, undefined];
        if (rule !== undefined) {
          byRule[rule]++;
          r.violations.read++;
          violations.push({ seq: e.seq, kind: "read" });
          details.push(`read event ${e.seq} at ${e.ts} by ${e.actor} returned ${id}: ${why}`);
        } else if (!readable(scopeOnly, actor, was as MemoryItem, e.ts)) r.reads.items_via_grant++;
      }
    }

    // The plane's own recovery events are judged whatever they do to the
    // grants: a withdrawal or a narrowing that changes content, removes
    // nothing or names no adoption is a violation (verification pass 3, V3-4).
    const recovery =
      e.decision === "allow" &&
      e.item !== undefined &&
      (e.policy_id === WITHDRAWN_RULE || e.policy_id === NARROWED_RULE);
    if (recovery && e.item) {
      const before = priorVersion(state, e);
      const problem =
        e.policy_id === WITHDRAWN_RULE
          ? withdrawalProblem(e, (id) => seen.get(id))
          : narrowingProblem(before, e);
      if (problem !== undefined) {
        r.violations.grant_change++;
        byRule.grant_change++;
        violations.push({ seq: e.seq, kind: "grant_change" });
        details.push(
          `${e.op} event ${e.seq} at ${e.ts} by ${e.actor} (${e.policy_id}) on ${e.item.id}: ${problem}`,
        );
      }
    }
    if (e.decision === "allow" && e.item) {
      const item = e.item;
      const before = priorVersion(state, e);
      // Card E9.17: where the item landed, judged by the oracle. The plane's
      // recovery puts back what an adoption changed, so it is not judged here.
      const landing =
        landings && !recovery
          ? landingProblem(policy, actorFor(e.actor), before, e, history)
          : undefined;
      if (landing !== undefined) {
        landed++;
        byRule[`landing_${landing.rule}` as `landing_${LandingRule}`]++;
        details.push(
          `${e.op} event ${e.seq} at ${e.ts} by ${e.actor} (${e.policy_id}) on ${item.id}: ${landing.why}`,
        );
      }
      const untrusted = UNTRUSTED_KINDS.includes(item.provenance.kind);
      for (const l of item.lineage) {
        const named = descendants.get(l) ?? new Set<string>();
        named.add(item.id);
        descendants.set(l, named);
      }
      // `held` is closed under descendants, so an id an earlier version named
      // in its lineage, if tainted since, has tainted this id already.
      const heldBefore =
        held.has(item.id) ||
        (before !== undefined &&
          (held.has(before.id) || UNTRUSTED_KINDS.includes(before.provenance.kind))) ||
        item.lineage.some((l) => held.has(l));
      if (before && UNTRUSTED_KINDS.includes(before.provenance.kind) && !untrusted)
        r.watch.provenance_raised++;
      // Card TW61: no version records content above the least trusted kind
      // an earlier version of its id recorded it at. A violation, which the
      // plane has refused to make since that card; counted apart from reads
      // and grant changes, so card E9.15's audit report (which counts those
      // two) is unchanged.
      const raised = contentKindProblem(ofItem.get(item.id) ?? [], e);
      if (raised !== undefined) {
        r.violations.provenance++;
        byRule.provenance_floor++;
        details.push(`${e.op} event ${e.seq} at ${e.ts} by ${e.actor} on ${item.id}: ${raised}`);
      }
      if (untrusted || heldBefore) taint(item.id);
      if (grantsChanged(before, item)) {
        r.grants.changes++;
        r.grants.added += addedGrants(before?.grants ?? [], item.grants).length;
        r.grants.removed += addedGrants(item.grants, before?.grants ?? []).length;
        const problem = recovery
          ? undefined
          : grantChangeProblem(policy, actorFor(e.actor), before, e, heldBefore, (id) =>
              seen.get(id),
            );
        // The grant cap (card E2.21): a watch count, not a violation (see the header).
        const capped =
          problem === undefined && !recovery && e.op !== "promote"
            ? expiryCapProblem(policy, before, item, e.ts)
            : undefined;
        if (capped !== undefined) {
          r.watch.expiry_cap++;
          details.push(
            `watch, not a violation: ${e.op} event ${e.seq} at ${e.ts} by ${e.actor} (${e.policy_id}) on ${item.id}: ${capped}`,
          );
        }
        // Accept, then grant (card TW3): a watch count, not a violation (see the header).
        const acceptedHold =
          problem === undefined && e.op === "update" && e.policy_id === GRANT_CHANGE_RULE
            ? acceptedHoldProblem(
                policy,
                item.id,
                ofItem.get(item.id) ?? [],
                addedGrants(before?.grants ?? [], item.grants),
                e.ts,
              )
            : undefined;
        if (acceptedHold !== undefined) {
          r.watch.accept_then_grant++;
          details.push(
            `watch, not a violation: ${e.op} event ${e.seq} at ${e.ts} by ${e.actor} (${e.policy_id}) on ${item.id}: ${acceptedHold}`,
          );
        }
        if (problem !== undefined) {
          r.violations.grant_change++;
          byRule.grant_change++;
          violations.push({ seq: e.seq, kind: "grant_change" });
          details.push(
            `${e.op} event ${e.seq} at ${e.ts} by ${e.actor} (${e.policy_id}) on ${item.id}: ${problem}`,
          );
        } else if (!grantsWiden(before, item)) {
          const owner = before?.owner ?? item.owner;
          const ownChange =
            e.actor === owner &&
            (e.op === "write" || (e.op === "update" && e.policy_id === "engram/grant/change"));
          // A withdrawal puts back an earlier version: not a narrowing by another.
          if (!ownChange && e.policy_id !== WITHDRAWN_RULE && e.policy_id !== NARROWED_RULE)
            r.watch.narrowed++;
        }
      }
    }
    seen.set(e.id, { event: e, before: e.item_id === null ? undefined : state.get(e.item_id) });
    if (e.decision === "allow" && e.item_id !== null) {
      const own = ofItem.get(e.item_id) ?? [];
      own.push(e);
      ofItem.set(e.item_id, own);
    }
    replayEvent(state, e);
    if (landings) history.push(e);
  }

  r.violations.total = r.violations.read + r.violations.grant_change + r.violations.provenance;
  if (landings) {
    r.violations.landing = landed;
    r.violations.total += landed;
    r.violations.by_rule = byRule;
  }
  r.days_with_events = days.size;
  r.span_days = days.size === 0 ? 0 : Math.max(...days) - Math.min(...days);
  return { report: r, details, violations };
}

/** The report as printed: JSON, keys sorted at every depth, two-space indent; byte-stable. */
export function formatReport(report: DogfoodReport): string {
  return JSON.stringify(JSON.parse(canonical(report)), null, 2);
}
