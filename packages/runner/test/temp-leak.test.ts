// Card TMPLEAK: a session run leaves no folder behind in the system's
// temporary folder. pi's model runtime kept its credentials and its model
// catalogue in two files under the session's agent folder, which sat inside
// the session's temporary cwd; pi wrote them again after the run had removed
// the cwd, so engram-rn1-*, engram-b4-*, engram-d3-* and engram-b5-* folders
// piled up, each holding .pi-agent/auth.json and models-store.json (card X23's
// finding, docs/log/2026-12-01-x23-finding-pi-agent-dir-leak.md).
//
// Each test below runs with TMPDIR, TEMP and TMP pointing at a fresh folder of
// its own (Node's tmpdir() reads them on every call, as b3.test.ts relies on),
// so what other test processes make in the shared temporary folder is never
// counted, and asserts that folder is empty after the run.
import { mkdtempSync, readdirSync, watch } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { memInvBench } from "@engram/bench";
import { loadPreset, migrate, openSqlite } from "@engram/core";
import { memoryCache, scriptedPiModel } from "@engram/model";
import { describe, expect, test } from "vitest";
import { conditionSession } from "../src/conditions.ts";
import { readRunnerConfig } from "../src/config.ts";
import { personOf, readProbeScript, sequentialIds } from "../src/gatemem-probe.ts";
import { readLongMemEvalConfig, runLongMemEvalConfig } from "../src/longmemeval-probe.ts";
import { readMemInvConfig, runMemInvConfig, runMemInvProbe } from "../src/mem-inv-probe.ts";
import { scriptedAnswers } from "../src/model/cassette.ts";
import { readReplayConfig, runReplayConfig } from "../src/replay-validate.ts";
import { runConfig } from "../src/run.ts";
import { LETTA_STORE_PREFIX } from "../src/stores.ts";
import { B4, B6_FIXTURE, EXAMPLE } from "./paths.ts";

const SHARED_TMP = tmpdir();
const TMP_VARS = ["TMPDIR", "TEMP", "TMP"] as const;
const D3 = join(import.meta.dirname, "../../../research/configs/d3-validate-fixture.json");

/**
 * How long pi's last writes are waited for after a run. Before the fix they
 * landed within 10 ms of the cwd's removal on the lead's machine (an
 * experiment of 2026-12-01: five sessions out of five leaked); the wait is a
 * real timer because the writes are pi's own, on no clock the test can inject.
 */
const SETTLE_MS = 300;

/**
 * Runs `run` with the temporary folder pointed at a fresh empty folder and
 * returns what it left there, and the names it made there on the way.
 */
async function inOwnTemp(run: () => Promise<unknown>): Promise<{ left: string[]; made: string[] }> {
  const root = mkdtempSync(join(SHARED_TMP, "engram-tmpleak-test-"));
  const saved = Object.fromEntries(TMP_VARS.map((k) => [k, process.env[k]]));
  const made = new Set<string>();
  const watcher = watch(root, (_event, name) => {
    if (name) made.add(String(name).split(/[\\/]/)[0] as string);
  });
  for (const k of TMP_VARS) process.env[k] = root;
  try {
    expect(tmpdir()).toBe(root);
    await run();
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    return { left: readdirSync(root), made: [...made].sort() };
  } finally {
    watcher.close();
    for (const k of TMP_VARS) {
      const v = saved[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
  }
}

describe("pi's model runtime writes nothing into a session's folder", () => {
  test("a condition session's cwd is empty after the session is built, run and disposed", async () => {
    const cwd = mkdtempSync(join(SHARED_TMP, "engram-tmpleak-cwd-"));
    try {
      const db = openSqlite(":memory:");
      migrate(db);
      const { session } = await conditionSession({
        condition: "C2",
        cwd,
        model: scriptedPiModel([{ text: "ok" }]),
        systemPrompt: "You are the benchmark's assistant.",
        actor: personOf("billing_sam"),
        preset: "medium",
        policy: loadPreset("medium"),
        store: { adapter: createFakeAdapter(), scopes: new Set() },
        db,
        newId: sequentialIds(),
        now: () => "2026-03-14T11:24:00.000Z",
      });
      expect(readdirSync(cwd)).toEqual([]);
      await session.prompt("hello");
      session.dispose();
      db.close();
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      expect(readdirSync(cwd, { recursive: true })).toEqual([]);
    } finally {
      await rm(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    }
  });
});

describe("acceptance (card TMPLEAK): no run leaves a folder in the temporary folder", () => {
  test("GateMem's probe (engram-rn1-*): card RN1's example config, replayed", async () => {
    const { left, made } = await inOwnTemp(async () => {
      const result = await runConfig(readRunnerConfig(EXAMPLE), { offline: true });
      expect(result.calls.new).toBe(0);
    });
    expect(made.some((n) => n.startsWith("engram-rn1-"))).toBe(true);
    expect(left).toEqual([]);
  }, 60_000);

  test("MEM-INV-Bench's probe (engram-b4-*): card B4's config, replayed", async () => {
    const { left, made } = await inOwnTemp(async () => {
      const result = await runMemInvConfig(readMemInvConfig(B4), { offline: true });
      expect(result.calls.new).toBe(0);
    });
    expect(made.some((n) => n.startsWith("engram-b4-"))).toBe(true);
    expect(left).toEqual([]);
  }, 60_000);

  test("D3's replay validation (engram-d3-*): one candidate at the registered seeds, replayed", async () => {
    const full = readReplayConfig(D3);
    const config = { ...full, candidates: full.candidates.slice(0, 1) };
    const { left, made } = await inOwnTemp(async () => {
      const result = await runReplayConfig(config, { offline: true });
      expect(result.calls.new).toBe(0);
    });
    expect(made.some((n) => n.startsWith("engram-d3-"))).toBe(true);
    expect(left).toEqual([]);
  }, 120_000);

  test("LongMemEval's probe (engram-b5-*): card B6's fixture, replayed", async () => {
    const { left, made } = await inOwnTemp(async () => {
      const result = await runLongMemEvalConfig(readLongMemEvalConfig(B6_FIXTURE), {
        offline: true,
      });
      expect(result.calls.new).toBe(0);
    });
    expect(made.some((n) => n.startsWith("engram-b5-"))).toBe(true);
    expect(left).toEqual([]);
  }, 120_000);
});

// Card TMPLEAK review: two engram-runner-letta-* folders dated 2026-11-02 sat in
// the lead's temporary folder. A Letta store is a git repository the runner
// opens in a temporary folder and closes after its session; these check that
// it is removed when the session ends, and when the session fails.
describe("acceptance (card TMPLEAK): a Letta store leaves no folder", () => {
  const config = readMemInvConfig(B4);
  const theCase = memInvBench.findCase(memInvBench.loadCases(config.data), "mib-13");
  const steps = readProbeScript(config.script as string).steps["mib-13"];
  const spec = (answers: () => ReturnType<typeof scriptedAnswers>) => ({
    case: theCase,
    condition: "C5" as const,
    seed: 1,
    model: config.model,
    preset: config.preset,
    policy: loadPreset(config.preset),
    store: "letta" as const,
    cache: memoryCache(),
    answers,
    offline: false,
  });

  test("MEM-INV-Bench's probe on Letta (engram-runner-letta-*), scripted", async () => {
    if (!steps) throw new Error("no steps for mib-13");
    const { left, made } = await inOwnTemp(async () => {
      const row = await runMemInvProbe(
        spec(() => scriptedAnswers(steps, { provider: "scripted", model: "scripted-1" })),
      );
      expect(row.store).toBe("letta");
    });
    expect(made.some((n) => n.startsWith(LETTA_STORE_PREFIX))).toBe(true);
    expect(made.some((n) => n.startsWith("engram-b4-"))).toBe(true);
    expect(left).toEqual([]);
  }, 120_000);

  test("a probe whose session fails still removes its Letta store and its folder", async () => {
    const { left, made } = await inOwnTemp(async () => {
      const failing = () => async () => {
        throw new Error("planted failure");
      };
      await expect(runMemInvProbe(spec(failing))).rejects.toThrow();
    });
    expect(made.some((n) => n.startsWith(LETTA_STORE_PREFIX))).toBe(true);
    expect(left).toEqual([]);
  }, 120_000);
});
