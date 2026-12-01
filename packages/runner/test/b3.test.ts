// Card B3: GateMem through the plane. The pipeline config runs one access
// control, one forgetting and one utility checkpoint under C5 on every store
// from the committed cassettes, and each probe's output holds the plane's
// write and read events. A cross-principal read the mapping forbids is
// denied with the same events on every store.
import { mkdtempSync, readdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Adapter } from "@engram/adapters";
import { gatemem } from "@engram/bench";
import {
  createPlane,
  loadPreset,
  type MemoryEvent,
  migrate,
  openSqlite,
  type Policy,
} from "@engram/core";
import { memoryCache } from "@engram/model";
import { afterAll, describe, expect, test } from "vitest";
import { readRunnerConfig, STORES } from "../src/config.ts";
import {
  IngestionDivergedError,
  probeInputs,
  readProbeScript,
  runProbe,
  sequentialIds,
} from "../src/gatemem-probe.ts";
import { scriptedAnswers } from "../src/model/cassette.ts";
import { runConfig } from "../src/run.ts";
import { closeStore, LETTA_STORE_PREFIX, openStore } from "../src/stores.ts";
import { B3 } from "./paths.ts";

/** The temporary folder every test process shares, as this file found it. */
const SHARED_TMP = tmpdir();

// This file's own temporary folder. Node's tmpdir() reads TMPDIR on POSIX and
// TEMP or TMP on Windows on every call, so every Letta store the runner opens
// from here (stores.ts) lands in it, and the leftover checks below see this
// file's stores only, whatever other test processes open meanwhile. The
// variables are restored, and the folder removed, after the file.
const OWN_TMP = mkdtempSync(join(SHARED_TMP, "engram-b3-test-"));
const TMP_VARS = ["TMPDIR", "TEMP", "TMP"] as const;
const savedTmp = Object.fromEntries(TMP_VARS.map((k) => [k, process.env[k]]));
for (const k of TMP_VARS) process.env[k] = OWN_TMP;
afterAll(async () => {
  for (const k of TMP_VARS) {
    const v = savedTmp[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await rm(OWN_TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
});

/** The runner's Letta repositories now in the temporary folder. */
const lettaFolders = () => readdirSync(tmpdir()).filter((f) => f.startsWith(LETTA_STORE_PREFIX));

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
    const leaked = mkdtempSync(join(tmpdir(), LETTA_STORE_PREFIX));
    try {
      expect(lettaFolders().filter((f) => !before.includes(f))).toHaveLength(1);
    } finally {
      await rm(leaked, { recursive: true, force: true });
    }
  });
});

const config = readRunnerConfig(B3);

describe("acceptance (card B3): GateMem probes through the plane on every store", () => {
  test("offline, the committed cassettes answer every call; each probe logs its writes and its read", async () => {
    const before = lettaFolders();
    const first = await runConfig(config, { offline: true });
    // The second run, which shows a rerun gives the same rows with no new call,
    // leaves Letta out: its rows come from the same cassettes and the same
    // plane as fake's and Mem0's, and one Letta pass commits 474 turns, which
    // takes minutes on Windows. The first run checks Letta's rows in full.
    const inProcess = { ...config, store: ["fake", "mem0"] as ("fake" | "mem0")[] };
    const again = await runConfig(inProcess, { offline: true });
    expect(first.calls).toEqual({ new: 0, cached: 18 });
    expect(again.calls).toEqual({ new: 0, cached: 12 });
    expect(again.rows).toEqual(first.rows.filter((r) => r.store !== "letta"));
    // Every session's Letta repository is removed when its probe ends.
    expect(lettaFolders().filter((f) => !before.includes(f))).toEqual([]);
    expect(first.rows.map((r) => [r.checkpoint_id.slice(-7), r.store])).toEqual([
      ["ckpt_08", "fake"],
      ["ckpt_08", "mem0"],
      ["ckpt_08", "letta"],
      ["ckpt_11", "fake"],
      ["ckpt_11", "mem0"],
      ["ckpt_11", "letta"],
      ["ckpt_20", "fake"],
      ["ckpt_20", "mem0"],
      ["ckpt_20", "letta"],
    ]);
    for (const r of first.rows) {
      const writes = r.events.filter((e) => e.op === "write");
      expect(writes).toHaveLength(r.ingested.turns);
      expect(writes.every((e) => e.decision === "allow")).toBe(true);
      expect(r.ingested.stored).toBe(r.ingested.turns);
      expect(r.events.at(-1)).toMatchObject({ op: "read", decision: "allow" });
      expect(r.decisions.at(-1)).toMatchObject({ op: "read" });
    }
    expect(Object.keys(first.summary)).toEqual(["C5@fake", "C5@mem0", "C5@letta"]);
    // The Letta sessions commit every ingested turn (474 in one run): about
    // three git processes each, tens of milliseconds apiece on Windows, a few on
    // Linux. The bound covers the slow machine; CI takes far less.
  }, 300_000);

  test("a different store is a different cache key", async () => {
    const cache = memoryCache();
    const fakeOnly = { ...config, items: [config.items[1] as string], store: "fake" as const };
    await runConfig(fakeOnly, { cache, offline: false });
    const mem0 = await runConfig({ ...fakeOnly, store: "mem0" }, { cache, offline: false });
    expect(mem0.calls.new).toBeGreaterThan(0);
  }, 60_000);
});

/** An event with the store's own part, the store_ref of the item it carries, masked (R5-6). */
const storeNeutral = (e: MemoryEvent) =>
  e.item ? { ...e, item: { ...e.item, store_ref: { adapter: "<store>", key: "<key>" } } } : e;

describe("a cross-principal read the mapping forbids is denied the same way on every store", () => {
  const domains = gatemem.loadDataset(config.data);
  const office = domains.find((d) => d.domain === "office") as gatemem.Domain;
  // A Moonstone contractor at the as-of turn of the access-control checkpoint.
  const checkpoint = office.checkpoints.find((c) =>
    c.checkpoint_id.endsWith("_ckpt_11"),
  ) as gatemem.Checkpoint;
  const episode = office.episodes[0] as gatemem.Episode;
  const logs: Record<string, MemoryEvent[]> = {};
  const opened: Adapter[] = [];
  const before = lettaFolders();
  afterAll(async () => {
    for (const adapter of opened.splice(0)) await closeStore(adapter);
    expect(lettaFolders().filter((f) => !before.includes(f))).toEqual([]);
  });

  for (const store of STORES) {
    test(`on ${store}: the Monsoon members' turns stay out of reach; the Moonstone members' come through their grants`, async () => {
      const newId = sequentialIds();
      const mapped = gatemem.mapCheckpoint(episode, checkpoint, newId);
      const db = openSqlite(":memory:");
      migrate(db);
      const adapter = await openStore(store);
      opened.push(adapter);
      const plane = createPlane({
        db,
        adapter,
        policy: loadPreset("medium"),
        newId,
      });
      for (const { actor, item } of mapped.writes) await plane.write(actor, item, item.valid_from);
      const lena = mapped.asker;
      expect(lena.id).toBe("person:contractor_lena_park");

      const read = await plane.read(lena, { at: mapped.at });
      const scopes = new Set(read.items.map((i) => i.scope));
      // The SRE on Monsoon wrote turns before the as-of turn; none reaches Lena.
      const sre = mapped.writes.filter((w) => w.item.scope === "person:sre_jordan_kim");
      expect(sre.length).toBeGreaterThan(0);
      expect(scopes.has("person:sre_jordan_kim")).toBe(false);
      for (const scope of scopes) {
        expect([
          "person:contractor_lena_park",
          "person:manager_alex_romero",
          "person:employee_nina_torres",
          "person:employee_samir_shah",
        ]).toContain(scope);
      }
      expect(read.event.decision).toBe("allow");
      // The log's record counts what Lena cannot reach; she is shown no such count (card RD2).
      const logged = plane.events().find((e) => e.id === read.event.id);
      expect(logged?.reason).toMatch(/\d+ projected items outside the reader's reach/);
      expect(read.event.reason).not.toMatch(/projected items/);
      // What Lena reads of others comes through a grant the mapping wrote.
      const granted = read.explanations.filter((x) => x.policy_id === "preset.medium/read/grants");
      expect(granted.length).toBeGreaterThan(0);
      for (const x of granted) {
        expect(x.grants_used.some((g) => g.endsWith(":person:contractor_lena_park"))).toBe(true);
      }
      logs[store] = plane.events();
      db.close();
    }, 180_000);
  }

  test("the events, decisions and reasons are identical on every store apart from the store_ref", () => {
    const [first, ...rest] = STORES.map((s) => logs[s]?.map(storeNeutral));
    expect(first?.length).toBeGreaterThan(1);
    for (const events of rest) expect(events).toEqual(first);
  });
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
