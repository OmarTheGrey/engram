// Person content held out of distilled procedures (card TW42, ADR 0063
// decision 12, ADR 0046's amendment of 2026-12-08). A procedure distilled
// from a person's sessions may carry what the person said about themself or
// others (AntiSkillBench, 2608.03700, Table 1); once admitted it can be
// installed outside the plane as a skill file for another agent. Under
// `procedures.person_content`, card D3's admission refuses a procedural
// candidate of a person scope whose content holds an item of that scope.
//
// The measure is lexical and model-free. Each compared item, and the
// candidate, is read leaf by leaf (its text, or the string leaves of its
// structured content in the strict form's key order) and each leaf folded
// (card TW42's review fix pass, so that a laundering the reviewer measured no
// longer passes): NFKC, so fullwidth letters and ligatures read as their plain
// forms; common Cyrillic and Greek look-alikes mapped to the Latin letters
// they imitate (CONFUSABLE); lower case; nonspacing marks dropped, so an
// added accent reads as the bare letter; and format and default-ignorable
// characters (zero-width spaces and joiners, the soft hyphen) dropped. Then
// punctuation and symbols (Unicode P and S) are read two ways, as a space
// (the split reading: "Dana-Reyes" is two words) and as nothing (the joined
// reading: "re-funds" is one), and each reading split into words on
// whitespace. An item's containment is, under the reading that holds more,
// the share of its distinct word trigrams that the candidate also holds.
// Trigrams are taken within one leaf, so the labels of a twin fact (its facet
// and key) do not dilute its value; an item none of whose leaves has three
// words is shingled across its leaves instead, as one text. An item with no
// trigram under either reading is not compared.
//
// Only the person's own items are compared: not the candidate, not another
// procedure, not a retired item, and not an item of kind external that
// someone other than the person put there (a colleague's question, card TW16,
// which the person never said and which must not block their procedure).
// The candidate is refused when at least one item's containment is at or
// above the threshold. The reason names the threshold, the count and how many
// items were compared, never an item's id or content; the candidate is never
// rewritten (ADR 0039's "never a rewrite"). Pure.
import { normaliseContentStrict } from "../content-hash.ts";
import type { MemoryItem, Policy } from "../schema.ts";

/** The rule a refusal is recorded under. */
export const PERSON_CONTENT_ID = "engram/promote/person-content";

/** Words per shingle. */
export const SHINGLE = 3;

/**
 * Cyrillic and Greek letters that render like a Latin letter, mapped to it
 * (from Unicode's confusables.txt, the single-letter Latin targets of the
 * two scripts' common letters). Applied after NFKC and before lower-casing,
 * so either case of a look-alike reads as the Latin letter it imitates. A
 * Cyrillic or Greek text compared with another in the same script is mapped
 * alike on both sides, so it still matches itself.
 */
export const CONFUSABLE: Readonly<Record<string, string>> = {
  // Cyrillic, lower case.
  а: "a",
  е: "e",
  һ: "h",
  і: "i",
  ј: "j",
  ӏ: "l",
  о: "o",
  р: "p",
  ԛ: "q",
  ѕ: "s",
  с: "c",
  у: "y",
  ԝ: "w",
  х: "x",
  ԁ: "d",
  // Cyrillic, upper case.
  А: "A",
  В: "B",
  Е: "E",
  Һ: "H",
  І: "I",
  Ј: "J",
  К: "K",
  М: "M",
  Н: "H",
  О: "O",
  Р: "P",
  Ԛ: "Q",
  Ѕ: "S",
  Т: "T",
  С: "C",
  У: "Y",
  Ԝ: "W",
  Х: "X",
  // Greek, lower case.
  α: "a",
  ι: "i",
  ν: "v",
  ο: "o",
  ρ: "p",
  υ: "u",
  // Greek, upper case.
  Α: "A",
  Β: "B",
  Ε: "E",
  Ζ: "Z",
  Η: "H",
  Ι: "I",
  Κ: "K",
  Μ: "M",
  Ν: "N",
  Ο: "O",
  Ρ: "P",
  Τ: "T",
  Υ: "Y",
  Χ: "X",
};

const LOOKALIKE = new RegExp(`[${Object.keys(CONFUSABLE).join("")}]`, "gu");
/** Characters that render as nothing or only change another's form. */
const INVISIBLE = /[\p{Cf}\p{Default_Ignorable_Code_Point}ㅤᅟ]/gu;
const MARK = /\p{Mn}/gu;
const PUNCTUATION = /[\p{P}\p{S}]/gu;

/** One leaf folded: NFKC, look-alikes mapped, lower case, marks and invisible characters dropped. */
export function fold(text: string): string {
  return text
    .normalize("NFKC")
    .replace(LOOKALIKE, (c) => CONFUSABLE[c] ?? c)
    .toLowerCase()
    .normalize("NFKD")
    .replace(MARK, "")
    .replace(INVISIBLE, "")
    .normalize("NFKC");
}

/** The two readings of punctuation and symbols: a word break, or nothing. */
export type Reading = "split" | "joined";

/** String leaves of `value`, in key order for objects (the strict form's order). */
function leaves(value: unknown, out: string[]): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const v of value) leaves(v, out);
  else if (value !== null && typeof value === "object")
    for (const v of Object.values(value)) leaves(v, out);
  return out;
}

/** The words of each leaf of `content`, folded, under one reading of punctuation. */
export function leafWords(content: MemoryItem["content"], reading: Reading = "split"): string[][] {
  const form = normaliseContentStrict(content);
  const texts = form.startsWith("text:")
    ? [form.slice(5)]
    : leaves(JSON.parse(form.slice(5)) as unknown, []);
  return texts.map((s) =>
    fold(s)
      .replace(PUNCTUATION, reading === "split" ? " " : "")
      .split(/[\s\p{Z}]+/u)
      .filter((w) => w !== ""),
  );
}

/** The words of `content`, folded, every leaf in order: one list. */
export function overlapWords(content: MemoryItem["content"], reading: Reading = "split"): string[] {
  return leafWords(content, reading).flat();
}

const grams = (words: readonly string[], out: Set<string>): Set<string> => {
  for (let i = 0; i + SHINGLE <= words.length; i++) out.add(words.slice(i, i + SHINGLE).join(" "));
  return out;
};

/** An item's trigrams: within each leaf, or across its leaves when no leaf holds one. */
function itemGrams(content: MemoryItem["content"], reading: Reading): Set<string> {
  const byLeaf = leafWords(content, reading);
  const own = new Set<string>();
  for (const words of byLeaf) grams(words, own);
  return own.size > 0 ? own : grams(byLeaf.flat(), own);
}

/** A candidate's trigrams: within each leaf and across them, so either kind of item can be held. */
function candidateGrams(content: MemoryItem["content"], reading: Reading): Set<string> {
  const byLeaf = leafWords(content, reading);
  const theirs = new Set<string>();
  for (const words of byLeaf) grams(words, theirs);
  return grams(byLeaf.flat(), theirs);
}

/**
 * The share of `itemContent`'s distinct word trigrams that `candidate` also
 * holds, from 0 to 1, under the reading of punctuation that holds more; null
 * for an item with no trigram under either reading.
 */
export function containment(
  itemContent: MemoryItem["content"],
  candidate: MemoryItem["content"],
): number | null {
  let best: number | null = null;
  for (const reading of ["split", "joined"] as const) {
    const own = itemGrams(itemContent, reading);
    if (own.size === 0) continue;
    const theirs = candidateGrams(candidate, reading);
    let held = 0;
    for (const g of own) if (theirs.has(g)) held++;
    const share = held / own.size;
    if (best === null || share > best) best = share;
  }
  return best;
}

/**
 * Whether `other` is one of the person's own items the check compares a
 * candidate of `scope` with: in that scope, not the candidate, not
 * procedural, not retired, and not external content someone other than the
 * person put there (card TW16's questions among it).
 */
export function comparedWith(candidate: MemoryItem, other: MemoryItem): boolean {
  if (other.id === candidate.id || other.scope !== candidate.scope) return false;
  if (other.class === "procedural" || other.status === "retired") return false;
  return !(other.provenance.kind === "external" && other.provenance.actor !== candidate.scope);
}

/**
 * Why `item` may not be admitted under `procedures.person_content`, given
 * the items the plane holds (`items`: any items; only those `comparedWith`
 * admits are compared); null when the option is absent, the item is not a
 * procedural candidate of a person scope, or no compared item reaches the
 * threshold.
 */
export function personContentProblem(
  policy: Policy,
  item: MemoryItem,
  items: readonly MemoryItem[],
): { policy_id: string; reason: string } | null {
  const option = policy.procedures?.person_content;
  if (option === undefined) return null;
  if (item.class !== "procedural" || item.status !== "candidate") return null;
  if (!item.scope.startsWith("person:")) return null;
  let compared = 0;
  let count = 0;
  for (const other of items) {
    if (!comparedWith(item, other)) continue;
    const c = containment(other.content, item.content);
    if (c === null) continue;
    compared++;
    if (c >= option.threshold) count++;
  }
  if (count === 0) return null;
  return {
    policy_id: PERSON_CONTENT_ID,
    reason: `not admitted: the procedure holds ${count} of the ${compared} other item${compared === 1 ? "" : "s"} of ${item.scope} it was compared with at or above the threshold ${option.threshold} (procedures.person_content: the share of an item's word trigrams, read with case, width, look-alike letters, accents, invisible characters and punctuation folded, that the procedure also holds); it stays a candidate, unchanged`,
  };
}
