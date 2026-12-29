// `make speed` (card GV59). LIST=1 prints the inventory: counts per surface
// and class, then every entry with its budget class, what its cost grows
// with and how it is run; JSON=1 the same as data; SURFACE=, CLASS= and
// ENTRY= narrow it. Without LIST=1 it times (card GV59b): ENTRY=<id> one
// entry, printed; else the reduced baseline, or with FULL=1 the full one,
// into a samples file it can be stopped over and go on from. ESTIMATE=1 says
// how long that would take and times nothing.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { BACKENDS, type Backend, type Size, type StoreKind } from "../src/budgets.ts";
import { inventory } from "../src/inventory.ts";
import { asJson, asText, budgetText, filtered } from "../src/list.ts";
import type { Cell } from "../src/run/bench.ts";
import { estimate, estimateText } from "../src/run/estimate.ts";
import { lookedAt, nextScreens, openRig, run, WORK, worstOf } from "../src/run/harness.ts";
import { partitionedLog } from "../src/run/partitions.ts";
import { cellOf, full, placeOf, quick, reduced } from "../src/run/plan.ts";
import { type CellRecord, parseSamples, type SampleRecord } from "../src/run/samples.ts";
import { recordText, timesText } from "../src/run/say.ts";
import type { Scouted } from "../src/run/scout.ts";
import { REPO } from "../src/world.ts";

const USAGE = [
  "usage: make speed LIST=1 [JSON=1] [SURFACE=<surface>] [CLASS=<class>] [ENTRY=<id>]",
  "       make speed ENTRY=<id> [SIZE=small|middle|large] [BACKEND=sqlite|postgres] [STORE=files|none]",
  "       make speed [FULL=1] [ESTIMATE=1] [SURFACE=<surface>] [BACKEND=<backend>] [MINUTES=<n>] [OUT=<samples.jsonl>] [AGAIN=1]",
  "       make speed PREPARE=1 [SIZE=<size>]",
  "or speed.ts with the same as --list, --entry <id> and the rest",
].join("\n");
const SPEED = join(REPO, ".engram/speed");
const BASELINE = join(REPO, "packages/perf/baseline/samples.jsonl");

const parsed = () => {
  try {
    return parseArgs({
      options: {
        ...{ list: { type: "boolean" }, json: { type: "boolean" } },
        ...{ surface: { type: "string" }, class: { type: "string" } },
        entry: { type: "string", multiple: true },
        ...{ size: { type: "string" }, backend: { type: "string" }, store: { type: "string" } },
        ...{ full: { type: "boolean" }, estimate: { type: "boolean" }, again: { type: "boolean" } },
        ...{ minutes: { type: "string" }, out: { type: "string" }, work: { type: "string" } },
        // The trials an estimate is made from: samples files of earlier runs.
        from: { type: "string", multiple: true },
        // Makes what a run needs before it: worlds, screens and logs. Nothing is timed.
        prepare: { type: "boolean" },
        // Writes the plan's cells by key to a file, for the table to say which have no time yet.
        planned: { type: "string" },
        // Every cell asked once, to see that it can be: at --size small, a rehearsal.
        quick: { type: "boolean" },
        // The guard by partitions alone, at --size and --backend.
        partitions: { type: "boolean" },
      },
    }).values;
  } catch (e) {
    process.stderr.write(`make speed: ${(e as Error).message}\n${USAGE}\n`);
    return undefined;
  }
};
// The listing is long and read through `head` or a pager: one that stops reading is no error.
process.stdout.on("error", (e: NodeJS.ErrnoException) => {
  if (e.code !== "EPIPE") throw e;
});
const say = (s: string) => process.stderr.write(`speed: ${s}\n`);

async function main(values: NonNullable<ReturnType<typeof parsed>>): Promise<number> {
  const entries = await inventory();
  if (values.list === true) {
    const narrowed = values.entry === undefined ? values : { ...values, entry: values.entry[0] };
    const { entry, surface, class: cls } = narrowed as { entry?: string } & typeof values;
    const some = filtered(entries, {
      ...(entry === undefined ? {} : { entry: String(entry) }),
      ...(surface === undefined ? {} : { surface }),
      ...(cls === undefined ? {} : { class: cls }),
    });
    process.stdout.write(
      values.json === true ? `${JSON.stringify(asJson(some), null, 2)}\n` : asText(some),
    );
    return 0;
  }
  const size = (values.size ?? "middle") as Size;
  const backend = (values.backend ?? "sqlite") as Backend;
  if (values.entry !== undefined) {
    const cells: Cell[] = values.entry.map((id) => {
      const [e] = filtered(entries, { entry: id });
      if (e === undefined) throw new Error(`no entry ${id}`);
      if (e.run.by === "none")
        throw new Error(
          `${id} is not run by itself: ${e.run.why}; ${e.run.standsIn ?? "nothing"} stands in`,
        );
      const place = placeOf(e, size, backend);
      const store = (values.store as StoreKind | undefined) ?? place.store;
      return cellOf(e, { ...place, store: place.store === null ? null : store }, "reduced");
    });
    const out = values.out ?? join(SPEED, `one-${process.pid}.jsonl`);
    const rig = await openRig(values.work ?? WORK, say);
    try {
      const { refused } = await run(rig, cells, entries, {
        ...{ out, plan: "entries", say, size },
        again: true,
      });
      const keys = new Set(cells.map((c) => c.key));
      for (const r of parseSamples(readFileSync(out, "utf8")))
        if (r.record !== "header" && keys.has((r as CellRecord).key))
          process.stdout.write(
            values.json === true
              ? `${JSON.stringify(r)}\n`
              : recordText(r as CellRecord, budgetText),
          );
      return refused === 0 ? 0 : 1;
    } finally {
      await rig.close();
    }
  }

  if (values.partitions === true) {
    const out = values.out ?? join(SPEED, `partitions-${size}-${backend}.jsonl`);
    const rig = await openRig(values.work ?? WORK, say);
    try {
      await run(rig, [], entries, {
        ...{ out, plan: "partitions", say, partitions: [{ size, backend }] },
      });
      for (const r of parseSamples(readFileSync(out, "utf8")))
        if (r.record === "partitions") {
          const { partitions: k, words, counts, samples_ms } = r;
          process.stdout.write(
            `${k} partitions, ${words} words: ${timesText(samples_ms)}; ${JSON.stringify(counts)}\n`,
          );
        }
      return 0;
    } finally {
      await rig.close();
    }
  }

  const name = values.full === true ? "full" : "reduced";
  const records = (files: readonly string[]): SampleRecord[] =>
    files.filter((f) => existsSync(f)).flatMap((f) => parseSamples(readFileSync(f, "utf8")));
  const out = values.out ?? join(SPEED, `${name}.jsonl`);
  if (values.estimate === true) {
    // The screens are not known before the scout; one a group is the count either way.
    const cells = name === "full" ? full(entries) : reduced(entries, worstOf(new Map()));
    // The committed baseline says how long things take where nothing newer does.
    const files = [BASELINE, ...(values.from ?? []), out];
    const quickly = (r: readonly SampleRecord[]) =>
      (r[0] as { quick?: boolean } | undefined)?.quick;
    const held = files.map((f) => records([f]));
    const e = estimate(
      cells,
      held.filter((r) => quickly(r) === true).flat(),
      held.filter((r) => quickly(r) !== true).flat(),
    );
    process.stdout.write(values.json === true ? `${JSON.stringify(e)}\n` : estimateText(name, e));
    return 0;
  }
  // A part of the plan by itself: one surface, one backend.
  const mine = (c: Cell) =>
    (values.surface === undefined || c.entry.surface === values.surface) &&
    (values.backend === undefined || (c.backend ?? "sqlite") === values.backend);
  const rig = await openRig(values.work ?? WORK, say);
  try {
    const screens = entries.filter((e) => e.run.by === "keys" && e.frozen === null);
    const looks = (values.surface ?? "tui") === "tui" && backend === "sqlite";
    const found = looks
      ? await lookedAt(rig, screens, await rig.world(size, "sqlite"))
      : new Map<string, Scouted>();
    if (values.prepare === true) {
      for (const b of BACKENDS) {
        await rig.world(size, b);
        await partitionedLog(rig.worlds, size, b, say);
      }
      say(`what the ${size} size needs is made`);
      return 0;
    }
    const planned = name === "full" ? full(entries) : reduced(entries, worstOf(found), size);
    // A key is timed with the store its screen was come to with.
    const placed = (c: Cell): Cell => {
      const store = found.get(c.entry.id)?.store;
      return c.entry.run.by !== "keys" || store === undefined || store === c.store
        ? c
        : cellOf(c.entry, { size: c.size, backend: c.backend, store }, name);
    };
    const all = planned.map(placed);
    const cells = (values.quick === true ? quick(all) : all).filter(mine);
    if (values.planned !== undefined) {
      const text = cells.map((c) => `  ${JSON.stringify(c.key)}`).join(",\n");
      writeFileSync(values.planned, `[\n${text}\n]\n`);
      return 0;
    }
    const done = await run(rig, cells, entries, {
      ...{ out, plan: name, say, size, found, again: values.again === true },
      ...(values.quick === true ? { quick: true } : {}),
      partitions: (name === "full" ? (["middle", "large"] as const) : ([size] as const)).flatMap(
        (at) =>
          BACKENDS.filter((b) => (values.backend ?? b) === b && values.surface === undefined).map(
            (b) => ({ size: at, backend: b }),
          ),
      ),
      ...(values.minutes === undefined ? {} : { minutes: Number(values.minutes) }),
    });
    // A screen no key can be timed on gives way to its group's next.
    for (let tries = 0; tries < 4 && looks && done.left === 0; tries++) {
      const next = nextScreens(screens, found, records([out]));
      if (next.length === 0) break;
      const more = next.map((e) => placed(cellOf(e, placeOf(e, size, "sqlite"), "reduced")));
      const again = await run(rig, values.quick === true ? quick(more) : more, entries, {
        ...{ out, plan: name, say, size, found },
      });
      done.done += again.done;
      done.refused += again.refused;
    }
    say(`${done.done} cells timed, ${done.refused} refused, ${done.left} parts left, in ${out}`);
    return done.left > 0 ? 3 : done.refused > 0 ? 1 : 0;
  } finally {
    await rig.close();
  }
}

const values = parsed();
if (values === undefined) process.exitCode = 2;
else
  try {
    process.exitCode = await main(values);
    // A pseudoconsole's or a browser's library may keep a handle: everything asked for is done and written.
    process.stdout.write("", () => process.exit());
  } catch (e) {
    process.stderr.write(`make speed: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exitCode = 1;
  }
