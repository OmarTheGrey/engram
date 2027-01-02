// The Plane interface (docs/architecture.md, "Interfaces"). Every read and
// write to a store crosses it (AGENTS.md rule 2). It is asynchronous because
// adapters are. Every method is declared (card E0.3).
//
// `createPlane` is the real plane: the write gate (card E2.3, plane/write.ts),
// the read filter and explanations (card E2.2, plane/read.ts), both deciding
// through the pure evaluator in policy/evaluate.ts, retention (card E2.4,
// plane/retention.ts) through policy/retention.ts, and promotion (card E2.5,
// plane/promote.ts) through policy/promotion.ts, the deterministic lints
// (card L1, plane/lint.ts) through lint/det.ts, and the simulator (card
// E8.9, plane/simulate.ts) over all of them, and grant changes (card E9.4,
// plane/grants.ts) through policy/grants.ts, and the by-id read and the
// scope list (card E8.14, plane/read.ts and plane/scopes.ts) through the read
// filter, and why an item is not in a read (card E2.17,
// plane/explain-absent.ts) from the read's own predicates, and the person's
// confirmation of a guess (card TW8, plane/confirm.ts) through
// policy/confirm.ts and the write gate. Methods whose cards have
// not landed reject with NotImplementedYet, naming the card that implements them.

import type { Actor } from "./actor.ts";
import type { Adapter } from "./adapter.ts";
import { policySha256 } from "./audit/ropa.ts";
import type { DigestKeyring } from "./crypto/digest-key.ts";
import type { KeyProvider } from "./crypto/keys.ts";
import { prepareSealing } from "./crypto/sealed.ts";
import type { Db } from "./db/db.ts";
import { inLanding } from "./db/unavailable.ts";
import type { ReplayEvidence } from "./distill/validate.ts";
import type { DistillMethod, Session } from "./distill.ts";
import { allEvents } from "./events.ts";
import type { ModelLintSetup } from "./lint/model.ts";
import type { NliLintSetup } from "./lint/nli.ts";
import { withPolicyStamp } from "./policy-stamp.ts";
import { inReasonContext } from "./reason-context.ts";

export {
  ADOPT_ERASED_ID,
  ADOPT_REKEYED_ID,
  ADOPT_RETRACT_ID,
  type AdoptOptions,
  type AdoptReport,
  adoptStoreItems,
  type RefusedRecord,
  rememberStore,
} from "./plane/adopt.ts";
export { refusedWords } from "./plane/refused.ts";

import type { StoreView } from "./plane/store-marks.ts";

export {
  CHECKUP_UNITS,
  missedEdits,
  STORE_MARKS_TABLE,
  type StoreCheckup,
  type StoreView,
  storeMarksTable,
  WHOLE_AFTER_MS,
  type WholeCheck,
} from "./plane/store-marks.ts";

import {
  type ExpiryReport,
  expireRequests,
  type QueuedRequest,
  approvals as queuedRequests,
  refuse,
} from "./plane/approvals.ts";
import {
  type AskActOptions,
  type AskAnswer,
  type AskAnswered,
  type AskOpened,
  type AskStatus,
  answerAsk,
  askPerson,
  asksOf,
} from "./plane/ask.ts";
import { recordBypass } from "./plane/bypass.ts";
import { type Confirmed, type ConfirmOptions, checkConfirm, confirm } from "./plane/confirm.ts";
import {
  type ConsentChange,
  type ConsentList,
  type DeclareOptions,
  declareConsent,
  listConsent,
  seeConsent,
  withdrawConsent,
} from "./plane/consent.ts";
import {
  type AbsenceExplanation,
  type AbsenceOptions,
  explainAbsent,
} from "./plane/explain-absent.ts";
import { type ExportResult, exportBundle } from "./plane/export.ts";
import { changeGrants, type GrantChangeOptions } from "./plane/grants.ts";

export type { GrantChangeOptions } from "./plane/grants.ts";

import { type LintOptions, type LintReport, lint } from "./plane/lint.ts";
import { promote } from "./plane/promote.ts";
import { filteredRead, readOne, storedExplanations } from "./plane/read.ts";
import type { BundleOptions } from "./portable.ts";

export { accessTime } from "./plane/read.ts";

import { type CommitBatch, checkBatch } from "./plane/batch.ts";
import { type DecidedGuard, type GuardQuery, type GuardResult, guard } from "./plane/guard.ts";
import { type ViewAsQuery, type ViewAsResult, viewAs } from "./plane/view-as.ts";

export {
  BATCH_SIZE_DEFAULT,
  BATCH_SIZE_MAX,
  BATCH_WAIT_DEFAULT_MS,
  BATCH_WAIT_MAX_MS,
  type BatchStats,
  batchStats,
  type CommitBatch,
  checkBatch,
} from "./plane/batch.ts";
export {
  audienceDigest,
  type DecidedGuard,
  GUARD_AUDIENCE_MAX,
  GUARD_CANDIDATES_MAX,
  GUARD_CAP_ID,
  GUARD_CONNECTION_LOST_ID,
  GUARD_DEADLINE_ID,
  GUARD_DEADLINE_MAX_MS,
  GUARD_FETCH_LIMIT_ID,
  GUARD_K_DEFAULT,
  GUARD_K_MAX,
  GUARD_OVERLOADED_ID,
  GUARD_RATE_ID,
  GUARD_STAGES,
  type GuardAudience,
  type GuardCut,
  type GuardQuery,
  type GuardResult,
  type GuardStage,
  type GuardTimings,
  refusedGuard,
} from "./plane/guard.ts";
export { type PrincipalStats, principalStats } from "./plane/principal.ts";
export {
  countShown,
  guardTallies,
  type TimelineAnswer,
  type TimelineCount,
  type TimelineCounts,
  type TimelineEntry,
  type TimelineFilter,
  type TimelineQuery,
  timeline,
} from "./plane/timeline.ts";
export {
  fillOnOpen,
  fillStep,
  startTimelineFill,
  type TimelineFill,
} from "./plane/timeline-fill.ts";
export {
  clearTimeline,
  type FillOptions,
  fillTimeline,
  type TimelineGap,
  timelineGap,
} from "./plane/timeline-table.ts";
export {
  type NamedDecision,
  type ViewAsQuery,
  type ViewAsResult,
  type ViewAsRow,
  viewAsRows,
} from "./plane/view-as.ts";
export {
  type GuardTally,
  tallyGuards,
  WITHHELD_MINIMUM,
  WITHHELD_STEP,
  type WithheldCounts,
  type WithheldInput,
  type WithheldRow,
  withheldCounts,
} from "./plane/withheld-counts.ts";

import { listNotices, type NoticeList, type NoticeSeen, seeNotice } from "./plane/notices.ts";
import {
  importAsPerson,
  type KeyLookup,
  type KeyMinted,
  type KeyRecorded,
  type PlannedAct,
  type PlanRequest,
  planPersonAct,
  recordKey,
} from "./plane/person-acts.ts";
import { retain } from "./plane/retention.ts";
import { type RevalidateOptions, type RevalidationResult, revalidate } from "./plane/revalidate.ts";
import { listScopes, type ScopeList } from "./plane/scopes.ts";
import { simulate } from "./plane/simulate.ts";
import {
  hideVoiceLabel,
  lockVoice,
  seeVoiceNotice,
  type VoiceLockChange,
  type VoiceLockOptions,
  type VoiceLockState,
  voiceLockState,
  voicePaths,
} from "./plane/voice.ts";
import type { WhoCanReadAnswer } from "./plane/who-can-read.ts";
import { whoCanRead, whoCanReadItem } from "./plane/who-can-read.ts";
import {
  listWithholds,
  type PauseOptions,
  pause,
  release,
  resume,
  type WithholdChange,
  type WithholdList,
  type WithholdOptions,
  type WithholdRequest,
  withhold,
} from "./plane/withhold.ts";
import { checkWrite, gatedWrite } from "./plane/write.ts";
import type { OptOut } from "./policy/consent.ts";
import type { GrantChange } from "./policy/grants.ts";
import type { Delegation } from "./policy/person-acts.ts";
import type { Explanation, MemoryEvent, MemoryItem, Policy } from "./schema.ts";
import type { SimReport, Workload } from "./simulate.ts";

export {
  type Actor,
  ActorShape,
  ExplainDeniedError,
  InvalidCallError,
  UnknownReadError,
} from "./actor.ts";
export {
  APPROVAL_EXPIRED_ID,
  APPROVAL_MEMBERSHIP_ID,
  APPROVAL_NO_REQUEST_ID,
  APPROVAL_OFF_ID,
  APPROVAL_REFUSED_ID,
  APPROVAL_ROUTE_ID,
  APPROVAL_STALE_ID,
  type ApprovalRequest,
  approvalQueue,
  type ExpiryReport,
  type QueuedRequest,
  type RequestState,
} from "./plane/approvals.ts";
export {
  ANSWER_REF,
  ANSWERS_MARK,
  ASK_ANSWER_SECONDS,
  ASK_ANSWERED_ID,
  ASK_DELEGATED_ID,
  ASK_LIMIT_ID,
  ASK_NOTE_MAX,
  ASK_OPEN_ID,
  ASK_OPEN_LIMIT,
  ASK_PROMOTE_ID,
  ASK_QUESTION_MAX,
  ASK_REF,
  ASK_SOURCE_ID,
  ASK_UNKNOWN_ID,
  ASK_WRITE_ID,
  type AskActOptions,
  type AskAnswer,
  type AskAnswered,
  type AskOpened,
  type AskOutcome,
  type AskStatus,
  answerIn,
  askOpening,
  askRefusal,
  isAsk,
  openAsks,
  replyIn,
} from "./plane/ask.ts";
export {
  type BeforeRead,
  type BeforeReadReport,
  type ReadStore,
  syncBeforeRead,
} from "./plane/before-read.ts";
export {
  BYPASS_ID,
  BYPASS_PATH_ID,
  BYPASS_RESULT_ID,
  BYPASS_UNREAD_ID,
  bypassAttempt,
  ENGRAM_FILES,
  ENGRAM_FILES_CLAUSE,
  MAX_ATTEMPT_LENGTH,
} from "./plane/bypass.ts";
export {
  ADOPT_NARROWED_ID,
  ADOPT_WITHDRAWN_ID,
  type Basis,
  basisNow,
  ERASING_ID,
  erasureBegunSince,
  erasureOpen,
  lastErasure,
  logHead,
  staleness,
  touchedSince,
} from "./plane/commit.ts";
export {
  CONSENT_TABLE,
  type ConsentChange,
  type ConsentList,
  consentTable,
  type DeclaredReading,
  type DeclareOptions,
  declaredLookup,
  declaredRows,
  type ListedOptOut,
  type PolicyOptOut,
} from "./plane/consent.ts";
export {
  ABSENCE_STAGES,
  ABSENT_MATCH_ID,
  ABSENT_RANK_CUT_ID,
  AbsenceExplanation,
  absenceRefusal,
  type ReadOutcome,
  type ReadStage,
  readOutcomes,
} from "./plane/explain-absent.ts";
export {
  LINT_MEMBERSHIP_ID,
  LINT_RUN_ID,
  type LintOptions,
  type LintReach,
  type LintReport,
  lintRunIds,
  lintRunReason,
  planModelLints,
} from "./plane/lint.ts";
export {
  type DeletionReport,
  HANDOVER_CONFLICT_ID,
  HANDOVER_ID,
  NOT_HANDED_OVER_ID,
  OFFBOARD_BEGIN_ID,
  OFFBOARD_MEMBERSHIP_ID,
  OFFBOARD_REPORT_ID,
  OFFBOARD_SWEPT_ID,
  type OffboardRequest,
  offboard,
  REDACTED,
  UnreportedErasureError,
} from "./plane/offboard.ts";
export {
  actsAs,
  type ContentMaker,
  classOf,
  classReason,
  contentOrigin,
  type ImportMark,
  importMark,
  isAdoptionEvent,
  itemOrigins,
  makerOf,
  markedRef,
  type OriginLookup,
  originOf,
  PORTABILITY_CLASSES,
  PORTABILITY_MARK,
  PortabilityClass,
  portabilityClass,
} from "./plane/origins.ts";
export { PROMOTE_CONFLICT_ID } from "./plane/promote.ts";
export { inWriteQueue, NestedWriteQueueError } from "./plane/queue.ts";
export {
  formatReadReason,
  type GuardMark,
  OUT_OF_REACH_WITHHELD,
  parseReadReason,
  ReadCounts,
  readAskedOf,
  readByIdTarget,
  readCounts,
  readerCounts,
  readGuard,
  readNarrowedBy,
  readPurpose,
  readValidAt,
  readViewedAs,
  shownReadReason,
  type Viewing,
} from "./plane/read-reason.ts";
export { enforceBudget, retentionUsage } from "./plane/retention.ts";
export {
  formatScopeListReason,
  SCOPE_LIST_PREFIX,
  type ScopeAccess,
  type ScopeList,
  type VisibleScope,
} from "./plane/scopes.ts";
export { checkWorkload, replayWorkload, runWorkload, SIMULATION_STORE } from "./plane/simulate.ts";
export {
  hideVoiceLabel,
  lockVoice,
  readVoice,
  seeVoiceNotice,
  type VoiceEntry,
  type VoiceLockChange,
  type VoiceLockOptions,
  type VoiceLockState,
  type VoiceRead,
  type VoiceWriteRequest,
  type VoiceWritten,
  viaVoicePath,
  voiceLockState,
  voicePaths,
  writeVoice,
} from "./plane/voice.ts";
export { VOICE_LOCK_TABLE, voiceLockRow } from "./plane/voice-lock-table.ts";
export {
  itemReaders,
  itemRefusal,
  ReaderEntry,
  scopeReaders,
  WhoCanReadAnswer,
  whoCanReadAs,
  whoCanReadItemAs,
} from "./plane/who-can-read.ts";
export { heldRows, withholdLookup } from "./plane/withheld.ts";
export type {
  ListedWithhold,
  PauseOptions,
  WithholdChange,
  WithholdList,
  WithholdOptions,
  WithholdRequest,
} from "./plane/withhold.ts";
export {
  WITHHOLD_TABLE,
  withholdRows,
} from "./plane/withhold-table.ts";
export {
  ADOPT_SEALED_ID,
  retiredContent,
  SHREDDED_SCOPE_ID,
  WRITE_CONFLICT_ID,
  WRITE_ERASED_ID,
} from "./plane/write.ts";

export interface ReadQuery {
  text?: string;
  /**
   * The read's time: its event's `ts`, and the time status, ttl, grant expiry
   * and scoring are judged at; injected, never read from a clock. A surface
   * passes its own clock here (card RV5, finding RV-SRF-2).
   */
  at: string;
  /**
   * The time validity windows are judged at, when the reader asks what was
   * true at another time; `at` when absent. It changes nothing else: what
   * grants and ttls have closed at `at` stays closed. Recorded in the read
   * event's reason (readValidAt), since the event has no field for it.
   */
  valid_at?: string;
  /**
   * Narrows the read (card TW6, the twin's reads): absent, the read is byte
   * for byte what it was before the option existed. Present, the read's
   * candidates are only the items reachable as before that also match it,
   * judged where the read filter decides and before ranking, so an item it
   * narrows out is neither returned, explained, counted in the reason nor
   * counted for utility; and an item the reader reaches only through a
   * grant the read filter does not admit (an expired grant, a grant of
   * another class) is dropped before counting, as a by-id read drops it
   * (ADR 0047's amendment of card TW6), so the reader's answer and its read
   * event are the same whether such items exist or not. The event's reason
   * ends with `; narrowed by <what>`, naming which parts were given, never
   * a scope, an owner or content.
   */
  within?: ReadWithin;
  /**
   * Why the read is made (card GV10): one of the policy's `purposes.list`,
   * refused with InvalidCallError otherwise (and under a policy without the
   * list). It selects the reader's clearance entries for that purpose, and a
   * purpose's reach caps them (policy/clearance.ts); it can only lower what
   * the reader reaches. Recorded in the read event's reason (`; purpose
   * <p>`). Absent: the clearance of a read declaring none, and the read is
   * byte for byte what it was before the card.
   */
  purpose?: string;
  /**
   * The store as the adoption before this read found it (card GV59d3,
   * syncBeforeRead's `view`), so the read's text is matched without reading
   * the store again. It changes no answer; absent, or of another store, the
   * read looks at the store itself.
   */
  store?: StoreView;
}

/**
 * What a narrowed read keeps (ReadQuery.within). An item matches when its
 * scope is one of `scopes` or its owner is `owner` (at least one of the two
 * is given), and, when `classes` is given, its class is one of them.
 */
export interface ReadWithin {
  scopes?: readonly string[];
  owner?: string;
  classes?: readonly ("episodic" | "semantic" | "procedural")[];
  /**
   * Also answer, for each returned item, how its current content came into
   * the plane (ReadResult.origins), from the log's own events, never from a
   * field a store file can forge.
   */
  origins?: boolean;
  /**
   * Also answer the reader's own held candidates among the narrowed items
   * (ReadResult.held): items the reader owns, in a scope it may read as a
   * member, whose status is candidate. They are shown apart, never returned
   * as items, explained or counted for utility.
   */
  held?: boolean;
  /**
   * Keep only what the read filter admits (card TW13, the twin's ask): an
   * item it matches that the filter removes (not active, past its ttl,
   * outside the validity window, or reached through no admitting grant and
   * no readable scope) is dropped before counting, whatever scope it is in,
   * so the read event counts nothing but what it returns and the reader's
   * answer is the same whether such items exist or not. The reason's clause
   * ends "and admitted". Not with `held`, whose candidates are never
   * admitted.
   */
  admitted?: boolean;
  /**
   * Name `owner` in the log's own record of the read (card TW13, the twin's
   * ask): its reason ends `; asked of <owner>`, which the reader is never
   * shown (shownReadReason drops it), so the person's record of who asked
   * about them (card TW14) finds every ask, a refused one too, while the
   * asker's answer is the same whether the person exists or not.
   */
  logOwner?: boolean;
}

/**
 * How an item's current content came into the plane (ReadWithin.origins),
 * read from the log: `adopted`, its first write was an adoption from a store
 * (the record was found in the store, not written through the plane);
 * `by_owner`, its first write was made through the plane by the item's
 * owner; `accepted`, the owner has promoted (accepted) it since. The first
 * write of the current content is the earliest allowed write since the
 * content last changed.
 */
export interface ItemOrigin {
  adopted: boolean;
  by_owner: boolean;
  accepted: boolean;
  /**
   * The least trusted kind the log recorded for this content (card TW31's
   * review fix pass, plane/origins.ts): the item's kind, every save of the
   * same content, an import's mark and a promotion's source. Absent: the
   * item's own kind.
   */
  kind?: MemoryItem["provenance"]["kind"];
  /**
   * The guess this content states as its owner's own (card TW8): set when
   * the content's first write was the owner's confirmation, read from that
   * event (its ref and the reason only Plane.confirm writes); absent otherwise.
   */
  confirms?: string;
  /** The events the origin rests on, for a reason in words (plane/origins.ts). */
  basis?: OriginBasis;
}

/** What an origin rests on: the first event of the content, who made it, and the events that lowered or accepted it. */
export interface OriginBasis {
  first_seq: number | null;
  by: "person" | "import" | "adoption" | "promotion" | "other" | "unknown";
  kind_seq: number | null;
  accepted_seq: number | null;
  mark: "inferred" | "external" | "adopted" | null;
}

export interface WriteResult {
  /** The item as stored, with its store_ref, or null when the write was denied. */
  item: MemoryItem | null;
  event: MemoryEvent;
  /**
   * The events the budget check appended after this write, in its queue
   * slot (ADR 0025): an `evict` per item evicted, or one `evict` with
   * decision `ask` for a manual rule's overage. Empty when the write was
   * denied or nothing was over budget.
   */
  retention: MemoryEvent[];
}

/** What a retention sweep of one scope did (Plane.retain, ADR 0025). */
export interface RetentionReport {
  /** `deny` when the actor is not a member of the scope; nothing was evaluated. */
  decision: "allow" | "deny";
  /** Every event the sweep appended, in log order; empty when there was nothing to do. */
  events: MemoryEvent[];
  /** Items retired because their ttl ran out (op retire). */
  expired: string[];
  /** Items evicted over a budget (op evict, decision allow). */
  evicted: string[];
}

/**
 * What a read returns. `items`, `explanations` and `filtered` reveal nothing
 * about items the reader cannot reach (decision D5) and may be shown to the
 * model. `event` is the audit record: its reason also counts the items out of
 * the reader's reach, so a harness keeps it from the model.
 */
export interface ReadResult {
  items: MemoryItem[];
  explanations: Explanation[];
  /**
   * How many reachable candidates the filter removed: in a readable scope or
   * reached through a grant naming the reader, but not active, past its ttl
   * (ADR 0025), outside the validity window, or with no grant whose class
   * and expiry admit it.
   */
  filtered: number;
  event: MemoryEvent;
  /** On a read with `within.origins`: each returned item's origin, by id, and with `within.held` each held candidate's too (card TW9). Absent on any other read. */
  origins?: Record<string, ItemOrigin>;
  /** On a read with `within.held`: the reader's own held candidates among the narrowed items. Absent on any other read. */
  held?: MemoryItem[];
}

/** The decision a write would get, without committing it (decision D12). */
export interface WriteCheckResult {
  decision: MemoryEvent["decision"];
  reason: string;
  policy_id: string;
}

/**
 * Something a surface refused because it would reach a store without the
 * Plane (ADR 0014, decisions D10 and D11), and the store it would reach.
 */
export interface Bypass {
  /**
   * What was attempted: the shell command, the file tool and its path, or the
   * memory tool result. The event's reason keeps it, cut and with secrets removed.
   */
  command: string;
  store: string;
  /**
   * `command` (default): a store's CLI in a shell command. `path`: a file tool
   * on a path inside a store's root. `result`: a memory tool result the
   * Engram extension did not produce, withheld from the model. `unread`: a
   * shell command that would take too long to check, refused without being
   * read to its end (card GV65).
   */
  route?: "command" | "path" | "result" | "unread";
}

/** The id of the `read` event a ReadResult carries; explain looks the read up by it. */
export type ReadId = string;

/** The outcome of a gated transition such as a promotion. */
export interface GateResult {
  decision: MemoryEvent["decision"];
  /** The item as it stands after the transition; null when it was denied or awaits review. */
  item: MemoryItem | null;
  /**
   * The decision's event: `promote` (allow or deny), or `gate` with decision
   * `ask` when the target requires review and no reviewer approved.
   */
  event: MemoryEvent;
  /**
   * Every event the call appended, in log order, `event` first: for a new
   * version also the source's `retire` (`<policy>/promotion/superseded`) and
   * any `evict` the target's budget check made (ADR 0025).
   */
  events: MemoryEvent[];
}

/** The outcome of a grant change (card E9.4, ADR 0034). */
export interface GrantResult {
  decision: "allow" | "deny";
  /**
   * The item as it stands after the change, its new version; null when the
   * change was denied, or when the read matrix does not let the owner's
   * level read the item's scope.
   */
  item: MemoryItem | null;
  /** The decision's one `update` event. */
  event: MemoryEvent;
}

/** How a promotion is asked for (ADR 0026). */
export interface PromoteOptions {
  /**
   * The actor approves as a reviewer: it must be user-sourced, a member of
   * the target scope and not the item's owner, else `engram/promote/reviewer`.
   * The one exception (card E9.9, ADR 0049): the owner of a semantic
   * candidate in their own person scope, user-sourced at the person level,
   * accepts it there in place (`engram/promote/owner-person`).
   */
  review?: boolean;
  /**
   * A procedural candidate's replay on held-out tasks (card D3, ADR 0046
   * proposed): the outcomes the plane derives the validation record from
   * (distill/validate.ts), never a record the caller states. Only a
   * user-sourced actor may present one (`engram/promote/validation-source`);
   * it names the item's id and content hash, and its induction tasks are
   * checked against the item's distill ref through `distillTasks`; one not
   * the item's is a deny event (`engram/promote/replay-item`,
   * `engram/promote/replay-split`), and a malformed one is refused with
   * InvalidCallError before the log is touched.
   */
  replay?: ReplayEvidence;
  /**
   * The version of the item the approver reviewed (card E2.19): when given,
   * a promotion of any other version is refused (`engram/approval/stale`),
   * so an approval never lands on content changed since it was reviewed. A
   * value that is not a positive integer is refused with InvalidCallError.
   */
  reviewedVersion?: number;
  /**
   * A user-sourced actor's reason for releasing the procedure safety scan's
   * hold (card D5, lint/procedural.ts): under `procedures.safety_scan: hold`
   * an allowed promotion of a procedural item with a critical finding is a
   * gate event under engram/promote/safety-scan until it is presented again
   * with this reason, which the allow event's reason records. A release by
   * another source is a deny event; an empty reason, or one over 500
   * characters, is refused with InvalidCallError before the log is touched.
   * Without a hold it changes nothing.
   */
  release?: string;
}

export interface Plane {
  write(actor: Actor, item: MemoryItem, at: string): Promise<WriteResult>;
  /**
   * The decision `write` would give now, computed the same way, with no store
   * write and no event (decision D12). A harness that decides before it
   * commits (pi's tool_call before the tool's execute) checks here and
   * commits with `write`, whose decision is the one recorded.
   */
  checkWrite(actor: Actor, item: MemoryItem, at: string): Promise<WriteCheckResult>;
  read(actor: Actor, query: ReadQuery): Promise<ReadResult>;
  /**
   * Reads one item by its id (card E8.14): Plane.read with no query text and
   * at most one candidate, the projected item under `itemId` when the actor
   * can reach it; the same filter (status, ttl, the read matrix or a live
   * grant, the validity window at `valid_at` or `at`), the same explanation
   * and one read event, whose reason names the id asked for. The store is
   * not searched. An item out of the actor's reach answers as an id the log
   * never held (decision D5). An invalid actor, time or id is refused with
   * InvalidCallError before the log is touched.
   */
  readById(actor: Actor, itemId: string, query: Omit<ReadQuery, "text">): Promise<ReadResult>;
  /**
   * The guard call (card GV1, plane/guard.ts): Plane.read with a name, a cap
   * and a clock. The first `k` (default 10, 1 to 100) of the admitted,
   * ranked items a read with the same text and time returns, their
   * explanations (rows written for those only), the id of the one read event
   * it appended, the time spent in each of the five stages (null with no
   * PlaneDeps.timer), `complete` and `cut` (card GV7). Runs no adoption and
   * no sweep. A malformed actor, time, question, cap, deadline or audience
   * is refused with InvalidCallError, as is a purpose the policy does not
   * list (card GV10), before the log is touched. With `audience` (card GV34)
   * an item is admitted only when the asker and every member may read it, at
   * the lowest clearance among them. With `deadline_ms`
   * (card GV7) the call is bounded on the injected timer: the wait for the
   * log's lock, the fetch's limit on the text index and the rank, never the
   * filter; a deadline missed at the lock returns an empty context with no
   * event. Without one the guard always decides, so its result names its
   * event (the first signature).
   * With `candidates` (card GV40), item ids an external retriever proposed,
   * at most GUARD_CANDIDATES_MAX: the subset the read filter admits, in the
   * retriever's order, each explained with its rank among them as its
   * relevance; an id out of reach answers as one the log never held.
   */
  guard(actor: Actor, query: GuardQuery & { deadline_ms?: undefined }): Promise<DecidedGuard>;
  guard(actor: Actor, query: GuardQuery): Promise<GuardResult>;
  /**
   * View as (card GV24, plane/view-as.ts): for a named actor and purpose,
   * which of the items the viewer may read that actor's guard would be
   * given: the viewer's own read of the question, recorded with a reason
   * naming the actor viewed, then the named actor's guard over the viewer's
   * returned ids, recorded nowhere. Nothing about an item the viewer may not
   * read, and no count.
   */
  viewAs(viewer: Actor, query: ViewAsQuery): Promise<ViewAsResult>;
  /**
   * The scopes the actor can see at `at` (card E8.14): its member scopes the
   * read matrix lets its level read, and the scope of every item a read now
   * would admit through a live grant, each once, in code-point order. One
   * read event records the decision. An invalid actor or time is refused
   * with InvalidCallError before the log is touched.
   */
  listScopes(actor: Actor, at: string): Promise<ScopeList>;
  /**
   * Promotes an item (ADR 0026): episodic to semantic after k confirmations
   * counted from the log or a review, a procedural candidate to active with a
   * validation record, a candidate to active or an item to a wider scope
   * through a review; always judged as a write into `toScope`. A status-only
   * change is in place; a class or scope change is a new version whose source
   * is retired. Decision `ask`, with a null item and one `gate` event, when
   * the target requires review and the actor is not reviewing. Runs in the
   * write queue. An invalid actor, time, item id, scope or replay is refused
   * with InvalidCallError before the log is touched.
   */
  promote(
    actor: Actor,
    itemId: string,
    toScope: string,
    at: string,
    options?: PromoteOptions,
  ): Promise<GateResult>;
  /**
   * Adds or removes grants on one item (card E9.4, ADR 0034). Only the
   * item's owner, user-sourced and a member of its scope, may; every added
   * grant must pass the write gate's grant rule (a principal or a prefixed
   * pattern, a class, an expiry; none on model or compaction content) and
   * not have expired. Every decision is one `update` event; an allowed
   * change is a new version in place (same id, version plus one) rewritten
   * to the store. Runs in the write queue. An invalid actor, time, item id or
   * change (malformed grants, or nothing to add or remove) is refused with
   * InvalidCallError before the log is touched. With `options.version` (card
   * TW12, ADR 0034's amendment of 2026-12-06), a change of an item at any
   * other version is one deny event under engram/grant/stale, decided in the
   * same queue slot as the rest, so a grant is never made over text its
   * owner did not see.
   */
  changeGrants(
    actor: Actor,
    itemId: string,
    change: GrantChange,
    at: string,
    options?: GrantChangeOptions,
  ): Promise<GrantResult>;
  /**
   * Declares a consent opt-out of ADR 0052's shape for the actor's own
   * person scope (card TW40, ADR 0052's amendment of 2026-12-05): a topic,
   * a provenance source, a window, carve-outs, or none of them (every
   * write). Only the person whose scope it is, from their own person
   * context and acting as user, declares one; an agent under delegated
   * authority acts for its person as user. Kept in the side table
   * `consent_opt_outs`, never in the policy; from then on the write gate and
   * the promotion gate judge it after the policy's own opt-outs
   * (`engram/write/consent`, naming it `declared opt-out <id>`). Every
   * decision is one `gate` event. Runs in the write queue. An invalid actor,
   * time or opt-out (its shape, a topic with no word, a carve-out that
   * removes the topic, an empty window, a limit) is refused with
   * InvalidCallError before the log is touched.
   */
  declareConsent(
    actor: Actor,
    optOut: OptOut,
    at: string,
    options?: DeclareOptions,
  ): Promise<ConsentChange>;
  /**
   * The person confirms a guess (card TW8, ADR 0063 decision 5, ADR 0067):
   * the owner's user-sourced write of the guess's words as a new item with
   * no lineage, the guess retired, the link kept in the statement's own
   * event (its provenance ref and its reason; `confirmationOf` reads it,
   * no side table). A profile fact goes through
   * card TW7's keyed write, so its slot keeps one value. Refused, one deny
   * event under policy/confirm.ts's rules, to an actor who may not read the
   * guess's scope (as an unknown id), to anyone but its owner, to an act
   * whose source is not user, to a delegated act (`options.delegated`, which
   * the surface sets from what it knows) when the policy's
   * `confirmation.delegated` is off, or that names no plan or a stale one
   * (card TW62), and for an item that is no standing guess. Runs in the write queue. An invalid actor, time, id or option is
   * refused with InvalidCallError before the log is touched.
   */
  confirm(actor: Actor, itemId: string, at: string, options?: ConfirmOptions): Promise<Confirmed>;
  /**
   * The decision `confirm` would give now (card TW8): the confirmation's
   * rules, then the write gate's on the statement; no store write and no
   * event.
   */
  checkConfirm(
    actor: Actor,
    itemId: string,
    at: string,
    options?: ConfirmOptions,
  ): Promise<WriteCheckResult>;
  /**
   * Withdraws an opt-out the actor declared (card TW40): the person acting
   * as user, or an agent under their delegated authority on a plan (card
   * TW62, `delegation`, which the surface sets), its reason then naming it
   * as the agent's act. An id naming no opt-out of the actor's own scope is
   * refused alike for another person's and for none, naming no scope. Every
   * decision is one `gate` event; on allow the row is deleted. Runs in the
   * write queue. An invalid actor, time or id is refused with InvalidCallError.
   */
  withdrawConsent(
    actor: Actor,
    optOutId: string,
    at: string,
    delegation?: Delegation,
  ): Promise<ConsentChange>;
  /**
   * What is not being recorded in a person scope at `at` (card TW40): the
   * opt-outs declared there and the policy's own, each with whether its
   * window holds. Answered only to a member who may read the scope; anyone
   * else gets nothing, whatever the scope holds. Appends no event.
   */
  consent(actor: Actor, scope: string, at: string): Promise<ConsentList>;
  /**
   * The person, acting as user, marks that they saw a declaration of their
   * scope (card TW40's review, F6): an agent's declaration of every write is
   * a notice until then; an agent under their delegated authority may mark
   * it on a plan (card TW62). One `gate` event either way.
   */
  seeConsent(
    actor: Actor,
    optOutId: string,
    at: string,
    delegation?: Delegation,
  ): Promise<ConsentChange>;
  /**
   * Keeps an item or a facet of the actor's own person scope from every
   * reader but the actor, until a date or until released (card TW11, ADR
   * 0069): from then on a read by anyone else answers the item as one out of
   * its reach, an unknown id to a by-id read, whatever grant names the
   * reader. Only the person, from their own person context and acting as
   * user, sets one; an agent under delegated authority acts for its person
   * as user (`options.delegated`) and only with an end within 30 days, never
   * `sensitive`. WeClone's level (ADR 0065) is `private` when not named.
   * Kept in the side table `withholds`; every decision is one `gate` event
   * naming no item and no scope. Runs in the write queue. An invalid actor,
   * time or request (no target or two, an unknown facet, a level that does
   * not fit its end, an end not after now) is refused with InvalidCallError
   * before the log is touched.
   */
  withhold(
    actor: Actor,
    request: WithholdRequest,
    at: string,
    options?: WithholdOptions,
  ): Promise<WithholdChange>;
  /**
   * Lifts a withhold or a pause the actor set (card TW11): the person acting
   * as user, or an agent under their delegated authority on a plan (card
   * TW62). An id naming no row of the actor's own is refused alike for
   * another person's and for none. One `gate` event either way; on allow the
   * row is deleted.
   */
  release(
    actor: Actor,
    withholdId: string,
    at: string,
    delegation?: Delegation,
  ): Promise<WithholdChange>;
  /**
   * Pauses the actor's twin (card TW11): every item of its person scope kept
   * from every reader but the actor until it resumes, or until
   * `options.until`; an agent pauses for its person only with an end within
   * 30 days. One `gate` event either way.
   */
  pause(actor: Actor, at: string, options?: PauseOptions): Promise<WithholdChange>;
  /** Resumes the actor's paused twin (card TW11): the person's act, or an agent's for them on a plan (card TW62). One `gate` event either way. */
  resume(actor: Actor, at: string, delegation?: Delegation): Promise<WithholdChange>;
  /**
   * What the actor holds back in its own person scope at `at` (card TW11):
   * every row, whether each is in force, and whether its twin is paused.
   * Answered only from the actor's own person context. Appends no event.
   */
  withholds(actor: Actor, at: string): Promise<WithholdList>;
  /**
   * The actor's own voice lock (card TW19, ADR 0070): whether it is locked,
   * who made the last change (the person, or an agent under their delegated
   * authority) and whether that agent's change is still a notice. A neutral
   * state for anyone not in its own person context. Appends no event.
   */
  voiceLock(actor: Actor, at: string): Promise<VoiceLockState>;
  /**
   * Locks or unlocks the actor's own voice (card TW19): while locked, a
   * learner's proposal is refused (engram/twin/voice/locked) and the
   * person's own write still replaces the voice. The person's act, or an
   * agent's under their delegated authority (`options.delegated`), marked
   * as the agent's and a notice until seen; never a model-sourced act. Kept
   * in the side table `voice_locks`; one `gate` event naming no item and no
   * scope, none when the state already holds.
   */
  lockVoice(actor: Actor, at: string, options: VoiceLockOptions): Promise<VoiceLockChange>;
  /**
   * Hides the AI label on a draft addressed to the actor alone (card TW19's
   * review): the person's act, or an agent's under their delegated authority,
   * a notice until seen; never a model-sourced act. One `gate` event.
   */
  hideVoiceLabel(
    actor: Actor,
    at: string,
    options: { audience: string; delegated?: boolean },
  ): Promise<VoiceLockChange>;
  /**
   * Of `ids`, the actor's own items whose current version came through the
   * voice path, read from the log (card TW19's review). Appends no event.
   */
  voicePaths(actor: Actor, ids: readonly string[]): Promise<string[]>;
  /** Marks an agent's lock change seen (card TW19). One `gate` event; none when nothing waits. */
  seeVoiceNotice(
    actor: Actor,
    at: string,
    options?: { delegated?: boolean },
  ): Promise<VoiceLockChange>;
  /**
   * The plan of a person act as the plane words it now (card TW62): an
   * opt-out, a withhold, a pause, a guess, a question or a notice of the
   * actor's own, as it stands, which a delegated act must name. None for
   * anything else, alike for another person's and for none. Appends no event.
   */
  planPersonAct(actor: Actor, request: PlanRequest, at: string): Promise<PlannedAct>;
  /**
   * One row of an import as the actor's own (card TW62): written by the
   * import actor at the least trusted of the row's claim, `import` and the
   * actor's source, a candidate with no grants, as `engram import` writes
   * it; a delegated call names its plan and is recorded as the agent's act.
   */
  importAsPerson(
    actor: Actor,
    item: unknown,
    at: string,
    delegation?: Delegation,
  ): Promise<WriteResult>;
  /**
   * Records a key that outranks the agent, made for the actor or its import
   * actor (card TW62): one `gate` event naming the key's id, actor, source
   * and end, never the key; by the person acting as user, or an agent under
   * their delegated authority on a plan.
   */
  recordKey(
    actor: Actor,
    key: KeyMinted,
    at: string,
    delegation?: Delegation,
    known?: KeyLookup,
  ): Promise<KeyRecorded>;
  /**
   * The actor's notices (card TW62): each act an agent made for the person
   * under delegated authority, and each agent declaration of card TW40, not
   * yet seen. Answered only in the actor's own person context. Appends no event.
   */
  notices(actor: Actor, at: string): Promise<NoticeList>;
  /**
   * Marks a notice seen (card TW62): the person acting as user, or an agent
   * under their delegated authority on a plan. One `gate` event either way.
   */
  seeNotice(
    actor: Actor,
    noticeId: string,
    at: string,
    delegation?: Delegation,
  ): Promise<NoticeSeen>;
  /**
   * The approval queue at `at` as `actor` may see it (card E2.19,
   * plane/approvals.ts): every request (a held write, or a promotion asked
   * for that waits for a reviewer) on an item whose scope the actor may read
   * as a member, keyed by item id and version, with its route, expiry and
   * state, and whether the actor may decide it now. Approving is
   * `promote(..., { review: true })` by an approver the policy's route
   * names. Decides nothing and appends no event. With `items`, only the
   * requests on those items (card GV59d2). An invalid actor or time is refused
   * with InvalidCallError.
   */
  approvals(actor: Actor, at: string, items?: readonly string[]): Promise<QueuedRequest[]>;
  /**
   * An approver refuses a pending request on an item's current version,
   * with a reason (card E2.19): the one into `options.target`, else into the
   * item's own scope, else its only one. A held candidate refused in its own
   * scope is retired under `engram/approval/refused`; a widening or a drift
   * restore is refused and the item left as it is. Under a policy with no
   * approval block it is one deny under `engram/approval/off`; so is
   * expireRequests. Every outcome is one event. Runs in the write queue. An invalid
   * actor, time, id or an empty reason is refused with InvalidCallError.
   */
  refuse(
    actor: Actor,
    itemId: string,
    reason: string,
    at: string,
    options?: { reviewedVersion?: number; target?: string } & Delegation,
  ): Promise<GateResult>;
  /**
   * Asks a person directly (card TW16, ADR 0053 as card TW16 amends it): the
   * question waits in the person's approval queue as a candidate of kind
   * `external` in their scope, kept in the log alone, shown to the person
   * alone and never read, promoted or granted. Its own gate (plane/ask.ts):
   * an approval route for the person's scope naming `owner`, at most
   * ASK_OPEN_LIMIT open questions per asker and person, and the content
   * guards and the injection screen as for any write; nothing about the
   * person's items is read, so a person the log never held is asked alike.
   * One event either way. A question over ASK_QUESTION_MAX characters, one
   * with no words, or one to oneself is refused with InvalidCallError.
   */
  askPerson(asker: Actor, person: string, question: string, at: string): Promise<AskOpened>;
  /**
   * The person answers a question asked of them (card TW16): with a note,
   * written as their own and granted to the asker until `expires`, or with
   * a time-boxed grant of an item they hold (changeGrants); then the
   * question closes as answered (`engram/ask/answered`). Only the owner,
   * acting as user, answers: the person, or an agent under their delegated
   * authority on a plan (card TW62; `options`, set by the surface), its
   * events then naming it as the agent's act; anyone else is refused as for
   * an unknown id. A decline is `refuse`.
   */
  answerAsk(
    actor: Actor,
    askId: string,
    answer: AskAnswer,
    at: string,
    options?: AskActOptions,
  ): Promise<AskAnswered>;
  /**
   * The actor's own questions to others (card TW16), each with its words,
   * whom it asked, its state, and the answer or the person's reply. Appends
   * no event.
   */
  asks(actor: Actor, at: string): Promise<AskStatus[]>;
  /**
   * Records each request on an item of `scope` past its route's
   * `expires_after` at `at` as expired, one `promote` deny event each under
   * `engram/approval/expired` (card E2.19). The actor must be a member of
   * the scope, else one deny event (`engram/approval/membership`). Runs in
   * the write queue; nothing runs on a timer.
   */
  expireRequests(actor: Actor, scope: string, at: string): Promise<ExpiryReport>;
  /**
   * Re-validates an admitted procedure on drift (card D4, ADR 0011 and
   * ADR 0050, proposed): the replay is presented, as for promote (ADR 0046),
   * by a user-sourced member of the item's scope, and checked against the
   * item as an admission replay is. Due only under the policy's
   * `procedures.drift` (an environment hash change, or its period since the
   * last validation); absent is off and every call is refused. A due
   * re-validation whose success rate falls below `replay-drift.success-floor`
   * after `replay-drift.min-trials` retires the procedure (one `retire`
   * event, allow, `<policy>/drift/<trigger>`); one at or above it keeps it
   * (the same event, deny). A drift-retired procedure whose re-validation
   * meets the admission rule and the floor again is restored, the same
   * version active (`<policy>/drift/restored`). Every call that reaches the
   * log appends one event. Runs in the write queue. An invalid actor, time,
   * item id, replay or environment is refused with InvalidCallError before
   * the log is touched.
   */
  revalidate(
    actor: Actor,
    itemId: string,
    at: string,
    options: RevalidateOptions,
  ): Promise<RevalidationResult>;
  /**
   * Sweeps one scope (ADR 0025): retires items past their ttl, then evicts
   * any budget overage in the rule's order, each one event; items stay in
   * the store. The actor must be a member of the scope, else one deny event
   * (`engram/retention/membership`). Runs in the write queue, so it never
   * interleaves with a write. Surfaces call it; nothing runs on a timer.
   */
  retain(actor: Actor, scope: string, at: string): Promise<RetentionReport>;
  /**
   * Runs the deterministic lints the policy enables over one scope at `at`
   * (card L1, ADR 0008), then, when the plane has a lint model, the
   * model-based ones it enables (card L3); every finding is also one `lint`
   * event, which changes no item, and a model finding's event carries the
   * call's usage. The report's `judgments` list every unit the model lints
   * sent, refusals and malformed replies included. When the policy enables
   * `contradiction-nli` and the plane has an NLI scorer (card L7), that tier
   * scores the contradiction pairs first and only its uncertain band reaches
   * the model; the report's `nli` lists every pair it scored. The actor must be able to read the scope (a member
   * whose level the read matrix lets read it), else one deny event
   * (`engram/lint/membership`). An item a finding would name or describe
   * counts as absent unless the read filter admits it for the actor at `at`
   * (card L8; `options.reach`, LintReach): a candidate, a retired item, one
   * past its ttl or outside its validity window reads as absent, save that
   * expired-validity flags an item of the scope whose validity ended. An item
   * outside the scope it admits is still shown with no current hash, status
   * or retiring rule, since every member of the scope sees the event (ADR
   * 0009). `reach: "scope-registered"` is the reach the registered H3 runs
   * were measured under (scope or a live grant, whatever the item's status
   * or validity); only their call sites pass it.
   * Runs in the write queue. An invalid actor, time or scope is refused with
   * InvalidCallError before the log is touched.
   */
  lint(actor: Actor, at: string, scope: string, options?: LintOptions): Promise<LintReport>;
  /**
   * Replays a recorded workload under this plane's policy and under a
   * candidate one (card E8.9), each on a scratch log and store: decisions,
   * the utility proxy and evictions per policy, and the steps that differ.
   * Never reads or writes this plane's log or store, and calls no model. An
   * invalid workload is refused with InvalidCallError.
   */
  simulate(workload: Workload, policy: Policy): Promise<SimReport>;
  /** Candidate procedural items induced from sessions. */
  distill(sessions: Session[], method: DistillMethod): Promise<MemoryItem[]>;
  /**
   * Records a bypass a surface blocked (ADR 0014) as one `bypass_blocked`
   * deny event whose reason keeps the attempt; nothing reaches the store.
   * Refuses an invalid actor, time or bypass with InvalidCallError.
   */
  recordBypass(actor: Actor, bypass: Bypass, at: string): Promise<MemoryEvent>;
  /**
   * The explanations recorded for a read, for the actor who made it only;
   * another actor is refused with ExplainDeniedError (decision D5), which
   * answers as an unknown read id does, UnknownReadError (card RD2).
   */
  explain(actor: Actor, readId: ReadId): Promise<Explanation[]>;
  /**
   * Why not this item (card E2.17): the first stage that keeps the item
   * under `itemId` out of the read `actor` would make now with `query`
   * (match, status, ttl, validity, the rank cut), from the read's own
   * predicates in its order, or that the read returns it. Answered only to
   * an actor who may ask for the item by id (ADR 0047, visible.ts); anyone
   * else gets, word for word but for the id, the refusal an unknown id
   * gets. A new response type, never stored; appends no event; Plane.read
   * is unchanged. An invalid actor, time or id is refused with
   * InvalidCallError before the log is touched. With `options.guard` (card
   * GV7) it explains the guard with the same question and cap instead: its
   * own match (the text index's word match on a plane built with it), the
   * fetch's cut and the cap's, from the guard's own decision run under the
   * lock and recorded nowhere.
   */
  explainAbsent(
    actor: Actor,
    itemId: string,
    query: ReadQuery,
    options?: AbsenceOptions,
  ): Promise<AbsenceExplanation>;
  /**
   * The actor's memory bundle (card E9.8, docs/bundle.md): the rows core's
   * bundleRows picks, and one read event by the actor, naming no item and no
   * scope, that records the export (review finding E9.8-3). Each row carries
   * its portability class, and `{ portable: true }` keeps the provided and
   * observed rows only, the reason counting what it left out (card TW31).
   * Refuses an invalid actor or time with InvalidCallError.
   */
  export(actor: Actor, at: string, options?: BundleOptions): Promise<ExportResult>;
  /**
   * Who can read one item at `at` (card E2.13): a symbolic set of readers,
   * each entry with the read matrix row or the grant that admits it,
   * computed from the read filter's own rules, and why nobody may read it
   * when its status, ttl or validity window closes it. Answered only for an
   * actor the read filter admits the item to, or who may read its scope as
   * a member; anyone else gets the refusal an unknown id gets (decision item
   * 53). Grant holders are named to the item's owner only; any other reader
   * sees only the grants naming it. Decides nothing and appends no event.
   * An invalid actor, time or item id is refused with InvalidCallError.
   */
  whoCanReadItem(actor: Actor, itemId: string, at: string): Promise<WhoCanReadAnswer>;
  /**
   * Who can read a scope's items by the read matrix (card E2.13): every
   * member of the scope reading as a level the matrix lets read it, each
   * entry with its rule. Answered only for an actor who may read the scope
   * as a member. Appends no event. An invalid actor, time or scope is
   * refused with InvalidCallError.
   */
  whoCanRead(actor: Actor, scope: string, at: string): Promise<WhoCanReadAnswer>;
  /** The event log, in sequence order. */
  events(): MemoryEvent[];
}

/**
 * A Plane method not implemented yet; `card` is the card that implements it,
 * or `backlog` when no card does yet and docs/tasks/backlog.md holds the work.
 */
export class NotImplementedYet extends Error {
  readonly method: string;
  readonly card: string;
  constructor(method: string, card: string) {
    super(
      card === "backlog"
        ? `Plane.${method} is not implemented yet; no card implements it yet (docs/tasks/backlog.md)`
        : `Plane.${method} is not implemented yet; card ${card} implements it`,
    );
    this.name = "NotImplementedYet";
    this.method = method;
    this.card = card;
  }
}

export interface PlaneDeps {
  /** The plane's own log and projection, migrated. */
  db: Db;
  /** The one store this plane governs. */
  adapter: Adapter;
  /** The policy every decision is evaluated against. */
  policy: Policy;
  /** UUIDv7 generator for event ids, injected so core stays free of clocks and randomness. */
  newId: () => string;
  /**
   * A monotonic timer, in milliseconds, injected at the boundary as `newId`
   * is (card GV1): Plane.guard reads it at its start and at the end of each
   * of its five stages to report their times. Unset, a guard's timings are
   * null. Beside it only the fill of an older log's timeline reads it
   * (plane/timeline-table.ts, card GV59d4), which bounds its batches by it and
   * changes no answer. The server's opener injects
   * `performance.now`; research handles inject none.
   */
  timer?: () => number;
  /**
   * How `read` finds and orders what it returns. Unset: the store's search in
   * the reader's member scopes and the plane's match for granted items (ADR
   * 0009 as accepted). `{ pipeline: "core" }`: the core retrieval pipeline
   * (plane/retrieve.ts) over the reachable projection, after the read
   * filter, cut to `limit` when given; the store is never searched (ADR
   * 0009, proposed amendment of 2026-11-02). `{ pipeline: "index" }` (card
   * GV5): Plane.guard finds its candidates by the plane's text index
   * (plane/text-index.ts), a stated word match over the partitions of the
   * asker's readable scopes, ranked by matched words and cut at `fetch`
   * (default TEXT_INDEX_FETCH_DEFAULT, the stage card GV7's deadline sets),
   * each item's relevance explained word by word; the store is never
   * searched by a guard. Plane.read and every other call are as unset. The
   * shared opener (packages/server openWorkspace) sets it for every product
   * surface unless `--retrieval store` is given (card GV67); it is unset
   * here, so a caller that builds its own plane (the runner, the benchmarks,
   * every registered config) reads as it always has, and no preset names it.
   */
  retrieval?: { pipeline: "core"; limit?: number } | { pipeline: "index"; fetch?: number };
  /**
   * The model-based lints' model (card L3): the injected ModelCall (AGENTS.md
   * rule 4), the `provider/model-id` it names and the config's seed. Unset,
   * Plane.lint runs the deterministic lints only, whatever the policy enables.
   */
  lintModel?: ModelLintSetup;
  /**
   * The NLI tier's scorer (card L7): the injected NliScore and the pinned
   * model it names. Unset, the tier does not run, whatever the policy enables.
   */
  lintNli?: NliLintSetup;
  /**
   * Session id to task id (card D1's session index), so Plane.promote can
   * name the tasks a candidate's distill ref (`distill:<method>:<sessions>`,
   * card D2) was induced from and check a replay's split against them (card
   * D3 review, D3-3). Unset, a replay of a candidate with a distill ref is
   * refused (`engram/promote/replay-split`).
   */
  distillTasks?: ReadonlyMap<string, string>;
  /**
   * The key provider of crypto-shredded erasure (card E9.13, ADR 0051): it
   * holds the operator key that wraps each person scope's data key. Required
   * when the policy sets `erasure.mode: shred` (createPlane refuses a shred
   * policy without one); with another mode it only opens what an earlier
   * shred sealed. Unset, nothing is sealed or opened: today's behaviour.
   */
  keyProvider?: KeyProvider;
  /**
   * The log's digest keyring (card E2.16, crypto/digest-key.ts): adoption
   * notes are an HMAC-SHA256 under its current key, so a reader of the log
   * cannot confirm a guessed record by hashing guesses (ADR 0039, decision
   * 4). Unset, the plain sha256, as before the card, and refused over a log
   * that keeps a key. The opener reads or makes it (keepDigestKey), since
   * core draws no randomness; research runs keep none. May be a getter: it is
   * read only when an adoption runs, never by createPlane.
   */
  digest?: DigestKeyring;
  /**
   * Whether a person act's plan (card TW62) names the seq of the event that
   * set its row ("declared at seq N", "set at seq N"). Unset or true: as
   * before. False (card GV31, the server's responses.noninterference): the
   * plan names the row by its id alone, which is as unique, so a delegated
   * act's plan and its refusal tell no asker a position of the log; every
   * decision is the same, only the words are.
   */
  planSeqs?: boolean;
  /**
   * Whether every retention reason is worded as for a scope its actor may not
   * read: no item id, seq, read count or item count (card GV31's fourth fix
   * pass, the server's responses.noninterference). Unset: only for an actor
   * who may not read the scope, as before. The decisions (which item is
   * evicted) are the same either way; only the words are.
   */
  redactRetention?: boolean;
  /**
   * How guards commit (card GV6, plane/batch.ts). Unset: each guard decides
   * under the log's lock and commits alone, as before. `{ batch }`: guards
   * that arrive together, up to `max_size` and for at most `max_wait_ms`
   * after the first, are decided on one read snapshot (Db.snapshot) outside
   * the lock and committed in one transaction, every guard's read event
   * committed before any guard is answered; a non-read event or a moved
   * access time since the snapshot sends the batch back to be decided under
   * the lock. Plane.read and every other call are as unset. Set only by
   * `engram serve`, `engram mcp` and `engram guard` with `--guard-batch`;
   * absent from every preset and registered config. createPlane refuses a
   * malformed one.
   */
  commit?: { batch?: CommitBatch };
  /**
   * Card GV32b (ADR 0073, decision 17): `{ record: true }` stamps every event
   * a call of this plane appends with the sha256 of `policy`
   * (MemoryEvent.policy_sha256, so the event is version 3), and is the option
   * under which the opener records policy and membership changes
   * (plane/governance.ts). Set by the server's opener for served and CLI
   * workspaces; never by a research handle, so every registered run's events
   * are byte for byte as before.
   */
  governance?: { record: true };
}

export function createPlane(deps: PlaneDeps): Plane {
  // Card GV6: a malformed batch option is refused before anything runs.
  if (deps.commit?.batch !== undefined) checkBatch(deps.commit.batch);
  // Card E9.13: under erasure.mode shred the handle seals a person scope's
  // content on write (crypto/sealed.ts); without a provider, shred refuses.
  prepareSealing(deps);
  // Card GV32b: the policy's sha256 every event of a governed plane names,
  // computed once (the policy is fixed for the plane's life).
  const stamp = deps.governance?.record === true ? policySha256(deps.policy) : undefined;
  return inContexts(stamp, {
    write: (actor, item, at) => gatedWrite(deps, actor, item, at),
    checkWrite: async (actor, item, at) => checkWrite(deps, actor, item, at),
    read: (actor, query) => filteredRead(deps, actor, query),
    readById: (actor, itemId, query) => readOne(deps, actor, itemId, query),
    // A guard with no deadline always decides (Plane.guard's first signature).
    guard: ((actor: Actor, query: GuardQuery) => guard(deps, actor, query)) as Plane["guard"],
    viewAs: (viewer, query) => viewAs(deps, viewer, query),
    listScopes: (actor, at) => listScopes(deps, actor, at),
    explain: async (actor, readId) => storedExplanations(deps, actor, readId),
    explainAbsent: (actor, itemId, query, options) =>
      explainAbsent(deps, actor, itemId, query, options),
    recordBypass: async (actor, bypass, at) => recordBypass(deps, actor, bypass, at),
    retain: async (actor, scope, at) => retain(deps, actor, scope, at),
    promote: async (actor, itemId, toScope, at, options) =>
      promote(deps, actor, itemId, toScope, at, options),
    lint: async (actor, at, scope, options) => lint(deps, actor, at, scope, options),
    changeGrants: async (actor, itemId, change, at, options) =>
      changeGrants(deps, actor, itemId, change, at, options),
    declareConsent: (actor, optOut, at, options) =>
      declareConsent(deps, actor, optOut, at, options),
    seeConsent: (actor, optOutId, at, delegation) =>
      seeConsent(deps, actor, optOutId, at, delegation),
    confirm: (actor, itemId, at, options) => confirm(deps, actor, itemId, at, options),
    checkConfirm: async (actor, itemId, at, options) =>
      checkConfirm(deps, actor, itemId, at, options),
    withdrawConsent: (actor, optOutId, at, delegation) =>
      withdrawConsent(deps, actor, optOutId, at, delegation),
    consent: async (actor, scope, at) => listConsent(deps, actor, scope, at),
    withhold: (actor, request, at, options) => withhold(deps, actor, request, at, options),
    release: (actor, withholdId, at, delegation) =>
      release(deps, actor, withholdId, at, delegation),
    pause: (actor, at, options) => pause(deps, actor, at, options),
    resume: (actor, at, delegation) => resume(deps, actor, at, delegation),
    withholds: async (actor, at) => listWithholds(deps, actor, at),
    voiceLock: async (actor, at) => voiceLockState(deps, actor, at),
    lockVoice: (actor, at, options) => lockVoice(deps, actor, at, options),
    seeVoiceNotice: (actor, at, options) => seeVoiceNotice(deps, actor, at, options),
    hideVoiceLabel: (actor, at, options) => hideVoiceLabel(deps, actor, at, options),
    voicePaths: async (actor, ids) => voicePaths(deps, actor, ids),
    planPersonAct: async (actor, request, at) => planPersonAct(deps, actor, request, at),
    importAsPerson: (actor, item, at, delegation) =>
      importAsPerson(deps, actor, item, at, delegation),
    recordKey: (actor, key, at, delegation, known) =>
      recordKey(deps, actor, key, at, delegation, known),
    notices: async (actor, at) => listNotices(deps, actor, at),
    seeNotice: (actor, noticeId, at, delegation) =>
      seeNotice(deps, actor, noticeId, at, delegation),
    approvals: (actor, at, items) => queuedRequests(deps, actor, at, items),
    refuse: async (actor, itemId, reason, at, options) =>
      refuse(deps, actor, itemId, reason, at, options),
    expireRequests: async (actor, scope, at) => expireRequests(deps, actor, scope, at),
    askPerson: async (asker, person, question, at) => askPerson(deps, asker, person, question, at),
    answerAsk: (actor, askId, answer, at, options) =>
      answerAsk(deps, actor, askId, answer, at, options),
    asks: (actor, at) => asksOf(deps, actor, at),
    revalidate: async (actor, itemId, at, options) => revalidate(deps, actor, itemId, at, options),
    simulate: (workload, policy) => simulate(deps, workload, policy),
    distill: async () => {
      // Card D2 built the induction as a Distiller (distill/induce.ts); this
      // method has no actor, time or model to run it with, so wiring it is
      // backlog work ("Plane.distill and the /distill route").
      throw new NotImplementedYet("distill", "backlog");
    },
    export: (actor, at, options) => exportBundle(deps, actor, at, options),
    whoCanReadItem: (actor, itemId, at) => whoCanReadItem(deps, actor, itemId, at),
    whoCanRead: (actor, scope, at) => whoCanRead(deps, actor, scope, at),
    events: () => allEvents(deps.db),
  });
}

/**
 * Each of the plane's calls in a reason context of its own (card TW62's
 * second review, finding B; reason-context.ts), or in the caller's when it
 * runs in one, so the clauses a call words are known as core's.
 */
function inContexts(stamp: string | undefined, plane: Plane): Plane {
  // Card GV21: who a call is made as, its first argument, for what it is told
  // stands when the log is lost; a call that takes no actor is told of nothing.
  const callerOf = (first: unknown): string | undefined => {
    const a = first as Partial<Actor> | null | undefined;
    return typeof a?.id === "string" && Array.isArray(a.memberships) ? a.id : undefined;
  };
  const out: Record<string, unknown> = {};
  // Card GV32b: each call also under the plane's policy stamp (policy-stamp.ts),
  // or under none, so a call never borrows another plane's.
  for (const [name, value] of Object.entries(plane))
    out[name] =
      typeof value === "function"
        ? (...args: unknown[]) =>
            // Card GV21: and in a landing, so a loss after its commit names what stands.
            inLanding(callerOf(args[0]), () =>
              withPolicyStamp(stamp, () =>
                inReasonContext(() => (value as (...a: unknown[]) => unknown)(...args)),
              ),
            )
        : value;
  return out as unknown as Plane;
}
