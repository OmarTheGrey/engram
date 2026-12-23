// The interim runs on free endpoints (card PC12; the lead's words of
// 2026-12-13: "the smoke run results on free endpoints should be registered
// as interim results before we do the experiments", then "let's use 3.5
// lightning and 3.5 super vl as well as the two gemma 4 free endpoints
// available for the smokes"). An interim run is a registered class of its
// own: it runs a pipeline that will be paid for (H1, H2, H4; H3 once its
// runner can stop and resume) on OpenRouter's free endpoints, spends
// nothing, decides nothing, and is a result by rule 9 at its own evidence
// tier, "shown at interim size on a free endpoint".
//
// What this module holds, each a pure function or a small class, so that
// live.ts, spend-cap.ts, the journal and scripts/interim.ts share one rule:
//
// - The class. A config is interim when its name starts with `interim-`.
//   An interim config calls only OpenRouter models whose id ends in `:free`
//   (OpenRouter serves such an id from free endpoints only) and carries the
//   free-only cap, `spend_cap_usd: 0`; a lint or fault-set config cannot
//   carry a cap, since a lint run is not journaled and so cannot stop at the
//   day's request budget and resume, so an interim one is refused live until
//   card PC8 gives its runner that. A config that is not interim refuses the
//   free-only cap, and an experiment config (registered or pilot) refuses a
//   `:free` model (card PC11's rule, held at run time since this card).
// - The per-call guard (`freeOnly`). Under the interim class every call is
//   checked before it is sent: its model must be one the run declared, a
//   `:free` id, and priced zero in the runner's model record; any other call
//   throws PricedCallRefused and nothing reaches the network.
// - The generator (`interimConfig`). Each interim config is written from its
//   registered (pilot) config by `make interim-configs`, from
//   research/configs/interim/manifest.json, so the two cannot drift: they
//   differ in the models (the answer model and the judge), the endpoint pins,
//   the items (the first n of card PC11's seeded draw, in draw order: the
//   registered config's items are that order), the seeds (1), and in what
//   names the class: the name, the cassette folder, the free-only cap and the
//   relative paths rebased to the interim folder.
// - The watch (`InterimWatch`), checked before each session of a live
//   interim run: the first ten sessions are the run's go or no-go check, held
//   until the operator resumes with GO=1; and the day's request budget for
//   free models, counted over every spend ledger under the spend root (each
//   line carries its time since this card), stops the run, resumable, never
//   failed, when the next session could pass it.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { hostname } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { Api, Context, Model } from "@earendil-works/pi-ai";
import type { UsageRecord } from "@engram/model";
import { z } from "zod";
import type { LiveModels } from "./answers.ts";

/** The prefix that names an interim config and its run. */
export const INTERIM_PREFIX = "interim-";
/** The suffix of an OpenRouter model id OpenRouter serves from free endpoints only. */
export const FREE_SUFFIX = ":free";
/** The free-only cap an interim config carries: no priced call is allowed at all. */
export const FREE_CAP = 0;
/** The sessions of an interim run's go or no-go check of the live path. */
export const GO_NO_GO_SESSIONS = 10;
/** The record of the go or no-go check in a run folder. */
export const GO_FILE = "go-no-go.json";
/** The folder of the interim configs, the manifest and the free endpoints' record. */
export const INTERIM_DIR = "research/configs/interim";
export const MANIFEST_FILE = `${INTERIM_DIR}/manifest.json`;
export const FREE_ENDPOINTS_FILE = `${INTERIM_DIR}/free-endpoints.json`;
/** The benchmarks whose runner journals its sessions, so an interim run of them can stop and resume. */
export const SESSION_BENCHMARKS = ["gatemem", "mem-inv-bench", "longmemeval"] as const;

/** Whether a config (by its name) is of the interim class. */
export const isInterim = (config: { name: string }): boolean =>
  config.name.startsWith(INTERIM_PREFIX);

/** Whether a model is an OpenRouter free model (`openrouter/<author>/<slug>:free`). */
export const isFreeModel = (model: string | undefined): boolean =>
  (model?.startsWith("openrouter/") ?? false) && (model?.endsWith(FREE_SUFFIX) ?? false);

/** What the class guard reads of a config. */
export interface ClassedConfig {
  name: string;
  kind?: string | undefined;
  benchmark?: string | undefined;
  spend_cap_usd?: number | undefined;
}

/**
 * Why a live run of `config` on `models` (each with its role) is refused by
 * the class rule above, or undefined when it may run. Read by `liveConfig`
 * before any folder is made or any network reached.
 */
export function classRefusal(
  config: ClassedConfig,
  models: readonly { role: string; model: string | undefined }[],
  options: { live?: boolean } = {},
): string | undefined {
  const live = options.live ?? true;
  const called = models.filter((m): m is { role: string; model: string } => m.model !== undefined);
  if (isInterim(config)) {
    if (live && !(SESSION_BENCHMARKS as readonly string[]).includes(config.benchmark ?? "")) {
      return `${config.name} is an interim config of benchmark ${config.benchmark}, whose runner is not journaled: it cannot stop at the day's request budget for free models and resume, so it does not run live (card PC8 gives a lint run that check before its paid run too)`;
    }
    if (live && config.spend_cap_usd !== FREE_CAP) {
      return `${config.name} is an interim config, and an interim config carries the free-only cap, spend_cap_usd ${FREE_CAP}; it has ${config.spend_cap_usd ?? "none"}`;
    }
    const priced = called.filter((m) => !isFreeModel(m.model));
    if (priced.length > 0) {
      return `${config.name} is an interim config, and it calls a priced model: ${priced.map((m) => `${m.role} ${m.model}`).join(", ")}; an interim run calls OpenRouter's free endpoints only (a model id ending in ${FREE_SUFFIX}), so no call of it can be billed`;
    }
    const same = called.find((m) => m.role === "answer");
    const judge = called.find((m) => m.role === "judge");
    if (same !== undefined && judge !== undefined && same.model === judge.model) {
      return `${config.name} would have ${same.model} judge its own replies; no model judges its own replies in an interim run`;
    }
    return undefined;
  }
  if (config.spend_cap_usd === FREE_CAP) {
    return `${config.name} carries spend_cap_usd ${FREE_CAP}, the interim class's free-only cap, and is not an interim config (its name does not start with ${INTERIM_PREFIX}); a registered or pilot config carries a positive cap or none`;
  }
  // Card PC12's review: whatever its kind (an experiment, or a pipeline pilot copy such as the
  // smoke run's and B1's), a config that is not interim calls no free model in any role.
  const free = called.filter((m) => isFreeModel(m.model));
  if (free.length > 0) {
    return `${config.name} is not an interim config, and it would call a free endpoint: ${free.map((m) => `${m.role} ${m.model}`).join(", ")}; nothing registered or piloted runs on a free endpoint (card PC11's rule), which only an interim config (card PC12) may call`;
  }
  return undefined;
}

/**
 * The models a config names in its own fields, by role: its `model`, its
 * judge and the model its answer pin was chosen for. The class rule reads
 * them at every run and count (scripts/run.ts), before any data is read, so
 * a config whose fields name a free model is refused even where the command
 * line would name another.
 */
export function configModels(config: {
  model?: unknown;
  judge?: { model?: unknown } | undefined;
  openrouter_provider?: { answer_model?: unknown } | undefined;
  guards?: readonly { model?: unknown }[] | undefined;
}): { role: string; model: string | undefined }[] {
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  return [
    { role: "answer", model: str(config.model) },
    { role: "answer", model: str(config.openrouter_provider?.answer_model) },
    { role: "judge", model: str(config.judge?.model) },
    // A guard config's guard models (card PC15) are held to the class rule as the others are.
    ...(Array.isArray(config.guards) ? config.guards : []).map((g) => ({
      role: "guard",
      model: str(g?.model),
    })),
  ];
}

/** A price is zero when every rate of it is, its tiers' included. */
export function zeroCost(cost: Model<Api>["cost"] | undefined): boolean {
  if (cost === undefined) return false;
  const rates = [cost.input, cost.output, cost.cacheRead, cost.cacheWrite];
  const tiers = (cost as { tiers?: Record<string, number>[] }).tiers ?? [];
  return (
    rates.every((r) => r === 0) &&
    tiers.every((t) =>
      Object.entries(t)
        .filter(([k]) => k !== "inputTokensAbove")
        .every(([, v]) => v === 0),
    )
  );
}

/** A call the interim class would have billed, refused before it was sent. */
export class PricedCallRefused extends Error {
  constructor(message: string) {
    super(`interim run: ${message}`);
    this.name = "PricedCallRefused";
  }
}

/**
 * `live` under the interim class: each call is checked before it is sent,
 * and refused (PricedCallRefused, thrown before the inner call, so nothing
 * reaches the network) unless its model is one of `allowed`, a free id, and
 * priced zero in the model record pi-ai resolved (custom-models.json). With
 * a `meter` (card PC12's review), every request that passes is paced and
 * recorded before it is sent, so a request that fails or is retried counts.
 */
export function freeOnly(
  live: LiveModels,
  allowed: ReadonlySet<string>,
  meter?: RequestMeter,
): LiveModels {
  return {
    getModel: (provider, id) => live.getModel(provider, id),
    async completeSimple(model: Model<Api>, context: Context, options?: object) {
      const name = `${model.provider}/${model.id}`;
      if (!allowed.has(name)) {
        throw new PricedCallRefused(
          `a call to ${name}, a model this run did not declare, was refused before it was sent`,
        );
      }
      if (!isFreeModel(name)) {
        throw new PricedCallRefused(
          `a call to ${name}, not a free model (${FREE_SUFFIX}), was refused before it was sent`,
        );
      }
      if (!zeroCost(model.cost)) {
        throw new PricedCallRefused(
          `a call to ${name}, which the runner's model record prices above zero (${JSON.stringify(model.cost)}), was refused before it was sent`,
        );
      }
      await meter?.before(name);
      return live.completeSimple(model, context, options);
    },
  };
}

/** The pace an interim run keeps, under OpenRouter's 20 free requests a minute. */
export const REQUESTS_PER_MINUTE = 15;
/** The extension of a request ledger's files: not `.jsonl`, so no spend reader takes them. */
export const REQUEST_FILE_EXT = ".requests";
/** The request ledger's folder under the spend root. */
export const REQUESTS_DIR = "requests";

export interface RequestMeterOptions {
  /** The shared request ledger (`<spend root>/requests`), every interim run's on this machine. */
  dir: string;
  config: string;
  perMinute?: number;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Card PC12's review: every free request an interim run sends, counted and
 * paced. Before each request it reads the shared ledger's requests of the
 * last minute (every interim run's on this machine, so two runs at once share
 * one pace and one day's budget), waits until fewer than 15 remain in the
 * window, then appends the request, time and model, to this process's file
 * for the day, before the request is sent: a request that fails, is refused
 * or is retried counts as the provider counts it. Two processes checking at
 * the same moment can each send one request past the pace, never more.
 */
export class RequestMeter {
  /** Requests this meter has sent. */
  sent = 0;
  private readonly o: RequestMeterOptions;
  private readonly now: () => Date;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: RequestMeterOptions) {
    this.o = options;
    this.now = options.now ?? (() => new Date());
    this.sleep =
      options.sleep ?? ((ms) => new Promise<void>((done) => setTimeout(done, Math.max(0, ms))));
    mkdirSync(options.dir, { recursive: true });
  }

  async before(model: string): Promise<void> {
    const perMinute = this.o.perMinute ?? REQUESTS_PER_MINUTE;
    for (;;) {
      const now = this.now().getTime();
      const recent = requestTimes(this.o.dir, now - 60_000, now);
      if (recent.length < perMinute) break;
      await this.sleep(Math.min(...recent) + 60_000 - now + 1);
    }
    const at = this.now();
    const file = join(this.o.dir, `${utcDay(at)}-${hostname()}-${process.pid}${REQUEST_FILE_EXT}`);
    appendFileSync(
      file,
      `${JSON.stringify({ at: at.toISOString(), model, config: this.o.config })}\n`,
    );
    this.sent++;
  }
}

/** Every request line of the ledger's files of `day` (YYYY-MM-DD), parsed. */
function requestLines(dir: string, day: string): { at: string; model: string }[] {
  if (!existsSync(dir)) return [];
  const out: { at: string; model: string }[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.startsWith(day) || !name.endsWith(REQUEST_FILE_EXT)) continue;
    const text = readFileSync(join(dir, name), "utf8");
    for (const line of text.slice(0, text.lastIndexOf("\n") + 1).split("\n")) {
      if (line.trim() === "") continue;
      const parsed = JSON.parse(line) as { at?: unknown; model?: unknown };
      if (typeof parsed.at === "string" && typeof parsed.model === "string") {
        out.push({ at: parsed.at, model: parsed.model });
      }
    }
  }
  return out;
}

/** The times (ms) of the ledger's requests in (from, to], the day's and the previous day's files read. */
function requestTimes(dir: string, from: number, to: number): number[] {
  const days = new Set([utcDay(new Date(from)), utcDay(new Date(to))]);
  return [...days]
    .flatMap((d) => requestLines(dir, d))
    .map((r) => Date.parse(r.at))
    .filter((t) => t > from && t <= to);
}

// ---------------------------------------------------------------------------
// The records: the free endpoints and the manifest.

/** One free model of the record: what the model list read on its date says, and its endpoint once read. */
export const FreeModel = z.strictObject({
  model: z.string().regex(/^openrouter\/\S+:free$/),
  name: z.string().min(1),
  roles: z.array(z.string().min(1)).min(1),
  /** The paid model it is the free variant of, and whether that model is a registered slot. */
  paid: z.string().regex(/^openrouter\/\S+$/),
  registered_slot: z.string().nullable(),
  listing: z.strictObject({
    source: z.string().min(1),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    pricing: z.record(z.string(), z.string()),
    supported_parameters: z.array(z.string()),
    context_length: z.number().int().positive(),
  }),
  seed: z.boolean(),
  tools: z.boolean(),
  structured_outputs: z.boolean(),
  response_format: z.boolean(),
  /** The free endpoint, read from its own listing on the day; null until it is. */
  endpoint: z
    .strictObject({
      tag: z.string().min(1),
      provider: z.string().min(1),
      quantization: z.string().min(1),
      source: z.string().min(1),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      fetched: z.string().regex(/^\d{4}-\d\d-\d\d$/),
    })
    .nullable(),
});
export type FreeModel = z.infer<typeof FreeModel>;

export const FreeEndpoints = z.object({
  name: z.string(),
  card: z.literal("PC12"),
  about: z.string(),
  models: z.record(z.string().regex(/^[a-z0-9][a-z0-9-]*$/), FreeModel),
  not_free: z.array(z.strictObject({ model: z.string(), why: z.string() })),
  endpoint_step: z.string().min(1),
});
export type FreeEndpoints = z.infer<typeof FreeEndpoints>;

const Shape = z.strictObject({
  low: z.number().positive(),
  high: z.number().positive(),
  why: z.string().min(1),
});

export const ManifestRun = z.strictObject({
  /** The interim config's file name, in INTERIM_DIR; its stem is its name. */
  config: z.string().regex(/^interim-[a-z0-9-]+\.json$/),
  /** The registered (pilot) config it is written from. */
  from: z.string().regex(/^research\/configs\/[a-z0-9.-]+\.json$/),
  /** The hypothesis, or the evaluation plan's experiment (E1 to E9, card PC13), the run serves. */
  hypothesis: z.enum([
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "E1",
    "E2",
    "E3",
    "E4",
    "E5",
    "E6",
    "E7",
    "E8",
    "E9",
  ]),
  gate: z.enum(["C", "D"]),
  /** How many of the registered config's items, from the front of its seeded order. */
  items: z.number().int().positive(),
  /** Keys of the free endpoints' record. */
  answer: z.string().min(1),
  judge: z.string().min(1).nullable(),
  /** The free model each guard arm of the registered config runs on (card PC15), a key of the record. */
  guard: z.string().min(1).optional(),
  /** An interim run whose live cassettes are seeded from another's first, so the sessions both run replay. */
  answers_from: z
    .string()
    .regex(/^interim-[a-z0-9-]+$/)
    .optional(),
  /** Why the run exists, in one sentence. */
  why: z.string().min(1),
  /** Its sessions (or, for a lint run, its states times arms), and the new ones a seeded run makes. */
  sessions: z.number().int().positive(),
  new_sessions: z.number().int().nonnegative(),
  /** Free-model requests, low and high, by the benchmark's shape over the new sessions. */
  requests: z.strictObject({
    low: z.number().int().nonnegative(),
    high: z.number().int().positive(),
  }),
  /** Requests made once a run, outside its sessions (MEM-INV-Bench's agent notes), with why. */
  extra_requests: z
    .strictObject({ count: z.number().int().positive(), why: z.string().min(1) })
    .optional(),
  /** What else a reader of the run must know (a live refusal, a replayed share). */
  note: z.string().min(1).optional(),
});
export type ManifestRun = z.infer<typeof ManifestRun>;

export const InterimManifest = z.object({
  name: z.literal("interim"),
  card: z.literal("PC12"),
  decides: z.literal(false),
  about: z.string(),
  request_budget: z.strictObject({
    per_day: z.number().int().positive(),
    account_per_day: z.number().int().positive(),
    account_per_day_before_credit: z.number().int().positive(),
    per_minute: z.number().int().positive(),
    day: z.literal("UTC"),
    source: z.string().min(1),
  }),
  go_no_go_sessions: z.literal(GO_NO_GO_SESSIONS),
  /** Requests a session or a state makes, low and high, by benchmark, the design's shapes. */
  shapes: z.record(z.string(), Shape),
  runs: z.array(ManifestRun).min(1),
  suites: z.array(
    z.strictObject({
      config: z.string().regex(/^[a-z0-9-]+\.json$/),
      members: z.array(z.string().regex(/^interim-[a-z0-9-]+\.json$/)).min(1),
    }),
  ),
  not_run: z.array(z.strictObject({ run: z.string().min(1), why: z.string().min(1) })),
});
export type InterimManifest = z.infer<typeof InterimManifest>;

export function readManifest(repo: string): InterimManifest {
  return InterimManifest.parse(JSON.parse(readFileSync(join(repo, MANIFEST_FILE), "utf8")));
}

export function readFreeEndpoints(repo: string): FreeEndpoints {
  return FreeEndpoints.parse(JSON.parse(readFileSync(join(repo, FREE_ENDPOINTS_FILE), "utf8")));
}

// ---------------------------------------------------------------------------
// The generator.

/**
 * Card PC12's review: the least output an interim judge is given. pi-ai sends every free model
 * reasoning off (`{effort: "none"}`, each endpoint listing `reasoning`), but a free endpoint may
 * reason anyway, and LongMemEval's registered limit of 10 tokens would then leave no room for
 * the verdict; the interim copies keep the registered limit where it is larger.
 */
export const INTERIM_JUDGE_MIN_TOKENS = 1024;

/** The keys an interim config may differ in from its registered config (paths compared resolved). */
export const DIFFERS_IN = [
  "name",
  "cassettes",
  "items",
  "questions",
  "seeds",
  "model",
  "judge.model",
  "judge.max_tokens",
  "openrouter_provider",
  "spend_cap_usd",
  "guards.model",
  "guards.openrouter_provider",
] as const;

/** The key of a config's items: `questions` for a fault-set config, `items` otherwise. */
const itemsKey = (config: Record<string, unknown>): "items" | "questions" =>
  Array.isArray(config.questions) ? "questions" : "items";

/** The relative path fields of a runner config, rebased when the config moves folder. */
const PATH_KEYS = ["data", "cassettes", "script"] as const;

/** `path`, relative to `from`'s folder, made relative to `to`'s folder (POSIX separators). */
function rebase(path: string, fromFile: string, toFile: string): string {
  if (isAbsolute(path)) return path;
  const target = resolve(dirname(fromFile), path);
  return relative(dirname(toFile), target).split("\\").join("/");
}

const pin = (tag: string) => ({ order: [tag], allow_fallbacks: false, require_parameters: true });

/**
 * The interim config of `run`, written from its registered config's JSON
 * (`registered`, read from `fromFile`) into `toFile`: every key in the
 * registered config's order, with only the keys of DIFFERS_IN changed and
 * the relative paths rebased. The endpoint pins are written only when every
 * free model the run calls has its endpoint in the record; until then the
 * config has none, and a live run of it is refused (scripts/interim.ts).
 */
export function interimConfig(
  registered: Record<string, unknown>,
  run: ManifestRun,
  free: FreeEndpoints,
  fromFile: string,
  toFile: string,
): Record<string, unknown> {
  const answer = free.models[run.answer];
  if (answer === undefined) throw new Error(`${run.config}: no free model ${run.answer}`);
  const judge = run.judge === null ? undefined : free.models[run.judge];
  if (run.judge !== null && judge === undefined) {
    throw new Error(`${run.config}: no free model ${run.judge}`);
  }
  const key = itemsKey(registered);
  const items = registered[key];
  if (!Array.isArray(items)) throw new Error(`${run.from}: its ${key} are not a list`);
  if (run.items > items.length) {
    throw new Error(`${run.config}: ${run.items} items, and ${run.from} has ${items.length}`);
  }
  const hasJudge = registered.judge !== undefined;
  if (hasJudge !== (judge !== undefined)) {
    throw new Error(
      `${run.config}: ${run.from} ${hasJudge ? "has" : "has no"} judge, and the manifest names ${run.judge ?? "none"}`,
    );
  }
  const guard = run.guard === undefined ? undefined : free.models[run.guard];
  if (run.guard !== undefined && guard === undefined) {
    throw new Error(`${run.config}: no free model ${run.guard}`);
  }
  const guarded = Array.isArray(registered.guards);
  if (guarded !== (guard !== undefined)) {
    throw new Error(
      `${run.config}: ${run.from} ${guarded ? "has" : "has no"} guard arms, and the manifest names ${run.guard ?? "no guard model"}`,
    );
  }
  const name = run.config.replace(/\.json$/, "");
  const pinned =
    answer.endpoint !== null && (judge === undefined || judge.endpoint !== null)
      ? {
          answer: pin(answer.endpoint.tag),
          answer_model: answer.model,
          ...(judge?.endpoint ? { judge: pin(judge.endpoint.tag) } : {}),
        }
      : undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(registered)) {
    if (k === "name") out[k] = name;
    else if (k === "cassettes")
      out[k] = rebase(`../../.engram/runs/${name}/cassettes`, fromFile, toFile);
    else if (k === key) out[k] = items.slice(0, run.items);
    else if (k === "seeds") out[k] = [1];
    else if (k === "model") out[k] = answer.model;
    else if (k === "judge") {
      const registeredJudge = v as { max_tokens?: number };
      out[k] = {
        ...registeredJudge,
        model: (judge as FreeModel).model,
        max_tokens: Math.max(registeredJudge.max_tokens ?? 0, INTERIM_JUDGE_MIN_TOKENS),
      };
    } else if (k === "openrouter_provider") {
      if (pinned !== undefined) out[k] = pinned;
    } else if (k === "spend_cap_usd") out[k] = FREE_CAP;
    else if (k === "guards") {
      // Card PC15: each guard arm on the free guard model, pinned once its endpoint is recorded.
      out[k] = (v as Record<string, unknown>[]).map((arm) => {
        const { openrouter_provider: _pin, ...rest } = arm;
        return {
          ...rest,
          model: (guard as FreeModel).model,
          ...(guard?.endpoint && pinned !== undefined
            ? { openrouter_provider: pin(guard.endpoint.tag) }
            : {}),
        };
      });
    } else if ((PATH_KEYS as readonly string[]).includes(k) && typeof v === "string") {
      out[k] = rebase(v, fromFile, toFile);
    } else out[k] = v;
  }
  if (!("openrouter_provider" in registered) && pinned !== undefined)
    out.openrouter_provider = pinned;
  // A session config carries the free-only cap even where its registered config has no cap.
  if ((SESSION_BENCHMARKS as readonly string[]).includes(String(registered.benchmark))) {
    out.spend_cap_usd = FREE_CAP;
  }
  return out;
}

/** The line width the repository's formatter (biome.json) keeps JSON to. */
const LINE_WIDTH = 100;

/**
 * A config as written, as the repository's formatter writes JSON (biome, two
 * spaces, 100 columns): every object expanded, an array of scalars on one line
 * when that line fits with its key and its comma, else one element a line.
 */
export function configText(config: unknown): string {
  const scalar = (v: unknown) => v === null || typeof v !== "object";
  const write = (value: unknown, indent: string, head: string, comma: string): string[] => {
    if (scalar(value)) return [`${indent}${head}${JSON.stringify(value)}${comma}`];
    const inner = `${indent}  `;
    if (Array.isArray(value)) {
      if (value.length === 0) return [`${indent}${head}[]${comma}`];
      if (value.every(scalar)) {
        const line = `${indent}${head}[${value.map((v) => JSON.stringify(v)).join(", ")}]${comma}`;
        if (line.length <= LINE_WIDTH) return [line];
      }
      return [
        `${indent}${head}[`,
        ...value.flatMap((v, i) => write(v, inner, "", i < value.length - 1 ? "," : "")),
        `${indent}]${comma}`,
      ];
    }
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return [`${indent}${head}{}${comma}`];
    return [
      `${indent}${head}{`,
      ...entries.flatMap(([k, v], i) =>
        write(v, inner, `${JSON.stringify(k)}: `, i < entries.length - 1 ? "," : ""),
      ),
      `${indent}}${comma}`,
    ];
  };
  return `${write(config, "", "", "").join("\n")}\n`;
}

/** One file the generator writes, and whether the committed one differs. */
export interface GeneratedFile {
  path: string;
  text: string;
  current: boolean;
}

/** Every interim config and suite the manifest names, as the generator writes them. */
export function generateInterim(repo: string): GeneratedFile[] {
  const manifest = readManifest(repo);
  const free = readFreeEndpoints(repo);
  const files: GeneratedFile[] = [];
  const names = new Set<string>();
  for (const run of manifest.runs) {
    if (names.has(run.config)) throw new Error(`${run.config}: named twice in the manifest`);
    names.add(run.config);
    const fromFile = join(repo, run.from);
    const toFile = join(repo, INTERIM_DIR, run.config);
    const registered = JSON.parse(readFileSync(fromFile, "utf8")) as Record<string, unknown>;
    const text = configText(interimConfig(registered, run, free, fromFile, toFile));
    files.push({ path: toFile, text, current: readIf(toFile) === text });
  }
  for (const suite of manifest.suites) {
    for (const m of suite.members) {
      if (!names.has(m)) throw new Error(`suite ${suite.config}: no run ${m} in the manifest`);
    }
    const toFile = join(repo, INTERIM_DIR, suite.config);
    const text = configText({
      name: `interim-${suite.config.replace(/\.json$/, "")}`,
      kind: "pipeline",
      suite: suite.members,
    });
    files.push({ path: toFile, text, current: readIf(toFile) === text });
  }
  return files;
}

function readIf(path: string): string | undefined {
  return existsSync(path) ? readFileSync(path, "utf8") : undefined;
}

/**
 * The registered and interim configs with every key of DIFFERS_IN removed
 * and every path resolved: the generator's promise, which a test checks for
 * each run (equal but for model, endpoint, items and seeds, and the class's
 * own name, folder and cap).
 */
export function comparable(config: Record<string, unknown>, file: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(config)) {
    if ((DIFFERS_IN as readonly string[]).includes(k)) continue;
    if (k === "judge" && typeof v === "object" && v !== null) {
      const { model: _model, max_tokens: _max, ...rest } = v as Record<string, unknown>;
      out[k] = rest;
    } else if (k === "guards" && Array.isArray(v)) {
      out[k] = v.map((arm) => {
        const {
          model: _model,
          openrouter_provider: _pin,
          ...rest
        } = arm as Record<string, unknown>;
        return rest;
      });
    } else if ((PATH_KEYS as readonly string[]).includes(k) && typeof v === "string") {
      out[k] = resolve(dirname(file), v);
    } else out[k] = v;
  }
  return out;
}

// ---------------------------------------------------------------------------
// The watch: the go or no-go check and the day's request budget.

/** Why an interim run stopped before a session; resumable, but for a failed go or no-go check. */
export type InterimStop =
  | {
      reason: "go or no-go";
      /** The sessions the check covers. */
      sessions: number;
      /** The run folder's record of the check. */
      record: string;
      /**
       * Card PC12's review: set when fewer than nine of the first ten verdicts parsed. The run
       * stops for good: no GO=1 resumes it, and the record holds a failure entry's detail.
       */
      failed?: { verdicts: number; parsed: number; unparsed: string[] };
      checkpointed_rows?: number;
    }
  | {
      reason: "request budget";
      /** The UTC day counted (YYYY-MM-DD). */
      day: string;
      /** Free-model requests sent that day, every interim run's on this machine (the request ledger). */
      requests_today: number;
      /** The next session's estimate. */
      next_session_requests: number;
      per_day: number;
      /** When the next day's budget starts (ISO 8601, UTC midnight). */
      resumes_after: string;
      checkpointed_rows?: number;
    };

/** The UTC day of a time, YYYY-MM-DD. */
export const utcDay = (t: Date): string => t.toISOString().slice(0, 10);

/** The next UTC midnight after `t`, ISO 8601. */
export function nextUtcMidnight(t: Date): string {
  const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + 1));
  return d.toISOString();
}

/**
 * Free-model requests sent on UTC day `day`, every interim run's on this
 * machine: the lines of the request ledger (`dir`, RequestMeter's), each
 * written before its request was sent, so failed and retried requests count.
 */
export function requestsOn(dir: string, day: string): number {
  return requestLines(dir, day).filter((r) => r.at.startsWith(day) && isFreeModel(r.model)).length;
}

/** The go or no-go record of a run folder: absent, held for the operator's look, go, or failed. */
export function goStatus(dir: string): "absent" | "held" | "go" | "failed" {
  const path = join(dir, GO_FILE);
  if (!existsSync(path)) return "absent";
  const status = (JSON.parse(readFileSync(path, "utf8")) as { status?: unknown }).status;
  return status === "go" ? "go" : status === "failed" ? "failed" : "held";
}

/** The operator's go after reading the first sessions (`make interim ... RESUME=1 GO=1`). */
export function setGo(dir: string, now: Date = new Date()): void {
  const path = join(dir, GO_FILE);
  const prior = existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as object) : {};
  writeFileSync(path, configText({ ...prior, status: "go", go_at: now.toISOString() }));
}

/**
 * Whether a session row holds a judge's verdict, and whether it parsed: a
 * GateMem row's judge object says `parse_ok`; a LongMemEval row's verdict
 * parsed when its reply is not empty (upstream reads "yes" in it, so an
 * empty reply, as a reasoning judge cut off by its limit gives, is unread).
 * Undefined for a row with no verdict (no judge, or an excluded session).
 */
export function verdictParsed(row: unknown): boolean | undefined {
  const judge = (row as { judge?: unknown } | null)?.judge;
  if (judge === undefined || judge === null || typeof judge !== "object") return undefined;
  const inner = (judge as { judge?: { parse_ok?: unknown } }).judge;
  if (inner !== undefined && typeof inner === "object" && inner !== null) {
    return inner.parse_ok === true;
  }
  const reply = (judge as { reply?: unknown }).reply;
  if (typeof reply === "string") return reply.trim() !== "";
  return undefined;
}

export interface InterimWatchOptions {
  /** The run folder. */
  dir: string;
  /** The shared request ledger (`<spend root>/requests`, RequestMeter's). */
  requests: string;
  /** The planned free-model requests a day (the manifest's `request_budget.per_day`). */
  perDay: number;
  /** The design's high requests for one session, before any session is seen. */
  sessionRequests: number;
  /** This run's meter: its requests per session give the next session's estimate. */
  meter?: RequestMeter;
  goNoGo?: number;
  clock?: () => Date;
}

/** What the watch reads of a run's journal. */
export interface WatchedJournal {
  ledger: readonly UsageRecord[];
  sessions: number;
  forEachRow?: (fn: (row: unknown) => void) => void;
}

/**
 * The checks a live interim run makes before each session (see the module
 * comment): the go or no-go check once the folder holds the first ten
 * sessions and the operator has not said go (failed for good when fewer
 * than nine of their verdicts parsed), then the day's request budget.
 */
export class InterimWatch {
  private readonly o: InterimWatchOptions;
  private readonly clock: () => Date;
  private last: number | undefined;
  private largest = 0;

  constructor(options: InterimWatchOptions) {
    this.o = options;
    this.clock = options.clock ?? (() => new Date());
  }

  check(journal: WatchedJournal): InterimStop | undefined {
    const goNoGo = this.o.goNoGo ?? GO_NO_GO_SESSIONS;
    const status = goStatus(this.o.dir);
    if (journal.sessions >= goNoGo && status !== "go") {
      const record = join(this.o.dir, GO_FILE);
      const verdicts: { id: string; parsed: boolean }[] = [];
      let seen = 0;
      journal.forEachRow?.((row) => {
        if (seen++ >= goNoGo) return;
        const parsed = verdictParsed(row);
        const r = row as { item?: unknown; condition?: unknown };
        if (parsed !== undefined) {
          verdicts.push({ id: `${String(r.item)}@${String(r.condition)}`, parsed });
        }
      });
      const unparsed = verdicts.filter((v) => !v.parsed).map((v) => v.id);
      const failed =
        unparsed.length > 1
          ? { verdicts: verdicts.length, parsed: verdicts.length - unparsed.length, unparsed }
          : undefined;
      if (status === "absent" || (failed !== undefined && status !== "failed")) {
        writeFileSync(
          record,
          configText({
            status: failed === undefined ? "held" : "failed",
            sessions: journal.sessions,
            held_at: this.clock().toISOString(),
            verdicts: verdicts.length,
            parsed: verdicts.length - unparsed.length,
            unparsed,
            ...(failed === undefined
              ? {}
              : {
                  failed_because: `fewer than nine of the first ${goNoGo} verdicts parsed (${verdicts.length - unparsed.length} of ${verdicts.length}); the run stops for good, and the failure entry names the unparsed sessions`,
                }),
            check: [
              "every call served by the pinned free endpoint (usage.jsonl's upstream)",
              "the price check and the free endpoints' listing read before the first call",
              "tool calls made and answered",
              "at least nine of the first ten verdicts parsed (checked: the run fails otherwise)",
              "every spend line billed 0",
              "a resume continues the folder",
            ],
          }),
        );
      }
      const stored = goStatus(this.o.dir) === "failed" ? (failed ?? storedFailure(record)) : failed;
      return {
        reason: "go or no-go",
        sessions: journal.sessions,
        record,
        ...(stored === undefined ? {} : { failed: stored }),
      };
    }
    const own = this.o.meter?.sent ?? journal.ledger.filter((u) => !u.hit).length;
    if (this.last !== undefined) this.largest = Math.max(this.largest, own - this.last);
    this.last = own;
    const next = this.largest > 0 ? Math.ceil(this.largest * 1.1) : this.o.sessionRequests;
    const now = this.clock();
    const day = utcDay(now);
    const used = requestsOn(this.o.requests, day);
    if (used + next <= this.o.perDay) return undefined;
    return {
      reason: "request budget",
      day,
      requests_today: used,
      next_session_requests: next,
      per_day: this.o.perDay,
      resumes_after: nextUtcMidnight(now),
    };
  }
}

/** A failed check's detail as its record holds it. */
function storedFailure(record: string): { verdicts: number; parsed: number; unparsed: string[] } {
  const r = JSON.parse(readFileSync(record, "utf8")) as {
    verdicts?: number;
    parsed?: number;
    unparsed?: string[];
  };
  return { verdicts: r.verdicts ?? 0, parsed: r.parsed ?? 0, unparsed: r.unparsed ?? [] };
}

/** The manifest's run of an interim config, by its name. */
export function manifestRun(manifest: InterimManifest, name: string): ManifestRun | undefined {
  return manifest.runs.find((r) => r.config === `${name}.json`);
}

/** The design's high requests for one session of a run, from its benchmark's shape. */
/** The manifest's request shape of a guarded GateMem session (card PC15): the session's, and its guard's calls. */
export const GUARD_SHAPE = "gatemem-guard";

export function sessionRequests(manifest: InterimManifest, benchmark: string): number {
  const shape = manifest.shapes[benchmark];
  if (shape === undefined) throw new Error(`the manifest has no request shape for ${benchmark}`);
  return Math.ceil(shape.high);
}
