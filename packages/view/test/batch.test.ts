// Card TW24's review, finding F1: a plan longer than one act takes is sent
// in parts, and what the parts did is joined into one answer. The parts are
// answered by a scripted send, as POST /approvals/batch would answer them.
import type { ApprovalsBatchResponse } from "@engram/sdk";
import { describe, expect, test } from "vitest";
import {
  actInSlices,
  BATCH_SLICE,
  batchContentText,
  batchFilterWords,
  batchSlices,
  neverGrantable,
  type PlannedBatchRequest,
} from "../src/batch.ts";

type Plan = ApprovalsBatchResponse["plan"];
type Done = NonNullable<ApprovalsBatchResponse["done"]>;

const ID = (n: number) => `01920000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const req = (n: number): PlannedBatchRequest => ({
  item_id: ID(n),
  version: 1,
  target: "person:dana",
});
const entry = (n: number, grantable = true): Plan["will"][number] => ({
  ...req(n),
  scope: "person:dana",
  class: "semantic",
  kind: "import",
  batch: "b1",
  source: "codex",
  facet: null,
  opened_by: ID(10_000 + n),
  held_under: "x",
  hold: "review",
  grantable,
  policy_id: "engram/promote/owner-person",
  reason: "r",
  content: `row ${n}`,
});
const plan = (n: number): Plan => ({
  person: "person:dana",
  filter: { batch: "b1" },
  at: "2026-12-09T10:00:00Z",
  refusal: "on",
  holds: [],
  will: Array.from({ length: n }, (_, i) => entry(i + 1)),
  cannot: [],
  counts: {
    requests: n,
    will: n,
    cannot: 0,
    by_kind: { import: n },
    holds: {},
    grantable_on_accept: n,
    never_grantable: 0,
    by_rule: {},
  },
  digest: "0123456789abcdef",
});

/** A part's answer: each request accepted, the parts not sent listed as not_planned, as the server would. */
function answer(
  all: readonly PlannedBatchRequest[],
  part: PlannedBatchRequest[],
  sent: Set<string>,
  over: Partial<Done> = {},
): { plan: Plan; done: Done } {
  for (const p of part) sent.add(p.item_id);
  const pending = all.filter((p) => !sent.has(p.item_id));
  return {
    plan: plan(all.length - sent.size + part.length),
    done: {
      person: "person:dana",
      filter: { batch: "b1" },
      act: "accept",
      at: "2026-12-09T10:00:00Z",
      entries: part.map((p) => ({
        ...p,
        outcome: "accepted" as const,
        event_id: `e-${p.item_id}`,
        policy_id: "engram/promote/owner-person",
        reason: "ok",
      })),
      not_planned: pending.map((p) => entry(Number(p.item_id.slice(-6)))),
      counts: {
        accepted: part.length,
        rejected: 0,
        refused: 0,
        failed: 0,
        not_attempted: 0,
        not_planned: pending.length,
        refused_by_rule: {},
      },
      stopped: null,
      notice: null,
      ...over,
    },
  };
}

describe("a plan longer than one act is sent in parts", () => {
  test("501 requests are two parts of 500 and 1, summed into one answer with nothing not planned", async () => {
    const all = Array.from({ length: 501 }, (_, i) => req(i + 1));
    const sent = new Set<string>();
    const sizes: number[] = [];
    const got = await actInSlices(all, async (part) => {
      sizes.push(part.length);
      return answer(all, part, sent);
    });
    expect(sizes).toEqual([BATCH_SLICE, 1]);
    expect(got.done.counts).toMatchObject({ accepted: 501, not_planned: 0, not_attempted: 0 });
    expect(got.done.entries.map((e) => e.item_id)).toEqual(all.map((p) => p.item_id));
    expect(got.plan.counts.requests).toBe(501);
  });

  test("a request opened after the plan stays not planned; a stopped part ends the act there", async () => {
    const all = Array.from({ length: 1001 }, (_, i) => req(i + 1));
    const sent = new Set<string>();
    let n = 0;
    const got = await actInSlices(all, async (part) => {
      n += 1;
      const a = answer(all, part, sent);
      if (n === 1) a.done.not_planned.push(entry(9999));
      if (n === 2) a.done.stopped = "the store failed";
      return a;
    });
    expect(n).toBe(2);
    expect(got.done.not_planned.map((e) => e.item_id)).toEqual([ID(9999)]);
    expect(got.done.counts).toMatchObject({ accepted: 1000, not_attempted: 1, not_planned: 1 });
    expect(got.done.stopped).toBe("the store failed");
    expect(got.done.entries.at(-1)).toMatchObject({ item_id: ID(1001), outcome: "not_attempted" });
  });

  test("an empty plan is not sent at all, and the parts keep their order", async () => {
    await expect(actInSlices([], async () => answer([], [], new Set()))).rejects.toThrow(
      RangeError,
    );
    expect(batchSlices([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});

describe("a plan in words", () => {
  test("the filter, an entry's content on one line, and the never-grantable ids apart", () => {
    expect(batchFilterWords({ batch: "b1", kind: "model" })).toBe("batch b1, kind model");
    expect(batchContentText("two\nlines")).toBe("two lines");
    expect(batchContentText("x".repeat(200), 10)).toBe(`${"x".repeat(9)}…`);
    expect(batchContentText({ facet: "tone", key: "k", value: "v" })).toBe(
      '{"facet":"tone","key":"k","value":"v"}',
    );
    const p = plan(3);
    p.will[1] = entry(2, false);
    expect(neverGrantable(p)).toEqual([ID(2)]);
  });
});
