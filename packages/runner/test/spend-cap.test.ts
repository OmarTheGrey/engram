// Card X22: the runner enforces the programme-wide spend cap in billed
// dollars. Every live run records each call, converted to billed dollars at
// its endpoint's ratios (input, output and cache reads apart), into a shared
// spend root; before each session a capped run sums every ledger there and
// pauses when the next session could cross the cap. Fake ledgers, temporary
// spend roots and pi-ai's faux provider stand in for real runs: nothing here
// writes into a checkout's .engram/runs or reaches the network, and every
// spawned run has no provider key.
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
import { dirname, join, resolve } from "node:path";
import type { UsageRecord } from "@engram/model";
import { afterAll, describe, expect, test } from "vitest";
import { type Condition, readRunnerConfig } from "../src/config.ts";
import { RunJournal, runFingerprint } from "../src/journal.ts";
import { liveConfig, liveOptions, spendModels } from "../src/live.ts";
import { listingFile, PRICE_LISTINGS_ENV } from "../src/price-check.ts";
import { EVENTS_FILE, runConfig } from "../src/run.ts";
import {
  ANY,
  billedUsd,
  CAP_ENV,
  type CapSetting,
  capSetting,
  defaultSpendRoot,
  endpointFor,
  LIST,
  type ModelRatio,
  openLiveSpend,
  RATIOS_FILE,
  type Ratios,
  RatiosFile,
  ROOT_ENV,
  readRatios,
  readSpend,
  SpendCap,
  SpendCapRefused,
  type SpendLine,
  spendFile,
  spendRoot,
} from "../src/spend-cap.ts";
import { FAUX_MODEL, fauxLive } from "./live-fakes.ts";
import { B3 } from "./paths.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const M1 = "openrouter/deepseek/deepseek-v4-pro-0813";
const GLM = "openrouter/z-ai/glm-5.3-flash";
const TERRA = "openrouter/openai/gpt-6.1-terra";
const FREE = "openrouter/free/model:free";
const WAFER = { order: ["wafer/us"], allow_fallbacks: false, require_parameters: true };
const LINT_FIXTURE = join(REPO, "research/configs/l3-lint-fixture.json");

/**
 * The faux model reports 10 input and 5 output tokens a call, its cost split
 * evenly (live-fakes.ts): at a catalogue price of 500 and 1,000 dollars per
 * million, a call of 0.01 is 0.005 of input and 0.005 of output, billed at 2
 * and 3 times that: 0.025 a call, 0.05 a two-call session. The faux provider
 * is not OpenRouter, so it is billed at its `list` entry.
 */
const FAUX: ModelRatio = {
  catalogue: { input: 500, output: 1000, cache_read: 100 },
  ratio: { input: 2, output: 3, cache_read: 4 },
};
const RATIOS: Ratios = new Map([
  [FAUX_MODEL, new Map([[LIST, FAUX]])],
  [
    FREE,
    new Map([
      [
        ANY,
        {
          catalogue: { input: 0, output: 0, cache_read: 0 },
          ratio: { input: 0, output: 0, cache_read: 0 },
        },
      ],
    ]),
  ],
]);
const CALL = 0.025;
/** The fake ratios with `openrouter/x/y` recorded at `*`, at the faux model's ratios. */
const XY = "openrouter/x/y";
const RATIOS_WITH_XY: Ratios = new Map([...RATIOS, [XY, new Map([[ANY, FAUX]])]]);
const SESSION = 2 * CALL;

const b3 = readRunnerConfig(B3);
/** One B3 checkpoint on the fake store: two answer calls a session. */
const one = { ...b3, items: [b3.items[1] as string], store: "fake" as const };

const temp: string[] = [];
const fresh = () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-x22-"));
  temp.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of temp) rmSync(dir, { recursive: true, force: true });
});

const paid = (
  model: string,
  input: number,
  output: number,
  cost: number,
  key = `k-${input}-${output}-${cost}`,
): UsageRecord => ({
  key,
  model,
  hit: false,
  input_tokens: input,
  output_tokens: output,
  cost_usd: cost,
});
/** One faux call as the faux provider meters it. */
const fauxCall = () => paid(FAUX_MODEL, 10, 5, 0.01);
const hit: UsageRecord = {
  key: "h",
  model: FAUX_MODEL,
  hit: true,
  input_tokens: 0,
  output_tokens: 0,
  cost_usd: 0,
};

/** A spend ledger another live run left under the root: `billed` dollars in one line. */
const spent = (
  root: string,
  name: string,
  billed: number | null,
  extra: Partial<SpendLine> = {},
) => {
  const line: SpendLine = {
    config: name,
    host: "elsewhere",
    dir: `/runs/${name}`,
    model: FAUX_MODEL,
    endpoint: LIST,
    key: "k",
    input_tokens: 10,
    output_tokens: 5,
    cost_usd: 0.01,
    billed_usd: billed,
    ...extra,
  };
  mkdirSync(dirname(join(root, name)), { recursive: true });
  appendFileSync(join(root, `${name}.jsonl`), `${JSON.stringify(line)}\n`);
};

const env = (usd: number): CapSetting => ({ usd, source: CAP_ENV });
const open = (
  root: string,
  dir: string,
  usd: number | undefined,
  models: { model: string; routing?: typeof WAFER }[] = [{ model: FAUX_MODEL }],
  ratios: Ratios = RATIOS,
) =>
  SpendCap.open({
    cap: usd === undefined ? undefined : env(usd),
    root,
    config: "x22",
    dir,
    models,
    ratios,
  });

describe("billed dollars: each call converted at its endpoint's ratios, input, output and cache reads apart", () => {
  const committed = readRatios(join(REPO, RATIOS_FILE));
  const at = (model: string, endpoint: string) => committed.get(model)?.get(endpoint) as ModelRatio;

  test("M1 at its pinned endpoint wafer/us bills at wafer/us's prices, cache reads at their own", () => {
    // A million input tokens, 100,000 output and a million cache reads: the
    // ledger meters 0.66 + 0.198 + 0.022 at pi-ai's catalogue; wafer/us lists
    // 0.111, 4.44 and 0.097 a million (research/configs/openrouter-endpoints.json).
    const call = paid(M1, 1e6, 1e5, 0.66 + 0.198 + 0.022);
    expect(billedUsd(call, at(M1, "wafer/us"))).toBeCloseTo(0.111 + 0.444 + 0.097, 5);
    // At the model-list price the ceilings use, the same call is another sum.
    expect(billedUsd(call, at(M1, LIST))).toBeCloseTo(1.32 + 0.396 + 0.044, 5);
  });

  test("GLM's input and output at their own ratios", () => {
    expect(billedUsd(paid(GLM, 1e6, 0, 0.15), at(GLM, LIST))).toBeCloseTo(0.0399, 9);
    expect(billedUsd(paid(GLM, 0, 1e6, 0.5), at(GLM, LIST))).toBeCloseTo(0.0784, 9);
  });

  test("a hit bills 0, a free endpoint bills 0", () => {
    expect(billedUsd(hit, FAUX)).toBe(0);
    const free = RATIOS.get(FREE)?.get(ANY) as ModelRatio;
    expect(billedUsd(paid(FREE, 1000, 1000, 0), free)).toBe(0);
    expect(billedUsd(fauxCall(), FAUX)).toBeCloseTo(CALL, 12);
  });

  test("the endpoint is the run's routing: the one pinned tag, * when it may reach another, list off OpenRouter", () => {
    expect(endpointFor(M1, WAFER)).toBe("wafer/us");
    expect(endpointFor(M1, { only: ["wafer/us"] })).toBe("wafer/us");
    expect(endpointFor(M1, { order: ["wafer/us"] })).toBe(ANY);
    expect(endpointFor(M1, { order: ["wafer/us", "baidu/fp8"], allow_fallbacks: false })).toBe(ANY);
    expect(endpointFor(M1, undefined)).toBe(ANY);
    expect(endpointFor(FAUX_MODEL, undefined)).toBe(LIST);
  });

  test("the committed file has the shape card PC2 fills: per model and endpoint, price, source and ratio, each input, output and cache_read", () => {
    const file = RatiosFile.parse(JSON.parse(readFileSync(join(REPO, RATIOS_FILE), "utf8")));
    const wafer = file.models[M1]?.endpoints["wafer/us"];
    expect(Object.keys(wafer?.price ?? {}).sort()).toEqual(["cache_read", "input", "output"]);
    expect(Object.keys(wafer?.ratio ?? {}).sort()).toEqual(["cache_read", "input", "output"]);
    // A ratio without its cache_read is not the format.
    expect(() =>
      RatiosFile.parse({
        models: {
          [M1]: {
            catalogue: { input: 1, output: 1, cache_read: 1 },
            endpoints: {
              x: { price: { input: 1, output: 1 }, source: "s", ratio: { input: 1, output: 1 } },
            },
          },
        },
      }),
    ).toThrow();
  });
});

describe("starting under a cap", () => {
  test("a model with no ratio at its endpoint refuses: M1 unpinned, the pilots' judge; M1 pinned to wafer/us opens", () => {
    const root = fresh();
    const committed = readRatios(join(REPO, RATIOS_FILE));
    const run = join(fresh(), "run");
    expect(() => open(root, run, 100, [{ model: M1 }], committed)).toThrow(
      /deepseek-v4-pro-0813 at endpoint \* has no recorded ratio/,
    );
    expect(() => open(root, run, 100, [{ model: TERRA, routing: WAFER }], committed)).toThrow(
      /gpt-6.1-terra at endpoint wafer\/us has no recorded ratio/,
    );
    expect(() => open(root, run, 100, [{ model: M1, routing: WAFER }], committed)).not.toThrow();
    expect(() =>
      open(root, run, 100, [{ model: FAUX_MODEL }, { model: "scripted/judge" }]),
    ).not.toThrow();
  });

  test("the spend root defaults to <home>/.engram/spend, made on first use; ENGRAM_SPEND_ROOT overrides it, absolute and existing", () => {
    const home = fresh();
    const fallback = join(home, ".engram", "spend");
    expect(defaultSpendRoot(home)).toBe(fallback);
    // Read without making it (make spend), then made by a live run.
    expect(spendRoot({}, { home })).toBe(resolve(fallback));
    expect(existsSync(fallback)).toBe(false);
    expect(spendRoot({ [ROOT_ENV]: " " }, { home, create: true })).toBe(resolve(fallback));
    expect(existsSync(fallback)).toBe(true);
    const root = fresh();
    expect(spendRoot({ [ROOT_ENV]: root }, { home, create: true })).toBe(resolve(root));
    expect(() => spendRoot({ [ROOT_ENV]: "relative/spend" }, { home })).toThrow(
      /not an absolute path/,
    );
    // A named root is never made: a mistyped one would hold no spend.
    expect(() => spendRoot({ [ROOT_ENV]: join(root, "missing") }, { home, create: true })).toThrow(
      /does not exist/,
    );
    writeFileSync(join(root, "a-file"), "");
    expect(() => spendRoot({ [ROOT_ENV]: join(root, "a-file") }, { home })).toThrow(/not a folder/);
    // A default root that cannot be made (a file in its place) refuses.
    const blocked = fresh();
    writeFileSync(join(blocked, ".engram"), "");
    expect(() => spendRoot({}, { home: blocked, create: true })).toThrow(/cannot be created/);
  });

  test("readSpend sums every ledger under the root by config, counts unconverted calls, and reads a missing root as nothing spent", () => {
    const root = fresh();
    expect(readSpend(join(root, "none"))).toMatchObject({ files: 0, calls: 0, billed_usd: 0 });
    spent(root, "a", 1.25);
    spent(root, "a", 0.5);
    spent(root, "other-host/b", 2);
    spent(root, "c", null, { model: XY, endpoint: ANY });
    appendFileSync(join(root, "a.jsonl"), '{"billed_usd":');
    const summary = readSpend(root);
    expect(summary).toMatchObject({ files: 3, calls: 4, unconverted: 1 });
    expect(summary.billed_usd).toBeCloseTo(3.75, 12);
    expect(summary.by_config.a).toEqual({ calls: 2, billed_usd: 1.75 });
    // With the ratio recorded since, the same line is converted when read.
    const later = readSpend(root, RATIOS_WITH_XY);
    expect(later.unconverted).toBe(0);
    expect(later.billed_usd).toBeCloseTo(3.75 + CALL, 12);
  });

  test("the cap is read from the environment or the config's spend_cap_usd, the lower when both; unset, there is none", () => {
    expect(capSetting({}, {})).toBeUndefined();
    expect(capSetting({}, { [CAP_ENV]: "" })).toBeUndefined();
    expect(capSetting({}, { [CAP_ENV]: "250" })).toEqual({ usd: 250, source: CAP_ENV });
    expect(capSetting({ spend_cap_usd: 100 }, {})).toEqual({ usd: 100, source: "spend_cap_usd" });
    expect(capSetting({ spend_cap_usd: 100 }, { [CAP_ENV]: "250" })).toEqual({
      usd: 100,
      source: "spend_cap_usd",
    });
    expect(capSetting({ spend_cap_usd: 300 }, { [CAP_ENV]: "250" })).toEqual({
      usd: 250,
      source: CAP_ENV,
    });
    for (const bad of ["abc", "0", "-5", "Infinity"]) {
      expect(() => capSetting({}, { [CAP_ENV]: bad })).toThrow(SpendCapRefused);
    }
  });

  test("the cap is not part of a run's fingerprint, as the ceiling is not", () => {
    expect(runFingerprint({ name: "x", spend_cap_usd: 250 })).toBe(runFingerprint({ name: "x" }));
  });
});

describe("the sum over the shared spend root", () => {
  test("two checkouts sharing one spend root count each other's live runs", () => {
    const root = fresh();
    // Two worktrees, each with its own .engram/runs.
    const a = open(root, join(fresh(), ".engram", "runs", "pilot-a"), 100);
    const b = open(root, join(fresh(), ".engram", "runs", "pilot-b"), 100);
    a.record(fauxCall());
    a.record(fauxCall());
    a.record(hit);
    expect(b.billed()).toBeCloseTo(2 * CALL, 12);
    b.record(fauxCall());
    expect(a.billed()).toBeCloseTo(3 * CALL, 12);
    a.close();
    b.close();
    // Each run folder has its own ledger file; a hit is not recorded.
    const lines = readFileSync(a.file, "utf8").trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0] as string)).toMatchObject({
      config: "x22",
      model: FAUX_MODEL,
      endpoint: LIST,
      billed_usd: CALL,
    });
  });

  test("a ledger copied in from another machine, in a subfolder, counts", () => {
    const root = fresh();
    spent(root, "other-host/pilot", 1.5);
    expect(open(root, join(fresh(), "run"), 100).billed()).toBeCloseTo(1.5, 12);
  });

  test("a ledger appended to since the last check is read again, a half-written line only once complete, a rewritten one from the start", () => {
    const root = fresh();
    spent(root, "a", CALL);
    const cap = open(root, join(fresh(), "run"), 100);
    expect(cap.billed()).toBeCloseTo(CALL, 12);
    spent(root, "a", CALL);
    appendFileSync(join(root, "a.jsonl"), '{"billed_usd":');
    expect(cap.billed()).toBeCloseTo(2 * CALL, 12);
    writeFileSync(join(root, "a.jsonl"), "");
    expect(cap.billed()).toBe(0);
  });

  test("a line the check cannot read, or a call recorded with no ratio, refuses: it would undercount", () => {
    const root = fresh();
    writeFileSync(join(root, "bad.jsonl"), "not json\n");
    expect(() => open(root, join(fresh(), "run"), 100)).toThrow(/cannot read/);
    rmSync(join(root, "bad.jsonl"));
    spent(root, "unpriced", null, { model: "openrouter/x/unpriced", endpoint: ANY });
    expect(() => open(root, join(fresh(), "run"), 100)).toThrow(
      /openrouter\/x\/unpriced at endpoint \*, which has no recorded ratio/,
    );
  });

  test("a call recorded with no ratio blocks no run without a cap, refuses a capped one naming its model and endpoint, and is counted once its ratio is recorded", () => {
    const root = fresh();
    const uncapped = open(root, join(fresh(), "run"), undefined, [{ model: XY }]);
    expect(uncapped.check([])).toBeUndefined();
    uncapped.record(paid(XY, 10, 5, 0.01));
    uncapped.close();
    // A later run with no cap reads it and goes on, counting it at 0.
    const next = open(root, join(fresh(), "again"), undefined);
    expect(next.billed()).toBe(0);
    expect(next.check([])).toBeUndefined();
    // A capped run refuses, saying what clears it.
    expect(() => open(root, join(fresh(), "other"), 100)).toThrow(
      /a call of openrouter\/x\/y at endpoint \*, which has no recorded ratio .* adding that model and endpoint's ratio there clears it/,
    );
    // Once the ratio is recorded, the same line is converted from its tokens and cost.
    const cleared = open(
      root,
      join(fresh(), "cleared"),
      100,
      [{ model: FAUX_MODEL }],
      RATIOS_WITH_XY,
    );
    expect(cleared.billed()).toBeCloseTo(CALL, 12);
  });

  test("shards running at once see each other's spend before each session: the overshoot is at most one session a shard", () => {
    const root = fresh();
    const out = join(fresh(), "h");
    const caps = [1, 2].map((i) => open(root, `${out}-shard-${i}-of-2`, 0.2));
    const ledgers: UsageRecord[][] = [[], []];
    const stops: (ReturnType<SpendCap["check"]> | undefined)[] = [undefined, undefined];
    for (let round = 1; round <= 10 && stops.some((s) => s === undefined); round++) {
      // Both check, then each that may go runs a session of two calls.
      const go = caps.map((cap, i) => {
        if (stops[i] !== undefined) return false;
        stops[i] = cap.check(ledgers[i] as UsageRecord[]);
        return stops[i] === undefined;
      });
      for (const [i, ok] of go.entries()) {
        if (!ok) continue;
        for (const call of [fauxCall(), fauxCall()]) {
          (ledgers[i] as UsageRecord[]).push(call);
          caps[i]?.record(call);
        }
      }
    }
    for (const cap of caps) cap.close();
    const spentUsd = ((ledgers[0]?.length ?? 0) + (ledgers[1]?.length ?? 0)) * CALL;
    expect(spentUsd).toBeLessThanOrEqual(0.2 + 2 * SESSION + 1e-12);
    // Each stopped on the programme's spend, the other shard's included.
    for (const stop of stops) {
      expect(stop?.reason).toBe("spend cap");
      expect(stop?.billed_usd).toBeCloseTo(spentUsd, 9);
    }
    expect(spentUsd).toBeCloseTo(0.2, 9);
  });
});

describe("the check before each session", () => {
  const live = (config: typeof one, cassettes = join(fresh(), "cassettes")) =>
    liveConfig(config, { model: FAUX_MODEL, repo: REPO, cassettes, env: {} });
  const journalFor = (
    dir: string,
    config: { name: string; [k: string]: unknown },
    cap: SpendCap | undefined,
    resume = false,
  ) =>
    RunJournal.open(dir, {
      identity: { config: config.name, fingerprint: runFingerprint(config) },
      resume,
      sidecar: EVENTS_FILE,
      ...(cap ? { cap } : {}),
    });
  const three = () => live({ ...one, conditions: ["C2", "C3", "C5"] as Condition[] });

  test("a run pauses before the session that could cross the cap, keeps its sessions, a resume pauses at once on its resumed sessions' estimate, and a raised cap continues", async () => {
    const root = fresh();
    // Another live run, in another checkout, billed one call.
    spent(root, "other", CALL);
    const dir = join(fresh(), "run-live");
    const config = three();
    const provider = fauxLive({ cost: 0.01 });
    // Before session 1: 0.025 billed, no session seen. Before session 2:
    // 0.075, the next estimated at 1.1 x 0.05 = 0.055, 0.13 in all. Before
    // session 3: 0.125, and 0.18 would cross 0.14: it pauses.
    const journal = journalFor(dir, config, open(root, dir, 0.14));
    const stopped = await runConfig(config, {
      ...liveOptions(config, provider.models, {}),
      journal,
    });
    journal.close();
    expect(stopped.stopped).toEqual({
      reason: "spend cap",
      billed_usd: 0.125,
      next_session_usd: 0.055,
      cap_usd: 0.14,
      source: CAP_ENV,
    });
    expect(stopped.sessions).toBe(2);
    expect(provider.state.calls).toBe(4);
    const read = (file: string) => readFileSync(join(dir, file), "utf8");
    expect(read("results.jsonl").trim().split("\n")).toHaveLength(2);
    expect(JSON.parse(read("summary.json")).stopped).toEqual(stopped.stopped);
    // Each call went into the spend root as it returned.
    expect(
      readFileSync(spendFile(root, "x22", dir), "utf8")
        .trim()
        .split("\n"),
    ).toHaveLength(4);

    // Resumed under 0.15: two sessions resumed at 0.1, 0.055 the next, and
    // 0.125 + 0.055 crosses 0.15: it pauses before any call.
    const again = journalFor(dir, config, open(root, dir, 0.15), true);
    const held = await runConfig(config, {
      ...liveOptions(config, provider.models, {}),
      journal: again,
    });
    again.close();
    expect(held.stopped).toMatchObject({ reason: "spend cap", next_session_usd: 0.055 });
    expect(provider.state.calls).toBe(4);

    const raised = journalFor(dir, config, open(root, dir, 1), true);
    const rest = await runConfig(config, {
      ...liveOptions(config, provider.models, {}),
      journal: raised,
    });
    raised.close();
    expect(rest.stopped).toBeUndefined();
    expect(rest.resumed).toBe(2);
    expect(rest.sessions).toBe(3);
    expect(rest.calls).toEqual({ new: 2, cached: 0 });
    expect(open(root, dir, 1).billed()).toBeCloseTo(CALL + 6 * CALL, 9);
  }, 120_000);

  test("without a cap a live run with a spend root records every call and never pauses; with neither it runs as it did", async () => {
    const root = fresh();
    const dir = join(fresh(), "run");
    const config = three();
    const journal = journalFor(dir, config, open(root, dir, undefined));
    const recorded = await runConfig(config, {
      ...liveOptions(config, fauxLive({ cost: 0.01 }).models, {}),
      journal,
    });
    journal.close();
    expect(recorded.stopped).toBeUndefined();
    expect(recorded.sessions).toBe(3);
    expect(open(root, join(fresh(), "x"), 100).billed()).toBeCloseTo(3 * SESSION, 9);

    const plain = join(fresh(), "plain");
    const none = journalFor(plain, config, undefined);
    const result = await runConfig(config, {
      ...liveOptions(config, fauxLive({ cost: 0.01 }).models, {}),
      journal: none,
    });
    none.close();
    expect(result.sessions).toBe(3);
  }, 120_000);

  test("a run resumed after the spend root was set records the calls its folder already held, once", () => {
    const root = fresh();
    const dir = join(fresh(), "run");
    // Two sessions' four calls, made before the spend root was set: opening
    // records nothing, the first check records them, a second check does not again.
    const held = [fauxCall(), fauxCall(), fauxCall(), fauxCall()];
    const cap = open(root, dir, 100);
    expect(cap.billed()).toBe(0);
    expect(cap.check(held, 2)).toBeUndefined();
    expect(cap.check(held, 2)).toBeUndefined();
    cap.close();
    expect(open(root, join(fresh(), "x"), 100).billed()).toBeCloseTo(4 * CALL, 9);
    // Resumed again with its spend ledger now there: nothing recorded twice.
    const again = open(root, dir, 100);
    again.check(held, 2);
    again.close();
    expect(open(root, join(fresh(), "x"), 100).billed()).toBeCloseTo(4 * CALL, 9);
  });
});

describe("with no cap the spend record is best effort; under a cap it is required", () => {
  const options = (usd: number | undefined) => ({
    cap: usd === undefined ? undefined : env(usd),
    config: "x22",
    dir: join(fresh(), "run"),
    models: [{ model: FAUX_MODEL }],
    ratios: RATIOS,
  });

  test("a default root that cannot be made: a warning and no ledger with no cap, a refusal under one", () => {
    const home = fresh();
    writeFileSync(join(home, ".engram"), "");
    const free = openLiveSpend(options(undefined), {}, home);
    expect(free.spend).toBeUndefined();
    expect(free.warning).toMatch(/cannot be created.*best effort, so this live run goes on/);
    expect(() => openLiveSpend(options(100), {}, home)).toThrow(/cannot be created/);
  });

  test("a bad line in the root, or a relative root: a warning with no cap, a refusal under one", () => {
    const home = fresh();
    mkdirSync(join(home, ".engram", "spend"), { recursive: true });
    writeFileSync(join(home, ".engram", "spend", "bad.jsonl"), "not json\n");
    expect(openLiveSpend(options(undefined), {}, home).warning).toMatch(/cannot read/);
    expect(() => openLiveSpend(options(100), {}, home)).toThrow(/cannot read/);
    const relative = { [ROOT_ENV]: "spend" };
    expect(openLiveSpend(options(undefined), relative, fresh()).warning).toMatch(
      /not an absolute path/,
    );
    expect(() => openLiveSpend(options(100), relative, fresh())).toThrow(/not an absolute path/);
  });

  test("a call that cannot be written: one warning and the run goes on with no cap, an error under one", () => {
    const warnings: string[] = [];
    const root = fresh();
    const free = SpendCap.open({
      ...options(undefined),
      root,
      warn: (m) => warnings.push(m),
    });
    const capped = SpendCap.open({ ...options(100), root });
    rmSync(root, { recursive: true });
    expect(() => {
      free.record(fauxCall());
      free.record(fauxCall());
    }).not.toThrow();
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/cannot record this run's calls.*best effort/);
    expect(() => capped.record(fauxCall())).toThrow();
    free.close();
    capped.close();
  });

  test("a healthy default root is made and used, with or without a cap", () => {
    const home = fresh();
    const opened = openLiveSpend(options(undefined), {}, home);
    expect(opened.warning).toBeUndefined();
    expect(opened.spend?.root).toBe(resolve(join(home, ".engram", "spend")));
    opened.spend?.close();
  });
});

describe("the judge is billed at its own pinned endpoint", () => {
  const judge = "openrouter/openai/gpt-4o";
  const config = {
    name: "x22-judge",
    model: M1,
    cassettes: "unused",
    kind: "pipeline",
    benchmark: "gatemem",
    judge: { model: judge },
    openrouter_provider: {
      answer: WAFER,
      answer_model: M1,
      judge: { order: ["openai"], allow_fallbacks: false, require_parameters: true },
    },
  };

  test("the answer model at wafer/us and the judge at openai, each call billed at its own endpoint's ratios", () => {
    const models = spendModels(config);
    expect(models).toEqual([
      { model: M1, routing: WAFER },
      { model: judge, routing: config.openrouter_provider.judge },
    ]);
    const root = fresh();
    const committed = readRatios(join(REPO, RATIOS_FILE));
    const cap = SpendCap.open({
      cap: env(100),
      root,
      config: config.name,
      dir: join(fresh(), "run"),
      models,
      ratios: committed,
    });
    // A judge call: a million input tokens at gpt-4o's catalogue 2.5, billed at openai's 2.5.
    cap.record(paid(judge, 1e6, 0, 2.5));
    // An answer call: a million input tokens at M1's catalogue 0.66, billed at wafer/us's 0.111.
    cap.record(paid(M1, 1e6, 0, 0.66));
    cap.close();
    const lines = readFileSync(cap.file, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as SpendLine);
    expect(lines[0]).toMatchObject({ model: judge, endpoint: "openai" });
    expect(lines[0]?.billed_usd).toBeCloseTo(2.5, 9);
    expect(lines[1]).toMatchObject({ model: M1, endpoint: "wafer/us" });
    expect(lines[1]?.billed_usd).toBeCloseTo(0.111, 5);
  });
});

describe("the edges the verification's surviving mutants found", () => {
  test("a catalogue that prices cache reads at 0: any rest of the ledger cost bills at the highest of the three ratios", () => {
    const ratio: ModelRatio = {
      catalogue: { input: 1, output: 2, cache_read: 0 },
      ratio: { input: 1, output: 3, cache_read: 0 },
    };
    // 1 dollar of input, 2 of output, and 0.5 more the catalogue did not split out.
    expect(billedUsd(paid("m/x", 1e6, 1e6, 3.5), ratio)).toBeCloseTo(1 + 6 + 1.5, 9);
  });

  test("a run pauses when the billed total reaches the cap exactly, not only when it would cross it", () => {
    const root = fresh();
    spent(root, "a", 0.5);
    spent(root, "b", 0.25);
    const cap = open(root, join(fresh(), "run"), 0.75);
    expect(cap.check([])).toMatchObject({
      reason: "spend cap",
      billed_usd: 0.75,
      next_session_usd: 0,
    });
    expect(open(root, join(fresh(), "run"), 0.75 + 1e-9).check([])).toBeUndefined();
  });
});

describe("make run under a cap", () => {
  /**
   * The environment without any provider API key pi-ai knows of, never
   * offline (so the live guards pass), its home a temporary folder so the
   * default spend root is never the real one.
   */
  const keyless = (extra: Record<string, string>): NodeJS.ProcessEnv => {
    const keys = JSON.parse(
      readFileSync(join(REPO, "packages/runner/src/model/provider-keys.json"), "utf8"),
    ) as { providers: Record<string, string[]> };
    const names = new Set([...Object.values(keys.providers).flat(), CAP_ENV, ROOT_ENV]);
    const out: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) if (!names.has(k)) out[k] = v;
    const home = fresh();
    return {
      ...out,
      HOME: home,
      USERPROFILE: home,
      ENGRAM_OFFLINE: "0",
      [PRICE_LISTINGS_ENV]: priceListings(),
      ...extra,
    };
  };
  /**
   * A listings folder (card PC10's seam) whose M1 listing has wafer/us at the
   * recorded price, so a pinned live run passes its pre-run price check
   * without reaching the network.
   */
  const priceListings = () => {
    const folder = fresh();
    const perToken = (r: number) => String(Number((r / 1e6).toPrecision(12)));
    const recorded = RatiosFile.parse(JSON.parse(readFileSync(join(REPO, RATIOS_FILE), "utf8")));
    const price = recorded.models[M1]?.endpoints["wafer/us"]?.price;
    if (price === undefined) throw new Error(`${RATIOS_FILE} records no price for M1 at wafer/us`);
    writeFileSync(
      listingFile(folder, M1),
      JSON.stringify({
        data: {
          id: "deepseek/deepseek-v4-pro-0813",
          endpoints: [
            {
              tag: "wafer/us",
              pricing: {
                prompt: perToken(price.input),
                completion: perToken(price.output),
                input_cache_read: perToken(price.cache_read),
              },
            },
          ],
        },
      }),
    );
    return folder;
  };
  const runScript = (args: string[], extra: Record<string, string>) =>
    spawnSync(process.execPath, [join(REPO, "packages/runner/scripts/run.ts"), ...args], {
      env: keyless(extra),
      encoding: "utf8",
    });
  /** B3 with M1's registered pin, its paths absolute, in a temporary folder. */
  const pinnedB3 = () => {
    const raw = JSON.parse(readFileSync(B3, "utf8")) as Record<string, unknown>;
    const at = (p: unknown) => resolve(dirname(B3), String(p));
    const path = join(fresh(), "b3-pinned.json");
    writeFileSync(
      path,
      JSON.stringify({
        ...raw,
        data: at(raw.data),
        script: at(raw.script),
        cassettes: at(raw.cassettes),
        openrouter_provider: { answer: WAFER, answer_model: M1 },
      }),
    );
    return path;
  };

  test("a relative ENGRAM_SPEND_ROOT refuses before any session, exit 2", () => {
    const out = join(fresh(), "out");
    const run = runScript(
      ["--config", pinnedB3(), "--out", out, "--live", "--model", M1, "--cassettes", fresh()],
      { [CAP_ENV]: "250", [ROOT_ENV]: "spend" },
    );
    expect(run.stderr).toMatch(/ENGRAM_SPEND_ROOT=spend is not an absolute path/);
    expect(run.status).toBe(2);
    expect(existsSync(out)).toBe(false);
  }, 60_000);

  test("a live run on a model with no recorded ratio at its endpoint refuses before any session, exit 2; the default spend root is made in its home first", () => {
    const home = fresh();
    const out = join(fresh(), "out");
    const run = runScript(
      ["--config", B3, "--out", out, "--live", "--model", TERRA, "--cassettes", fresh()],
      { [CAP_ENV]: "250", HOME: home, USERPROFILE: home },
    );
    expect(run.stderr).toMatch(/gpt-6.1-terra at endpoint \* has no recorded ratio/);
    expect(run.status).toBe(2);
    expect(existsSync(out)).toBe(false);
    expect(existsSync(join(home, ".engram", "spend"))).toBe(true);
  }, 60_000);

  test("a live lint run under a cap is refused, exit 2 (card PC8 needs a check per call first)", () => {
    const run = runScript(
      ["--config", LINT_FIXTURE, "--out", join(fresh(), "lint"), "--live", "--model", M1],
      { [CAP_ENV]: "250", [ROOT_ENV]: fresh() },
    );
    expect(run.stderr).toMatch(/is a lint run, .* does not run live under a cap/);
    expect(run.status).toBe(2);
  }, 60_000);

  test("with the cap in the config and no ENGRAM_SPEND_ROOT, a pinned live run reads the default root in its home; over the cap it pauses before its first session, exit 4, calling no model", () => {
    const home = fresh();
    const out = join(fresh(), "out");
    // Another checkout's live run billed 5.28 dollars into the shared default root, over a cap of 5.
    spent(join(home, ".engram", "spend"), "elsewhere", 5.28);
    const config = pinnedB3();
    const raw = JSON.parse(readFileSync(config, "utf8")) as Record<string, unknown>;
    writeFileSync(config, JSON.stringify({ ...raw, spend_cap_usd: 5 }));
    const run = runScript(
      ["--config", config, "--out", out, "--live", "--model", M1, "--cassettes", fresh()],
      { HOME: home, USERPROFILE: home },
    );
    expect(run.stdout).toMatch(/spend cap: 5 billed US dollars \(spend_cap_usd\)/);
    expect(run.stdout).toMatch(/paused at the programme's spend cap/);
    expect(run.status).toBe(4);
    expect(run.stdout).toMatch(/model calls: 0 new, 0 from cassettes/);
    expect(JSON.parse(readFileSync(join(out, "summary.json"), "utf8")).stopped).toMatchObject({
      reason: "spend cap",
      billed_usd: 5.28,
      cap_usd: 5,
      source: "spend_cap_usd",
    });
  }, 60_000);

  test("make spend prints the billed total under the default root, offline, and what is left under the cap", () => {
    const home = fresh();
    spent(join(home, ".engram", "spend"), "pilot-h1", 1.5);
    spent(join(home, ".engram", "spend", "copied-from-laptop"), "pilot-h4", 0.25);
    const run = spawnSync(process.execPath, [join(REPO, "packages/runner/scripts/spend.ts")], {
      env: { ...keyless({ HOME: home, USERPROFILE: home, [CAP_ENV]: "250" }), ENGRAM_OFFLINE: "1" },
      encoding: "utf8",
    });
    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/billed so far: 1\.75 US dollars/);
    expect(run.stdout).toMatch(/pilot-h1: 1 calls, 1\.5/);
    expect(run.stdout).toMatch(/cap: 250 \(ENGRAM_SPEND_CAP_USD\); left: 248\.25/);
  }, 60_000);
});
