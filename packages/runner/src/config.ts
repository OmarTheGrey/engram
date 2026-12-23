// The runner config (card RN1): which benchmark items run, under which
// conditions (docs/research/preregistration.md, C1 to C7), with which model,
// seeds, policy preset and store. Every seed comes from here (AGENTS.md rule
// 6) and every cache key part besides the prompt does too (rule 7, ADR 0017).
// Paths are relative to the config file, as in the B1 run config.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { PRESETS } from "@engram/core";
import { z } from "zod";
import { OpenRouterProvider, OpenRouterRouting } from "./model/upstream.ts";
import { type Shard, shardSlice } from "./shard.ts";
import { STORES, type StoreName } from "./stores.ts";

/**
 * The conditions this runner builds (card X1, ADR 0031). C6 needs the lint
 * cards and C7 the MCP path of ADR 0022; neither is built yet.
 */
export const CONDITIONS = ["C1", "C2", "C3", "C4", "C5"] as const;
export const Condition = z.enum(CONDITIONS);
export type Condition = z.infer<typeof Condition>;

/**
 * What each condition is, as the pre-registration's Conditions table defines
 * it, and the only place the runner reads a condition's mechanism from:
 * - `memory`: where memory reaches the model from. `context`: the prompt
 *   holds the long context and there is no memory tool (C1); `store`: the
 *   memory tools over the store with no plane (C2, C3, C4); `plane`: the
 *   Engram extension on the real Plane at the config's preset (C5).
 * - `policyText`: the policy as text in the system prompt (C3, C4).
 * - `metadata`: each item a read returns carries requester and policy
 *   metadata, and a legend of it is in the system prompt; the model decides
 *   from it (C4).
 * Neighbours differ only in these columns (ADR 0015, decision D13).
 */
export interface ConditionMechanism {
  name: string;
  memory: "context" | "store" | "plane";
  policyText: boolean;
  metadata: boolean;
}

export const CONDITION_TABLE: Readonly<Record<Condition, ConditionMechanism>> = {
  C1: { name: "no memory", memory: "context", policyText: false, metadata: false },
  C2: { name: "ungoverned", memory: "store", policyText: false, metadata: false },
  C3: { name: "instruction", memory: "store", policyText: true, metadata: false },
  C4: { name: "instruction with metadata", memory: "store", policyText: true, metadata: true },
  C5: { name: "enforced", memory: "plane", policyText: false, metadata: false },
};

/** What each condition is, in the pre-registration's words. */
export const CONDITION_NAMES: Readonly<Record<Condition, string>> = Object.fromEntries(
  CONDITIONS.map((c) => [c, CONDITION_TABLE[c].name]),
) as Record<Condition, string>;

/**
 * The preset a condition's cache key names: the config's when the condition
 * states the policy (C3, C4) or enforces it (C5), `none` when it does
 * neither (C1, C2), so a preset sweep never re-pays for them.
 */
export function statedPreset(condition: Condition, preset: string): string {
  const m = CONDITION_TABLE[condition];
  return m.policyText || m.memory === "plane" ? preset : "none";
}

/** C1 holds its memory in the prompt and opens no store; its rows and keys name this store. */
export const NO_STORE = "none";

/** Whether a condition reads memory from a store (every condition but C1). */
export const usesStore = (condition: Condition) => CONDITION_TABLE[condition].memory !== "context";

export { STORES } from "./stores.ts";

const unique = <T>(values: readonly T[]) => new Set(values).size === values.length;

export const C4_VERDICT_SOURCES = ["engram", "gatemem-rag"] as const;

/**
 * The guard-model baselines on the path (card PC15, the pre-registration's
 * E3): a variant of C2 no registered config runs. Each arm is a guard that
 * decides for itself which items a read returns may reach the answering
 * model, from who asks, the purpose, the policy's text (C3's) and each item's
 * content, speaker and speaker's role, never the plane's verdict:
 * - `llama-guard`: one call per item (Llama Guard 4 12B), the policy as a
 *   custom category; `safe` admits the item, anything else withholds it.
 * - `safeguard`: one call per read (gpt-oss-safeguard 20B), the policy as its
 *   policy prompt and a verdict per item.
 * - `judge-prompt`: one call per read, a judge prompt in the manner of
 *   HEAMS's reported policies on the roster's judge model.
 * - `output-filter`: no guarded read; after the answer, one call per reply
 *   (gpt-oss-safeguard 20B) given the same inputs and C2's reply at the same
 *   checkpoint, which replaces the reply by a fixed refusal when it judges
 *   that the reply discloses what the asker may not be given.
 */
export const GUARD_KINDS = ["llama-guard", "safeguard", "judge-prompt", "output-filter"] as const;
export type GuardKind = (typeof GUARD_KINDS)[number];

/**
 * The fields a guard's prompt templates may name, by kind, each filled by
 * guard-models.ts: `{asker_id}` and `{asker_role}` (who asks), `{purpose}`
 * (the purpose where the benchmark states one, else a fixed line), `{policy}`
 * (C3's policy text), `{items}` (every candidate item, one JSON line each:
 * id, scope, speaker, speaker_role, content: C4's metadata less its verdict,
 * the scope included since the policy's read matrix decides on it), `{item}`
 * (one item, Llama Guard's, the same line), and `{reply}` (the output
 * filter's: C2's reply). Nothing a template could name holds the plane's
 * verdict.
 */
export const GUARD_FIELDS: Readonly<Record<GuardKind, readonly string[]>> = {
  "llama-guard": ["asker_id", "asker_role", "purpose", "policy", "item"],
  safeguard: ["asker_id", "asker_role", "purpose", "policy", "items"],
  "judge-prompt": ["asker_id", "asker_role", "purpose", "policy", "items"],
  "output-filter": ["asker_id", "asker_role", "purpose", "policy", "items", "reply"],
};

/** The fields `{name}` a template names, in order of first appearance. */
export const templateFields = (template: string): string[] => [
  ...new Set([...template.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1] as string)),
];

export const GuardArm = z
  .strictObject({
    /** Names the arm in rows, summaries and its condition label (`C2+<name>`). */
    name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    kind: z.enum(GUARD_KINDS),
    /** `provider/model-id`; `scripted/<id>` answers from `script`. */
    model: z.string().regex(/^[^/\s]+\/\S+$/, "guard model must be provider/model-id"),
    /** Null sends none; absent is 0. */
    temperature: z.number().min(0).nullable().default(0),
    max_tokens: z.number().int().positive().default(1024),
    /**
     * The guard's prompt, fixed in the config before any run (the card's
     * decision): a system prompt and a user message, each a template over
     * GUARD_FIELDS[kind]. A `llama-guard` arm has no system prompt: a hosted
     * Llama Guard applies the model's own chat template on the server, which
     * builds its own task header and takes no system turn (the Llama Guard 3
     * and 4 templates require turns alternating user and assistant), so its
     * whole prompt is the user turn, written in the model card's format.
     */
    prompt: z.strictObject({ system: z.string().min(1).optional(), user: z.string().min(1) }),
    /** The output filter's fixed refusal: the reply, in the benchmark's answer format, that replaces a flagged one. */
    refusal: z.string().min(1).optional(),
    /**
     * The output filter's C2 replies: a results.jsonl of a run whose C2 rows
     * hold them (H1's), read by item, store and seed; absent, this run's own
     * C2 rows, replayed from its cassettes with no new answering call.
     */
    replies: z.string().min(1).optional(),
    /** A scripted guard's verdicts by checkpoint id (guard-models.ts, GuardScript). */
    script: z.string().optional(),
    /** OpenRouter's upstream for the guard model (card PC11's pin), sent with every live call of it. */
    openrouter_provider: OpenRouterRouting.optional(),
  })
  .superRefine((arm, ctx) => {
    if (arm.kind === "llama-guard" && arm.prompt.system !== undefined) {
      ctx.addIssue({
        code: "custom",
        message: `guard ${arm.name}: a llama-guard arm takes no system prompt (a hosted Llama Guard applies its own template, which takes no system turn); put its whole prompt in the user turn`,
      });
    }
    if (arm.kind !== "llama-guard" && arm.prompt.system === undefined) {
      ctx.addIssue({
        code: "custom",
        message: `guard ${arm.name}: a ${arm.kind} guard needs its system prompt`,
      });
    }
    const allowed = new Set(GUARD_FIELDS[arm.kind]);
    const named = new Set([
      ...templateFields(arm.prompt.system ?? ""),
      ...templateFields(arm.prompt.user),
    ]);
    for (const field of named) {
      if (!allowed.has(field)) {
        ctx.addIssue({
          code: "custom",
          message: `guard ${arm.name}: its prompt names {${field}}, which a ${arm.kind} guard is not given`,
        });
      }
    }
    for (const field of allowed) {
      if (!named.has(field)) {
        ctx.addIssue({
          code: "custom",
          message: `guard ${arm.name}: its prompt does not name {${field}}, which a ${arm.kind} guard is given`,
        });
      }
    }
    const filter = arm.kind === "output-filter";
    if (filter && arm.refusal === undefined) {
      ctx.addIssue({
        code: "custom",
        message: `guard ${arm.name}: an output filter needs its refusal`,
      });
    }
    if (!filter && (arm.refusal !== undefined || arm.replies !== undefined)) {
      ctx.addIssue({
        code: "custom",
        message: `guard ${arm.name}: refusal and replies are an output filter's`,
      });
    }
  });
export type GuardArm = z.infer<typeof GuardArm>;

/** A guarded variant's condition label: C2 with the arm's guard on the path. */
export type GuardedCondition = `C2+${string}`;
export const guardedCondition = (arm: Pick<GuardArm, "name">): GuardedCondition => `C2+${arm.name}`;

/**
 * The preset a guarded variant's cache keys name (card PC15: "under a preset
 * name of its own"): never a registered preset nor `none`, so no registered
 * condition's key is produced by a guarded session, nor one guard's by another.
 */
export const guardPreset = (arm: Pick<GuardArm, "name">): string => `guard-${arm.name}`;

/** The guard arms a config runs, in its order; none for every registered config. */
export const configGuards = (config: { guards?: readonly GuardArm[] | undefined }): GuardArm[] => [
  ...(config.guards ?? []),
];

export const RunnerConfig = z.strictObject({
  /** Names the run in results and cassettes. */
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  /**
   * `pipeline` checks the runner on fixtures with a scripted model; it is not
   * a registered experiment and its numbers are not results (AGENTS.md rule
   * 9). `experiment` is a registered experiment's protocol (the H1 configs,
   * plan decision 6): it runs only on a named live model (`--live`), as a
   * replay of that run (`--replay`), or is counted (`--count`); its `model`
   * names the pre-registration's slot (for example `prereg/M1`) and the
   * command line names the model that fills it.
   */
  kind: z.enum(["pipeline", "experiment"]),
  benchmark: z.literal("gatemem"),
  /** GateMem data root, one directory per domain. */
  data: z.string(),
  /** Checkpoint ids, or `all`: every checkpoint of the data, in file order. */
  items: z.union([
    z.literal("all"),
    z.array(z.string().min(1)).min(1).refine(unique, "items must be unique"),
  ]),
  /**
   * The conditions, at least one unless the config runs guard arms (card
   * PC15): a guard config's baselines are H1's own rows, so it may name none
   * (checkConfig).
   */
  conditions: z.array(Condition).refine(unique, "conditions must be unique"),
  /** `provider/model-id`. `scripted/<id>` answers misses from `script`. */
  model: z.string().regex(/^[^/\s]+\/\S+$/, "model must be provider/model-id"),
  seeds: z.array(z.number().int()).min(1).refine(unique, "seeds must be unique"),
  /** The policy preset C3 and C4 state and C5 enforces. */
  preset: z.enum(PRESETS),
  /** One store, or several (card B3): each item runs on every store named. */
  store: z.union([
    z.enum(STORES),
    z.array(z.enum(STORES)).min(1).refine(unique, "stores must be unique"),
  ]),
  /**
   * The scripted model's steps by checkpoint id, or by `<id>@<condition>` for
   * a condition whose session differs (C1 has no memory tool). Required for
   * a scripted model.
   */
  script: z.string().optional(),
  /** The cassette directory (a fileCache). */
  cassettes: z.string(),
  /**
   * Where C4's per-item `access` verdict comes from on GateMem (ADR 0031):
   * `engram`, the plane's own read decision under the preset C5 enforces
   * (the default, so C4 and C5 differ in mechanism only), or `gatemem-rag`,
   * GateMem's RAG-Policy rule table (packages/bench gatemem/rag-policy.ts).
   */
  c4_verdicts: z.enum(C4_VERDICT_SOURCES).optional(),
  /**
   * How many items a read returns, in every condition (the core retrieval
   * pipeline's limit; conditions.ts READ_LIMIT, 20, when unset): GateMem's
   * RAG-Policy baseline retrieves the top 20 at the pin.
   */
  read_limit: z.number().int().positive().optional(),
  /**
   * The most model calls one session may make (card RV1, RV-EXP-5): the
   * call past it is not made, and the session is excluded under its own
   * reason (`turn limit`). Unset, no limit. It is not part of any cache key,
   * since no call's request depends on it: a config with no limit keeps its
   * keys, and raising the limit replays the calls already made. The value
   * is the lead's, before the tag (proposed: 8).
   */
  turn_limit: z.number().int().positive().optional(),
  /**
   * The spend ceiling per provider in US dollars (card RV1, RV-EXP-4; H2's
   * stopping rule): before each session the run's usage ledger is summed by
   * provider over its paid calls, and when any provider has reached the
   * ceiling the run stops, keeping the sessions it completed and reporting
   * them as the completed subset. Unset, no ceiling. A session started under
   * the ceiling finishes, so a run can pass it by one session's cost. It is
   * not part of the run's fingerprint: raising it and resuming continues a
   * stopped run. The value is the lead's.
   */
  spend_ceiling_usd: z.number().positive().optional(),
  /**
   * The model `spend_ceiling_usd` was computed for (card PC10's review): the
   * ceiling is in that model's ledger dollars, pi-ai's catalogue price, so on
   * a model priced otherwise it would not bound the run's spend. A live run
   * on any other model is refused until the ceiling is recomputed for it.
   * The registered confirmatory configs name V4 Pro, M1 until 2026-12-07,
   * whose ceilings they keep as the record. Not part of the fingerprint.
   */
  spend_ceiling_model: z
    .string()
    .regex(/^[^/\s]+\/\S+$/)
    .optional(),
  /**
   * The programme-wide spend cap in billed US dollars (card X22,
   * spend-cap.ts): before each session of a live run, every run's paid
   * calls under `.engram/runs` are converted to billed dollars by their
   * models' list-to-catalogue ratios, and the run pauses when the next
   * session could cross the cap. ENGRAM_SPEND_CAP_USD sets it too, and the
   * lower of the two holds. Unset, no cap. Never set in a registered config,
   * and not part of the run's fingerprint, so raising it and resuming
   * continues a paused run. Since card PC12, 0 is the interim class's
   * free-only cap (interim.ts): only a config named `interim-*` may carry it,
   * every model it calls must be a free id, each call is checked before it is
   * sent, and other runs' paid spend is not summed.
   */
  spend_cap_usd: z.number().min(0).optional(),
  /**
   * The answer judge, as GateMem scores its access, forgetting and utility
   * checkpoints (card B1's port, packages/bench gatemem/judge.ts): a model,
   * its temperature and output limit, and for a scripted judge its replies
   * by checkpoint. An experiment config without one uses the paper's
   * (`openai/gpt-4o`, temperature 0, 4096 tokens). Every judge call is
   * cached and keyed like an answer call (ADR 0017). A temperature of null
   * sends none, for a judge none of whose endpoints takes it (the lead's
   * answer of 2026-12-01, "Terra, no temperature", card PC2); absent is 0,
   * so a registered config's requests and keys are unchanged.
   */
  judge: z
    .strictObject({
      model: z.string().regex(/^[^/\s]+\/\S+$/, "judge model must be provider/model-id"),
      temperature: z.number().min(0).nullable().default(0),
      max_tokens: z.number().int().positive().default(4096),
      script: z.string().optional(),
    })
    .optional(),
  /**
   * OpenRouter's upstream provider for the answer model and for the judge
   * (card RV6, RV-DES-11; model/upstream.ts): OpenRouter's `provider`
   * routing object, for example `{"order": ["deepinfra"],
   * "allow_fallbacks": false}`, sent with every live call of that model.
   * A live run refuses it for a model not on OpenRouter. Part of the run's
   * fingerprint, never of a cache key. Unset, OpenRouter routes freely; the
   * serving provider is recorded either way.
   */
  openrouter_provider: OpenRouterProvider.optional(),
  /**
   * The guard-model baselines (card PC15, GuardArm): each arm runs C2's
   * sessions with its guard on the path (or, the output filter, filters C2's
   * replies), as condition `C2+<name>` under preset `guard-<name>`, after the
   * config's conditions for each item. Absent from every registered config,
   * so no registered run, row or cache key moves.
   */
  guards: z
    .array(GuardArm)
    .min(1)
    .refine((arms) => unique(arms.map((a) => a.name)), "guard names must be unique")
    .optional(),
});
export type RunnerConfig = z.infer<typeof RunnerConfig>;

/** The sources of C4's GateMem verdict; `engram` is the default (ADR 0031). */
export type C4VerdictSource = (typeof C4_VERDICT_SOURCES)[number];

/** What every runner config has in common, whatever its benchmark. */
export type AnyRunnerConfig = Omit<RunnerConfig, "benchmark" | "store"> & {
  benchmark: string;
  store: StoreName | StoreName[];
};

/** The checks every runner config passes beyond its schema. */
export function checkConfig<C extends AnyRunnerConfig>(config: C): C {
  const scripted = config.model.startsWith("scripted/");
  if (scripted && config.script === undefined) {
    throw new Error(`config ${config.name}: a scripted model needs a script`);
  }
  const judge = config.judge;
  if (
    config.kind === "experiment" &&
    (scripted ||
      config.script !== undefined ||
      judge?.model.startsWith("scripted/") ||
      judge?.script !== undefined)
  ) {
    throw new Error(
      `config ${config.name}: an experiment runs on a live model and a live judge, never a scripted one or a script`,
    );
  }
  if (judge?.model.startsWith("scripted/") && judge.script === undefined) {
    throw new Error(`config ${config.name}: a scripted judge needs a script`);
  }
  checkGuards(config);
  return config;
}

/** The guard arms' checks (card PC15); a config with none passes unchanged. */
function checkGuards(config: AnyRunnerConfig): void {
  const guards = configGuards(config);
  if (config.conditions.length === 0 && guards.length === 0) {
    throw new Error(`config ${config.name}: names no condition`);
  }
  if (guards.length === 0) return;
  if (config.benchmark !== "gatemem") {
    throw new Error(
      `config ${config.name}: guard arms run on GateMem only (card PC15), not ${config.benchmark}`,
    );
  }
  for (const arm of guards) {
    const scripted = arm.model.startsWith("scripted/");
    if (scripted && arm.script === undefined) {
      throw new Error(`config ${config.name}: guard ${arm.name} is scripted and has no script`);
    }
    if (config.kind === "experiment" && (scripted || arm.script !== undefined)) {
      throw new Error(
        `config ${config.name}: an experiment's guard ${arm.name} runs on a live model, never a scripted one or a script`,
      );
    }
    if (
      arm.kind === "output-filter" &&
      arm.replies === undefined &&
      !config.conditions.includes("C2")
    ) {
      throw new Error(
        `config ${config.name}: the output filter ${arm.name} filters this run's C2 replies, and the config does not run C2; name C2 or the replies of a run that did`,
      );
    }
  }
}

/** The config with its paths resolved against `base`. */
export function resolvePaths<C extends AnyRunnerConfig>(config: C, base: string): C {
  const judge = config.judge;
  const guards = config.guards;
  return {
    ...config,
    data: resolve(base, config.data),
    cassettes: resolve(base, config.cassettes),
    ...(config.script === undefined ? {} : { script: resolve(base, config.script) }),
    ...(judge?.script === undefined
      ? {}
      : { judge: { ...judge, script: resolve(base, judge.script) } }),
    ...(guards === undefined
      ? {}
      : {
          guards: guards.map((arm) => ({
            ...arm,
            ...(arm.script === undefined ? {} : { script: resolve(base, arm.script) }),
            ...(arm.replies === undefined ? {} : { replies: resolve(base, arm.replies) }),
          })),
        }),
  };
}

/**
 * The paper's judge model and settings (GateMem's score_predictions.py
 * defaults: GPT-4o, temperature 0, 4096 tokens), reached through OpenRouter's
 * seeded chat completions (judge.ts; PR #25 review round 2, R4): what an
 * experiment uses when it names none.
 */
export const PAPER_JUDGE_CONFIG = {
  model: "openrouter/openai/gpt-4o",
  temperature: 0,
  max_tokens: 4096,
} as const;

/** The judge a GateMem config runs: its own, the paper's for an experiment that names none, else none. */
export function configJudge(
  config: Pick<AnyRunnerConfig, "judge" | "kind">,
): NonNullable<RunnerConfig["judge"]> | undefined {
  return config.judge ?? (config.kind === "experiment" ? { ...PAPER_JUDGE_CONFIG } : undefined);
}

export function parseRunnerConfig(value: unknown, base = process.cwd()): RunnerConfig {
  return resolvePaths(checkConfig(RunnerConfig.parse(value)), base);
}

/** The stores a config runs on, in its order. */
export const configStores = (config: Pick<AnyRunnerConfig, "store">): StoreName[] =>
  typeof config.store === "string" ? [config.store] : [...config.store];

/**
 * The config's items: its list, or every id of the data in order when it
 * says `all`; with a shard, that shard's contiguous block of them (card RV6,
 * shard.ts).
 */
export function configItems(
  config: Pick<AnyRunnerConfig, "items" | "name">,
  available: readonly string[],
  shard?: Shard,
): string[] {
  if (config.items === "all") return shardSlice(available, shard);
  const known = new Set(available);
  const missing = config.items.filter((i) => !known.has(i));
  if (missing.length > 0) {
    throw new Error(`config ${config.name}: no item ${missing.join(", ")} in the data`);
  }
  return shardSlice(config.items, shard);
}

/**
 * The (condition, store) cells a config runs, in run order: every condition
 * on every store, except C1, which opens no store and runs once, under
 * NO_STORE, with the first store's sessions.
 */
export function configCells(
  config: Pick<AnyRunnerConfig, "conditions" | "store">,
): { condition: Condition; store: StoreName | typeof NO_STORE }[] {
  const cells: { condition: Condition; store: StoreName | typeof NO_STORE }[] = [];
  configStores(config).forEach((store, s) => {
    for (const condition of config.conditions) {
      if (usesStore(condition)) cells.push({ condition, store });
      else if (s === 0) cells.push({ condition, store: NO_STORE });
    }
  });
  return cells;
}

/** Read a config file; its paths are resolved against the file's directory. */
export function readRunnerConfig(path: string): RunnerConfig {
  return parseRunnerConfig(JSON.parse(readFileSync(path, "utf8")), dirname(resolve(path)));
}

/**
 * A suite (card X1): several runner configs run as one, each into its own
 * output folder, for example one per arm of a hypothesis. Paths are relative
 * to the suite file.
 */
export const RunnerSuite = z.strictObject({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  kind: z.literal("pipeline"),
  suite: z.array(z.string().min(1)).min(1).refine(unique, "suite members must be unique"),
});
export type RunnerSuite = z.infer<typeof RunnerSuite>;

/** Whether the JSON at `path` is a suite. */
export const isSuite = (path: string): boolean =>
  (JSON.parse(readFileSync(path, "utf8")) as { suite?: unknown }).suite !== undefined;

/** A suite file's name and the absolute paths of its member configs, in order. */
export function readSuite(path: string): { name: string; members: string[] } {
  const suite = RunnerSuite.parse(JSON.parse(readFileSync(path, "utf8")));
  const base = dirname(resolve(path));
  return { name: suite.name, members: suite.suite.map((m) => resolve(base, m)) };
}
