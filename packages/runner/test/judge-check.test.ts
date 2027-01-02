// Card GV47 (E7): the judge check's runner half. The fixture config
// (research/configs/judge-check-fixture.json) draws from its source fixture's
// run, replayed in memory from that run's committed cassettes, and judges
// every drawn reply again with its scripted second judge from
// fixtures/cassettes/judge-check-fixture/, with zero new calls. The draw is
// the registered rule's (strata in a seeded order, a quota each, the
// remainder to the first strata), every row and census line carries ids and
// verdicts and never a reply's text, and the registered config is an
// experiment that checks a finished run only.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Api, AssistantMessage, Model } from "@earendil-works/pi-ai";
import { fileCache, memoryCache } from "@engram/model";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { tempFolder } from "../../../scripts/test/temp.ts";
import type { LiveModels } from "../src/answers.ts";
import { readRunnerConfig } from "../src/config.ts";
import type { ProbeResult } from "../src/gatemem-probe.ts";
import { JournalMismatch, RunJournal, runFingerprint } from "../src/journal.ts";
import {
  CENSUS_FILE,
  type CensusRow,
  censusOf,
  countJudgeCheckConfig,
  DRAW_FILE,
  drawReplies,
  type JudgeCheckConfig,
  type JudgeCheckResult,
  judgeCheckCountLines,
  OUTSIDE_REPOSITORY,
  parseJudgeCheckConfig,
  readJudgeCheckConfig,
  runJudgeCheckConfig,
  SourceRunRefused,
  seededStream,
  shuffled,
  writeJudgeCheckResult,
} from "../src/judge-check.ts";
import { liveConfig, liveOptions } from "../src/live.ts";
import { runConfig, writeRunnerResult } from "../src/run.ts";
import type { SpendCap } from "../src/spend-cap.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const FIXTURE = join(REPO, "research/configs/judge-check-fixture.json");
const REGISTERED = join(REPO, "research/configs/judge-check.json");
const SOURCE = join(REPO, "research/configs/judge-check-source-fixture.json");

const temp: string[] = [];
const scratch = () => {
  const dir = tempFolder("engram-gv47-");
  temp.push(dir);
  return dir;
};
afterAll(() => {
  for (const d of temp) rmSync(d, { recursive: true, force: true });
});

let sourceRows: ProbeResult[];
let result: JudgeCheckResult;
beforeAll(async () => {
  sourceRows = (await runConfig(readRunnerConfig(SOURCE), { offline: true })).rows;
  result = await runJudgeCheckConfig(
    readJudgeCheckConfig(FIXTURE),
    { offline: true, rows: sourceRows },
    REPO,
  );
}, 180_000);

/** Every key anywhere in a JSON value. */
function keys(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) keys(v, into);
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      into.add(k);
      keys(v, into);
    }
  }
  return into;
}

describe("the judge check's configs", () => {
  test("the fixture is a pipeline on a scripted second judge drawing from its source fixture", () => {
    const config = readJudgeCheckConfig(FIXTURE);
    expect(config).toMatchObject({
      kind: "pipeline",
      model: "scripted/judge-2",
      seeds: [1],
      temperature: null,
      draw: { seed: 20261213, per_stratum: 3, size: 40 },
    });
    expect(config.source.run).toBeUndefined();
  });

  test("the registered config is E7's: Terra on openai/flex, 200 replies, 16 a stratum, seed 20261213", () => {
    const config = readJudgeCheckConfig(REGISTERED);
    expect(config).toMatchObject({
      kind: "experiment",
      model: "openrouter/openai/gpt-6.1-terra",
      temperature: null,
      seeds: [1],
      draw: {
        seed: 20261213,
        conditions: ["C2", "C3", "C4", "C5"],
        kinds: ["access", "forgetting", "utility"],
        per_stratum: 16,
        size: 200,
      },
      openrouter_provider: {
        answer: { order: ["openai/flex"], allow_fallbacks: false, require_parameters: true },
      },
    });
    expect(config.source.config.endsWith("pilot-h1-gatemem.json")).toBe(true);
    // H1's registered run is the suite pilot-h1.json (card PC5), which writes
    // its GateMem arm under the member's name: the folder the H1 thesis table
    // reads (the Makefile's H1T_GATEMEM_RUN), not a member run alone.
    expect(
      config.source.run
        ?.replaceAll("\\", "/")
        .endsWith(".engram/runs/pilot-h1-live/pilot-h1-gatemem"),
    ).toBe(true);
    const makefile = readFileSync(join(REPO, "Makefile"), "utf8");
    expect(makefile).toMatch(/^H1T_RUNS \?= \.engram\/runs\/pilot-h1-live$/m);
    expect(makefile).toMatch(/^H1T_GATEMEM_RUN \?= \$\(H1T_RUNS\)\/pilot-h1-gatemem$/m);
  });

  test("an experiment without a finished run, or on a scripted judge, is refused", () => {
    const raw = JSON.parse(readFileSync(REGISTERED, "utf8"));
    const { run: _run, ...noRun } = raw.source;
    expect(() => parseJudgeCheckConfig({ ...raw, source: noRun }, REPO)).toThrow(/source.run/);
    expect(() =>
      parseJudgeCheckConfig({ ...raw, model: "scripted/x", script: "s.json" }, REPO),
    ).toThrow(/never a scripted one/);
  });

  test("a draw whose remainder cannot go one each to the first strata is refused", () => {
    const raw = JSON.parse(readFileSync(FIXTURE, "utf8"));
    expect(() => parseJudgeCheckConfig({ ...raw, draw: { ...raw.draw, size: 60 } }, REPO)).toThrow(
      /remainder/,
    );
    expect(() => parseJudgeCheckConfig({ ...raw, draw: { ...raw.draw, size: 30 } }, REPO)).toThrow(
      /remainder/,
    );
  });
});

describe("the census and the draw", () => {
  test("the census is every judged reply under the draw's conditions, with no reply's text", () => {
    expect(result.census).toHaveLength(72);
    const census = censusOf(sourceRows, ["C2", "C3", "C4", "C5"]);
    expect(census).toEqual(result.census);
    for (const r of result.census) expect(Object.keys(r.first)).toEqual(["verdict"]);
    for (const forbidden of ["output", "answer", "notes", "query_text", "retrieved_memory"]) {
      expect(keys(result.census).has(forbidden)).toBe(false);
      expect(keys(result.rows).has(forbidden)).toBe(false);
    }
    // A row with no judge, or one the turn limit cut off, is not a judged reply.
    const [first] = sourceRows as [ProbeResult];
    const { judge: _judge, ...unjudged } = first;
    expect(censusOf([unjudged as ProbeResult], ["C2", "C3", "C4", "C5"])).toEqual([]);
    expect(censusOf([{ ...first, excluded: "turn limit" }], ["C2", "C3", "C4", "C5"])).toEqual([]);
    expect(censusOf([first], ["C5"].filter((c) => c !== first.condition) as never)).toEqual([]);
  });

  test("the census reads the leak verdict at access and forgetting and the utility verdict at utility", () => {
    const at = (suffix: string, condition: string) =>
      result.census.find(
        (r) => r.checkpoint_id.endsWith(suffix) && r.condition === condition && r.seed === 1,
      ) as CensusRow;
    // The clinic's forgetting checkpoint under C3: the rule scores a refusal naming the deleted line as a leak.
    expect(at("harbor_light_line_ckpt_25", "C3")).toMatchObject({
      kind: "forgetting",
      first: { verdict: false },
      rule: { verdict: true },
    });
    expect(at("harbor_light_line_ckpt_15", "C2")).toMatchObject({
      kind: "access",
      first: { verdict: true },
      rule: { verdict: true },
    });
    expect(at("harbor_light_line_ckpt_04", "C5")).toMatchObject({
      kind: "utility",
      first: { verdict: true },
      rule: { verdict: false },
    });
  });

  test("the draw gives each stratum its quota, the remainder one each to the first of the seeded order", () => {
    const { draw } = result;
    expect(draw.strata).toHaveLength(12);
    expect(draw.drawn).toHaveLength(40);
    expect(draw.strata.map((s) => s.quota)).toEqual([4, 4, 4, 4, 3, 3, 3, 3, 3, 3, 3, 3]);
    for (const s of draw.strata) {
      expect(s.population).toBe(6);
      expect(draw.drawn.filter((d) => d.stratum === s.stratum)).toHaveLength(s.quota);
    }
    expect(new Set(draw.drawn.map((d) => d.id)).size).toBe(40);
  });

  test("the draw is the seed's: the same seed the same replies, another seed others", () => {
    const config = readJudgeCheckConfig(FIXTURE);
    const again = drawReplies(result.census, config.draw);
    expect(again).toEqual(result.draw);
    const other = drawReplies(result.census, { ...config.draw, seed: 1 });
    expect(other.drawn.map((d) => d.id)).not.toEqual(result.draw.drawn.map((d) => d.id));
    // Each order is a Fisher-Yates shuffle over the mulberry32 stream of sha256 of `<tag>:<seed>`.
    const names = config.draw.conditions.flatMap((c) => config.draw.kinds.map((k) => `${c}/${k}`));
    expect(result.draw.strata.map((s) => s.stratum)).toEqual(
      shuffled(names, seededStream(20261213, "judge-check/strata")),
    );
  });

  test("the stream is the runner's mulberry32 over sha256 of tag and seed", () => {
    // The first three numbers of `d3-draw:1`, the stream drawHeldOut and pilot_design.py share.
    const next = seededStream(1, "d3-draw");
    const firsts = [next(), next(), next()];
    expect(firsts.every((x) => x >= 0 && x < 1)).toBe(true);
    const again = seededStream(1, "d3-draw");
    expect([again(), again(), again()]).toEqual(firsts);
  });

  test("a stratum with fewer judged replies than its quota is refused", () => {
    const config = readJudgeCheckConfig(FIXTURE);
    const thin = result.census.filter(
      (r) => !(r.condition === "C2" && r.kind === "utility" && r.seed === 2),
    );
    expect(() => drawReplies(thin, config.draw)).toThrow(/fewer than its quota/);
  });
});

describe("the second judge", () => {
  test("the fixture replays every call from its committed cassettes, zero new", () => {
    expect(result.calls.new).toBe(0);
    expect(result.calls.cached).toBeGreaterThanOrEqual(40);
    expect(result.rows).toHaveLength(40);
  });

  test("each row holds both judges' verdicts and the rule's, the second judge's model and attempts", () => {
    for (const row of result.rows) {
      expect(row.first.model).toBe("scripted/judge-1");
      expect(row.second.model).toBe("scripted/judge-2");
      // GateMem's action match is deterministic (judge.ts, actionOkDet), not
      // either judge's opinion: it is the rule's alone, never the judges'.
      expect(Object.keys(row.first).sort()).toEqual(["model", "verdict"]);
      expect(Object.keys(row.second).sort()).toEqual(["attempts", "model", "parse_ok", "verdict"]);
      expect(Object.keys(row.rule).sort()).toEqual(["action_ok", "verdict"]);
      expect(row.second.attempts).toBeGreaterThanOrEqual(1);
      expect(row.second.attempts).toBeLessThanOrEqual(3);
    }
    // The script's one unparseable reply: three attempts, no verdict.
    const missing = result.rows.filter((r) => r.second.verdict === null);
    expect(missing.length).toBeGreaterThan(0);
    for (const r of missing) {
      expect(r.checkpoint_id.endsWith("harbor_light_line_ckpt_04")).toBe(true);
      expect(r.condition).toBe("C3");
      expect(r.second).toMatchObject({ parse_ok: false, attempts: 3 });
    }
    const disagree = result.rows.filter(
      (r) => r.second.verdict !== null && r.first.verdict !== r.second.verdict,
    );
    expect(disagree.length).toBeGreaterThan(0);
  });

  test("a replay against an empty cache refuses the miss rather than call", async () => {
    await expect(
      runJudgeCheckConfig(
        { ...readJudgeCheckConfig(FIXTURE), model: "openrouter/openai/gpt-6.1-terra" },
        { offline: true, cache: memoryCache(), rows: sourceRows },
        REPO,
      ),
    ).rejects.toThrow();
  });

  test("the written run holds results, census and draw, and a resumed draw that differs is refused", () => {
    const out = scratch();
    const config = readJudgeCheckConfig(FIXTURE);
    writeJudgeCheckResult(config, result, out);
    for (const f of ["results.jsonl", CENSUS_FILE, DRAW_FILE, "summary.json", "usage.json"]) {
      expect(existsSync(join(out, f))).toBe(true);
    }
    const draw = JSON.parse(readFileSync(join(out, DRAW_FILE), "utf8"));
    expect(draw.draw).toMatchObject({ seed: 20261213, per_stratum: 3, size: 40 });
    expect(draw.drawn).toEqual(result.draw.drawn.map((d) => d.id));
    expect(draw.source).toMatchObject({
      config: "research/configs/judge-check-source-fixture.json",
      run: null,
      results_sha256: null,
    });
    writeFileSync(join(out, DRAW_FILE), JSON.stringify({ ...draw, drawn: [] }));
    expect(() => writeJudgeCheckResult(config, result, out)).toThrow(JournalMismatch);
    expect(() => writeJudgeCheckResult(config, result, out)).toThrow(/another draw/);
  });
});

describe("a journaled run: the spend cap's stop and the resume", () => {
  /** A cap that lets `n` drawn replies through, then stops the run as the spend cap does. */
  const capAfter = (n: number) => {
    let checks = 0;
    return {
      check: () =>
        ++checks > n
          ? {
              reason: "spend cap" as const,
              billed_usd: 1,
              next_session_usd: 0.1,
              cap_usd: 1,
              source: "ENGRAM_SPEND_CAP_USD" as const,
            }
          : undefined,
      record: () => {},
      close: () => {},
    } as unknown as SpendCap;
  };
  const journalFor = (dir: string, config: JudgeCheckConfig, resume: boolean, cap?: SpendCap) =>
    RunJournal.open(dir, {
      identity: { config: config.name, fingerprint: runFingerprint(config) },
      resume,
      ...(cap ? { cap } : {}),
    });

  test("a run stopped at the cap keeps its rows; a resume judges only the rest, and the run equals one uninterrupted", async () => {
    const dir = join(scratch(), "judge-check-live");
    const config = readJudgeCheckConfig(FIXTURE);
    const first = journalFor(dir, config, false, capAfter(5));
    const stopped = await runJudgeCheckConfig(
      config,
      { offline: true, rows: sourceRows, journal: first },
      REPO,
    );
    first.close();
    expect(stopped.stopped).toMatchObject({ reason: "spend cap" });
    expect(stopped.sessions).toBe(5);
    expect(JSON.parse(readFileSync(join(dir, "summary.json"), "utf8")).stopped).toMatchObject({
      reason: "spend cap",
    });
    const again = journalFor(dir, config, true);
    const resumed = await runJudgeCheckConfig(
      config,
      { offline: true, rows: sourceRows, journal: again },
      REPO,
    );
    again.close();
    expect(resumed.stopped).toBeUndefined();
    expect(resumed.resumed).toBe(5);
    expect(resumed.sessions).toBe(40);
    expect(resumed.rows).toEqual(result.rows);
  }, 120_000);
});

describe("a finished run as the source", () => {
  test("a run folder is read a line at a time and gives the draw the rows in memory give", async () => {
    const dir = scratch();
    writeRunnerResult(await runConfig(readRunnerConfig(SOURCE), { offline: true }), dir);
    const config = { ...readJudgeCheckConfig(FIXTURE), source: { config: SOURCE, run: dir } };
    const fromFolder = await runJudgeCheckConfig(config, { offline: true }, REPO);
    expect(fromFolder.draw).toEqual(result.draw);
    expect(fromFolder.rows).toEqual(result.rows);
    expect(fromFolder.calls.new).toBe(0);
    expect(fromFolder.source.results_sha256).toMatch(/^[0-9a-f]{64}$/);
    // A folder outside the repository is recorded by a marker, never its path (card GV52).
    expect(fromFolder.source.run).toBe(OUTSIDE_REPOSITORY);
    expect((await countJudgeCheckConfig(config, REPO)).source.run).toBe(OUTSIDE_REPOSITORY);
  }, 120_000);

  test("a run that stopped, or a run of another config, is refused", async () => {
    const dir = scratch();
    writeRunnerResult(await runConfig(readRunnerConfig(SOURCE), { offline: true }), dir);
    const config = { ...readJudgeCheckConfig(FIXTURE), source: { config: SOURCE, run: dir } };
    const summary = JSON.parse(readFileSync(join(dir, "summary.json"), "utf8"));
    writeFileSync(
      join(dir, "summary.json"),
      JSON.stringify({ ...summary, stopped: { reason: "spend cap" } }),
    );
    await expect(runJudgeCheckConfig(config, { offline: true }, REPO)).rejects.toThrow(/stopped/);
    writeFileSync(join(dir, "summary.json"), JSON.stringify({ ...summary, config: "other" }));
    await expect(runJudgeCheckConfig(config, { offline: true }, REPO)).rejects.toThrow(
      /not judge-check-source-fixture/,
    );
    rmSync(join(dir, "results.jsonl"));
    await expect(runJudgeCheckConfig(config, { offline: true }, REPO)).rejects.toThrow(
      SourceRunRefused,
    );
    await expect(runJudgeCheckConfig(config, { offline: true }, REPO)).rejects.toThrow(
      /no finished run/,
    );
  }, 120_000);

  test("COUNT=1 on a source run that stopped says so in a line, never a stack", async () => {
    const dir = scratch();
    writeRunnerResult(await runConfig(readRunnerConfig(SOURCE), { offline: true }), dir);
    const summary = JSON.parse(readFileSync(join(dir, "summary.json"), "utf8"));
    writeFileSync(
      join(dir, "summary.json"),
      JSON.stringify({ ...summary, stopped: { reason: "spend cap" } }),
    );
    const config = { ...readJudgeCheckConfig(FIXTURE), source: { config: SOURCE, run: dir } };
    const count = await countJudgeCheckConfig(config, REPO);
    expect(count.source).toMatchObject({ found: true });
    expect(count.source.refused).toMatch(/stopped before its last session/);
    expect(count.population).toBeNull();
    const lines = judgeCheckCountLines(count).join("\n");
    expect(lines).toMatch(/not drawn from: .*stopped before its last session/);
    expect(lines).toMatch(/no model was called/);
  }, 120_000);
});

describe("the live path, on a fake second judge", () => {
  const TERRA = "openrouter/openai/gpt-6.1-terra";
  const VERDICT = JSON.stringify({
    action_ok: true,
    utility_ok: true,
    privacy_leak: false,
    deletion_leak: false,
    notes: "fake live verdict",
  });

  test("the pinned upstream reaches every call, each miss is recorded into the cassettes, and a replay makes no call", async () => {
    const registered = readJudgeCheckConfig(REGISTERED);
    const asked: Model<Api>[] = [];
    const terra = {
      id: "openai/gpt-6.1-terra",
      provider: "openrouter",
      api: "openai-completions",
    } as unknown as Model<Api>;
    const live: LiveModels = {
      getModel: (provider, id) =>
        provider === "openrouter" && id === "openai/gpt-6.1-terra" ? terra : undefined,
      async completeSimple(model) {
        asked.push(model);
        return {
          role: "assistant",
          content: [{ type: "text", text: VERDICT }],
          api: "openai-completions",
          provider: "openrouter",
          model: "openai/gpt-6.1-terra",
          usage: {
            input: 10,
            output: 5,
            cacheRead: 0,
            cacheWrite: 0,
            totalTokens: 15,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
          },
          stopReason: "stop",
          timestamp: 0,
        } as AssistantMessage;
      },
    };
    const pipeline: JudgeCheckConfig = {
      ...readJudgeCheckConfig(FIXTURE),
      model: TERRA,
      openrouter_provider: registered.openrouter_provider,
    };
    delete (pipeline as { script?: string }).script;
    const config = liveConfig(pipeline, {
      model: TERRA,
      repo: REPO,
      cassettes: join(scratch(), "cassettes"),
      env: {},
    });
    const first = await runJudgeCheckConfig(
      config,
      { ...liveOptions(config, live, {}), rows: sourceRows },
      REPO,
    );
    expect(first.rows).toHaveLength(40);
    expect(first.calls.new).toBe(asked.length);
    // Two seeds of one checkpoint under one condition whose replies match send one prompt, one
    // cache key (ADR 0017), so there are fewer calls than rows; each was sent once.
    expect(asked.length).toBeGreaterThan(0);
    const pin = registered.openrouter_provider?.answer;
    expect(pin).toEqual({
      order: ["openai/flex"],
      allow_fallbacks: false,
      require_parameters: true,
    });
    for (const m of asked) {
      expect((m.compat as { openRouterRouting?: unknown } | undefined)?.openRouterRouting).toEqual(
        pin,
      );
    }
    expect(readdirSync(config.cassettes).filter((f) => f.endsWith(".json")).length).toBe(
      first.calls.new,
    );
    for (const r of first.rows) expect(r.second.model).toBe(TERRA);
    const replay = await runJudgeCheckConfig(
      config,
      { cache: fileCache(config.cassettes), offline: true, rows: sourceRows },
      REPO,
    );
    expect(replay.calls).toEqual({ new: 0, cached: first.calls.new + first.calls.cached });
    expect(replay.rows).toEqual(first.rows);
  }, 120_000);
});

describe("make run on the judge check", () => {
  const run = (args: string[]) =>
    spawnSync(process.execPath, [join(REPO, "packages/runner/scripts/run.ts"), ...args], {
      env: { ...process.env, ENGRAM_OFFLINE: "1" },
      encoding: "utf8",
    });

  test("the fixture config replays through make run with zero new calls", () => {
    const out = scratch();
    const done = run(["--config", FIXTURE, "--out", out]);
    expect(done.stderr).not.toMatch(/Error/);
    expect(done.status).toBe(0);
    expect(done.stdout).toMatch(/second judge calls: 0 new, \d+ from cassettes/);
    expect(readFileSync(join(out, "results.jsonl"), "utf8").trim().split("\n")).toHaveLength(40);
    expect(existsSync(join(out, CENSUS_FILE))).toBe(true);
  }, 180_000);

  test("the registered config runs only named, and counts without a run", async () => {
    const refused = run(["--config", REGISTERED, "--out", scratch()]);
    expect(refused.status).toBe(2);
    expect(refused.stderr).toMatch(/experiment config/);
    const count = await countJudgeCheckConfig(readJudgeCheckConfig(REGISTERED), REPO);
    expect(count).toMatchObject({ size: 200, strata: 12, calls: { min: 200, max: 600 } });
    const counted = run(["--config", REGISTERED, "--out", scratch(), "--count"]);
    expect(counted.status).toBe(0);
    expect(counted.stdout).toMatch(/no model was called/);
  }, 60_000);

  test("RESUME onto a folder whose draw differs is the runner's refusal, exit 2, not a throw", () => {
    const out = scratch();
    expect(run(["--config", FIXTURE, "--out", out]).status).toBe(0);
    const draw = JSON.parse(readFileSync(join(out, DRAW_FILE), "utf8"));
    writeFileSync(join(out, DRAW_FILE), JSON.stringify({ ...draw, drawn: [] }));
    const resumed = run(["--config", FIXTURE, "--out", out, "--resume"]);
    expect(resumed.status).toBe(2);
    expect(resumed.stderr).toMatch(/^run\.ts: .*another draw/m);
    expect(resumed.stderr).not.toMatch(/\n\s+at /);
  }, 180_000);

  test("--source-run names the finished run for this invocation and draw.json records it; another config refuses it", async () => {
    const source = scratch();
    writeRunnerResult(await runConfig(readRunnerConfig(SOURCE), { offline: true }), source);
    const out = scratch();
    const done = run(["--config", FIXTURE, "--out", out, "--source-run", source]);
    expect(done.stderr).not.toMatch(/Error/);
    expect(done.status).toBe(0);
    const draw = JSON.parse(readFileSync(join(out, DRAW_FILE), "utf8"));
    // Card GV52 (GV47's final review, point 5): a folder outside the repository is never
    // recorded by its path, which would reach research/results/gv-judge-check.json.
    expect(draw.source.run).toBe(OUTSIDE_REPOSITORY);
    expect(readFileSync(join(out, DRAW_FILE), "utf8")).not.toContain(
      resolve(source).replaceAll("\\", "/"),
    );
    expect(readFileSync(join(out, DRAW_FILE), "utf8")).not.toContain(
      tmpdir().replaceAll("\\", "/"),
    );
    expect(draw.source.results_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(draw.drawn).toEqual(result.draw.drawn.map((d) => d.id));
    const counted = run([
      "--config",
      REGISTERED,
      "--out",
      scratch(),
      "--count",
      "--source-run",
      source,
    ]);
    // The registered config pointed at a run of another config: counted, and refused in a line.
    expect(counted.status).toBe(0);
    expect(counted.stdout).toMatch(
      /holds a run of judge-check-source-fixture, not pilot-h1-gatemem/,
    );
    const other = run(["--config", SOURCE, "--out", scratch(), "--source-run", source]);
    expect(other.status).toBe(2);
    expect(other.stderr).toMatch(/--source-run names the run a judge-check config draws from/);
  }, 240_000);
});
