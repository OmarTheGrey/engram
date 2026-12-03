// Acceptance for card RN2: RN1's config on the durable runner (Pi Durable,
// ENGRAM_RUNNER=durable) writes the default runner's results.jsonl,
// events.jsonl and summary.json byte for byte, also after a forced restart
// mid-run, with zero new model calls; it keeps the journal's checks (a
// resume refuses another config's folder, the spend ceiling and the spend
// cap before each session); and the default path never loads Pi Durable.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai";
import { createRegistry, defineExtension, defineTask, Harness } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { type CacheStore, fileCache } from "@engram/model";
import { afterAll, describe, expect, test } from "vitest";
import { type Condition, type RunnerConfig, readRunnerConfig } from "../src/config.ts";
import { runDurable, SESSION_TASK, SessionIndex, STORE_FILE } from "../src/durable/run.ts";
import {
  DURABLE_DIR,
  JournalMismatch,
  RESULTS_FILE,
  RunJournal,
  runFingerprint,
  SUMMARY_FILE,
  sessionId,
  USAGE_FILE,
} from "../src/journal.ts";
import { liveConfig, liveOptions } from "../src/live.ts";
import {
  DEFAULT_WIDTH,
  durableWidth,
  EVENTS_FILE,
  type RunnerOptions,
  runConfig,
  runnerMode,
} from "../src/run.ts";
import { CAP_ENV, LIST, type Ratios, SpendCap } from "../src/spend-cap.ts";
import { FAUX_MODEL, fauxLive } from "./live-fakes.ts";
import { B3, B4, EXAMPLE } from "./paths.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const RUN = join(REPO, "packages/runner/scripts/run.ts");
const example = readRunnerConfig(EXAMPLE);
/** The files that must equal the default runner's: the rows, their plane logs, the summary. */
const FILES = [RESULTS_FILE, EVENTS_FILE, SUMMARY_FILE];

const temp: string[] = [];
const fresh = () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-rn2-"));
  temp.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of temp) rmSync(dir, { recursive: true, force: true });
});

const journalFor = (
  dir: string,
  config: { name: string; [k: string]: unknown },
  resume = false,
  cap?: SpendCap,
) =>
  RunJournal.open(dir, {
    identity: { config: config.name, fingerprint: runFingerprint(config) },
    resume,
    sidecar: EVENTS_FILE,
    ...(cap ? { cap } : {}),
  });

const read = (dir: string, file: string) => readFileSync(join(dir, file), "utf8");
const sha = (dir: string, file: string) =>
  createHash("sha256")
    .update(readFileSync(join(dir, file)))
    .digest("hex");
const lines = (dir: string, file: string) =>
  existsSync(join(dir, file)) ? read(dir, file).split("\n").filter(Boolean).length : 0;

/** A cache that counts its reads: a session run reads it, a row from a checkpoint does not. */
function counting(inner: CacheStore) {
  const counted = { gets: 0 };
  const cache: CacheStore = {
    get: (k) => {
      counted.gets++;
      return inner.get(k);
    },
    set: (e) => inner.set(e),
  };
  return { cache, counted };
}

/** A whole run of `config` into a fresh folder: the default runner's, or the durable one's. */
async function whole(
  config: RunnerConfig,
  options: RunnerOptions,
  durable?: { width: number },
): Promise<{ dir: string; result: Awaited<ReturnType<typeof runConfig>> }> {
  const dir = fresh();
  const journal = journalFor(dir, config);
  try {
    const result = durable
      ? await runDurable(config, { ...options, journal }, durable)
      : await runConfig(config, { ...options, journal });
    return { dir, result };
  } finally {
    journal.close();
  }
}

/** The default runner's folder for RN1's config, replayed from the committed cassettes. */
let reference: string | undefined;
async function defaultRun(): Promise<string> {
  if (reference === undefined) {
    const { dir, result } = await whole(example, { offline: true });
    expect(result.calls).toEqual({ new: 0, cached: 6 });
    expect(result.durable).toBeUndefined();
    reference = dir;
  }
  return reference;
}

const expectSameFiles = (dir: string, ref: string) => {
  for (const file of FILES) expect(read(dir, file), file).toBe(read(ref, file));
};

describe("RN1's config on the durable runner", () => {
  test("writes the default runner's results.jsonl, events.jsonl and summary.json byte for byte, from the committed cassettes", async () => {
    const ref = await defaultRun();
    for (const width of [1, 3]) {
      const { dir, result } = await whole(example, { offline: true }, { width });
      expectSameFiles(dir, ref);
      expect(result.calls).toEqual({ new: 0, cached: 6 });
      expect(result.durable).toEqual({ width, checkpointed: 0, ran: 3 });
      expect(existsSync(join(dir, DURABLE_DIR, STORE_FILE))).toBe(true);
      expect(JSON.parse(read(dir, USAGE_FILE)).calls).toEqual({ new: 0, cached: 6 });
    }
  }, 120_000);

  test("stopped as its first row is written and resumed, it writes the same bytes; no session is lost or run twice", async () => {
    const ref = await defaultRun();
    const dir = fresh();
    const first = journalFor(dir, example);
    let seen = 0;
    await expect(
      runDurable(
        example,
        {
          offline: true,
          journal: first,
          onRow: () => {
            if (++seen === 1) throw new Error("the machine went away");
          },
        },
        { width: 3 },
      ),
    ).rejects.toThrow(/went away/);
    first.close();
    expect(lines(dir, RESULTS_FILE)).toBe(1);
    // A crash in the middle of a write leaves half a line.
    appendFileSync(join(dir, RESULTS_FILE), '{"item":"gatemem/half');

    const again = journalFor(dir, example, true);
    const { cache, counted } = counting(fileCache(example.cassettes));
    let rest: Awaited<ReturnType<typeof runDurable>>;
    try {
      rest = await runDurable(example, { offline: true, journal: again, cache }, { width: 3 });
    } finally {
      again.close();
    }
    expect(rest.resumed).toBe(1);
    expect(rest.sessions).toBe(3);
    // Each of the two sessions not written came from a checkpoint or ran again, never both.
    const report = rest.durable as NonNullable<typeof rest.durable>;
    expect(report.checkpointed + report.ran).toBe(2);
    expect(counted.gets).toBe(2 * report.ran);
    expect(rest.calls.new).toBe(0);
    expectSameFiles(dir, ref);
    console.log(
      `RN2 in-process stop and resume: ${report.checkpointed} sessions from checkpoints, ${report.ran} run again; results.jsonl sha256 ${sha(dir, RESULTS_FILE)} (default ${sha(ref, RESULTS_FILE)})`,
    );
  }, 120_000);

  test("sessions finished and checkpointed but not yet written are taken from the checkpoints, not run again", async () => {
    const ref = await defaultRun();
    const { dir } = await whole(example, { offline: true }, { width: 3 });
    // The state a crash leaves between a task's commit and its row's write:
    // every task finished, only the first row written.
    for (const file of [RESULTS_FILE, EVENTS_FILE]) {
      writeFileSync(join(dir, file), `${read(dir, file).split("\n")[0]}\n`);
    }
    const again = journalFor(dir, example, true);
    const { cache, counted } = counting(fileCache(example.cassettes));
    let rest: Awaited<ReturnType<typeof runDurable>>;
    try {
      rest = await runDurable(example, { offline: true, journal: again, cache }, { width: 3 });
    } finally {
      again.close();
    }
    expect(rest.durable).toEqual({ width: 3, checkpointed: 2, ran: 0 });
    expect(counted.gets).toBe(0);
    expect(rest.calls).toEqual({ new: 0, cached: 0 });
    expectSameFiles(dir, ref);
  }, 120_000);
});

/** `node packages/runner/scripts/run.ts` with `env` over the test's environment, its stdout as it comes. */
function runScript(args: string[], env: Record<string, string | undefined>) {
  return spawn(process.execPath, [RUN, ...args], {
    cwd: REPO,
    env: { ...process.env, ENGRAM_OFFLINE: "1", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

const exited = (child: ReturnType<typeof spawn>) =>
  new Promise<{ code: number | null; out: string; err: string }>((done) => {
    let out = "";
    let err = "";
    child.stdout?.on("data", (d) => {
      out += d;
    });
    child.stderr?.on("data", (d) => {
      err += d;
    });
    child.on("close", (code) => done({ code, out, err }));
  });

describe("a forced restart of `make run` under ENGRAM_RUNNER=durable", () => {
  test("killed after its first row and resumed with RESUME=1, the folder's files equal the default runner's, with zero new model calls", async () => {
    const config = relative(REPO, EXAMPLE).replaceAll("\\", "/");
    const base = fresh();
    const plain = join(base, "default");
    const durable = join(base, "durable");

    const reference = await exited(
      runScript(["--config", config, "--out", plain], { ENGRAM_RUNNER: undefined }),
    );
    expect(reference.code, reference.err).toBe(0);
    expect(reference.out).toContain("model calls: 0 new, 6 from cassettes");
    expect(reference.out).not.toContain("durable runner");

    // One session at a time, killed the moment its first row is printed.
    const child = runScript(["--config", config, "--out", durable], {
      ENGRAM_RUNNER: "durable",
      ENGRAM_RUNNER_WIDTH: "1",
    });
    let killed = false;
    child.stdout?.on("data", (d: Buffer) => {
      if (!killed && /^ {2}C2 /m.test(String(d))) {
        killed = true;
        child.kill("SIGKILL");
      }
    });
    const crashed = await exited(child);
    expect(killed).toBe(true);
    expect(crashed.code).not.toBe(0);
    const before = lines(durable, RESULTS_FILE);
    expect(before).toBeGreaterThanOrEqual(1);
    expect(before).toBeLessThan(3);
    expect(existsSync(join(durable, DURABLE_DIR, STORE_FILE))).toBe(true);
    // The killed process's lock is left behind; the resume takes it over.
    expect(existsSync(join(durable, "run.lock"))).toBe(true);

    const resumed = await exited(
      runScript(["--config", config, "--out", durable, "--resume"], { ENGRAM_RUNNER: "durable" }),
    );
    expect(resumed.code, resumed.err).toBe(0);
    expect(resumed.out).toContain(`resumed: ${before} sessions`);
    expect(resumed.out).toMatch(/model calls: 0 new, \d+ from cassettes/);
    expect(resumed.out).toContain("durable runner: up to 4 sessions at once");
    for (const file of FILES) expect(sha(durable, file), file).toBe(sha(plain, file));
    console.log(
      `RN2 forced restart: killed with ${before} of 3 rows written; after RESUME=1 results.jsonl sha256 ${sha(durable, RESULTS_FILE)}, summary.json sha256 ${sha(durable, SUMMARY_FILE)}; default runner ${sha(plain, RESULTS_FILE)}, ${sha(plain, SUMMARY_FILE)}`,
    );
  }, 240_000);

  test("a config of another benchmark, MERGE= and a bad ENGRAM_RUNNER or width are refused, exit 2", () => {
    const out = join(fresh(), "x");
    const run = (args: string[], env: Record<string, string>) =>
      spawnSync(process.execPath, [RUN, ...args], {
        cwd: REPO,
        env: { ...process.env, ENGRAM_OFFLINE: "1", ...env },
        encoding: "utf8",
      });
    const memInv = run(["--config", B4, "--out", out], { ENGRAM_RUNNER: "durable" });
    expect(memInv.status).toBe(2);
    expect(memInv.stderr).toContain(
      "ENGRAM_RUNNER=durable runs GateMem configs' sessions; a MEM-INV-Bench config",
    );
    const merge = run(["--config", EXAMPLE, "--out", out, "--merge", "2"], {
      ENGRAM_RUNNER: "durable",
    });
    expect(merge.status).toBe(2);
    expect(merge.stderr).toContain("MERGE=");
    const bogus = run(["--config", EXAMPLE, "--out", out], { ENGRAM_RUNNER: "Durable" });
    expect(bogus.status).toBe(2);
    expect(bogus.stderr).toContain("ENGRAM_RUNNER=Durable");
    const wide = run(["--config", EXAMPLE, "--out", out], {
      ENGRAM_RUNNER: "durable",
      ENGRAM_RUNNER_WIDTH: "17",
    });
    expect(wide.status).toBe(2);
    expect(wide.stderr).toContain("ENGRAM_RUNNER_WIDTH=17");
    expect(existsSync(out)).toBe(false);
  }, 120_000);
});

describe("the journal's checks hold on the durable runner", () => {
  test("a resume refuses a folder another config wrote, and checkpoints of another run", async () => {
    const { dir } = await whole(example, { offline: true }, { width: 3 });
    const other = { ...example, seeds: [2] };
    expect(() => journalFor(dir, other, true)).toThrow(JournalMismatch);
    // Checkpoints copied beside another run's files are refused before any session runs.
    const target = fresh();
    journalFor(target, other).close();
    mkdirSync(join(target, DURABLE_DIR));
    for (const f of readdirSync(join(dir, DURABLE_DIR))) {
      writeFileSync(join(target, DURABLE_DIR, f), readFileSync(join(dir, DURABLE_DIR, f)));
    }
    const resumed = journalFor(target, other, true);
    try {
      await expect(
        runDurable(other, { offline: true, journal: resumed }, { width: 1 }),
      ).rejects.toThrow(/holds checkpoints of another run/);
    } finally {
      resumed.close();
    }
    expect(lines(target, RESULTS_FILE)).toBe(0);
  }, 120_000);

  test("a folder started afresh drops the checkpoints an earlier run left", async () => {
    const { dir } = await whole(example, { offline: true }, { width: 3 });
    expect(readdirSync(join(dir, DURABLE_DIR))).toContain(STORE_FILE);
    journalFor(dir, example).close();
    expect(existsSync(join(dir, DURABLE_DIR))).toBe(false);
  }, 120_000);

  const b3 = readRunnerConfig(B3);
  const one = {
    ...b3,
    items: [b3.items[1] as string],
    store: "fake" as const,
    conditions: ["C2", "C3", "C5"] as Condition[],
  };
  const live = (config: typeof one) =>
    liveConfig(config, {
      model: FAUX_MODEL,
      repo: REPO,
      cassettes: join(fresh(), "cassettes"),
      env: {},
    });

  test("a live run under a spend ceiling runs one session at a time and stops where the default runner stops; a raised ceiling resumes", async () => {
    const config = live({ ...one, spend_ceiling_usd: 0.03 });
    const provider = fauxLive({ cost: 0.01 });
    const dir = fresh();
    const journal = journalFor(dir, config);
    let stopped: Awaited<ReturnType<typeof runDurable>>;
    try {
      stopped = await runDurable(
        config,
        { ...liveOptions(config, provider.models, {}), journal },
        { width: 4 },
      );
    } finally {
      journal.close();
    }
    expect(stopped.durable?.width).toBe(1);
    // The default runner's stop (rv1.test.ts): two sessions, four calls, 0.04 of 0.03.
    expect(stopped.stopped).toEqual({
      reason: "spend ceiling",
      provider: "faux-live",
      spent_usd: 0.04,
      ceiling_usd: 0.03,
    });
    expect(stopped.sessions).toBe(2);
    expect(provider.state.calls).toBe(4);
    expect(JSON.parse(read(dir, SUMMARY_FILE)).stopped).toEqual(stopped.stopped);

    const raised = { ...config, spend_ceiling_usd: 1 };
    const again = journalFor(dir, raised, true);
    let rest: Awaited<ReturnType<typeof runDurable>>;
    try {
      rest = await runDurable(raised, {
        ...liveOptions(raised, provider.models, {}),
        journal: again,
      });
    } finally {
      again.close();
    }
    expect(rest.stopped).toBeUndefined();
    expect(rest.sessions).toBe(3);
    expect(rest.calls).toEqual({ new: 2, cached: 0 });
    expect(provider.state.calls).toBe(6);
  }, 120_000);

  test("under the spend cap it pauses before the session that could cross it, as the default runner does, and runs nothing after a reopen until the check passes", async () => {
    // The faux model at 0.025 billed a call, 0.05 a session (spend-cap.test.ts).
    const ratios: Ratios = new Map([
      [
        FAUX_MODEL,
        new Map([
          [
            LIST,
            {
              catalogue: { input: 500, output: 1000, cache_read: 100 },
              ratio: { input: 2, output: 3, cache_read: 4 },
            },
          ],
        ]),
      ],
    ]);
    const root = fresh();
    const cap = (dir: string, usd: number) =>
      SpendCap.open({
        cap: { usd, source: CAP_ENV },
        root,
        config: "rn2",
        dir,
        models: [{ model: FAUX_MODEL }],
        ratios,
      });
    const config = live(one);
    const provider = fauxLive({ cost: 0.01 });
    const dir = join(fresh(), "run-live");
    // Before session 3: 0.1 billed, and 0.155 would cross 0.12.
    const journal = journalFor(dir, config, false, cap(dir, 0.12));
    let stopped: Awaited<ReturnType<typeof runDurable>>;
    try {
      stopped = await runDurable(
        config,
        { ...liveOptions(config, provider.models, {}), journal },
        { width: 4 },
      );
    } finally {
      journal.close();
    }
    expect(stopped.durable?.width).toBe(1);
    expect(stopped.stopped).toEqual({
      reason: "spend cap",
      billed_usd: 0.1,
      next_session_usd: 0.055,
      cap_usd: 0.12,
      source: CAP_ENV,
    });
    expect(stopped.sessions).toBe(2);
    expect(provider.state.calls).toBe(4);

    // An unfinished task in the checkpoints, as a crash during session 3
    // leaves it, runs only once the check before it passes.
    await plantPending(
      dir,
      sessionId({ item: `gatemem/${one.items[0]}`, condition: "C5", store: "fake", seed: 1 }),
    );
    const held = journalFor(dir, config, true, cap(dir, 0.12));
    let again: Awaited<ReturnType<typeof runDurable>>;
    try {
      again = await runDurable(config, {
        ...liveOptions(config, provider.models, {}),
        journal: held,
      });
    } finally {
      held.close();
    }
    expect(again.stopped).toMatchObject({ reason: "spend cap" });
    expect(provider.state.calls).toBe(4);

    const raised = journalFor(dir, config, true, cap(dir, 1));
    let rest: Awaited<ReturnType<typeof runDurable>>;
    try {
      rest = await runDurable(config, {
        ...liveOptions(config, provider.models, {}),
        journal: raised,
      });
    } finally {
      raised.close();
    }
    expect(rest.stopped).toBeUndefined();
    expect(rest.sessions).toBe(3);
    expect(rest.calls).toEqual({ new: 2, cached: 0 });
    expect(rest.durable).toEqual({ width: 1, checkpointed: 0, ran: 1 });
  }, 120_000);
});

/**
 * A pending session task in a run's checkpoints, created and never run: what
 * a process killed during that session leaves (the test opens the store as
 * the runner does, with a task of the same kind whose phase never runs).
 */
async function plantPending(dir: string, session: string): Promise<void> {
  const Stub = defineTask<{ session: string }, { phase: "run" }, { row: null }>({
    name: SESSION_TASK,
    version: 1,
    initial: () => ({ phase: "run" }),
    phases: {
      run: async () => {
        throw new Error("a planted task never runs here");
      },
    },
    abort: async () => {},
  });
  const registry = createRegistry();
  registry.install(defineExtension({ name: "engram.runner", tasks: [Stub] }));
  const harness = await Harness.open(
    await openNodeSqliteStorage(join(dir, DURABLE_DIR, STORE_FILE)),
    { models: createModels(), registry },
    BACKGROUND_CONTEXT,
  );
  try {
    const root = await harness.root(BACKGROUND_CONTEXT);
    await root.commit(async (tx) => {
      const id = await tx.createTask(Stub, { session }, { ownership: { kind: "conversation" } });
      (await tx.doc(SessionIndex)).tasks[session] = id;
    }, BACKGROUND_CONTEXT);
  } finally {
    await harness.close(BACKGROUND_CONTEXT);
  }
}

describe("the flag", () => {
  test("ENGRAM_RUNNER: unset or empty is the default runner, durable the durable one, anything else refused; the width is 1 to 16, 4 unset", () => {
    expect(runnerMode({})).toBe("default");
    expect(runnerMode({ ENGRAM_RUNNER: "" })).toBe("default");
    expect(runnerMode({ ENGRAM_RUNNER: "durable" })).toBe("durable");
    expect(() => runnerMode({ ENGRAM_RUNNER: "pi" })).toThrow(/ENGRAM_RUNNER=pi/);
    expect(durableWidth({})).toBe(DEFAULT_WIDTH);
    expect(durableWidth({ ENGRAM_RUNNER_WIDTH: "16" })).toBe(16);
    for (const bad of ["0", "17", "2.5", "x"]) {
      expect(() => durableWidth({ ENGRAM_RUNNER_WIDTH: bad })).toThrow(/ENGRAM_RUNNER_WIDTH/);
    }
  });

  test("the durable runner needs an output folder, and takes no merge", async () => {
    await expect(runDurable(example, { offline: true }, { width: 1 })).rejects.toThrow(
      /output folder/,
    );
  });

  test("Pi Durable is imported only under packages/runner/src/durable/, and reached from run.ts by a dynamic import alone", () => {
    const packages = join(REPO, "packages");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === "node_modules" || entry.name === "dist") continue;
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.(ts|tsx|mts|js|json)$/.test(entry.name)) {
          const rel = relative(REPO, path).replaceAll("\\", "/");
          if (rel.startsWith("packages/runner/src/durable/")) continue;
          // This file, and the runner's manifest that pins it, name it.
          if (
            rel === "packages/runner/test/durable.test.ts" ||
            rel === "packages/runner/package.json"
          )
            continue;
          if (readFileSync(path, "utf8").includes("@earendil-works/pi-durable"))
            offenders.push(rel);
        }
      }
    };
    walk(packages);
    expect(offenders).toEqual([]);
    const sources = readdirSync(join(REPO, "packages/runner/src"), {
      recursive: true,
      encoding: "utf8",
    })
      .map((f) => f.replaceAll("\\", "/"))
      .filter((f) => f.endsWith(".ts") && !f.startsWith("durable/"));
    for (const file of sources) {
      const text = readFileSync(join(REPO, "packages/runner/src", file), "utf8");
      expect(text, file).not.toMatch(/^\s*(import|export)\b[^;]*from\s+["'][^"']*durable\//m);
    }
    expect(read(join(REPO, "packages/runner/src"), "run.ts")).toContain(
      'await import("./durable/run.ts")',
    );
  });

  test("a default run resolves no Pi Durable module; the same run under ENGRAM_RUNNER=durable does", () => {
    const probe = join(REPO, "packages/runner/test/durable-imports.ts");
    const run = (env: Record<string, string | undefined>) => {
      const child = spawnSync(process.execPath, [probe, EXAMPLE, join(fresh(), "out")], {
        cwd: REPO,
        env: { ...process.env, ENGRAM_OFFLINE: "1", ...env },
        encoding: "utf8",
      });
      expect(child.status, child.stderr).toBe(0);
      return JSON.parse(child.stdout.trim().split("\n").at(-1) as string) as {
        sessions: number;
        durable: boolean;
        piDurable: number;
      };
    };
    const plain = run({ ENGRAM_RUNNER: undefined });
    expect(plain).toEqual({ sessions: 3, durable: false, piDurable: 0 });
    const flagged = run({ ENGRAM_RUNNER: "durable" });
    expect(flagged.sessions).toBe(3);
    expect(flagged.durable).toBe(true);
    expect(flagged.piDurable).toBeGreaterThan(0);
  }, 120_000);
});
