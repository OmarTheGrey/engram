// Reading the bytes of a source (card TW21): text from UTF-8 with a leading
// byte order mark dropped, and JSON Lines read one line at a time, from a
// file on disk in chunks (card TW21's review, finding 7: a sessions folder
// of several gigabytes is never held in memory) or from a ZIP member's
// bytes. Ported from daaain/claude-code-log at
// fe9cbb2ca2a29a6bc1714d3f554e811285bdbb55 (MIT; docs/absorbed.md, card
// TW21), its converter's load loop, rewritten: a transcript may be read
// while its harness is still writing it (Claude Code's hooks page: the
// transcript is "written asynchronously and may lag"), so a last line that is
// not whole JSON and has no line break after it is a line not yet written,
// skipped and counted as torn, not an error; a line is split on `\n` with a
// `\r` before it dropped, so a file that passed through a Windows editor
// reads the same. Any other line that is not JSON is malformed: counted as
// skipped too, since a reader never stages what it cannot read, and printed
// by scan. Lines are parsed one at a time, so one bad line never stops the
// rest.
import { closeSync, openSync, readSync } from "node:fs";
import { StringDecoder } from "node:string_decoder";
import type { SourceInput } from "./reader.ts";

/** The UTF-8 text of `bytes`, without a leading byte order mark. Invalid sequences become U+FFFD. */
export function textOf(bytes: Uint8Array): string {
  const text = new TextDecoder("utf-8").decode(bytes);
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** How much of a file is read at a time. */
const CHUNK = 1 << 20;

/** The first `n` bytes of a source, read from its file or its bytes. */
export function headOf(input: SourceInput, n = 1 << 22): Uint8Array {
  if (input.bytes !== undefined) return input.bytes.subarray(0, Math.min(input.bytes.length, n));
  const fd = openSync(input.file as string, "r");
  try {
    const buf = Buffer.alloc(Math.min(n, input.size));
    let at = 0;
    while (at < buf.length) {
      const got = readSync(fd, buf, at, buf.length - at, at);
      if (got === 0) break;
      at += got;
    }
    return buf.subarray(0, at);
  } finally {
    closeSync(fd);
  }
}

/** The whole text of a source: for the formats that are one JSON document. */
export function wholeText(input: SourceInput): string {
  return textOf(input.bytes ?? headOf(input, input.size));
}

/** Each line of a source as text, streamed from its file in chunks, a leading byte order mark dropped. */
export function* textLines(
  input: SourceInput,
): Generator<{ line: string; last: boolean; whole: boolean }> {
  const decoder = new StringDecoder("utf8");
  // The chunks of the line not yet ended, joined once it ends: a line of many is not read again with each (card GV66).
  let rest: string[] = [];
  let first = true;
  const take = (text: string) => {
    let t = text;
    if (first && t.length > 0) {
      if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
      first = false;
    }
    const parts = t.split("\n");
    const last = parts.pop() ?? "";
    if (parts.length > 0) {
      parts[0] = rest.join("") + parts[0];
      rest = [];
    }
    rest.push(last);
    return parts;
  };
  const emit = function* (parts: string[]) {
    for (const p of parts) {
      yield { line: p.endsWith("\r") ? p.slice(0, -1) : p, last: false, whole: true };
    }
  };
  if (input.bytes !== undefined) yield* emit(take(decoder.write(Buffer.from(input.bytes))));
  else {
    const fd = openSync(input.file as string, "r");
    try {
      const buf = Buffer.alloc(CHUNK);
      for (;;) {
        const got = readSync(fd, buf, 0, CHUNK, null);
        if (got === 0) break;
        yield* emit(take(decoder.write(buf.subarray(0, got))));
      }
    } finally {
      closeSync(fd);
    }
  }
  const tail = rest.join("") + decoder.end();
  // A text that does not end in a line break leaves its last line here: torn if it is not JSON.
  if (tail !== "")
    yield { line: tail.endsWith("\r") ? tail.slice(0, -1) : tail, last: true, whole: false };
}

export interface JsonLine {
  /** 1-based. */
  line: number;
  value: unknown;
}

/** What a pass over a source's lines skipped: lines that were not JSON, and whether the last was torn. */
export interface LineStats {
  skipped: number;
  torn: boolean;
}

/**
 * The JSON values of a source's non-blank lines with their line numbers,
 * streamed. `lines` may be iterated more than once (each pass rereads the
 * file); `stats` counts the last completed pass.
 */
export function jsonLinesOf(input: SourceInput): { lines: Iterable<JsonLine>; stats: LineStats } {
  const stats: LineStats = { skipped: 0, torn: false };
  return {
    stats,
    lines: {
      *[Symbol.iterator]() {
        stats.skipped = 0;
        stats.torn = false;
        let n = 0;
        for (const { line, whole } of textLines(input)) {
          n++;
          if (line.trim() === "") continue;
          let value: unknown;
          try {
            value = JSON.parse(line);
          } catch {
            stats.skipped++;
            if (!whole) stats.torn = true;
            continue;
          }
          yield { line: n, value };
        }
      },
    },
  };
}

/** The JSON values of a JSON Lines text, for tests and small inputs: as `jsonLinesOf` reads them. */
export function jsonLines(text: string): { lines: JsonLine[]; skipped: number; torn: boolean } {
  const parsed = jsonLinesOf({
    path: "text",
    size: text.length,
    mtime: null,
    sha256: "",
    bytes: new TextEncoder().encode(text),
  });
  const lines = [...parsed.lines];
  return { lines, skipped: parsed.stats.skipped, torn: parsed.stats.torn };
}

/** The first `n` parsed lines of a source, for recognising its shape cheaply (its first 4 MiB). */
export function firstValues(input: SourceInput, n = 5): unknown[] {
  const head = textOf(headOf(input));
  const out: unknown[] = [];
  for (const l of head.split("\n")) {
    if (out.length >= n) break;
    const line = l.endsWith("\r") ? l.slice(0, -1) : l;
    if (line.trim() === "") continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      return out;
    }
  }
  return out;
}
