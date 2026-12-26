// What a page shows of a server's words, and of a time (card GV24's review).
// Pure, like the rest of the package.

/** A card's or a decision record's number, as the server's messages cite them. */
const REF = /\b(?:ADR \d{4}|cards? [A-Z]+\d[A-Za-z0-9]*)\b/;
/** A part of a parenthesis that only qualifies a citation: its decision, finding, amendment or item. */
const QUALIFIER = /^(?:decisions?|findings?|amendments?|items?|its|as amended|[A-Z]+\d+$|D\d+)\b/;

/**
 * The server's words without the numbers of cards and decision records, which
 * tell a reader of the console nothing: a parenthesis that only cites goes
 * whole, and one that says something else too keeps it. Anything else is as
 * it was, and so is what the message quotes ("..."), which is someone's own
 * words. For a server's refusals and notes alone: a reason the log recorded
 * is drawn as the log keeps it, everywhere (card GV24's recheck), since a
 * reviewer's own words may well name a card.
 */
export function plainText(text: string): string {
  return text
    .replace(/"(?:[^"\\]|\\.)*"|(\s*)\(([^()"]*)\)/g, (whole, space: string, inside?: string) => {
      if (inside === undefined || !REF.test(inside)) return whole;
      const kept: string[] = [];
      let citing = false;
      for (const part of inside.split(/([,;]\s*)/)) {
        if (/^[,;]\s*$/.test(part)) {
          kept.push(part);
          continue;
        }
        if (REF.test(part) || (citing && QUALIFIER.test(part.trim()))) {
          citing = true;
          // The separator before a citation goes with it.
          kept.pop();
          continue;
        }
        citing = false;
        kept.push(part);
      }
      const rest = kept.join("").replace(/^[,;]\s*/, "");
      return rest.trim() === "" ? "" : `${space}(${rest})`;
    })
    .replace(/^\s+/, "");
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** A time as a person writes it, in UTC to the minute: "2 Nov 2026, 09:05". Text that is no time is returned as it is. */
export function humanTime(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  const s = t.toISOString();
  return `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}, ${s.slice(11, 16)}`;
}

/** The exact time in UTC, to the millisecond: "2026-11-02 09:05:07.120 UTC". */
export function exactTime(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  return `${t.toISOString().replace("T", " ").replace("Z", "")} UTC`;
}

/** A time's UTC day as a person writes it: "2 Nov 2026", for when something started, never for when it ends. */
export function humanDay(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return iso;
  return `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}`;
}

/** How long is left until a time, in the unit a person would say it in: "in 30 min"; null once it has come. */
export function leftText(iso: string, now: number): string | null {
  const ms = new Date(iso).getTime() - now;
  if (!(ms > 0)) return null;
  const min = Math.ceil(ms / 60_000);
  if (min < 60) return `in ${min} min`;
  const h = Math.floor(ms / 3_600_000);
  return h < 48 ? `in ${h} h` : `in ${Math.floor(h / 24)} days`;
}

/** A part of a sentence: words, or a time in it. */
export type TimedPart = { text: string } | { time: string };

/**
 * What a sentence holds a time in: a quotation, which is someone's own words
 * and left alone, then a whole ISO time that is no part of a longer name
 * (a source's ref, a file). A day alone is left as it is.
 */
const TIMED =
  /"(?:[^"\\]|\\.)*"|\u201c[^\u201d]*\u201d|(?<![\w:/#.-])(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d))(?![\w/-])/g;

/**
 * A sentence of this package's, split at the times it holds, so a page can
 * draw each as a person writes it with its exact value kept (card GV24's
 * third look). The sentences stay as the terminal interface and the CLI print
 * them. Never for a reason the log recorded, an item's content or a command,
 * which are drawn as they are.
 */
export function timedParts(text: string): TimedPart[] {
  const parts: TimedPart[] = [];
  let at = 0;
  for (const m of text.matchAll(TIMED)) {
    const [whole, time] = m;
    if (time === undefined) continue;
    if (m.index > at) parts.push({ text: text.slice(at, m.index) });
    parts.push({ time });
    at = m.index + whole.length;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}

/** The same sentence as plain text, for a label or a title: each time to the minute, with its zone. */
export const humanText = (text: string): string =>
  timedParts(text)
    .map((p) => ("time" in p ? `${humanTime(p.time)} UTC` : p.text))
    .join("");
