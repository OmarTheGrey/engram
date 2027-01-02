// A mailbox in the mbox format (card TW22; RFC 4155, the default mbox
// format): messages one after another, each opened by a separator line
// `From <sender> <date>` at the start of the file or after a blank line. The
// file is split here a line at a time, as bytes, with no library and without
// holding the mailbox whole: only one message's bytes are held, then parsed
// by postal-mime (../mail.ts). A body line the writer escaped as `>From `
// (mboxrd) loses one `>`. A mailbox has no version to check: a file that
// does not open with a separator line is not this reader's.
import { closeSync, openSync, readSync } from "node:fs";
import { headOf, textOf } from "../jsonl.ts";
import { mailRecord } from "../mail.ts";
import {
  type IngestRecord,
  type Reader,
  type ReadResult,
  type SourceInput,
  UnknownFormatError,
} from "../reader.ts";

const SEPARATOR = /^From \S+/;
const CHUNK = 1 << 20;

/** Each line of a source as bytes, without its line break (a `\r` before it dropped). */
function* byteLines(input: SourceInput): Generator<Buffer> {
  // The chunks of the line not yet ended, joined once it ends (card GV66).
  let rest: Buffer[] = [];
  const take = function* (chunk: Buffer) {
    if (chunk.indexOf(0x0a) === -1) {
      rest.push(chunk);
      return;
    }
    let buf = rest.length === 0 ? chunk : Buffer.concat([...rest, chunk]);
    for (let nl = buf.indexOf(0x0a); nl !== -1; nl = buf.indexOf(0x0a)) {
      const end = nl > 0 && buf[nl - 1] === 0x0d ? nl - 1 : nl;
      yield buf.subarray(0, end);
      buf = buf.subarray(nl + 1);
    }
    rest = [Buffer.from(buf)];
  };
  if (input.bytes !== undefined) yield* take(Buffer.from(input.bytes));
  else {
    const fd = openSync(input.file as string, "r");
    try {
      const buf = Buffer.alloc(CHUNK);
      for (;;) {
        const got = readSync(fd, buf, 0, CHUNK, null);
        if (got === 0) break;
        yield* take(Buffer.from(buf.subarray(0, got)));
      }
    } finally {
      closeSync(fd);
    }
  }
  const last = Buffer.concat(rest);
  if (last.length > 0) yield last[last.length - 1] === 0x0d ? last.subarray(0, -1) : last;
}

/** Each message of a mailbox as its bytes, the separator line left out, mboxrd escapes undone. */
export function* mboxMessages(input: SourceInput): Generator<Uint8Array> {
  let lines: Buffer[] | undefined;
  let blank = true;
  const nl = Buffer.from("\n");
  const flush = () =>
    lines === undefined ? undefined : Buffer.concat(lines.flatMap((l) => [l, nl]));
  for (const line of byteLines(input)) {
    const ascii = line.subarray(0, 64).toString("latin1");
    if (blank && SEPARATOR.test(ascii)) {
      const done = flush();
      if (done !== undefined) yield done;
      lines = [];
      blank = false;
      continue;
    }
    blank = line.length === 0;
    if (lines === undefined) continue;
    lines.push(/^>+From /.test(ascii) ? line.subarray(1) : line);
  }
  const done = flush();
  if (done !== undefined) yield done;
}

export const mbox: Reader = {
  name: "mbox",
  formats:
    "an mbox mailbox (RFC 4155; mboxo and mboxrd escapes), each message parsed by postal-mime",
  recognises(input) {
    const head = textOf(headOf(input, 4096));
    const first = head.split("\n", 1)[0] ?? "";
    return SEPARATOR.test(first) && /\n[A-Za-z][A-Za-z0-9-]*:/.test(head);
  },
  async read(input: SourceInput): Promise<ReadResult> {
    const records: IngestRecord[] = [];
    let n = 0;
    let skipped = 0;
    for (const message of mboxMessages(input))
      try {
        records.push(await mailRecord(message, input, "mbox", `message:${++n}`));
      } catch (e) {
        // One message postal-mime will not read is skipped and counted, the
        // rest of the mailbox read (card TW22's review fix pass).
        if (!(e instanceof UnknownFormatError)) throw e;
        skipped++;
      }
    return { reader: "mbox", version: "RFC 4155 mbox", records, skipped };
  },
};
