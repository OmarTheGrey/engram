// A run of the harness (card GV59b): it opens what the drivers share, takes
// the parts of a plan one after another, and writes each cell as it is done,
// with what every other process of the machine was using meanwhile. It can be
// stopped at any time and goes on where it was.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, platform, release, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import type { Browser } from "playwright";
import { builtForm } from "../../../cli/bin/built.mjs";
import { loadFigures, quietBy } from "../../../core/bench/guard.ts";
import { headCommit } from "../../../core/bench/guard-surfaces.ts";
import { OpenLoopClient } from "../../../core/bench/open-loop.ts";
import type { Backend, Size, StoreKind } from "../budgets.ts";
import type { Entry } from "../entry.ts";
import { startUpstream, type Upstream } from "../upstream.ts";
import { REPO } from "../world.ts";
import { type Bench, type Cell, drivers, type Outcome } from "./bench.ts";
import { page } from "./console.ts";
import { locked } from "./lock.ts";
import { startMeter } from "./meter.ts";
import { partitions } from "./partitions.ts";
import { KEY_GROUPS, type Part, parts } from "./plan.ts";
import { type KeptWorld, openWorlds, type Worlds, worldIdentity } from "./prepared.ts";
import { openControl } from "./processes.ts";
import type { CellRecord, Load, PartitionsRecord, RefusedRecord, SampleRecord } from "./samples.ts";
import { openSamples } from "./samples.ts";
import type { Scouted } from "./scout.ts";
import { workload } from "./seeded.ts";
import { floor, keys, scouted, terminalLife } from "./terminal.ts";

/** Where the worlds are kept: outside the repository, where Engram agrees to keep a key. */
export const WORK = join(tmpdir(), "engram-speed");

const CODE = /\.(m?[jt]s|tsx|json|ya?ml)$/;
/** A digest of the files of a kind under some folders, line endings aside. */
function digest(dirs: readonly string[], kind = CODE): string {
  const h = createHash("sha256");
  const walk = (dir: string) => {
    for (const e of readdirSync(join(REPO, dir), { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : 1,
    )) {
      const at = `${dir}/${e.name}`;
      if (e.isDirectory()) {
        if (e.name !== "node_modules" && !e.name.startsWith("dist")) walk(at);
      } else if (kind.test(e.name))
        h.update(`${at}\n${readFileSync(join(REPO, at), "utf8").replaceAll("\r\n", "\n")}`);
    }
  };
  for (const d of dirs.filter((x) => existsSync(join(REPO, x)))) walk(d);
  return h.digest("hex").slice(0, 16);
}
const digestOf = (file: string) =>
  createHash("sha256")
    .update(readFileSync(join(REPO, file), "utf8").replaceAll("\r\n", "\n"))
    .digest("hex")
    .slice(0, 16);

/** What makes two cells comparable: the code measured, the harness, the worlds and the machine. */
export function identity(): Record<string, unknown> {
  const packages = readdirSync(join(REPO, "packages")).filter(
    (p) => p !== "perf" && existsSync(join(REPO, "packages", p, "src")),
  );
  return {
    product: digest(packages.map((p) => `packages/${p}/src`)),
    harness: digest(["packages/perf/src"]),
    // The product beside its source: its presets, the console as it was built, and what it is built on.
    // Which form the launcher starts: one started from source takes seconds more.
    launcher: digest(["packages/cli/bin"]),
    built: builtForm("all").state,
    policies: digest(["packages/core/policies"]),
    console: digest(["packages/ui/dist"], /\.(js|css|html)$/),
    // Built apart, and only by one who times its pages.
    ...(existsSync(join(REPO, "packages/ui/dist-frozen"))
      ? { console_frozen: digest(["packages/ui/dist-frozen"], /\.(js|css|html)$/) }
      : {}),
    dependencies: digestOf("pnpm-lock.yaml"),
    worlds: worldIdentity(),
    node: process.version,
    cpu: cpus()[0]?.model.trim() ?? "unknown",
    cores: cpus().length,
    memory_bytes: totalmem(),
    os: `${platform()} ${release()}`,
  };
}

/** Everything a run has open. */
export interface Rig {
  bench: Bench;
  worlds: Worlds;
  drive: ReturnType<typeof drivers>;
  browser(): Promise<Browser>;
  world(size: Size, backend: Backend): Promise<KeptWorld>;
  /** Others' processor use between two times on this process's clock. */
  load(from: number, to: number): Promise<Load>;
  scout(
    entries: readonly Entry[],
    w: KeptWorld,
    store: StoreKind | null,
  ): Promise<Map<string, Scouted>>;
  close(): Promise<void>;
}

export async function openRig(
  work = WORK,
  say: (s: string) => void = () => undefined,
): Promise<Rig> {
  // First: a run refused here has touched nothing of the other's.
  const give = locked(work);
  try {
    return await opened(work, say, give);
  } catch (e) {
    give();
    throw e;
  }
}

async function opened(work: string, say: (s: string) => void, give: () => void): Promise<Rig> {
  const worlds = openWorlds(work);
  const meter = await startMeter();
  const control = await openControl();
  const client = new OpenLoopClient();
  await client.loadStart();
  const { quiet } = workload();
  let upstream: Promise<Upstream> | undefined;
  let browser: Promise<Browser> | undefined;
  const scratch = join(worlds.dir, "scratch");
  mkdirSync(scratch, { recursive: true });
  const bench: Bench = {
    ...{ meter, control, scratch, say },
    upstream: () => {
      upstream ??= startUpstream();
      return upstream;
    },
  };
  const drive = drivers(bench);
  const kept = join(worlds.dir, "scouted.json");
  // What a screen shows and how it is come to: other code, another look.
  const code = digest(["packages/cli/src", "packages/view/src", "packages/perf/src/spec"]);
  return {
    ...{ bench, worlds, drive },
    browser: () => {
      browser ??= import("playwright").then((p) => p.chromium.launch());
      return browser;
    },
    world: (size, backend) => worlds.open(size, backend, (s) => say(s)),
    async load(from, to) {
      const origin = performance.timeOrigin;
      // The seconds that lie over the cell: a short one is inside one of them.
      const series = await client.loadRead();
      const f = loadFigures(series, origin + from, origin + to + 1000);
      return {
        seconds: f.seconds,
        other_mean: Math.round(f.other_mean * 100) / 100,
        other_worst: Math.round(f.other_worst * 100) / 100,
        quiet: quietBy(quiet, f),
      };
    },
    async scout(entries, w, store) {
      const held = existsSync(kept)
        ? (JSON.parse(readFileSync(kept, "utf8")) as {
            code: string;
            found: Record<string, Scouted>;
          })
        : { code, found: {} };
      if (held.code !== code) Object.assign(held, { code, found: {} });
      const key = (id: string) => `${w.backend} ${w.size} ${store} ${id}`;
      const missing = entries.filter((e) => held.found[key(e.id)] === undefined);
      if (missing.length > 0) {
        say(`looking at ${missing.length} of the terminal's entries`);
        await drive.fresh(w);
        // A few at a time, the world put back between: one that writes is not another's screen.
        for (let i = 0; i < missing.length; i += 25) {
          await scouted(w, missing.slice(i, i + 25), store, (s) => {
            held.found[key(s.id)] = { ...s, store };
          });
          writeFileSync(kept, JSON.stringify(held));
          await w.reset();
        }
      }
      return new Map(entries.map((e) => [e.id, held.found[key(e.id)] as Scouted]));
    },
    async close() {
      await drive.up.stop();
      await (await browser)?.close();
      await (await upstream)?.close();
      await client.loadStop().catch(() => undefined);
      await client.close();
      control.close();
      meter.close();
      await worlds.close();
      give();
    },
  };
}

/**
 * Looks at the terminal's entries with no store beside the log, and once more
 * with one at those it could not come to: what a store alone answers.
 */
export async function lookedAt(
  rig: Rig,
  screens: readonly Entry[],
  w: KeptWorld,
): Promise<Map<string, Scouted>> {
  const alone = screens.filter((e) => e.stores.includes("none"));
  const found = await rig.scout(alone, w, "none");
  const lacking = screens.filter((e) => !alone.includes(e) || found.get(e.id)?.error !== undefined);
  for (const [id, s] of await rig.scout(lacking, w, "files"))
    if (s.error === undefined || !found.has(id)) found.set(id, s);
  return found;
}

/** A group's screens, the one whose press took the scout longest first; those it could not come to left out. */
const ranked = (found: ReadonlyMap<string, Scouted>, of: readonly Entry[]) =>
  of
    .filter((e) => found.has(e.id) && found.get(e.id)?.error === undefined)
    .sort((a, b) => (found.get(b.id)?.ms ?? 0) - (found.get(a.id)?.ms ?? 0));

/** Which of a group's screens to time: the slowest, and three of what is done most. */
export function worstOf(found: ReadonlyMap<string, Scouted>) {
  return (group: string, of: readonly Entry[]): readonly Entry[] => {
    const known = ranked(found, of);
    const most = ["type", "down", "up", "wheel"].includes(group) ? 3 : 1;
    return known.length === 0 ? of.slice(0, 1) : known.slice(0, most);
  };
}

/** The next slowest screen of each group whose every screen tried so far has no time, so that each action has one. */
export function nextScreens(
  entries: readonly Entry[],
  found: ReadonlyMap<string, Scouted>,
  records: readonly SampleRecord[],
): Entry[] {
  const was = new Map(
    records.flatMap((r) =>
      r.record === "cell" || r.record === "refused" ? [[r.entry, r.record]] : [],
    ),
  );
  return [...KEY_GROUPS(entries).values()].flatMap((of) => {
    const tried = of.filter((e) => was.has(e.id));
    if (tried.length === 0 || tried.some((e) => was.get(e.id) === "cell")) return [];
    return ranked(found, of)
      .filter((e) => !was.has(e.id))
      .slice(0, 1);
  });
}

/** Runs one part's cells. */
export async function runPart(
  rig: Rig,
  part: Part,
  entries: readonly Entry[],
  found: ReadonlyMap<string, Scouted>,
  echo: () => Promise<readonly number[]>,
): Promise<Map<Cell, Outcome>> {
  const { drive, bench } = rig;
  const w = await rig.world(part.size, part.backend);
  if (part.kind === "warm") return drive.warm(w, part.cells);
  if (part.kind === "spent") return drive.spent(w, part.cells);
  if (part.kind === "keys") {
    await drive.up.stop();
    return keys(bench, w, part.cells, found, await echo());
  }
  const cell = part.cells[0] as Cell;
  const { entry } = cell;
  const by = (id: string | undefined) => entries.find((e) => e.id === id);
  const one = async (): Promise<Outcome> => {
    const { run } = entry;
    if (run.by === "process") return drive.command(w, cell);
    if (run.by === "call") return drive.call(w, cell);
    if (run.by === "request") return drive.firsts(w, cell);
    if (run.by === "page") return page(bench, drive, await rig.browser(), w, cell);
    if (run.by === "lifecycle") {
      await drive.up.stop();
      const stdio = run.argv[0] === "mcp" && !run.argv.includes("--http");
      if (run.argv[0] === "tui") return terminalLife(bench, w, cell);
      if (run.phase === "start") {
        const probe = by(run.probe);
        return probe === undefined ? { why: `no entry ${run.probe}` } : drive.start(w, cell, probe);
      }
      return stdio
        ? drive.closed(w, cell, by(run.flight?.entry))
        : terminalLife(bench, w, cell, by(run.flight?.entry));
    }
    return { why: `the harness does not run ${run.by}` };
  };
  return new Map([[cell, await one()]]);
}

export interface RunOptions {
  out: string;
  /** The guard by partitions, at these places, after the cells. */
  partitions?: readonly { size: Size; backend: Backend }[];
  /** Stops after this many minutes, between two parts. */
  minutes?: number;
  again?: boolean;
  /** A rehearsal: each cell asked once, so how long it took is no measure of a run. */
  quick?: boolean;
  /** The world of a cell that opens no log. */
  size?: Size;
  /** What the terminal's entries were seen to need, when they were looked at already. */
  found?: ReadonlyMap<string, Scouted>;
  plan: string;
  say(s: string): void;
}

/** Counted and profiled runs beside each other: each keeps a core or two, and none is a time. */
const BESIDE = 6;
const waits = (o: Outcome) => "look" in o && o.look !== undefined;

/** Runs a plan's cells that the samples file does not hold yet; how many are left when the time was up. */
export async function run(
  rig: Rig,
  cells: readonly Cell[],
  entries: readonly Entry[],
  options: RunOptions,
): Promise<{ done: number; refused: number; left: number }> {
  const { out, say } = options;
  const is = identity();
  const samples = openSamples(
    out,
    {
      ...{ suite: "engram-speed", plan: options.plan, at: new Date().toISOString() },
      ...{ commit: headCommit(), identity: is },
      ...(options.quick === true ? { quick: true } : {}),
    },
    new Set(options.again === true ? cells.map((c) => c.key) : []),
  );
  const mended = {
    ...(samples.identity.harness === is.harness ? {} : { harness: String(is.harness) }),
    ...(Object.keys(samples.beyond).length === 0 ? {} : { beyond: samples.beyond }),
  };
  const wanted = parts(
    cells.filter((c) => !samples.done.has(c.key)),
    options.size,
  );
  const screens = cells.filter((c) => c.entry.run.by === "keys" && !samples.done.has(c.key));
  let found: ReadonlyMap<string, Scouted> = options.found ?? new Map();
  if (options.found === undefined && screens.length > 0)
    found = await rig.scout(
      screens.map((c) => c.entry),
      await rig.world(screens[0]?.size ?? "middle", "sqlite"),
      screens[0]?.store ?? null,
    );
  let echoes: Promise<readonly number[]> | undefined;
  const echo = (w: KeptWorld) => {
    echoes ??= floor(w);
    return echoes;
  };
  const until = performance.now() + (options.minutes ?? Number.POSITIVE_INFINITY) * 60_000;
  let done = 0;
  let refused = 0;
  let left = wanted.length;
  /** Cells that are timed and not looked at yet: written once they are. */
  let timed: { cell: Cell; outcome: Outcome; load: Load; took_s: number }[] = [];
  /** Writes the cells that want no look, and with `looks` those that do, once each has had its own. */
  const write = async (looks = true) => {
    const batch = looks ? timed : timed.filter((t) => !waits(t.outcome));
    timed = timed.filter((t) => !batch.includes(t));
    const from = performance.now();
    const looked = batch.filter((t) => "look" in t.outcome && t.outcome.look !== undefined);
    await Promise.all(
      looked.map(async ({ outcome }) => {
        if (!("taken" in outcome)) return;
        await outcome.look?.().catch((e) => {
          const counts = `the counted run failed: ${(e as Error).message.slice(0, 300)}`;
          outcome.taken.missing = { ...outcome.taken.missing, counts };
        });
      }),
    );
    const each = (performance.now() - from) / 1000 / Math.max(1, looked.length);
    for (const t of batch) {
      const { size, backend, store, key, entry } = t.cell;
      const at = { key, entry: entry.id, size, backend, store };
      const took_s = Math.round((t.took_s + (looked.includes(t) ? each : 0)) * 1000) / 1000;
      if ("why" in t.outcome) {
        refused++;
        const { why } = t.outcome;
        say(`${entry.id}: refused: ${why}`);
        samples.add({ record: "refused", ...at, why, took_s } satisfies RefusedRecord);
        continue;
      }
      done++;
      samples.add(
        rounded({
          ...{ record: "cell" as const, ...at, surface: entry.surface, class: entry.class },
          ...{ frozen: entry.frozen, ...t.outcome.taken, load: t.load, took_s, ...mended },
        }) as CellRecord,
      );
    }
  };
  let world: KeptWorld | undefined;
  for (const [i, part] of wanted.entries()) {
    if (performance.now() > until) break;
    let from = performance.now();
    let got: Map<Cell, Outcome>;
    try {
      const w = await rig.world(part.size, part.backend);
      if (w !== world) await write();
      world = w;
      // Making a world is no cell's time.
      from = performance.now();
      got = await runPart(rig, part, entries, found, () => echo(w));
    } catch (e) {
      got = new Map(part.cells.map((c) => [c, { why: (e as Error).message.slice(0, 600) }]));
      await rig.drive.up.stop().catch(() => undefined);
    }
    const to = performance.now();
    const load = await rig.load(from, to);
    const took_s = (to - from) / part.cells.length / 1000;
    for (const cell of part.cells)
      timed.push({
        ...{ cell, load, took_s },
        outcome: got.get(cell) ?? { why: "its part ended without it" },
      });
    await write(timed.filter((t) => waits(t.outcome)).length >= BESIDE);
    left--;
    const took = ((to - from) / 1000).toFixed(1);
    say(`part ${i + 1} of ${wanted.length}, ${part.name}: ${part.cells.length} in ${took} s`);
  }
  await write();
  for (const { size, backend } of options.partitions ?? []) {
    if ([...samples.done].some((k) => k.startsWith(`partitions | ${size} | ${backend} `))) continue;
    if (performance.now() > until) {
      left++;
      continue;
    }
    const from = performance.now();
    const rows = await partitions(rig.bench, rig.drive, rig.worlds, size, backend);
    const load = await rig.load(from, performance.now());
    for (const r of rows) samples.add(rounded({ ...r, load }) as PartitionsRecord);
    say(`the guard by partitions, ${size} on ${backend}: ${rows.length} rows`);
  }
  return { done, refused, left };
}

/** Times to the microsecond, and nothing finer: a file of samples is read by people too. */
const rounded = (value: unknown): unknown =>
  typeof value === "number"
    ? Math.round(value * 1000) / 1000
    : Array.isArray(value)
      ? value.map(rounded)
      : value !== null && typeof value === "object"
        ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rounded(v)]))
        : value;

export { KEY_GROUPS };
