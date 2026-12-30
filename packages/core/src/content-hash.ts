// The normalised content hash (ADR 0018's exact-duplicate rule). One helper,
// used wherever two items are "the same content": the retired-content gate
// (card E2.4, ADR 0025), confirmations for promotion (card E2.5, ADR 0026)
// and the exact form of the duplicate lint (card L1). It compares content
// only: callers compare scope, class or anything else themselves.
//
// Normal form: text is NFKC-normalised, stripped of default-ignorable code
// points (they render as nothing), NFKC-normalised again, lower-cased, with every run of
// whitespace collapsed to one space and the ends trimmed, prefixed `text:`.
// Structured content (a JSON object, procedural content included) is
// canonical JSON, keys sorted at every depth, every string value normalised
// as text is (keys are kept as written; array order is content), prefixed
// `json:`, so text never collides with an object that prints the same.
import { createHash } from "node:crypto";
import type { MemoryItem } from "./schema.ts";
import { CONTENT_NESTING_MAX, nestedDeeper } from "./text.ts";

/**
 * Default-ignorable code points render as nothing: zero-width spaces and
 * joiners, the soft hyphen, the byte order mark, variation selectors, the
 * combining grapheme joiner, the Hangul fillers (U+3164 and U+115F, listed
 * explicitly as well) and the like, so text differing only by them reads the
 * same (review findings P4-7 and P4-14).
 */
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\u3164\u115F]/gu;

/** NFKC runs again after stripping, so a mark stranded by a stripped character composes. */
const normaliseText = (s: string) =>
  s
    .normalize("NFKC")
    .replace(INVISIBLE, "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/**
 * `value` with its keys sorted at every depth and every string value read by
 * `text`: the walk of the three forms below. Content nested deeper than the
 * write gate takes, which an older log or a store may hold (card GV72), is
 * walked without recursion, so its form does not depend on how much stack is
 * left; the two walks give the same value.
 */
function canonicalBy(text: (s: string) => string): (value: unknown) => unknown {
  const walk = (value: unknown): unknown => {
    if (typeof value === "string") return text(value);
    if (Array.isArray(value)) return value.map(walk);
    if (value !== null && typeof value === "object")
      return Object.fromEntries(sorted(value).map(([k, v]) => [k, walk(v)]));
    return value;
  };
  return (value) =>
    nestedDeeper(value, CONTENT_NESTING_MAX) ? walkedFlat(value, text) : walk(value);
}

const sorted = (value: object): [string, unknown][] =>
  Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

function walkedFlat(value: unknown, text: (s: string) => string): unknown {
  const root: unknown[] = [];
  const left: [
    holder: unknown[] | Record<string, unknown>,
    key: string | number,
    value: unknown,
  ][] = [[root, 0, value]];
  for (let next = left.pop(); next !== undefined; next = left.pop()) {
    const [holder, key, v] = next;
    let out: unknown = v;
    if (typeof v === "string") out = text(v);
    else if (Array.isArray(v)) {
      const list: unknown[] = new Array(v.length);
      for (const [i, x] of v.entries()) left.push([list, i, x]);
      out = list;
    } else if (v !== null && typeof v === "object") {
      const entries = sorted(v);
      // Every key first, in order, so the values may come in any.
      const record = Object.fromEntries(entries.map(([k]) => [k, null as unknown]));
      for (const [k, x] of entries) left.push([record, k, x]);
      out = record;
    }
    (holder as Record<string | number, unknown>)[key] = out;
  }
  return root[0];
}

const canonical = canonicalBy(normaliseText);

/** The normal form of an item's content; two contents are the same exactly when these are equal. */
export function normaliseContent(content: MemoryItem["content"]): string {
  return typeof content === "string"
    ? `text:${normaliseText(content)}`
    : `json:${JSON.stringify(canonical(content))}`;
}

/** `sha256:<hex>` of the normal form of `content`. */
export function contentHash(content: MemoryItem["content"]): string {
  return `sha256:${createHash("sha256").update(normaliseContent(content)).digest("hex")}`;
}

// Two forms, named for what they do (review finding P5-12). The merging form
// above (NFKC and case folding: "10²" is "102", "US" is "us") is right where
// merging is the safe direction: the retired-content rule, which then blocks
// more. The strict form is right where not merging is safe: confirmations
// and the duplicate check of a promotion, where two texts that differ in
// case or compatibility form must not corroborate each other. It only
// collapses whitespace: format and default-ignorable characters stay, so a
// confirmation matches exactly what its writer wrote, and content carrying a
// hidden payload never matches plain restatements (review finding P5-14;
// promotion also refuses such content outright). It never runs NFKC.

/** The merging normal form (the one `normaliseContent` gives). */
export const normaliseContentMerging = normaliseContent;
/** `sha256:<hex>` of the merging normal form (the one `contentHash` gives). */
export const mergingContentHash = contentHash;

const strictText = (s: string) => s.replace(/\s+/g, " ").trim();

const strictCanonical = canonicalBy(strictText);

/** The strict normal form: whitespace collapsed, nothing else; no NFKC, no case folding, nothing dropped. */
export function normaliseContentStrict(content: MemoryItem["content"]): string {
  return typeof content === "string"
    ? `text:${strictText(content)}`
    : `json:${JSON.stringify(strictCanonical(content))}`;
}

/**
 * A content as the strict form reads it: every string with its whitespace
 * collapsed (card GV59d2). Its merging hash is that of any content equal to
 * it under the strict form, but one that holds a byte order mark: U+FEFF is
 * whitespace to the strict form and nothing to the merging one.
 */
export const strictContent = (content: MemoryItem["content"]): MemoryItem["content"] =>
  strictCanonical(content) as MemoryItem["content"];

/** `sha256:<hex>` of the strict normal form. */
export function strictContentHash(content: MemoryItem["content"]): string {
  return `sha256:${createHash("sha256").update(normaliseContentStrict(content)).digest("hex")}`;
}

// A third form, the words form (card TW61's review fix pass): the merging
// form with every punctuation mark (Unicode general category P: full stops,
// commas, quotes, dashes, brackets and the like) read as a space, so a
// trailing period or an added comma does not make new words. It is a form of
// its own, not a change to the merging form, because the merging form decides
// the retired-content rule, confirmations and the duplicate lint, whose
// registered decisions must not move. It is used only where merging lowers a
// provenance kind and never raises one: the content floor of Plane.write
// (plane/write.ts) and the read side's origin of content (plane/origins.ts).
// What still counts as new words: any change of a letter, a digit or a symbol
// (currency, mathematical and other signs, category S, are words here), of
// word order, or of where words break; "10.5" and "105" read alike here,
// which only ever keeps the lower kind.

const PUNCTUATION = /\p{P}+/gu;

const wordsText = (s: string) =>
  normaliseText(s).replace(PUNCTUATION, " ").replace(/\s+/g, " ").trim();

const wordsCanonical = canonicalBy(wordsText);

/** The words normal form: the merging form, punctuation read as space (keys kept as written). */
export function normaliseContentWords(content: MemoryItem["content"]): string {
  return typeof content === "string"
    ? `text:${wordsText(content)}`
    : `json:${JSON.stringify(wordsCanonical(content))}`;
}

/** `sha256:<hex>` of the words normal form. */
export function wordsContentHash(content: MemoryItem["content"]): string {
  return `sha256:${createHash("sha256").update(normaliseContentWords(content)).digest("hex")}`;
}
