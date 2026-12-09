// The Reader interface (card TW21): a reader turns one source file, a
// person's agent session or chat export, into records, each saying who wrote
// it as its format says (core's RecordAuthor) and what kind of thing it is.
// A reader decides nothing about whether a record may be staged: that is
// core's `authorship` (packages/core/src/ingest.ts, AGENTS.md rule 1). It
// recognises its format by the shape of the bytes, never by a file's name,
// and refuses (UnknownFormatError, naming what it saw) a version or a shape
// it was not written against, rather than guess: every vendor format here
// can change without notice (docs/research/twin/06-ingestion-and-interop.md).
import { createHash } from "node:crypto";
import type { RecordAuthor } from "@engram/core";

/** The readers, by the name a record's `source` and a staged row's reference carry. */
export const READER_NAMES = [
  "claude-code",
  "codex",
  "pi",
  "chatgpt-export",
  "claude-export",
  // Card TW22: mail, calendars and chat exports, each naming its parties.
  "mbox",
  "eml",
  "ics",
  "slack",
  "telegram",
  "whatsapp",
  // Card TW22's review fix pass: two more of Doppelganger's chat exports.
  "line",
  "signal",
] as const;
export type ReaderName = (typeof READER_NAMES)[number];

/**
 * Every source a record may come from: the file readers above, and (card
 * TW23) a git repository's history and a saved file of review comments,
 * which are read only when named (`--git`, `--reviews`), never by a walk.
 */
export const SOURCE_NAMES = [...READER_NAMES, "git", "gh-reviews"] as const;
export type SourceName = (typeof SOURCE_NAMES)[number];

/**
 * What a record is, for the counts `engram ingest scan` prints: a human's
 * typed turn (`prompt`); a human's turn a harness filled (`injected`: an
 * expanded command, a reminder, a command's output, a marker, context);
 * instruction files and custom instructions (`instructions`); a compaction
 * or a summary (`summary`); a model's text (`reply`) or reasoning
 * (`reasoning`); a tool call and its result; a vendor's system text
 * (`system`); a copy of a prompt recorded elsewhere in the same source
 * (`copy`); a prompt an agent wrote for a subagent (`subagent`); pasted or
 * uploaded content (`attachment`); a spoken turn transcribed (`voice`); a
 * human turn of a session no person drove (`automated`: an SDK or `exec`
 * run, a session another agent started; card TW21's review, finding 3); a
 * human turn the source names another author for (`named`); anything else
 * the format holds (`other`: snapshots, settings, events). Card TW22 adds
 * a mail's or a chat's message as its sender wrote it, quotes taken out
 * (`message`), and a calendar's event (`event`); card TW23 a commit's
 * message (`commit`) and a review comment (`review_comment`).
 */
export const RECORD_KINDS = [
  "prompt",
  "injected",
  "instructions",
  "summary",
  "reply",
  "reasoning",
  "tool_call",
  "tool_result",
  "system",
  "copy",
  "subagent",
  "attachment",
  "voice",
  "automated",
  "named",
  "other",
  "message",
  "event",
  "commit",
  "review_comment",
] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

/** One record of a source: the shape the card names, with its kind for the counts. */
export interface IngestRecord {
  source: SourceName;
  /** The record's own id in its source (an entry's uuid, a message's id), or its line. */
  record_id: string;
  author: RecordAuthor;
  kind: RecordKind;
  /** When the source says it was written, ISO 8601 UTC; null when it does not. */
  ts: string | null;
  /** The text, as the source holds it but for what a harness wrapped around it. */
  text: string;
  /** The sha256 (hex) of the source file's bytes, as read. */
  sha256: string;
  /** Where the record is in the source, unique within it: a line, an entry, a message. */
  locator: string;
  /** A calendar event's end, ISO 8601 UTC (card TW22): a staged row's valid_to. */
  valid_to?: string;
  /** A calendar event's attendees, as a count: no attendee's name or address is kept (card TW22). */
  attendees?: number;
  /**
   * A calendar event's attendees who accepted it, by address (card TW22's
   * review fix pass): read by the stage plan only, to stage the person's own
   * acceptance of another's event, and taken off the record before it is
   * staged or cached, so no attendee's address is kept.
   */
  accepted_by?: readonly string[];
}

/**
 * A short, stable stand-in for a name that may name a third party (a chat's
 * file name, a chat's id; card TW22's review fix pass): the first twelve hex
 * digits of its sha256, prefixed `h-`, so a provenance reference names the
 * same source every time without naming who it is with.
 */
export const shortHash = (name: string): string =>
  `h-${createHash("sha256").update(name, "utf8").digest("hex").slice(0, 12)}`;

/**
 * One source as a reader reads it: a file on disk, streamed (`file`), or a
 * ZIP member's bytes (`bytes`); its sha256, size and modified time, which
 * scan and stage print and the cache keeps (card TW21's review, finding 8),
 * and a name to print.
 */
export interface SourceInput {
  /** The path as printed (an export member as `<zip>!<member>`). */
  path: string;
  /** The file to stream, absolute; absent for a ZIP member. */
  file?: string;
  /** A ZIP member's bytes; absent for a file on disk. */
  bytes?: Uint8Array;
  size: number;
  /** The file's (or its ZIP's) modified time, ISO 8601 UTC; null when unknown. */
  mtime: string | null;
  sha256: string;
}

/** What a reader read from one source. */
export interface ReadResult {
  reader: SourceName;
  /** Set by the walk: the source as found (path, size, modified time, sha256). */
  source?: SourceMeta;
  /** Set by the walk: a session file outside its harness's own folders (`--allow-outside`). */
  outside?: boolean;
  /** The format version the source says it is, as the reader names it (a CLI version, a schema version). */
  version: string;
  records: IngestRecord[];
  /** Lines or entries skipped that could not have been read (a torn last line), counted. */
  skipped: number;
}

export interface Reader {
  name: ReaderName;
  /** The versions or shapes the reader was written and tested against, in words. */
  formats: string;
  /** Whether the source has this reader's shape. Cheap; never throws. */
  recognises(input: SourceInput): boolean;
  /**
   * Every record of the source; an UnknownFormatError for a version or shape
   * it does not know. A mail reader answers a promise (card TW22: postal-mime
   * parses a message asynchronously); the others answer at once.
   */
  read(input: SourceInput): ReadResult | Promise<ReadResult>;
}

/** A reader that answers at once: every reader of card TW21's. */
export interface SyncReader extends Reader {
  read(input: SourceInput): ReadResult;
}

/**
 * The readers whose sources name more than one human party (card TW22): a
 * mail, a calendar, a chat. A record of theirs is the person's only when it
 * names one of the person's ids, and before a stage writes one, third
 * parties' identifiers inside its text become pseudonyms (redact.ts).
 */
export const MULTI_PARTY: ReadonlySet<SourceName> = new Set([
  "mbox",
  "eml",
  "ics",
  "slack",
  "telegram",
  "whatsapp",
  "line",
  "signal",
]);

/** A source as scan and stage print it and the cache keeps it. */
export interface SourceMeta {
  path: string;
  size: number;
  mtime: string | null;
  sha256: string;
}

/** A source in a version or shape a reader was not written against: nothing is read from it. */
export class UnknownFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnknownFormatError";
  }
}

/** The person's own turn: no id (a single-user source), typed or not. */
export const PERSON = (typed: boolean): RecordAuthor => ({ role: "person", id: null, typed });
export const AGENT: RecordAuthor = { role: "agent", id: null, typed: false };
export const TOOL: RecordAuthor = { role: "tool", id: null, typed: false };
export const SYSTEM: RecordAuthor = { role: "system", id: null, typed: false };

/** An ISO 8601 UTC time from a source's time, or null when it is not one. */
export function isoTime(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    // Seconds since the epoch (ChatGPT's create_time); milliseconds above 1e11.
    const ms = value > 1e11 ? value : value * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof value !== "string" || value === "") return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Text as a record keeps it: lone UTF-16 surrogates (which some exports
 * hold) replaced by U+FFFD, and NUL characters, which no person types and a
 * Postgres text column cannot hold, removed. Nothing else is changed.
 */
export const cleanText = (text: string): string => text.toWellFormed().replaceAll("\u0000", "");

export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
