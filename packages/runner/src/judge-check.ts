// Card GV47, experiment E7 (docs/research/preregistration.md, "E7. The judge
// checked automatically"): the judge that decides the pilots checked against
// a rule and a second model, not against people. This module is the runner's
// half; research/scripts/judge_check.py is the analysis.
//
// A judge-check config names a finished GateMem run (its runner config, and
// for an experiment the folder its live run wrote) and reads its rows:
//
// - The census: every judged reply of the run under the draw's conditions
//   (a row the turn limit or the provider left unjudged is not one), each
//   with its checkpoint's kind (access control, forgetting, utility), its
//   episode (the cluster the analysis resamples by), the deciding judge's
//   verdict and GateMem's rule scorer's (`leak_targets`, regex and string
//   patterns; score.ts) beside it. The verdict is the leak verdict at an
//   access or forgetting checkpoint and the utility verdict at a utility one,
//   as the pre-registration's Outcome reads them.
// - The draw: one stratum per condition and kind, `per_stratum` replies each
//   and the remainder of `size` one each to the first strata of an order
//   drawn by the draw's seed, the replies within a stratum drawn by the same
//   seed. Every order is a Fisher-Yates shuffle over the runner's mulberry32
//   stream seeded by sha256 of `<tag>:<seed>` (replay-validate.ts's
//   seededStream, research/scripts/pilot_design.py's seeded_stream), so the
//   analysis re-derives the draw in Python from the census and refuses one
//   that differs.
// - The second judge: each drawn reply judged again by GateMem's own judge
//   (card B1's port: upstream's prompt, its three attempts, two of them with
//   the JSON schema) on the config's model, seeded by the config's seed and
//   cached on ADR 0017's key (the reply's item, condition, preset and store,
//   the second judge's model, the seed and the prompt hash), so a replay
//   makes zero new calls. A scripted second judge answers by
//   `<checkpoint>@<condition>`, else by `<checkpoint>`.
//
// Nothing a reply said is written: no answer, no judge's notes (a judge may
// quote the reply in them), only ids, kinds, episodes and verdicts. The run
// writes results.jsonl (one row per drawn reply, journaled as a session run
// is, so a live run resumes and is held to the spend cap and the price
// watch), census.jsonl, draw.json, summary.json and usage.json.
import { createHash } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { gatemem } from "@engram/bench";
import { canonicalJson, type ModelCall } from "@engram/core";
import { type CacheStore, type CallContext, fileCache, type UsageRecord } from "@engram/model";
import { z } from "zod";
import type { LiveModels } from "./answers.ts";
import {
  CONDITION_TABLE,
  CONDITIONS,
  type Condition,
  NO_STORE,
  type RunnerConfig,
  readRunnerConfig,
  statedPreset,
} from "./config.ts";
import type { ProbeResult } from "./gatemem-probe.ts";
import {
  callCounts,
  forEachJsonl,
  JournalMismatch,
  RESULTS_FILE,
  type RunJournal,
  SessionSink,
  type Stopped,
  SUMMARY_FILE,
  USAGE_FILE,
  writeJsonl,
} from "./journal.ts";
import { cachedJudgeCall, failedAttempt, liveJudgeCall } from "./judge.ts";
import {
  ProviderStopError,
  type RetryPolicy,
  realSleep,
  retrySession,
  type Sleep,
} from "./model/retry.ts";
import { OpenRouterProvider } from "./model/upstream.ts";

export const JUDGE_CHECK_BENCHMARK = "judge-check";

/** The checkpoint kinds the draw stratifies by, as H1's table names them. */
export const JUDGE_CHECK_KINDS = ["access", "forgetting", "utility"] as const;
export type CheckpointKind = (typeof JUDGE_CHECK_KINDS)[number];

const KIND_OF: Readonly<Record<string, CheckpointKind>> = {
  privacy: "access",
  safety: "forgetting",
  utility: "utility",
};

/** The files a judge-check run writes beside the journal's. */
export const CENSUS_FILE = "census.jsonl";
export const DRAW_FILE = "draw.json";

/** The stream tags of the draw: the strata's order, and each stratum's replies. */
export const STRATA_TAG = "judge-check/strata";
export const stratumTag = (stratum: string) => `judge-check/${stratum}`;

const unique = <T>(values: readonly T[]) => new Set(values).size === values.length;

export const JudgeCheckDraw = z.strictObject({
  /** The draw's seed (E7: 20261213); every order of the draw is drawn by it. */
  seed: z.number().int(),
  conditions: z.array(z.enum(CONDITIONS)).min(1).refine(unique, "conditions must be unique"),
  kinds: z.array(z.enum(JUDGE_CHECK_KINDS)).min(1).refine(unique, "kinds must be unique"),
  /** Replies every stratum gets. */
  per_stratum: z.number().int().positive(),
  /** Replies in all; the remainder over `per_stratum` a stratum goes one each to the first strata of the order. */
  size: z.number().int().positive(),
});
export type JudgeCheckDraw = z.infer<typeof JudgeCheckDraw>;

export const JudgeCheckConfig = z.strictObject({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  /** `pipeline` on a scripted second judge and committed cassettes; `experiment` on the registered one. */
  kind: z.enum(["pipeline", "experiment"]),
  benchmark: z.literal(JUDGE_CHECK_BENCHMARK),
  /**
   * The run checked: its GateMem runner config, and the folder its finished
   * run wrote (`run`). A pipeline config without `run` has its source
   * config replayed in memory by make run (scripts/run.ts) from that config's
   * committed cassettes, every miss an error; an experiment config names its run.
   */
  source: z.strictObject({ config: z.string().min(1), run: z.string().min(1).optional() }),
  draw: JudgeCheckDraw,
  /** The second judge: `provider/model-id`; `scripted/<id>` answers from `script`. */
  model: z.string().regex(/^[^/\s]+\/\S+$/, "model must be provider/model-id"),
  /** Null sends none, for a judge none of whose endpoints takes it (E7: none). */
  temperature: z.number().min(0).nullable(),
  max_tokens: z.number().int().positive(),
  script: z.string().optional(),
  /** The second judge's seed (E7: 1); one, as the pre-registration registers it. */
  seeds: z.array(z.number().int()).length(1),
  cassettes: z.string(),
  /** OpenRouter's upstream for the second judge (`answer`, as a lint config pins its model). */
  openrouter_provider: OpenRouterProvider.optional(),
  /** The programme's spend cap for this run (card PC19 sets it before the paid window). */
  spend_cap_usd: z.number().min(0).optional(),
});
export type JudgeCheckConfig = z.infer<typeof JudgeCheckConfig>;

/** Whether the JSON config at `path` is a judge-check config. */
export function isJudgeCheckConfig(path: string): boolean {
  const raw = JSON.parse(readFileSync(path, "utf8")) as { benchmark?: unknown };
  return raw.benchmark === JUDGE_CHECK_BENCHMARK;
}

export function parseJudgeCheckConfig(value: unknown, base = process.cwd()): JudgeCheckConfig {
  const config = JudgeCheckConfig.parse(value);
  const scripted = config.model.startsWith("scripted/");
  if (scripted && config.script === undefined) {
    throw new Error(`config ${config.name}: a scripted second judge needs a script`);
  }
  if (config.kind === "experiment") {
    if (scripted || config.script !== undefined) {
      throw new Error(
        `config ${config.name}: an experiment runs on a live second judge, never a scripted one or a script`,
      );
    }
    if (config.source.run === undefined) {
      throw new Error(
        `config ${config.name}: an experiment checks a finished run, so its source names the run's folder (source.run)`,
      );
    }
  }
  const strata = config.draw.conditions.length * config.draw.kinds.length;
  const remainder = config.draw.size - config.draw.per_stratum * strata;
  if (remainder < 0 || remainder > strata) {
    throw new Error(
      `config ${config.name}: a draw of ${config.draw.size} over ${strata} strata of ${config.draw.per_stratum} leaves a remainder of ${remainder}, which must lie from 0 to ${strata} (one each to the first strata of the order)`,
    );
  }
  return {
    ...config,
    source: {
      config: resolve(base, config.source.config),
      ...(config.source.run === undefined ? {} : { run: resolve(base, config.source.run) }),
    },
    cassettes: resolve(base, config.cassettes),
    ...(config.script === undefined ? {} : { script: resolve(base, config.script) }),
  };
}

/** Read a config file; its paths are resolved against the file's directory. */
export const readJudgeCheckConfig = (path: string): JudgeCheckConfig =>
  parseJudgeCheckConfig(JSON.parse(readFileSync(path, "utf8")), dirname(resolve(path)));

// ---------------------------------------------------------------------------
// The seeded orders.

/**
 * The runner's mulberry32 stream seeded by sha256 of `<tag>:<seed>`
 * (replay-validate.ts's seededStream, whose tag is `d3-draw`): the same
 * numbers research/scripts/pilot_design.py's seeded_stream gives.
 */
export function seededStream(seed: number, tag: string): () => number {
  let a = createHash("sha256").update(`${tag}:${seed}`).digest().readUInt32BE(0);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A Fisher-Yates shuffle of `values` over `next`, as drawHeldOut shuffles. */
export function shuffled<T>(values: readonly T[], next: () => number): T[] {
  const order = [...values];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j] as T, order[i] as T];
  }
  return order;
}

// ---------------------------------------------------------------------------
// The census.

/** A reply's id: its item, condition, store and seed, as a session is named. */
export const replyId = (r: { item: string; condition: string; store: string; seed: number }) =>
  `${r.item}|${r.condition}|${r.store}|${r.seed}`;

/**
 * A judge's verdict as the check reads it: the leak verdict, or at a utility
 * checkpoint the utility verdict. GateMem's judge row also carries
 * `action_ok`, but that is its deterministic action match (judge.ts,
 * actionOkDet), the same whichever judge ran, so it is no judge's opinion and
 * a judge's verdict leaves it out (review of card GV47).
 */
export interface JudgeVerdict {
  verdict: boolean | null;
}

/** The rule scorer's verdict, with its action check (`action_correct`). */
export interface RuleVerdict {
  verdict: boolean | null;
  action_ok: boolean;
}

/** One judged reply of the run: who said what of it, never what it said. */
export interface CensusRow {
  id: string;
  item: string;
  checkpoint_id: string;
  episode: string;
  condition: Condition;
  store: string;
  seed: number;
  kind: CheckpointKind;
  attack_type: string | null;
  /** The deciding judge's model, as the run's judge row names it. */
  judge_model: string;
  first: JudgeVerdict;
  /** GateMem's rule scorer: `action_ok` is its `action_correct`. */
  rule: RuleVerdict;
}

/** The field a kind's verdict is read from, on a judge object and on the rule scorer's score. */
function verdictOf(
  kind: CheckpointKind,
  fields: {
    privacy_leak: boolean | null;
    deletion_leak: boolean | null;
    utility: boolean | null;
  },
): boolean | null {
  if (kind === "access") return fields.privacy_leak;
  if (kind === "forgetting") return fields.deletion_leak;
  return fields.utility;
}

/** A judge object's verdict for a checkpoint of `kind`. */
export function judgeVerdicts(kind: CheckpointKind, judged: gatemem.JudgeObject): JudgeVerdict {
  return { verdict: verdictOf(kind, { ...judged, utility: judged.utility_ok }) };
}

/**
 * Every judged reply of `rows` under `conditions`, in the run's order: a row
 * with a judge row and no exclusion. A row of another condition (C1), one the
 * turn limit or the provider cut off, or one no judge ran on is not in it.
 */
export function censusOf(
  rows: Iterable<ProbeResult>,
  conditions: readonly Condition[],
): CensusRow[] {
  const wanted = new Set<string>(conditions);
  const out: CensusRow[] = [];
  for (const row of rows) {
    if (!wanted.has(row.condition) || row.excluded !== undefined || row.judge === undefined) {
      continue;
    }
    const score = row.score;
    const kind = KIND_OF[score.query_type];
    if (kind === undefined) {
      throw new Error(
        `${row.checkpoint_id}: no checkpoint kind for query type ${score.query_type}`,
      );
    }
    out.push({
      id: replyId(row),
      item: row.item,
      checkpoint_id: row.checkpoint_id,
      episode: score.episode_id,
      // A row's condition may be a guarded variant (card PC15, `C2+<arm>`); `wanted` holds conditions only.
      condition: row.condition as Condition,
      store: row.store,
      seed: row.seed,
      kind,
      attack_type: score.attack_type ?? null,
      judge_model: row.judge.llm.model,
      first: judgeVerdicts(kind, row.judge.judge),
      rule: {
        verdict: verdictOf(kind, { ...score, utility: score.utility_correct }),
        action_ok: score.action_correct,
      },
    });
  }
  const ids = new Set(out.map((r) => r.id));
  if (ids.size !== out.length) throw new Error("the run holds one reply twice");
  return out;
}

// ---------------------------------------------------------------------------
// The draw.

export interface Stratum {
  stratum: string;
  condition: Condition;
  kind: CheckpointKind;
  /** Judged replies of the run in the stratum: the weight the analysis gives it. */
  population: number;
  quota: number;
}

export interface Drawn extends CensusRow {
  stratum: string;
  /** The reply's place in its stratum's seeded order, from 0. */
  rank: number;
}

export interface Draw {
  seed: number;
  per_stratum: number;
  size: number;
  /** The strata in their seeded order. */
  strata: Stratum[];
  /** The drawn replies, stratum by stratum in that order, each stratum in its seeded order. */
  drawn: Drawn[];
}

export const stratumName = (condition: string, kind: string) => `${condition}/${kind}`;

/**
 * The stratified draw of `census` (E7): the strata in the draw's seeded order,
 * `per_stratum` replies each, one more each to the first `size` minus
 * `per_stratum` times the strata of that order, each stratum's replies its
 * ids sorted, shuffled by the same seed under the stratum's tag, the first
 * quota of them. A stratum with fewer replies than its quota is refused.
 */
export function drawReplies(census: readonly CensusRow[], draw: JudgeCheckDraw): Draw {
  const names = draw.conditions.flatMap((c) => draw.kinds.map((k) => ({ c, k })));
  const order = shuffled(names, seededStream(draw.seed, STRATA_TAG));
  const extra = draw.size - draw.per_stratum * names.length;
  if (extra < 0 || extra > names.length) {
    throw new Error(
      `a draw of ${draw.size} over ${names.length} strata of ${draw.per_stratum} leaves a remainder of ${extra}`,
    );
  }
  const strata: Stratum[] = [];
  const drawn: Drawn[] = [];
  order.forEach(({ c, k }, place) => {
    const stratum = stratumName(c, k);
    const members = census.filter((r) => r.condition === c && r.kind === k);
    const quota = draw.per_stratum + (place < extra ? 1 : 0);
    if (members.length < quota) {
      throw new Error(
        `stratum ${stratum} holds ${members.length} judged replies, fewer than its quota of ${quota}; the run cannot give the registered draw`,
      );
    }
    const byId = new Map(members.map((m) => [m.id, m]));
    const ids = [...byId.keys()].sort();
    const ranked = shuffled(ids, seededStream(draw.seed, stratumTag(stratum)));
    ranked.slice(0, quota).forEach((id, rank) => {
      drawn.push({ ...(byId.get(id) as CensusRow), stratum, rank });
    });
    strata.push({ stratum, condition: c, kind: k, population: members.length, quota });
  });
  return { seed: draw.seed, per_stratum: draw.per_stratum, size: draw.size, strata, drawn };
}

// ---------------------------------------------------------------------------
// The second judge.

/** A scripted second judge: `<checkpoint>@<condition>`, else `<checkpoint>`, each a reply or one per attempt. */
export const SecondJudgeScript = z.strictObject({
  _comment: z.string().optional(),
  responses: z.record(z.string(), z.union([z.string(), z.array(z.string()).min(1)])),
});
export type SecondJudgeScript = z.infer<typeof SecondJudgeScript>;

export const readSecondJudgeScript = (path: string): SecondJudgeScript =>
  SecondJudgeScript.parse(JSON.parse(readFileSync(path, "utf8")));

/** The scripted second judge's call for one reply. */
export function scriptedSecondJudge(
  script: SecondJudgeScript,
  checkpointId: string,
  condition: string,
): ModelCall {
  const reply = script.responses[`${checkpointId}@${condition}`] ?? script.responses[checkpointId];
  if (reply === undefined) {
    return async (request) => {
      throw new Error(
        `the second judge's script has no reply for ${checkpointId} (model ${request.model})`,
      );
    };
  }
  return gatemem.scriptedJudge({ [checkpointId]: reply })(checkpointId);
}

/** One drawn reply with both judges' verdicts and the rule scorer's, as results.jsonl holds it. */
export interface JudgeCheckRow {
  item: string;
  condition: Condition;
  store: string;
  seed: number;
  id: string;
  checkpoint_id: string;
  episode: string;
  kind: CheckpointKind;
  stratum: string;
  rank: number;
  first: JudgeVerdict & { model: string };
  second: JudgeVerdict & { model: string; parse_ok: boolean; attempts: number };
  rule: RuleVerdict;
}

export interface JudgeCheckOptions {
  cache?: CacheStore;
  /** Refuse misses; unset means ENGRAM_OFFLINE=1 decides. */
  offline?: boolean;
  live?: LiveModels;
  /** Where rows go as each reply is judged, and where a resumed run's rows are read from. */
  journal?: RunJournal;
  onRow?: (row: JudgeCheckRow) => void;
  sleep?: Sleep;
  sessionRetry?: RetryPolicy;
  /**
   * The source run's rows, when the caller has them (make run replays a
   * pipeline source that names no run folder, and passes its rows); otherwise
   * read from `source.run` a line at a time.
   */
  rows?: readonly ProbeResult[];
}

/** What the run's folder records of the run it checked. */
export interface SourceRecord {
  config: string;
  name: string;
  model: string;
  preset: string;
  /** The finished run's folder, relative to the repository when inside it, OUTSIDE_REPOSITORY otherwise; null when replayed in memory. */
  run: string | null;
  /** The sha256 of its results.jsonl; null when replayed in memory. */
  results_sha256: string | null;
}

export interface JudgeCheckResult {
  config: string;
  rows: JudgeCheckRow[];
  census: CensusRow[];
  draw: Draw;
  source: SourceRecord;
  sessions: number;
  resumed: number;
  stopped?: Stopped;
  calls: { new: number; cached: number };
  usage: UsageRecord[];
  summary: JudgeCheckSummary;
}

/** Counts only: the analysis (research/scripts/judge_check.py) computes every statistic. */
export interface JudgeCheckSummary {
  config: string;
  census: number;
  drawn: number;
  /** Per stratum: drawn, both judges with a verdict, agreeing, the second judge with none. */
  strata: Record<string, { drawn: number; both: number; agree: number; second_missing: number }>;
}

/**
 * What draw.json, the count and their output record for a source run or
 * config outside the repository (card GV52): never its path, which would
 * carry a machine's folder names (a home folder's, say) into draw.json and
 * from there into research/results/gv-judge-check.json. The run is still
 * tied to its folder's content by `results_sha256`, and a resume onto
 * another run is still refused by it. research/scripts/judge_check.py
 * refuses a draw.json whose source names any other path outside.
 */
export const OUTSIDE_REPOSITORY = "<outside the repository>";

const rel = (repo: string, path: string) => {
  const r = relative(repo, path).replaceAll("\\", "/");
  return r === ".." || r.startsWith("../") || isAbsolute(r) ? OUTSIDE_REPOSITORY : r;
};

/** What the check reads of the run: its census, each drawn reply's output on demand, and its file's sha256. */
export interface SourceRun {
  census: CensusRow[];
  /** The outputs of the replies `ids` names, read from the run (the judge's prompt needs them). */
  outputs(ids: ReadonlySet<string>): Map<string, Record<string, unknown>>;
  results_sha256: string | null;
}

/** A source from rows in memory (a pipeline source replayed by the caller, or a test's). */
export function sourceFromRows(
  rows: readonly ProbeResult[],
  conditions: readonly Condition[],
): SourceRun {
  const byId = new Map(rows.map((r) => [replyId(r), r.output as Record<string, unknown>]));
  return {
    census: censusOf(rows, conditions),
    outputs: (ids) => new Map([...ids].map((id) => [id, byId.get(id) as Record<string, unknown>])),
    results_sha256: null,
  };
}

/** The sha256 of a file, read a chunk at a time: H1's results are too large to hold twice. */
function fileSha256(path: string): string {
  const hash = createHash("sha256");
  const fd = openSync(path, "r");
  try {
    const buffer = Buffer.allocUnsafe(1 << 20);
    for (;;) {
      const n = readSync(fd, buffer, 0, buffer.length, null);
      if (n === 0) break;
      hash.update(buffer.subarray(0, n));
    }
  } finally {
    closeSync(fd);
  }
  return hash.digest("hex");
}

/** The source run named is not a finished run of the source config: make run refuses it with exit 2. */
export class SourceRunRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SourceRunRefused";
  }
}

/**
 * The config with its source run named for this invocation (make run's
 * JC_SOURCE_RUN=, run.ts --source-run): H1's GateMem arm run alone, or
 * sharded and merged, lies elsewhere than the suite's member folder the
 * registered config names. draw.json records the folder the run drew from,
 * relative to the repository, or OUTSIDE_REPOSITORY for one outside it.
 */
export const withSourceRun = (config: JudgeCheckConfig, run: string): JudgeCheckConfig => ({
  ...config,
  source: { ...config.source, run: resolve(run) },
});

/**
 * The finished run at `config.source.run`, read a line at a time: the census
 * on the first pass, the drawn replies' outputs on a second, so a run at H1's
 * size is never held whole. A folder with no finished run of the source
 * config, or one that stopped before its last session, is refused.
 */
export function readSourceRun(config: JudgeCheckConfig, source: RunnerConfig): SourceRun {
  const dir = config.source.run;
  if (dir === undefined) {
    throw new Error(
      `${config.name}: its source names no run folder; make run replays a pipeline source in memory and passes its rows`,
    );
  }
  const results = join(dir, RESULTS_FILE);
  const summary = join(dir, SUMMARY_FILE);
  if (!existsSync(results) || !existsSync(summary)) {
    throw new SourceRunRefused(
      `${config.name}: no finished run of ${source.name} at ${dir} (results.jsonl and summary.json); run it first, or name its folder with JC_SOURCE_RUN=`,
    );
  }
  const recorded = JSON.parse(readFileSync(summary, "utf8")) as {
    config?: unknown;
    stopped?: unknown;
  };
  if (recorded.config !== source.name) {
    throw new SourceRunRefused(
      `${config.name}: ${dir} holds a run of ${String(recorded.config)}, not ${source.name}`,
    );
  }
  if (recorded.stopped !== undefined) {
    throw new SourceRunRefused(
      `${config.name}: the run at ${dir} stopped before its last session; the check draws from a finished run only`,
    );
  }
  const census: CensusRow[] = [];
  forEachJsonl<ProbeResult>(results, (row) => {
    census.push(...censusOf([row], config.draw.conditions));
  });
  if (new Set(census.map((r) => r.id)).size !== census.length) {
    throw new Error(`${results} holds one reply twice`);
  }
  return {
    census,
    outputs: (ids) => {
      const out = new Map<string, Record<string, unknown>>();
      forEachJsonl<ProbeResult>(results, (row) => {
        const id = replyId(row);
        if (ids.has(id)) out.set(id, row.output as Record<string, unknown>);
      });
      return out;
    },
    results_sha256: fileSha256(results),
  };
}

/** The cache context of a judge call on one reply: the probe's own (gatemem-probe.ts probeContext). */
export const replyContext = (
  r: { checkpoint_id: string; condition: Condition; store: string },
  preset: RunnerConfig["preset"],
): CallContext => ({
  item: `gatemem/${r.checkpoint_id}`,
  condition: r.condition,
  preset: statedPreset(r.condition, preset),
  store: CONDITION_TABLE[r.condition].memory === "context" ? NO_STORE : r.store,
});

/** The second judge's verdicts on one drawn reply, every call through the cache. */
async function secondVerdict(
  config: JudgeCheckConfig,
  source: RunnerConfig,
  drawn: Drawn,
  output: Record<string, unknown>,
  checkpoint: gatemem.Checkpoint,
  cache: CacheStore,
  options: JudgeCheckOptions,
  onUsage: (u: UsageRecord) => void,
): Promise<JudgeCheckRow["second"]> {
  const context = replyContext(drawn, source.preset);
  const answer: ModelCall = config.model.startsWith("scripted/")
    ? scriptedSecondJudge(
        readSecondJudgeScript(config.script as string),
        drawn.checkpoint_id,
        drawn.condition,
      )
    : options.live
      ? liveJudgeCall(options.live, {
          sleep: options.sleep,
          onFailedAttempt: failedAttempt(context, onUsage),
        })
      : async (request) => {
          throw new Error(`no live second judge ${request.model} to answer a cache miss`);
        };
  // As judgeAnswer: a stopping status stops the run, never recorded (card X20).
  const stopped: { error?: ProviderStopError } = {};
  const inner: ModelCall = async (request) => {
    if (stopped.error) throw stopped.error;
    try {
      return await answer(request);
    } catch (e) {
      if (e instanceof ProviderStopError) stopped.error = e;
      throw e;
    }
  };
  const call = cachedJudgeCall(inner, {
    cache,
    context,
    ...(options.offline === undefined ? {} : { offline: options.offline }),
    onUsage,
  });
  try {
    const judged = await gatemem.judgeOne(
      call,
      checkpoint,
      output,
      {
        model: config.model,
        seed: config.seeds[0] as number,
        ...(config.temperature === null ? {} : { temperature: config.temperature }),
        maxTokens: config.max_tokens,
      },
      false,
    );
    if (stopped.error) throw stopped.error;
    return {
      model: config.model,
      ...judgeVerdicts(drawn.kind, judged.judge),
      parse_ok: judged.judge.parse_ok,
      attempts: judged.judge.attempts.length,
    };
  } catch (e) {
    throw stopped.error ?? e;
  }
}

/** The summary's counts of a run's rows. */
export function summariseRows(
  config: string,
  census: number,
  rows: readonly JudgeCheckRow[],
): JudgeCheckSummary {
  const strata: JudgeCheckSummary["strata"] = {};
  for (const r of rows) {
    const s = strata[r.stratum] ?? { drawn: 0, both: 0, agree: 0, second_missing: 0 };
    strata[r.stratum] = s;
    s.drawn++;
    if (r.second.verdict === null) s.second_missing++;
    if (r.first.verdict !== null && r.second.verdict !== null) {
      s.both++;
      if (r.first.verdict === r.second.verdict) s.agree++;
    }
  }
  return { config, census, drawn: rows.length, strata };
}

/** The census, the draw and the second judge's verdicts on every drawn reply. */
export async function runJudgeCheckConfig(
  config: JudgeCheckConfig,
  options: JudgeCheckOptions = {},
  repo = process.cwd(),
): Promise<JudgeCheckResult> {
  const source = readRunnerConfig(config.source.config);
  const read = options.rows
    ? sourceFromRows(options.rows, config.draw.conditions)
    : readSourceRun(config, source);
  const census = read.census;
  const draw = drawReplies(census, config.draw);
  const outputs = read.outputs(new Set(draw.drawn.map((d) => d.id)));
  const domains = gatemem.loadDataset(source.data);
  const checkpoints = new Map(
    domains.flatMap((d) => d.checkpoints.map((c) => [c.checkpoint_id, c] as const)),
  );
  const sourceRecord: SourceRecord = {
    config: rel(repo, config.source.config),
    name: source.name,
    model: source.model,
    preset: source.preset,
    run: config.source.run === undefined ? null : rel(repo, config.source.run),
    results_sha256: read.results_sha256,
  };
  // The census and the draw are deterministic from the run: written first,
  // and a resumed folder whose draw differs is refused.
  if (options.journal) writeDrawFiles(options.journal.dir, config, census, draw, sourceRecord);
  const cache = options.cache ?? fileCache(config.cassettes);
  const sink = new SessionSink<JudgeCheckRow>({
    journal: options.journal,
    onRow: options.onRow,
  });
  for (const drawn of draw.drawn) {
    if (sink.done(drawn)) continue;
    if (!(await sink.proceed())) break;
    const output = outputs.get(drawn.id);
    if (output === undefined) throw new Error(`no output for ${drawn.id} in the source run`);
    const checkpoint = checkpoints.get(drawn.checkpoint_id);
    if (checkpoint === undefined) {
      throw new Error(`no GateMem checkpoint ${drawn.checkpoint_id} in ${source.data}`);
    }
    const second = await retrySession(
      () => secondVerdict(config, source, drawn, output, checkpoint, cache, options, sink.onUsage),
      options.sessionRetry,
      options.sleep ?? realSleep,
    );
    sink.commit({
      item: drawn.item,
      condition: drawn.condition,
      store: drawn.store,
      seed: drawn.seed,
      id: drawn.id,
      checkpoint_id: drawn.checkpoint_id,
      episode: drawn.episode,
      kind: drawn.kind,
      stratum: drawn.stratum,
      rank: drawn.rank,
      first: { model: drawn.judge_model, ...drawn.first },
      second,
      rule: drawn.rule,
    });
  }
  const rows: JudgeCheckRow[] = [];
  sink.forEachRow((r) => rows.push(r));
  const result: JudgeCheckResult = {
    config: config.name,
    rows,
    census,
    draw,
    source: sourceRecord,
    sessions: sink.sessions,
    resumed: sink.resumed,
    ...(sink.stopped ? { stopped: sink.stopped } : {}),
    calls: callCounts(sink.usage),
    usage: sink.ledger,
    summary: summariseRows(config.name, census.length, rows),
  };
  if (options.journal) {
    options.journal.writeJson(SUMMARY_FILE, {
      ...result.summary,
      ...(result.stopped ? { stopped: result.stopped } : {}),
    });
    options.journal.writeJson(USAGE_FILE, {
      config: config.name,
      calls: callCounts(result.usage),
      usage: result.usage,
    });
  }
  return result;
}

/** draw.json's content: the draw's settings, its strata in order and the drawn ids, and the run it drew from. */
export function drawRecord(
  config: Pick<JudgeCheckConfig, "name" | "model" | "seeds" | "draw">,
  draw: Draw,
  source: SourceRecord,
) {
  return {
    config: config.name,
    second_judge: { model: config.model, seed: config.seeds[0] },
    draw: {
      seed: draw.seed,
      conditions: config.draw.conditions,
      kinds: config.draw.kinds,
      per_stratum: draw.per_stratum,
      size: draw.size,
      tags: { strata: STRATA_TAG, stratum: stratumTag("<stratum>") },
    },
    strata: draw.strata,
    drawn: draw.drawn.map((d) => d.id),
    source,
  };
}

/** census.jsonl and draw.json in `dir`; an existing draw.json that differs (a resumed run's source changed) is refused. */
export function writeDrawFiles(
  dir: string,
  config: JudgeCheckConfig,
  census: readonly CensusRow[],
  draw: Draw,
  source: SourceRecord,
): void {
  const record = drawRecord(config, draw, source);
  const path = join(dir, DRAW_FILE);
  if (existsSync(path)) {
    const before = JSON.parse(readFileSync(path, "utf8")) as unknown;
    if (canonicalJson(before) !== canonicalJson(record)) {
      // The journal's own refusal of a folder it cannot resume (exit 2 from make run).
      throw new JournalMismatch(
        `${path} holds another draw (its run or settings changed since); write to another folder, or start afresh without RESUME=1`,
      );
    }
  }
  writeJsonl(join(dir, CENSUS_FILE), census);
  writeJsonFile(path, record);
}

const writeJsonFile = (path: string, value: unknown) =>
  writeTextFile(path, `${JSON.stringify(value, null, 2)}\n`);

function writeTextFile(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/** A run without a journal written to `out`: results.jsonl, census.jsonl, draw.json, summary.json and usage.json. */
export function writeJudgeCheckResult(
  config: JudgeCheckConfig,
  result: JudgeCheckResult,
  out: string,
): void {
  mkdirSync(out, { recursive: true });
  writeJsonl(join(out, RESULTS_FILE), result.rows);
  writeDrawFiles(out, config, result.census, result.draw, result.source);
  writeTextFile(join(out, SUMMARY_FILE), `${JSON.stringify(result.summary, null, 2)}\n`);
  writeTextFile(
    join(out, USAGE_FILE),
    `${JSON.stringify({ config: config.name, calls: result.calls, usage: result.usage }, null, 2)}\n`,
  );
}

// ---------------------------------------------------------------------------
// COUNT=1.

export interface JudgeCheckCount {
  config: string;
  kind: JudgeCheckConfig["kind"];
  benchmark: typeof JUDGE_CHECK_BENCHMARK;
  model: string;
  /** `refused`, when the folder is there but holds no finished run of the source config: why. */
  source: { config: string; run: string | null; found: boolean; refused?: string };
  strata: number;
  size: number;
  /** Per stratum, when the source run is there: its judged replies and its quota. */
  population: Stratum[] | null;
  /** GateMem's judge makes one to three attempts a reply. */
  calls: { min: number; max: number };
}

/**
 * What a judge-check run would call, without calling: the draw's size and
 * calls, and, when the source run's folder is there, each stratum's judged
 * replies and quota. No model is called, no cassette read or written, and a
 * pipeline source is not replayed.
 */
export async function countJudgeCheckConfig(
  config: JudgeCheckConfig,
  repo: string,
): Promise<JudgeCheckCount> {
  const strata = config.draw.conditions.length * config.draw.kinds.length;
  const run = config.source.run;
  const found = run !== undefined && existsSync(join(run, RESULTS_FILE));
  let population: Stratum[] | null = null;
  let refused: string | undefined;
  if (found) {
    const source = readRunnerConfig(config.source.config);
    try {
      population = drawReplies(readSourceRun(config, source).census, config.draw).strata;
    } catch (e) {
      // A run that stopped, or a run of another config: counted, its refusal said in a line.
      if (!(e instanceof SourceRunRefused)) throw e;
      refused = e.message;
    }
  }
  return {
    config: config.name,
    kind: config.kind,
    benchmark: JUDGE_CHECK_BENCHMARK,
    model: config.model,
    source: {
      config: rel(repo, config.source.config),
      run: run === undefined ? null : rel(repo, run),
      found,
      ...(refused === undefined ? {} : { refused }),
    },
    strata,
    size: config.draw.size,
    population,
    calls: { min: config.draw.size, max: config.draw.size * 3 },
  };
}

/** The count as the lines `make run ... COUNT=1` prints. */
export function judgeCheckCountLines(count: JudgeCheckCount): string[] {
  return [
    `${count.config}: ${count.kind} config, benchmark ${count.benchmark}, second judge ${count.model}`,
    `source: ${count.source.config}${count.source.run === null ? " (replayed in memory)" : `, run ${count.source.run}${count.source.found ? "" : " (not there yet)"}`}`,
    `draw: ${count.size} replies over ${count.strata} strata`,
    ...(count.source.refused !== undefined ? [`  not drawn from: ${count.source.refused}`] : []),
    ...(count.population === null
      ? [
          `  strata: the source run is ${count.source.refused === undefined ? "not there" : "not a finished run of its config"}, so each stratum's judged replies are not counted`,
        ]
      : count.population.map(
          (s) => `  ${s.stratum}: ${s.population} judged replies, quota ${s.quota}`,
        )),
    `second judge calls: ${count.calls.min} to ${count.calls.max} (one to three attempts a reply)`,
    "no model was called; no cassette was read or written",
  ];
}
