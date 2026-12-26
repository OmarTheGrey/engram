// Card GV31's second fix pass: every tool `engram mcp` can list, classed by
// what its answer is drawn from under --noninterference (ADR 0047's
// amendment). The agent profile's tools call routes alone, through the
// session's clients, so the option's transform shapes each answer; the CLI's
// tools carry their own class (CliTool.disclosure), and those that answer
// from the whole log are refused or stripped there (context.ts
// noninterferenceRefusal, and each stripped tool's run); condition C7's tools
// are never listed under the option, since `engram mcp --tools c7` refuses it.
// packages/cli/test/mcp-noninterference.test.ts walks the listing under the
// option and fails on a tool this file does not class.
import type { ToolDisclosure } from "./context.ts";
import { CLI_TOOLS } from "./index.ts";

/** The agent profile's tools (packages/mcp AGENT_TOOLS), by name: each answers from routes alone. */
export const AGENT_PROFILE_TOOLS = [
  "memory_context",
  "memory_read",
  "memory_get",
  "memory_check",
  "memory_write",
  "memory_explain",
  "memory_why_not",
  "memory_guard",
  // Card GV23: POST /guard/stats, which the option refuses (400) to every caller.
  "memory_guard_stats",
  // Card GV24: view as answers inside the viewer's own read; the withheld-recall
  // counts are POST /guard/withheld, which the option refuses (400) to every caller.
  "memory_view_as",
  "memory_withheld_counts",
  "memory_supersede",
  "memory_simulate",
  "memory_events",
  "memory_who_can_read",
  "memory_diff",
  // Card GV32b: POST /policy/history, whose seqs the option removes.
  "memory_policy_history",
  "memory_export",
  "memory_approvals",
  "memory_approve",
  "memory_approve_batch",
  "memory_reject",
  "memory_promote",
  "memory_grants",
  "memory_retain",
  "memory_lint",
  "memory_findings",
  "memory_resolve_finding",
  "memory_sources",
  "memory_lineage",
  "memory_conflicts",
  "memory_resolve_conflict",
  "memory_procedures",
  "memory_procedure_check",
  "memory_procedure_admit",
  "memory_distill",
  "memory_policy",
  "memory_policy_test",
  "memory_policy_diff",
  "twin_profile",
  "twin_ask",
  "twin_disclosures",
  "twin_answer_evidence",
  "twin_answer",
  "twin_hold",
  "twin_held",
  "twin_delivered",
  "twin_ask_person",
  "twin_interview",
  "twin_interview_answer",
  "twin_fact",
  "twin_grant_facet",
  "twin_confirm",
  "memory_consent",
  "memory_consent_declare",
  "memory_consent_withdraw",
  "twin_withholds",
  "twin_withhold",
  "twin_voice",
  "twin_voice_learn",
  "twin_voice_lock",
  "twin_voice_seen",
  "twin_voice_confirm",
  "twin_voice_draft",
  "twin_voice_label",
  "twin_voice_hide_label",
  "twin_notices",
] as const;

const AGENT_PROFILE: ToolDisclosure = {
  from: "route",
  reason:
    "an agent profile tool: it calls routes alone, through the session's content and authority clients, so the option's transform shapes every answer it draws on",
};

/** Condition C7's tools (packages/mcp toolList): refused with the option, at launch. */
export const C7_REFUSAL =
  "condition C7's tools are a registered condition whose memory tag writes the read's filtered count (packages/tag, pinned), so engram mcp --tools c7 refuses --noninterference and none of them is listed under it";

/** What a tool listed under the option answers from, by name; undefined for a tool no list classes. */
export function toolDisclosure(name: string): ToolDisclosure | undefined {
  const cli = CLI_TOOLS.find((t) => t.name === name);
  if (cli !== undefined) return cli.disclosure;
  return (AGENT_PROFILE_TOOLS as readonly string[]).includes(name) ? AGENT_PROFILE : undefined;
}

/** The CLI tools by what the option does with them: refused, stripped or kept as a listed limit. */
export function toolsUnder(under: NonNullable<ToolDisclosure["under"]>): string[] {
  return CLI_TOOLS.filter((t) => t.disclosure.under === under).map((t) => t.name);
}
