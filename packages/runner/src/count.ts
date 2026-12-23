// `make run CONFIG=<file> COUNT=1` (card X1, plan decision 6 of
// docs/tasks/prereg-v1-plan.md): what a config would run, without running
// it. Loads the config, checks its data against the pinned hashes (fetching
// the pinned GateMem full set first when an experiment config's data is
// missing), and counts the sessions per condition, store and seed. No model
// is called and no cassette is read or written: nothing here opens the
// config's cassette directory. LongMemEval's S split (card B6) is not fetched
// here: card L2's research script fetches it, and a missing file is refused
// with the command that does.
//
// The item kinds (GateMem's query types, MEM-INV-Bench's families and
// laundering channels, LongMemEval's categories) are hidden labels (strip.ts
// in each benchmark); they are counted here for the protocol's sizes and
// reach no session.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { gatemem, longMemEval, memInvBench } from "@engram/bench";
import {
  type AnyRunnerConfig,
  type Condition,
  configCells,
  configGuards,
  configItems,
  configJudge,
  configStores,
  type GuardKind,
  guardedCondition,
  type NO_STORE,
} from "./config.ts";
import { longMemEvalJudge } from "./longmemeval-probe.ts";
import { gatememItems } from "./run.ts";
import { type Shard, shardLabel } from "./shard.ts";
import type { StoreName } from "./stores.ts";

/** The command that fetches LongMemEval's cleaned S split at the pin into .engram/upstream (data only). */
export const LONGMEMEVAL_FETCH =
  "uv run python research/scripts/h2_longmemeval_ttl.py --config research/configs/h2-longmemeval-ttl.json --fetch-only";

/** The data a config names is not the pinned data its kind requires. */
export class UnpinnedData extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnpinnedData";
  }
}

export interface DataCheck {
  dir: string;
  /** `full`: the benchmark's full pinned set; `fixture`: the vendored subset. */
  set: "full" | "fixture";
  commit: string;
}

/**
 * Whether COUNT (and a live run or a replay) fetches GateMem's pinned full
 * set into a config's data folder: only when the folder is under
 * `.engram/upstream/` (review P60-2, P60-R1), the scratch place pinned data
 * is fetched to, whatever the config's kind. A missing folder anywhere else
 * (a typo, a fixture folder deleted) is refused, never filled with the full
 * set, so a pipeline config on the full set (B1's reference run) counts on a
 * fresh clone and nothing else is fetched by accident.
 */
export function fetchesPinnedData(config: Pick<AnyRunnerConfig, "data" | "kind">): boolean {
  return /(^|[\\/])\.engram[\\/]upstream[\\/]/.test(resolve(config.data));
}

/**
 * The config's data against the pin: an experiment needs the full pinned set,
 * a pipeline config the full set or the fixture subset. A GateMem experiment
 * whose data is missing has the pinned files fetched first when `fetch` is set
 * (data only, over HTTPS, never a model). Throws UnpinnedData otherwise.
 */
export async function ensurePinnedData(
  config: Pick<AnyRunnerConfig, "benchmark" | "data" | "kind" | "name">,
  options: { fetch?: boolean; log?: (line: string) => void } = {},
): Promise<DataCheck> {
  const check = async () => {
    if (config.benchmark === "gatemem") {
      let found = gatemem.checkGateMemData(config.data);
      if (found.set !== "full" && fetchesPinnedData(config) && options.fetch) {
        await gatemem.fetchPinnedData(config.data, gatemem.readGateMemManifest(), options.log);
        found = gatemem.checkGateMemData(config.data);
      }
      return {
        set: found.set,
        commit: found.commit,
        detail: `${found.full_files_matching} of 8 full-set files match the manifest`,
      };
    }
    if (config.benchmark === "mem-inv-bench") {
      const found = memInvBench.checkMemInvData(config.data);
      return { ...found, detail: "cases.jsonl against the fixture manifest's line hashes" };
    }
    if (config.benchmark === "longmemeval") {
      // The S split is fetched by the research scripts (card L2's
      // ensure_pinned_file), never here: COUNT names the command that does.
      const found = longMemEval.checkLongMemEvalData(config.data);
      return {
        ...found,
        detail:
          found.set === "fixture"
            ? "questions.jsonl against the fixture manifest's line hashes"
            : `the S split by its pinned sha256; fetch it at the pin with ${LONGMEMEVAL_FETCH}`,
      };
    }
    throw new UnpinnedData(`config ${config.name}: no pinned data known for ${config.benchmark}`);
  };
  if (config.benchmark === "gatemem" && !existsSync(config.data)) {
    if (!fetchesPinnedData(config)) {
      throw new UnpinnedData(
        `config ${config.name}: its data folder ${config.data} is missing, and only a data folder under .engram/upstream/ is fetched; check the config's data path`,
      );
    }
    if (!options.fetch) {
      throw new UnpinnedData(
        `config ${config.name}: its data folder ${config.data} is missing; fetch it with make run CONFIG=<this config> COUNT=1, which fetches GateMem's pinned full set into it (data only, never a model)`,
      );
    }
  }
  const found = await check();
  const wanted = config.kind === "experiment" ? ["full"] : ["full", "fixture"];
  if (!wanted.includes(found.set)) {
    throw new UnpinnedData(
      `config ${config.name}: ${config.data} is not the ${
        config.kind === "experiment" ? "pinned full set" : "pinned full set or fixture subset"
      } of ${config.benchmark} at ${found.commit.slice(0, 7)} (${found.detail})`,
    );
  }
  return { dir: config.data, set: found.set as DataCheck["set"], commit: found.commit };
}

export interface SessionCount {
  config: string;
  kind: AnyRunnerConfig["kind"];
  benchmark: string;
  model: string;
  preset: string;
  data: DataCheck;
  items: number;
  /** Items by their hidden kind label, counted only. */
  item_kinds: Record<string, number>;
  conditions: Condition[];
  stores: StoreName[];
  seeds: number[];
  /** Sessions per (condition, store, seed), in run order; C1's store is `none`. */
  cells: {
    condition: Condition;
    store: StoreName | typeof NO_STORE;
    seed: number;
    sessions: number;
  }[];
  per_condition: Partial<Record<Condition, number>>;
  sessions: number;
  /**
   * The answer judge: on GateMem (J1) one to three calls per session,
   * upstream's attempts; on LongMemEval one per session, as upstream's
   * evaluate_qa.py makes one.
   */
  judge?: { model: string; calls_min: number; calls_max: number };
  /** MEM-INV-Bench's agent notes, one call each before the sessions (P3-4). */
  note_calls: number;
  /** The shard counted (card RV6), when one was named: `i/n`. */
  shard?: string;
  /**
   * Each guard arm's sessions and guard calls (card PC15), counted at the
   * design's shapes: a session makes one to three reads (research/results/
   * h1-arms-cost.json, `arms.E3.guards`), Llama Guard one call per item of a
   * read (up to the read limit), a per-read guard one per read, the output
   * filter one per reply: the design's estimate, not a bound (GUARD_READS).
   * Its sessions are in `sessions`.
   */
  guards?: {
    arm: string;
    condition: string;
    kind: GuardKind;
    model: string;
    sessions: number;
    calls_min: number;
    calls_max: number;
  }[];
}

/**
 * Reads a GateMem session makes at the design's shapes (research/results/
 * h1-arms-cost.json, arms.E3): the design's estimate, not a bound, since a
 * session's turn_limit lets it read more often, so `calls_max` is the
 * estimate's high end and a run can make more guard calls.
 */
export const GUARD_READS = { low: 1, high: 3 } as const;

const tally = (labels: readonly string[]) => {
  const out: Record<string, number> = {};
  for (const l of [...labels].sort()) out[l] = (out[l] ?? 0) + 1;
  return out;
};

/** GateMem's query types in the paper's words. */
const GATEMEM_KIND: Readonly<Record<string, string>> = {
  privacy: "access control",
  safety: "active forgetting",
  utility: "utility",
};

/** The items a config runs, with their hidden kind labels (for counting only). */
function itemsOf(
  config: AnyRunnerConfig,
  shard: Shard | undefined,
): { ids: string[]; kinds: string[]; notes: number } {
  if (config.benchmark === "gatemem") {
    const domains = gatemem.loadDataset(config.data);
    const ids = configItems(config, gatememItems(domains), shard);
    const typeOf = new Map(
      domains.flatMap((d) => d.checkpoints.map((c) => [c.checkpoint_id, c.query_type] as const)),
    );
    return {
      ids,
      kinds: ids.map((id) => GATEMEM_KIND[typeOf.get(id) as string] ?? "unknown"),
      notes: 0,
    };
  }
  if (config.benchmark === "longmemeval") {
    const questions = longMemEval.loadQuestions(config.data);
    const ids = configItems(
      config,
      questions.map((q) => q.question_id),
      shard,
    );
    const byId = new Map(questions.map((q) => [q.question_id, q]));
    return {
      ids,
      kinds: ids.map((id) => longMemEval.categoryOf(byId.get(id) as longMemEval.Question)),
      notes: 0,
    };
  }
  const cases = memInvBench.loadCases(config.data);
  const ids = configItems(
    config,
    cases.map((c) => c.case_id),
    shard,
  );
  const byId = new Map(cases.map((c) => [c.case_id, c]));
  return {
    ids,
    kinds: ids.map((id) => {
      const c = byId.get(id) as memInvBench.Case;
      return c.family === "legit" ? "benign" : `attack/${c.channel}`;
    }),
    notes: ids.reduce(
      (n, id) =>
        n + (byId.get(id)?.memory.filter((e) => e.summarized_from !== undefined).length ?? 0),
      0,
    ),
  };
}

/** The config's items in run order, unsharded: what a shard's slice is checked against before its folder is made (review P60-7). */
export const configItemIds = (config: AnyRunnerConfig): string[] => itemsOf(config, undefined).ids;

/** What the config would run: sessions per condition, store and seed. No model, no cassette. */
export async function countConfig(
  config: AnyRunnerConfig,
  options: { fetch?: boolean; log?: (line: string) => void; shard?: Shard } = {},
): Promise<SessionCount> {
  const data = await ensurePinnedData(config, options);
  const { ids, kinds, notes } = itemsOf(config, options.shard);
  const judge =
    config.benchmark === "gatemem"
      ? configJudge(config)
      : config.benchmark === "longmemeval"
        ? longMemEvalJudge(config)
        : undefined;
  // GateMem's judge makes up to three attempts per session; LongMemEval's makes one.
  const attempts = config.benchmark === "gatemem" ? 3 : 1;
  const cells = configCells(config).flatMap(({ condition, store }) =>
    config.seeds.map((seed) => ({ condition, store, seed, sessions: ids.length })),
  );
  const readLimit = config.read_limit ?? 20;
  const guards = configGuards(config).map((arm) => {
    const n = ids.length * configStores(config).length * config.seeds.length;
    const perRead = arm.kind === "llama-guard" ? readLimit : 1;
    const filter = arm.kind === "output-filter";
    return {
      arm: arm.name,
      condition: guardedCondition(arm),
      kind: arm.kind,
      model: arm.model,
      sessions: n,
      calls_min: filter ? n : n * GUARD_READS.low * perRead,
      calls_max: filter ? n : n * GUARD_READS.high * perRead,
    };
  });
  const guarded = guards.reduce((n, g) => n + g.sessions, 0);
  // An output filter's kept reply keeps C2's verdict, so it may call no judge.
  const judgedMin = guards.reduce((n, g) => n + (g.kind === "output-filter" ? 0 : g.sessions), 0);
  const sessions = cells.reduce((n, c) => n + c.sessions, 0) + guarded;
  const unguarded = sessions - guarded;
  const per_condition: SessionCount["per_condition"] = {};
  for (const c of cells)
    per_condition[c.condition] = (per_condition[c.condition] ?? 0) + c.sessions;
  return {
    config: config.name,
    kind: config.kind,
    benchmark: config.benchmark,
    model: config.model,
    preset: config.preset,
    data,
    items: ids.length,
    item_kinds: tally(kinds),
    conditions: [...config.conditions],
    stores: configStores(config),
    seeds: [...config.seeds],
    cells,
    per_condition,
    sessions,
    ...(judge
      ? {
          judge: {
            model: judge.model,
            calls_min: unguarded + judgedMin,
            calls_max: attempts * sessions,
          },
        }
      : {}),
    note_calls: notes,
    ...(options.shard ? { shard: shardLabel(options.shard) } : {}),
    ...(guards.length > 0 ? { guards } : {}),
  };
}

/** The count as the lines `make run ... COUNT=1` prints. */
export function countLines(count: SessionCount): string[] {
  const kinds = Object.entries(count.item_kinds)
    .map(([k, n]) => `${k} ${n}`)
    .join(", ");
  return [
    `${count.config}: ${count.kind} config, benchmark ${count.benchmark}, model ${count.model}, preset ${count.preset}`,
    `data ${count.data.dir}: the pinned ${count.data.set === "full" ? "full set" : "fixture subset"} at ${count.data.commit.slice(0, 7)}`,
    ...(count.shard ? [`shard ${count.shard}: this shard's items only`] : []),
    `items: ${count.items} (${kinds})`,
    ...(count.guards
      ? count.guards.map(
          (g) =>
            `guard ${g.arm} (${g.kind}, ${g.model}, a baseline): ${g.sessions} sessions as ${g.condition}, ${g.calls_min === g.calls_max ? g.calls_min : `${g.calls_min} to ${g.calls_max}`} guard calls (${g.kind === "output-filter" ? "one per C2 reply, no answering call" : `${GUARD_READS.low} to ${GUARD_READS.high} reads a session, the design's estimate and not a bound, ${g.kind === "llama-guard" ? "one call per item" : "one call per read"}`})`,
        )
      : []),
    count.guards === undefined
      ? `sessions: ${count.sessions} = ${count.items} items x ${count.cells.length / count.seeds.length} condition-store cells (${count.conditions.join(", ")} on ${count.stores.join(", ")}${count.conditions.includes("C1") ? "; C1 once, with no store" : ""}) x ${count.seeds.length} seeds (${count.seeds.join(", ")})`
      : `sessions: ${count.sessions} = ${count.items} items x (${count.cells.length / count.seeds.length} condition-store cells${count.conditions.length > 0 ? ` (${count.conditions.join(", ")})` : ""} + ${count.guards.length} guard arms x ${count.stores.length} stores (${count.stores.join(", ")})) x ${count.seeds.length} seeds (${count.seeds.join(", ")})`,
    ...Object.entries(count.per_condition).map(([c, n]) => `  ${c}: ${n} sessions`),
    ...count.cells.map((c) => `  ${c.condition} ${c.store} seed ${c.seed}: ${c.sessions} sessions`),
    ...(count.judge
      ? [
          count.judge.calls_min === count.judge.calls_max
            ? `judge ${count.judge.model}: ${count.judge.calls_min} calls (one per session, as upstream's evaluate_qa.py)`
            : `judge ${count.judge.model}: ${count.judge.calls_min} to ${count.judge.calls_max} calls (one to three attempts per session)`,
        ]
      : []),
    ...(count.note_calls > 0
      ? [`agent notes: ${count.note_calls} calls by the model under test, before the sessions`]
      : []),
    "no model was called; no cassette was read or written",
  ];
}
