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
// - Only a live run (`--live`, and `--live --resume`) checks. A replay, a
//   count and a fixture recording never do, and make no network call; a live
//   run under ENGRAM_OFFLINE=1 is refused by `liveConfig` before this point
//   (and the network fetcher below refuses it again).
// - The seam for tests, and for checking against a listing saved by hand:
//   ENGRAM_PRICE_LISTINGS=<absolute folder> makes the default fetcher read
//   `<folder>/<author>_<slug>.json` (the model id without its `openrouter/`
//   prefix, each `/` and `:` replaced by `_`, as the snapshots under
//   research/configs/openrouter-endpoints/ are named) instead of the network.
//   The check is still made, against those files.
import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { type LiveRunConfig, LiveRunRefused, spendModels } from "./live.ts";
import type { OpenRouterRouting } from "./model/upstream.ts";
import { ANY, endpointFor, LIST, RATIOS_FILE, type Rate, RatiosFile } from "./spend-cap.ts";

/** The environment variable naming a folder of saved listings read instead of the network. */
export const PRICE_LISTINGS_ENV = "ENGRAM_PRICE_LISTINGS";
/** OpenRouter's public model API, which lists a model's endpoints with no key. */
export const MODELS_API = "https://openrouter.ai/api/v1/models";
/** The User-Agent the fetcher sends: a generic client name. */
export const USER_AGENT = "engram-runner";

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
 * The listing reader a run uses: with ENGRAM_PRICE_LISTINGS set, the saved
 * file of each model in that folder (which must be absolute); otherwise
 * OpenRouter's API through the built-in fetch, a non-2xx answer an error,
 * refused under ENGRAM_OFFLINE=1.
 */
export function defaultFetchListing(env: NodeJS.ProcessEnv = process.env): FetchListing {
  const folder = env[PRICE_LISTINGS_ENV];
  if (folder !== undefined && folder !== "") {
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

/** What the listing says of one endpoint, or why it says nothing usable. */
export type ListedEndpoint =
  | { found: true; price: Rate; overrides: boolean }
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
  return {
    found: true,
    price: { input, output, cache_read: cache },
    overrides: Array.isArray(pricing.overrides) && pricing.overrides.length > 0,
  };
}

/** What a price check reads of research/configs/spend-ratios.json (RatiosFile in spend-cap.ts). */
export interface RecordedPrices {
  models: Record<string, { endpoints: Record<string, { price: Rate }> }>;
}

/** The price recorded for `model` at endpoint `tag`, if any. */
export function recordedPrice(
  recorded: RecordedPrices,
  model: string,
  tag: string,
): Rate | undefined {
  return recorded.models[model]?.endpoints[tag]?.price;
}

/** Why one pin refuses a run. */
export type PriceProblem = PricePin &
  (
    | { kind: "unread"; source: string; detail: string }
    | { kind: "gone"; source: string; detail: string }
    | { kind: "unrecorded"; live?: Rate | undefined }
    | { kind: "changed"; recorded: Rate; live: Rate }
  );

const FIELDS = ["input", "output", "cache_read"] as const;

/**
 * One pin against its recorded price and its model's listing (or the error
 * reading it threw): a problem, or undefined when the three prices match.
 */
export function comparePrice(
  pin: PricePin,
  recorded: Rate | undefined,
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
  if (FIELDS.every((f) => recorded[f] === listed.price[f])) return undefined;
  return { ...pin, kind: "changed", recorded, live: listed.price };
}

/** A price in a line: the three rates in US dollars per million tokens. */
export const priceText = (r: Rate): string =>
  `input ${r.input}, output ${r.output}, cache read ${r.cache_read}`;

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
      return `${at}: the recorded price is ${priceText(p.recorded)}, and the live price is ${priceText(p.live)} (${differ.join(", ")} ${differ.length === 1 ? "differs" : "differ"})`;
    }
  }
}

/** The refusal message of a run with these problems. */
export function refusalMessage(problems: readonly PriceProblem[]): string {
  return [
    `the live run does not start, since a pinned endpoint's price is not the one recorded in ${RATIOS_FILE} (US dollars per million tokens):`,
    ...problems.map((p) => `  ${problemLine(p)}`),
    "  the spend cap converts ledger dollars to billed dollars at the recorded prices, so a run on another price would miscount its spend; record the endpoint's live price and its ratio there (or pin another endpoint), then run again",
  ].join("\n");
}

/** The result of checking a run's pins. */
export interface PriceCheckResult {
  /** The pins whose live price matched the recorded one. */
  matched: (PricePin & { price: Rate; source: string; overrides: boolean })[];
  problems: PriceProblem[];
}

/** Every pin against its recorded price and its model's listing, each listing read once. */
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
    const price = recordedPrice(recorded, pin.model, pin.tag);
    const problem = comparePrice(pin, price, listing, source);
    if (problem !== undefined) {
      result.problems.push(problem);
      continue;
    }
    const listed = listing.ok ? listedEndpoint(listing.body, pin.tag) : undefined;
    result.matched.push({
      ...pin,
      price: price as Rate,
      source,
      overrides: listed?.found === true && listed.overrides,
    });
  }
  return result;
}

export interface PriceCheckOptions {
  /** research/configs/spend-ratios.json's path. */
  ratios: string;
  env?: NodeJS.ProcessEnv;
  /** The listing reader; default `defaultFetchListing(env)`. */
  fetchListing?: FetchListing;
  /** Where each checked pin's line goes. */
  log?: (line: string) => void;
}

/**
 * The check a live run makes before its first call: each pinned model's
 * listing read and its endpoint's price compared with the recorded one.
 * Prints one line per matched pin and per unpinned OpenRouter model; throws
 * PriceCheckRefused (a LiveRunRefused) naming every problem.
 */
export async function priceCheck(config: LiveRunConfig, options: PriceCheckOptions): Promise<void> {
  const env = options.env ?? process.env;
  const log = options.log ?? (() => {});
  const { pins, unpinned } = pricePins(spendModels(config));
  for (const model of unpinned) {
    log(
      `price check: ${model} is not pinned to one OpenRouter endpoint, so it has no single price to compare; not checked`,
    );
  }
  if (pins.length === 0) return;
  const recorded = RatiosFile.parse(JSON.parse(readFileSync(options.ratios, "utf8")));
  const folder = env[PRICE_LISTINGS_ENV];
  const sourceOf =
    options.fetchListing === undefined && folder !== undefined && folder !== ""
      ? (model: string) => listingFile(folder, model)
      : endpointsUrl;
  const { matched, problems } = await checkPrices(
    pins,
    recorded,
    options.fetchListing ?? defaultFetchListing(env),
    sourceOf,
  );
  if (problems.length > 0) throw new PriceCheckRefused(refusalMessage(problems));
  for (const m of matched) {
    log(
      `price check: ${m.model} at endpoint ${m.tag} matches the recorded price (${priceText(m.price)} US dollars per million tokens), read from ${m.source}`,
    );
    if (m.overrides) {
      log(
        `price check: ${m.model} at endpoint ${m.tag} lists time-of-day price overrides; only its base price was compared`,
      );
    }
  }
}
