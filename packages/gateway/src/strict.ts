// Strict mode's filter (card GV36; card GV16's team answer): of the prose a
// model streams, only sentences that cite what the guard released for this
// request pass. Each run of sentences that cite nothing released is replaced
// by one fixed refusal, the same words whatever was there and whether or not
// anything is hidden. The check of a citation is core's (twin/citations.ts):
// a bracketed item id among the released ones, or one written loosely that
// names exactly one of them; an id that was not released is taken out, and
// does not count.
//
// What it proves is only that: the citation is of a released item. It never
// checks that the sentence says what the item says, so it is no guarantee
// about the reply (ADR 0073, decision 17).
//
// Sentences. The text arrives in pieces of any size, so a piece may end inside
// a sentence, a citation or a word: the filter holds text back until a
// sentence has certainly ended, and its output does not depend on how the
// reply was cut into pieces. A sentence ends at a line's end, or after closing
// punctuation followed by a space and then by any citations written after it.
// That is never coarser than core's own split, which each held sentence is
// put through again: one in which core finds a sentence with no citation is
// refused whole. A sentence longer than MAX_SENTENCE is refused unread, so a
// reply without punctuation holds no memory. This splitter is what card GV17's
// sentence gate reads the stream by.
import { CITATION_INFERENCE_MARK, type CitationEvidence, checkCitations } from "@engram/core";
import type { Release } from "./guard.ts";

/** What stands in place of prose that cites nothing released, whatever it was. */
export const STRICT_REFUSAL = "Nothing released for you supports an answer here.";
/** The longest sentence held, in characters. */
export const MAX_SENTENCE = 8_000;

/** Characters that end a sentence. */
const TERMINAL = /[.!?\u2026\u3002\uff01\uff0e\uff1f]/;
/** Those written without a space after them. */
const NO_SPACE = /[\u3002\uff01\uff1f]/;
/** What may close a quotation or an emphasis after a sentence's end. */
const CLOSER = /["'\u201d\u2019\u00bb)*_`]/;
const SPACE = /[^\S\n]/;
/** A list's marker: `1.` or `- 2)` at a sentence's start is not a sentence. */
const LIST_MARKER = /^\s*(?:[-*+]\s+)?\d{1,3}$/;
const NUMBERED = /^(?:[-*+]\s+)?\d{1,3}\.\s+/;
/** The longest bracket read as a citation, as core's. */
const MAX_BRACKET = 802;

/** The evidence of a release, as core's citation check takes it. */
export const evidenceOf = (release: Pick<Release, "evidence">): CitationEvidence => ({
  outcome: release.evidence.length > 0 ? "evidence" : "refused",
  items: release.evidence,
});

/** Whether one bracket cites something released. */
const cites = (bracket: string, evidence: CitationEvidence) =>
  checkCitations(evidence, bracket).cited_item_ids.length > 0;

/**
 * Where the first sentence of `text` ends, one past its last character with
 * the space after it; -1 when it has not certainly ended. With `final`, no
 * more text will come.
 */
export function sentenceEnd(text: string, evidence: CitationEvidence, final: boolean): number {
  const unsure = (at: number) => at >= text.length && !final;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string;
    if (c === "\n") return i + 1;
    if (!TERMINAL.test(c)) continue;
    let j = i + 1;
    while (j < text.length && (TERMINAL.test(text[j] as string) || CLOSER.test(text[j] as string)))
      j++;
    let k = j;
    while (k < text.length && SPACE.test(text[k] as string)) k++;
    if (unsure(k)) return -1;
    let cited = false;
    while (text[k] === "[" && !text.startsWith(CITATION_INFERENCE_MARK, k)) {
      const close = text.indexOf("]", k);
      const line = text.indexOf("\n", k);
      if (close < 0 || (line >= 0 && line < close)) {
        if (!final && line < 0 && text.length - k < MAX_BRACKET) return -1;
        break;
      }
      if (!cites(text.slice(k, close + 1), evidence)) break;
      cited = true;
      k = close + 1;
      while (k < text.length && TERMINAL.test(text[k] as string)) k++;
      while (k < text.length && SPACE.test(text[k] as string)) k++;
      if (unsure(k)) return -1;
    }
    if (cited) return text[k] === "\n" ? k + 1 : k;
    if (k === j && !NO_SPACE.test(c)) {
      i = j - 1;
      continue;
    }
    if (c === "." && LIST_MARKER.test(text.slice(0, i))) continue;
    return text[k] === "\n" ? k + 1 : k;
  }
  return final && text !== "" ? text.length : -1;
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

export function strictFilter(evidence: CitationEvidence): ReplyFilter {
  let held = "";
  /** Inside a sentence too long to hold: everything up to its end is dropped. */
  let dropping = false;
  /** The last thing shown was the refusal; `gap` is the space its run had before what follows it. */
  let refusing = false;
  let gap = " ";
  let shown = false;
  let withheld = 0;
  const cited = new Set<string>();

  /** One whole sentence, with the space around it. */
  function sentence(text: string, readable = true): string {
    const lead = /^\s*/.exec(text)?.[0] ?? "";
    const body = text.trim();
    if (text.includes("\n")) gap = "\n";
    if (body === "") return refusing ? "" : text;
    const tail = text.slice(lead.length + body.length);
    // A list's number is shown with the sentence it numbers, and never without one.
    const marker = NUMBERED.exec(body)?.[0] ?? "";
    const check = readable ? checkCitations(evidence, body.slice(marker.length)) : undefined;
    if (
      check?.outcome === "answer" &&
      check.inference.length === 0 &&
      check.cited_item_ids.length > 0
    ) {
      for (const id of check.cited_item_ids) cited.add(id);
      const before = refusing && lead === "" ? gap : lead;
      refusing = false;
      shown = true;
      return `${before}${marker}${check.text}${tail}`;
    }
    withheld++;
    if (refusing) return "";
    gap = tail.includes("\n") ? "\n" : " ";
    refusing = true;
    shown = true;
    return `${lead}${STRICT_REFUSAL}`;
  }

  function drain(final: boolean): string {
    let out = "";
    for (;;) {
      if (dropping) {
        const end = /\n|[.!?](?=\s)|[\u3002\uff01\uff1f]/.exec(held);
        if (end === null) {
          held = final ? "" : held.slice(-1);
          return out;
        }
        held = held.slice(end.index + 1);
        dropping = false;
      }
      const at = sentenceEnd(held, evidence, final);
      if (at < 0 || at > MAX_SENTENCE) {
        if (held.length <= MAX_SENTENCE) return out;
        out += sentence(held, false);
        dropping = true;
        continue;
      }
      out += sentence(held.slice(0, at));
      held = held.slice(at);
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
      if (!whole && held.trim() !== "") withheld++;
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
