// Reading the bytes of a source (card TW21): text from UTF-8 with a leading
// byte order mark dropped, and JSON Lines split into parsed lines with their
// numbers. Two lessons of daaain/claude-code-log (MIT, idea only; see
// docs/absorbed.md's note on card TW21) and of Claude Code's own hook
// documentation ("written asynchronously and may lag"): a transcript may be
// read while its harness is still writing it, so a last line that is not
// whole JSON and has no line break after it is a line not yet written, and is
// skipped and counted, not an error; and a line is split on `\n` with a `\r`
// before it dropped, so a file that passed through a Windows editor reads
// the same. Any other line that is not JSON is malformed: counted as skipped
// too, since a reader never stages what it cannot read, and printed by scan.
// Lines are parsed one at a time, so one bad line never stops the rest.

/** The UTF-8 text of `bytes`, without a leading byte order mark. Invalid sequences become U+FFFD. */
export function textOf(bytes: Uint8Array): string {
  const text = new TextDecoder("utf-8").decode(bytes);
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export interface JsonLine {
  /** 1-based. */
  line: number;
  value: unknown;
}

export interface JsonLines {
  lines: JsonLine[];
  /** Lines that were not JSON: a torn last line, or a malformed one. */
  skipped: number;
  /** Whether the last line was torn (still being written). */
  torn: boolean;
}

/** The JSON values of a JSON Lines text, one per non-blank line, with their line numbers. */
export function jsonLines(text: string): JsonLines {
  const raw = text.split("\n");
  const endsWhole = text.endsWith("\n");
  const lines: JsonLine[] = [];
  let skipped = 0;
  let torn = false;
  raw.forEach((l, i) => {
    const line = l.endsWith("\r") ? l.slice(0, -1) : l;
    if (line.trim() === "") return;
    try {
      lines.push({ line: i + 1, value: JSON.parse(line) });
    } catch {
      skipped++;
      if (i === raw.length - 1 && !endsWhole) torn = true;
    }
  });
  return { lines, skipped, torn };
}

/** The first `n` parsed lines of a text, for recognising its shape cheaply. */
export function firstValues(bytes: Uint8Array, n = 5): unknown[] {
  // Recognition reads at most the first 4 MiB: a format shows in its first lines.
  const head = textOf(bytes.subarray(0, Math.min(bytes.length, 1 << 22)));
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
