// GV18's second review: an explain of a read whose reason and explanation
// rows a rollup moved out of the log (`engram log rollup`) says where they
// went, on the inspector and the TUI alike, and never that the read's reason
// predates the counted format, which is false for such a read.
import type { MemoryEvent } from "@engram/sdk";
import { describe, expect, it } from "vitest";
import {
  COUNTS_EITHER,
  COUNTS_NOT_ANSWERED,
  COUNTS_PREDATE,
  explainView,
  rolledUpLine,
} from "../src/view.ts";

const read = {
  id: "r1",
  ts: "t1",
  op: "read",
  item_id: null,
  actor: "person:ann",
  scope_from: null,
  scope_to: null,
  decision: "allow",
  reason:
    "rolled up; its reason and explanations are in a rollup file, which the operator finds by the read's seq",
  policy_id: "preset.medium/read/person",
  schema_version: 1,
} as unknown as MemoryEvent;

const rolled = { rollup: 3, file: "log-rollup-3.json.zst", sha256: "ab".repeat(32) };
const answer = (extra: object) =>
  ({ read_id: "r1", explanations: [], counts: null, ...extra }) as unknown as Parameters<
    typeof explainView
  >[2];

describe("the explain view of a rolled-up read", () => {
  it("names the rollup, its file and sha256 and how to check it", () => {
    const line = rolledUpLine(rolled);
    expect(line).toContain("rollup 3");
    expect(line).toContain("log-rollup-3.json.zst");
    expect(line).toContain("ab".repeat(32));
    expect(line).toContain("engram log verify --segment");
  });

  it("under --noninterference names the file by its sha256 alone (GV18's fourth review)", () => {
    const digest = { sha256: rolled.sha256 };
    const line = rolledUpLine(digest);
    expect(line).toContain("ab".repeat(32));
    expect(line).not.toMatch(/rollup [0-9]|undefined/);
    expect(line).toContain("engram log verify --segment");
    const view = explainView(
      { id: "person:ann" },
      read,
      answer({ rolled_up: digest }),
      new Map(),
      true,
    );
    if (view.kind !== "own") throw new Error(view.kind);
    expect(view.countsNote).toBe(line);
  });

  it("says where the rows went whatever the server's signal, never a wrong reason", () => {
    for (const signal of [true, false, undefined]) {
      const view = explainView(
        { id: "person:ann" },
        read,
        answer({ rolled_up: rolled }),
        new Map(),
        signal,
      );
      if (view.kind !== "own") throw new Error(view.kind);
      expect(view.rolledUp).toEqual(rolled);
      expect(view.countsNote).toBe(rolledUpLine(rolled));
      for (const wrong of [COUNTS_PREDATE, COUNTS_EITHER, COUNTS_NOT_ANSWERED])
        expect(view.countsNote).not.toBe(wrong);
    }
  });

  it("a read never rolled up keeps the notes it had", () => {
    const view = explainView({ id: "person:ann" }, read, answer({}), new Map(), false);
    if (view.kind !== "own") throw new Error(view.kind);
    expect(view.rolledUp).toBeNull();
    expect(view.countsNote).toBe(COUNTS_PREDATE);
  });
});
