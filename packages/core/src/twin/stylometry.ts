// The stylometry of the voice profile (card TW19, ADR 0070; ADR 0065): the
// code check of style, deterministic, with no model. A text's features are
// counted, a set of texts is their mean (a style profile), and two profiles
// are compared by style_match, 0 to 100, 100 for identical habits. A draft
// written in a person's voice is compared with the profile of the person's
// own samples; when it matches less than the samples match each other (the
// bound), the draft's stamp says so. It is a mark, never a block, and it
// measures habits, not authorship: a draft can match and still not be
// something the person would write.
//
// Ported (ADR 0037 as ADR 0064 changed it; docs/absorbed.md):
// - NotYuSheng/Doppelganger, ingest/stylometry.py at commit
//   681ab52c4338216b3c943ea8eeb857772411c2ad (MIT, "Copyright (c) 2025 Ong
//   Yu Sheng", LICENSE read at the commit with gh api, 2026-12-09): the ten
//   features with their names and scales, the emoji ranges and the laughter
//   pattern, the profile as a mean, style_match (each gap scaled by its
//   feature's range, capped at 1, averaged, 100 times one minus the mean),
//   biggest_gaps, and chrF (Popovic 2015: character n-grams 1 to 6, beta 2),
//   rewritten in TypeScript. The MIT notice is in NOTICE.
// - This card's own: the bound (styleBound), the lowest match of any one
//   sample against the profile of the others less a tolerance, so a person
//   whose samples vary gets a wider bound than one who always writes alike.

/** One feature: its name, what it counts, and how far apart two profiles can sensibly be. */
export interface StyleFeature {
  name: StyleFeatureName;
  label: string;
  scale: number;
}

export type StyleFeatureName =
  | "words"
  | "messages"
  | "emoji"
  | "exclaim"
  | "question"
  | "lower_start"
  | "end_period"
  | "ellipsis"
  | "laugh"
  | "caps_word";

/** Doppelganger's ten features, in its order, with its scales. */
export const STYLE_FEATURES: readonly StyleFeature[] = [
  { name: "words", label: "words per text", scale: 15 },
  { name: "messages", label: "lines per text", scale: 1.5 },
  { name: "emoji", label: "emoji per text", scale: 1 },
  { name: "exclaim", label: "texts with !", scale: 0.5 },
  { name: "question", label: "texts with ?", scale: 0.5 },
  { name: "lower_start", label: "texts starting lowercase", scale: 0.5 },
  { name: "end_period", label: "texts ending with a period", scale: 0.5 },
  { name: "ellipsis", label: "texts with an ellipsis", scale: 0.5 },
  { name: "laugh", label: "texts with lol or haha", scale: 0.5 },
  { name: "caps_word", label: "texts with an all-caps word", scale: 0.5 },
];

/** A text's features, or a set's mean of them. */
export type StyleProfile = Record<StyleFeatureName, number>;

// Emoji and pictographs: broad ranges, enough for a rate.
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F1E6}-\u{1F1FF}]/gu;
const LAUGH =
  /(?<![\p{L}\p{N}_])(?:a?ha(?:ha)+h?|he(?:he)+|lol+|lmao+|rofl|xd+|kek+|w{3,}|ㅋ{2,}|哈{2,}|555+)(?![\p{L}\p{N}_])/iu;
const WORD = /[\p{L}\p{N}_]+/gu;

/** The features of one text (a text may span several lines). */
export function styleFeatures(text: string): StyleProfile {
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  const stripped = text.trim();
  const words = text.match(WORD) ?? [];
  const firstAlpha = [...stripped].find((c) => /\p{L}/u.test(c)) ?? "";
  const isLower = (c: string) => c !== c.toUpperCase() && c === c.toLowerCase();
  const isUpperWord = (w: string) =>
    [...w].length >= 2 && /^\p{L}+$/u.test(w) && w === w.toUpperCase() && w !== w.toLowerCase();
  return {
    words: words.length,
    messages: Math.max(1, lines.length),
    emoji: (text.match(EMOJI) ?? []).length,
    exclaim: text.includes("!") ? 1 : 0,
    question: text.includes("?") ? 1 : 0,
    lower_start: firstAlpha !== "" && isLower(firstAlpha) ? 1 : 0,
    end_period: stripped.endsWith(".") && !stripped.endsWith("...") ? 1 : 0,
    ellipsis: text.includes("...") || text.includes("…") ? 1 : 0,
    laugh: LAUGH.test(text) ? 1 : 0,
    caps_word: words.some(isUpperWord) ? 1 : 0,
  };
}

const zero = (): StyleProfile =>
  Object.fromEntries(STYLE_FEATURES.map((f) => [f.name, 0])) as StyleProfile;

/** The mean of the features over a set of texts; every feature 0 for none. */
export function styleProfile(texts: readonly string[]): StyleProfile {
  if (texts.length === 0) return zero();
  const rows = texts.map(styleFeatures);
  const out = zero();
  for (const f of STYLE_FEATURES)
    out[f.name] = rows.reduce((sum, r) => sum + r[f.name], 0) / rows.length;
  return out;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

const gapOf = (a: StyleProfile, b: StyleProfile, f: StyleFeature) =>
  Math.min(1, Math.abs((a[f.name] ?? 0) - (b[f.name] ?? 0)) / f.scale);

/** How alike two profiles are, 0 to 100 (100: identical habits), one decimal. */
export function styleMatch(generated: StyleProfile, reference: StyleProfile): number {
  const gaps = STYLE_FEATURES.map((f) => gapOf(generated, reference, f));
  return round1(100 * (1 - gaps.reduce((s, g) => s + g, 0) / gaps.length));
}

/** One feature two profiles differ on: its scaled gap (0 to 1) and both values. */
export interface StyleGap {
  feature: StyleFeatureName;
  label: string;
  gap: number;
  generated: number;
  reference: number;
}

/** The features two profiles differ on most, largest first, each gap at least 0.1. */
export function styleGaps(generated: StyleProfile, reference: StyleProfile, top = 3): StyleGap[] {
  return STYLE_FEATURES.map((f) => ({
    feature: f.name,
    label: f.label,
    gap: gapOf(generated, reference, f),
    generated: generated[f.name],
    reference: reference[f.name],
  }))
    .sort(
      (x, y) =>
        y.gap - x.gap ||
        STYLE_FEATURES.findIndex((f) => f.name === x.feature) -
          STYLE_FEATURES.findIndex((f) => f.name === y.feature),
    )
    .slice(0, top)
    .filter((g) => g.gap >= 0.1);
}

/**
 * How far below the lowest leave-one-out match the bound sits, in points of
 * style_match: five to forty samples understate how much a person's own
 * mail varies (a reply shorter than any sample is still theirs), so the
 * bound marks a draft only when it is clearly unlike every sample, not when
 * it is merely a little shorter. This card's choice (ADR 0070).
 */
export const STYLE_TOLERANCE = 10;

/**
 * The bound of a set of samples: the lowest style_match any one sample gets
 * against the profile of all the others, less STYLE_TOLERANCE (never below
 * 0), so a draft that matches the person's own profile less than this is
 * unlike every sample of theirs. Null with fewer than two samples.
 */
export function styleBound(samples: readonly string[]): number | null {
  if (samples.length < 2) return null;
  let low = 100;
  samples.forEach((s, i) => {
    const rest = samples.filter((_, j) => j !== i);
    low = Math.min(low, styleMatch(styleFeatures(s), styleProfile(rest)));
  });
  return round1(Math.max(0, low - STYLE_TOLERANCE));
}

const ngrams = (text: string, n: number): Map<string, number> => {
  const t = [
    ...text
      .split(/\s+/)
      .filter((w) => w !== "")
      .join(" "),
  ];
  const out = new Map<string, number>();
  for (let i = 0; i + n <= t.length; i++) {
    const g = t.slice(i, i + n).join("");
    out.set(g, (out.get(g) ?? 0) + 1);
  }
  return out;
};

/** chrF (0 to 100) of one hypothesis against one reference: character n-grams 1 to 6, beta 2. */
export function chrF(hypothesis: string, reference: string, maxN = 6, beta = 2): number {
  const precisions: number[] = [];
  const recalls: number[] = [];
  for (let n = 1; n <= maxN; n++) {
    const hyp = ngrams(hypothesis, n);
    const ref = ngrams(reference, n);
    if (hyp.size === 0 || ref.size === 0) continue;
    let overlap = 0;
    for (const [g, c] of hyp) overlap += Math.min(c, ref.get(g) ?? 0);
    const total = (m: Map<string, number>) => [...m.values()].reduce((s, c) => s + c, 0);
    precisions.push(overlap / total(hyp));
    recalls.push(overlap / total(ref));
  }
  if (precisions.length === 0) return 0;
  const p = precisions.reduce((s, x) => s + x, 0) / precisions.length;
  const r = recalls.reduce((s, x) => s + x, 0) / recalls.length;
  if (p === 0 && r === 0) return 0;
  const b2 = beta * beta;
  return round1((100 * (1 + b2) * p * r) / (b2 * p + r));
}
