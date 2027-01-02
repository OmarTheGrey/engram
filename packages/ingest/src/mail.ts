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
// write: an attribution, a line starting, indented or not, "On ", "Am ",
// "Le ", "El ", "Il ", "Op ", "Den " or "W dniu " whose words, joined over at
// most six lines with no blank one between, end with "wrote", "schrieb",
// "a écrit", "escribió", "ha scritto", "schreef", "skrev", "kirjoitti" or
// "napisał", then anything, then a colon; such a verb's line alone ("Sam
// Lee wrote:") when a quotation follows it; a signature delimiter (`-- `,
// or `--` alone); an Outlook separator (`-----Original Message-----` and its
// German, French, Spanish, Italian, Dutch and Scandinavian forms, a line of
// ten or more underscores, or a `From:` line in any of those languages,
// "De :" and "Von:" among them, followed within four lines by its `Sent:`,
// "Envoyé :" or "Gesendet:" line); a forwarded block ("Begin forwarded
// message:", "---------- Forwarded message ----------" and its forms).
// Above the cut, every line starting with `>` is a quotation and is
// dropped. A reply written below the quote, and an attribution in another
// language, are not recognised (findings in the log).
//
// Whose a message is rests on its From header alone, which any sender may
// set: a message in the person's inbox whose From is her address is staged
// as hers. Point the reader at her Sent folder (the mailbox of what she
// sent) rather than her inbox, where received mail is others' words anyway.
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
  UnknownFormatError,
} from "./reader.ts";

/**
 * How an attribution ends: its verb, then anything (a name, an address in
 * angle brackets), then a colon closing the line: "wrote:", German
 * "schrieb ...:", French "a écrit :", Spanish, Italian, Dutch, Scandinavian,
 * Finnish and Polish forms.
 */
const WROTE =
  /(?:^|\s)(?:wrote|schrieb|a écrit|escribió|ha scritto|schreef|skrev|kirjoitti|napisał)(?=[\s:])/gi;
/** What ends a line; the verb and the colon stand on one. */
const LINE_END = /[\n\r\u2028\u2029]/;

/**
 * Whether `line` ends as an attribution does. Only its last verb is asked
 * (card GV66): what follows an earlier one holds all that follows the last,
 * and a pattern for the whole of it read on to the line's end from each.
 */
export function attributes(line: string): boolean {
  const said = line.trimEnd();
  if (!said.endsWith(":")) return false;
  const colon = said.length - 1;
  let verb = -1;
  for (const m of said.matchAll(WROTE)) {
    const end = m.index + m[0].length;
    if (end === colon || said[end] !== ":") verb = end;
  }
  if (verb === -1) return false;
  // A space after the verb, then anything on its line, then perhaps a space before the colon.
  const rest = said.slice(verb + 1, colon);
  return !LINE_END.test(/\s$/.test(rest) ? rest.slice(0, -1) : rest);
}
/** How an attribution may open, indented or not: "On", German "Am", French "Le", Spanish "El", Italian "Il", Dutch "Op", "Den", Polish "W dniu". */
const OPENS = /^\s*(?:On|Am|Le|El|Il|Op|Den|W dniu)\s/;
/** The most lines an attribution is wrapped over (a long name and address wrap a narrow client's line). */
const ATTRIBUTION_LINES = 6;
/** The separator lines of an Outlook reply or a forward, in the languages its clients write them. */
const CUTS: readonly RegExp[] = [
  /^\s*--\s?$/,
  /^\s*-{2,}\s*(?:Original Message|Ursprüngliche Nachricht|Message d'origine|Mensaje original|Messaggio originale|Oorspronkelijk bericht|Originalmeddelande|Oprindelig meddelelse|Opprinnelig melding)\s*-{2,}\s*$/i,
  /^\s*_{10,}\s*$/,
  /^\s*Begin forwarded message:\s*$/i,
  /^\s*-{2,}\s*(?:Forwarded message|Weitergeleitete Nachricht|Message transféré|Mensaje reenviado|Messaggio inoltrato)\s*-{2,}\s*$/i,
];
/** An Outlook header block's sender line, as each language writes it, bold markers allowed: "From:", "De :", "Von:". */
const FROM_HEADER = /^\s*\*?(?:From|De|Von|Van|Da|Från|Fra|Od)\s?:\*?\s/i;
/** The sent line that follows it within four lines: "Sent:", "Date:", "Envoyé :", "Gesendet:". */
const SENT_HEADER =
  /^\s*\*?(?:Sent|Date|Envoyé|Gesendet|Datum|Verzonden|Inviato|Enviado|Skickat|Sendt|Wysłano)\s?:\*?\s/i;

/** Whether an attribution opening at line `i` ends within its next lines, wrapped or not, before a blank line. */
function attribution(lines: readonly string[], i: number): boolean {
  let joined = "";
  for (let k = 0; k < ATTRIBUTION_LINES; k++) {
    const line = lines[i + k];
    if (line === undefined || (k > 0 && line.trim() === "")) return false;
    joined = `${joined} ${line.trim()}`;
    if (attributes(joined)) return true;
  }
  return false;
}

/** Whether the first line that is not blank after each is a quotation, for every line at once (card GV66). */
function quotesFollow(lines: readonly string[]): boolean[] {
  const out = new Array<boolean>(lines.length);
  let quoted = false;
  for (let i = lines.length - 1; i >= 0; i--) {
    out[i] = quoted;
    const line = (lines[i] as string).trimStart();
    if (line !== "") quoted = line.startsWith(">");
  }
  return out;
}

/** Where the person's own words end in `lines`: the first line that opens what they did not write. */
function cutAt(lines: readonly string[]): number {
  const quoteFollows = quotesFollow(lines);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    if (CUTS.some((c) => c.test(line))) return i;
    if (OPENS.test(line) && attribution(lines, i)) return i;
    // "Sam Lee wrote:" alone: an attribution only when a quotation follows it.
    if (quoteFollows[i] && attributes(line)) return i;
    if (FROM_HEADER.test(line) && [1, 2, 3, 4].some((k) => SENT_HEADER.test(lines[i + k] ?? "")))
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
  let email: Awaited<ReturnType<typeof PostalMime.parse>>;
  try {
    email = await PostalMime.parse(raw);
  } catch (e) {
    // postal-mime throws on a message it will not read (more than 256 MIME
    // levels deep, among others): a refusal by name, never a crash (card
    // TW22's review fix pass). The EML reader refuses the file; the mbox
    // reader counts the message as skipped and reads the rest.
    throw new UnknownFormatError(
      `${source}: ${locator} does not parse as a mail message (${(e as Error).message}); nothing read from it`,
    );
  }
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
