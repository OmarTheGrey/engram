// Decisions as OpenTelemetry spans (card E8.13, ADR 0043, proposed): a pure
// mapping from a MemoryEvent to a span's name, ids, times, status and
// attributes, as plain data. Core gains no dependency: the sinks that send
// the spans (a JSONL file, OTLP over HTTP) live in packages/server and are
// off unless configured.
//
// Attribute names follow the OpenTelemetry GenAI semantic conventions,
// open-telemetry/semantic-conventions-genai at tag v0.1.0 (commit
// d0e74ba6c48bcc4ded473b1828a8212f06b23753, Apache-2.0, built on
// semantic-conventions v1.45.0), read for its names only (mode idea, ADR
// 0037): the memory span `gen_ai.memory.client` of docs/gen-ai/gen-ai-spans.md,
// named `{gen_ai.operation.name}`, kind INTERNAL for a memory system in the
// caller's process. Every name is Development status upstream, so the pin
// and this one file are where a rename lands.
//
// What a span never carries (rule 12; the acceptance test plants a secret and
// checks): the item's content, its provenance ref and hash (a sha256 of
// guessable content is reversed by a lookup), its store key (a path inside a
// store), its grants' principals, lineage and validity, and the opt-in
// content attributes of the conventions (`gen_ai.memory.records`,
// `gen_ai.memory.query.text`). The reason is free text that some producers
// fill with what they were given (a bypass's command, a lint's evidence, a
// store's error message), so it is exported clause by clause: a clause whose
// whole text matches one of the templates below, every slot of which admits
// only an enum value, a number, an id, a scope, a time or a rule name, is
// kept; any other clause becomes `[withheld]` and is counted.
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  type EventOp,
  MemoryClass,
  type MemoryEvent,
  ProvenanceKind,
  ScopeLevel,
} from "../schema.ts";

/** The conventions the attribute names follow, pinned. */
export const GENAI_SEMCONV = {
  repository: "https://github.com/open-telemetry/semantic-conventions-genai",
  version: "v0.1.0",
  commit: "d0e74ba6c48bcc4ded473b1828a8212f06b23753",
  semconv: "v1.45.0",
} as const;

/**
 * `gen_ai.operation.name` per op: the conventions' well-known memory
 * operations where one applies (Plane.write may create or rewrite, so it is
 * `upsert_memory`; a retire or eviction retires, the plane's delete), and an
 * `engram.` name where none does, as the conventions allow.
 */
export const OPERATION_NAMES = {
  write: "upsert_memory",
  read: "search_memory",
  update: "update_memory",
  promote: "update_memory",
  gate: "update_memory",
  retire: "delete_memory",
  evict: "delete_memory",
  lint: "engram.lint",
  bypass_blocked: "engram.bypass_blocked",
} as const satisfies Record<z.infer<typeof EventOp>, string>;

/** What replaces a reason clause that matches no template. */
export const WITHHELD = "[withheld]";
/** `error.type` on a denied decision. */
export const DENIED_ERROR_TYPE = "engram.denied";

const Attribute = z.union([z.string(), z.number(), z.boolean()]);

/** A decision span as plain data: what the JSONL sink writes, one per line, and the OTLP sink sends. */
export const DecisionSpanShape = z.strictObject({
  name: z.string().min(1),
  kind: z.literal("internal"),
  /** 32 lowercase hex digits: the event id without its dashes. */
  trace_id: z.string().regex(/^[0-9a-f]{32}$/),
  /** 16 lowercase hex digits: the last 16 of the event id. */
  span_id: z.string().regex(/^[0-9a-f]{16}$/),
  /** The event's time; a decision is instantaneous, so start and end are equal. */
  start_time: z.iso.datetime(),
  end_time: z.iso.datetime(),
  /** `error` on a deny, else `unset`; never a description, which could quote the reason. */
  status: z.enum(["unset", "error"]),
  attributes: z.record(z.string(), Attribute),
  /**
   * The span this one is a child of (card GV23): a guard's stage span names
   * its decision span; absent on a decision span, which is a root.
   */
  parent_span_id: z
    .string()
    .regex(/^[0-9a-f]{16}$/)
    .optional(),
});
export type DecisionSpan = z.infer<typeof DecisionSpanShape>;

// The slots a template's place may hold: never free text.
const N = String.raw`\d+(?:\.\d+)?`;
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const alt = (values: readonly string[]) => `(?:${values.join("|")})`;
const KIND = alt(ProvenanceKind.options);
const CLASS = alt(MemoryClass.options);
const LEVEL = alt(ScopeLevel.options);
const SCOPE = String.raw`(?:(?:person|role|team):[A-Za-z0-9._\-/]+|org)`;
/**
 * An actor id: `<kind>:<name>`, or an import actor's `import:<kind>:<name>`
 * (card E9.8; review of card TW1), which ADR 0043 decision 2 exports as it
 * exports any actor's id.
 */
const PRINCIPAL = String.raw`(?:import:)?[a-z][a-z0-9-]*:[A-Za-z0-9._\-/*@]+`;
const POLICY = String.raw`[A-Za-z0-9][A-Za-z0-9._\-/+]*`;
const TIME = String.raw`\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z`;
/** A store, rule or signal name. */
const NAME = "[a-z0-9][a-z0-9-]*";
/** A content guard's kind (card E2.9): `secret/<name>`, `pii/<name>` or `secret/gitleaks/<id>`. */
const GUARD_KIND = "(?:secret|pii)(?:/[a-z0-9][a-z0-9-]*){1,2}";
const ERROR_NAME = "[A-Z][A-Za-z]*";
const TTL_SOURCE = "(?:the item's own ttl|the retention rule)";
const HIT = String.raw`${NAME}/${NAME} \(weight ${N}, ${N} characters\)`;
const HITS = `${HIT}(?:, ${HIT})*`;
const GUARD_FINDING = String.raw`${GUARD_KIND} \(${N} characters\)`;
const SCREEN = String.raw`the injection screen \((?:default|hardened) profile, a deterministic floor\)`;

/**
 * One clause each, its whole text, from the producers in core that name
 * only enums, numbers, ids, scopes, times and rule names: the write gate
 * (policy/evaluate.ts), the provenance note (plane/write.ts), the read's
 * counts (plane/read-reason.ts), the injection screen (card E2.10), the
 * content guards (card E2.9), the bypass record (plane/bypass.ts) and
 * retention (policy/retention.ts). A producer not listed, or one whose
 * wording changes, is withheld: the failure is closed. Each family is kept
 * only on the ops whose reasons it comes from (OP_TEMPLATES), so a field a
 * caller sets at the head of a reason (a bypass's store name) cannot pass as
 * another producer's clauses (review E8.13-1).
 */
/**
 * A clause template, and what a matching clause is exported as: the clause
 * itself, or `out` (a replacement for its match) where a slot's value must
 * not leave even though it is no content (review E8.13-2).
 */
interface Template {
  re: RegExp;
  out?: string;
}

const compile = (sources: readonly (string | Template)[]): Template[] =>
  sources.map((s) => (typeof s === "string" ? { re: new RegExp(`^${s}$`) } : s));

/**
 * An item's expiry: its id is kept, but its expiry time, valid_from and ttl
 * are exported as `[time]` and `[ttl]`, since validity windows never leave
 * (ADR 0043, decision 3).
 */
const EXPIRY: Template = {
  re: new RegExp(
    String.raw`^item (${UUID}) expired at ${TIME} \(valid_from ${TIME} plus ttl ${N}s, from (${TTL_SOURCE})\)$`,
  ),
  out: "item $1 expired at [time] (valid_from [time] plus ttl [ttl]s, from $2)",
};

/** The write gate, the provenance note, the injection screen and the content guards. */
const GATE_TEMPLATES = compile([
  `${CLASS} item from source ${KIND} passes the ${LEVEL} write rule`,
  `${CLASS} items are forbidden in ${LEVEL} scope`,
  `source ${KIND} is not allowed in ${LEVEL} scope`,
  `${KIND} content cannot leave person scope without a gate pass`,
  `it targets ${SCOPE}`,
  `confidence ${N} is below the ${LEVEL} floor ${N}`,
  `policy ${POLICY} has no write rule for ${LEVEL}`,
  "denied by default",
  `${LEVEL} scope requires review`,
  "stored as a candidate until promoted",
  `${PRINCIPAL} is not a member of ${SCOPE}`,
  "grants let others read, never write",
  `provenance set by the plane: source ${KIND}, actor ${PRINCIPAL}`,
  `provenance set by the plane: source ${KIND}, the importer's, less trusted than ${KIND}, actor ${PRINCIPAL}`,
  "provenance as claimed by the caller",
  // The injection screen.
  `${SCREEN} scores ${N} at threshold ${N}: ${HITS}`,
  `${SCREEN} fails closed: rule ${NAME} (?:threw ${ERROR_NAME}|${N} characters exceed its bound of ${N})`,
  `before it, ${HITS}`,
  "held as a candidate until a reviewer promotes it",
  // The content guards.
  `the content holds ${GUARD_FINDING}`,
  `the content holds ${N} matches: ${GUARD_FINDING}(?:, ${GUARD_FINDING})*(?: and ${N} more)?`,
  "the policy's (?:secrets|pii) guard blocks it",
  "the policy's (?:secrets|pii) guard is (?:review|block)(?:, and a (?:block|review)-tier match is held)?",
  "stored as a candidate until a reviewer promotes it",
  "stored retired, as written, which no read or promotion returns",
  `the content is ${N} bytes, above the policy's max_content_bytes of ${N}`,
  `the content is ${N} characters, beyond the ${N} a content guard scans(?:, so it fails closed)?`,
  "a guard in block denies what it cannot scan",
  `the content guard rule ${GUARD_KIND} failed, so it fails closed`,
]);

/** The read's counts. */
const READ_TEMPLATES = compile([
  `returned ${N} of ${N} candidates`,
  String.raw`${N} filtered \(${N} outside the validity window, ${N} not active, ${N} past their ttl, ${N} by a grant's class or expiry\)`,
  `${N} cut by the read limit`,
  `${N} projected (?:item|items) outside the reader's reach were not candidates`,
  `validity windows judged at ${TIME}`,
  // A guard's read (card GV1): its name and its cap's cut, counts only.
  "guard",
  `cut to ${N} of ${N}`,
]);

/** The bypass record (plane/bypass.ts); its `attempted:` clause is never a template. */
const BYPASS_TEMPLATES = compile([
  `${NAME} is a memory store command`,
  "use the Engram memory tools",
  `the path is inside the root of store ${NAME}`,
  // Card GV51: a path among Engram's own files (plane/bypass.ts ENGRAM_FILES_CLAUSE).
  String.raw`the path is one of Engram's own files \(its log, keys, outputs, cuts or a harness's settings\)`,
  "a memory tool result the Engram extension did not produce was withheld from the model",
]);

/** Retention's retire and evict reasons (policy/retention.ts). */
const RETENTION_TEMPLATES = compile([
  EXPIRY,
  String.raw`an item in ${SCOPE} passed its ttl \(from ${TTL_SOURCE}\)`,
  "retired, kept in the log and the store",
  `scope ${SCOPE} holds ${N} active ${CLASS} items, budget ${N}(?:: ${N} over)?`,
  `scope ${SCOPE} is over its ${CLASS} budget`,
  String.raw`evicted the oldest by last change \(seq ${N}\): item ${UUID}`,
  String.raw`evicted the least read \(${N} reads returned it; last change seq ${N}\): item ${UUID}`,
  "an item was evicted by (?:recency|utility)",
  "eviction is manual, so nothing is evicted and a person decides",
]);

/**
 * The templates each op's reasons may keep. A promotion, its gate and a
 * grant change embed the write gate's reason; a lint's reason is its
 * finding's message and evidence, never kept (its id and severity are
 * attributes of their own).
 */
const OP_TEMPLATES: Record<z.infer<typeof EventOp>, readonly Template[]> = {
  write: GATE_TEMPLATES,
  update: GATE_TEMPLATES,
  promote: GATE_TEMPLATES,
  gate: GATE_TEMPLATES,
  read: READ_TEMPLATES,
  retire: RETENTION_TEMPLATES,
  evict: RETENTION_TEMPLATES,
  bypass_blocked: BYPASS_TEMPLATES,
  lint: [],
};

/** Every family: what `exportedReason` judges a reason against when no op is named. */
const ALL_TEMPLATES = [
  ...GATE_TEMPLATES,
  ...READ_TEMPLATES,
  ...BYPASS_TEMPLATES,
  ...RETENTION_TEMPLATES,
];

/** What adoption puts before every reason (plane/commit.ts ADOPTION_PREFIX and the store's name). */
const ADOPTED = new RegExp(`^(adopted from store ${NAME}: )(.*)$`, "s");

/** `reason`'s clauses: split at `; ` outside parentheses, so a template's own `; ` stays whole. */
function clauses(reason: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < reason.length; i++) {
    const c = reason[i];
    if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === ";" && depth === 0 && reason[i + 1] === " ") {
      out.push(reason.slice(start, i));
      start = i + 2;
      i++;
    }
  }
  out.push(reason.slice(start));
  return out;
}

/**
 * The reason as a span carries it: its clauses kept, in order, while each
 * whole clause is a template of `op`'s (any family's when `op` is not
 * named); from the first clause that is not, that clause and every clause
 * after it are one `[withheld]` marker, and `withheld` counts them all. Free
 * text in a reason (a bypass's command, a lint's evidence, a store's error)
 * may hold fragments shaped like a template, split at its own `; `, so
 * nothing after it is judged (review E8.13-1). Every producer puts its free
 * text at the tail, so no clause kept before this rule is lost.
 */
export function exportedReason(
  reason: string,
  op?: z.infer<typeof EventOp>,
): { text: string; withheld: number } {
  const templates = op === undefined ? ALL_TEMPLATES : OP_TEMPLATES[op];
  const all = clauses(reason);
  const parts: string[] = [];
  for (const [i, raw] of all.entries()) {
    let clause = raw;
    let prefix = "";
    const adopted = i === 0 ? ADOPTED.exec(raw) : null;
    if (adopted) {
      prefix = adopted[1] as string;
      clause = adopted[2] as string;
    }
    const t = templates.find((t) => t.re.test(clause));
    if (t === undefined) {
      parts.push(WITHHELD);
      return { text: parts.join("; "), withheld: all.length - i };
    }
    parts.push(`${prefix}${t.out === undefined ? clause : clause.replace(t.re, t.out)}`);
  }
  return { text: parts.join("; "), withheld: 0 };
}

/** A lint event's lint id and severity, from its reason's head `<lint id> (<severity>): `. */
const LINT_HEAD = new RegExp(`^(${NAME}) \\((info|warn|error)\\): `);

/**
 * A guard's stage timings (card GV1) as attributes its read event's span
 * carries, in milliseconds: `engram.guard.<stage>_ms`. The operator's
 * surface only: the timings grow with the whole log, not only with what
 * the asker may read, so no answer to an asker carries them (card GV1's fix
 * pass, finding 1) until card GV8's parity holds.
 */
export function guardSpanAttributes(
  timings: Readonly<Record<"resolve" | "fetch" | "filter" | "rank" | "record", number>>,
): Record<string, number> {
  return {
    "engram.guard.resolve_ms": timings.resolve,
    "engram.guard.fetch_ms": timings.fetch,
    "engram.guard.filter_ms": timings.filter,
    "engram.guard.rank_ms": timings.rank,
    "engram.guard.record_ms": timings.record,
  };
}

/** The five stages, in order, as their attributes name them (plane/guard.ts GUARD_STAGES). */
const STAGES = ["resolve", "fetch", "filter", "rank", "record"] as const;

/**
 * `iso` moved on by `ms` milliseconds, as an ISO 8601 UTC time to the
 * microsecond (six digits), rounded: a stage takes fractions of a
 * millisecond, which a Date's milliseconds would lose. `iso` may carry up to
 * six fractional digits itself.
 */
export function isoPlus(iso: string, ms: number): string {
  // The offset rounded on its own: added to an epoch's microseconds, a
  // double's spacing (a quarter) would move it.
  return microsIso(isoMicros(iso) + Math.round(ms * 1000));
}

/**
 * An ISO 8601 UTC time, with up to six fractional digits, as whole
 * microseconds since the epoch (exact: today's epoch in microseconds is far
 * under 2^53).
 */
export function isoMicros(iso: string): number {
  const m = /^(.*?)(?:\.(\d{1,6}))?Z$/.exec(iso);
  if (m === null) throw new RangeError(`isoPlus: ${iso} is not an ISO 8601 UTC time`);
  const whole = Date.parse(`${m[1]}Z`);
  if (Number.isNaN(whole)) throw new RangeError(`isoPlus: ${iso} is not an ISO 8601 UTC time`);
  return whole * 1000 + Number((m[2] ?? "").padEnd(6, "0"));
}

/**
 * Whole microseconds since the epoch as an ISO 8601 UTC time to the
 * microsecond (six digits). A formatter keeps the last second's text, so the
 * times of one guard, nearly always within one second, build one Date.
 */
function microsFormatter(): (micros: number) => string {
  let second = Number.NaN;
  let prefix = "";
  return (micros) => {
    const s = Math.floor(micros / 1_000_000);
    if (s !== second) {
      second = s;
      prefix = new Date(s * 1000).toISOString().slice(0, 19);
    }
    return `${prefix}.${String(micros - s * 1_000_000).padStart(6, "0")}Z`;
  };
}

/** Whole microseconds since the epoch as an ISO 8601 UTC time to the microsecond. */
export const microsIso = (micros: number): string => microsFormatter()(micros);

/**
 * The five stage spans' ids of the guard event `eventId` (card GV23's fix
 * pass): consecutive 16 hex digit slices, in stage order, of one sha512 of
 * the event id and `/guard-stages`. One hash a guard; the same ids on every
 * export.
 */
export function stageSpanIds(eventId: string): string[] {
  const hex = createHash("sha512").update(`${eventId}/guard-stages`).digest("hex");
  return STAGES.map((_, i) => hex.slice(i * 16, i * 16 + 16));
}

/**
 * A guard's decision span and its stage spans (card GV23; ADR 0043, decision
 * 2 as amended on 2026-12-14 and 2026-12-21). A span that carries the five
 * `engram.guard.<stage>_ms` attributes (guardSpanAttributes, put there by the
 * guard's route through the export's annotate) maps to itself, its start and
 * end written to the microsecond (the end where its last stage ends), then
 * one child span per stage, in order, laid end to end from the decision's
 * time, every time in the same six-digit form: each named
 * `engram.guard.<stage>`, in the decision's trace with the decision span as
 * its parent, its id from stageSpanIds, so a span is the same on every
 * export. A child carries the event id, the stage's name, place and time, and
 * nothing else: no actor, no scope, no reason, and none of the decision
 * span's `engram.guard.*_ms` attributes, so a reader of those never takes a
 * child for a guard. Any other span maps to itself alone. The start is parsed
 * once and every time derived from it in whole microseconds. Pure.
 */
export function withGuardStages(span: DecisionSpan): DecisionSpan[] {
  const a = span.attributes;
  const times = STAGES.map((stage) => a[`engram.guard.${stage}_ms`]);
  if (!times.every((t): t is number => typeof t === "number" && Number.isFinite(t) && t >= 0))
    return [span];
  const eventId = String(a["engram.event.id"]);
  const base = isoMicros(span.start_time);
  const iso = microsFormatter();
  const ids = stageSpanIds(eventId);
  // Each boundary is the start plus the running sum of the stage times,
  // rounded to the microsecond once (never a sum of rounded stages).
  let at = 0;
  let from = iso(base);
  const start = from;
  const children = STAGES.map((stage, i): DecisionSpan => {
    const ms = times[i] as number;
    at += ms;
    const to = iso(base + Math.round(at * 1000));
    const child: DecisionSpan = {
      name: `engram.guard.${stage}`,
      kind: "internal",
      trace_id: span.trace_id,
      span_id: ids[i] as string,
      start_time: from,
      end_time: to,
      status: "unset",
      attributes: {
        "engram.event.id": eventId,
        "engram.guard.stage": stage,
        "engram.guard.stage_index": i,
        "engram.guard.stage_ms": ms,
        "engram.op": "guard_stage",
        "gen_ai.operation.name": "engram.guard.stage",
      },
      parent_span_id: span.span_id,
    };
    from = to;
    return child;
  });
  return [{ ...span, start_time: start, end_time: from }, ...children];
}

/** The span of one decision. Pure: the same event always maps to the same span. */
export function decisionSpan(event: MemoryEvent): DecisionSpan {
  const name = OPERATION_NAMES[event.op];
  const hex = event.id.replaceAll("-", "").toLowerCase();
  const reason = exportedReason(event.reason, event.op);
  const a: Record<string, string | number | boolean> = {
    "gen_ai.operation.name": name,
    "engram.event.id": event.id,
    "engram.event.seq": event.seq,
    "engram.op": event.op,
    "engram.decision": event.decision,
    "engram.policy_id": event.policy_id,
    "engram.actor": event.actor,
    "engram.reason": reason.text,
    "engram.reason.withheld": reason.withheld,
    "engram.schema_version": event.schema_version,
  };
  if (event.scope_from !== null) a["engram.scope.from"] = event.scope_from;
  if (event.scope_to !== null) a["engram.scope.to"] = event.scope_to;
  if (event.item_id !== null) a["gen_ai.memory.record.id"] = event.item_id;
  const count =
    event.op === "read" ? event.item_ids?.length : event.item_id === null ? undefined : 1;
  if (count !== undefined) a["gen_ai.memory.record.count"] = count;
  const item = event.item ?? null;
  if (item !== null) {
    // The adapter's name (files, letta, mem0), never its key.
    if (item.store_ref !== null) a["gen_ai.memory.store.id"] = item.store_ref.adapter;
    a["engram.item.class"] = item.class;
    a["engram.item.status"] = item.status;
    a["engram.item.version"] = item.version;
    a["engram.item.provenance_kind"] = item.provenance.kind;
    a["engram.item.grant_count"] = item.grants.length;
  }
  if (event.usage !== undefined) {
    a["gen_ai.usage.input_tokens"] = event.usage.input_tokens;
    a["gen_ai.usage.output_tokens"] = event.usage.output_tokens;
    a["engram.usage.cost_usd"] = event.usage.cost_usd;
  }
  if (event.op === "lint") {
    const head = LINT_HEAD.exec(event.reason);
    if (head) {
      a["engram.lint.id"] = head[1] as string;
      a["engram.lint.severity"] = head[2] as string;
    }
  }
  if (event.decision === "deny") a["error.type"] = DENIED_ERROR_TYPE;
  const attributes = Object.fromEntries(
    Object.entries(a).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)),
  );
  return {
    name,
    kind: "internal",
    trace_id: hex,
    span_id: hex.slice(16),
    start_time: event.ts,
    end_time: event.ts,
    status: event.decision === "deny" ? "error" : "unset",
    attributes,
  };
}
