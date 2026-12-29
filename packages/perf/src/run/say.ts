// One cell in words (card GV59b): what `make speed ENTRY=<id>` prints. The
// table of a whole run is research/scripts/speed_table.py's.
import type { BudgetClass } from "../budgets.ts";
import type { CellRecord, RefusedRecord } from "./samples.ts";
import { SUPPORT, summary, verdict } from "./stats.ts";

const ms = (n: number) => `${n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : Math.round(n)} ms`;
const size = (n: number) =>
  n < 1e4
    ? `${Math.round(n)} B`
    : n < 1e7
      ? `${(n / 1e3).toFixed(0)} kB`
      : `${(n / 1e6).toFixed(0)} MB`;

/** Times in one line: each percentile the samples support, the worst, and how many there were. */
export function timesText(samples: readonly number[]): string {
  const s = summary(samples);
  if (s === undefined) return "no sample";
  const withheld = (["p50", "p95", "p99"] as const).filter((p) => s[p] === undefined);
  return [
    ...(["p50", "p95", "p99"] as const).flatMap((p) =>
      s[p] === undefined ? [] : [`${p === "p50" ? "median" : p} ${ms(s[p] as number)}`],
    ),
    `worst ${ms(s.worst)}`,
    `${s.n} samples${withheld.length === 0 ? "" : ` (${withheld.map((p) => `${p} needs ${SUPPORT[p]}`).join(", ")})`}`,
  ].join(", ");
}

export function recordText(
  r: CellRecord | RefusedRecord,
  budget: (c: BudgetClass) => string,
): string {
  const place = [r.size, r.backend, r.store === null ? null : `store ${r.store}`]
    .filter((x) => x !== null)
    .join(", ");
  const head = `${r.entry}${place === "" ? "" : ` (${place})`}`;
  if (r.record === "refused") return `${head}\n  refused, not timed: ${r.why}\n`;
  const { cost = {}, counts = {}, breakdown: b, load } = r;
  const n = (v: number | undefined, name: string, f = (x: number) => String(Math.round(x))) =>
    v === undefined ? [] : [`${name} ${f(v)}`];
  const lines = [
    head,
    `  ${verdict(r.class, r.samples_ms)}: ${r.class}, ${budget(r.class)}`,
    `  to ${r.until}: ${timesText(r.samples_ms)}`,
    ...(r.cold_ms === undefined
      ? []
      : [`  first call of this entry: ${r.cold_ms.map(ms).join(", ")}`]),
    ...(r.first_ms === undefined ? [] : [`  first output or change: ${timesText(r.first_ms)}`]),
    ...(r.settled_ms === undefined ? [] : [`  until still: ${timesText(r.settled_ms)}`]),
    ...(r.direct_ms === undefined ? [] : [`  without Engram: ${timesText(r.direct_ms)}`]),
    `  a sample: ${[
      ...n(cost.cpu_ms, "processor", ms),
      ...n(cost.peak_bytes, "peak memory", size),
      ...n(cost.read_bytes, "read", size),
      ...n(cost.written_bytes, "written", size),
      ...n(cost.processes, "processes"),
      ...n(cost.sent_bytes, "sent", size),
      ...n(counts.files_loaded, "files loaded"),
      ...n(counts.source_bytes, "source", size),
      ...n(counts.statements, "statements"),
      ...n(counts.rows, "rows"),
      ...n(counts.rows_visited, "rows visited"),
      ...n(counts.scans, "scans"),
      ...n(counts.round_trips, "round trips"),
      ...n(counts.requests, "requests"),
    ].join(", ")}`,
    ...(b === undefined
      ? []
      : [
          `  of ${ms(b.wall_ms)} profiled: ${Object.entries(b.causes)
            .sort((x, y) => y[1] - x[1])
            .filter(([, v]) => v >= b.wall_ms / 100)
            .map(([k, v]) => `${k} ${ms(v)}`)
            .join(", ")}`,
          ...b.under.slice(0, 5).map((u) => `    ${ms(u.ms)} in or under ${u.at}`),
        ]),
    ...(counts.top_sql ?? [])
      .slice(0, 3)
      .map(
        (s) => `    ${ms(s.ms)} in ${s.n} of ${s.scan ? "(a scan) " : ""}${s.sql.slice(0, 110)}`,
      ),
    ...Object.entries(r.missing ?? {}).map(([k, why]) => `  no ${k}: ${why}`),
    ...(r.note === undefined ? [] : [`  ${r.note}`]),
    `  others used ${load.other_mean} cores on average, ${load.other_worst} at worst: ${load.quiet ? "quiet" : "not quiet"}; ${r.took_s} s`,
  ];
  return `${lines.join("\n")}\n`;
}
