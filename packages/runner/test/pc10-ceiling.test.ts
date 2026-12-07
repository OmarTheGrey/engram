// Card PC10's review: the registered confirmatory configs keep the spend
// ceilings computed in V4 Pro's ledger dollars (M1 until 2026-12-07) as the
// record, and name that model in spend_ceiling_model. Flash's catalogue input
// price is about a fortieth of V4 Pro's, so such a ceiling would never stop a
// Flash run: a live run on a model other than the one its ceiling was
// computed for is refused until the ceiling is recomputed.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { parseRunnerConfig, readRunnerConfig } from "../src/config.ts";
import { LiveRunRefused, liveConfig } from "../src/live.ts";
import { readLongMemEvalConfig } from "../src/longmemeval-probe.ts";
import { readMemInvConfig } from "../src/mem-inv-probe.ts";
import { B3 } from "./paths.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const CONFIGS = join(REPO, "research", "configs");
const V4_PRO = "openrouter/deepseek/deepseek-v4-pro-0813";
const FLASH = "openrouter/deepseek/deepseek-v4-flash-0731";
const request = (model: string) => ({ model, repo: REPO, env: {} });

describe("card PC10: a spend ceiling names the model it was computed for", () => {
  test.each([
    ["h1-gatemem.json", readRunnerConfig],
    ["smoke-h1-gatemem.json", readRunnerConfig],
    ["h1-mem-inv.json", readMemInvConfig],
    ["smoke-h1-mem-inv.json", readMemInvConfig],
    ["h2-longmemeval-c2.json", readLongMemEvalConfig],
    ["h2-longmemeval-c5-medium.json", readLongMemEvalConfig],
  ] as const)(
    "%s: a live run on Flash is refused until its ceiling is recomputed",
    (name, read) => {
      const config = read(join(CONFIGS, name));
      expect(config.spend_ceiling_usd).toBeGreaterThan(0);
      expect(config.spend_ceiling_model).toBe(V4_PRO);
      expect(config.openrouter_provider?.answer_model).toBe(FLASH);
      expect(() => liveConfig(config, request(FLASH))).toThrow(LiveRunRefused);
      expect(() => liveConfig(config, request(FLASH))).toThrow(
        /computed in ledger dollars for openrouter\/deepseek\/deepseek-v4-pro-0813/,
      );
    },
  );

  test("B1's ceiling is its own model's, so its live run is not refused for it", () => {
    const config = readRunnerConfig(join(CONFIGS, "b1-gatemem-reference.json"));
    expect(config.spend_ceiling_model).toBe("openrouter/openai/gpt-5.4");
  });

  const base = (extra: Record<string, unknown>) =>
    parseRunnerConfig(
      { ...JSON.parse(readFileSync(B3, "utf8")), model: "prereg/M1", ...extra },
      resolve(B3, ".."),
    );

  test("the ceiling's own model runs; another is refused; with no ceiling, or no model named, nothing changes", () => {
    const pinned = base({ spend_ceiling_usd: 5, spend_ceiling_model: "faux-live/model-1" });
    expect(liveConfig(pinned, request("faux-live/model-1")).model).toBe("faux-live/model-1");
    expect(() => liveConfig(pinned, request("faux-live/model-2"))).toThrow(
      /spend_ceiling_usd 5 was computed in ledger dollars for faux-live\/model-1/,
    );
    expect(liveConfig(base({ spend_ceiling_usd: 5 }), request("faux-live/model-2")).model).toBe(
      "faux-live/model-2",
    );
    expect(
      liveConfig(base({ spend_ceiling_model: "faux-live/model-1" }), request("faux-live/model-2"))
        .model,
    ).toBe("faux-live/model-2");
  });

  test("the field takes provider/model-id only", () => {
    expect(() => base({ spend_ceiling_usd: 5, spend_ceiling_model: "no-slash" })).toThrow();
  });
});
