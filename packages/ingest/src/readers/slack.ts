// A Slack workspace export (card TW22; docs/research/twin/06-ingestion-and-
// interop.md, F3): plain JSON, one file per conversation per day
// (`<channel>/<YYYY-MM-DD>.json`, an array of messages) beside lists of the
// workspace's users and conversations (`users.json`, `channels.json`,
// `groups.json`, `mpims.json`, `dms.json`). A message's author is its `user`,
// a member id; core's authorship finds it the person's only when that id is
// one of the person's (`--me`). A list file is recognised and read as no
// records, so a walk of an export refuses nothing in it. The person may run a
// tool of their own to produce their export (slackdump, AGPL-3.0, is named in
// the run book; Engram never vendors or calls it).
//
// A message's text: lines that quote (Slack writes `>` as `&gt;`) are
// dropped, then `&lt;`, `&gt;` and `&amp;` are unescaped; member mentions
// (`<@U...>`) are left for the redactor, which makes each a pseudonym.
// Typed: a plain message and the subtypes a person types (`thread_broadcast`,
// `me_message`, `file_share`). A join, a topic change, a bot's message and
// the other known subtypes are not. A subtype this reader does not know
// refuses the file: Slack's format can change without notice.
import {
  AGENT,
  cleanText,
  type IngestRecord,
  isObject,
  isoTime,
  type ReadResult,
  type SourceInput,
  SYSTEM,
  type SyncReader,
  UnknownFormatError,
} from "../reader.ts";
import { looksLikeJson, parseJson } from "./chatgpt-export.ts";

const TYPED = new Set(["thread_broadcast", "me_message", "file_share"]);
const NOT_TYPED = new Set([
  "channel_join",
  "channel_leave",
  "channel_topic",
  "channel_purpose",
  "channel_name",
  "channel_archive",
  "channel_unarchive",
  "channel_convert_to_private",
  "channel_convert_to_public",
  "group_join",
  "group_leave",
  "group_topic",
  "group_purpose",
  "group_name",
  "group_archive",
  "group_unarchive",
  "pinned_item",
  "unpinned_item",
  "reminder_add",
  "joiner_notification_for_inviter",
  "huddle_thread",
  "sh_room_created",
  "tombstone",
  "bot_add",
  "bot_remove",
  "app_conversation_join",
]);

const isMessage = (v: unknown) => isObject(v) && v.type === "message" && typeof v.ts === "string";
/** An entry of a list file: a user, a conversation. */
const isListEntry = (v: unknown) =>
  isObject(v) &&
  typeof v.id === "string" &&
  ("profile" in v || "members" in v || "created" in v) &&
  !("mapping" in v || "chat_messages" in v || "messages" in v);

/** A message's own text: quote lines dropped, Slack's three escapes undone. */
export function slackText(text: string): string {
  return text
    .split("\n")
    .filter((l) => !/^\s*(&gt;|>)/.test(l))
    .join("\n")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .trim();
}

export const slack: SyncReader = {
  name: "slack",
  formats: "a Slack workspace export: day files of messages and the users and conversations lists",
  recognises(input) {
    if (!looksLikeJson(input)) return false;
    const v = parseJson(input);
    if (!Array.isArray(v) || v.length === 0) return false;
    return isMessage(v[0]) || v.every(isListEntry);
  },
  read(input: SourceInput): ReadResult {
    const v = parseJson(input);
    if (!Array.isArray(v))
      throw new UnknownFormatError("slack: the file is not an array; nothing read from it");
    if (v.length > 0 && v.every(isListEntry))
      return { reader: "slack", version: "export list", records: [], skipped: 0 };
    const records: IngestRecord[] = v.map((m, i) => {
      if (!isMessage(m))
        throw new UnknownFormatError(
          `slack: entry ${i} of a day file is not a message; nothing read from it`,
        );
      const msg = m as Record<string, unknown>;
      const ts = msg.ts as string;
      const subtype = typeof msg.subtype === "string" ? msg.subtype : undefined;
      if (
        subtype !== undefined &&
        !TYPED.has(subtype) &&
        !NOT_TYPED.has(subtype) &&
        subtype !== "bot_message"
      )
        throw new UnknownFormatError(
          `slack: message ${ts} has subtype "${subtype}", which this reader does not know; nothing read from it`,
        );
      const record = (
        author: IngestRecord["author"],
        kind: IngestRecord["kind"],
        text: string,
      ) => ({
        source: "slack" as const,
        record_id: typeof msg.client_msg_id === "string" ? msg.client_msg_id : ts,
        author,
        kind,
        ts: isoTime(Number(ts)),
        text: cleanText(text),
        sha256: input.sha256,
        locator: `message:${ts}`,
      });
      if (subtype === "bot_message" || typeof msg.bot_id === "string")
        return record(AGENT, "other", "");
      const user = typeof msg.user === "string" && msg.user !== "" ? msg.user : undefined;
      if (user === undefined || (subtype !== undefined && NOT_TYPED.has(subtype)))
        return record(
          user === undefined ? SYSTEM : { role: "person", id: user, typed: false },
          "other",
          "",
        );
      return record(
        { role: "person", id: user, typed: true },
        "message",
        slackText(typeof msg.text === "string" ? msg.text : ""),
      );
    });
    return { reader: "slack", version: "export day file", records, skipped: 0 };
  },
};
