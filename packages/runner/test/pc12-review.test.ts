// Card PC12's review fix pass: the class rule for every config that is not
// interim (pipeline pilot copies and registered configs too, at run time and
// at count time), every request sent counted and paced under 15 a minute, the
// interim judges sent reasoning off with room for a verdict, the go or no-go
// hold failing on the judge's parse rate, and the interim command's exits.
// Fakes and temporary folders only: nothing here reaches the network.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { Api, Context, Model } from "@earendil-works/pi-ai";
import type { UsageRecord } from "@engram/model";
import { afterAll, describe, expect, test } from "vitest";
import type { LiveModels } from "../src/answers.ts";
import { type RunnerConfig, readRunnerConfig } from "../src/config.ts";
import {
  classRefusal,
  freeOnly,
  GO_FILE,
  goStatus,
  INTERIM_JUDGE_MIN_TOKENS,
  InterimWatch,
  RequestMeter,
  readFreeEndpoints,
  readManifest,
  requestsOn,
  setGo,
} from "../src/interim.ts";
import { builtinLiveModels, liveConfig } from "../src/live.ts";
import { readMemInvConfig } from "../src/mem-inv-probe.ts";
import { catalogueEntry } from "../src/research/cost-shapes.ts";

/** A GateMem or MEM-INV-Bench config, read as the runner reads it. */
const readAny = (path: string): RunnerConfig => {
  const raw = JSON.parse(readFileSync(path, "utf8")) as { benchmark?: string };
  return (
    raw.benchmark === "mem-inv-bench" ? readMemInvConfig(path) : readRunnerConfig(path)
  ) as RunnerConfig;
};

const REPO = resolve(import.meta.dirname, "../../..");
const CONFIGS = join(REPO, "research/configs");
const INTERIM = join(CONFIGS, "interim");
const GEMMA = "openrouter/google/gemma-4-31b-it:free";
const SUPER_VL = "openrouter/nvidia/nemotron-3.5-super-vl:free";
const M1 = "openrouter/qwen/qwen4-35b-a3b";

const temps: string[] = [];
const fresh = () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-pc12r-"));
  temps.push(dir);
  return dir;
};
afterAll(() => {
  for (const d of temps) rmSync(d, { recursive: true, force: true });
});

describe("finding 3: every config that is not interim refuses a free model", () => {
  test.each([
    ["pilot-h1-smoke-gatemem.json"],
    ["pilot-h1-smoke-mem-inv.json"],
    ["pilot-h1-b1.json"],
    ["h1-gatemem.json"],
  ])("%s refuses a free answer model and a free judge at run time", (name) => {
    const config = readAny(join(CONFIGS, name));
    const answerModel = config.openrouter_provider?.answer_model;
    const answer = {
      ...config,
      ...(config.openrouter_provider
        ? { openrouter_provider: { ...config.openrouter_provider, answer_model: GEMMA } }
        : {}),
    } as typeof config;
    expect(() => liveConfig(answer, { model: GEMMA, repo: REPO, env: {} })).toThrow(
      /would call a free endpoint/,
    );
    const judged = {
      ...config,
      judge: { ...(config.judge ?? { temperature: 0, max_tokens: 4096 }), model: SUPER_VL },
    } as typeof config;
    expect(() => liveConfig(judged, { model: answerModel ?? M1, repo: REPO, env: {} })).toThrow(
      /free endpoint: judge/,
    );
  });

  test("the rule reads the kind of no config: a pipeline names a free model and is refused", () => {
    expect(
      classRefusal({ name: "pilot-h1-b1", kind: "pipeline", benchmark: "gatemem" }, [
        { role: "answer", model: M1 },
        { role: "judge", model: SUPER_VL },
      ]),
    ).toMatch(/would call a free endpoint: judge/);
    expect(
      classRefusal({ name: "anything", kind: "pipeline", benchmark: "lint" }, [
        { role: "lint", model: GEMMA },
      ]),
    ).toMatch(/would call a free endpoint: lint/);
  });

  test("an interim lint config is counted, never refused at count time", () => {
    expect(
      classRefusal(
        { name: "interim-h3", kind: "experiment", benchmark: "fault-set" },
        [{ role: "answer", model: GEMMA }],
        { live: false },
      ),
    ).toBeUndefined();
  });

  test("COUNT=1 refuses a pilot copy that names a free model, exit 2, before any data is read", () => {
    const raw = JSON.parse(readFileSync(join(CONFIGS, "pilot-h1-smoke-mem-inv.json"), "utf8"));
    const dir = fresh();
    const copy = {
      ...raw,
      model: GEMMA,
      data: resolve(CONFIGS, raw.data),
      cassettes: join(dir, "cassettes"),
    };
    const path = join(dir, "pilot-copy.json");
    writeFileSync(path, JSON.stringify(copy));
    const out = join(dir, "out");
    const run = spawnSync(
      process.execPath,
      [join(REPO, "packages/runner/scripts/run.ts"), "--config", path, "--out", out, "--count"],
      { encoding: "utf8", env: { ...process.env, ENGRAM_OFFLINE: "1" } },
    );
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/would call a free endpoint: answer/);
  });
});

describe("finding 4: every request sent is counted and paced", () => {
  const model = (id: string) =>
    ({
      provider: "openrouter",
      id,
      api: "openai-completions",
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    }) as unknown as Model<Api>;
  const context = { messages: [] } as unknown as Context;

  test("a request that fails is counted like one that returns", async () => {
    const dir = fresh();
    let t = Date.parse("2026-12-28T10:00:00.000Z");
    const meter = new RequestMeter({
      dir,
      config: "interim-h1-gatemem",
      now: () => new Date(t),
      sleep: async (ms) => {
        t += ms;
      },
    });
    const live: LiveModels = {
      getModel: () => undefined,
      completeSimple: async () => {
        throw new Error("429 rate limited");
      },
    };
    const guarded = freeOnly(live, new Set([GEMMA]), meter);
    await expect(
      guarded.completeSimple(model("google/gemma-4-31b-it:free"), context),
    ).rejects.toThrow(/429/);
    expect(requestsOn(dir, "2026-12-28")).toBe(1);
    expect(meter.sent).toBe(1);
  });

  test("no more than 15 requests in any minute, across runs sharing the ledger", async () => {
    const dir = fresh();
    let t = Date.parse("2026-12-28T10:00:00.000Z");
    const slept: number[] = [];
    const clock = () => new Date(t);
    const sleep = async (ms: number) => {
      slept.push(ms);
      t += ms;
    };
    const a = new RequestMeter({ dir, config: "interim-a", now: clock, sleep });
    const b = new RequestMeter({ dir, config: "interim-b", now: clock, sleep });
    const times: number[] = [];
    for (let i = 0; i < 40; i++) {
      await (i % 2 === 0 ? a : b).before(GEMMA);
      times.push(t);
      t += 1000;
    }
    for (const at of times) {
      expect(times.filter((x) => x > at - 60_000 && x <= at).length).toBeLessThanOrEqual(15);
    }
    expect(slept.length).toBeGreaterThan(0);
    expect(requestsOn(dir, "2026-12-28")).toBe(40);
  });

  test("the day's budget counts the shared request ledger, not usage records", () => {
    const dir = fresh();
    const meterDay = "2026-12-28";
    writeFileSync(
      join(dir, `${meterDay}-host-1.requests`),
      `${JSON.stringify({ at: `${meterDay}T09:00:00.000Z`, model: GEMMA, config: "interim-x" })}\n`.repeat(
        797,
      ),
    );
    const run = fresh();
    setGo(run);
    const watch = new InterimWatch({
      dir: run,
      requests: dir,
      perDay: 800,
      sessionRequests: 7,
      clock: () => new Date(`${meterDay}T12:00:00.000Z`),
    });
    expect(watch.check({ ledger: [], sessions: 11 })?.reason).toBe("request budget");
  });
});

describe("finding 5: the interim judges reason off, with room for a verdict", () => {
  test("pi-ai sends reasoning off to every free model, and each endpoint lists the parameter", () => {
    const models = builtinLiveModels();
    for (const m of Object.values(readFreeEndpoints(REPO).models)) {
      const entry = catalogueEntry(models, m.model);
      expect(entry.found, m.model).toBe(true);
      expect(entry.can_turn_reasoning_off, m.model).toBe(true);
      expect(entry.off_effort, m.model).toBe("none");
      const listing = JSON.parse(readFileSync(join(REPO, m.endpoint?.source as string), "utf8"));
      const found = listing.data.endpoints.find((e: { tag: string }) => e.tag === m.endpoint?.tag);
      expect(found.supported_parameters, m.model).toContain("reasoning");
    }
  });

  test("every interim judge has room for a verdict", () => {
    for (const run of readManifest(REPO).runs) {
      const written = JSON.parse(readFileSync(join(INTERIM, run.config), "utf8"));
      if (written.judge === undefined) continue;
      expect(written.judge.max_tokens, run.config).toBeGreaterThanOrEqual(INTERIM_JUDGE_MIN_TOKENS);
    }
    const h2 = JSON.parse(readFileSync(join(INTERIM, "interim-h2-medium.json"), "utf8"));
    expect(h2.judge.max_tokens).toBe(INTERIM_JUDGE_MIN_TOKENS);
  });

  const rows = (parsed: boolean[]) =>
    parsed.map((ok, i) => ({
      item: `i${i}`,
      condition: "C2",
      store: "mem0",
      seed: 1,
      judge: { judge: { parse_ok: ok } },
    }));
  const journal = (r: unknown[]) => ({
    ledger: [] as UsageRecord[],
    sessions: r.length,
    forEachRow: (fn: (row: unknown) => void) => {
      for (const x of r) fn(x);
    },
  });

  test("nine of ten verdicts parsed: held for the operator's go", () => {
    const dir = fresh();
    const watch = new InterimWatch({ dir, requests: fresh(), perDay: 800, sessionRequests: 7 });
    const stop = watch.check(journal(rows([...Array(9).fill(true), false])));
    expect(stop?.reason).toBe("go or no-go");
    expect(goStatus(dir)).toBe("held");
  });

  test("eight of ten parsed: the run fails the check, recorded, and no go can resume it", () => {
    const dir = fresh();
    const watch = new InterimWatch({ dir, requests: fresh(), perDay: 800, sessionRequests: 7 });
    const stop = watch.check(journal(rows([...Array(8).fill(true), false, false])));
    expect(stop).toMatchObject({
      reason: "go or no-go",
      failed: { verdicts: 10, parsed: 8 },
    });
    expect(goStatus(dir)).toBe("failed");
    const record = JSON.parse(readFileSync(join(dir, GO_FILE), "utf8"));
    expect(record.unparsed).toEqual(["i8@C2", "i9@C2"]);
  });

  test("a LongMemEval verdict parses when its reply is not empty", () => {
    const dir = fresh();
    const watch = new InterimWatch({ dir, requests: fresh(), perDay: 800, sessionRequests: 5 });
    const lme = Array.from({ length: 10 }, (_, i) => ({
      item: `q${i}`,
      condition: "C2",
      store: "mem0",
      seed: 1,
      judge: { reply: i < 2 ? "" : "yes", label: i >= 2 },
    }));
    expect(watch.check(journal(lme))).toMatchObject({ failed: { verdicts: 10, parsed: 8 } });
  });
});

describe("finding 6: the interim command's exits", () => {
  const env = (extra: Record<string, string>) => {
    const out: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (!["OPENROUTER_API_KEY", "VITEST", "ENGRAM_SPEND_CAP_USD"].includes(k)) out[k] = v;
    }
    const home = fresh();
    return { ...out, HOME: home, USERPROFILE: home, ENGRAM_OFFLINE: "0", ...extra };
  };
  const interim = (args: string[], extra: Record<string, string>) =>
    spawnSync(process.execPath, [join(REPO, "packages/runner/scripts/interim.ts"), ...args], {
      env: env(extra),
      encoding: "utf8",
    });

  test("ENGRAM_PRICE_LISTINGS outside the test runner is a refusal, exit 2, not a crash", () => {
    const run = interim(["--config", join(INTERIM, "h1.json"), "--out", join(fresh(), "o")], {
      OPENROUTER_API_KEY: "placeholder-not-a-key",
      ENGRAM_PRICE_LISTINGS: fresh(),
    });
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/seam for the runner's tests only/);
  });

  test("a resume refused at the endpoint check records no go", () => {
    const out = join(fresh(), "o");
    const member = join(out, "interim-h1-gatemem");
    mkdirSync(member, { recursive: true });
    writeFileSync(join(member, GO_FILE), JSON.stringify({ status: "held" }));
    const listings = fresh();
    // No listing files: the endpoint check cannot read them and refuses.
    const run = spawnSync(
      process.execPath,
      [
        join(REPO, "packages/runner/scripts/interim.ts"),
        "--config",
        join(INTERIM, "h1.json"),
        "--out",
        out,
        "--resume",
        "--go",
      ],
      {
        encoding: "utf8",
        env: {
          ...env({ OPENROUTER_API_KEY: "placeholder-not-a-key", ENGRAM_PRICE_LISTINGS: listings }),
          VITEST: "true",
        },
      },
    );
    expect(run.status).toBe(2);
    expect(goStatus(member)).toBe("held");
  });

  test("the Makefile forwards MODEL=, so the script refuses it rather than ignoring it", () => {
    const makefile = readFileSync(join(REPO, "Makefile"), "utf8");
    const recipe = makefile.slice(
      makefile.indexOf("\ninterim:"),
      makefile.indexOf("\ninterim-configs:"),
    );
    expect(recipe).toContain('$(if $(MODEL),--model "$(MODEL)")');
    expect(dirname(REPO)).toBeTruthy();
  });
});
