// What the inventory says of each MCP tool: the arguments of a call that is
// answered, and what it costs like. A tool asks a route or runs a command,
// so its class and its cost inputs are that route's or that command's, by
// name; only its arguments are its own. The two profiles and the flags that
// add a tool are read from the server's listing, never from here.
import type { Json, Log } from "../entry.ts";
import { ANSWER, QUESTION, ROTATES, SAMPLES, SUITE, TO_SAM, VOICE } from "./routes.ts";
import type { ServerName } from "./servers.ts";

/**
 * The other ways a session is held than over stdio in the harness's own
 * process, each by requests that stand for every tool's: one read, one guard,
 * one write, and what a session begins with.
 */
export const WAYS: Readonly<
  Record<
    string,
    {
      transport: "stdio" | "http";
      flags: readonly string[];
      server?: ServerName;
      asks: readonly string[];
      note: string;
    }
  >
> = {
  "over a server": {
    transport: "stdio",
    flags: ["--server", "$server"],
    server: "waiver",
    asks: ["initialize", "tools/list", "memory_read", "memory_guard", "memory_write"],
    note: "engram mcp --server: each call crosses to a running engram serve",
  },
  http: {
    transport: "http",
    flags: [],
    server: "mcp",
    asks: ["initialize", "tools/list", "memory_read", "memory_guard", "memory_write"],
    note: "over streamable HTTP, as engram mcp --http serves it",
  },
  noninterference: {
    transport: "stdio",
    flags: ["--noninterference"],
    asks: ["memory_read", "memory_guard"],
    note: "engram mcp --noninterference: the declared fields removed from each answer",
  },
};

export interface ToolSpec {
  /** The route (`POST /read`) or the command (`log verify`) whose class and inputs are the tool's. */
  like: string;
  args: Record<string, Json>;
  fresh?: true;
  before?: readonly (readonly string[])[];
  log?: Log;
  refused?: true;
  /** engram mcp's flags the call is asked under, beside the ones that add the tool. */
  flags?: readonly string[];
  /** Tools called first in the same session, untimed. */
  first?: readonly { name: string; arguments: Json }[];
  server?: ServerName;
  env?: Readonly<Record<string, string>>;
  note?: string;
}

const t = (
  like: string,
  args: Record<string, Json> = {},
  more: Partial<ToolSpec> = {},
): ToolSpec => ({
  like,
  args,
  ...more,
});
const used = { fresh: true } as const;

const CORE: Readonly<Record<string, ToolSpec>> = {
  memory_write: t("POST /items", {
    scope: "person:dana",
    content: "The build queue drains at noon.",
  }),
  memory_read: t("POST /read", { query: "release freeze" }),
  memory_explain: t("POST /explain/{readId}", { read_id: "$read" }),
  memory_simulate: t(
    "POST /simulate",
    { candidate: "strict" },
    {
      first: [
        { name: "memory_write", arguments: { scope: "person:dana", content: "A replayed note." } },
        { name: "memory_read", arguments: { query: "release freeze" } },
      ],
      note: "it replays the session's own calls, so its cost is the session's length",
    },
  ),
};

/** The agent profile's tools, and those the CLI supplies it. */
export const AGENT: Readonly<Record<string, ToolSpec>> = {
  ...CORE,
  memory_context: t(
    "POST /scopes",
    {},
    {
      note: "five routes in one call: the viewer, the scopes, the policy, the queue and the health",
    },
  ),
  memory_get: t("POST /read/{itemId}", { item_id: "$item" }),
  memory_check: t("POST /items/check", { scope: "person:dana", content: "The queue drains." }),
  memory_why_not: t("POST /explain-absent", { item_id: "$item", query: "quarterly figures" }),
  memory_guard: t("POST /guard", { question: QUESTION }),
  memory_guard_stats: t(
    "POST /guard/stats",
    { slo: true },
    { first: [{ name: "memory_guard", arguments: { question: QUESTION } }] },
  ),
  memory_view_as: t("POST /guard/view-as", {
    whose: { id: "person:sam", level: "person", memberships: ["person:sam", "team:x"] },
    question: ROTATES,
  }),
  memory_withheld_counts: t("POST /guard/withheld"),
  memory_supersede: t("POST /supersede", { item_id: "$new" }),
  memory_events: t("POST /events", { limit: 20 }),
  memory_who_can_read: t("POST /who-can-read/item", { item_id: "$shared" }),
  memory_diff: t("POST /diff", { scope: "person:dana" }),
  memory_policy_history: t("POST /policy/history"),
  memory_export: t("POST /export"),
  memory_approvals: t("POST /approvals"),
  memory_approve: t("POST /approvals/approve", { item_id: "$queued", to: "team:x" }, used),
  memory_approve_batch: t("POST /approvals/batch", { act: "accept", batch: "$batch" }, used),
  memory_reject: t("POST /approvals/refuse", { item_id: "$queued", reason: "unclear" }, used),
  memory_promote: t(
    "POST /promote",
    { item_id: "$candidate", to: "person:dana", review: true },
    used,
  ),
  memory_grants: t("POST /grants", { item_id: "$item", add: [TO_SAM] }, used),
  memory_retain: t("POST /retain", { scope: "person:dana" }),
  memory_lint: t("POST /lint", { scope: "person:dana" }),
  memory_findings: t("POST /findings"),
  memory_resolve_finding: t(
    "POST /findings/resolve",
    { finding_id: "$finding", action: "retire" },
    used,
  ),
  memory_sources: t("POST /knowledge/sources"),
  memory_lineage: t("POST /knowledge/lineage", { ref: "$source" }),
  memory_conflicts: t("POST /knowledge/conflicts"),
  memory_resolve_conflict: t(
    "POST /knowledge/conflicts/resolve",
    { finding_id: "$conflict" },
    used,
  ),
  memory_procedures: t("POST /procedures"),
  memory_procedure_check: t("POST /procedures/check", { item_id: "$procedure", replay: "$replay" }),
  memory_procedure_admit: t(
    "POST /procedures/admit",
    { item_id: "$procedure", to: "person:dana", replay: "$replay" },
    used,
  ),
  memory_distill: t(
    "POST /distill",
    { sessions: [], method: { id: "awm", model: "scripted/model", seed: 1 } },
    { refused: true, note: "not built: the refusal is what it answers" },
  ),
  memory_policy: t("GET /policy"),
  memory_policy_test: t("POST /policy/test", { suite: SUITE }),
  memory_policy_diff: t("POST /policy/diff", { candidate: "strict" }),
  twin_profile: t("POST /twin/profile"),
  twin_ask: t("POST /twin/ask", { person: "person:sam", question: "Who runs the stand-up?" }),
  twin_disclosures: t("POST /twin/disclosures"),
  twin_answer_evidence: t("POST /twin/answer/evidence", { read_id: "$askRead", question: ROTATES }),
  twin_answer: t(
    "POST /twin/answer",
    { read_id: "$askRead", answer: ANSWER, model: "scripted/model" },
    used,
  ),
  twin_hold: t("POST /twin/hold/mark", { facet: "expertise" }, used),
  twin_held: t("POST /twin/held/release", { item_id: "$held", act: "release" }, used),
  twin_delivered: t("POST /twin/delivered"),
  twin_ask_person: t(
    "POST /twin/ask-person",
    { person: "person:sam", question: "Who runs the stand-up?" },
    used,
  ),
  twin_interview: t("POST /twin/interview"),
  twin_interview_answer: t(
    "POST /twin/interview/answer",
    { question: "skills", answer: ["caching"] },
    used,
  ),
  twin_fact: t(
    "POST /twin/facts",
    { facet: "expertise", key: "caching", value: "invalidation" },
    used,
  ),
  twin_grant_facet: t(
    "POST /twin/grants",
    { facet: "expertise", add: [{ to: "person:sam", mode: "read", expires: "$later" }] },
    used,
  ),
  twin_confirm: t("POST /twin/confirm", { item_id: "$guess" }, used),
  memory_consent: t("POST /consent"),
  memory_consent_declare: t("POST /consent/declare", { topic: "holiday", for_minutes: 120 }, used),
  memory_consent_withdraw: t("POST /consent/withdraw", { id: "$optOut" }, used),
  twin_withholds: t("POST /withholds"),
  twin_withhold: t("POST /withhold", { facet: "tone", for_minutes: 120 }, used),
  twin_voice: t("POST /twin/voice"),
  twin_voice_learn: t(
    "POST /twin/voice/write",
    {
      voice: VOICE,
      samples: SAMPLES,
    },
    used,
  ),
  twin_voice_lock: t("POST /twin/voice/lock", { locked: true }, used),
  twin_voice_seen: t("POST /twin/voice/seen", {}, { ...used, log: "shred" }),
  twin_voice_confirm: t(
    "POST /twin/confirm",
    {},
    {
      ...used,
      log: "plain",
      first: [{ name: "twin_voice_learn", arguments: { voice: VOICE, samples: SAMPLES } }],
      note: "on a log that holds no voice yet",
    },
  ),
  twin_voice_draft: t("POST /twin/voice/prompt", { intent: "say the numbers come on Thursday" }),
  twin_voice_label: t("POST /twin/voice/label", {
    draft: "Hi Sam, the numbers come on Thursday.",
    audience: "person:sam",
    model: "scripted/model",
  }),
  twin_voice_hide_label: t(
    "POST /twin/voice/label-hidden",
    { draft: "A note to myself about Thursday.", model: "scripted/model" },
    used,
  ),
  twin_notices: t("POST /notices"),

  // The CLI's.
  memory_import: t("import", { claude: "$claudeMemory" }, used),
  memory_export_subject: t("export --subject", {}, used),
  memory_erase: t("erase", { person: "person:dana" }, { ...used, log: "plain" }),
  engram_audit_export: t("audit export", { from: "$past", to: "$later", key: "$signingKey" }, used),
  engram_ingest_scan: t("ingest scan", { paths: ["$sessions"] }),
  memory_ingest: t("ingest stage", { paths: ["$unstaged"], allow_outside: true }, used),
  engram_doctor: t("doctor"),
  engram_discover: t("discover"),
  engram_key_create: t("key create", { source: "model" }, used),
  engram_key_list: t("key list", { keys: "$keys" }),
  engram_key_revoke: t("key revoke", { id: "$keyId", keys: "$keys" }, used),
  engram_operator_key_create: t("operator-key create", {}, used),
  engram_operator_key_rotate: t("operator-key rotate", {}, { ...used, log: "shred" }),
  engram_signing_key_create: t("key create", {}, used),
  engram_log_verify: t("log verify"),
  engram_log_checkpoint: t("log checkpoint", { key: "$signingKey" }, used),
  engram_log_rollup: t("log rollup", { key: "$signingKey" }, used),
  engram_log_seal: t("log seal", { key: "$signingKey" }, { ...used, log: "shred" }),
  engram_log_rebuild: t("log rebuild"),
  engram_audit_verify: t("audit verify", {
    report: "$report",
    key: "$publicKey",
    viewer: "whole_log",
  }),
  engram_audit_ropa: t("audit ropa"),
  engram_verify_receipt: t(
    "verify-receipt",
    { receipt: "$receipt", key: ["$publicKey"] },
    { log: "erased" },
  ),
  engram_hook_install: t("hook install", { harness: "claude-code" }, used),
  engram_gateway_probe: t(
    "gateway post CHAT_PATH",
    { question: QUESTION, model: "local-model" },
    {
      server: "gateway",
      env: { ENGRAM_GATEWAY_URL: "$server" },
      note: "it asks the gateway the variable names",
    },
  ),
  engram_install: t("mcp install", { harness: "claude-code", print: true }),
};

/** Condition C7's four tools, and the ones its three flags add. */
export const C7: Readonly<Record<string, ToolSpec>> = {
  ...CORE,
  memory_supersede: t("POST /supersede", { item_id: "$new" }),
  memory_why_not: t("POST /explain-absent", { item_id: "$item", query: "quarterly figures" }),
  memory_approvals: t("POST /approvals"),
  memory_approve: t(
    "POST /approvals/approve",
    { item_id: "$queued", to: "team:x" },
    {
      refused: true,
      note: "a model's approval, which the plane denies: the deny is what it answers",
    },
  ),
  memory_reject: t(
    "POST /approvals/refuse",
    { item_id: "$queued", reason: "unclear" },
    {
      refused: true,
      note: "a model's refusal, which the plane denies: the deny is what it answers",
    },
  ),
};

/** What a prompt or a resource takes, for those that take something. */
export const RESOURCE_ARGS: Readonly<Record<string, Record<string, Json>>> = {
  "resource item": { uri: "engram://item/$item" },
  "resource skill-reference": { uri: "engram://skill/tools.md" },
  "prompt engram_recall_before_acting": { task: "plan the release" },
  "prompt engram_remember": { fact: "The build queue drains at noon." },
  "prompt engram_correct_fact": { fact: "The build queue drains at one." },
  "prompt engram_audit_item": { item_id: "$item" },
  "prompt engram_twin_answer": { read_id: "$askRead", question: ROTATES },
  "prompt engram_twin_draft": { intent: "say the numbers come on Thursday" },
};
