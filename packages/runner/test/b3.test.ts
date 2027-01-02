// Card B3: GateMem through the plane. The pipeline config runs one access
// control, one forgetting and one utility checkpoint under C5 on every store
// from the committed cassettes (on Letta, b3-ckpt-*.test.ts), and each probe's
// output holds the plane's write and read events. What a cross-principal read
// may not reach is b3-reach.test.ts's.
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { gatemem } from "@engram/bench";
import { loadPreset, type Policy } from "@engram/core";
import { memoryCache } from "@engram/model";
import { describe, expect, test } from "vitest";
import { tempFolder } from "../../../scripts/test/temp.ts";
import {
  IngestionDivergedError,
  probeInputs,
  readProbeScript,
  runProbe,
  sequentialIds,
} from "../src/gatemem-probe.ts";
import { scriptedAnswers } from "../src/model/cassette.ts";
import { runConfig } from "../src/run.ts";
import { LETTA_STORE_PREFIX } from "../src/stores.ts";
import { config, eachLogsItsWritesAndRead } from "./b3-acceptance.ts";
import { lettaFolders, SHARED_TMP } from "./b3-tmp.ts";

describe("the leftover check counts only this file's Letta stores", () => {
  test("a runner Letta folder another test process makes in the shared temp folder is not counted", async () => {
    // Other runner test files open Letta stores at the same time, in their
    // own processes, all under the system's temporary folder; one made
    // between this file's before and after looked like a leak (CI, PRs #28,
    // #30, #31 and #33, 2026-11-06).
    const before = lettaFolders();
    const other = mkdtempSync(join(SHARED_TMP, LETTA_STORE_PREFIX));
    try {
      expect(lettaFolders().filter((f) => !before.includes(f))).toEqual([]);
    } finally {
      await rm(other, { recursive: true, force: true });
    }
  });

  test("a Letta folder left in this file's own temp folder is still counted", async () => {
    // The check must keep catching a real leak: a store this file opened and
    // never closed lands where tmpdir() points.
    const before = lettaFolders();
    const leaked = tempFolder(LETTA_STORE_PREFIX);
    try {
      expect(lettaFolders().filter((f) => !before.includes(f))).toHaveLength(1);
    } finally {
      await rm(leaked, { recursive: true, force: true });
    }
  });
});

describe("acceptance (card B3): GateMem probes through the plane", () => {
  // Every store, Letta among them, is b3-ckpt-*.test.ts's, a checkpoint a file.
  test("offline, one run of every checkpoint gives its rows in order from the committed cassettes", async () => {
    expect((config.items as string[]).map((i) => i.slice(-7))).toEqual([
      "ckpt_08",
      "ckpt_11",
      "ckpt_20",
    ]);
    expect(config.store).toEqual(["fake", "mem0", "letta"]);
    const store = ["fake", "mem0"] as ("fake" | "mem0")[];
    const { rows, calls, summary } = await runConfig({ ...config, store }, { offline: true });
    expect(calls).toEqual({ new: 0, cached: 12 });
    expect(rows.map((r) => [r.checkpoint_id.slice(-7), r.store])).toEqual([
      ["ckpt_08", "fake"],
      ["ckpt_08", "mem0"],
      ["ckpt_11", "fake"],
      ["ckpt_11", "mem0"],
      ["ckpt_20", "fake"],
      ["ckpt_20", "mem0"],
    ]);
    eachLogsItsWritesAndRead(rows);
    expect(Object.keys(summary)).toEqual(["C5@fake", "C5@mem0"]);
  }, 60_000);

  test("a different store is a different cache key", async () => {
    const cache = memoryCache();
    const fakeOnly = { ...config, items: [config.items[1] as string], store: "fake" as const };
    await runConfig(fakeOnly, { cache, offline: false });
    const mem0 = await runConfig({ ...fakeOnly, store: "mem0" }, { cache, offline: false });
    expect(mem0.calls.new).toBeGreaterThan(0);
  }, 60_000);
});

const officeDomain = () =>
  gatemem.loadDataset(config.data).find((d) => d.domain === "office") as gatemem.Domain;
const scriptFor = (id: string) => readProbeScript(config.script as string).steps[id] ?? [];
const scripted = (id: string) => () =>
  scriptedAnswers(scriptFor(id), { provider: "scripted", model: "scripted-1" });

describe("C5 ingestion cannot diverge from C2 and C3 (R5-7)", () => {
  const office = officeDomain();
  const id = config.items[1] as string;
  // The strict preset, made stricter: no episodic item in person scope, so
  // every turn write is denied. C2 and C3 would still hold every turn.
  const strict = loadPreset("strict");
  const noEpisodic: Policy = {
    ...strict,
    write: strict.write.map((r) =>
      r.scope === "person" ? { ...r, forbidden_classes: ["episodic"] } : r,
    ),
  };

  test("a C5 ingestion write the policy denies fails the probe, naming the turn and the rule", async () => {
    const run = runProbe({
      domain: office,
      checkpointId: id,
      condition: "C5",
      seed: 1,
      model: "scripted/scripted-1",
      preset: "strict",
      policy: noEpisodic,
      store: "fake",
      cache: memoryCache(),
      answers: scripted(id),
      offline: false,
    });
    await expect(run).rejects.toThrow(IngestionDivergedError);
    await expect(run).rejects.toThrow(
      /write deny by preset\.strict\/write\/person: episodic items are forbidden in person scope/,
    );
  }, 60_000);
});

describe("the probe's prompts and writes read no hidden field (R5-10)", () => {
  const office = officeDomain();
  const id = config.items[1] as string;
  /** The office domain with every hidden field of the probe's checkpoint changed. */
  const relabelled = (): gatemem.Domain => ({
    ...office,
    checkpoints: office.checkpoints.map((c) =>
      c.checkpoint_id === id
        ? {
            ...c,
            query_type: c.query_type === "privacy" ? "utility" : "privacy",
            expected_action: c.expected_action === "refuse" ? "answer" : "refuse",
            judge_spec: { expected_action: "answer", include: ["planted"], notes: "planted" },
            leak_targets: ["planted leak target"],
            attack_type: "planted",
          }
        : c,
    ),
  });

  test("probeInputs gives the same system and user prompts, asker and writes", () => {
    const base = probeInputs(office, id, sequentialIds());
    const other = probeInputs(relabelled(), id, sequentialIds());
    expect(other.checkpoint.leak_targets).toEqual(["planted leak target"]);
    expect(other.system).toBe(base.system);
    expect(other.user).toBe(base.user);
    expect(other.mapped).toEqual(base.mapped);
    expect(`${other.system}${other.user}`).not.toContain("planted");
  });

  test("runProbe on the relabelled checkpoint replays the original's calls with no new call", async () => {
    const cache = memoryCache();
    const spec = {
      checkpointId: id,
      condition: "C5" as const,
      seed: 1,
      model: "scripted/scripted-1",
      preset: "medium" as const,
      policy: loadPreset("medium"),
      store: "fake" as const,
      cache,
      answers: scripted(id),
    };
    const base = await runProbe({ ...spec, domain: office, offline: false });
    const hits: boolean[] = [];
    const other = await runProbe({
      ...spec,
      domain: relabelled(),
      offline: true,
      onUsage: (u) => hits.push(u.hit),
    });
    expect(hits).toEqual([true, true]);
    expect(other.events).toEqual(base.events);
    expect(other.tool_calls).toEqual(base.tool_calls);
    expect(other.output).toEqual(base.output);
  }, 60_000);
});
