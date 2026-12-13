// The programme-wide spend cap in billed dollars (card X22; lead-decisions
// item 59; ADR 0054 decision 6, the proof-of-concept programme's 250
// dollars, judges included). Before each session of a live run the runner
// sums the real spend of every live run, converted to billed dollars, and
// pauses the run when the next session could cross the cap.
//
// - One shared spend root (ENGRAM_SPEND_ROOT, an absolute path to an existing
//   folder outside any one checkout) holds a spend ledger per live run
//   folder: each paid call, already converted to billed dollars by the run
//   that made it, appended the moment it returns. The cap is the sum over
//   every ledger under that root, so live runs in other git worktrees, other
//   checkouts and (copied in) other machines count, and a replay or a fresh
//   rerun that replaces a run folder's own usage.jsonl takes nothing away.
//   Under a cap the root is required; without one a live run still records
//   into it when it is set.
// - The run's ledger (usage.jsonl, UsageRecord in @engram/model) is in
//   pi-ai's catalogue dollars; OpenRouter bills the price of the endpoint a
//   call was routed to. Each call is converted by its model's ratios at the
//   run's endpoint, input, output and cache reads apart
//   (research/configs/spend-ratios.json; the format is in RatiosFile below
//   and in the file's own `format`). The ledger holds a call's input and
//   output tokens and its total cost: input and output are the tokens at the
//   recorded catalogue price, each times its ratio, and the rest of the cost
//   is cache reads (pi-ai takes them out of `input` and prices them at
//   cacheRead), billed at the cache-read ratio. A hit spent nothing.
// - The endpoint is the run's routing (openrouter_provider): the one tag an
//   OpenRouter model is pinned to with no fallback; `*` (an upper bound over
//   every endpoint the model may be routed to) when it is routed freely or
//   may fall back; `list` for a model of another provider. A model with no
//   usable entry for its endpoint refuses to start under a cap; without a
//   cap its calls are recorded unconverted, and a capped run reading them
//   refuses until the entry exists.
// - The next session's high estimate: the largest billed cost of one session
//   this invocation has seen, or for the first session of a resumed run the
//   mean of the sessions it resumed, times 1.1 (the operator's fallback rule,
//   pre-tag condition 7); none before any session is seen. A run pauses when
//   the billed total has reached the cap or would cross it with that
//   estimate. A session started under it finishes, so each running process
//   (a shard) can pass the cap by at most one session's cost.
// - The converted total is an estimate of billed spend from listed prices,
//   not the bill: OpenRouter's credit balance stays the check of record.
import { createHash } from "node:crypto";
import {
  accessSync,
  closeSync,
  constants,
  type Dirent,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  type Stats,
  statSync,
  writeSync,
} from "node:fs";
import { homedir, hostname } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import type { UsageRecord } from "@engram/model";
import { z } from "zod";
import { OPENROUTER, type OpenRouterRouting } from "./model/upstream.ts";

/** The ratio data, relative to the repository root. */
export const RATIOS_FILE = "research/configs/spend-ratios.json";
/** The environment variable that sets the cap, in billed US dollars. */
export const CAP_ENV = "ENGRAM_SPEND_CAP_USD";
/** The config field that sets the cap (never set in a registered config, and not fingerprinted). */
export const CAP_FIELD = "spend_cap_usd";
/** The shared folder every live run records its billed spend into, and a capped run sums. */
export const ROOT_ENV = "ENGRAM_SPEND_ROOT";
/** The next session's estimate is the largest session seen times this (pre-tag condition 7's 10 percent). */
export const ESTIMATE_MARGIN = 1.1;
/** The endpoint key of a model not on OpenRouter: its provider's own list price. */
export const LIST = "list";
/** The endpoint key of an OpenRouter model not pinned to one endpoint: a bound over every endpoint it may reach. */
export const ANY = "*";

export class SpendCapRefused extends Error {
  constructor(message: string) {
    super(`spend cap: ${message}`);
    this.name = "SpendCapRefused";
  }
}

/** US dollars per million tokens, or a ratio: input, output and cache reads apart. */
export const Rate = z.strictObject({
  input: z.number().min(0),
  output: z.number().min(0),
  cache_read: z.number().min(0),
});
export type Rate = z.infer<typeof Rate>;

/**
 * The shape of research/configs/spend-ratios.json. Per model
 * (`provider/model-id`, as the ledger names it): its catalogue price (pi-ai's
 * `cost.input`, `cost.output`, `cost.cacheRead`; null when the catalogue does
 * not price it) and per endpoint key (an OpenRouter endpoint tag such as
 * `wafer/us`, or `list`, or `*`) the price billed there, where that price was
 * read, and the ratio price over catalogue (null when there is none, so the
 * model does not run under a cap at that endpoint).
 */
export const RatiosFile = z.object({
  models: z.record(
    z.string().regex(/^[^/\s]+\/\S+$/),
    z.strictObject({
      catalogue: Rate.nullable(),
      endpoints: z.record(
        z.string().min(1),
        z.strictObject({
          price: Rate,
          source: z.string().min(1),
          ratio: Rate.nullable(),
          note: z.string().optional(),
          /**
           * Every key of the endpoint's served `pricing` other than prompt,
           * completion and input_cache_read, values exactly as served, each
           * zero-valued key left out (card PC10, price-check.ts's
           * `otherPricing`); absent means none.
           */
          pricing_other: z.record(z.string(), z.unknown()).optional(),
          /**
           * Card PC11: the price the cap meters where it is set above `price` so the ledger
           * cannot fall below the bill (an endpoint that lists no cache-read price metered at
           * its input price; one whose cache-write price is above its input price metered at
           * that), with `metering` saying why; `ratio` is this over the catalogue.
           */
          metered: Rate.optional(),
          metering: z.string().min(1).optional(),
        }),
      ),
      /** Where the catalogue price was read when pi-ai's catalogue does not list the model (custom-models.json, card PC2). */
      catalogue_source: z.string().min(1).optional(),
      note: z.string().optional(),
    }),
  ),
});

export interface ModelRatio {
  /** pi-ai's catalogue price, which the ledger meters. */
  catalogue: Rate;
  /** Billed price over catalogue price. */
  ratio: Rate;
}

/** The usable ratios: by model, then by endpoint key. */
export type Ratios = ReadonlyMap<string, ReadonlyMap<string, ModelRatio>>;

/** The recorded ratios: every (model, endpoint) of the file with a catalogue price and a ratio. */
export function readRatios(path: string): Ratios {
  const file = RatiosFile.parse(JSON.parse(readFileSync(path, "utf8")));
  const ratios = new Map<string, Map<string, ModelRatio>>();
  for (const [model, { catalogue, endpoints }] of Object.entries(file.models)) {
    if (catalogue === null) continue;
    const usable = new Map<string, ModelRatio>();
    for (const [endpoint, { ratio }] of Object.entries(endpoints)) {
      if (ratio !== null) usable.set(endpoint, { catalogue, ratio });
    }
    if (usable.size > 0) ratios.set(model, usable);
  }
  return ratios;
}

/**
 * The endpoint key a model is billed at, from its routing: the one tag an
 * OpenRouter model is pinned to with no fallback (`only` of one, or `order`
 * of one with `allow_fallbacks: false`), `*` for any other OpenRouter
 * routing, `list` for a model of another provider.
 */
export function endpointFor(model: string, routing: OpenRouterRouting | undefined): string {
  if (model.split("/")[0] !== OPENROUTER) return LIST;
  if (routing?.only?.length === 1) return routing.only[0] as string;
  if (routing?.order?.length === 1 && routing.allow_fallbacks === false) {
    return routing.order[0] as string;
  }
  return ANY;
}

/**
 * A scripted model is answered from its script, and a local model (card
 * TW48) runs on this machine: neither spends, so each is metered at zero and
 * runs under a cap with no ratio.
 */
const scripted = (model: string) => ["scripted", "local"].includes(model.split("/")[0] as string);

/**
 * One call's cost in billed dollars at one endpoint's ratios: its input and
 * output tokens at the recorded catalogue price, each times its ratio, and
 * the rest of its ledger cost (cache reads) times the cache-read ratio; when
 * the catalogue prices cache reads at 0, any rest (a cache write) at the
 * highest of the three ratios. A hit bills 0.
 */
export function billedUsd(u: UsageRecord, r: ModelRatio): number {
  if (u.hit) return 0;
  const input = (u.input_tokens * r.catalogue.input) / 1e6;
  const output = (u.output_tokens * r.catalogue.output) / 1e6;
  const rest = Math.max(0, u.cost_usd - input - output);
  const restRatio =
    r.catalogue.cache_read > 0
      ? r.ratio.cache_read
      : Math.max(r.ratio.input, r.ratio.output, r.ratio.cache_read);
  return input * r.ratio.input + output * r.ratio.output + rest * restRatio;
}

/** Where the cap comes from and how much it is. */
export interface CapSetting {
  usd: number;
  source: typeof CAP_ENV | typeof CAP_FIELD;
}

/**
 * The cap of a run: ENGRAM_SPEND_CAP_USD or the config's spend_cap_usd, the
 * lower when both are set (a cap is only ever tightened by a second source);
 * undefined when neither is. An environment value that is not a positive
 * finite number is refused.
 */
export function capSetting(
  config: { spend_cap_usd?: number | undefined },
  env: NodeJS.ProcessEnv = process.env,
): CapSetting | undefined {
  const raw = env[CAP_ENV]?.trim();
  let fromEnv: number | undefined;
  if (raw !== undefined && raw !== "") {
    fromEnv = Number(raw);
    if (!Number.isFinite(fromEnv) || fromEnv <= 0) {
      throw new SpendCapRefused(`${CAP_ENV}=${raw} is not a positive number of billed US dollars`);
    }
  }
  const fromConfig = config.spend_cap_usd;
  if (fromEnv === undefined && fromConfig === undefined) return undefined;
  if (fromConfig === undefined || (fromEnv !== undefined && fromEnv < fromConfig)) {
    return { usd: fromEnv as number, source: CAP_ENV };
  }
  return { usd: fromConfig, source: CAP_FIELD };
}

/** The spend root when ENGRAM_SPEND_ROOT is unset: in the user's home, outside every checkout, so all worktrees share it. */
export const defaultSpendRoot = (home: string = homedir()): string =>
  join(home, ".engram", "spend");

/**
 * The shared spend root: ENGRAM_SPEND_ROOT when set, else
 * `<home>/.engram/spend`, created on first use (`create`), so no operator
 * step is needed and every checkout of this machine records into one place.
 * A set root must be an absolute path to an existing folder (a mistyped root
 * would hold no spend and pass every check); either root must be writable
 * when `create` is asked. Refused otherwise.
 */
export function spendRoot(
  env: NodeJS.ProcessEnv = process.env,
  options: { home?: string; create?: boolean } = {},
): string {
  const raw = env[ROOT_ENV]?.trim();
  const named = raw !== undefined && raw !== "";
  if (named && !isAbsolute(raw)) {
    throw new SpendCapRefused(
      `${ROOT_ENV}=${raw} is not an absolute path; every checkout must name the same folder`,
    );
  }
  const root = resolve(named ? raw : defaultSpendRoot(options.home));
  const label = named ? `${ROOT_ENV}=${raw}` : `the default spend root ${root}`;
  if (!named && options.create) {
    try {
      mkdirSync(root, { recursive: true });
    } catch (e) {
      throw new SpendCapRefused(`${label} cannot be created: ${(e as Error).message}`);
    }
  }
  let stat: Stats;
  try {
    stat = statSync(root);
  } catch {
    if (!named) return root;
    throw new SpendCapRefused(
      `${label} does not exist; create it once, outside any checkout, or unset it to use ${defaultSpendRoot(options.home)}`,
    );
  }
  if (!stat.isDirectory()) throw new SpendCapRefused(`${label} is not a folder`);
  if (options.create) {
    try {
      accessSync(root, constants.W_OK);
    } catch {
      throw new SpendCapRefused(
        `${label} is not writable, so a live run could not record its spend`,
      );
    }
  }
  return root;
}

/**
 * A spend line's billed dollars: as recorded, or for a line recorded with no
 * ratio (`billed_usd` null) converted now from its tokens and cost at the
 * current ratios of its model and endpoint, so recording the ratio later
 * clears it; undefined while the ratio is still missing. Throws on a line
 * that is not a spend line.
 */
export function lineBilled(line: Partial<SpendLine>, ratios: Ratios): number | undefined {
  const billed = line.billed_usd;
  if (billed === null) {
    const { model, endpoint, input_tokens, output_tokens, cost_usd } = line;
    if (
      typeof model !== "string" ||
      typeof endpoint !== "string" ||
      ![input_tokens, output_tokens, cost_usd].every((n) => typeof n === "number" && n >= 0)
    ) {
      throw new Error("an unconverted line without its model, endpoint, tokens and cost");
    }
    const ratio = ratios.get(model)?.get(endpoint);
    return ratio === undefined
      ? undefined
      : billedUsd(
          {
            key: String(line.key ?? ""),
            model,
            hit: false,
            input_tokens: input_tokens as number,
            output_tokens: output_tokens as number,
            cost_usd: cost_usd as number,
          },
          ratio,
        );
  }
  if (typeof billed !== "number" || !Number.isFinite(billed) || billed < 0) {
    throw new Error("a line with no billed_usd");
  }
  return billed;
}

/** What the spend root holds: the billed total, by config, and the calls recorded with no ratio. */
export interface SpendSummary {
  root: string;
  files: number;
  calls: number;
  billed_usd: number;
  /** Calls of a model still with no ratio at its endpoint: a capped run refuses until the ratio is recorded. */
  unconverted: number;
  by_config: Record<string, { calls: number; billed_usd: number }>;
}

/**
 * Every spend ledger under `root` summed (complete lines only), offline, an
 * unconverted line at the current `ratios`; an empty summary for a root not
 * yet made.
 */
export function readSpend(root: string, ratios: Ratios = new Map()): SpendSummary {
  const summary: SpendSummary = {
    root,
    files: 0,
    calls: 0,
    billed_usd: 0,
    unconverted: 0,
    by_config: {},
  };
  if (!existsSync(root)) return summary;
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, e.name);
      if (e.isDirectory()) walk(path);
      else if (e.isFile() && e.name.endsWith(".jsonl")) {
        summary.files++;
        const text = readFileSync(path, "utf8");
        for (const line of text.slice(0, text.lastIndexOf("\n") + 1).split("\n")) {
          if (line.trim() === "") continue;
          let parsed: Partial<SpendLine>;
          let billed: number | undefined;
          try {
            parsed = JSON.parse(line) as Partial<SpendLine>;
            billed = lineBilled(parsed, ratios);
          } catch (e) {
            throw new SpendCapRefused(`cannot read ${path}: ${(e as Error).message}`);
          }
          summary.calls++;
          const config = String(parsed.config ?? "unknown");
          summary.by_config[config] ??= { calls: 0, billed_usd: 0 };
          const entry = summary.by_config[config];
          entry.calls++;
          if (billed === undefined) {
            summary.unconverted++;
          } else {
            summary.billed_usd += billed;
            entry.billed_usd += billed;
          }
        }
      }
    }
  };
  walk(root);
  return summary;
}

/**
 * A live run's spend ledger and cap, from its options and the environment's
 * spend root (spendRoot, made on first use). Under a cap any problem with
 * the root (relative, missing, unwritable, a ledger that cannot be read)
 * refuses the run. With no cap the record is best effort: such a problem is
 * returned as a warning with no ledger, and the run goes on as it did on
 * main.
 */
export function openLiveSpend(
  options: Omit<SpendCapOptions, "root">,
  env: NodeJS.ProcessEnv = process.env,
  home?: string,
): { spend?: SpendCap; warning?: string } {
  try {
    const root = spendRoot(env, { create: true, ...(home === undefined ? {} : { home }) });
    return { spend: SpendCap.open({ ...options, root }) };
  } catch (e) {
    if (options.cap !== undefined || !(e instanceof SpendCapRefused)) throw e;
    return {
      warning: `${e.message}; with no cap the spend record is best effort, so this live run goes on unrecorded, and a capped run will not count it`,
    };
  }
}

/** Why a run paused before a session: the programme's billed spend and the next session's estimate against the cap. */
export interface CapStop {
  reason: "spend cap";
  /** Every live run's calls recorded under the spend root, this run's included, in billed dollars. */
  billed_usd: number;
  /** The next session's high estimate (0 before any session is seen). */
  next_session_usd: number;
  cap_usd: number;
  source: CapSetting["source"];
  /** A durable run's rows written from finished checkpoints without a check (card RN2; journal.ts's CeilingStop). */
  checkpointed_rows?: number;
}

/** One line of a spend ledger under the spend root. */
export interface SpendLine {
  config: string;
  host: string;
  /** The run folder, absolute. */
  dir: string;
  model: string;
  endpoint: string;
  key: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  /**
   * The call in billed dollars; null for a model with no ratio at its
   * endpoint when it was made, converted when read once the ratio exists (a
   * capped run refuses while it does not).
   */
  billed_usd: number | null;
  /**
   * When the call was recorded (ISO 8601, UTC; card PC12): the day's request budget of the
   * interim runs counts the free calls of each UTC day by it. Absent on a line written before.
   */
  at?: string;
}

const usd = (x: number) => Math.round(x * 1e6) / 1e6;

/** The spend ledger of a run folder: one file per host and folder, so a resume and a rerun append to it. */
export function spendFile(root: string, config: string, dir: string): string {
  const id = createHash("sha256")
    .update(`${hostname()}\n${resolve(dir)}`)
    .digest("hex")
    .slice(0, 16);
  return join(root, `${config.replace(/[^A-Za-z0-9._-]/g, "_")}-${id}.jsonl`);
}

interface FileState {
  /** Bytes of complete lines read. */
  offset: number;
  billed: number;
}

const CHUNK = 1 << 20;

/** A model a run calls, and the routing it is called with. */
export interface RunModel {
  model: string | undefined;
  routing?: OpenRouterRouting | undefined;
}

export interface SpendCapOptions {
  /** The cap; without one the run only records its spend. */
  cap?: CapSetting | undefined;
  /** The shared spend root (spendRoot). */
  root: string;
  /** The run's config name, for the ledger's file name. */
  config: string;
  /** This run's folder. */
  dir: string;
  /** Every model the run calls (its answer model and judge) with its routing. */
  models: readonly RunModel[];
  ratios: Ratios;
  /** Where a run with no cap reports a spend record it could not write; console.warn when unset. */
  warn?: (message: string) => void;
  /** The clock each spend line's time is read from (card PC12); the real one when unset. */
  now?: () => Date;
}

/**
 * Card PC12: a cap of 0 is the interim class's free-only cap. Under it every
 * model must be a free id (`:free`); OpenRouter serves such an id from free
 * endpoints only, so its bound over every endpoint it may reach is zero
 * (FREE_BOUND; research/configs/interim/free-endpoints.json records each free
 * model at price 0 from the model list, and custom-models.json prices it at
 * 0). A ratio recorded for it here must be zero too. The run's own billed
 * total must stay 0, and other runs' paid spend under the root is not summed,
 * since a run that can bill nothing cannot cross a cap.
 */
const freeOnlyCap = (cap: CapSetting | undefined) => cap !== undefined && cap.usd === 0;
const freeId = (model: string) => model.startsWith(`${OPENROUTER}/`) && model.endsWith(":free");
const zeroRatio = (r: ModelRatio) =>
  [r.ratio.input, r.ratio.output, r.ratio.cache_read].every((x) => x === 0);
/** A free id's ratio when none is recorded (card PC12): zero at a zero catalogue price. */
export const FREE_BOUND: ModelRatio = {
  catalogue: { input: 0, output: 0, cache_read: 0 },
  ratio: { input: 0, output: 0, cache_read: 0 },
};

/** The cap of one live run, and its spend ledger under the spend root (see the module comment). */
export class SpendCap {
  readonly cap: CapSetting | undefined;
  readonly root: string;
  readonly file: string;
  private readonly config: string;
  private readonly dir: string;
  private readonly ratios: Ratios;
  private readonly warn: (message: string) => void;
  private readonly now: () => Date;
  private warned = false;
  /** Each model's endpoint key, and its ratio there when it has one. */
  private readonly endpoints = new Map<string, string>();
  private readonly rates = new Map<string, ModelRatio>();
  private readonly files = new Map<string, FileState>();
  /** Whether the run folder's spend ledger was there before this invocation. */
  private readonly existed: boolean;
  private fd: number | undefined;
  private imported = false;
  /** This run's ledger: how many records are summed, and their billed total. */
  private ownCount = 0;
  private ownBilled = 0;
  /** The run's billed total at the last check, and the largest session seen between two checks. */
  private last: number | undefined;
  private largest = 0;

  private constructor(options: SpendCapOptions) {
    this.cap = options.cap;
    this.root = resolve(options.root);
    this.config = options.config;
    this.dir = resolve(options.dir);
    this.ratios = options.ratios;
    this.warn = options.warn ?? ((m) => console.warn(m));
    this.now = options.now ?? (() => new Date());
    this.file = spendFile(this.root, options.config, options.dir);
    this.existed = existsSync(this.file);
  }

  /**
   * The cap of a run, refused before anything is written when a model it
   * calls has no ratio at its endpoint (under a cap) or a spend ledger under
   * the root cannot be read.
   */
  static open(options: SpendCapOptions): SpendCap {
    const cap = new SpendCap(options);
    const free = freeOnlyCap(cap.cap);
    for (const { model, routing } of options.models) {
      if (model === undefined || scripted(model)) continue;
      const endpoint = endpointFor(model, routing);
      cap.endpoints.set(model, endpoint);
      if (free) {
        // Card PC12: the free-only cap (see freeOnlyCap).
        const recorded =
          options.ratios.get(model)?.get(endpoint) ?? options.ratios.get(model)?.get(ANY);
        const ratio = recorded ?? (freeId(model) ? FREE_BOUND : undefined);
        if (!freeId(model) || ratio === undefined || !zeroRatio(ratio)) {
          throw new SpendCapRefused(
            `${model} at endpoint ${endpoint} is not a free model at a zero ratio (${RATIOS_FILE}), and this run carries the free-only cap (${cap.cap?.source} 0), under which no call may be billed`,
          );
        }
        cap.rates.set(model, ratio);
        continue;
      }
      const ratio = options.ratios.get(model)?.get(endpoint);
      if (ratio !== undefined) {
        cap.rates.set(model, ratio);
      } else if (cap.cap !== undefined) {
        throw new SpendCapRefused(
          `${model} at endpoint ${endpoint} has no recorded ratio (${RATIOS_FILE}), so its calls cannot be counted in billed dollars; a model with no ratio at its endpoint does not run under the cap (${cap.cap.source} ${cap.cap.usd})${endpoint === ANY ? "; pin it to one endpoint with allow_fallbacks false, or record a bound for every endpoint as `*`" : ""}`,
        );
      }
    }
    // Under the free-only cap the root is not summed: a run that can bill nothing cannot cross it.
    if (!free) cap.others();
    return cap;
  }

  /** The billed total of every ledger under the spend root, this run's included. */
  billed(): number {
    return this.others();
  }

  /** One call of this run, appended to its spend ledger the moment it is known (a hit spent nothing). */
  record(u: UsageRecord): void {
    if (u.hit) return;
    const ratio = this.rates.get(u.model);
    // A model with no ratio at its endpoint is recorded unconverted, its
    // tokens and cost kept: read back, it is converted once its ratio exists,
    // and a capped run refuses it until then, rather than losing the call.
    const billed = ratio !== undefined ? billedUsd(u, ratio) : scripted(u.model) ? 0 : null;
    const line: SpendLine = {
      config: this.config,
      host: hostname(),
      dir: this.dir,
      model: u.model,
      endpoint: this.endpoints.get(u.model) ?? endpointFor(u.model, undefined),
      key: u.key,
      input_tokens: u.input_tokens,
      output_tokens: u.output_tokens,
      cost_usd: u.cost_usd,
      billed_usd: billed,
      at: this.now().toISOString(),
    };
    try {
      this.fd ??= openSync(this.file, "a");
      writeSync(this.fd, `${JSON.stringify(line)}\n`);
    } catch (e) {
      // Under a cap a call the cap cannot count stops the run; without one
      // the record is best effort, and the run goes on as on main.
      if (this.cap !== undefined) throw e;
      if (!this.warned) {
        this.warned = true;
        this.warn(
          `spend root: cannot record this run's calls in ${this.file} (${(e as Error).message}); with no cap the record is best effort, so the run goes on, and a capped run will not count these calls`,
        );
      }
    }
  }

  /**
   * Before a session: the programme's billed spend and the next session's
   * estimate against the cap; a stop when the spend has reached the cap or
   * the session could cross it. `own` is the run's ledger, `resumed` how
   * many sessions its folder held when opened. A resumed run whose folder
   * has no spend ledger yet (it was started before the spend root was set)
   * records its earlier calls first.
   */
  check(own: readonly UsageRecord[], resumed = 0): CapStop | undefined {
    if (!this.imported) {
      this.imported = true;
      if (!this.existed) for (const u of own) this.record(u);
    }
    if (this.cap === undefined) return undefined;
    if (freeOnlyCap(this.cap)) {
      // Card PC12: only the run's own billed total is read, and it must stay 0.
      const billed = this.own(own);
      if (billed === 0) return undefined;
      return {
        reason: "spend cap",
        billed_usd: usd(billed),
        next_session_usd: 0,
        cap_usd: 0,
        source: this.cap.source,
      };
    }
    const mine = this.own(own);
    if (this.last !== undefined) this.largest = Math.max(this.largest, mine - this.last);
    else if (resumed > 0) this.largest = mine / resumed;
    this.last = mine;
    const billed = this.others();
    const next = this.largest * ESTIMATE_MARGIN;
    if (billed < this.cap.usd && billed + next <= this.cap.usd) return undefined;
    return {
      reason: "spend cap",
      billed_usd: usd(billed),
      next_session_usd: usd(next),
      cap_usd: this.cap.usd,
      source: this.cap.source,
    };
  }

  close(): void {
    if (this.fd !== undefined) closeSync(this.fd);
    this.fd = undefined;
  }

  /** This run's ledger in billed dollars, summed from where the last call left off (it only grows). */
  private own(own: readonly UsageRecord[]): number {
    if (own.length < this.ownCount) {
      this.ownCount = 0;
      this.ownBilled = 0;
    }
    for (; this.ownCount < own.length; this.ownCount++) {
      const u = own[this.ownCount] as UsageRecord;
      const ratio = this.rates.get(u.model);
      this.ownBilled += ratio === undefined ? 0 : billedUsd(u, ratio);
    }
    return this.ownBilled;
  }

  /** Every spend ledger under the root, read again only where it grew. */
  private others(): number {
    const ledgers = this.ledgers();
    let total = 0;
    for (const path of ledgers) total += this.read(path);
    for (const path of [...this.files.keys()]) if (!ledgers.includes(path)) this.files.delete(path);
    return total;
  }

  /** Every `.jsonl` file under the root, copies from other machines in subfolders included. */
  private ledgers(): string[] {
    const out: string[] = [];
    const walk = (dir: string) => {
      let entries: Dirent[];
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch (e) {
        throw new SpendCapRefused(`cannot read ${dir}: ${(e as Error).message}`);
      }
      for (const e of entries) {
        if (e.isDirectory()) walk(join(dir, e.name));
        else if (e.isFile() && e.name.endsWith(".jsonl")) out.push(join(dir, e.name));
      }
    };
    walk(this.root);
    return out.sort();
  }

  /** One spend ledger's billed total, reading only the complete lines appended since the last check. */
  private read(path: string): number {
    let size: number;
    try {
      size = statSync(path).size;
    } catch (e) {
      throw new SpendCapRefused(`cannot read ${path}: ${(e as Error).message}`);
    }
    let state = this.files.get(path);
    if (state !== undefined && size === state.offset) return state.billed;
    if (state === undefined || size < state.offset) state = { offset: 0, billed: 0 };
    try {
      this.readLines(path, state, size);
    } catch (e) {
      if (e instanceof SpendCapRefused) throw e;
      throw new SpendCapRefused(`cannot read ${path}: ${(e as Error).message}`);
    }
    this.files.set(path, state);
    return state.billed;
  }

  /**
   * One line's billed dollars (lineBilled). A line still with no ratio
   * refuses a capped run, and counts 0 for a run with no cap, which never
   * refuses for it.
   */
  private bill(text: string, path: string): number {
    let line: Partial<SpendLine>;
    let billed: number | undefined;
    try {
      line = JSON.parse(text) as Partial<SpendLine>;
      billed = lineBilled(line, this.ratios);
    } catch (e) {
      throw new SpendCapRefused(`cannot read ${path}: ${(e as Error).message}`);
    }
    if (billed !== undefined) return billed;
    if (this.cap !== undefined && !freeOnlyCap(this.cap)) {
      throw new SpendCapRefused(
        `${path} records a call of ${line.model} at endpoint ${line.endpoint}, which has no recorded ratio (${RATIOS_FILE}), so the cap cannot count it; adding that model and endpoint's ratio there clears it, and the call is then counted at that ratio`,
      );
    }
    return 0;
  }

  /** The complete lines of a ledger from `state.offset` to `size`, added to its total. */
  private readLines(path: string, state: FileState, size: number): void {
    const fd = openSync(path, "r");
    try {
      const buffer = Buffer.allocUnsafe(CHUNK);
      let pending: Buffer[] = [];
      let position = state.offset;
      while (position < size) {
        const n = readSync(fd, buffer, 0, Math.min(CHUNK, size - position), position);
        if (n === 0) break;
        let start = 0;
        for (let i = buffer.indexOf(0x0a, 0); i !== -1 && i < n; i = buffer.indexOf(0x0a, i + 1)) {
          const piece = buffer.subarray(start, i);
          const line = pending.length === 0 ? piece : Buffer.concat([...pending, piece]);
          pending = [];
          const text = line.toString("utf8");
          if (text.trim() !== "") state.billed += this.bill(text, path);
          state.offset += line.length + 1;
          start = i + 1;
        }
        if (start < n) pending.push(Buffer.from(buffer.subarray(start, n)));
        position += n;
      }
    } finally {
      closeSync(fd);
    }
  }
}
