// The pre-run price check (card PC10; the lead's decision of 2026-12-07).
// Before a live run makes its first call, the runner reads OpenRouter's
// public endpoint listing of each model it calls pinned to one endpoint
// (no key: GET https://openrouter.ai/api/v1/models/<author>/<slug>/endpoints)
// and refuses to start when the pinned endpoint's price differs from the one
// recorded in research/configs/spend-ratios.json.
//
// Why: the spend cap (spend-cap.ts) converts the ledger's catalogue dollars
// to billed dollars with the ratios recorded beside those prices, so a price
// that rose silently would make the cap undercount. It happened: an
// endpoint's input price rose ninefold between 2026-12-01 and 2026-12-05.
//
// - Pinned means what `endpointFor(model, routing)` returns as one tag, for
//   each model of `spendModels(config)` (the answer model with
//   `openrouter_provider.answer`, the judge with `.judge`). A scripted or
//   local model and a model of another provider are skipped; an OpenRouter
//   model routed freely or allowed to fall back (`*`) has no single price to
//   compare, so it is not checked, and a line says so.
// - A run is refused when the pinned endpoint is gone from the listing, when
//   any of its three prices (input, output, cache read; US dollars per
//   million tokens) differs from the recorded one, up or down (a fall means
//   the record is stale too), when no price is recorded for that model at
//   that endpoint, or when the listing cannot be read (a network error, a
//   non-2xx answer, or a body that is not an endpoint listing). The listing
//   gives dollars per token as strings: each is multiplied by a million and
//   rounded to 12 significant digits before an exact comparison; a missing
//   cache-read price reads 0.
// - Every other key of the endpoint's `pricing` (a discount, a web-search or
//   per-request fee, a cache-write price, its `overrides`, and any key not
//   known today) is compared too: the listing's, zero-valued keys left out
//   (`otherPricing`), must deep-equal the endpoint's recorded
//   `pricing_other`, absent meaning none; each differing key is named.
// - Overrides come in two kinds. A prompt-size tier (each override has
//   `min_prompt_tokens`) passes once recorded, with a line naming its
//   threshold: the cap converts every call at the base price, so a call whose
//   prompt reaches the threshold would be billed above what the cap counts.
//   A time window (`utc_start`, `utc_end`, `utc_days`), or an override of
//   any other kind, refuses: the cap converts every call at one price.
// - A multi-day run is checked again mid-run (`PriceWatch`): before each
//   session once an hour has passed since the last check, the start check
//   counting as the first. Any problem then stops the run cleanly as the
//   spend cap does (journal.ts's PriceStop): its rows kept, summary.json's
//   `stopped` naming it, and a resume refused by its start check until the
//   record is updated.
// - Only a live run (`--live`, and `--live --resume`) checks. A replay, a
//   count and a fixture recording never do, and make no network call; a live
//   run under ENGRAM_OFFLINE=1 is refused by `liveConfig` before this point
//   (and the network fetcher below refuses it again).
// - The seam for tests: ENGRAM_PRICE_LISTINGS=<absolute folder> makes the
//   default fetcher read `<folder>/<author>_<slug>.json` (the model id
//   without its `openrouter/` prefix, each `/` and `:` replaced by `_`, as
//   the snapshots under research/configs/openrouter-endpoints/ are named)
//   instead of the network; the check is still made, against those files.
//   It is honoured only under the test runner (VITEST set and non-empty);
//   anywhere else a live run with it set is refused, so a real run always
//   reads OpenRouter's own listing.
import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { canonicalJson } from "@engram/core";
import type { PriceStop } from "./journal.ts";
import { type LiveRunConfig, LiveRunRefused, spendModels } from "./live.ts";
import type { OpenRouterRouting } from "./model/upstream.ts";
import { ANY, endpointFor, LIST, RATIOS_FILE, type Rate, RatiosFile } from "./spend-cap.ts";

/** The environment variable naming a folder of saved listings read instead of the network. */
export const PRICE_LISTINGS_ENV = "ENGRAM_PRICE_LISTINGS";
/** OpenRouter's public model API, which lists a model's endpoints with no key. */
export const MODELS_API = "https://openrouter.ai/api/v1/models";
/** The User-Agent the fetcher sends: a generic client name. */
export const USER_AGENT = "generic-client/1.0";
/** How long a live run goes between two checks of its prices (`PriceWatch`): one hour. */
export const RECHECK_MS = 3_600_000;
/** The keys of a listing's `pricing` compared as the three rates; every other key is `otherPricing`'s. */
const RATE_KEYS = new Set(["prompt", "completion", "input_cache_read"]);

const PREFIX = "openrouter/";

export class PriceCheckRefused extends LiveRunRefused {
  constructor(message: string) {
    super(`price check: ${message}`);
    this.name = "PriceCheckRefused";
  }
}

/** One model a live run calls pinned to one OpenRouter endpoint. */
export interface PricePin {
  model: string;
  tag: string;
}

/**
 * The pinned (model, endpoint tag) pairs of a run's models, each once, and
 * the OpenRouter models not pinned to one endpoint (`*`), each once.
 * Scripted, local and other providers' models are in neither.
 */
export function pricePins(
  models: readonly { model: string | undefined; routing: OpenRouterRouting | undefined }[],
): { pins: PricePin[]; unpinned: string[] } {
  const pins: PricePin[] = [];
  const unpinned: string[] = [];
  for (const { model, routing } of models) {
    if (model === undefined) continue;
    const tag = endpointFor(model, routing);
    if (tag === LIST) continue;
    if (tag === ANY) {
      if (!unpinned.includes(model)) unpinned.push(model);
      continue;
    }
    if (!pins.some((p) => p.model === model && p.tag === tag)) pins.push({ model, tag });
  }
  return { pins, unpinned };
}

/** The model's id on OpenRouter: the run's model without its `openrouter/` prefix. */
function openRouterId(model: string): string {
  if (!model.startsWith(PREFIX)) throw new Error(`${model} is not an OpenRouter model`);
  return model.slice(PREFIX.length);
}

/** The URL of OpenRouter's endpoint listing for `model` (`openrouter/<author>/<slug>`). */
export function endpointsUrl(model: string): string {
  return `${MODELS_API}/${openRouterId(model)}/endpoints`;
}

/** The file a listing of `model` is saved as in an ENGRAM_PRICE_LISTINGS folder. */
export function listingFile(folder: string, model: string): string {
  return join(folder, `${openRouterId(model).replaceAll(/[/:]/g, "_")}.json`);
}

/** Reads one model's endpoint listing: `url` for the network, `model` for a saved file. */
export type FetchListing = (url: string, model: string) => Promise<unknown>;

/**
 * The ENGRAM_PRICE_LISTINGS folder, honoured only under the test runner
 * (VITEST set and non-empty); undefined when it is unset. Set anywhere else,
 * a live run is refused (PriceCheckRefused): the seam is for tests only.
 */
export function listingsFolder(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const folder = env[PRICE_LISTINGS_ENV];
  if (folder === undefined || folder === "") return undefined;
  if (env.VITEST === undefined || env.VITEST === "") {
    throw new PriceCheckRefused(
      `${PRICE_LISTINGS_ENV} is set (${folder}), and it is a seam for the runner's tests only, honoured under the test runner; a live run reads OpenRouter's own listing, so unset it and run again`,
    );
  }
  return folder;
}

/**
 * The listing reader a run uses: under the test runner with
 * ENGRAM_PRICE_LISTINGS set, the saved file of each model in that folder
 * (which must be absolute); otherwise OpenRouter's API through the built-in
 * fetch, a non-2xx answer an error, refused under ENGRAM_OFFLINE=1. Throws
 * PriceCheckRefused when ENGRAM_PRICE_LISTINGS is set outside the test runner.
 */
export function defaultFetchListing(env: NodeJS.ProcessEnv = process.env): FetchListing {
  const folder = listingsFolder(env);
  if (folder !== undefined) {
    return async (_url, model) => {
      if (!isAbsolute(folder)) {
        throw new Error(`${PRICE_LISTINGS_ENV}=${folder} is not an absolute path`);
      }
      const file = listingFile(folder, model);
      try {
        return JSON.parse(readFileSync(file, "utf8")) as unknown;
      } catch (e) {
        throw new Error(`${file} (${PRICE_LISTINGS_ENV}): ${(e as Error).message}`);
      }
    };
  }
  return async (url) => {
    if (env.ENGRAM_OFFLINE === "1") {
      throw new Error("ENGRAM_OFFLINE=1 is set, and the listing is on the network");
    }
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
    return (await response.json()) as unknown;
  };
}

/** A listing's price string (dollars per token) in dollars per million tokens; undefined if unreadable. */
export function perMillion(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  if (typeof value === "string" && value.trim() === "") return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Number((n * 1_000_000).toPrecision(12));
}

/** A served pricing value that is zero: the number 0, a string Number() reads as 0, or an empty array. */
function isZero(value: unknown): boolean {
  if (typeof value === "number") return value === 0;
  if (typeof value === "string") return Number(value) === 0;
  return Array.isArray(value) && value.length === 0;
}

/**
 * Every key of a served `pricing` object other than prompt, completion and
 * input_cache_read, values exactly as served, each zero-valued key left out:
 * what research/configs/spend-ratios.json records as an endpoint's
 * `pricing_other`, and what the check compares it with.
 */
export function otherPricing(pricing: unknown): Record<string, unknown> {
  const other: Record<string, unknown> = {};
  if (typeof pricing !== "object" || pricing === null || Array.isArray(pricing)) return other;
  for (const [key, value] of Object.entries(pricing)) {
    if (!RATE_KEYS.has(key) && !isZero(value)) other[key] = value;
  }
  return other;
}

/** What the listing says of one endpoint, or why it says nothing usable. */
export type ListedEndpoint =
  | { found: true; price: Rate; other: Record<string, unknown> }
  | { found: false; reason: "unread" | "gone" | "unpriced"; detail: string };

/** The endpoint `tag` in an endpoint listing as OpenRouter serves it. */
export function listedEndpoint(listing: unknown, tag: string): ListedEndpoint {
  const data = (listing as { data?: unknown } | null | undefined)?.data;
  const endpoints =
    typeof listing === "object" && listing !== null && typeof data === "object" && data !== null
      ? (data as { endpoints?: unknown }).endpoints
      : undefined;
  if (!Array.isArray(endpoints)) {
    return {
      found: false,
      reason: "unread",
      detail: "it is not OpenRouter's endpoint listing (no data.endpoints array)",
    };
  }
  const tags = endpoints.map((e) => (e as { tag?: unknown } | null)?.tag);
  const entry = endpoints[tags.indexOf(tag)] as { pricing?: Record<string, unknown> } | undefined;
  if (entry === undefined) {
    const listed = tags.filter((t): t is string => typeof t === "string");
    return {
      found: false,
      reason: "gone",
      detail: `it lists ${listed.length === 0 ? "no endpoint" : listed.join(", ")}`,
    };
  }
  const pricing = entry.pricing ?? {};
  const input = perMillion(pricing.prompt);
  const output = perMillion(pricing.completion);
  const cache = pricing.input_cache_read === undefined ? 0 : perMillion(pricing.input_cache_read);
  if (input === undefined || output === undefined || cache === undefined) {
    return {
      found: false,
      reason: "unpriced",
      detail: `its pricing has no readable prompt, completion or input_cache_read price (${JSON.stringify(entry.pricing ?? null)})`,
    };
  }
  return { found: true, price: { input, output, cache_read: cache }, other: otherPricing(pricing) };
}

/** What a price check reads of one endpoint's record in research/configs/spend-ratios.json. */
export interface RecordedEndpoint {
  price: Rate;
  /** The endpoint's other pricing keys as recorded (`otherPricing`); absent means none. */
  pricing_other?: Record<string, unknown> | undefined;
}

/** What a price check reads of research/configs/spend-ratios.json (RatiosFile in spend-cap.ts). */
export interface RecordedPrices {
  models: Record<string, { endpoints: Record<string, RecordedEndpoint> }>;
}

/** The record of `model` at endpoint `tag`, if any. */
export function recordedEndpoint(
  recorded: RecordedPrices,
  model: string,
  tag: string,
): RecordedEndpoint | undefined {
  return recorded.models[model]?.endpoints[tag];
}

/** A free id's price when none is recorded (card PC12): zero, with no other pricing key. */
const FREE_PRICE: RecordedEndpoint = { price: { input: 0, output: 0, cache_read: 0 } };

/**
 * The record a pin is checked against (card PC12): the model's record at the
 * pinned endpoint; or for a free id (`:free`, which OpenRouter serves from
 * free endpoints only) with no record there, its `*` record, else price zero,
 * as research/configs/interim/free-endpoints.json records it from the model
 * list. A pinned free endpoint that has become priced is so refused as
 * changed. A priced model's `*` record is never read for a pinned endpoint.
 */
export function recordedEndpointFor(
  recorded: RecordedPrices,
  model: string,
  tag: string,
): RecordedEndpoint | undefined {
  const at = recordedEndpoint(recorded, model, tag);
  if (at !== undefined || !(model.startsWith(PREFIX) && model.endsWith(":free"))) return at;
  return recordedEndpoint(recorded, model, ANY) ?? FREE_PRICE;
}

/** One other pricing key whose live value is not the recorded one (undefined: absent). */
export interface OtherDifference {
  key: string;
  recorded: unknown;
  live: unknown;
}

/** Why one pin refuses a run. */
export type PriceProblem = PricePin &
  (
    | { kind: "unread"; source: string; detail: string }
    | { kind: "gone"; source: string; detail: string }
    | { kind: "unrecorded"; live?: Rate | undefined }
    | { kind: "changed"; recorded: Rate; live: Rate; other: OtherDifference[] }
    | { kind: "overrides"; overrides: unknown[] }
  );

const FIELDS = ["input", "output", "cache_read"] as const;

/** The other pricing keys whose values differ, deep and in key order. */
export function otherDifferences(
  recorded: Record<string, unknown>,
  live: Record<string, unknown>,
): OtherDifference[] {
  const keys = [...new Set([...Object.keys(recorded), ...Object.keys(live)])].sort();
  const json = (v: unknown) => (v === undefined ? undefined : canonicalJson(v));
  return keys
    .filter((k) => json(recorded[k]) !== json(live[k]))
    .map((key) => ({ key, recorded: recorded[key], live: live[key] }));
}

/** An override that applies from a prompt size (`min_prompt_tokens`), as OpenRouter lists OpenAI's long-context tier. */
const isTier = (o: unknown): o is { min_prompt_tokens: number } =>
  typeof o === "object" &&
  o !== null &&
  typeof (o as { min_prompt_tokens?: unknown }).min_prompt_tokens === "number" &&
  !["utc_start", "utc_end", "utc_days"].some((k) => k in o);

/** The overrides of a listed endpoint's other pricing (none when it has no `overrides` array). */
const overridesOf = (other: Record<string, unknown>): unknown[] =>
  Array.isArray(other.overrides) ? other.overrides : [];

/** The prompt-size thresholds of an endpoint's tiers, in order. */
export const tierThresholds = (other: Record<string, unknown>): number[] =>
  overridesOf(other)
    .filter(isTier)
    .map((o) => o.min_prompt_tokens);

/**
 * One pin against its record and its model's listing (or the error reading
 * it threw): a problem, or undefined when the three prices and every other
 * pricing key match and no override is of a kind the cap cannot count.
 */
export function comparePrice(
  pin: PricePin,
  recorded: RecordedEndpoint | undefined,
  listing: { ok: true; body: unknown } | { ok: false; error: string },
  source: string,
): PriceProblem | undefined {
  if (!listing.ok) return { ...pin, kind: "unread", source, detail: listing.error };
  const listed = listedEndpoint(listing.body, pin.tag);
  if (!listed.found) {
    if (listed.reason === "gone") return { ...pin, kind: "gone", source, detail: listed.detail };
    return { ...pin, kind: "unread", source, detail: listed.detail };
  }
  if (recorded === undefined) return { ...pin, kind: "unrecorded", live: listed.price };
  const other = otherDifferences(recorded.pricing_other ?? {}, listed.other);
  if (other.length > 0 || FIELDS.some((f) => recorded.price[f] !== listed.price[f])) {
    return { ...pin, kind: "changed", recorded: recorded.price, live: listed.price, other };
  }
  const uncounted = overridesOf(listed.other).filter((o) => !isTier(o));
  if (uncounted.length > 0) return { ...pin, kind: "overrides", overrides: uncounted };
  return undefined;
}

/** A price in a line: the three rates in US dollars per million tokens. */
export const priceText = (r: Rate): string =>
  `input ${r.input}, output ${r.output}, cache read ${r.cache_read}`;

const valueText = (v: unknown) => (v === undefined ? "absent" : JSON.stringify(v));

/** One problem as a line naming the model, the endpoint and the prices. */
export function problemLine(p: PriceProblem): string {
  const at = `${p.model} at endpoint ${p.tag}`;
  switch (p.kind) {
    case "unread":
      return `${at}: OpenRouter's endpoint listing could not be read from ${p.source}: ${p.detail}`;
    case "gone":
      return `${at}: the endpoint is gone from OpenRouter's listing (${p.source}); ${p.detail}`;
    case "unrecorded":
      return `${at}: no price is recorded in ${RATIOS_FILE} (models["${p.model}"].endpoints["${p.tag}"].price)${p.live === undefined ? "" : `; the live price is ${priceText(p.live)}`}`;
    case "changed": {
      const differ = FIELDS.filter((f) => p.recorded[f] !== p.live[f]).map((f) =>
        f === "cache_read" ? "cache read" : f,
      );
      const rates =
        differ.length === 0
          ? `the price is ${priceText(p.live)} as recorded`
          : `the recorded price is ${priceText(p.recorded)}, and the live price is ${priceText(p.live)} (${differ.join(", ")} ${differ.length === 1 ? "differs" : "differ"})`;
      const keys = p.other.map(
        (d) => `pricing key ${d.key}: recorded ${valueText(d.recorded)}, live ${valueText(d.live)}`,
      );
      return `${at}: ${[rates, ...keys].join("; ")}`;
    }
    case "overrides": {
      const timed = p.overrides.some(
        (o) =>
          typeof o === "object" &&
          o !== null &&
          ["utc_start", "utc_end", "utc_days"].some((k) => k in o),
      );
      return `${at}: the listing ${timed ? "prices this endpoint by time window (overrides with utc_start, utc_end or utc_days)" : "lists price overrides of a kind the check does not know"}: ${JSON.stringify(p.overrides)}; the spend cap converts every call at one price, so a run here would miscount its spend`;
    }
  }
}

/** The refusal message of a run with these problems. */
export function refusalMessage(problems: readonly PriceProblem[]): string {
  return [
    `the live run does not start, since a pinned endpoint's pricing is not the one recorded in ${RATIOS_FILE} (US dollars per million tokens):`,
    ...problems.map((p) => `  ${problemLine(p)}`),
    "  the spend cap converts ledger dollars to billed dollars at the recorded prices, so a run on other pricing would miscount its spend; record the endpoint's live pricing and its ratio there (or pin another endpoint), then run again",
  ].join("\n");
}

/** The result of checking a run's pins. */
export interface PriceCheckResult {
  /** The pins whose live pricing matched the record; `tiers` the prompt-size thresholds of its recorded tiers. */
  matched: (PricePin & { price: Rate; source: string; tiers: number[] })[];
  problems: PriceProblem[];
}

/** Every pin against its record and its model's listing, each listing read once. */
export async function checkPrices(
  pins: readonly PricePin[],
  recorded: RecordedPrices,
  fetchListing: FetchListing,
  sourceOf: (model: string) => string = endpointsUrl,
): Promise<PriceCheckResult> {
  const listings = new Map<string, { ok: true; body: unknown } | { ok: false; error: string }>();
  const result: PriceCheckResult = { matched: [], problems: [] };
  for (const pin of pins) {
    let listing = listings.get(pin.model);
    if (listing === undefined) {
      try {
        listing = { ok: true, body: await fetchListing(endpointsUrl(pin.model), pin.model) };
      } catch (e) {
        listing = { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
      listings.set(pin.model, listing);
    }
    const source = sourceOf(pin.model);
    const record = recordedEndpointFor(recorded, pin.model, pin.tag);
    const problem = comparePrice(pin, record, listing, source);
    if (problem !== undefined || record === undefined) {
      if (problem !== undefined) result.problems.push(problem);
      continue;
    }
    result.matched.push({
      ...pin,
      price: record.price,
      source,
      tiers: tierThresholds(record.pricing_other ?? {}),
    });
  }
  return result;
}

/** The line of a matched pin with a prompt-size tier. */
export const tierLine = (m: PricePin & { tiers: number[] }): string =>
  `price check: ${m.model} at endpoint ${m.tag} lists a recorded prompt-size price tier from ${m.tiers.map((t) => t.toLocaleString("en-GB")).join(" and ")} prompt tokens; the spend cap converts every call at the base price, so a call whose prompt reaches that threshold would be billed above what the cap counts; the pilots' prompts are estimated far below it (B1's GateMem reference calls average about 5,700 input tokens at the high estimate, research/results/h1-check-runs-cost.json)`;

export interface PriceWatchOptions {
  pins: readonly PricePin[];
  recorded: RecordedPrices;
  fetchListing: FetchListing;
  /** Milliseconds since the epoch; default Date.now. */
  clock?: () => number;
  /** Between two checks, in ms; default RECHECK_MS (one hour). */
  interval?: number;
  /** When the last check was made; default now (the start check). */
  checkedAt?: number;
  sourceOf?: (model: string) => string;
  log?: (line: string) => void;
}

/**
 * A live session run's mid-run price check (card PC10): before each session,
 * once `interval` has passed since the last check, every pin is checked
 * again; any problem stops the run (journal.ts's PriceStop), as the spend
 * cap does, its rows kept and resumable once the record is updated.
 */
export class PriceWatch {
  readonly pins: readonly PricePin[];
  private readonly options: PriceWatchOptions;
  private readonly clock: () => number;
  private readonly interval: number;
  private last: number;

  constructor(options: PriceWatchOptions) {
    this.options = options;
    this.pins = options.pins;
    this.clock = options.clock ?? Date.now;
    this.interval = options.interval ?? RECHECK_MS;
    this.last = options.checkedAt ?? this.clock();
  }

  /** A stop when a check is due and finds a problem; undefined otherwise. */
  async check(): Promise<PriceStop | undefined> {
    const now = this.clock();
    if (now - this.last < this.interval) return undefined;
    this.last = now;
    const { problems } = await checkPrices(
      this.pins,
      this.options.recorded,
      this.options.fetchListing,
      this.options.sourceOf,
    );
    const at = new Date(now).toISOString();
    if (problems.length === 0) {
      this.options.log?.(
        `price check: ${this.pins.length} pinned ${this.pins.length === 1 ? "endpoint" : "endpoints"} checked again at ${at}, as recorded`,
      );
      return undefined;
    }
    return { reason: "price changed", problems: problems.map(problemLine), checked_at: at };
  }
}

export interface PriceCheckOptions {
  /** research/configs/spend-ratios.json's path. */
  ratios: string;
  env?: NodeJS.ProcessEnv;
  /** The listing reader; default `defaultFetchListing(env)`. */
  fetchListing?: FetchListing;
  /** Where each checked pin's line goes. */
  log?: (line: string) => void;
  /** The mid-run watch's clock and interval (`PriceWatch`). */
  clock?: () => number;
  interval?: number;
}

/**
 * The check a live run makes before its first call: each pinned model's
 * listing read and its endpoint's pricing compared with the record. Prints
 * one line per matched pin (and per recorded prompt-size tier) and per
 * unpinned OpenRouter model; throws PriceCheckRefused (a LiveRunRefused)
 * naming every problem, or when ENGRAM_PRICE_LISTINGS is set outside the
 * test runner. Returns the watch that checks the pins again mid-run, or
 * undefined when the run has no pin.
 */
export async function priceCheck(
  config: LiveRunConfig,
  options: PriceCheckOptions,
): Promise<PriceWatch | undefined> {
  const env = options.env ?? process.env;
  const log = options.log ?? (() => {});
  const folder = listingsFolder(env);
  const { pins, unpinned } = pricePins(spendModels(config));
  for (const model of unpinned) {
    log(
      `price check: ${model} is not pinned to one OpenRouter endpoint, so it has no single price to compare; not checked`,
    );
  }
  if (pins.length === 0) return undefined;
  const recorded = RatiosFile.parse(JSON.parse(readFileSync(options.ratios, "utf8")));
  const sourceOf =
    options.fetchListing === undefined && folder !== undefined
      ? (model: string) => listingFile(folder, model)
      : endpointsUrl;
  const fetchListing = options.fetchListing ?? defaultFetchListing(env);
  const clock = options.clock ?? Date.now;
  const checkedAt = clock();
  const { matched, problems } = await checkPrices(pins, recorded, fetchListing, sourceOf);
  if (problems.length > 0) throw new PriceCheckRefused(refusalMessage(problems));
  for (const m of matched) {
    log(
      `price check: ${m.model} at endpoint ${m.tag} matches the recorded price (${priceText(m.price)} US dollars per million tokens), read from ${m.source}`,
    );
    if (m.tiers.length > 0) log(tierLine(m));
  }
  return new PriceWatch({
    pins,
    recorded,
    fetchListing,
    clock,
    checkedAt,
    sourceOf,
    log,
    ...(options.interval === undefined ? {} : { interval: options.interval }),
  });
}
