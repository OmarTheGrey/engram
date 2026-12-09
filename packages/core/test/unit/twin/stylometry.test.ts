// Card TW19, step 6 (ADR 0065): the stylometry ported from Doppelganger
// (NotYuSheng/Doppelganger at 681ab52c, ingest/stylometry.py, MIT): per-text
// features, their mean over a set, style_match between two profiles (0 to
// 100, 100 identical habits), the largest gaps, chrF, and this card's own
// bound, the lowest match any of the person's samples gets against the
// others. Synthetic samples only.
import { describe, expect, test } from "vitest";
import {
  chrF,
  STYLE_FEATURES,
  styleBound,
  styleFeatures,
  styleGaps,
  styleMatch,
  styleProfile,
} from "../../../src/twin/stylometry.ts";

const TERSE = [
  "Thanks, will do.",
  "Agreed. Moving on.",
  "Done. See the table.",
  "Fine by me.",
  "Noted, thanks.",
];
const LOUD = [
  "OMG yes!!! lol 🎉",
  "haha that is AMAZING!!",
  "wait what?? 😂",
  "lol ok... sure!",
  "YES. love it 🎉🎉",
];

describe("stylometry", () => {
  test("the features of one text are Doppelganger's ten", () => {
    expect(STYLE_FEATURES.map((f) => f.name)).toEqual([
      "words",
      "messages",
      "emoji",
      "exclaim",
      "question",
      "lower_start",
      "end_period",
      "ellipsis",
      "laugh",
      "caps_word",
    ]);
    const f = styleFeatures("hey, can we talk?\nlol ok... 🎉");
    expect(f).toMatchObject({
      messages: 2,
      emoji: 1,
      exclaim: 0,
      question: 1,
      lower_start: 1,
      end_period: 0,
      ellipsis: 1,
      laugh: 1,
      caps_word: 0,
    });
    expect(f.words).toBe(6);
  });

  test("a profile is the features' mean; the same profile matches itself at 100", () => {
    const p = styleProfile(TERSE);
    expect(p.end_period).toBeCloseTo(1, 5);
    expect(styleMatch(p, p)).toBe(100);
    expect(styleProfile([])).toEqual(Object.fromEntries(STYLE_FEATURES.map((f) => [f.name, 0])));
  });

  test("two unlike writers match less than a writer matches itself, and the gaps say why", () => {
    const terse = styleProfile(TERSE);
    const loud = styleProfile(LOUD);
    expect(styleMatch(loud, terse)).toBeLessThan(60);
    const gaps = styleGaps(loud, terse);
    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps[0]?.gap).toBeGreaterThanOrEqual(gaps.at(-1)?.gap ?? 0);
  });

  test("the bound is the lowest match of each sample against the others, and is deterministic", () => {
    const b = styleBound(TERSE);
    expect(b).not.toBeNull();
    expect(b).toBe(styleBound([...TERSE]));
    expect(b ?? 0).toBeGreaterThan(styleMatch(styleProfile([LOUD[0] ?? ""]), styleProfile(TERSE)));
    expect(styleBound(["one sample only"])).toBeNull();
  });

  test("chrF rewards the same fragments, and is 0 for nothing in common", () => {
    expect(chrF("thanks, will do", "thanks, will do")).toBe(100);
    expect(chrF("thanks, will do", "thanks, I will")).toBeGreaterThan(30);
    expect(chrF("abc", "xyz")).toBe(0);
  });
});
