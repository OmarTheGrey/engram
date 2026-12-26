// Card GV24: the console's design tokens meet WCAG 2.2 AA in both themes,
// every text pair at 4.5:1 and every mark and focus ring at 3:1, and the
// contrast function agrees with the specification's reference values.
import { describe, expect, test } from "vitest";
import {
  CONTRAST_PAIRS,
  CSS_VAR,
  contrast,
  DARK,
  LIGHT,
  luminance,
  SPACE,
  TYPE_SCALE,
} from "../src/tokens.ts";

describe("card GV24: the console's design tokens", () => {
  test("the contrast function matches WCAG's reference points", () => {
    expect(luminance("#000000")).toBe(0);
    expect(luminance("#ffffff")).toBeCloseTo(1, 10);
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 6);
    expect(contrast("#ffffff", "#ffffff")).toBe(1);
    // A grey of 4.48:1 on white, the classic near miss.
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
    expect(() => luminance("red")).toThrow();
  });

  for (const [name, palette] of [
    ["light", LIGHT],
    ["dark", DARK],
  ] as const)
    test(`every text pair and mark of the ${name} theme meets AA`, () => {
      const failing = CONTRAST_PAIRS.filter(
        (p) => contrast(palette[p.fg], palette[p.bg]) < p.min,
      ).map(
        (p) =>
          `${p.fg} on ${p.bg}: ${contrast(palette[p.fg], palette[p.bg]).toFixed(2)} < ${p.min}`,
      );
      expect(failing).toEqual([]);
    });

  test("both themes name the same keys, each with a CSS custom property", () => {
    expect(Object.keys(DARK).sort()).toEqual(Object.keys(LIGHT).sort());
    expect(Object.keys(CSS_VAR).sort()).toEqual(Object.keys(LIGHT).sort());
    expect(new Set(Object.values(CSS_VAR)).size).toBe(Object.keys(CSS_VAR).length);
  });

  test("the scales rise and keep to a 4 px grid", () => {
    const type = Object.values(TYPE_SCALE);
    expect([...type].sort((a, b) => a - b)).toEqual(type);
    const space = Object.values(SPACE);
    expect(space.every((s) => s % 4 === 0)).toBe(true);
    expect([...space].sort((a, b) => a - b)).toEqual(space);
  });
});
