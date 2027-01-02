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
//
// Card TW17's review fix pass: a reply's gaps and conflict notes are held to
// the same rule (checkReply): a gap is kept only when it cites the evidence
// or is phrased in the words of the question, a conflict only when its note
// cites the evidence and every item it names is in it; every control
// character but newline and tab is dropped; a bracket that looks like an id
// in another alphabet is uncited; an unknown id-shaped word of letters falls
// back to a fact's title; and prose that says the person reviewed it, which
// only card TW15's label may say, is the refusal wherever it stands.
import { questionTerms, type TwinEvidence, type TwinEvidenceItem } from "../plane/twin.ts";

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
  /** The reply's gaps that passed (checkReply): each citing the evidence or in the words of the question. */
  gaps: string[];
  /** The reply's conflicts that passed (checkReply): each naming only evidence items, its note citing one. */
  conflicts: { item_ids: string[]; note: string }[];
  /** How many of the reply's gaps and conflicts were dropped. */
  dropped: { gaps: number; conflicts: number };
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
/** An id's shape in any alphabet: a bracket so shaped that is not ASCII is a lookalike, never a citation. */
const LOOKALIKE = /^[\p{L}\p{N}][\p{L}\p{N}_:.-]{7,199}$/u;
/** A word of letters only: an unknown one falls back to a fact's title. */
const WORD = /^[A-Za-z][A-Za-z_:.-]*$/;
/**
 * Prose saying the person reviewed or approved the answer: only card TW15's
 * label may say that, and only after the person's own review (card TW18).
 */
export function claimsReview(text: string): boolean {
  if (HAD_REVIEWED.test(text)) return true;
  // Once through the text (card GV66): "reviewed it", then "before" with no
  // sentence's end between them. A pattern for the whole of it read on to the
  // sentence's end from each "reviewed it".
  let claiming = false;
  for (const [part] of text.matchAll(REVIEW_PART)) {
    if (part.length === 1) claiming = false;
    else if (!/^[bp]/i.test(part)) claiming = true;
    else if (claiming) return true;
  }
  return false;
}
/** "has reviewed it", a claim by itself. */
const HAD_REVIEWED = /\b(?:has|have|had)\s+(?:reviewed|approved)\s+(?:it|this)\b/i;
/** A sentence's end, or one of the two halves of a claim. */
const REVIEW_PART =
  /[.!?\n]|\b(?:before|prior to)\b|\b(?:reviewed|approved)\s+(?:it|this|the answer)\b/gi;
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
    // Every control character but newline and tab (the review's finding 3): no terminal escape survives.
    .replace(/[^\P{Cc}\n\t]/gu, "")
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

/** What the check has read of one evidence, so a reply of many citations folds each item's words once (card GV66). */
interface Read {
  /** The items as they were read: one whose content is another is read again. */
  items: readonly CitationEvidence["items"][number][];
  contents: readonly unknown[];
  words: (string | undefined)[];
  /** What each quoted phrase resolved to. */
  phrases: Map<string, Resolved>;
}
const reads = new WeakMap<CitationEvidence, Read>();

function readOf(evidence: CitationEvidence): Read {
  const held = reads.get(evidence);
  if (
    held !== undefined &&
    held.items.length === evidence.items.length &&
    evidence.items.every((i, k) => i === held.items[k] && i.content === held.contents[k])
  )
    return held;
  const fresh: Read = {
    items: [...evidence.items],
    contents: evidence.items.map((i) => i.content),
    words: [],
    phrases: new Map(),
  };
  reads.set(evidence, fresh);
  return fresh;
}

/** A quoted phrase matched against the items' words: each phrase once, and each item's words folded once. */
function byPhrase(p: string, evidence: CitationEvidence): Resolved {
  const read = readOf(evidence);
  let r = read.phrases.get(p);
  if (r === undefined) {
    r = single(
      evidence.items
        .filter((i, k) => {
          read.words[k] ??= contentWords(i.content);
          return (read.words[k] as string).includes(p);
        })
        .map((i) => i.item_id),
      "title",
    );
    read.phrases.set(p, r);
  }
  return r;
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
  return byPhrase(p, evidence);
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
  if (ID_SHAPED.test(part)) {
    const r = byId(part, evidence);
    // A word of letters that names no id may name a fact (the review's finding 5).
    if (r.kind === "uncited" && r.why === "unknown" && WORD.test(part))
      return byTitle(part, evidence, false);
    return r;
  }
  // An id's shape in another alphabet is a lookalike (the review's finding 4).
  if (LOOKALIKE.test(part) && /\P{ASCII}/u.test(part) && /\p{N}/u.test(part))
    return { kind: "uncited", why: "unknown" };
  return byTitle(part, evidence, false);
}

/** The parts of a bracket: split on commas and semicolons, and on spaces between ids. */
function partsOf(inner: string): string[] {
  return inner
    .split(/[,;]/)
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
  const out = new Set<string>();
  for (const m of text.matchAll(MARKER)) {
    const parts = partsOf(m[2] as string);
    if (!parts.every((p) => ID_SHAPED.test(p))) continue;
    for (const p of parts) out.add(p);
  }
  return [...out];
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
  // Prose that claims the person's review contradicts the label (the review's finding 6).
  const claimed = claimsReview(text);
  if (claimed) warnings.push("REVIEW_CLAIMED");
  const refused = evidence.outcome !== "evidence" || evidence.items.length === 0;
  const outcome = !refused && grounded && !claimed ? "answer" : "refusal";
  const unrecovered =
    resolved.uncited.length === 0
      ? ""
      : ` (${plural(resolved.uncited.length, "citation")} not in the evidence or matching more than one item, removed)`;
  const reason = refused
    ? "the ask returned no evidence, so the answer is the one refusal"
    : claimed
      ? "the prose says the person reviewed it, which only the label may say and only after the person's own review, so it is the one refusal"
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
    gaps: [],
    conflicts: [],
    dropped: { gaps: 0, conflicts: 0 },
  };
}

/** What checkReply reads of a reply: card TW15's contract's fields. */
export interface CheckedReply {
  answer: string;
  citations?: readonly string[];
  gaps?: readonly string[];
  conflicts?: readonly { item_ids: readonly string[]; note: string }[];
}

/** A question's words as a gap is compared with them: stop words out, a plural's s dropped. */
const termsOf = (text: string) =>
  questionTerms(text).map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t));

/** One line of a reply (a gap, a conflict's note) made plain and its citations resolved. */
function lineOf(text: string, evidence: CitationEvidence, known: ReadonlySet<string>) {
  const resolved = resolveCitations(plainCitationText(text).replace(/\s+/g, " "), evidence);
  const line = resolved.text.replace(/\s+/g, " ").trim();
  return { line, ids: citationIds(line).filter((id) => known.has(id)) };
}

/**
 * The citation check of a whole reply (the review's finding 1): its answer by
 * checkCitations, then each gap and each conflict under the same rule. A gap
 * is kept, its citations exact, when it cites the evidence or when every one
 * of its words is the question's (`options.question`, never recorded); a
 * conflict when every item it names is in the evidence and its note cites
 * one. Anything else is dropped and counted. A gap or a note that claims the
 * person's review makes the whole reply the refusal. A refused reply keeps
 * no gap and no conflict.
 */
export function checkReply(
  evidence: CitationEvidence,
  reply: CheckedReply,
  options: { question?: string } = {},
): CitationCheck {
  const check = checkCitations(evidence, reply.answer, reply.citations);
  const known = new Set(evidence.items.map((i) => i.item_id));
  const asked = new Set(
    options.question === undefined || options.question.trim() === ""
      ? []
      : termsOf(options.question),
  );
  const gaps: string[] = [];
  const conflicts: CitationCheck["conflicts"] = [];
  let claimed = false;
  const offered = reply.gaps ?? [];
  for (const gap of offered) {
    const { line, ids } = lineOf(gap, evidence, known);
    if (claimsReview(line)) claimed = true;
    const words = termsOf(line);
    if (line === "") continue;
    if (ids.length > 0 || (words.length > 0 && words.every((w) => asked.has(w)))) gaps.push(line);
  }
  const named = reply.conflicts ?? [];
  for (const c of named) {
    const { line, ids } = lineOf(c.note, evidence, known);
    if (claimsReview(line)) claimed = true;
    const items = [...new Set(c.item_ids.map((id) => plainCitationText(id)))];
    if (items.length === 0 || !items.every((id) => known.has(id)) || ids.length === 0) continue;
    conflicts.push({ item_ids: items, note: line });
  }
  if (claimed && check.outcome === "answer")
    return {
      ...check,
      outcome: "refusal",
      cited_item_ids: [],
      warnings: [...check.warnings, "REVIEW_CLAIMED"],
      reason:
        "a gap or a conflict says the person reviewed it, which only the label may say and only after the person's own review, so it is the one refusal",
      dropped: { gaps: offered.length, conflicts: named.length },
    };
  if (check.outcome !== "answer")
    return { ...check, dropped: { gaps: offered.length, conflicts: named.length } };
  const dropped = {
    gaps: offered.length - gaps.length,
    conflicts: named.length - conflicts.length,
  };
  const lost =
    dropped.gaps + dropped.conflicts === 0
      ? ""
      : `; ${plural(dropped.gaps, "gap")} and ${plural(dropped.conflicts, "conflict")} that cite nothing in the evidence dropped`;
  return { ...check, gaps, conflicts, dropped, reason: `${check.reason}${lost}` };
}
