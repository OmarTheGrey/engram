// Card PC10 (the lead's decision of 2026-12-07): M1 is DeepSeek V4 Flash,
// pinned to DeepInfra's deepinfra/fp8, with GLM-5.3 on wafer/us its
// registered fallback. The programme-wide cap counts each at the price its
// pinned endpoint lists, read from research/configs/spend-ratios.json: the
// ratio over pi-ai's catalogue, input, output and cache reads apart. Before
// this card the cap counted V4 Pro's input at wafer/us's 0.111 a million
// while the endpoint listed 1.00 (about nine times too little); here a call's
// billed figure is checked against the listed price itself.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { UsageRecord } from "@engram/model";
import { describe, expect, test } from "vitest";
import { OpenRouterProvider } from "../src/model/upstream.ts";
import {
  billedUsd,
  endpointFor,
  type ModelRatio,
  RATIOS_FILE,
  readRatios,
} from "../src/spend-cap.ts";

const REPO = join(import.meta.dirname, "../../..");
const CONFIGS = join(REPO, "research", "configs");
const RATIOS = readRatios(join(REPO, RATIOS_FILE));
const FLASH = "openrouter/deepseek/deepseek-v4-flash-0731";
const GLM = "openrouter/z-ai/glm-5.3";

/** One call as the ledger meters it: tokens at pi-ai's catalogue price, cache reads in the rest. */
const call = (
  model: string,
  ratio: ModelRatio,
  input: number,
  output: number,
  cached: number,
): UsageRecord => ({
  key: `k-${model}-${input}-${output}-${cached}`,
  model,
  hit: false,
  input_tokens: input,
  output_tokens: output,
  cost_usd:
    (input * ratio.catalogue.input +
      output * ratio.catalogue.output +
      cached * ratio.catalogue.cache_read) /
    1e6,
});

/** The endpoint's listed price, per million tokens, from the committed listing of 2026-12-07. */
const listed = (file: string, tag: string) => {
  const data = JSON.parse(
    readFileSync(join(CONFIGS, "openrouter-endpoints", "2026-12-07", file), "utf8"),
  ) as {
    data: {
      endpoints: {
        tag: string;
        pricing: { prompt: string; completion: string; input_cache_read: string };
      }[];
    };
  };
  const e = data.data.endpoints.find((x) => x.tag === tag);
  if (e === undefined) throw new Error(`${tag} is not listed in ${file}`);
  return {
    input: Number(e.pricing.prompt) * 1e6,
    output: Number(e.pricing.completion) * 1e6,
    cache_read: Number(e.pricing.input_cache_read) * 1e6,
  };
};

describe("card PC10: the cap counts M1 and its fallback at their pinned endpoints' listed prices", () => {
  test.each([
    [FLASH, "deepinfra/fp8", "deepseek_deepseek-v4-flash-0731.json"],
    [GLM, "wafer/us", "z-ai_glm-5.3.json"],
  ])(
    "%s at %s bills a million input, output and cache-read tokens at the listed price, never below it",
    (model, tag, file) => {
      const ratio = RATIOS.get(model)?.get(tag);
      expect(ratio, `${model} at ${tag}`).toBeDefined();
      const r = ratio as ModelRatio;
      const price = listed(file, tag);
      const parts = [
        [1e6, 0, 0, price.input],
        [0, 1e6, 0, price.output],
        [0, 0, 1e6, price.cache_read],
      ] as const;
      for (const [input, output, cached, want] of parts) {
        const billed = billedUsd(call(model, r, input, output, cached), r);
        // Ratios are rounded up to six decimals: at or above the listed price, within a millionth.
        expect(billed).toBeGreaterThanOrEqual(want - 1e-12);
        expect(billed - want).toBeLessThan(want * 1e-5 + 1e-12);
      }
    },
  );

  test("M1 at deepinfra/fp8: 0.06, 0.18 and 0.015 a million, the ledger's 0.016, 0.64 and 0.016 times 3.75, 0.28125 and 0.9375", () => {
    const r = RATIOS.get(FLASH)?.get("deepinfra/fp8") as ModelRatio;
    expect(r.catalogue).toEqual({ input: 0.016, output: 0.64, cache_read: 0.016 });
    expect(r.ratio).toEqual({ input: 3.75, output: 0.28125, cache_read: 0.9375 });
    // H1's token mix is about 318 input tokens to each output token: in ledger dollars the
    // catalogue would count such a call at a third of its billed cost.
    const mix = call(FLASH, r, 318_000, 1_000, 0);
    expect(billedUsd(mix, r)).toBeCloseTo((318_000 * 0.06 + 1_000 * 0.18) / 1e6, 12);
    expect(billedUsd(mix, r) / mix.cost_usd).toBeGreaterThan(3);
  });

  test("every config that pins M1 pins Flash to deepinfra/fp8, where the cap has a ratio", () => {
    const files = [
      "h1-gatemem.json",
      "h1-mem-inv.json",
      "h2-longmemeval-c2.json",
      "h2-longmemeval-c5-medium.json",
      "h3-lint-model.json",
      "l3-pilot.json",
      "smoke-h1-gatemem.json",
      "smoke-h1-mem-inv.json",
      "pilot-h1-gatemem.json",
      "pilot-h1-mem-inv.json",
      "pilot-h1-smoke-gatemem.json",
      "pilot-h1-smoke-mem-inv.json",
      "pilot-h2-medium.json",
      "pilot-h2-strict.json",
      "pilot-h3.json",
    ];
    for (const name of files) {
      const config = JSON.parse(readFileSync(join(CONFIGS, name), "utf8")) as Record<
        string,
        unknown
      >;
      const pin = OpenRouterProvider.parse(config.openrouter_provider);
      expect(pin.answer_model, name).toBe(FLASH);
      const endpoint = endpointFor(FLASH, pin.answer);
      expect(endpoint, name).toBe("deepinfra/fp8");
      expect(RATIOS.get(FLASH)?.get(endpoint), name).toBeDefined();
    }
  });
});
