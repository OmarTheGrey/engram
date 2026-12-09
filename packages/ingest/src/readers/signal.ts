// A Signal chat export (card TW22's review fix pass, step 5): the
// `main.jsonl` of Settings > Chats > Export chat history, Signal's backup
// format (Backup.proto in signalapp/libsignal) written with the Protobuf
// JSON mapping, one frame per line: a header (`version`, `backupTimeMs`),
// the account, recipients (one of them `self`), chats and chat items.
// Ported from NotYuSheng/Doppelganger at
// 681ab52c4338216b3c943ea8eeb857772411c2ad (MIT, "Copyright (c) 2025 Ong Yu
// Sheng"; docs/absorbed.md, NOTICE), its ingest/adapters/signal.py: 64-bit
// numbers read as strings or numbers, the `self` recipient and an
// `outgoing` item telling the account holder's own messages, a standard
// message's `text.body` its words, and every other item (a sticker, a call,
// a group update, a deleted or media-only message) not a message. Rewritten
// to this package's reader contract, with these changes: the account
// holder's messages name no id (core finds them hers, as in a single-user
// export, so no --me is needed); another's name the recipient's id
// (`recipient:<id>`), never a contact's name or number; a mention, which
// Signal marks with U+FFFC and Doppelganger resolves to "@Name", becomes
// `[member]`, so no name is added to the text; and a header whose version
// is not "1" is refused, as is a file with no recipient or chat item, rather
// than guessed at.
import { firstValues, jsonLinesOf } from "../jsonl.ts";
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
  UnknownFormatError,
} from "../reader.ts";

/** The backup format's versions this reader was written against. */
const VERSIONS = new Set(["1"]);
/** Where a mention sits in a message body (its person given apart, in bodyRanges). */
const MENTION = /￼/g;

/** A Protobuf JSON 64-bit number, written as a string or a number; undefined otherwise. */
const int = (v: unknown): string | undefined =>
  (typeof v === "string" && /^\d+$/.test(v)) || (typeof v === "number" && Number.isInteger(v))
    ? String(v)
    : undefined;

const isHeader = (v: unknown): v is Record<string, unknown> =>
  isObject(v) && "version" in v && "backupTimeMs" in v;

export const signal: SyncReader = {
  name: "signal",
  formats: "a Signal chat export's main.jsonl (the backup format, version 1, as JSON)",
  recognises(input) {
    const [first] = firstValues(input, 1);
    return isHeader(first);
  },
  read(input: SourceInput): ReadResult {
    const parsed = jsonLinesOf(input);
    const self = new Set<string>();
    let header: Record<string, unknown> | undefined;
    let recipients = 0;
    const items: { line: number; item: Record<string, unknown> }[] = [];
    for (const { line, value } of parsed.lines) {
      if (!isObject(value)) continue;
      if (header === undefined && isHeader(value)) {
        header = value;
        const version = int(value.version);
        if (version === undefined || !VERSIONS.has(version))
          throw new UnknownFormatError(
            `signal: the export states version ${String(value.version)}, and this reader knows 1 only; nothing read from it`,
          );
        continue;
      }
      if (isObject(value.recipient)) {
        recipients++;
        const id = int(value.recipient.id);
        if (id !== undefined && "self" in value.recipient) self.add(id);
      } else if (isObject(value.chatItem)) items.push({ line, item: value.chatItem });
    }
    if (header === undefined || (recipients === 0 && items.length === 0))
      throw new UnknownFormatError(
        "signal: no header, recipient or chat item found; not a Signal chat export, nothing read from it",
      );
    const records: IngestRecord[] = items.map(({ line, item }) => {
      const author = int(item.authorId);
      const std = isObject(item.standardMessage) ? item.standardMessage : undefined;
      const body =
        std !== undefined && isObject(std.text) && typeof std.text.body === "string"
          ? std.text.body.replace(MENTION, "[member]").trim()
          : "";
      const own = "outgoing" in item || (author !== undefined && self.has(author));
      const base = {
        source: "signal" as const,
        record_id: `${author ?? "unknown"}:${int(item.dateSent) ?? line}`,
        ts: isoTime(Number(int(item.dateSent) ?? Number.NaN)),
        sha256: input.sha256,
        locator: `line:${line}`,
      };
      if (body === "") return { ...base, author: SYSTEM, kind: "other" as const, text: "" };
      return {
        ...base,
        author: own
          ? PERSON(true)
          : { role: "person" as const, id: `recipient:${author ?? "unknown"}`, typed: true },
        kind: "message" as const,
        text: cleanText(body),
      };
    });
    return {
      reader: "signal",
      version: `Signal backup ${String(header.version)}`,
      records,
      skipped: parsed.stats.skipped,
    };
  },
};
