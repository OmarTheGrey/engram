// Card TW48: `MODEL=local/<name>` is one more live model. builtinLiveModels()
// resolves it through the `local` provider; a live run on it is allowed under
// ENGRAM_OFFLINE=1, since it reaches no network, while every other provider is
// refused there as before; its cassettes sit in a folder of its build; it is
// metered at zero; and a replay of its cassettes makes zero new calls. The
// engine is the scripted stand-in, so no weights and no network are needed.
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { LOCAL_API, localModelId, readLocalModels, standInEngine } from "@engram/model";
import { afterAll, describe, expect, test } from "vitest";
import { readRunnerConfig } from "../src/config.ts";
import { liveJudgeCall } from "../src/judge.ts";
import {
  builtinLiveModels,
  LiveRunRefused,
  liveConfig,
  liveOptions,
  replayConfig,
  replayOptions,
} from "../src/live.ts";
import { runConfig } from "../src/run.ts";
import { SpendCap } from "../src/spend-cap.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const RN1 = join(REPO, "research/configs/rn1-gatemem-probe.json");
const rn1 = readRunnerConfig(RN1);
const [QWEN] = readLocalModels();
if (QWEN === undefined) throw new Error("no local model registered");
const SHORT = `local/${QWEN.name}`;
const CPU = localModelId(QWEN, "cpu");
const OFFLINE = { ENGRAM_OFFLINE: "1" };
const temp: string[] = [];
const fresh = () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-tw48-run-"));
  temp.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of temp) rmSync(dir, { recursive: true, force: true });
});

describe("MODEL=local/<name> resolves through builtinLiveModels()", () => {
  test("the local provider lists the build ENGRAM_LOCAL_BACKEND names, on its own API", () => {
    const model = builtinLiveModels().getModel("local", CPU.slice("local/".length));
    expect(model).toMatchObject({ provider: "local", api: LOCAL_API });
    expect(model?.cost).toEqual({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
  });

  test("every built-in provider still resolves as before", () => {
    const live = builtinLiveModels();
    expect(live.getModel("openai", "gpt-4o")).toBeDefined();
    expect(live.getModel("openrouter", "openai/gpt-4o")?.api).toBe("openai-completions");
    expect(live.getModel("openrouter", "openai/gpt-6.1-terra")).toBeDefined();
  });
});

describe("a live run on a local model", () => {
  test("is allowed under ENGRAM_OFFLINE=1 and records under the build's own folder", () => {
    const config = liveConfig(rn1, { model: SHORT, repo: REPO, env: OFFLINE });
    expect(config.model).toBe(CPU);
    expect(config.cassettes).toBe(
      join(REPO, ".engram", "runs", "rn1-gatemem-probe-live", ...CPU.split("/"), "cassettes"),
    );
    expect(() => liveOptions(config, builtinLiveModels(), OFFLINE)).not.toThrow();
  });

  test("another build is another folder: ENGRAM_LOCAL_BACKEND=cuda records apart from cpu", () => {
    const cuda = liveConfig(rn1, {
      model: SHORT,
      repo: REPO,
      env: { ...OFFLINE, ENGRAM_LOCAL_BACKEND: "cuda" },
    });
    expect(cuda.model).toBe(localModelId(QWEN, "cuda"));
    expect(cuda.cassettes).not.toBe(
      liveConfig(rn1, { model: SHORT, repo: REPO, env: {} }).cassettes,
    );
  });

  test("every other provider is still refused under ENGRAM_OFFLINE=1", () => {
    expect(() => liveConfig(rn1, { model: "openai/gpt-4o", repo: REPO, env: OFFLINE })).toThrow(
      LiveRunRefused,
    );
    const config = liveConfig(rn1, { model: "openai/gpt-4o", repo: REPO, env: {} });
    expect(() => liveOptions(config, builtinLiveModels(), OFFLINE)).toThrow(/ENGRAM_OFFLINE=1/);
    const judged = { ...liveConfig(rn1, { model: SHORT, repo: REPO, env: OFFLINE }) };
    expect(() =>
      liveOptions({ ...judged, judge: { model: "openai/gpt-4o" } }, builtinLiveModels(), OFFLINE),
    ).toThrow(/ENGRAM_OFFLINE=1/);
  });

  test("an unknown local model or a stale fingerprint is refused before any session", () => {
    expect(() => liveConfig(rn1, { model: "local/nope", repo: REPO, env: {} })).toThrow(
      LiveRunRefused,
    );
    expect(() =>
      liveConfig(rn1, { model: `${SHORT}/cpu-000000000000`, repo: REPO, env: {} }),
    ).toThrow(/fingerprint/);
  });

  test("is metered at zero and runs under a spend cap with no ratio", () => {
    const root = fresh();
    const spend = SpendCap.open({
      cap: { usd: 1, source: "ENGRAM_SPEND_CAP_USD" },
      root,
      config: "rn1-gatemem-probe",
      dir: fresh(),
      models: [{ model: CPU, routing: undefined }],
      ratios: new Map(),
    });
    spend.record({
      key: "k",
      model: CPU,
      hit: false,
      input_tokens: 900,
      output_tokens: 40,
      cost_usd: 0,
    });
    expect(spend.billed()).toBe(0);
  });

  test("records at no cost with the network off, and a replay makes zero new calls", async () => {
    const cassettes = join(fresh(), "cassettes");
    const engine = standInEngine();
    const config = liveConfig(rn1, { model: SHORT, repo: REPO, cassettes, env: OFFLINE });
    const live = builtinLiveModels({ local: { engine } });
    const first = await runConfig(config, liveOptions(config, live, OFFLINE));
    expect(first.calls.new).toBeGreaterThan(0);
    expect(first.calls.cached).toBe(0);
    expect(engine.seen.map((g) => g.seed)).toEqual(engine.seen.map(() => 1));
    expect(readdirSync(cassettes)).toHaveLength(first.calls.new);

    const again = replayConfig(rn1, { model: SHORT, repo: REPO, cassettes, env: OFFLINE });
    expect(again.model).toBe(CPU);
    const replay = await runConfig(again, replayOptions(again));
    expect(replay.calls).toEqual({ new: 0, cached: first.calls.new });
    expect(replay.rows).toEqual(first.rows);
    expect(engine.seen).toHaveLength(first.calls.new);
  }, 120_000);
});

describe("a bad ENGRAM_LOCAL_BACKEND", () => {
  test("leaves every other provider resolvable, and refuses a local run naming it", () => {
    const live = builtinLiveModels({ local: { env: { ENGRAM_LOCAL_BACKEND: "metal" } } });
    expect(live.getModel("openai", "gpt-4o")).toBeDefined();
    expect(() =>
      liveConfig(rn1, { model: SHORT, repo: REPO, env: { ENGRAM_LOCAL_BACKEND: "metal" } }),
    ).toThrow(/ENGRAM_LOCAL_BACKEND=metal/);
  });
});

describe("review fix pass", () => {
  test("a local judge resolves to its build, and the judge call reaches the local provider", async () => {
    const judged = { ...rn1, judge: { model: SHORT, temperature: 0, max_tokens: 64 } };
    const config = liveConfig(judged, {
      model: SHORT,
      repo: REPO,
      cassettes: fresh(),
      env: OFFLINE,
    });
    expect(config.judge?.model).toBe(CPU);
    expect(() => liveOptions(config, builtinLiveModels(), OFFLINE)).not.toThrow();
    const engine = standInEngine();
    const call = liveJudgeCall(builtinLiveModels({ local: { engine } }));
    const reply = await call({
      model: config.judge?.model as string,
      messages: [{ role: "user", content: "Is the answer correct?" }],
      seed: 1,
    });
    expect(reply.text).toMatch(/^stand-in reply/);
    expect(engine.seen[0]?.seed).toBe(1);
  });

  test("a replay names an old build's id and reads its folder, needing no weights", () => {
    const old = `${SHORT}/cpu-000000000000`;
    expect(() => liveConfig(rn1, { model: old, repo: REPO, env: {} })).toThrow(/fingerprint/);
    const cassettes = fresh();
    writeFileSync(join(cassettes, "k.json"), "{}");
    const config = replayConfig(rn1, { model: old, repo: REPO, cassettes, env: OFFLINE });
    expect(config.model).toBe(old);
    expect(() =>
      replayConfig(rn1, { model: "local/nope/cpu-000000000000", repo: REPO, cassettes }),
    ).toThrow(/no local model/);
    expect(() => replayConfig(rn1, { model: `${SHORT}/cpu-zz`, repo: REPO, cassettes })).toThrow(
      /backend/,
    );
  });
});
