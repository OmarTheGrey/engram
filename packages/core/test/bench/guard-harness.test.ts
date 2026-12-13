// Card GV2: the guard latency harness's parts. The workload is what its file
// states (reach and selectivity exact at every size); the open-loop schedule
// is seeded and Poisson; the sweep, the quiet check's process count and the
// CPU share are pure; and the harness itself, run tiny on SQLite and on
// embedded Postgres, writes the records research/scripts/perf_budget.py reads,
// every guard with its five stage times, counts and returned items. Timings
// are never asserted here (the script judges them); shapes, counts and
// decisions are.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import {
  type GuardRecord,
  nextRate,
  otherNodeProcesses,
  runGuardBench,
} from "../../bench/guard.ts";
import { cpuBusyShare, percentile, poissonSchedule } from "../../bench/open-loop.ts";
import {
  generator,
  guardAsker,
  guardPopulation,
  guardWorkloadOf,
  reachShare,
  topicWord,
} from "../../bench/workload.ts";
import { postgresUrl } from "../db/backends.ts";

const REPO = join(import.meta.dirname, "../../../..");
const CONFIG = join(REPO, "research/configs/perf-budget.json");
const workload = guardWorkloadOf(
  JSON.parse(readFileSync(join(REPO, "research/configs/guard-workload.json"), "utf8")),
);

describe("the workload file's population", () => {
  test.each([1000, 10_000])(
    "at %i items each asker reaches its share, and each topic is exactly 1/topics of it",
    (size) => {
      const population = guardPopulation(workload, size);
      expect(population).toHaveLength(size);
      expect(reachShare(workload)).toBe(0.2);
      for (let a = 0; a < workload.askers.count; a++) {
        const reach = new Set(guardAsker(workload, a).memberships);
        const reached = population.filter((p) => reach.has(p.item.scope));
        expect(reached).toHaveLength(size * reachShare(workload));
        for (let t = 0; t < workload.questions.topics; t++) {
          // The plane matches a question's word as a substring of the content.
          const matched = reached.filter((p) =>
            String(p.item.content).toLowerCase().includes(topicWord(t)),
          );
          expect(matched.length).toBe((size * reachShare(workload)) / workload.questions.topics);
          expect(matched.every((p) => p.topic === t)).toBe(true);
        }
      }
    },
  );

  test("the population is the same on every call, and the five askers cover every scope once", () => {
    expect(guardPopulation(workload, 1000)).toEqual(guardPopulation(workload, 1000));
    const scopes = Array.from({ length: workload.askers.count }, (_, a) =>
      guardAsker(workload, a).memberships.slice(1),
    ).flat();
    expect(new Set(scopes).size).toBe(workload.organisation.team_scopes);
    expect(scopes).toHaveLength(workload.organisation.team_scopes);
  });
});

describe("the open-loop schedule", () => {
  const make = (kind: "guard" | "write", n: number) => ({ path: `/${kind}`, body: String(n) });

  test("is seeded: the same stream gives the same arrivals, another stream others", () => {
    const a = poissonSchedule([1, 2], 20, 0.1, 500, make);
    expect(poissonSchedule([1, 2], 20, 0.1, 500, make)).toEqual(a);
    expect(poissonSchedule([1, 3], 20, 0.1, 500, make)).not.toEqual(a);
  });

  test("is a Poisson process at the rate, one call in ten a write, until the guards are planned", () => {
    const rate = 50;
    const s = poissonSchedule([7], rate, 0.1, 20_000, make);
    const guards = s.filter((p) => p.kind === "guard");
    expect(guards).toHaveLength(20_000);
    expect(s.at(-1)?.kind).toBe("guard");
    const writes = s.length - guards.length;
    expect(writes / s.length).toBeGreaterThan(0.09);
    expect(writes / s.length).toBeLessThan(0.11);
    const gaps = s.map((p, i) => p.t - (i === 0 ? 0 : (s[i - 1]?.t ?? 0)));
    const mean = gaps.reduce((x, y) => x + y, 0) / gaps.length;
    expect(mean).toBeGreaterThan((1000 / rate) * 0.97);
    expect(mean).toBeLessThan((1000 / rate) * 1.03);
    // Exponential gaps: the standard deviation equals the mean.
    const sd = Math.sqrt(gaps.reduce((x, g) => x + (g - mean) ** 2, 0) / gaps.length);
    expect(sd / mean).toBeGreaterThan(0.95);
    expect(sd / mean).toBeLessThan(1.05);
    expect(gaps.every((g) => g >= 0)).toBe(true);
  });

  test("the generator is mulberry32 over the stream's FNV-1a hash, uniform on [0, 1)", () => {
    const next = generator([20261213, 1, 1000]);
    const xs = Array.from({ length: 10_000 }, next);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(xs.reduce((a, b) => a + b, 0) / xs.length).toBeCloseTo(0.5, 1);
  });
});

describe("the statistics and checks the harness computes", () => {
  test("percentile is numpy's linear interpolation", () => {
    const xs = [3, 1, 7.5, 2.25, 10, 0.5, 4];
    expect(percentile(xs, 50)).toBe(3);
    expect(percentile(xs, 99)).toBeCloseTo(9.85, 10);
    expect(percentile(xs, 0)).toBe(0.5);
    expect(percentile(xs, 100)).toBe(10);
  });

  test("the CPU busy share between two snapshots", () => {
    const at = (user: number, idle: number) => ({
      model: "x",
      speed: 1,
      times: { user, nice: 0, sys: 0, idle, irq: 0 },
    });
    expect(cpuBusyShare([at(0, 0), at(0, 0)], [at(30, 70), at(10, 90)])).toBeCloseTo(0.2, 10);
  });

  test("other node processes: neither the harness nor its ancestors", () => {
    const table = [
      { pid: 1, ppid: 0, name: "init" },
      { pid: 10, ppid: 1, name: "node.exe" },
      { pid: 20, ppid: 10, name: "python.exe" },
      { pid: 30, ppid: 20, name: "node.exe" },
      { pid: 40, ppid: 1, name: "node" },
      { pid: 50, ppid: 30, name: "postgres.exe" },
      { pid: 60, ppid: 1, name: "nodemon" },
    ];
    // The harness is 30; 10 is its ancestor; 40 is another workload.
    expect(otherNodeProcesses(table, 30)).toBe(1);
    expect(otherNodeProcesses(table, 99)).toBe(3);
  });

  test("the sweep: up from 20 while p99 holds, down while it does not, skipping above capacity", () => {
    const a = workload.arrivals;
    expect(nextRate(a, [], null)).toEqual({ rate: 20, skipped: [] });
    expect(nextRate(a, [{ rate: 20, holds: true }], null).rate).toBe(40);
    const up = [20, 40, 80, 160].map((rate) => ({ rate, holds: true }));
    expect(nextRate(a, up, null).rate).toBeNull();
    expect(nextRate(a, [...up.slice(0, 2), { rate: 80, holds: false }], null).rate).toBeNull();
    expect(nextRate(a, [{ rate: 20, holds: false }], null)).toEqual({ rate: 10, skipped: [] });
    expect(nextRate(a, [{ rate: 20, holds: false }], 6)).toEqual({ rate: 5, skipped: [10] });
    expect(nextRate(a, [{ rate: 20, holds: false }], 2)).toEqual({ rate: null, skipped: [10, 5] });
    expect(
      nextRate(
        a,
        [
          { rate: 20, holds: false },
          { rate: 10, holds: true },
        ],
        null,
      ).rate,
    ).toBeNull();
  });
});

describe("the harness, run tiny", () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-gv2-test-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  // The committed config with a quick quiet check: the machine running the
  // tests is not quiet, and these runs say so.
  const config = JSON.parse(readFileSync(CONFIG, "utf8"));
  config.guard.quiet = { ...config.guard.quiet, sample_seconds: 0.2, wait_seconds: 0 };
  const quick = join(dir, "perf-budget.json");
  writeFileSync(quick, JSON.stringify(config), "utf8");

  async function records(backend: "sqlite" | "postgres", overrides: object = {}) {
    const out: GuardRecord[] = [];
    const pg = postgresUrl();
    for await (const r of runGuardBench({
      configPath: quick,
      overrides: {
        sizes: [1000],
        backends: [backend],
        runs: 1,
        samples: 40,
        rates: [40],
        probeCalls: 8,
        warmupCalls: 2,
        allowLoaded: true,
        ...overrides,
      },
      ...(backend === "postgres" && pg !== undefined ? { pgUrl: pg } : {}),
    }))
      out.push(r);
    return out;
  }

  const stages = ["resolve", "fetch", "filter", "rank", "record"] as const;

  for (const backend of ["sqlite", "postgres"] as const) {
    test.skipIf(backend === "postgres" && postgresUrl() === undefined)(
      `on ${backend}: a header, a seed, a probe and a run, every guard answered with its stages and counts`,
      async () => {
        const rs = await records(backend);
        expect(rs.map((r) => r.record)).toEqual([
          "guard-header",
          "guard-seed",
          "guard-probe",
          "guard-run",
        ]);
        const [header, seed, probe, run] = rs as [
          GuardRecord,
          GuardRecord,
          GuardRecord,
          GuardRecord,
        ];
        expect(header.workload_sha256).toBe(config.guard.workload.sha256);
        expect(header.protocol).toEqual(config.guard.protocol);
        const info = (header.backends as Record<string, Record<string, unknown>>)[backend];
        if (backend === "sqlite")
          expect(info).toMatchObject({ journal_mode: "wal", synchronous: 2 });
        else expect(info).toMatchObject({ synchronous_commit: "on", fsync: "on" });
        expect(seed).toMatchObject({
          items: 1000,
          events: 1000,
          chain: { intact: true, events: 1000 },
        });
        expect(probe.calls).toBe(8);
        for (const s of stages)
          expect(
            (probe[`${s}_ms`] as (number | null)[]).every((x) => typeof x === "number" && x >= 0),
          ).toBe(true);
        expect(run).toMatchObject({ status: "complete", rate: 40, run: 0 });
        const g = run.guards as Record<string, (number | null)[]>;
        expect(g.status).toHaveLength(40);
        expect(g.status?.every((s) => s === 200)).toBe(true);
        expect(g.returned?.every((n) => n === 10)).toBe(true);
        for (const s of stages)
          expect(g[`${s}_ms`]?.every((x) => typeof x === "number")).toBe(true);
        expect(g.statements?.every((n) => typeof n === "number" && n > 0)).toBe(true);
        // A guard reads at least the asker's reach of the projection.
        expect(g.rows?.every((n) => typeof n === "number" && n >= 200)).toBe(true);
        g.arrived_ms?.forEach((a, i) => {
          const intended = g.intended_ms?.[i] as number;
          expect(a as number).toBeGreaterThanOrEqual(g.sent_ms?.[i] as number);
          expect(g.sent_ms?.[i] as number).toBeGreaterThanOrEqual(intended - 0.01);
        });
        const w = run.writes as Record<string, number[]>;
        expect(w.status?.every((s) => s === 200)).toBe(true);
        expect(w.allowed?.every((x) => x === 1)).toBe(true);
        expect(run.quiet).toMatchObject({ before: { waited_s: expect.any(Number) } });
        expect(run.gc).toMatchObject({ count: expect.any(Number), pauses: expect.any(Array) });
      },
      300_000,
    );
  }

  test("a run whose queue grows past the overload rule stops as overloaded and refuses the queued requests", async () => {
    const tight = JSON.parse(readFileSync(quick, "utf8"));
    tight.guard.protocol = { ...tight.guard.protocol, overload: { oldest_ms: 1, outstanding: 2 } };
    writeFileSync(quick, JSON.stringify(tight), "utf8");
    try {
      const rs = await records("sqlite", { samples: 400, rates: [2000] });
      const run = rs.find((r) => r.record === "guard-run") as GuardRecord;
      expect(run.status).toBe("overloaded");
      expect(run.sent as number).toBeLessThan(run.planned as number);
    } finally {
      writeFileSync(quick, JSON.stringify(config), "utf8");
    }
  }, 300_000);
});
