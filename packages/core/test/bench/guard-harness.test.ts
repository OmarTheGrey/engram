// Card GV2: the guard latency harness's parts. The workload is what its file
// states (a population of askers with skewed reach and popularity, topic
// words no tokeniser splits, selectivity exact for every asker); the
// open-loop schedule is seeded and Poisson; the client charges a server's
// stall to the requests that waited, keeps its own send lag bounded, sheds
// above a stated ceiling and records every request's outcome; the quiet
// figures, the sweep and the capacity are pure; and the harness itself, run
// tiny on SQLite and on embedded Postgres, writes the records
// research/scripts/perf_budget.py reads. Timings are never asserted beyond
// bounds a stall makes certain; shapes, counts and decisions are.
import { spawn } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { afterAll, describe, expect, test } from "vitest";
import { tempFolder } from "../../../../scripts/test/temp.ts";
import {
  calibrate,
  descendants,
  estimate,
  type GuardRecord,
  type GuardVariant,
  identityNow,
  loadFigures,
  loadGuard,
  measuredSoFar,
  mixCapacity,
  nextRate,
  partRecord,
  quietBy,
  repairSamples,
  runGuardBench,
  runShape,
  runStatus,
  writeSamples,
} from "../../bench/guard.ts";
import {
  cpuBusyShare,
  OpenLoopClient,
  type Planned,
  percentile,
  poissonSchedule,
  type Transport,
} from "../../bench/open-loop.ts";
import { seedItems } from "../../bench/seed-loader.ts";
import {
  askedBy,
  askerChooser,
  generator,
  guardAskers,
  guardPopulation,
  guardWorkloadOf,
  reachShares,
  topicWord,
} from "../../bench/workload.ts";
import type { Actor } from "../../src/actor.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { createPlane, type PlaneDeps } from "../../src/plane.ts";
import { loadPreset } from "../../src/policy/load.ts";
import { useServerOfItsOwn } from "../db/own-server.ts";
import { quickGuardConfig } from "./quick-config.ts";

const REPO = join(import.meta.dirname, "../../../..");
const CONFIG = join(REPO, "research/configs/perf-budget.json");
const workload = guardWorkloadOf(
  JSON.parse(readFileSync(join(REPO, "research/configs/guard-workload.json"), "utf8")),
);

describe("the workload file's population (fix pass, finding 7)", () => {
  test("at least 200 askers; most reach a small share, a few a large one, one almost everything", () => {
    const shares = reachShares(workload);
    expect(shares.length).toBeGreaterThanOrEqual(200);
    expect(shares[0]).toBe(0.96);
    expect(shares.filter((s) => s <= 0.08).length / shares.length).toBeGreaterThan(0.6);
    expect(shares.filter((s) => s >= 0.4).length).toBeGreaterThan(5);
    expect(shares.filter((s) => s >= 0.4).length / shares.length).toBeLessThan(0.15);
    expect(guardAskers(workload)).toEqual(guardAskers(workload));
  });

  test("who asks is skewed: a few ask often, most rarely", () => {
    const counts = new Map<number, number>();
    for (const a of askedBy(workload, askerChooser(workload), generator([1]), 12_000))
      counts.set(a.asker, (counts.get(a.asker) ?? 0) + 1);
    const sorted = [...counts.values()].sort((x, y) => y - x);
    // Zipf with exponent 1 over 240: the most frequent about one in six.
    expect((sorted[0] as number) / 12_000).toBeGreaterThan(0.12);
    expect((sorted[0] as number) / 12_000).toBeLessThan(0.22);
    const top10 = sorted.slice(0, 10).reduce((x, y) => x + y, 0);
    expect(top10 / 12_000).toBeGreaterThan(0.45);
    expect(sorted.filter((c) => c < 30).length).toBeGreaterThan(100);
  });

  test("the topic words are letters only, none holds another, and no other text holds one", () => {
    const words = workload.questions.topics;
    expect(words).toHaveLength(20);
    for (const w of words) expect(w).toMatch(/^[a-z]+$/);
    const population = guardPopulation(workload, 1000);
    for (const p of population) {
      const text = String(p.item.content).toLowerCase();
      const held = words.filter((w) => text.includes(w));
      expect(held).toEqual([topicWord(workload, p.topic)]);
    }
  });

  test.each([1000, 10_000])(
    "at %i items a question matches exactly 1/20 of what its asker reaches",
    (size) => {
      const population = guardPopulation(workload, size);
      for (const asker of guardAskers(workload).slice(0, 12)) {
        const reach = new Set(asker.memberships);
        const reached = population.filter((p) => reach.has(p.item.scope));
        expect(reached.length).toBe(((asker.memberships.length - 1) * size) / 25);
        for (let t = 0; t < 20; t++) {
          const matched = reached.filter((p) =>
            String(p.item.content).toLowerCase().includes(topicWord(workload, t)),
          );
          expect(matched.length).toBe(reached.length / 20);
        }
      }
    },
  );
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
    const writes = s.length - guards.length;
    expect(writes / s.length).toBeGreaterThan(0.09);
    expect(writes / s.length).toBeLessThan(0.11);
    const gaps = s.map((p, i) => p.t - (i === 0 ? 0 : (s[i - 1]?.t ?? 0)));
    const mean = gaps.reduce((x, y) => x + y, 0) / gaps.length;
    expect(mean).toBeGreaterThan((1000 / rate) * 0.97);
    expect(mean).toBeLessThan((1000 / rate) * 1.03);
    const sd = Math.sqrt(gaps.reduce((x, g) => x + (g - mean) ** 2, 0) / gaps.length);
    expect(sd / mean).toBeGreaterThan(0.95);
    expect(sd / mean).toBeLessThan(1.05);
  });
});

/** A stub server on loopback: answers a guard at once, or stalls the event loop when told to. */
async function stub(
  stallAt: number | null,
  stallMs: number,
  hangAt: number | null = null,
  late: { from: number; ms: number } | null = null,
) {
  let n = 0;
  const server: Server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      n++;
      const k = n;
      // A request that is never answered.
      if (n === hangAt) return;
      // Requests from `late.from` on are answered late, without blocking the server.
      if (late !== null && n >= late.from) {
        setTimeout(() => {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ decision_id: `d${k}`, items: [] }));
        }, late.ms);
        return;
      }
      if (n === stallAt) {
        // A synchronous stall: nothing else on this thread runs meanwhile.
        const until = performance.now() + stallMs;
        while (performance.now() < until) {
          // spin
        }
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ decision_id: `d${n}`, items: [] }));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const port = (server.address() as AddressInfo).port;
  const transport: Transport = { kind: "http", url: `http://127.0.0.1:${port}`, prefix: "/api/v1" };
  return {
    transport,
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
}

const evenly = (count: number, gapMs: number): Planned[] =>
  Array.from({ length: count }, (_, i) => ({
    t: i * gapMs,
    kind: "guard",
    path: "/guard",
    body: "{}",
  }));

describe("the client, against a stub server (fix pass, findings 8 and 10)", () => {
  // A busy machine only ever makes the client later, and a client that waits
  // for the server is late every time it is asked: the times are read up to
  // three times, each against every bound, and what is no time at once (card GV59t).
  test("a 200 ms stall is charged to the requests that waited, and the client's send lag stays bounded", async () => {
    const reading = async () => {
      const server = await stub(20, 200);
      const client = new OpenLoopClient();
      try {
        const result = await client.open(
          server.transport,
          evenly(80, 10),
          { policy: "stop", oldest_ms: 5000, outstanding: 1000 },
          60_000,
        );
        expect(result.overloaded).toBe(false);
        expect(result.samples).toHaveLength(80);
        expect(result.samples.every((x) => x.outcome === "completed")).toBe(true);
        return result.samples;
      } finally {
        await client.close();
        await server.close();
      }
    };
    const judge = (samples: Awaited<ReturnType<typeof reading>>) => {
      // The client is on its own thread: it sends on time while the server stalls.
      const lag = samples.map((x) => (x.sent as number) - x.intended);
      expect(Math.max(...lag)).toBeLessThan(25);
      expect(percentile(lag, 50)).toBeLessThan(2);
      // The stall began when request 20 (intended at 190 ms) was served: the
      // requests due in its next 150 ms waited until it ended.
      const stallStart = (samples[19] as (typeof samples)[number]).intended;
      for (const x of samples.slice(20, 35)) {
        const waited = (x.arrived as number) - x.intended;
        const left = stallStart + 200 - x.intended;
        expect(waited).toBeGreaterThan(left - 15);
      }
      // A closed-loop reading (arrival minus send) would charge the same wait,
      // but only because the client sent on time; latency is from the intended time.
      const after = samples.slice(60).map((x) => (x.arrived as number) - x.intended);
      expect(percentile(after, 50)).toBeLessThan(20);
    };
    for (let left = 2; ; left--) {
      const samples = await reading();
      try {
        return judge(samples);
      } catch (late) {
        if (left === 0) throw late;
      }
    }
  }, 60_000);

  test("the shed policy keeps sending, never past its ceiling, and records what it shed as abandoned", async () => {
    const server = await stub(5, 300);
    const client = new OpenLoopClient();
    try {
      const result = await client.open(
        server.transport,
        evenly(60, 5),
        { policy: "shed", oldest_ms: 100, outstanding: 1000, ceiling: 8 },
        60_000,
      );
      expect(result.overloaded).toBe(true);
      expect(result.shed).toBeGreaterThan(0);
      const outcomes = result.samples.map((x) => x.outcome);
      expect(outcomes).toHaveLength(60);
      expect(outcomes.filter((x) => x === "abandoned")).toHaveLength(result.shed);
      expect(outcomes.filter((x) => x === "completed")).toHaveLength(60 - result.shed);
      expect(
        result.samples.filter((x) => x.outcome === "abandoned").every((x) => x.sent === null),
      ).toBe(true);
    } finally {
      await client.close();
      await server.close();
    }
  }, 60_000);

  test("only the HTTP transport is built; the others are card GV23's", async () => {
    const client = new OpenLoopClient();
    try {
      await expect(
        client.sequential({ kind: "mcp-stdio" } as unknown as Transport, [], 1000),
      ).rejects.toThrow(/card GV23/);
    } finally {
      await client.close();
    }
  });
});

describe("the second review's fixes (findings 1, 2, 3 and 6)", () => {
  test("a request that never answers times out, is recorded abandoned, and the run goes on", async () => {
    const server = await stub(null, 0, 3);
    const client = new OpenLoopClient();
    try {
      const result = await client.open(
        server.transport,
        evenly(10, 20),
        { policy: "stop", oldest_ms: 5000, outstanding: 1000 },
        60_000,
        300,
      );
      const third = result.samples[2] as (typeof result.samples)[number];
      expect(third.outcome).toBe("abandoned");
      expect(third.error).toMatch(/timed out after 300 ms/);
      expect(result.timed_out).toBe(1);
      expect(result.samples.filter((x) => x.outcome === "completed")).toHaveLength(9);
    } finally {
      await client.close();
      await server.close();
    }
  }, 60_000);

  // Fourth review, finding 2: a burner on a busy machine may not get a whole
  // core, so the sampler's reading of its pid is compared with the burner's
  // own process.cpuUsage over the same window, not with an assumed core. The
  // burner appends its clock and its CPU time (microseconds) to a file every
  // 100 ms.
  const burnDir = tempFolder("engram-gv2-burn-");
  afterAll(() => rmSync(burnDir, { recursive: true, force: true }));
  const burn = (file: string) =>
    `const fs=require("fs");const e=Date.now()+90000;let n=0;while(Date.now()<e){const t=Date.now();if(t>=n){const u=process.cpuUsage();fs.appendFileSync(${JSON.stringify(file)},t+" "+(u.user+u.system)+"\\n");n=t+100;}}`;
  // The tolerance: the sampler's window is bounded by when its readings
  // arrive, not when they were taken, so each end can be off by the reading's
  // delay (tens of milliseconds, a few hundred under load) times the burner's
  // cores; over 8 seconds that stays well inside 0.15 cores.
  const TOLERANCE_CORES = 0.15;

  /**
   * Over the last `n` sampled seconds: the cores the sampler counted for the
   * pid, the cores the burner reports for itself over the same window, and
   * the side the sampler counted it on.
   */
  async function compared(client: OpenLoopClient, pid: number, file: string, n = 8) {
    const started = Date.now();
    let series = await client.loadRead();
    const from = series.length;
    while (series.length < from + n + 1 && Date.now() - started < 90_000) {
      await new Promise((r) => setTimeout(r, 500));
      series = await client.loadRead();
    }
    const window = series.slice(-(n + 1));
    const t0 = (window[0] as (typeof window)[number]).t;
    const t1 = (window.at(-1) as (typeof window)[number]).t;
    let counted = 0;
    const sides = new Set<string>();
    for (let i = 1; i < window.length; i++) {
      const cur = window[i] as (typeof window)[number];
      const w = cur.watched?.[pid];
      if (w === undefined) continue;
      counted += w.cores * (cur.t - (window[i - 1] as (typeof window)[number]).t);
      sides.add(w.side);
    }
    // The burner's report after the window's end, a tenth of a second on.
    await new Promise((r) => setTimeout(r, 400));
    const reports = readFileSync(file, "utf8")
      .split("\n")
      .filter((l) => l.trim() !== "")
      .map((l) => l.split(" ").map(Number) as [number, number]);
    const at = (t: number) => {
      const k = reports.findIndex(([rt]) => rt >= t);
      if (k <= 0) throw new Error(`the burner reported nothing around ${t}`);
      const [ta, ua] = reports[k - 1] as [number, number];
      const [tb, ub] = reports[k] as [number, number];
      return ua + ((ub - ua) * (t - ta)) / Math.max(1, tb - ta);
    };
    const own = (at(t1) - at(t0)) / 1000;
    return { sampler: counted / (t1 - t0), own: own / (t1 - t0), sides: [...sides] };
  }

  test("an outside burner is counted in others' load at the cores it reports for itself", async () => {
    const client = new OpenLoopClient();
    const file = join(burnDir, "outside.txt");
    let pid = 0;
    try {
      // An outside process: its parent exits at once, so it is in no tree of the harness's.
      const launcher = spawn(
        process.execPath,
        [
          "-e",
          `const c=require("child_process").spawn(process.execPath,["-e",${JSON.stringify(burn(file))}],{detached:true,stdio:"ignore"});c.unref();console.log(c.pid)`,
        ],
        { stdio: ["ignore", "pipe", "ignore"] },
      );
      pid = await new Promise<number>((done) =>
        launcher.stdout.on("data", (c: Buffer) => done(Number(c.toString().trim()))),
      );
      await client.loadStart([pid]);
      const burner = await compared(client, pid, file);
      console.log(
        `outside burner: sampler ${burner.sampler.toFixed(3)} cores, own ${burner.own.toFixed(3)}`,
      );
      expect(burner.sides).toEqual(["others"]);
      expect(burner.own).toBeGreaterThan(0.1);
      expect(Math.abs(burner.sampler - burner.own)).toBeLessThan(TOLERANCE_CORES);
    } finally {
      if (pid > 0) process.kill(pid);
      await client.loadStop();
      await client.close();
    }
  }, 150_000);

  test("a burner in the harness's own tree is counted in the harness's figure at its own cores, never in others'", async () => {
    const client = new OpenLoopClient();
    const file = join(burnDir, "inside.txt");
    const child = spawn(process.execPath, ["-e", burn(file)], { stdio: "ignore" });
    try {
      await client.loadStart([child.pid as number]);
      const burner = await compared(client, child.pid as number, file);
      console.log(
        `in-tree burner: sampler ${burner.sampler.toFixed(3)} cores, own ${burner.own.toFixed(3)}`,
      );
      expect(burner.sides).toEqual(["harness"]);
      expect(burner.own).toBeGreaterThan(0.1);
      expect(Math.abs(burner.sampler - burner.own)).toBeLessThan(TOLERANCE_CORES);
    } finally {
      child.kill();
      await client.loadStop();
      await client.close();
    }
  }, 150_000);
  const header = { record: "guard-header", identity: { workload_sha256: "w", sqlite: "3.51.2" } };
  const run = (rate: number, run: number) =>
    JSON.stringify({ record: "guard-run", backend: "sqlite", size: 1000, history: 0, rate, run });
  const end = (rate: number) =>
    JSON.stringify({ record: "guard-cell-end", backend: "sqlite", size: 1000, history: 0, rate });

  test("resuming: a cell with its end record stands; runs with no end are dropped; a torn line is tolerated", () => {
    const between = `${[JSON.stringify(header), run(20, 0), run(20, 1), end(20)].join("\n")}\n`;
    expect(repairSamples(between)).toEqual({ text: between, dropped: 0, torn: false });
    expect([...measuredSoFar(between).cells]).toEqual(["sqlite/1000/0/20"]);
    const inside = `${between}${run(40, 0)}\n${run(40, 1)}\n`;
    expect(repairSamples(inside)).toEqual({ text: between, dropped: 2, torn: false });
    expect([...measuredSoFar(repairSamples(inside).text).cells]).toEqual(["sqlite/1000/0/20"]);
    const torn = `${between}${run(40, 0)}\n{"record":"guard-run","backend":"sql`;
    expect(repairSamples(torn)).toEqual({ text: between, dropped: 1, torn: true });
  });

  test("a table's parts share every recorded identity, each new part checked against every earlier one", () => {
    const identity = {
      workload_sha256: "w",
      harness_sha256: "h",
      plane_sha256: "p",
      backend_config_sha256: "b",
      presets_sha256: "s",
      lockfile_sha256: "l",
      head_commit: "c",
      node: "v24",
      sqlite: "3.51.2",
      sqlite_settings: { journal_mode: "wal", synchronous: 2 },
      postgres: null,
      postgres_settings: null,
      machine: { cpu: "x" },
    };
    const header = { record: "guard-header", identity, overrides: {}, backends: {} };
    const part = (id: object) => ({ ...header, identity: { ...identity, ...id } });
    // A later commit (a log entry, say) does not refuse a resume: the plane's code is its hash.
    expect(partRecord([header], part({ head_commit: "d" }))).toMatchObject({
      record: "guard-part",
    });
    for (const [field, value] of [
      ["sqlite", "3.52.0"],
      ["sqlite_settings", { journal_mode: "wal", synchronous: 1 }],
      ["presets_sha256", "other"],
      ["lockfile_sha256", "other"],
      ["plane_sha256", "other"],
      ["backend_config_sha256", "other"],
      ["harness_sha256", "other"],
    ] as const)
      expect(() => partRecord([header], part({ [field]: value }))).toThrow(new RegExp(field));
    // A value first seen in a later part binds from then on.
    const pg = { postgres: "17.6", postgres_settings: { fsync: "on", synchronous_commit: "on" } };
    const first = { ...partRecord([header], part(pg)), identity: { ...identity, ...pg } };
    expect(() => partRecord([header, first], part({ ...pg, postgres: "17.7" }))).toThrow(
      /postgres/,
    );
    expect(() =>
      partRecord(
        [header, first],
        part({ ...pg, postgres_settings: { fsync: "off", synchronous_commit: "on" } }),
      ),
    ).toThrow(/postgres_settings/);
    expect(partRecord([header, first], part(pg))).toMatchObject({ record: "guard-part" });
  });
  test("the estimate at 100,000 items counts the warm-up's 15-second cap in every run", () => {
    const { block } = loadGuard(CONFIG);
    const plan = estimate(workload, block, {
      sizes: [100_000],
      histories: [0],
      backends: ["sqlite"],
    });
    const judged = plan.cells.find((c) => c.role === "judged");
    const arrivals = 1200 / 20 / 0.9;
    expect(judged?.seconds).toBeGreaterThanOrEqual(
      10 * (arrivals + workload.quiet.sample_seconds + block.protocol.warmup.seconds),
    );
  });
});
describe("the third review's fixes (findings 1 and the calibration)", () => {
  test("overload is still detected after the last request is sent: the last answers come late", async () => {
    const server = await stub(null, 0, null, { from: 9, ms: 1500 });
    const client = new OpenLoopClient();
    try {
      const result = await client.open(
        server.transport,
        evenly(10, 20),
        { policy: "stop", oldest_ms: 500, outstanding: 1000 },
        60_000,
      );
      expect(result.overloaded).toBe(true);
      expect(result.samples).toHaveLength(10);
      // Every request ended one way or another; none is left out.
      expect(
        result.samples.every((x) => ["completed", "errored", "abandoned"].includes(x.outcome)),
      ).toBe(true);
    } finally {
      await client.close();
      await server.close();
    }
  }, 60_000);

  test("a request never answered: the run waits for its timeout, records it abandoned, and is not complete without it", async () => {
    const server = await stub(null, 0, 10);
    const client = new OpenLoopClient();
    try {
      const result = await client.open(
        server.transport,
        evenly(10, 20),
        { policy: "stop", oldest_ms: 5000, outstanding: 1000 },
        60_000,
        400,
      );
      const last = result.samples[9] as (typeof result.samples)[number];
      expect(last.outcome).toBe("abandoned");
      expect(result.timed_out).toBe(1);
      expect(result.overloaded).toBe(false);
      expect(result.samples).toHaveLength(10);
    } finally {
      await client.close();
      await server.close();
    }
  }, 60_000);

  test("a run that truly completes is recorded complete: every request answered, none late", async () => {
    // Fourth review, finding 2: the deterministic pin of "complete", with no real load.
    const server = await stub(null, 0);
    const client = new OpenLoopClient();
    try {
      const result = await client.open(
        server.transport,
        evenly(20, 50),
        { policy: "stop", oldest_ms: 5000, outstanding: 1000 },
        60_000,
      );
      expect(runStatus(result)).toBe("complete");
      expect(result.samples).toHaveLength(20);
      expect(result.samples.every((x) => x.outcome === "completed")).toBe(true);
      expect(result.timed_out).toBe(0);
      expect(runStatus({ ...result, overloaded: true })).toBe("overloaded");
    } finally {
      await client.close();
      await server.close();
    }
  }, 60_000);

  test("the idle calibration: others' load over a stated time, mean and worst second", async () => {
    const client = new OpenLoopClient();
    try {
      const c = await calibrate(client, 3);
      expect(c.seconds).toBeGreaterThanOrEqual(2);
      expect(c.other_mean).toBeGreaterThanOrEqual(0);
      expect(c.other_worst).toBeGreaterThanOrEqual(c.other_mean);
    } finally {
      await client.loadStop();
      await client.close();
    }
  }, 120_000);
});
describe("the statistics and checks the harness computes", () => {
  test("percentile is numpy's linear interpolation", () => {
    const xs = [3, 1, 7.5, 2.25, 10, 0.5, 4];
    expect(percentile(xs, 50)).toBe(3);
    expect(percentile(xs, 99)).toBeCloseTo(9.85, 10);
  });

  test("the CPU busy share between two snapshots", () => {
    const at = (user: number, idle: number) => ({
      model: "x",
      speed: 1,
      times: { user, nice: 0, sys: 0, idle, irq: 0 },
    });
    expect(cpuBusyShare([at(0, 0), at(0, 0)], [at(30, 70), at(10, 90)])).toBeCloseTo(0.2, 10);
  });

  test("the harness's descendants: its children and theirs, never itself or a sibling", () => {
    const table = [
      { pid: 1, ppid: 0, name: "init" },
      { pid: 10, ppid: 1, name: "node.exe" },
      { pid: 20, ppid: 10, name: "postgres.exe" },
      { pid: 21, ppid: 20, name: "postgres.exe" },
      { pid: 30, ppid: 10, name: "powershell.exe" },
      { pid: 40, ppid: 1, name: "node.exe" },
    ];
    expect(descendants(table, 10)).toEqual([20, 21, 30]);
  });

  test("quiet is others' CPU in cores, from per-process times: mean and worst second", () => {
    const series = [
      { t: 1000, others: 0.3, harness: 1.7 },
      { t: 2000, others: 2.3, harness: 1.2 },
      { t: 3000, others: 0, harness: 1.6 },
    ];
    const f = loadFigures(series, 0, 5000);
    expect(f.seconds).toBe(3);
    expect(f.other_mean).toBeCloseTo((0.3 + 2.3 + 0) / 3, 10);
    expect(f.other_worst).toBeCloseTo(2.3, 10);
    expect(f.harness_mean).toBeCloseTo((1.7 + 1.2 + 1.6) / 3, 10);
    const limits = {
      ...workload.quiet,
      other_cores_mean_max: 0.5,
      other_cores_worst_second_max: 2.0,
    };
    expect(quietBy(limits, f)).toBe(false);
    expect(quietBy(limits, loadFigures(series, 0, 1500))).toBe(true);
    expect(quietBy(limits, loadFigures([], 0, 1))).toBe(false);
  });

  test("the sweep: up from 20 while p99 holds, down while it does not, skipping above capacity", () => {
    const a = workload.arrivals;
    expect(nextRate(a, [], null)).toEqual({ rate: 20, skipped: [] });
    expect(nextRate(a, [{ rate: 20, holds: true }], null).rate).toBe(40);
    expect(nextRate(a, [{ rate: 20, holds: false }], 6)).toEqual({ rate: 5, skipped: [10] });
    expect(nextRate(a, [{ rate: 20, holds: false }], 2)).toEqual({ rate: null, skipped: [10, 5] });
  });

  test("the mix's capacity: 0.9 over the mean work per call", () => {
    expect(mixCapacity(10, 100, 0.1)).toBeCloseTo((0.9 * 1000) / 19, 10);
    expect(mixCapacity(null, 1, 0.1)).toBeNull();
  });
});

describe("the two samples and the plan (the coordinator's change of 2026-12-14)", () => {
  const { block } = loadGuard(CONFIG);

  test("20 a second takes ten runs of 1,200 guards; every other rate a sweep sample", () => {
    expect(runShape(20, block, workload, {})).toEqual({ role: "judged", runs: 10, guards: 1200 });
    for (const rate of [5, 10, 40, 80, 160]) {
      expect(runShape(rate, block, workload, {})).toEqual({
        role: "sweep",
        runs: 3,
        guards: Math.max(120, Math.round(rate * 25)),
      });
    }
  });

  test("the plan: the judged cell at every size, history and backend, and the sweep's steps, each a few minutes at most", () => {
    const plan = estimate(workload, block, {});
    const judged = plan.cells.filter((c) => c.role === "judged");
    expect(judged).toHaveLength(3 * 3 * 2);
    expect(judged.every((c) => c.rate === 20)).toBe(true);
    const sweep = plan.cells.filter((c) => c.role === "sweep");
    expect(sweep.length).toBe(3 * judged.length);
    // A sweep step: three runs of 25 seconds of guards and their overhead,
    // about two and a half minutes up to 10,000 items; at 100,000 each run's
    // warm-up takes its 15-second cap, so a step is nearer four.
    for (const c of sweep) expect(c.seconds).toBeLessThanOrEqual(c.size < 100_000 ? 160 : 240);
    const sum = plan.cells.reduce((s, c) => s + c.seconds, 0) + plan.setup_seconds;
    expect(plan.total_seconds).toBeCloseTo(sum, 6);
    expect(plan.judged_seconds).toBeCloseTo(
      judged.reduce((s, c) => s + c.seconds, 0),
      6,
    );
  });

  test("the identity: separate hashes of the harness, the plane, the presets and the lockfile, stable", () => {
    const id = identityNow(block);
    for (const k of [
      "harness_sha256",
      "plane_sha256",
      "presets_sha256",
      "lockfile_sha256",
    ] as const)
      expect(id[k]).toMatch(/^[0-9a-f]{64}$/);
    expect(new Set([id.harness_sha256, id.plane_sha256, id.presets_sha256]).size).toBe(3);
    expect(id.workload_sha256).toBe(block.workload.sha256);
    expect(id.head_commit).toMatch(/^[0-9a-f]{40}$/);
    expect(identityNow(block)).toEqual(id);
  }, 180_000);
});

describe("the harness, run tiny", () => {
  const dir = tempFolder("engram-gv2-test-");
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const { quick, quickWorkload } = quickGuardConfig(dir, workload);
  // Card GV57: the harness makes and drops databases, which on the server the
  // suite shares waited for every other test's files (own-server.ts).
  const server = useServerOfItsOwn();

  async function records(backend: "sqlite" | "postgres", overrides: object = {}, path = quick) {
    const out: GuardRecord[] = [];
    const pg = server.url();
    for await (const r of runGuardBench({
      configPath: path,
      overrides: {
        sizes: [1000],
        histories: [0, 60],
        backends: [backend],
        runs: 1,
        samples: 40,
        rates: [40],
        probeCalls: 6,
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
    test.skipIf(backend === "postgres" && server.skip)(
      `on ${backend}: per history a seed, a probe and a run; every request completed, with its stages, counts and load`,
      async () => {
        const rs = await records(backend);
        expect(rs.map((r) => r.record)).toEqual([
          "guard-header",
          "guard-calibration",
          "guard-seed",
          "guard-probe",
          "guard-run",
          "guard-cell-end",
          "guard-seed",
          "guard-probe",
          "guard-run",
          "guard-cell-end",
        ]);
        const header = rs[0] as GuardRecord;
        expect(header.quiet).toEqual(quickWorkload.quiet);
        const info = (header.backends as Record<string, Record<string, unknown>>)[backend];
        if (backend === "sqlite")
          expect(info).toMatchObject({ journal_mode: "wal", synchronous: 2 });
        else expect(info).toMatchObject({ synchronous_commit: "on", fsync: "on" });
        const [seed0, probe0, run0, , seed1, probe1, run1] = rs.slice(2) as GuardRecord[];
        expect(seed0).toMatchObject({
          history: 0,
          items: 1000,
          chain: { intact: true, events: 1000 },
        });
        expect(seed1).toMatchObject({
          history: 60,
          history_added: { events: 60 },
          chain: { intact: true, events: 1060 },
        });
        for (const probe of [probe0, probe1] as GuardRecord[]) {
          expect(probe.calls).toBe(6);
          const g = probe.guards as Record<string, (number | string | null)[]>;
          for (const s of stages)
            expect(g[`${s}_ms`]?.every((x) => typeof x === "number")).toBe(true);
          const w = probe.writes as { outcome: string[] };
          expect(w.outcome.length).toBeGreaterThan(0);
          expect(w.outcome.every((x) => x === "completed")).toBe(true);
          const e = probe.export as { on_ms: number[]; off_ms: number[] };
          expect(e.on_ms.length).toBe(e.off_ms.length);
          expect(e.on_ms.length).toBeGreaterThan(0);
          // The background adoption's first pass adopted the store owner's 50 notes.
          expect(probe.adoption).toMatchObject({ first_pass_events: workload.store.records });
          expect(probe.capacity).toEqual(expect.any(Number));
          expect(probe.quiet).toMatchObject({ before: { seconds: expect.any(Number) } });
        }
        for (const run of [run0, run1] as GuardRecord[]) {
          // Fourth review, finding 2: on a busy machine a tiny run can overload
          // (caught after the last send since the third review), so the record's
          // shape is asserted, every request has an outcome, and the status is
          // consistent with them; "complete" is pinned by the stub-server test.
          expect(run).toMatchObject({ rate: 40, run: 0, shed: 0 });
          expect(["complete", "overloaded"]).toContain(run.status);
          const g = run.guards as Record<string, (number | string | null)[]>;
          const w = run.writes as Record<string, (number | string | null)[]>;
          expect(g.outcome).toHaveLength(40);
          const outcomes = [...(g.outcome ?? []), ...(w.outcome ?? [])];
          expect(outcomes.every((x) => x === "completed" || x === "abandoned")).toBe(true);
          // A request never sent was abandoned by the overload rule: the run says so.
          const unsent = (g.outcome ?? []).filter(
            (x, i) => x === "abandoned" && (g.sent_ms as (number | null)[])[i] === null,
          );
          if (unsent.length > 0) expect(run.status).toBe("overloaded");
          if (run.status === "complete") expect(unsent).toEqual([]);
          const completed = (g.outcome ?? []).flatMap((x, i) => (x === "completed" ? [i] : []));
          expect(completed.length).toBeGreaterThan(0);
          for (const s of stages)
            expect(completed.every((i) => typeof g[`${s}_ms`]?.[i] === "number")).toBe(true);
          expect(
            completed.every((i) => {
              const n = g.statements?.[i];
              return typeof n === "number" && n > 0;
            }),
          ).toBe(true);
          expect(run.quiet).toMatchObject({
            before: { other_mean: expect.any(Number), harness_mean: expect.any(Number) },
            during: { other_worst: expect.any(Number) },
          });
          expect((run.distinct as { askers: number }).askers).toBeGreaterThan(5);
        }
      },
      300_000,
    );
  }

  test("a variant (card PC17) is served in place of the workload's guard: named in the header, its batches decided on the backend's snapshot, its deadline stated and each cut counted", async () => {
    let snapshots = 0;
    const batched: GuardVariant = {
      name: "batched",
      deps: {
        retrieval: { pipeline: "index" },
        commit: { batch: { max_wait_ms: 1, max_size: 4 } },
      },
      handle: (raw) => ({
        dialect: raw.dialect,
        exec: (sql) => raw.exec(sql),
        prepare: (sql) => raw.prepare(sql),
        transaction: (fn, options) => raw.transaction(fn, options),
        snapshot: (fn) => {
          snapshots++;
          return (raw.snapshot as NonNullable<typeof raw.snapshot>)(fn);
        },
        close: () => raw.close(),
      }),
    };
    const one = { histories: [0], samples: 10 };
    const rs = await records("sqlite", { ...one, variant: batched });
    expect(rs[0]?.overrides).toMatchObject({ variant: "batched" });
    expect(snapshots).toBeGreaterThan(0);
    const run = (xs: GuardRecord[]) =>
      xs.find((r) => r.record === "guard-run")?.guards as Record<string, unknown[]>;
    expect(run(rs)).not.toHaveProperty("complete");
    // No time at all: every answered guard was cut at the lock and has no stage time.
    const cut = run(
      await records("sqlite", { ...one, variant: { name: "no time", deadline_ms: 0 } }),
    );
    cut.outcome?.forEach((outcome, i) => {
      expect(cut.complete?.[i]).toBe(outcome === "completed" ? false : null);
      expect(cut.rank_ms?.[i]).toBeNull();
    });
  }, 300_000);

  test("the table's own cells find by the text index, and the header says so; --retrieval plane is an override, and a variant that names none is asked as before", async () => {
    const one = { histories: [0], samples: 10 };
    const fetched = async (over: object) => {
      const rs = await records("sqlite", { ...one, ...over });
      const probe = rs.find((r) => r.record === "guard-probe") as GuardRecord;
      const rows = (probe.guards as { rows: number[] }).rows;
      const header = rs[0] as GuardRecord;
      return {
        ran: header.retrieval,
        overrides: header.overrides,
        rows: rows.reduce((a, b) => a + b, 0),
      };
    };
    const index = await fetched({});
    const named = await fetched({ retrieval: "index" });
    const plane = await fetched({ retrieval: "plane" });
    expect([index.ran, named.ran, plane.ran]).toEqual(["index", "index", "plane"]);
    // Naming the default narrows nothing; the plane's own match does.
    for (const x of [index, named]) expect(x.overrides).not.toHaveProperty("retrieval");
    expect(plane.overrides).toMatchObject({ retrieval: "plane" });
    // The same guards read what matches, not everything in reach.
    expect(index.rows).toBe(named.rows);
    expect(index.rows).toBeLessThan(plane.rows);
    const arm = await fetched({ variant: { name: "an arm" } });
    expect(arm).toMatchObject({ ran: "plane", rows: plane.rows });
    const own = { name: "its own", deps: { retrieval: { pipeline: "index" } } };
    expect((await fetched({ variant: own })).ran).toBe("index");
  }, 300_000);

  // The lead's word of 2027-01-02: the table measures the guard by the
  // product's default. What is decided must be what the plane's match decided.
  test("a guard of the workload decides alike by the text index and by the plane's own match", async () => {
    const db = openSqlite(":memory:");
    migrate(db);
    const policy = loadPreset(workload.policy);
    let n = 0;
    const newId = () => `019c0000-0000-7000-8000-${String(++n).padStart(12, "0")}`;
    const adapter = createFakeAdapter({ search: false });
    await seedItems({ db, adapter, policy }, guardPopulation(workload, 1000), {
      at: workload.at,
      newId,
    });
    const over = (retrieval: Partial<PlaneDeps>) =>
      createPlane({ db, adapter, policy, newId, ...retrieval });
    const byIndex = over({ retrieval: { pipeline: "index" } });
    const byMatch = over({});
    const askers = guardAskers(workload);
    let items = 0;
    for (const a of askedBy(workload, askerChooser(workload), generator([59]), 80)) {
      const ask = {
        question: topicWord(workload, a.topic),
        k: workload.questions.k,
        at: workload.at,
      };
      const decided = async (plane: typeof byIndex) => {
        const g = await plane.guard(askers[a.asker] as Actor, ask);
        items += g.items.length;
        return {
          ids: g.items.map((i) => i.id),
          rules: g.explanations.map((e) => [e.rank, e.policy_id, e.grants_used, e.validity]),
          filtered: g.filtered,
          event: [g.event?.decision, g.event?.policy_id, g.event?.reason],
        };
      };
      expect(await decided(byIndex)).toEqual(await decided(byMatch));
    }
    expect(items).toBeGreaterThan(200);
    db.close();
  }, 120_000);

  test("a run whose queue grows past the overload rule stops; the queued requests come back abandoned, none errored", async () => {
    const tight = JSON.parse(readFileSync(quick, "utf8"));
    tight.guard.protocol = {
      ...tight.guard.protocol,
      overload: { policy: "stop", oldest_ms: 1, outstanding: 2 },
    };
    const path = join(dir, "tight.json");
    writeFileSync(path, JSON.stringify(tight), "utf8");
    const rs = await records("sqlite", { samples: 400, rates: [20], histories: [0] }, path);
    const run = rs.find((r) => r.record === "guard-run") as GuardRecord;
    expect(run.status).toBe("overloaded");
    const outcomes = (run.guards as { outcome: string[] }).outcome;
    expect(outcomes).toHaveLength(400);
    expect(outcomes.filter((x) => x === "abandoned").length).toBeGreaterThan(0);
    expect(outcomes.filter((x) => x === "errored")).toEqual([]);
    // Card PC17: an overloaded run ends its cell, unless every run is asked for.
    const runs = async (over: object) =>
      (
        await records(
          "sqlite",
          { samples: 60, rates: [20], histories: [0], runs: 2, ...over },
          path,
        )
      ).flatMap((r) => (r.record === "guard-run" ? [r.status] : []));
    expect(await runs({})).toEqual(["overloaded"]);
    expect(await runs({ everyRun: true })).toEqual(["overloaded", "overloaded"]);
  }, 300_000);
  test("resumable: --append skips the cells already measured, writes a cell when it ends, and refuses another code hash", async () => {
    const out = join(dir, "resume.jsonl");
    const overrides = {
      sizes: [1000],
      histories: [0],
      backends: ["sqlite" as const],
      runs: 1,
      samples: 20,
      probeCalls: 4,
      warmupCalls: 1,
      allowLoaded: true,
      rates: [20],
    };
    await writeSamples({ configPath: quick, out, append: false, overrides });
    await writeSamples({
      configPath: quick,
      out,
      append: true,
      overrides: { ...overrides, rates: [20, 40] },
    });
    const lines = readFileSync(out, "utf8")
      .split("\n")
      .filter((l) => l !== "")
      .map((l) => JSON.parse(l) as GuardRecord);
    const kinds = lines.map((r) => r.record);
    expect(kinds.filter((k) => k === "guard-header")).toHaveLength(1);
    expect(kinds.filter((k) => k === "guard-part")).toHaveLength(1);
    expect(kinds.filter((k) => k === "guard-seed")).toHaveLength(1);
    expect(kinds.filter((k) => k === "guard-probe")).toHaveLength(1);
    const runs = lines.filter((r) => r.record === "guard-run");
    expect(runs.map((r) => [r.rate, r.role])).toEqual([
      [20, "judged"],
      [40, "sweep"],
    ]);
    expect((lines[0] as GuardRecord).identity).toMatchObject({
      harness_sha256: identityNow(loadGuard(quick).block).harness_sha256,
    });
    // Every cell ends with its end record, which carries the identity.
    expect(lines.filter((r) => r.record === "guard-cell-end")).toHaveLength(2);
    // A file measured under another harness is never extended.
    const other = join(dir, "other.jsonl");
    writeFileSync(
      other,
      `${[
        JSON.stringify({
          ...lines[0],
          identity: { ...(lines[0]?.identity as object), harness_sha256: "0".repeat(64) },
        }),
        ...lines.slice(1).map((r) => JSON.stringify(r)),
      ].join("\n")}\n`,
      "utf8",
    );
    await expect(
      writeSamples({
        configPath: quick,
        out: other,
        append: true,
        overrides: { ...overrides, rates: [80] },
      }),
    ).rejects.toThrow(/harness_sha256/);
  }, 300_000);
});
