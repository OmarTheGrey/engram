// `engram hook claude-code` (ADR 0022; plan decision 6): a Claude Code
// PreToolUse hook. Claude Code runs it before each matching tool call with the
// call as JSON on stdin (`tool_name`, `tool_input`, `cwd`, ...). It blocks a
// shell command (Bash or PowerShell, in any case: review finding R3-1) that
// names a store's CLI, and a file tool (Read, Write, Edit, MultiEdit,
// NotebookEdit, Glob, Grep, LS, and any tool with a path argument) on a path
// inside a configured store root, with the checks the pi extension runs
// (core's no-bypass.ts), and records each block as one bypass_blocked event
// through the client. A block answers on stdout with
// `hookSpecificOutput.permissionDecision: "deny"` and the reason, which Claude
// Code shows the model; anything else answers nothing, and the call goes on.
// The Engram MCP server's own tools (`mcp__engram__*`) are the governed path
// and are never checked here.
//
// It also guards the files that govern the session (review finding R3-2):
// the event log, `.mcp.json` (the MCP server's launch identity) and
// `.claude/settings*.json` (this hook), reported as store `engram`, so the
// model cannot rewrite who it acts as, remove the hook or edit the log
// through Claude Code's own tools.
//
// `engram hook codex` (card E8.17, an amendment of ADR 0022) answers Codex's
// PreToolUse hook with the same checks and the same deny shape: Codex reads
// `hookSpecificOutput.permissionDecision: "deny"` with its reason on exit 0
// (`codex-rs/hooks/src/events/pre_tool_use.rs` at openai/codex ebd0765aafa2;
// the input and output schemas are copied under fixtures/harness/codex/schema).
// Codex names its shell tool `Bash` whatever shell runs it, so the command is
// checked as POSIX and, on Windows, where Codex's shell is PowerShell, as
// PowerShell too, a hit under either a block (card HOOK2: on Linux and macOS
// PowerShell's reading, whose `*` matches a leading dot, refused `ls *` in a
// project holding `.codex/`); `apply_patch`
// carries the patch text in `tool_input.command`, whose file headers are the
// paths checked; any other tool (an MCP tool's arguments) goes through the
// path check. Context injection is not offered (condition C7 is unchanged).
//
// It fails closed: a block whose event cannot be recorded is still a deny,
// and says the record failed; an input that is not a PreToolUse object is
// denied (R3-6). What a hook cannot do (ADR 0022): see a store reached
// through a path or name a command computes at run time, or govern what
// Claude Code already holds in its context.
import type { Actor, Bypass } from "@engram/core";
import type { EngramClient } from "@engram/sdk";
import {
  type HookDeny,
  type HookHarness,
  type HookScope,
  harnessBypass,
  hookDeny,
  isEngramToolCall,
  isHarnessInput,
  unrecorded,
} from "./hook-check.ts";

export * from "./hook-check.ts";

export interface HookOptions extends HookScope {
  client: EngramClient;
  /** Who block events are recorded as; its source is set to `model`. */
  actor: Actor;
}

/** Runs the hook on one input: a deny to print, or null to let the call go on. */
export async function claudeCodeHook(
  input: unknown,
  options: HookOptions,
): Promise<HookDeny | null> {
  return harnessHook("claude-code", input, options);
}

/** Runs Codex's hook on one input: the same deny shape, or null to let the call go on. */
export async function codexHook(input: unknown, options: HookOptions): Promise<HookDeny | null> {
  return harnessHook("codex", input, options);
}

/** The decider both hooks share: core's checks, a block recorded through the client. */
export async function harnessHook(
  harness: HookHarness,
  input: unknown,
  options: HookOptions,
): Promise<HookDeny | null> {
  if (isEngramToolCall(input)) return null;
  if (!isHarnessInput(harness, input))
    return hookDeny("engram: the hook input is not a PreToolUse object");
  const found = harnessBypass(harness, input, options);
  return found === undefined ? null : recordBlock(found, options);
}

/** Records a block through the client; the deny either way, with the event's reason when there is one. */
export async function recordBlock(
  found: Bypass,
  options: Pick<HookOptions, "client" | "actor"> & {
    /** Told why, when no event was made. */
    failed?: (why: string) => void;
  },
): Promise<HookDeny> {
  const not = (why: string) => {
    options.failed?.(why);
    return hookDeny(unrecorded(found, why));
  };
  const actor: Actor = { ...options.actor, source: "model" };
  try {
    const answer = await options.client.POST("/api/v1/bypass", {
      // No time: the server stamps the event from its own clock (card RV5).
      body: { actor, bypass: found },
    });
    const event = answer.data?.event;
    return event === undefined
      ? not(String(answer.response.status))
      : hookDeny(`engram: ${event.reason} (${event.policy_id})`);
  } catch (e) {
    return not(e instanceof Error ? e.message : String(e));
  }
}
