// `engram ingest scan | stage` (card TW21, ADR 0063 decisions 3 and 4): a
// person's own agent sessions and chat exports, read by @engram/ingest's
// readers. Scan prints each source (path, size, modified time), counts per
// source and kind, what a stage would leave out and why, refusals and their
// reasons, and writes nothing (the model is `engram discover`, card E9.10).
// Stage writes the person's own typed prompts, and nothing else, as import
// rows through the generated client (`importRows`, one POST /items each, by
// the import actor `import:<importer>`), so the gate, the content guards,
// consent and the injection screen judge each row as any import's; before
// that, core's screen runs the guards' secret and personal-data rules over
// every row whatever the policy turns on, and a row with a match is never
// written or cached (card TW21's review, finding 4). Each row is semantic
// (so its owner may accept it, ADR 0049 decision 2), a candidate, and names
// its batch, source, the source's sha256 and its locator (which starts with
// the file's name) in `provenance.ref` (core's ingestRef). A session file
// outside its harness's own folders is staged only with --allow-outside
// (finding 8), and --dry-run prints what a stage would write, each prompt's
// first line with its file and locator, writing nothing. Which records are
// the person's own is core's rule (`authorship`); this module only reads,
// plans, writes and prints. The rows the gate allowed as the person's own
// are cached in the person's source cache of this log (finding 2:
// `<.engram>/ingest/<ingestLogKey(the log's id)>/<person>/`), which `engram
// erase` deletes; so stage runs in process only, on the machine that holds
// the log (for a Postgres log, the machine that runs the stage, where the
// erasure must then run too), and is refused with --server. The tools of
// `engram mcp` call the same functions (./tools/ingest.ts), with the
// session's own source and no cache: an agent's rows are its own `model`
// content (card TW1), never the person's (finding 1).
//
// Card TW22: mail (mbox, EML), calendars (ICS) and chat exports (Slack,
// Telegram, WhatsApp, and since its review fix pass LINE and Signal) name their parties, so the person names herself with
// `--me` (an address, a Slack member id, a display name; repeatable), which
// core's authorship reads; a third party's identifier in her text becomes a
// pseudonym before the screen. `--include-received` also stages what other
// people wrote in those sources, as `external`, never grantable, and only
// after the person confirms on stdin that she may (or `--yes`; Engram cannot
// check another person's consent). Every shipped policy but medium-trust
// refuses an `external` row in a person scope, so there the gate denies each
// received row and the report says so (card TW22's review fix pass). A dry
// run prints the batch's pseudonyms and what each stands for to stderr, for
// the person alone: never staged, cached or in --json.

import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import {
  type Actor,
  type Importer,
  ingestLogKey,
  type MemoryItem,
  type OwnerIdentity,
  PersonScope,
  type Policy,
  readGenesis,
} from "@engram/core";
import {
  cacheFolder,
  cacheRecord,
  GitSourceError,
  gitRepositoryRefusal,
  gitToolRows,
  type HarnessPlaces,
  MIN_CHARS,
  newPseudonyms,
  type PlannedRecord,
  type Pseudonyms,
  pseudonymRows,
  READER_NAMES,
  type Read,
  type ReaderName,
  readGit,
  readReviews,
  readSources,
  repoEmail,
  type ScanReport,
  type SourceLine,
  type SourceName,
  type StagePlan,
  scanCounts,
  sourceLines,
  stagedCounts,
  stagedKeys,
  stagePlan,
  UnknownFormatError,
} from "@engram/ingest";
import { type ImportReport, importRows, logHint, parse, session } from "./commands.ts";
import type { Connection } from "./connect.ts";
import { serverOf } from "./connect.ts";
import { plural } from "./format.ts";
import { OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import { buildActor, checkNumber, checkTime, UsageError } from "./setup.ts";

export { MIN_CHARS };
/** Each staged row's confidence by default, as for a pasted memory list. */
export const CONFIDENCE = 0.7;
/**
 * The ids a source may name the person by (card TW22): each `--me` value,
 * an address lower-cased as the mail and calendar readers write it. Empty
 * for the single-user readers of card TW21, which name no one.
 */
export const identityOf = (me: readonly string[] = []): OwnerIdentity => ({
  ids: [...new Set(me.map((m) => (m.includes("@") ? m.trim().toLowerCase() : m.trim())))].filter(
    (m) => m !== "",
  ),
});

const formatOf = (value: string | undefined): ReaderName | undefined => {
  if (value === undefined) return undefined;
  if (!(READER_NAMES as readonly string[]).includes(value))
    throw new UsageError(`--format ${value} is not one of ${READER_NAMES.join(", ")}`);
  return value as ReaderName;
};

/** Scan: every source under `paths`, counted; nothing written. */
export async function scanSources(
  paths: readonly string[],
  cwd: string,
  harness: HarnessPlaces,
  at: string,
  format?: ReaderName,
  identity: OwnerIdentity = identityOf(),
): Promise<ScanReport> {
  return scanCounts(
    await readSources(paths, cwd, { harness, ...(format === undefined ? {} : { format }) }),
    identity,
    at,
  );
}

const sizeText = (n: number) =>
  n >= 1 << 20
    ? `${(n / (1 << 20)).toFixed(1)} MiB`
    : n >= 1024
      ? `${(n / 1024).toFixed(1)} KiB`
      : `${n} bytes`;

/** A source as scan and stage print it: path, size, modified time, and the outside flag. */
export const sourceText = (s: SourceLine) =>
  `${s.path}  ${sizeText(s.size)}  modified ${s.mtime ?? "unknown"}${s.outside ? `  OUTSIDE ${s.reader}'s own folders` : ""}`;

/** What a stage left out, in words. */
function skippedText(s: StagePlan["skipped"]): string {
  const parts = [
    ...(["short", "repeated", "already_staged", "before_since", "outside", "received"] as const)
      .filter((k) => s[k] > 0)
      .map((k) => `${s[k]} ${k.replaceAll("_", " ")}`),
    ...Object.entries(s.screened).map(([k, n]) => `${n} holding ${k}`),
  ];
  return parts.join(", ");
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
  const skipped = skippedText(report.would_skip);
  lines.push(
    `  a stage would write ${report.would_stage}${skipped === "" ? "" : `; it would leave out ${skipped}`}`,
  );
  for (const s of report.read) lines.push(`  source: ${sourceText(s)}`);
  for (const r of report.refused) lines.push(`  refused: ${r.path}: ${r.reason}`);
  for (const r of report.skipped) lines.push(`  skipped: ${r.path}: ${r.reason}`);
  for (const b of report.bounded)
    lines.push(`  bounded: the walk of ${b} stopped at a bound; its counts are a floor`);
  if (report.read.some((s) => s.outside))
    lines.push(
      "  a source OUTSIDE its harness's own folders may be a file someone else wrote: stage it only with --allow-outside, after checking it",
    );
  return lines;
}

/** A row a dry run shows: the prompt's first line, its file and its locator. */
export interface DryRow {
  source: SourceName;
  file: string;
  locator: string;
  first_line: string;
}

export interface StageReport extends Omit<ImportReport, "source"> {
  source: "ingest";
  batch: string;
  /** Rows the gate allowed, each a candidate; for a dry run, the rows a stage would write. */
  staged: number;
  dry_run: boolean;
  /** A dry run's rows: what a stage would write. */
  would_write: DryRow[];
  read: { source: SourceName; files: number; own: number }[];
  sources: SourceLine[];
  skipped: StagePlan["skipped"];
  refused: ScanReport["refused"];
  /** The cache folder the allowed rows were kept in; null when none was. */
  cache: string | null;
  /** A warning when the policy turns no content guard on. */
  warnings: string[];
  /** Third parties' identifiers seen, made pseudonyms, and left in a grantable row (card TW22). */
  third_party: StagePlan["third_party"];
  /**
   * Rows of others' words (kind `external`: received mail and messages,
   * colleagues' review comments) the gate denied, and the policy that
   * decided (card TW22's review fix pass); none for a dry run.
   */
  external_denied: number;
}

export interface StageInput {
  paths: readonly string[];
  cwd: string;
  harness: HarnessPlaces;
  format?: ReaderName | undefined;
  /** The person scope the rows go to. */
  scope: string;
  since?: string | undefined;
  minChars: number;
  confidence: number;
  allowOutside: boolean;
  dryRun: boolean;
  /** The person's ids in mail, calendar and chat sources (card TW22). */
  identity?: OwnerIdentity | undefined;
  /** Also stage what others wrote in those sources, as `external` (card TW22). */
  includeReceived?: boolean | undefined;
  /** The batch's pseudonym table, the caller's to show the person on a dry run (card TW22). */
  pseudonyms?: Pseudonyms | undefined;
  /** Card TW23: a git repository whose history to stage, and the person's author addresses in it. */
  git?: { repo: string; emails: readonly string[] } | undefined;
  /** Card TW23: a saved file of review comments, the person's logins, and whether to stage others' as external. */
  reviews?: { file: string; logins: readonly string[]; others: boolean } | undefined;
  /**
   * This log's cache folder (`<.engram>/ingest/<ingestLogKey>`), where the
   * person's own rows are kept; undefined for an agent's stage, whose rows
   * are its own and are never cached (card TW21's review, finding 1).
   */
  cache?: string | undefined;
  policy: Policy;
  newId: () => string;
  now: () => string;
  /**
   * Card TW62: how each row is sent when an agent stages the person's
   * prompts as the person's own (memory_ingest with as_person, through POST
   * /items/import); absent, each row is POST /items as before.
   */
  send?: ((actor: Actor, item: MemoryItem) => Promise<unknown>) | undefined;
}

/** Whether the policy turns a content guard on: secrets or personal data. */
const guarded = (policy: Policy) => {
  const g = policy.content_guards;
  return (g?.secrets ?? "off") !== "off" || (g?.pii ?? "off") !== "off";
};

const firstLine = (text: string) => {
  const line = text.split("\n")[0] ?? "";
  return [...line].length > 100 ? `${[...line].slice(0, 100).join("")}...` : line;
};

/** Several plans as one: their rows in order, their skipped counts summed. */
function joinPlans(plans: readonly StagePlan[]): StagePlan {
  const rows: PlannedRecord[] = [];
  const skipped: StagePlan["skipped"] = {
    short: 0,
    repeated: 0,
    already_staged: 0,
    before_since: 0,
    outside: 0,
    screened: {},
    received: 0,
  };
  const third_party: StagePlan["third_party"] = { seen: 0, pseudonymised: 0, in_grantable: 0 };
  for (const p of plans) {
    rows.push(...p.rows);
    for (const k of [
      "short",
      "repeated",
      "already_staged",
      "before_since",
      "outside",
      "received",
    ] as const)
      skipped[k] += p.skipped[k];
    for (const [k, n] of Object.entries(p.skipped.screened))
      skipped.screened[k] = (skipped.screened[k] ?? 0) + n;
    for (const k of ["seen", "pseudonymised", "in_grantable"] as const)
      third_party[k] += p.third_party[k];
  }
  return { rows, skipped, third_party };
}

/**
 * Stages the person's own prompts under `input.paths` (see the module
 * comment): read, planned (core's authorship, screen, dedup and reference),
 * written one row at a time by `importer`'s import actor, the rows the plane
 * recorded as `import` cached; with `dryRun`, planned only.
 */
export async function stageSources(
  client: Connection["client"],
  importer: Importer,
  input: StageInput,
): Promise<StageReport> {
  const identity = input.identity ?? identityOf();
  const read: Read =
    input.paths.length === 0
      ? { results: [], refused: [], skipped: [], bounded: [] }
      : await readSources(input.paths, input.cwd, {
          harness: input.harness,
          ...(input.format === undefined ? {} : { format: input.format }),
        });
  const counts = scanCounts(read, identity, input.now());
  // The batch: the run's own id, a plain segment the provenance reference carries.
  const batch = input.newId();
  const options = {
    batch,
    at: input.now(),
    minChars: input.minChars,
    ...(input.since === undefined ? {} : { since: input.since }),
    confidence: input.confidence,
    already: input.cache === undefined ? new Set<string>() : stagedKeys(input.cache, input.scope),
    allowOutside: input.allowOutside,
  };
  const plans: StagePlan[] = [
    stagePlan(read, {
      ...options,
      identity,
      includeReceived: input.includeReceived === true,
      ...(input.pseudonyms === undefined ? {} : { pseudonyms: input.pseudonyms }),
    }),
  ];
  const readLines = counts.sources.map((s) => ({ source: s.source, files: s.files, own: s.own }));
  const sources = sourceLines(read);
  const refused = [...read.refused];
  const one = (result: Read["results"][number]): Read => ({
    results: [result],
    refused: [],
    skipped: [],
    bounded: [],
  });
  // Card TW23: a repository's history and a saved review file, each read only when named.
  if (input.git !== undefined)
    try {
      const history = readGit(resolve(input.cwd, input.git.repo));
      const identity = { ids: input.git.emails };
      const messages = stagePlan(one(history.result), { ...options, identity });
      const tool = gitToolRows(history, {
        ...options,
        identity,
        ...(input.cache === undefined
          ? {}
          : { staged: stagedCounts(input.cache, input.scope, history.repo) }),
      });
      const counted = { ...messages.skipped, screened: { ...messages.skipped.screened } };
      counted.already_staged += tool.skipped.already_staged;
      for (const [k, n] of Object.entries(tool.skipped.screened))
        counted.screened[k] = (counted.screened[k] ?? 0) + n;
      plans.push({
        rows: [...messages.rows, ...tool.rows],
        skipped: counted,
        third_party: messages.third_party,
      });
      readLines.push({ source: "git", files: 1, own: messages.rows.length });
      sources.push(...sourceLines(one(history.result)));
    } catch (e) {
      if (!(e instanceof GitSourceError || e instanceof UnknownFormatError)) throw e;
      refused.push({ path: input.git.repo, reason: e.message });
    }
  if (input.reviews !== undefined)
    try {
      const comments = readReviews(input.reviews.file, input.cwd);
      const plan = stagePlan(one(comments), {
        ...options,
        identity: { ids: input.reviews.logins },
        ...(input.reviews.others ? { others: "external" as const } : {}),
      });
      plans.push(plan);
      readLines.push({
        source: "gh-reviews",
        files: 1,
        own: plan.rows.filter((r) => r.source.provenance.kind === "import").length,
      });
      sources.push(...sourceLines(one(comments)));
    } catch (e) {
      // A file that is not one, or cannot be read (ENOENT, EISDIR, EACCES), is refused by name.
      if (
        !(e instanceof UnknownFormatError || typeof (e as NodeJS.ErrnoException).code === "string")
      )
        throw e;
      refused.push({ path: input.reviews.file, reason: (e as Error).message });
    }
  const plan = joinPlans(plans);
  const warnings = guarded(input.policy)
    ? []
    : [
        `the policy (${input.policy.id}) turns no content guard on; the stage's own screen left out every prompt holding a secret or personal data, but the gate will not hold what the screen misses`,
      ];
  if (input.includeReceived === true)
    warnings.push(
      "--include-received stages other people's words as external, which no grant may name; you confirm you may record them, which Engram cannot check",
    );
  const base = {
    batch,
    read: readLines,
    sources,
    skipped: plan.skipped,
    refused,
    warnings,
    third_party: plan.third_party,
  };
  if (input.dryRun)
    return {
      importer: importer.id,
      actor: `import:${importer.id}`,
      source: "ingest",
      rows: plan.rows.length,
      allowed: 0,
      denied: 0,
      lineage_dropped: 0,
      id_map: {},
      decisions: [],
      ...base,
      staged: plan.rows.length,
      dry_run: true,
      would_write: plan.rows.map((r) => ({
        source: r.record.source,
        file: r.file.path,
        locator: r.record.locator,
        first_line: firstLine(r.record.text),
      })),
      cache: null,
      external_denied: 0,
    };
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
    note: r.note ?? null,
  }));
  const report = await importRows(client, importer, planned, input.newId, "ingest", input.send);
  let cached = 0;
  const decided = new Map(report.decisions.map((d) => [d.from, d]));
  if (input.cache !== undefined)
    for (const [i, row] of plan.rows.entries()) {
      const decision = decided.get(from(i));
      // Only the person's own rows: an import the plane recorded as `import`,
      // and (card TW23) a count over their commits it recorded as `tool`.
      if (decision?.decision !== "allow") continue;
      const kind =
        decision.kind === "import"
          ? "import"
          : decision.kind === "tool" && row.source.provenance.kind === "tool"
            ? "tool"
            : undefined;
      if (kind === undefined) continue;
      cacheRecord(
        input.cache,
        input.scope,
        row.record,
        { item_id: decision.to, batch, file: row.file },
        kind,
      );
      cached++;
    }
  const externalDenied = plan.rows.filter(
    (row, i) =>
      row.source.provenance.kind === "external" && decided.get(from(i))?.decision === "deny",
  ).length;
  if (externalDenied > 0)
    warnings.push(
      `the gate denied ${externalDenied} ${externalDenied === 1 ? "row" : "rows"} of others' words (kind external): the policy ${input.policy.id} does not admit kind external in a person scope, as no shipped policy but medium-trust does; nothing of them was staged`,
    );
  return {
    ...report,
    source: "ingest",
    ...base,
    external_denied: externalDenied,
    staged: report.allowed,
    dry_run: false,
    would_write: [],
    cache: cached > 0 && input.cache !== undefined ? cacheFolder(input.cache, input.scope) : null,
  };
}

/** The lines `engram ingest stage` prints. */
export function stageLines(r: StageReport, owner: string): string[] {
  const skipped = skippedText(r.skipped);
  return [
    r.dry_run
      ? `engram ingest stage --dry-run for ${r.importer}: ${r.staged} prompts would be staged as candidates; nothing staged or cached`
      : `engram ingest stage as ${r.actor} for ${r.importer}, batch ${r.batch}: ${r.staged} staged as candidates, ${r.denied} denied`,
    `  read: ${r.read.map((s) => `${s.source} ${plural(s.files, "file")} (${s.own} own)`).join(", ") || "nothing"}${skipped === "" ? "" : `; not staged: ${skipped}`}`,
    ...(r.third_party.seen > 0
      ? [
          `  third parties' identifiers: ${r.third_party.seen} seen, ${r.third_party.pseudonymised} made pseudonyms, ${r.third_party.in_grantable} in a row that can be granted; names are not redacted`,
        ]
      : []),
    ...r.sources.map((s) => `  source: ${sourceText(s)}`),
    ...r.would_write.map((w) => `  would stage ${w.file} ${w.locator}: ${w.first_line}`),
    ...r.decisions.map(
      (d) =>
        `  ${d.from} -> ${d.to}: ${d.decision}${d.status === null ? "" : ` as ${d.status}`}, kind ${d.kind}: ${d.reason} (${d.policy_id})`,
    ),
    ...r.refused.map((x) => `  refused: ${x.path}: ${x.reason}`),
    ...(r.skipped.outside > 0
      ? [
          `  ${r.skipped.outside} prompts lie in session files OUTSIDE their harness's own folders; check each file, then stage it with --allow-outside`,
        ]
      : []),
    ...r.warnings.map((w) => `  warning: ${w}`),
    ...(r.staged > 0 && !r.dry_run
      ? [
          `  next: engram review list, then accept each you stand by as its owner: engram promote <id> --to ${owner} --review`,
        ]
      : []),
  ];
}

/**
 * The git source a stage reads (card TW23), as `engram ingest stage --git`
 * and the memory_ingest tool take it: refused unless `repo` is a git work
 * tree (a bare one, or one git refuses for its owner, said as such); the person's addresses are those given (`flag` names where), in
 * lower case, else the repository's own user.email, else refused, so the
 * person's commits are always told from others'.
 */
export function gitSource(
  repo: string,
  emails: readonly string[] | undefined,
  cwd: string,
  flag: string,
): NonNullable<StageInput["git"]> {
  const refusal = gitRepositoryRefusal(resolve(cwd, repo));
  if (refusal !== undefined) throw new UsageError(`${repo} ${refusal}; nothing read`);
  const given = (emails ?? []).map((e) => e.trim().toLowerCase()).filter((e) => e !== "");
  const fallback = given.length > 0 ? undefined : repoEmail(resolve(cwd, repo));
  const found = given.length > 0 ? given : fallback === undefined ? [] : [fallback];
  if (found.length === 0)
    throw new UsageError(
      `${repo} names no user.email; give ${flag} <your commit address> so your commits are told from others'`,
    );
  return { repo, emails: found };
}

/**
 * The review source a stage reads (card TW23): the file, the person's
 * logins (`flag` names where) in lower case, since GitHub logins ignore case
 * (review finding 4), and required, since a comment is the person's by its
 * author's login; and whether others' comments are offered as external.
 */
export function reviewsSource(
  file: string,
  logins: readonly string[] | undefined,
  others: boolean,
  flag: string,
): NonNullable<StageInput["reviews"]> {
  const found = (logins ?? []).map((l) => l.trim().toLowerCase()).filter((l) => l !== "");
  if (found.length === 0)
    throw new UsageError(
      `the review file needs ${flag} <your GitHub login>: a comment is yours by its author's login`,
    );
  return { file, logins: found, others };
}

/**
 * A dry run's pseudonym table, one line each, for stderr only: the person's
 * own view of which third party each pseudonym stands for (card TW22's
 * review fix pass). Empty when the batch made none.
 */
export function pseudonymLines(table: Pseudonyms): string[] {
  const rows = pseudonymRows(table);
  if (rows.length === 0) return [];
  return [
    "pseudonyms of this dry run, for you alone (never staged; a stage numbers its own batch afresh):\n",
    ...rows.map(([name, value]) => `  ${name.padEnd(14)} ${value}\n`),
  ];
}

/**
 * Asks the person, on stdin, to confirm she may record what others wrote;
 * anything but yes, or no stdin, refuses the stage before anything is
 * staged (card TW22's risk).
 */
async function confirmReceived(io: Io): Promise<void> {
  const refusal = new UsageError(
    "--include-received stages what other people wrote, which needs their consent and which Engram cannot check: not confirmed, so nothing was staged; answer yes when asked, or give --yes",
  );
  if (io.stdin === undefined) throw refusal;
  io.err(
    "--include-received stages what other people wrote in these sources, as external. Do you have their consent to record it? Type yes to go on: ",
  );
  const rl = createInterface({ input: io.stdin, terminal: false });
  try {
    const answer = await new Promise<string | undefined>((done) => {
      rl.once("line", (line) => done(line));
      rl.once("close", () => done(undefined));
    });
    if (!/^\s*y(?:es)?\s*$/i.test(answer ?? "")) throw refusal;
  } finally {
    rl.close();
  }
}

/** The machine's harness folders, as the CLI sees them. */
const harnessOf = (io: Io): HarnessPlaces => ({ home: io.home, env: io.env });

/** `engram ingest scan | stage`, as the registry dispatches it. */
export async function ingestCommand(args: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(args, OPTIONS.ingest, true);
  const [sub, ...paths] = positionals;
  if (sub !== "scan" && sub !== "stage")
    throw new UsageError(
      "give a subcommand: engram ingest scan <path>... or engram ingest stage <path>...",
    );
  // Card TW23: a stage may name only a repository or a review file.
  const named = sub === "stage" && (values.git !== undefined || values.reviews !== undefined);
  if (paths.length === 0 && !named)
    throw new UsageError(`give the sessions or exports to ${sub}: files, folders or export ZIPs`);
  if (sub === "scan" && (values.git !== undefined || values.reviews !== undefined))
    throw new UsageError("--git and --reviews are engram ingest stage's; scan reads sessions");
  // Each source's own flags without the source are refused, not ignored (finding 8).
  if (values["include-others"] === true && values.reviews === undefined)
    throw new UsageError("--include-others stages a review file's other comments; give --reviews");
  if (values.login !== undefined && values.reviews === undefined)
    throw new UsageError("--login names whose review comments are yours; give --reviews <file>");
  if (values.email !== undefined && values.git === undefined)
    throw new UsageError("--email names whose commits are yours; give --git <repo>");
  const git =
    values.git === undefined ? undefined : gitSource(values.git, values.email, io.cwd, "--email");
  const reviews =
    values.reviews === undefined
      ? undefined
      : reviewsSource(values.reviews, values.login, values["include-others"] === true, "--login");
  const format = formatOf(values.format);
  if (sub === "scan") {
    const report = await scanSources(
      paths,
      io.cwd,
      harnessOf(io),
      io.now(),
      format,
      identityOf(values.me),
    );
    io.out(
      values.json ? `${JSON.stringify(report, null, 2)}\n` : `${scanLines(report).join("\n")}\n`,
    );
    return 0;
  }
  if (serverOf(io, values) !== undefined)
    throw new UsageError(
      "engram ingest stage runs where the log is opened in process: the source cache it keeps is tied to that log on this machine, so that engram erase run here deletes it with the person; drop --server (and ENGRAM_SERVER_URL)",
    );
  const confidence = checkNumber("--confidence", values.confidence) ?? CONFIDENCE;
  const minChars = values["min-chars"] === undefined ? MIN_CHARS : Number(values["min-chars"]);
  if (!Number.isInteger(minChars) || minChars < 1)
    throw new UsageError(`--min-chars ${values["min-chars"]} is not a whole number of at least 1`);
  const given = checkTime("--since", values.since);
  // Compared as an instant: --since 2026-09-30T09:00:00Z keeps a record at .000Z and .500Z.
  const since = given === undefined ? undefined : new Date(given).toISOString();
  if (values.yes === true && values["include-received"] !== true)
    throw new UsageError("--yes confirms --include-received; give --include-received");
  const importer: Actor = buildActor(values, values.owner);
  const scope = values.scope ?? importer.id;
  if (!PersonScope.safeParse(scope).success)
    throw new UsageError(
      `${values.scope === undefined ? `${importer.id} is not a person scope` : `--scope ${scope} is not a person scope`}: staged prompts go to a person scope (person:<id>), whose cache the person's offboarding erases`,
    );
  // Card TW22's risk, built in its review fix pass: others' words are staged
  // only after the person confirms she may record them, asked before any log
  // is opened or anything staged; a dry run stages nothing, so is not asked.
  if (values["include-received"] === true && values["dry-run"] !== true && values.yes !== true)
    await confirmReceived(io);
  const pseudonyms = newPseudonyms();
  const { conn } = session(io, values, { requireStore: true }, () => importer);
  try {
    const ws = conn.workspace as NonNullable<typeof conn.workspace>;
    // Card TW21's review, finding 2: the cache is tied to this log by the log's own id.
    const genesis = readGenesis(ws.deps.db);
    if (genesis === undefined || ws.ingestRoot === undefined)
      throw new UsageError(
        `the log ${ws.target.label} has no chain, so a source cache cannot be tied to it; nothing was staged`,
      );
    const report = await stageSources(
      conn.client,
      // The person at the terminal, source user: an import never raises a row
      // above import (core's importKind); an agent's stage passes its own source.
      { ...importer, source: "user" },
      {
        paths,
        cwd: io.cwd,
        harness: harnessOf(io),
        format,
        scope,
        since,
        minChars,
        confidence,
        allowOutside: values["allow-outside"] === true,
        dryRun: values["dry-run"] === true,
        identity: identityOf(values.me),
        includeReceived: values["include-received"] === true,
        pseudonyms,
        cache: join(ws.ingestRoot, ingestLogKey(genesis.log)),
        policy: ws.policy,
        newId: io.newId,
        now: io.now,
        ...(git === undefined ? {} : { git }),
        ...(reviews === undefined ? {} : { reviews }),
      },
    );
    io.out(
      values.json
        ? `${JSON.stringify(report, null, 2)}\n`
        : `${[...stageLines(report, scope), `  ${logHint(conn)}`].join("\n")}\n`,
    );
    // What each pseudonym stands for, to the person at the terminal alone.
    if (report.dry_run) io.err(pseudonymLines(pseudonyms).join(""));
    return report.denied === 0 && report.refused.length === 0 && report.skipped.outside === 0
      ? 0
      : 1;
  } finally {
    conn.close();
  }
}
