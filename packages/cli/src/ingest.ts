// `engram ingest scan | stage` (card TW21, ADR 0063 decisions 3 and 4): a
// person's own agent sessions and chat exports, read by @engram/ingest's
// readers. Scan prints counts per source and kind, refusals and their
// reasons, and writes nothing (the model is `engram discover`, card E9.10).
// Stage writes the person's own typed prompts, and nothing else, as import
// rows through the generated client (`importRows`, one POST /items each, by
// the import actor `import:<importer>`), so the gate, the content guards,
// consent and the injection screen judge each row as any import's; each row
// is semantic (so its owner may accept it, ADR 0049 decision 2), a candidate,
// and names its batch, source, the source's sha256 and its locator in
// `provenance.ref` (core's ingestRef). Which records are the person's own is
// core's rule (`authorship`); this module only reads, plans, writes and
// prints. The rows the gate allowed are cached in the person's source cache
// (@engram/ingest's cache.ts) beside the log, which `engram erase` deletes;
// so stage runs in process only, on the machine that holds the log, and is
// refused with --server. The tools of `engram mcp` call the same functions
// (packages/cli/src/tools/workspace.ts), with the session's own source.
import {
  type Actor,
  type Importer,
  ingestRoot,
  type OwnerIdentity,
  PersonScope,
  type Policy,
} from "@engram/core";
import {
  cacheFolder,
  cacheRecord,
  READER_NAMES,
  type ReaderName,
  readSources,
  type ScanReport,
  type StagePlan,
  scanCounts,
  stagedKeys,
  stagePlan,
} from "@engram/ingest";
import { type ImportReport, importRows, logHint, parse, session } from "./commands.ts";
import type { Connection } from "./connect.ts";
import { serverOf } from "./connect.ts";
import { plural } from "./format.ts";
import { OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import { buildActor, checkNumber, checkTime, UsageError } from "./setup.ts";

/** The shortest prompt staged by default, in characters: "yes" and "go on" say nothing to keep. */
export const MIN_CHARS = 12;
/** Each staged row's confidence by default, as for a pasted memory list. */
export const CONFIDENCE = 0.7;
/** Sources a person names identify the person by no id: every reader here is single-user. */
const IDENTITY: OwnerIdentity = { ids: [] };

const formatOf = (value: string | undefined): ReaderName | undefined => {
  if (value === undefined) return undefined;
  if (!(READER_NAMES as readonly string[]).includes(value))
    throw new UsageError(`--format ${value} is not one of ${READER_NAMES.join(", ")}`);
  return value as ReaderName;
};

/** Scan: every source under `paths`, counted; nothing written. */
export function scanSources(
  paths: readonly string[],
  cwd: string,
  format?: ReaderName,
): ScanReport {
  return scanCounts(readSources(paths, cwd, format === undefined ? {} : { format }), IDENTITY);
}

/** The lines `engram ingest scan` prints. */
export function scanLines(report: ScanReport): string[] {
  const lines = [
    `engram ingest scan: ${plural(report.files, "source file")} read, ${report.refused.length} refused; nothing written`,
  ];
  for (const s of report.sources) {
    const kinds = Object.entries(s.kinds)
      .map(([k, n]) => `${k} ${n}`)
      .join(", ");
    lines.push(
      `  ${s.source.padEnd(15)} ${plural(s.files, "file")}, ${plural(s.records, "record")}; the person's own typed prompts: ${s.own}`,
      `  ${"".padEnd(15)} ${kinds}${s.skipped_lines > 0 ? `; ${plural(s.skipped_lines, "line")} not read` : ""}; version ${s.versions.join(", ")}`,
    );
  }
  for (const r of report.refused) lines.push(`  refused: ${r.path}: ${r.reason}`);
  for (const b of report.bounded)
    lines.push(`  bounded: the walk of ${b} stopped at a bound; its counts are a floor`);
  return lines;
}

export interface StageReport extends Omit<ImportReport, "source"> {
  source: "ingest";
  batch: string;
  /** Rows the gate allowed, each a candidate. */
  staged: number;
  read: { source: ReaderName; files: number; own: number }[];
  skipped: StagePlan["skipped"];
  refused: ScanReport["refused"];
  /** The cache folder the allowed rows were kept in; null when none was. */
  cache: string | null;
  /** A warning when the policy turns no content guard on. */
  warnings: string[];
}

export interface StageInput {
  paths: readonly string[];
  cwd: string;
  format?: ReaderName | undefined;
  /** The person scope the rows go to. */
  scope: string;
  since?: string | undefined;
  minChars: number;
  confidence: number;
  /** The workspace's ingest root (core's ingestRoot), where the cache lives. */
  root: string;
  policy: Policy;
  newId: () => string;
  now: () => string;
}

/** Whether the policy turns a content guard on: secrets or personal data. */
const guarded = (policy: Policy) => {
  const g = policy.content_guards;
  return (g?.secrets ?? "off") !== "off" || (g?.pii ?? "off") !== "off";
};

/**
 * Stages the person's own prompts under `input.paths` (see the module
 * comment): read, planned (core's authorship, dedup and reference), written
 * one row at a time by `importer`'s import actor, the allowed rows cached.
 */
export async function stageSources(
  client: Connection["client"],
  importer: Importer,
  input: StageInput,
): Promise<StageReport> {
  const read = readSources(
    input.paths,
    input.cwd,
    input.format === undefined ? {} : { format: input.format },
  );
  const counts = scanCounts(read, IDENTITY);
  // The batch: the run's own id, a plain segment the provenance reference carries.
  const batch = input.newId();
  const plan = stagePlan(read, {
    identity: IDENTITY,
    batch,
    at: input.now(),
    minChars: input.minChars,
    ...(input.since === undefined ? {} : { since: input.since }),
    confidence: input.confidence,
    already: stagedKeys(input.root, input.scope),
  });
  // A row's label: its reader, its source's hash (two sessions share line numbers) and its locator.
  const from = (i: number) => {
    const r = plan.rows[i]?.record;
    return `${r?.source}:${r?.sha256.slice(0, 12)}#${r?.locator}`;
  };
  const planned = plan.rows.map((r, i) => ({
    from: from(i),
    scope: input.scope,
    lineage: [] as string[],
    source: r.source,
    note: null,
  }));
  const report = await importRows(client, importer, planned, input.newId, "ingest");
  let cached = 0;
  const decided = new Map(report.decisions.map((d) => [d.from, d]));
  for (const [i, row] of plan.rows.entries()) {
    const decision = decided.get(from(i));
    if (decision?.decision !== "allow") continue;
    cacheRecord(input.root, input.scope, row.record, { item_id: decision.to, batch });
    cached++;
  }
  const warnings = guarded(input.policy)
    ? []
    : [
        `the policy (${input.policy.id}) turns no content guard on, so a secret typed into a prompt is staged as it stands; stage under a policy with content_guards (secrets: block) to have the gate hold it`,
      ];
  return {
    ...report,
    source: "ingest",
    batch,
    staged: report.allowed,
    read: counts.sources.map((s) => ({ source: s.source, files: s.files, own: s.own })),
    skipped: plan.skipped,
    refused: read.refused,
    cache: cached > 0 ? cacheFolder(input.root, input.scope) : null,
    warnings,
  };
}

/** The lines `engram ingest stage` prints. */
export function stageLines(r: StageReport, owner: string): string[] {
  const skipped = Object.entries(r.skipped)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${k.replaceAll("_", " ")}`)
    .join(", ");
  return [
    `engram ingest stage as ${r.actor} for ${r.importer}, batch ${r.batch}: ${r.staged} staged as candidates, ${r.denied} denied`,
    `  read: ${r.read.map((s) => `${s.source} ${plural(s.files, "file")} (${s.own} own)`).join(", ") || "nothing"}${skipped === "" ? "" : `; not staged: ${skipped}`}`,
    ...r.decisions.map(
      (d) =>
        `  ${d.from} -> ${d.to}: ${d.decision}${d.status === null ? "" : ` as ${d.status}`}, kind ${d.kind}: ${d.reason} (${d.policy_id})`,
    ),
    ...r.refused.map((x) => `  refused: ${x.path}: ${x.reason}`),
    ...r.warnings.map((w) => `  warning: ${w}`),
    ...(r.staged > 0
      ? [
          `  next: engram review list, then accept each you stand by as its owner: engram promote <id> --to ${owner} --review`,
        ]
      : []),
  ];
}

/** `engram ingest scan | stage`, as the registry dispatches it. */
export async function ingestCommand(args: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(args, OPTIONS.ingest, true);
  const [sub, ...paths] = positionals;
  if (sub !== "scan" && sub !== "stage")
    throw new UsageError(
      "give a subcommand: engram ingest scan <path>... or engram ingest stage <path>...",
    );
  if (paths.length === 0)
    throw new UsageError(`give the sessions or exports to ${sub}: files, folders or export ZIPs`);
  const format = formatOf(values.format);
  if (sub === "scan") {
    const report = scanSources(paths, io.cwd, format);
    io.out(
      values.json ? `${JSON.stringify(report, null, 2)}\n` : `${scanLines(report).join("\n")}\n`,
    );
    return 0;
  }
  if (serverOf(io, values) !== undefined)
    throw new UsageError(
      "engram ingest stage runs on the machine that holds the log: the source cache it keeps lies beside the log, so that engram erase deletes it with the person; drop --server (and ENGRAM_SERVER_URL)",
    );
  const confidence = checkNumber("--confidence", values.confidence) ?? CONFIDENCE;
  const minChars = values["min-chars"] === undefined ? MIN_CHARS : Number(values["min-chars"]);
  if (!Number.isInteger(minChars) || minChars < 1)
    throw new UsageError(`--min-chars ${values["min-chars"]} is not a whole number of at least 1`);
  const since = checkTime("--since", values.since);
  const importer: Actor = buildActor(values, values.owner);
  const scope = values.scope ?? importer.id;
  if (!PersonScope.safeParse(scope).success)
    throw new UsageError(
      `${values.scope === undefined ? `${importer.id} is not a person scope` : `--scope ${scope} is not a person scope`}: staged prompts go to a person scope (person:<id>), whose cache the person's offboarding erases`,
    );
  const { conn } = session(io, values, { requireStore: true }, () => importer);
  try {
    const ws = conn.workspace as NonNullable<typeof conn.workspace>;
    const t = ws.target;
    const report = await stageSources(
      conn.client,
      // The person at the terminal, source user: an import never raises a row
      // above import (core's importKind); an agent's stage passes its own source.
      { ...importer, source: "user" },
      {
        paths,
        cwd: io.cwd,
        format,
        scope,
        since,
        minChars,
        confidence,
        root:
          ws.ingestRoot ??
          ingestRoot(t.backend === "sqlite" && t.path !== ":memory:" ? t.path : undefined, io.home),
        policy: ws.policy,
        newId: io.newId,
        now: io.now,
      },
    );
    io.out(
      values.json
        ? `${JSON.stringify(report, null, 2)}\n`
        : `${[...stageLines(report, scope), `  ${logHint(conn)}`].join("\n")}\n`,
    );
    return report.denied === 0 && report.refused.length === 0 ? 0 : 1;
  } finally {
    conn.close();
  }
}
