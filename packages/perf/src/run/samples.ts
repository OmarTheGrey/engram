// The samples file of a run (card GV59b): one JSON line a record, a header
// first, then a record a cell as each is finished, so a stopped run keeps
// what it has and the next goes on from there. A cell is one entry at one
// size, on one backend, with one store. A torn last line, which a stop in the
// middle of a write leaves, is dropped and its cell measured again.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Backend, BudgetClass, Size, StoreKind } from "../budgets.ts";
import type { Frozen, Surface } from "../entry.ts";

export interface Place {
  size: Size | null;
  backend: Backend | null;
  store: StoreKind | null;
}

/** Others' processor use while a cell ran, in cores, and whether card GV2's quiet limits held. */
export interface Load {
  seconds: number;
  other_mean: number;
  other_worst: number;
  quiet: boolean;
}

/** What a sample costs, read from outside the process, so the timing carries none of it. */
export interface Cost {
  cpu_ms?: number;
  /** The most memory the process held (its peak working set), and its whole tree's committed at once. */
  peak_bytes?: number;
  tree_peak_bytes?: number;
  read_bytes?: number;
  written_bytes?: number;
  /** Processes started, the first among them. */
  processes?: number;
  /** Sent back: a body, a tool's answer, standard output, what a page fetched. */
  sent_bytes?: number;
}

/** One run with counters in the process, which is slower and so never a time. */
export interface Counts {
  files_loaded?: number;
  source_bytes?: number;
  statements?: number;
  /** Rows the statements gave back to Engram. */
  rows?: number;
  /** Rows the server read to find them: Postgres alone counts these. */
  rows_visited?: number;
  /** Statements whose plan walks a table or an index from its start: SQLite alone is asked. */
  scans?: number;
  round_trips?: number;
  requests?: number;
  top_sql?: readonly { sql: string; n: number; rows: number; ms: number; scan: boolean }[];
}

/** Where one profiled run's time went, in ms, and the functions it was in. */
export interface Breakdown {
  wall_ms: number;
  causes: Readonly<Record<string, number>>;
  /** The functions by the time in them alone. */
  top: readonly { at: string; ms: number }[];
  /** Engram's own functions by the time beneath them, what they call in it. */
  under: readonly { at: string; ms: number }[];
  /** The same of each cause apart: the functions its own time was in. */
  by?: Readonly<Record<string, readonly { at: string; ms: number }[]>>;
}

export interface CellRecord extends Place {
  record: "cell";
  key: string;
  entry: string;
  surface: Surface;
  class: BudgetClass;
  frozen: Frozen | null;
  /** What the time ends at: the answer whole, the first paint, the page drawn. */
  until: string;
  /** Each sample's time in ms, in the order taken. */
  samples_ms: readonly number[];
  /** The first call of this entry in the process that answers it, for one that is asked warm. */
  cold_ms?: readonly number[];
  /** To the first byte or the first change of the screen, beside each sample. */
  first_ms?: readonly number[];
  /** To the last change of the screen, where the time ends before it. */
  settled_ms?: readonly number[];
  /** The same upstream asked directly, for the gateway. */
  direct_ms?: readonly number[];
  cost?: Cost;
  counts?: Counts;
  breakdown?: Breakdown;
  /** Why a figure is not here, by its name. */
  missing?: Readonly<Record<string, string>>;
  load: Load;
  took_s: number;
  note?: string;
  /** The harness's own digest, when it was mended after the run began and is not the header's. */
  harness?: string;
  /** Digests the header does not hold, since the run began before the harness took them. */
  beyond?: Readonly<Record<string, unknown>>;
}

/** A cell with no time: its answer was wrong, or it could not be run. Said, and never a number. */
export interface RefusedRecord extends Place {
  record: "refused";
  key: string;
  entry: string;
  why: string;
  took_s: number;
}
/** The guard over an asker's partitions of the text index (./partitions.ts): one row of that table. */
export interface PartitionsRecord {
  record: "partitions";
  key: string;
  size: Size;
  backend: Backend;
  partitions: number;
  words: number;
  samples_ms: readonly number[];
  counts: { statements: number; rows: number; scans?: number; round_trips?: number };
  load: Load;
  took_s: number;
}
export type HeaderRecord = { record: "header"; identity: Record<string, unknown> } & Record<
  string,
  unknown
>;
export type Measured = CellRecord | RefusedRecord | PartitionsRecord;
export type SampleRecord = Measured | HeaderRecord;

export const cellKey = (entry: string, p: Place): string =>
  [entry, p.size ?? "-", p.backend ?? "-", p.store ?? "-"].join(" | ");

/** The records of a samples file's text: a torn last line dropped, a torn line elsewhere refused. */
export function parseSamples(text: string): SampleRecord[] {
  const lines = text.split("\n");
  const out: SampleRecord[] = [];
  lines.forEach((line, i) => {
    if (line.trim() === "") return;
    try {
      out.push(JSON.parse(line) as SampleRecord);
    } catch {
      if (i !== lines.length - 1)
        throw new Error(`line ${i + 1} is no record: the file was edited`);
    }
  });
  return out;
}

/** What differs between the identity a file was measured under and now, by name. */
export const changed = (
  a: Readonly<Record<string, unknown>>,
  b: Readonly<Record<string, unknown>>,
): string[] =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]),
  );

export interface Samples {
  /** The cells the file already holds, a refused one among them. */
  done: ReadonlySet<string>;
  /** The identity the file began with. */
  identity: Readonly<Record<string, unknown>>;
  /** What is known of this run's identity and the header does not say: each new cell carries it. */
  beyond: Readonly<Record<string, unknown>>;
  add(record: Measured): void;
}

/** The header of a samples file; a file that begins with none of this harness's is somebody's other file. */
function headerOf(path: string, text: string, suite: unknown): HeaderRecord {
  try {
    const first = JSON.parse(text.split("\n", 1)[0] as string) as Partial<HeaderRecord> | null;
    if (first?.record === "header" && first.suite === suite && first.identity !== undefined)
      return first as HeaderRecord;
  } catch {
    // Not even JSON.
  }
  throw new Error(
    `${path} is no samples file of this harness, so it is left as it is: name another`,
  );
}

/**
 * Opens a samples file to add to. One measured under another identity (other
 * code, another machine) is refused, naming what differs: its cells and the
 * new ones would not be one table. A digest the header lacks, taken since, is
 * held against the cells that carry it. A file that is not one of these is
 * refused and left as it is. `again` names cells whose refusal is
 * forgotten, so that they are tried once more; every other refusal stands.
 */
export function openSamples(
  path: string,
  header: { identity: Record<string, unknown> } & Record<string, unknown>,
  again: ReadonlySet<string> = new Set(),
): Samples {
  mkdirSync(dirname(path), { recursive: true });
  const text = existsSync(path) ? readFileSync(path, "utf8") : "";
  const [first] = text.trim() === "" ? [] : [headerOf(path, text, header.suite)];
  const held = first === undefined ? [] : parseSamples(text);
  const unknown = Object.keys(header.identity).filter(
    (k) => first !== undefined && !(k in first.identity),
  );
  const beyond = Object.fromEntries(unknown.map((k) => [k, header.identity[k]]));
  if (first !== undefined) {
    // A harness mended for a cell it refused goes on in the same file, and each cell it then takes says so.
    const own = changed(first.identity, header.identity).filter(
      (k) => k !== "harness" && !unknown.includes(k),
    );
    const theirs = held.flatMap((r) =>
      r.record === "cell" && r.beyond !== undefined
        ? unknown.filter((k) => k in (r.beyond ?? {}) && r.beyond?.[k] !== beyond[k])
        : [],
    );
    const other = [...new Set([...own, ...theirs])];
    if (other.length > 0)
      throw new Error(`${path} was measured with another ${other.join(", ")}: name another file`);
  }
  const kept = held
    .slice(1)
    .filter((r): r is Measured => r.record !== "header")
    .filter((r) => r.record !== "refused" || !again.has(r.key));
  const all: unknown[] = [first ?? { record: "header", ...header }, ...kept];
  writeFileSync(path, `${all.map((r) => JSON.stringify(r)).join("\n")}\n`);
  const done = new Set(kept.map((r) => r.key));
  return {
    done,
    identity: first?.identity ?? header.identity,
    beyond,
    add: (r) => {
      appendFileSync(path, `${JSON.stringify(r)}\n`);
      done.add(r.key);
    },
  };
}
