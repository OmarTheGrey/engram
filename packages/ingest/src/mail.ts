// One mail message as records (card TW22), for the mbox and EML readers: the
// message is parsed by postal-mime 4.2.1 (MIT-0, docs/deps.md; MIME parts,
// transfer encodings and charsets), its sender is the From header's address,
// lower-cased, and its record holds the person's own words only, what
// `ownText` keeps of the plain-text body. Who the sender is to the person is
// core's `authorship` against the person's ids (`--me`), never decided here.
//
// The quote-stripping rules (`ownText`), in order, each a heuristic the
// card's log names (docs/log/2026-12-08-tw22-decision-quote-stripping.md):
// the body is cut at the first line that opens what the person did not
// write: an attribution, a line starting "On " that ends, or whose next one
// or two lines end, with "wrote:"; a signature delimiter (`-- `, or `--`
// alone); an Outlook separator (`-----Original Message-----`, a line of ten
// or more underscores, or a `From:` header line followed within three lines
// by a `Sent:` or `Date:` line); a forwarded block ("Begin forwarded
// message:", "---------- Forwarded message ----------"). Above the cut,
// every line starting with `>` is a quotation and is dropped. Other
// languages' attributions, and a reply written below the quote, are not
// recognised (findings in the log).
//
// A message the person's address sent with an `Auto-Submitted` header other
// than `no` (an out-of-office reply) is not typed by the person. A message
// with no plain-text body is kept as `other`, with no text.
import PostalMime, { type Address } from "postal-mime";
import {
  cleanText,
  type IngestRecord,
  isoTime,
  type ReaderName,
  type SourceInput,
  SYSTEM,
} from "./reader.ts";

/** The attribution line before a quoted reply: "On <date>, <name> wrote:". */
const WROTE = /\bwrote:\s*$/i;
const CUTS: readonly RegExp[] = [
  /^--\s?$/,
  /^-{2,}\s*Original Message\s*-{2,}\s*$/i,
  /^_{10,}\s*$/,
  /^Begin forwarded message:\s*$/i,
  /^-{2,}\s*Forwarded message\s*-{2,}\s*$/i,
];

/** Where the person's own words end in `lines`: the first line that opens what they did not write. */
function cutAt(lines: readonly string[]): number {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    if (CUTS.some((c) => c.test(line))) return i;
    if (/^On\s/.test(line) && [0, 1, 2].some((k) => WROTE.test(lines[i + k] ?? ""))) return i;
    if (
      /^From:\s/i.test(line) &&
      [1, 2, 3].some((k) => /^(Sent|Date):\s/i.test(lines[i + k] ?? ""))
    )
      return i;
  }
  return lines.length;
}

/** The person's own words of a plain-text mail body: see the module comment. */
export function ownText(body: string): string {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  return lines
    .slice(0, cutAt(lines))
    .filter((l) => !/^\s*>/.test(l))
    .join("\n")
    .trim();
}

/** The first mailbox's address of a header, lower-cased; undefined when it names none. */
const addressOf = (a: Address | undefined): string | undefined => {
  if (a === undefined) return undefined;
  const box = a.group === undefined ? a : a.group[0];
  const address = box?.address?.trim().toLowerCase();
  return address === undefined || address === "" ? undefined : address;
};

/** One parsed message as a record of `source`, at `locator` in its file. */
export async function mailRecord(
  raw: Uint8Array,
  input: SourceInput,
  source: Extract<ReaderName, "mbox" | "eml">,
  locator: string,
): Promise<IngestRecord> {
  const email = await PostalMime.parse(raw);
  const from = addressOf(email.from);
  const auto = email.headers
    .find((h) => h.key === "auto-submitted")
    ?.value.trim()
    .toLowerCase();
  const record = (author: IngestRecord["author"], kind: IngestRecord["kind"], text: string) => ({
    source,
    record_id: email.messageId ?? locator,
    author,
    kind,
    ts: isoTime(email.date),
    text: cleanText(text),
    sha256: input.sha256,
    locator,
  });
  if (from === undefined) return record(SYSTEM, "other", "");
  if (email.text === undefined)
    return record({ role: "person", id: from, typed: false }, "other", "");
  if (auto !== undefined && auto !== "no")
    return record({ role: "person", id: from, typed: false }, "automated", "");
  return record({ role: "person", id: from, typed: true }, "message", ownText(email.text));
}
