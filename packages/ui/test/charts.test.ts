// Card GV24's recheck: the charts' own arithmetic. An axis over a count has
// whole numbers only.
import { describe, expect, test } from "vitest";
import { niceTicks } from "../src/console/charts.tsx";

describe("card GV24: a chart's axis", () => {
  test("a count's axis is whole numbers from zero to at least the most", () => {
    for (let max = 0; max <= 300; max++) {
      const t = niceTicks(max);
      expect(t[0], `${max}`).toBe(0);
      expect(t.every(Number.isInteger), `${max}: ${t.join(", ")}`).toBe(true);
      expect(t.at(-1), `${max}`).toBeGreaterThanOrEqual(max);
      expect(new Set(t).size).toBe(t.length);
      expect(t.length).toBeLessThanOrEqual(7);
    }
    expect(niceTicks(1)).toEqual([0, 1]);
    expect(niceTicks(2)).toEqual([0, 1, 2]);
  });
});
