// The contract (ADR 0002, docs/architecture.md "Memory model"). Every other
// shape is generated from these schemas: JSON Schema in sdk/schema/ and Python
// types in research/engram_types/, both by `make api`. A change here is its own
// PR: bump SCHEMA_VERSION, add a migration, run `make api`, update fixtures.
import { z } from "zod";

/**
 * 1 (2026-11-06): read events carry the ids they returned (`item_ids`), and
 * provenance has the kind `external`, ranked below every other. Migration 4
 * upgrades a version 0 log.
 *
 * The one exception to a bump (ADR 0002, decision D2; AGENTS.md rule 5): a
 * purely additive, optional field with no default, of a contract that is
 * never persisted (today the policy document alone), whose absence parses
 * and serialises byte for byte as before. The policy's `content_guards` and
 * `trust` blocks (card E2.8) were added so, and so were `lints.model`,
 * `procedures`, `consent`, `erasure`, `approval` and `grants` (card E2.14 of
 * the second absorb plan). A change to a persisted
 * contract (MemoryItem, MemoryEvent, LintFinding, Explanation) still bumps
 * the version and adds a migration.
 */
export const SCHEMA_VERSION = 1;
const schemaVersion = z.literal(SCHEMA_VERSION);

/** UUIDv7, so ids sort by creation time (ADR 0003). */
export const Id = z.uuid({ version: "v7" });
/** UTC timestamp, ISO 8601 with a Z offset. */
export const Timestamp = z.iso.datetime();

export const MemoryClass = z.enum(["episodic", "semantic", "procedural"]);
export const ScopeLevel = z.enum(["person", "role", "team", "org"]);
/** Where an item lives: `person:<id>`, `role:<id>`, `team:<id>` or `org`. */
export const Scope = z.string().regex(/^(?:(?:person|role|team):[A-Za-z0-9._\-/]+|org)$/);
/** A principal id, for example `person:omar` or `agent:pi`. */
export const Principal = z.string().min(1);
export const Status = z.enum(["candidate", "active", "retired"]);
/**
 * Where content came from (ADR 0004). `external` is content from an untrusted
 * outsider, such as a public web page or an inbound mail a connector ingests;
 * it ranks below every other kind, so a tool echoing it inherits `external`.
 */
export const ProvenanceKind = z.enum([
  "user",
  "document",
  "tool",
  "model",
  "import",
  "compaction",
  "external",
]);
/** Any JSON value; structured content is limited to it so storage never changes it. */
export const JsonValue = z.json();
/** Retention hint in seconds. */
export const Ttl = z.int().positive();

export const Provenance = z.strictObject({
  kind: ProvenanceKind,
  ref: z.string().min(1),
  /** Hash of the evidence at write time, `sha256:<hex>`; the source-changed lint compares it. */
  hash: z.string().regex(/^sha256:[0-9a-f]{64}$/),
  actor: Principal,
  session_entry_id: z.string().min(1).optional(),
  /** The model that wrote the content, `provider/model-id`, when `kind` is model or compaction. */
  model: z.string().min(1).optional(),
});

export const Grant = z.strictObject({
  /** A principal or an agent pattern such as `agent:claude-code/*`. */
  to: z.string().min(1),
  class: MemoryClass.optional(),
  mode: z.enum(["read", "read_write"]),
  expires: Timestamp.optional(),
});

export const ProceduralContent = z.strictObject({
  /** The skill body, SKILL.md style. */
  body: z.string().min(1),
  /** Tools the skill may call. */
  tools: z.array(z.string().min(1)),
});

const itemFields = {
  id: Id,
  scope: Scope,
  owner: Principal,
  provenance: Provenance,
  confidence: z.number().min(0).max(1),
  valid_from: Timestamp,
  /** Null means the validity window is open. */
  valid_to: Timestamp.nullable(),
  ttl: Ttl.nullable(),
  grants: z.array(Grant),
  version: z.int().positive(),
  /** Ids of the versions this one supersedes, nearest first. */
  lineage: z.array(Id),
  status: Status,
  /** Where the bytes live; opaque to the plane. Null until an adapter has stored the item. */
  store_ref: z.strictObject({ adapter: z.string().min(1), key: z.string().min(1) }).nullable(),
  schema_version: schemaVersion,
};

/** Procedural items carry a skill body and a tool allowlist; other classes carry text or a payload. */
export const MemoryItem = z.discriminatedUnion("class", [
  z
    .strictObject({ ...itemFields, class: z.literal("procedural"), content: ProceduralContent })
    .meta({ title: "ProceduralItem" }),
  z
    .strictObject({
      ...itemFields,
      class: z.enum(["episodic", "semantic"]),
      content: z.union([z.string(), z.record(z.string(), JsonValue)]),
    })
    .meta({ title: "KnowledgeItem" }),
]);

export const LintFinding = z.strictObject({
  id: Id,
  lint_id: z.string().min(1),
  item_id: Id,
  tier: z.enum(["deterministic", "model", "procedural"]),
  severity: z.enum(["info", "warn", "error"]),
  message: z.string().min(1),
  evidence: z.array(z.string()),
  schema_version: schemaVersion,
});

export const Usage = z.strictObject({
  input_tokens: z.int().nonnegative(),
  output_tokens: z.int().nonnegative(),
  cost_usd: z.number().nonnegative(),
});

export const EventOp = z.enum([
  "write",
  "read",
  "update",
  "evict",
  "promote",
  "retire",
  "lint",
  "gate",
  "bypass_blocked",
]);

/** Append-only; the source of truth. Item state is a projection of these (ADR 0003). */
export const MemoryEvent = z.strictObject({
  id: Id,
  /** Dense sequence number assigned by the log. */
  seq: z.int().nonnegative(),
  ts: Timestamp,
  op: EventOp,
  item_id: Id.nullable(),
  actor: Principal,
  scope_from: Scope.nullable(),
  scope_to: Scope.nullable(),
  decision: z.enum(["allow", "deny", "ask"]),
  reason: z.string().min(1),
  policy_id: z.string().min(1),
  /** The item state this event produces, for ops that change an item; replay rebuilds from it. */
  item: MemoryItem.nullable().optional(),
  /** Model usage for any call made on the plane's behalf (ADR 0017). */
  usage: Usage.optional(),
  /**
   * On a read: the ids of the items it returned, in rank order, so utility
   * (how often reads returned an item, ADR 0025) replays from the log alone.
   * Only the reader sees a read event; it names nothing the read did not return.
   */
  item_ids: z.array(Id).optional(),
  schema_version: schemaVersion,
});

export const WriteRule = z.strictObject({
  scope: ScopeLevel,
  allowed_sources: z.array(ProvenanceKind),
  confidence_floor: z.number().min(0).max(1),
  forbidden_classes: z.array(MemoryClass),
  requires_review: z.boolean(),
});

export const RetentionRule = z.strictObject({
  scope: ScopeLevel,
  class: MemoryClass,
  ttl: Ttl.nullable(),
  /** Maximum active items; eviction retires, never deletes (ADR 0010). */
  budget: z.int().positive().nullable(),
  eviction: z.enum(["recency", "utility", "manual"]),
});

/** A content guard's outcome on a match (ADR 0039): none, hold as a candidate, or deny. */
export const GuardMode = z.enum(["off", "review", "block"]);
/** The injection screen's rule set (ADR 0039), or none. */
export const InjectionScreen = z.enum(["off", "default", "hardened"]);
/** An opt-in trust option (ADR 0040). */
export const TrustSwitch = z.enum(["off", "on"]);

/**
 * A pack of check-digit detectors for national identifiers (card TW47, ADR
 * 0039's amendment of 2026-12-06), by the ISO 3166-1 code of the country that
 * issues them: Brazil's CPF, Canada's SIN, China's resident identity number,
 * India's Aadhaar and Singapore's NRIC or FIN. Each is a pack the personal-data
 * guard did not already hold (policy/identifiers.ts).
 */
export const IdentifierPack = z.enum(["br", "ca", "cn", "in", "sg"]);

/**
 * Deterministic content guards at the write gate (ADR 0039). Optional, with
 * no default, and so is every option in it: an absent block or option is
 * off, and a policy without the block parses to the object it parsed to
 * before (ADR 0002, decision D2). Every option is enforced: `secrets`, `pii`
 * and `max_content_bytes` by card E2.9 (policy/secrets.ts),
 * `injection_screen` by card E2.10 (policy/injection-screen.ts).
 */
export const ContentGuards = z.strictObject({
  /** Credentials and keys in content. */
  secrets: GuardMode.optional(),
  /** Personal data in content. */
  pii: GuardMode.optional(),
  /**
   * The injection screen and its rule set, `default` or `hardened`. Its
   * standing-directive and persistence rules apply only to content a person
   * did not type; its other rules (an imperative addressed to the agent,
   * ignore-previous, authority escalation, an encoded blob) apply to every
   * write (ADR 0039, decision 5; card E2.10).
   */
  injection_screen: InjectionScreen.optional(),
  /** Largest content admitted, in bytes; absent means no limit. */
  max_content_bytes: z.int().positive().optional(),
  /**
   * The identifier packs whose rows join the `pii` guard's rules (card TW47).
   * A pack holds only a number whose check digit validates; it acts only
   * where `pii` is on, and under `pii`'s mode. Absent: the `pii` guard holds
   * exactly what it held before the option existed.
   */
  identifier_packs: z.array(IdentifierPack).min(1).optional(),
});

/**
 * Trust floors (ADR 0040). Optional, with no default, as `ContentGuards` is;
 * absent means off. Both are enforced, by card E2.11 (policy/trust.ts).
 */
export const Trust = z.strictObject({
  /** A write whose actor has no attested source is recorded at the least trusted kind. */
  unattested_floor: TrustSwitch.optional(),
  /** A less trusted source never rewrites, retires or evicts a more trusted active item. */
  protect_trusted: TrustSwitch.optional(),
});

/** An opt-in switch of the second absorb plan's options (card E2.14). */
export const OptionSwitch = z.enum(["off", "on"]);

// Card E2.14 of the second absorb plan: the options seven later cards build
// on, added under ADR 0002's decision D2. Each is optional with no default,
// and absent means today's behaviour. The loader refused every present value
// (policy/options.ts, NOT_BUILT_YET) until the card that builds it lifted its
// own refusal; every one of the seven is built now.

/** Options of the model-based lints (ADR 0008). */
export const ModelLintOptions = z.strictObject({
  /**
   * Quote-grounding: each flag carries the quoted span behind it, and a flag
   * whose quote is not found is not a finding (card L9). Absent is off.
   */
  evidence: OptionSwitch.optional(),
});

/** The procedure safety scan's outcome on a critical finding (card D5). */
export const SafetyScanMode = z.enum(["off", "report", "hold"]);

/**
 * When an admitted procedure is re-validated by replay (card D4, ADR 0011).
 * Only when: whether it then retires is ADR 0011's rule, a smoothed success
 * rate below `lints.thresholds` `replay-drift.success-floor` after
 * `replay-drift.min-trials`, which every registered preset already sets.
 */
export const DriftOptions = z.strictObject({
  /** Re-validate when the procedure's environment hash changes. Absent is off. */
  environment_change: OptionSwitch.optional(),
  /** Re-validate once this many seconds pass after the last validation; absent is never. */
  period: Ttl.optional(),
});

/**
 * The person-content check of a candidate procedure (card TW42 of the Twin
 * plan, added unbuilt by card TW39): card D3's admission refuses a candidate
 * whose body overlaps an item of its person scope above `threshold`, a
 * model-free overlap above 0 and at most 1 (how the overlap is measured is
 * TW42's).
 */
export const PersonContentCheck = z.strictObject({
  threshold: z.number().gt(0).lte(1),
});

/** Options of procedural memory beyond its admission rule (ADRs 0011 and 0026). */
export const ProcedureOptions = z.strictObject({
  /**
   * A deterministic scan of a candidate procedure at admission: `report`
   * annotates, `hold` also holds a candidate with a critical finding so
   * replay cannot admit it (card D5). Absent is off.
   */
  safety_scan: SafetyScanMode.optional(),
  /** Re-validation and retirement of admitted procedures (card D4). Absent is off. */
  drift: DriftOptions.optional(),
  /**
   * Person content held out of distilled procedures (card TW42). Absent is
   * card D3's admission and card D5's scan as today. Refused by the loader
   * until card TW42 builds it (policy/options.ts).
   */
  person_content: PersonContentCheck.optional(),
});

/** `person:<id>`: the form of a person scope and of a person principal alike. */
const PERSON_ID = /^person:[A-Za-z0-9._\-/]+$/;

/** A person scope, `person:<id>`. */
export const PersonScope = z.string().regex(PERSON_ID);

/**
 * One opt-out a person declares for their person scope (card E9.12): writes
 * on a topic, from a source, or every write within a window. Each field it
 * sets narrows it; `except_topics` names topics it does not cover (EverOS's
 * carve-outs). No field is a Python keyword, so the generated type is a class.
 */
export const OptOut = z.strictObject({
  scope: PersonScope,
  topic: z.string().min(1).optional(),
  source: ProvenanceKind.optional(),
  /** The window's start, inclusive; absent means from the beginning. */
  since: Timestamp.optional(),
  /** The window's end, exclusive; absent means open. */
  until: Timestamp.optional(),
  except_topics: z.array(z.string().min(1)).optional(),
});

/** Consent at the write gate (card E9.12). Absent means no opt-outs. */
export const Consent = z.strictObject({ opt_outs: z.array(OptOut) });

/** How offboarding erases a person scope (ADR 0010, card E9.13). */
export const ErasureMode = z.enum(["redact", "shred"]);
export const ErasureOptions = z.strictObject({
  /** Absent is today's redaction. */
  mode: ErasureMode.optional(),
});

/**
 * Who a route names as an approver: `owner` (the item's owner, which is ADR
 * 0049's owner acceptance and so applies only on a person-scope route), every
 * member of a role (`role:<id>`), or one person (`person:<id>`). Typed now,
 * while every value is refused, so a typo such as `rol:lead` or an agent is
 * never an approver; widening it is a schema pull request.
 */
export const Approver = z.union([
  z.literal("owner"),
  z.string().regex(/^(?:role|person):[A-Za-z0-9._\-/]+$/),
]);

/**
 * One route of the approval queue (card E2.19): the requests of a scope
 * level, or of one scope, go to its approvers, and are denied by a recorded
 * event once `expires_after` seconds pass. A route narrows ADR 0026's
 * eligible reviewers (a user-sourced member who is neither the item's owner
 * nor its author) and never widens them; `owner` is the one exception ADR
 * 0049 makes, inside the owner's own person scope.
 */
export const ApprovalRoute = z.strictObject({
  scope: z.union([ScopeLevel, Scope]),
  approvers: z.array(Approver).min(1),
  expires_after: Ttl.optional(),
});

/** The approval queue's routing (card E2.19). Absent is today's review (ADR 0026). */
export const Approval = z.strictObject({ routes: z.array(ApprovalRoute) });

/** Options of grants beyond the item's own (ADR 0034). */
export const GrantOptions = z.strictObject({
  /**
   * A grant's expiry at most 365 days after its write, and a first write
   * held to every grant rule (ADR 0034, decisions 3 and 6; card E2.21, part
   * 2). Absent is off.
   */
  expiry_cap: OptionSwitch.optional(),
});

// Card TW39 of the Twin plan (ADR 0063): the options four of that plan's
// cards read, added under ADR 0002's decision D2 on card E2.14's model. Each
// is optional with no default, and absent means today's behaviour; the
// loader (policy/options.ts, NOT_BUILT_YET) refuses every present value of
// an option not built yet, naming the card that builds it: TW20
// (`purposes`), TW28 (`offboarding`) and TW42 (`procedures.person_content`,
// above). Each card lifts its own refusal; card TW8 lifted `confirmation`'s.

/**
 * Who may confirm a guess as the person's own statement (card TW8, ADR 0063
 * decision 5, ADR 0067). Built by card TW8 (policy/confirm.ts); since card
 * TW62 absent is open.
 */
export const ConfirmationOptions = z.strictObject({
  /**
   * Whether an actor holding the person's delegated authority confirms for
   * them, its acts attested as delegated, named as the agent's on a plan and
   * a notice to the person until seen (card TW62). Absent and `on` are open;
   * `off` closes it: only the person, at a user-sourced surface, confirms.
   */
  delegated: OptionSwitch.optional(),
});

/**
 * A purpose a read may declare (card TW20): a lowercase word, its parts
 * joined by hyphens (`evaluation`, `customer-support`), so a read event's
 * reason carries it as one token.
 */
export const Purpose = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);

/** One purpose a policy forbids on scope levels, even through a grant (card TW20). */
export const PurposeForbid = z.strictObject({
  purpose: Purpose,
  levels: z.array(ScopeLevel).min(1),
});

/**
 * WeClone's four sensitivity levels, lowest first (xming521/WeClone at
 * `ebea5e50`, `weclone/prompts/memory_organization.py`; ADR 0065, decision
 * 2: the names only, read for ideas, no code copied). `sensitive` stays in
 * its source (card TW11's withhold vocabulary).
 */
export const SensitivityLevel = z.enum(["public", "normal", "private", "sensitive"]);

/** The highest sensitivity level one purpose reaches (card TW20, step 5; ADR 0065). */
export const PurposeReach = z.strictObject({
  purpose: Purpose,
  level: SensitivityLevel,
});

/**
 * Purpose binding (card TW20, ADR 0063 decision 13): the closed list of
 * purposes a read may declare, the levels each forbidden purpose may not
 * read, and the highest sensitivity level each purpose reaches (card TW20,
 * step 5, added with ADR 0065). The loader also refuses a purpose listed
 * twice, a second forbid or reach entry for one purpose, a level listed
 * twice in a forbid entry, and a forbidden or reaching purpose outside
 * `list`, which no read could declare. Absent: no read declares a purpose,
 * and every read decides as today. Refused by the loader as a whole block
 * until card TW20 builds it.
 */
export const Purposes = z.strictObject({
  list: z.array(Purpose).min(1),
  forbid: z.array(PurposeForbid).optional(),
  reach: z.array(PurposeReach).optional(),
});

/** A person principal, `person:<id>`: an actor who is a person, never an agent or a role. */
export const PersonPrincipal = z.string().regex(PERSON_ID);

/**
 * The leaver's lifecycle (card TW28, ADR 0063 decision 13). Absent: only the
 * leaver offboards, with no notice and no redirect. Refused by the loader as a
 * whole block until card TW28 builds it, an empty block too, since a present
 * block already means a redirect window.
 */
export const OffboardingOptions = z.strictObject({
  /**
   * Days after the last day for which an asker is told the leaver's
   * successors and nothing else, 1 to 90. Absent within a present block is
   * 30, applied by card TW28's evaluator and never as a schema default, so
   * parsing writes nothing.
   */
  redirect_days: z.int().min(1).max(90).optional(),
  /**
   * The persons who may complete an offboarding the leaver cannot, with a
   * reason; named by principal id, never derived from a claim (ADR 0042,
   * decision 3). Absent: only the leaver offboards.
   */
  completers: z.array(PersonPrincipal).min(1).optional(),
});

/** Typed policy objects evaluated by one pure function (ADR 0006). */
export const Policy = z.strictObject({
  id: z.string().min(1),
  version: z.int().positive(),
  write: z.array(WriteRule),
  read: z.strictObject({
    matrix: z.array(z.strictObject({ reader: ScopeLevel, may_read: z.array(ScopeLevel) })),
    honour_grants: z.boolean(),
  }),
  retention: z.array(RetentionRule),
  promotion: z.strictObject({
    episodic_to_semantic: z.strictObject({
      confirmations: z.int().positive(),
      or_review: z.boolean(),
    }),
    procedural: z.strictObject({ replay_k: z.int().positive(), replay_n: z.int().positive() }),
  }),
  lints: z.strictObject({
    enabled: z.array(z.string().min(1)),
    thresholds: z.record(z.string(), z.number()),
    model: ModelLintOptions.optional(),
  }),
  content_guards: ContentGuards.optional(),
  trust: Trust.optional(),
  procedures: ProcedureOptions.optional(),
  consent: Consent.optional(),
  erasure: ErasureOptions.optional(),
  approval: Approval.optional(),
  grants: GrantOptions.optional(),
  confirmation: ConfirmationOptions.optional(),
  purposes: Purposes.optional(),
  offboarding: OffboardingOptions.optional(),
  schema_version: schemaVersion,
});

/** Why an item was returned (ADR 0009). */
export const Explanation = z.strictObject({
  item_id: Id,
  rank: z.int().positive(),
  score: z.strictObject({ total: z.number(), components: z.record(z.string(), z.number()) }),
  /** The rule that admitted the item. */
  policy_id: z.string().min(1),
  grants_used: z.array(z.string()),
  validity: z.strictObject({
    at: Timestamp,
    valid_from: Timestamp,
    valid_to: Timestamp.nullable(),
  }),
  schema_version: schemaVersion,
});

/** The contracts exported to sdk/schema/<name>.json, by name. */
export const CONTRACTS = {
  MemoryItem,
  MemoryEvent,
  Policy,
  Grant,
  Explanation,
  LintFinding,
} as const;

/** Definitions shared by several contracts, exported beside them. */
export const SHARED = { JsonValue } as const;

/** JSON Schema for each contract and shared definition, keyed by file name; nested ones are `$ref`s. */
export function contractJsonSchemas(): Record<string, unknown> {
  const registry = z.registry<{ id: string }>();
  for (const [id, schema] of Object.entries({ ...CONTRACTS, ...SHARED }))
    registry.add(schema, { id });
  const { schemas } = z.toJSONSchema(registry, { uri: (id) => `${id}.json` });
  // The title names the generated Python type after its contract.
  return Object.fromEntries(
    Object.entries(schemas).map(([id, s]) => [`${id}.json`, { title: id, ...s }]),
  );
}

export type MemoryItem = z.infer<typeof MemoryItem>;
export type MemoryEvent = z.infer<typeof MemoryEvent>;
export type Policy = z.infer<typeof Policy>;
export type ContentGuards = z.infer<typeof ContentGuards>;
export type Trust = z.infer<typeof Trust>;
export type ProcedureOptions = z.infer<typeof ProcedureOptions>;
export type Consent = z.infer<typeof Consent>;
export type Approval = z.infer<typeof Approval>;
export type ConfirmationOptions = z.infer<typeof ConfirmationOptions>;
export type Purposes = z.infer<typeof Purposes>;
export type OffboardingOptions = z.infer<typeof OffboardingOptions>;
export type SensitivityLevel = z.infer<typeof SensitivityLevel>;
export type Grant = z.infer<typeof Grant>;
export type Explanation = z.infer<typeof Explanation>;
export type LintFinding = z.infer<typeof LintFinding>;
export type Provenance = z.infer<typeof Provenance>;
export type ScopeLevel = z.infer<typeof ScopeLevel>;
