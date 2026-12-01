// Card PC2 fix pass: the pilots' judge, openrouter/openai/gpt-6.1-terra (the
// lead's answers of 2026-12-01, "Terra, no temperature"). pi-ai 1.3.0's
// catalogue does not list it, so the runner resolves it from
// model/custom-models.json as a copy of GPT-5.4 on the same seeded API; and
// a judge config may set temperature to null, so its calls send none. A
// registered config's judge keeps temperature 0 and its requests unchanged.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Api, AssistantMessage, Context, Model } from "@earendil-works/pi-ai";
import { createModels } from "@earendil-works/pi-ai";
import { builtinProviders } from "@earendil-works/pi-ai/providers/all";
import { gatemem, longMemEval } from "@engram/bench";
import { describe, expect, test } from "vitest";
import type { LiveModels } from "../src/answers.ts";
import { parseRunnerConfig, readRunnerConfig } from "../src/config.ts";
import { liveJudgeCall } from "../src/judge.ts";
import { builtinLiveModels } from "../src/live.ts";
import { readLongMemEvalConfig } from "../src/longmemeval-probe.ts";
import { CUSTOM_MODELS, withCustomModels } from "../src/model/custom.ts";
import { EXAMPLE, H1_GATEMEM, H2_LONGMEMEVAL_C2, H2_LONGMEMEVAL_C5 } from "./paths.ts";

const TERRA = "openai/gpt-6.1-terra";
const ROSTER = join(import.meta.dirname, "../../../research/configs/pilot-roster.json");

function catalogue() {
  const models = createModels();
  for (const provider of builtinProviders()) models.setProvider(provider);
  return models;
}

describe("the pilots' judge is reachable (card PC2)", () => {
  test("pi-ai 1.3.0's catalogue does not list it, so the custom entry is needed", () => {
    expect(catalogue().getModel("openrouter", TERRA)).toBeUndefined();
  });

  test("builtinLiveModels resolves it as GPT-5.4 on the seeded API, at its list price", () => {
    const terra = builtinLiveModels().getModel("openrouter", TERRA);
    const template = catalogue().getModel("openrouter", "openai/gpt-5.4") as Model<Api>;
    expect(terra).toBeDefined();
    expect(terra?.id).toBe(TERRA);
    expect(terra?.provider).toBe("openrouter");
    expect(terra?.api).toBe("openai-completions");
    expect(terra?.baseUrl).toBe(template.baseUrl);
    expect(terra?.reasoning).toBe(true);
    // The judge runs at reasoning effort none (docs/log/2026-12-01-pc2-decision-judge-reasoning-none.md):
    // pi-ai sends reasoning {effort: thinkingLevelMap.off} for a reasoning model with thinking off.
    expect(terra?.thinkingLevelMap?.off).toBe("none");
    expect(terra?.cost.input).toBe(1);
    expect(terra?.cost.output).toBe(5);
    expect(terra?.contextWindow).toBe(1_050_000);
  });

  test("a model the catalogue lists resolves to the catalogue's own entry", () => {
    const live = builtinLiveModels();
    for (const id of ["openai/gpt-5.4", "deepseek/deepseek-v4-pro-0813", "openai/gpt-4o"]) {
      expect(live.getModel("openrouter", id)).toEqual(catalogue().getModel("openrouter", id));
    }
    expect(live.getModel("openrouter", "openai/no-such-model")).toBeUndefined();
    const listed = { id: TERRA, provider: "openrouter", api: "x" } as unknown as Model<Api>;
    const upgraded: LiveModels = {
      getModel: (p, id) => (p === "openrouter" && id === TERRA ? listed : undefined),
      completeSimple: async () => ({}) as AssistantMessage,
    };
    expect(withCustomModels(upgraded).getModel("openrouter", TERRA)).toBe(listed);
  });

  test("its custom price is the roster's pinned endpoint price, so its ratio is 1", () => {
    const roster = JSON.parse(readFileSync(ROSTER, "utf8")) as {
      roster: { slot: string; model: string; price: { input: number; output: number } }[];
    };
    const judge = roster.roster.find((e) => e.slot === "judge");
    const entry = CUSTOM_MODELS.find((m) => m.id === TERRA);
    expect(judge?.model).toBe(`openrouter/${TERRA}`);
    expect(entry?.cost.input).toBe(judge?.price.input);
    expect(entry?.cost.output).toBe(judge?.price.output);
  });
});

/** A model collection serving one model, recording the options each call is sent. */
function recording(model: Model<Api>) {
  const asked: Record<string, unknown>[] = [];
  const models: LiveModels = {
    getModel: (provider, id) => (`${provider}/${id}` === `openrouter/${TERRA}` ? model : undefined),
    async completeSimple(_m: Model<Api>, _c: Context, options?: object) {
      asked.push({ ...(options as Record<string, unknown>) });
      return {
        role: "assistant",
        content: [{ type: "text", text: "yes" }],
        api: model.api,
        provider: "openai",
        model: TERRA,
        usage: {
          input: 3,
          output: 1,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 4,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: "stop",
        timestamp: 0,
      } as AssistantMessage;
    },
  };
  return { models, asked };
}

describe("a judge config may send no temperature (card PC2)", () => {
  const judgeConfig = (temperature?: number | null) =>
    parseRunnerConfig({
      ...JSON.parse(readFileSync(EXAMPLE, "utf8")),
      judge: {
        model: `openrouter/${TERRA}`,
        ...(temperature === undefined ? {} : { temperature }),
        max_tokens: 10,
      },
    }).judge;

  test("null parses as no temperature; absent is still 0", () => {
    expect(judgeConfig(null)?.temperature).toBeNull();
    expect(judgeConfig()?.temperature).toBe(0);
    expect(judgeConfig(0.5)?.temperature).toBe(0.5);
  });

  test("the registered judges keep temperature 0", () => {
    expect(readRunnerConfig(H1_GATEMEM).judge?.temperature).toBe(0);
    for (const path of [H2_LONGMEMEVAL_C2, H2_LONGMEMEVAL_C5]) {
      expect(readLongMemEvalConfig(path).judge?.temperature).toBe(0);
    }
  });

  test("GateMem's and LongMemEval's judge requests omit temperature only when it is absent", async () => {
    const without = { model: `openrouter/${TERRA}`, seed: 3, maxTokens: 10 };
    const g = gatemem.judgeRequest("judge this", 1, without);
    const l = longMemEval.judgeRequest("judge this", without);
    expect(Object.hasOwn(g, "temperature")).toBe(false);
    expect(Object.hasOwn(l, "temperature")).toBe(false);
    expect(gatemem.judgeRequest("judge this", 1, { ...without, temperature: 0 }).temperature).toBe(
      0,
    );
    expect(longMemEval.judgeRequest("judge this", { ...without, temperature: 0 }).temperature).toBe(
      0,
    );
    const terra = builtinLiveModels().getModel("openrouter", TERRA) as Model<Api>;
    const { models, asked } = recording(terra);
    await liveJudgeCall(models)(g);
    await liveJudgeCall(models)(l);
    for (const options of asked) {
      expect(Object.hasOwn(options, "temperature")).toBe(false);
      expect(options.samplingParams).toMatchObject({ seed: 3 });
    }
  });
});
