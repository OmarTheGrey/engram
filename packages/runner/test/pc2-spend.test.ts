// Card PC2 after X22: every model on the pilot roster, at the endpoint its
// routing pins, has a ratio in research/configs/spend-ratios.json, so a live
// pilot run under the programme-wide cap is not refused for an unpriced model.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import type { OpenRouterRouting } from "../src/model/upstream.ts";
import { endpointFor, RATIOS_FILE, readRatios, SpendCap } from "../src/spend-cap.ts";

const REPO = join(import.meta.dirname, "../../..");
const ROSTER = JSON.parse(
  readFileSync(join(REPO, "research/configs/pilot-roster.json"), "utf8"),
) as {
  roster: { slot: string; model: string; free: boolean; routing: OpenRouterRouting }[];
};
const RATIOS = readRatios(join(REPO, RATIOS_FILE));

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("the pilot roster is priced under the cap (card PC2)", () => {
  test("each roster model has a ratio at the endpoint its routing pins; the free ones bill 0", () => {
    expect(ROSTER.roster.map((e) => e.slot)).toEqual([
      "M1",
      "judge",
      "B1",
      // Card PC10 (2026-12-07): M1's registered fallback, priced so a switch needs no new ratio;
      // Gemma 4 31B since card PC11.
      "M1-fallback",
      // Card PC11 (2026-12-13): H4's six members; no free slot is left, and H5's simulator is
      // the judge slot (card PC11's review).
      "gemma-4-31b",
      "muse-glimmer-30b",
      "lfm-2-5-24b",
      "nemotron-3-5-lightning",
      "qwen3-5-9b",
      "nemotron-3-5-super-vl",
    ]);
    for (const e of ROSTER.roster) {
      const endpoint = endpointFor(e.model, e.routing);
      expect(endpoint).toBe(e.routing.order?.[0]);
      const ratio = RATIOS.get(e.model)?.get(endpoint);
      expect(ratio, `${e.model} at ${endpoint}`).toBeDefined();
      if (e.free) expect(ratio?.ratio).toEqual({ input: 0, output: 0, cache_read: 0 });
    }
  });

  test("a capped run calling every roster model opens without a refusal, and has spent 0", () => {
    const root = mkdtempSync(join(tmpdir(), "engram-pc2-spend-"));
    dirs.push(root);
    const cap = SpendCap.open({
      cap: { usd: 250, source: "ENGRAM_SPEND_CAP_USD" },
      root,
      config: "pc2-roster",
      dir: join(root, "run"),
      models: ROSTER.roster.map((e) => ({ model: e.model, routing: e.routing })),
      ratios: RATIOS,
    });
    expect(cap.billed()).toBe(0);
  });
});
