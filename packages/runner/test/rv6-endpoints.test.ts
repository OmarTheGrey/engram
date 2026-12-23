// Card R6 (pre-tag condition 5): every config that will run live pins, in
// `openrouter_provider.answer` and `.judge`, the OpenRouter upstream of its
// answer model and its judge, chosen by the registered rule as the lead
// answered it on 2026-11-26, "Seed first" (the maker's own endpoint, used
// only if it honours `seed`; otherwise the cheapest endpoint that honours
// `seed`; with `allow_fallbacks: false` and `require_parameters: true`) from
// the dated snapshot research/configs/openrouter-endpoints.json, whose
// committed responses it rebuilds. And a pinned answer route names the model
// it was chosen for, so a live run on another MODEL= is refused.
// Nothing here reaches the network.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { parseRunnerConfig, readRunnerConfig } from "../src/config.ts";
import { readFaultSetConfig } from "../src/lint-fault-set.ts";
import { readLintConfig } from "../src/lint-faults.ts";
import {
  judgeModel,
  type LiveRunConfig,
  LiveRunRefused,
  liveConfig,
  upstreamRoutes,
} from "../src/live.ts";
import { readLongMemEvalConfig } from "../src/longmemeval-probe.ts";
import { readMemInvConfig } from "../src/mem-inv-probe.ts";
import { OpenRouterProvider } from "../src/model/upstream.ts";
import { B3 } from "./paths.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const CONFIGS = join(REPO, "research", "configs");

interface Endpoint {
  provider: string;
  tag: string;
  quantization?: string;
  seed: boolean;
  input: number;
  output: number;
  cache_read?: number | null;
  supported_parameters?: string[];
  /** A synthetic endpoint's price overrides; a committed one's are read from its served listing. */
  overrides?: Record<string, unknown>[];
}
interface Snapshot {
  fetched: string;
  price_weights: { input: number; output: number };
  sent_parameters?: Record<string, string[] | string>;
  models: Record<
    string,
    { maker: string; response?: string; response_sha256: string; endpoints: Endpoint[] }
  >;
  pins: Record<
    string,
    {
      tag: string;
      by: "maker" | "cheapest-seed" | "cheapest-standard" | "cheapest-8bit";
      roles?: string[];
      exclude_providers?: string[];
    }
  >;
  amendments?: {
    by: string;
    standard_tier_excludes?: string[];
    tier_excludes?: string[];
    eight_bits_or_better?: string[];
    prompt_tier_floor?: number;
  }[];
}

const snapshot = JSON.parse(
  readFileSync(join(CONFIGS, "openrouter-endpoints.json"), "utf8"),
) as Snapshot;

/** M1's model, from the pre-registration's Models table. */
const M1 = (() => {
  const prereg = readFileSync(join(REPO, "docs", "research", "preregistration.md"), "utf8");
  const row = /^\| M1 \|.*\| `([^`]+)` \|$/m.exec(prereg);
  if (!row?.[1]) throw new Error("no M1 row in the pre-registration's Models table");
  return row[1];
})();

/**
 * The registered rule over the snapshot: the endpoint tag `model` is pinned
 * to. The maker's own endpoint where it lists one that honours `seed`
 * (several: the snapshot's recorded choice, which must be one of them); a
 * maker's endpoint without `seed` does not qualify (the lead's answer of
 * 2026-11-26, "Seed first"; AGENTS.md rule 6). Otherwise the cheapest that
 * honours `seed`: the lowest cost of the snapshot's `price_weights` tokens at
 * its input and output prices, a tie refused. A model with no snapshot entry,
 * or with no endpoint that honours `seed`, fails.
 */
export function ruleTag(model: string, snap: Snapshot = snapshot): string {
  const entry = snap.models[model];
  if (entry === undefined) throw new Error(`${model} has no entry in the endpoint snapshot`);
  const chosen = snap.pins[model];
  if (chosen === undefined) throw new Error(`${model} has no recorded pin in the snapshot`);
  if (chosen.by === "cheapest-standard") {
    return standardTag(model, entry.maker, entry.endpoints, chosen, snap);
  }
  if (chosen.by === "cheapest-8bit") {
    return eightBitTag(model, entry, chosen, snap);
  }
  const seededAll = entry.endpoints.filter((e) => e.seed);
  if (seededAll.length === 0) throw new Error(`${model}: no endpoint honours seed`);
  const maker = seededAll.filter((e) => e.provider === entry.maker);
  if (maker.length > 0) {
    if (chosen.by !== "maker" || !maker.some((e) => e.tag === chosen.tag)) {
      throw new Error(
        `${model}: the maker lists a seeded endpoint, and ${chosen.tag} is not the maker's`,
      );
    }
    return chosen.tag;
  }
  const w = snap.price_weights;
  const cost = (e: Endpoint) => e.input * w.input + e.output * w.output;
  const [first, second] = [...seededAll].sort((a, b) => cost(a) - cost(b));
  if (first === undefined) throw new Error(`${model}: no endpoint honours seed`);
  if (second !== undefined && cost(second) === cost(first)) {
    throw new Error(`${model}: two seeded endpoints tie on price; a decision names the pin`);
  }
  if (chosen.by !== "cheapest-seed" || chosen.tag !== first.tag) {
    throw new Error(`${model}: the cheapest seeded endpoint is ${first.tag}, not ${chosen.tag}`);
  }
  return first.tag;
}

/**
 * Card PC10's amendment (the lead's decision of 2026-12-07; the snapshot's
 * `amendments`): a pin `by: "cheapest-standard"` is the cheapest endpoint at
 * `price_weights` that honours `seed` and lists every parameter its roles
 * send, on a standard tier (no part of its tag after the provider is one of
 * `standard_tier_excludes`), and not of a provider in `exclude_providers`
 * (Wafer, for M1). A tie is refused.
 */
function standardTag(
  model: string,
  maker: string,
  endpoints: Endpoint[],
  chosen: Snapshot["pins"][string],
  snap: Snapshot,
): string {
  const amendment = snap.amendments?.find((a) => a.by === "cheapest-standard");
  if (amendment === undefined) throw new Error(`${model}: no amendment defines cheapest-standard`);
  const tiers = new Set(amendment.standard_tier_excludes);
  const excluded = new Set(chosen.exclude_providers ?? []);
  const params = [
    ...new Set((chosen.roles ?? []).flatMap((role) => snap.sent_parameters?.[role] ?? [])),
  ];
  if (params.length === 0) throw new Error(`${model}: a cheapest-standard pin names its roles`);
  const qualifies = (e: Endpoint) =>
    e.seed &&
    params.every((p) => e.supported_parameters?.includes(p)) &&
    !e.tag
      .split("/")
      .slice(1)
      .some((part) => tiers.has(part)) &&
    !excluded.has(e.provider);
  // The registered rule's first step holds here too: the maker's own endpoint
  // wins wherever one qualifies (several: the pin must be one of them).
  const own = endpoints.filter((e) => e.provider === maker && qualifies(e));
  if (own.length > 0) {
    if (!own.some((e) => e.tag === chosen.tag)) {
      throw new Error(
        `${model}: the maker lists a qualifying endpoint, and ${chosen.tag} is not the maker's`,
      );
    }
    return chosen.tag;
  }
  const w = snap.price_weights;
  const cost = (e: Endpoint) => e.input * w.input + e.output * w.output;
  const [first, second] = endpoints.filter(qualifies).sort((a, b) => cost(a) - cost(b));
  if (first === undefined) throw new Error(`${model}: no endpoint qualifies`);
  if (second !== undefined && cost(second) === cost(first)) {
    throw new Error(`${model}: two qualifying endpoints tie on price; a decision names the pin`);
  }
  if (chosen.tag !== first.tag) {
    throw new Error(
      `${model}: the cheapest qualifying endpoint is ${first.tag}, not ${chosen.tag}`,
    );
  }
  return first.tag;
}

/** An endpoint's price overrides: a synthetic one's own, a committed one's from its served listing. */
function overridesOf(entry: Snapshot["models"][string], e: Endpoint): Record<string, unknown>[] {
  if (e.overrides !== undefined || entry.response === undefined) return e.overrides ?? [];
  const served = JSON.parse(readFileSync(join(REPO, entry.response), "utf8")) as {
    data: { endpoints: { tag: string; pricing: { overrides?: Record<string, unknown>[] } }[] };
  };
  return served.data.endpoints.find((x) => x.tag === e.tag)?.pricing.overrides ?? [];
}

/**
 * Card PC11's amendment (the lead's decisions of 2026-12-13; the snapshot's
 * `amendments`, by `cheapest-8bit`): among the endpoints that honour `seed`,
 * list every parameter the pin's roles send, sit on a standard or flex tier
 * (no tag part after the provider in `tier_excludes`) and list one fixed
 * price (no time-window override, no prompt-size tier from at most
 * `prompt_tier_floor` tokens), those at a quantisation in
 * `eight_bits_or_better` where any exists, else all of them; within that
 * pool the cheapest at `price_weights`, with no maker-first step.
 * A tie is refused.
 */
function eightBitTag(
  model: string,
  entry: Snapshot["models"][string],
  chosen: Snapshot["pins"][string],
  snap: Snapshot,
): string {
  const amendment = snap.amendments?.find((a) => a.by === "cheapest-8bit");
  if (amendment === undefined) throw new Error(`${model}: no amendment defines cheapest-8bit`);
  const tiers = new Set(amendment.tier_excludes ?? []);
  const eight = new Set(amendment.eight_bits_or_better ?? []);
  const floor = amendment.prompt_tier_floor ?? 0;
  const params = [
    ...new Set((chosen.roles ?? []).flatMap((role) => snap.sent_parameters?.[role] ?? [])),
  ];
  if (params.length === 0) throw new Error(`${model}: a cheapest-8bit pin names its roles`);
  const fixed = (e: Endpoint) =>
    overridesOf(entry, e).every(
      (o) =>
        !Object.keys(o).some((k) => k.startsWith("utc_")) &&
        typeof o.min_prompt_tokens === "number" &&
        o.min_prompt_tokens > floor,
    );
  const qualifies = (e: Endpoint) =>
    e.seed &&
    params.every((p) => e.supported_parameters?.includes(p)) &&
    !e.tag
      .split("/")
      .slice(1)
      .some((part) => tiers.has(part)) &&
    fixed(e);
  const ok = entry.endpoints.filter(qualifies);
  if (ok.length === 0) throw new Error(`${model}: no endpoint qualifies`);
  const atEight = ok.filter((e) => eight.has(e.quantization ?? ""));
  const pool = atEight.length > 0 ? atEight : ok;
  // No maker-first step: the lead's rule does not state one (card PC11's review).
  const w = snap.price_weights;
  const cost = (e: Endpoint) => e.input * w.input + e.output * w.output;
  const [first, second] = [...pool].sort((a, b) => cost(a) - cost(b));
  if (first === undefined) throw new Error(`${model}: no endpoint qualifies`);
  if (second !== undefined && cost(second) === cost(first)) {
    throw new Error(`${model}: two qualifying endpoints tie on price; a decision names the pin`);
  }
  if (chosen.tag !== first.tag) {
    throw new Error(
      `${model}: the cheapest qualifying endpoint is ${first.tag}, not ${chosen.tag}`,
    );
  }
  return first.tag;
}

// require_parameters (review finding 2): OpenRouter refuses a call the
// endpoint cannot honour in full, the seed among its parameters, instead of
// dropping the seed and answering unseeded.
const pinOf = (model: string) => ({
  order: [ruleTag(model)],
  allow_fallbacks: false,
  require_parameters: true,
});

/** The parameters `role`'s calls send, by the snapshot's reading of pi-ai. */
const sent = (role: string): string[] => {
  const list = snapshot.sent_parameters?.[role];
  if (!Array.isArray(list)) throw new Error(`the snapshot lists no sent parameters for ${role}`);
  return list;
};

/** Each pinned endpoint lists every parameter the calls of `roles` send to `model`. */
function expectSupports(model: string, roles: string[]): void {
  const tag = ruleTag(model);
  const endpoint = snapshot.models[model]?.endpoints.find((e) => e.tag === tag);
  const supported = new Set(endpoint?.supported_parameters ?? []);
  for (const role of roles) {
    for (const parameter of sent(role)) {
      expect(supported.has(parameter), `${model} at ${tag}: ${role} sends ${parameter}`).toBe(true);
    }
  }
}

/** The role of a call the answer model makes besides its answer turns, per benchmark. */
const ANSWER_ROLES: Record<string, string[]> = {
  gatemem: ["answer"],
  "mem-inv-bench": ["answer", "note"],
  longmemeval: ["answer"],
};
const JUDGE_ROLE: Record<string, string> = {
  gatemem: "gatemem_judge",
  longmemeval: "longmemeval_judge",
};

/** Each config that will run live, parsed by its own reader so the schema accepts its pin. */
const RUNNER_BENCHMARKS = new Set(["gatemem", "mem-inv-bench", "longmemeval"]);
const readers: Record<string, (path: string) => unknown> = {
  gatemem: readRunnerConfig,
  "mem-inv-bench": readMemInvConfig,
  longmemeval: readLongMemEvalConfig,
};
const raw = (name: string) =>
  JSON.parse(readFileSync(join(CONFIGS, name), "utf8")) as Record<string, unknown>;
const sessionExperiments = readdirSync(CONFIGS)
  .filter((f) => f.endsWith(".json"))
  .filter((f) => {
    const c = raw(f);
    return c.kind === "experiment" && RUNNER_BENCHMARKS.has(String(c.benchmark));
  })
  .sort();
// The pilot configs (card PC3, `pilot-` prefix) pin the models of card PC2's roster, read from
// the 2026-12-01 listing, which this snapshot of 2026-11-26 does not hold; they are checked
// against the roster below.
// With them, the smoke run's and B1's pilot copies (pipeline configs, the lead's answer of
// 2026-12-01, "Both on terra").
// Card PC15: the evaluation arms' configs (card PC13's experiments, `e<n>-`) run on card PC11's
// roster as the pilots do, so they are checked against it too.
const onRoster = (f: string) => f.startsWith("pilot-") || /^e\d+-/.test(f);
const PILOTS = readdirSync(CONFIGS)
  .filter((f) => onRoster(f) && f.endsWith(".json"))
  .filter((f) => RUNNER_BENCHMARKS.has(String(raw(f).benchmark)))
  .filter((f) => !f.startsWith("e") || raw(f).kind === "experiment")
  .sort();
const experiments = sessionExperiments.filter((f) => !onRoster(f));
const LIVE = [
  ...new Set([
    "smoke-h1-gatemem.json",
    "smoke-h1-mem-inv.json",
    "b1-gatemem-reference.json",
    ...experiments,
  ]),
];

describe("card R6: the endpoint snapshot", () => {
  test("is dated, hashes each response, and lists M1, B1's model and both judges", () => {
    expect(snapshot.fetched).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const model of [
      M1,
      "openrouter/openai/gpt-5.4",
      "openrouter/openai/gpt-4o",
      "openrouter/openai/gpt-4o-2024-08-06",
    ]) {
      const entry = snapshot.models[model];
      expect(entry, model).toBeDefined();
      expect(entry?.response_sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(entry?.endpoints.length).toBeGreaterThan(0);
    }
  });

  test("each model's response is committed as served: its sha256 matches, and every endpoint entry is read from it", () => {
    const perMillion = (v: string | null | undefined) =>
      v === null || v === undefined ? null : Number((Number(v) * 1_000_000).toPrecision(12));
    for (const [model, entry] of Object.entries(snapshot.models)) {
      expect(entry.response, model).toBeDefined();
      const bytes = readFileSync(join(REPO, entry.response as string));
      expect(createHash("sha256").update(bytes).digest("hex"), model).toBe(entry.response_sha256);
      const served = (
        JSON.parse(bytes.toString("utf8")) as {
          data: {
            endpoints: {
              provider_name: string;
              tag: string;
              quantization: string;
              supported_parameters: string[];
              pricing: { prompt: string; completion: string; input_cache_read?: string };
            }[];
          };
        }
      ).data.endpoints;
      expect(entry.endpoints, model).toEqual(
        served.map((e) => ({
          provider: e.provider_name,
          tag: e.tag,
          quantization: e.quantization,
          seed: e.supported_parameters.includes("seed"),
          input: perMillion(e.pricing.prompt),
          output: perMillion(e.pricing.completion),
          cache_read: perMillion(e.pricing.input_cache_read),
          supported_parameters: [...e.supported_parameters].sort(),
        })),
      );
    }
  });

  test("a model with no snapshot entry fails the rule", () => {
    expect(() => ruleTag("openrouter/nobody/no-model")).toThrow(
      /no entry in the endpoint snapshot/,
    );
  });

  test("the rule takes the maker's seeded endpoint first, else the cheapest that honours seed", () => {
    const snap: Snapshot = {
      fetched: "2026-11-26",
      price_weights: { input: 100, output: 1 },
      models: {
        // The maker honours seed: its endpoint, however dear.
        "openrouter/a/m": {
          maker: "A",
          response_sha256: "0".repeat(64),
          endpoints: [
            { provider: "B", tag: "b", seed: true, input: 0.1, output: 0.1 },
            { provider: "A", tag: "a", seed: true, input: 9, output: 9 },
          ],
        },
        // The maker's endpoint has no seed: the cheapest seeded at the weights
        // (e: 0.5 x 100 + 1 = 51; c: 1 x 100 + 0.1 = 100.1), not the lowest sum.
        "openrouter/z/m": {
          maker: "Z",
          response_sha256: "0".repeat(64),
          endpoints: [
            { provider: "Z", tag: "z", seed: false, input: 0.01, output: 0.01 },
            { provider: "C", tag: "c", seed: true, input: 1, output: 0.1 },
            { provider: "D", tag: "d", seed: false, input: 0.1, output: 0.1 },
            { provider: "E", tag: "e", seed: true, input: 0.5, output: 1 },
          ],
        },
        "openrouter/n/m": {
          maker: "N",
          response_sha256: "0".repeat(64),
          endpoints: [{ provider: "N", tag: "n", seed: false, input: 1, output: 1 }],
        },
      },
      pins: {
        "openrouter/a/m": { tag: "a", by: "maker" },
        "openrouter/z/m": { tag: "e", by: "cheapest-seed" },
        "openrouter/n/m": { tag: "n", by: "maker" },
      },
    };
    expect(ruleTag("openrouter/a/m", snap)).toBe("a");
    expect(ruleTag("openrouter/z/m", snap)).toBe("e");
    expect(() => ruleTag("openrouter/n/m", snap)).toThrow(/no endpoint honours seed/);
    snap.pins["openrouter/a/m"] = { tag: "b", by: "cheapest-seed" };
    expect(() => ruleTag("openrouter/a/m", snap)).toThrow(/not the maker's/);
    snap.pins["openrouter/z/m"] = { tag: "z", by: "maker" };
    expect(() => ruleTag("openrouter/z/m", snap)).toThrow(/cheapest seeded endpoint is e/);
  });

  test("every pinned endpoint honours seed", () => {
    for (const [model, pin] of Object.entries(snapshot.pins)) {
      const endpoint = snapshot.models[model]?.endpoints.find((e) => e.tag === pin.tag);
      expect(endpoint?.seed, model).toBe(true);
    }
  });

  test("card PC10's amendment: the cheapest standard-tier endpoint holding every sent parameter, a provider excluded where the pin says so", () => {
    const all = ["max_tokens", "seed", "structured_outputs"];
    const snap: Snapshot = {
      fetched: "2026-12-07",
      price_weights: { input: 100, output: 1 },
      sent_parameters: { lint: all },
      amendments: [{ by: "cheapest-standard", standard_tier_excludes: ["flex", "batch"] }],
      models: {
        "openrouter/a/m": {
          maker: "A",
          response_sha256: "0".repeat(64),
          endpoints: [
            // Cheapest, but the excluded provider's.
            {
              provider: "W",
              tag: "w/us",
              seed: true,
              input: 0.01,
              output: 1,
              supported_parameters: all,
            },
            // A flex tier.
            {
              provider: "D",
              tag: "d/fp8/flex",
              seed: true,
              input: 0.02,
              output: 1,
              supported_parameters: all,
            },
            // Lacks a sent parameter.
            {
              provider: "R",
              tag: "r/fp4",
              seed: true,
              input: 0.03,
              output: 1,
              supported_parameters: ["max_tokens", "seed"],
            },
            // Unseeded.
            {
              provider: "U",
              tag: "u",
              seed: false,
              input: 0.035,
              output: 1,
              supported_parameters: all,
            },
            {
              provider: "D",
              tag: "d/fp8",
              seed: true,
              input: 0.04,
              output: 1,
              supported_parameters: all,
            },
            {
              provider: "C",
              tag: "c/fp8",
              seed: true,
              input: 0.05,
              output: 1,
              supported_parameters: all,
            },
          ],
        },
      },
      pins: {
        "openrouter/a/m": {
          tag: "d/fp8",
          by: "cheapest-standard",
          roles: ["lint"],
          exclude_providers: ["W"],
        },
      },
    };
    expect(ruleTag("openrouter/a/m", snap)).toBe("d/fp8");
    // Without the exclusion the excluded provider's endpoint is the pin.
    snap.pins["openrouter/a/m"] = { tag: "w/us", by: "cheapest-standard", roles: ["lint"] };
    expect(ruleTag("openrouter/a/m", snap)).toBe("w/us");
    snap.pins["openrouter/a/m"] = {
      tag: "c/fp8",
      by: "cheapest-standard",
      roles: ["lint"],
      exclude_providers: ["W"],
    };
    expect(() => ruleTag("openrouter/a/m", snap)).toThrow(/cheapest qualifying endpoint is d\/fp8/);
    snap.pins["openrouter/a/m"] = { tag: "d/fp8", by: "cheapest-standard" };
    expect(() => ruleTag("openrouter/a/m", snap)).toThrow(/names its roles/);
    // The maker first (review of card PC10): the maker's own qualifying endpoint wins, however
    // dear; one that lacks a sent parameter or sits on a flex tier does not count.
    const endpoints = snap.models["openrouter/a/m"]?.endpoints as Endpoint[];
    endpoints.push({
      provider: "A",
      tag: "a/flex",
      seed: true,
      input: 0.001,
      output: 1,
      supported_parameters: all,
    });
    endpoints.push({
      provider: "A",
      tag: "a-thin",
      seed: true,
      input: 0.001,
      output: 1,
      supported_parameters: ["seed"],
    });
    snap.pins["openrouter/a/m"] = {
      tag: "d/fp8",
      by: "cheapest-standard",
      roles: ["lint"],
      exclude_providers: ["W"],
    };
    expect(ruleTag("openrouter/a/m", snap)).toBe("d/fp8");
    endpoints.push({
      provider: "A",
      tag: "a",
      seed: true,
      input: 9,
      output: 9,
      supported_parameters: all,
    });
    expect(() => ruleTag("openrouter/a/m", snap)).toThrow(/maker lists a qualifying endpoint/);
    snap.pins["openrouter/a/m"] = {
      tag: "a",
      by: "cheapest-standard",
      roles: ["lint"],
      exclude_providers: ["W"],
    };
    expect(ruleTag("openrouter/a/m", snap)).toBe("a");
  });

  test("card PC10: M1 is DeepSeek V4 Flash on deepinfra/fp8, and its fallback GLM-5.3 on wafer/us, each holding every parameter M1's calls send", () => {
    expect(M1).toBe("openrouter/deepseek/deepseek-v4-flash-0731");
    expect(ruleTag(M1)).toBe("deepinfra/fp8");
    expect(ruleTag("openrouter/z-ai/glm-5.3")).toBe("wafer/us");
    expectSupports(M1, ["answer", "note", "lint"]);
    expectSupports("openrouter/z-ai/glm-5.3", ["answer", "note", "lint"]);
    // The record of M1 until 2026-12-07 stays as it was pinned.
    expect(snapshot.pins["openrouter/deepseek/deepseek-v4-pro-0813"]).toEqual({
      tag: "wafer/us",
      by: "cheapest-seed",
    });
  });

  test("card PC11's amendment: 8 bits or better where listed, flex allowed when it qualifies, one fixed price, else the cheapest that qualifies", () => {
    const all = ["max_tokens", "seed", "tools"];
    const ep = (tag: string, input: number, extra: Partial<Endpoint> = {}): Endpoint => ({
      provider: tag.split("/")[0]?.toUpperCase() as string,
      tag,
      quantization: "fp8",
      seed: true,
      input,
      output: 1,
      supported_parameters: all,
      ...extra,
    });
    const snap: Snapshot = {
      fetched: "2026-12-13",
      price_weights: { input: 100, output: 1 },
      sent_parameters: { answer: all },
      amendments: [
        {
          by: "cheapest-8bit",
          tier_excludes: ["spot", "batch", "priority", "fast"],
          eight_bits_or_better: ["fp8", "int8", "fp16", "bf16", "fp32"],
          prompt_tier_floor: 65926,
        },
      ],
      models: {
        "openrouter/a/m": {
          maker: "A",
          response_sha256: "0".repeat(64),
          endpoints: [
            // Cheaper, but 4-bit while an 8-bit endpoint qualifies.
            ep("q/fp4", 0.01, { quantization: "fp4" }),
            // Excluded tiers, however cheap.
            ep("s/spot", 0.011),
            ep("b/batch", 0.012),
            ep("p/fp8/priority", 0.013),
            ep("f/fast", 0.014),
            // A flex endpoint without tools: problematic.
            ep("t/fp8/flex", 0.015, { supported_parameters: ["max_tokens", "seed"] }),
            // A flex endpoint with a time-window price: problematic.
            ep("w/fp8/flex", 0.016, { overrides: [{ utc_start: 0, utc_end: 600, prompt: "1" }] }),
            // A flex endpoint with a prompt-size tier the pilots' prompts reach: problematic.
            ep("z/fp8/flex", 0.017, { overrides: [{ min_prompt_tokens: 32000, prompt: "1" }] }),
            // A flex endpoint that qualifies: the pin, a tier far above the pilots' prompts allowed.
            ep("d/fp8/flex", 0.02, { overrides: [{ min_prompt_tokens: 272000, prompt: "1" }] }),
            ep("d/fp8", 0.04),
          ],
        },
        "openrouter/u/m": {
          maker: "U",
          response_sha256: "0".repeat(64),
          endpoints: [
            ep("x/fp4", 0.05, { quantization: "fp4" }),
            ep("y/fp4/flex", 0.04, { quantization: "fp4" }),
            ep("v", 0.01, { quantization: "unknown", seed: false }),
          ],
        },
      },
      pins: {
        "openrouter/a/m": { tag: "d/fp8/flex", by: "cheapest-8bit", roles: ["answer"] },
        "openrouter/u/m": { tag: "y/fp4/flex", by: "cheapest-8bit", roles: ["answer"] },
      },
    };
    expect(ruleTag("openrouter/a/m", snap)).toBe("d/fp8/flex");
    // No endpoint at 8 bits or better: the else case, the cheapest seeded one that qualifies.
    expect(ruleTag("openrouter/u/m", snap)).toBe("y/fp4/flex");
    snap.pins["openrouter/a/m"] = { tag: "d/fp8", by: "cheapest-8bit", roles: ["answer"] };
    expect(() => ruleTag("openrouter/a/m", snap)).toThrow(
      /cheapest qualifying endpoint is d\/fp8\/flex/,
    );
    snap.pins["openrouter/a/m"] = { tag: "q/fp4", by: "cheapest-8bit", roles: ["answer"] };
    expect(() => ruleTag("openrouter/a/m", snap)).toThrow(/is d\/fp8\/flex/);
    // No maker-first step (card PC11's review): the maker's own dear endpoint does not win.
    snap.pins["openrouter/a/m"] = { tag: "d/fp8/flex", by: "cheapest-8bit", roles: ["answer"] };
    snap.models["openrouter/a/m"]?.endpoints.push(ep("a/fp8", 9, { provider: "A" }));
    expect(ruleTag("openrouter/a/m", snap)).toBe("d/fp8/flex");
  });

  test("card PC11: every pilot pin is the amended rule's answer on the listing of 2026-12-13", () => {
    const want: Record<string, string> = {
      "openrouter/qwen/qwen4-35b-a3b": "primeintellect/flex",
      "openrouter/google/gemma-4-31b-it": "makora/fp8",
      "openrouter/meta/muse-glimmer-30b": "deepinfra/bf16",
      "openrouter/liquid/lfm-2.5-24b-a2b": "liquid",
      "openrouter/nvidia/nemotron-3.5-lightning": "coreweave/bf16",
      "openrouter/qwen/qwen3.5-9b": "deepinfra/bf16/flex",
      "openrouter/nvidia/nemotron-3.5-super-vl": "crusoe/bf16",
      "openrouter/deepseek/deepseek-v4.1-flash-1017": "cohere/fp8",
      "openrouter/openai/gpt-6.1-terra": "openai/flex",
    };
    for (const [model, tag] of Object.entries(want)) {
      expect(snapshot.pins[model]?.by, model).toBe("cheapest-8bit");
      expect(ruleTag(model), model).toBe(tag);
      expectSupports(model, snapshot.pins[model]?.roles ?? []);
    }
  });
});

describe("card R6: every live config pins its answer model and its judge", () => {
  test("the live configs are the smoke run's, B1's and every runner experiment", () => {
    expect(LIVE).toEqual(
      expect.arrayContaining([
        "h1-gatemem.json",
        "h1-mem-inv.json",
        "h2-longmemeval-c2.json",
        "h2-longmemeval-c5-medium.json",
      ]),
    );
  });

  test.each(LIVE)("%s", (name) => {
    const config = raw(name);
    const benchmark = String(config.benchmark);
    const pin = OpenRouterProvider.parse(config.openrouter_provider);
    const model = String(config.model);
    const answerModel = model.startsWith("prereg/") ? M1 : model;
    expect(pin.answer_model).toBe(answerModel);
    expect(pin.answer).toEqual(pinOf(answerModel));
    expectSupports(answerModel, ANSWER_ROLES[benchmark] ?? []);
    // The judge as the runner resolves it: the config's own, else its benchmark's paper judge.
    const judge = judgeModel(readers[benchmark]?.(join(CONFIGS, name)) as LiveRunConfig);
    if (judge === undefined) expect(pin.judge).toBeUndefined();
    else {
      expect(pin.judge).toEqual(pinOf(judge));
      expectSupports(judge, [JUDGE_ROLE[benchmark] as string]);
    }
  });
});

interface RosterEntry {
  slot: string;
  model: string;
  routing: { order: string[]; allow_fallbacks: boolean; require_parameters: boolean };
}
const roster = (
  JSON.parse(readFileSync(join(CONFIGS, "pilot-roster.json"), "utf8")) as { roster: RosterEntry[] }
).roster;

describe("card PC3: every pilot config pins its models as card PC2's roster does", () => {
  test("there are pilot session configs", () => {
    expect(PILOTS.length).toBeGreaterThan(0);
  });

  test.each(PILOTS)("%s", (name) => {
    const config = raw(name);
    const benchmark = String(config.benchmark);
    const pin = OpenRouterProvider.parse(config.openrouter_provider);
    // The slot the config names (`prereg/M1`, `roster/<slot>`), else the roster entry of its model
    // (card PC11: one model may fill two slots, Gemma 4 31B the fallback and an H4 member).
    const named = String(config.model);
    const slot = named === "prereg/M1" ? "M1" : named.replace(/^roster\//, "");
    const answer =
      roster.find((e) => e.slot === slot && e.model === pin.answer_model) ??
      roster.find((e) => e.model === pin.answer_model);
    expect(answer, `${name}: its answer model is on the roster`).toBeDefined();
    // A slot (`prereg/M1`, `roster/<slot>`), or a check's registered model as it names it.
    expect([
      answer?.slot === "M1" ? "prereg/M1" : `roster/${answer?.slot as string}`,
      answer?.model,
    ]).toContain(config.model);
    expect(pin.answer).toEqual(answer?.routing);
    const judge = judgeModel(readers[benchmark]?.(join(CONFIGS, name)) as LiveRunConfig);
    if (judge === undefined) expect(pin.judge).toBeUndefined();
    else {
      const slot = roster.find((e) => e.slot === "judge");
      expect(judge).toBe(slot?.model);
      expect(pin.judge).toEqual(slot?.routing);
    }
  });
});

describe("card R6: the lint configs", () => {
  test.each([
    ["l3-pilot.json", readLintConfig],
    ["h3-lint-model.json", readFaultSetConfig],
  ] as const)("%s pins M1's endpoint", (name, read) => {
    read(join(CONFIGS, name));
    const config = raw(name);
    expect(config.openrouter_provider, `${name} pins M1's endpoint`).toBeDefined();
    const pin = OpenRouterProvider.parse(config.openrouter_provider);
    expect(pin.answer_model).toBe(M1);
    expect(pin.answer).toEqual(pinOf(M1));
    expectSupports(M1, ["lint"]);
    expect(pin.judge).toBeUndefined();
  });
});

describe("card R6: a pin names the model it was chosen for", () => {
  const request = (model: string) => ({ model, repo: REPO, env: {} });
  const base = (provider: unknown) =>
    parseRunnerConfig(
      {
        ...JSON.parse(readFileSync(B3, "utf8")),
        model: "prereg/M1",
        judge: { model: "openrouter/openai/gpt-4o", temperature: 0, max_tokens: 4096 },
        openrouter_provider: provider,
      },
      resolve(B3, ".."),
    );

  test("a live run on the pinned model is allowed, and routes it", () => {
    const config = base({
      answer: { order: ["deepseek"], allow_fallbacks: false },
      answer_model: M1,
    });
    const live = liveConfig(config, request(M1));
    expect(live.model).toBe(M1);
    expect(upstreamRoutes(live).get(M1)).toEqual({ order: ["deepseek"], allow_fallbacks: false });
  });

  test("a live run on another MODEL= is refused", () => {
    const config = base({
      answer: { order: ["deepseek"], allow_fallbacks: false },
      answer_model: M1,
    });
    expect(() => liveConfig(config, request("openrouter/z-ai/glm-5.3-flash"))).toThrow(
      LiveRunRefused,
    );
    expect(() => liveConfig(config, request("openrouter/z-ai/glm-5.3-flash"))).toThrow(
      /chosen for openrouter\/deepseek/,
    );
    // The second defence, for a caller that skips liveConfig.
    expect(() => upstreamRoutes({ ...config, model: "openrouter/z-ai/glm-5.3-flash" })).toThrow(
      LiveRunRefused,
    );
  });

  test("without answer_model, any MODEL= runs as before", () => {
    const config = base({ answer: { order: ["deepseek"], allow_fallbacks: false } });
    expect(liveConfig(config, request("openrouter/z-ai/glm-5.3-flash")).model).toBe(
      "openrouter/z-ai/glm-5.3-flash",
    );
  });

  test("answer_model without an answer pin is refused by the schema", () => {
    expect(OpenRouterProvider.safeParse({ answer_model: M1 }).success).toBe(false);
    expect(
      OpenRouterProvider.safeParse({ answer: { order: ["x"] }, answer_model: "no-slash" }).success,
    ).toBe(false);
  });

  test("answer_model is never sent to OpenRouter: the routing pi-ai receives is the answer pin alone", () => {
    const config = base({
      answer: { order: ["deepseek"], allow_fallbacks: false },
      answer_model: M1,
    });
    const routes = upstreamRoutes(liveConfig(config, request(M1)));
    for (const routing of routes.values()) expect(routing).not.toHaveProperty("answer_model");
  });
});

describe("card R6: a live experiment on OpenRouter runs only pinned", () => {
  const request = (model: string) => ({ model, repo: REPO, env: {} });
  const experiment = (provider: unknown) => ({
    ...parseRunnerConfig(
      {
        ...JSON.parse(readFileSync(B3, "utf8")),
        model: "prereg/M1",
        judge: { model: "openrouter/openai/gpt-4o", temperature: 0, max_tokens: 4096 },
        openrouter_provider: provider,
      },
      resolve(B3, ".."),
    ),
    kind: "experiment",
  });
  const PIN = { order: ["wafer/us"], allow_fallbacks: false, require_parameters: true };

  test("an experiment with no pin is refused on an OpenRouter model", () => {
    expect(() => liveConfig(experiment(undefined), request(M1))).toThrow(LiveRunRefused);
    expect(() => liveConfig(experiment(undefined), request(M1))).toThrow(
      /experiment.*openrouter_provider\.answer/,
    );
  });

  test("an experiment whose OpenRouter judge has no pin is refused", () => {
    expect(() => liveConfig(experiment({ answer: PIN, answer_model: M1 }), request(M1))).toThrow(
      /openrouter_provider\.judge/,
    );
  });

  test("a pinned experiment runs, and so do a pipeline config and a model off OpenRouter", () => {
    const pinned = experiment({ answer: PIN, answer_model: M1, judge: PIN });
    expect(liveConfig(pinned, request(M1)).model).toBe(M1);
    const pipeline = { ...experiment(undefined), kind: "pipeline" };
    expect(liveConfig(pipeline, request(M1)).model).toBe(M1);
    // A faux or direct-provider model takes no OpenRouter pin (upstreamRoutes refuses one).
    const offRouter = { ...experiment(undefined), judge: { model: "faux-judge/judge-1" } };
    expect(liveConfig(offRouter, request("faux-live/model-1")).model).toBe("faux-live/model-1");
  });
});
