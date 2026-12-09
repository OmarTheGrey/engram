// A Telegram Desktop export in JSON (card TW22, step 5): `result.json` of
// Settings > Advanced > Export Telegram Data, or one chat's own export.
// Ported from NotYuSheng/Doppelganger at
// 681ab52c4338216b3c943ea8eeb857772411c2ad (MIT, "Copyright (c) 2025 Ong Yu
// Sheng"; docs/absorbed.md, NOTICE), its ingest/adapters/telegram.py: a
// message's text is a string or a list of entities (plain strings and
// objects with `text`), joined; only entries of type `message` with text are
// messages; a service entry is not. Rewritten to this package's reader
// contract, with these changes: the account holder is told by id, not by
// display name (a message whose `from_id` is `user<personal_information.
// user_id>` is the person's own, with no id, as in a single-user export; in
// a one-chat export with no personal_information every message names its
// `from_id`, and core finds it the person's only when that id is one of
// hers); a forwarded message is the words of the one it was forwarded from;
// and the file is refused, not guessed at, when it has neither shape.
import {
  cleanText,
  type IngestRecord,
  isObject,
  isoTime,
  PERSON,
  type ReadResult,
  type SourceInput,
  SYSTEM,
  type SyncReader,
  shortHash,
  UnknownFormatError,
} from "../reader.ts";
import { looksLikeJson, parseJson } from "./chatgpt-export.ts";

/** A whole export: personal information and a list of chats. */
const isWhole = (v: unknown): v is Record<string, unknown> =>
  isObject(v) &&
  isObject(v.personal_information) &&
  isObject(v.chats) &&
  Array.isArray(v.chats.list);
/** One chat's own export: a name, a type and its messages. */
const isChat = (v: unknown): v is Record<string, unknown> =>
  isObject(v) && typeof v.type === "string" && "id" in v && Array.isArray(v.messages);

/** A message's text: a string, or its entities' texts joined (Doppelganger's _get_text). */
function textOf(m: Record<string, unknown>): string {
  const t = m.text;
  if (typeof t === "string") return t.trim();
  if (Array.isArray(t)) {
    const parts = Array.isArray(m.text_entities) ? m.text_entities : t;
    return parts
      .map((p) =>
        typeof p === "string" ? p : isObject(p) && typeof p.text === "string" ? p.text : "",
      )
      .join("")
      .trim();
  }
  return "";
}

export const telegram: SyncReader = {
  name: "telegram",
  formats: "a Telegram Desktop JSON export (result.json, or one chat's export)",
  recognises(input) {
    if (!looksLikeJson(input)) return false;
    const v = parseJson(input);
    return isWhole(v) || isChat(v);
  },
  read(input: SourceInput): ReadResult {
    const v = parseJson(input);
    let chats: unknown[];
    let self: string | undefined;
    if (isWhole(v)) {
      chats = (v.chats as { list: unknown[] }).list;
      const id = (v.personal_information as Record<string, unknown>).user_id;
      self = typeof id === "number" || typeof id === "string" ? `user${id}` : undefined;
    } else if (isChat(v)) chats = [v];
    else
      throw new UnknownFormatError(
        "telegram: the file is neither a whole export nor one chat's; nothing read from it",
      );
    const records: IngestRecord[] = [];
    for (const [ci, chat] of chats.entries()) {
      if (!isChat(chat))
        throw new UnknownFormatError(
          `telegram: chat ${ci} has no messages list; nothing read from it`,
        );
      const cid = String(chat.id);
      for (const [mi, m] of (chat.messages as unknown[]).entries()) {
        if (!isObject(m)) continue;
        const mid = m.id === undefined ? `index-${mi}` : String(m.id);
        const record = (author: IngestRecord["author"], kind: IngestRecord["kind"], text: string) =>
          records.push({
            source: "telegram",
            record_id: mid,
            author,
            kind,
            ts: isoTime(Number(m.date_unixtime)),
            text: cleanText(text),
            sha256: input.sha256,
            // A chat's id may be a person's account id (card TW22's review
            // fix pass): the reference carries its short hash.
            locator: `chat:${shortHash(cid)}/message:${mid}`,
          });
        const text = textOf(m);
        if (m.type !== "message" || text === "") {
          record(SYSTEM, "other", "");
          continue;
        }
        const from =
          typeof m.from_id === "string" && m.from_id !== ""
            ? m.from_id
            : typeof m.from === "string" && m.from !== ""
              ? m.from
              : "unknown";
        if (typeof m.forwarded_from === "string" && m.forwarded_from !== "")
          record({ role: "person", id: m.forwarded_from, typed: true }, "message", text);
        else if (self !== undefined && from === self) record(PERSON(true), "message", text);
        else record({ role: "person", id: from, typed: true }, "message", text);
      }
    }
    return { reader: "telegram", version: "Telegram Desktop JSON export", records, skipped: 0 };
  },
};
