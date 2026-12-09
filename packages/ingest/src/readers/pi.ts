// pi session files (card TW21): a header `{"type": "session", "version": 3}`
// and a tree of entries with `id` and `parentId`, as pi
// (@earendil-works/pi-coding-agent, docs/session-format.md and
// docs/message-types.md) writes them and as Distill already reads them
// (packages/core/src/distill/episode.ts, card D1). This reader reads version
// 3 only and every entry on every branch: a prompt the person typed on an
// abandoned branch is still the person's. pi migrates versions 1 and 2 when
// it opens a file, so an older file is refused with that advice, and a newer
// one is refused as unknown.
//
// The person's typed prompt is a `message` entry whose message has role
// `user`. Not the person's typing: `assistant` (text, thinking, tool calls),
// `toolResult`, `bashExecution` (a shell command and its output), `custom`
// (an extension's context, sent as user text), `system`, the summaries, and
// the `custom_message`, `compaction` and `branch_summary` entries. pi
// expands a prompt template before the text enters the session
// (docs/prompt-templates.md), so a `user` message may hold a template's text
// the person did not type; the format does not mark it (logged as a finding).
//
// Fails closed: a header version other than 3, or an entry type outside
// ENTRY_TYPES, refuses the file. A message role outside the known ones is
// counted as other ("Consumers should tolerate unknown custom roles").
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

export const PI_SESSION_VERSION = 3;
const ENTRY_TYPES = new Set([
  "message",
  "model_change",
  "thinking_level_change",
  "usage",
  "compaction",
  "context_edit",
  "branch_summary",
  "custom",
  "custom_message",
  "label",
  "session_info",
]);

const blocksText = (content: unknown, type = "text"): string =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content
          .map((b) =>
            isObject(b) && b.type === type && typeof b[type] === "string"
              ? (b[type] as string)
              : "",
          )
          .filter((t) => t !== "")
          .join("\n")
      : "";

export const pi: SyncReader = {
  name: "pi",
  formats: "pi session files, version 3",
  recognises(input) {
    const [first] = firstValues(input, 1);
    return isObject(first) && first.type === "session" && typeof first.id === "string";
  },
  read(input: SourceInput): ReadResult {
    const { lines, stats } = jsonLinesOf(input);
    const [header] = firstValues(input, 1);
    // Every entry after the header, streamed.
    const rest: Iterable<JsonLine> = {
      *[Symbol.iterator]() {
        let first = true;
        for (const l of lines) {
          if (first) {
            first = false;
            continue;
          }
          yield l;
        }
      },
    };
    if (!isObject(header) || header.type !== "session")
      throw new UnknownFormatError(
        "pi session: the first line is not a session header; nothing read from it",
      );
    const version = header.version ?? 1;
    if (version !== PI_SESSION_VERSION)
      throw new UnknownFormatError(
        typeof version === "number" && version < PI_SESSION_VERSION
          ? `pi session version ${version}: this reader reads version ${PI_SESSION_VERSION}, which pi migrates a file to when it opens it; open the session in pi first; nothing read from it`
          : `pi session version ${String(version)}: this reader reads version ${PI_SESSION_VERSION} only; nothing read from it`,
      );
    for (const { line, value } of rest)
      if (!isObject(value) || typeof value.type !== "string" || !ENTRY_TYPES.has(value.type))
        throw new UnknownFormatError(
          `pi session version 3: unknown entry type "${isObject(value) ? String(value.type) : typeof value}" on line ${line}; nothing read from it`,
        );
    const records: IngestRecord[] = [];
    const add = (
      id: string,
      author: IngestRecord["author"],
      kind: RecordKind,
      ts: string | null,
      text: string,
      block?: number,
    ) =>
      records.push({
        source: "pi",
        record_id: block === undefined ? id : `${id}/${block}`,
        author,
        kind,
        ts,
        text: cleanText(text),
        sha256: input.sha256,
        locator: block === undefined ? `entry:${id}` : `entry:${id}/block:${block}`,
      });
    for (const { line, value } of rest) {
      const e = value as Record<string, unknown>;
      const id = typeof e.id === "string" && e.id !== "" ? e.id : `line-${line}`;
      const ts = isoTime(e.timestamp);
      if (e.type === "message" && isObject(e.message)) {
        const m = e.message;
        switch (m.role) {
          case "user":
            add(id, PERSON(true), "prompt", ts, blocksText(m.content));
            break;
          case "assistant":
            (Array.isArray(m.content) ? m.content : []).forEach((b, i) => {
              if (!isObject(b)) return;
              if (b.type === "text") add(id, AGENT, "reply", ts, String(b.text ?? ""), i);
              else if (b.type === "thinking")
                add(id, AGENT, "reasoning", ts, String(b.thinking ?? ""), i);
              else if (b.type === "toolCall")
                add(id, AGENT, "tool_call", ts, JSON.stringify(b.arguments ?? null), i);
              else add(id, AGENT, "other", ts, "", i);
            });
            break;
          case "toolResult":
            add(id, TOOL, "tool_result", ts, blocksText(m.content));
            break;
          case "bashExecution":
            add(id, PERSON(false), "injected", ts, typeof m.command === "string" ? m.command : "");
            break;
          case "custom":
            add(id, PERSON(false), "injected", ts, blocksText(m.content));
            break;
          case "system":
            add(id, SYSTEM, "system", ts, "");
            break;
          case "branchSummary":
          case "compactionSummary":
            add(id, SYSTEM, "summary", ts, "");
            break;
          default:
            add(id, SYSTEM, "other", ts, "");
        }
        continue;
      }
      const kind: RecordKind =
        e.type === "compaction" || e.type === "branch_summary"
          ? "summary"
          : e.type === "custom_message"
            ? "injected"
            : "other";
      add(
        id,
        kind === "injected" ? PERSON(false) : SYSTEM,
        kind,
        ts,
        kind === "injected" ? blocksText(e.content) : "",
      );
    }
    return {
      reader: "pi",
      version: String(PI_SESSION_VERSION),
      records,
      skipped: stats.skipped,
    };
  },
};
