// A request's own lists are looked up and not looked through (card GV66): the
// loops whose other tests hold what they give are held here to what they cost,
// counted over the code as it runs, a whole write and a whole grant change
// included, so a busy machine can make it neither pass nor fail.
import { describe, expect, test } from "vitest";
import { replayProblem } from "../../src/distill/validate.ts";
import { grantsToNarrow } from "../../src/plane/commit.ts";
import { listScopes } from "../../src/plane/scopes.ts";
import { adoptedItem } from "../../src/plane/write.ts";
import type { Actor } from "../../src/plane.ts";
import type { Grant } from "../../src/schema.ts";
import { validateVoice } from "../../src/twin/voice.ts";
import { growthOfWork } from "../helpers/list-work.ts";
import { AT, fresh, item } from "./plane/helpers.ts";

const OWNER: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["team:platform", "person:omar"],
  source: "user",
};
const grants = (n: number, from = 0): Grant[] =>
  Array.from({ length: n }, (_, i) => ({
    to: `agent:a${from + i}`,
    class: "semantic" as const,
    mode: "read" as const,
    expires: "2026-12-01T00:00:00Z",
  }));

/** At most a few looks for each element, and four times them for four times the elements. */
function linear(work: { small: number; large: number }, n: number, each = 8) {
  expect(work.large).toBeLessThanOrEqual(4.5 * work.small + 400);
  expect(work.large).toBeLessThanOrEqual(each * 4 * n + 400);
}

describe("an item's grants, in whole acts of the plane", () => {
  const N = 150;
  test("a first write", async () => {
    const work = await growthOfWork((n) => {
      const { plane } = fresh();
      return async () => {
        const r = await plane.write(OWNER, item(1, { grants: grants(n) }), AT);
        expect(r.event.decision).toBe("allow");
      };
    }, N);
    linear(work, N);
  });

  // What the rewrite keeps, adds and drops: every grant of the item is asked about in each.
  test.each([
    ["the same grants", (n: number) => grants(n)],
    ["other grants", (n: number) => grants(n, n)],
    ["none of them", () => []],
  ])("a rewrite that carries %s", async (_name, next) => {
    const planes = new Map<number, ReturnType<typeof fresh>["plane"]>();
    for (const n of [N, 4 * N]) {
      const { plane } = fresh();
      await plane.write(OWNER, item(1, { grants: grants(n) }), AT);
      planes.set(n, plane);
    }
    const work = await growthOfWork((n) => {
      const plane = planes.get(n) as ReturnType<typeof fresh>["plane"];
      return async () => {
        const again = item(1, { grants: next(n), version: 2, content: "other words" });
        expect((await plane.write(OWNER, again, AT)).event.decision).toBe("allow");
      };
    }, N);
    linear(work, N);
  });

  test("a grant change", async () => {
    const planes = new Map<number, ReturnType<typeof fresh>["plane"]>();
    for (const n of [N, 4 * N]) {
      const { plane } = fresh();
      await plane.write(OWNER, item(1, { grants: grants(n) }), AT);
      planes.set(n, plane);
    }
    const work = await growthOfWork((n) => {
      const plane = planes.get(n) as ReturnType<typeof fresh>["plane"];
      // Half of them go, half stay and as many come: each is asked about among the others.
      const change = { add: grants(n, n), remove: grants(n / 2) };
      return async () => {
        expect((await plane.changeGrants(OWNER, item(1).id, change, AT)).decision).toBe("allow");
      };
    }, N);
    linear(work, N);
  });

  test("an adoption, which keeps the grants the plane holds", async () => {
    const work = await growthOfWork((n) => {
      const known = item(1, { grants: grants(n) });
      const record = item(1, { grants: grants(n, n / 2) });
      return () => {
        const [kept, note] = adoptedItem(OWNER, record, known);
        expect(kept.grants).toEqual(grants(n / 2, n / 2));
        expect(note).toContain(`the grant to agent:a${n}`);
      };
    }, N);
    linear(work, N);
  });

  test("a stale writer's recovery, which takes off what an adoption brought back", async () => {
    const work = await growthOfWork((n) => {
      const all = grants(n);
      return () => {
        const removed = grantsToNarrow(all, all, all.slice(0, n / 2), [all, all.slice(1)]);
        expect(removed).toEqual(all.slice(n / 2));
      };
    }, N);
    linear(work, N);
  });
});

test("an actor's memberships", async () => {
  const work = await growthOfWork((n) => {
    const { deps } = fresh();
    const memberships = Array.from({ length: n }, (_, i) => `team:t${i}`);
    return async () => {
      const list = await listScopes(deps, { ...OWNER, memberships }, AT);
      expect(list.scopes).toHaveLength(n);
    };
  }, 200);
  linear(work, 200);
});

test("a replay's seeds", async () => {
  const work = await growthOfWork((n) => {
    const evidence = {
      item_id: "x",
      content_hash: `sha256:${"0".repeat(64)}`,
      induced_from: [],
      threshold: 2 / 3,
      outcomes: Array.from({ length: n }, (_, seed) => ({ task: "t", seed, without: 0, with: 1 })),
    };
    return () => {
      // biome-ignore lint/suspicious/noExplicitAny: the evidence's shape is checked at run time
      expect(replayProblem(evidence as any)).toContain("not the registered seeds");
    };
  }, 200);
  linear(work, 200);
});

test("a voice's habits and passages, past the most it may have", async () => {
  const letters = (i: number) =>
    i.toString(26).replace(/\d/g, (d) => "qrstuvwxyz"[Number(d)] ?? "");
  const work = await growthOfWork((n) => {
    const input = {
      habits: Array.from({ length: n }, (_, i) => `Writes short sentences zq${letters(i)}`),
      exemplars: Array.from({ length: n }, (_, i) => ({
        text: `The plan is ready zq${letters(i)}`,
      })),
    };
    return () => {
      const check = validateVoice(input, { learner: false });
      expect(check.ok ? [] : check.problems.map((p) => p.rule)).toEqual(["too_many", "too_many"]);
    };
  }, 100);
  // Each habit is asked of the eighteen patterns a rule is refused by.
  linear(work, 100, 80);
});
