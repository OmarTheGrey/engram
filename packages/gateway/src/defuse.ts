// The memory tag's openers defused in a caller's request (card GV36), in time
// that grows with its length and nothing else. packages/tag's own functions
// give the same output, and their patterns look ahead over a run of spaces
// from each place it could be split, so a message of `<` and tens of
// thousands of spaces held the process for seconds, everyone's requests with
// it. This reads backwards instead: every opener ends in the word `engram`,
// so each such word is looked at once, with the spaces, the slash and the
// opening character before it, and no character is before two of them.
//
// The output is neutraliseEntities' for one text and neutraliseAcross' for a
// run of texts a model reads as one, but that an opener split between two
// texts is found however far apart its ends are, where that one looks 64
// characters on (test/defuse.test.ts holds both equal on generated input).

/** What a scan did, counted: a test bounds it by the input's length, never by a clock. */
export interface Steps {
  n: number;
}

const WORD = "engram";
/** `<` and the characters read as one (packages/tag/src/tag.ts TAG_OPENER). */
const OPENERS = new Set("<\uff1c\ufe64\u2039\u3008\u27e8\u2329");
const BLANK = /[\s\u00ad\u200b-\u200f\u2060\ufeff]/;

/** An opener found: where its first character is, how long that is written, and where the word ends. */
interface Opener {
  at: number;
  length: number;
  end: number;
}

/** Where a `<` written as a character reference ending at `end` begins, or -1: `&#60;`, `&#x3c;`, zeros allowed. */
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

/** Every opener of `text`, in order. */
function* openers(text: string, steps: Steps): Generator<Opener> {
  // Only ASCII letters fold here, so every offset is the text's own.
  const lower = text.replace(/[A-Z]/g, (c) => c.toLowerCase());
  let floor = 0;
  for (let word = lower.indexOf(WORD); word >= 0; word = lower.indexOf(WORD, word + 1)) {
    const end = word + WORD.length;
    let i = word;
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
    if (i > floor && OPENERS.has(text[i - 1] as string)) yield { at: i - 1, length: 1, end };
    else {
      const at = reference(text, i, floor, steps);
      if (at >= 0) yield { at, length: i - at, end };
    }
    floor = end;
  }
}

/**
 * `texts`, which a model reads as one, with every opener of the memory tag
 * defused, one that begins in one text and ends in another included: its
 * first character becomes `&lt;`, or `&amp;` for the `&` of a reference
 * whose word is in a later text. As many texts as were given, each the same
 * string when nothing in it changed.
 */
export function defuse(texts: readonly string[], steps: Steps = { n: 0 }): string[] {
  const whole = texts.length === 1 ? (texts[0] as string) : texts.join("");
  const out: string[] = [];
  let part = 0;
  let start = 0;
  /** What of the current text is written, and up to where. */
  let written = "";
  let from = 0;
  const partEnd = () => start + (texts[part] as string).length;
  const close = () => {
    const text = texts[part] as string;
    out.push(written === "" ? text.slice(from - start) : written + whole.slice(from, partEnd()));
    start += text.length;
    part++;
    from = start;
    written = "";
    steps.n++;
  };
  for (const o of openers(whole, steps)) {
    while (o.at >= partEnd()) close();
    const split = o.end > partEnd();
    written += whole.slice(from, o.at);
    if (split && o.length > 1) {
      written += "&amp;";
      from = o.at + 1;
    } else {
      written += "&lt;";
      from = o.at + o.length;
    }
  }
  while (part < texts.length) close();
  return out;
}
