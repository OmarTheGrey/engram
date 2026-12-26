// Server-sent events read from an upstream (card GV36; the WHATWG HTML
// standard, section 9.2). A line ends at CR LF, at LF or at CR alone,
// wherever the text was cut into pieces, as every client that follows the
// standard reads it: a reader that knew two of the three would pass a line
// it never saw, and an upstream could write the gateway's own field in it.
// Events are handed on as their lines, and written out again with LF alone,
// so what the gateway judged is what a client reads.
//
// Each character is looked at once: a piece is searched for line ends as it
// comes, and what is kept of an unfinished line is not searched again.
import { MAX_REPLY_CHARS, UpstreamCut } from "./upstream.ts";

/** One event: its lines as they were written, and its data when it has any. */
export interface SseEvent {
  lines: string[];
  data: string | undefined;
}

/** What a read did, counted, for the test that bounds it by the text's length. */
export interface ReadSteps {
  n: number;
}

/** The event a block of lines is. */
function eventOf(lines: string[]): SseEvent {
  const data: string[] = [];
  for (const l of lines) {
    if (l === "data") data.push("");
    else if (l.startsWith("data:")) data.push(l.slice(l[5] === " " ? 6 : 5));
  }
  return { lines, data: data.length === 0 ? undefined : data.join("\n") };
}

/**
 * The events of a stream of text pieces cut anywhere. A last one with no
 * blank line after it was cut off and is not given. An event or a run of
 * comments longer than MAX_REPLY_CHARS is an UpstreamCut.
 */
export async function* sseEvents(
  pieces: AsyncIterable<string>,
  steps: ReadSteps = { n: 0 },
): AsyncGenerator<SseEvent, void, undefined> {
  /** The unfinished line, in the pieces it came in. */
  let line: string[] = [];
  let lines: string[] = [];
  let held = 0;
  /** The piece before ended in CR: an LF now is the rest of that line end. */
  let afterCr = false;
  let first = true;
  for await (const piece of pieces) {
    let text = piece;
    if (first && text !== "") {
      // One byte order mark may open a stream, and is no part of its first line.
      if (text.startsWith("\ufeff")) text = text.slice(1);
      first = false;
    }
    if (afterCr && text !== "") {
      if (text.startsWith("\n")) text = text.slice(1);
      afterCr = false;
    }
    let from = 0;
    steps.n += text.length + 1;
    for (const m of text.matchAll(/\r\n|\n|\r/g)) {
      line.push(text.slice(from, m.index));
      from = m.index + m[0].length;
      if (m[0] === "\r" && from === text.length) afterCr = true;
      const whole = line.length === 1 ? (line[0] as string) : line.join("");
      line = [];
      if (whole !== "") {
        lines.push(whole);
        continue;
      }
      const event = eventOf(lines);
      lines = [];
      held = 0;
      if (event.lines.length > 0) yield event;
    }
    if (from < text.length) line.push(text.slice(from));
    held += text.length;
    if (held > MAX_REPLY_CHARS && (line.length > 0 || lines.length > 0))
      throw new UpstreamCut("upstream_too_large", "the upstream sent an event without an end");
  }
}

/** An event as it is written out: its lines, each ended by LF, and a blank one. */
export const writeEvent = (lines: readonly string[]) => `${lines.join("\n")}\n\n`;

/** Line ends some clients split on beside the standard's; in JSON text they are written as escapes. */
const OTHER_LINE_ENDS = /[\u0085\u2028\u2029]/g;

/** JSON text as one event's data line: what a client could take for a line end is escaped, its value unchanged. */
export const dataLine = (json: string) =>
  `data: ${json.replace(OTHER_LINE_ENDS, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)}`;
