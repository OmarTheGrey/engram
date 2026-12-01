// The programme-wide spend cap in billed dollars (card X22; lead-decisions
// item 59; ADR 0054 decision 6, the proof-of-concept programme's 250
// dollars, judges included). Before each session of a live run the runner
// sums the real spend of every run under the runs root (`.engram/runs`),
// converts it to billed dollars, and pauses the run when the next session
// could cross the cap.
//
// - The ledger (usage.jsonl, UsageRecord in @engram/model) is in pi-ai's
//   catalogue dollars; OpenRouter bills the credit at its list price. Each
//   paid call is converted by its model's list-to-catalogue ratio, input and
//   output apart (research/configs/spend-ratios.json, checked against the
//   list prices, pi-ai's catalogue and the pre-registration by
//   research/tests/test_run_limits.py). The ledger holds a call's tokens and
//   its total cost, not its input and output cost apart, so each part is the
//   tokens at the recorded catalogue price, times its ratio; what the ledger
//   charged beyond the two (cache reads and writes) is billed at the higher
//   of the two ratios. A hit spent nothing; a free model's ratio is 0.
// - A model with no recorded ratio refuses to start under a cap, and a paid
//   call of one in any ledger under the root refuses the check: the sum
//   would otherwise undercount. So does a ledger the check cannot read.
// - Which runs count: every folder under the root holding a ledger
//   (usage.jsonl, or a lint run's usage.json), a replay's and a fixture
//   run's at 0, since they spend nothing; live cassette folders are not
//   ledgers. A merged folder whose ledger is its shards' concatenated is
//   counted once, through the shards. A fresh run in a folder whose ledger
//   holds paid calls would delete it (`make run ... REPLAY=1` writes into the
//   live run's folder): under a cap it is kept aside first as
//   spent-<k>.usage.jsonl, which the sum still reads.
// - The next session's high estimate: the largest billed cost of one session
//   this invocation has seen, or for the first session of a resumed run the
//   mean of the sessions it resumed, times 1.1 (the operator's fallback rule,
//   pre-tag condition 7); none before any session is seen. A run pauses when
//   the billed total has reached the cap or would cross it with that
//   estimate. A session started under it finishes, so each running process
//   (a shard) can pass the cap by at most one session's cost.
// - The converted total is an estimate of billed spend from the list prices
//   of one day, not the bill: OpenRouter's credit balance stays the check of
//   record, and the run says so when it pauses.
import {
  closeSync,
  type Dirent,
  existsSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  type Stats,
  statSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import type { UsageRecord } from "@engram/model";
import { z } from "zod";
import { lockedBy, RUN_FILE, USAGE_FILE, USAGE_LOG } from "./journal.ts";

/** The ratio data, relative to the repository root. */
export const RATIOS_FILE = "research/configs/spend-ratios.json";
/** The environment variable that sets the cap, in billed US dollars. */
export const CAP_ENV = "ENGRAM_SPEND_CAP_USD";
/** The config field that sets the cap (never set in a registered config, and not fingerprinted). */
export const CAP_FIELD = "spend_cap_usd";
/** The next session's estimate is the largest session seen times this (pre-tag condition 7's 10 percent). */
export const ESTIMATE_MARGIN = 1.1;
/** A ledger kept aside before a fresh run replaced it: `spent-<k>.usage.jsonl` (or `.usage.json`). */
const SPENT = /^spent-\d+\.usage\.jsonl?$/;

export class SpendCapRefused extends Error {
  constructor(message: string) {
    super(`spend cap: ${message}`);
    this.name = "SpendCapRefused";
  }
}

/** US dollars per million tokens, or a ratio, input and output apart. */
export interface Rate {
  input: number;
  output: number;
}

export interface ModelRatio {
  /** pi-ai's catalogue price, which the ledger meters. */
  catalogue: Rate;
  /** List price over catalogue price. */
  ratio: Rate;
}

/** The models with a recorded ratio, by `provider/model-id`. */
export type Ratios = ReadonlyMap<string, ModelRatio>;

const RateSchema = z.object({ input: z.number().min(0), output: z.number().min(0) });
const RatiosSchema = z.object({
  models: z.record(
    z.string(),
    z.object({ catalogue: RateSchema.nullable(), ratio: RateSchema.nullable() }),
  ),
});

/** The recorded ratios: every model of the file with both a catalogue price and a ratio. */
export function readRatios(path: string): Ratios {
  const file = RatiosSchema.parse(JSON.parse(readFileSync(path, "utf8")));
  const ratios = new Map<string, ModelRatio>();
  for (const [model, { catalogue, ratio }] of Object.entries(file.models)) {
    if (catalogue !== null && ratio !== null) ratios.set(model, { catalogue, ratio });
  }
  return ratios;
}

/** A scripted model is answered from its script and never spends. */
const scripted = (model: string) => model.split("/")[0] === "scripted";

/** A paid record: one that cost something, or carried tokens (a model the catalogue prices at 0 may still bill). */
const isPaid = (u: UsageRecord) =>
  !u.hit && (u.cost_usd > 0 || u.input_tokens > 0 || u.output_tokens > 0);

/**
 * One call's cost in billed dollars: its input and output tokens at the
 * recorded catalogue price, each times its own ratio, and what the ledger
 * charged beyond them at the higher ratio. A hit, and a call that paid
 * nothing, bill 0; undefined for a paid call of a model with no ratio.
 */
export function billedUsd(u: UsageRecord, ratios: Ratios): number | undefined {
  if (u.hit) return 0;
  const r = ratios.get(u.model);
  if (r === undefined) return isPaid(u) && !scripted(u.model) ? undefined : 0;
  const input = (u.input_tokens * r.catalogue.input) / 1e6;
  const output = (u.output_tokens * r.catalogue.output) / 1e6;
  const rest = Math.max(0, u.cost_usd - input - output);
  return (
    input * r.ratio.input + output * r.ratio.output + rest * Math.max(r.ratio.input, r.ratio.output)
  );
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

/** Why a run paused before a session: the programme's billed spend and the next session's estimate against the cap. */
export interface CapStop {
  reason: "spend cap";
  /** Every run's paid calls under the runs root, this run's included, in billed dollars. */
  billed_usd: number;
  /** The next session's high estimate (0 before any session is seen). */
  next_session_usd: number;
  cap_usd: number;
  source: CapSetting["source"];
}

const usd = (x: number) => Math.round(x * 1e6) / 1e6;

/** Whether `child` is `parent` or inside it. */
function inside(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !rel.startsWith(sep) && !/^[A-Za-z]:/.test(rel));
}

const samePath = (a: string, b: string) =>
  process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;

/** The records of a ledger file: a usage.jsonl's lines, or a usage.json's `usage`. */
function readWhole(path: string): UsageRecord[] {
  const text = readFileSync(path, "utf8");
  if (path.endsWith(".jsonl")) {
    const lines = text.split("\n");
    // A last line without its newline is a write in progress: not read.
    return lines
      .slice(0, -1)
      .filter((l) => l.trim() !== "")
      .map((l) => JSON.parse(l) as UsageRecord);
  }
  return ((JSON.parse(text) as { usage?: UsageRecord[] }).usage ?? []) as UsageRecord[];
}

/**
 * Whether `dir` holds MERGE=n's join of shard folders that are all still
 * here (card RV6): each `<dir>-shard-<i>-of-<n>` a shard of its run, their
 * ledgers together exactly the size of its own. Its calls are theirs, so it
 * is counted through them, and never kept aside as a ledger of its own.
 */
function mergedFromShards(dir: string, ledger: string): boolean {
  if (!ledger.endsWith(USAGE_LOG) || !existsSync(join(dir, RUN_FILE))) return false;
  let fingerprint: unknown;
  try {
    fingerprint = (
      JSON.parse(readFileSync(join(dir, RUN_FILE), "utf8")) as { fingerprint?: unknown }
    ).fingerprint;
  } catch {
    return false;
  }
  const parent = dirname(dir);
  const name = basename(dir);
  const counts = new Set<number>();
  for (const entry of readdirSync(parent)) {
    const m = /^(.*)-shard-(\d+)-of-(\d+)$/.exec(entry);
    if (m && m[1] === name) counts.add(Number(m[3]));
  }
  for (const n of counts) {
    let size = 0;
    let whole = true;
    for (let i = 1; i <= n && whole; i++) {
      const shard = join(parent, `${name}-shard-${i}-of-${n}`);
      try {
        const run = JSON.parse(readFileSync(join(shard, RUN_FILE), "utf8")) as {
          unsharded?: unknown;
        };
        if (run.unsharded !== fingerprint) whole = false;
        else if (existsSync(join(shard, USAGE_LOG))) size += statSync(join(shard, USAGE_LOG)).size;
      } catch {
        whole = false;
      }
    }
    if (whole && size === statSync(ledger).size) return true;
  }
  return false;
}

/**
 * Before a fresh run replaces `dir`'s files: a ledger there holding paid
 * calls is renamed `spent-<k>.usage.jsonl` (a usage.json, `.usage.json`), so
 * the sum still counts it. A folder another process is writing is left
 * alone (its journal refuses the run), and so are an unpaid ledger and a
 * merge of shards that are still there, which are replaced.
 */
export function keepSpentLedger(dir: string): void {
  if (!existsSync(dir) || lockedBy(dir) !== undefined) return;
  const jsonl = join(dir, USAGE_LOG);
  const json = join(dir, USAGE_FILE);
  const path = existsSync(jsonl) ? jsonl : existsSync(json) ? json : undefined;
  if (path === undefined || mergedFromShards(dir, path)) return;
  let records: UsageRecord[];
  try {
    records = readWhole(path);
  } catch (e) {
    throw new SpendCapRefused(`cannot read ${path}: ${(e as Error).message}`);
  }
  if (!records.some(isPaid)) return;
  const taken = new Set(readdirSync(dir));
  let k = 1;
  while (taken.has(`spent-${k}.usage.jsonl`) || taken.has(`spent-${k}.usage.json`)) k++;
  renameSync(path, join(dir, `spent-${k}.usage.${path.endsWith(".jsonl") ? "jsonl" : "json"}`));
}

interface FileState {
  /** Bytes of complete lines read (a usage.jsonl), or the size read whole (a usage.json). */
  offset: number;
  mtimeMs: number;
  billed: number;
}

const CHUNK = 1 << 20;

export interface SpendCapOptions {
  cap: CapSetting;
  /** The runs root: every ledger under it counts. */
  root: string;
  /** This run's folder, under the root; its own ledger is the one the runner holds. */
  dir: string;
  /** Every model the run calls (its answer model and judge); each needs a ratio, a scripted one none. */
  models: readonly (string | undefined)[];
  ratios: Ratios;
  /** A resumed run; otherwise a paid ledger in `dir` is expected to have been kept aside. */
  resume: boolean;
}

/** The cap of one live run (see the module comment). */
export class SpendCap {
  readonly cap: CapSetting;
  readonly root: string;
  readonly dir: string;
  private readonly ratios: Ratios;
  private readonly files = new Map<string, FileState>();
  /** This run's ledger: how many records are summed, and their billed total. */
  private ownCount = 0;
  private ownBilled = 0;
  /** The run's billed total at the last check, and the largest session seen between two checks. */
  private last: number | undefined;
  private largest = 0;

  private constructor(options: SpendCapOptions) {
    this.cap = options.cap;
    this.root = resolve(options.root);
    this.dir = resolve(options.dir);
    this.ratios = options.ratios;
  }

  /**
   * The cap of a run, refused before anything is written when the run's
   * folder is outside the root, a model it calls has no ratio, or a ledger
   * under the root cannot be read or converted.
   */
  static open(options: SpendCapOptions): SpendCap {
    const cap = new SpendCap(options);
    if (!inside(cap.root, cap.dir) || samePath(cap.root, cap.dir)) {
      throw new SpendCapRefused(
        `the run's folder ${cap.dir} is outside the runs root ${cap.root}, where no later run would count its spend; write it under the root`,
      );
    }
    for (const model of options.models) {
      if (model === undefined || scripted(model) || cap.ratios.has(model)) continue;
      throw new SpendCapRefused(
        `${model} has no recorded list-to-catalogue ratio (${RATIOS_FILE}), so its calls cannot be counted in billed dollars; a model with no ratio does not run under the cap (${cap.cap.source} ${cap.cap.usd})`,
      );
    }
    cap.others();
    return cap;
  }

  /** The billed total of every run under the root, this run's ledger `own` included. */
  billed(own: readonly UsageRecord[]): number {
    return this.others() + this.own(own);
  }

  /**
   * Before a session: the programme's billed spend and the next session's
   * estimate against the cap; a stop when the spend has reached the cap or
   * the session could cross it. `resumed` is how many sessions the run's
   * folder held when it was opened.
   */
  check(own: readonly UsageRecord[], resumed = 0): CapStop | undefined {
    const mine = this.own(own);
    if (this.last !== undefined) this.largest = Math.max(this.largest, mine - this.last);
    else if (resumed > 0) this.largest = mine / resumed;
    this.last = mine;
    const billed = this.others() + mine;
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

  /** This run's ledger, summed from where the last call left off (it only grows). */
  private own(own: readonly UsageRecord[]): number {
    if (own.length < this.ownCount) {
      this.ownCount = 0;
      this.ownBilled = 0;
    }
    for (; this.ownCount < own.length; this.ownCount++) {
      this.ownBilled += this.bill(own[this.ownCount] as UsageRecord, "this run's ledger");
    }
    return this.ownBilled;
  }

  private bill(u: UsageRecord, where: string): number {
    const billed = billedUsd(u, this.ratios);
    if (billed === undefined) {
      throw new SpendCapRefused(
        `${where} holds a paid call of ${u.model}, which has no recorded list-to-catalogue ratio (${RATIOS_FILE}); record its ratio, or move the folder out of ${this.root} if its spend is not the programme's`,
      );
    }
    return billed;
  }

  /** Every other ledger under the root, read again only where it changed. */
  private others(): number {
    const ledgers = this.ledgers();
    let total = 0;
    for (const path of ledgers) total += this.file(path);
    for (const path of [...this.files.keys()]) if (!ledgers.includes(path)) this.files.delete(path);
    return total;
  }

  /** The ledger files that count, outside this run's own live one (see the module comment). */
  private ledgers(): string[] {
    if (!existsSync(this.root)) return [];
    const folders: { dir: string; ledger: string | undefined; spent: string[] }[] = [];
    const walk = (dir: string) => {
      let entries: Dirent[];
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch (e) {
        throw new SpendCapRefused(`cannot read ${dir}: ${(e as Error).message}`);
      }
      const names = new Set(entries.filter((e) => e.isFile()).map((e) => e.name));
      const ledger = names.has(USAGE_LOG)
        ? join(dir, USAGE_LOG)
        : names.has(USAGE_FILE)
          ? join(dir, USAGE_FILE)
          : undefined;
      const spent = [...names].filter((n) => SPENT.test(n)).map((n) => join(dir, n));
      if (ledger !== undefined || spent.length > 0) folders.push({ dir, ledger, spent });
      for (const e of entries) {
        if (e.isDirectory() && !e.name.startsWith("cassettes")) walk(join(dir, e.name));
      }
    };
    walk(this.root);
    const out: string[] = [];
    for (const { dir, ledger, spent } of folders) {
      out.push(...spent.sort());
      if (ledger === undefined || samePath(dir, this.dir)) continue;
      if (mergedFromShards(dir, ledger)) continue;
      out.push(ledger);
    }
    return out;
  }

  /** One ledger file's billed total, reading only what was appended since the last check. */
  private file(path: string): number {
    let stat: Stats;
    try {
      stat = statSync(path);
    } catch (e) {
      throw new SpendCapRefused(`cannot read ${path}: ${(e as Error).message}`);
    }
    const jsonl = path.endsWith(".jsonl");
    let state = this.files.get(path);
    if (state !== undefined) {
      const unchanged = jsonl
        ? stat.size === state.offset
        : stat.size === state.offset && stat.mtimeMs === state.mtimeMs;
      if (unchanged) return state.billed;
      if (!jsonl || stat.size < state.offset) state = undefined;
    }
    state ??= { offset: 0, mtimeMs: stat.mtimeMs, billed: 0 };
    try {
      if (jsonl) {
        this.readLines(path, state, stat.size);
      } else {
        state.billed = 0;
        for (const u of readWhole(path)) state.billed += this.bill(u, path);
        state.offset = stat.size;
        state.mtimeMs = stat.mtimeMs;
      }
    } catch (e) {
      if (e instanceof SpendCapRefused) throw e;
      throw new SpendCapRefused(`cannot read ${path}: ${(e as Error).message}`);
    }
    this.files.set(path, state);
    return state.billed;
  }

  /** The complete lines of a usage.jsonl from `state.offset` to `size`, added to its total. */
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
          if (text.trim() !== "") state.billed += this.bill(JSON.parse(text) as UsageRecord, path);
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
