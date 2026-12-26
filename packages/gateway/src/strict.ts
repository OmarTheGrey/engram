// Strict mode's filter (card GV36; card GV16's team answer): of the prose a
// model streams, only sentences that cite what the guard released for this
// request pass. Each run of sentences that cite nothing released is replaced
// by one fixed refusal, the same words whatever was there and whether or not
// anything is hidden. The check of a citation is core's (twin/citations.ts):
// a bracketed item id among the released ones, or one written loosely that
// names exactly one of them; an id that was not released is taken out, and
// does not count.
//
// What that proves is that the item was released, and nothing else: never
// that it supports the sentence, and whatever stands in one sentence with a
// citation passes with it (a clause after a comma, a table's row, a claim the
// item does not make; test/strict.test.ts keeps the list). It is no guarantee
// about the reply (ADR 0073, decision 17).
//
// Sentences. The text arrives in pieces of any size, so a piece may end inside
// a sentence, a citation or a word: the filter holds text back until a
// sentence has certainly ended, and its output does not depend on how the
// reply was cut into pieces. Where it is unsure it splits, since a sentence
// split too finely is refused and never shown:
//
//   - a line ends at any character a reader or a page may break at;
//   - a stop is any script's (Unicode's Sentence_Terminal, once folded by
//     NFKC), and only an ASCII one needs a space, a capital or a letter of a
//     script without capitals after it, so `3.5` and `example.com` are whole;
//   - closing quotes, brackets, emphasis, notes and HTML tags after a stop
//     belong to it, and so do citations after those, bare or wrapped;
//   - a number that starts a line is a list's only when it is 1 or the next.
//
// Each held sentence is put through core's own split again: one in which core
// finds a sentence with no citation is refused whole. One longer than
// MAX_SENTENCE is refused unread with the citations after it, so a reply
// without punctuation holds no memory. This splitter is what card GV17's
// sentence gate reads the stream by.
import { CITATION_INFERENCE_MARK, type CitationEvidence, checkCitations } from "@engram/core";
import type { Release } from "./guard.ts";

/** What stands in place of prose that cites nothing released, whatever it was. */
export const STRICT_REFUSAL = "Nothing released for you supports an answer here.";
/** The longest sentence held, in characters. */
export const MAX_SENTENCE = 8_000;
/** The longest bracket read as a citation, as core's. */
const MAX_BRACKET = 802;
/** What is kept of a sentence being dropped: more than any stop, tag and citation that could end it. */
const TAIL = 2_000;

const LINE = /[\n\r\v\f\u0085\u2028\u2029]/;
const SPACE = /[^\S\n\r\v\f\u2028\u2029]/;
/** What may stand between a stop and its sentence's end: quotes, brackets, emphasis, a note's number, unseen marks. */
const CLOSER = /["'*_`~>\]\p{Pe}\p{Pf}\p{Cf}\p{No}\p{Mn}]/u;
/** One HTML tag, and the start of a text that may still become one. */
const TAG = /^<\/?[A-Za-z][^<>\n]{0,200}>/;
const TAG_OPEN = /^<(?:\/?(?:[A-Za-z][^<>\n]{0,200})?)?$/;
const TAG_REACH = 204;
/** What begins a sentence with no space before it. */
const STARTS = /[\p{Lu}\p{Lt}\p{Lo}<]/u;
/** What may wrap a citation written after its sentence's stop. */
const WRAP = /^(?:(?!\[)["'*_`~\p{Ps}\p{Pi}\p{Cf}]){0,6}/u;
const WRAPPED =
  /(?:(?!\[)["'*_`~\p{Ps}\p{Pi}\p{Cf}]){1,6}(\[[^[\]\n]{1,800}\])(?:(?!\])["'*_`~\p{Pe}\p{Pf}\p{Cf}]){1,6}/gu;
const LIST_MARKER = /^\s*(?:[-*+]\s+)?(\d{1,3})$/;
const NUMBERED = /^(?:[-*+]\s+)?(\d{1,3})\.\s+/;

/** What a filter did, counted: a test bounds it by the reply's length. */
export interface FilterSteps {
  n: number;
}

/** The evidence of a release, as core's citation check takes it. */
export const evidenceOf = (release: Pick<Release, "evidence">): CitationEvidence => ({
  outcome: release.evidence.length > 0 ? "evidence" : "refused",
  items: release.evidence,
});

/** Whether one bracket cites something released. */
const cites = (bracket: string, evidence: CitationEvidence) =>
  checkCitations(evidence, bracket).cited_item_ids.length > 0;

/** The whole character at `i`, two units where it is written in two. */
const charAt = (text: string, i: number) => String.fromCodePoint(text.codePointAt(i) as number);
/** Whether `c` ends a sentence, and whether it is one of ASCII's, which may also stand inside a word. */
const isStop = (c: string) =>
  c < "\x80"
    ? c === "." || c === "!" || c === "?"
    : /\p{Sentence_Terminal}/u.test(c.normalize("NFKC"));
const isAsciiStop = (c: string) => /^[.!?]+$/.test(c.normalize("NFKC"));

/** What decides where the sentence at the start of a text ends. */
export interface SentenceScan {
  evidence: CitationEvidence;
  /** No more text will come. */
  final: boolean;
  /** Whether a number at the text's start, followed by a stop, numbers a list. */
  marker?: (n: number) => boolean;
  /** Where to begin looking: what an earlier scan of the same text said to resume at. */
  from?: number;
  steps?: FilterSteps;
}

/**
 * Where the first sentence of `text` ends, one past its last character with
 * the space after it: `end`, or -1 when it has not certainly ended, and then
 * `resume`, where the next scan of the same text and more may begin.
 */
export function sentenceEnd(text: string, scan: SentenceScan): { end: number; resume: number } {
  const { evidence, final, marker, steps = { n: 0 } } = scan;
  const wait = (at: number) => ({ end: -1, resume: at });
  const unsure = (at: number) => at >= text.length && !final;
  /** Past further stops, closers and tags from `k`; -1 when a tag may still be open. */
  const past = (from: number): { k: number; tag: boolean } => {
    let k = from;
    let tag = false;
    while (k < text.length) {
      steps.n++;
      if (text[k] === "<") {
        const rest = text.slice(k, k + TAG_REACH);
        const m = TAG.exec(rest);
        if (m === null) return !final && TAG_OPEN.test(rest) ? { k: -1, tag } : { k, tag };
        k += m[0].length;
        tag = true;
        continue;
      }
      const c = charAt(text, k);
      if (LINE.test(c) || !(isStop(c) || CLOSER.test(c))) break;
      k += c.length;
    }
    return { k, tag };
  };
  const spaces = (from: number) => {
    let k = from;
    while (k < text.length && SPACE.test(text[k] as string)) {
      k++;
      steps.n++;
    }
    return k;
  };

  let i = scan.from ?? 0;
  while (i < text.length) {
    steps.n++;
    // Half of a character written in two units: the other half is in the next piece.
    if (/[\ud800-\udbff]/.test(text[i] as string) && unsure(i + 1)) return wait(i);
    const c = charAt(text, i);
    if (LINE.test(c)) return { end: i + 1, resume: 0 };
    if (!isStop(c)) {
      i += c.length;
      continue;
    }
    const closed = past(i + c.length);
    if (closed.k < 0) return wait(i);
    let k = spaces(closed.k);
    if (unsure(k)) return wait(i);
    const spaced = k > closed.k;
    let cited = false;
    for (;;) {
      // Citations after the stop are its sentence's, never the next one's.
      const at = k + (WRAP.exec(text.slice(k, k + 8))?.[0].length ?? 0);
      if (unsure(at)) return wait(i);
      if (text[at] !== "[" || text.startsWith(CITATION_INFERENCE_MARK, at)) break;
      const area = text.slice(at, at + MAX_BRACKET);
      steps.n++;
      const close = area.indexOf("]");
      const line = area.search(LINE);
      if (close < 0 || (line >= 0 && line < close)) {
        if (!final && line < 0 && area.length < MAX_BRACKET) return wait(i);
        break;
      }
      if (!cites(area.slice(0, close + 1), evidence)) break;
      cited = true;
      const after = past(at + close + 1);
      if (after.k < 0) return wait(i);
      k = spaces(after.k);
      if (unsure(k)) return wait(i);
    }
    if (!cited) {
      const next = k < text.length ? charAt(text, k) : "";
      const joined = !spaced && !closed.tag && next !== "" && !LINE.test(next);
      if (joined && isAsciiStop(c) && !STARTS.test(next)) {
        i = Math.max(closed.k, i + c.length);
        continue;
      }
      if (c === "." && spaced && marker !== undefined) {
        const n = LIST_MARKER.exec(text.slice(0, i))?.[1];
        if (n !== undefined && marker(Number(n))) {
          i += c.length;
          continue;
        }
      }
    }
    return {
      end: k < text.length && LINE.test(text[k] as string) ? k + 1 : k,
      resume: 0,
    };
  }
  return final && text !== "" ? { end: text.length, resume: 0 } : wait(i);
}

/** What a filter did to one reply. */
export interface FilterReport {
  /** The released items the passed prose cites, in the order first cited. */
  cited: string[];
  /** Sentences replaced or dropped. */
  withheld: number;
}

/** One reply's text put through a check as it streams. */
export interface ReplyFilter {
  /** Takes the next piece and gives what may be shown now, often nothing. */
  push(piece: string): string;
  /** The reply ended, whole or cut off; gives the last of what may be shown. */
  end(whole: boolean): string;
  report(): FilterReport;
}

export function strictFilter(evidence: CitationEvidence, steps?: FilterSteps): ReplyFilter {
  let held = "";
  /** Where the next look at `held` begins. */
  let from = 0;
  /** Inside a sentence too long to hold: everything up to its end is dropped. */
  let dropping = false;
  /** The last thing shown was the refusal; `gap` is the space its run had before what follows it. */
  let refusing = false;
  let gap = " ";
  let shown = false;
  let withheld = 0;
  /** `held` begins a line, and the last number a list reached. */
  let lineStart = true;
  let last = 0;
  const cited = new Set<string>();
  const marker = (n: number) => lineStart && !dropping && (n === 1 || n === last + 1);

  /** What may be shown of a sentence without its number: its checked text, or undefined. */
  function checked(body: string): string | undefined {
    for (const text of [body, body.replace(WRAPPED, "$1")]) {
      const check = checkCitations(evidence, text);
      if (
        check.outcome === "answer" &&
        check.inference.length === 0 &&
        check.cited_item_ids.length > 0
      ) {
        for (const id of check.cited_item_ids) cited.add(id);
        return check.text;
      }
    }
    return undefined;
  }

  /** One whole sentence, with the space around it. */
  function sentence(text: string, readable = true): string {
    const lead = /^\s*/.exec(text)?.[0] ?? "";
    const body = text.trim();
    if (LINE.test(text)) gap = "\n";
    if (body === "") return refusing ? "" : text;
    const tail = text.slice(lead.length + body.length);
    // A list's number is shown with the sentence it numbers, and never without one.
    const numbered = NUMBERED.exec(body);
    const number = numbered !== null && marker(Number(numbered[1])) ? (numbered[0] as string) : "";
    if (number !== "") last = Number(numbered?.[1]);
    const passes = readable ? checked(body.slice(number.length)) : undefined;
    if (passes !== undefined) {
      const before = refusing && lead === "" ? gap : lead;
      refusing = false;
      shown = true;
      return `${before}${number}${passes}${tail}`;
    }
    withheld++;
    if (refusing) return "";
    gap = LINE.test(tail) ? "\n" : " ";
    refusing = true;
    shown = true;
    return `${lead}${STRICT_REFUSAL}`;
  }

  function drain(final: boolean): string {
    let out = "";
    for (;;) {
      const { end, resume } = sentenceEnd(held, {
        evidence,
        final,
        marker,
        from,
        ...(steps === undefined ? {} : { steps }),
      });
      from = resume;
      if (dropping) {
        if (end < 0) {
          const kept = final ? "" : held.slice(-TAIL);
          from = Math.max(0, from - (held.length - kept.length));
          held = kept;
          return out;
        }
        lineStart = LINE.test(held[end - 1] as string);
        held = held.slice(end);
        dropping = false;
        continue;
      }
      if (end < 0 || end > MAX_SENTENCE) {
        if (held.length <= MAX_SENTENCE) return out;
        out += sentence(held.slice(0, MAX_SENTENCE), false);
        dropping = true;
        // Read again from the start as a sentence that is dropped, where no number numbers a list.
        from = end < 0 ? resume : 0;
        continue;
      }
      const text = held.slice(0, end);
      out += sentence(text);
      lineStart = LINE.test(text.at(-1) as string) || (lineStart && text.trim() === "");
      held = held.slice(end);
    }
  }

  return {
    push(piece) {
      held += piece;
      return drain(false);
    },
    end(whole) {
      // A reply cut off mid-sentence: its last words were never a sentence.
      let out = whole ? drain(true) : "";
      if (!whole && held.trim() !== "" && !dropping) withheld++;
      held = "";
      if (!shown) {
        shown = true;
        out = STRICT_REFUSAL;
      }
      return out;
    },
    report: () => ({ cited: [...cited], withheld }),
  };
}
