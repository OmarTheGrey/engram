// Card PC11 (the lead's decisions of 2026-12-13): the pilots run on seven
// open-weight models and a new judge, DeepSeek V4.1 Flash, each pinned by the
// registered rule as amended that day (8 bits or better where listed, flex
// tiers allowed where they qualify, one fixed listed price), with B1's
// reference agent on GPT-6.1 Terra and nothing free or local in any pilot.
// The programme-wide cap counts each pin at the price its endpoint lists on
// the listing of 2026-12-13; the price check accepts a pinned flex tag; and a
// run on a flex endpoint that queues (429) or fails transiently is retried
// and resumable as before. Nothing here reaches the network.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { UsageRecord } from "@engram/model";
import { afterAll, describe, expect, test } from "vitest";
import { type Condition, readRunnerConfig } from "../src/config.ts";
import { RunJournal, runFingerprint } from "../src/journal.ts";
import { builtinLiveModels, liveConfig, liveOptions } from "../src/live.ts";
import { CUSTOM_MODELS } from "../src/model/custom.ts";
import { OpenRouterProvider } from "../src/model/upstream.ts";
import {
  type FetchListing,
  PriceCheckRefused,
  PriceWatch,
  priceCheck,
  type RecordedPrices,
} from "../src/price-check.ts";
import { EVENTS_FILE, runConfig } from "../src/run.ts";
import {
  billedUsd,
  endpointFor,
  type ModelRatio,
  RATIOS_FILE,
  readRatios,
} from "../src/spend-cap.ts";
import { FAUX_MODEL, fauxLive } from "./live-fakes.ts";
import { B3 } from "./paths.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const CONFIGS = join(REPO, "research", "configs");
const LISTING = join(CONFIGS, "openrouter-endpoints", "2026-12-13");
const RATIOS_PATH = join(REPO, RATIOS_FILE);
const RATIOS = readRatios(RATIOS_PATH);
const RECORDED = JSON.parse(readFileSync(RATIOS_PATH, "utf8")) as RecordedPrices;

/** Every pin of card PC11: model, endpoint tag, the listing file it is read from. */
const PINS = [
  ["openrouter/qwen/qwen4-35b-a3b", "primeintellect/flex", "qwen_qwen4-35b-a3b.json"],
  ["openrouter/google/gemma-4-31b-it", "makora/fp8", "google_gemma-4-31b-it.json"],
  ["openrouter/meta/muse-glimmer-30b", "deepinfra/bf16", "meta_muse-glimmer-30b.json"],
  ["openrouter/liquid/lfm-2.5-24b-a2b", "liquid", "liquid_lfm-2.5-24b-a2b.json"],
  [
    "openrouter/nvidia/nemotron-3.5-lightning",
    "coreweave/bf16",
    "nvidia_nemotron-3.5-lightning.json",
  ],
  ["openrouter/qwen/qwen3.5-9b", "deepinfra/bf16/flex", "qwen_qwen3.5-9b.json"],
  ["openrouter/nvidia/nemotron-3.5-super-vl", "crusoe/bf16", "nvidia_nemotron-3.5-super-vl.json"],
  [
    "openrouter/deepseek/deepseek-v4.1-flash-1017",
    "cohere/fp8",
    "deepseek_deepseek-v4.1-flash-1017.json",
  ],
  ["openrouter/openai/gpt-6.1-terra", "openai/flex", "openai_gpt-6.1-terra.json"],
] as const;

const served = (file: string) => JSON.parse(readFileSync(join(LISTING, file), "utf8")) as unknown;

/**
 * What the cap must count per million tokens at an endpoint: its listed price, never below the
 * bill (card PC11's review). A cache-read price the endpoint does not list is metered at its
 * input price, and a cache-write price above the input price lifts the input price to it, since
 * the ledger has no cache-write term.
 */
const listed = (file: string, tag: string) => {
  const data = served(file) as {
    data: {
      endpoints: {
        tag: string;
        pricing: {
          prompt: string;
          completion: string;
          input_cache_read?: string;
          input_cache_write?: string;
        };
      }[];
    };
  };
  const e = data.data.endpoints.find((x) => x.tag === tag);
  if (e === undefined) throw new Error(`${tag} is not listed in ${file}`);
  const input = Number(e.pricing.prompt) * 1e6;
  const write = Number(e.pricing.input_cache_write ?? "0") * 1e6;
  return {
    input: Math.max(input, write),
    output: Number(e.pricing.completion) * 1e6,
    cache_read:
      e.pricing.input_cache_read === undefined ? input : Number(e.pricing.input_cache_read) * 1e6,
  };
};

/** One call as the ledger meters it: tokens at the catalogue price, cache reads in the rest. */
const call = (model: string, r: ModelRatio, input: number, output: number, cached: number) =>
  ({
    key: `k-${model}-${input}-${output}-${cached}`,
    model,
    hit: false,
    input_tokens: input,
    output_tokens: output,
    cost_usd:
      (input * r.catalogue.input + output * r.catalogue.output + cached * r.catalogue.cache_read) /
      1e6,
  }) satisfies UsageRecord;

interface RosterEntry {
  slot: string;
  model: string;
  free: boolean;
  routing: { order: string[]; allow_fallbacks: boolean; require_parameters: boolean };
}
const roster = (
  JSON.parse(readFileSync(join(CONFIGS, "pilot-roster.json"), "utf8")) as { roster: RosterEntry[] }
).roster;
const raw = (name: string) =>
  JSON.parse(readFileSync(join(CONFIGS, name), "utf8")) as Record<string, unknown>;
const PILOT_CONFIGS = readdirSync(CONFIGS)
  .filter((f) => f.startsWith("pilot-") && f.endsWith(".json"))
  .filter((f) => f !== "pilot-roster.json" && f !== "pilot-design.json")
  .filter((f) => !("suite" in raw(f)))
  .sort();

describe("card PC11: the cap counts every pilot pin at its listed price of 2026-12-13", () => {
  test.each(PINS)(
    "%s at %s bills a million input, output and cache-read tokens at the listed price, never below it",
    (model, tag, file) => {
      const r = RATIOS.get(model)?.get(tag);
      expect(r, `${model} at ${tag}`).toBeDefined();
      const ratio = r as ModelRatio;
      const floor = listed(file, tag);
      // What the cap meters: the record's metered price where it lifts the list (a catalogue
      // with price tiers needs one ratio for all three parts), never below the bill's floor.
      const endpoints = (RECORDED.models[model]?.endpoints ?? {}) as Record<
        string,
        { price: typeof floor; metered?: typeof floor }
      >;
      const record = endpoints[tag];
      const price = record?.metered ?? floor;
      for (const part of ["input", "output", "cache_read"] as const) {
        expect(price[part], `${model}: ${part}`).toBeGreaterThanOrEqual(floor[part] - 1e-12);
      }
      const parts = [
        [1e6, 0, 0, price.input],
        [0, 1e6, 0, price.output],
        [0, 0, 1e6, price.cache_read],
      ] as const;
      // Every pin's catalogue meters cache reads, so none of them goes uncounted.
      expect(ratio.catalogue.cache_read, `${model}: cache reads metered`).toBeGreaterThan(0);
      for (const [input, output, cached, want] of parts) {
        const billed = billedUsd(call(model, ratio, input, output, cached), ratio);
        expect(billed).toBeGreaterThanOrEqual(want - 1e-12);
        expect(billed - want).toBeLessThan(want * 1e-5 + 1e-12);
      }
    },
  );

  test("M1 is Qwen4-35B-A3B on PrimeIntellect's fp8 flex tier at 0.03, 0.18 and 0.0015 a million", () => {
    const r = RATIOS.get(PINS[0][0])?.get("primeintellect/flex") as ModelRatio;
    expect(listed(PINS[0][2], "primeintellect/flex")).toEqual({
      input: 0.03,
      output: 0.18,
      cache_read: 0.0015,
    });
    // pi-ai 1.3.0 lacks the model, so the ledger meters its custom entry at the pinned price.
    expect(r.ratio).toEqual({ input: 1, output: 1, cache_read: 1 });
  });

  test("Gemma 4 31B's cache reads are metered: its custom entry replaces the catalogue's price, which lists none", () => {
    const gemma = builtinLiveModels().getModel("openrouter", "google/gemma-4-31b-it");
    expect(gemma?.cost).toMatchObject({ input: 0.12, output: 0.34, cacheRead: 0.075 });
    const r = RATIOS.get("openrouter/google/gemma-4-31b-it")?.get("makora/fp8") as ModelRatio;
    expect(r.catalogue.cache_read).toBe(0.075);
  });

  test("every custom model's price is its pinned endpoint's listed price, input and output", () => {
    for (const [model, tag, file] of PINS) {
      const entry = CUSTOM_MODELS.find((m) => `openrouter/${m.id}` === model);
      if (entry === undefined || model === "openrouter/openai/gpt-6.1-terra") continue;
      const price = listed(file, tag);
      expect(entry.cost.input, model).toBeCloseTo(price.input, 12);
      expect(entry.cost.output, model).toBeCloseTo(price.output, 12);
    }
  });
});

describe("card PC11: every pilot config pins its roster slot, nothing free and nothing local", () => {
  test("there are pilot configs, the variance slice and the six new H4 members among them", () => {
    expect(PILOT_CONFIGS).toEqual(
      expect.arrayContaining([
        "pilot-h1-gatemem.json",
        "pilot-h1-gatemem-seeds.json",
        "pilot-h1-b1.json",
        "pilot-h3.json",
        "pilot-h3-l3.json",
        "pilot-h4-gemma-4-31b.json",
        "pilot-h4-muse-glimmer-30b.json",
        "pilot-h4-lfm-2-5-24b.json",
        "pilot-h4-nemotron-3-5-lightning.json",
        "pilot-h4-qwen3-5-9b.json",
        "pilot-h4-nemotron-3-5-super-vl.json",
      ]),
    );
    for (const gone of ["pilot-h4-f1.json", "pilot-h4-f2.json", "pilot-h4-muse-spark.json"]) {
      expect(PILOT_CONFIGS).not.toContain(gone);
    }
  });

  test.each(PILOT_CONFIGS)("%s", (name) => {
    const config = raw(name);
    const pin = OpenRouterProvider.parse(config.openrouter_provider);
    const model = String(config.model);
    const slot = model.startsWith("roster/")
      ? model.slice("roster/".length)
      : model === "prereg/M1"
        ? "M1"
        : undefined;
    const entry =
      slot === undefined
        ? roster.find((e) => e.model === model)
        : roster.find((e) => e.slot === slot);
    expect(entry, `${name}: ${model} is a roster slot`).toBeDefined();
    expect(pin.answer_model).toBe(entry?.model);
    expect(pin.answer).toEqual(entry?.routing);
    expect(entry?.free).toBe(false);
    for (const named of [model, pin.answer_model, JSON.stringify(config.judge ?? {})]) {
      expect(named, name).not.toMatch(/:free|"?local\//);
    }
    const endpoint = endpointFor(String(pin.answer_model), pin.answer);
    expect(RATIOS.get(String(pin.answer_model))?.get(endpoint), name).toBeDefined();
  });

  test("the roster holds no free entry and no :free model", () => {
    expect(roster.filter((e) => e.free)).toEqual([]);
    expect(roster.filter((e) => e.model.includes(":free"))).toEqual([]);
  });
});

describe("card PC11: the price check accepts a pinned flex tag", () => {
  const QWEN = PINS[0][0];
  const config = (tag: string) => ({
    name: "pilot-flex",
    model: QWEN,
    cassettes: "x",
    openrouter_provider: {
      answer: { order: [tag], allow_fallbacks: false, require_parameters: true },
      answer_model: QWEN,
    },
  });
  const fromListing: FetchListing = async () => served(PINS[0][2]);

  test("Qwen4 at primeintellect/flex, as recorded, passes against the committed listing", async () => {
    const watch = await priceCheck(config("primeintellect/flex"), {
      ratios: RATIOS_PATH,
      fetchListing: fromListing,
      env: {},
      log: () => {},
    });
    expect(watch?.pins).toEqual([{ model: QWEN, tag: "primeintellect/flex" }]);
  });

  test("a flex price that moved refuses, naming the flex tag", async () => {
    const moved: FetchListing = async () => {
      const body = served(PINS[0][2]) as {
        data: { endpoints: { tag: string; pricing: Record<string, string> }[] };
      };
      for (const e of body.data.endpoints) {
        if (e.tag === "primeintellect/flex") e.pricing.prompt = "0.00000006";
      }
      return body;
    };
    await expect(
      priceCheck(config("primeintellect/flex"), {
        ratios: RATIOS_PATH,
        fetchListing: moved,
        env: {},
        log: () => {},
      }),
    ).rejects.toThrow(PriceCheckRefused);
    await expect(
      priceCheck(config("primeintellect/flex"), {
        ratios: RATIOS_PATH,
        fetchListing: moved,
        env: {},
        log: () => {},
      }),
    ).rejects.toThrow(/primeintellect\/flex/);
  });
});

describe("card PC11: a run on a flex endpoint that queues or fails transiently is retried and resumable", () => {
  const temp: string[] = [];
  const fresh = () => {
    const dir = mkdtempSync(join(tmpdir(), "engram-pc11-flex-"));
    temp.push(dir);
    return dir;
  };
  afterAll(() => {
    for (const dir of temp) rmSync(dir, { recursive: true, force: true });
  });
  const b3 = readRunnerConfig(B3);
  const one = {
    ...b3,
    items: [b3.items[1] as string],
    store: "fake" as const,
    conditions: ["C2", "C3"] as Condition[],
  };
  const QWEN = PINS[0][0];
  const watchOf = () =>
    new PriceWatch({
      pins: [{ model: QWEN, tag: "primeintellect/flex" }],
      recorded: RECORDED,
      fetchListing: async () => served(PINS[0][2]),
      clock: () => 0,
    });
  const journalFor = (dir: string, config: { name: string }, resume = false) =>
    RunJournal.open(dir, {
      identity: { config: config.name, fingerprint: runFingerprint(config) },
      resume,
      sidecar: EVENTS_FILE,
      prices: watchOf(),
    });

  test("a queued 429 and a 503 are retried within the session; a crash keeps the finished session and a resume runs the rest", async () => {
    const config = liveConfig(one, {
      model: FAUX_MODEL,
      repo: REPO,
      cassettes: join(fresh(), "cassettes"),
      env: {},
    });
    const dir = join(fresh(), "run");
    // The flex tier's queue answers 429, then a gateway error, then the session proceeds.
    const provider = fauxLive({
      failures: ["429 Provider queue is full, retry later", "503 Service Unavailable"],
    });
    const slept: number[] = [];
    const first = journalFor(dir, config);
    await expect(
      runConfig(config, {
        ...liveOptions(config, provider.models, {}),
        journal: first,
        sleep: async (ms) => {
          slept.push(ms);
        },
        onRow: () => {
          throw new Error("the machine went away");
        },
      }),
    ).rejects.toThrow(/went away/);
    first.close();
    // GateMem's router waits one and then two seconds before its third attempt.
    expect(slept).toEqual([1000, 2000]);
    const rows = () => readFileSync(join(dir, "results.jsonl"), "utf8").trim().split("\n");
    expect(rows()).toHaveLength(1);

    const resumed = journalFor(dir, config, true);
    expect(resumed.resumed).toBe(1);
    const done = await runConfig(config, {
      ...liveOptions(config, provider.models, {}),
      journal: resumed,
    });
    resumed.close();
    expect(done.resumed).toBe(1);
    expect(done.sessions).toBe(2);
    expect(rows()).toHaveLength(2);
  }, 60_000);
});
