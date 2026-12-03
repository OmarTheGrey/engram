// Card E9.6: the procedures fixture workspace (fixtures/workspaces/procedures/)
// is what card D3's run writes: D2's induction and D3's sessions replayed from
// their committed cassettes with zero new calls, every file byte for byte.
// `make fixtures` rewrites it with packages/runner/scripts/procedures-workspace.ts.
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { proceduresWorkspace } from "../src/procedures-workspace.ts";
import { type ReplayResult, readReplayConfig, runReplayConfig } from "../src/replay-validate.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const DIR = join(REPO, "fixtures/workspaces/procedures");
const config = readReplayConfig(join(REPO, "research/configs/d3-validate-fixture.json"));

let result: ReplayResult;
beforeAll(async () => {
  result = await runReplayConfig(config, { offline: true });
}, 120_000);

describe("the procedures fixture workspace (card E9.6)", () => {
  test("D3's run replays with zero new calls", () => {
    expect(result.calls.new).toBe(0);
    expect(result.mismatches).toEqual([]);
  });

  test("every file is what D3's run writes, byte for byte, and no other file is there", () => {
    const files = proceduresWorkspace(config, result);
    for (const [path, text] of Object.entries(files))
      expect(readFileSync(join(DIR, path), "utf8"), path).toBe(text);
    const committed = [
      ...readdirSync(DIR).filter((f) => f !== "replays" && f !== "policy.yaml"),
      ...readdirSync(join(DIR, "replays")).map((f) => `replays/${f}`),
    ].sort();
    expect(committed).toEqual(Object.keys(files).sort());
  });

  test("each replay is the one D3 presented: the candidate D3 admitted waits, the rest are presented", () => {
    const workload = JSON.parse(readFileSync(join(DIR, "workload.json"), "utf8")) as {
      steps: { op: string; item_id?: string }[];
    };
    const presented = workload.steps.filter((s) => s.op === "present").map((s) => s.item_id);
    const active = result.candidates.filter((c) => c.status === "active").map((c) => c.item_id);
    expect(active).toHaveLength(1);
    expect(presented).not.toContain(active[0]);
    expect(presented).toHaveLength(result.candidates.length - 1);
  });
});
