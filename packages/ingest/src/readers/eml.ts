// One mail message in an `.eml` file (card TW22; RFC 5322 with MIME), parsed
// by postal-mime (../mail.ts). Recognised by its bytes: header lines from
// the first line, a `From:` header and a `Date:` or `Message-ID:` header
// before the first blank line, and not an mbox separator (`From `) or an
// iCalendar (`BEGIN:`). A message has no version to check.
import { headOf, textOf } from "../jsonl.ts";
import { mailRecord } from "../mail.ts";
import type { Reader, ReadResult, SourceInput } from "../reader.ts";

const HEADER = /^[!-9;-~]+:/;

export const eml: Reader = {
  name: "eml",
  formats: "one RFC 5322 message with MIME parts (an .eml file), parsed by postal-mime",
  recognises(input) {
    const head = textOf(headOf(input, 16384)).replace(/\r\n?/g, "\n");
    const headers = head.split("\n\n", 1)[0] ?? "";
    const first = headers.split("\n", 1)[0] ?? "";
    if (!HEADER.test(first) || /^BEGIN:/i.test(first)) return false;
    return /^From:/im.test(headers) && /^(Date|Message-ID):/im.test(headers);
  },
  async read(input: SourceInput): Promise<ReadResult> {
    const bytes = input.bytes ?? headOf(input, input.size);
    const record = await mailRecord(bytes, input, "eml", "message");
    return { reader: "eml", version: "RFC 5322 message", records: [record], skipped: 0 };
  },
};
