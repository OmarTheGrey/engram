// Server-sent events read from an upstream (card GV36; the WHATWG HTML
// standard, section 9.2). A line ends at CR LF, at LF or at CR alone,
// wherever the text was cut into pieces, as every client that follows the
// standard reads it: a reader that knew two of the three would pass a line
// it never saw, and an upstream could write the gateway's own field in it.
// Only an event's data is handed on: no comment, name or id of an upstream's
// goes further, and out.ts writes every event a client reads.
//
// Each character is looked at once: a piece is searched for line ends as it
// comes, and what is kept of an unfinished line is not searched again.
import { MAX_REPLY_CHARS, UpstreamCut } from "./upstream.ts";

/** One event: its data, when it has any that is not blank. */
export interface SseEvent {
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
  const said = data.join("\n").trim();
  return { data: said === "" ? undefined : said };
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
      const block = lines;
      lines = [];
      held = 0;
      if (block.length > 0) yield eventOf(block);
    }
    if (from < text.length) line.push(text.slice(from));
    held += text.length;
    if (held > MAX_REPLY_CHARS && (line.length > 0 || lines.length > 0))
      throw new UpstreamCut("upstream_too_large", "the upstream sent an event without an end");
  }
}
