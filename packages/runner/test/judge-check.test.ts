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
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { memoryCache } from "@engram/model";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { readRunnerConfig } from "../src/config.ts";
import type { ProbeResult } from "../src/gatemem-probe.ts";
import {
  CENSUS_FILE,
  type CensusRow,
  censusOf,
  countJudgeCheckConfig,
  DRAW_FILE,
  drawReplies,
  type JudgeCheckResult,
  parseJudgeCheckConfig,
  readJudgeCheckConfig,
  runJudgeCheckConfig,
  seededStream,
  shuffled,
  writeJudgeCheckResult,
} from "../src/judge-check.ts";
import { runConfig, writeRunnerResult } from "../src/run.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const FIXTURE = join(REPO, "research/configs/judge-check-fixture.json");
const REGISTERED = join(REPO, "research/configs/judge-check.json");
const SOURCE = join(REPO, "research/configs/judge-check-source-fixture.json");

const temp: string[] = [];
const scratch = () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-gv47-"));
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
    expect(
      config.source.run?.replaceAll("\\", "/").endsWith(".engram/runs/pilot-h1-gatemem-live"),
    ).toBe(true);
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
    expect(() => writeJudgeCheckResult(config, result, out)).toThrow(/another draw/);
  });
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
      /no finished run/,
    );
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
});
