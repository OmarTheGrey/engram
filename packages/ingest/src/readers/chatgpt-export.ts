// The ChatGPT data export (card TW21): `conversations.json`, or since about
// February 2026 numbered shards `conversations-000.json` and on, each an
// array of conversations whose messages lie in a `mapping` of nodes (note
// docs/readings/litreview/repo-chatgpt-claude-memory-formats.md; OpenAI's
// help article 7260999 names the files and states no format). The shapes
// here follow two open-source readers of the export (docs/absorbed.md, card
// TW21): mohamed-chs/convoviz at a3eb44d97606ddbdac3feb14124d77ac8295eed7
// (MIT, its docs/dev/export-format.md and parser) and
// pionxzh/chatgpt-exporter at 0e3768c32e82cbbede09b4f56ef59e5c0ed98d45 (MIT).
// Rules ported from them, no code copied: the provider is told by shape (a
// `mapping` object), never by the file's name; a node may have no message,
// and since 2026 nodes list no children, so every node of the mapping is
// read, on every branch (an edited prompt is still the person's); every field
// may be missing.
//
// The person's typed prompt: author role `user`, content type `text` or
// `multimodal_text`, not marked `is_visually_hidden_from_conversation` or
// `is_user_system_message`; its text is the string parts and the parts of
// content type `text`. Not typed: `user_editable_context` (custom
// instructions), a hidden message, a transcribed voice part
// (`audio_transcription`: spoken, then transcribed by a model). A user
// message with `author.name` set is not known to be the account holder's:
// chatgpt-exporter's types document `name` only for tools (browser, python,
// file_search), so a named user message is read as that name's and core's
// authorship rule refuses it unless the name is one of the owner's ids.
//
// Fails closed: a conversation with no `mapping`, an author role outside
// ROLES, or a user message whose content type is outside CONTENT_TYPES
// refuses the file. The export carries no format version; an
// `export_manifest.json` beside it, when read from a ZIP, names one.
import { headOf, wholeText } from "../jsonl.ts";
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

const ROLES = new Set(["user", "assistant", "system", "tool"]);
/** The content types the two readers above know. */
const CONTENT_TYPES = new Set([
  "text",
  "multimodal_text",
  "code",
  "execution_output",
  "user_editable_context",
  "model_editable_context",
  "tether_quote",
  "tether_browsing_display",
  "tether_browsing_code",
  "thoughts",
  "reasoning_recap",
  "sonic_webpage",
  "system_error",
  "about_user_message",
  "about_model_message",
]);

/** The conversations of an export file: an array, or the older `{conversations: [...]}`. */
export function conversationsOf(value: unknown): unknown[] | undefined {
  if (Array.isArray(value)) return value;
  if (isObject(value) && Array.isArray(value.conversations)) return value.conversations;
  return undefined;
}

/** Parses a JSON source, or undefined when it is not JSON. */
export function parseJson(input: SourceInput): unknown {
  // Recognition and reading parse the same source: once.
  if (parsed.has(input)) return parsed.get(input);
  let value: unknown;
  try {
    value = JSON.parse(wholeText(input));
  } catch {
    value = undefined;
  }
  parsed.set(input, value);
  return value;
}
const parsed = new WeakMap<SourceInput, unknown>();

/** Whether a source opens as a JSON document does (an array or an object, a byte order mark first allowed). */
export const looksLikeJson = (input: SourceInput): boolean => {
  const b = headOf(input, 1)[0];
  return b === 0x5b || b === 0x7b || b === 0xef;
};

const firstReal = (list: unknown[]) => list.find((c) => isObject(c) && Object.keys(c).length > 0);

export const chatgptExport: SyncReader = {
  name: "chatgpt-export",
  formats: "ChatGPT data export conversations, the mapping form of 2023 to 2026",
  recognises(input) {
    if (!looksLikeJson(input)) return false;
    const list = conversationsOf(parseJson(input));
    const first = list === undefined ? undefined : firstReal(list);
    return isObject(first) && isObject(first.mapping);
  },
  read(input: SourceInput): ReadResult {
    const list = conversationsOf(parseJson(input));
    if (list === undefined)
      throw new UnknownFormatError(
        "chatgpt export: the file is not an array of conversations; nothing read from it",
      );
    const records: IngestRecord[] = [];
    list.forEach((c, ci) => {
      if (!isObject(c) || Object.keys(c).length === 0) return;
      const cid =
        typeof c.id === "string"
          ? c.id
          : typeof c.conversation_id === "string"
            ? c.conversation_id
            : `index-${ci}`;
      if (!isObject(c.mapping))
        throw new UnknownFormatError(
          `chatgpt export: conversation ${cid} has no mapping; this reader knows the mapping form only; nothing read from it`,
        );
      for (const [nodeId, node] of Object.entries(c.mapping)) {
        if (!isObject(node) || !isObject(node.message)) continue;
        const m = node.message;
        const mid = typeof m.id === "string" ? m.id : nodeId;
        const role = isObject(m.author) ? m.author.role : undefined;
        const named =
          isObject(m.author) && typeof m.author.name === "string" && m.author.name !== ""
            ? m.author.name
            : undefined;
        if (typeof role !== "string" || !ROLES.has(role))
          throw new UnknownFormatError(
            `chatgpt export: message ${mid} has author role "${String(role)}", which this reader does not know; nothing read from it`,
          );
        const content = isObject(m.content) ? m.content : {};
        const type = typeof content.content_type === "string" ? content.content_type : "text";
        if (role === "user" && !CONTENT_TYPES.has(type))
          throw new UnknownFormatError(
            `chatgpt export: a user message ${mid} has content type "${type}", which this reader does not know; nothing read from it`,
          );
        const meta = isObject(m.metadata) ? m.metadata : {};
        const hidden =
          meta.is_visually_hidden_from_conversation === true ||
          meta.is_user_system_message === true;
        const ts = isoTime(m.create_time);
        const add = (author: IngestRecord["author"], kind: RecordKind, text: string) =>
          records.push({
            source: "chatgpt-export",
            record_id: mid,
            author,
            kind,
            ts,
            text: cleanText(text),
            sha256: input.sha256,
            locator: `conversation:${cid}/message:${mid}`,
          });
        const parts = Array.isArray(content.parts) ? content.parts : [];
        const typed = parts
          .map((p) =>
            typeof p === "string"
              ? p
              : isObject(p) && p.content_type === "text" && typeof p.text === "string"
                ? p.text
                : "",
          )
          .filter((t) => t !== "")
          .join("\n");
        if (role === "user") {
          if (type === "user_editable_context") add(PERSON(false), "instructions", "");
          else if (hidden) add(PERSON(false), "injected", typed);
          else if (type !== "text" && type !== "multimodal_text") add(PERSON(false), "other", "");
          else if (parts.some((p) => isObject(p) && p.content_type === "audio_transcription"))
            add(
              PERSON(false),
              "voice",
              parts
                .map((p) =>
                  isObject(p) &&
                  p.content_type === "audio_transcription" &&
                  typeof p.text === "string"
                    ? p.text
                    : "",
                )
                .filter((t) => t !== "")
                .join("\n"),
            );
          else if (typed.trim() !== "" && named !== undefined)
            // A user message the export names an author for (card TW21's review,
            // finding 3): not known to be the account holder's, so core finds it
            // another person's unless the name is one of the owner's ids.
            add({ role: "person", id: named, typed: true }, "named", typed);
          else if (typed.trim() !== "") add(PERSON(true), "prompt", typed);
          continue;
        }
        if (role === "assistant") {
          const kind: RecordKind =
            type === "thoughts" || type === "reasoning_recap"
              ? "reasoning"
              : m.recipient !== undefined && m.recipient !== "all"
                ? "tool_call"
                : "reply";
          add(AGENT, kind, kind === "reply" ? typed : "");
        } else if (role === "tool") add(TOOL, "tool_result", "");
        else add(SYSTEM, "system", "");
      }
    });
    return { reader: "chatgpt-export", version: "mapping form", records, skipped: 0 };
  },
};
