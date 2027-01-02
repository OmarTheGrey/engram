// Card GV31 (ADR 0047's amendment): the declared list. For an asker A and
// two logs that agree on everything A may read, every route of the route
// table answers A byte for byte alike outside the fields listed here. Each
// entry names a route, a field path in its answer and why that field still
// depends on what A may not read; `under` says what the option
// `responses.noninterference` (engram serve --noninterference) does with it:
// `removed`, the field leaves every answer of that route (it changes no
// decision), or `kept`, the field stays because removing it would change a
// decision or the answer's meaning. An entry with `when` applies only to a
// request of that kind. The list is part of the contract: a route added to
// the table without an entry here fails packages/server/test/noninterference.test.ts,
// and `engram doctor --disclosure` prints it.
//
// A field path is dot separated; `name[]` is every element of an array
// field, `*` any one key and `**` any depth.

import { AUDIT_NOTES } from "@engram/core";

/**
 * A kind of request an entry is limited to: `hidden-id`, a request naming an
 * id that only the other log holds; `seq-addressed`, a request naming a
 * position of the log (an event seq); `unread-scope`, a write into a scope
 * the asker may write to but whose level its read matrix row denies;
 * `whole-log`, a request for a statement about the whole log (an erasure
 * receipt), which the option refuses (card GV31's third fix pass).
 */
export type When = "hidden-id" | "seq-addressed" | "unread-scope" | "whole-log" | "eviction-choice";

/**
 * What the option does with a declared field: `removed`, taken out of every
 * answer of the route; `redacted`, a text field kept with every match of
 * `pattern` taken out of it; `nulled`, answered null (an id field an event
 * must carry); `kept`, left as it is (the entry says why); `refused`, the
 * request kind `when` names is refused (400) under the option; `reworded`,
 * core words it without what differs (a person act's plan names its row by
 * id alone, PlaneDeps.planSeqs false: card GV31's third fix pass), so no
 * decision moves and the field no longer differs; the server also takes
 * `pattern` out of it, for words a log recorded before the option was on.
 */
export type Under = "removed" | "redacted" | "nulled" | "kept" | "refused" | "reworded";

/** One field of one route's answer that may still differ, and why. */
export interface DisclosedField {
  field: string;
  reason: string;
  under: Under;
  when?: When;
  /**
   * For `redacted`: what is taken out of the text (a regular expression,
   * every match). For `kept`: the only part of the text that may differ;
   * the rest must be the same in both answers.
   */
  pattern?: string;
  /**
   * For a `kept` field that is not free text: what each side of a pair may
   * hold (card GV31's third fix pass). A kept entry carries a pattern or a
   * constraint, never neither, so nothing is kept whole.
   */
  constraint?: Constraint;
  /**
   * The kit's pairs never make this field differ: why it is still declared
   * (a branch the kit cannot reach). The test counts and prints these.
   */
  unexercised?: string;
}

/**
 * What a kept field may hold on each side of a pair, beyond being equal:
 * `enum`, one of the values; `match`, a text the whole of which matches the
 * pattern; `own-item`, null or the request's own item as the plane records
 * it (each field as sent, but those the plane sets, each constrained);
 * `range`, a number in [min, max] (a multiple of `step` when given), with
 * why; `nullable`, null or the inner constraint; `object`, an object whose
 * every key is named, each leaf constrained; `array`, at most `max`
 * elements, each constrained; `declared`, a leaf another entry declares.
 * Values and patterns may name `{actor}`, `{item}` and `{scope}` (the
 * request's actor id, item id and item scope), `{policy}` (the policy in
 * force), `{now}` (the call's time) and `{plan}` (the plan the request's
 * key was made on, when an agent minted it: card TW62), each standing for
 * exactly that text.
 */
export type Constraint =
  | { kind: "enum"; values: readonly string[] }
  | { kind: "match"; pattern: string }
  | { kind: "own-item" }
  | { kind: "range"; min: number; max: number; step?: number; why: string }
  | { kind: "nullable"; of: Constraint }
  | { kind: "object"; fields: Readonly<Record<string, Constraint>> }
  | { kind: "array"; max: number; of: Constraint }
  | { kind: "declared" }
  // Card GV31's sixth fix pass: an object whose every key matches `key`, each
  // value constrained (a count by rule id); and the id of an item the asker
  // may read on that side of the pair (the kit knows which), so an id field
  // names nothing withheld or out of reach.
  | { kind: "record"; key: string; of: Constraint }
  | { kind: "asker-item" };

/** One entry of the flattened list. */
export interface Disclosure extends DisclosedField {
  route: string;
}

/** Why a seq leaks, and why the option may remove it. */
const SEQ =
  "an event's seq is the log's dense position (appendEvent gives the next integer), so two of the asker's answers tell it how many events others appended between them; no decision reads a seq back from an answer";
/** The entry of every route whose answer carries an event or a side row with its seq. */
const seq: DisclosedField = { field: "**.seq", under: "removed", reason: SEQ };
/** A side row's seq under another name (a withhold's set_seq, an opt-out's declared_seq). */
const setSeq: DisclosedField = {
  field: "**.set_seq",
  under: "removed",
  reason: `the seq of the event that set the asker's own withhold or pause: ${SEQ}`,
};
const declaredSeq: DisclosedField = {
  field: "**.declared_seq",
  under: "removed",
  reason: `the seq of the event that declared the asker's own opt-out: ${SEQ}`,
};
/**
 * The decision clause the write gate opens a reason with, as it writes it
 * (packages/core/src/policy/evaluate.ts, plane/write.ts): an allowed write's
 * rule, or a refusal of a held or erased id. A kept reason may differ in
 * this clause alone; the rest must match across the pair (card GV31's
 * second fix pass).
 */
/** An id as the plane makes one (a UUID). */
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** A scope id: org, or a level and a name. */
const SCOPE_ID = "(?:org|(?:person|team|role):[A-Za-z0-9._@-]+)";
/** A policy id: a name and its path (preset/write/person, engram/write/erased). */
const POLICY_ID = "[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+)+";
const CLASSES = "(?:semantic|episodic|procedural)";
const SOURCES = "(?:user|document|tool|model|import|compaction|external)";
const LEVELS = "(?:person|team|role|org)";
/** Who took an id out, as plane/write.ts removedReason names it. */
const OFFBOARDING = "an offboarding(?: of person:[A-Za-z0-9._@-]+)?";
/**
 * The decision clause the write gate opens a reason with, as it writes it
 * (packages/core/src/policy/evaluate.ts, plane/write.ts removedReason): every
 * part pinned to what the gate can write there (card GV31's third fix pass),
 * the writer's id and the item's id to the request's own.
 */
const GATE_CLAUSE = [
  `^${CLASSES} item from source ${SOURCES} passes the ${LEVELS} write rule`,
  `^source ${SOURCES} is not allowed in ${LEVELS} scope`,
  `^${LEVELS} scope requires review; stored as a candidate until promoted`,
  "^{actor} cannot write item {item}: (?:the item id is held by an item you cannot access|its lineage names an item you cannot access)",
  // Card GV10's fix pass: an id held by an item withheld from the writer or
  // above its clearance, in the scope it writes to and is a member of, is
  // refused as a write by no member of that scope (card TW11's F3): the scope
  // is the writer's own input, the membership rule's id the existence oracle's.
  `^{actor} is not a member of ${SCOPE_ID}; grants let others read, never write`,
  `^item id {item} belonged to an item erased with ${SCOPE_ID} at an offboarding; an erased id is never used again, so a new memory takes a new id`,
  `^item id {item} was swept out of the store of ${SCOPE_ID} by ${OFFBOARDING} \\(${POLICY_ID}\\); an id taken out of the store is never used again, so a new memory takes a new id`,
  `^item {item} names in its lineage item ${UUID}, which ${OFFBOARDING} took out; content traced to it is not written again`,
  // The clause every allowed act made with a key an agent minted for the
  // writer ends with (card TW62), naming the plan that key was made on.
  `; an agent's act for {actor} under its delegated authority, on the plan "{plan}" \\(card TW62\\)$`,
].join("|");
/**
 * The budget refusal's clause (plane/retention.ts budgetRefusal), beside the
 * gate's: in a scope the writer may not read it counts nothing, and the
 * scope is the request's own.
 */
const BUDGET_CLAUSE = `${GATE_CLAUSE}|^a ${SOURCES} write would have to evict an item more trusted than it from {scope}; a budget eviction never removes a more trusted item \\(trust\\.protect_trusted\\), so the write is denied`;
/** The write gate's rules, by id, as an allowed or refused write names them. */
const WRITE_RULES: Constraint = {
  kind: "enum",
  values: [
    ...["person", "team", "role", "org"].map((l) => `{policy}/write/${l}`),
    "engram/write/membership",
    "engram/write/version",
    "engram/write/erased",
    "engram/write/downgrade",
  ],
};
const DECISION: Constraint = { kind: "enum", values: ["allow", "deny"] };
/**
 * An event's schema version (cards GV9 and GV32b): 2 when its item holds a
 * label, 3 when it names its policy's sha256 (a governed workspace's events,
 * the plane option governance.record), else 1.
 */
const EVENT_VERSION: Constraint = {
  kind: "range",
  min: 1,
  max: 3,
  why: "the event schema's version: 2 when its item holds a label (card GV9), 3 when it names its policy's sha256 (card GV32b)",
};
/** The sha256 of the policy in force (card GV32b), the same for every event the workspace decides now. */
const POLICY_SHA: Constraint = { kind: "match", pattern: "[0-9a-f]{64}" };
/**
 * An eviction a write into a scope its writer may not read caused, as its
 * event is answered (core's retention budget check, redacted there: P4-4):
 * every field pinned, the victim's id and its state each declared apart.
 */
const EVICTION: Constraint = {
  kind: "object",
  fields: {
    id: { kind: "match", pattern: UUID },
    seq: { kind: "declared" },
    ts: { kind: "match", pattern: "{now}" },
    op: { kind: "enum", values: ["evict"] },
    item_id: { kind: "declared" },
    actor: { kind: "match", pattern: "{actor}" },
    scope_from: { kind: "nullable", of: { kind: "match", pattern: "{scope}" } },
    scope_to: { kind: "nullable", of: { kind: "match", pattern: "{scope}" } },
    decision: { kind: "enum", values: ["allow", "deny", "ask"] },
    reason: {
      kind: "match",
      pattern: `scope {scope} is over its ${CLASSES} budget(?:; an item was evicted by (?:recency|utility); retired, kept in the log and the store|; eviction is manual, so nothing is evicted and a person decides|; the items left over its ${CLASSES} budget are more trusted than the eviction's source, and trust\\.protect_trusted keeps them: a person, or a source as trusted, decides)`,
    },
    policy_id: {
      kind: "match",
      pattern: `{policy}/retention/${LEVELS}/${CLASSES}|engram/retention/protected`,
    },
    item: { kind: "declared" },
    // Card GV32b: the sha256 of the policy in force, on every event of a governed workspace.
    policy_sha256: POLICY_SHA,
    schema_version: EVENT_VERSION,
  },
};
/**
 * The detail an eviction reason in a scope its writer may read gives and the
 * redacted wording does not (policy/retention.ts evaluateRetention): the
 * scope's count and budget, the overage, the victim's read count, its last
 * change's seq and its id.
 */
const EVICTION_DETAIL = ` holds \\d+ active ${CLASSES} items, budget \\d+|: \\d+ over(?:, \\d+ left over after this sweep)?|; evicted the (?:oldest by last change \\(seq \\d+\\)|least read \\(\\d+ reads returned it; last change seq \\d+\\)): item ${UUID}`;

/** A time as the plane stamps one. */
const ISO_TS = "\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z";
/**
 * Every reason an event of the asker's own may carry in a scope it reads
 * while an eviction channel is open, as the option words it (card GV31's
 * fifth fix pass): a write the gate allows, a write protect_trusted refuses,
 * a budget eviction and a ttl retirement, each without ids, counts or seqs.
 */
const OWN_REASON = [
  `${CLASSES} item from source ${SOURCES} passes the ${LEVELS} write rule; provenance set by the plane: source ${SOURCES}, actor {actor}`,
  `a ${SOURCES} write would have to evict an item more trusted than it from ${SCOPE_ID}; a budget eviction never removes a more trusted item \\(trust\\.protect_trusted\\), so the write is denied; provenance set by the plane: source ${SOURCES}, actor {actor}`,
  `scope ${SCOPE_ID} is over its ${CLASSES} budget; an item was evicted by (?:recency|utility); retired, kept in the log and the store`,
  `an item in ${SCOPE_ID} passed its ttl \\(from (?:the item's own ttl|the retention rule)\\); retired, kept in the log and the store`,
].join("|");
/** An item of the asker's own as an event of its own carries it: every field pinned. */
const OWN_ITEM: Constraint = {
  kind: "object",
  fields: {
    id: { kind: "asker-item" },
    class: { kind: "enum", values: ["semantic", "episodic", "procedural"] },
    scope: { kind: "match", pattern: SCOPE_ID },
    owner: { kind: "match", pattern: "{actor}" },
    content: { kind: "match", pattern: "[a-z' ]{1,80}" },
    provenance: {
      kind: "object",
      fields: {
        kind: { kind: "enum", values: ["user", "document", "tool", "model", "import"] },
        ref: { kind: "match", pattern: "[A-Za-z0-9._-]{1,40}" },
        hash: { kind: "match", pattern: "sha256:[0-9a-f]{64}" },
        actor: { kind: "match", pattern: "{actor}" },
      },
    },
    confidence: { kind: "range", min: 0, max: 1, why: "a confidence" },
    valid_from: { kind: "match", pattern: ISO_TS },
    valid_to: { kind: "nullable", of: { kind: "match", pattern: ISO_TS } },
    ttl: { kind: "nullable", of: { kind: "range", min: 0, max: 1e10, why: "a ttl in seconds" } },
    grants: { kind: "array", max: 0, of: { kind: "declared" } },
    version: { kind: "range", min: 1, max: 1, why: "a new item's first version" },
    lineage: { kind: "array", max: 0, of: { kind: "declared" } },
    status: { kind: "enum", values: ["active", "candidate", "retired"] },
    store_ref: {
      kind: "nullable",
      of: {
        kind: "object",
        fields: {
          adapter: { kind: "enum", values: ["fake", "files"] },
          key: { kind: "match", pattern: `${UUID}(?:\\.md)?` },
        },
      },
    },
    // Card GV9: the label the asker stated on its own item, and the version
    // that holds it (2 for a labelled item, else 1).
    sensitivity: { kind: "enum", values: ["public", "normal", "private", "sensitive"] },
    category: { kind: "match", pattern: "[a-z][a-z0-9]*(?:-[a-z0-9]+)*" },
    schema_version: { kind: "range", min: 1, max: 2, why: "the item schema's version" },
  },
};
/** An event of the asker's own act, every field pinned (its seq another entry's). */
const OWN_EVENT: Constraint = {
  kind: "object",
  fields: {
    id: { kind: "match", pattern: UUID },
    seq: { kind: "declared" },
    ts: { kind: "match", pattern: ISO_TS },
    op: { kind: "enum", values: ["write", "evict", "retire"] },
    item_id: { kind: "nullable", of: { kind: "asker-item" } },
    actor: { kind: "match", pattern: "{actor}" },
    scope_from: { kind: "nullable", of: { kind: "match", pattern: SCOPE_ID } },
    scope_to: { kind: "nullable", of: { kind: "match", pattern: SCOPE_ID } },
    decision: { kind: "enum", values: ["allow", "deny", "ask"] },
    reason: { kind: "match", pattern: OWN_REASON },
    policy_id: { kind: "match", pattern: POLICY_ID },
    item: { kind: "nullable", of: OWN_ITEM },
    // Card GV32b: the sha256 of the policy in force, on every event of a governed workspace.
    policy_sha256: POLICY_SHA,
    schema_version: EVENT_VERSION,
  },
};
/**
 * The same reasons as core words them without the option: an eviction's
 * count, budget, the victim's reads, seq and id; a ttl retirement's id, end
 * and ttl; a protect_trusted refusal's counts. What a reworded entry accepts
 * in the descriptive mode, nothing else.
 */
const OWN_REASON_FULL = [
  OWN_REASON,
  `scope ${SCOPE_ID} holds \\d+ active ${CLASSES} items, budget \\d+; evicted the (?:oldest by last change \\(seq \\d+\\)|least read \\(\\d+ reads returned it; last change seq \\d+\\)): item ${UUID}; retired, kept in the log and the store`,
  `item ${UUID} expired at ${ISO_TS} \\(valid_from ${ISO_TS} plus ttl \\d+s, from (?:the item's own ttl|the retention rule)\\); retired, kept in the log and the store`,
  `a ${SOURCES} write would have to evict an item more trusted than it from ${SCOPE_ID}: it would take ${SCOPE_ID} \\d+ over its ${CLASSES} budget of \\d+, and (?:no item|only \\d+) there is as little trusted as the write; a budget eviction never removes a more trusted item \\(trust\\.protect_trusted\\), so the write is denied; provenance set by the plane: source ${SOURCES}, actor {actor}`,
].join("|");
/** An event of the asker's own as core words it without the option. */
const OWN_EVENT_FULL: Constraint = {
  kind: "object",
  fields: {
    ...(OWN_EVENT as { fields: Record<string, Constraint> }).fields,
    reason: { kind: "match", pattern: OWN_REASON_FULL },
  },
};
/** An eviction as core words it without the option, in a scope the writer may read. */
const EVICTION_FULL: Constraint = {
  kind: "object",
  fields: {
    ...(EVICTION as { fields: Record<string, Constraint> }).fields,
    item_id: { kind: "nullable", of: { kind: "asker-item" } },
    reason: { kind: "match", pattern: OWN_REASON_FULL },
  },
};
/** A count by decision. */
const BY_DECISION: Constraint = {
  kind: "record",
  key: "(?:allow|deny|ask)",
  of: { kind: "range", min: 0, max: 1e9, step: 1, why: "a count of events" },
};

/** Why an eviction channel moves a sweep's or a timeline's events, and what the option does. */
const EVICTION_EVENTS_REASON =
  "the events of an eviction channel (card GV31's fourth and fifth fix passes): which item a utility eviction retires (every reader's reads count), whether a write evicts or protect_trusted refuses it, and whether a sweep retires something (a budget and a sweep count an item withheld from the asker) move the asker's own events, their order, their item ids and decisions; the decisions are registered, so they stay; in every mode an eviction or expiry of an item withheld from the asker is dropped for it, event and entry, the log keeping it; under the option every reason is worded without ids, counts or seqs, and each event is pinned to the asker's own acts";

/** What a kept field of a write or its check may hold, by field: none is kept whole. */
const WRITE_CONSTRAINTS: Readonly<Record<string, Constraint>> = {
  item: { kind: "own-item" },
  "event.item": { kind: "own-item" },
  "event.decision": DECISION,
  decision: DECISION,
  "event.policy_id": WRITE_RULES,
  policy_id: WRITE_RULES,
  retention: {
    kind: "array",
    max: 2,
    of: EVICTION,
  },
};
/** A free-text field the decision clause of which may differ: kept by pattern, never whole. */
const REASON_FIELDS = new Set(["event.reason", "reason"]);
/** A request naming an id only the other log holds, refused alike by most routes, not by the write gate. */
const heldId = (field: string): DisclosedField => ({
  field,
  under: "kept",
  when: "hidden-id",
  ...(REASON_FIELDS.has(field) ? { pattern: GATE_CLAUSE } : {}),
  ...(WRITE_CONSTRAINTS[field] === undefined ? {} : { constraint: WRITE_CONSTRAINTS[field] }),
  reason:
    "an existence oracle on ids: the write gate decides against the item held under the id (engram/write/membership, the id is held by an item the writer cannot access; engram/write/erased, the id was an item an offboarding erased), where an unknown id is written, so a write or its check tells whether an id exists and whether its owner was erased. An id reaches an asker by a grant later withheld, revoked or ended, by an item's lineage, by a subject access export's derived list, or by an eviction or plan naming it. The two refusals keep their own rules (AGENTS.md rule 3: the rule is the decision's record), so the decision itself moves and the fields stay",
});
/** Why a read's counts leak (card RD2): a candidate reached by a grant that does not admit it. */
const READ_COUNTS =
  "a read counts as candidates, and as filtered, the items reached through a grant naming the reader that does not admit it (ended, revoked by expiry or of another class: card RD2, ADR 0009 D5's accepted disclosure), so an item granted to the asker and ended moves the counts though the asker may not read it; the option takes the counts out, no decision reading them";
/** The read reason's counts clause: `returned N of M candidates; K filtered (...)` keeps `returned N`. */
const READ_COUNTS_PATTERN = " of \\d+ candidates; \\d+ filtered \\([^)]*\\)";
/** A write into a scope the asker may not read: what its budget decides. */
const budget = (field: string): DisclosedField => ({
  field,
  under: "kept",
  when: "unread-scope",
  ...(REASON_FIELDS.has(field) ? { pattern: BUDGET_CLAUSE } : {}),
  ...(WRITE_CONSTRAINTS[field] === undefined ? {} : { constraint: WRITE_CONSTRAINTS[field] }),
  reason:
    "a write into a scope the asker may write to but not read: under trust.protect_trusted a write that would have to evict a more trusted item is refused (budgetRefusal, card E2.11), and otherwise the budget check evicts (card E2.4); how many items others hold there decides which, so the decision and the count of evictions move (making them blind is out of card GV31's scope); the reason counts nothing there (P4-4)",
});
/** The clause of a plan naming the seq that set its row (core's plan words, card TW62). */
const PLAN_SEQ = ", (?:set|declared) at seq \\d+";
/** Why a plan's seq leaks, and what the option does. */
const PLAN_SEQ_REASON =
  "a plan of the asker's own row (a pause, a withhold, an opt-out, a review mark) names the seq of the event that set it (card TW62's plan words), and a delegated act must name its plan word for word, so the seq is A's input: without the option a plan carried from one log to the other is stale there and the act is refused, the decision moving, which card GV31's third fix pass found once the kit acted under delegation; under the option core words every plan by the row's id alone (PlaneDeps.planSeqs false), as unique, so the plan, the act and its record no longer depend on a position, and every decision is the same";
/** A plan, or a text naming one, of the asker's own row: core rewords it under the option. */
const planSeq = (field: string): DisclosedField => ({
  field,
  under: "reworded",
  pattern: PLAN_SEQ,
  reason: PLAN_SEQ_REASON,
});
/** A request naming a position of the log: refused under the option. */
const seqAddressed = (field: string): DisclosedField => ({
  field,
  under: "refused",
  when: "seq-addressed",
  reason:
    "a request naming a log position (after, seqs, a diff point as a seq) is answered from where others' events fall around it; the option gives no asker a seq, so such a request is refused (400) and answers alike",
});

/**
 * A sweep's or a timeline's events under an eviction channel (card GV31's
 * fifth fix pass): reworded without the option (the descriptive mode, where
 * core words the reasons with their detail), and under it kept, each event
 * pinned to the asker's own acts (OWN_EVENT), at most `max` of them.
 */
function evictionEvents(field: "events" | "events[]", max = 60): DisclosedField[] {
  // The list whole (a sweep that retires one more), or each event of it (a
  // timeline whose events moved).
  const constraint: Constraint =
    field === "events" ? { kind: "array", max, of: OWN_EVENT } : OWN_EVENT;
  // Without the option the descriptive wording, each event still pinned.
  const full: Constraint =
    field === "events" ? { kind: "array", max, of: OWN_EVENT_FULL } : OWN_EVENT_FULL;
  return [
    {
      field,
      under: "reworded",
      when: "eviction-choice",
      constraint: full,
      reason: `${EVICTION_EVENTS_REASON}; without the option core words the reasons with their counts, seqs and ids`,
    },
    { field, under: "kept", when: "eviction-choice", constraint, reason: EVICTION_EVENTS_REASON },
  ];
}

/** A write protect_trusted refuses because the budget counts an item withheld from the writer. */
const protectWithheld = (field: string): DisclosedField => ({
  field,
  under: "kept",
  when: "eviction-choice",
  ...(REASON_FIELDS.has(field) ? { pattern: BUDGET_CLAUSE } : {}),
  ...(WRITE_CONSTRAINTS[field] === undefined ? {} : { constraint: WRITE_CONSTRAINTS[field] }),
  reason:
    "under trust.protect_trusted a write that would have to evict an item more trusted than it is refused (budgetRefusal, card E2.11), and the budget counts an item withheld from the writer (card TW11), so the decision moves with an item the writer may not read; the decision is registered, so it stays; while such an item is in the scope, and under the option always, the refusal is worded without counts",
});

/**
 * The note a served audit statement carries under the option in place of
 * those naming the chain head (card GV31's third fix pass).
 */
export const AUDIT_OPTION_NOTE =
  "served under responses.noninterference: the chain head, its checkpoint, whether a signed checkpoint is at the head, the subject's digest and the window's first and last seqs are not answered, so this statement cannot be verified against the log; the operator takes the verifiable one on the machine (engram audit export)";

/**
 * The declared list by route id. Every route of the table has an entry; an
 * empty one says the route answers A alike whatever A may not read.
 */
export const DISCLOSURE: Readonly<Record<string, readonly DisclosedField[]>> = {
  write: [
    seq,
    ...["item", "event.decision", "event.reason", "event.policy_id", "event.item"].map(heldId),
    ...["item", "event.decision", "event.reason", "event.policy_id", "event.item", "retention"].map(
      budget,
    ),
    {
      field: "retention[].item_id",
      under: "nulled",
      when: "unread-scope",
      reason:
        "each eviction names its victim's id, and in a scope the writer may write to but not read the victim is an item the writer was never shown, which card GV31's property found; the option answers the id null on every write, the eviction itself standing",
    },
    // Card GV31's fourth fix pass: a budget eviction in a scope the writer may read.
    {
      field: "retention[].reason",
      under: "reworded",
      when: "eviction-choice",
      pattern: EVICTION_DETAIL,
      reason:
        "an eviction's reason in a scope the writer may read named how many active items the scope holds (others' items it may not see among them), how many reads returned the victim (every reader's, which ADR 0047 decision 4 and card TW14 hide even from the owner), the seq of its last change and its id; under the option core words every retention reason without them (PlaneDeps.redactRetention), and in any mode a class holding an item withheld from the writer is worded so (card TW11)",
    },
    {
      field: "retention[].item_id",
      under: "kept",
      when: "eviction-choice",
      constraint: { kind: "nullable", of: { kind: "asker-item" } },
      reason:
        "which item a utility eviction retires is the least read, counting every reader's reads, so a co-member's read the writer may not see moves which item the writer may read is the victim; only such a victim is kept, its id one the writer may read (or null under the option), since an eviction whose victim is withheld from the writer (card TW11) is dropped for it in every mode, from the write's answer, the timeline, a sweep and the audit counts, the log keeping it; the retirement stands, so the writer learns which item it may read went from what it reads next; changing the choice would change a registered decision (the plan's rule 7), so it is a listed limit",
    },
    {
      field: "retention",
      under: "reworded",
      when: "eviction-choice",
      constraint: { kind: "array", max: 2, of: EVICTION_FULL },
      reason:
        "the evictions a write answers in a scope the writer may read, as core words them without the option (with the scope's count, the victim's reads, its seq and id); under the option the kept entry below applies",
    },
    {
      field: "retention",
      under: "kept",
      when: "eviction-choice",
      constraint: { kind: "array", max: 2, of: EVICTION },
      reason:
        "a budget counts every active item of its scope and class, an item withheld from the writer (card TW11) among them, so whether a write evicts, and so how many evictions it answers, moves with an item the writer may not read; counting only what the writer may read would change a registered decision, so it is a listed limit, each eviction worded without ids, counts or seqs under the option",
    },
    // Card GV31's fifth fix pass: protect_trusted's refusal counts an item withheld from the writer.
    ...["item", "event.decision", "event.reason", "event.policy_id", "event.item"].map(
      protectWithheld,
    ),
  ],
  checkWrite: [heldId("decision"), heldId("reason"), heldId("policy_id")],
  read: [
    seq,
    { field: "filtered", under: "removed", reason: READ_COUNTS },
    { field: "event.reason", under: "redacted", pattern: READ_COUNTS_PATTERN, reason: READ_COUNTS },
  ],
  readById: [seq],
  guard: [
    {
      field: "filtered",
      under: "removed",
      reason: `card GV1 counts here the items in the asker's reach that match and are removed by the filter; reach includes ${READ_COUNTS}`,
    },
    {
      field: "adoption.age_ms",
      under: "kept",
      constraint: {
        kind: "range",
        min: 0,
        max: Number.MAX_SAFE_INTEGER,
        step: 1000,
        why: "the last pass's age in whole seconds (packages/server/src/workspace.ts backgroundAdoption), never negative",
      },
      reason:
        "card GV1's follow-up: the background adoption's age in whole seconds, the same for every asker of the server at one moment; across many calls it can show roughly how long a pass over the store owner's scope takes, which grows with what the owner holds; it reveals no item and nothing finer than a second",
      unexercised:
        "the kit runs the adoption on its own clock, the same in both logs, so the age is answered and equal; it differs only through the real time a pass takes",
    },
    // Card GV7: the cut's counts. `fetched` counts every candidate the read
    // filter judged, refused ones in the asker's reach among them, as
    // `filtered` does; `ranked` counts the admitted ones ranked. The cut's
    // rule and stage without a deadline depend only on what the asker may
    // read (the fetch offers live items first: a cut means more live matches
    // than its limit); with one they depend on time, as every answer does
    // whose time grows with the log (card GV8's timing parity, not this
    // property), so the kit's deadline is never reached.
    {
      field: "cut.fetched",
      under: "removed",
      reason: `card GV7 counts here every candidate the guard's read filter judged, refused ones among them; reach includes ${READ_COUNTS}`,
      unexercised:
        "the kit's guards are never cut: its logs hold far fewer matches than the text index's fetch limit, and its one deadline is a minute",
    },
    {
      field: "cut.ranked",
      under: "removed",
      reason:
        "card GV7 counts here the admitted candidates a cut guard ranked: under a deadline that number depends on time, which grows with what the log holds; removed with the count beside it",
      unexercised:
        "the kit's guards are never cut: its logs hold far fewer matches than the text index's fetch limit, and its one deadline is a minute",
    },
    // Card GV40: the request field `candidates` adds no declared field. Each
    // proposed id names one item at most (its exact spelling, else lower
    // case, else upper case, among the items the asker may ask for by id;
    // card GV52's fix round 2), judged as POST /read/{that item's id} judges
    // it, so an id only
    // the other log holds is dropped as one neither holds, and the admitted
    // ids, their order, their scores (a rank among the admitted alone) and
    // the read event's counts are drawn from what the asker may read; the
    // kit's pairs propose hidden and missing ids beside readable ones and
    // the property holds untagged. What the property cannot see, the
    // retriever choosing the list, is in NONINTERFERENCE_LIMITS.
    // Card GV10: the request field `purpose`, here and on read and readById,
    // adds no declared field. It selects the asker's own clearance, a
    // function of the policy and the asker alone; an item above it is out of
    // the asker's reach (never a candidate, never counted, its id unknown),
    // so it is among what the asker may not read, which the pairs vary; and
    // the read event's reason names the purpose, the asker's own input.
    // Card GV34: the request field `audience` adds no declared field. The
    // server resolves its ids from the credentials it holds, never the log,
    // and refuses (400) one it cannot resolve in words that name no id, so the
    // refusal is the same in two logs; a resolved audience only narrows the
    // asker's reach (an item a member may not read is out of it, never a
    // candidate or counted), so what is answered is drawn from what the asker
    // may read; and the read event's reason, which the answer names by id
    // alone, records the audience's size and digest, the asker's own input.
  ],
  listScopes: [seq],
  explain: [
    {
      field: "counts",
      under: "nulled",
      reason: `the counts the asker's own read recorded: ${READ_COUNTS}`,
    },
    // Card GV18's fourth review: a rollup's number and file name count the
    // rollups before it, and a rollup that moves no read writes nothing.
    ...["rolled_up.rollup", "rolled_up.file"].map(
      (field): DisclosedField => ({
        field,
        under: "removed",
        reason:
          "a rolled-up read (card GV18) names its rollup by number and the rollup file by a name that carries the number; a rollup that moves no read writes nothing, so the number counts the earlier rollups that held some read, other actors' included, and two logs that agree on all the asker may read name different numbers when another actor read in a window where the asker did not; the option answers neither, and the operator finds the file by the read's seq or by the digest kept beside them",
        unexercised:
          "the kit's pairs never roll a read up (a cut is the operator's act, outside the route table); packages/server/test/rollup-disclosure.test.ts is the pair that does, with another actor's read rolled up in an earlier rollup, on both backends, with and without the option",
      }),
    ),
    // Card GV18's third review: a rolled-up read names its rollup file by sha256.
    {
      field: "rolled_up.sha256",
      under: "kept",
      constraint: { kind: "match", pattern: "[0-9a-f]{64}" },
      reason:
        "a rolled-up read (card GV18) names the rollup file that holds its rows by its sha256, and the file holds every read event of its seq range as the log kept it, other actors' reads and the asker's own out-of-reach count included, so two logs that agree on all the asker may read name files of different digests; the digest reveals nothing the asker can use, since the file also carries the operator's signed checkpoint and cannot be rebuilt without the operator's key and the other reads, and the operator needs it to find and check the file (engram log verify --segment), so it is kept, a 64-hex digest on each side",
      unexercised:
        "the kit's pairs never roll a read up (a cut is the operator's act, outside the route table); packages/server/test/rollup-disclosure.test.ts is the pair that does, on both backends, with and without the option",
    },
  ],
  explainAbsent: [],
  promote: [seq],
  approvals: [],
  approvalsBatch: [
    {
      ...seq,
      unexercised:
        "an event reaches the answer only through a planned request of an ingest batch of the asker's own staged rows (card TW24); the kit stages none",
    },
  ],
  approve: [seq],
  refuse: [seq],
  answerAsk: [seq],
  procedures: [],
  checkProcedure: [],
  admitProcedure: [seq],
  changeGrants: [seq],
  consent: [seq, declaredSeq],
  declareConsent: [seq, declaredSeq],
  withdrawConsent: [seq, declaredSeq, ...["request.plan", "event.reason"].map(planSeq)],
  seeConsent: [seq, declaredSeq, ...["request.plan", "event.reason"].map(planSeq)],
  withhold: [seq, setSeq],
  releaseWithhold: [seq, setSeq, ...["request.plan", "event.reason"].map(planSeq)],
  pause: [seq, setSeq],
  resume: [seq, setSeq, ...["request.plan", "event.reason"].map(planSeq)],
  withholds: [seq, setSeq],
  whoCanReadItem: [],
  whoCanRead: [],
  // Card GV31's sixth fix pass: a sweep leaves out what is withheld from its
  // sweeper (its events and lists), so an eviction channel moves nothing here.
  retain: [seq],
  events: [
    seq,
    seqAddressed("events"),
    {
      field: "preparing",
      under: "removed",
      reason:
        "says that the totals of an older log are still being made (card GV59d4), which depends on how long the whole log is, the events the asker may not see among them; the option takes the field out, and the answer is the same either way",
      unexercised:
        "the kit's logs begin with the tables, so no totals are ever still being made; events-page.test.ts reads the field and its removal",
    },
    {
      field: "events[].reason",
      under: "redacted",
      pattern: READ_COUNTS_PATTERN,
      reason: `the asker's own read events carry their counts: ${READ_COUNTS}`,
    },
    // A delegated act's record names the plan it was made on (card TW62).
    planSeq("events[].reason"),
    ...evictionEvents("events[]"),
  ],
  eventAttestations: [seq, seqAddressed("attestations")],
  scopeDiff: [seq, seqAddressed("**")],
  export: [
    seq,
    {
      field: "rows[].portability_reason",
      under: "redacted",
      pattern: " at seq \\d+",
      reason: `the class's reason names the seq of the event that says so (" at seq N"): ${SEQ}; the option takes that clause out of the words and keeps the rest`,
    },
    {
      field: "left_out[].reason",
      under: "redacted",
      pattern: " at seq \\d+",
      reason: `a row a portable export leaves out (card TW31, with explain) is given with its class's reason, which names the seq of the event that says so (" at seq N"): ${SEQ}; card GV31's third fix pass found it answered under the option once the kit wrote model content of the asker's own (a delegate key); the option takes the clause out`,
    },
  ],
  exportSubject: [
    seq,
    {
      field: "bundle.rows[].portability_reason",
      under: "redacted",
      pattern: " at seq \\d+",
      reason: `the class's reason names the seq of the event that says so (" at seq N"): ${SEQ}; the option takes that clause out of the words and keeps the rest`,
    },
    ...[
      "report.derived.withheld",
      "report.granted.withheld",
      "report.owned_elsewhere.withheld",
    ].map(
      (field): DisclosedField => ({
        field,
        under: "removed",
        reason:
          "card RD2's \"counted otherwise\": the report counts the items outside the bundle that the subject may not ask for by id, those whose lineage names the subject's items (derived), those whose grant to the subject has ended or does not admit it (granted) and those the subject owns in scopes not read, so another person's item built on the subject's, or a grant to the subject ended, moves a count the subject may not otherwise see; no decision reads it, so the option removes it, the named ids staying",
        ...(field.includes("owned_elsewhere")
          ? {
              unexercised:
                "an item the subject owns in a scope it does not read is made by the subject's own act (a write as a member who left, or a handover), never by another's alone, so no hidden act of the kit makes one",
            }
          : {}),
      }),
    ),
  ],
  erase: [
    seq,
    {
      field: "statement",
      under: "refused",
      when: "whole-log",
      reason:
        "a receipt's statement is signed evidence about the whole log by design: the chain head's size, hash and seq, the offboarding's seqs (begin_seq, report_seq) and a root over what was redacted, so every event anyone appends moves it; stripping fields from a signed statement would leave a receipt that cannot be verified, so the option refuses a request for one (400) and the operator takes it on the machine (engram erase --receipt)",
    },
    // Card GV10's fix pass: found by the kit once its draws changed.
    {
      field: "report.erased.events_redacted",
      under: "removed",
      reason:
        "an offboarding redacts every earlier event holding a copy of an erased item or lint evidence about one, others' events among them: a colleague's lint of an item built on the person's own (its lineage names them) records evidence the person may not read, and the count moves with it; the redaction itself is the erasure's and stays, the count is the operator's (engram erase prints it on the machine)",
    },
  ],
  // Card GV23's statistics (merged after GV31's second review).
  guardStats: [
    {
      field: "**",
      under: "refused",
      when: "whole-log",
      reason:
        "the whole response is the operator's: bucketed guard counts and stage times across all askers (guards, surfaces, warm histograms and percentiles, the first guard after start, guards that released nothing, the background adoption's passes and error class, the service level rows derived from them, the app's start), never an exact time, an actor, a scope or an item; a reader polling between guards learns each guard's buckets and roughly when it ran, so card GV23 trusts a stats reader as a reader of the decision export, answers in process, under the waiver and to the actors --stats-reader names, and refuses everyone else alike with one constant 403; under the option no asker is given it, so every request is refused (400) and the operator reads it from a server without the option; the decision export holds each guard's times and decision, never a guard refused before it was decided (card GV22), whose count engram serve and engram mcp --http say on stderr each minute it moves",
    },
  ],
  // Card GV24: view as answers inside the viewer's own read, names its
  // event by id alone, and carries no count.
  guardViewAs: [],
  // Card GV24: the withheld-recall counts are every asker's guards.
  guardWithheld: [
    {
      field: "**",
      under: "refused",
      when: "whole-log",
      reason:
        "the counts are every asker's guards by purpose (how many, how many found nothing) and the policy's cut per purpose and category over every active item, the operator's as card GV23's statistics are: answered in process, under the waiver and to the actors --stats-reader names, never an item, actor or scope, and no count below the minimum; but a count of every asker's guards moves with acts the asker may not see, so under the option every request is refused (400) and the operator reads them from a server without the option",
    },
  ],
  auditExport: [
    seq,
    {
      field: "statement.subject[].digest",
      under: "removed",
      reason:
        "the statement's subject digest is the chain head's link, a hash over every event of the log, so it changes with each event anyone appends; the option leaves the subject's name (the log's id) and removes its digest, so a statement served under it is not verifiable against the log: the operator takes that one on the machine (engram audit export)",
    },
    {
      field: "statement.predicate.log.head",
      under: "removed",
      reason:
        "the chain head's size, hash and seq count and hash every event of the log, the asker's or not",
    },
    {
      field: "statement.predicate.log.checkpoint",
      under: "removed",
      reason:
        "the latest checkpoint's size and root count and hash the log as it stood when the operator signed it, every event included",
    },
    {
      field: "statement.predicate.log.head_signed",
      under: "removed",
      reason:
        "whether a signed checkpoint is at the head says whether anyone appended an event since the operator signed",
    },
    // Card GV31's sixth fix pass: a viewer's counts are its timeline's, and an
    // eviction channel moves which of its own events there are.
    ...(
      [
        ["statement.predicate.by_decision", BY_DECISION],
        ["statement.predicate.by_op", { kind: "record", key: "[a-z_]{1,24}", of: BY_DECISION }],
        [
          "statement.predicate.by_rule",
          { kind: "record", key: `(?:${POLICY_ID}|other)`, of: BY_DECISION },
        ],
      ] as const
    ).map(
      ([field, constraint]): DisclosedField => ({
        field,
        under: "kept",
        when: "eviction-choice",
        constraint,
        reason:
          "a viewer's statement counts exactly the events its timeline shows (visible.ts shownInLogOrder, card GV31's sixth fix pass), so an event of an item withheld from it is counted nowhere; an eviction channel (whether a write evicts, or protect_trusted refuses it, counting an item withheld from the writer) moves which of the viewer's own events there are, so the counts by decision, operation and rule move with it; the decisions are registered, so they stay, each count a whole number",
      }),
    ),
    {
      field: "statement.predicate.notes",
      under: "reworded",
      constraint: {
        kind: "array",
        max: 8,
        of: {
          kind: "enum",
          values: [
            // Every note a served statement may carry, with the option or
            // without, so the reworded entry accepts no other text.
            ...Object.values(AUDIT_NOTES),
            AUDIT_OPTION_NOTE,
          ],
        },
      },
      reason:
        "a statement's notes say whether a signed checkpoint is at the head (core adds the unsigned note when none is), so an event anyone appends after the operator signs adds a note, which card GV31's third fix pass found once the kit signed its checkpoint; under the option the route leaves out the notes naming the head and adds one saying what is not answered, each note one of a fixed list",
    },
    {
      field: "statement.predicate.events.first_seq",
      under: "removed",
      reason: `the first counted event's seq: ${SEQ}`,
    },
    {
      field: "statement.predicate.events.last_seq",
      under: "removed",
      reason: `the last counted event's seq: ${SEQ}`,
    },
  ],
  policy: [],
  policyTest: [],
  policyDiff: [],
  // Card GV32b: the recorded changes' and the policy head's seqs. An
  // auditor is shown every actor's membership changes, which is what being
  // in the audit scope means; anyone else only its own, made by the files
  // the operator edits, never by another actor's act.
  policyHistory: [
    {
      ...seq,
      unexercised:
        "a governance change is recorded by a process's start or a reread of the operator's files, never by an actor's act, so the changes the kit's asker is shown are in the shared history, before any hidden operation, and their seqs are equal in both logs (the hidden ones, of another actor's memberships under the asker's own id as recorder, are in no answer to it); on a live server a reread after others' acts places a change's seq after them",
    },
  ],
  lint: [seq],
  findings: [seq],
  resolveFinding: [seq],
  sources: [],
  lineage: [seq],
  conflicts: [
    {
      ...seq,
      unexercised:
        "the conflict the kit lists is the shared history's, its finding's seq the same in both logs; a conflict found after a hidden act needs the model-based lints (card L3), which the kit does not call",
    },
  ],
  resolveConflict: [seq],
  simulate: [],
  distill: [],
  supersede: [seq],
  twinProfile: [seq],
  twinAsk: [seq],
  twinAnswerEvidence: [],
  // The answer names its event by id (event_id) and carries no seq.
  twinAnswer: [],
  twinHoldMarks: [setSeq, planSeq("marks[].plan")],
  twinHoldMark: [seq, setSeq, planSeq("mark.plan")],
  twinHoldUnmark: [
    seq,
    setSeq,
    ...["mark.plan", "request.plan", "event.reason", "message"].map(planSeq),
  ],
  twinHeld: [],
  twinHeldRelease: [seq],
  twinHeldEdit: [seq],
  twinDelivered: [],
  twinDisclosures: [],
  twinAskPerson: [seq],
  twinAsks: [],
  twinInterview: [seq],
  twinInterviewAnswer: [seq],
  twinFact: [seq],
  twinGrantFacet: [
    {
      ...seq,
      unexercised:
        "the act's entries name events by id; an event is answered only in `stopped`, when a store failure stops the act, which the kit's fake store never does",
    },
  ],
  twinConfirm: [seq],
  twinConfirmCheck: [],
  twinVoice: [],
  twinVoiceWrite: [seq],
  twinVoiceLock: [seq],
  twinVoiceSeen: [seq],
  twinVoicePrompt: [],
  twinVoiceLabel: [seq],
  twinVoiceLabelHidden: [seq],
  actsPlan: [planSeq("plan")],
  // A notice of a delegated act names the plan it was made on (card TW62).
  notices: [seq, planSeq("notices[].plan")],
  seeNotice: [seq],
  importAsPerson: [seq],
  recordKey: [seq],
  bypass: [seq],
  viewer: [],
  health: [],
};

/**
 * What does not work under the option (card GV31's fix pass), as ADR 0047's
 * amendment, `engram doctor --disclosure` and AGENTS.md say it.
 */
export const NONINTERFERENCE_LIMITS: readonly string[] = [
  "a served audit statement carries no chain head or subject digest, so it cannot be verified against the log; the operator takes the verifiable one on the machine (engram audit export)",
  "a page or filter by seq (events after, attestations after or seqs) and a scope diff point given as a seq are refused (400); page with after_id and filter with event_ids",
  "no answer carries an event's seq: the inspector's and the terminal interface's seq columns show a dash, and opening an event by its seq from a write's answer selects none",
  "a read's candidate and filtered counts, and the memory tag's filtered attribute, are not answered",
  'a person act\'s plan names its row by id alone (no "set at seq" or "declared at seq" clause), so a plan worded before the option was turned on is stale and its act refused: ask for a fresh plan',
  "typed clients generated from the route schemas read the removed fields as present; the answer's own schema is each route's x-engram-noninterference",
  "engram mcp --tools c7, a registered condition whose memory tag writes the read's filtered count, refuses the option",
  "engram mcp --noninterference refuses the tools that answer from the whole log (engram_log_verify, its projection check included, engram_log_checkpoint, engram_log_rollup, engram_log_seal and engram_log_rebuild, engram_audit_verify, engram_verify_receipt, engram_operator_key_rotate, engram_audit_export with viewer whole_log, and memory_erase with a receipt), each with a next line: the operator runs their commands on the machine",
  "an erasure's signed receipt is refused (400) over POST /erase, as by memory_erase: it is signed evidence about the whole log (its chain head, the offboarding's seqs and a root over what was redacted); the operator takes it on the machine (engram erase --receipt)",
  "a budget eviction in a scope the writer may read: which item utility retires counts every reader's reads, so a co-member's read moves it, and a budget counts an item withheld from the writer, so whether a write evicts, whether protect_trusted refuses it and whether a sweep retires something move with it; the decisions stand (registered), each reason worded without ids, counts or seqs, the victim's id answered null, and an item withheld from the asker named by no answer or event (in every mode)",
  "POST /guard/stats (card GV23, engram guard stats, memory_guard_stats) is refused (400) to every caller: its histograms count every asker's guards; the operator reads them from a server without the option (engram guard stats); a guard's times and decisions are also in the decision export, but a guard admission control refused (card GV22) is in neither the log nor the export, so engram serve and engram mcp --http say its count on stderr each minute it moves",
  "POST /guard/withheld (card GV24, memory_withheld_counts, the console's withheld-recall panel) is refused (400) to every caller: it counts every asker's guards by purpose; the operator reads it from a server without the option, and the console says the panel is not answered",
  "a served audit statement's notes leave out the two that speak of the chain head and say instead that it is not answered; a subject access report's note says the items out of the subject's reach are not counted",
  "GET /viewer answers noninterference true, the signal a client reads to say a field is not answered; the inspector does, the MCP export and audit tools do, and the terminal interface, which does not ask, words a read's missing counts so they are true either way",
  "under it engram_doctor answers the declared list and these limits alone, engram_audit_ropa the policy's fields without counts, engram_key_list this principal's own keys, and engram_key_revoke refuses another's key as one the key file never held",
  "engram_discover still counts harness memory files on this machine (paths, sizes and times, never the log), which no act in the log moves",
  "admission control's refusals (card GV22, engram serve and engram mcp --http): a guard refused because the server's queue of guards is full, or because it waited past its bound, and what the wait leaves of a guard's own deadline, depend on how many guards other askers have in flight, not on what the log holds, so they are outside the property as a deadline's cut is (card GV7); the option leaves them on, since they refuse whole calls and release nothing; the per-actor rate depends on the asker's own guards alone, and whether an API key this process has not yet verified is answered 429, and the wait it is told, depend on the wrong keys counted for its key id and its client address, whoever sent them, and on how many new keys, right or wrong, others have in the line to be checked: never on anything the log holds, nor on whether the key id exists",
  "a guard given candidates (card GV40, POST /guard's candidates, memory_guard's, the kit's recall): the plane answers one list of ids alike in two logs that agree on what the asker may read, but the list is the external retriever's, which has seen items the asker may not read, so which ids and how many reach the guard, and the guard's time over them, depend on those items: the composed system is outside the property and outside timing parity (card GV8), and the retriever must run inside the organisation's own trust boundary",
];

/**
 * A served audit statement's notes under the option: the two that speak of
 * the head (whether a signed checkpoint is at it, which an event anyone
 * appends changes; how it is named, which the option no longer answers)
 * left out, and the option's own note added.
 */
export function auditNotesUnderOption(notes: readonly string[]): string[] {
  const head = new Set<string>([AUDIT_NOTES.unsigned, AUDIT_NOTES.root]);
  return [...notes.filter((n) => !head.has(n)), AUDIT_OPTION_NOTE];
}

/**
 * A subject access report's notes under the option (card GV31's third fix
 * pass): the note that says items out of the subject's reach are counted is
 * reworded, since the option answers no such count, so the report says
 * nothing untrue of itself.
 */
export function subjectNotesUnderOption(notes: readonly string[]): string[] {
  return notes.map((n) =>
    n.includes("and counted otherwise")
      ? "items outside the bundle (derived from it, owned in scopes not read, granted to the subject) are named only where the subject may ask for them by id; under responses.noninterference (card GV31) the others are not counted, since how many there are depends on what the subject may not read"
      : n,
  );
}

/** The declared list flattened, in route order. */
export const DISCLOSURES: readonly Disclosure[] = Object.entries(DISCLOSURE).flatMap(
  ([route, fields]) => fields.map((f) => ({ route, ...f })),
);

/** The routes of `ids` with no entry, and the entries naming no route of `ids`. */
export function disclosureCoverage(ids: readonly string[]) {
  const known = new Set(ids);
  return {
    missing: ids.filter((id) => !Object.hasOwn(DISCLOSURE, id)),
    stale: Object.keys(DISCLOSURE).filter((id) => !known.has(id)),
  };
}

/** Whether `pattern` covers the field at `path` (the field itself or one under it). */
export function covers(pattern: string, path: string): boolean {
  const p = pattern.split(".");
  const q = path.split(".");
  const match = (i: number, j: number): boolean => {
    if (i === p.length) return true;
    if (j === q.length) return false;
    if (p[i] === "**") return match(i + 1, j) || match(i, j + 1);
    return (p[i] === "*" || p[i] === q[j]) && match(i + 1, j + 1);
  };
  return match(0, 0);
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** `value` with the field at `pattern` removed wherever it occurs; a new value, the old one untouched. */
export function withoutField(value: unknown, pattern: string): unknown {
  return mapField(value, pattern, () => undefined);
}

/**
 * `value` with `change` applied to the field at `pattern` wherever it occurs
 * (undefined removes it); a new value, the old one untouched.
 */
export function mapField(
  value: unknown,
  pattern: string,
  change: (field: unknown) => unknown,
): unknown {
  const walk = (v: unknown, segs: readonly string[]): unknown => {
    if (segs.length === 0) return change(v);
    const [head, ...rest] = segs as [string, ...string[]];
    if (head === "**") {
      // Here, or any depth below.
      const here = walk(v, rest);
      if (Array.isArray(here)) return here.map((x) => walk(x, segs));
      if (isObject(here))
        return Object.fromEntries(Object.entries(here).map(([k, x]) => [k, walk(x, segs)]));
      return here;
    }
    if (!isObject(v)) return v;
    const array = head.endsWith("[]");
    const key = array ? head.slice(0, -2) : head;
    const keys = key === "*" ? Object.keys(v) : Object.hasOwn(v, key) ? [key] : [];
    const out: Record<string, unknown> = { ...v };
    for (const k of keys) {
      const x = v[k];
      const next =
        array && Array.isArray(x)
          ? x.map((e) => walk(e, rest))
          : rest.length === 0
            ? change(x)
            : walk(x, rest);
      if (next === undefined) delete out[k];
      else out[k] = next;
    }
    return out;
  };
  return walk(value, pattern.split("."));
}

/**
 * A route's answer as the option `responses.noninterference` gives it: every
 * field its entries mark `removed` taken out, and every `redacted` text with
 * its pattern taken out of it. An entry limited by `when` is declared for
 * that kind of request only, but the server cannot tell the kind, so the
 * option changes the field on every answer of the route.
 */
export function noninterferent(route: string, answer: unknown): unknown {
  let out = answer;
  for (const f of DISCLOSURE[route] ?? []) {
    if (f.under === "removed") out = withoutField(out, f.field);
    else if (f.under === "nulled") out = mapField(out, f.field, () => null);
    else if ((f.under === "redacted" || f.under === "reworded") && f.pattern !== undefined) {
      const re = new RegExp(f.pattern, "g");
      out = mapField(out, f.field, (text) =>
        typeof text === "string" ? text.replace(re, "") : text,
      );
    }
  }
  return out;
}

/**
 * The request fields that name a position of the log, by route: what a
 * `seq-addressed` request is (an `after`, `before` or `seqs` filter, a diff point
 * given as a seq).
 */
const SEQ_ADDRESSED: Readonly<
  Record<string, (body: Record<string, unknown>) => string | undefined>
> = {
  events: (b) => (b.after !== undefined ? "after" : b.before !== undefined ? "before" : undefined),
  eventAttestations: (b) =>
    b.after !== undefined ? "after" : b.seqs !== undefined ? "seqs" : undefined,
  scopeDiff: (b) =>
    [b.from, b.to].some((p) => typeof p === "object" && p !== null && "seq" in p)
      ? "a diff point given as a seq"
      : undefined,
};

/**
 * The request fields that ask for a statement about the whole log, by route:
 * an erasure's receipt (card GV31's third fix pass).
 */
const WHOLE_LOG: Readonly<Record<string, (body: Record<string, unknown>) => string | undefined>> = {
  erase: (b) => (b.receipt === true ? "a signed erasure receipt" : undefined),
  // Card GV23's statistics: every asker's guards since the server started.
  guardStats: () => "the guard statistics of every asker since this server started",
  // Card GV24's withheld-recall counts: every asker's guards by purpose.
  guardWithheld: () => "the withheld-recall counts of every asker's guards",
};

/** Where the operator takes what a whole-log request asks for, by route. */
const WHOLE_LOG_ELSEWHERE: Readonly<Record<string, string>> = {
  erase: "the operator takes it on the machine (engram erase --receipt)",
  guardStats:
    "the operator reads them from a server without the option (engram guard stats), each guard's times and decision from the decision export (engram serve --otlp or --export-jsonl), and the guards admission control refused from the server's stderr",
  guardWithheld:
    "the operator reads them from a server without the option (memory_withheld_counts)",
};

/** The kind of `body`'s request on `route`: whether it names a position of the log, or asks for a statement of the whole log. */
export function requestKind(route: string, body: unknown): When | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const b = body as Record<string, unknown>;
  if (SEQ_ADDRESSED[route]?.(b) !== undefined) return "seq-addressed";
  if (WHOLE_LOG[route]?.(b) !== undefined) return "whole-log";
  return undefined;
}

/**
 * Why the option refuses `body` on `route`, or undefined: a request naming a
 * position of the log, which the option gives no asker, is refused (400)
 * before the route runs, so it answers alike whatever others appended.
 */
export function noninterferenceRefusal(route: string, body: unknown): string | undefined {
  const kind = requestKind(route, body);
  if (kind === undefined) return undefined;
  if (!(DISCLOSURE[route] ?? []).some((f) => f.under === "refused" && f.when === kind))
    return undefined;
  if (kind === "whole-log") {
    const what =
      WHOLE_LOG[route]?.(body as Record<string, unknown>) ?? "a statement of the whole log";
    return `this server answers under responses.noninterference (engram serve --noninterference), and ${what} depends on the whole log, which no asker is given here; ${WHOLE_LOG_ELSEWHERE[route] ?? "the operator takes it on the machine"}`;
  }
  const what = SEQ_ADDRESSED[route]?.(body as Record<string, unknown>) ?? "a seq";
  return `this server answers under responses.noninterference (engram serve --noninterference), which gives no asker a position of the log, so a request naming one (${what}) is refused; ask without it`;
}

const UNDER_TEXT: Record<Under, string> = {
  removed: "removed under --noninterference",
  redacted: "redacted under --noninterference",
  nulled: "answered null under --noninterference",
  kept: "kept",
  refused: "refused under --noninterference",
  reworded: "worded without it by core under --noninterference",
};

/** The list as `engram doctor --disclosure` prints it: one line per entry, and a line per route with none. */
export function disclosureLines(): string[] {
  return Object.entries(DISCLOSURE).flatMap(([route, fields]) =>
    fields.length === 0
      ? [`${route}: nothing declared; answers alike whatever the asker may not read`]
      : fields.map(
          (f) =>
            `${route} ${f.field}${f.when === undefined ? "" : ` (${f.when})`}: ${UNDER_TEXT[f.under]}${f.under === "kept" && f.pattern !== undefined ? `, only /${f.pattern}/ may differ` : ""}; ${f.reason}${f.unexercised === undefined ? "" : `; no pair of the property reaches it: ${f.unexercised}`}`,
        ),
  );
}
