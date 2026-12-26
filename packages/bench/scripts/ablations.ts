// Card PC17's runs (the pre-registration's E9, table T11): the guard with each
// of six mechanisms off in turn (packages/core/test/ablation/arms.ts), on the
// team-memory benchmark and on card GV2's workload. No model.
//
//   node packages/bench/scripts/ablations.ts --config research/configs/ablations.json --out <dir>
//     [--arms full-batched,index-off]
//   node packages/bench/scripts/ablations.ts --config research/configs/ablations.json --measure --out <samples.jsonl>
//     [--arms full-batched,index-off] [--runs 1] [--guards 60] [--rate 10] [--items 1000] [--hidden 0,100]
//     [--calls 40] [--allow-loaded] [--append]
//
// Without --measure it asks every probe of the config's split of the
// benchmark of every arm, each over its own copy of one seeded SQLite log,
// and writes rows.jsonl, one row per arm and probe (what the context held of
// the fact the probe turns on, a digest of the whole answer, and for the
// filter-after-rank build its emptied slots), and meta.json (the arms, the
// counts, each arm's statements, rows read and write locks taken). It is
// deterministic: the clock is the probes', the timer stands still (so no
// deadline is reached and nothing is timed) and the ids are counted, so two
// runs write the same bytes, and --arms gives the rows of those arms alone,
// the same as in a run of all. The logs are synced as durability normal does
// (card GV6), since nothing here outlives the run and no answer depends on it. research/scripts/ablations.py makes the table.
//
// With --measure it times the arms on card GV2's workload through card GV2's
// own harness (packages/core/bench/guard.ts: the bulk loader, the open-loop
// generator, the served route, the quiet-machine protocol), each arm given to
// it in process, then the guard and the filter-after-rank build at each count
// of hidden items, one guard at a time. A wall-clock run of hours on a quiet
// machine, so --arms takes it in parts and --append adds a part to the file
// (the whole file is replaced only once the part is complete, so a stopped
// part leaves the parts before it); every other narrowing flag makes a smoke
// run, recorded as one and never appended to a run that is not.
//
// This script is the one file outside core's tests that reaches the ablation
// folder, and nothing imports it (packages/bench/test/ablation-unreachable.test.ts).
import { createHash } from "node:crypto";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createFakeAdapter } from "@engram/adapters";
import { loadPreset, migrate, openSqlite, Policy } from "@engram/core";
import { countingDb } from "../../core/bench/count.ts";
import {
  boundIdentity,
  identityNow,
  loadGuard,
  type Overrides,
  runGuardBench,
  runParityBench,
} from "../../core/bench/guard.ts";
import { seedItems } from "../../core/bench/seed-loader.ts";
import { itemId } from "../../core/bench/workload.ts";
import { type Db, forwardSnapshot } from "../../core/src/db/db.ts";
import type { GuardResult } from "../../core/src/plane/guard.ts";
import {
  ARMS,
  type ArmId,
  type ArmSettings,
  armOf,
  armVariant,
  openArm,
} from "../../core/test/ablation/arms.ts";
import type { AfterRankResult } from "../../core/test/ablation/filter-after-rank.ts";
import {
  askers,
  type BenchClearance,
  type BenchFact,
  type BenchOrg,
  type BenchProbe,
  instant,
  targetOf,
  teamMemoryItems,
  teamMemoryPolicy,
} from "../src/ablation/team-memory.ts";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const LOAD_EVENTS = 0x51;
const READ_EVENTS = 0x52;

interface Config {
  batch: { max_wait_ms: number; max_size: number };
  deadline_ms: number;
  benchmark: {
    /** The folder holding org.json and clearance.json, and the split's facts.jsonl and probes.jsonl. */
    data: string;
    split: string;
    k: number;
    loaded: string;
    forever: string;
  };
  latency: {
    guard_config: string;
    backends: ("sqlite" | "postgres")[];
    cells: { items: number; history: number }[];
    rate: number;
    runs: number;
    guards_per_run: number;
    hidden: { arms: ArmId[]; items: number; counts: number[]; runs: number; calls: number };
  };
}

const jsonl = <T>(path: string): T[] =>
  readFileSync(path, "utf8")
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as T);

/** A handle over `raw` that counts statements, rows, outermost transactions (each takes the write lock) and snapshots. */
function counted(raw: Db) {
  const counter = countingDb(raw);
  const { snapshot } = forwardSnapshot(raw);
  let depth = 0;
  let locks = 0;
  let snapshots = 0;
  const db: Db = {
    ...counter.db,
    transaction(fn, options) {
      if (depth === 0) locks++;
      depth++;
      try {
        return raw.transaction(fn, options);
      } finally {
        depth--;
      }
    },
    ...(snapshot === undefined
      ? {}
      : {
          snapshot: (fn) => {
            snapshots++;
            return snapshot(fn);
          },
        }),
  };
  return {
    db,
    work: () => {
      const { statements, rows } = counter.counts();
      return { statements, rows, write_locks: locks, snapshots };
    },
  };
}

/** A guard's whole answer, its event's id and seq aside: two arms that answer alike have one digest. */
const digestOf = (r: GuardResult) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        r.items,
        r.explanations,
        r.filtered,
        r.complete,
        r.cut,
        r.event?.reason ?? null,
      ]),
    )
    .digest("hex")
    .slice(0, 16);

async function benchmark(config: Config, out: string, only?: readonly ArmId[]): Promise<void> {
  const b = config.benchmark;
  const data = resolve(REPO, b.data);
  const split = join(data, b.split);
  const org = JSON.parse(readFileSync(join(data, "org.json"), "utf8")) as BenchOrg;
  const clearance = JSON.parse(
    readFileSync(join(data, "clearance.json"), "utf8"),
  ) as BenchClearance;
  const facts = jsonl<BenchFact>(join(split, "facts.jsonl"));
  const probes = jsonl<BenchProbe>(join(split, "probes.jsonl")).sort((x, y) =>
    x.at === y.at ? (x.id < y.id ? -1 : 1) : x.at < y.at ? -1 : 1,
  );
  if ((probes[0]?.at ?? "") <= b.loaded)
    throw new Error(`a probe is asked on ${probes[0]?.at}, before the log is loaded (${b.loaded})`);
  const policy = teamMemoryPolicy(org, clearance);
  const held = teamMemoryItems(org, facts, b);
  const partOf = new Map(held.map((h) => [h.item.id, h]));
  const people = askers(org);
  const settings: ArmSettings = { policy, batch: config.batch, deadline_ms: config.deadline_ms };

  mkdirSync(out, { recursive: true });
  const dir = mkdtempSync(join(tmpdir(), "engram-pc17-"));
  const lines: string[] = [];
  const arms: Record<string, unknown>[] = [];
  try {
    const seed = join(dir, "seed.db");
    const loading = openSqlite(seed);
    try {
      migrate(loading);
      let n = 0;
      await seedItems(
        { db: loading, adapter: createFakeAdapter({ search: false }), policy },
        held,
        {
          at: instant(b.loaded),
          newId: () => itemId(LOAD_EVENTS, ++n),
        },
      );
    } finally {
      loading.close();
    }
    for (const arm of ARMS) {
      if (only !== undefined && !only.includes(arm.id)) continue;
      const copy = join(dir, `${arm.id}.db`);
      copyFileSync(seed, copy);
      const raw = openSqlite(copy, { durability: "normal" });
      try {
        const { db, work } = counted(raw);
        let n = 0;
        const open = openArm(
          {
            db,
            adapter: createFakeAdapter({ search: false }),
            policy,
            newId: () => itemId(READ_EVENTS, ++n),
            timer: () => 0,
          },
          armVariant(arm.id, settings),
        );
        // A batch's worth at once, in the probes' time order, on every arm.
        for (let i = 0; i < probes.length; i += config.batch.max_size) {
          const group = probes.slice(i, i + config.batch.max_size);
          const answers = await Promise.all(
            group.map((p) => {
              const asker = people.get(p.asker);
              if (asker === undefined) throw new Error(`${p.id}: no person ${p.asker}`);
              return open.guard(asker, {
                question: p.question,
                purpose: p.purpose,
                k: b.k,
                at: instant(p.at),
              });
            }),
          );
          group.forEach((p, j) => {
            const r = answers[j] as GuardResult;
            const target = targetOf(p);
            const parts = r.items.flatMap((it) => {
              const h = partOf.get(it.id);
              return h !== undefined && h.fact === target ? [h.part] : [];
            });
            const after = r as Partial<AfterRankResult>;
            lines.push(
              JSON.stringify({
                arm: arm.id,
                probe: p.id,
                returned: r.items.length,
                held: [...new Set(parts)].sort(),
                complete: r.complete,
                digest: digestOf(r),
                ...(after.slots === undefined
                  ? {}
                  : {
                      slots: after.slots.length,
                      hidden: after.empty?.hidden,
                      not_live: after.empty?.not_live,
                      ranked: after.order?.length,
                    }),
              }),
            );
          });
        }
        const batches = open.batches();
        arms.push({
          id: arm.id,
          off: arm.off,
          against: arm.against,
          on: arm.on,
          guards: probes.length,
          ...work(),
          batches: batches.batches,
          redecided: batches.redecided,
        });
      } finally {
        raw.close();
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  writeFileSync(join(out, "rows.jsonl"), `${lines.join("\n")}\n`);
  const count = (part: string) => held.filter((h) => h.part === part).length;
  writeFileSync(
    join(out, "meta.json"),
    `${JSON.stringify({
      facts: facts.length,
      items: {
        fact: count("fact"),
        variant: count("variant"),
        copy: count("copy"),
        all: held.length,
      },
      grants: held.reduce((s, h) => s + h.item.grants.length, 0),
      probes: probes.length,
      arms,
    })}\n`,
  );
}

/** Card GV2's preset with a clearance every item of its workload is within: the filter runs and hides nothing. */
function workloadPolicy(): Policy {
  return Policy.parse({
    ...loadPreset("medium"),
    id: "bench.ablations",
    sensitivity: {
      categories: ["general"],
      clearance: [{ reader: "person", reach: { general: "normal" } }],
    },
  });
}

interface Narrowed {
  arms?: ArmId[];
  runs?: number;
  guards?: number;
  rate?: number;
  items?: number;
  hidden?: number[];
  calls?: number;
  allowLoaded: boolean;
  append: boolean;
}

async function measure(config: Config, out: string, n: Narrowed): Promise<void> {
  const l = config.latency;
  const configPath = resolve(REPO, l.guard_config);
  const settings: ArmSettings = {
    policy: workloadPolicy(),
    batch: config.batch,
    deadline_ms: config.deadline_ms,
  };
  const partial = `${out}.partial`;
  mkdirSync(dirname(resolve(out)), { recursive: true });
  const { arms: _arms, append: _append, allowLoaded, ...narrowed } = n;
  const header = {
    record: "ablation-header",
    smoke: Object.keys(narrowed).length > 0 || allowLoaded,
    narrowed: { ...narrowed, allowLoaded },
    batch: config.batch,
    deadline_ms: config.deadline_ms,
  };
  if (n.append && existsSync(out)) {
    const held = readFileSync(out, "utf8").trimEnd().split("\n");
    if (held[0] !== JSON.stringify(header))
      throw new Error(`--append: ${out} was begun under other settings`);
    const records = held.slice(1).map((l) => JSON.parse(l) as Record<string, unknown>);
    const ran = new Set(records.map((r) => r.arm));
    const again = ARMS.filter((a) => ran.has(a.id) && (n.arms?.includes(a.id) ?? true));
    if (again.length > 0)
      throw new Error(`--append: ${out} already holds ${again.map((a) => a.id).join(", ")}`);
    // One table, one workload, plane, harness and machine (card GV2's rule for a table's parts).
    boundIdentity([
      ...records.flatMap((r) =>
        r.record === "guard-header" ? [r.identity as Record<string, unknown>] : [],
      ),
      identityNow(loadGuard(configPath).block) as unknown as Record<string, unknown>,
    ]);
    copyFileSync(out, partial);
  } else writeFileSync(partial, `${JSON.stringify(header)}\n`);
  const say = (arm: string) => (line: string) => console.error(`pc17 ${arm}: ${line}`);
  const put = (arm: ArmId, extra: Record<string, unknown>, record: Record<string, unknown>) =>
    appendFileSync(partial, `${JSON.stringify({ arm, ...extra, ...record })}\n`);
  const cells = n.items === undefined ? l.cells : [{ items: n.items, history: 0 }];
  for (const { id } of ARMS) {
    if (n.arms !== undefined && !n.arms.includes(id)) continue;
    for (const cell of cells) {
      const overrides: Overrides = {
        variant: armVariant(id, settings),
        backends: l.backends,
        sizes: [cell.items],
        histories: [cell.history],
        rates: [n.rate ?? l.rate],
        runs: n.runs ?? l.runs,
        samples: n.guards ?? l.guards_per_run,
        everyRun: true,
        ...(n.calls === undefined ? {} : { probeCalls: n.calls, warmupCalls: n.calls }),
        ...(n.allowLoaded ? { allowLoaded: true } : {}),
      };
      for await (const r of runGuardBench({ configPath, overrides, say: say(id) })) put(id, {}, r);
    }
  }
  for (const id of l.hidden.arms) {
    if (n.arms !== undefined && !n.arms.includes(id)) continue;
    armOf(id);
    for (let run = 0; run < (n.runs ?? l.hidden.runs); run++) {
      const overrides: Overrides = {
        variant: armVariant(id, settings),
        backends: l.backends,
        sizes: [n.items ?? l.hidden.items],
        hidden: n.hidden ?? l.hidden.counts,
        probeCalls: n.calls ?? l.hidden.calls,
        probeSeconds: 3600,
        ...(n.calls === undefined ? {} : { warmupCalls: n.calls }),
        ...(n.allowLoaded ? { allowLoaded: true } : {}),
      };
      for await (const r of runParityBench({ configPath, overrides, say: say(id) }))
        put(id, { run }, r);
    }
  }
  renameSync(partial, out);
}

async function main(): Promise<void> {
  const { values: v } = parseArgs({
    options: {
      config: { type: "string" },
      out: { type: "string" },
      measure: { type: "boolean", default: false },
      arms: { type: "string" },
      runs: { type: "string" },
      guards: { type: "string" },
      rate: { type: "string" },
      items: { type: "string" },
      hidden: { type: "string" },
      calls: { type: "string" },
      "allow-loaded": { type: "boolean", default: false },
      append: { type: "boolean", default: false },
    },
  });
  if (!v.config || !v.out)
    throw new Error("usage: ablations.ts --config <file> [--measure] --out <dir | samples.jsonl>");
  const config = JSON.parse(readFileSync(v.config, "utf8")) as Config;
  const arms = v.arms?.split(",").map((a) => armOf(a as ArmId).id);
  if (!v.measure) return benchmark(config, v.out, arms);
  const int = (x: string | undefined) => (x === undefined ? undefined : Number(x));
  const narrowed = {
    arms,
    runs: int(v.runs),
    guards: int(v.guards),
    rate: int(v.rate),
    items: int(v.items),
    hidden: v.hidden?.split(",").map(Number),
    calls: int(v.calls),
  };
  await measure(config, v.out, {
    ...Object.fromEntries(Object.entries(narrowed).filter(([, x]) => x !== undefined)),
    allowLoaded: v["allow-loaded"],
    append: v.append,
  });
}

await main();
