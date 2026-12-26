// Card GV24's recheck: the charts' own arithmetic, and which reads are guards.
// An axis over a count has whole numbers only. A guard's read is told by its
// reason's own mark; core's readGuard is the reader of that mark, too large to
// ship to a browser, so this holds the page's copy equal to it.
import { formatReadReason, type GuardMark, type MemoryEvent, readGuard } from "@engram/core";
import { describe, expect, test } from "vitest";
import { niceTicks } from "../src/console/charts.tsx";
import { isGuardRead } from "../src/guard-reads.ts";
import { governWorkspace } from "./workspace.ts";

const COUNTS = {
  returned: 1,
  candidates: 1,
  filtered: 0,
  outside_validity: 0,
  not_active: 0,
  expired: 0,
  excluded: 0,
};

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

describe("card GV24: the guards among the reads", () => {
  const read = (guard: GuardMark | undefined, purpose?: string, byId?: string) => ({
    op: "read" as const,
    reason: formatReadReason(COUNTS, undefined, byId, undefined, undefined, guard, purpose),
  });
  test("told as core's readGuard tells them, over every form of the mark and none", async () => {
    const forms: Pick<MemoryEvent, "op" | "reason">[] = [
      read(undefined),
      read(undefined, "support"),
      read(undefined, undefined, "01950000-0000-7000-8000-000000000001"),
      read({ cut: null }),
      read({ cut: null }, "support"),
      read({ cut: { k: 1, of: 3 } }),
      read({ cut: null, candidates: { proposed: 2, admitted: 1 } }),
      read({ cut: null, fetch: { limit: 4 } }),
      read({ cut: null, deadline: { ranked: 1, fetched: 1 } }),
      { op: "write", reason: "the words ; guard are not a guard's" },
      ...(await governWorkspace()).workspace.plane.events(),
    ];
    const told = forms.map((e) => readGuard(e) !== null);
    expect(told).toContain(true);
    expect(told).toContain(false);
    expect(forms.map((e) => isGuardRead(e))).toEqual(told);
  });
});
