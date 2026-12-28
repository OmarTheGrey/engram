// How long a plan would take (card GV59b), from what the same kinds of cell
// took before: a cell measured already counts as itself, one like it as the
// mean of its kind at its size, else at another size, and one of a kind
// nothing was measured of as a guess, which is said apart so that the figure
// is read for what it is.
import type { Entry } from "../entry.ts";
import { type Cell, uses } from "./bench.ts";
import { GUESS } from "./plan.ts";
import type { CellRecord, SampleRecord } from "./samples.ts";

export interface Estimate {
  cells: number;
  seconds: number;
  /** Of the seconds, those no trial has shown. */
  guessed: number;
  by: { kind: string; cells: number; seconds: number; guessed: number }[];
}

const kindOf = (e: Entry, backend: string | null) =>
  [
    ...[e.run.by, e.class, backend ?? "no log"],
    ...(uses(e) ? ["a world a sample"] : []),
    ...(e.frozen === null ? [] : ["frozen, once"]),
  ].join(", ");

export function estimate(cells: readonly Cell[], records: readonly SampleRecord[]): Estimate {
  const took = new Map<string, number>();
  for (const r of records)
    if (r.record === "cell") took.set((r as CellRecord).key, (r as CellRecord).took_s);
  // Each kind's times, by the size they were taken at, and at any.
  const kinds = new Map<string, number[]>();
  const add = (key: string, seconds: number) =>
    kinds.set(key, [...(kinds.get(key) ?? []), seconds]);
  const known = new Map(cells.map((c) => [c.entry.id, c.entry]));
  for (const r of records) {
    if (r.record !== "cell") continue;
    const { entry: id, backend, size, took_s } = r as CellRecord;
    const entry = known.get(id);
    if (entry === undefined) continue;
    add(`${size} ${kindOf(entry, backend)}`, took_s);
    add(kindOf(entry, backend), took_s);
  }
  const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const by = new Map<string, Estimate["by"][number]>();
  for (const c of cells) {
    const kind = kindOf(c.entry, c.backend);
    const seen = kinds.get(`${c.size} ${kind}`) ?? kinds.get(kind);
    const seconds = took.get(c.key) ?? (seen === undefined ? undefined : mean(seen));
    const row = by.get(kind) ?? { kind, cells: 0, seconds: 0, guessed: 0 };
    row.cells++;
    row.seconds += seconds ?? GUESS[c.entry.run.by];
    if (seconds === undefined) row.guessed += GUESS[c.entry.run.by];
    by.set(kind, row);
  }
  const rows = [...by.values()].sort((a, b) => b.seconds - a.seconds);
  const sum = (k: "seconds" | "guessed") => rows.reduce((n, r) => n + r[k], 0);
  return { cells: cells.length, seconds: sum("seconds"), guessed: sum("guessed"), by: rows };
}

const minutes = (s: number) => `${(s / 60).toFixed(1)} min`;
export function estimateText(name: string, e: Estimate): string {
  const lines = e.by.map(
    (r) =>
      `${String(r.cells).padStart(5)}  ${minutes(r.seconds).padStart(10)}  ${r.kind}${r.guessed > 0 ? " (a guess: no trial of it)" : ""}`,
  );
  return `${[
    `the ${name} baseline: ${e.cells} cells, about ${minutes(e.seconds)}, of which ${minutes(e.guessed)} is guessed`,
    "cells        time  kind",
    ...lines,
  ].join("\n")}\n`;
}
