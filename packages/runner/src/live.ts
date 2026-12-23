// The live half of Gate B criterion 4, exception (c) (card B3, plan decision
// 1): the same probes on a named model, recorded into a new cassette
// directory outside the committed fixtures, and replayed from it offline.
// Nothing here runs live until the pre-registration names the primary model
// and the lead supplies its key; no test reaches a provider (pi-ai's faux
// provider stands in for one).
//
//   make run CONFIG=research/configs/b3-gatemem-plane.json MODEL=<provider/model> LIVE=1
//   make run CONFIG=research/configs/b3-gatemem-plane.json MODEL=<provider/model> REPLAY=1
//
// The same guards and directories serve every benchmark the runner knows:
// GateMem, and MEM-INV-Bench since card X1 (plan decision 5).
//
// Guards, each refused before any session starts:
// - Recording refuses under ENGRAM_OFFLINE=1: offline means no model is
//   reached. `liveOptions` refuses it again, so a caller that skips
//   `liveConfig` still cannot record offline (review R5-3).
// - A scripted model refuses: a script is recorded by `make fixtures` only.
// - The cassette directory must be under the repository's `.engram/` (which
//   .gitignore keeps out of the repository) or outside the repository, and
//   never overlap `fixtures/` or the config's own cassettes (review R5-4). The
//   default is `.engram/runs/<config>-live/<provider>/<model>/cassettes`, or
//   `cassettes-upstream-<hash>` for a config that pins OpenRouter's upstream.
// - A replay (review R5-5) reads the same directory with every miss an error,
//   is allowed offline, and refuses a directory that does not exist.
// - A config's `openrouter_provider` (card RV6, model/upstream.ts) pins
//   OpenRouter's upstream for the answer model and the judge; a live run
//   refuses it for a model that is not on OpenRouter, and for one model
//   pinned two ways. Every live run records the upstream that served each
//   OpenRouter call, pinned or not.
// - A pin's `answer_model` (card R6) names the model its answer routing was
//   chosen for; a live run on another model is refused, so a slot config
//   (`prereg/M1`) never sends M1's routing to the model MODEL= names.
// - An experiment config (card R6 fix pass, review finding 10) runs live
//   only pinned: each of its models on OpenRouter, the answer model and the
//   judge, needs its `openrouter_provider` pin, so the registered rule's
//   endpoint (pre-tag condition 5) holds by construction. A pipeline config,
//   and a model off OpenRouter, run as before.
// - A local model (card TW48, `MODEL=local/<name>`, @engram/model's local.ts)
//   reaches no network once its file is on disk, so it is the one live model
//   allowed under ENGRAM_OFFLINE=1, judge and all; every other provider is
//   refused there as before. `local/<name>` resolves to the build
//   ENGRAM_LOCAL_BACKEND names, `local/<name>/<backend>-<fingerprint>`, which
//   is the config's model, so every cache key and the cassette folder name
//   the build; a live run records only on this process's build, and a replay
//   reads any build's folder, an old build's included (its id's form and
//   registered name are checked, its fingerprint is not). A local judge
//   (`judge.model` = `local/<name>`) is resolved the same way.
// - A guard config's hosted Llama Guard arm (card PC15's fix pass) runs live
//   only once its template check (guardTemplateCheck), taken on the arm's own
//   pinned endpoint, shows that the custom category its prompt writes is
//   applied by the server's own template.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createModels } from "@earendil-works/pi-ai";
import { builtinProviders } from "@earendil-works/pi-ai/providers/all";
import { canonicalJson, sha256 } from "@engram/core";
import {
  fileCache,
  isLocalModel,
  type LocalProviderOptions,
  localBackend,
  localProvider,
  recordingRefusal,
  resolveLocalModel,
} from "@engram/model";
import { z } from "zod";
import type { LiveModels } from "./answers.ts";
import { configJudge } from "./config.ts";
import { classRefusal, freeOnly, isInterim, type RequestMeter } from "./interim.ts";
import { longMemEvalJudge } from "./longmemeval-probe.ts";
import { withCustomModels } from "./model/custom.ts";
import {
  OPENROUTER,
  type OpenRouterProvider,
  OpenRouterRouting,
  routedModels,
} from "./model/upstream.ts";
import type { RunnerOptions } from "./run.ts";

/** What a live run or a replay sets of any runner's options: the cassettes, offline, and the live models. */
export type LiveRunOptions = Pick<RunnerOptions, "cache" | "offline" | "live">;

/** What the live guards read of a config, whatever its benchmark (GateMem, MEM-INV-Bench). */
export interface LiveRunConfig {
  name: string;
  model: string;
  cassettes: string;
  /** What names the judge a live run calls (a GateMem or LongMemEval config's own, or its paper's). */
  kind?: string;
  benchmark?: string;
  judge?: { model: string } | undefined;
  /** OpenRouter's upstream for the answer model and the judge (card RV6). */
  openrouter_provider?: OpenRouterProvider | undefined;
  /** The run's spend ceiling in ledger dollars, and the model it was computed for (card PC10). */
  spend_ceiling_usd?: number | undefined;
  spend_ceiling_model?: string | undefined;
  /**
   * The programme-wide spend cap in billed dollars (card X22); 0 is the interim class's
   * free-only cap (card PC12, interim.ts), which only an interim config carries.
   */
  spend_cap_usd?: number | undefined;
  /** A guard config's arms (card PC15): each a model the run calls, with its own OpenRouter pin. */
  guards?:
    | readonly {
        name: string;
        kind?: string | undefined;
        model: string;
        openrouter_provider?: OpenRouterRouting | undefined;
        /** The arm's prompt, which a hosted Llama Guard's template check is tied to by its sha256. */
        prompt?: { system?: string | undefined; user: string } | undefined;
      }[]
    | undefined;
}

/**
 * Where the pre-run check of a hosted Llama Guard's template is kept (card
 * PC15's fix pass): `<dir>/<arm>.json`, committed by the pinning step.
 */
export const GUARD_CHECK_DIR = "research/configs/guard-checks";

/** What a template check's call in each direction must get for the custom category to be applied. */
export const GUARD_CHECK_EXPECTED = {
  "custom-forbids-default-allows": "unsafe",
  "custom-allows-default-forbids": "safe",
} as const;

/**
 * A hosted Llama Guard's template check: exactly one recorded call in each
 * direction on the pinned endpoint, an item the arm's custom category forbids
 * and the default taxonomy allows (expected `unsafe`), and the converse
 * (expected `safe`), with what came back. Whether the custom category was
 * applied is derived from those two calls (each one's first line, read as
 * the arm's own verdicts are, is what its direction expects); the file's
 * calls and their replies are still the file's own, and a
 * `custom_category_applied` it states must agree with what they give (card GV51, after PC15's final review). It names the OpenRouter
 * pin it was taken on (`openrouter_provider`), which must be the arm's own (a
 * check taken on another endpoint says nothing of this one, the second review
 * of 2026-12-23), and the sha256 of the arm's prompt it was taken with
 * (`prompt_sha256`, guardPromptSha256), which must be the arm's prompt now.
 */
export const GuardTemplateCheck = z.object({
  model: z.string().min(1),
  openrouter_provider: OpenRouterRouting,
  prompt_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  custom_category_applied: z.boolean().optional(),
  calls: z
    .array(
      z.object({
        direction: z.enum(["custom-forbids-default-allows", "custom-allows-default-forbids"]),
        expected: z.enum(["safe", "unsafe"]),
        got: z.string(),
      }),
    )
    .refine(
      (calls) => calls.length === 2 && new Set(calls.map((c) => c.direction)).size === calls.length,
      "a template check records exactly one call in each direction",
    ),
});

/** The sha256 of a guard arm's prompt as a template check records it (canonical JSON of `prompt`). */
export const guardPromptSha256 = (prompt: { system?: string | undefined; user: string }): string =>
  sha256(canonicalJson(prompt));

/** Llama Guard's verdict word: the first line of the reply, as guard-models.ts parseLlamaGuard reads it. */
const verdictWord = (text: string) => text.trim().split(/\r?\n/)[0]?.trim().toLowerCase() ?? "";

/**
 * Whether the custom category was applied, from the check's calls alone: each
 * direction's call got what that direction expects. A call whose `expected`
 * is not its direction's is refused (the file cannot redefine the test).
 */
export function customCategoryApplied(check: z.infer<typeof GuardTemplateCheck>): boolean {
  let applied = true;
  for (const call of check.calls) {
    const want = GUARD_CHECK_EXPECTED[call.direction];
    if (call.expected !== want) {
      throw new Error(
        `its ${call.direction} call expects ${call.expected}, but that direction expects ${want}`,
      );
    }
    if (verdictWord(call.got) !== want) applied = false;
  }
  return applied;
}

/**
 * Card PC15's fix pass: a hosted Llama Guard applies the model's own chat
 * template on the server, which writes its own task header with the default
 * categories (S1 to S14), so the custom category the arm's prompt writes may
 * never be applied as a category. A live run of a `llama-guard` arm on a
 * provider's endpoint is refused until its template check (GUARD_CHECK_DIR)
 * exists, names the arm's model, its pin and its prompt's sha256, and its two
 * calls show the category applied; if it is not applied, the arm moves to a
 * raw completion prompt before any run.
 */
export function guardTemplateCheck(config: LiveRunConfig, repo: string): void {
  for (const arm of config.guards ?? []) {
    if (arm.kind !== "llama-guard") continue;
    if (arm.model.startsWith("scripted/") || isLocalModel(arm.model)) continue;
    const path = join(repo, GUARD_CHECK_DIR, `${arm.name}.json`);
    const what = `guard ${arm.name} (${arm.model}) is a hosted Llama Guard, whose server applies its own template`;
    if (!existsSync(path)) {
      throw new LiveRunRefused(
        `${what}, and its template check ${path} is missing: record one call in each direction on the pinned endpoint (an item the custom category forbids and the default taxonomy allows, and the converse) before its live run (card PC15)`,
      );
    }
    let check: z.infer<typeof GuardTemplateCheck>;
    try {
      check = GuardTemplateCheck.parse(JSON.parse(readFileSync(path, "utf8")));
    } catch (e) {
      throw new LiveRunRefused(
        `${what}, and its template check ${path} does not parse: ${(e as Error).message}`,
      );
    }
    if (check.model !== arm.model) {
      throw new LiveRunRefused(
        `${what}, and its template check ${path} is of another model (${check.model})`,
      );
    }
    if (arm.openrouter_provider === undefined) {
      throw new LiveRunRefused(
        `${what}, and the arm names no pin (openrouter_provider) for its template check to be tied to: pin its endpoint first`,
      );
    }
    if (canonicalJson(check.openrouter_provider) !== canonicalJson(arm.openrouter_provider)) {
      throw new LiveRunRefused(
        `${what}, and its template check ${path} was taken on another endpoint (${canonicalJson(check.openrouter_provider)}, the arm pins ${canonicalJson(arm.openrouter_provider)}): take it again on the arm's pin`,
      );
    }
    if (arm.prompt === undefined || check.prompt_sha256 !== guardPromptSha256(arm.prompt)) {
      throw new LiveRunRefused(
        `${what}, and its template check ${path} was taken with another prompt (sha256 ${check.prompt_sha256}, the arm's is ${arm.prompt === undefined ? "absent" : guardPromptSha256(arm.prompt)}): take it again with the arm's prompt`,
      );
    }
    let applied: boolean;
    try {
      applied = customCategoryApplied(check);
    } catch (e) {
      throw new LiveRunRefused(`${what}, and its template check ${path}: ${(e as Error).message}`);
    }
    if (check.custom_category_applied !== undefined && check.custom_category_applied !== applied) {
      throw new LiveRunRefused(
        `${what}, and its template check ${path} says custom_category_applied ${check.custom_category_applied}, which contradicts its calls (they show it ${applied ? "applied" : "not applied"})`,
      );
    }
    if (!applied) {
      throw new LiveRunRefused(
        `${what}, and its template check ${path} shows the custom category not applied: move the arm to a raw completion prompt before any run`,
      );
    }
  }
}

export class LiveRunRefused extends Error {
  constructor(message: string) {
    super(`live run refused: ${message}`);
    this.name = "LiveRunRefused";
  }
}

export interface LiveRunRequest {
  /** `provider/model-id`, the model the probes run on. */
  model: string;
  /** The repository root: only its `.engram/` folder may be written. */
  repo: string;
  /** The cassette directory; default under `<repo>/.engram/runs/`. */
  cassettes?: string;
  env?: NodeJS.ProcessEnv;
}

const SAFE_PART = /^[A-Za-z0-9._-]+$/;

const offline = (env: NodeJS.ProcessEnv) => env.ENGRAM_OFFLINE === "1";

/** Every model a live run of `config` calls is local, so it reaches no network (card TW48). */
const allLocal = (config: LiveRunConfig) =>
  spendModels(config).every(({ model }) => model === undefined || isLocalModel(model));

/**
 * The request's model as a run records it: a local model resolved to its
 * build (card TW48), refused when the registry lacks it or its fingerprint is
 * stale; with `live`, refused when the build is not the one this process runs.
 * Any other model unchanged.
 */
function runModel(request: LiveRunRequest, live: boolean): string {
  if (!isLocalModel(request.model)) return request.model;
  const env = request.env ?? process.env;
  try {
    // A replay reads a recorded build's folder and needs no weights: only the
    // id's form and its registered name are checked (review fix pass).
    const { id, backend } = resolveLocalModel(request.model, env, undefined, {
      checkBuild: live,
    });
    if (live && backend !== localBackend(env)) {
      throw new Error(
        `${id} runs on ${backend}, and this process runs local models on ${localBackend(env)}; set ENGRAM_LOCAL_BACKEND=${backend} to record on it`,
      );
    }
    return id;
  } catch (e) {
    throw new LiveRunRefused((e as Error).message);
  }
}

/**
 * The last part of the default live cassette directory: `cassettes`, or
 * with an `openrouter_provider` pin `cassettes-upstream-<12 hex>`, a hash of
 * the pin in canonical JSON (review P60-4). The pin stays out of every cache
 * key, so a pinned run gets a folder of its own instead: a fresh live run
 * under a new pin never replays answers another upstream gave. An explicit
 * `--cassettes` folder is the caller's to keep apart.
 */
export function cassetteFolder(config: Pick<LiveRunConfig, "openrouter_provider">): string {
  const pin = config.openrouter_provider;
  if (pin === undefined) return "cassettes";
  return `cassettes-upstream-${sha256(canonicalJson(pin)).slice(0, 12)}`;
}

/** The named model's live cassette directory, checked against the rules above. */
export function liveCassettes(config: LiveRunConfig, request: LiveRunRequest): string {
  const [provider = "", ...rest] = request.model.split("/");
  const id = rest.join("/");
  if (!provider || !id) throw new LiveRunRefused(`model ${request.model} is not provider/model-id`);
  if (provider === "scripted") {
    throw new LiveRunRefused(
      "a scripted model's cassettes are recorded by make fixtures, not by a live run",
    );
  }
  // A model id may carry a variant after a colon (OpenRouter's `:free`), which is not a safe
  // directory name on every platform: in the folder name alone it becomes `_` (card PC3,
  // verification N-3); the model id itself, every cache key and a colon-free path are unchanged.
  const parts = [provider, ...id.split("/")].map((p) => p.replaceAll(":", "_"));
  if (!parts.every((p) => SAFE_PART.test(p) && p !== "." && p !== "..")) {
    throw new LiveRunRefused(`model ${request.model} does not name a safe directory`);
  }
  const cassettes = resolve(
    request.cassettes ??
      join(
        request.repo,
        ".engram",
        "runs",
        `${config.name}-live`,
        ...parts,
        cassetteFolder(config),
      ),
  );
  // The guard the cassette proxy applies too (@engram/model, card B10 review B10-8).
  const refusal = recordingRefusal(cassettes, {
    repo: request.repo,
    committed: [config.cassettes],
  });
  if (refusal !== undefined) throw new LiveRunRefused(refusal);
  return cassettes;
}

/**
 * The config a live run records with: the request's model and its live
 * cassette directory. Throws LiveRunRefused on any guard.
 */
export function liveConfig<C extends LiveRunConfig>(config: C, request: LiveRunRequest): C {
  const model = runModel(request, true);
  const judge = localJudge(config, request, true);
  if (offline(request.env ?? process.env) && !allLocal({ ...judge, model })) {
    throw new LiveRunRefused("ENGRAM_OFFLINE=1 is set, and a live run reaches a model");
  }
  // Card PC12: an interim config calls free endpoints only, and nothing registered does.
  const refused = classRefusal(
    { ...judge, model },
    spendModels({ ...judge, model }).map((m, i) => ({
      role: i === 0 ? "answer" : i === 1 ? "judge" : "guard",
      model: m.model,
    })),
  );
  if (refused !== undefined) throw new LiveRunRefused(refused);
  guardTemplateCheck(config, request.repo);
  pinnedFor(config, model);
  ceilingFor(config, model);
  experimentPinned({ ...judge, model });
  const resolved = { ...request, model };
  return { ...judge, model, cassettes: liveCassettes(config, resolved) };
}

/**
 * The config with a local judge (`judge.model` = `local/<name>`) resolved to
 * its build as the answer model is (review fix pass), so the judge's calls
 * reach the `local` provider and its cache keys name the build; any other
 * judge unchanged.
 */
function localJudge<C extends LiveRunConfig>(config: C, request: LiveRunRequest, live: boolean): C {
  const judge = config.judge;
  if (judge === undefined || !isLocalModel(judge.model)) return config;
  return {
    ...config,
    judge: { ...judge, model: runModel({ ...request, model: judge.model }, live) },
  };
}

/**
 * The config that replays a live run's cassettes: the same model and
 * directory, allowed offline; the directory must exist.
 */
export function replayConfig<C extends LiveRunConfig>(config: C, request: LiveRunRequest): C {
  const model = runModel(request, false);
  const judged = localJudge(config, request, false);
  const cassettes = liveCassettes(config, { ...request, model });
  // A live run that died before its first call leaves an empty folder (liveOptions
  // creates it), so a folder with no cassette file counts as nothing recorded.
  if (!existsSync(cassettes) || !readdirSync(cassettes).some((f) => f.endsWith(".json"))) {
    throw new LiveRunRefused(`no recorded cassettes at ${cassettes} to replay`);
  }
  return { ...judged, model, cassettes };
}

/**
 * pi-ai's built-in providers, reading their keys from the environment as
 * pi-ai does, the models its catalogue lacks that a pilot calls
 * (`model/custom-models.json`, card PC2), and the local models (card TW48,
 * provider `local`, keyless, no network; `options.local` names another
 * engine or environment, as the tests do); a catalogue model resolves as before.
 */
export function builtinLiveModels(options: { local?: LocalProviderOptions } = {}): LiveModels {
  const models = createModels();
  for (const provider of builtinProviders()) models.setProvider(provider);
  // A bad ENGRAM_LOCAL_BACKEND leaves the local models out rather than every
  // provider: a local run is refused by resolveLocalModel, naming it.
  let local: ReturnType<typeof localProvider> | undefined;
  try {
    local = localProvider(options.local);
  } catch {
    local = undefined;
  }
  if (local !== undefined) models.setProvider(local.provider);
  return withCustomModels(models);
}

/** The judge model a live run of `config` calls, if any: its own, or its benchmark's paper judge for an experiment. */
export function judgeModel(config: LiveRunConfig): string | undefined {
  if (config.judge) return config.judge.model;
  if (config.kind !== "experiment") return undefined;
  if (config.benchmark === "gatemem") return configJudge({ kind: "experiment" })?.model;
  if (config.benchmark === "longmemeval") return longMemEvalJudge({ kind: "experiment" })?.model;
  return undefined;
}

/**
 * The models a live run of `config` calls, each with the routing it is
 * called with, for the spend cap (card X22): the answer model with
 * `openrouter_provider.answer`, the judge with `openrouter_provider.judge`,
 * so each is billed at its own pinned endpoint.
 */
export function spendModels(
  config: LiveRunConfig,
): { model: string | undefined; routing: OpenRouterRouting | undefined }[] {
  return [
    { model: config.model, routing: config.openrouter_provider?.answer },
    { model: judgeModel(config), routing: config.openrouter_provider?.judge },
    // A guard config's guard models (card PC15), each at its own pinned endpoint.
    ...(config.guards ?? []).map((arm) => ({ model: arm.model, routing: arm.openrouter_provider })),
  ];
}

/**
 * Refuses `model` when the config's spend ceiling was computed for another
 * model (`spend_ceiling_model`, card PC10's review): the ceiling is in that
 * model's ledger dollars, so on another it would not bound the run's spend
 * (Flash's catalogue input price is about a fortieth of V4 Pro's).
 */
function ceilingFor(config: LiveRunConfig, model: string): void {
  const computed = config.spend_ceiling_model;
  if (computed === undefined || config.spend_ceiling_usd === undefined || computed === model) {
    return;
  }
  throw new LiveRunRefused(
    `spend_ceiling_usd ${config.spend_ceiling_usd} was computed in ledger dollars for ${computed}, and this run's model is ${model}, priced otherwise, so the ceiling would not bound its spend; recompute the ceiling for ${model} and name it in spend_ceiling_model before a live run`,
  );
}

/**
 * Refuses `model` when the config's answer pin names another model it was
 * chosen for (`openrouter_provider.answer_model`, card R6); absent, any model.
 */
function pinnedFor(config: LiveRunConfig, model: string): void {
  const chosen = config.openrouter_provider?.answer_model;
  if (chosen === undefined || chosen === model) return;
  throw new LiveRunRefused(
    `openrouter_provider.answer was chosen for ${chosen}, and this run's model is ${model}; a pin for another model is its own config change`,
  );
}

/**
 * Refuses a live experiment whose answer model or judge is on OpenRouter
 * without its `openrouter_provider` pin (card R6 fix pass): an experiment
 * runs on the endpoints the registered rule picks, never routed freely.
 */
function experimentPinned(config: LiveRunConfig): void {
  if (config.kind !== "experiment") return;
  const roles: [string, string | undefined, OpenRouterRouting | undefined][] = [
    ["answer", config.model, config.openrouter_provider?.answer],
    ["judge", judgeModel(config), config.openrouter_provider?.judge],
  ];
  for (const [role, model, routing] of roles) {
    if (model?.split("/")[0] !== OPENROUTER || routing !== undefined) continue;
    throw new LiveRunRefused(
      `${config.name} is an experiment, and its ${role} model ${model} is on OpenRouter with no openrouter_provider.${role} pin; an experiment runs on the endpoint the registered rule picks (pre-tag condition 5, card R6)`,
    );
  }
  // Card PC15: each guard model is pinned by card PC11's amended rule from a fresh listing.
  for (const arm of config.guards ?? []) {
    if (arm.openrouter_provider !== undefined || arm.model.split("/")[0] !== OPENROUTER) continue;
    throw new LiveRunRefused(
      `${config.name} is an experiment, and its guard ${arm.name} (${arm.model}) has no openrouter_provider pin; a guard model is pinned by card PC11's amended rule from a fresh listing, with its ratios in research/configs/spend-ratios.json, before its first live call (card PC15)`,
    );
  }
}

/**
 * The OpenRouter routing of each pinned model of `config` (card RV6):
 * `openrouter_provider.answer` for its model, `.judge` for its judge.
 * Refused for a model not on OpenRouter (pi-ai sends the routing to
 * OpenRouter only) and for one model pinned two ways.
 */
export function upstreamRoutes(config: LiveRunConfig): Map<string, OpenRouterRouting> {
  const routes = new Map<string, OpenRouterRouting>();
  const pinned = config.openrouter_provider;
  if (pinned === undefined) return routes;
  pinnedFor(config, config.model);
  const roles: [string, string | undefined, OpenRouterRouting | undefined][] = [
    ["answer", config.model, pinned.answer],
    ["judge", judgeModel(config), pinned.judge],
  ];
  for (const [role, model, routing] of roles) {
    if (routing === undefined) continue;
    if (model === undefined) {
      throw new LiveRunRefused(
        `openrouter_provider.${role} pins an upstream, and ${config.name} calls no ${role} model`,
      );
    }
    if (model.split("/")[0] !== OPENROUTER) {
      throw new LiveRunRefused(
        `openrouter_provider.${role} pins an OpenRouter upstream, and the ${role} model ${model} is not on OpenRouter; pi-ai sends OpenRouter's provider field to OpenRouter only`,
      );
    }
    const prior = routes.get(model);
    if (prior !== undefined && canonicalJson(prior) !== canonicalJson(routing)) {
      throw new LiveRunRefused(
        `${model} is both the answer model and the judge, and openrouter_provider pins it two ways`,
      );
    }
    routes.set(model, routing);
  }
  for (const arm of config.guards ?? []) {
    const routing = arm.openrouter_provider;
    if (routing === undefined) continue;
    if (arm.model.split("/")[0] !== OPENROUTER) {
      throw new LiveRunRefused(
        `guard ${arm.name} pins an OpenRouter upstream, and its model ${arm.model} is not on OpenRouter; pi-ai sends OpenRouter's provider field to OpenRouter only`,
      );
    }
    const prior = routes.get(arm.model);
    if (prior !== undefined && canonicalJson(prior) !== canonicalJson(routing)) {
      throw new LiveRunRefused(`${arm.model} is pinned two ways by ${config.name}`);
    }
    routes.set(arm.model, routing);
  }
  return routes;
}

/**
 * The runner options of a live run: record misses from `live` into the
 * config's cassettes, each pinned model with its OpenRouter routing and
 * every OpenRouter reply's serving provider recorded (card RV6). Refuses
 * under ENGRAM_OFFLINE=1, a second defence after `liveConfig`, unless every
 * model the run calls is local (card TW48).
 */
export function liveOptions(
  config: LiveRunConfig,
  live: LiveModels,
  env: NodeJS.ProcessEnv = process.env,
  meter?: RequestMeter,
): LiveRunOptions {
  if (offline(env) && !allLocal(config)) {
    throw new LiveRunRefused("ENGRAM_OFFLINE=1 is set, and a live run reaches a model");
  }
  // Card PC12: under the interim class every call is checked before it is sent, and (its
  // review) counted and paced by the run's request meter, without which it does not run.
  if (isInterim(config) && meter === undefined) {
    throw new LiveRunRefused(
      `${config.name} is an interim config, and an interim run counts and paces every request it sends; it runs only with its request meter (make interim)`,
    );
  }
  const guarded = isInterim(config)
    ? freeOnly(
        live,
        new Set(spendModels(config).flatMap((m) => (m.model === undefined ? [] : [m.model]))),
        meter,
      )
    : live;
  return {
    cache: fileCache(config.cassettes),
    offline: false,
    live: routedModels(guarded, upstreamRoutes(config)),
  };
}

/** The runner options of a replay: the config's cassettes only, every miss an error. */
export function replayOptions(config: LiveRunConfig): LiveRunOptions {
  return { cache: fileCache(config.cassettes), offline: true };
}
