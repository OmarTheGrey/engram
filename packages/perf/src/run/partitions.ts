// The guard by the number of text-index partitions its asker may read (card
// GV59, part b's point 7): 1, 4, 16 and 200, with questions of one, four and
// eight words, served by `engram serve` as any guard is.
//
// A log of its own holds a size's items. Each asker reaches the same number
// of them, 8 per cent, laid out over as many scopes as it has partitions (one
// class, no label), so what differs between two askers is the partitions
// alone; the rest of the items are in scopes none of them reaches. A question
// names topics of card GV2's vocabulary, each of which every twentieth item
// of a scope's run carries, so a longer question matches more. No store.
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  loadPreset,
  type MemoryItem,
  migrate,
  openPostgres,
  openSqlite,
} from "@engram/core";
import { seedItems, seedReads } from "../../../core/bench/seed-loader.ts";
import {
  GUARD_ITEM_RANGE,
  GUARD_SEED_EVENT_RANGE,
  generator,
  guardContent,
  hiddenScope,
  item,
  itemId,
  topicWord,
} from "../../../core/bench/workload.ts";
import { keepLogChain, keepLogDigestKey } from "../../../server/src/workspace.ts";
import { type Backend, SIZES, type Size } from "../budgets.ts";
import type { World } from "../world.ts";
import { type Bench, type Cell, type Drivers, now } from "./bench.ts";
import type { Worlds } from "./prepared.ts";
import { countsOf } from "./processes.ts";
import type { PartitionsRecord } from "./samples.ts";
import { workload } from "./seeded.ts";
import { http } from "./wire.ts";

export const PARTITIONS = [1, 4, 16, 200] as const;
export const WORDS = [1, 4, 8] as const;
const REACH = 0.08;

const scopeOf = (k: number, s: number) => `team:p${k}-${String(s).padStart(3, "0")}`;
export const askerOf = (k: number): Actor => ({
  id: `person:reaches-${k}`,
  level: "person",
  memberships: [`person:reaches-${k}`, ...Array.from({ length: k }, (_, s) => scopeOf(k, s))],
  source: "user",
});

/** The items of a size, an asker's scopes after another's and the hidden ones last. */
export function partitioned(size: number): { actor: Actor; item: MemoryItem }[] {
  const w = workload();
  const next = generator([w.seed, 59, size]);
  const each = Math.floor(size * REACH);
  const one = (scope: string, n: number, topic: number) => {
    const actor: Actor = {
      id: "person:writer",
      level: "person",
      memberships: [scope],
      source: "user",
    };
    const text = guardContent(next, topicWord(w, topic % w.questions.topics.length), n);
    const it = item(itemId(GUARD_ITEM_RANGE, n), scope, actor.id, text);
    return { actor, item: { ...it, valid_from: w.valid_from } as MemoryItem };
  };
  const out: { actor: Actor; item: MemoryItem }[] = [];
  for (const k of PARTITIONS)
    for (let i = 0; i < each; i++) out.push(one(scopeOf(k, i % k), out.length, i));
  while (out.length < size) out.push(one(hiddenScope(out.length % 100), out.length, out.length));
  return out;
}

/** A question of so many topics, the first one some item of the asker's carries: a small log holds only the first few. */
const question = (words: number, turn: number, each: number) => {
  const w = workload();
  const { topics } = w.questions;
  return Array.from(
    { length: words },
    (_, i) => topics[((turn % Math.min(topics.length, each)) + i) % topics.length],
  ).join(" ");
};

async function build(open: () => ReturnType<typeof openSqlite>, size: Size): Promise<void> {
  const w = workload();
  const { items, events } = SIZES[size];
  const db = open();
  let ids = 0;
  const at = { at: w.at, newId: () => itemId(GUARD_SEED_EVENT_RANGE, ++ids) };
  try {
    migrate(db);
    keepLogChain(db);
    keepLogDigestKey(db);
    const deps = {
      db,
      adapter: createFakeAdapter({ search: false }),
      policy: loadPreset("medium"),
    };
    await seedItems(deps, partitioned(items), at);
    const reads = Array.from({ length: events - items }, (_, i) => ({
      actor: askerOf(PARTITIONS[i % PARTITIONS.length] as number),
      question: question(1, i >> 2, Math.floor(items * REACH)),
      k: w.questions.k,
    }));
    await seedReads(deps, reads, at);
  } finally {
    db.close();
  }
}

/** The log of a size on a backend, made when it is not there yet: its address and its folder. */
export async function partitionedLog(
  worlds: Worlds,
  size: Size,
  backend: Backend,
  say: (s: string) => void,
): Promise<{ db: string; dir: string }> {
  const dir = join(worlds.dir, `partitions-${backend}-${size}`);
  const name = `partitions_${size}`;
  let db = join(dir, "engram.db");
  if (backend === "postgres") {
    const url = new URL(await worlds.postgresUrl());
    url.pathname = `/${name}`;
    db = url.href;
  }
  const made = join(dir, "made");
  if (existsSync(made)) return { db, dir };
  say(`making the log of partitions, ${size} on ${backend}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, "home"), { recursive: true });
  if (backend === "postgres") {
    const admin = openPostgres(await worlds.postgresUrl(), { timeoutMs: 300_000 });
    admin.exec(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    admin.exec(`CREATE DATABASE ${name}`);
    admin.close();
  }
  const open = () =>
    backend === "sqlite" ? openSqlite(db) : openPostgres(db, { timeoutMs: 300_000 });
  await build(open, size);
  if (backend === "postgres") {
    const h = open();
    h.exec("VACUUM ANALYZE");
    h.close();
  }
  writeFileSync(made, "");
  return { db, dir };
}

/** Times every asker and question of one backend and size, one guard of each in turn. */
export async function partitions(
  bench: Bench,
  drive: Drivers,
  worlds: Worlds,
  size: Size,
  backend: Backend,
  samples = 100,
): Promise<Omit<PartitionsRecord, "load">[]> {
  const each = Math.floor(SIZES[size].items * REACH);
  const { db, dir } = await partitionedLog(worlds, size, backend, bench.say);
  const from = now();
  const world = {
    ...{ dir, now: new Date().toISOString() },
    env: { ENGRAM_OFFLINE: "1" },
    values: { db, home: join(dir, "home") },
  } as World;
  const kept = {
    ...{ world, size, backend, used: false },
    reset: async () => undefined,
    log: () => db,
  };
  const server = {
    name: "partitions",
    argv: ["serve", "--insecure-loopback", "--port", "0", "--db", "$db", "--policy", "medium"],
    ready: "listening on",
  };
  const cell = { store: null } as unknown as Cell;
  const all = PARTITIONS.flatMap((k) => WORDS.map((words) => ({ k, words, ms: [] as number[] })));
  const ask = async (origin: string, k: number, words: number, turn: number) => {
    const body = JSON.stringify({
      actor: askerOf(k),
      question: question(words, turn, each),
      k: 10,
    });
    const a = await http(origin, { method: "POST", path: "/api/v1/guard", body });
    const got = JSON.parse(a.text) as { items?: unknown[]; decision_id?: unknown };
    if (a.status !== 200 || typeof got.decision_id !== "string" || (got.items ?? []).length === 0)
      throw new Error(
        `a guard over ${k} partitions was not answered: ${a.status} ${a.text.slice(0, 300)}`,
      );
    return { ms: a.ms, items: (got.items ?? []).length };
  };
  const counted = new Map<
    (typeof all)[number],
    { statements: number; rows: number; scans?: number; round_trips?: number }
  >();
  try {
    const { url } = await drive.up.server(kept, server, cell, world.values, false);
    const origin = new URL(url).origin;
    // Each actor is admitted ten guards a second, and four ask in turn.
    const due = { at: now() };
    const paced = async () => {
      const wait = due.at - now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      due.at = now() + 30;
    };
    for (let i = -2; i < samples; i++)
      for (const words of WORDS)
        for (const c of all.filter((x) => x.words === words)) {
          await paced();
          const { ms } = await ask(origin, c.k, words, i + 2);
          if (i >= 0) c.ms.push(ms);
        }
    const counting = await drive.up.server(kept, server, cell, world.values, true);
    for (const c of all) {
      const to = new URL(counting.url).origin;
      await ask(to, c.k, c.words, 0);
      await bench.control.ask(counting.pid, "reset");
      await ask(to, c.k, c.words, 1);
      const n = countsOf([await bench.control.ask(counting.pid, "report")], backend === "postgres");
      counted.set(c, {
        ...{ statements: n.statements ?? 0, rows: n.rows ?? 0 },
        ...(n.scans === undefined ? {} : { scans: n.scans }),
        ...(n.round_trips === undefined ? {} : { round_trips: n.round_trips }),
      });
      await new Promise((r) => setTimeout(r, 120));
    }
  } finally {
    await drive.up.stop();
  }
  const took_s = (now() - from) / 1000 / all.length;
  return all.map((c) => ({
    record: "partitions",
    key: ["partitions", size, backend, c.k, c.words].join(" | "),
    ...{ size, backend, partitions: c.k, words: c.words, samples_ms: c.ms },
    counts: counted.get(c) as PartitionsRecord["counts"],
    took_s,
  }));
}
