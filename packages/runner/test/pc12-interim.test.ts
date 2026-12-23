// Card PC12: the interim runs on free endpoints, a registered class of their
// own. A zero-dollar cap refuses a priced call before it is sent and lets a
// free one through; an interim config refuses a priced endpoint and a
// registered or pilot config refuses a free one; the interim configs are
// written from the registered ones and equal them but for model, endpoint,
// items and seeds; the first ten sessions are held for a go or no-go check;
// the day's request budget stops a run, resumable; and `make interim`
// refuses with a clear message when no key is set and under
// ENGRAM_OFFLINE=1. Fakes, saved listings and temporary spend roots stand in
// for OpenRouter: nothing here reaches the network, and every spawned run has
// no provider key. Several tests try to make a paid call possible and must
// fail to.
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Api, Context, Model } from "@earendil-works/pi-ai";
import type { UsageRecord } from "@engram/model";
import { afterAll, describe, expect, test } from "vitest";
import type { LiveModels } from "../src/answers.ts";
import { readRunnerConfig } from "../src/config.ts";
import {
  classRefusal,
  comparable,
  FREE_CAP,
  freeOnly,
  GO_FILE,
  generateInterim,
  goStatus,
  InterimWatch,
  interimConfig,
  isFreeModel,
  isInterim,
  nextUtcMidnight,
  PricedCallRefused,
  RequestMeter,
  readFreeEndpoints,
  readManifest,
  requestsOn,
  setGo,
  zeroCost,
} from "../src/interim.ts";
import { LiveRunRefused, liveConfig, liveOptions } from "../src/live.ts";
import { checkPrices, recordedEndpointFor } from "../src/price-check.ts";
import {
  ANY,
  CAP_ENV,
  capSetting,
  RATIOS_FILE,
  RatiosFile,
  readRatios,
  SpendCap,
  SpendCapRefused,
} from "../src/spend-cap.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const GEMMA = "openrouter/google/gemma-4-31b-it:free";
const SUPER_VL = "openrouter/nvidia/nemotron-3.5-super-vl:free";
const PAID_GEMMA = "openrouter/google/gemma-4-31b-it";
const M1 = "openrouter/qwen/qwen4-35b-a3b";
const JUDGE = "openrouter/deepseek/deepseek-v4.1-flash-1017";
const INTERIM = join(REPO, "research/configs/interim");

const temps: string[] = [];
const fresh = () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-pc12-"));
  temps.push(dir);
  return dir;
};
afterAll(() => {
  for (const d of temps) rmSync(d, { recursive: true, force: true });
});

const usage = (model: string, hit = false): UsageRecord => ({
  key: `k-${Math.random()}`,
  model,
  hit,
  input_tokens: 100,
  output_tokens: 50,
  cost_usd: 0,
});

describe("the zero-dollar cap", () => {
  const ratios = readRatios(join(REPO, RATIOS_FILE));

  test("a config's spend_cap_usd of 0 is the cap, under a higher ENGRAM_SPEND_CAP_USD too", () => {
    expect(capSetting({ spend_cap_usd: 0 }, {})).toEqual({ usd: 0, source: "spend_cap_usd" });
    expect(capSetting({ spend_cap_usd: 0 }, { [CAP_ENV]: "70.21" })).toEqual({
      usd: 0,
      source: "spend_cap_usd",
    });
  });

  test("an interim config parses with the free-only cap", () => {
    const config = readRunnerConfig(join(INTERIM, "interim-h1-gatemem.json"));
    expect(config.spend_cap_usd).toBe(FREE_CAP);
  });

  test("lets a free model through, billing 0, and never sums the root's paid spend", () => {
    const root = fresh();
    // Another run's paid ledger: 50 billed dollars, which a positive cap of 0 would trip on.
    writeFileSync(
      join(root, "paid.jsonl"),
      `${JSON.stringify({ config: "pilot-h1-gatemem", host: "h", dir: "/x", model: M1, endpoint: "primeintellect/flex", key: "a", input_tokens: 1, output_tokens: 1, cost_usd: 50, billed_usd: 50, at: "2026-12-27T10:00:00.000Z" })}\n`,
    );
    const cap = SpendCap.open({
      cap: { usd: 0, source: "spend_cap_usd" },
      root,
      config: "interim-h1-gatemem",
      dir: fresh(),
      models: [{ model: GEMMA }, { model: SUPER_VL }],
      ratios,
      now: () => new Date("2026-12-27T12:00:00.000Z"),
    });
    // Before the first session, as a run checks; then two calls, as the journal records them.
    expect(cap.check([])).toBeUndefined();
    const ledger = [usage(GEMMA), usage(SUPER_VL)];
    for (const u of ledger) cap.record(u);
    expect(cap.check(ledger)).toBeUndefined();
    cap.close();
    const lines = readFileSync(cap.file, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(lines.map((l) => l.billed_usd)).toEqual([0, 0]);
    expect(lines.map((l) => l.at)).toEqual([
      "2026-12-27T12:00:00.000Z",
      "2026-12-27T12:00:00.000Z",
    ]);
  });

  test.each([
    ["M1 on its paid endpoint", M1],
    ["the registered judge", JUDGE],
    ["Gemma 4 31B's paid id", PAID_GEMMA],
  ])("refuses %s before anything is written", (_name, model) => {
    const root = fresh();
    expect(() =>
      SpendCap.open({
        cap: { usd: 0, source: "spend_cap_usd" },
        root,
        config: "interim-h1-gatemem",
        dir: fresh(),
        models: [{ model }],
        ratios,
      }),
    ).toThrow(SpendCapRefused);
  });

  test("refuses a free id recorded with a price above zero", () => {
    const priced = new Map(ratios);
    priced.set(
      GEMMA,
      new Map([
        [
          ANY,
          {
            catalogue: { input: 1, output: 1, cache_read: 0 },
            ratio: { input: 1, output: 1, cache_read: 0 },
          },
        ],
      ]),
    );
    expect(() =>
      SpendCap.open({
        cap: { usd: 0, source: "spend_cap_usd" },
        root: fresh(),
        config: "interim-x",
        dir: fresh(),
        models: [{ model: GEMMA }],
        ratios: priced,
      }),
    ).toThrow(/free-only cap/);
  });
});

describe("the per-call guard: a priced call is refused before it is sent", () => {
  const model = (id: string, cost: Partial<Model<Api>["cost"]> = {}) =>
    ({
      provider: "openrouter",
      id,
      api: "openai-completions",
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, ...cost },
    }) as unknown as Model<Api>;
  const inner = () => {
    const sent: string[] = [];
    const live: LiveModels = {
      getModel: (_p, id) => model(id),
      completeSimple: async (m) => {
        sent.push(m.id);
        return { role: "assistant", content: [], stopReason: "stop" } as never;
      },
    };
    return { live, sent };
  };
  const context = { messages: [] } as unknown as Context;
  const allowed = new Set([GEMMA, SUPER_VL]);

  test("a declared free model with zero cost goes through", async () => {
    const { live, sent } = inner();
    await freeOnly(live, allowed).completeSimple(model("google/gemma-4-31b-it:free"), context);
    expect(sent).toEqual(["google/gemma-4-31b-it:free"]);
  });

  test.each([
    [
      "a priced model",
      model("qwen/qwen4-35b-a3b", { input: 0.03 }),
      /not declared|did not declare/,
    ],
    ["an undeclared free model", model("nvidia/nemotron-3.5-lightning:free"), /did not declare/],
    [
      "a declared free id priced above zero",
      model("google/gemma-4-31b-it:free", { output: 0.34 }),
      /prices above zero/,
    ],
  ])("%s never reaches the inner provider", async (_name, m, message) => {
    const { live, sent } = inner();
    const guarded = freeOnly(live, new Set([...allowed, `openrouter/qwen/qwen4-35b-a3b`]));
    const call = freeOnly(live, allowed);
    await expect(call.completeSimple(m, context)).rejects.toThrow(PricedCallRefused);
    await expect(call.completeSimple(m, context)).rejects.toThrow(message);
    if (m.id === "qwen/qwen4-35b-a3b") {
      // Declaring it does not let it through: it is not a free id.
      await expect(guarded.completeSimple(m, context)).rejects.toThrow(/not a free model/);
    }
    expect(sent).toEqual([]);
  });

  test("zeroCost reads every rate and every tier", () => {
    expect(zeroCost({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })).toBe(true);
    expect(zeroCost({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0.1 })).toBe(false);
    expect(
      zeroCost({
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        tiers: [{ inputTokensAbove: 1000, input: 1, output: 0, cacheRead: 0, cacheWrite: 0 }],
      } as never),
    ).toBe(false);
    expect(zeroCost(undefined)).toBe(false);
  });

  test("liveOptions of an interim config guards every call it makes", async () => {
    const config = readRunnerConfig(join(INTERIM, "interim-h1-gatemem.json"));
    const { live, sent } = inner();
    // Without its request meter an interim run does not start (card PC12's review).
    expect(() => liveOptions({ ...config, cassettes: fresh() }, live, {})).toThrow(/request meter/);
    const meter = new RequestMeter({ dir: fresh(), config: config.name });
    const options = liveOptions({ ...config, cassettes: fresh() }, live, {}, meter);
    const guarded = options.live as LiveModels;
    await expect(
      guarded.completeSimple(model("qwen/qwen4-35b-a3b", { input: 0.03 }), context),
    ).rejects.toThrow(PricedCallRefused);
    await guarded.completeSimple(model("google/gemma-4-31b-it:free"), context);
    await guarded.completeSimple(model("nvidia/nemotron-3.5-super-vl:free"), context);
    expect(sent).toEqual(["google/gemma-4-31b-it:free", "nvidia/nemotron-3.5-super-vl:free"]);
  });
});

describe("the class: interim configs call free endpoints only, and nothing registered does", () => {
  const interim = () => readRunnerConfig(join(INTERIM, "interim-h1-gatemem.json"));
  const pilot = () => readRunnerConfig(join(REPO, "research/configs/pilot-h1-gatemem.json"));

  test("names the class by the config's name", () => {
    expect(isInterim(interim())).toBe(true);
    expect(isInterim(pilot())).toBe(false);
    expect(isFreeModel(GEMMA)).toBe(true);
    expect(isFreeModel(PAID_GEMMA)).toBe(false);
    expect(isFreeModel("google/gemma-4-31b-it:free")).toBe(false);
  });

  test("an interim config edited to a priced model is refused live", () => {
    const config = { ...interim(), model: M1 };
    expect(() => liveConfig(config, { model: M1, repo: REPO, env: {} })).toThrow(
      /calls a priced model/,
    );
  });

  test("an interim config edited to the registered judge is refused live", () => {
    const base = interim();
    const config = { ...base, judge: { ...(base.judge as object), model: JUDGE } } as typeof base;
    expect(() => liveConfig(config, { model: GEMMA, repo: REPO, env: {} })).toThrow(
      /judge openrouter\/deepseek/,
    );
  });

  test("an interim config without the free-only cap is refused live", () => {
    const { spend_cap_usd: _cap, ...rest } = interim();
    expect(() => liveConfig(rest, { model: GEMMA, repo: REPO, env: {} })).toThrow(
      /spend_cap_usd 0/,
    );
    expect(() =>
      liveConfig({ ...rest, spend_cap_usd: 21.3 }, { model: GEMMA, repo: REPO, env: {} }),
    ).toThrow(/spend_cap_usd 0/);
  });

  test("no model judges its own replies", () => {
    const base = interim();
    const config = { ...base, judge: { ...(base.judge as object), model: GEMMA } } as typeof base;
    expect(() => liveConfig(config, { model: GEMMA, repo: REPO, env: {} })).toThrow(
      /judge its own replies/,
    );
  });

  test("a pilot config refuses a free endpoint, answer or judge", () => {
    const p = pilot();
    const answer = {
      ...p,
      openrouter_provider: { ...p.openrouter_provider, answer_model: GEMMA },
    } as typeof p;
    expect(() => liveConfig(answer, { model: GEMMA, repo: REPO, env: {} })).toThrow(
      /not an interim config, and it would call a free endpoint/,
    );
    const judged = { ...p, judge: { ...(p.judge as object), model: SUPER_VL } } as typeof p;
    expect(() => liveConfig(judged, { model: M1, repo: REPO, env: {} })).toThrow(
      /free endpoint: judge/,
    );
  });

  test("a registered config refuses the free-only cap", () => {
    const p = pilot();
    expect(() =>
      liveConfig({ ...p, spend_cap_usd: 0 }, { model: M1, repo: REPO, env: {} }),
    ).toThrow(/not an interim config/);
  });

  test("an interim lint run is refused live: its runner is not journaled", () => {
    expect(
      classRefusal({ name: "interim-h3", kind: "experiment", benchmark: "fault-set" }, [
        { role: "answer", model: GEMMA },
      ]),
    ).toMatch(/not journaled/);
  });

  test("an interim config under ENGRAM_OFFLINE=1 is refused like any live run", () => {
    expect(() =>
      liveConfig(interim(), { model: GEMMA, repo: REPO, env: { ENGRAM_OFFLINE: "1" } }),
    ).toThrow(LiveRunRefused);
  });
});

describe("the interim configs are written from the registered ones", () => {
  const manifest = readManifest(REPO);
  const free = readFreeEndpoints(REPO);

  test("every committed interim config and suite is the generator's, byte for byte", () => {
    const files = generateInterim(REPO);
    expect(files.length).toBe(manifest.runs.length + manifest.suites.length);
    for (const f of files) expect(f.current, f.path).toBe(true);
  });

  test.each(manifest.runs.map((r) => [r.config, r] as const))(
    "%s equals its registered config but for model, endpoint, items and seeds",
    (_name, run) => {
      const fromFile = join(REPO, run.from);
      const toFile = join(INTERIM, run.config);
      const registered = JSON.parse(readFileSync(fromFile, "utf8")) as Record<string, unknown>;
      const written = JSON.parse(readFileSync(toFile, "utf8")) as Record<string, unknown>;
      expect(comparable(written, toFile)).toEqual(comparable(registered, fromFile));
      const key = Array.isArray(registered.questions) ? "questions" : "items";
      // The first n of the registered config's items, which are card PC11's draw in draw order.
      expect(written[key]).toEqual((registered[key] as string[]).slice(0, run.items));
      expect(written.seeds).toEqual([1]);
      expect(written.name).toBe(run.config.replace(/\.json$/, ""));
      const answer = free.models[run.answer]?.model;
      expect(written.model).toBe(answer);
      const judge = (written.judge as { model?: string } | undefined)?.model;
      expect(judge).toBe(run.judge === null ? undefined : free.models[run.judge]?.model);
      expect(judge).not.toBe(answer);
      for (const m of [answer, judge]) if (m !== undefined) expect(isFreeModel(m)).toBe(true);
      // Card PC15: a guard config's arms run on the manifest's free guard model, and nothing else moves.
      const guards = (written.guards ?? []) as { model: string }[];
      expect(guards.length > 0).toBe(run.guard !== undefined);
      for (const g of guards) {
        expect(g.model).toBe(free.models[run.guard as string]?.model);
        expect(isFreeModel(g.model)).toBe(true);
        expect(g.model).not.toBe(answer);
      }
    },
  );

  test("the draws are card PC11's: each registered config's items are its pilot's drawn order", () => {
    const design = JSON.parse(
      readFileSync(join(REPO, "research/results/h1-pilot-design.json"), "utf8"),
    ) as { pilots: Record<string, { drawn: Record<string, string[]> }> };
    const h1 = JSON.parse(readFileSync(join(INTERIM, "interim-h1-gatemem.json"), "utf8")) as {
      items: string[];
    };
    expect(h1.items).toEqual(design.pilots.H1?.drawn.gatemem?.slice(0, 100));
    const h2 = JSON.parse(readFileSync(join(INTERIM, "interim-h2-medium.json"), "utf8")) as {
      items: string[];
    };
    expect(h2.items).toEqual(design.pilots.H2?.drawn.longmemeval?.slice(0, 100));
  });

  test("H4's Gemma 4 31B column replays the 67 sessions it shares with H1's interim run", () => {
    const h1 = new Set(
      (
        JSON.parse(readFileSync(join(INTERIM, "interim-h1-gatemem.json"), "utf8")) as {
          items: string[];
        }
      ).items,
    );
    const h4 = (
      JSON.parse(readFileSync(join(INTERIM, "interim-h4-gemma-4-31b.json"), "utf8")) as {
        items: string[];
      }
    ).items;
    const shared = h4.filter((i) => h1.has(i)).length;
    expect(shared).toBe(67);
    const run = manifest.runs.find((r) => r.config === "interim-h4-gemma-4-31b.json");
    expect(run?.answers_from).toBe("interim-h1-gatemem");
    expect(run?.new_sessions).toBe(100 - shared);
  });

  test("E1's Gemma 4 31B column replays the 67 C4 sessions it shares with H1's interim run", () => {
    const read = (name: string) =>
      JSON.parse(readFileSync(join(INTERIM, name), "utf8")) as {
        items: string[];
        conditions: string[];
      };
    const h1 = read("interim-h1-gatemem.json");
    const e1 = read("interim-e1-gemma-4-31b.json");
    expect(h1.conditions).toContain("C4");
    expect(e1.conditions).toEqual(["C4"]);
    // E1's interim items are H4's: the first 100 of H4's draw.
    expect(e1.items).toEqual(read("interim-h4-gemma-4-31b.json").items);
    const shared = e1.items.filter((i) => h1.items.includes(i)).length;
    expect(shared).toBe(67);
    const run = manifest.runs.find((r) => r.config === "interim-e1-gemma-4-31b.json");
    expect(run?.hypothesis).toBe("E1");
    expect(run?.answers_from).toBe("interim-h1-gatemem");
    expect(run?.new_sessions).toBe(100 - shared);
  });

  test("each run's requests are its new sessions at its benchmark's shape", () => {
    for (const run of manifest.runs) {
      const config = JSON.parse(readFileSync(join(INTERIM, run.config), "utf8")) as {
        benchmark: string;
        conditions?: string[];
        guards?: unknown[];
      };
      if (config.benchmark === "fault-set") {
        expect(run.sessions).toBe(run.items * 2);
        expect(run.requests.high).toBe(
          Math.ceil(run.sessions * (manifest.shapes["fault-set"]?.high ?? 0)),
        );
        continue;
      }
      // Card PC15: a guard arm's sessions count as a condition's, at the guarded session's shape.
      expect(run.sessions, run.config).toBe(
        run.items * ((config.conditions?.length ?? 0) + (config.guards?.length ?? 0)),
      );
      const shape =
        run.config === "interim-h1-gatemem-judge2.json"
          ? manifest.shapes["gatemem-judge"]
          : config.guards !== undefined
            ? manifest.shapes["gatemem-guard"]
            : manifest.shapes[config.benchmark];
      const extra = run.extra_requests?.count ?? 0;
      expect(run.requests, run.config).toEqual({
        low: run.new_sessions * (shape?.low ?? 0) + extra,
        high: run.new_sessions * (shape?.high ?? 0) + extra,
      });
    }
  });

  test("an interim config carries a pin exactly when its free endpoints are recorded", () => {
    for (const run of manifest.runs) {
      const written = JSON.parse(readFileSync(join(INTERIM, run.config), "utf8")) as object;
      const pinned = free.models[run.answer]?.endpoint !== null;
      expect("openrouter_provider" in written, run.config).toBe(pinned);
    }
    // Each is recorded from the free endpoint's own listing saved on 2026-12-01 (card PC2).
    for (const m of Object.values(free.models)) {
      expect(m.endpoint?.source).toMatch(/2026-12-01\/.*_free\.json$/);
      const listing = JSON.parse(readFileSync(join(REPO, m.endpoint?.source as string), "utf8"));
      const found = listing.data.endpoints.find((e: { tag: string }) => e.tag === m.endpoint?.tag);
      expect(found?.supported_parameters).toContain("seed");
      expect(found?.supported_parameters).toContain("tools");
      expect([found?.pricing.prompt, found?.pricing.completion]).toEqual(["0", "0"]);
    }
  });

  test("once recorded, the pins name the free endpoints, refusing fallbacks", () => {
    const run = manifest.runs[0] as (typeof manifest.runs)[number];
    const withTags = structuredClone(free);
    for (const m of Object.values(withTags.models)) {
      m.endpoint = {
        tag: `fixture/${m.model.split("/")[2]}`,
        provider: "Fixture",
        quantization: "not listed",
        source: "research/configs/openrouter-endpoints/2027-01-01/x.json",
        sha256: "0".repeat(64),
        fetched: "2027-01-01",
      };
    }
    const fromFile = join(REPO, run.from);
    const written = interimConfig(
      JSON.parse(readFileSync(fromFile, "utf8")),
      run,
      withTags,
      fromFile,
      join(INTERIM, run.config),
    );
    expect(written.openrouter_provider).toEqual({
      answer: {
        order: ["fixture/gemma-4-31b-it:free"],
        allow_fallbacks: false,
        require_parameters: true,
      },
      answer_model: GEMMA,
      judge: {
        order: ["fixture/nemotron-3.5-super-vl:free"],
        allow_fallbacks: false,
        require_parameters: true,
      },
    });
  });
});

describe("the price check reads a pinned free endpoint at its zero bound", () => {
  const recorded = RatiosFile.parse(JSON.parse(readFileSync(join(REPO, RATIOS_FILE), "utf8")));
  const listing = (prompt: string) => ({
    data: { endpoints: [{ tag: "fixture/free", pricing: { prompt, completion: "0" } }] },
  });

  test("a free endpoint still free matches its `*` bound", async () => {
    expect(recordedEndpointFor(recorded, GEMMA, "fixture/free")?.price).toEqual({
      input: 0,
      output: 0,
      cache_read: 0,
    });
    const { problems } = await checkPrices(
      [{ model: GEMMA, tag: "fixture/free" }],
      recorded,
      async () => listing("0"),
    );
    expect(problems).toEqual([]);
  });

  test("a free endpoint that has become priced refuses the run", async () => {
    const { problems } = await checkPrices(
      [{ model: GEMMA, tag: "fixture/free" }],
      recorded,
      async () => listing("0.0000001"),
    );
    expect(problems.map((p) => p.kind)).toEqual(["changed"]);
  });

  test("a priced model's `*` bound is never read for another endpoint", () => {
    expect(recordedEndpointFor(recorded, M1, "nowhere/x")).toBeUndefined();
  });
});

describe("the watch: the go or no-go check and the day's request budget", () => {
  const ledger = (n: number) => Array.from({ length: n }, () => usage(GEMMA));
  const noon = () => new Date("2026-12-28T12:00:00.000Z");
  // A line of the request ledger (RequestMeter's), written before each request is sent.
  const line = (model: string, at: string) =>
    `${JSON.stringify({ at, model, config: "interim-h1-gatemem" })}\n`;

  test("holds the run once its first ten sessions are done, until the operator says go", () => {
    const dir = fresh();
    const watch = new InterimWatch({
      dir,
      requests: fresh(),
      perDay: 800,
      sessionRequests: 7,
      clock: noon,
    });
    expect(watch.check({ ledger: ledger(30), sessions: 9 })).toBeUndefined();
    const stop = watch.check({ ledger: ledger(33), sessions: 10 });
    expect(stop).toEqual({ reason: "go or no-go", sessions: 10, record: join(dir, GO_FILE) });
    expect(goStatus(dir)).toBe("held");
    // A resume without the go is held again.
    expect(watch.check({ ledger: ledger(33), sessions: 10 })?.reason).toBe("go or no-go");
    setGo(dir, noon());
    expect(goStatus(dir)).toBe("go");
    expect(watch.check({ ledger: ledger(36), sessions: 11 })).toBeUndefined();
  });

  test("stops before a session that could pass the day's budget, resumable after UTC midnight", () => {
    const root = fresh();
    const today = "2026-12-28T09:00:00.000Z";
    appendFileSync(join(root, "2026-12-28-h-1.requests"), line(GEMMA, today).repeat(790));
    // Yesterday's file and a paid model's line are not counted; another run's file is.
    appendFileSync(
      join(root, "2026-12-27-h-1.requests"),
      line(GEMMA, "2026-12-27T23:59:00.000Z").repeat(50),
    );
    appendFileSync(join(root, "2026-12-28-h-1.requests"), line(M1, today).repeat(50));
    appendFileSync(join(root, "2026-12-28-h-2.requests"), line(SUPER_VL, today).repeat(3));
    expect(requestsOn(root, "2026-12-28")).toBe(793);
    const dir = fresh();
    setGo(dir);
    const watch = new InterimWatch({
      dir,
      requests: root,
      perDay: 800,
      sessionRequests: 7,
      clock: noon,
    });
    expect(watch.check({ ledger: [], sessions: 11 })).toBeUndefined();
    // 793 and the design's 7 make 800, within the day's 800; two more, and the next session's
    // estimate (the largest seen, 5, times 1.1, rounded up: 6) would pass it.
    appendFileSync(join(root, "2026-12-28-h-1.requests"), line(GEMMA, today).repeat(2));
    const stop = watch.check({ ledger: ledger(5), sessions: 12 });
    expect(stop).toEqual({
      reason: "request budget",
      day: "2026-12-28",
      requests_today: 795,
      next_session_requests: 6,
      per_day: 800,
      resumes_after: "2026-12-29T00:00:00.000Z",
    });
    expect(nextUtcMidnight(new Date("2026-12-31T23:30:00.000Z"))).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("make interim", () => {
  const keyless = (extra: Record<string, string>): NodeJS.ProcessEnv => {
    const keys = JSON.parse(
      readFileSync(join(REPO, "packages/runner/src/model/provider-keys.json"), "utf8"),
    ) as { providers: Record<string, string[]> };
    const names = new Set([...Object.values(keys.providers).flat(), CAP_ENV, "ENGRAM_SPEND_ROOT"]);
    const out: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) if (!names.has(k)) out[k] = v;
    const home = fresh();
    return { ...out, HOME: home, USERPROFILE: home, ENGRAM_OFFLINE: "0", ...extra };
  };
  const interim = (args: string[], extra: Record<string, string> = {}) =>
    spawnSync(process.execPath, [join(REPO, "packages/runner/scripts/interim.ts"), ...args], {
      env: keyless(extra),
      encoding: "utf8",
      cwd: REPO,
    });

  test("refuses with a clear message when no key is set, exit 2, nothing made", () => {
    const out = join(fresh(), "out");
    const run = interim(["--config", join(INTERIM, "h1.json"), "--out", out]);
    expect(run.status).toBe(2);
    expect(run.stderr).toContain("interim run refused: OPENROUTER_API_KEY is not set");
    expect(run.stderr).not.toMatch(/sk-or-/);
    expect(existsSync(out)).toBe(false);
  });

  test("refuses with a clear message under ENGRAM_OFFLINE=1, exit 2, nothing made", () => {
    const out = join(fresh(), "out");
    const run = interim(["--config", join(INTERIM, "h1.json"), "--out", out], {
      ENGRAM_OFFLINE: "1",
      OPENROUTER_API_KEY: "placeholder-not-a-key",
    });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain("interim run refused: ENGRAM_OFFLINE=1 is set");
    expect(run.stderr).not.toContain("placeholder-not-a-key");
    expect(existsSync(out)).toBe(false);
  });

  /**
   * A listings folder (card PC10's seam, honoured under the test runner) with
   * the free endpoints' listings saved on 2026-12-01, the first member's
   * agent listing changed by `change`, so the run is refused before any
   * member runs and no network is reached.
   */
  const listings = (change: (endpoint: Record<string, unknown>) => void) => {
    const folder = fresh();
    const saved = join(REPO, "research/configs/openrouter-endpoints/2026-12-01");
    for (const name of [
      "google_gemma-4-31b-it_free",
      "google_gemma-4-26b-a4b-it_free",
      "nvidia_nemotron-3.5-lightning_free",
      "nvidia_nemotron-3.5-super-vl_free",
    ]) {
      const listing = JSON.parse(readFileSync(join(saved, `${name}.json`), "utf8"));
      if (name === "google_gemma-4-31b-it_free") change(listing.data.endpoints[0]);
      writeFileSync(join(folder, `${name}.json`), JSON.stringify(listing));
    }
    return folder;
  };

  test.each([
    [
      "gone",
      (e: Record<string, unknown>) => (e.tag = "elsewhere"),
      /is gone from OpenRouter's listing/,
    ],
    [
      "priced",
      (e: Record<string, unknown>) => (e.pricing = { prompt: "0.0000001", completion: "0" }),
      /is priced/,
    ],
    [
      "no longer listing seed",
      (e: Record<string, unknown>) =>
        (e.supported_parameters = (e.supported_parameters as string[]).filter((p) => p !== "seed")),
      /no longer lists seed/,
    ],
  ])(
    "refuses a free endpoint %s on the day's listing, before any member runs",
    (_n, change, message) => {
      const out = join(fresh(), "out");
      const run = interim(["--config", join(INTERIM, "h1.json"), "--out", out], {
        OPENROUTER_API_KEY: "placeholder-not-a-key",
        ENGRAM_PRICE_LISTINGS: listings(change),
      });
      expect(run.status).toBe(2);
      expect(run.stderr).toMatch(message);
      expect(existsSync(out)).toBe(false);
    },
  );

  test("refuses an interim lint run live: its runner is not journaled", () => {
    const run = interim(
      ["--config", join(INTERIM, "interim-h3.json"), "--out", join(fresh(), "o")],
      {
        OPENROUTER_API_KEY: "placeholder-not-a-key",
      },
    );
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/not journaled/);
  });

  test.each([
    ["a pilot config", "research/configs/pilot-h1-gatemem.json", /not an interim config/],
    ["a registered config", "research/configs/h1-gatemem.json", /not an interim config/],
  ])("refuses %s: make interim runs interim configs only", (_name, config, message) => {
    const run = interim(["--config", join(REPO, config), "--out", join(fresh(), "out")], {
      OPENROUTER_API_KEY: "placeholder-not-a-key",
    });
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(message);
  });

  test("refuses an interim config that is not the generator's (an edited copy)", () => {
    const dir = join(fresh(), "research/configs/interim");
    mkdirSync(dir, { recursive: true });
    const edited = JSON.parse(readFileSync(join(INTERIM, "interim-h1-gatemem.json"), "utf8"));
    edited.model = M1;
    const path = join(dir, "interim-h1-gatemem.json");
    writeFileSync(path, `${JSON.stringify(edited, null, 2)}\n`);
    const run = interim(["--config", path, "--out", join(fresh(), "out")], {
      OPENROUTER_API_KEY: "placeholder-not-a-key",
    });
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/not the generator's|not one of the interim configs/);
  });

  test("takes no MODEL: the model is the config's own", () => {
    const run = interim(
      ["--config", join(INTERIM, "h1.json"), "--out", join(fresh(), "out"), "--model", M1],
      { OPENROUTER_API_KEY: "placeholder-not-a-key" },
    );
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/takes no --model/);
  });

  test("checks that the committed interim configs are current, offline", () => {
    const run = interim(["--check-configs"], { ENGRAM_OFFLINE: "1" });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain("interim configs are current");
  });
});
