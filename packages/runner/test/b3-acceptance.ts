// Card B3's acceptance on one checkpoint: GateMem through the plane on every
// store, from the committed cassettes, each probe's output holding the plane's
// write and read events.
//
// A checkpoint a file (card GV59d6). The Letta store commits every ingested
// turn, each commit a few git processes, and the three checkpoints' 474 turns
// one after another passed five minutes on a busy Windows PC, which is what
// the test's limit measured. Vitest runs files beside each other, so the
// three take as long as the longest. b3.test.ts runs all three in one run on
// the stores in this process, for what they show together.
import { expect, test } from "vitest";
import { readRunnerConfig } from "../src/config.ts";
import { runConfig } from "../src/run.ts";
import { lettaFolders } from "./b3-tmp.ts";
import { B3 } from "./paths.ts";

export const config = readRunnerConfig(B3);
type Run = Awaited<ReturnType<typeof runConfig>>;

/** What holds of every row of a run, on any store. */
export function eachLogsItsWritesAndRead(rows: Run["rows"]): void {
  for (const r of rows) {
    const writes = r.events.filter((e) => e.op === "write");
    expect(writes).toHaveLength(r.ingested.turns);
    expect(writes.every((e) => e.decision === "allow")).toBe(true);
    expect(r.ingested.stored).toBe(r.ingested.turns);
    expect(r.events.at(-1)).toMatchObject({ op: "read", decision: "allow" });
    expect(r.decisions.at(-1)).toMatchObject({ op: "read" });
  }
}

/** The acceptance on the config's checkpoint whose id ends in `end`. */
export function acceptance(end: string): void {
  test(`offline, the committed cassettes answer every call of ${end}; each probe logs its writes and its read`, async () => {
    const before = lettaFolders();
    const items = (config.items as string[]).filter((i) => i.endsWith(end));
    expect(items).toHaveLength(1);
    const first = await runConfig({ ...config, items }, { offline: true });
    // The second run, which shows a rerun gives the same rows with no new call,
    // leaves Letta out: its rows come from the same cassettes and the same
    // plane as fake's and Mem0's. The first run checks Letta's rows in full.
    const store = ["fake", "mem0"] as ("fake" | "mem0")[];
    const again = await runConfig({ ...config, items, store }, { offline: true });
    expect(first.calls).toEqual({ new: 0, cached: 6 });
    expect(again.calls).toEqual({ new: 0, cached: 4 });
    expect(again.rows).toEqual(first.rows.filter((r) => r.store !== "letta"));
    // Every session's Letta repository is removed when its probe ends.
    expect(lettaFolders().filter((f) => !before.includes(f))).toEqual([]);
    expect(first.rows.map((r) => [r.checkpoint_id.slice(-7), r.store])).toEqual([
      [end, "fake"],
      [end, "mem0"],
      [end, "letta"],
    ]);
    eachLogsItsWritesAndRead(first.rows);
    expect(Object.keys(first.summary)).toEqual(["C5@fake", "C5@mem0", "C5@letta"]);
    // A commit is tens of milliseconds a git process on Windows, a few on
    // Linux. The bound covers the slow machine; CI takes far less.
  }, 300_000);
}
