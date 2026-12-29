// How long a plan would take (card GV59b), from how long its cells took when
// they were asked before: a trial, a rehearsal (`--quick`), or a run that was
// stopped. A part is worked out as the drivers run it: its hosts started, its
// first calls, the samples ./enough.ts would give, and the runs that count.
// A cell never asked at its size counts as the same entry at another, and one
// never asked at all as a guess; both are said apart, so the figure is read
// for what it is. Times of a machine in use give a figure of a machine in use.
//
// The working-out alone came to about half of what the first baseline took, so
// it is corrected by what a run did take: a part measured whole counts as what
// it took, and any other by how far the working-out was from those of its kind.
import { type Cell, uses } from "./bench.ts";
import { decided } from "./enough.ts";
import { GUESS, type Part, parts } from "./plan.ts";
import type { CellRecord, SampleRecord } from "./samples.ts";
import { percentile } from "./stats.ts";

export interface Estimate {
  cells: number;
  seconds: number;
  /** Cells whose time is the same entry's at another size, and cells no one has timed. */
  elsewhere: number;
  guessed: number;
  /** Cells whose own time in a run is what they count as. */
  measured: number;
  by: { what: string; cells: number; seconds: number }[];
}

/** Seconds of a server's or a session's start, by whether it reads a store's files first. */
const HOST = { files: 14, none: 2.5 } as const;
/** Seconds to put a world back, and to start a process that only calls. */
const RESET = 1.2;
const LOAD = 3;

/** How many samples of `ms` each a cell would be given. */
function given(cell: Cell, ms: number): number {
  const taken: number[] = [];
  while (
    taken.length < cell.want &&
    (taken.length < cell.least || taken.length * ms < cell.seconds * 1000) &&
    !decided(cell, taken)
  )
    taken.push(ms);
  return taken.length;
}

/** The seconds one part takes, `of` giving a cell's own time in ms. */
function secondsOf(part: Part, of: (c: Cell) => number): number {
  const [first] = part.cells as [Cell, ...Cell[]];
  const { entry } = first;
  const host = HOST[first.store === "files" ? "files" : "none"];
  const looked = part.cells.some((c) => c.detail);
  const sum = (f: (c: Cell, s: number) => number) =>
    part.cells.reduce((n, c) => n + f(c, of(c) / 1000), 0);
  if (part.kind === "keys") return 9;
  if (part.kind === "warm")
    return (
      host * (looked ? 2 : 1) +
      sum((c, s) => {
        const n = given(c, s * 1000);
        const samples = n * (c.entry.class === "guard" ? Math.max(s, 0.105) : s);
        const before = s > 5 ? 0 : s > 1 ? s : 3 * s;
        return before + samples + (c.detail ? (s > 5 ? s : 3 * s + 0.4) : 0);
      })
    );
  if (part.kind === "spent") {
    const passes = Math.max(...part.cells.map((c) => given(c, of(c)))) + (looked ? 1 : 0);
    return passes * (host + RESET) + sum((c, s) => (given(c, s * 1000) + (c.detail ? 1 : 0)) * s);
  }
  const s = of(first) / 1000;
  const n = given(first, s * 1000);
  const world = uses(entry) ? RESET : 0;
  switch (entry.run.by) {
    case "process": {
      // The runs that count are beside other cells', but on Postgres and where each costs a world.
      const alone = world > 0 || first.backend === "postgres";
      const looks = !first.detail ? 0 : alone ? 1 : 0.4;
      return (n + (first.exact ? 1 : 0) + looks) * (s + world) + 0.5;
    }
    case "call":
      return world > 0 ? n * (LOAD + s + world) : (LOAD + s) * (first.detail ? 1.3 : 1) + n * s;
    case "lifecycle": {
      const settle = entry.run.phase === "stop" ? host + 1.5 : 1;
      return (n + (first.exact ? 1 : 0) + (first.detail ? 2 : 0)) * (s + settle);
    }
    case "page":
      return 4 + (first.entry.class === "console-key" ? 5 + s : n * (s + 0.5)) + world * n;
    default:
      return n * (s + host);
  }
}

/** What a part's working-out is corrected by: the kind of run its cells are. */
const kindOf = (p: Part) => `${p.kind} ${p.cells[0]?.entry.run.by}`;

/** `ran` are the records of runs that took every sample; a rehearsal's times are of one. */
export function estimate(
  cells: readonly Cell[],
  records: readonly SampleRecord[],
  ran: readonly SampleRecord[] = [],
): Estimate {
  const exact = new Map<string, number>();
  const near = new Map<string, number>();
  const other = new Map<string, number>();
  const placed = (entry: string, size: unknown, backend: unknown) =>
    `${entry} | ${size} | ${backend}`;
  for (const r of [...records, ...ran]) {
    if (r.record !== "cell") continue;
    const { key, entry, size, backend, samples_ms } = r as CellRecord;
    if (samples_ms.length === 0) continue;
    const ms = percentile(samples_ms, 0.5);
    exact.set(key, ms);
    near.set(placed(entry, size, backend), ms);
    other.set(entry, ms);
  }
  let elsewhere = 0;
  let guessed = 0;
  const known = new Map<Cell, number>();
  for (const c of cells) {
    let ms = exact.get(c.key) ?? near.get(placed(c.entry.id, c.size, c.backend));
    if (ms === undefined && c.entry.run.by !== "keys") {
      ms = other.get(c.entry.id);
      if (ms === undefined) guessed++;
      else elsewhere++;
    }
    known.set(c, ms ?? GUESS[c.entry.run.by]);
  }
  const took = new Map(
    ran.flatMap((r) => (r.record === "cell" ? [[r.key, r.took_s] as const] : [])),
  );
  const all = parts(cells).map((p) => {
    const worked = secondsOf(p, (c) => known.get(c) ?? 0);
    const own = p.cells.map((c) => took.get(c.key));
    const whole = own.every((s) => s !== undefined);
    return { p, worked, real: whole ? own.reduce((n: number, s) => n + (s ?? 0), 0) : undefined };
  });
  /** How many times the working-out a kind took, over the parts that were run; over all of them for a kind that was not. */
  const factor = (kind?: string) => {
    const of = all.filter(
      (x) => x.real !== undefined && (kind === undefined || kindOf(x.p) === kind),
    );
    const worked = of.reduce((n, x) => n + x.worked, 0);
    return worked === 0 ? undefined : of.reduce((n, x) => n + (x.real ?? 0), 0) / worked;
  };
  const overall = factor() ?? 1;
  const factors = new Map(
    [...new Set(all.map((x) => kindOf(x.p)))].map((k) => [k, factor(k) ?? overall]),
  );
  const by = new Map<string, Estimate["by"][number]>();
  for (const { p, worked, real } of all) {
    const [{ entry }] = p.cells as [Cell, ...Cell[]];
    const what = `${entry.frozen === null ? "" : "frozen, "}${p.backend}, ${entry.surface}`;
    const row = by.get(what) ?? { what, cells: 0, seconds: 0 };
    row.cells += p.cells.length;
    row.seconds += real ?? worked * (factors.get(kindOf(p)) ?? 1);
    by.set(what, row);
  }
  const rows = [...by.values()];
  return {
    ...{ cells: cells.length, elsewhere, guessed, by: rows },
    measured: cells.filter((c) => took.has(c.key)).length,
    seconds: rows.reduce((n, r) => n + r.seconds, 0),
  };
}

const minutes = (s: number) => `${(s / 60).toFixed(1)} min`;
export const estimateText = (name: string, e: Estimate): string =>
  `${[
    `the ${name} baseline: ${e.cells} cells, about ${minutes(e.seconds)}; ${e.measured} of them as long as they took in a run, ${e.elsewhere} by the same entry's time at another size, ${e.guessed} never timed and guessed`,
    "in the order it is run:",
    "cells        time  what",
    ...e.by.map(
      (r) => `${String(r.cells).padStart(5)}  ${minutes(r.seconds).padStart(10)}  ${r.what}`,
    ),
  ].join("\n")}\n`;
