// Every opener of the memory tag in a text, and the text with them defused
// (card GV63), in work that grows with the text's length and nothing else.
// The patterns this replaces looked ahead over a run of spaces from each
// place the run could be split, so `<` and tens of thousands of spaces in one
// message held the process for seconds, everyone's requests with it. This
// reads backwards: every opener ends in the word `engram`, so each such word
// is looked at once, with the spaces, the slash and the opening character
// before it, and no character is before two of them.
//
// The output is the patterns', character for character, since the registered
// conditions' prompts are made with it (test/openers.test.ts keeps them as
// the oracle).

/** What a scan did, counted: a test bounds it by the text's length, never by a clock. */
export interface Steps {
  n: number;
}

/** What counts as an opener. */
export interface OpenerOptions {
  /** Also `<` written as its numeric character reference: `&#60;`, `&#x3c;`, zeros allowed. */
  references: boolean;
}

/** The word every opener ends in; no two of them overlap. */
const WORD = /engram/gi;
/** `<` and the characters read as one. */
const HEADS = new Set("<\uff1c\ufe64\u2039\u3008\u27e8\u2329");
/** A space, or a character that shows as nothing. */
const BLANK = /[\s\u00ad\u200b-\u200f\u2060\ufeff]/;

/** An opener: where it begins, how long its first character is as written, and where its word ends. */
interface Opener {
  at: number;
  length: number;
  end: number;
}

/** Where a reference to `<` that ends at `end` begins, or -1. */
function reference(text: string, end: number, floor: number, steps: Steps): number {
  const tail = text.slice(Math.max(floor, end - 3), end).toLowerCase();
  if (tail !== "60;" && tail !== "3c;") return -1;
  let i = end - 3;
  while (i > floor && text[i - 1] === "0") {
    i--;
    steps.n++;
  }
  if (tail === "3c;") {
    if (i <= floor || text[i - 1]?.toLowerCase() !== "x") return -1;
    i--;
  }
  return i - 2 >= floor && text[i - 1] === "#" && text[i - 2] === "&" ? i - 2 : -1;
}

/** Every opener of `text`, in order: a head, blanks, at most one `/`, blanks, the word. */
function* openers(text: string, options: OpenerOptions, steps: Steps): Generator<Opener> {
  /** Where the word before ended: nothing before it belongs to this one. */
  let floor = 0;
  for (const word of text.matchAll(WORD)) {
    const end = word.index + word[0].length;
    let i = word.index;
    const blanks = () => {
      while (i > floor && BLANK.test(text[i - 1] as string)) {
        i--;
        steps.n++;
      }
    };
    blanks();
    if (i > floor && text[i - 1] === "/") {
      i--;
      blanks();
    }
    steps.n++;
    if (i > floor && HEADS.has(text[i - 1] as string)) yield { at: i - 1, length: 1, end };
    else if (options.references) {
      const at = reference(text, i, floor, steps);
      if (at >= 0) yield { at, length: i - at, end };
    }
    floor = end;
  }
}

/**
 * `texts`, which a model reads as one, with every opener defused, one that
 * begins in one text and ends in another included: its first character
 * becomes `&lt;`, or `&amp;` for the `&` of a reference whose word is in a
 * later text. As many texts as were given.
 */
export function defused(
  texts: readonly string[],
  options: OpenerOptions,
  steps: Steps = { n: 0 },
): string[] {
  const whole = texts.length === 1 ? (texts[0] as string) : texts.join("");
  const out: string[] = [];
  /** The text being written, and where in `whole` it starts. */
  let part = 0;
  let start = 0;
  /** What of it is written, and up to where. */
  let written = "";
  let from = 0;
  const partEnd = () => start + (texts[part] as string).length;
  const close = () => {
    const end = partEnd();
    out.push(from === start ? (texts[part] as string) : written + whole.slice(from, end));
    part++;
    start = end;
    from = end;
    written = "";
    steps.n++;
  };
  for (const o of openers(whole, options, steps)) {
    while (o.at >= partEnd()) close();
    const split = o.end > partEnd() && o.length > 1;
    written += whole.slice(from, o.at) + (split ? "&amp;" : "&lt;");
    from = o.at + (split ? 1 : o.length);
  }
  while (part < texts.length) close();
  return out;
}
