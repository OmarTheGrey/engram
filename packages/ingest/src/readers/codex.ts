// Codex rollouts (card TW21): "Threads are persisted in `~/.codex/sessions`"
// (openai/codex, sdk/typescript/README.md), one JSON line per event in
// `sessions/YYYY/MM/DD/rollout-<time>-<thread>.jsonl`. OpenAI documents no
// more than that; this reader follows the format's definition in Codex's own
// source, read at 3ce8141ab3590a1afb0e5845e2e1e90647f36910 (Apache-2.0;
// docs/absorbed.md, card TW21): the line
// `{timestamp, type, payload}` (`RolloutLine`, since rust-v0.32.0) and the
// older form before it (a bare session meta first, then bare response items
// and `record_type: "state"` lines).
//
// The person's typed prompt is the `user_message` event (`event_msg`), or,
// where a thread keeps history in pages and writes no such event, the
// `UserMessage` item of an `item_completed` event. A `response_item` message
// with role `user` repeats the prompt for the model and also carries what
// Codex injects: AGENTS.md, the environment, a shell command, an aborted
// turn, a subagent's notification, a skill. Those are told apart as Codex
// tells them (`context-fragments/src/fragment.rs`, `matches_marked_text`,
// ported from Apache-2.0 code): the trimmed text starts with an opening
// marker and ends with its closing marker, case ignored. Only the older form
// takes its prompts from response items, having no events.
//
// Fails closed: a line type outside LINE_TYPES, a `history_mode` other than
// legacy or paginated, or a first line that is neither form refuses the file.
import { firstValues, type JsonLine, jsonLinesOf } from "../jsonl.ts";
import {
  AGENT,
  cleanText,
  type IngestRecord,
  isObject,
  isoTime,
  PERSON,
  type ReadResult,
  type RecordKind,
  type SourceInput,
  SYSTEM,
  type SyncReader,
  TOOL,
  UnknownFormatError,
} from "../reader.ts";

/** The rollout line types of `RolloutItem` at the pinned commit. */
const LINE_TYPES = new Set([
  "session_meta",
  "response_item",
  "event_msg",
  "turn_context",
  "compacted",
  "dynamic_tools_updated",
  "inter_agent_communication",
  "inter_agent_communication_metadata",
  "token_usage_record",
  "world_state",
  "retained_context",
  "security_risk_score",
  "realtime_item",
]);
const HISTORY_MODES = new Set(["legacy", "paginated"]);

/** Codex's injected fragments: an opening and a closing marker, matched ignoring case. */
const FRAGMENTS: readonly { open: string; close: string; kind: RecordKind }[] = [
  { open: "<user_instructions>", close: "</user_instructions>", kind: "instructions" },
  { open: "# AGENTS.md instructions", close: "</INSTRUCTIONS>", kind: "instructions" },
  { open: "<environment_context>", close: "</environment_context>", kind: "injected" },
  { open: "<user_shell_command>", close: "</user_shell_command>", kind: "injected" },
  { open: "<turn_aborted>", close: "</turn_aborted>", kind: "injected" },
  { open: "<subagent_notification>", close: "</subagent_notification>", kind: "injected" },
  { open: "<skill>", close: "</skill>", kind: "injected" },
  { open: "<codex_internal_context", close: "</codex_internal_context>", kind: "injected" },
  { open: "<goal_context>", close: "</goal_context>", kind: "injected" },
];

/** The fragment `text` wholly is, if any (Codex's `matches_marked_text`). */
export function codexFragment(text: string): RecordKind | undefined {
  const t = text.trim().toLowerCase();
  return FRAGMENTS.find(
    (f) => t.startsWith(f.open.toLowerCase()) && t.endsWith(f.close.toLowerCase()),
  )?.kind;
}

const inputText = (content: unknown): string =>
  Array.isArray(content)
    ? content
        .map((p) =>
          isObject(p) &&
          (p.type === "input_text" || p.type === "output_text" || p.type === "text") &&
          typeof p.text === "string"
            ? p.text
            : "",
        )
        .filter((t) => t !== "")
        .join("\n")
    : "";

/**
 * Whether a person drove the thread (card TW21's review, finding 3), from its
 * session meta as Codex's protocol defines it (`SessionMeta` in
 * codex-rs/protocol/src/protocol.rs at the pinned commit): `source` is `cli`
 * or `vscode` (or absent, Codex's default being `vscode`), never `exec` (a
 * prompt given on a command line, often by a script), `mcp` (another agent
 * drives Codex as a tool), a subagent, an internal or a custom source;
 * `thread_source`, when present, is `user`; and the thread has no parent
 * thread, agent role or agent nickname (a subagent's thread).
 */
export function drivenByPerson(meta: Record<string, unknown>): boolean {
  const source = meta.source;
  if (source !== undefined && source !== "cli" && source !== "vscode") return false;
  if (meta.thread_source !== undefined && meta.thread_source !== "user") return false;
  return (
    meta.parent_thread_id === undefined &&
    meta.agent_role === undefined &&
    meta.agent_nickname === undefined
  );
}

const isLegacyMeta = (v: unknown) =>
  isObject(v) &&
  v.type === undefined &&
  typeof v.id === "string" &&
  typeof v.timestamp === "string" &&
  ("instructions" in v || "git" in v);

export const codex: SyncReader = {
  name: "codex",
  formats:
    "Codex rollout files: the {timestamp, type, payload} lines of rust-v0.32.0 and later, and the older bare form",
  recognises(input) {
    const [first] = firstValues(input, 1);
    return (
      (isObject(first) && first.type === "session_meta" && isObject(first.payload)) ||
      isLegacyMeta(first)
    );
  },
  read(input: SourceInput): ReadResult {
    const { lines, stats } = jsonLinesOf(input);
    const records: IngestRecord[] = [];
    const add = (
      line: number,
      author: IngestRecord["author"],
      kind: RecordKind,
      ts: string | null,
      text: string,
      id?: string,
    ) =>
      records.push({
        source: "codex",
        record_id: id ?? `line:${line}`,
        author,
        kind,
        ts,
        text: cleanText(text),
        sha256: input.sha256,
        locator: `line:${line}`,
      });
    const [first] = firstValues(input, 1);
    if (isLegacyMeta(first)) {
      readLegacy(lines, add);
      return { reader: "codex", version: "before rust-v0.32.0", records, skipped: stats.skipped };
    }
    if (!isObject(first) || first.type !== "session_meta" || !isObject(first.payload))
      throw new UnknownFormatError(
        "codex rollout: the first line is not a session_meta line; nothing read from it",
      );
    const meta = first.payload;
    const version = typeof meta.cli_version === "string" ? meta.cli_version : "not stated";
    if (meta.history_mode !== undefined && !HISTORY_MODES.has(String(meta.history_mode)))
      throw new UnknownFormatError(
        `codex rollout: history_mode "${String(meta.history_mode)}" (Codex ${version}) is not legacy or paginated; nothing read from it`,
      );
    for (const { line, value } of lines)
      if (!isObject(value) || typeof value.type !== "string" || !LINE_TYPES.has(value.type))
        throw new UnknownFormatError(
          `codex rollout: unknown line type "${isObject(value) ? String(value.type) : typeof value}" on line ${line} (Codex ${version}); nothing read from it`,
        );
    // A thread writes its prompts as user_message events, or in pages as items; never both kinds read.
    let hasUserMessages = false;
    for (const { value } of lines)
      if (
        (value as { type: string }).type === "event_msg" &&
        (value as { payload?: { type?: unknown } }).payload?.type === "user_message"
      )
        hasUserMessages = true;
    // Card TW21's review, finding 3: a thread no person drove is not the person's typing.
    const driven = drivenByPerson(meta);
    for (const { line, value } of lines) {
      const v = value as { type: string; timestamp?: unknown; payload?: unknown };
      const ts = isoTime(v.timestamp);
      const p = isObject(v.payload) ? v.payload : {};
      switch (v.type) {
        case "session_meta":
          add(line, SYSTEM, "system", ts, "");
          break;
        case "event_msg": {
          if (p.type === "user_message" && typeof p.message === "string") {
            // `kind` (to rust-v0.47.0) marks injected text that was not typed.
            const injected = p.kind !== undefined && p.kind !== "plain";
            const fragment = codexFragment(p.message);
            add(
              line,
              PERSON(!injected && fragment === undefined && driven),
              injected ? "injected" : (fragment ?? (driven ? "prompt" : "automated")),
              ts,
              p.message,
            );
          } else if (
            !hasUserMessages &&
            p.type === "item_completed" &&
            isObject(p.item) &&
            p.item.type === "UserMessage"
          ) {
            const text = inputText(p.item.content);
            const fragment = codexFragment(text);
            add(
              line,
              PERSON(fragment === undefined && driven),
              fragment ?? (driven ? "prompt" : "automated"),
              ts,
              text,
              typeof p.item.id === "string" ? p.item.id : undefined,
            );
          } else add(line, SYSTEM, "other", ts, "");
          break;
        }
        case "response_item":
          responseItem(line, p, ts, add, false);
          break;
        case "compacted":
          add(line, SYSTEM, "summary", ts, typeof p.message === "string" ? p.message : "");
          break;
        default:
          add(line, SYSTEM, "other", ts, "");
      }
    }
    return { reader: "codex", version, records, skipped: stats.skipped };
  },
};

type Add = (
  line: number,
  author: IngestRecord["author"],
  kind: RecordKind,
  ts: string | null,
  text: string,
  id?: string,
) => void;

/** A response item: a model's message, reasoning or tool call, a tool's output, or a user message. */
function responseItem(
  line: number,
  p: Record<string, unknown>,
  ts: string | null,
  add: Add,
  promptsHere: boolean,
) {
  const id = typeof p.id === "string" ? p.id : undefined;
  if (p.type === "message") {
    const text = inputText(p.content);
    if (p.role === "user") {
      const fragment = codexFragment(text);
      if (fragment !== undefined) add(line, PERSON(false), fragment, ts, text, id);
      else if (promptsHere) add(line, PERSON(true), "prompt", ts, text, id);
      else add(line, PERSON(false), "copy", ts, text, id);
    } else if (p.role === "assistant") add(line, AGENT, "reply", ts, text, id);
    else add(line, SYSTEM, "system", ts, text, id);
    return;
  }
  if (p.type === "reasoning") return add(line, AGENT, "reasoning", ts, "", id);
  if (typeof p.type === "string" && /_call$/.test(p.type))
    return add(line, AGENT, "tool_call", ts, "", id);
  if (typeof p.type === "string" && /_call_output$/.test(p.type))
    return add(line, TOOL, "tool_result", ts, "", id);
  add(line, SYSTEM, "other", ts, "", id);
}

/** The form before rust-v0.32.0: a bare session meta, then bare response items. */
function readLegacy(lines: Iterable<JsonLine>, add: Add): void {
  let i = -1;
  for (const { line, value } of lines) {
    i++;
    if (i === 0) {
      add(line, SYSTEM, "system", null, "");
      continue;
    }
    if (!isObject(value))
      throw new UnknownFormatError(
        `codex rollout (before rust-v0.32.0): line ${line} is not an object; nothing read from it`,
      );
    if (value.record_type === "state") {
      add(line, SYSTEM, "other", null, "");
      continue;
    }
    if (typeof value.type !== "string")
      throw new UnknownFormatError(
        `codex rollout (before rust-v0.32.0): line ${line} has no type; nothing read from it`,
      );
    responseItem(line, value, null, add, true);
  }
}
