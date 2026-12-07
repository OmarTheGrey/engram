// Card PC10: the pre-run price check. Before a live run's first call, each
// model pinned to one OpenRouter endpoint has that endpoint's listed price
// compared with the price recorded in research/configs/spend-ratios.json,
// and any difference, a gone endpoint, a missing record or an unreadable
// listing refuses the run. Nothing here reaches the network: listings are
// built in the tests and read through an injected fetcher or the
// ENGRAM_PRICE_LISTINGS folder.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { LiveRunRefused } from "../src/live.ts";
import {
  checkPrices,
  comparePrice,
  defaultFetchListing,
  endpointsUrl,
  type FetchListing,
  listedEndpoint,
  listingFile,
  listingsFolder,
  otherDifferences,
  otherPricing,
  PRICE_LISTINGS_ENV,
  PriceCheckRefused,
  type PriceProblem,
  PriceWatch,
  priceCheck,
  pricePins,
  problemLine,
  type RecordedPrices,
  tierLine,
  tierThresholds,
  USER_AGENT,
} from "../src/price-check.ts";
import { RATIOS_FILE } from "../src/spend-cap.ts";
import { B3 } from "./paths.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const RATIOS = join(REPO, RATIOS_FILE);
const M1 = "openrouter/deepseek/deepseek-v4-pro-0813";
const FLASH = "openrouter/deepseek/deepseek-v4-flash-0731";
const TERRA = "openrouter/openai/gpt-6.1-terra";
const WAFER = { order: ["wafer/us"], allow_fallbacks: false, require_parameters: true };

const temp: string[] = [];
const fresh = () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-pc10-price-"));
  temp.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of temp) rmSync(dir, { recursive: true, force: true });
});

/** A price in dollars per million tokens as the listing gives it: dollars per token, a string. */
const perToken = (perMillion: number) => String(Number((perMillion / 1e6).toPrecision(12)));

/** An endpoint listing as OpenRouter serves it, one entry per (tag, price). */
const listing = (
  id: string,
  endpoints: { tag: string; input: number; output: number; cache_read?: number }[],
) => ({
  data: {
    id,
    endpoints: endpoints.map((e) => ({
      tag: e.tag,
      provider_name: e.tag.split("/")[0],
      pricing: {
        prompt: perToken(e.input),
        completion: perToken(e.output),
        ...(e.cache_read === undefined ? {} : { input_cache_read: perToken(e.cache_read) }),
        discount: 0,
      },
      supported_parameters: ["seed", "temperature"],
    })),
  },
});

const RECORDED = { input: 0.111, output: 4.44, cache_read: 0.097 };
/** M1's record at wafer/us, with no other pricing key. */
const REC = { price: RECORDED };
const recorded: RecordedPrices = {
  models: { [M1]: { endpoints: { "wafer/us": { price: RECORDED } } } },
};
const PIN = { model: M1, tag: "wafer/us" };
/** M1's listing with wafer/us at the recorded price, and another endpoint beside it. */
const matching = (wafer: Partial<typeof RECORDED> = {}) =>
  listing("deepseek/deepseek-v4-pro-0813", [
    { tag: "relace/fp4", input: 0.0999, output: 5, cache_read: 0.0999 },
    { tag: "wafer/us", ...RECORDED, ...wafer },
  ]);
const ok = (body: unknown) => ({ ok: true as const, body });

describe("the pinned endpoints of a run's models", () => {
  test("the answer model and the judge, each pinned to one endpoint, are checked; scripted, local, other providers' and unpinned models are not", () => {
    expect(
      pricePins([
        { model: M1, routing: WAFER },
        { model: TERRA, routing: { only: ["openai"] } },
      ]),
    ).toEqual({
      pins: [
        { model: M1, tag: "wafer/us" },
        { model: TERRA, tag: "openai" },
      ],
      unpinned: [],
    });
    expect(
      pricePins([
        { model: "scripted/scripted-1", routing: undefined },
        { model: "local/qwen", routing: undefined },
        { model: "openai/gpt-4o", routing: undefined },
        { model: undefined, routing: undefined },
      ]),
    ).toEqual({ pins: [], unpinned: [] });
    // Free routing, or an order that may fall back: no single price.
    expect(
      pricePins([
        { model: M1, routing: undefined },
        { model: TERRA, routing: { order: ["openai"], allow_fallbacks: true } },
      ]),
    ).toEqual({ pins: [], unpinned: [M1, TERRA] });
  });

  test("one model as answer model and judge on the same endpoint is checked once", () => {
    expect(
      pricePins([
        { model: M1, routing: WAFER },
        { model: M1, routing: WAFER },
      ]).pins,
    ).toEqual([PIN]);
  });

  test("the listing's URL is the model without its openrouter/ prefix", () => {
    expect(endpointsUrl(FLASH)).toBe(
      "https://openrouter.ai/api/v1/models/deepseek/deepseek-v4-flash-0731/endpoints",
    );
    expect(() => endpointsUrl("openai/gpt-4o")).toThrow(/not an OpenRouter model/);
  });
});

describe("one pin against its recorded price", () => {
  test("a listing whose pinned endpoint has the recorded prices passes", async () => {
    expect(comparePrice(PIN, REC, ok(matching()), "u")).toBeUndefined();
    await expect(checkPrices([PIN], recorded, async () => matching())).resolves.toEqual({
      matched: [{ ...PIN, price: RECORDED, source: endpointsUrl(M1), tiers: [] }],
      problems: [],
    });
    // The committed 2026-12-01 snapshot's shape reads: wafer/us at 0.111, 4.3, 0.097.
    const snapshot = JSON.parse(
      readFileSync(
        join(
          REPO,
          "research/configs/openrouter-endpoints/2026-12-01/deepseek_deepseek-v4-pro-0813.json",
        ),
        "utf8",
      ),
    ) as unknown;
    expect(listedEndpoint(snapshot, "wafer/us")).toMatchObject({
      found: true,
      price: { input: 0.111, output: 4.3, cache_read: 0.097 },
    });
  });

  test.each([
    ["input", "up", { input: 0.999 }, /input differs/],
    ["input", "down", { input: 0.1 }, /input differs/],
    ["output", "up", { output: 5 }, /output differs/],
    ["output", "down", { output: 4.3 }, /output differs/],
    ["cache read", "up", { cache_read: 0.2 }, /cache read differs/],
    ["cache read", "down", { cache_read: 0.05 }, /cache read differs/],
  ] as const)(
    "the %s price %s refuses, naming model, endpoint, recorded and live price",
    async (_f, _d, change, differs) => {
      const problem = comparePrice(PIN, REC, ok(matching(change)), "u");
      expect(problem).toMatchObject({ kind: "changed", recorded: RECORDED });
      const fetch: FetchListing = async () => matching(change);
      const refusal = priceCheck(pinnedConfig(), { ratios: RATIOS, fetchListing: fetch, env: {} });
      await expect(refusal).rejects.toThrow(PriceCheckRefused);
      await expect(refusal).rejects.toThrow(LiveRunRefused);
      const live = { ...RECORDED, ...change };
      await expect(refusal).rejects.toThrow(
        `${M1} at endpoint wafer/us: the recorded price is input 0.111, output 4.44, cache read 0.097, and the live price is input ${live.input}, output ${live.output}, cache read ${live.cache_read}`,
      );
      await expect(refusal).rejects.toThrow(differs);
    },
  );

  test("a missing cache-read price reads 0", () => {
    const body = listing("x", [{ tag: "wafer/us", input: 0.111, output: 4.44 }]);
    expect(listedEndpoint(body, "wafer/us")).toMatchObject({
      found: true,
      price: { input: 0.111, output: 4.44, cache_read: 0 },
    });
    expect(comparePrice(PIN, REC, ok(body), "u")).toMatchObject({ kind: "changed" });
    expect(
      comparePrice(PIN, { price: { ...RECORDED, cache_read: 0 } }, ok(body), "u"),
    ).toBeUndefined();
  });

  test("the pinned endpoint gone from the listing refuses, naming what it lists", async () => {
    const body = listing("deepseek/deepseek-v4-pro-0813", [
      { tag: "relace/fp4", input: 0.0999, output: 5 },
      { tag: "wafer/mxfp4", input: 0.285, output: 4.3 },
    ]);
    expect(comparePrice(PIN, REC, ok(body), "u")).toMatchObject({ kind: "gone" });
    await expect(
      priceCheck(pinnedConfig(), { ratios: RATIOS, fetchListing: async () => body, env: {} }),
    ).rejects.toThrow(
      /at endpoint wafer\/us: the endpoint is gone .*lists relace\/fp4, wafer\/mxfp4/,
    );
  });

  test("no recorded price for the model at that endpoint refuses, naming the live price", async () => {
    expect(comparePrice(PIN, undefined, ok(matching()), "u")).toMatchObject({
      kind: "unrecorded",
      live: RECORDED,
    });
    const body = listing("deepseek/deepseek-v4-flash-0731", [
      { tag: "deepinfra/fp8", input: 0.06, output: 0.18, cache_read: 0.015 },
    ]);
    const config = {
      ...pinnedConfig(),
      model: FLASH,
      openrouter_provider: {
        answer: { order: ["deepinfra/fp8"], allow_fallbacks: false },
        answer_model: FLASH,
      },
    };
    const none: RecordedPrices = { models: {} };
    const result = await checkPrices(
      [{ model: FLASH, tag: "deepinfra/fp8" }],
      none,
      async () => body,
    );
    expect(result.problems).toEqual([
      expect.objectContaining({
        kind: "unrecorded",
        live: { input: 0.06, output: 0.18, cache_read: 0.015 },
      }),
    ]);
    const ratios = join(fresh(), "spend-ratios.json");
    writeFileSync(ratios, JSON.stringify({ models: {} }));
    await expect(
      priceCheck(config, { ratios, fetchListing: async () => body, env: {} }),
    ).rejects.toThrow(
      /deepseek-v4-flash-0731 at endpoint deepinfra\/fp8: no price is recorded .*live price is input 0.06, output 0.18, cache read 0.015/,
    );
  });

  test.each<[string, FetchListing, RegExp]>([
    [
      "a fetch that throws",
      async () => {
        throw new Error("getaddrinfo ENOTFOUND openrouter.ai");
      },
      /could not be read from https:\/\/openrouter.ai\/api\/v1\/models\/deepseek\/deepseek-v4-pro-0813\/endpoints: getaddrinfo ENOTFOUND/,
    ],
    [
      "a fetch that returns a non-object",
      async () => "<html>",
      /could not be read .*not OpenRouter's endpoint listing/,
    ],
    [
      "a fetch that returns null",
      async () => null,
      /could not be read .*not OpenRouter's endpoint listing/,
    ],
    [
      "a listing with no endpoints array",
      async () => ({ data: { id: "x" } }),
      /not OpenRouter's endpoint listing/,
    ],
    [
      "an endpoint with no readable price",
      async () => ({
        data: {
          endpoints: [{ tag: "wafer/us", pricing: { prompt: "n/a", completion: "0.0000044" } }],
        },
      }),
      /no readable prompt, completion or input_cache_read price/,
    ],
  ])("%s refuses", async (_name, fetchListing, message) => {
    await expect(
      priceCheck(pinnedConfig(), { ratios: RATIOS, fetchListing, env: {} }),
    ).rejects.toThrow(message);
  });
});

/** B3 pinned to M1 at wafer/us, as the spend cap's tests pin it. */
function pinnedConfig() {
  return {
    name: "b3-pinned",
    model: M1,
    cassettes: "unused",
    openrouter_provider: { answer: WAFER, answer_model: M1 },
  };
}

describe("the whole check", () => {
  test("a matching listing passes, printing one line per pin with its three prices; each listing is read once", async () => {
    const urls: string[] = [];
    const lines: string[] = [];
    await priceCheck(
      {
        ...pinnedConfig(),
        judge: { model: M1 },
        openrouter_provider: { answer: WAFER, judge: WAFER },
      },
      {
        ratios: RATIOS,
        fetchListing: async (url) => {
          urls.push(url);
          return matching();
        },
        log: (l) => lines.push(l),
        env: {},
      },
    );
    expect(urls).toEqual([endpointsUrl(M1)]);
    expect(lines).toEqual([
      `price check: ${M1} at endpoint wafer/us matches the recorded price (input 0.111, output 4.44, cache read 0.097 US dollars per million tokens), read from ${endpointsUrl(M1)}`,
    ]);
  });

  test("unpinned, scripted, local and non-OpenRouter models are not checked and read no listing; an unpinned OpenRouter model is named", async () => {
    const lines: string[] = [];
    const never: FetchListing = async () => {
      throw new Error("no listing should be read");
    };
    for (const config of [
      { name: "a", model: "scripted/scripted-1", cassettes: "x" },
      { name: "b", model: "local/qwen", cassettes: "x" },
      { name: "c", model: "openai/gpt-4o", cassettes: "x", judge: { model: "anthropic/x" } },
      { name: "d", model: TERRA, cassettes: "x" },
    ]) {
      await priceCheck(config, {
        ratios: RATIOS,
        fetchListing: never,
        log: (l) => lines.push(l),
        env: {},
      });
    }
    expect(lines).toEqual([
      `price check: ${TERRA} is not pinned to one OpenRouter endpoint, so it has no single price to compare; not checked`,
    ]);
  });

  test("a judge pinned to a changed price refuses even when the answer model matches", async () => {
    const judgeListing = listing("openai/gpt-6.1-terra", [
      { tag: "openai", input: 1.25, output: 5, cache_read: 0.05 },
    ]);
    const config = {
      ...pinnedConfig(),
      judge: { model: TERRA },
      openrouter_provider: { answer: WAFER, answer_model: M1, judge: { only: ["openai"] } },
    };
    await expect(
      priceCheck(config, {
        ratios: RATIOS,
        fetchListing: async (_url, model) => (model === M1 ? matching() : judgeListing),
        env: {},
      }),
    ).rejects.toThrow(
      /gpt-6.1-terra at endpoint openai: the recorded price is input 1, .*live price is input 1.25/,
    );
  });
});

describe("the ENGRAM_PRICE_LISTINGS seam", () => {
  test("names each model's file as the committed snapshots are named", () => {
    expect(listingFile("/l", M1)).toBe(join("/l", "deepseek_deepseek-v4-pro-0813.json"));
    expect(listingFile("/l", "openrouter/google/gemma-4-31b-it:free")).toBe(
      join("/l", "google_gemma-4-31b-it_free.json"),
    );
  });

  test("the default fetcher reads the folder's file instead of the network", async () => {
    const folder = fresh();
    writeFileSync(listingFile(folder, M1), JSON.stringify(matching()));
    const fetch = defaultFetchListing({ [PRICE_LISTINGS_ENV]: folder, VITEST: "true" });
    await expect(fetch(endpointsUrl(M1), M1)).resolves.toEqual(matching());
    await expect(fetch(endpointsUrl(TERRA), TERRA)).rejects.toThrow(/openai_gpt-6.1-terra.json/);
    await expect(
      defaultFetchListing({ [PRICE_LISTINGS_ENV]: "listings", VITEST: "true" })(
        endpointsUrl(M1),
        M1,
      ),
    ).rejects.toThrow(/ENGRAM_PRICE_LISTINGS=listings is not an absolute path/);
  });

  test("the check against a folder names the file it read", async () => {
    const folder = fresh();
    writeFileSync(listingFile(folder, M1), JSON.stringify(matching({ input: 0.999 })));
    await expect(
      priceCheck(pinnedConfig(), {
        ratios: RATIOS,
        env: { [PRICE_LISTINGS_ENV]: folder, VITEST: "true" },
      }),
    ).rejects.toThrow(/live run refused: price check: .*input differs/s);
    const lines: string[] = [];
    writeFileSync(listingFile(folder, M1), JSON.stringify(matching()));
    await priceCheck(pinnedConfig(), {
      ratios: RATIOS,
      env: { [PRICE_LISTINGS_ENV]: folder, VITEST: "true" },
      log: (l) => lines.push(l),
    });
    expect(lines[0]).toContain(`read from ${listingFile(folder, M1)}`);
  });

  test("the network fetcher refuses under ENGRAM_OFFLINE=1 without reaching it", async () => {
    await expect(
      defaultFetchListing({ ENGRAM_OFFLINE: "1" })(endpointsUrl(M1), M1),
    ).rejects.toThrow(/ENGRAM_OFFLINE=1/);
  });
});

describe("make run checks prices before a live run, and only a live run", () => {
  /** The environment with no provider key, never offline, its home a temporary folder. */
  const keyless = (extra: Record<string, string>): NodeJS.ProcessEnv => {
    const keys = JSON.parse(
      readFileSync(join(REPO, "packages/runner/src/model/provider-keys.json"), "utf8"),
    ) as { providers: Record<string, string[]> };
    const names = new Set([
      ...Object.values(keys.providers).flat(),
      "ENGRAM_SPEND_CAP_USD",
      "ENGRAM_SPEND_ROOT",
      PRICE_LISTINGS_ENV,
    ]);
    const out: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) if (!names.has(k)) out[k] = v;
    const home = fresh();
    return { ...out, HOME: home, USERPROFILE: home, ENGRAM_OFFLINE: "0", ...extra };
  };
  const runScript = (args: string[], extra: Record<string, string>) =>
    spawnSync(process.execPath, [join(REPO, "packages/runner/scripts/run.ts"), ...args], {
      env: keyless(extra),
      encoding: "utf8",
    });
  /** B3 pinned to M1 at wafer/us, one item on the fake store, its paths absolute. */
  const pinnedB3 = () => {
    const raw = JSON.parse(readFileSync(B3, "utf8")) as Record<string, unknown>;
    const at = (p: unknown) => resolve(dirname(B3), String(p));
    const path = join(fresh(), "b3-pinned.json");
    writeFileSync(
      path,
      JSON.stringify({
        ...raw,
        items: [(raw.items as string[])[0]],
        store: "fake",
        data: at(raw.data),
        script: at(raw.script),
        cassettes: at(raw.cassettes),
        openrouter_provider: { answer: WAFER, answer_model: M1 },
      }),
    );
    return path;
  };
  /** A listings folder whose M1 listing has wafer/us's input price risen ninefold. */
  const risen = () => {
    const folder = fresh();
    writeFileSync(listingFile(folder, M1), JSON.stringify(matching({ input: 0.999 })));
    return folder;
  };

  test("a changed price refuses a live run, exit 2, before the output folder or the cassettes exist", () => {
    const out = join(fresh(), "out");
    const cassettes = join(fresh(), "cassettes");
    const run = runScript(
      ["--config", pinnedB3(), "--out", out, "--live", "--model", M1, "--cassettes", cassettes],
      { [PRICE_LISTINGS_ENV]: risen(), ENGRAM_SPEND_ROOT: fresh() },
    );
    expect(run.stderr).toMatch(/live run refused: price check:/);
    expect(run.stderr).toMatch(
      /deepseek-v4-pro-0813 at endpoint wafer\/us: the recorded price is input 0.111, output 4.44, cache read 0.097, and the live price is input 0.999/,
    );
    expect(run.status).toBe(2);
    expect(existsSync(out)).toBe(false);
    expect(existsSync(cassettes)).toBe(false);
  }, 60_000);

  test("--live --resume is checked too", () => {
    const out = join(fresh(), "out");
    const run = runScript(
      [
        "--config",
        pinnedB3(),
        "--out",
        out,
        "--live",
        "--resume",
        "--model",
        M1,
        "--cassettes",
        join(fresh(), "c"),
      ],
      { [PRICE_LISTINGS_ENV]: risen(), ENGRAM_SPEND_ROOT: fresh() },
    );
    expect(run.stderr).toMatch(/live run refused: price check:/);
    expect(run.status).toBe(2);
    expect(existsSync(out)).toBe(false);
  }, 60_000);

  test("the subprocesses inherit VITEST from the test runner, so the seam is honoured there", () => {
    expect(process.env.VITEST ?? "").not.toBe("");
    expect(keyless({}).VITEST).toBe(process.env.VITEST);
  });

  test("outside the test runner a live run with ENGRAM_PRICE_LISTINGS set refuses, exit 2, before the output folder exists", () => {
    const folder = fresh();
    writeFileSync(listingFile(folder, M1), JSON.stringify(matching()));
    const out = join(fresh(), "out");
    const run = runScript(
      [
        "--config",
        pinnedB3(),
        "--out",
        out,
        "--live",
        "--model",
        M1,
        "--cassettes",
        join(fresh(), "c"),
      ],
      { [PRICE_LISTINGS_ENV]: folder, VITEST: "", ENGRAM_SPEND_ROOT: fresh() },
    );
    expect(run.stderr).toMatch(
      /ENGRAM_PRICE_LISTINGS is set .* a seam for the runner's tests only/,
    );
    expect(run.status).toBe(2);
    expect(existsSync(out)).toBe(false);
  }, 60_000);

  test("--count never consults the listing", () => {
    const out = join(fresh(), "out");
    const run = runScript(["--config", pinnedB3(), "--out", out, "--count"], {
      [PRICE_LISTINGS_ENV]: risen(),
    });
    expect(run.stdout).not.toMatch(/price check/);
    expect(run.stderr).not.toMatch(/price check/);
    expect(run.status).toBe(0);
  }, 60_000);

  test("--replay never consults the listing", () => {
    const cassettes = join(fresh(), "cassettes");
    mkdirSync(cassettes);
    // A folder with something recorded, so the replay passes its guard and runs; its first call misses.
    writeFileSync(join(cassettes, "unrelated.json"), "{}");
    const run = runScript(
      [
        "--config",
        pinnedB3(),
        "--out",
        join(fresh(), "out"),
        "--replay",
        "--model",
        M1,
        "--cassettes",
        cassettes,
      ],
      { [PRICE_LISTINGS_ENV]: risen() },
    );
    expect(run.stdout).not.toMatch(/price check/);
    expect(run.stderr).not.toMatch(/price check/);
    expect(run.stderr).not.toMatch(/refused/);
    // It got past every pre-run step to its first call, which misses the cassettes.
    expect(run.stderr).toMatch(/no cassette for key/);
  }, 60_000);
});

describe("the seam outside the test runner", () => {
  test("an environment without VITEST refuses ENGRAM_PRICE_LISTINGS; with VITEST it reads the folder", async () => {
    const folder = fresh();
    writeFileSync(listingFile(folder, M1), JSON.stringify(matching()));
    for (const env of [
      { [PRICE_LISTINGS_ENV]: folder },
      { [PRICE_LISTINGS_ENV]: folder, VITEST: "" },
    ]) {
      expect(() => listingsFolder(env)).toThrow(PriceCheckRefused);
      expect(() => defaultFetchListing(env)).toThrow(/a seam for the runner's tests only/);
      // Refused whether or not the run has a pin.
      await expect(
        priceCheck(
          { name: "s", model: "scripted/scripted-1", cassettes: "x" },
          { ratios: RATIOS, env },
        ),
      ).rejects.toThrow(/live run refused: price check: ENGRAM_PRICE_LISTINGS is set/);
    }
    expect(listingsFolder({ [PRICE_LISTINGS_ENV]: folder, VITEST: "true" })).toBe(folder);
    expect(listingsFolder({ VITEST: "true" })).toBeUndefined();
    await expect(
      priceCheck(pinnedConfig(), {
        ratios: RATIOS,
        env: { [PRICE_LISTINGS_ENV]: folder, VITEST: "true" },
      }),
    ).resolves.toBeInstanceOf(PriceWatch);
  });

  test("the network fetcher names a generic client, not the project", () => {
    expect(USER_AGENT).toBe("generic-client/1.0");
  });
});

describe("the other pricing keys", () => {
  /** M1's listing with wafer/us's pricing changed by `f`. */
  const mutated = (f: (pricing: Record<string, unknown>) => void) => {
    const body = matching() as {
      data: { endpoints: { tag: string; pricing: Record<string, unknown> }[] };
    };
    const wafer = body.data.endpoints.find((e) => e.tag === "wafer/us");
    if (wafer) f(wafer.pricing);
    return body;
  };

  test("the normaliser keeps every key but the three rates, as served, and leaves out zero values", () => {
    expect(
      otherPricing({
        prompt: "0.000001",
        completion: "0.000005",
        input_cache_read: "0.00000005",
        web_search: "0.01",
        input_cache_write: "0.00000125",
        discount: 0,
        request: "0",
        image: "",
        internal_reasoning: "0.0",
        audio: [],
        overrides: [{ min_prompt_tokens: 272000, prompt: "0.000002" }],
        unknown_key: { nested: [1, "2"] },
      }),
    ).toEqual({
      web_search: "0.01",
      input_cache_write: "0.00000125",
      overrides: [{ min_prompt_tokens: 272000, prompt: "0.000002" }],
      unknown_key: { nested: [1, "2"] },
    });
    expect(otherPricing(undefined)).toEqual({});
    expect(otherPricing(["x"])).toEqual({});
  });

  test.each<[string, (p: Record<string, unknown>) => void, RegExp]>([
    [
      "a request fee",
      (p) => {
        p.request = "0.01";
      },
      /pricing key request: recorded absent, live "0.01"/,
    ],
    [
      "a discount of 0.5",
      (p) => {
        p.discount = 0.5;
      },
      /pricing key discount: recorded absent, live 0.5/,
    ],
    [
      "a cache-write price",
      (p) => {
        p.input_cache_write = "0.0000001";
      },
      /pricing key input_cache_write: recorded absent, live "0.0000001"/,
    ],
    [
      "an unknown key",
      (p) => {
        p.video = "0.002";
      },
      /pricing key video: recorded absent, live "0.002"/,
    ],
  ])(
    "%s appearing on a pinned endpoint refuses, naming the key",
    async (_name, change, message) => {
      const body = mutated(change);
      const problem = comparePrice(PIN, REC, ok(body), "u");
      expect(problem).toMatchObject({ kind: "changed" });
      await expect(
        priceCheck(pinnedConfig(), { ratios: RATIOS, fetchListing: async () => body, env: {} }),
      ).rejects.toThrow(message);
      // The rates themselves are as recorded, and the line says so.
      expect(problemLine(problem as PriceProblem)).toMatch(
        /the price is input 0.111, output 4.44, cache read 0.097 as recorded/,
      );
    },
  );

  test("discount 0, a zero request fee and an empty overrides array pass", () => {
    const body = mutated((p) => {
      p.discount = 0;
      p.request = "0";
      p.overrides = [];
    });
    expect(comparePrice(PIN, REC, ok(body), "u")).toBeUndefined();
  });

  test("a recorded key that changed, or vanished, refuses with both values; the recorded keys present as recorded pass", () => {
    const rec = { price: RECORDED, pricing_other: { web_search: "0.01" } };
    expect(
      comparePrice(
        PIN,
        rec,
        ok(
          mutated((p) => {
            p.web_search = "0.01";
          }),
        ),
        "u",
      ),
    ).toBeUndefined();
    const raised = comparePrice(
      PIN,
      rec,
      ok(
        mutated((p) => {
          p.web_search = "0.02";
        }),
      ),
      "u",
    );
    expect(problemLine(raised as PriceProblem)).toMatch(
      /pricing key web_search: recorded "0.01", live "0.02"/,
    );
    const gone = comparePrice(PIN, rec, ok(matching()), "u");
    expect(problemLine(gone as PriceProblem)).toMatch(
      /pricing key web_search: recorded "0.01", live absent/,
    );
    expect(otherDifferences({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toEqual([]);
    expect(otherDifferences({ a: [1, { b: 2 }] }, { a: [1, { b: 3 }] })).toHaveLength(1);
  });

  test("a rate and a key changed together are both named", () => {
    const body = mutated((p) => {
      p.prompt = "0.000000999";
      p.request = "0.01";
    });
    const problem = comparePrice(PIN, REC, ok(body), "u") as PriceProblem;
    expect(problemLine(problem)).toMatch(
      /input differs\); pricing key request: recorded absent, live "0.01"/,
    );
  });

  test("the probes' rate edge cases: a negative price is unreadable, a price served as a number reads as its string, any difference within 12 significant digits refuses, a dropped cache-read price reads 0", () => {
    const at = (f: (p: Record<string, unknown>) => void) =>
      comparePrice(PIN, REC, ok(mutated(f)), "u");
    expect(at((p) => Object.assign(p, { prompt: "-1" }))).toMatchObject({ kind: "unread" });
    expect(at((p) => Object.assign(p, { prompt: 1.11e-7 }))).toBeUndefined();
    expect(at((p) => Object.assign(p, { prompt: "0.000000111000000001" }))).toMatchObject({
      kind: "changed",
      live: { input: 0.111000000001 },
    });
    expect(at((p) => delete p.input_cache_read)).toMatchObject({
      kind: "changed",
      live: { cache_read: 0 },
    });
  });
});

describe("overrides", () => {
  const TIER = { min_prompt_tokens: 272000, prompt: "0.000002", completion: "0.0000075" };
  const WINDOW = { utc_start: 0, utc_end: 1400, prompt: "0.000001122", completion: "0.000003366" };
  const DAYS = { utc_days: ["saturday", "sunday"], prompt: "0.00000066" };
  const withOverrides = (overrides: unknown[]) => {
    const body = matching() as {
      data: { endpoints: { tag: string; pricing: Record<string, unknown> }[] };
    };
    const wafer = body.data.endpoints.find((e) => e.tag === "wafer/us");
    if (wafer) wafer.pricing.overrides = overrides;
    return body;
  };

  test("a recorded prompt-size tier passes, with a line naming its threshold and what the cap counts", async () => {
    const recorded: RecordedPrices = {
      models: {
        [M1]: {
          endpoints: { "wafer/us": { price: RECORDED, pricing_other: { overrides: [TIER] } } },
        },
      },
    };
    const result = await checkPrices([PIN], recorded, async () => withOverrides([TIER]));
    expect(result.problems).toEqual([]);
    expect(result.matched[0]?.tiers).toEqual([272000]);
    const line = tierLine({ ...PIN, tiers: [272000] });
    expect(line).toMatch(/prompt-size price tier from 272,000 prompt tokens/);
    expect(line).toMatch(
      /converts every call at the base price, so a call whose prompt reaches that threshold would be billed above what the cap counts/,
    );
    expect(line).toMatch(/about 5,700 input tokens .*h1-check-runs-cost.json/);
    expect(line).not.toMatch(/time-of-day/);
  });

  test("the whole check prints the tier line after the pin's line", async () => {
    const ratios = join(fresh(), "spend-ratios.json");
    const file = JSON.parse(readFileSync(RATIOS, "utf8")) as RecordedPrices;
    const wafer = file.models[M1]?.endpoints["wafer/us"];
    if (wafer) wafer.pricing_other = { overrides: [TIER] };
    writeFileSync(ratios, JSON.stringify(file));
    const lines: string[] = [];
    await priceCheck(pinnedConfig(), {
      ratios,
      fetchListing: async () => withOverrides([TIER]),
      log: (l) => lines.push(l),
      env: {},
    });
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/tier from 272,000 prompt tokens/);
  });

  test("an unrecorded tier refuses as a changed key", () => {
    expect(
      problemLine(comparePrice(PIN, REC, ok(withOverrides([TIER])), "u") as PriceProblem),
    ).toMatch(/pricing key overrides: recorded absent, live \[\{"min_prompt_tokens":272000/);
  });

  test.each([
    ["a time window", WINDOW],
    ["a weekend window", DAYS],
  ])(
    "%s refuses even when recorded: the cap converts every call at one price",
    async (_name, window) => {
      const recorded = { price: RECORDED, pricing_other: { overrides: [TIER, window] } };
      const problem = comparePrice(PIN, recorded, ok(withOverrides([TIER, window])), "u");
      expect(problem).toMatchObject({ kind: "overrides", overrides: [window] });
      expect(problemLine(problem as PriceProblem)).toMatch(
        /prices this endpoint by time window \(overrides with utc_start, utc_end or utc_days\).*converts every call at one price/,
      );
    },
  );

  test("an override of an unknown kind refuses", () => {
    const odd = { min_completion_tokens: 10, prompt: "0.000001" };
    const problem = comparePrice(
      PIN,
      { price: RECORDED, pricing_other: { overrides: [odd] } },
      ok(withOverrides([odd])),
      "u",
    );
    expect(problemLine(problem as PriceProblem)).toMatch(
      /price overrides of a kind the check does not know/,
    );
  });

  test("the committed listings' overrides: OpenAI's are tiers, DeepSeek's own endpoint has time windows", () => {
    const read = (f: string) =>
      JSON.parse(
        readFileSync(join(REPO, "research/configs/openrouter-endpoints", f), "utf8"),
      ) as unknown;
    const terra = listedEndpoint(read("2026-12-01/openai_gpt-6.1-terra.json"), "openai");
    expect(terra.found && tierThresholds(terra.other)).toEqual([272000]);
    const deepseek = read("2026-12-01/deepseek_deepseek-v4-pro-0813.json");
    const own = listedEndpoint(deepseek, "deepseek");
    expect(own.found && own.other.overrides).toBeDefined();
    const record = own.found ? { price: own.price, pricing_other: own.other } : undefined;
    expect(comparePrice({ model: M1, tag: "deepseek" }, record, ok(deepseek), "u")).toMatchObject({
      kind: "overrides",
    });
  });
});
