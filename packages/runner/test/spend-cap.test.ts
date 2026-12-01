// Card X22: the runner enforces the programme-wide spend cap in billed
// dollars. Before each session of a live run it sums the paid calls of every
// run folder under the runs root, each converted from the ledger's catalogue
// dollars to billed dollars by its model's list-to-catalogue ratio, input and
// output apart, and pauses when the next session could cross the cap. Fake
// ledgers and pi-ai's faux provider stand in for real runs; nothing here
// reaches the network.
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
import type { UsageRecord } from "@engram/model";
import { afterAll, describe, expect, test } from "vitest";
import { type Condition, readRunnerConfig } from "../src/config.ts";
import { RunJournal, runFingerprint } from "../src/journal.ts";
import { liveConfig, liveOptions } from "../src/live.ts";
import { EVENTS_FILE, runConfig } from "../src/run.ts";
import {
  billedUsd,
  CAP_ENV,
  type CapSetting,
  capSetting,
  keepSpentLedger,
  RATIOS_FILE,
  type Ratios,
  readRatios,
  SpendCap,
  SpendCapRefused,
} from "../src/spend-cap.ts";
import { FAUX_MODEL, fauxLive } from "./live-fakes.ts";
import { B3 } from "./paths.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const M1 = "openrouter/deepseek/deepseek-v4-pro-0813";
const GLM = "openrouter/z-ai/glm-5.3-flash";
const TERRA = "openrouter/openai/gpt-6.1-terra";
const FREE = "openrouter/free/model:free";

/**
 * The faux model reports 10 input and 5 output tokens a call, its cost split
 * evenly (live-fakes.ts): at a catalogue price of 500 and 1,000 dollars per
 * million, a call of 0.01 is 0.005 of input and 0.005 of output, billed at 2
 * and 3 times that: 0.025 a call, 0.05 a two-call session.
 */
const RATIOS: Ratios = new Map([
  [FAUX_MODEL, { catalogue: { input: 500, output: 1000 }, ratio: { input: 2, output: 3 } }],
  [FREE, { catalogue: { input: 0, output: 0 }, ratio: { input: 0, output: 0 } }],
]);
const CALL = 0.025;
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

const paid = (model: string, input: number, output: number, cost: number): UsageRecord => ({
  key: `k-${input}-${output}-${cost}`,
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
const scripted = paid("scripted/scripted-1", 0, 0, 0);

const ledger = (dir: string, records: readonly UsageRecord[], file = "usage.jsonl") => {
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, file), records.map((r) => `${JSON.stringify(r)}\n`).join(""));
};
const runFile = (dir: string, identity: object) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "run.json"), `${JSON.stringify(identity)}\n`);
};

const env = (usd: number): CapSetting => ({ usd, source: CAP_ENV });
const open = (root: string, dir: string, usd: number, models = [FAUX_MODEL], resume = false) =>
  SpendCap.open({ cap: env(usd), root, dir, models, ratios: RATIOS, resume });

describe("billed dollars: each paid call converted by its model's ratio, input and output apart", () => {
  test("the committed ratios: M1 at twice the catalogue, GLM's input and output at their own ratios", () => {
    const ratios = readRatios(join(REPO, RATIOS_FILE));
    // A million tokens each way at M1's catalogue price (0.66, 1.98) bills at its list price (1.32, 3.96).
    expect(billedUsd(paid(M1, 1e6, 1e6, 2.64), ratios)).toBeCloseTo(5.28, 9);
    // GLM's list over catalogue is 0.266 for input and 0.1568 for output: one ratio for both would be wrong.
    expect(billedUsd(paid(GLM, 1e6, 0, 0.15), ratios)).toBeCloseTo(0.0399, 9);
    expect(billedUsd(paid(GLM, 0, 1e6, 0.5), ratios)).toBeCloseTo(0.0784, 9);
    // What the ledger charged beyond input and output (cache reads) is billed at the higher ratio.
    expect(billedUsd(paid(M1, 1e6, 0, 0.66 + 0.022), ratios)).toBeCloseTo(1.32 + 0.044, 9);
  });

  test("a hit spends nothing, a free model bills 0, and a model with no ratio bills nothing only when it paid nothing", () => {
    expect(billedUsd(hit, RATIOS)).toBe(0);
    expect(billedUsd(paid(FREE, 1000, 1000, 0), RATIOS)).toBe(0);
    expect(billedUsd(scripted, RATIOS)).toBe(0);
    expect(billedUsd(paid("openrouter/x/unpriced", 10, 5, 0.01), RATIOS)).toBeUndefined();
    expect(billedUsd(fauxCall(), RATIOS)).toBeCloseTo(CALL, 12);
  });

  test("the pilots' judge has a list price and no ratio: pi-ai 1.3.0's catalogue does not price it", () => {
    const ratios = readRatios(join(REPO, RATIOS_FILE));
    expect(ratios.has(M1)).toBe(true);
    expect(ratios.has(TERRA)).toBe(false);
  });
});

describe("the sum over every run under the runs root", () => {
  test("every folder's ledger, nested ones included, hits and scripted calls at 0; a usage.json when there is no usage.jsonl", () => {
    const root = fresh();
    ledger(join(root, "a"), [fauxCall(), hit, scripted]);
    ledger(join(root, "suite", "member"), [fauxCall(), fauxCall()]);
    // A lint run writes its ledger whole, once, as usage.json.
    mkdirSync(join(root, "lint"), { recursive: true });
    writeFileSync(
      join(root, "lint", "usage.json"),
      JSON.stringify({ config: "l", calls: {}, usage: [fauxCall()] }),
    );
    // A journaled run's usage.json repeats its usage.jsonl: read once.
    writeFileSync(
      join(root, "a", "usage.json"),
      JSON.stringify({ config: "a", calls: {}, usage: [fauxCall(), hit, scripted] }),
    );
    // Live cassettes are not a ledger.
    ledger(join(root, "x-live", "openrouter", "m", "cassettes"), [fauxCall()]);
    const cap = open(root, join(root, "mine"), 100);
    expect(cap.billed([])).toBeCloseTo(4 * CALL, 12);
    // This run's own ledger is the one it holds in memory.
    expect(cap.billed([fauxCall()])).toBeCloseTo(5 * CALL, 12);
  });

  test("a ledger appended to since the last check is read again, and one rewritten from the start too", () => {
    const root = fresh();
    ledger(join(root, "a"), [fauxCall()]);
    const cap = open(root, join(root, "mine"), 100);
    expect(cap.billed([])).toBeCloseTo(CALL, 12);
    ledger(join(root, "a"), [fauxCall()]);
    // A half-written last line (a process writing it now) is not read yet.
    appendFileSync(join(root, "a", "usage.jsonl"), '{"key":"half');
    expect(cap.billed([])).toBeCloseTo(2 * CALL, 12);
    writeFileSync(join(root, "a", "usage.jsonl"), "");
    expect(cap.billed([])).toBe(0);
  });

  test("a sharded run counts every shard's ledger, and the merge of them once", () => {
    const root = fresh();
    const shards = [1, 2].map((i) => join(root, `h-shard-${i}-of-2`));
    for (const [i, dir] of shards.entries()) {
      runFile(dir, {
        config: "h",
        fingerprint: `f${i}`,
        shard: { index: i + 1, count: 2 },
        unsharded: "u",
      });
      ledger(dir, [fauxCall(), fauxCall()]);
    }
    const cap = open(root, join(root, "mine"), 100);
    expect(cap.billed([])).toBeCloseTo(4 * CALL, 12);
    // MERGE=2 writes the shards' ledgers concatenated into h: the same calls.
    runFile(join(root, "h"), { config: "h", fingerprint: "u" });
    for (const dir of shards) {
      appendFileSync(join(root, "h", "usage.jsonl"), readFileSync(join(dir, "usage.jsonl")));
    }
    expect(cap.billed([])).toBeCloseTo(4 * CALL, 12);
    // With a shard folder gone, the merged ledger counts (and the other shard with it: over, never under).
    rmSync(shards[1] as string, { recursive: true });
    expect(cap.billed([])).toBeCloseTo(6 * CALL, 12);
  });

  test("shards running at once see each other's spend before each session: the overshoot is at most one session a shard", () => {
    const root = fresh();
    const dirs = [1, 2].map((i) => join(root, `h-shard-${i}-of-2`));
    const caps = dirs.map((dir) => open(root, dir, 0.2));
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
        const session = [fauxCall(), fauxCall()];
        (ledgers[i] as UsageRecord[]).push(...session);
        ledger(dirs[i] as string, session);
      }
    }
    const spent = (ledgers[0]?.length ?? 0) * CALL + (ledgers[1]?.length ?? 0) * CALL;
    expect(spent).toBeLessThanOrEqual(0.2 + 2 * SESSION + 1e-12);
    // Each stopped on the programme's spend, the other shard's included, not on its own alone.
    for (const stop of stops) {
      expect(stop?.reason).toBe("spend cap");
      expect(stop?.billed_usd).toBeCloseTo(spent, 9);
    }
    expect(spent).toBeCloseTo(0.2, 9);
  });

  test("a ledger the check cannot read, or a paid call of a model with no ratio, refuses: it would undercount", () => {
    const root = fresh();
    ledger(join(root, "bad"), []);
    writeFileSync(join(root, "bad", "usage.jsonl"), "not json\n");
    expect(() => open(root, join(root, "mine"), 100)).toThrow(SpendCapRefused);
    expect(() => open(root, join(root, "mine"), 100)).toThrow(/cannot read/);
    rmSync(join(root, "bad"), { recursive: true });
    ledger(join(root, "other"), [paid("openrouter/x/unpriced", 10, 5, 0.01)]);
    expect(() => open(root, join(root, "mine"), 100)).toThrow(
      /openrouter\/x\/unpriced.*no recorded list-to-catalogue ratio/,
    );
  });
});

describe("starting under a cap", () => {
  test("a model with no recorded ratio refuses to start; a scripted model needs none", () => {
    const root = fresh();
    expect(() => open(root, join(root, "run"), 100, [FAUX_MODEL, TERRA])).toThrow(
      new RegExp(`${TERRA}.*no recorded list-to-catalogue ratio`),
    );
    expect(() => open(root, join(root, "run"), 100, [FAUX_MODEL, "scripted/judge"])).not.toThrow();
  });

  test("a run folder outside the runs root refuses: no later run would count its spend", () => {
    const root = fresh();
    expect(() => open(root, join(fresh(), "run"), 100)).toThrow(/outside the runs root/);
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

  test("a fresh run over a folder whose ledger holds paid calls keeps it aside, still counted; an unpaid one is left to be replaced", () => {
    const root = fresh();
    const dir = join(root, "run-live");
    ledger(dir, [fauxCall(), hit]);
    keepSpentLedger(dir);
    expect(existsSync(join(dir, "usage.jsonl"))).toBe(false);
    expect(existsSync(join(dir, "spent-1.usage.jsonl"))).toBe(true);
    // The run's own folder is still read for what an earlier run there spent.
    expect(open(root, dir, 100).billed([])).toBeCloseTo(CALL, 12);
    ledger(dir, [fauxCall()]);
    keepSpentLedger(dir);
    expect(existsSync(join(dir, "spent-2.usage.jsonl"))).toBe(true);
    expect(open(root, dir, 100).billed([])).toBeCloseTo(2 * CALL, 12);
    // A replay's ledger (hits) and a fixture run's (scripted) spent nothing: nothing is kept.
    ledger(dir, [hit, scripted]);
    keepSpentLedger(dir);
    expect(existsSync(join(dir, "usage.jsonl"))).toBe(true);
    expect(existsSync(join(dir, "spent-3.usage.jsonl"))).toBe(false);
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

  test("a run pauses before the session that could cross the cap, keeps its sessions, and resumes under a raised cap", async () => {
    const root = fresh();
    // Another run spent one call.
    ledger(join(root, "other"), [fauxCall(), hit]);
    const dir = join(root, "run-live");
    const config = live({ ...one, conditions: ["C2", "C3", "C5"] as Condition[] });
    const provider = fauxLive({ cost: 0.01 });
    // Before session 1: 0.025 spent, no session seen yet. Before session 2:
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

    const again = journalFor(dir, config, open(root, dir, 1, [FAUX_MODEL], true), true);
    const rest = await runConfig(config, {
      ...liveOptions(config, provider.models, {}),
      journal: again,
    });
    again.close();
    expect(rest.stopped).toBeUndefined();
    expect(rest.resumed).toBe(2);
    expect(rest.sessions).toBe(3);
    expect(rest.calls).toEqual({ new: 2, cached: 0 });
  }, 120_000);

  test("a resumed run estimates its first session from the sessions it resumed", () => {
    const root = fresh();
    const dir = join(root, "run");
    // Two sessions resumed, 0.1 billed: 0.05 a session, 0.055 with the margin.
    const resumed = [fauxCall(), fauxCall(), fauxCall(), fauxCall()];
    expect(open(root, dir, 0.16, [FAUX_MODEL], true).check(resumed, 2)).toBeUndefined();
    expect(open(root, dir, 0.15, [FAUX_MODEL], true).check(resumed, 2)).toMatchObject({
      reason: "spend cap",
      billed_usd: 0.1,
      next_session_usd: 0.055,
    });
  });

  test("with no cap the run is as it was: every session runs", async () => {
    const root = fresh();
    const dir = join(root, "run");
    const config = live({ ...one, conditions: ["C2", "C3", "C5"] as Condition[] });
    const journal = journalFor(dir, config, undefined);
    const result = await runConfig(config, {
      ...liveOptions(config, fauxLive({ cost: 0.01 }).models, {}),
      journal,
    });
    journal.close();
    expect(result.stopped).toBeUndefined();
    expect(result.sessions).toBe(3);
  }, 120_000);
});

describe("make run under a cap", () => {
  const RUNS = join(REPO, ".engram", "runs");
  const tag = `x22-test-${process.pid}`;
  const made: string[] = [];
  afterAll(() => {
    for (const dir of made) rmSync(dir, { recursive: true, force: true });
  });
  /** run.ts as `make run` calls it, never offline (so the live guards pass), with a cap. */
  const runScript = (args: string[], cap: string) =>
    spawnSync(process.execPath, [join(REPO, "packages/runner/scripts/run.ts"), ...args], {
      env: { ...process.env, ENGRAM_OFFLINE: "0", [CAP_ENV]: cap },
      encoding: "utf8",
    });

  test("a live run on a model with no recorded ratio refuses before any session, exit 2", () => {
    const out = join(RUNS, `${tag}-terra`);
    made.push(out);
    const run = runScript(
      ["--config", B3, "--out", out, "--live", "--model", TERRA, "--cassettes", fresh()],
      "250",
    );
    expect(run.stderr).toMatch(/no recorded list-to-catalogue ratio/);
    expect(run.status).toBe(2);
    expect(existsSync(out)).toBe(false);
  }, 60_000);

  test("a live run when the programme has already spent the cap pauses before its first session, exit 4, calling no model", () => {
    const spent = join(RUNS, `${tag}-spent`);
    const out = join(RUNS, `${tag}-m1`);
    made.push(spent, out);
    // A million tokens each way of M1: 5.28 billed dollars, over a cap of 5.
    ledger(spent, [paid(M1, 1e6, 1e6, 2.64)]);
    const run = runScript(
      ["--config", B3, "--out", out, "--live", "--model", M1, "--cassettes", fresh()],
      "5",
    );
    expect(run.stdout).toMatch(/paused at the programme's spend cap/);
    expect(run.status).toBe(4);
    expect(run.stdout).toMatch(/model calls: 0 new, 0 from cassettes/);
    expect(JSON.parse(readFileSync(join(out, "summary.json"), "utf8")).stopped).toMatchObject({
      reason: "spend cap",
      cap_usd: 5,
    });
  }, 60_000);
});
