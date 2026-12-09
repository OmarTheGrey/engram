// The text a guard rule reads when it asks for the fold (card TW47's review,
// after card TW22's redactor, packages/ingest/src/redact.ts, which now reuses
// it): NFKC per character, every format character (`\p{Cf}`: zero-width
// joiners and spaces, the soft hyphen, direction marks) taken out, and every
// decimal digit of any script (`\p{Nd}`: Arabic-Indic, Devanagari,
// fullwidth) read as its ASCII digit. NFKC also reads a no-break space, a
// narrow no-break space and a figure space as a space, and a fullwidth stop
// or hyphen as its ASCII one. Each code unit of the folded text keeps the
// span of the original it came from, so a finding is reported, and its
// overlaps resolved, in the text as written.

/** A text as a folding rule reads it, and for each of its code units the span it came from in the original. */
export interface FoldedText {
  text: string;
  /** For each code unit of `text`, where its character starts in the original. */
  from: readonly number[];
  /** For each code unit of `text`, where its character ends in the original. */
  to: readonly number[];
}

const FORMAT = /^\p{Cf}$/u;
const DIGIT = /^\p{Nd}$/u;
/** Whether every code unit is ASCII: NFKC leaves such a text, and it holds no format character and no other script's digit. */
const isAscii = (text: string) => {
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) > 0x7f) return false;
  return true;
};

/** A decimal digit's value: its place in its script's run of ten (Unicode keeps each run contiguous). */
function digitValue(cp: number): string {
  let start = cp;
  while (start > 0 && DIGIT.test(String.fromCodePoint(start - 1))) start--;
  return String((cp - start) % 10);
}

/** `text` folded as the module comment says; an ASCII text is its own fold, each unit its own span. */
export function foldText(text: string): FoldedText {
  if (isAscii(text)) {
    const from = Array.from({ length: text.length }, (_, i) => i);
    return { text, from, to: from.map((i) => i + 1) };
  }
  let out = "";
  const from: number[] = [];
  const to: number[] = [];
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i) as number;
    const width = cp > 0xffff ? 2 : 1;
    const ch = text.slice(i, i + width);
    if (!FORMAT.test(ch)) {
      const n = [...ch.normalize("NFKC")]
        .map((c) => (DIGIT.test(c) ? digitValue(c.codePointAt(0) as number) : c))
        .join("");
      for (let k = 0; k < n.length; k++) {
        from.push(i);
        to.push(i + width);
      }
      out += n;
    }
    i += width;
  }
  return { text: out, from, to };
}
