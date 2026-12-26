// Strict mode (card GV36; card GV16's team answer): the caller gets the
// model's reply, byte for byte, when every piece of it cites something the
// guard released for this request, and otherwise a fixed sentence that says
// it was withheld. Never a part of one: what is left out of a reply can deny
// what is shown ("These rumours are false. ..."), and no mark mends that. So
// nothing is shown before the reply has ended and been read.
//
// The check of a citation is core's (twin/citations.ts): a bracketed item id
// among the released ones, or one written loosely that names exactly one. It
// shows that the item was released, never that it supports the sentence, and
// what stands in one piece with a citation passes with it
// (test/strict.test.ts keeps the list, and the README says it). It is no
// guarantee about the reply (ADR 0073, decision 17).
//
// A piece is what lies between two places where a sentence MIGHT end, drawn
// wide, since a stop imagined only withholds and a stop missed lets an
// uncited sentence through:
//
//   - any script's stop, whatever follows it, but for a full stop inside a
//     number (`3.5`), before a small letter written against it
//     (`example.com`), and after a short form the sentence goes on from
//     (`e.g. this`, `Dr. Hill`, `U.S.-based`);
//   - the end of a line;
//   - a citation, but for a comma, semicolon or colon written against it. A
//     citation after a stop belongs to the sentence the stop ended.
//
// A reply that holds something other than plain sentences (tags, character
// references, Markdown's links and pictures, a table's cells, emoji,
// characters that are not seen or that turn the text's direction) is withheld
// too: what a reader would see there is not what was read here, and a picture
// is fetched from an address that can carry what was released.
//
// The filter reads one character at a time and decides by what it has read,
// so the result cannot depend on how the reply was cut into pieces; it holds
// at most MAX_ANSWER characters, and nothing once the reply is to be withheld.
import {
  CITATION_INFERENCE_MARK,
  type CitationEvidence,
  checkCitations,
  plainCitationText,
} from "@engram/core";
import type { Release } from "./guard.ts";

/** What the caller gets in place of a reply, by why. */
export const WITHHELD = {
  uncited: "The answer was withheld: part of it cites nothing that was released for you.",
  not_prose:
    "The answer was withheld: it holds more than plain sentences, so its citations could not be checked.",
  too_long: "The answer was withheld: it is too long to be checked.",
  cut: "The answer was withheld: it ended before it was whole.",
  /** The guard released nothing, so no model was asked. */
  nothing_released: "Nothing released for you supports an answer here.",
} as const;
export type Withheld = keyof typeof WITHHELD;

/** The longest reply checked, and the longest piece of one, in UTF-16 units: strict is for short answers. */
export const MAX_ANSWER = 100_000;
export const MAX_PIECE = 8_000;
/** The longest bracket read as a citation, as core's, its brackets included; and the most ids in one. */
const MAX_BRACKET = 802;
const MAX_IDS = 20;
/** What is kept of the word before a stop: longer than any short form. */
const MAX_TOKEN = 16;

const LINE = /[\n\r\v\f\u0085\u2028\u2029]/;
const SPACE = /\s/;
const WORD = /[\p{L}\p{N}]/u;
const LOWER = /\p{Ll}/u;
const UPPER = /\p{Lu}/u;
const DIGIT = /\p{Nd}/u;
/** What is not plain prose: a table's cell, a picture, a control, a character of no meaning of its own. */
const FOREIGN = /[|\p{So}\p{Cc}\p{Co}\p{Cn}\p{Cs}]|\p{Variation_Selector}/u;
const PLAIN_SYMBOL = /[\u00b0\u00a9\u00ae\u2122\u2116]/;
/** Characters that are not seen, and those of them some scripts are written with, one at a time. */
const UNSEEN = /\p{Cf}/u;
const JOINING = /[\u00ad\u200c-\u200f\u061c]/;
/** What parts a sentence and does not end it, once folded: a comma, a semicolon, a colon. */
const PARTS = /^[,;:\u00b7\u060c\u061b\u3001]$/;
/** What goes on with a sentence right after a short form's stop. */
const GOES_ON = /[,;:/-]/;
/** What begins something of its own without a stop before it: a question, a point of a list. */
const OPENS = /[\u00bf\u00a1\u2022\u2023\u2043\u2219]/;
/** What may stand before a list's number on its line. */
const BULLET = /[-*+>\u2022]/;
/** A citation in brackets, quotes or emphasis of its own, which core would read as another sentence's. */
const WRAPPED = /(?:(?!\[)["'*_`~\p{Ps}\p{Pi}]){1,6}(\[[^[\]\n]{1,800}\])/gu;
const NUMBER = /^v?\d+(?:\.\d+)*$/i;
const INITIALS = /^(?:\p{Lu}\.)*\p{Lu}$/u;

/** The words a model may put before an id inside its bracket, and a phrase in quotes, as core reads them. */
const ID_LEAD = /^(?:item|id|ref|source)\s*[:#]?\s*|^#\s*/i;
const QUOTED =
  /^["'\u201c\u201d\u2018\u2019\u00ab\u00bb`].+["'\u201c\u201d\u2018\u2019\u00ab\u00bb`]$/s;

/** Short forms before a name. */
const TITLES = new Set(["dr", "mr", "mrs", "ms", "prof"]);
/** Short forms a sentence goes on after, when a small letter or a digit follows. */
const SHORT = new Set(
  (
    "a.m p.m e.g i.e u.s u.k e.u vs cf ca etc approx dept est inc ltd co corp " +
    "jan feb mar apr jun jul aug sep sept oct nov dec"
  ).split(" "),
);

/** What a filter did, counted: a test bounds it by the reply's length. */
export interface FilterSteps {
  n: number;
}

/** The evidence of a release, as core's citation check takes it. */
export const evidenceOf = (release: Pick<Release, "evidence">): CitationEvidence => ({
  outcome: release.evidence.length > 0 ? "evidence" : "refused",
  items: release.evidence,
});

/** Whether `c` may end a sentence in some script, also once it is folded (`\u2024`, `\u2488`). */
function isStop(c: string): boolean {
  if (c < "\x80") return c === "." || c === "!" || c === "?";
  if (c === "\u037e") return true;
  const plain = c.normalize("NFKC");
  return /[.!?\p{Terminal_Punctuation}]/u.test(plain) && !PARTS.test(plain);
}

/** One reply's text, read as it comes and answered once it has ended. */
export interface ReplyFilter {
  push(piece: string): void;
  /** The reply ended, whole or cut off. */
  end(whole: boolean): Answer;
}

/** What the caller gets of a reply. */
export interface Answer {
  /** The reply as the model wrote it, or the sentence that says it was withheld. */
  text: string;
  withheld: Withheld | null;
  /** The released items it cites, in the order first cited; none when it was withheld. */
  cited: string[];
}

/** A place a sentence may have ended, until the next word says whether it did. */
interface Pause {
  /** After a stop; after a citation in mid-sentence; or at any other possible end. */
  kind: "stop" | "cite" | "other";
  /** How much of the piece's text is before the space, or the opening mark, that follows. */
  end: number;
  /** The word before the stop, where the stop is in the piece's text, and the stop, its first characters. */
  token: string;
  at: number;
  stops: string;
  /** Nothing has come since; then a mark has, a space, a line's end, a citation. */
  direct: boolean;
  marked: boolean;
  spaced: boolean;
  line: boolean;
  cited: boolean;
}

export function strictFilter(
  evidence: CitationEvidence,
  steps: FilterSteps = { n: 0 },
): ReplyFilter {
  let withheld: Withheld | undefined = evidence.items.length === 0 ? "nothing_released" : undefined;
  /** The reply, while it may still be shown. */
  let reply = "";
  /** Half of a character written in two units, whose other half has not come. */
  let half = "";
  const citedItems = new Set<string>();

  /** The piece being read, as core is to read it; whether it has a word, and cites. */
  let text = "";
  let word = false;
  let cited = false;
  let pause: Pause | undefined;
  /** A bracket not yet closed. */
  let bracket: string | undefined;
  /** The word being read, for the stop that may follow it. */
  let token = "";
  /** A capital right after a capital's full stop: `U.S` goes on, if a stop follows it. */
  let initial: string | undefined;
  /** The character before, and how many since `&` began what may be a reference. */
  let before = "";
  let reference: number | undefined;
  /** Only bullets so far on this line; the token began there as a number; and the last number a list reached. */
  let lineStart = true;
  let numbered = false;
  let last = 0;

  const withhold = (why: Withheld) => {
    withheld ??= why;
    reply = "";
    text = "";
    bracket = undefined;
  };
  const extend = (c: string) => {
    if (token.length < MAX_TOKEN) token += c;
  };

  const known = new Map<string, "cites" | "false" | "prose">();
  /** What a bracket is: ids all of released items, one that is not, or prose in brackets. */
  function resolve(b: string) {
    let r = known.get(b);
    if (r === undefined) {
      steps.n += b.length;
      // Each part is ids alone or one phrase of an item in quotes: words beside them would pass unread.
      const parts = b
        .slice(1, -1)
        .split(/[,;]/)
        .map((p) => p.trim())
        .filter((p) => p !== "")
        .flatMap((p) => (QUOTED.test(p) ? [p] : p.replace(ID_LEAD, "").split(/\s+/)));
      const read = parts.slice(0, MAX_IDS).map((p) => ({
        ...checkCitations(evidence, `[${p}]`),
        quoted: QUOTED.test(p),
      }));
      const cites = read.filter(
        (c) =>
          c.cited_item_ids.length > 0 &&
          c.uncited.length === 0 &&
          (c.quoted || c.recovered.every((r) => r.how !== "title")),
      );
      const mark = plainCitationText(b).toLowerCase() === CITATION_INFERENCE_MARK;
      r =
        parts.length > 0 && cites.length === parts.length
          ? "cites"
          : mark || cites.length > 0 || read.some((c) => c.uncited.length > 0)
            ? "false"
            : "prose";
      if (known.size < 1_000) known.set(b, r);
    }
    return r;
  }

  /** The piece ended after `end` of its characters: it says something and cites nothing, or core finds it does. */
  function endPiece(end: number) {
    const piece = text.slice(0, end).replace(WRAPPED, "$1");
    if (word) {
      steps.n += piece.length;
      const check = cited ? checkCitations(evidence, piece) : undefined;
      if (
        check === undefined ||
        check.outcome !== "answer" ||
        check.inference.length > 0 ||
        check.uncited.length > 0
      )
        return withhold("uncited");
      for (const id of check.cited_item_ids) citedItems.add(id);
    }
    text = "";
    word = false;
    cited = false;
  }

  function pauseAt(kind: Pause["kind"], end: number, more: Partial<Pause> = {}) {
    pause = {
      ...{ kind, end, token: "", at: end, stops: "", direct: true, marked: false },
      ...{ spaced: false, line: false, cited: false },
      ...more,
    };
  }

  /** The sentence goes on after a short form: core, which knows none, reads it without its stop. */
  function short(p: Pause) {
    text = text.slice(0, p.at) + text.slice(p.at + 1);
  }

  /** Whether a full stop goes on with its sentence before the word that begins with `c`. */
  function goesOn(p: Pause, c: string): boolean {
    if (p.stops !== "." || p.cited) return false;
    steps.n += p.token.length;
    if (p.direct) {
      if (!LOWER.test(c) && !(DIGIT.test(c) && NUMBER.test(p.token))) return false;
      token = `${p.token}.`.slice(0, MAX_TOKEN);
      return true;
    }
    if (!p.spaced || p.marked || p.line) return false;
    const t = p.token.toLowerCase();
    if (TITLES.has(t) ? !UPPER.test(c) : !(SHORT.has(t) && (LOWER.test(c) || DIGIT.test(c))))
      return false;
    short(p);
    return true;
  }

  /** A word begins with `c` after a pause: the sentence goes on, or the piece has ended. */
  function decide(c: string) {
    const p = pause;
    if (p === undefined) return;
    pause = undefined;
    if (p.kind === "stop" && goesOn(p, c)) return;
    endPiece(p.end);
  }

  function settleInitial() {
    if (initial === undefined) return;
    const c = initial;
    initial = undefined;
    decide(c);
    word = true;
    token = c;
    text += c;
  }

  /** One character that is no part of a citation. */
  function read(c: string) {
    if (initial !== undefined) {
      if (c === "." && pause !== undefined) {
        // `U.S.`: the capital was one more letter of a short form.
        token = `${pause.token}.${initial}`.slice(0, MAX_TOKEN);
        text += initial;
        initial = undefined;
        pause = undefined;
        word = true;
      } else settleInitial();
    }
    const previous = before;
    before = c;
    // A tag, or a character written as a reference: a page draws them, and what it draws was not read.
    if (previous === "<" && /[A-Za-z/!?]/.test(c)) return withhold("not_prose");
    if (reference !== undefined) {
      if (c === ";" || c === "#") return withhold("not_prose");
      reference = /[A-Za-z0-9]/.test(c) && reference < 40 ? reference + 1 : undefined;
    }
    if (c === "&") reference = 0;

    if (LINE.test(c)) {
      token = "";
      lineStart = true;
      if (pause === undefined || pause.kind === "cite") pauseAt("other", pause?.end ?? text.length);
      const p = pause as Pause;
      p.direct = false;
      p.spaced = true;
      p.line = true;
      text += "\n";
      return;
    }
    if (SPACE.test(c)) {
      token = "";
      if (pause !== undefined) {
        pause.direct = false;
        pause.spaced = true;
      }
      text += " ";
      return;
    }
    if (isStop(c) || (c === ";" && /\p{Script=Greek}/u.test(previous))) {
      steps.n += token.length;
      const n = numbered && /^\d{1,3}$/.test(token) ? Number(token) : 0;
      const at = text.length;
      text += c;
      if (c === "." && n > 0 && (n === 1 || n === last + 1)) {
        // A list's own number says nothing and cites nothing.
        last = n;
        text = "";
        word = false;
      } else if (pause?.kind === "stop" && pause.direct) {
        if (pause.stops.length < 4) pause.stops += c;
        pause.end = text.length;
      } else if (pause === undefined || pause.kind === "cite")
        pauseAt("stop", text.length, { token, at, stops: c });
      token = "";
      numbered = false;
      lineStart = false;
      return;
    }
    if (WORD.test(c)) {
      const p = pause;
      if (p?.kind === "stop" && p.direct && p.stops === "." && UPPER.test(c)) {
        steps.n += p.token.length;
        if (INITIALS.test(p.token)) {
          initial = c;
          return;
        }
      }
      decide(c);
      if (token === "") numbered = lineStart && DIGIT.test(c);
      extend(c);
      text += c;
      word = true;
      lineStart = false;
      return;
    }
    // A mark: it says nothing itself.
    text += c;
    const joins = /\p{Mn}|\p{Cf}/u.test(c);
    if (!joins) token = "";
    if (!BULLET.test(c)) lineStart = false;
    if (OPENS.test(c) && pause === undefined) pauseAt("other", text.length - 1);
    const p = pause;
    if (p === undefined) return;
    if (p.kind === "cite" && p.direct && PARTS.test(c.normalize("NFKC"))) {
      pause = undefined;
      return;
    }
    if (p.kind === "stop" && p.direct && p.stops === "." && !p.cited && GOES_ON.test(c)) {
      steps.n += p.token.length;
      if (SHORT.has(p.token.toLowerCase())) {
        pause = undefined;
        return;
      }
    }
    if (!p.spaced) p.end = text.length;
    p.direct = p.direct && p.kind === "cite" && /["'*_`~>)\]\p{Pe}\p{Pf}\p{Mn}\p{Cf}]/u.test(c);
    p.marked = true;
  }

  /** The bracket was no citation: its characters are read as any others. */
  function unread() {
    const b = bracket as string;
    bracket = undefined;
    for (const c of b) if (withheld === undefined) read(c);
  }

  function closeBracket() {
    const b = bracket as string;
    const is = resolve(b);
    if (is === "false") return withhold("uncited");
    if (is === "prose") return unread();
    settleInitial();
    if (withheld !== undefined) return;
    bracket = undefined;
    // Nothing before it in its piece: it begins its line, or its point of a numbered list.
    closed = lineStart || text.trim() === "" ? "first" : "cites";
    before = "]";
    reference = undefined;
    token = "";
    numbered = false;
    lineStart = false;
    cited = true;
    text += b;
    if (pause === undefined || pause.kind === "cite") return pauseAt("cite", text.length);
    // After a stop or a line's end it is the citation of what came before.
    pause.cited = true;
    pause.direct = false;
    pause.end = text.length;
  }

  function take(c: string) {
    steps.n++;
    reply += c;
    if (reply.length > MAX_ANSWER || text.length > MAX_PIECE) return withhold("too_long");
    if (FOREIGN.test(c) && !PLAIN_SYMBOL.test(c) && !LINE.test(c) && c !== "\t")
      return withhold("not_prose");
    if (UNSEEN.test(c) && (!JOINING.test(c) || UNSEEN.test(taken))) return withhold("not_prose");
    // Markdown: a picture, a link, a link's address on a line of its own.
    if (c === "[" && taken === "!") return withhold("not_prose");
    if (taken === "]") {
      const link = closed === "prose" ? "([:" : closed === "first" ? "(:" : "(";
      if (link.includes(c)) return withhold("not_prose");
    }
    taken = c;
    closed = "prose";
    if (bracket !== undefined && (c === "[" || LINE.test(c) || bracket.length >= MAX_BRACKET))
      unread();
    if (withheld !== undefined) return;
    if (c === "[") bracket = c;
    else if (bracket === undefined) read(c);
    else {
      bracket += c;
      if (c === "]") closeBracket();
    }
  }
  /** The last character taken, in a bracket or not; and after a `]`, whether it closed a citation, and one that began its line. */
  let taken = "";
  let closed: "prose" | "cites" | "first" = "prose";

  return {
    push(piece) {
      let all = half + piece;
      half = "";
      if (/[\ud800-\udbff]$/.test(all)) {
        half = all.slice(-1);
        all = all.slice(0, -1);
      }
      for (const c of all) {
        if (withheld !== undefined) return;
        take(c);
      }
    },
    end(whole) {
      if (!whole && withheld !== "nothing_released") withheld = "cut";
      if (withheld === undefined && half !== "") take(half);
      if (withheld === undefined && bracket !== undefined) unread();
      if (withheld === undefined) settleInitial();
      if (withheld === undefined) endPiece(pause?.end ?? text.length);
      // A reply of nothing, or of nothing but marks, cites nothing.
      if (withheld === undefined && citedItems.size === 0) withheld = "uncited";
      return withheld === undefined
        ? { text: reply, withheld: null, cited: [...citedItems] }
        : { text: WITHHELD[withheld], withheld, cited: [] };
    },
  };
}
