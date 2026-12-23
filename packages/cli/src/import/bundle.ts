// The memory bundle as a file (card E9.8, docs/bundle.md): JSONL, a header
// line, then one row per line, each an item and the decision events on it.
// Parsing only: what an import makes of a row is core's (importedWrite,
// packages/core/src/portable.ts; AGENTS.md rule 1), and the gate decides.
//
// Versions 1 and 2 are read (card TW31). Version 2 adds each row's
// portability class and its reason, and the header's `portable`, `classes`
// and `omitted`. Both are read strictly, each with exactly its own fields. A
// row's class is used only to lower what the import records (core's
// bundleSource marks an inferred, external or adopted row), so a forged class
// lowers only its own row; the reason is never used. A version 1 bundle has
// no classes and imports as before. Version 3 (card TW40's review, F9) is
// version 2 with the header's `consent`: the opt-outs the exporter declared
// for its own person scope. They are the person's to declare again: an
// import reads and checks them and writes none.
import {
  BUNDLE_FORMAT,
  BUNDLE_VERSIONS_READ,
  type BundleOptOut,
  type BundleRow,
  type ClassCounts,
  type ImportRow,
  MemoryEventFields,
  MemoryItem,
  PORTABILITY_CLASSES,
  PortabilityClass,
  Timestamp,
} from "@engram/core";
import { UsageError } from "../setup.ts";

/** The first line of a bundle (docs/bundle.md); version 1 has no portable, classes or omitted. */
export interface BundleHeader {
  format: typeof BUNDLE_FORMAT;
  version: number;
  exported_at: string;
  exported_by: string;
  policy: string;
  /** Version 2: whether the export kept the portable classes only. */
  portable?: boolean;
  rows: number;
  /** Version 2: the rows of each class the bundle holds. */
  classes?: ClassCounts;
  /** Version 2: the rows of each class a portable export left out. */
  omitted?: ClassCounts;
  /** Version 3: the opt-outs the exporter declared for its own person scope. */
  consent?: BundleOptOut[];
}

const BundleEvent = MemoryEventFields.omit({ item: true });

/** The largest bundle or pasted memory list an import reads: 64 MiB. */
export const MAX_INPUT_BYTES = 64 * 1024 * 1024;

/** The bundle a call to the export route answered with, as JSONL text with a final newline. */
export function bundleText(header: Omit<BundleHeader, "rows">, rows: readonly BundleRow[]): string {
  const { classes, omitted, consent, ...rest } = header;
  // The header's fields in the order docs/bundle.md gives them.
  const head: BundleHeader = {
    ...rest,
    rows: rows.length,
    ...(classes === undefined ? {} : { classes }),
    ...(omitted === undefined ? {} : { omitted }),
    ...(consent === undefined ? {} : { consent }),
  };
  return [head, ...rows].map((line) => `${JSON.stringify(line)}\n`).join("");
}

/** The fields of each version's header and rows, sorted. */
const HEADER_FIELDS: Record<number, string> = {
  1: "exported_at,exported_by,format,policy,rows,version",
  2: "classes,exported_at,exported_by,format,omitted,policy,portable,rows,version",
  3: "classes,consent,exported_at,exported_by,format,omitted,policy,portable,rows,version",
};
const ROW_FIELDS: Record<number, string> = {
  1: "events,item",
  2: "events,item,portability,portability_reason",
  3: "events,item,portability,portability_reason",
};
const ROW_WORDS: Record<number, string> = {
  1: "item and events",
  2: "item, events, portability and portability_reason",
  3: "item, events, portability and portability_reason",
};

/**
 * The header and rows of a bundle's text; a UsageError naming the line on
 * anything that is not a version 1, 2 or 3 bundle, so nothing is imported from
 * a file that only half parses.
 */
export function parseBundle(text: string): { header: BundleHeader; rows: ImportRow[] } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const json = (line: string, n: number): unknown => {
    try {
      return JSON.parse(line);
    } catch (e) {
      throw new UsageError(`line ${n}: not JSON: ${(e as Error).message}`);
    }
  };
  const [first, ...rest] = lines;
  if (first === undefined) throw new UsageError("the bundle is empty: it has no header line");
  const head = json(first, 1);
  const format = (head as { format?: unknown } | null)?.format;
  if (format !== BUNDLE_FORMAT)
    throw new UsageError(
      `line 1: not an Engram bundle (format ${JSON.stringify(format ?? null)}, expected "${BUNDLE_FORMAT}"); for a pasted Claude memory list use --claude <file>`,
    );
  const version = (head as { version?: unknown }).version;
  if (typeof version !== "number" || !BUNDLE_VERSIONS_READ.includes(version))
    throw new UsageError(
      `line 1: bundle version ${JSON.stringify(version)}; this engram reads versions ${BUNDLE_VERSIONS_READ.slice(0, -1).join(", ")} and ${BUNDLE_VERSIONS_READ.at(-1)}`,
    );
  const header = head as Record<string, unknown>;
  const problem = headerProblem(header, version);
  if (problem) throw new UsageError(`line 1: the header ${problem}`);
  const seen = new Map<string, number>();
  const rows = rest.map((line, i) => {
    const n = i + 2;
    const raw = json(line, n) as {
      item?: unknown;
      events?: unknown;
      portability?: unknown;
      portability_reason?: unknown;
    } | null;
    const keys = raw !== null && typeof raw === "object" ? Object.keys(raw).sort() : [];
    if (keys.join(",") !== ROW_FIELDS[version])
      throw new UsageError(
        `line ${n}: a version ${version} row is an object of exactly ${ROW_WORDS[version]}`,
      );
    const item = MemoryItem.safeParse(raw?.item);
    if (!item.success)
      throw new UsageError(`line ${n}: the item fails its schema: ${issues(item.error)}`);
    if (!Array.isArray(raw?.events)) throw new UsageError(`line ${n}: events is not a list`);
    const events = raw.events.map((e: unknown, k: number) => {
      const event = BundleEvent.safeParse(e);
      if (!event.success)
        throw new UsageError(`line ${n}: events[${k}] fails its schema: ${issues(event.error)}`);
      return event.data;
    });
    const portability = version === 1 ? undefined : PortabilityClass.safeParse(raw?.portability);
    if (portability !== undefined && !portability.success)
      throw new UsageError(
        `line ${n}: portability is not one of ${PORTABILITY_CLASSES.join(", ")}: ${JSON.stringify(raw?.portability)}`,
      );
    if (version >= 2 && typeof raw?.portability_reason !== "string")
      throw new UsageError(`line ${n}: portability_reason is not text`);
    const twice = seen.get(item.data.id);
    if (twice !== undefined)
      throw new UsageError(
        `line ${n}: item ${item.data.id} is already on line ${twice}; a bundle holds each item once`,
      );
    seen.set(item.data.id, n);
    return {
      item: item.data,
      events,
      ...(portability === undefined
        ? {}
        : { portability: portability.data, portability_reason: raw?.portability_reason as string }),
    } as ImportRow;
  });
  if (rows.length !== header.rows)
    throw new UsageError(
      `the header counts ${header.rows} rows and the bundle holds ${rows.length}; it is incomplete`,
    );
  if (version >= 2) {
    const held = header.classes as ClassCounts;
    for (const c of PORTABILITY_CLASSES) {
      const n = rows.filter((r) => r.portability === c).length;
      if (held[c] !== n)
        throw new UsageError(
          `the header counts ${held[c]} ${c} rows and the bundle holds ${n}; it is incomplete or edited`,
        );
    }
  }
  return { header: header as unknown as BundleHeader, rows };
}

/** Whether `v` counts every class and nothing else, each a non-negative integer. */
const isClassCounts = (v: unknown): boolean =>
  typeof v === "object" &&
  v !== null &&
  !Array.isArray(v) &&
  Object.keys(v).sort().join(",") === [...PORTABILITY_CLASSES].sort().join(",") &&
  Object.values(v).every((n) => Number.isInteger(n) && (n as number) >= 0);

/** Why a parsed header is not a header of `version`, or null. */
function headerProblem(h: Record<string, unknown>, version: number): string | null {
  const keys = Object.keys(h).sort().join(",");
  if (keys !== HEADER_FIELDS[version])
    return version === 1
      ? "has fields other than format, version, exported_at, exported_by, policy and rows"
      : version === 2
        ? "has fields other than format, version, exported_at, exported_by, policy, portable, rows, classes and omitted"
        : "has fields other than format, version, exported_at, exported_by, policy, portable, rows, classes, omitted and consent";
  if (!Timestamp.safeParse(h.exported_at).success) return "names no valid exported_at time";
  if (typeof h.exported_by !== "string" || h.exported_by === "") return "names no exporter";
  if (typeof h.policy !== "string") return "names no policy";
  if (!Number.isInteger(h.rows) || (h.rows as number) < 0) return "counts no rows";
  if (version >= 2) {
    if (typeof h.portable !== "boolean") return "says neither true nor false for portable";
    if (!isClassCounts(h.classes)) return "counts no rows per class in classes";
    if (!isClassCounts(h.omitted)) return "counts no rows per class in omitted";
  }
  if (version === 3) {
    const exporter = h.exported_by;
    if (
      !Array.isArray(h.consent) ||
      h.consent.length === 0 ||
      !h.consent.every(
        (o) =>
          o !== null &&
          typeof o === "object" &&
          typeof (o as { id?: unknown }).id === "string" &&
          (o as { scope?: unknown }).scope === exporter &&
          typeof (o as { declared_at?: unknown }).declared_at === "string" &&
          typeof (o as { agent?: unknown }).agent === "boolean",
      )
    )
      return "holds no list of the exporter's own declared opt-outs in consent";
  }
  return null;
}

const issues = (e: { issues: readonly { path: readonly PropertyKey[]; message: string }[] }) =>
  e.issues
    .slice(0, 3)
    .map((i) => `${i.path.map(String).join(".") || "value"}: ${i.message}`)
    .join("; ");
