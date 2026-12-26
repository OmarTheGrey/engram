// Strict mode's filter (card GV36; card GV16's team answer): of the prose a
// model streams, only what cites the memory released for this request passes.
// The check of a citation is core's (twin/citations.ts): a bracketed item id
// among the released ones, or one written loosely that names exactly one.
//
// What that proves is that the item was released, and nothing else: never
// that it supports the sentence, and what stands in one sentence with a
// citation passes with it (test/strict.test.ts keeps the list, and the README
// says it). It is no guarantee about the reply (ADR 0073, decision 17).
//
// Splitting prose into sentences can go wrong two ways, and each is a fault
// of its own. A stop that is missed lets an uncited sentence through beside a
// cited one. A stop that is imagined, as after `Dr.`, shows half a sentence:
// "It is not true that Dr. Smith left [id]." would show "Smith left [id].",
// which the model did not say. No list of abbreviations ends that, so the
// filter draws two kinds of boundary and never needs to know which a stop is:
//
//   - a POSSIBLE one, wherever a sentence might end: any script's stop, any
//     line's end, any citation without a comma, semicolon or colon right
//     after it. Every piece between two of them must cite;
//   - a CLEAR one, where a sentence has certainly ended: a stop written right
//     after a citation of a released item (`... [id]. Next`), or a stop with a
//     paragraph's end after it. Only there is the text ever parted.
//
// So a part, what lies between two clear boundaries, is shown whole, in the
// model's own characters, when all its pieces cite, and is otherwise left out
// whole. What the filter is unsure of costs the reader a cited sentence, never
// shows an uncited one, and never shows one without its beginning. Markup that
// a page would break or draw (tags, character references, table cells,
// pictures) cites nothing and is left out with its part.
//
// The filter reads one character at a time and decides by what it has read,
// so what it shows cannot depend on how the reply was cut into pieces, and
// its work grows with the reply's length alone. A part longer than MAX_PART is
// left out unread, so a reply without stops holds no memory.
import {
  CITATION_INFERENCE_MARK,
  type CitationEvidence,
  checkCitations,
  plainCitationText,
} from "@engram/core";
import type { Release } from "./guard.ts";

/** What stands for a whole reply in which nothing may be shown. */
export const STRICT_REFUSAL = "Nothing released for you supports an answer here.";
/** What stands for each run of parts left out beside others that are shown. */
export const STRICT_LEFT_OUT =
  "(A part was left out here: not all of it cites what was released for you.)";
/** The longest part held, in UTF-16 units. */
export const MAX_PART = 8_000;
/** The longest bracket read as a citation, as core's, its brackets included. */
const MAX_BRACKET = 802;
/** How much unspaced punctuation may stand between a stop and the next word before the stop is not clear. */
const MAX_MARKS = 1_000;

const LINE = /[\n\r\v\f\u0085\u2028\u2029]/;
const SPACE = /\s/;
const WORD = /[\p{L}\p{Nd}\p{Nl}]/u;
const LOWER = /\p{Ll}/u;
const UPPER = /\p{Lu}/u;
const DIGIT = /\p{Nd}/u;
/** What may be glued to a citation or a stop and belong to it: quotes, brackets, emphasis, unseen marks. */
const CLOSER = /["'*_`~>\]\p{Pe}\p{Pf}\p{Cf}\p{No}\p{Mn}]/u;
/** What goes on with a sentence right after a word's full stop, and right after a citation. */
const GOES_ON = /[,;:/-]/;
const GOES_ON_CITED = /[,;:]/;
/** What no plain sentence holds: a table's cell, a picture, a control or a character with no meaning of its own. */
const FOREIGN = /[|\p{So}\p{Cc}\p{Co}\p{Cn}\p{Cs}]/u;
const PLAIN_SYMBOL = /[\u00b0\u00a9\u00ae\u2122\u2116]/;
const OPENS = /[\u00bf\u00a1]/;
/** A citation in brackets, quotes or emphasis of its own, which core would read as another sentence's. */
const WRAPPED = /(?:(?!\[)["'*_`~\p{Ps}\p{Pi}]){1,6}(\[[^[\]\n]{1,800}\])/gu;
/** What may stand before a list's number on its line. */
const BULLET = /[-*+>\u2022]/;

/** Short forms before a name. */
const TITLES = new Set(["dr", "mr", "mrs", "ms", "prof"]);
/** Short forms a sentence goes on after, when a small letter or a digit follows. */
const SHORT = new Set(
  (
    "a.m p.m e.g i.e u.s u.k e.u vs cf ca etc approx dept est inc ltd co corp " +
    "jan feb mar apr jun jul aug sep sept oct nov dec"
  ).split(" "),
);
/** Whether a full stop after `token` may be a short form's, so that it is never a clear end. */
const isShort = (token: string) => {
  const t = token.toLowerCase();
  return token.length <= 1 || t.includes(".") || TITLES.has(t) || SHORT.has(t);
};

/** What a filter did, counted: a test bounds it by the reply's length. */
export interface FilterSteps {
  n: number;
}

/** The evidence of a release, as core's citation check takes it. */
export const evidenceOf = (release: Pick<Release, "evidence">): CitationEvidence => ({
  outcome: release.evidence.length > 0 ? "evidence" : "refused",
  items: release.evidence,
});

/** Whether `c` ends a sentence in some script, also once it is folded (`\u2024`, `\u2488`). */
const isStop = (c: string) =>
  c < "\x80"
    ? c === "." || c === "!" || c === "?"
    : c === "\u037e" || /\p{Sentence_Terminal}/u.test(c.normalize("NFKC"));

/** What a filter did to one reply. */
export interface FilterReport {
  /** The released items the shown prose cites, in the order first cited. */
  cited: string[];
  /** Parts of the reply left out. */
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

/** A place a sentence may have ended, until the next word says whether it did. */
interface Pause {
  /** After a stop; after a citation in mid-sentence; or at any other possible end. */
  kind: "stop" | "cite" | "other";
  /** Where the next part would begin: past the space that follows. */
  split: number;
  /** The word before the stop, and the stop, its first characters. */
  token: string;
  stops: string;
  /** The stop is right after a citation. */
  afterCite: boolean;
  /** The stop may be a short form's. */
  short: boolean;
  /** Nothing has come since. */
  direct: boolean;
  /** Something other than space has come since; before the space, something that opens rather than closes; and after it, anything. */
  marked: boolean;
  unclosed: boolean;
  opened: boolean;
  spaced: boolean;
  /** A citation came since. */
  cited: boolean;
  /** Line ends in a row, and whether two came together. */
  lines: number;
  paragraph: boolean;
}

export function strictFilter(
  evidence: CitationEvidence,
  steps: FilterSteps = { n: 0 },
): ReplyFilter {
  /** Half of a character written in two units, whose other half has not come. */
  let half = "";
  /** The part being read: its text from `base` on, and where the reading is, counted from the reply's start. */
  let text = "";
  let base = 0;
  let pos = 0;
  /** Of the part: every piece so far cites; one does; it holds what cannot be shown; a short form was joined. */
  let good = true;
  let anyCited = false;
  let joined = false;
  /** Of the piece: it has a word; it cites. */
  let word = false;
  let cited = false;
  let pause: Pause | undefined;
  /** A bracket not yet closed, and where it began. */
  let bracket: { at: number; text: string } | undefined;
  /** The word being read, for the stop that may follow it. */
  let token = "";
  /** A capital right after a capital's full stop: `U.S` goes on, if a stop follows it. */
  let initial: { c: string; at: number } | undefined;
  /** What the last character may have begun: a tag, or a character reference. */
  let opensTag = false;
  let reference: number | undefined;
  let before = "";
  /** Only bullets so far on this line; where its number began; and the last number a list reached. */
  let lineStart = true;
  let numberAt: number | undefined;
  let last = 0;
  /** The list numbers in the part, which core's check would read as sentences. */
  let numbers: [number, number][] = [];

  /** Parts have been left out since the last one shown, and the space the last of them ended in. */
  let leaving = false;
  let gap = "";
  let shown = false;
  /** What was shown last ended in space. */
  let spacedOut = true;
  let withheld = 0;
  let out = "";
  const citedItems = new Set<string>();

  const known = new Map<string, { cites: boolean; other: boolean }>();
  /** Whether a bracket cites something released, and whether it names, as an id, something that is not. */
  function resolve(b: string) {
    let r = known.get(b);
    if (r === undefined) {
      steps.n += b.length;
      const check = checkCitations(evidence, b);
      r = {
        cites: check.cited_item_ids.length > 0,
        other:
          check.uncited.length > 0 ||
          plainCitationText(b).toLowerCase() === CITATION_INFERENCE_MARK,
      };
      if (known.size < 1_000) known.set(b, r);
    }
    return r;
  }

  /** Whether a part all of whose pieces cite holds up when core reads it whole. */
  function holds(part: string): boolean {
    let plain = "";
    let from = 0;
    for (const [a, b] of numbers) {
      if (b > base + part.length) break;
      plain += part.slice(from, a - base);
      from = b - base;
    }
    plain = (plain + part.slice(from)).replace(WRAPPED, "$1");
    steps.n += plain.length;
    const check = checkCitations(evidence, plain);
    if (check.outcome !== "answer" || check.uncited.length > 0) return false;
    // Core knows no short form: where one was joined, only its mark of an inference counts.
    if (joined ? plainCitationText(plain).includes(CITATION_INFERENCE_MARK) : check.inference[0])
      return false;
    for (const id of check.cited_item_ids) citedItems.add(id);
    return true;
  }

  function endPiece() {
    if (word && !cited) good = false;
    anyCited ||= cited;
    word = false;
    cited = false;
  }

  /** The part ends at `split`: shown or left out, and the next begins. */
  function endPart(split: number) {
    const part = text.slice(0, split - base);
    if (good && anyCited && holds(part)) {
      if (leaving) out += `${spacedOut ? "" : " "}${STRICT_LEFT_OUT}${gap || " "}`;
      out += part;
      leaving = false;
      shown = true;
      spacedOut = SPACE.test(part.at(-1) as string);
    } else if (part.trim() !== "" || !good) {
      withheld++;
      leaving = true;
      gap = part.slice(part.trimEnd().length);
    }
    text = text.slice(split - base);
    base = split;
    numbers = numbers.filter(([a]) => a >= split);
    good = true;
    anyCited = false;
    joined = false;
  }

  /** Whether a full stop goes on with its sentence before `c`: inside a word, or after a short form. */
  function goesOn(p: Pause, c: string): boolean {
    if (p.stops !== "." || p.cited) return false;
    if (p.direct) return LOWER.test(c) || DIGIT.test(c);
    if (!p.spaced || p.marked || p.lines > 0) return false;
    const t = p.token.toLowerCase();
    const short =
      (TITLES.has(t) && UPPER.test(c)) || (SHORT.has(t) && (LOWER.test(c) || DIGIT.test(c)));
    if (short) joined = true;
    return short;
  }

  /** A word, or what stands for one, begins with `c` after a pause: the pause was an end or it was not. */
  function decide(c: string) {
    const p = pause;
    if (p === undefined) return;
    pause = undefined;

    if (p.kind === "stop" && goesOn(p, c)) {
      if (p.direct) token = `${p.token}.`;
      return;
    }
    endPiece();
    const ended =
      p.kind === "stop" &&
      !p.unclosed &&
      !LOWER.test(c) &&
      !/^\.\.|\u2026/.test(p.stops) &&
      p.split >= base;
    const byCitation = p.afterCite && !p.cited && (p.spaced || p.stops > "\x7f");
    if (ended && (byCitation || (p.paragraph && !p.short))) endPart(p.split);
  }

  function pauseAt(kind: Pause["kind"], at: number, more: Partial<Pause> = {}) {
    pause = {
      ...{ kind, split: at, token: "", stops: "", afterCite: false, direct: true, marked: false },
      ...{ short: true, unclosed: false, opened: false, spaced: false, cited: false },
      ...{ lines: 0, paragraph: false },
      ...more,
    };
  }

  /** What cannot be shown: the part it is in is left out. */
  function foreign(c: string) {
    decide(c);
    word = true;
    good = false;
  }

  function settleInitial() {
    if (initial === undefined) return;
    const { c } = initial;
    initial = undefined;
    decide(c);
    word = true;
    token = c;
  }

  /** One character that is no part of a citation; `next` is where the one after it is. */
  function read(c: string, at: number, next: number) {
    if (initial !== undefined) {
      if (c === "." && pause !== undefined) {
        // `U.S.`: the capital was one more letter of a short form.
        token = `${pause.token}.${initial.c}`;
        initial = undefined;
        pause = undefined;
        word = true;
        joined = true;
      } else settleInitial();
    }
    const tag = opensTag;
    opensTag = false;
    if (tag && /[A-Za-z/!?]/.test(c)) foreign("<");
    if (reference !== undefined) {
      if (c === ";" || c === "#") foreign(c);
      if (c === ";" || c === "#" || !/[A-Za-z0-9]/.test(c) || at - reference > 40)
        reference = undefined;
    }
    const previous = before;
    before = c;

    if (!WORD.test(c) && !isStop(c)) numberAt = undefined;
    if (LINE.test(c)) {
      token = "";
      lineStart = true;
      if (pause === undefined || pause.kind === "cite") pauseAt("other", next);
      const p = pause as Pause;
      if (!(c === "\n" && previous === "\r")) p.lines++;
      p.paragraph ||= p.lines >= 2;
      p.direct = false;
      p.spaced = true;
      p.opened = false;
      p.split = next;
      return;
    }
    if (SPACE.test(c)) {
      token = "";
      if (pause !== undefined) {
        pause.direct = false;
        pause.spaced = true;
        if (!pause.opened) pause.split = next;
      }
      return;
    }
    if (isStop(c) || (c === ";" && /\p{Script=Greek}/u.test(previous))) {
      const n = numberAt !== undefined && /^\d{1,3}$/.test(token) ? Number(token) : 0;
      if (c === "." && n > 0 && (n === 1 || n === last + 1)) {
        // A list's own number says nothing and cites nothing.
        last = n;
        numbers.push([numberAt as number, next]);
        word = false;
      } else if (pause?.kind === "stop" && pause.direct) {
        if (pause.stops.length < 4) pause.stops += c;
        pause.split = next;
      } else {
        const afterCite = pause?.kind === "cite" && !pause.spaced;
        // Right after a closing mark a stop is no short form's; after nothing at all it is no one's.
        const short = token === "" ? !CLOSER.test(previous) : isShort(token);
        if (pause?.kind !== "other") pauseAt("stop", next, { token, stops: c, afterCite, short });
      }
      token = "";
      numberAt = undefined;
      lineStart = false;
      return;
    }
    if (WORD.test(c)) {
      const p = pause;
      if (p?.kind === "stop" && p.direct && p.stops === "." && UPPER.test(c)) {
        if (/^(?:\p{Lu}\.)*\p{Lu}$/u.test(p.token)) {
          initial = { c, at };
          return;
        }
      }
      decide(c);
      numberAt = lineStart && DIGIT.test(c) ? at : lineStart ? undefined : numberAt;
      if (token.length < 16) token += c;
      word = true;
      lineStart = false;
      return;
    }
    if (FOREIGN.test(c) && !PLAIN_SYMBOL.test(c)) return foreign(c);
    if (c === "<") opensTag = true;
    if (c === "&") reference = at;
    // A mark: it says nothing itself.
    if (!/\p{Mn}|\p{Cf}/u.test(c)) token = "";
    if (!BULLET.test(c)) lineStart = false;
    if (OPENS.test(c) && pause === undefined) pauseAt("other", at, { direct: false });
    const p = pause;
    if (p === undefined) return;
    if (
      (p.kind === "cite" && !p.spaced && GOES_ON_CITED.test(c)) ||
      (p.kind === "stop" && p.direct && p.stops === "." && GOES_ON.test(c))
    ) {
      pause = undefined;
      return;
    }
    if (p.kind === "cite" && (p.spaced || !CLOSER.test(c))) p.kind = "other";
    if (p.kind === "cite") return;
    p.direct = false;
    p.marked = true;
    p.lines = 0;
    if (p.spaced) p.opened = true;
    else {
      p.split = next;
      p.unclosed ||= !CLOSER.test(c);
    }
    // Punctuation without end holds no memory: the stop before it is no longer a place to part the text.
    if (next - p.split > MAX_MARKS) p.split = -1;
  }

  /** The bracket was no citation: its characters are read as any others. */
  function unread() {
    const b = bracket as { at: number; text: string };
    bracket = undefined;
    let at = b.at;
    for (const c of b.text) {
      read(c, at, at + c.length);
      at += c.length;
    }
  }

  function take(c: string) {
    steps.n++;
    text += c;
    const at = pos;
    pos += c.length;
    if (bracket !== undefined && (c === "[" || LINE.test(c) || bracket.text.length >= MAX_BRACKET))
      unread();
    if (c === "[") bracket = { at, text: "" };
    if (bracket === undefined) read(c, at, pos);
    else {
      bracket.text += c;
      if (c === "]") closeBracket();
    }
    if (pos - base > MAX_PART) {
      good = false;
      const keep = Math.min(
        pause === undefined || pause.split < 0 ? pos : pause.split,
        bracket?.at ?? pos,
        initial?.at ?? pos,
      );
      if (keep > base) {
        text = text.slice(keep - base);
        base = keep;
      }
    }
  }

  function closeBracket() {
    const b = bracket as { at: number; text: string };
    const { cites, other } = resolve(b.text);
    if (!cites) {
      unread();
      if (other) good = false;
      return;
    }
    settleInitial();
    bracket = undefined;
    opensTag = false;
    reference = undefined;
    before = "]";
    token = "";
    numberAt = undefined;
    lineStart = false;
    cited = true;
    if (other) good = false;
    if (pause === undefined || pause.kind === "cite") return pauseAt("cite", pos);
    // After a stop or a line's end it is the citation of what came before.
    pause.cited = true;
    pause.direct = false;
    pause.opened = false;
    pause.spaced = false;
    pause.lines = 0;
    pause.paragraph = false;
    if (pause.split >= 0) pause.split = pos;
  }

  const given = () => {
    const now = out;
    out = "";
    return now;
  };
  return {
    push(piece) {
      let all = half + piece;
      half = "";
      if (/[\ud800-\udbff]$/.test(all)) {
        half = all.slice(-1);
        all = all.slice(0, -1);
      }
      for (const c of all) take(c);
      return given();
    },
    end(whole) {
      if (half !== "") take(half);
      half = "";
      if (bracket !== undefined) unread();
      settleInitial();
      endPiece();
      if (whole) endPart(pos);
      else if (text.trim() !== "" || !good) withheld++;
      if (!shown) out = STRICT_REFUSAL;
      else if (leaving) out += `${spacedOut ? "" : " "}${STRICT_LEFT_OUT}`;
      return given();
    },
    report: () => ({ cited: [...citedItems], withheld }),
  };
}
