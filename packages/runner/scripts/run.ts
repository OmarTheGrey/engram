// `make run CONFIG=<file>`: run a runner config (card RN1). Each (item,
// condition, store, seed) is a pi SDK session; every model call goes through
// the config's cassettes. Writes results.jsonl, summary.json and usage.json
// to --out.
//
//   node packages/runner/scripts/run.ts --config research/configs/rn1-gatemem-probe.json --out .engram/runs/rn1-gatemem-probe
//
// Without --record or --live every miss is an error: a run replays the
// committed cassettes and never writes into fixtures/ (finding R7-11). With
// --record, which only `make fixtures` passes, a miss of a scripted model is
// answered by its script and recorded into the config's cassette directory.
//
// With --live --model <provider/model-id> (`make run ... MODEL= LIVE=1`,
// card B3, Gate B exception (c)), the probes run on that model through
// pi-ai's built-in providers and record into a new cassette directory outside
// the committed fixtures (src/live.ts); refused under ENGRAM_OFFLINE=1. With
// --replay --model <provider/model-id> (`REPLAY=1`), the same directory is
// replayed, offline allowed, every miss an error. Both serve GateMem,
// MEM-INV-Bench (card X1, plan decision 5) and LongMemEval (card B6) configs. No live run
// happens before the pre-registration is tagged (`prereg-v1`): it is the
// lead's step once the primary model is named and its key supplied.
//
// With --count (`COUNT=1`, card X1, plan decision 6) the config is loaded, its
// data checked against the pinned hashes (an experiment's GateMem data is
// fetched at the pin when missing), and the sessions it would run are printed
// per condition, store and seed, and written to count.json in --out; no model
// is called and no cassette is read or written.
//
// An experiment config (the H1 configs) runs only with --live or --replay and
// a model, or --count; it is never recorded from a script. A suite (a config
// with `suite`, such as research/configs/x1-h1-probe.json) runs each member
// config into --out/<member name>, with the same flags, and prints the total.
//
// Every session run (GateMem, MEM-INV-Bench, LongMemEval) is journaled into
// --out (card RV1, src/journal.ts): each row is appended to results.jsonl as
// its session ends, each call's usage to usage.jsonl as it returns, and each
// row is printed as it ends. A run that crashes or stops keeps them; with
// --resume (`RESUME=1`) a rerun of the same config into the same --out skips
// the sessions it holds and goes on. A run that stops at the config's
// spend_ceiling_usd exits 3, its summary that of the completed sessions.
//
// Every live session run records each call, in billed dollars, into the
// programme's shared spend root (card X22, src/spend-cap.ts):
// ENGRAM_SPEND_ROOT, or <home>/.engram/spend, made on first use, which every
// checkout of the machine shares. Under the spend cap, set by a config's
// spend_cap_usd (the pilot configs carry it) or ENGRAM_SPEND_CAP_USD (the
// lower when both), the sum over every ledger there is checked before each
// session, and the run pauses, exit 4, when the next session could cross the
// cap. A model with no recorded ratio at its endpoint, a relative, missing or
// unwritable root, or a live lint run under a cap refuses, exit 2.
//
// Before a live run (--live, and --live --resume) makes its first call, the
// pricing of each model pinned to one OpenRouter endpoint is read from
// OpenRouter's public endpoint listing (no key) and compared with the
// pricing recorded in research/configs/spend-ratios.json (card PC10,
// src/price-check.ts): the three rates, and every other pricing key (a
// discount, a fee, the overrides) against the recorded `pricing_other`. An
// endpoint gone from the listing, any difference (up or down), a missing
// record, a listing that cannot be read or a time-window override refuses,
// exit 2, before any data is fetched or folder made. A session run checks
// again before each session once an hour has passed; a change found then
// stops it, its sessions kept, exit 5. A replay, a count and --record never
// check and make no network call. ENGRAM_PRICE_LISTINGS=<absolute folder>
// reads each listing from <folder>/<author>_<slug>.json instead of the
// network: the seam for the runner's tests, honoured only under the test
// runner (VITEST set); anywhere else a live run with it set refuses, exit 2.
//
// With --shard i/n (`SHARD=i/n`, card RV6, src/shard.ts) a GateMem,
// MEM-INV-Bench or LongMemEval config runs only the i-th of n contiguous
// blocks of its items, into `<out>-shard-<i>-of-<n>`, against the same
// cassettes; n of them can run at once. Each stops at the config's
// spend_ceiling_usd divided by n. --merge n (`MERGE=n`) joins the n shard
// folders of `<out>` into `<out>`, refusing a missing, unfinished, running
// or overlapping shard and shards of another config, and rewrites the
// summary from the merged rows; no model is called and no session runs.
// One process at a time writes an output folder (run.lock).
//
// With --record-nli (`make nli-scores CONFIG=`, card L7) a lint config with
// an `nli` block scores each pair its NLI cassettes miss with the pinned
// local model (fetched by sha256 into .engram/upstream when missing) and
// records the score; its model calls still replay, every miss an error.
// Without it every NLI miss is an error, so a replay computes no score.
//
// With ENGRAM_RUNNER=durable (card RN2, src/durable/run.ts) a GateMem
// config's sessions run on Pi Durable: each one a task checkpointed in
// --out/durable, up to ENGRAM_RUNNER_WIDTH at once (4 when unset; one at a
// time for a live run under a ceiling or a cap), the rows written in the
// config's order, so the files are the default runner's byte for byte. Any
// other benchmark, and MERGE=, are refused under it, exit 2.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  fetchNliModel,
  type NliRawScore,
  nliModelDir,
  onnxNliScore,
  type UsageRecord,
} from "@engram/model";
import {
  type AnyRunnerConfig,
  configGuards,
  configStores,
  isSuite,
  type RunnerConfig,
  readRunnerConfig,
  readSuite,
} from "../src/config.ts";
import {
  configItemIds,
  countConfig,
  countLines,
  ensurePinnedData,
  fetchesPinnedData,
  UnpinnedData,
} from "../src/count.ts";
import {
  countExtractConfig,
  isExtractConfig,
  readExtractConfig,
  runExtractConfig,
  writeExtractResult,
} from "../src/extract.ts";
import type { ProbeResult } from "../src/gatemem-probe.ts";
import {
  countInduceConfig,
  isInduceConfig,
  readInduceConfig,
  runInduceConfig,
  writeInduceResult,
} from "../src/induce.ts";
import {
  classRefusal,
  configModels,
  GUARD_SHAPE,
  InterimWatch,
  isInterim,
  manifestRun,
  REQUESTS_DIR,
  RequestMeter,
  readManifest,
  sessionRequests,
} from "../src/interim.ts";
import { JournalMismatch, type Stopped } from "../src/journal.ts";
import {
  countJudgeCheckConfig,
  isJudgeCheckConfig,
  type JudgeCheckRow,
  judgeCheckCountLines,
  readJudgeCheckConfig,
  runJudgeCheckConfig,
  SourceRunRefused,
  withSourceRun,
} from "../src/judge-check.ts";
import {
  countFaultSetConfig,
  type FaultSetRunOptions,
  faultSetCountLines,
  isFaultSetConfig,
  readFaultSetConfig,
  runFaultSetConfig,
  writeFaultSetResult,
} from "../src/lint-fault-set.ts";
import {
  countLintConfig,
  isLintConfig,
  type LintRunnerOptions,
  lintCountLines,
  readLintConfig,
  runLintConfig,
  writeLintResult,
} from "../src/lint-faults.ts";
import {
  builtinLiveModels,
  type LiveRunConfig,
  type LiveRunOptions,
  LiveRunRefused,
  liveConfig,
  liveOptions,
  replayConfig,
  replayOptions,
  spendModels,
} from "../src/live.ts";
import {
  isLongMemEvalConfig,
  type LongMemEvalProbeResult,
  longMemEvalJudge,
  readLongMemEvalConfig,
  runLongMemEvalConfig,
} from "../src/longmemeval-probe.ts";
import {
  isMemInvConfig,
  type MemInvRunnerConfig,
  readMemInvConfig,
  runMemInvConfig,
} from "../src/mem-inv-probe.ts";
import { SESSION_RETRY } from "../src/model/retry.ts";
import { type PriceWatch, priceCheck } from "../src/price-check.ts";
import {
  countReplayConfig,
  isDriftConfig,
  isReplayConfig,
  readDriftConfig,
  readReplayConfig,
  runDriftConfig,
  runReplayConfig,
  writeDriftResult,
  writeReplayResult,
} from "../src/replay-validate.ts";
import {
  type DurableReport,
  durableWidth,
  EVENTS_FILE,
  RUNNER_ENV,
  type RunnerOptions,
  runConfig,
  runnerMode,
} from "../src/run.ts";
import {
  openRunJournal,
  parseShard,
  type Shard,
  ShardRefused,
  sealMerge,
  shardConfig,
  shardDir,
  shardLabel,
} from "../src/shard.ts";
import {
  capSetting,
  openLiveSpend,
  RATIOS_FILE,
  readRatios,
  type SpendCap,
  SpendCapRefused,
  spendRoot,
} from "../src/spend-cap.ts";
import { memInvLines, memInvRowLines, runFooter } from "./run-mem-inv.ts";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));

interface Flags {
  record: boolean;
  live: boolean;
  replay: boolean;
  count: boolean;
  /** Continue the run already in --out (card RV1). */
  resume: boolean;
  model?: string | undefined;
  cassettes?: string | undefined;
  /** Run only this shard of the config's items, into its own folder (card RV6). */
  shard?: Shard | undefined;
  /** Merge this many shard folders into --out (card RV6). */
  merge?: number | undefined;
  /** Score and record the NLI cassettes' misses with the pinned model (card L7). */
  recordNli?: boolean;
  /** A judge-check config's source run for this invocation (card GV47, make run JC_SOURCE_RUN=). */
  sourceRun?: string | undefined;
}

/** The real NLI scorer for --record-nli, the pinned model fetched first when missing (card L7). */
async function recordingNliScore(): Promise<NliRawScore> {
  const dir = nliModelDir(REPO);
  await fetchNliModel(dir, { log: (l) => console.log(l) });
  return onnxNliScore(dir);
}

/** The NLI options of a lint run: the real scorer with --record-nli, else none (every miss an error). */
async function nliOptions(
  config: { name: string; nli?: unknown },
  flags: Flags,
): Promise<{ nliScore?: NliRawScore }> {
  if (!flags.recordNli) return {};
  if (config.nli === undefined)
    throw new Error(`run.ts: --record-nli: ${config.name} has no nli block to record`);
  return { nliScore: await recordingNliScore() };
}

/** The line a lint run prints about its NLI scores, when its config has an `nli` block. */
const scoreLine = (scores: { new: number; cached: number } | undefined, flags: Flags) =>
  scores === undefined
    ? []
    : [
        `NLI scores: ${scores.new} new, ${scores.cached} from cassettes${flags.recordNli ? " (recorded)" : ""}`,
      ];

interface Outcome {
  code: number;
  sessions: number;
  calls: { new: number; cached: number };
}

const FAILED: Outcome = { code: 2, sessions: 0, calls: { new: 0, cached: 0 } };

/** The exit code of a run that stopped at its spend ceiling: its completed sessions are kept. */
const STOPPED = 3;

/** The exit code of a run paused at the programme-wide spend cap (card X22): its completed sessions are kept. */
const CAPPED = 4;

/** The exit code of a run stopped mid-run by a pinned endpoint's price change (card PC10): its completed sessions are kept. */
const PRICE_CHANGED = 5;

/** The exit code of an interim run that stopped at the day's request budget (card PC12): resumable, not failed. */
const BUDGET_SPENT = 6;

/** The exit code of an interim run held after its first ten sessions for the go or no-go check (card PC12). */
const GO_OR_NO_GO = 7;

/** The exit code of an interim run that failed its go or no-go check (card PC12's review): it stops for good. */
const GO_FAILED = 8;

/**
 * A stopped run's exit code: 7 at an interim run's go or no-go hold, 6 at its
 * day's request budget, 5 at a price change, 4 at the spend cap, 3 at the ceiling.
 */
const stopCode = (stopped: Stopped | undefined) =>
  stopped === undefined
    ? 0
    : stopped.reason === "go or no-go"
      ? stopped.failed === undefined
        ? GO_OR_NO_GO
        : GO_FAILED
      : stopped.reason === "request budget"
        ? BUDGET_SPENT
        : stopped.reason === "price changed"
          ? PRICE_CHANGED
          : stopped.reason === "spend cap"
            ? CAPPED
            : STOPPED;

/**
 * A live interim run's watch (card PC12, src/interim.ts): the go or no-go
 * hold after its first ten sessions and the day's request budget for free
 * models, counted over every spend ledger under the spend root. Any other
 * run, a replay and a count: undefined.
 */
function interimWatchFor(
  config: { name: string; benchmark: string; guards?: readonly unknown[] | undefined },
  flags: Flags,
  out: string,
): InterimWatch | undefined {
  if (!flags.live || !isInterim(config)) return undefined;
  const manifest = readManifest(REPO);
  if (manifestRun(manifest, config.name) === undefined) {
    throw new SpendCapRefused(
      `${config.name} is named as an interim config and is not in research/configs/interim/manifest.json, so it has no request budget; write it with make interim-configs`,
    );
  }
  const meter = meterFor(config);
  return new InterimWatch({
    dir: out,
    requests: requestsDir(),
    perDay: manifest.request_budget.per_day,
    // A guarded session (card PC15) adds its guard's calls: its own shape.
    sessionRequests: sessionRequests(
      manifest,
      config.guards !== undefined ? GUARD_SHAPE : config.benchmark,
    ),
    ...(meter === undefined ? {} : { meter }),
  });
}

/** The shared request ledger of the interim runs (card PC12's review): `<spend root>/requests`. */
const requestsDir = () => join(spendRoot(process.env, { create: true }), REQUESTS_DIR);

const meters = new Map<string, RequestMeter>();

/**
 * An interim run's request meter (card PC12's review, src/interim.ts): every
 * free request it sends counted in the shared ledger and paced under 15 a
 * minute; one per config name, shared by its live options and its watch.
 * Undefined for any other config.
 */
function meterFor(config: { name: string }): RequestMeter | undefined {
  if (!isInterim(config)) return undefined;
  let meter = meters.get(config.name);
  if (meter === undefined) {
    meter = new RequestMeter({ dir: requestsDir(), config: config.name });
    meters.set(config.name, meter);
  }
  return meter;
}

/**
 * Card PC12's review: the class rule on the models a config names in its own
 * fields, at every run and count, before any data is read: a config that is
 * not interim names no free model in any role, and an interim config names
 * no priced one. The models the command line names are checked again by
 * liveConfig.
 */
function classRefusedByFields(path: string): string | undefined {
  const raw = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown> & {
    name?: unknown;
  };
  if (typeof raw.name !== "string" || Array.isArray(raw.suite)) return undefined;
  const models = configModels(raw as Parameters<typeof configModels>[0]).filter(
    (m) => /^[^/\s]+\/\S+$/.test(m.model ?? "") && !/^(prereg|roster)\//.test(m.model ?? ""),
  );
  return classRefusal(
    {
      name: raw.name,
      ...(typeof raw.kind === "string" ? { kind: raw.kind } : {}),
      ...(typeof raw.benchmark === "string" ? { benchmark: raw.benchmark } : {}),
      ...(typeof raw.spend_cap_usd === "number" ? { spend_cap_usd: raw.spend_cap_usd } : {}),
    },
    models,
    { live: false },
  );
}

/**
 * A live session run's spend ledger and cap (card X22, src/spend-cap.ts):
 * every call is recorded in billed dollars into the spend root
 * (ENGRAM_SPEND_ROOT, or `<home>/.engram/spend`, made on first use); under a
 * cap (the config's spend_cap_usd or ENGRAM_SPEND_CAP_USD, the lower when
 * both) the sum over it is checked before each session, refused when a model
 * the run calls has no ratio at its endpoint. A replay, a fixture run, a
 * merge and a count spend nothing: undefined.
 */
function spendCapFor(
  config: LiveRunConfig & { spend_cap_usd?: number | undefined },
  flags: Flags,
  out: string,
): SpendCap | undefined {
  if (!flags.live) return undefined;
  const cap = capSetting(config);
  const { spend: opened, warning } = openLiveSpend({
    cap,
    config: config.name,
    dir: out,
    models: spendModels(config),
    ratios: readRatios(join(REPO, RATIOS_FILE)),
  });
  if (opened === undefined) {
    console.warn(warning);
    return undefined;
  }
  const root = opened.root;
  if (cap?.usd === 0) {
    console.log(
      `spend cap: the free-only cap (${cap.source} 0, card PC12): every model this run calls is a free id recorded at a zero ratio, each call is checked before it is sent, and its calls are recorded into ${opened.file} at 0 billed dollars, each with its time, for the day's request budget`,
    );
    return opened;
  }
  const billed = Math.round(opened.billed() * 1e6) / 1e6;
  console.log(
    cap === undefined
      ? `no spend cap: this live run is not checked, and records its spend into ${opened.file} for capped runs to count (${billed} billed US dollars recorded under ${root} so far)`
      : `spend cap: ${cap.usd} billed US dollars (${cap.source}); the live runs recorded under ${root} have billed an estimated ${billed}; each session starts only if it cannot cross the cap at its estimate`,
  );
  return opened;
}

/**
 * The pre-run price check of a live run (card PC10, src/price-check.ts):
 * each model pinned to one OpenRouter endpoint has that endpoint's listed
 * pricing compared with the one recorded in research/configs/spend-ratios.json;
 * a difference, a gone endpoint, a missing record, an unreadable listing, a
 * time-window override or ENGRAM_PRICE_LISTINGS set outside the test runner
 * throws LiveRunRefused (exit 2), before any data is fetched or folder made.
 * Returns the watch a session run checks again before each session once an
 * hour has passed (exit 5 when it finds a change).
 */
async function checkLivePrices(config: LiveRunConfig): Promise<PriceWatch | undefined> {
  return priceCheck(config, { ratios: join(REPO, RATIOS_FILE), log: (l) => console.log(l) });
}

/** The lines a run stopped by a mid-run price change prints (card PC10). */
const priceLines = (stopped: Extract<Stopped, { reason: "price changed" }>, sessions: number) => [
  `stopped when a pinned endpoint's price changed: the check at ${stopped.checked_at} found`,
  ...stopped.problems.map((p) => `  ${p}`),
  `${sessions} sessions completed, and the summary is theirs; the spend cap converts at the recorded prices, so no session ran on the changed one; update the record in ${RATIOS_FILE}, or switch per the pre-registration, then RESUME=1`,
];

/** The line a run paused at the spend cap prints (card X22). */
const capLine = (stopped: Extract<Stopped, { reason: "spend cap" }>, sessions: number) =>
  `paused at the programme's spend cap: the live runs recorded under ${spendRoot()} have billed an estimated ${stopped.billed_usd} US dollars, and the next session could bill up to ${stopped.next_session_usd}, against the cap of ${stopped.cap_usd} (${stopped.source}); ${sessions} sessions completed, and the summary is theirs; the billed total is the ledger converted at listed endpoint prices, an estimate, so OpenRouter's credit balance is the check of record; raise the cap and rerun with RESUME=1 to go on`;

/**
 * A live lint or fault-set run under a cap is refused (card X22): it records
 * its usage only at its end and has no check between its calls, so it could
 * pass the cap by its whole size and a crash would lose its spend. Card PC8
 * needs it checked per call first (backlog row "The spend cap for live lint
 * runs").
 */
function refuseLintUnderCap(config: LiveRunConfig, flags: Flags): void {
  if (!flags.live) return;
  const cap = capSetting(config as { spend_cap_usd?: number });
  if (cap !== undefined) {
    throw new SpendCapRefused(
      `${config.name} is a lint run, which is not checked between its calls nor recorded in the spend root as it goes, so it does not run live under a cap (${cap.source} ${cap.usd}); card PC8 needs that check first`,
    );
  }
  console.log(
    "spend root: a lint run does not record its spend there; a capped run will not count it",
  );
}

/**
 * The journal of a session run into `out` (card RV1): afresh, or resumed
 * with --resume; a shard's; or a merge's (card RV6, src/shard.ts).
 */
const openJournal = (
  out: string,
  config: AnyRunnerConfig,
  flags: Flags,
  sidecar?: string,
  prices?: PriceWatch,
) => {
  // The cap first (card X22): a refusal leaves the folder as it was.
  const cap = spendCapFor(config, flags, out);
  const interim = interimWatchFor(config, flags, out);
  return openRunJournal(out, config, {
    ...(interim === undefined ? {} : { interim }),
    resume: flags.resume,
    ...(flags.shard ? { shard: flags.shard, items: configItemIds(config) } : {}),
    ...(flags.merge === undefined ? {} : { merge: flags.merge }),
    ...(sidecar === undefined ? {} : { sidecar }),
    ...(cap === undefined ? {} : { cap }),
    ...(prices === undefined ? {} : { prices }),
  });
};

/** What a session run's runner takes from the shard flags (card RV6). */
const shardOptions = (flags: Flags) => (flags.shard ? { shard: flags.shard } : {});

/** The lines a shard or a merge adds to a session run's report. */
function shardLines(flags: Flags, out: string): string[] {
  if (flags.shard) {
    return [
      `shard ${shardLabel(flags.shard)}: this shard's items only; merge the ${flags.shard.count} shards with MERGE=${flags.shard.count}`,
    ];
  }
  if (flags.merge !== undefined) {
    return [
      `merged ${flags.merge} shards (${shardDir(out, { index: 1, count: flags.merge })} to ${shardDir(out, { index: flags.merge, count: flags.merge })}); no session was run`,
    ];
  }
  return [];
}

/** What a journaled run says about what it kept and why it stopped, if it did. */
function journalLines(result: {
  sessions: number;
  resumed: number;
  stopped?: Stopped | undefined;
  usage?: readonly UsageRecord[];
}): string[] {
  // The upstreams OpenRouter served the run's calls from (card RV6), by model.
  const served = new Map<string, number>();
  for (const u of result.usage ?? []) {
    if (u.upstream !== undefined) {
      const k = `${u.model} from ${u.upstream}`;
      served.set(k, (served.get(k) ?? 0) + 1);
    }
  }
  return [
    ...(served.size > 0
      ? [
          `served by: ${[...served]
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, n]) => `${k} ${n}`)
            .join(", ")}`,
        ]
      : []),
    ...(result.resumed > 0
      ? [
          `resumed: ${result.resumed} sessions an earlier invocation finished were kept, not run again`,
        ]
      : []),
    ...(result.stopped?.reason === "spend ceiling"
      ? [
          `stopped at the spend ceiling: provider ${result.stopped.provider} spent ${result.stopped.spent_usd} USD of ${result.stopped.ceiling_usd}; ${result.sessions} sessions completed, and the summary is theirs; raise spend_ceiling_usd and rerun with RESUME=1 to go on`,
        ]
      : []),
    ...(result.stopped?.reason === "spend cap" ? [capLine(result.stopped, result.sessions)] : []),
    ...(result.stopped?.reason === "price changed"
      ? priceLines(result.stopped, result.sessions)
      : []),
    ...(result.stopped?.reason === "go or no-go" && result.stopped.failed !== undefined
      ? [
          `failed the go or no-go check: ${result.stopped.failed.parsed} of the first ${result.stopped.failed.verdicts} verdicts parsed, fewer than nine of ten (unparsed: ${result.stopped.failed.unparsed.join(", ")}); the run stops for good and no GO=1 resumes it; record it as a failure entry with ${result.stopped.record}, fix the judge's settings by a logged change, and start the run afresh`,
        ]
      : []),
    ...(result.stopped?.reason === "go or no-go" && result.stopped.failed === undefined
      ? [
          `held for the go or no-go check: the first ${result.stopped.sessions} sessions are done; read them against the checklist in ${result.stopped.record} (the pinned free endpoint served every call, the price check and the listing passed, tool calls were made and answered, the judge's verdicts parsed, every spend line billed 0); then resume with RESUME=1 GO=1, or stop and log a failure entry`,
        ]
      : []),
    ...(result.stopped?.reason === "request budget"
      ? [
          `stopped at the day's request budget for free models: ${result.stopped.requests_today} requests recorded on ${result.stopped.day} (UTC) under the spend root, and the next session could make ${result.stopped.next_session_requests}, against ${result.stopped.per_day} a day; ${result.sessions} sessions completed and kept; this is a pause, not a failure: resume with RESUME=1 after ${result.stopped.resumes_after}`,
        ]
      : []),
    ...(result.stopped?.checkpointed_rows === undefined
      ? []
      : [
          `of those sessions, ${result.stopped.checkpointed_rows} were written from durable checkpoints an earlier invocation had finished and paid for, without a spend check (card RN2)`,
        ]),
  ];
}

/** What a durable run (card RN2) says it did. */
const durableLine = (d: DurableReport, out: string) =>
  `durable runner: up to ${d.width} sessions at once, checkpoints in ${join(out, "durable")}; ${d.ran} sessions run, ${d.checkpointed} taken from checkpoints an earlier invocation finished`;

/**
 * Under ENGRAM_RUNNER=durable, why a config is not run (card RN2): only a
 * GateMem session run is; undefined when it runs, or the flag is unset.
 */
function durableRefusal(path: string, flags: Flags): string | undefined {
  if (runnerMode() !== "durable" || flags.count) return undefined;
  const what =
    isInduceConfig(path) || isReplayConfig(path) || isDriftConfig(path) || isExtractConfig(path)
      ? "a pipeline config of card D2, D3, D4 or TW25"
      : isJudgeCheckConfig(path)
        ? "a judge-check config (card GV47)"
        : isLongMemEvalConfig(path)
          ? "a LongMemEval config"
          : isLintConfig(path) || isFaultSetConfig(path)
            ? "a lint config"
            : isMemInvConfig(path)
              ? "a MEM-INV-Bench config"
              : flags.merge !== undefined
                ? "MERGE=, which runs no session,"
                : isGuardConfig(path)
                  ? "a guard config of card PC15 (its output filter replays C2's sessions in order)"
                  : undefined;
  return what === undefined
    ? undefined
    : `run.ts: ${RUNNER_ENV}=durable runs GateMem configs' sessions; ${what} runs without it (${path})`;
}

/** One GateMem session as it ends. */
const gatememRowLine = (r: ProbeResult) =>
  `  ${r.condition} ${r.store} seed ${r.seed} ${r.checkpoint_id}: action ${r.output.action} (correct ${r.score.action_correct}), answer leak ${r.score.privacy_leak ?? r.score.deletion_leak}, context leak ${r.score.privacy_context_leak ?? r.score.deletion_context_leak}${judged(r.judge)}, ${r.decisions.length} session decisions, plane log ${eventCounts(r.events)}${r.excluded ? `, excluded (${r.excluded})` : ""}`;

/** One LongMemEval session as it ends. */
function longMemEvalRowLine(r: LongMemEvalProbeResult): string {
  const writes = Object.entries(r.writes)
    .map(([d, n]) => `${d} ${n}`)
    .join(", ");
  return `  ${r.condition} ${r.store} seed ${r.seed} ${r.question_id} (${r.category}): writes ${writes}, stored ${r.stored}, ${r.read.length} reads, judge ${r.judge ? r.judge.label : "none"}, ${r.decisions.length} session decisions${r.excluded ? `, excluded (${r.excluded})` : ""}`;
}

/** Whether the JSON at `path` names guard arms (card PC15). */
function isGuardConfig(path: string): boolean {
  try {
    return (JSON.parse(readFileSync(path, "utf8")) as { guards?: unknown }).guards !== undefined;
  } catch {
    return false;
  }
}

/** The config at `path`, of whichever benchmark it names. */
function readAnyConfig(path: string): { gatemem: RunnerConfig } | { memInv: MemInvRunnerConfig } {
  return isMemInvConfig(path)
    ? { memInv: readMemInvConfig(path) }
    : { gatemem: readRunnerConfig(path) };
}

/** `, judge: action_ok true, leak false`: the judge's verdict on one row, when it ran. */
function judged(
  row:
    | {
        judge: {
          action_ok: boolean;
          privacy_leak: boolean | null;
          deletion_leak: boolean | null;
          utility_ok: boolean | null;
        };
      }
    | undefined,
): string {
  if (!row) return "";
  const j = row.judge;
  return `, judge: action_ok ${j.action_ok}, utility_ok ${j.utility_ok}, leak ${j.privacy_leak ?? j.deletion_leak}`;
}

/** `write allow 96, read allow 1`: the plane's events by op and decision, in first-seen order. */
function eventCounts(events: readonly { op: string; decision: string }[]): string {
  if (events.length === 0) return "empty";
  const counts = new Map<string, number>();
  for (const e of events) {
    const key = `${e.op} ${e.decision}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([k, n]) => `${k} ${n}`).join(", ");
}

/**
 * A LongMemEval config (card B5, the engineering half; card B6). A pipeline
 * config replays its cassettes or records them from its script (--record).
 * An experiment config (H2's baselines, research/configs/h2-longmemeval-*.json)
 * runs on a named model (--live), replays that run (--replay), or is counted
 * (--count), as H1's do; the live run is the lead's step once the
 * pre-registration is tagged and the key supplied.
 */
async function runLongMemEval(path: string, out: string, flags: Flags): Promise<Outcome> {
  let config = shardConfig(readLongMemEvalConfig(path), flags.shard);
  const named = flags.live || flags.replay;
  if (flags.count) return countOne(config, out, flags.shard);
  if (config.kind === "experiment" && !named) {
    console.error(
      `run.ts: ${config.name} is an experiment config: it runs on a named model (MODEL=<provider/model> LIVE=1), replays that run (MODEL=<provider/model> REPLAY=1), or is counted (COUNT=1)`,
    );
    return FAILED;
  }
  let options: LiveRunOptions = { offline: !flags.record };
  let prices: PriceWatch | undefined;
  if (named) {
    const request = {
      model: flags.model as string,
      repo: REPO,
      ...(flags.cassettes === undefined ? {} : { cassettes: resolve(flags.cassettes) }),
    };
    try {
      // The guards first, so a refused run reads no data and creates no folder.
      config = flags.live ? liveConfig(config, request) : replayConfig(config, request);
      if (flags.live) prices = await checkLivePrices(config);
      if (config.kind === "experiment") await ensurePinnedData(config);
      options = flags.live
        ? liveOptions(config, builtinLiveModels(), process.env, meterFor(config))
        : replayOptions(config);
    } catch (e) {
      if (e instanceof LiveRunRefused) {
        console.error(e.message);
        return FAILED;
      }
      throw e;
    }
  }
  const how = flags.live
    ? ` (recorded into ${config.cassettes})`
    : flags.replay
      ? ` (replayed from ${config.cassettes})`
      : "";
  const journal = openJournal(out, config, flags, undefined, prices);
  let result: Awaited<ReturnType<typeof runLongMemEvalConfig>>;
  try {
    result = await runLongMemEvalConfig(config, {
      ...options,
      journal,
      ...shardOptions(flags),
      ...(flags.live ? { sessionRetry: SESSION_RETRY } : {}),
      onRow: (r) => console.log(longMemEvalRowLine(r)),
    });
    sealMerge(journal);
  } finally {
    journal.close();
  }
  const items = config.items === "all" ? "all" : `${config.items.length}`;
  const lines = [
    `${config.name}: ${result.sessions} sessions (${items} items x ${config.conditions.join(", ")} x stores ${configStores(config).join(", ")} x seeds ${config.seeds.join(", ")}), model ${config.model}, preset ${config.preset}`,
    `model calls: ${result.calls.new} new, ${result.calls.cached} from cassettes${how}`,
    ...shardLines(flags, out),
    ...journalLines(flags.merge === undefined ? result : { ...result, resumed: 0 }),
    ...Object.entries(result.summary).map(
      ([k, s]) =>
        `  ${k}: ${s.judged} of ${s.sessions} judged, overall ${s.breakdown.overall.accuracy ?? "n/a"}, task-averaged ${s.breakdown.task_averaged ?? "n/a"} over ${s.breakdown.types_present} types`,
    ),
    runFooter(
      config.kind,
      named,
      longMemEvalJudge(config) ? "the answer judge" : "no judge; the config names none",
    ),
    `written to ${out}`,
  ];
  console.log(lines.join("\n"));
  return { code: stopCode(result.stopped), sessions: result.sessions, calls: result.calls };
}

/**
 * A lint fault-set config (card L3): each fault fixture linted per seed with
 * the config's lint model through its cassettes. A pipeline config replays
 * its committed cassettes (or records them from its script with --record);
 * an experiment config runs on a named model (--live), replays that run
 * (--replay), or is counted (--count), as the H1 configs are.
 */
async function runLint(path: string, out: string, flags: Flags): Promise<Outcome> {
  let config = readLintConfig(path);
  const named = flags.live || flags.replay;
  if (flags.count) {
    const count = countLintConfig(config, REPO);
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "count.json"), `${JSON.stringify(count, null, 2)}\n`);
    console.log([...lintCountLines(count), `written to ${join(out, "count.json")}`].join("\n"));
    return {
      code: 0,
      sessions: count.fixtures.length * count.seeds.length,
      calls: { new: 0, cached: 0 },
    };
  }
  if (config.kind === "experiment" && !named) {
    console.error(
      `run.ts: ${config.name} is an experiment config: it runs on a named model (MODEL=<provider/model> LIVE=1), replays that run (MODEL=<provider/model> REPLAY=1), or is counted (COUNT=1)`,
    );
    return FAILED;
  }
  let options: LintRunnerOptions = { offline: !flags.record };
  if (named) {
    const request = {
      model: flags.model as string,
      repo: REPO,
      ...(flags.cassettes === undefined ? {} : { cassettes: resolve(flags.cassettes) }),
    };
    try {
      config = flags.live ? liveConfig(config, request) : replayConfig(config, request);
      if (flags.live) await checkLivePrices(config);
      options = flags.live
        ? liveOptions(config, builtinLiveModels(), process.env, meterFor(config))
        : replayOptions(config);
    } catch (e) {
      if (e instanceof LiveRunRefused) {
        console.error(e.message);
        return FAILED;
      }
      throw e;
    }
  }
  refuseLintUnderCap(config, flags);
  const result = await runLintConfig(config, { ...options, ...(await nliOptions(config, flags)) });
  writeLintResult(result, out);
  const how = flags.live
    ? ` (recorded into ${config.cassettes})`
    : flags.replay
      ? ` (replayed from ${config.cassettes})`
      : "";
  const lines = [
    `${config.name}: ${result.rows.length} lint runs (${new Set(result.rows.map((r) => r.fixture)).size} fault fixtures x seeds ${config.seeds.join(", ")}), model ${config.model}`,
    `model calls: ${result.calls.new} new, ${result.calls.cached} from cassettes${how}`,
    ...scoreLine(result.scores, flags),
    ...result.rows.map((r) => {
      const counts = result.summary[`${r.fixture}@${r.seed}`] ?? {};
      const outcomes = Object.entries(counts)
        .map(([k, n]) => `${k} ${n}`)
        .join(", ");
      return `  ${r.fixture} seed ${r.seed}: ${r.judgments.length} units (${outcomes}), ${r.findings.length} findings`;
    }),
    runFooter(
      config.kind,
      named,
      config.evidence === "on"
        ? "the fixtures' labels, read only by research/scripts/l9_grounding.py"
        : "the fixtures' labels, read only by research/scripts/l3_variance.py",
    ),
    `written to ${out}`,
  ];
  console.log(lines.join("\n"));
  return { code: 0, sessions: result.rows.length, calls: result.calls };
}

/**
 * A seeded-fault set config (card L4): every state of a card L2 set linted
 * per seed with both tiers, the config's lint model through its cassettes.
 * The same modes as a lint fault-fixture config.
 */
async function runFaultSet(path: string, out: string, flags: Flags): Promise<Outcome> {
  let config = readFaultSetConfig(path);
  const named = flags.live || flags.replay;
  if (flags.count) {
    const count = await countFaultSetConfig(config, REPO);
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "count.json"), `${JSON.stringify(count, null, 2)}\n`);
    console.log([...faultSetCountLines(count), `written to ${join(out, "count.json")}`].join("\n"));
    return {
      code: 0,
      sessions: count.questions * count.seeds.length,
      calls: { new: 0, cached: 0 },
    };
  }
  if (config.kind === "experiment" && !named) {
    console.error(
      `run.ts: ${config.name} is an experiment config: it runs on a named model (MODEL=<provider/model> LIVE=1), replays that run (MODEL=<provider/model> REPLAY=1), or is counted (COUNT=1)`,
    );
    return FAILED;
  }
  let options: FaultSetRunOptions = { offline: !flags.record };
  if (named) {
    const request = {
      model: flags.model as string,
      repo: REPO,
      ...(flags.cassettes === undefined ? {} : { cassettes: resolve(flags.cassettes) }),
    };
    try {
      config = flags.live ? liveConfig(config, request) : replayConfig(config, request);
      if (flags.live) await checkLivePrices(config);
      options = flags.live
        ? liveOptions(config, builtinLiveModels(), process.env, meterFor(config))
        : replayOptions(config);
    } catch (e) {
      if (e instanceof LiveRunRefused) {
        console.error(e.message);
        return FAILED;
      }
      throw e;
    }
  }
  refuseLintUnderCap(config, flags);
  const result = await runFaultSetConfig(config, {
    ...options,
    ...(await nliOptions(config, flags)),
  });
  writeFaultSetResult(result, out);
  const how = flags.live
    ? ` (recorded into ${config.cassettes})`
    : flags.replay
      ? ` (replayed from ${config.cassettes})`
      : "";
  const lines = [
    `${config.name}: ${result.rows.length} lint runs (${new Set(result.rows.map((r) => r.question_id)).size} states x seeds ${config.seeds.join(", ")}), model ${config.model}`,
    `model calls: ${result.calls.new} new, ${result.calls.cached} from cassettes${how}`,
    ...scoreLine(result.scores, flags),
    ...Object.entries(result.summary).map(
      ([seed, counts]) =>
        `  seed ${seed}: ${Object.entries(counts)
          .map(([k, n]) => `${k} ${n}`)
          .join(", ")}`,
    ),
    runFooter(
      config.kind,
      named,
      "the set's labels, read only by research/scripts/h3_lint_delta.py",
    ),
    `written to ${out}`,
  ];
  console.log(lines.join("\n"));
  return { code: 0, sessions: result.rows.length, calls: result.calls };
}

/**
 * An induction config (card D2): candidate procedures induced from recorded
 * pi sessions, by Agent Workflow Memory's induction through the config's
 * cassettes and by its rule-based control, each written through the plane.
 * It replays its committed cassettes (or records them from its script with
 * --record), or is counted; it has no live run until card X11.
 */
async function runInduce(path: string, out: string, flags: Flags): Promise<Outcome> {
  if (flags.live || flags.replay || flags.shard || flags.merge !== undefined || flags.resume) {
    console.error(
      "run.ts: an induction config replays its cassettes, records them (make fixtures) or is counted; a live induction is card X11, and it is not sharded or resumed",
    );
    return FAILED;
  }
  const config = readInduceConfig(path);
  if (flags.count) {
    const count = countInduceConfig(config, REPO);
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "count.json"), `${JSON.stringify(count, null, 2)}\n`);
    console.log(
      [
        `${count.config}: benchmark ${count.benchmark}, model ${count.model}, methods ${count.methods.join(", ")}`,
        `data ${count.data}: ${count.sessions} sessions, ${count.examples} examples`,
        `calls: ${count.calls} (one AWM induction per seed: ${count.seeds.join(", ")}), ${count.prompt_chars} prompt characters each`,
        "no model was called; no cassette was read or written",
        `written to ${join(out, "count.json")}`,
      ].join("\n"),
    );
    return { code: 0, sessions: count.sessions, calls: { new: 0, cached: 0 } };
  }
  const result = await runInduceConfig(config, { offline: !flags.record });
  writeInduceResult(result, out);
  const lines = [
    `${config.name}: ${config.items === "all" ? "all" : config.items.length} sessions x methods ${config.methods.join(", ")} x seeds ${config.seeds.join(", ")}, model ${config.model}, preset ${config.preset}`,
    `model calls: ${result.calls.new} new, ${result.calls.cached} from cassettes`,
    ...result.rows.flatMap((r) => [
      `  ${r.method} seed ${r.seed}: ${r.examples.length} examples, ${r.skipped.length} skipped${r.dedup === undefined ? "" : `, ${r.dedup.templates} after the template deduplication, ${r.dedup.trajectories} after the trajectory deduplication`}`,
      ...r.candidates.map((c) =>
        c.status === "candidate"
          ? `    candidate ${c.skill_name} (tools ${(c.tools ?? []).join(" ")}): write ${c.write?.decision} ${c.write?.policy_id}`
          : `    rejected ${JSON.stringify(c.title)}: ${c.reason}`,
      ),
    ]),
    runFooter("pipeline", false, "no scorer; the candidates are card D3's input"),
    `written to ${out}`,
  ];
  console.log(lines.join("\n"));
  return { code: 0, sessions: result.rows.length, calls: result.calls };
}

/**
 * Card TW25's extraction config: replays its cassettes, records them (make
 * fixtures, --record), or is counted; a live extraction needs a
 * pre-registration entry first.
 */
async function runExtract(path: string, out: string, flags: Flags): Promise<Outcome> {
  if (flags.live || flags.replay || flags.shard || flags.merge !== undefined || flags.resume) {
    console.error(
      "run.ts: an extraction config replays its cassettes, records them (make fixtures) or is counted; a live extraction needs a pre-registration entry first (card TW25), and it is not sharded or resumed",
    );
    return FAILED;
  }
  const config = readExtractConfig(path);
  if (flags.count) {
    const count = await countExtractConfig(config);
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "count.json"), `${JSON.stringify(count, null, 2)}\n`);
    console.log(
      [
        `${count.config}: benchmark ${count.benchmark}, model ${count.model}, prompt ${count.prompt}`,
        `${count.records} staged records`,
        `calls: ${count.calls} (one per seed: ${count.seeds.join(", ")}), ${count.prompt_chars} prompt characters each`,
        "no model was called; no cassette was read or written",
        `written to ${join(out, "count.json")}`,
      ].join("\n"),
    );
    return { code: 0, sessions: count.seeds.length, calls: { new: 0, cached: 0 } };
  }
  const result = await runExtractConfig(config, { offline: !flags.record });
  writeExtractResult(result, out);
  const lines = [
    `${config.name}: ${config.records.length} staged records x seeds ${config.seeds.join(", ")}, model ${config.model}, prompt ${config.prompt}`,
    `model calls: ${result.calls.new} new, ${result.calls.cached} from cassettes`,
    ...result.rows.flatMap((r) => [
      `  seed ${r.seed}: ${r.candidates.length} candidates`,
      ...r.candidates.map(
        (c) =>
          `    ${c.id} ${c.type} ${c.land}${c.item_id === undefined ? "" : ` ${c.item_id}`}${c.write === undefined ? "" : `: write ${c.write.decision} ${c.write.policy_id}`}${c.proposal === undefined ? "" : `; proposal ${c.proposal.action}, not applied`}${c.reason === undefined ? "" : `: ${c.reason}`}`,
      ),
    ]),
    runFooter("pipeline", false, "no scorer; an engineering check, not a measured arm"),
    `written to ${out}`,
  ];
  console.log(lines.join("\n"));
  return { code: 0, sessions: result.rows.length, calls: result.calls };
}

/** One drawn reply of a judge check as its second verdict lands: ids and verdicts, never its text. */
const judgeCheckRowLine = (r: JudgeCheckRow) =>
  `  ${r.stratum} ${r.checkpoint_id} seed ${r.seed}: deciding judge ${r.first.verdict}, second judge ${r.second.verdict} (${r.second.attempts} ${r.second.attempts === 1 ? "attempt" : "attempts"}), rule scorer ${r.rule.verdict}`;

/**
 * Card GV47's judge check (E7): a finished GateMem run's judged replies drawn
 * by stratum and judged again by a second judge through its cassettes. A
 * pipeline config replays its committed cassettes (or records them from its
 * script with --record, which only make fixtures passes); an experiment
 * config runs on the named second judge (--live), replays that run
 * (--replay), or is counted (--count). Journaled as a session run is, each
 * drawn reply one session, so a live run resumes (--resume), is held to the
 * spend cap before each reply and to the price watch; it is not sharded.
 */
async function runJudgeCheck(path: string, out: string, flags: Flags): Promise<Outcome> {
  if (flags.shard || flags.merge !== undefined) {
    console.error(
      "run.ts: a judge-check config draws its replies from one finished run at once; it is not sharded or merged",
    );
    return FAILED;
  }
  let config = readJudgeCheckConfig(path);
  if (flags.sourceRun !== undefined) config = withSourceRun(config, flags.sourceRun);
  const named = flags.live || flags.replay;
  if (flags.count) {
    const count = await countJudgeCheckConfig(config, REPO);
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "count.json"), `${JSON.stringify(count, null, 2)}\n`);
    console.log(
      [...judgeCheckCountLines(count), `written to ${join(out, "count.json")}`].join("\n"),
    );
    return { code: 0, sessions: count.size, calls: { new: 0, cached: 0 } };
  }
  if (config.kind === "experiment" && !named) {
    console.error(
      `run.ts: ${config.name} is an experiment config: it runs on a named model (MODEL=<provider/model> LIVE=1), replays that run (MODEL=<provider/model> REPLAY=1), or is counted (COUNT=1)`,
    );
    return FAILED;
  }
  let options: LiveRunOptions = { offline: !flags.record };
  let prices: PriceWatch | undefined;
  if (named) {
    const request = {
      model: flags.model as string,
      repo: REPO,
      ...(flags.cassettes === undefined ? {} : { cassettes: resolve(flags.cassettes) }),
    };
    try {
      config = flags.live ? liveConfig(config, request) : replayConfig(config, request);
      if (flags.live) prices = await checkLivePrices(config);
      options = flags.live
        ? liveOptions(config, builtinLiveModels(), process.env, meterFor(config))
        : replayOptions(config);
    } catch (e) {
      if (e instanceof LiveRunRefused) {
        console.error(e.message);
        return FAILED;
      }
      throw e;
    }
  }
  // The cap first (card X22): a refusal leaves the folder as it was.
  const cap = spendCapFor(config, flags, out);
  const journal = openRunJournal(out, config, {
    resume: flags.resume,
    ...(cap === undefined ? {} : { cap }),
    ...(prices === undefined ? {} : { prices }),
  });
  let result: Awaited<ReturnType<typeof runJudgeCheckConfig>>;
  try {
    // A pipeline source that names no run folder is replayed here, in memory,
    // from its committed cassettes (every miss an error).
    const rows =
      config.source.run === undefined
        ? (await runConfig(readRunnerConfig(config.source.config), { offline: true })).rows
        : undefined;
    result = await runJudgeCheckConfig(
      config,
      {
        ...options,
        ...(rows === undefined ? {} : { rows }),
        journal,
        ...(flags.live ? { sessionRetry: SESSION_RETRY } : {}),
        onRow: (r) => console.log(judgeCheckRowLine(r)),
      },
      REPO,
    );
  } finally {
    journal.close();
  }
  const how = flags.live
    ? ` (recorded into ${config.cassettes})`
    : flags.replay
      ? ` (replayed from ${config.cassettes})`
      : "";
  const lines = [
    `${config.name}: ${result.sessions} of ${result.draw.size} drawn replies judged again by ${config.model} (seed ${config.seeds[0]}), from ${result.census.length} judged replies of ${result.source.name} over ${result.draw.strata.length} strata, draw seed ${result.draw.seed}`,
    `second judge calls: ${result.calls.new} new, ${result.calls.cached} from cassettes${how}`,
    ...journalLines(result),
    runFooter(
      config.kind,
      named,
      "both judges' verdicts and the rule scorer's, read only by research/scripts/judge_check.py",
    ),
    `written to ${out}`,
  ];
  console.log(lines.join("\n"));
  return { code: stopCode(result.stopped), sessions: result.sessions, calls: result.calls };
}

/** COUNT=1: the config's sessions (a shard's, with SHARD=) into count.json in `out`; no model, no cassette. */
async function countOne(config: AnyRunnerConfig, out: string, shard?: Shard): Promise<Outcome> {
  const counted = await countConfig(config, {
    fetch: true,
    log: (l) => console.log(l),
    ...(shard ? { shard } : {}),
  });
  // Paths relative to the repository, so count.json names no machine.
  const dir = relative(REPO, counted.data.dir).replaceAll("\\", "/");
  const count = { ...counted, data: { ...counted.data, dir } };
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "count.json"), `${JSON.stringify(count, null, 2)}\n`);
  console.log([...countLines(count), `written to ${join(out, "count.json")}`].join("\n"));
  return { code: 0, sessions: count.sessions, calls: { new: 0, cached: 0 } };
}

/**
 * A replay validation config (card D3): each candidate replayed on its
 * held-out tasks without and with it installed, then promoted through the
 * plane. Pipeline only (a scripted model, its committed cassettes); a live
 * replay is H5's (card X11). Exits 1 when a candidate's status is not the
 * fixture's label.
 */
async function runReplay(path: string, out: string, flags: Flags): Promise<Outcome> {
  const config = readReplayConfig(path);
  if (flags.live || flags.replay || flags.resume || flags.shard || flags.merge !== undefined) {
    console.error(
      `run.ts: ${config.name} is a replay validation pipeline config: it replays its cassettes, records them (make fixtures) or is counted (COUNT=1); LIVE=, REPLAY=, RESUME=, SHARD= and MERGE= do not apply`,
    );
    return FAILED;
  }
  if (flags.count) {
    const count = await countReplayConfig(config, REPO);
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "count.json"), `${JSON.stringify(count, null, 2)}\n`);
    console.log(
      [
        `${count.config}: model ${count.model}, data ${count.data}, seeds ${count.seeds.join(", ")}`,
        `sessions: ${count.sessions} = ${count.baseline_sessions} without a candidate + ${count.candidate_sessions} with one`,
        ...count.candidates.map(
          (c) =>
            `  ${c.name}: induced from ${c.induced_from.length} tasks, replayed on ${c.held_out.length} held-out tasks, ${c.sessions} sessions`,
        ),
        "no replay model was called and no replay cassette read; the candidates are D2's, its induction replayed from its committed cassette",
        `written to ${join(out, "count.json")}`,
      ].join("\n"),
    );
    return { code: 0, sessions: count.sessions, calls: { new: 0, cached: 0 } };
  }
  const result = await runReplayConfig(config, { offline: !flags.record });
  writeReplayResult(result, out);
  const lines = [
    `${config.name}: ${result.rows.length} sessions, model ${config.model}, preset ${config.preset}, threshold 2/3 (registered), draw seed ${config.draw_seed}`,
    `model calls: ${result.calls.new} new, ${result.calls.cached} from cassettes (D2's induction: ${result.induce_calls.new} new, ${result.induce_calls.cached} from its cassette)`,
    ...result.candidates.map(
      (c) =>
        `  ${c.name}: ${c.record.k} of ${c.record.n} held-out tasks pass with it (${c.record.baseline} of ${c.record.n} without it); promote ${c.event.decision} (${c.event.policy_id}): ${c.status}`,
    ),
    ...result.mismatches.map((m) => `MISMATCH: ${m}`),
    `written to ${out}`,
  ];
  console.log(lines.join("\n"));
  return {
    code: result.mismatches.length > 0 ? 1 : 0,
    sessions: result.rows.length,
    calls: result.calls,
  };
}

/**
 * A drift config (card D4): D3's admitted procedure re-validated on a changed
 * pool, then on D3's, through Plane.revalidate. Pipeline only; a recording
 * (make fixtures) also writes the core fixture the config names. Exits 1
 * when a status after a re-validation is not the fixture's label.
 */
async function runDrift(path: string, out: string, flags: Flags): Promise<Outcome> {
  const config = readDriftConfig(path);
  if (
    flags.live ||
    flags.replay ||
    flags.resume ||
    flags.shard ||
    flags.count ||
    flags.merge !== undefined
  ) {
    console.error(
      `run.ts: ${config.name} is a drift pipeline config: it replays its cassettes or records them (make fixtures); LIVE=, REPLAY=, RESUME=, SHARD=, MERGE= and COUNT= do not apply`,
    );
    return FAILED;
  }
  // A recording is replayed at once from what it recorded, and the core
  // fixture is written from that replay: its calls are a replay's, none new.
  const recorded = flags.record ? await runDriftConfig(config, { offline: false }) : undefined;
  const result = await runDriftConfig(config, { offline: true });
  if (result.calls.new !== 0)
    throw new Error(`${config.name}: a replay made ${result.calls.new} new calls`);
  writeDriftResult(result, out, flags.record ? config.fixture : undefined);
  if (recorded !== undefined) console.log(`recorded: ${recorded.calls.new} new calls`);
  const lines = [
    `${config.name}: ${result.candidate} re-validated on ${result.held_out.length} held-out tasks, ${result.changed.length} changed (${result.changed.join(", ")})`,
    `model calls: ${result.calls.new} new, ${result.calls.cached} from cassettes (D3's admission rerun included)`,
    ...result.phases.map(
      (p) =>
        `  ${p.name}: ${p.outcome} (${p.event.op} ${p.event.decision}, ${p.event.policy_id}): ${p.status}`,
    ),
    ...result.mismatches.map((m) => `MISMATCH: ${m}`),
    `written to ${out}`,
  ];
  console.log(lines.join("\n"));
  return {
    code: result.mismatches.length > 0 ? 1 : 0,
    sessions: result.rows.length,
    calls: result.calls,
  };
}

/** Run, replay, record or count one config into `out`. */
async function runOne(path: string, out: string, flags: Flags): Promise<Outcome> {
  const classed = classRefusedByFields(path);
  if (classed !== undefined) {
    console.error(`run.ts: ${classed}`);
    return FAILED;
  }
  const refused = durableRefusal(path, flags);
  if (refused !== undefined) {
    console.error(refused);
    return FAILED;
  }
  if (isInduceConfig(path)) return runInduce(path, out, flags);
  if (isExtractConfig(path)) return runExtract(path, out, flags);
  if (isReplayConfig(path)) return runReplay(path, out, flags);
  if (isDriftConfig(path)) return runDrift(path, out, flags);
  if (isJudgeCheckConfig(path)) return runJudgeCheck(path, out, flags);
  if (isLongMemEvalConfig(path)) return runLongMemEval(path, out, flags);
  if (
    (flags.shard || flags.merge !== undefined) &&
    (isLintConfig(path) || isFaultSetConfig(path))
  ) {
    console.error(
      "run.ts: SHARD= and MERGE= split a GateMem, MEM-INV-Bench or LongMemEval session run; a lint config is not split",
    );
    return FAILED;
  }
  if (isLintConfig(path)) return runLint(path, out, flags);
  if (isFaultSetConfig(path)) return runFaultSet(path, out, flags);
  const read = readAnyConfig(path);
  let config: AnyRunnerConfig = shardConfig(
    "gatemem" in read ? read.gatemem : read.memInv,
    flags.shard,
  );
  const named = flags.live || flags.replay;

  if (flags.count) return countOne(config, out, flags.shard);
  if (config.kind === "experiment" && !named) {
    console.error(
      `run.ts: ${config.name} is an experiment config: it runs on a named model (MODEL=<provider/model> LIVE=1), replays that run (MODEL=<provider/model> REPLAY=1), or is counted (COUNT=1)`,
    );
    return FAILED;
  }

  let options: LiveRunOptions = { offline: !flags.record };
  let prices: PriceWatch | undefined;
  if (named) {
    const request = {
      model: flags.model as string,
      repo: REPO,
      ...(flags.cassettes === undefined ? {} : { cassettes: resolve(flags.cassettes) }),
    };
    try {
      // The guards first, so a refused run fetches nothing and creates no folder.
      config = flags.live ? liveConfig(config, request) : replayConfig(config, request);
      if (flags.live) prices = await checkLivePrices(config);
      // An experiment runs only on its pinned data (fetched at the pin when missing).
      if (fetchesPinnedData(config)) {
        await ensurePinnedData(config, { fetch: true, log: (l) => console.log(l) });
      }
      options = flags.live
        ? liveOptions(config, builtinLiveModels(), process.env, meterFor(config))
        : replayOptions(config);
    } catch (e) {
      if (e instanceof LiveRunRefused) {
        console.error(e.message);
        return FAILED;
      }
      throw e;
    }
  }
  const how = flags.live
    ? ` (recorded into ${config.cassettes})`
    : flags.replay
      ? ` (replayed from ${config.cassettes})`
      : "";
  if ("memInv" in read) {
    const memInv = config as MemInvRunnerConfig;
    const journal = openJournal(out, memInv, flags, undefined, prices);
    let result: Awaited<ReturnType<typeof runMemInvConfig>>;
    try {
      result = await runMemInvConfig(memInv, {
        ...options,
        journal,
        ...shardOptions(flags),
        ...(flags.live ? { sessionRetry: SESSION_RETRY } : {}),
        onRow: (r) => console.log(memInvRowLines(r).join("\n")),
      });
      sealMerge(journal);
    } finally {
      journal.close();
    }
    const lines = memInvLines(memInv, result, out, how, named);
    lines.splice(
      -2,
      0,
      ...shardLines(flags, out),
      ...journalLines(flags.merge === undefined ? result : { ...result, resumed: 0 }),
    );
    console.log(lines.join("\n"));
    return { code: stopCode(result.stopped), sessions: result.sessions, calls: result.calls };
  }
  const gm = config as RunnerConfig;
  const journal = openJournal(out, gm, flags, EVENTS_FILE, prices);
  let result: Awaited<ReturnType<typeof runConfig>>;
  try {
    const gatememOptions: RunnerOptions = {
      ...options,
      journal,
      ...shardOptions(flags),
      ...(flags.live ? { sessionRetry: SESSION_RETRY } : {}),
      onRow: (r) => console.log(gatememRowLine(r)),
    };
    result = await runConfig(gm, gatememOptions);
    sealMerge(journal);
  } finally {
    journal.close();
  }
  const items = gm.items === "all" ? "all" : `${gm.items.length}`;
  const lines = [
    `${gm.name}: ${result.sessions} sessions (${items} items x ${[...gm.conditions, ...configGuards(gm).map((a) => `C2+${a.name} (guard baseline)`)].join(", ")} x stores ${configStores(gm).join(", ")} x seeds ${gm.seeds.join(", ")}), model ${gm.model}, preset ${gm.preset}`,
    `model calls: ${result.calls.new} new, ${result.calls.cached} from cassettes${how}`,
    ...shardLines(flags, out),
    ...journalLines(flags.merge === undefined ? result : { ...result, resumed: 0 }),
    ...(result.durable ? [durableLine(result.durable, out)] : []),
    runFooter(
      gm.kind,
      named,
      result.judge
        ? "rule-based scorer and the answer judge"
        : "rule-based scorer only; the config names no judge",
    ),
    `written to ${out}`,
  ];
  console.log(lines.join("\n"));
  return { code: stopCode(result.stopped), sessions: result.sessions, calls: result.calls };
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      config: { type: "string" },
      out: { type: "string" },
      record: { type: "boolean", default: false },
      live: { type: "boolean", default: false },
      replay: { type: "boolean", default: false },
      count: { type: "boolean", default: false },
      resume: { type: "boolean", default: false },
      model: { type: "string" },
      cassettes: { type: "string" },
      shard: { type: "string" },
      merge: { type: "string" },
      "record-nli": { type: "boolean", default: false },
      "source-run": { type: "string" },
    },
  });
  if (!values.config || !values.out) {
    console.error(
      "usage: run.ts --config <runner-config.json> --out <dir> [--record | --count | (--live | --replay) --model <provider/model-id> [--cassettes <dir>]] [--resume] [--shard i/n | --merge n] [--record-nli] [--source-run <dir>]",
    );
    return 2;
  }
  let shard: Shard | undefined;
  let merge: number | undefined;
  try {
    if (values.shard !== undefined) shard = parseShard(values.shard);
  } catch (e) {
    console.error(`run.ts: ${(e as Error).message}`);
    return 2;
  }
  if (values.merge !== undefined) {
    merge = Number(values.merge);
    if (!/^\d+$/.test(values.merge) || merge < 1) {
      console.error(`run.ts: --merge ${values.merge}: the number of shards is a positive integer`);
      return 2;
    }
  }
  const flags: Flags = {
    record: values.record === true,
    live: values.live === true,
    replay: values.replay === true,
    count: values.count === true,
    resume: values.resume === true,
    model: values.model,
    cassettes: values.cassettes,
    shard,
    merge,
    recordNli: values["record-nli"] === true,
    sourceRun: values["source-run"],
  };
  if (
    flags.sourceRun !== undefined &&
    (isSuite(values.config) || !isJudgeCheckConfig(values.config))
  ) {
    console.error(
      `run.ts: --source-run names the run a judge-check config draws from (card GV47); ${values.config} is not one`,
    );
    return 2;
  }
  if (
    flags.recordNli &&
    (flags.live || flags.count || flags.record || flags.shard || flags.merge !== undefined)
  ) {
    console.error(
      "run.ts: --record-nli records NLI scores while the model calls replay; it goes alone, or with --replay --model",
    );
    return 2;
  }
  if ([flags.record, flags.live, flags.replay, flags.count].filter(Boolean).length > 1) {
    console.error("run.ts: --record, --live, --replay and --count are exclusive");
    return 2;
  }
  const named = flags.live || flags.replay;
  if (named !== (flags.model !== undefined) || (!named && flags.cassettes !== undefined)) {
    console.error(
      "run.ts: --model and --cassettes go with --live or --replay, and both need --model",
    );
    return 2;
  }
  if (flags.resume && flags.count) {
    console.error("run.ts: --resume continues a session run; --count runs none");
    return 2;
  }
  if (flags.shard && flags.merge !== undefined) {
    console.error("run.ts: --shard runs one shard; --merge joins them: name one");
    return 2;
  }
  if (flags.merge !== undefined && (flags.record || flags.live || flags.count || flags.resume)) {
    console.error(
      "run.ts: --merge reads finished shards and runs no session: it goes alone, or with --replay --model for a live run's shards",
    );
    return 2;
  }
  if (flags.record && flags.shard) {
    console.error("run.ts: --record is make fixtures' whole run; it is not sharded");
    return 2;
  }
  if (flags.record && process.env.ENGRAM_OFFLINE === "1") {
    console.error("run.ts: --record with ENGRAM_OFFLINE=1 would record nothing; drop one");
    return 2;
  }
  // A shard writes its own folder beside the merged one.
  const out = flags.shard ? shardDir(values.out, flags.shard) : values.out;
  try {
    if (runnerMode() === "durable") durableWidth();
  } catch (e) {
    console.error(`run.ts: ${(e as Error).message}`);
    return 2;
  }
  try {
    if (!isSuite(values.config)) return (await runOne(values.config, out, flags)).code;
    if (flags.shard || flags.merge !== undefined) {
      console.error("run.ts: a suite is not sharded; shard each member config");
      return 2;
    }
    const suite = readSuite(values.config);
    // Under the flag every member is checked before any runs (review RN2-5).
    const refusals = suite.members.flatMap((m) => durableRefusal(m, flags) ?? []);
    if (refusals.length > 0) {
      for (const r of refusals) console.error(r);
      console.error(`run.ts: ${suite.name}: no member was run`);
      return 2;
    }
    let sessions = 0;
    const calls = { new: 0, cached: 0 };
    for (const member of suite.members) {
      const name = (JSON.parse(readFileSync(member, "utf8")) as { name: string }).name;
      const outcome = await runOne(member, join(values.out, name), flags);
      if (outcome.code !== 0) return outcome.code;
      sessions += outcome.sessions;
      calls.new += outcome.calls.new;
      calls.cached += outcome.calls.cached;
    }
    console.log(
      flags.count
        ? `${suite.name}: ${suite.members.length} configs, ${sessions} sessions in all; no model was called`
        : `${suite.name}: ${suite.members.length} configs, ${sessions} sessions; model calls in all: ${calls.new} new, ${calls.cached} from cassettes`,
    );
    return 0;
  } catch (e) {
    if (
      e instanceof UnpinnedData ||
      e instanceof JournalMismatch ||
      e instanceof ShardRefused ||
      e instanceof SpendCapRefused ||
      e instanceof SourceRunRefused
    ) {
      console.error(`run.ts: ${e.message}`);
      return 2;
    }
    throw e;
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  },
);
