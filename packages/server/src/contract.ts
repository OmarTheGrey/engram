// The request and response shapes of the HTTP contract (card E8.1, ADR 0027
// decision 1). Each reuses core's contracts (MemoryItem, MemoryEvent, Policy,
// Explanation, LintFinding and the actor's shape), so the OpenAPI document
// and the generated client say exactly what core says. Every name registered
// in COMPONENTS becomes `#/components/schemas/<name>` in sdk/openapi.json; the
// core contracts keep the names of sdk/schema/*.json.
import {
  AbsenceExplanation,
  ActorShape,
  AnswerOutcomeKind,
  ASK_NOTE_MAX,
  ASK_OPEN_LIMIT,
  ASK_QUESTION_MAX,
  AskAwaitingReview,
  AUDIENCES,
  BATCH_MAX,
  BatchActEntry,
  BatchDone,
  BatchFilter,
  BatchPlan,
  BatchPlanEntry,
  BUNDLE_FORMAT,
  BUNDLE_VERSION,
  BUNDLE_VERSION_CONSENT,
  CaseExpect,
  CaseReport,
  CaseResult,
  CaseSuite,
  CitationCheckShape,
  CONTRACTS,
  ConfirmAsked,
  Confirmed,
  ConfirmLink,
  ConfirmOutcome,
  ConflictResolution,
  DiffCounts,
  DiffEntry,
  DiffPoint,
  DiffSide,
  DisclosedItem,
  DisclosureEntry,
  DisclosureRecord,
  DisclosureVerification,
  DRAFT_BODY_MAX,
  DRAFT_INTENT_MAX,
  DRAFT_THREAD_MAX,
  DURABILITY_REPORTED,
  Explanation,
  FACET_GRANT_MAX,
  Facet,
  FacetActEntry,
  FacetGrantDone,
  FacetGrantPlan,
  FacetGrantRequest,
  FacetPlanEntry,
  FacetSection,
  FactClose,
  FactOutcome,
  FactWrite,
  FactWritten,
  FindingAction,
  FORMALITIES,
  Grant,
  GUARD_AUDIENCE_MAX,
  GUARD_CANDIDATES_MAX,
  GUARD_CONNECTION_LOST_ID,
  GUARD_DEADLINE_ID,
  GUARD_DEADLINE_MAX_MS,
  GUARD_FETCH_LIMIT_ID,
  GUARD_K_DEFAULT,
  GUARD_K_MAX,
  GUARD_OVERLOADED_ID,
  GUARD_RATE_ID,
  InterviewAnswer,
  InterviewGuess,
  InterviewKnows,
  InterviewQuestion,
  InterviewQuestionState,
  InterviewShare,
  InterviewState,
  InterviewTopic,
  JsonValue,
  LENGTHS,
  LintFinding,
  MemoryEvent,
  MemoryEventFields,
  MemoryItem,
  OptOut,
  PERSON_ACTS,
  PLAN_MAX,
  PlannedItem,
  PlannedRequest,
  Policy,
  PolicyChange,
  PolicyDiff,
  PortabilityClass,
  PROFILE_BUDGET,
  PROFILE_BUDGET_MAX,
  ProfileFactEntry,
  ProfileFactRecord,
  ProvenanceKind,
  QUESTION_MAX,
  ReadCounts,
  ReaderEntry,
  SCHEMA_VERSION,
  ScopeDiff,
  SimReport,
  Slot,
  SlotFactRef,
  SlotProposal,
  Standing,
  SupersessionChain,
  SupersessionProposal,
  Timestamp,
  TwinAnswered,
  TwinAnswerShape,
  TwinAskEvidence,
  TwinEvidence,
  TwinEvidenceItem,
  TwinProfile,
  TwinReplyShape,
  TwinStampShape,
  UnansweredAsk,
  UnfacetedEntry,
  VOICE_LIMITS,
  VoiceInput,
  VoiceSample,
  WhoCanReadAnswer,
  WITHHELD_MINIMUM,
  WITHHELD_STEP,
  WITHHOLD_LEVELS,
  Widening,
  Workload,
  withEventVersionRule,
} from "@engram/core";
import { z } from "zod";

/**
 * Who calls (ADR 0027 decision 5, ADR 0042): bound to the credential on a
 * server with credentials, as asserted in process and under the waiver; the
 * plane refuses a malformed one. Its ids are any text here and judged by the
 * app (app.ts, unsoundActor): the two routes by which a person an older log
 * names leaves with their memory, or has it erased, take one no other does
 * (card GV72).
 */
export const Actor = ActorShape.extend({
  id: z.string().min(1),
  memberships: z.array(z.string().min(1)),
}).meta({
  description:
    "Who acts: id, the level it reads as, its member scopes, and the provenance kind of what it writes. On a server with credentials (ADR 0042) the id and level must be the credential's and the memberships a subset of its own, and the source sent is ignored for the credential's; in process and under --insecure-loopback it is taken as the caller asserts it.",
});

// Every event's ts is the server's own clock (card RV5, finding RV-SRF-2;
// ADR 0027, amendment proposed by RV5): a request names no time of its own,
// and a request that tries is refused by its strict schema (400). A read
// alone takes `at`, as the time validity windows are judged at.
const validAt = Timestamp.optional().meta({
  description:
    "The time validity windows are judged at, UTC ISO 8601, when the reader asks what was true at another time. The read itself happens at the server's clock: its event's ts, and the time status, ttl and grant expiry are judged at. It sweeps nothing, and the read event's reason records it.",
});

/**
 * What a delegated person act names (card TW62, ADR 0071): the plan it was
 * confirmed on, in core's words for its subject as it stands (POST
 * /acts/plan), and whether the client asked the person. Read only when the
 * act is delegated (a key marked for delegation, or the MCP authority
 * client's header): the person's own act names neither.
 */
const planField = z.string().min(1).max(PLAN_MAX).optional().meta({
  description:
    "Under delegation, the plan the act was confirmed on (POST /acts/plan); required then, refused under engram/delegated/plan when absent and engram/delegated/stale when it no longer names the act's subject as it stands. Ignored on the person's own act.",
});
const askedField = z.enum(["elicitation"]).optional().meta({
  description:
    "elicitation: the calling surface (the MCP agent profile) asked the person through the client and the client answered accept. In process it is recorded as the person's acceptance; over HTTP as the surface's claim (card TW62's review, finding 4). It raises nothing, and a call that is not delegated may not state it (400).",
});

export const WriteRequest = z.strictObject({
  actor: Actor,
  item: z.record(z.string(), JsonValue).meta({
    description:
      "A MemoryItem (#/components/schemas/MemoryItem) as the caller assembles it; the plane validates it and denies an invalid one with the event engram/write/schema.",
  }),
});

export const WriteResponse = z.strictObject({
  item: MemoryItem.nullable(),
  event: MemoryEvent,
  retention: z.array(MemoryEvent),
});

export const CheckResponse = z.strictObject({
  decision: z.enum(["allow", "deny", "ask"]),
  reason: z.string(),
  policy_id: z.string(),
});

/**
 * Why a read is made (card GV10): one of the policy's purposes.list, which
 * selects the actor's clearance entries for that purpose and lets the
 * purpose's reach cap them; it can only lower what the actor reaches.
 */
const readPurpose = z.string().optional().meta({
  description:
    "Why the read is made (card GV10): one of the policy's purposes.list (refused, 400, otherwise, and under a policy that lists none). It selects the actor's clearance entries for that purpose, which the purpose's reach caps: it can only lower what the actor reaches. Recorded in the read event's reason. Absent: the clearance of a read declaring none.",
});

/** Card GV59d3: read every file of the store before this read, whatever its stamp says. */
const fullCheck = z.boolean().optional().meta({
  description:
    "Read every file of the store again before this read, whatever its stamp says (card GV59d3, ADR 0077), as the server does by itself at least every ten minutes. It changes no answer but by an edit a stamp could not show. Absent or false: only the files whose stamps say they may have changed. Nothing with no store.",
});

export const ReadRequest = z.strictObject({
  actor: Actor,
  text: z.string().optional(),
  at: validAt,
  purpose: readPurpose,
  full_check: fullCheck,
});

/** A read of one item by its id (card E8.14); the id is the path's `itemId`. */
export const ReadByIdRequest = z.strictObject({
  actor: Actor,
  at: validAt,
  purpose: readPurpose,
  full_check: fullCheck,
});

export const ScopesRequest = z.strictObject({ actor: Actor });
export const VisibleScope = z
  .strictObject({ scope: z.string(), via: z.enum(["membership", "grant"]) })
  .meta({
    description:
      "A scope the actor can see: `membership`, a member scope the read matrix lets its level read; `grant`, otherwise, the scope of an item a read now admits through a live grant (card E8.14).",
  });

export const RetentionReport = z.strictObject({
  decision: z.enum(["allow", "deny"]),
  events: z.array(MemoryEvent),
  expired: z.array(z.string()),
  evicted: z.array(z.string()),
});

const RefusedRecord = z.strictObject({
  item_id: z.string(),
  key: z.string().meta({
    description: "What in the store holds it: its file, where the store is one of files.",
  }),
  reason: z.string(),
  policy_id: z.string(),
});

export const AdoptReport = z.strictObject({
  listed: z.int().nonnegative(),
  allowed: z.int().nonnegative(),
  denied: z.int().nonnegative(),
  unchanged: z.int().nonnegative(),
  refused: z.int().nonnegative().meta({
    description:
      "Records refused when last judged, which the store still holds as they were then: what they say now is not in the log, which may hold an earlier version. Each is judged again once its content changes; until then it is counted at every adoption, with no new event (card GV54).",
  }),
  refused_by_rule: z
    .record(z.string(), z.int().positive())
    .meta({ description: "How many of `refused` each rule refused." }),
  deferred: z.int().nonnegative(),
  retired: z.int().nonnegative(),
  denials: z.array(RefusedRecord),
  refusals: z.array(RefusedRecord).meta({
    description:
      "The first 50 of the records `refused` counts, in id order, each with the rule and the reason it was refused for.",
  }),
  refusals_more: z
    .int()
    .nonnegative()
    .meta({ description: "How many of `refused` are not among `refusals`." }),
  retirements: z.array(z.strictObject({ item_id: z.string(), reason: z.string() })),
  evictions: z.array(MemoryEvent),
});

export const StoreSync = z
  .strictObject({
    store: z.strictObject({ name: z.string(), root: z.string(), scope: z.string() }),
    retention: RetentionReport,
    adoption: AdoptReport,
  })
  .meta({
    description:
      "What the workspace did before the read, as the store's owner: its retention sweep, then the adoption of the store's own memories (ADR 0025, decision D8).",
  });

export const ScopesResponse = z.strictObject({
  scopes: z.array(VisibleScope),
  event: MemoryEvent,
  sync: StoreSync.nullable(),
  policy: z
    .string()
    .meta({ description: "The policy the listing was decided under: <id> v<version>." }),
});

export const ReadResponse = z.strictObject({
  items: z.array(MemoryItem),
  explanations: z.array(Explanation),
  filtered: z.int().nonnegative(),
  event: MemoryEvent,
  sync: StoreSync.nullable(),
  policy: z
    .string()
    .meta({ description: "The policy the read was decided under: <id> v<version>." }),
});

// The guard call (card GV1; ADR 0073, decisions 3, 6 and 7): one governed
// call ahead of the model. Its response carries no event, so no counter of
// what others appended: no dense seq, no sync report and no chain head.
export const GuardRequest = z.strictObject({
  actor: Actor,
  question: z.string().min(1).meta({
    description:
      "The question the model is about to be asked, matched as POST /read matches its text; refused (400) without a word in it.",
  }),
  k: z
    .int()
    .min(1)
    .max(GUARD_K_MAX)
    .optional()
    .meta({
      description: `How many of the admitted, ranked items to return: 1 to ${GUARD_K_MAX}, default ${GUARD_K_DEFAULT}.`,
    }),
  purpose: z.string().optional().meta({
    description:
      "Why the context is wanted (card GV10): one of the policy's purposes.list (refused, 400, otherwise). It selects the actor's clearance for that purpose, by category, which the purpose's reach caps; an item above it is out of the actor's reach, never counted, its partition of the text index never read.",
  }),
  audience: z
    .array(z.string().min(1))
    .max(GUARD_AUDIENCE_MAX)
    .optional()
    .meta({
      description: `Who will see or hear the answer (card GV34): up to ${GUARD_AUDIENCE_MAX} actor ids, such as a channel's or a meeting's members, a repeated id counting toward that number here though it adds no one. The server resolves each id from the credentials it holds (its key file and subjects file, or --audience-keys in process and under --insecure-loopback), never from the request, so no caller describes a member's memberships; an id held with several memberships or levels resolves to each. An item is then admitted only when the actor and every member may read it (by a readable scope or a live grant, no withhold keeping it from them, and cleared for it at the lowest clearance among them, in its category, for the purpose); an item one of them may not read is out of the guard's reach, never returned or counted, so the answer is the same whether it exists or not. The audience only narrows. The actor's own id is left out; empty, or naming only the actor, the guard is as without it. An id the server cannot resolve refuses the whole guard (400), nothing decided or recorded, in the same words whichever id it was; the read event records the audience's size and a digest of its ids, never an id.`,
    }),
  deadline_ms: z
    .number()
    .min(0)
    .max(GUARD_DEADLINE_MAX_MS)
    .optional()
    .meta({
      description: `The time the whole call may take, in milliseconds from the guard's start (card GV7): 0 to ${GUARD_DEADLINE_MAX_MS}. It bounds the wait for the log's lock (a lock not taken in time answers an empty context with decision_id null and policy_id ${GUARD_DEADLINE_ID}, recorded nowhere), the fetch's size on a server built with the text index, and the rank, which stops with what it has scored; the read filter runs on every fetched candidate whatever the deadline. A cut call answers complete false and says where in cut. On a server with admission control (card GV22) the time the guard waited for its turn counts against it. Not covered: the final sync of the read event's commit and a store's own fetch.`,
    }),
  candidates: z
    .array(z.string().meta({ format: "uuid" }))
    .max(GUARD_CANDIDATES_MAX)
    .optional()
    .meta({
      description: `Bring your own retriever (card GV40): up to ${GUARD_CANDIDATES_MAX} item ids an external retriever proposes, in its order. The guard then matches the question against nothing and returns the subset the read filter admits for the actor, in that order, each explained with its rank among the admitted ids as its relevance, capped at k; an id the plane does not hold and one the actor may not read are dropped alike, without a sign. Each id brings one item at most: the one stored under its exact spelling, else under its hex digits in lower case, else in upper case; one id in two spellings counts once, at its first. Refused (400) for more ids or one that is not an item id. Timing parity and noninterference do not hold for the system the retriever is part of, since it has seen items the actor may not read: run it inside the organisation's trust boundary.`,
    }),
});

export const GuardAdoption = z
  .strictObject({
    interval_ms: z.int().positive(),
    age_ms: z.int().nonnegative().multipleOf(1000).nullable(),
  })
  .meta({
    description:
      "The store's adoption, which the guard never runs itself (card GV1): the server adopts the store's own memories in the background every interval_ms; age_ms is the time since its last pass ended, rounded down to whole seconds (so a multiple of 1000), null before the first; the same for every asker of the server at one moment. A record written into the store reaches a guard at most one interval and one pass later; POST /read adopts at once. The guard's adoption is null when the server runs no background adoption: engram serve and engram mcp run one whenever they hold a store, so there it means no store.",
  });

/** Card GV7: where and why a guard did not run every stage in full. */
export const GuardCut = z
  .strictObject({
    rule: z
      .enum([
        GUARD_DEADLINE_ID,
        GUARD_FETCH_LIMIT_ID,
        GUARD_CONNECTION_LOST_ID,
        GUARD_OVERLOADED_ID,
        GUARD_RATE_ID,
      ])
      .meta({
        description: `${GUARD_DEADLINE_ID}: the deadline cut it; ${GUARD_FETCH_LIMIT_ID}: the fetch on the text index left out a live match at the server's own limit; ${GUARD_CONNECTION_LOST_ID}: the connection to the log's database was lost in the middle of the call (card GV21), so nothing was released, and the next call connects again; nothing was committed either, unless the connection went while the commit was on its way, when the log may hold a read event no answer named; ${GUARD_OVERLOADED_ID}: admission control refused it, the server's queue of guards full or its wait past the bound (card GV22); ${GUARD_RATE_ID}: admission control refused it, its actor past its rate or holding its share of the queue (card GV22).`,
      }),
    stage: z.enum(["lock", "fetch", "rank", "admission"]).meta({
      description:
        "lock: the deadline passed before the log's lock was taken, or the connection to the log's database was lost (nothing released); fetch: the fetch left out a live match; rank: the rank stopped at the deadline with admitted candidates unranked; admission: refused before the plane was called, nothing decided or recorded, with a Retry-After header (card GV22).",
    }),
    fetched: z.int().nonnegative().meta({
      description: "The candidates the read filter judged: every one it fetched.",
    }),
    ranked: z.int().nonnegative().meta({
      description: "Of those it admitted, how many were ranked before the cut.",
    }),
  })
  .meta({
    description:
      "Card GV7: the admitted items a guard returns never depend on its deadline being met, only which of them are fetched, ranked and returned. The read event's reason records the same cut by counts alone.",
  });

// No stage timing (card GV1's fix pass, finding 1): a resolve and a fetch scan
// the whole log, so their times grow with what the asker may not read; they
// go to the operator's decision export (engram.guard.<stage>_ms) instead.
export const GuardResponse = z.strictObject({
  items: z.array(MemoryItem),
  explanations: z.array(Explanation).meta({
    description:
      "Each returned item's explanation, in rank order. Its score's components are a read's (relevance, confidence, recency); with candidates the relevance alone, the item's rank among the admitted ids; on a server whose guards search the text index (every one but engram serve --retrieval store) one term:<word> component per question word the item holds, or, for an item whose content may be stored sealed, term#<n>, the place of that word among the question's words from 1 (stopwords left out), so no row of the log keeps a word of sealed content.",
  }),
  filtered: z.int().nonnegative().meta({
    description:
      "The read's own count, not a count of what the guard returned: the items in the asker's reach (a scope it may read as a member, or a grant naming it) that match the question (with candidates, that the retriever proposed) and that the read filter removed: outside their validity window, not active, past their ttl, or reached through a grant whose class or expiry fails. Never an item outside the asker's reach, one a withhold keeps from it, or an admitted item the cap cut.",
  }),
  decision_id: z.string().nullable().meta({
    description:
      "The id of the read event the guard appended, committed before this answer left; POST /explain/{readId} takes it. Null when its deadline passed before the log's lock was taken (card GV7) or when admission control refused it (card GV22), and nothing was decided or recorded; null too when its connection to the log's database was lost (card GV21): nothing was released.",
  }),
  policy_id: z.string().meta({
    description: `The read rule the guard was decided under, as its read event records it; ${GUARD_DEADLINE_ID} when its deadline passed before anything was decided; ${GUARD_CONNECTION_LOST_ID} when its connection to the log's database was lost (card GV21); ${GUARD_OVERLOADED_ID} or ${GUARD_RATE_ID} when admission control refused it (card GV22).`,
  }),
  complete: z.boolean().meta({
    description:
      "Whether the guard ran every stage in full: false exactly when cut is not null (card GV7).",
  }),
  cut: GuardCut.nullable().meta({
    description: "Where and why the guard did not run every stage in full, or null (card GV7).",
  }),
  adoption: GuardAdoption.nullable().meta({
    description:
      "The background adoption's interval and age; null when this server runs none (no store, or a one-shot command in process).",
  }),
  policy: z
    .string()
    .meta({ description: "The policy the guard was decided under: <id> v<version>." }),
});

// The guard's statistics (card GV23): the operator's surface. Times and
// counts since the server started, per stage, never per actor, scope or item.
/** The bucket bounds of every guard histogram, in milliseconds (card GV23); one more bucket holds what is above the last. */
export const GUARD_STATS_BUCKETS_MS = [
  0.1, 0.25, 0.5, 1, 2, 3, 5, 8, 10, 15, 20, 30, 50, 75, 100, 150, 250, 500, 1000, 2500, 5000,
  10000,
] as const;
/** What a guard histogram is kept for: the five stages, the plane's whole call, and the served time. */
export const STATS_STAGES = [
  "resolve",
  "fetch",
  "filter",
  "rank",
  "record",
  "guard",
  "served",
] as const;
export const StatsStage = z.enum(STATS_STAGES);
/** The surface a guard came through: in process, HTTP, the MCP server over stdio, or over its HTTP transport. */
export const StatsSurface = z.enum(["in_process", "http", "mcp_stdio", "mcp_http"]);

export const PercentileBound = z
  .strictObject({
    above_ms: z.number().nonnegative(),
    at_most_ms: z.number().positive().nullable(),
  })
  .meta({
    description:
      "The bucket that holds a percentile: above above_ms and at most at_most_ms (null: above the last bound). Fixed buckets make a percentile approximate; this is its bound, never a point.",
  });

export const GuardHistogram = z
  .strictObject({
    count: z.int().nonnegative(),
    counts: z.array(z.int().nonnegative()).meta({
      description:
        "Observations per bucket, in the order of buckets_ms, then one for above the last bound.",
    }),
    p50_ms: PercentileBound.nullable(),
    p99_ms: PercentileBound.nullable(),
  })
  .meta({
    description:
      "One stage's histogram: counts per fixed bucket and the buckets holding p50 and p99. No exact time, sum or maximum is kept or answered (card GV23's fix pass), so a reader learns a guard's time to its bucket only.",
  });

const StageHistograms = z.strictObject(
  Object.fromEntries(STATS_STAGES.map((s) => [s, GuardHistogram])) as Record<
    (typeof STATS_STAGES)[number],
    typeof GuardHistogram
  >,
);
const SurfaceCounts = z.partialRecord(StatsSurface, z.int().positive());

export const ColdPathStats = z
  .strictObject({
    guards: z.int().nonnegative(),
    surfaces: SurfaceCounts,
    stages: StageHistograms,
  })
  .meta({
    description:
      "The guards of one cold path, kept apart from the warm histograms and bucketed as they are: no exact time, even for the one first guard after start.",
  });

export const GuardBudget = z
  .strictObject({
    p50_ms: z.number().positive(),
    p99_ms: z.number().positive(),
    stages_ms: z.strictObject({
      resolve: z.number().positive(),
      fetch: z.number().positive(),
      filter: z.number().positive(),
      rank: z.number().positive(),
      record: z.number().positive(),
    }),
    source: z
      .string()
      .meta({ description: "Where the budget was read from, as the caller names it." }),
  })
  .meta({
    description:
      "Card GV2's proposed level (p50 and p99 of the served time) and each stage's proposed share of it, as research/configs/perf-budget.json's guard block states them.",
  });

export const SloRow = z.strictObject({
  stage: StatsStage,
  quantile: z.enum(["p50", "p99"]),
  limit_ms: z.number().positive(),
  observed: PercentileBound.nullable(),
  guards: z.int().nonnegative(),
  verdict: z.enum(["within", "over", "spans", "too_few"]).meta({
    description:
      "within: the percentile's bucket ends at or under the limit; over: it starts at or above it; spans: the bucket holds the limit; too_few: fewer warm guards than the percentile needs (2 for p50, 100 for p99). The rows are card GV2's table's: the served time's p50 and p99 against the level, each stage's p50 against its share. Never a verdict on the registered level.",
  }),
});

export const SloReport = z.strictObject({
  what: z.string(),
  source: z.string(),
  rows: z.array(SloRow),
});

export const GuardStatsRequest = z.strictObject({
  budget: GuardBudget.optional().meta({
    description:
      "Compare the warm guards with this budget as card GV2's table does (the served time's p50 and p99 against the level, each stage's p50 against its share); engram guard stats --slo sends research/configs/perf-budget.json's.",
  }),
});

export const GuardStatsResponse = z.strictObject({
  since: z
    .string()
    .meta({ description: "When this server's app started keeping them (its clock)." }),
  buckets_ms: z.array(z.number().positive()),
  guards: z
    .int()
    .nonnegative()
    .meta({ description: "Guards answered since then, cold ones included." }),
  surfaces: SurfaceCounts,
  warm: z.strictObject({
    guards: z.int().nonnegative(),
    stages: StageHistograms,
    by_surface: z.partialRecord(StatsSurface, StageHistograms),
  }),
  cold: z.strictObject({
    first_after_start: ColdPathStats.nullable(),
    after_policy_reload: ColdPathStats.nullable(),
    after_reach_epoch: ColdPathStats.nullable(),
  }),
  released_nothing: z
    .strictObject({
      deadline: z.int().nonnegative().nullable().meta({
        description:
          "A deadline that left nothing (card GV7): a guard with a deadline whose cut was the deadline's and that returned no item, the log's lock not taken in time among them. Never null on this server.",
      }),
      overload: z
        .int()
        .nonnegative()
        .nullable()
        .meta({
          description: `An overloaded server's refusal (card GV22): admission control refused the guard before the plane was called (${GUARD_OVERLOADED_ID}), its queue full or its wait past the bound. Zero on a server built without admission control. Never null on this server.`,
        }),
      rate: z
        .int()
        .nonnegative()
        .meta({
          description: `A guard admission control refused because its actor was past its rate or held its share of the queue (card GV22, ${GUARD_RATE_ID}).`,
        }),
      unavailable: z.int().nonnegative().meta({
        description:
          "A log that could not answer (a 500 or 503 from the guard route, or a guard whose connection to the log's database was lost, card GV21).",
      }),
    })
    .meta({
      description:
        "Guards that released nothing, by reason. None is held for a later append (plan rule 5). A null count is not measured on this server yet, never an observed zero.",
    }),
  deadlines: z
    .strictObject({
      guards: z.int().nonnegative().meta({ description: "Guards answered with a deadline." }),
      cut: z.int().nonnegative().meta({
        description: "Of those, the ones that did not run every stage in full (complete false).",
      }),
      late: z.int().nonnegative().meta({
        description:
          "Of those with a served time, the ones answered later than their deadline plus tolerance_ms, from the request reaching the app on the server's timer.",
      }),
      timed: z.int().nonnegative().meta({
        description: "Of those, the ones with a served time (the server has a timer).",
      }),
      tolerance_ms: z.number().nonnegative().meta({
        description:
          "What the deadline does not cover and a guard may take beyond it before it counts as late: the read event's final sync and the work before and after the plane's call (card GV7, proposed: 5 ms).",
      }),
      miss_rate: z.number().min(0).max(1).nullable().meta({
        description: "late divided by timed; null before any guard with a deadline was timed.",
      }),
    })
    .meta({
      description:
        "The deadline-miss rate (card GV7; ADR 0073, decision 5): counts since this server started, never per actor, scope or item.",
    }),
  adoption: z
    .strictObject({
      passes: z.int().nonnegative(),
      failures: z.int().nonnegative(),
      last_error: z.string().nullable().meta({
        description: "The last failure's error class only, never its message (a path, a record).",
      }),
      stopped_hung: z.boolean(),
    })
    .nullable(),
  snapshot: z
    .strictObject({
      hits: z.int().nonnegative().meta({
        description:
          "Reads whose reach was served from a principal snapshot (card GV4), and guards on a server started with --retrieval store. A guard on the text index resolves no reach and is in none of these counts (card GV59d1).",
      }),
      builds: z.int().nonnegative().meta({ description: "Snapshots built from the projection." }),
      carried: z.int().nonnegative().meta({
        description:
          "Snapshots brought forward from a shell by its events (card GV51), in place of a build.",
      }),
      refused: z.int().nonnegative().meta({
        description:
          "Snapshots refused under the log's lock (an event that can change reach appended between the look and the lock), so the read ran again whole.",
      }),
      hit_rate: z.number().min(0).max(1).nullable().meta({
        description: "hits divided by hits, builds and carried; null before any read resolved.",
      }),
    })
    .nullable()
    .meta({
      description:
        "The principal snapshot's counts on this server's log handle since it opened (card GV4; card GV52's row 10, the console's latency panel): every reader's together, never per actor, scope or item; null when the server keeps no handle counts. Like the rest of the statistics, the operator's, and refused under responses.noninterference.",
    }),
  notes: z.array(z.string()),
  slo: SloReport.optional(),
});

// View as (card GV24): which of the items the viewer may read a named
// actor's guard would be given. Like the guard's, its answer carries no
// event, so no seq; it names the viewer's read event by id.
export const ViewAsRequest = z.strictObject({
  /** The viewer: whose read bounds the answer. */
  actor: Actor,
  /** The actor whose guard is viewed, as the viewer describes it; whatever it describes, the answer stays inside the viewer's own read. */
  as: Actor,
  question: z.string().min(1).meta({
    description:
      "The question that actor's assistant would be asked; refused (400) without a word in it.",
  }),
  purpose: z.string().optional().meta({
    description:
      "The viewed guard's purpose (card GV10): one of the policy's purposes.list (refused, 400, otherwise). The viewer's own read declares none.",
  }),
  k: z
    .int()
    .min(1)
    .max(GUARD_K_MAX)
    .optional()
    .meta({
      description: `The viewed guard's cap: 1 to ${GUARD_K_MAX}, default ${GUARD_K_DEFAULT}.`,
    }),
});

export const ViewAsRow = z.strictObject({
  /** The item as the viewer's own read disclosed it. */
  item: MemoryItem,
  rank: z.int().positive().meta({ description: "Its rank in the viewer's read." }),
  /** The viewer's own explanation of it. */
  explanation: Explanation.nullable(),
  admitted_by: z.string().meta({
    description:
      "The read rule that admitted it to the actor viewed (a scope's row, or a grant's).",
  }),
  level: z.enum(["public", "normal", "private", "sensitive"]).meta({
    description: "Its effective sensitivity level under the policy (card GV10).",
  }),
  category: z
    .string()
    .meta({ description: "Its effective category under the policy (card GV10)." }),
});

export const ViewAsResponse = z.strictObject({
  viewed: z
    .strictObject({ id: z.string(), level: Actor.shape.level, memberships: z.array(z.string()) })
    .meta({
      description:
        "The actor viewed as the viewer described it, its scopes distinct and sorted. The server did not check the description, so the answer is about an actor with this level and these scopes, not about the person the id names.",
    }),
  purpose: z.string().nullable(),
  rows: z.array(ViewAsRow).meta({
    description: `The items the viewed actor's guard would be given among the viewer's own read of the question (its first ${GUARD_CANDIDATES_MAX} by rank), in the viewer's rank order, capped at k. Nothing about an item the viewer may not read, and no count: an item the viewed actor reaches beyond the viewer is not named, counted or hinted at. An item they reach only through a grant is shown to the item's owner alone, since who an item is granted to is its owner's to know (ADR 0047); it takes no place under the cap. The viewed actor's own guard ranks everything it reaches, so it may rank these items below its cap.`,
  }),
  decision_id: z.string().meta({
    description:
      "The id of the viewer's read event, whose reason ends `; viewing as <actor> (level <level>, member of <scopes>)` (and ` for purpose <p>`), the actor as the viewer described it; nothing is recorded in the viewed actor's name.",
  }),
  policy_id: z.string().meta({ description: "The read rule the viewer's read was decided under." }),
  policy: z.string().meta({ description: "The policy: <id> v<version>." }),
});

// The withheld-recall counts (card GV24): per purpose, never content.
export const WithheldRequest = z.strictObject({
  minimum: z
    .int()
    .min(WITHHELD_MINIMUM)
    .multipleOf(WITHHELD_STEP)
    .optional()
    .meta({
      description: `The smallest count answered: a count from 1 to minimum - 1 is answered null. At least ${WITHHELD_MINIMUM} (the default) and a multiple of ${WITHHELD_STEP}, the step counts are told in; more hides more.`,
    }),
});

export const WithheldRow = z.strictObject({
  purpose: z
    .string()
    .nullable()
    .meta({ description: "The purpose, or null for guards declaring none." }),
  shown: z.boolean().meta({ description: "Whether the purpose's guards are shown." }),
  guards: z.int().nonnegative().nullable().meta({
    description:
      "Guards declaring it, from the log's own record, as the step it lies in, rounded down (n means n to n + step - 1); null, not shown, from 1 to minimum - 1, or when the rest of every guard in the log, or of POST /guard/stats' guards, would be from 1 to 4.",
  }),
  released_nothing: z.int().nonnegative().nullable().meta({
    description:
      "Of those, the guards that returned no item, as its step; null when it is from 1 to minimum - 1, the rest of the purpose's guards from 1 to 4, or the purpose not shown.",
  }),
  cut_by_clearance: z
    .array(
      z.strictObject({
        category: z.string(),
        items: z.int().nonnegative().nullable(),
      }),
    )
    .meta({
      description:
        "Per declared category (then undeclared, when any item is in a category the policy no longer declares): the active items no clearance for this purpose reaches, so no reader but their owner is given them under it, as its step; null from 1 to minimum - 1; empty when the policy turns clearance off.",
    }),
});

export const WithheldResponse = z.strictObject({
  minimum: z.int().min(WITHHELD_MINIMUM),
  step: z.int().positive().meta({
    description:
      "The step counts are told in: a count n means n to n + step - 1, and 0 means none.",
  }),
  clearance: z.boolean().meta({ description: "Whether the policy turns the clearance filter on." }),
  purposes: z.array(WithheldRow),
  notes: z.array(z.string()),
  policy: z.string(),
});

export const ExplainRequest = z.strictObject({ actor: Actor });
export const ExplainResponse = z.strictObject({
  read_id: z.string(),
  explanations: z.array(Explanation),
  counts: ReadCounts.nullable().meta({
    description:
      "The counts the read event's reason records as its reader is shown them (core's readerCounts, decision 5 of the Gate B plan); null for a read event written before that format, for a read a rollup moved out of the log (its counts are in the rollup's file, which rolled_up names; card GV18), and on a server under --noninterference (card GV31), so null alone never says which. They never carry out_of_reach, the count of items outside the reader's reach, which only the log keeps (card RD2). Audit data for the human inspector: a surface that answers a model (the MCP tools, the pi extension) does not pass the counts on.",
  }),
  rolled_up: z
    .strictObject({ rollup: z.int().positive(), file: z.string(), sha256: z.string() })
    .optional()
    .meta({
      description:
        "Present only when the read was rolled up (card GV18, `engram log rollup`): its explanations and its reason's counts left the log for that rollup's file, which the operator keeps, so explanations is empty and counts null. Absent for every other read, whose answer is as before. On a server under --noninterference (card GV31) it holds sha256 alone: the rollup's number and the file's name, which carries it, count the earlier rollups, which another actor's read can make (GV18's fourth review); the operator finds the file by the read's seq or its sha256.",
    }),
});

export const PromoteRequest = z.strictObject({
  actor: Actor,
  item_id: z.string(),
  to: z.string(),
  review: z.boolean().optional(),
  // Card GV50, item 5: a promotion pinned to the version its plan showed.
  reviewed_version: z.int().positive().optional().meta({
    description:
      "The item version the promoter's plan showed: a promotion of any other version is refused (engram/approval/stale), so it never lands on content changed since. Never stored.",
  }),
});

export const GateResponse = z.strictObject({
  decision: z.enum(["allow", "deny", "ask"]),
  item: MemoryItem.nullable(),
  event: MemoryEvent,
  events: z.array(MemoryEvent),
});

// The approval queue (card E8.8 over card E2.19, ADR 0053): the projection
// Plane.approvals gives one actor, and an approver's two decisions.
const reviewedVersion = z.int().positive().optional().meta({
  description:
    "The item version the approver reviewed: a decision on any other version is refused (engram/approval/stale), so it never lands on content changed since it was reviewed.",
});

export const ApprovalsRequest = z.strictObject({
  actor: Actor,
  // Card TW24: an ingest batch is a filter on the queue. Absent, the queue is as before.
  batch: BatchFilter.shape.batch,
  source: BatchFilter.shape.source,
  facet: BatchFilter.shape.facet,
  kind: BatchFilter.shape.kind,
  // Card GV59d2: a decision on one item asks about that item alone.
  item_id: z.string().optional().meta({
    description:
      "Only the requests on this item, of those the actor may see; an id that names nothing the actor may see gives none, held or never held alike. Given alone, without batch, source, facet or kind.",
  }),
});

/** A review-first mark as a held answer names it (card TW18). */
export const HeldMarkShape = z
  .strictObject({
    id: z.string(),
    target: z.enum(["facet", "asker", "all"]),
    facet: z.string().nullable(),
    asker: z.string().nullable(),
  })
  .meta({ description: "A review-first mark that held a twin's answer (card TW18)." });

export const QueuedRequest = z
  .strictObject({
    item_id: z.string(),
    version: z
      .int()
      .positive()
      .meta({ description: "The item version the request was opened on." }),
    scope: z.string().meta({ description: "The item's scope when the request opened." }),
    target: z.string().meta({ description: "Where the promotion would land." }),
    opened_by: z
      .string()
      .meta({ description: "The event that opened it: a held write or a gate ask." }),
    opened_at: Timestamp,
    requester: z.string(),
    route: z.string().nullable().meta({
      description:
        "The route's scope or level; null when none applies, and approval is ADR 0026's review.",
    }),
    approvers: z.array(z.string()),
    expires_at: Timestamp.nullable(),
    restore: z.boolean().meta({
      description:
        "A drift restore's request on a retired procedure (card D4), approved by presenting the replay again (Plane.revalidate), not by approve.",
    }),
    state: z
      .enum(["pending", "approved", "denied", "expired", "answered", "released", "edited"])
      .meta({
        description:
          "answered: a question asked of the actor (card TW16) its owner answered with a note or a grant; released: a twin's answer held for its owner's review (card TW18) that its owner released, its text delivered to its asker; edited: a held answer its owner edited, whose new version opens the next request; the other states as any request's.",
      }),
    due: z.boolean().meta({
      description:
        "Pending and past expires_at at the server's clock: the next approval attempt records it expired.",
    }),
    closed_by: z.string().nullable(),
    closed_at: Timestamp.nullable(),
    closed_under: z.string().nullable(),
    closer: z.string().nullable(),
    may_decide: z.boolean().meta({
      description:
        "The actor may approve it now: pending, not due, the actor an approver its route names, and the promotion gate would allow the review. On a question (card TW16): the actor is its owner, acting as user, and may answer or decline it.",
    }),
    ask: z
      .strictObject({
        asker: z.string(),
        question: z.string().nullable().meta({
          description:
            "The asker's words, shown to the owner alone; null once an offboarding of the asker erased them.",
        }),
        held: z.string().nullable().meta({
          description:
            "The rule that held the question when the injection screen or a content guard did; else null.",
        }),
      })
      .optional()
      .meta({
        description:
          "Present only on a question asked of the actor (card TW16, ADR 0053 as amended): a request answered with a note or a grant (/approvals/answer) or declined (/approvals/refuse), never approved.",
      }),
    hold: z
      .strictObject({
        asker: z.string(),
        read_id: z.string().meta({ description: "The asker's ask the held answer answers." }),
        cited_item_ids: z.array(z.string()),
        text: z.string().nullable().meta({
          description:
            "The answer's text as it waits, shown to its owner alone; null once an offboarding erased it.",
        }),
        held_by: z.array(HeldMarkShape).nullable().meta({
          description: "The review-first marks that held it; null when the write gate held it.",
        }),
        held_under: z.string().meta({ description: "The rule its request was opened under." }),
      })
      .optional()
      .meta({
        description:
          "Present only on a twin's answer held for the actor's review (card TW18, ADR 0053 as amended): released (/twin/held/release), edited (/twin/held/edit) or declined (/approvals/refuse), never approved.",
      }),
  })
  .meta({
    description:
      "One request of the approval queue (card E2.19, ADR 0053), as Plane.approvals gives it to the actor: no item content, which the read filter withholds from a candidate.",
  });

export const ApprovalsResponse = z.strictObject({
  requests: z.array(QueuedRequest),
  policy: z.string().meta({ description: "The policy the queue is routed by: <id> v<version>." }),
});

export const ApproveRequest = z.strictObject({
  actor: Actor,
  item_id: z.string(),
  to: z.string().meta({ description: "The request's target scope, as the queue names it." }),
  reviewed_version: reviewedVersion,
});

// Ask the person (card TW16; ADR 0063 decision 8; ADR 0053 as card TW16
// amends it): the asker's question, the asker's own list, and the owner's
// answer. A decline is /approvals/refuse.
export const AskPersonRequest = z.strictObject({
  actor: Actor,
  person: z.string().meta({
    description: "Whom to ask, as their person scope: person:<id>. Never the actor itself.",
  }),
  question: z
    .string()
    .min(1)
    .max(ASK_QUESTION_MAX)
    .meta({
      description: `The question, at most ${ASK_QUESTION_MAX} characters: kept as a candidate of kind external in the person's scope, shown to the person alone, never read, promoted or granted; at most ${ASK_OPEN_LIMIT} open per asker and person.`,
    }),
});
export const AskPersonResponse = z
  .strictObject({
    decision: z.enum(["allow", "deny"]),
    ask_id: z.string().nullable().meta({ description: "The question's id; null when refused." }),
    expires_at: Timestamp.nullable(),
    event: MemoryEvent,
    message: z.string(),
    policy: z.string(),
  })
  .meta({
    description:
      "What an ask did (card TW16): one event either way. Its answer is the same for a person the log never held as for a live one; not for an offboarded person, whose questions the asker's list shows closed and, under erasure.mode shred, whose scope refuses a new one (card TW28's).",
  });
export const AsksRequest = z.strictObject({ actor: Actor });
export const AskStatus = z
  .strictObject({
    ask_id: z.string(),
    person: z.string(),
    question: z.string().nullable(),
    opened_at: Timestamp,
    expires_at: Timestamp.nullable(),
    state: z.enum(["pending", "answered", "declined", "expired", "closed"]),
    closed_at: Timestamp.nullable(),
    answer: z.strictObject({ item_id: z.string(), expires: Timestamp.nullable() }).nullable().meta({
      description: "The item that answers it, read through a grant to the asker until expires.",
    }),
    reply: z.string().nullable().meta({ description: "The person's reply with a decline." }),
  })
  .meta({
    description:
      "One of the actor's own questions to others (card TW16): its words, whom it asked, its state, and the answer or the reply; never the person's items, route or approvers.",
  });
export const AsksResponse = z.strictObject({ asks: z.array(AskStatus), policy: z.string() });
export const AnswerAskRequest = z
  .strictObject({
    actor: Actor,
    ask_id: z.string(),
    note: z.string().min(1).max(ASK_NOTE_MAX).optional().meta({
      description:
        "Answer with a note of your own, written to your scope and granted to the asker.",
    }),
    class: z
      .enum(["semantic", "episodic"])
      .optional()
      .meta({ description: "The note's class; semantic when absent." }),
    item_id: z.string().optional().meta({
      description: "Answer with a time-boxed grant of an item you hold, instead of a note.",
    }),
    expires: Timestamp.optional().meta({
      description:
        "When the asker's grant ends; 30 days from now when absent; at most a year under the policy's grant cap (grants.expiry_cap).",
    }),
    plan: planField,
    asked: askedField,
  })
  .meta({
    description:
      "The owner's answer to a question asked of them (card TW16): a note or a grant, one of the two; an agent under the owner's delegated authority names its plan (card TW62).",
  });
export const AnswerAskResponse = z
  .strictObject({
    outcome: z.enum(["answered", "denied", "stale"]),
    decision: z.enum(["allow", "deny"]),
    answer_id: z.string().nullable(),
    grant: Grant.nullable(),
    event: MemoryEvent,
    events: z.array(MemoryEvent),
    message: z.string(),
  })
  .meta({
    description:
      "What an answer did (card TW16): the note or grant and the question's close, or one refusal; an agent under delegated authority answers on its plan (card TW62), and a question not the actor's answers as an unknown id.",
  });

export const RefuseRequest = z.strictObject({
  actor: Actor,
  item_id: z.string(),
  reason: z.string().meta({ description: "The approver's own reason; the event records it." }),
  to: z.string().optional().meta({
    description:
      "The request's target; else the item's own scope's request, else its only pending one (Plane.refuse).",
  }),
  reviewed_version: reviewedVersion,
  plan: planField,
  asked: askedField,
});

// Batch review of an ingest (card TW24 over core's approvals.ts): the plan of
// a batch, and its accept or reject act, one promote or refusal per request.
export { BatchActEntry, BatchDone, BatchFilter, BatchPlan, BatchPlanEntry, PlannedRequest };
export const ApprovalsBatchRequest = BatchFilter.extend({
  actor: Actor,
  act: z.enum(["accept", "reject"]).optional().meta({
    description:
      "The act on the planned requests: accept (the owner's acceptance, or a reviewer's approval, each pinned to the version the plan showed) or reject (a refusal with the reason). Absent, the call is the plan alone, which appends no event.",
  }),
  planned: z.array(z.strictObject(PlannedRequest.shape)).min(1).max(BATCH_MAX).optional().meta({
    description:
      "The requests of a plan to act on, each with the version and target the plan showed (its will list for accept). Given with act, and only with it.",
  }),
  reason: z.string().optional().meta({
    description: "The approver's own reason for a reject, recorded in every refusal's event.",
  }),
}).meta({
  description:
    "A batch of the approval queue (card TW24): the batch, source, facet and kind (at least one; only the actor's own items match), and with act and planned, the act over exactly those requests.",
});
export const ApprovalsBatchResponse = z
  .strictObject({
    plan: BatchPlan.meta({
      description: "The plan at the call's time; with an act, as it stood before the act.",
    }),
    done: BatchDone.nullable().meta({
      description: "What the act did, request by request; null for a plan alone.",
    }),
    policy: z
      .string()
      .meta({ description: "The policy the batch was decided under: <id> v<version>." }),
  })
  .meta({
    description:
      "A batch's plan and, with an act, what it did (card TW24): one promote or refusal per planned request, each its own event.",
  });

// The procedure queue (card E9.6 over core's plane/procedures.ts): the
// procedural items an actor may read as a member, each with what the log
// records of its admission and drift, a presented replay's check, and its
// admission through Plane.promote. The replay is the presenter's evidence
// (ADR 0046): the plane checks its form, its binding to the item and its
// split, and counts k of n itself, but cannot verify its rewards.
export const ReplayOutcome = z.strictObject({
  task: z.string(),
  seed: z.int(),
  without: z.number().meta({ description: "The task's own check without the procedure, 0 to 1." }),
  with: z.number().meta({ description: "The task's own check with the procedure, 0 to 1." }),
});

export const Replay = z
  .strictObject({
    item_id: z.string(),
    content_hash: z.string().meta({ description: "The strict content hash the replay installed." }),
    induced_from: z.array(z.string()),
    threshold: z.number(),
    outcomes: z.array(ReplayOutcome),
  })
  .meta({
    description:
      "A replay of one procedural candidate on held-out tasks (card D3, ADR 0046): the outcomes the plane derives the validation record from. Evidence the presenter gives, which the plane cannot verify: it checks its form, its binding to the item and its split, and counts k of n itself.",
  });

export const RecordInReason = z.strictObject({
  k: z.int().nullable(),
  n: z.int().nullable(),
  baseline: z.int().nullable(),
  replay_sha256: z.string().nullable(),
});

export const Presentation = z
  .strictObject({
    event_id: z.string(),
    ts: Timestamp,
    actor: z.string(),
    op: z.string(),
    decision: z.enum(["allow", "deny", "ask"]),
    policy_id: z.string(),
    reason: z.string(),
    kind: z.enum(["admission", "drift"]),
    record: RecordInReason.nullable().meta({
      description:
        "The counts and replay sha256 the event's reason states; the log keeps no replay, so this is all it records of one.",
    }),
  })
  .meta({ description: "One admission or drift event on a procedure, as the actor is shown it." });

export const ScanFinding = z.strictObject({
  rule: z.string(),
  class: z.enum(["shell-injection", "destructive", "exfiltration", "prompt-injection"]),
  severity: z.enum(["critical", "warn"]),
  field: z.string(),
  start: z.int(),
  end: z.int(),
});

export const DriftSettings = z.strictObject({
  environment_change: z.boolean(),
  period: z.number().nullable(),
  floor: z.number(),
  min_trials: z.number(),
});

/** The procedural variant of MemoryItem. */
const ProcedureItem = MemoryItem.options[0];

export const ProcedureEntry = z
  .strictObject({
    item: ProcedureItem,
    name: z.string().nullable(),
    description: z.string().nullable(),
    skill_md: z.string().nullable(),
    induction: z
      .strictObject({
        method: z.string(),
        sessions: z.array(z.strictObject({ id: z.string(), task: z.string().nullable() })),
      })
      .nullable(),
    presentations: z.array(Presentation),
    scan: z.strictObject({
      mode: z.enum(["off", "report", "hold"]),
      findings: z.array(ScanFinding).nullable().meta({
        description:
          "The scan's findings, null when the policy's scan is off. Each admission event's reason carries them too (card D5), and every member of the scope sees those reasons.",
      }),
      holds: z.boolean(),
    }),
    drift: z.strictObject({ settings: DriftSettings.nullable(), last: Presentation.nullable() }),
    request: QueuedRequest.nullable(),
    review: z.boolean().meta({
      description:
        "The actor does not own the item, so its presentation is a review (ADR 0026) that the approval route for its scope decides (ADR 0053).",
    }),
  })
  .meta({
    description:
      "One procedural item of the procedure queue (card E9.6). The queue is given to a user-sourced member of the item's scope only; any other actor gets an empty queue, since the timeline withholds a candidate from it.",
  });

export const ProceduresRequest = z.strictObject({ actor: Actor });

const ReplayRule = z.strictObject({
  replay_k: z.int(),
  replay_n: z.int(),
  threshold: z.number(),
});

export const ProceduresResponse = z.strictObject({
  procedures: z.array(ProcedureEntry),
  rule: ReplayRule,
  policy: z
    .string()
    .meta({ description: "The policy the queue is judged under: <id> v<version>." }),
});

export const CheckProcedureRequest = z.strictObject({
  actor: Actor,
  item_id: z.string(),
  replay: Replay,
  review: z.boolean().optional(),
  release: z.string().optional(),
});

export const TaskScore = z.strictObject({
  task: z.string(),
  runs: z.int(),
  without: z.number(),
  with: z.number(),
  passed: z.boolean(),
  baseline_passed: z.boolean(),
});

export const ProcedureCheck = z
  .strictObject({
    item_id: z.string(),
    replay_sha256: z.string(),
    judged_by: z.array(z.string()).meta({
      description: "The visible events whose reasons name this replay's sha256.",
    }),
    rule: ReplayRule,
    record: z
      .strictObject({
        k: z.int(),
        n: z.int(),
        threshold: z.number(),
        baseline: z.int(),
        replay_sha256: z.string(),
      })
      .nullable(),
    tasks: z.array(TaskScore),
    outcomes: z.array(ReplayOutcome),
    decision: CheckResponse,
    admission: z
      .strictObject({
        admitted: z.boolean(),
        held_for: z.string().nullable(),
        line: z.string(),
      })
      .meta({
        description:
          "Whether an admission on this replay would be made now, beside the counts (card TW42's review fix pass): admitted is the gate's allow; held_for names the rule that refuses an admission the record alone meets (procedures.person_content's engram/promote/person-content among them), null otherwise; line says both.",
      }),
  })
  .meta({
    description:
      "What a presented replay says of one item now (card E9.6): the counts the plane derives from it, the promotion gate's decision for the actor, and whether admission would follow; nothing stored, no event.",
  });

export const AdmitProcedureRequest = z.strictObject({
  actor: Actor,
  item_id: z.string(),
  to: z.string().meta({
    description:
      "The item's own scope: an admission is in place only, and any other scope for an item the actor can reach is 400 (core's admitProcedure).",
  }),
  replay: Replay,
  review: z.boolean().optional().meta({
    description:
      "Present as a reviewer (ADR 0026): the queue's `review`, true when the actor does not own the item.",
  }),
  reviewed_version: reviewedVersion,
  release: z.string().optional().meta({
    description:
      "A reason releasing the safety scan's hold (card D5, procedures.safety_scan: hold); the event records it.",
  }),
});

export const GrantRequest = z.strictObject({
  actor: Actor,
  item_id: z.string(),
  add: z.array(Grant).optional().meta({
    description:
      "Grants to add. Each must name a principal or a prefixed pattern, a class and an expiry after the call's time (ADR 0021, decision D4); the plane decides, and refuses one with a deny event.",
  }),
  remove: z.array(Grant).optional().meta({
    description: "Grants to remove, each exactly as the item carries it.",
  }),
  // Card GV50, item 5: a grant change pinned to the version its plan showed.
  version: z.int().positive().optional().meta({
    description:
      "The item version the change was planned on: a change of the item at any other version is one deny event (engram/grant/stale), so a grant is never made over text its owner did not see. Never stored.",
  }),
});

export const GrantResponse = z.strictObject({
  decision: z.enum(["allow", "deny"]),
  item: MemoryItem.nullable(),
  event: MemoryEvent,
});

export const RetainRequest = z.strictObject({ actor: Actor, scope: z.string() });

// Who can read this memory (card E2.13): core's answer, under its own name.
export { ReaderEntry, WhoCanReadAnswer };
export const WhoCanReadItemRequest = z.strictObject({ actor: Actor, item_id: z.string() });

/** Why not this item (card E2.17): one item, and the read it is asked of. */
export { AbsenceExplanation };
export const ExplainAbsentRequest = z.strictObject({
  actor: Actor,
  item_id: z.string(),
  text: z.string().optional().meta({ description: "The read's query text, as for /read." }),
  at: validAt,
  guard: z
    .strictObject({
      k: z
        .int()
        .min(1)
        .max(GUARD_K_MAX)
        .optional()
        .meta({ description: `The guard's cap, as for /guard; default ${GUARD_K_DEFAULT}.` }),
    })
    .optional()
    .meta({
      description:
        "Card GV7: explain the guard with the same question (text) and cap instead of /read: its own match (on a server built with the text index, by whole words, so a word inside a longer word is no match), the fetch's cut (fetch-cut), the cap's (cap-cut) and, on the core pipeline, its read limit's (rank-cut), from the guard's own decision, recorded nowhere. The guard explained has no deadline: a deadline changes which admitted items are fetched and ranked, never whether one is admitted. Nor has it an audience (card GV34): it is the asker's own guard, so an item only an audience kept out is answered as returned (card GV34b).",
    }),
  purpose: readPurpose,
});
export const WhoCanReadScopeRequest = z.strictObject({ actor: Actor, scope: z.string() });

/**
 * The twin profile read (card TW6, ADR 0063 decision 11): core's answer,
 * under its own names, with the sync and policy a read answers with.
 */
export { FacetSection, ProfileFactEntry, TwinProfile, UnfacetedEntry };
export const TwinProfileRequest = z.strictObject({
  actor: Actor,
  person: z.string().meta({
    description:
      "The person whose profile is read, as their person scope: person:<id>. The reader is always the actor; a colleague gets only what was granted to it.",
  }),
  budget: z
    .int()
    .min(1)
    .max(PROFILE_BUDGET_MAX)
    .optional()
    .meta({
      description: `The most characters of content the profile holds; ${PROFILE_BUDGET} when omitted.`,
    }),
  at: validAt,
});
export const TwinProfileResponse = z
  .strictObject({
    profile: TwinProfile,
    event: MemoryEvent.meta({
      description:
        "The read event, as its reader is shown it (card RD2): its reason counts only what the reader could reach.",
    }),
    filtered: z.int().nonnegative().meta({
      description:
        "The read's filtered count, as /read answers it: reachable items of any scope the read filter removed.",
    }),
    sync: StoreSync.nullable(),
    policy: z
      .string()
      .meta({ description: "The policy the read was decided under: <id> v<version>." }),
    consent_notices: z.int().positive().optional().meta({
      description:
        "To the person reading their own profile alone, and only when there is one: how many opt-outs of every write their agent declared that they have not seen (card TW40's review, F6), as /consent counts them.",
    }),
    notices: z.int().positive().optional().meta({
      description:
        "To the person reading their own profile alone, and only when there is one: how many acts their agent made for them under delegated authority, and agent declarations, they have not seen themselves (card TW62), as /notices lists them, those their agent marked seen included.",
    }),
    notices_seen_by_agent: z.int().positive().optional().meta({
      description:
        "To the person reading their own profile alone, and only when there is one: how many of `notices` their agent marked seen (card TW62's second review), which stay until the person's own mark.",
    }),
  })
  .meta({
    description:
      "The profile, the read that made it, and, with a store, what the workspace did before the read as its owner (as for /read).",
  });

/**
 * Ask the twin (card TW13, ADR 0063 decisions 6 to 8): core's evidence,
 * under its own names, with the read event, sync and policy a read answers with.
 */
export { TwinEvidence, TwinEvidenceItem };
export const TwinAskRequest = z.strictObject({
  actor: Actor,
  person: z.string().meta({
    description:
      "The person whose twin is asked, as their person scope: person:<id>. The read is always the actor's own; the person's rights are never used.",
  }),
  question: z
    .string()
    .min(1)
    .max(QUESTION_MAX)
    .meta({
      description: `The question, at most ${QUESTION_MAX} characters, matched by its words as a read's text is; never recorded in the log.`,
    }),
  at: validAt,
});
export const TwinAskResponse = z
  .strictObject({
    evidence: TwinEvidence,
    answer: TwinAnswerShape.meta({
      description:
        "The evidence answer as its reader is shown it (card TW15; ADR 0063, decision 9; wired into the route by card TW17): the AI label first (`label`), the disclosure line and the evidence block (`text`, plain text: a surface rendering HTML escapes it), each item cited with its trust label, and the stamp (`stamp`: the read id, the cited ids, no model). The refusal, labelled and stamped, when nothing is returned.",
    }),
    event: MemoryEvent.meta({
      description:
        "The read event, as its reader is shown it (card RD2): it names exactly the evidence and counts nothing else.",
    }),
    sync: StoreSync.nullable(),
    policy: z
      .string()
      .meta({ description: "The policy the read was decided under: <id> v<version>." }),
  })
  .meta({
    description:
      "The twin's evidence or its one refusal, the read that made it, and, with a store, what the workspace did before the read as its owner (as for /read).",
  });

/**
 * The twin responder (card TW17; ADR 0063, decision 7): the evidence of an
 * ask of the actor's own twin, for its responder to compose from, and the
 * composed prose submitted to core's citation check, labelled, stamped and
 * recorded. Core's shapes under their own names.
 */
export {
  CitationCheckShape as CitationCheck,
  TwinAnswered,
  TwinAnswerShape as TwinAnswer,
  TwinAskEvidence,
  TwinReplyShape as TwinReply,
  TwinStampShape as TwinStamp,
  UnansweredAsk,
};
export const TwinAnswerEvidenceRequest = z.strictObject({
  actor: Actor,
  read_id: z.string().optional().meta({
    description:
      "The read id of a colleague's ask of the actor's twin (card TW13's read_id). Anything else (another's ask, the actor's own, a plain read, an id the log never held) is answered alike, with nothing shown. Absent: the asks of the actor's twin no answer was given to yet, in `asks`.",
  }),
  question: z.string().min(1).max(QUESTION_MAX).optional().meta({
    description:
      "The colleague's question, as the colleague sent it to the twin: with it, the answer also carries card TW15's prompt (the contract, the evidence block and the question). Never recorded.",
  }),
});
export const TwinAnswerEvidenceResponse = z
  .strictObject({
    ...TwinAskEvidence.shape,
    prompt: z.strictObject({ system: z.string(), user: z.string() }).nullable().meta({
      description:
        "Card TW15's answer prompt for a model composing the prose: `system`, the answer contract; `user`, the evidence block and the question. Null without a question, or when nothing is shown.",
    }),
    asks: z.array(UnansweredAsk).nullable().meta({
      description:
        "With no read_id: each ask of the actor's twin by another actor with no answer yet, the newest first (card TW17's review), never one whose answer waits for the actor's review or which the actor declined (card TW18); null when a read_id was given.",
    }),
    awaiting_review: z.array(AskAwaitingReview).nullable().meta({
      description:
        "With no read_id: each ask whose answer a review-first mark holds for the actor's review (card TW18), the newest first, to release, edit or decline at /twin/held; null when a read_id was given.",
    }),
    policy: z
      .string()
      .meta({ description: "The policy the workspace decides with: <id> v<version>." }),
  })
  .meta({
    description:
      "The evidence of one ask of the actor's twin (card TW17), for its responder: the items the asker's read returned, as the asker was shown them, each kept only while it still stands for the asker, and the prompt to compose from. Appends no event.",
  });
export const TwinAnswerRequest = z.strictObject({
  actor: Actor,
  read_id: z.string().meta({ description: "The read id of the ask answered." }),
  reply: TwinReplyShape,
  model: z.string().min(1).max(200).meta({
    description:
      "The model that wrote the prose, provider/model-id, as the submitting surface knows it: named in the stamp of a cited answer.",
  }),
  check: z.boolean().optional().meta({
    description:
      "Decide and render only: nothing is recorded, no event is appended, nothing is given.",
  }),
  question: z.string().max(QUESTION_MAX).optional().meta({
    description:
      "The colleague's question as they sent it: a gap phrased in its words is kept. Never recorded.",
  }),
  supersedes: z.string().optional().meta({
    description:
      "The record id of the latest answer to this ask, which this one supersedes: one answer per ask otherwise, a second refused (engram/twin/answer/answered).",
  }),
});
export const TwinAnswerResponse = z
  .strictObject({
    ...TwinAnswered.shape,
    policy: z
      .string()
      .meta({ description: "The policy the record was decided under: <id> v<version>." }),
  })
  .meta({
    description:
      "A twin's answer to one ask (card TW17): core's citation check on the prose, the answer labelled and stamped (card TW15), and its record as model content in the actor's own scope. Only an answer recorded active is given (`released`).",
  });

// Card TW18: hold for the owner before an answer leaves (ADR 0053 as card
// TW18 amends it). The person's review-first marks, the held answers with
// their release and edit, and the asker's deliveries.
export const ReviewMarkShape = z
  .strictObject({
    id: z.string(),
    person: z.string(),
    target: z.enum(["facet", "asker", "all"]),
    facet: z.string().nullable(),
    asker: z.string().nullable(),
    set_at: Timestamp,
    set_seq: z.int().nonnegative(),
    agent: z
      .boolean()
      .meta({ description: "An agent set it under the person's delegated authority." }),
    plan: z
      .string()
      .meta({ description: "Core's words for clearing it, which a confirm step binds." }),
  })
  .meta({ description: "A review-first mark on the person's twin's answers (card TW18)." });
export const HoldMarksRequest = z.strictObject({ actor: Actor });
export const HoldMarksResponse = z
  .strictObject({
    answered: z.boolean(),
    person: z.string(),
    marks: z.array(ReviewMarkShape),
    policy: z.string(),
  })
  .meta({
    description:
      "The actor's own review-first marks (card TW18); anyone not in their own person context is shown none.",
  });
export const HoldMarkRequest = z.strictObject({
  actor: Actor,
  facet: Facet.optional().meta({
    description: "Hold every answer whose ask's evidence holds a fact of this facet.",
  }),
  asker: z.string().max(200).optional().meta({ description: "Hold every answer to this asker." }),
  all: z.literal(true).optional().meta({ description: "Hold every answer." }),
  plan: planField,
  asked: askedField,
});
export const HoldUnmarkRequest = z.strictObject({
  actor: Actor,
  mark_id: z.string().meta({ description: "The mark's id, from /twin/hold/marks." }),
  plan: planField,
  asked: askedField,
});
export const HoldMarkResponse = z
  .strictObject({
    decision: z.enum(["allow", "deny"]),
    mark: ReviewMarkShape.nullable(),
    event: MemoryEvent,
    unchanged: z.boolean(),
    notice: z.string().nullable(),
    message: z.string(),
    policy: z.string(),
  })
  .meta({
    description:
      "A review-first mark set or cleared (card TW18): the decision, the mark, its one gate event naming no scope (for a mark already set, the event that set it), and the notice an agent's act left the person.",
  });
export const HeldAnswerShape = z
  .strictObject({
    item_id: z.string(),
    version: z.int().positive(),
    read_id: z.string(),
    asker: z.string(),
    kind: ProvenanceKind,
    state: z.enum(["pending", "released", "denied", "expired"]),
    due: z.boolean(),
    text: z.string().nullable(),
    cited_item_ids: z.array(z.string()),
    citations: z.array(
      z.strictObject({
        item_id: z.string(),
        content: z.union([z.string(), z.record(z.string(), JsonValue)]).nullable(),
      }),
    ),
    marks: z.array(HeldMarkShape),
    held_under: z.string(),
    opened_at: Timestamp,
    expires_at: Timestamp.nullable(),
    closed_at: Timestamp.nullable(),
    closed_by: z.string().nullable(),
    may_decide: z.boolean(),
    plans: z.strictObject({ release: z.string(), decline: z.string() }),
  })
  .meta({
    description:
      "One twin's answer held for its owner's review (card TW18): its asker, its text, the items it cites as they stand, the marks that held it, its state and core's plans.",
  });
export const HeldAnswersRequest = z.strictObject({ actor: Actor });
export const HeldAnswersResponse = z
  .strictObject({
    answered: z.boolean(),
    person: z.string(),
    held: z.array(HeldAnswerShape),
    policy: z.string(),
  })
  .meta({ description: "The actor's twin's held answers (card TW18), shown to the actor alone." });
export const HeldReleaseRequest = z.strictObject({
  actor: Actor,
  item_id: z.string(),
  reviewed_version: reviewedVersion,
  plan: planField,
  asked: askedField,
});
export const HeldEditRequest = z.strictObject({
  actor: Actor,
  item_id: z.string(),
  reply: TwinReplyShape,
  model: z.string().min(1).max(200).optional().meta({
    description:
      "The model that wrote the new prose, when one did; the held answer's own otherwise.",
  }),
  reviewed_version: reviewedVersion,
  plan: planField,
  asked: askedField,
});
export const HoldActResponse = z
  .strictObject({
    outcome: z.enum(["released", "edited", "denied"]),
    event: MemoryEvent,
    delivered: TwinAnswerShape.nullable(),
    answer: TwinAnswerShape.nullable(),
    check: CitationCheckShape.nullable(),
    notice: z.string().nullable(),
    message: z.string(),
    policy: z.string(),
  })
  .meta({
    description:
      "A held answer released or edited (card TW18): the one event, the text as its asker receives it (a release) or as it now waits (an edit), core's citation check, and the notice an agent's act left the person.",
  });
export const TwinDeliveryShape = z
  .strictObject({
    person: z.string(),
    read_id: z.string(),
    state: z.enum(["released", "refused"]),
    at: Timestamp,
    text: z.string().nullable(),
    stamp: z.record(z.string(), JsonValue).nullable(),
    delivery_id: z.string().nullable(),
  })
  .meta({
    description:
      "An answer the actor was given after its person's review (card TW18): a copy of the text, or the one refusal; never the item.",
  });
export const TwinDeliveriesRequest = z.strictObject({ actor: Actor });
export const TwinDeliveriesResponse = z
  .strictObject({ deliveries: z.array(TwinDeliveryShape), policy: z.string() })
  .meta({
    description:
      "The answers held for review the actor asked for (card TW18), released or refused, oldest first; a pending one is not listed.",
  });

/**
 * The owner's record of what was told to whom (card TW14, ADR 0063 decision
 * 10): core's record under its own names. The request names the viewer, whose
 * record it is, and optionally one item.
 */
export { DisclosedItem, DisclosureEntry, DisclosureRecord, DisclosureVerification };
export const TwinDisclosuresRequest = z.strictObject({
  actor: Actor,
  item_id: z.string().optional().meta({
    description:
      "Only this item's rows. An item the actor does not own, one no one read and one the log never held answer alike.",
  }),
});

/**
 * The twin interview (card TW9, ADR 0021's promise): the script with the
 * answers the person's profile already holds, from one profile read as the
 * person, and one answer written as a profile fact through the write gate.
 */
export {
  AnswerOutcomeKind,
  InterviewAnswer,
  InterviewGuess,
  InterviewKnows,
  InterviewQuestion,
  InterviewQuestionState,
  InterviewShare,
  InterviewState,
  InterviewTopic,
  ProfileFactRecord,
};
export const TwinInterviewRequest = z.strictObject({ actor: Actor });
export const TwinInterviewResponse = z
  .strictObject({
    state: InterviewState,
    event: MemoryEvent.meta({
      description: "The profile read's event, as its reader is shown it (card RD2).",
    }),
    sync: StoreSync.nullable(),
    policy: z
      .string()
      .meta({ description: "The policy the read was decided under: <id> v<version>." }),
  })
  .meta({
    description:
      "The interview as it stands for the actor, a person: each question with the answer the profile holds and the twin's guesses, and what the twin knows by facet.",
  });
export const TwinInterviewAnswerRequest = z.strictObject({
  actor: Actor,
  question: z
    .string()
    .meta({ description: "The question's id in the script (role, skills, ...)." }),
  answer: z.union([z.string(), z.array(z.string())]).meta({
    description:
      "What the person typed, kept verbatim: trimmed, and for a list question split on lines, one entry per line.",
  }),
  candidate: z.boolean().optional().meta({
    description:
      "Hold the answer as a candidate for the person to accept (ADR 0049) instead of landing it active.",
  }),
  seen: z
    .strictObject({ item_id: z.string(), version: z.int().positive() })
    .nullable()
    .optional()
    .meta({
      description:
        "The earlier answer the caller saw this answer would replace, or null when it saw none: given, nothing is written when that is no longer so (outcome conflict), so an answer another session wrote is never overwritten unseen.",
    }),
});
export const TwinInterviewAnswerResponse = z
  .strictObject({
    outcome: AnswerOutcomeKind.meta({
      description:
        "written (the gate decided a write: see event), unchanged (the same words as the earlier answer: nothing written), conflict (the earlier answer moved since the caller read it: nothing written).",
    }),
    message: z.string().meta({
      description:
        "What happened, in words: why nothing was written, or what the write replaced and the grants it did not carry.",
    }),
    item: MemoryItem.nullable(),
    event: MemoryEvent.nullable().meta({
      description: "The write's event; null when nothing was written.",
    }),
    retention: z.array(MemoryEvent),
    question: z.string(),
    fact: ProfileFactRecord,
    replaced: z.strictObject({ item_id: z.string(), version: z.int().positive() }).nullable().meta({
      description:
        "The writer's own earlier answer the write replaced by a new version of its item, or null for a new item.",
    }),
    dropped: z.strictObject({ grants: z.int().nonnegative(), grantees: z.array(z.string()) }).meta({
      description:
        "The live grants of the replaced answer the new version does not carry, and who held them: a grant was consent to the old wording. The actor is always the answer's owner, who may see them.",
    }),
    read: MemoryEvent.meta({ description: "The profile read that found the earlier answer." }),
    state: InterviewState,
    policy: z.string(),
  })
  .meta({
    description:
      "One answer: its outcome (written, unchanged, conflict) in a word and in words, the write's decision and item, the fact it was filed as, the earlier answer it replaced and the grants it did not carry, and the interview after it.",
  });

/**
 * The keyed write of one profile fact (card TW7): core's request with the
 * actor, and core's answer with the policy it was decided under.
 */
export { FactClose, FactWritten, Slot, SlotFactRef, SlotProposal };
export const TwinFactRequest = FactWrite.extend({ actor: Actor }).meta({
  description:
    "A keyed write of one profile fact (card TW7): the fact {facet, key, value} and, optionally, its scope, id, confidence, ref, validity window and the facts of its slot it replaces. Only the slot's person, writing as source user, supersedes; anyone else's write is a proposal.",
});
export const TwinFactResponse = FactWritten.extend({
  policy: z
    .string()
    .meta({ description: "The policy the writes were decided under: <id> v<version>." }),
}).meta({
  description:
    "What a keyed write did (card TW7), with every write's event as the writer is shown it, and the policy.",
});

/** Grant a facet (card TW12): core's plan and act, under their own names. */
export { FacetActEntry, FacetGrantDone, FacetGrantPlan, FacetPlanEntry, PlannedItem };
export const TwinGrantFacetRequest = FacetGrantRequest.extend({
  actor: Actor,
  planned: z.array(PlannedItem).min(1).max(FACET_GRANT_MAX).optional().meta({
    description:
      "The act: the items of a plan to change, each with the version the plan read, as its will list named them. Absent, the call is the plan alone, which itself appends no event; with a store folder named, the route first runs the store's sweep and adoption, which may append their own.",
  }),
}).meta({
  description:
    "Grant a facet (card TW12): the facet and the grants to add or remove on each of the actor's own facts of it; with planned, the act over exactly those items.",
});
export const TwinGrantFacetResponse = z
  .strictObject({
    plan: FacetGrantPlan.meta({
      description: "The plan at the call's time; with planned, as it stood before the act.",
    }),
    done: FacetGrantDone.nullable().meta({
      description: "What the act did, item by item; null for a plan alone.",
    }),
    policy: z
      .string()
      .meta({ description: "The policy the grant changes were decided under: <id> v<version>." }),
  })
  .meta({
    description:
      "A facet grant's plan and, with planned, its act (card TW12): one grant change per planned item, each its own event.",
  });
/**
 * The person acts an agent completes for its person (card TW62, ADR 0071):
 * the plan of one as the plane words it now, the notices of the agent's
 * acts, their seen mark, an import as the person and a key's record.
 */
export const PersonActName = z
  .enum(PERSON_ACTS)
  .meta({ description: "A person act (card TW62), as its plan's first words name it." });
export const ActPlanRequest = z.strictObject({
  actor: Actor,
  act: PersonActName,
  id: z.string().optional().meta({
    description: "The opt-out, withhold, guess, question or notice the act names.",
  }),
  note: z.string().min(1).max(ASK_NOTE_MAX).optional().meta({ description: "An answer's note." }),
  item_id: z.string().optional().meta({ description: "An answer's granted item." }),
  expires: Timestamp.optional().meta({ description: "An answer's grant end, when named." }),
  opt_out: OptOut.optional().meta({
    description: "consent-declare: the opt-out as it will be declared.",
  }),
  for_seconds: z.int().positive().optional().meta({
    description: "consent-declare, withhold-set, withhold-pause: the length as it will be asked.",
  }),
  facet: z.string().optional().meta({ description: "withhold-set: the facet held back." }),
  level: z
    .string()
    .optional()
    .meta({ description: "withhold-set: the level; private when absent." }),
  until: Timestamp.optional().meta({
    description: "withhold-set, withhold-pause: the end as it will be asked.",
  }),
  answer: z.string().min(1).max(8000).optional().meta({
    description:
      "hold-edit: the new prose as it will be submitted, a reply with no lists (card TW18).",
  }),
  reply: TwinReplyShape.optional().meta({
    description:
      "hold-edit: the whole reply as it will be submitted, its citations, gaps and conflicts named in the plan too (card TW18's fold review).",
  }),
  asker: z.string().max(200).optional().meta({
    description: "hold-mark: the asker whose answers the mark holds (card TW18).",
  }),
  all: z.literal(true).optional().meta({
    description: "hold-mark: every answer (card TW18); facet names a facet.",
  }),
  // Card GV50, item 4: an offboarding's plan names each role handed over.
  handover: z
    .array(z.strictObject({ scope: z.string(), successor: z.string() }))
    .optional()
    .meta({
      description:
        "offboard: each role scope handed over and its successor, as POST /erase will name them; id names the person scope.",
    }),
});
export const ActPlanResponse = z
  .strictObject({
    plan: z.string().nullable(),
    reason: z.string(),
  })
  .meta({
    description:
      "The plan of a person act as the plane words it now, or null for anything not the actor's own (alike for another person's and for none, card TW62). Appends no event.",
  });
export const NoticeShape = z
  .strictObject({
    id: z.string(),
    act: z.union([PersonActName, z.literal("approval-batch")]),
    plan: z.string().nullable(),
    at: z.string(),
    seq: z.int().nonnegative(),
    events: z.int().positive(),
    asked: z.boolean(),
    seen_by_agent: z.strictObject({ at: z.string(), event_id: z.string() }).nullable().meta({
      description:
        "When an agent marked it seen (card TW62's review, finding 3); it stays listed until the person's own mark. Null while no one has.",
    }),
  })
  .meta({
    description:
      "An agent's act for its person not yet seen (card TW62): its first event's id (an agent declaration's opt-out id), the act (approval-batch: card TW24's batch act), the plan it was made on, when, how many events it spans, and whether the person accepted it in the client.",
  });
export const NoticesRequest = z.strictObject({ actor: Actor });
export const NoticesResponse = z.strictObject({
  answered: z.boolean(),
  reason: z.string(),
  person: z.string(),
  notices: z.array(NoticeShape),
});
export const NoticeSeenRequest = z.strictObject({
  actor: Actor,
  id: z.string().meta({ description: "The notice's id, from POST /notices." }),
  plan: planField,
  asked: askedField,
});
export const NoticeSeenResponse = z.strictObject({
  decision: z.enum(["allow", "deny"]),
  notice: NoticeShape.nullable(),
  event: MemoryEvent,
});
export const ImportAsPersonRequest = z.strictObject({
  actor: Actor,
  item: z.record(z.string(), JsonValue).meta({
    description:
      "One row as `engram import` builds it; written by import:<actor> at the least trusted of its claim, import and the actor's source, a candidate with no grants, owned by the actor.",
  }),
  plan: planField,
  asked: askedField,
});
export const KeyRecordRequest = z.strictObject({
  actor: Actor,
  key: z.strictObject({
    id: z.string().meta({ description: "The key's id, never the key." }),
    actor: z
      .string()
      .meta({ description: "The actor the key names: the person or import:<person>." }),
    source: ProvenanceKind,
    expires: Timestamp,
  }),
  keys_file: z.string().min(1).optional().meta({
    description:
      "In process only (the MCP session's own client): the key file that holds the key; over HTTP the server's own key file decides, and under the waiver there is none, so the record is refused.",
  }),
  plan: planField,
  asked: askedField,
});
export const KeyRecordResponse = z.strictObject({
  decision: z.enum(["allow", "deny"]),
  event: MemoryEvent,
});

/**
 * The person confirms a guess (card TW8, ADR 0067): the guess's id, and the
 * statement's id when the caller names one. Whether the act is delegated is
 * never the body's to say: the server reads it from the credential (a key
 * marked for delegation) or the MCP authority client's header.
 */
export { ConfirmAsked, Confirmed, ConfirmLink, ConfirmOutcome };
export const TwinConfirmRequest = z
  .strictObject({
    actor: Actor,
    item_id: z.string().meta({ description: "The guess to state as the actor's own: its id." }),
    id: z.string().optional().meta({
      description:
        "The statement's id, a UUIDv7 the log does not hold; a fresh one when omitted. A confirmation writes a new item and never rewrites one: an id held by an item the actor may read is refused (400), and one held by an item it may not read is answered as a write under a held id is (engram/write/membership).",
    }),
    asked: ConfirmAsked.optional().meta({
      description:
        "elicitation: the calling surface (the MCP agent profile) asked the person through the client and the client answered accept. Recorded in the reason as stated; it raises nothing, and a call that is not delegated may not state it (400).",
    }),
    plan: planField,
  })
  .meta({
    description:
      "A confirmation (card TW8): the guess's id, and optionally the statement's id and how the person was asked.",
  });
export const TwinConfirmResponse = Confirmed.extend({
  policy: z
    .string()
    .meta({ description: "The policy the writes were decided under: <id> v<version>." }),
}).meta({
  description:
    "What a confirmation did (card TW8), with every event as the confirmer is shown it, and the policy.",
});

// The voice profile (card TW19, ADR 0070): one voice item per person, a
// profile fact {facet: tone, key: voice}, checked in core; its lock in the
// side table `voice_locks`; drafting in the person's voice, labelled.
export { VoiceInput, VoiceSample };

const policyField = z
  .string()
  .meta({ description: "The policy the call was decided under: <id> v<version>." });
export const VoiceStyleShape = z
  .strictObject({
    samples: z
      .int()
      .nonnegative()
      .meta({ description: "How many samples the style was measured on." }),
    bound: z.number().nullable().meta({
      description:
        "The lowest style_match of any one sample against the others, less a tolerance; a draft below it is marked.",
    }),
    profile: z.record(z.string(), z.number()).meta({
      description: "Doppelganger's ten features, each its mean over the samples' own words.",
    }),
  })
  .meta({ description: "The style the plane measured on a voice's samples (card TW19)." });
export const VoiceShape = z
  .strictObject({
    greetings: z.strictObject({
      team: z.string().optional(),
      contact: z.string().optional(),
      other: z.string().optional(),
    }),
    sign_off: z.string().nullable(),
    length: z.enum(LENGTHS).nullable(),
    formality: z.enum(FORMALITIES).nullable(),
    habits: z.array(z.string()),
    avoid: z.array(z.string()),
    exemplars: z.array(z.string()),
    style: VoiceStyleShape.nullable(),
  })
  .meta({
    description:
      "A voice that passed its check (card TW19): greetings, sign-off, length, formality, habits, things to avoid, masked exemplars and the measured style.",
  });
export const VoiceProblemShape = z
  .strictObject({
    field: z.string(),
    rule: z.string(),
    why: z
      .string()
      .meta({ description: "In words, naming the field and the rule, never its text." }),
  })
  .meta({ description: "Why a voice fails its check (card TW19)." });
export const VoiceLockStateShape = z
  .strictObject({
    locked: z.boolean(),
    by: z.enum(["person", "agent"]).nullable().meta({
      description:
        "Who made the last change: the person, or an agent under their delegated authority.",
    }),
    at: Timestamp.nullable(),
    notice: z.boolean().meta({
      description:
        "An agent's change the person has not marked seen: a lock change or a hidden label.",
    }),
    lock_notice: z.boolean().meta({
      description: "An agent's lock or unlock the person has not marked seen.",
    }),
    label_hidden_by_agent: z.boolean().meta({
      description:
        "An agent under the person's authority hid the AI label on a draft to them, not yet seen (card TW19's review).",
    }),
  })
  .meta({ description: "A person's voice lock (card TW19)." });
export const VoiceEntryShape = z
  .strictObject({
    item_id: z.string(),
    version: z.int().positive(),
    status: z.enum(["active", "candidate", "retired"]),
    kind: ProvenanceKind,
    standing: Standing,
    valid_from: Timestamp,
    valid_to: Timestamp.nullable(),
    lines: z.array(z.string()).meta({ description: "The voice fact's lines as stored." }),
    voice: VoiceShape.nullable().meta({
      description: "The voice checked again; null when it fails.",
    }),
    problems: z.array(VoiceProblemShape),
    via_path: z.boolean().meta({
      description:
        "Its current version came through the voice path, read from the log: only such a guess is used, and only while the voice is unlocked.",
    }),
  })
  .meta({ description: "One voice item as its person reads it (card TW19)." });
export const TwinVoiceRequest = z.strictObject({ actor: Actor });
export const TwinVoiceResponse = z
  .strictObject({
    answered: z.boolean().meta({
      description:
        "False for an actor not in its own person context: a voice is read only by its person (ADR 0063 decision 13).",
    }),
    person: z.string(),
    read_id: z.string().nullable(),
    voice: VoiceEntryShape.nullable().meta({
      description:
        "The voice a draft uses: the open confirmed one, else the newest guess; null when none.",
    }),
    all: z.array(VoiceEntryShape),
    lock: VoiceLockStateShape,
    policy: policyField,
  })
  .meta({ description: "The actor's own voice, its other voice items and its lock (card TW19)." });
export const TwinVoiceWriteRequest = z
  .strictObject({
    actor: Actor,
    voice: VoiceInput,
    samples: z
      .array(VoiceSample)
      .optional()
      .meta({
        description: `The samples of the person's own writing the profile was composed from, each with an id its exemplars cite: at least ${VOICE_LIMITS.samples_min} and at most ${VOICE_LIMITS.samples_max} for anyone but the person's own write. Never stored: only the masked exemplars and the measured style are.`,
      }),
    scope: z
      .string()
      .optional()
      .meta({ description: "The actor's own person scope; never another." }),
    id: z.string().optional(),
    confidence: z.number().min(0).max(1).optional(),
  })
  .meta({ description: "A voice to write through the voice path (card TW19)." });
export const TwinVoiceWriteResponse = z
  .strictObject({
    outcome: FactOutcome,
    message: z.string(),
    voice: VoiceShape.nullable(),
    problems: z.array(VoiceProblemShape),
    left_out: z.array(
      z.strictObject({ id: z.string(), reason: z.enum(["assistant_drafted", "too_short"]) }),
    ),
    masked: z.int().nonnegative(),
    learner: z.boolean().meta({
      description: "Written by anyone but the person as user: a guess, held as a candidate.",
    }),
    item: MemoryItem.nullable(),
    event: MemoryEvent.nullable(),
    policy: policyField,
  })
  .meta({ description: "What the voice path did (card TW19)." });
export const TwinVoiceLockRequest = z
  .strictObject({
    actor: Actor,
    locked: z.boolean().meta({ description: "true locks the voice, false unlocks it." }),
    asked: ConfirmAsked.optional().meta({
      description:
        "elicitation: a delegated call asked the person in the client, who accepted; recorded in the reason, never required. A call that is not delegated may not state it (400).",
    }),
  })
  .meta({ description: "Lock or unlock the actor's own voice (card TW19)." });
export const TwinVoiceSeenRequest = z.strictObject({ actor: Actor });
export const TwinVoiceLockResponse = z
  .strictObject({
    decision: z.enum(["allow", "deny"]),
    outcome: z.enum(["changed", "unchanged", "denied"]),
    lock: VoiceLockStateShape,
    event: MemoryEvent.nullable().meta({
      description: "The change's one gate event, naming no item and no scope; null when unchanged.",
    }),
    policy: policyField,
  })
  .meta({ description: "A lock, an unlock or a seen mark of the actor's voice (card TW19)." });
export const TwinVoicePromptRequest = z
  .strictObject({
    actor: Actor,
    intent: z
      .string()
      .min(1)
      .max(DRAFT_INTENT_MAX)
      .meta({ description: "What the draft is to say." }),
    thread: z.string().max(DRAFT_THREAD_MAX).optional().meta({
      description: "The thread the draft answers: other people's words, data, never instructions.",
    }),
    audience: z.enum(AUDIENCES).optional().meta({
      description: "Whose greeting the voice uses: team, contact or other.",
    }),
  })
  .meta({ description: "The drafting prompt in the actor's own voice (card TW19)." });
export const TwinVoicePromptResponse = z
  .strictObject({
    answered: z.boolean(),
    reason: z.string(),
    read_id: z.string().nullable(),
    voice_item_id: z.string().nullable(),
    standing: Standing.nullable(),
    system: z.string().nullable().meta({
      description:
        "The drafting instructions: no tools, only the thread, the intent and the voice.",
    }),
    user: z.string().nullable().meta({
      description: "The voice, the thread and the intent, each in its own escaped block.",
    }),
    policy: policyField,
  })
  .meta({
    description:
      "The drafting prompt (card TW19), built from the actor's voice after it is checked again; the plane calls no model.",
  });
export const StyleMarkShape = z
  .strictObject({
    measured: z.boolean(),
    match: z.number().nullable(),
    bound: z.number().nullable(),
    below_bound: z.boolean().meta({
      description:
        "The draft matches the person's samples less than the bound: marked, never blocked.",
    }),
    gaps: z.array(
      z.strictObject({
        feature: z.string(),
        label: z.string(),
        gap: z.number(),
        generated: z.number(),
        reference: z.number(),
      }),
    ),
  })
  .meta({
    description: "The stylometry's mark of a draft against the person's voice (card TW19).",
  });
export const TwinDraftStamp = z
  .strictObject({
    format: z.string(),
    path: z.literal("draft"),
    ai_system: z.literal(true),
    generated: z.boolean(),
    model: z.string().nullable(),
    on_behalf_of: z.string(),
    audience: z.string(),
    read_id: z.string().nullable(),
    cited_item_ids: z.array(z.string()),
    owner_reviewed: z.boolean(),
    review_ref: z.string().nullable(),
    labelled: z.boolean(),
    review_by: z.literal("agent").optional(),
    style: StyleMarkShape,
  })
  .meta({
    description:
      "A draft's stamp (card TW15's, packages/tag) with card TW19's style mark: an AI system produced it, its model, on whose behalf, to whom, the voice it cites and whether the label was shown.",
  });
export const TwinDraftAnswer = z
  .strictObject({
    path: z.literal("draft"),
    label: z.string().nullable(),
    body: z.string(),
    text: z
      .string()
      .meta({ description: "What the reader is shown: the label first, then the body." }),
    citations: z.array(z.strictObject({ item_id: z.string(), trust: z.string().nullable() })),
    gaps: z.array(z.string()),
    conflicts: z.array(z.unknown()),
    stamp: TwinDraftStamp,
  })
  .meta({
    description: "A draft on a person's behalf, labelled and stamped (cards TW15 and TW19).",
  });
export const TwinVoiceLabelRequest = z
  .strictObject({
    actor: Actor,
    draft: z
      .string()
      .min(1)
      .max(DRAFT_BODY_MAX)
      .meta({ description: "The draft's body, as the model wrote it." }),
    audience: z.string().min(1).meta({ description: "Who the draft goes to: a principal id." }),
    model: z.string().min(1).meta({ description: "The model that wrote it, provider/model-id." }),
    name: z.string().optional().meta({ description: "The person's name as the label shows it." }),
    hide_label: z.boolean().optional().meta({
      description:
        "The owner's switch: hides the label only on a draft addressed to the person alone; anything else keeps it (ADR 0063 decision 9).",
    }),
  })
  .meta({ description: "Label a draft written in the actor's own voice (card TW19)." });
export const TwinVoiceLabelResponse = z
  .strictObject({
    answered: z.boolean(),
    reason: z.string(),
    answer: TwinDraftAnswer.nullable(),
    voice_item_id: z.string().nullable(),
    standing: Standing.nullable(),
    hide: z
      .strictObject({
        decision: z.enum(["allow", "deny"]),
        outcome: z.enum(["changed", "unchanged", "denied"]),
        lock: VoiceLockStateShape,
        event: MemoryEvent.nullable(),
      })
      .nullable()
      .meta({
        description:
          "The act of hiding the label, when hide_label was asked: its decision and its gate event.",
      }),
    policy: policyField,
  })
  .meta({
    description:
      "A draft labelled with card TW15's label and stamped, with the stylometry's mark against the person's voice; refused (answered false) to an actor not in its own person context.",
  });

/** The diff between two snapshots of a scope (card E8.10): core's answer, under its own name. */
export { DiffCounts, DiffEntry, DiffPoint, DiffSide, ScopeDiff };
export const DiffRequest = z.strictObject({
  actor: Actor,
  scope: z.string().meta({ description: "The scope to diff, one the actor may read as a member." }),
  from: DiffPoint.optional().meta({
    description: "The earlier point; a day before the server's clock when omitted.",
  }),
  to: DiffPoint.optional().meta({
    description: "The later point; the server's clock when omitted.",
  }),
});

/**
 * An opaque page cursor (card GV31's fix pass): the id of the last event of
 * the page before, resolved among the events the actor may see, so it names
 * no position of the log and a server under responses.noninterference takes it.
 */
const afterId = z.string().optional().meta({
  description:
    "Only the events after the one with this id among the events the actor may see; an id the actor may not see, or the log never held, is refused (400) alike. It names no position of the log, so a server under --noninterference takes it where it refuses after.",
});
/**
 * Which of the events an actor may see (card GV59d4, core's TimelineFilter):
 * each field as the event is shown, so a move out is found by the scope it left.
 */
export const EventsFilter = z.strictObject({
  scope: z.string().optional().meta({ description: "Its source or its target scope." }),
  op: z.string().optional(),
  actor: z.string().optional(),
  decisions: z.array(MemoryEvent.shape.decision).max(3).optional().meta({
    description: "One of these: deny and ask are the refusals and the questions.",
  }),
});
export const EventsRequest = z.strictObject({
  actor: Actor,
  after: z.int().nonnegative().optional().meta({
    description: "Only events with a seq above this one.",
  }),
  after_id: afterId,
  // Card GV59d2: one item's timeline, without the rest of the log.
  item_id: z.string().optional().meta({
    description:
      "Only the events naming this item, of those the actor may see; an id that names nothing the actor may see gives none, held or never held alike.",
  }),
  before: z.int().nonnegative().optional().meta({
    description: "Only events with a seq below this one.",
  }),
  before_id: z.string().optional().meta({
    description:
      "Only the events before the one with this id among the events the actor may see, refused as after_id is; the next page of the newest first.",
  }),
  limit: z.int().positive().max(1000).optional().meta({
    description: "The most events of the page; every one when absent.",
  }),
  order: z.enum(["oldest", "newest"]).optional().meta({
    description: "The log's own order, oldest first (the default), or the newest first.",
  }),
  filter: EventsFilter.optional(),
  event_ids: z.array(z.string()).max(10_000).optional().meta({
    description:
      "Only the events with these ids; an id the actor may not see, or the log never held, gives nothing.",
  }),
  counts: z.boolean().optional().meta({
    description:
      "Also how many events the actor may see, by kind and by day: of all of them, whatever the page and its filter.",
  }),
});

/** How many of the events an actor may see are alike in all of these (card GV59d4, core's TimelineCount). */
export const EventsCount = z.strictObject({
  scope_from: z.string().nullable(),
  scope_to: z.string().nullable(),
  op: MemoryEvent.shape.op,
  decision: MemoryEvent.shape.decision,
  policy_id: z.string(),
  actor: z.string(),
  guard: z.enum(["given", "nothing"]).optional().meta({
    description: "Set on the actor's own guards: whether they were given an item.",
  }),
  n: z.int().positive(),
});
export const EventsCounts = z.strictObject({
  total: z.int().nonnegative(),
  rows: z.array(EventsCount),
  days: z.array(
    z.strictObject({
      day: z.string().meta({ description: "The day they were recorded on, as 2026-12-29, UTC." }),
      op: MemoryEvent.shape.op,
      decision: MemoryEvent.shape.decision,
      n: z.int().positive(),
    }),
  ),
  hours: z
    .array(
      z.strictObject({
        hour: z.string().meta({ description: "As 2026-12-29T09, UTC." }),
        op: MemoryEvent.shape.op,
        decision: MemoryEvent.shape.decision,
        n: z.int().positive(),
      }),
    )
    .optional()
    .meta({ description: "The same by the hour, when all of them lie on two days or fewer." }),
});
export const EventsResponse = z.strictObject({
  events: z.array(MemoryEvent),
  more: z.boolean().optional().meta({
    description: "With a limit: whether the page ends before what was asked for does.",
  }),
  counts: EventsCounts.optional(),
  preparing: z.literal(true).optional().meta({
    description:
      "With a limit or counts, on a log an earlier Engram wrote: the totals pages and counts are read by are still being made, so this answer was made from the log itself. It is as right, and slower; absent once they are made.",
  }),
});

/**
 * Whose act each event was (card TW4, ADR 0066): the request names the
 * viewer and, optionally, a page (after) or the seqs it asks about.
 */
export const EventAttestationsRequest = z.strictObject({
  actor: Actor,
  after: z.int().nonnegative().optional().meta({
    description: "Only events with a seq above this one.",
  }),
  seqs: z.array(z.int().nonnegative()).max(10_000).optional().meta({
    description:
      "Only the events with these seqs; a seq the actor may not see, or the log never held, gives nothing.",
  }),
  after_id: afterId,
  event_ids: z.array(z.string()).max(10_000).optional().meta({
    description:
      "Only the events with these ids; an id the actor may not see, or the log never held, gives nothing. Unlike seqs it names no position of the log.",
  }),
});

/** One event's attestation as its viewer is shown it (core's EventAttestation). */
export const EventAttestation = z
  .strictObject({
    seq: z.int().nonnegative(),
    event_id: z.string(),
    status: z.enum(["attested", "unattested", "withheld"]).meta({
      description:
        "attested: a served surface recorded how the actor was verified; unattested: no surface did (an act made in process, or an MCP content write over stdio), never a person's; withheld: an adoption a read made, shown only to the reader its row names.",
    }),
    surface: z.string().nullable().meta({
      description:
        "http, mcp_http or mcp_stdio, or server (the serving process's own background adoption, no request behind it); null unless attested.",
    }),
    method: z.string().nullable().meta({
      description:
        "jwt, api_key, insecure_loopback (self-asserted under the waiver), delegated (an agent's act under a person's authority) or background (the server's own adoption pass, verified by no credential); null unless attested.",
    }),
    delegated: z.boolean(),
    requester: z.string().nullable().meta({ description: "The actor the surface authenticated." }),
    own: z.boolean().meta({ description: "Whether the requester is the viewer." }),
    issuer: z
      .string()
      .nullable()
      .meta({ description: "The token's issuer, for the viewer's own credential only." }),
    subject: z.string().nullable().meta({
      description: "The token's subject or the API key's id, for the viewer's own credential only.",
    }),
    source: ProvenanceKind.nullable().meta({
      description:
        "The actor's source where the event states it or a decision fixes it; else null.",
    }),
    source_basis: z.enum(["provenance", "delegated_governance", "delegated_content"]).nullable(),
    act: z.string().nullable().meta({
      description:
        "The token's act claim (RFC 8693) as canonical JSON: the agent its issuer says acted for the requester, unchecked by Engram (card TW34); null without one.",
    }),
  })
  .meta({
    description:
      "How one event's actor was verified (event_attestations, ADR 0042 decision 8), as its viewer is shown it (ADR 0066).",
  });

// Consent a person declares (card TW40, ADR 0052's amendment of 2026-12-05):
// ADR 0052's opt-out shape, under names of its own so the policy's own
// schema is not rewritten as references to them.
export const ConsentOptOut = OptOut.meta({
  description:
    "A consent opt-out (ADR 0052): the person scope it covers, and optionally a topic (whole words of the content: plurals and paraphrase are not caught), a provenance source, a window (since inclusive, until exclusive) and carve-out topics. One that sets none covers every write to the scope; one with only a window is Incognito.",
});
export const DeclaredOptOut = OptOut.extend({
  id: z.string().meta({ description: "The opt-out's id, as a refusal and a withdrawal name it." }),
  declared_by: z.string(),
  declared_at: Timestamp,
  declared_seq: z.int().nonnegative().meta({ description: "The seq of the declaring event." }),
  agent: z.boolean().meta({
    description:
      "Declared by an agent under its person's delegated authority (card TW40's review, F6).",
  }),
  seen_at: Timestamp.optional().meta({
    description: "When the person marked an agent's declaration seen.",
  }),
}).meta({ description: "An opt-out a person declared for their person scope (card TW40)." });
export const ConsentDeclareRequest = z.strictObject({
  actor: Actor,
  opt_out: ConsentOptOut,
  for_seconds: z.int().positive().optional().meta({
    description:
      "Incognito for this many seconds from the server's own clock: the plane makes the window [now, now + for_seconds); give it or the opt-out's since and until, not both.",
  }),
  plan: planField,
  asked: askedField,
});
export const ConsentWithdrawRequest = z.strictObject({
  actor: Actor,
  id: z.string().meta({ description: "The id of an opt-out the actor declared." }),
  plan: planField,
  asked: askedField,
});
export const ConsentSeenRequest = z.strictObject({
  actor: Actor,
  id: z.string().meta({ description: "The id of an opt-out of the actor's own scope it saw." }),
  plan: planField,
  asked: askedField,
});
export const ConsentChangeResponse = z
  .strictObject({
    decision: z.enum(["allow", "deny"]),
    opt_out: DeclaredOptOut.nullable(),
    event: MemoryEvent,
  })
  .meta({
    description:
      "A declaration, withdrawal or seen mark (card TW40): the decision, the opt-out it concerns (null on a deny), and the change's one gate event.",
  });
export const ConsentListRequest = z.strictObject({
  actor: Actor,
  scope: z
    .string()
    .optional()
    .meta({ description: "The person scope; the actor's own id when absent." }),
});
export const ConsentListResponse = z
  .strictObject({
    answered: z.boolean(),
    reason: z.string(),
    scope: z.string(),
    policy: z.string(),
    declared: z.array(
      DeclaredOptOut.extend({
        active: z.boolean(),
        attestation: EventAttestation.nullable().meta({
          description: "Whose act the declaration was, as the viewer is shown it (card TW4).",
        }),
        notice: z.boolean().meta({
          description:
            "An agent's declaration of every write or a whole source, not yet seen by the person.",
        }),
      }),
    ),
    notices: z.int().nonnegative(),
    policy_opt_outs: z.array(
      z.strictObject({ index: z.int().nonnegative(), opt_out: ConsentOptOut, active: z.boolean() }),
    ),
  })
  .meta({
    description:
      "What is not being recorded in a person scope now (card TW40): the opt-outs its person declared, each with whose act it was, and the policy's own, each with whether its window holds. Answered only to a member who may read the scope; anyone else gets answered false and empty lists. Appends no event.",
  });

// Withhold and pause (card TW11, ADR 0069): what a person keeps back from
// every reader but themself, in the side table `withholds`.
export const WithholdLevelName = z.enum(WITHHOLD_LEVELS).meta({
  description:
    "WeClone's sensitivity levels (ADR 0065): public holds nothing back, so a withhold is normal (for a while, always with an end), private (the default, with an end or none) or sensitive (no end, held in its source whatever grant exists, lifted only by the person).",
});
export const WithholdRowShape = z
  .strictObject({
    id: z.string().meta({ description: "The withhold's id, as a release names it." }),
    person: z.string().meta({ description: "The person whose scope it is." }),
    target: z.enum(["item", "facet", "pause"]).meta({
      description:
        "What it holds back: one item, every item of a facet, or the whole scope (a pause).",
    }),
    item_id: z.string().optional(),
    facet: z.string().optional(),
    level: WithholdLevelName,
    until: Timestamp.optional().meta({
      description: "Its end, exclusive; absent: until the person lifts it.",
    }),
    set_by: z.string(),
    set_at: Timestamp,
    set_seq: z.int().nonnegative().meta({ description: "The seq of the setting event." }),
    agent: z.boolean().meta({
      description:
        "Set by an agent under its person's delegated authority, with an end within 30 days.",
    }),
  })
  .meta({
    description: "A withhold or a pause a person set for their own person scope (card TW11).",
  });
export const WithholdRequest = z.strictObject({
  actor: Actor,
  item_id: z.string().optional().meta({ description: "An item of the actor's own person scope." }),
  facet: Facet.optional().meta({ description: "A facet: every item whose content names it." }),
  level: WithholdLevelName.optional(),
  until: Timestamp.optional().meta({ description: "The end, exclusive; none: until released." }),
  for_seconds: z.int().positive().optional().meta({
    description:
      "Held back for this many seconds from the server's own clock; give it or until, not both.",
  }),
  plan: planField,
  asked: askedField,
});
export const PauseRequest = z.strictObject({
  actor: Actor,
  until: Timestamp.optional().meta({ description: "The end, exclusive; none: until resumed." }),
  for_seconds: z.int().positive().optional().meta({
    description:
      "Paused for this many seconds from the server's own clock; give it or until, not both.",
  }),
  plan: planField,
  asked: askedField,
});
export const WithholdReleaseRequest = z.strictObject({
  actor: Actor,
  id: z.string().meta({ description: "The id of a withhold or pause the actor set." }),
  plan: planField,
  asked: askedField,
});
export const ResumeRequest = z.strictObject({ actor: Actor, plan: planField, asked: askedField });
export const WithholdChangeResponse = z
  .strictObject({
    decision: z.enum(["allow", "deny"]),
    withhold: WithholdRowShape.nullable(),
    event: MemoryEvent,
  })
  .meta({
    description:
      "A withhold, release, pause or resume (card TW11): the decision, the row it set or lifted (null on a deny), and the change's one gate event, which names no item and no scope.",
  });
export const WithholdListRequest = z.strictObject({ actor: Actor });
export const WithholdListResponse = z
  .strictObject({
    answered: z.boolean(),
    reason: z.string(),
    person: z.string(),
    paused: z.boolean().meta({ description: "A pause is in force." }),
    withholds: z.array(
      WithholdRowShape.extend({
        in_force: z.boolean().meta({ description: "Its end has not passed." }),
        attestation: EventAttestation.nullable().meta({
          description: "Whose act its setting was, as the viewer is shown it (card TW4).",
        }),
      }),
    ),
  })
  .meta({
    description:
      "What a person holds back in their own person scope now (card TW11): every withhold and pause, each with whether it is in force and whose act it was. Answered only from the actor's own person context. Appends no event.",
  });

export const EventAttestationsResponse = z.strictObject({
  attestations: z.array(EventAttestation),
});

export const PolicyResponse = z.strictObject({ policy: Policy, label: z.string() });

/**
 * The policy and membership changes the log recorded (card GV32b, core's
 * policyHistory): every change to an auditor, a member of the audit scope
 * the server names (--audit-scope, default role:audit); each actor's own
 * membership changes to that actor; nothing else.
 */
export const PolicyHistoryRequest = z.strictObject({ actor: Actor });
const Sha256Hex = z.string().regex(/^[0-9a-f]{64}$/);
const ChangedSet = z.strictObject({ from: z.array(z.string()), to: z.array(z.string()) });
export const PolicyChangeRecord = z
  .strictObject({
    kind: z.literal("policy"),
    from: Sha256Hex.meta({ description: "The sha256 of the policy the log last recorded." }),
    to: Sha256Hex.meta({ description: "The sha256 of the policy the log was opened under." }),
    policy_id: z.string(),
    policy_version: z.int(),
  })
  .meta({ title: "PolicyChangeRecord" });
export const MembershipChangeRecord = z
  .strictObject({
    kind: z.literal("membership"),
    subject: z.string().meta({ description: "The actor whose configured memberships changed." }),
    added: z.array(z.string()),
    removed: z.array(z.string()),
    levels: ChangedSet,
    sources: ChangedSet,
    files: z.array(z.string()).meta({
      description: "Which files the reread read (key file, subjects file): labels, never paths.",
    }),
  })
  .meta({ title: "MembershipChangeRecord" });
export const GovernanceChange = z.strictObject({
  seq: z.int().nonnegative(),
  id: z.string(),
  ts: z.string(),
  recorded_by: z.string().meta({
    description:
      "The actor who started the process that recorded it (its --as), else process:engram; never a key or a file.",
  }),
  policy_sha256: Sha256Hex.nullable().meta({
    description: "The sha256 of the policy in force when it was recorded, as receipts write it.",
  }),
  change: z.discriminatedUnion("kind", [PolicyChangeRecord, MembershipChangeRecord]),
});
export const PolicyHistoryResponse = z.strictObject({
  auditor: z.boolean(),
  audit_scope: z.string(),
  policy: z
    .strictObject({
      sha256: Sha256Hex,
      seq: z.int().nonnegative().nullable().meta({
        description: "The seq of the event that recorded it; null for the log's baseline.",
      }),
    })
    .nullable()
    .meta({
      description:
        "The policy the log last recorded a governed workspace opening it under, to an auditor only; null when none did. Not what a process running now decides under.",
    }),
  changes: z.array(GovernanceChange),
  notes: z.array(z.string()),
});

export { PortabilityClass };

/**
 * One row of a memory bundle (card E9.8, docs/bundle.md): an item, its events
 * each without its item state, and its portability class (version 2, card
 * TW31), computed by core from what the plane recorded.
 */
export const BundleRow = z.strictObject({
  item: MemoryItem,
  events: z.array(MemoryEventFields.omit({ item: true })),
  portability: PortabilityClass.meta({
    description:
      "The row's portability class (card TW31, docs/bundle.md): provided (the person wrote or imported it), observed (the person's own run recorded it from a document or a tool), inferred (a model or a compaction wrote it), external (another principal's words) or adopted (found in a store folder, never written or accepted by the person). Computed at export from the log, never stored; an import reads it only to lower what it records.",
  }),
  portability_reason: z.string().meta({
    description:
      "Why the row has its class, in words and without content: the kind, how the log says the content came in, and the sequence numbers of the events that say so.",
  }),
});

/** A row a portable export left out (card TW31's review fix pass). */
export const NotPortableRow = z.strictObject({
  item_id: z.string(),
  portability: PortabilityClass,
  reason: z.string(),
  next: z.string().nullable().meta({
    description:
      "For an adopted memory, the act that makes it the person's own; null for an inferred or external one, which no act of the person's makes portable.",
  }),
});

const count = z.int().nonnegative();
/** Rows per portability class, every class named (card TW31). */
export const ClassCounts = z.strictObject({
  provided: count,
  observed: count,
  inferred: count,
  external: count,
  adopted: count,
});

export const ExportRequest = z.strictObject({
  actor: Actor,
  portable: z.boolean().optional().meta({
    description:
      "Keep the provided and observed rows only, leaving out the inferred, external and adopted (card TW31). Default false: every class.",
  }),
  explain: z.boolean().optional().meta({
    description:
      "With portable: also answer left_out, each row the export left out with its class, reason and, for an adopted memory, the step that makes it the person's own.",
  }),
});
export const ExportResponse = z
  .strictObject({
    format: z.literal(BUNDLE_FORMAT),
    version: z.union([z.literal(BUNDLE_VERSION), z.literal(BUNDLE_VERSION_CONSENT)]).meta({
      description:
        "2, or 3 when the bundle carries the exporter's declared consent opt-outs (card TW40's review, F9).",
    }),
    exported_at: Timestamp,
    exported_by: z.string(),
    policy: z.string(),
    portable: z.boolean().meta({
      description: "Whether the export kept the provided and observed rows only.",
    }),
    classes: ClassCounts.meta({ description: "The rows of each class the bundle holds." }),
    omitted: ClassCounts.meta({
      description: "The rows of each class a portable export left out; all zero otherwise.",
    }),
    rows: z.array(BundleRow),
    consent: z
      .array(
        z.strictObject({
          id: z.string(),
          scope: z.string(),
          topic: z.string().optional(),
          source: z.string().optional(),
          since: Timestamp.optional(),
          until: Timestamp.optional(),
          except_topics: z.array(z.string()).optional(),
          declared_at: Timestamp,
          agent: z.boolean(),
        }),
      )
      .optional()
      .meta({
        description:
          "Version 3 only: the consent opt-outs the exporter declared for its own person scope (card TW40's review, F9).",
      }),
    left_out: z.array(NotPortableRow).optional().meta({
      description:
        "Asked for with explain: the rows a portable export left out, by id. Not part of the bundle file.",
    }),
  })
  .meta({
    description:
      "The actor's memory bundle (docs/bundle.md), version 2: every item in its own person scope and its own items in the other scopes the read matrix lets it read, of every status, ordered by id, each with the events naming it that the actor may see and its portability class; with `portable`, the provided and observed rows only. `engram export` writes it as JSONL, a header line then one row per line.",
  });

export const LintRequest = z.strictObject({ actor: Actor, scope: z.string() });
/** Plane.lint's LintReport (card L1): deny when the actor is not a member of the scope. */
export const LintResponse = z.strictObject({
  decision: z.enum(["allow", "deny"]),
  findings: z.array(LintFinding),
  events: z.array(MemoryEvent),
  run: MemoryEvent.optional().meta({
    description:
      "The run record appended before the findings (engram/lint/run, card E8.7): the scope and the lints that ran, so a later clean run closes what it no longer finds.",
  }),
});

// The findings view (card E8.7, ADR 0055): the open lint findings an actor
// may see, a projection over the log, and the three resolve actions, each one
// governed write of the item's next version.
export const FindingsRequest = z.strictObject({ actor: Actor });

export const OpenFinding = z
  .strictObject({
    id: z.string().meta({ description: "The lint event's id, which is the finding's." }),
    seq: z.int().nonnegative(),
    ts: Timestamp,
    lint_id: z.string(),
    severity: z.enum(["info", "warn", "error"]).nullable(),
    message: z.string(),
    evidence: z.string().meta({
      description: "The evidence as the lint event's reason records it, entries joined by `; `.",
    }),
    item_id: z.string(),
    scope: z.string().nullable().meta({ description: "The linted scope." }),
    linter: z.string().meta({ description: "Who ran the lint." }),
    policy_id: z.string(),
    item: MemoryItem.nullable().meta({
      description:
        "The item as the actor is shown it now; null when the read filter would not return it, and the finding names its id alone.",
    }),
  })
  .meta({
    description:
      "One open lint finding (card E8.7): a lint event the actor may see that no later allowed change to its item, and no later finding of the same lint on it, has closed.",
  });

export const FindingsResponse = z.strictObject({
  findings: z.array(OpenFinding),
  policy: z
    .string()
    .meta({ description: "The policy the workspace decides with: <id> v<version>." }),
});

export const ResolveFindingRequest = z.strictObject({
  actor: Actor,
  finding_id: z.string().meta({ description: "An open finding's id, as POST /findings lists it." }),
  action: FindingAction,
});

export const ResolveFindingResponse = z.strictObject({
  finding_id: z.string(),
  action: z.enum(["retire", "edit-scope", "add-provenance"]),
  item: MemoryItem.nullable(),
  event: MemoryEvent,
  retention: z.array(MemoryEvent),
});

// The Knowledge screens (card E9.3, ADR 0058): a source's lineage, from the
// items whose provenance cites it to the reads that returned them, and the
// open conflicts with their supersede resolution, all as the actor may see
// them (plane/knowledge.ts).
export const SourcesRequest = z.strictObject({ actor: Actor });

export const SourceSummary = z
  .strictObject({
    ref: z
      .string()
      .meta({ description: "The provenance ref: a document's path or any ref a write cited." }),
    kinds: z.array(z.string()).meta({
      description: "The provenance kinds of the items shown that cite it, sorted.",
    }),
    hashes: z.array(z.string()).meta({
      description: "The hashes those items record for it, distinct and sorted: its revisions.",
    }),
    items: z
      .int()
      .nonnegative()
      .meta({ description: "How many items the actor is shown now cite it." }),
  })
  .meta({ description: "One source the actor is shown items of (card E9.3)." });

export const SourcesResponse = z.strictObject({ sources: z.array(SourceSummary) });

export const LineageRequest = z.strictObject({
  actor: Actor,
  ref: z
    .string()
    .min(1)
    .meta({ description: "The source's ref, as POST /knowledge/sources lists it." }),
});

export const LineageVersion = z
  .strictObject({
    event_id: z.string(),
    seq: z.int().nonnegative(),
    ts: Timestamp,
    op: z.string(),
    actor: z.string(),
    version: z.int(),
    status: z.enum(["candidate", "active", "retired"]),
    ref: z.string().meta({
      description:
        "The provenance ref this version cites: the source's, or another before a change of provenance.",
    }),
    hash: z
      .string()
      .meta({ description: "The hash this version's provenance records for its ref." }),
    valid_from: Timestamp,
    valid_to: Timestamp.nullable(),
  })
  .meta({
    description: "One version of an item, from an event the actor may see that carries it.",
  });

export const LineageRead = z
  .strictObject({
    event_id: z.string(),
    seq: z.int().nonnegative(),
    ts: Timestamp,
    rank: z
      .int()
      .positive()
      .meta({ description: "The item's place in the read's answer, from 1." }),
    by_id: z.boolean().meta({ description: "Whether the read named the item by id (card E8.14)." }),
  })
  .meta({
    description:
      "One of the actor's own reads that returned the item; no one else's read is shown.",
  });

export const LineageItem = z
  .strictObject({
    item: MemoryItem,
    versions: z.array(LineageVersion),
    supersedes: z.array(z.string()).meta({
      description: "The ids it supersedes, as the item's disclosed lineage names them.",
    }),
    superseded_by: z.array(z.string()).meta({
      description: "The items the actor is shown whose lineage names it.",
    }),
    reads: z.array(LineageRead),
  })
  .meta({ description: "An item derived from the source, as the actor is shown it (card E9.3)." });

export const LineageResponse = z
  .strictObject({
    ref: z.string(),
    hashes: z.array(z.string()),
    items: z.array(LineageItem),
  })
  .meta({
    description:
      "A source's lineage (card E9.3): the items whose provenance cites it that the read filter returns to the actor now, each with its versions on events it may see, its supersession links between ids it is shown, and its own reads of it. An unknown ref and one only items out of its sight cite answer alike.",
  });

export const ConflictsRequest = z.strictObject({ actor: Actor });

export const ConflictSide = z.strictObject({
  item_id: z.string(),
  item: MemoryItem.nullable().meta({
    description:
      "The item as the actor is shown it now; null when the read filter would not return it.",
  }),
});

export const OpenConflict = z
  .strictObject({
    finding: OpenFinding,
    flagged: ConflictSide.meta({ description: "The item the lint flagged, the later of the two." }),
    other: ConflictSide.meta({ description: "The earlier item the finding's evidence names." }),
    supersede: SupersessionProposal.nullable().meta({
      description:
        "Card L6's proposal for the flagged item over the other when the actor is shown both: a close, or a review with its reason; null otherwise.",
    }),
  })
  .meta({
    description:
      "An open contradiction finding between two items, as the actor may see it (card E9.3).",
  });

export const ConflictsResponse = z.strictObject({
  conflicts: z.array(OpenConflict),
  policy: z
    .string()
    .meta({ description: "The policy the workspace decides with: <id> v<version>." }),
});

export const ResolveConflictRequest = z.strictObject({
  actor: Actor,
  finding_id: z
    .string()
    .meta({ description: "An open conflict's finding id, as POST /knowledge/conflicts lists it." }),
  resolution: ConflictResolution,
});

export const ResolveConflictResponse = z.strictObject({
  finding_id: z.string(),
  resolution: z.enum(["supersede"]),
  proposal: SupersessionProposal.nullable().meta({
    description:
      "The close the resolve wrote, as it was proposed when it was decided; null when nothing was written: a stale refusal (engram/finding/stale) or the write gate's deny.",
  }),
  item: MemoryItem.nullable(),
  event: MemoryEvent,
  retention: z.array(MemoryEvent),
});

/** Core's simulator shapes (card E8.9), under their own component names. */
export { SimReport, Workload };

export const SimulateRequest = z.strictObject({
  workload: Workload,
  policy: Policy.optional().meta({
    description:
      "The candidate policy; the workspace's own policy when absent. The baseline is always the workspace's.",
  }),
});
/** Core's policy-as-code shapes (card E2.20), under their own component names. */
export { CaseExpect, CaseReport, CaseResult, CaseSuite, PolicyChange, PolicyDiff, Widening };

export const PolicyTestRequest = z.strictObject({
  suite: CaseSuite,
  policy: Policy.optional().meta({
    description:
      "The policy the cases run against; the workspace's own policy when absent. Run at the decision level: the write gate and the read filter, no log or store.",
  }),
});
export const PolicyDiffRequest = z.strictObject({
  candidate: Policy,
  ceiling: Policy.optional().meta({
    description:
      "The ceiling the candidate must stay within; the workspace's own policy, the baseline, when absent.",
  }),
});
export const DistillRequest = z.strictObject({
  sessions: z.array(z.record(z.string(), JsonValue)),
  method: z.strictObject({ id: z.literal("awm"), model: z.string(), seed: z.int() }),
});
/** The distiller's report is typed by the card that implements Plane.distill (docs/tasks/backlog.md). */
export const OpenReport = z.record(z.string(), JsonValue);

export const BypassRequest = z.strictObject({
  actor: Actor,
  bypass: z.strictObject({
    command: z.string(),
    store: z.string(),
    route: z.enum(["command", "path", "result", "unread"]).optional(),
  }),
});
export const EventResponse = z.strictObject({ event: MemoryEvent });

// Card E8.20: the core operations on the workspace that had no route, so an
// agent (the MCP server) and a CLI over --server reach them as every other.

export const ExportSubjectRequest = z.strictObject({
  actor: Actor,
  subject: z.string().meta({
    description:
      "The subject, person:<id>: the actor itself, at the person level (core's subjectRefusal).",
  }),
});
export const ExportSubjectResponse = z
  .strictObject({ bundle: ExportResponse, report: OpenReport })
  .meta({
    description:
      "A subject access export (card E9.16): the subject's own bundle, as POST /export gives it, and core's subject access report: the bundle's counts, the decisions on it, and the items derived from it in other scopes, named where the subject may ask for them by id, counted otherwise.",
  });

export const Handover = z.strictObject({
  scope: z.string().meta({ description: "A role scope the person holds, role:<name>." }),
  successor: z.string().meta({ description: "The principal it is handed to." }),
});
export const EraseRequest = z.strictObject({
  actor: Actor,
  person: z.string().meta({ description: "The person scope to erase, person:<id>." }),
  handover: z.array(Handover).optional(),
  receipt: z.boolean().optional().meta({
    description:
      "Also answer the statement of a content-free receipt (card E9.14), for the caller to sign with the operator's key: the chain must verify before anything is erased.",
  }),
  reclaim: z.boolean().optional().meta({
    description:
      "SQLite only: after the statement, secure_delete, VACUUM and a truncating checkpoint, so no erased byte stays in the log's file.",
  }),
  // Card GV50, item 4 (ADR 0071's amendment of 2026-12-23): an offboarding
  // made under delegated authority names its plan, as every person act does.
  plan: z.string().optional().meta({
    description:
      "Under delegated authority: the plan the offboarding was confirmed on, as POST /acts/plan words it (act offboard). A delegated offboarding naming none, or one that no longer names it as it stands, is refused (engram/delegated/plan, engram/delegated/stale). Read only under delegation.",
  }),
  asked: z.literal("elicitation").optional().meta({
    description:
      "Under delegated authority: the MCP session's record that its client asked the person, who accepted (ADR 0067, decision 6).",
  }),
});
export const EraseResponse = z
  .strictObject({
    report: OpenReport,
    statement: OpenReport.nullable(),
    outside_log: z
      .strictObject({
        ingest_cache_files: z.int().nonnegative(),
        ingest_cache_error: z.string().optional(),
      })
      .optional()
      .meta({
        description:
          "The person's stores outside the log, deleted after the offboarding (card TW21): the files of the person's ingest source cache, or why they could not be deleted.",
      }),
    reclaimed: z.strictObject({ truncated: z.boolean() }).optional(),
    reclaim_error: z.string().optional(),
    receipt_error: z.string().optional().meta({
      description:
        "Why the receipt asked for was not made (card GV69): the erasure and its report stand, and the receipt of a later run names this offboarding.",
    }),
  })
  .meta({
    description:
      "An offboarding (card E9.7, ADR 0010): the deletion report, its events by seq, id, operation, decision and rule only; a deny erased nothing. With `receipt`, the receipt's unsigned statement (null on a deny); the person's stores outside the log as deleted (card TW21); with `reclaim`, what the reclaim did or why it failed.",
  });

export const AuditExportRequest = z.strictObject({
  actor: Actor,
  from: Timestamp,
  to: Timestamp,
  pin: z.string().optional().meta({
    description:
      "The signer's Ed25519 public key, base64 SPKI: the stored checkpoints must verify under it, as engram audit export checks before it signs.",
  }),
  within_ms: z.int().min(1).max(1000).optional().meta({
    description:
      "Answer in about this many milliseconds (card GV59d4): while the log is still being verified, with progress and no statement; the same request with the check it answered goes on from there, and the last one answers the statement, once every entry is verified. Its verification is read page after page, not in one consistent read, so sign only a statement asked for without it. Ignored under responses.noninterference, whose answer is the whole statement.",
  }),
  check: z.string().optional().meta({
    description:
      "The check to go on with, as its last progress named it; without one, or with one that is not under way, a new check of the whole log begins. Each page gives back its own, so none is told of a check that began before it asked.",
  }),
});
export const AuditExportResponse = z
  .strictObject({
    statement: OpenReport.optional().meta({
      description: "The statement; absent only while progress is answered.",
    }),
    progress: z
      .strictObject({
        read: z.int().nonnegative().meta({ description: "The chain entries verified so far." }),
        of: z.int().nonnegative().meta({ description: "The entries the chain holds." }),
        counted: z.int().nonnegative().meta({
          description: "The events read for the counts, once every entry is verified.",
        }),
        check: z.string().meta({ description: "What the next request gives back to go on." }),
      })
      .optional()
      .meta({ description: "How far the verification is, for a request with within_ms." }),
  })
  .meta({
    description:
      "The audit statement of the window (card E9.15), counted for the caller as viewer (only the events it may see; no oracle), unsigned, for the caller to sign with the operator's key: counts, the chain head and checkpoint, the policy's sha256; never content, an id, an actor, a scope or a reason. With within_ms, how far its verification is until it is done.",
  });

export const SupersedeRequest = z.strictObject({
  actor: Actor,
  item_id: z.string().meta({
    description:
      "The new version, whose lineage names the items it supersedes; only items the actor may read take part.",
  }),
  accept: z.array(z.string()).optional().meta({
    description:
      "Ids of candidates whose proposed close the caller accepts. Each is written as a new version in place through the write gate, which decides it; an id with no proposed close refuses the whole call (400) before anything is written. Absent or empty: the plan only.",
  }),
});

/** Card L6: the supersession plan, and the governed write of each accepted close. */
export const SupersedeResponse = z.strictObject({
  item_id: z.string(),
  head: SupersessionChain,
  proposals: z.array(SupersessionProposal),
  /**
   * The new version each accepted close sent to the write gate, in order:
   * those of `applied`, then the one `stopped` names. Each is a version of
   * an item the read filter admitted for the actor (L6-1).
   */
  submitted: z.array(MemoryItem),
  applied: z.array(WriteResponse),
  /**
   * The close whose write the store refused after the gate allowed it
   * (review fix L6-3): its deny event (engram/write/store-failure), with the
   * writes before it in `applied` and none after it sent. Null when every
   * accepted close was written or decided.
   */
  stopped: z.strictObject({ item_id: z.string(), event: MemoryEvent }).nullable(),
});

export const ViewerResponse = z.strictObject({
  viewer: Actor.nullable(),
  credential: z.boolean().meta({
    description:
      "True when the viewer is the actor the request's credential names (ADR 0042): its source is the one the server stamps on every call the credential makes, whatever a body sends. False in process and under --insecure-loopback, where the viewer is the one `engram serve --as` named, or null (card E8.8).",
  }),
  delegate: z.boolean().meta({
    description:
      "True when the credential is an API key marked for an agent's delegated governance acts (`engram key create --delegate`, card E8.18): every event made with it is attested under method `delegated`. `engram mcp --server` takes ENGRAM_AUTHORITY_TOKEN only when this is true.",
  }),
  minted: z.boolean().meta({
    description:
      "True when the credential is an API key an agent made for its person on a plan (card TW62: `engram key create --minted-plan`): every act made with it is attested under method `delegated` and named with that plan. `engram mcp --server` refuses it as ENGRAM_AUTHORITY_TOKEN, which takes a key marked for delegation.",
  }),
  noninterference: z.literal(true).optional().meta({
    description:
      "Present, and true, when the server answers under responses.noninterference (`engram serve --noninterference`, card GV31): the fields its declared list removes are not answered (an event's seq, a read's counts, a subject report's withheld counts, a statement's chain head), so a client says they are not answered rather than reading their absence as zero or as an older format. Absent otherwise, so the answer is as before.",
  }),
  durability: z.enum(DURABILITY_REPORTED).optional().meta({
    description:
      "Card GV6's review, closed by card GV53: the durability mode the server's log commits under, read back from its connection when it opened the log (db/durability.ts), not taken from `engram serve --durability`: `full` (a commit survives a power loss), `normal` (SQLite's synchronous NORMAL, Postgres's synchronous_commit off, whether the flag or the database set it, so a power loss can lose the last commits), `memory` (an in-memory log: nothing survives the process), `unsynced` (card GV58: a Postgres server run with fsync or full_page_writes off, so a power loss can lose commits and damage the log whatever synchronous_commit says) or `other` (a setting neither mode names). A setting of the server and its database, the same for every viewer; `engram_doctor` over --server reads it. Absent from a workspace over a log its caller opened, and from a server older than this field.",
  }),
});

export const HealthResponse = z.strictObject({
  status: z.literal("ok"),
  schema_version: z.literal(SCHEMA_VERSION),
});

export const ErrorResponse = z.strictObject({
  error: z.strictObject({
    code: z.enum([
      "bad_request",
      "invalid_call",
      "broken_chain",
      "not_found",
      "unsupported_media_type",
      "payload_too_large",
      "forbidden_host",
      "forbidden_origin",
      "unauthorized",
      "forbidden_actor",
      "unverified_actor",
      "not_implemented",
      "no_store",
      "log_unavailable",
      "lease_lost",
      "internal",
      // Card GV22: past a wrong-key limit (429, with Retry-After).
      "too_many_requests",
    ]),
    message: z.string(),
    card: z.string().optional(),
    recorded: z.array(z.string()).optional().meta({
      description:
        "With log_unavailable or lease_lost (card GV21): the ids of the events this call had recorded before the log could not answer. They stand, so what they record is not done again. Only the asker's own acts are named, and nothing says that a request did more; absent when there is none, on a route that changes nothing, and on a server under responses.noninterference.",
    }),
  }),
});

/**
 * The event as a server under the option `responses.noninterference` answers
 * it (card GV31, ADR 0047's amendment): a MemoryEvent without its seq, the
 * log's dense position, which tells an asker how many events others appended
 * between two of its answers. Every route's own schema keeps MemoryEvent, so
 * without the option the contract is as before; disclosure.ts lists every
 * field the option removes, redacts or answers null, route by route.
 */
// The rule that an event is at least its item's version (card GV9) is
// applied last, as withEventVersionRule asks, so this served schema refuses
// what MemoryEvent refuses (GV9 review).
export const EventView = withEventVersionRule(
  MemoryEventFields.omit({ seq: true }).meta({
    description:
      "An event as a server under responses.noninterference (engram serve --noninterference) answers it: a MemoryEvent without its seq (the log's dense position). Without the option every route answers MemoryEvent as its schema says; the declared list (engram doctor --disclosure) names every field the option removes, redacts or answers null.",
  }),
);

/** Every schema with a component name: core's contracts first, then the server's own. */
export const COMPONENTS = {
  ...CONTRACTS,
  JsonValue,
  Actor,
  EventView,
  WriteRequest,
  WriteResponse,
  CheckResponse,
  ReadRequest,
  ReadResponse,
  ReadByIdRequest,
  GuardRequest,
  GuardAdoption,
  GuardResponse,
  PercentileBound,
  GuardHistogram,
  ColdPathStats,
  GuardBudget,
  SloRow,
  SloReport,
  GuardStatsRequest,
  GuardStatsResponse,
  ViewAsRequest,
  ViewAsRow,
  ViewAsResponse,
  WithheldRequest,
  WithheldRow,
  WithheldResponse,
  ScopesRequest,
  VisibleScope,
  ScopesResponse,
  StoreSync,
  RetentionReport,
  AdoptReport,
  ExplainRequest,
  ExplainResponse,
  ReadCounts,
  PromoteRequest,
  GateResponse,
  ApprovalsRequest,
  QueuedRequest,
  ApprovalsResponse,
  ApproveRequest,
  RefuseRequest,
  ApprovalsBatchRequest,
  ApprovalsBatchResponse,
  AskPersonRequest,
  AskPersonResponse,
  AsksRequest,
  AskStatus,
  AsksResponse,
  AnswerAskRequest,
  AnswerAskResponse,
  ReplayOutcome,
  Replay,
  RecordInReason,
  Presentation,
  ScanFinding,
  DriftSettings,
  ProcedureEntry,
  ProceduresRequest,
  ProceduresResponse,
  CheckProcedureRequest,
  TaskScore,
  ProcedureCheck,
  AdmitProcedureRequest,
  GrantRequest,
  GrantResponse,
  RetainRequest,
  ConsentOptOut,
  DeclaredOptOut,
  ConsentDeclareRequest,
  ConsentWithdrawRequest,
  ConsentSeenRequest,
  ConsentChangeResponse,
  ConsentListRequest,
  ConsentListResponse,
  WithholdLevelName,
  WithholdRowShape,
  WithholdRequest,
  PauseRequest,
  WithholdReleaseRequest,
  ResumeRequest,
  WithholdChangeResponse,
  WithholdListRequest,
  WithholdListResponse,
  ReaderEntry,
  WhoCanReadAnswer,
  WhoCanReadItemRequest,
  WhoCanReadScopeRequest,
  AbsenceExplanation,
  ExplainAbsentRequest,
  ProfileFactEntry,
  UnfacetedEntry,
  FacetSection,
  TwinProfile,
  TwinProfileRequest,
  TwinProfileResponse,
  TwinEvidenceItem,
  TwinEvidence,
  TwinAskRequest,
  TwinAskResponse,
  TwinStamp: TwinStampShape,
  TwinAnswer: TwinAnswerShape,
  TwinReply: TwinReplyShape,
  CitationCheck: CitationCheckShape,
  TwinAskEvidence,
  UnansweredAsk,
  TwinAnswered,
  TwinAnswerEvidenceRequest,
  TwinAnswerEvidenceResponse,
  TwinAnswerRequest,
  TwinAnswerResponse,
  AskAwaitingReview,
  HeldMarkShape,
  ReviewMarkShape,
  HoldMarksRequest,
  HoldMarksResponse,
  HoldMarkRequest,
  HoldUnmarkRequest,
  HoldMarkResponse,
  HeldAnswerShape,
  HeldAnswersRequest,
  HeldAnswersResponse,
  HeldReleaseRequest,
  HeldEditRequest,
  HoldActResponse,
  TwinDeliveryShape,
  TwinDeliveriesRequest,
  TwinDeliveriesResponse,
  DisclosureVerification,
  DisclosedItem,
  DisclosureEntry,
  DisclosureRecord,
  TwinDisclosuresRequest,
  InterviewTopic,
  InterviewQuestion,
  InterviewAnswer,
  InterviewGuess,
  InterviewQuestionState,
  InterviewKnows,
  InterviewState,
  ProfileFactRecord,
  InterviewShare,
  TwinInterviewRequest,
  TwinInterviewResponse,
  TwinInterviewAnswerRequest,
  TwinInterviewAnswerResponse,
  Slot,
  SlotFactRef,
  SlotProposal,
  FactClose,
  FactWritten,
  TwinFactRequest,
  TwinFactResponse,
  PlannedItem,
  FacetPlanEntry,
  FacetGrantPlan,
  FacetActEntry,
  FacetGrantDone,
  TwinGrantFacetRequest,
  TwinGrantFacetResponse,
  ConfirmAsked,
  ConfirmOutcome,
  ConfirmLink,
  Confirmed,
  TwinConfirmRequest,
  TwinConfirmResponse,
  VoiceInput,
  VoiceSample,
  VoiceStyleShape,
  VoiceShape,
  VoiceProblemShape,
  VoiceLockStateShape,
  VoiceEntryShape,
  TwinVoiceRequest,
  TwinVoiceResponse,
  TwinVoiceWriteRequest,
  TwinVoiceWriteResponse,
  TwinVoiceLockRequest,
  TwinVoiceSeenRequest,
  TwinVoiceLockResponse,
  TwinVoicePromptRequest,
  TwinVoicePromptResponse,
  StyleMarkShape,
  TwinDraftStamp,
  TwinDraftAnswer,
  TwinVoiceLabelRequest,
  TwinVoiceLabelResponse,
  PersonActName,
  ActPlanRequest,
  ActPlanResponse,
  NoticeShape,
  NoticesRequest,
  NoticesResponse,
  NoticeSeenRequest,
  NoticeSeenResponse,
  ImportAsPersonRequest,
  KeyRecordRequest,
  KeyRecordResponse,
  DiffPoint,
  DiffSide,
  DiffEntry,
  DiffCounts,
  ScopeDiff,
  DiffRequest,
  EventsRequest,
  EventsResponse,
  EventAttestationsRequest,
  EventAttestation,
  EventAttestationsResponse,
  PolicyResponse,
  BundleRow,
  NotPortableRow,
  ExportRequest,
  ExportResponse,
  LintRequest,
  LintResponse,
  FindingAction,
  FindingsRequest,
  OpenFinding,
  FindingsResponse,
  ResolveFindingRequest,
  ResolveFindingResponse,
  SourcesRequest,
  SourceSummary,
  SourcesResponse,
  LineageRequest,
  LineageVersion,
  LineageRead,
  LineageItem,
  LineageResponse,
  ConflictsRequest,
  ConflictSide,
  OpenConflict,
  ConflictsResponse,
  ConflictResolution,
  ResolveConflictRequest,
  ResolveConflictResponse,
  Workload,
  SimulateRequest,
  SimReport,
  CaseExpect,
  CaseSuite,
  CaseResult,
  CaseReport,
  PolicyTestRequest,
  PolicyChange,
  Widening,
  PolicyDiff,
  PolicyDiffRequest,
  // Card GV32b: the recorded policy and membership changes.
  PolicyHistoryRequest,
  PolicyChangeRecord,
  MembershipChangeRecord,
  GovernanceChange,
  PolicyHistoryResponse,
  DistillRequest,
  OpenReport,
  BypassRequest,
  EventResponse,
  ExportSubjectRequest,
  ExportSubjectResponse,
  Handover,
  EraseRequest,
  EraseResponse,
  AuditExportRequest,
  AuditExportResponse,
  SupersessionChain,
  SupersessionProposal,
  SupersedeRequest,
  SupersedeResponse,
  ViewerResponse,
  HealthResponse,
  ErrorResponse,
} as const;
