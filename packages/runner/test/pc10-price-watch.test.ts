// Card PC10, the mid-run price check: a live session run checks each pinned
// endpoint's listed pricing again before a session once an interval has
// passed since the last check (the start check the first), and a change
// stops the run as the spend cap does: its rows kept, summary.json's
// `stopped` naming it, and a resume refused by its start check until the
// record is updated. A fake clock and a fake listing reader; pi-ai's faux
// provider answers. Nothing here reaches the network.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { type Condition, readRunnerConfig } from "../src/config.ts";
import { RunJournal, runFingerprint } from "../src/journal.ts";
import { liveConfig, liveOptions } from "../src/live.ts";
import {
  type FetchListing,
  listingFile,
  PRICE_LISTINGS_ENV,
  PriceCheckRefused,
  PriceWatch,
  priceCheck,
  RECHECK_MS,
  type RecordedPrices,
} from "../src/price-check.ts";
import { EVENTS_FILE, runConfig } from "../src/run.ts";
import { RATIOS_FILE } from "../src/spend-cap.ts";
import { FAUX_MODEL, fauxLive } from "./live-fakes.ts";
import { B3 } from "./paths.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const RATIOS = join(REPO, RATIOS_FILE);
const M1 = "openrouter/deepseek/deepseek-v4-pro-0813";
const PIN = { model: M1, tag: "wafer/us" };
const RECORDED = { input: 0.111, output: 4.44, cache_read: 0.097 };
const recorded: RecordedPrices = {
  models: { [M1]: { endpoints: { "wafer/us": { price: RECORDED } } } },
};
const b3 = readRunnerConfig(B3);
const one = { ...b3, items: [b3.items[1] as string], store: "fake" as const };

const temp: string[] = [];
const fresh = () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-pc10-watch-"));
  temp.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of temp) rmSync(dir, { recursive: true, force: true });
});

const perToken = (r: number) => String(Number((r / 1e6).toPrecision(12)));
/** M1's listing with wafer/us at `price`. */
const listing = (price: typeof RECORDED) => ({
  data: {
    id: "deepseek/deepseek-v4-pro-0813",
    endpoints: [
      {
        tag: "wafer/us",
        pricing: {
          prompt: perToken(price.input),
          completion: perToken(price.output),
          input_cache_read: perToken(price.cache_read),
          discount: 0,
        },
      },
    ],
  },
});
const RISEN = { ...RECORDED, input: 0.999 };

/** A fake listing reader serving `bodies` in turn (the last one again once they run out), counting its reads. */
const served = (...bodies: unknown[]) => {
  const state = { reads: 0 };
  const fetch: FetchListing = async () => bodies[Math.min(state.reads++, bodies.length - 1)];
  return { fetch, state };
};

describe("the watch", () => {
  test("no check before the interval has passed since the start check; one after, and the next an interval after that", async () => {
    let now = 1_000;
    const { fetch, state } = served(listing(RECORDED));
    const lines: string[] = [];
    const watch = new PriceWatch({
      pins: [PIN],
      recorded,
      fetchListing: fetch,
      clock: () => now,
      log: (l) => lines.push(l),
    });
    now += RECHECK_MS - 1;
    await expect(watch.check()).resolves.toBeUndefined();
    expect(state.reads).toBe(0);
    now += 1;
    await expect(watch.check()).resolves.toBeUndefined();
    expect(state.reads).toBe(1);
    expect(lines).toEqual([
      `price check: 1 pinned endpoint checked again at ${new Date(now).toISOString()}, as recorded`,
    ]);
    now += RECHECK_MS / 2;
    await watch.check();
    expect(state.reads).toBe(1);
    now += RECHECK_MS / 2;
    await watch.check();
    expect(state.reads).toBe(2);
  });

  test("a changed price found by a due check is a stop naming model, endpoint, recorded and live price", async () => {
    let now = 0;
    const { fetch } = served(listing(RISEN));
    const watch = new PriceWatch({
      pins: [PIN],
      recorded,
      fetchListing: fetch,
      clock: () => now,
      interval: 10,
    });
    now = 10;
    await expect(watch.check()).resolves.toEqual({
      reason: "price changed",
      problems: [
        `${M1} at endpoint wafer/us: the recorded price is input 0.111, output 4.44, cache read 0.097, and the live price is input 0.999, output 4.44, cache read 0.097 (input differs)`,
      ],
      checked_at: new Date(10).toISOString(),
    });
  });

  test("an unreadable listing at a due check stops the run too", async () => {
    let now = 0;
    const watch = new PriceWatch({
      pins: [PIN],
      recorded,
      fetchListing: async () => {
        throw new Error("HTTP 503 Service Unavailable");
      },
      clock: () => now,
      interval: 10,
    });
    now = 10;
    await expect(watch.check()).resolves.toMatchObject({
      reason: "price changed",
      problems: [expect.stringMatching(/could not be read .*HTTP 503/)],
    });
  });

  test("the start check returns the watch, its check counted as the first; a run with no pin has none", async () => {
    let now = 5;
    const { fetch, state } = served(listing(RECORDED));
    const config = {
      name: "pinned",
      model: M1,
      cassettes: "x",
      openrouter_provider: {
        answer: { order: ["wafer/us"], allow_fallbacks: false },
        answer_model: M1,
      },
    };
    const watch = await priceCheck(config, {
      ratios: RATIOS,
      fetchListing: fetch,
      clock: () => now,
      interval: 100,
      env: {},
    });
    expect(watch).toBeInstanceOf(PriceWatch);
    expect(watch?.pins).toEqual([PIN]);
    expect(state.reads).toBe(1);
    now = 104;
    await watch?.check();
    expect(state.reads).toBe(1);
    now = 105;
    await watch?.check();
    expect(state.reads).toBe(2);
    await expect(
      priceCheck(
        { name: "s", model: "scripted/scripted-1", cassettes: "x" },
        { ratios: RATIOS, env: {} },
      ),
    ).resolves.toBeUndefined();
  });
});

describe("the check before each session", () => {
  const journalFor = (
    dir: string,
    config: { name: string; [k: string]: unknown },
    prices: PriceWatch | undefined,
    resume = false,
  ) =>
    RunJournal.open(dir, {
      identity: { config: config.name, fingerprint: runFingerprint(config) },
      resume,
      sidecar: EVENTS_FILE,
      ...(prices ? { prices } : {}),
    });

  test("a price change found mid-run stops before the next session, keeping the earlier rows; the resume's start check refuses until the record is updated, and then the run goes on", async () => {
    const config = liveConfig(
      { ...one, conditions: ["C2", "C3", "C5"] as Condition[] },
      { model: FAUX_MODEL, repo: REPO, cassettes: join(fresh(), "cassettes"), env: {} },
    );
    const dir = join(fresh(), "run-live");
    const provider = fauxLive({ cost: 0.01 });
    // The clock moves an hour with each finished session. Before session 1
    // no check is due; before session 2 the listing is as recorded; before
    // session 3 wafer/us's input price has risen ninefold.
    let now = 0;
    const { fetch, state } = served(listing(RECORDED), listing(RISEN));
    const watch = new PriceWatch({
      pins: [PIN],
      recorded,
      fetchListing: fetch,
      clock: () => now,
    });
    const journal = journalFor(dir, config, watch);
    const stopped = await runConfig(config, {
      ...liveOptions(config, provider.models, {}),
      journal,
      onRow: () => {
        now += RECHECK_MS;
      },
    });
    journal.close();
    expect(state.reads).toBe(2);
    expect(stopped.sessions).toBe(2);
    expect(stopped.stopped).toEqual({
      reason: "price changed",
      problems: [
        expect.stringMatching(
          /wafer\/us: the recorded price is input 0.111, .*live price is input 0.999/,
        ),
      ],
      checked_at: new Date(2 * RECHECK_MS).toISOString(),
    });
    // The third session made no call: two sessions of two calls each.
    expect(provider.state.calls).toBe(4);
    const read = (file: string) => readFileSync(join(dir, file), "utf8");
    expect(read("results.jsonl").trim().split("\n")).toHaveLength(2);
    expect(JSON.parse(read("summary.json")).stopped).toEqual(stopped.stopped);

    // RESUME=1 runs the start check first, which refuses on the changed price.
    const pinned = {
      name: config.name,
      model: M1,
      cassettes: "x",
      openrouter_provider: {
        answer: { order: ["wafer/us"], allow_fallbacks: false },
        answer_model: M1,
      },
    };
    const folder = fresh();
    writeFileSync(listingFile(folder, M1), JSON.stringify(listing(RISEN)));
    await expect(
      priceCheck(pinned, {
        ratios: RATIOS,
        env: { [PRICE_LISTINGS_ENV]: folder, VITEST: "true" },
      }),
    ).rejects.toThrow(PriceCheckRefused);

    // With the record updated (the listing back at the recorded price here),
    // the resume finishes the third session only.
    const again = new PriceWatch({
      pins: [PIN],
      recorded,
      fetchListing: served(listing(RECORDED)).fetch,
      clock: () => now,
    });
    const resumed = journalFor(dir, config, again, true);
    const done = await runConfig(config, {
      ...liveOptions(config, provider.models, {}),
      journal: resumed,
    });
    resumed.close();
    expect(done.stopped).toBeUndefined();
    expect(done.sessions).toBe(3);
    expect(read("results.jsonl").trim().split("\n")).toHaveLength(3);
  }, 60_000);
});
