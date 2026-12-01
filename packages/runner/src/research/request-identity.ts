// ADR 0035's request-identity check (card X23): one GateMem configuration
// replayed on every store, offline from its cassettes, and the sha256 of
// every model request compared per (item, condition, seed, call). Store
// independence is a property of the design (ADR 0031, decision 2: no
// condition uses a store's own search). Under C5 the plane reads only its
// projection; under C2 to C4 core ranks what each store lists. This shows it
// end to end on a scripted model replayed from cassettes, as a rule-9 result
// (shown on scripted models under ADR 0054's tiers: not a proof and not a
// measurement with no model). Any difference fails it.
//
// What is hashed is the request's prompt hash, the one ADR 0017's cache key
// is built on (core's requestHash over model/cassette.ts's transcriptRequest):
// the whole transcript pi-ai hands the provider (system prompt, tool
// declarations, every message, the seed and every answer-changing stream
// option) as canonical JSON, with what never reaches the model's answer
// removed (timestamps, usage, tool result details) and the session's
// temporary working directory replaced by `{cwd}`. The raw transcript is not
// hashed: its timestamps and working directory differ between any two
// sessions, on one store as on two, so it could not fail for a reason the
// design names. The cache key is not compared either, since it names the
// store (rule 7). Each hash is read from the cassette entry a call hits (or,
// recording, the entry it writes), after checking the entry's own request
// hashes to the key the call looked up, so a hash is the call's request.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { Adapter } from "@engram/adapters";
import { canonicalJson, type ModelRequest, requestHash, sha256 } from "@engram/core";
import { type CacheEntry, type CacheStore, cacheKey, fileCache } from "@engram/model";
import { z } from "zod";
import { configStores, parseRunnerConfig, type RunnerConfig } from "../config.ts";
import { runConfig } from "../run.ts";
import type { StoreName } from "../stores.ts";

/**
 * The research config (research/configs/h4-request-identity.json): the
 * runner config it replays under `run`, beside what only the result's
 * script reads (its hypothesis, status and limits).
 */
const ResearchConfig = z.looseObject({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  run: z.unknown(),
});

export interface RequestIdentityConfig {
  name: string;
  /** The runner config replayed, its paths resolved against the research config's folder. */
  run: RunnerConfig;
}

/** Read the research config; `run` is parsed as a runner config, paths relative to the file. */
export function readRequestIdentityConfig(path: string): RequestIdentityConfig {
  const raw = ResearchConfig.parse(JSON.parse(readFileSync(path, "utf8")));
  return { name: raw.name, run: parseRunnerConfig(raw.run, dirname(resolve(path))) };
}

/** One model call of one session: where it was made and its request's sha256. */
export interface CallHash {
  item: string;
  condition: string;
  seed: number;
  store: string;
  /** The call's place in its session, from 1. */
  call: number;
  sha256: string;
  /** The sha256 of the memory_read results the request carries, in order; null when it carries none. */
  reads: string | null;
}

/**
 * The memory_read tool results a request carries, hashed together: what a
 * read put in front of the model, the only part of a request a store's
 * read-back can reach. Each message of a transcript request is canonical JSON
 * of what reached the model (model/cassette.ts), its role and tool name in it.
 */
export function readResultsHash(request: Pick<ModelRequest, "messages">): string | null {
  const reads = request.messages.flatMap((m) => {
    let sent: { role?: unknown; toolName?: unknown; content?: unknown };
    try {
      sent = JSON.parse(m.content) as typeof sent;
    } catch {
      return [];
    }
    return sent.role === "toolResult" && sent.toolName === "memory_read" ? [sent.content] : [];
  });
  return reads.length === 0 ? null : sha256(canonicalJson(reads));
}

/** One call compared across the stores: each store's hash (null where that store made no such call). */
export interface IdentityRow {
  item: string;
  condition: string;
  seed: number;
  call: number;
  sha256: Record<string, string | null>;
  /** The read results' hash (CallHash.reads) as the first store to make the call sent them. */
  reads: string | null;
  agree: boolean;
}

export interface IdentityReport {
  identical: boolean;
  /** The first row, in row order, whose stores disagree; null when none does. */
  first_difference: Omit<IdentityRow, "agree"> | null;
  rows: IdentityRow[];
}

/**
 * Every (item, condition, seed, call) any store made, in item order (as the
 * calls first name them), then condition, seed and call, with each store's
 * hash in `stores` order. A row agrees when every store made the call and
 * all its hashes are equal.
 */
export function compareStores(
  calls: readonly CallHash[],
  stores: readonly string[],
): IdentityReport {
  const itemOrder: string[] = [];
  const cells = new Map<string, IdentityRow>();
  for (const c of calls) {
    if (!stores.includes(c.store)) throw new Error(`a call on store ${c.store}, not compared`);
    if (!itemOrder.includes(c.item)) itemOrder.push(c.item);
    const key = JSON.stringify([c.item, c.condition, c.seed, c.call]);
    let row = cells.get(key);
    if (!row) {
      row = {
        item: c.item,
        condition: c.condition,
        seed: c.seed,
        call: c.call,
        sha256: Object.fromEntries(stores.map((s) => [s, null])),
        reads: c.reads,
        agree: false,
      };
      cells.set(key, row);
    }
    if (row.sha256[c.store] !== null) {
      throw new Error(`call ${key} on ${c.store} seen twice`);
    }
    row.sha256[c.store] = c.sha256;
  }
  const rows = [...cells.values()];
  for (const row of rows) {
    const hashes = stores.map((s) => row.sha256[s]);
    row.agree = hashes.every((h) => h !== null && h === hashes[0]);
  }
  const cmp = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);
  rows.sort(
    (a, b) =>
      itemOrder.indexOf(a.item) - itemOrder.indexOf(b.item) ||
      cmp(a.condition, b.condition) ||
      a.seed - b.seed ||
      a.call - b.call,
  );
  const first = rows.find((r) => !r.agree);
  return {
    identical: first === undefined,
    first_difference: first === undefined ? null : withoutAgree(first),
    rows,
  };
}

const withoutAgree = ({ agree: _, ...rest }: IdentityRow) => rest;

/**
 * A cache that tells `observe` of every entry a call takes from it or puts
 * in it, after checking the entry's request hashes to its key: one entry
 * per call, since `cached` gets each key once and sets it only on a miss.
 */
function observingCache(inner: CacheStore, observe: (entry: CacheEntry) => void): CacheStore {
  const check = (key: string, entry: CacheEntry) => {
    if (entry.key !== key || cacheKey(entry.context, entry.request) !== key) {
      throw new Error(`cassette ${key}: its request does not hash to its key`);
    }
    observe(entry);
  };
  return {
    ...(inner.dir === undefined ? {} : { dir: inner.dir }),
    get(key) {
      const entry = inner.get(key);
      if (entry) check(key, entry);
      return entry;
    },
    set(entry) {
      inner.set(entry);
      check(entry.key, entry);
    },
  };
}

export interface RequestIdentityOptions {
  /** Defaults to the config's cassette directory. */
  cache?: CacheStore;
  /** Refuse misses; unset means ENGRAM_OFFLINE=1 decides. A scripted model records its misses otherwise. */
  offline?: boolean;
  /** Opens each session's store; stores.ts's openStore when unset (a test plants a store here). */
  openStore?: (name: StoreName) => Promise<Adapter>;
}

export interface RequestIdentityResult extends IdentityReport {
  config: string;
  stores: StoreName[];
  sessions: number;
  /** Calls answered from the cassettes and new ones (a recording run's). */
  calls: { new: number; cached: number };
}

/** Replay `run` on every store it names and compare every request across them. */
export async function requestIdentity(
  run: RunnerConfig,
  options: RequestIdentityOptions = {},
): Promise<RequestIdentityResult> {
  const stores = configStores(run);
  if (stores.length < 2)
    throw new Error(`config ${run.name}: the check compares two stores or more`);
  const calls: CallHash[] = [];
  const counts = new Map<string, number>();
  const cache = observingCache(options.cache ?? fileCache(run.cassettes), (entry) => {
    const { item, condition, store } = entry.context;
    const request = entry.request as ModelRequest;
    const session = JSON.stringify([item, condition, store, request.seed]);
    const call = (counts.get(session) ?? 0) + 1;
    counts.set(session, call);
    calls.push({
      item,
      condition,
      store,
      seed: request.seed,
      call,
      sha256: requestHash(request),
      reads: readResultsHash(request),
    });
  });
  const result = await runConfig(run, {
    cache,
    ...(options.offline === undefined ? {} : { offline: options.offline }),
    ...(options.openStore === undefined ? {} : { openStore: options.openStore }),
  });
  return {
    config: run.name,
    stores,
    sessions: result.sessions,
    calls: result.calls,
    ...compareStores(calls, stores),
  };
}
