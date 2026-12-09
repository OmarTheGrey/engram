// The citation check of a twin's prose (card TW17; ADR 0063, decision 7):
// pure, deciding whether prose a model composed from an ask's evidence (card
// TW13's packet) may be given as the twin's answer. Every cited id must be in
// the evidence; a sentence no cited item supports is marked as inference; and
// an answer with no sentence outside an inference mark that cites the
// evidence is the one refusal (ADR 0063, decision 8). It proves only that the
// citations are in the evidence, never that a sentence says what its item
// says: prose can still leak by inference (docs/readings/litreview/
// 2610.34640-inferpriv.md), which is why evidence stays the default answer.
//
// The rules are card TW15's (packages/tag/src/twin.ts, twinProseAnswer), held
// here in core so every surface that records or relays an answer (the pi
// extension, POST /twin/answer and its MCP tool) decides with one function:
// the text is made plain first (NFKC, format characters dropped), a citation
// is a bracketed item id written inline, the reply's own citations list
// counts for nothing by itself, and the inference mark is `[inference]`.
// Text this check passes renders under TW15's function to the same outcome,
// since every citation left in it is an exact evidence id.
//
// Ported from garrytan/gbrain, src/core/think/cite-render.ts, at
// c880fe22b1d0d6b47925e1b9695d1d14b746bd6f (MIT, Copyright (c) 2026 Garry
// Tan; LICENSE read at the commit, NOTICE carries it), in our own words: the
// fallback scan of inline markers when a model's structured citations and its
// prose disagree, matched after normalising case, each marker read once in
// order, and a warning (never a failure) for every id the structured list
// and the inline markers do not share (CITATIONS_INLINE_NOT_IN_STRUCTURED,
// CITATIONS_STRUCTURED_NOT_INLINE there). Added here, as card TW17 asks: a
// loosely written citation (an id in another case, a partial id, a quoted
// title) is recovered to an evidence id only when exactly one evidence item
// matches it; an ambiguous or unknown one is uncited and removed, and the
// answer is decided on what remains.
import type { TwinEvidence, TwinEvidenceItem } from "../plane/twin.ts";

/** The mark a sentence no cited item supports begins with (card TW15's INFERENCE_MARK). */
export const CITATION_INFERENCE_MARK = "[inference]";
const MARK_WORD = CITATION_INFERENCE_MARK.slice(1, -1);

/** How a loosely written citation was recovered to an evidence id. */
export type Recovery = "case" | "partial" | "title";

/** One loosely written citation recovered to an evidence id. */
export interface RecoveredCitation {
  /** The citation as the model wrote it, made plain. */
  written: string;
  item_id: string;
  how: Recovery;
}

/** One citation the check removed: no evidence item matches it, or more than one does. */
export interface UncitedCitation {
  written: string;
  why: "unknown" | "ambiguous";
}

/** The check's decision on one answer. */
export interface CitationCheck {
  /** `answer`: some sentence outside an inference mark cites the evidence; else the one refusal. */
  outcome: "answer" | "refusal";
  /**
   * The answer made plain, each recovered citation written as its exact
   * `[<item_id>]`, each uncited one removed, and each sentence citing no
   * evidence item begun with the inference mark: the text a renderer labels.
   */
  text: string;
  /** The evidence items it cites, each once, in the evidence's rank order. */
  cited_item_ids: string[];
  recovered: RecoveredCitation[];
  uncited: UncitedCitation[];
  /** The sentences marked as inference, without the mark. */
  inference: string[];
  /** Where the reply's citations list and its inline citations differ (GBrain's warnings); never a failure. */
  warnings: string[];
  /** One line saying why. */
  reason: string;
}

/** What the check reads of an ask's evidence. */
export type CitationEvidence = Pick<TwinEvidence, "outcome"> & {
  items: readonly Pick<TwinEvidenceItem, "item_id" | "content" | "fact">[];
};

/** A bracketed group, with the one space before it (removed with it). */
const MARKER = /(\s?)\[([^[\]\n]{1,800})\]/g;
/** What an item id looks like (card TW15's), so a bracketed word such as `[sic]` is left alone. */
const ID_SHAPED = /^[A-Za-z0-9][A-Za-z0-9_:.-]{7,199}$/;
/** A fragment of an id: hexadecimal digits and dashes, at least eight digits once dashes are dropped. */
const FRAGMENT = /^[0-9a-f-]+$/;
const FRAGMENT_MIN = 8;
/** The shortest quoted phrase matched against an item's words. */
const PHRASE_MIN = 4;
/** Where one sentence ends: after . ! or ?, before anything but a citation of the same sentence. */
const SENTENCE_END = new RegExp(`(?<=[.!?])\\s+(?!\\[(?!${MARK_WORD}\\]))`);
/** The words a model may put before an id inside its bracket. */
const ID_LEAD = /^(?:item|id|ref|source)\s*[:#]?\s*|^#\s*/i;
/** A phrase in quotes, straight or curly, single or double, or guillemets. */
const QUOTED = /^["'“”‘’«»`](.+)["'“”‘’«»`]$/s;

/**
 * A model's text made plain before anything reads it: NFKC folds fullwidth
 * brackets, letters and digits into their plain forms, and every format
 * character (zero-width spaces and joiners, bidi controls such as U+202E) is
 * dropped, so no disguise makes a citation lookalike or reorders the text.
 */
export const plainCitationText = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/\p{Cf}+/gu, "")
    .replaceAll("\r\n", "\n")
    .trim();

/** Lower case, spaces collapsed: how a title or a phrase is compared. */
const folded = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

const contentWords = (c: TwinEvidenceItem["content"]) =>
  folded(typeof c === "string" ? c : JSON.stringify(c));

/** What one part of a bracket resolves to. */
type Resolved =
  | { kind: "none" }
  | { kind: "id"; item_id: string; how: Recovery | "exact" }
  | { kind: "uncited"; why: UncitedCitation["why"] };

/** The one id among `matches`, or the uncited reason when there are none or several. */
function single(matches: readonly string[], how: Recovery): Resolved {
  const one = [...new Set(matches)];
  if (one.length === 1) return { kind: "id", item_id: one[0] as string, how };
  return { kind: "uncited", why: one.length === 0 ? "unknown" : "ambiguous" };
}

/** A quoted or plain title matched against the evidence's fact keys, then (quoted only) its words. */
function byTitle(phrase: string, evidence: CitationEvidence, quoted: boolean): Resolved {
  const p = folded(phrase);
  const keys = evidence.items.filter((i) => i.fact !== null && folded(i.fact.key) === p);
  if (keys.length > 0)
    return single(
      keys.map((i) => i.item_id),
      "title",
    );
  // An unquoted bracket of words that names no fact is prose, not a citation (`[sic]`).
  if (!quoted) return { kind: "none" };
  if (p.length < PHRASE_MIN) return { kind: "uncited", why: "unknown" };
  return single(
    evidence.items.filter((i) => contentWords(i.content).includes(p)).map((i) => i.item_id),
    "title",
  );
}

/** An id-shaped part: exact, in another case, or a fragment of exactly one evidence id. */
function byId(part: string, evidence: CitationEvidence): Resolved {
  const ids = evidence.items.map((i) => i.item_id);
  if (ids.includes(part)) return { kind: "id", item_id: part, how: "exact" };
  const lower = part.toLowerCase();
  const cased = ids.filter((id) => id.toLowerCase() === lower);
  if (cased.length > 0) return single(cased, "case");
  const bare = lower.replaceAll("-", "");
  if (FRAGMENT.test(lower) && bare.length >= FRAGMENT_MIN)
    return single(
      ids.filter((id) => {
        const l = id.toLowerCase();
        return l.includes(lower) || l.replaceAll("-", "").includes(bare);
      }),
      "partial",
    );
  return { kind: "uncited", why: "unknown" };
}

/** What one part of a bracket resolves to, as written. */
function resolvePart(written: string, evidence: CitationEvidence): Resolved {
  const quoted = QUOTED.exec(written);
  if (quoted) return byTitle(quoted[1] as string, evidence, true);
  const part = written.replace(ID_LEAD, "").trim();
  if (ID_SHAPED.test(part)) return byId(part, evidence);
  return byTitle(part, evidence, false);
}

/** The parts of a bracket: split on commas and semicolons, and on spaces between ids. */
function partsOf(inner: string): string[] {
  return inner
    .split(/\s*[,;]\s*/)
    .map((p) => p.trim())
    .filter((p) => p !== "")
    .flatMap((p) => {
      const words = p.split(/\s+/);
      return words.length > 1 && words.every((w) => ID_SHAPED.test(w)) ? words : [p];
    });
}

/**
 * The text with every citation resolved: a bracket naming ids becomes one
 * `[<id>]` per evidence id it names, in order, or is removed (with the space
 * before it) when it names none; a bracket that is no citation is left.
 */
function resolveCitations(
  text: string,
  evidence: CitationEvidence,
): { text: string; recovered: RecoveredCitation[]; uncited: UncitedCitation[] } {
  const recovered: RecoveredCitation[] = [];
  const uncited: UncitedCitation[] = [];
  const out = text.replace(MARKER, (whole: string, lead: string, inner: string) => {
    if (inner.trim() === MARK_WORD) return whole;
    const kept: string[] = [];
    let attempted = false;
    for (const written of partsOf(inner)) {
      const r = resolvePart(written, evidence);
      if (r.kind === "none") continue;
      attempted = true;
      if (r.kind === "uncited") {
        uncited.push({ written, why: r.why });
        continue;
      }
      if (r.how !== "exact") recovered.push({ written, item_id: r.item_id, how: r.how });
      if (!kept.includes(r.item_id)) kept.push(r.item_id);
    }
    if (!attempted) return whole;
    return kept.length === 0 ? "" : `${lead}${kept.map((id) => `[${id}]`).join(" ")}`;
  });
  return { text: out, recovered, uncited };
}

/** The ids a text cites as exact `[<id>]` brackets, each once, in the order written. */
export function citationIds(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(MARKER)) {
    const parts = partsOf(m[2] as string);
    if (!parts.every((p) => ID_SHAPED.test(p))) continue;
    for (const p of parts) if (!out.includes(p)) out.push(p);
  }
  return out;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * The citation check of `answer` against `evidence` (see the module
 * comment). `structured` is the reply's own citations list, if it gave one:
 * it decides nothing, and where it differs from the inline citations each
 * difference is a warning.
 */
export function checkCitations(
  evidence: CitationEvidence,
  answer: string,
  structured?: readonly string[],
): CitationCheck {
  const resolved = resolveCitations(plainCitationText(answer), evidence);
  const known = new Set(evidence.items.map((i) => i.item_id));
  const inference: string[] = [];
  const cited = new Set<string>();
  let grounded = false;
  const text = resolved.text
    .split("\n")
    .map((line) =>
      line
        .split(SENTENCE_END)
        .map((sentence) => {
          const s = sentence.trim();
          if (s === "") return sentence;
          const ids = citationIds(s).filter((id) => known.has(id));
          for (const id of ids) cited.add(id);
          if (s.startsWith(CITATION_INFERENCE_MARK)) {
            inference.push(s.slice(CITATION_INFERENCE_MARK.length).trim());
            return s;
          }
          if (ids.length > 0) {
            grounded = true;
            return s;
          }
          inference.push(s);
          return `${CITATION_INFERENCE_MARK} ${s}`;
        })
        .join(" "),
    )
    .join("\n")
    .trim();
  const order = evidence.items.map((i) => i.item_id).filter((id) => cited.has(id));
  const warnings: string[] = [];
  if (structured !== undefined) {
    const listed = new Set(structured.map((s) => plainCitationText(s)));
    for (const id of order) if (!listed.has(id)) warnings.push(`INLINE_NOT_IN_STRUCTURED:${id}`);
    for (const id of listed) if (!cited.has(id)) warnings.push(`STRUCTURED_NOT_INLINE:${id}`);
  }
  const refused = evidence.outcome !== "evidence" || evidence.items.length === 0;
  const outcome = !refused && grounded ? "answer" : "refusal";
  const unrecovered =
    resolved.uncited.length === 0
      ? ""
      : ` (${plural(resolved.uncited.length, "citation")} not in the evidence or matching more than one item, removed)`;
  const reason = refused
    ? "the ask returned no evidence, so the answer is the one refusal"
    : outcome === "answer"
      ? `the answer cites ${plural(order.length, "item")} of the evidence; ${plural(inference.length, "sentence")} no cited item supports ${inference.length === 1 ? "is" : "are"} marked as inference${unrecovered}`
      : `the answer cites nothing in the evidence outside an inference mark${unrecovered}, so it is the one refusal`;
  return {
    outcome,
    text,
    cited_item_ids: refused ? [] : order,
    recovered: resolved.recovered,
    uncited: resolved.uncited,
    inference,
    warnings,
    reason,
  };
}
