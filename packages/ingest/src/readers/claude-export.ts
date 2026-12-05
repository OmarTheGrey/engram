// The Claude data export (card TW21): `conversations.json`, an array of
// conversations each holding `chat_messages`; since about August 2026 packed
// as `conversations-000.zip` beside a `manifest-*.json`. Anthropic's support
// article 9450526 says the export holds conversations and user data and no
// uploaded files, and names no format; the shapes here follow
// mohamed-chs/convoviz's docs/dev/claude-export-format.md and parser (MIT),
// read at a pinned commit (docs/absorbed.md, card TW21). Rules ported, no
// code copied: the provider is told by shape (`chat_messages` and `uuid`);
// `content` holds the blocks and `text` repeats their text, so `text` is
// read only when there is no `content`.
//
// The person's typed prompt: sender `human`, its `text` blocks. Not typed:
// an `injected_prompt_block` (claude.ai's own context: the date, memory, an
// agent listing), a `voice_note` (spoken), an attachment's
// `extracted_content` (a pasted or uploaded file, often someone else's).
//
// Fails closed: a sender other than human or assistant, or a human block of
// a type outside HUMAN_BLOCKS, refuses the file.
import {
  AGENT,
  cleanText,
  type IngestRecord,
  isObject,
  isoTime,
  PERSON,
  type Reader,
  type ReadResult,
  type RecordKind,
  type SourceInput,
  TOOL,
  UnknownFormatError,
} from "../reader.ts";
import { conversationsOf, parseJson } from "./chatgpt-export.ts";

const HUMAN_BLOCKS = new Set([
  "text",
  "injected_prompt_block",
  "voice_note",
  "image",
  "document",
  "tool_result",
  "token_budget",
]);

const messagesOf = (c: Record<string, unknown>): unknown[] | undefined =>
  Array.isArray(c.chat_messages)
    ? c.chat_messages
    : Array.isArray(c.messages)
      ? c.messages
      : undefined;

export const claudeExport: Reader = {
  name: "claude-export",
  formats: "Claude data export conversations, chat_messages with content blocks, 2024 to 2026",
  recognises(input) {
    if (input.bytes[0] !== 0x5b && input.bytes[0] !== 0x7b && input.bytes[0] !== 0xef) return false;
    const list = conversationsOf(parseJson(input));
    const first = list?.find((c) => isObject(c) && Object.keys(c).length > 0);
    return isObject(first) && typeof first.uuid === "string" && Array.isArray(first.chat_messages);
  },
  read(input: SourceInput): ReadResult {
    const list = conversationsOf(parseJson(input));
    if (list === undefined)
      throw new UnknownFormatError(
        "claude export: the file is not an array of conversations; nothing read from it",
      );
    const records: IngestRecord[] = [];
    list.forEach((c, ci) => {
      if (!isObject(c) || Object.keys(c).length === 0) return;
      const cid = typeof c.uuid === "string" ? c.uuid : `index-${ci}`;
      const messages = messagesOf(c);
      if (messages === undefined)
        throw new UnknownFormatError(
          `claude export: conversation ${cid} has no chat_messages; nothing read from it`,
        );
      messages.forEach((m, mi) => {
        if (!isObject(m)) return;
        const mid = typeof m.uuid === "string" ? m.uuid : `index-${mi}`;
        const ts = isoTime(m.created_at);
        const add = (
          author: IngestRecord["author"],
          kind: RecordKind,
          text: string,
          part?: string,
        ) =>
          records.push({
            source: "claude-export",
            record_id: part === undefined ? mid : `${mid}/${part}`,
            author,
            kind,
            ts,
            text: cleanText(text),
            sha256: input.sha256,
            locator: `conversation:${cid}/message:${mid}${part === undefined ? "" : `/${part}`}`,
          });
        const blocks = Array.isArray(m.content) ? m.content.filter(isObject) : undefined;
        if (m.sender === "human") {
          for (const b of blocks ?? [])
            if (typeof b.type !== "string" || !HUMAN_BLOCKS.has(b.type))
              throw new UnknownFormatError(
                `claude export: a human message ${mid} holds a block of unknown type "${String(b.type)}"; nothing read from it`,
              );
          const text =
            blocks === undefined
              ? typeof m.text === "string"
                ? m.text
                : ""
              : blocks
                  .filter((b) => b.type === "text" && typeof b.text === "string")
                  .map((b) => b.text as string)
                  .join("\n");
          if (text.trim() !== "") add(PERSON(true), "prompt", text);
          (blocks ?? []).forEach((b, i) => {
            if (b.type === "injected_prompt_block")
              add(
                PERSON(false),
                "injected",
                typeof b.prompt === "string" ? b.prompt : "",
                `block:${i}`,
              );
            else if (b.type === "voice_note")
              add(PERSON(false), "voice", typeof b.text === "string" ? b.text : "", `block:${i}`);
            else if (b.type === "tool_result") add(TOOL, "tool_result", "", `block:${i}`);
          });
          (Array.isArray(m.attachments) ? m.attachments : []).forEach((a, i) => {
            if (isObject(a))
              add(
                PERSON(false),
                "attachment",
                typeof a.extracted_content === "string" ? a.extracted_content : "",
                `attachment:${i}`,
              );
          });
          return;
        }
        if (m.sender === "assistant") {
          if (blocks === undefined) {
            add(AGENT, "reply", typeof m.text === "string" ? m.text : "");
            return;
          }
          blocks.forEach((b, i) => {
            const kind: RecordKind =
              b.type === "text"
                ? "reply"
                : b.type === "thinking" || b.type === "redacted_thinking"
                  ? "reasoning"
                  : b.type === "tool_use"
                    ? "tool_call"
                    : b.type === "tool_result"
                      ? "tool_result"
                      : "other";
            add(
              kind === "tool_result" ? TOOL : AGENT,
              kind,
              kind === "reply" && typeof b.text === "string" ? b.text : "",
              `block:${i}`,
            );
          });
          return;
        }
        throw new UnknownFormatError(
          `claude export: message ${mid} has sender "${String(m.sender)}", which this reader does not know; nothing read from it`,
        );
      });
    });
    return { reader: "claude-export", version: "chat_messages form", records, skipped: 0 };
  },
};
