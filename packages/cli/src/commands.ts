// The commands that reach the plane (doctor is in ./doctor.ts, serve in
// ./serve.ts). Each parses its flags, builds the actor, makes exactly one
// client call (card E8.2, ADR 0027 decision 3; ./connect.ts) and prints the
// answer. The Plane makes every decision; nothing here is a policy `if`.
// Every id comes from the Io (`io.newId`), so a run with a fixed Io is
// reproducible.
//
// Card E8.15a (docs/design/tui.md 6.2): each command is a PlaneCommand in
// three parts, so the TUI can make the same call the plain command makes:
// `prepare` (the flag checks, the actor, everything that needs no
// workspace; it throws the same UsageError), `request` and `call` (the one
// client call), and `print` (the text or JSON the command prints, and its
// exit code). `runPlane` puts them together as each command always ran; the
// exported `readCommand` and the rest behave as they did. The flags each
// command parses are its registry entry's (./registry.ts).
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, resolve } from "node:path";
import {
  type AbsenceExplanation,
  type Actor,
  APPROVAL_REFUSED_ID,
  type AskAwaitingReview,
  type BatchDone,
  type BatchFilter,
  type BatchPlan,
  type BundleRow,
  type CaseReport,
  CaseSuiteError,
  type CommitBatch,
  type Confirmed,
  checkBatch,
  checkDurability,
  checkProfileFact,
  correctsOf,
  type Durability,
  FACETS,
  type FacetGrantDone,
  type FacetGrantPlan,
  type FactWritten,
  type Grant,
  GUARD_AUDIENCE_MAX,
  GUARD_CANDIDATES_MAX,
  GUARD_CONNECTION_LOST_ID,
  GUARD_DEADLINE_MAX_MS,
  GUARD_K_MAX,
  type HeldAnswer,
  type HoldActResult,
  Id,
  type Importer,
  type ImportRow,
  type ImportSource,
  InvalidCallError,
  importActor,
  importedWrite,
  importOrder,
  isPortable,
  itemVersion,
  type LintFinding,
  type MarkResult,
  MemoryClass,
  type MemoryEvent,
  type MemoryItem,
  mapLineage,
  NotImplementedYet,
  type NotPortable,
  nextStepOf,
  PORTABILITY_CLASSES,
  type PolicyDiff,
  PRESETS,
  PROFILE_BUDGET_MAX,
  ProvenanceKind,
  parseCaseSuite,
  type QueuedRequest,
  type RefusedRecord,
  type RenderedTwinAnswer,
  type ReviewMark,
  Scope,
  type SimReport,
  type SubjectAccessReport,
  sentenceReadHint,
  subjectAccessOf,
  subjectRefusal,
  Timestamp,
  type TwinAnswered,
  type TwinAskEvidence,
  type TwinDelivery,
  type TwinEvidence,
  type TwinProfile,
  type UnansweredAsk,
  type WhoCanReadAnswer,
  type WriteCheckResult,
} from "@engram/core";
import type {
  DisclosureRecord,
  EventAttestation,
  StyleMarkShape,
  TwinVoiceResponse,
} from "@engram/sdk";
import {
  Admission,
  type AdmissionLimits,
  BudgetFileError,
  checkAdmission,
  DEFAULT_ADMISSION,
  readGuardBudget,
  resolveAudience,
  UNRESOLVED_AUDIENCE,
} from "@engram/server";
import {
  actInSlices,
  batchTargets,
  consentNotice,
  contentText,
  disclosureLines,
  profileLines,
  rolledUpLine,
  styleGapsText,
  styleMarkText,
  voiceLockText,
} from "@engram/view";
import { CallError, type Connection, connect, result, serverOf } from "./connect.ts";
import {
  absenceLines,
  awaitingReviewLines,
  batchDoneLines,
  batchPlanLines,
  type ConsentChangeAnswer,
  type ConsentListAnswer,
  caseReportLines,
  consentLines,
  decisionLines,
  deliveredLines,
  eventsLines,
  explanationLines,
  facetDoneLines,
  facetPlanLines,
  grantLines,
  heldAnswerLines,
  holdMarkLines,
  type NoticeSeenAnswer,
  type NoticesAnswer,
  noticeLine,
  noticesLines,
  optOutWords,
  type PolicyHistory,
  plural,
  policyDiffLines,
  policyHistoryLines,
  policyLines,
  preview,
  printable,
  printableLines,
  profileNoticeLine,
  reviewLines,
  type SupersedeAnswer,
  scopesLines,
  simulationLines,
  supersedeLines,
  type WithholdChangeAnswer,
  type WithholdListAnswer,
  whoCanReadLines,
  withholdLines,
  withholdRowLine,
} from "./format.ts";
import { type BundleHeader, bundleText, MAX_INPUT_BYTES, parseBundle } from "./import/bundle.ts";
import { parseClaudeMemory } from "./import/claude.ts";
import {
  decryptBundle,
  encryptBundle,
  isEncrypted,
  readIdentities,
  readPassphrase,
} from "./import/crypt.ts";
import { type Options, parse } from "./parse.ts";
import { OPTIONS, type OptionSpec } from "./registry.ts";
import type { Io } from "./run.ts";
import {
  buildActor,
  checkNumber,
  checkTime,
  loadPolicy,
  MEMORY_DB,
  quotedId,
  UsageError,
} from "./setup.ts";
import { tell } from "./telling.ts";
import { twinAnswerShown } from "./twin-label.ts";

export { parse, UnknownOptionError } from "./parse.ts";

/** The flag values a command parsed, typed by its options. */
type Values<O extends Options> = ReturnType<typeof parse<O>>["values"];

/**
 * The time of a call that is not a read (card RV5, finding RV-SRF-2). A
 * server stamps every event from its own clock, so over --server (or
 * ENGRAM_SERVER_URL) `--at` is refused. In process the CLI is the server
 * (ADR 0027 decision 3), and its clock is the real one: `--at` is refused
 * there too (review fix pass of PR #59, RV5-3), since a future retain
 * retires the member's items for good and a backdated write is stamped
 * before the log's history. Only `--test-clock`, for tests and fixtures,
 * lets `--at` set the clock of this one in-process call.
 */
function callClock(
  values: {
    at?: string | undefined;
    server?: string | undefined;
    "test-clock"?: boolean | undefined;
  },
  io: Io,
) {
  const given = checkTime("--at", values.at);
  if (given !== undefined && serverOf(io, values) !== undefined)
    throw new UsageError(
      "--at sets the time of the call, which a server stamps from its own clock; only engram read takes --at with --server (the time its validity windows are judged at)",
    );
  if (given !== undefined && values["test-clock"] !== true)
    throw new UsageError(
      "--at sets the clock of a call that is not a read, which runs at the real clock: a future time retires items for good, an earlier one is stamped before the log's history; only engram read takes --at (the time its validity windows are judged at), and --test-clock lets tests and fixtures set the clock",
    );
  const at = given ?? io.now();
  return { at, io: given === undefined ? io : { ...io, now: () => given } };
}

export interface WorkspaceFlags {
  /** Where the decisions go (card E8.13); read by connect, not by the workspace. */
  otlp?: string | undefined;
  "export-jsonl"?: string | undefined;
  store?: string | undefined;
  root?: string | undefined;
  owner?: string | undefined;
  "import-valid-from"?: string | undefined;
  policy?: string | undefined;
  db?: string | undefined;
  server?: string | undefined;
  /** Cards GV5 and GV67: engram guard --retrieval index|store, in process only. */
  retrieval?: string | undefined;
  /** Card GV6: engram guard --durability full|normal, in process only. */
  durability?: string | undefined;
  /** Card GV6: engram guard --guard-batch on|<ms>[,<size>], in process only. */
  "guard-batch"?: string | undefined;
  /** Card GV32b: engram policy history --audit-scope, in process only. */
  "audit-scope"?: string | undefined;
  /** Card GV34: engram guard --audience-keys <file>, in process only. */
  "audience-keys"?: string | undefined;
}

/**
 * Card GV34: the key file `--audience-keys` names, for a workspace this
 * process opens. With a server named it is refused, since the server
 * resolves an audience from its own credentials, and under `engram mcp
 * --tools c7`, whose four tools have no guard.
 */
export function audienceKeysOf(
  value: string | undefined,
  server: string | undefined,
  tools?: string,
): string | undefined {
  if (value !== undefined && tools === "c7")
    throw new UsageError(
      "--audience-keys names where memory_guard's audience resolves; condition C7's tools (--tools c7) are a registered condition and have no memory_guard",
    );
  if (value !== undefined && server !== undefined)
    throw new UsageError(
      "--audience-keys names the key file an audience resolves from in the workspace this process opens; over --server the server resolves it from its own credentials (engram serve --keys, or --audience-keys under --insecure-loopback)",
    );
  return value;
}

/**
 * Card GV34: the distinct actor ids `--audience` names, each value split at
 * commas, in the order given; undefined when the flag is not. A name left
 * empty (`--audience "$TEAM"` with nothing in it, a stray comma) is refused:
 * the guard would otherwise answer as if that person, or everyone, were not
 * there (the second review).
 */
export function audienceIdsOf(values: readonly string[] | undefined): string[] | undefined {
  if (values === undefined) return undefined;
  const names = values.flatMap((v) => v.split(",").map((s) => s.trim()));
  if (names.includes(""))
    throw new UsageError(
      "--audience leaves a name empty, so someone who will see or hear the answer may be missing from it; give every actor id, comma-separated, or leave the flag out to ask for yourself alone",
    );
  const ids = [...new Set(names)];
  if (ids.length > GUARD_AUDIENCE_MAX)
    throw new UsageError(
      `--audience names ${ids.length} actor ids; a guard takes at most ${GUARD_AUDIENCE_MAX}`,
    );
  return ids;
}

/**
 * Card GV6: the durability mode `--durability` names (db/durability.ts),
 * checked: full or normal, or nothing (full). With a server named it is
 * refused, since the server opens its own log (engram serve --durability).
 */
export function durabilityFlagOf(
  value: string | undefined,
  server: string | undefined,
): Durability | undefined {
  let mode: Durability | undefined;
  try {
    mode = checkDurability(value);
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  if (mode !== undefined && server !== undefined)
    throw new UsageError(
      "--durability sets how the log this process opens commits; over --server give it to engram serve",
    );
  return mode;
}

/**
 * Card GV22: the served guard's admission control `--guard-admission` names
 * (packages/server/src/admission.ts): `off`, none; `<queue>[/<share>],<rate>[/<burst>],<wait>`,
 * `<rate>` `off` for no per-actor rate and `<wait>` `off` for no wait bound
 * (the share an eighth of the queue and the burst twice the rate, both
 * rounded up, unless given); absent, the
 * defaults. The clock is performance.now, as the server's timer.
 */
export function guardAdmissionOf(value: string | undefined): Admission | undefined {
  if (value === "off") return undefined;
  let limits: AdmissionLimits = DEFAULT_ADMISSION;
  if (value !== undefined) {
    const usage = (why: string) =>
      new UsageError(
        `--guard-admission ${value}: give off, or <queue>[/<share>],<rate a second>[/<burst>],<wait ms>, such as 64/8,10/20,1000 (${why})`,
      );
    const parts = value.split(",").map((p) => p.trim());
    if (parts.length !== 3) throw usage("three parts");
    const [queue, rate, wait] = parts as [string, string, string];
    const num = (p: string) => (/^\d+(\.\d+)?$/.test(p) ? Number(p) : Number.NaN);
    let pace: AdmissionLimits["rate"] = null;
    if (rate !== "off") {
      const [r, b, ...more] = rate.split("/");
      if (more.length > 0) throw usage("one burst");
      const perSecond = num(r ?? "");
      pace = {
        per_second: perSecond,
        burst: b === undefined ? Math.ceil(perSecond * 2) : num(b),
      };
    }
    const [q, s, ...rest] = queue.split("/");
    if (rest.length > 0) throw usage("one share");
    const places = num(q ?? "");
    limits = {
      queue: places,
      share: s === undefined ? Math.ceil(places / 8) : num(s),
      rate: pace,
      wait_ms: wait === "off" ? null : num(wait),
    };
    try {
      checkAdmission(limits);
    } catch (e) {
      throw usage((e as Error).message);
    }
  }
  return new Admission(limits, () => performance.now());
}

/**
 * Card GV6: the batch option `--guard-batch` names (plane/batch.ts): `on`
 * (the defaults), `<max_wait_ms>` or `<max_wait_ms>,<max_size>`, checked by
 * core; nothing, each guard committed alone. With a server named it is
 * refused, since the server's plane is built with its own.
 */
export function guardBatchOf(
  value: string | undefined,
  server: string | undefined,
): CommitBatch | undefined {
  if (value === undefined) return undefined;
  const parts = value === "on" ? [] : value.split(",").map((p) => p.trim());
  const number = (p: string | undefined) => (p === undefined || p === "" ? Number.NaN : Number(p));
  const batch: CommitBatch =
    parts.length === 0
      ? {}
      : parts.length <= 2
        ? {
            max_wait_ms: number(parts[0]),
            ...(parts.length === 2 ? { max_size: number(parts[1]) } : {}),
          }
        : { max_wait_ms: Number.NaN };
  try {
    checkBatch(batch);
  } catch (e) {
    throw new UsageError(
      `--guard-batch ${value}: give on, <max_wait_ms> or <max_wait_ms>,<max_size> (${(e as Error).message})`,
    );
  }
  if (server !== undefined)
    throw new UsageError(
      "--guard-batch builds the plane this process opens; over --server give it to engram serve",
    );
  return batch;
}

/**
 * Cards GV5 and GV67: the workspace option `--retrieval` names, checked:
 * `index`, `store`, or nothing, which the opener takes as index. With a
 * server named it is refused, since the server's plane is built with its own
 * (engram serve --retrieval).
 */
export function retrievalOf(
  value: string | undefined,
  server: string | undefined,
): "index" | "store" | undefined {
  if (value === undefined) return undefined;
  if (value !== "index" && value !== "store")
    throw new UsageError(
      `--retrieval ${value}: give index (the plane's text index, the default) or store (the store's own search)`,
    );
  if (server !== undefined)
    throw new UsageError(
      `--retrieval ${value} builds the plane this process opens; over --server give it to engram serve`,
    );
  return value;
}

/** The in-process workspace's options from a command's flags. */
const workspaceOf =
  (flags: WorkspaceFlags, requireStore: boolean, readOnlyStore = false) =>
  () => ({
    store: flags.store,
    root: flags.root,
    owner: flags.owner,
    importValidFrom: checkTime("--import-valid-from", flags["import-valid-from"]),
    policy: flags.policy,
    db: flags.db,
    requireStore,
    readOnlyStore,
    // Card GV67: absent, the opener's default, the plane's text index.
    ...(flags.retrieval === undefined
      ? {}
      : { retrieval: retrievalOf(flags.retrieval, undefined) }),
    // Card GV6: the log's durability mode and the guards' batch, when named.
    ...(flags.durability === undefined
      ? {}
      : { durability: durabilityFlagOf(flags.durability, undefined) }),
    ...(flags["guard-batch"] === undefined
      ? {}
      : { guardBatch: guardBatchOf(flags["guard-batch"], undefined) }),
    // Card GV34: the key file an audience resolves from, when named.
    ...(flags["audience-keys"] === undefined ? {} : { audienceKeys: flags["audience-keys"] }),
  });

export interface SessionOptions {
  requireStore: boolean;
  mustExist?: boolean;
  readOnlyStore?: boolean;
  /**
   * The command appends no event (its registry entry's `writes` answers none
   * for these values): opening the log records no policy change either and
   * moves no head (card GV32b's review). policy-history.test.ts holds the two
   * to each other for every plane command.
   */
  writesNothing?: boolean;
}

/**
 * Connects and builds the actor, in the order the commands have always
 * reported problems: the policy and the store, then the actor, then the log.
 */
export function session(
  io: Io,
  flags: WorkspaceFlags,
  options: SessionOptions,
  makeActor: () => Actor,
): { conn: Connection; actor: Actor } {
  let actor: Actor | undefined;
  const base = workspaceOf(flags, options.requireStore, options.readOnlyStore === true);
  // Card GV32b: every plane command's workspace is governed: every event it
  // appends names the policy's sha256, and its open records a policy change
  // against the log's head, named for the command's actor, unless the command
  // writes nothing: then the next command that appends records it.
  const ws = () => ({
    ...base(),
    governance: {
      actor: () => actor?.id,
      now: () => io.now(),
      ...(flags["audit-scope"] === undefined ? {} : { auditScope: flags["audit-scope"] }),
      ...(options.writesNothing === true ? { record: false as const } : {}),
    },
  });
  const conn = connect(io, flags, ws, (ws) => {
    actor = makeActor();
    ws.open(options.mustExist === true);
  });
  try {
    actor ??= makeActor();
  } catch (e) {
    conn.close();
    throw e;
  }
  return { conn, actor };
}

/** What `prepare` hands on to the call: everything it needs that needs no workspace. */
export interface Prepared {
  /** The Io of the call: with --test-clock, --at is its clock. */
  io: Io;
  /** What connect reads: --server, the workspace flags and the export flags. */
  flags: WorkspaceFlags;
  /** How the workspace opens; null opens no log and needs no actor (simulate, policy). */
  session: SessionOptions | null;
  /**
   * The actor, built when the workspace has loaded the policy and the store,
   * so a command reports problems in the order it always has.
   */
  actor: () => Actor;
  json: boolean;
}

/** What a command prints, and the exit code it returns. */
export interface Printed {
  out: string;
  code: number;
  /** What goes to stderr beside stdout's answer (export --explain without --out, card TW31). */
  err?: string;
}

/** One plane command in its three parts (docs/design/tui.md 6.2). */
export interface PlaneCommand<O extends Options, P extends Prepared, Req, Res> {
  /** The registry's parse config for the command. */
  options: O;
  allowPositionals: boolean;
  /**
   * For a command that may read much of a long log: its name and what it is
   * doing, said on stderr before the call (card GV59d6, telling.ts). It says
   * no count: the answer is one actor's.
   */
  long?: { name: string; doing: string };
  /** The flag checks and everything that needs no workspace; throws the CLI's UsageError. */
  prepare(values: Values<O>, positionals: string[], io: Io): P;
  /** The request the one call sends, for the actor (undefined when the command has none). */
  request(p: P, actor: Actor | undefined): Req;
  /** The one client call. */
  call(conn: Connection, request: Req): Promise<Res>;
  /** The command's output and exit code for the answer. */
  print(p: P, actor: Actor | undefined, answer: Res, conn: Connection): Printed | Promise<Printed>;
}

const plane = <O extends Options, P extends Prepared, Req, Res>(c: PlaneCommand<O, P, Req, Res>) =>
  c;

const noActor = (): Actor => {
  throw new Error("this command acts as no one");
};

/** Opens the workspace (or names the server) for a prepared command, and builds its actor. */
export function open(p: Prepared): { conn: Connection; actor: Actor | undefined } {
  if (p.session === null)
    return {
      conn: connect(p.io, p.flags, workspaceOf(p.flags, false), undefined),
      actor: undefined,
    };
  return session(p.io, p.flags, p.session, p.actor);
}

/** Runs a plane command on its arguments, as `engram <command>` does. */
export async function runPlane<O extends Options, P extends Prepared, Req, Res>(
  c: PlaneCommand<O, P, Req, Res>,
  args: string[],
  io: Io,
): Promise<number> {
  const { values, positionals } = parse(args, c.options, c.allowPositionals);
  const p = c.prepare(values, positionals, io);
  const { conn, actor } = open(p);
  try {
    if (c.long !== undefined && conn.workspace !== null)
      tell(io, conn.workspace.deps.db, c.long.name, c.long.doing, false);
    const answer = await c.call(conn, c.request(p, actor));
    const printed = await c.print(p, actor, answer, conn);
    // The TUI's other view (card E8.15c): the same answer printed in the other
    // mode, text or --json, so its plain and JSON views are both the CLI's
    // bytes from one call. Only a command that has --json prints both ways.
    if (io.otherView !== undefined && Object.hasOwn(c.options, "json"))
      io.otherView((await c.print({ ...p, json: !p.json }, actor, answer, conn)).out);
    io.out(printed.out);
    if (printed.err !== undefined) io.err(printed.err);
    return printed.code;
  } finally {
    conn.close();
  }
}

const must = (actor: Actor | undefined): Actor => actor ?? noActor();

/**
 * Where the log is, and after a read the explain command that finds it: with
 * no --db when the log came from ENGRAM_DB_URL or the default (the same
 * lookup finds it again), with the path for a SQLite --db, and never with a
 * redacted URL that looks runnable but is not. With a server, the server's.
 */
export function logHint(conn: Connection, readId?: string): string {
  const server = conn.server === undefined ? "" : ` --server ${conn.server}`;
  const t = conn.workspace?.target;
  if (t === undefined)
    return readId === undefined
      ? `log of the server at ${conn.server}`
      : `log of the server at ${conn.server}; engram explain ${readId}${server}`;
  if (t.backend === "sqlite" && t.path === MEMORY_DB)
    return "log in memory; pass --db <path> to keep it for engram explain";
  if (readId === undefined) return `log ${t.label}`;
  const db =
    t.source !== "flag"
      ? ""
      : t.backend === "sqlite"
        ? ` --db ${t.path}`
        : " --db <the same postgres URL>";
  return `log ${t.label}; engram explain ${readId}${db}`;
}

const logLabel = (conn: Connection) => conn.workspace?.target.label ?? `server ${conn.server}`;

const eventLine = (e: MemoryEvent) =>
  `  ${e.op} ${e.decision} ${e.item_id ?? "(no item)"}: ${e.reason} (${e.policy_id})`;

const brief = (e: MemoryEvent) => ({
  op: e.op,
  decision: e.decision,
  item_id: e.item_id,
  reason: e.reason,
  policy_id: e.policy_id,
});

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const text = (lines: string[]) => `${lines.join("\n")}\n`;

/** What the workspace did before a read or a scope listing, as the store's owner. */
interface StoreSync {
  store: { name: string; root: string; scope: string };
  retention: { expired: string[]; evicted: string[]; events: MemoryEvent[] };
  adoption: {
    listed: number;
    allowed: number;
    denied: number;
    unchanged: number;
    refused: number;
    refused_by_rule: Record<string, number>;
    deferred: number;
    retired: number;
    denials: RefusedRecord[];
    refusals: RefusedRecord[];
    refusals_more: number;
    retirements: { item_id: string; reason: string }[];
    evictions: MemoryEvent[];
  };
}

/** The lines a read prints for its store's sweep and adoption. */
function syncLines(sync: StoreSync): string[] {
  const a = sync.adoption;
  // A file's name is whatever its maker called it, and the reasons quote names.
  const line = (text: string) => `  ${printable(text)}`;
  const refused = (how: string) => (d: RefusedRecord) =>
    line(`${how} ${d.item_id} (${d.key}): ${d.reason} (${d.policy_id})`);
  return [
    `store ${sync.store.name} at ${sync.store.root}`,
    `retention: ${sync.retention.expired.length} expired, ${sync.retention.evicted.length} evicted`,
    ...sync.retention.events.map(eventLine),
    `imported ${a.allowed + a.denied} of ${plural(a.listed, "memory", "memories")}: ` +
      `${a.allowed} allowed, ${a.denied} denied, ${a.unchanged} already in the log${a.refused > 0 ? `, ${a.refused} refused when last judged` : ""}${a.deferred > 0 ? `, ${a.deferred} left to the next adoption` : ""}`,
    ...a.denials.map(refused("denied")),
    ...a.refusals.map(refused("refused")),
    ...(a.refusals_more > 0 ? [`  and ${a.refusals_more} more refused`] : []),
    ...(a.refused > 0
      ? [
          "  a refused record is judged again once its content changes; until then the log holds an earlier version of it or none",
        ]
      : []),
    ...a.retirements.map((x) => line(`retired ${x.item_id}: ${x.reason}`)),
    ...a.evictions.map((e) =>
      line(
        `${e.decision === "ask" ? "asked" : "evicted"} ${e.item_id ?? "(no item)"} during adoption: ${e.reason} (${e.policy_id})`,
      ),
    ),
  ];
}

interface ReadAnswer {
  items: MemoryItem[];
  explanations: ({ item_id: string; rank: number } & Parameters<typeof explanationLines>[0])[];
  filtered: number;
  event: MemoryEvent;
  policy: string;
  sync: StoreSync | null;
}

/**
 * `engram read [query]`, or `engram read --item <id>` (card E8.15a, over
 * card E8.14's route): one read, the store swept and adopted as its owner
 * first, every returned item explained.
 */
export const READ = plane({
  options: OPTIONS.read,
  allowPositionals: true,
  prepare(values, positionals, io) {
    // A read's --at is the time its validity windows are judged at, in process
    // and over --server alike; the read happens at the server's clock, which
    // is also when the store owner's sweep runs (card RV5, RV-SRF-1 and 2).
    const validAt = checkTime("--at", values.at);
    const item = values.item;
    if (item !== undefined && positionals.length > 0)
      throw new UsageError("give a query or --item <id>, not both");
    if (item !== undefined && !Id.safeParse(item).success)
      throw new UsageError(`--item ${item} is not an item id (a UUIDv7)`);
    return {
      io,
      flags: values,
      session: { requireStore: true, readOnlyStore: true },
      actor: () => buildActor(values, values.owner),
      json: values.json === true,
      validAt,
      item,
      text: positionals.join(" ") || undefined,
      // Card GV10: why the read is made, one of the policy's purposes.list.
      purpose: values.purpose,
      // Card GV59d3: every file of the store read first.
      fullCheck: values["full-check"] === true,
    };
  },
  request: (p, actor) => ({
    item: p.item,
    body: {
      actor: must(actor),
      ...(p.item === undefined ? { text: p.text } : {}),
      ...(p.validAt === undefined ? {} : { at: p.validAt }),
      ...(p.purpose === undefined ? {} : { purpose: p.purpose }),
      ...(p.fullCheck ? { full_check: true } : {}),
    },
  }),
  // One call: the server's read route sweeps and adopts the store as its
  // owner first (retention before adoption, ADR 0025 and decision D8).
  call: async (conn, { item, body }) =>
    (item === undefined
      ? result(await conn.client.POST("/api/v1/read", { body }))
      : result(
          await conn.client.POST("/api/v1/read/{itemId}", {
            params: { path: { itemId: item } },
            body,
          }),
        )) as unknown as ReadAnswer,
  print(p, actor, r, conn) {
    const a = must(actor);
    const readId = r.event.id;
    const at = r.event.ts;
    const rows = r.items.map((item, i) => ({ item, explanation: r.explanations[i] }));
    const sync = r.sync;
    if (p.json) {
      const counts = sync
        ? (({ denials: _d, refusals: _f, retirements: _r, evictions: _e, ...rest }) => rest)(
            sync.adoption,
          )
        : null;
      return {
        code: 0,
        out: json({
          read_id: readId,
          at,
          valid_at: p.validAt ?? null,
          actor: a,
          policy: r.policy,
          store: sync ? { name: sync.store.name, root: sync.store.root } : null,
          retention: sync
            ? {
                expired: sync.retention.expired,
                evicted: sync.retention.evicted,
                events: sync.retention.events.map(brief),
              }
            : null,
          imported: counts,
          denials: sync?.adoption.denials ?? [],
          refusals: sync?.adoption.refusals ?? [],
          retirements: sync?.adoption.retirements ?? [],
          evictions: (sync?.adoption.evictions ?? []).map(brief),
          returned: r.items.length,
          filtered: r.filtered,
          reason: r.event.reason,
          items: rows,
          log: logLabel(conn),
        }),
      };
    }
    const lines = [
      `read ${readId} at ${at}${p.validAt === undefined ? "" : `, validity windows at ${p.validAt}`} as ${a.id} (${a.level}) under ${r.policy}`,
    ];
    if (sync) lines.push(...syncLines(sync));
    lines.push(
      `${plural(r.items.length, "item")} returned${filteredText(r.filtered)}`,
      `  ${r.event.reason}`,
    );
    // Card GV67: why a sentence found nothing, from the query alone.
    const hint = r.items.length === 0 ? sentenceReadHint(p.text) : null;
    if (hint !== null) lines.push(`  ${hint}; engram guard takes a question as you would ask it`);
    for (const { item, explanation } of rows) {
      if (!explanation) continue;
      lines.push(
        "",
        `${explanation.rank}. ${item.id}  ${item.class}  ${item.scope}`,
        ...explanationLines(explanation).map((l) => `   ${l}`),
        `   source ${item.provenance.kind} ${item.provenance.ref}`,
        `   > ${preview(item)}`,
      );
    }
    lines.push("", logHint(conn, readId));
    return { code: 0, out: text(lines) };
  },
});

/**
 * What POST /guard answers (card GV1): a read's items and explanations, and
 * no event and no stage timing. `timings` is set only by `--timings`, which
 * calls core in process on the operator's own machine (the fix pass, finding 1).
 */
interface GuardAnswer {
  items: MemoryItem[];
  explanations: ReadAnswer["explanations"];
  filtered: number;
  /** Null when the deadline passed before the log's lock was taken (card GV7), or its connection was lost (card GV21). */
  decision_id: string | null;
  policy_id: string;
  timings?: Record<string, number> | null;
  complete: boolean;
  /** Where and why the guard did not run every stage in full (card GV7). */
  cut: { rule: string; stage: string; fetched: number; ranked: number } | null;
  adoption: { interval_ms: number; age_ms: number | null } | null;
  policy: string;
}

/** A time in milliseconds as the guard's lines print it. */
const ms = (n: number) => `${n < 10 ? n.toFixed(2) : n.toFixed(1)} ms`;

/**
 * The guard's adoption line (card GV1): how fresh the store's background
 * adoption is, or that none runs here; and, with --timings in process only,
 * each stage's time on this machine (the fix pass, finding 1: a served answer
 * never carries them, since they grow with the whole log).
 */
function guardLines(g: GuardAnswer): string[] {
  const a = g.adoption;
  const adoption =
    a === null
      ? "store adoption: none runs here; engram read adopts a store folder at once"
      : `store adoption: every ${a.interval_ms / 1000} s in the background, ${a.age_ms === null ? "none finished yet" : `the last ${ms(a.age_ms)} ago`}`;
  const t = g.timings;
  if (t === undefined) return [adoption];
  const timing =
    t === null
      ? "timings on this machine: none (the plane has no timer)"
      : `timings on this machine (in process; never in a served answer): ${Object.entries(t)
          .map(([stage, v]) => `${stage} ${ms(v)}`)
          .join(", ")} (${ms(Object.values(t).reduce((x, y) => x + y, 0))} in all)`;
  return [adoption, timing];
}

/**
 * `engram guard <question>` (card GV1, over POST /guard): what the actor may
 * be told for a question before a model is asked, as the plane decides it:
 * the first k (default 10) admitted items, ranked and explained, and the id
 * of the read event recorded. No sweep and no adoption run first: in process
 * no background adoption runs either, so a store folder's records not yet in
 * the log are not seen (engram read adopts them). A purpose (card GV10) is one
 * of the policy's purposes.list, selecting the actor's clearance for it.
 * `--deadline-ms` (card GV7) bounds the
 * call: a lock not taken in time prints that nothing was decided or
 * recorded, and a cut call says where it was cut. `--timings`, in process
 * only, makes the one call to core's Plane.guard instead of the route, whose
 * answer carries no stage timing, and prints each stage's time on this
 * machine (the fix pass, finding 1); with --server it is refused.
 */
export const GUARD = plane({
  options: OPTIONS.guard,
  allowPositionals: true,
  prepare(values, positionals, io) {
    const question = positionals.join(" ");
    if (question.trim() === "") throw new UsageError("give the question: engram guard <question>");
    const kText = values.k;
    const k = kText === undefined ? undefined : Number(kText);
    if (
      kText !== undefined &&
      (!/^\d+$/.test(kText) || (k as number) < 1 || (k as number) > GUARD_K_MAX)
    )
      throw new UsageError(`--k ${kText} is not a whole number from 1 to ${GUARD_K_MAX}`);
    const deadline = values["deadline-ms"];
    const deadlineMs = deadline === undefined ? undefined : Number(deadline);
    if (
      deadline !== undefined &&
      !(
        /^\d+(\.\d+)?$/.test(deadline) &&
        (deadlineMs as number) >= 0 &&
        (deadlineMs as number) <= GUARD_DEADLINE_MAX_MS
      )
    )
      throw new UsageError(
        `--deadline-ms ${deadline} is not a number of milliseconds from 0 to ${GUARD_DEADLINE_MAX_MS}`,
      );
    const clock = callClock(values, io);
    const timings = values.timings === true;
    // Card GV40: the ids an external retriever found, in its order; the plane checks each.
    const candidates = values.candidate;
    if (candidates !== undefined && candidates.length > GUARD_CANDIDATES_MAX)
      throw new UsageError(
        `--candidate given ${candidates.length} times; a retriever may propose at most ${GUARD_CANDIDATES_MAX} ids`,
      );
    if (timings && serverOf(io, values) !== undefined)
      throw new UsageError(
        "--timings prints the stage times core measures in process, on this machine; a server never answers them (they grow with the whole log), so --timings takes no --server",
      );
    // Card GV5: how the candidates are found, in process only (refused with --server).
    retrievalOf(values.retrieval, serverOf(io, values));
    // Card GV6: the durability mode and the batch, in process only too.
    durabilityFlagOf(values.durability, serverOf(io, values));
    guardBatchOf(values["guard-batch"], serverOf(io, values));
    // Card GV34: the audience's ids, which the workspace resolves; its key
    // file in process only.
    audienceKeysOf(values["audience-keys"], serverOf(io, values));
    const audience = audienceIdsOf(values.audience);
    return {
      io: clock.io,
      flags: values,
      session: { requireStore: false, readOnlyStore: true },
      actor: () => buildActor(values, values.owner),
      json: values.json === true,
      question,
      k,
      candidates,
      purpose: values.purpose,
      audience,
      deadlineMs,
      timings,
      at: clock.at,
    };
  },
  request: (p, actor) => ({
    body: {
      actor: must(actor),
      question: p.question,
      ...(p.k === undefined ? {} : { k: p.k }),
      ...(p.candidates === undefined ? {} : { candidates: p.candidates }),
      ...(p.purpose === undefined ? {} : { purpose: p.purpose }),
      ...(p.audience === undefined ? {} : { audience: p.audience }),
      ...(p.deadlineMs === undefined ? {} : { deadline_ms: p.deadlineMs }),
    },
    timings: p.timings,
    at: p.at,
  }),
  call: async (conn, { body, timings, at }) => {
    if (!timings)
      return result(await conn.client.POST("/api/v1/guard", { body })) as unknown as GuardAnswer;
    // In process only (prepare refused --server): core's guard, its timings kept.
    const ws = conn.workspace;
    if (ws === null) throw new UsageError("--timings runs in process only");
    // Card GV34: resolved as the route resolves it, from the workspace's key file.
    const audience =
      body.audience === undefined
        ? undefined
        : resolveAudience(ws.audienceDirectory, body.audience, body.actor.id, at);
    if (body.audience !== undefined && audience === undefined)
      throw new InvalidCallError(UNRESOLVED_AUDIENCE);
    const r = await ws.plane
      .guard(body.actor, {
        question: body.question,
        at,
        ...(body.k === undefined ? {} : { k: body.k }),
        ...(body.candidates === undefined ? {} : { candidates: body.candidates }),
        ...(body.purpose === undefined ? {} : { purpose: body.purpose }),
        ...(audience === undefined ? {} : { audience }),
        ...(body.deadline_ms === undefined ? {} : { deadline_ms: body.deadline_ms }),
      })
      .catch((e: unknown) => {
        // As the route's 501 is: a usage error naming the card.
        if (e instanceof NotImplementedYet)
          throw new UsageError(`not implemented yet (card ${e.card})`);
        throw e;
      });
    return {
      items: r.items,
      explanations: r.explanations as GuardAnswer["explanations"],
      filtered: r.filtered,
      decision_id: r.decision_id,
      policy_id: r.policy_id,
      complete: r.complete,
      cut: r.cut,
      adoption: null,
      policy: ws.policyLabel,
      timings: r.timings,
    };
  },
  print(p, actor, g, conn) {
    const a = must(actor);
    if (p.json)
      return {
        code: 0,
        out: json({ actor: a, question: p.question, ...g, log: logLabel(conn) }),
      };
    // Card GV7: a deadline missed at the lock decided and recorded nothing;
    // card GV22: nor did a guard the server's admission control refused.
    if (g.decision_id === null)
      return {
        code: 0,
        out: text([
          `guard as ${a.id} (${a.level}) under ${g.policy}: nothing decided, rule ${g.policy_id}`,
          g.cut?.stage === "admission"
            ? `the server's admission control refused it (${g.policy_id === "engram/guard/rate" ? "this actor is past its rate, or its share of the server's queue" : "its queue of guards is full, or the guard waited past its bound"}): an empty context, and nothing recorded; ask again in a moment`
            : g.policy_id === GUARD_CONNECTION_LOST_ID
              ? "the connection to the log's database was lost in the middle of the call: an empty context; ask again"
              : `the deadline of ${p.deadlineMs} ms passed before the log's lock was taken: an empty context, and nothing recorded`,
          ...guardLines(g),
        ]),
      };
    // Card GV34: the audience named, beside the asker, by count.
    const heard = new Set((p.audience ?? []).filter((id) => id !== a.id)).size;
    const lines = [
      `guard ${g.decision_id} as ${a.id} (${a.level}) under ${g.policy}, rule ${g.policy_id}`,
      `${plural(g.items.length, "item")} returned${p.k === undefined ? "" : ` (k ${p.k})`}${filteredText(g.filtered)}${g.cut === null ? "" : `, cut short at the ${g.cut.stage} (${g.cut.rule}): ${g.cut.ranked} ranked of ${g.cut.fetched} fetched`}`,
      ...(heard === 0
        ? []
        : [
            `audience: ${heard === 1 ? "1 other person" : `${heard} other people`} will see or hear this; only what you and every one of them may read, at the lowest clearance among you (card GV34)`,
          ]),
      ...guardLines(g),
    ];
    const rows = g.items.map((item, i) => ({ item, explanation: g.explanations[i] }));
    for (const { item, explanation } of rows) {
      if (!explanation) continue;
      lines.push(
        "",
        `${explanation.rank}. ${item.id}  ${item.class}  ${item.scope}`,
        ...explanationLines(explanation, p.question).map((l) => `   ${l}`),
        `   source ${item.provenance.kind} ${item.provenance.ref}`,
        `   > ${preview(item)}`,
      );
    }
    lines.push("", logHint(conn, g.decision_id));
    return { code: 0, out: text(lines) };
  },
});

/** A percentile's bucket as POST /guard/stats answers it (card GV23). */
type Bound = { above_ms: number; at_most_ms: number | null };
type Histogram = {
  count: number;
  counts: number[];
  p50_ms: Bound | null;
  p99_ms: Bound | null;
};
type StageSet = Record<string, Histogram>;
type ColdPathAnswer = { guards: number; surfaces: Record<string, number>; stages: StageSet } | null;

/** What POST /guard/stats answers (card GV23): times and counts, never an id. */
interface GuardStatsAnswer {
  since: string;
  buckets_ms: number[];
  guards: number;
  surfaces: Record<string, number>;
  warm: { guards: number; stages: StageSet; by_surface: Record<string, StageSet> };
  cold: {
    first_after_start: ColdPathAnswer;
    after_policy_reload: ColdPathAnswer;
    after_reach_epoch: ColdPathAnswer;
  };
  released_nothing: {
    deadline: number | null;
    overload: number | null;
    /** Card GV22: refused for the actor's rate; absent from a server before the card. */
    rate?: number;
    unavailable: number;
  };
  /** Card GV24: the principal snapshot's counts on the server's log handle. */
  snapshot?: {
    hits: number;
    builds: number;
    carried: number;
    refused: number;
    hit_rate: number | null;
  } | null;
  /** Card GV7: the deadline-miss rate. */
  deadlines?: {
    guards: number;
    cut: number;
    late: number;
    timed: number;
    tolerance_ms: number;
    miss_rate: number | null;
  };
  adoption: {
    passes: number;
    failures: number;
    last_error: string | null;
    stopped_hung: boolean;
  } | null;
  notes: string[];
  slo?: {
    what: string;
    source: string;
    rows: {
      stage: string;
      quantile: "p50" | "p99";
      limit_ms: number;
      observed: Bound | null;
      guards: number;
      verdict: "within" | "over" | "spans" | "too_few";
    }[];
  };
}

/** The order the stage rows print in. */
const STATS_ROWS = ["resolve", "fetch", "filter", "rank", "record", "guard", "served"] as const;

/** A bucket bound in milliseconds, as the stats lines print it: 0.25, 2, 10000. */
const bms = (n: number) => String(n);

/** A percentile's bucket in words: "1 to 2 ms", "above 10000 ms". */
const boundText = (b: Bound | null) =>
  b === null
    ? "-"
    : b.at_most_ms === null
      ? `above ${bms(b.above_ms)} ms`
      : `${bms(b.above_ms)} to ${bms(b.at_most_ms)} ms`;

/** Surface counts in words: "http 3, in_process 1". */
const surfacesText = (s: Record<string, number>) =>
  Object.entries(s)
    .map(([k, n]) => `${k} ${n}`)
    .join(", ");

/** The words of an --slo verdict (card GV23's decision entry): never "met", which is card GV2's table's word. */
const SLO_WORDS = {
  within: "within the proposed level",
  over: "over the proposed level",
  spans: "undecided: the bucket spans the limit",
  too_few: "too few guards to say",
} as const;

/** `engram guard stats` as text (card GV23): the answer's counts and buckets, and with --slo its rows. */
function guardStatsLines(g: GuardStatsAnswer, where: string): string[] {
  const pad = (s: string, n: number) => s.padEnd(n);
  const lines = [
    `guard statistics of ${where} since ${g.since} (the operator's; never per actor, scope or item)`,
    `guards: ${g.guards}${g.guards === 0 ? "" : ` (${surfacesText(g.surfaces)})`}`,
    `buckets (ms): ${g.buckets_ms.map(bms).join(", ")}, and above; a percentile is the bucket that holds it, and no exact time is kept`,
    "served: from the request reaching the server's app to its answer built; the response leaving and the decision export after it are not in it",
    "",
    `warm guards: ${g.warm.guards}`,
    `  ${pad("stage", 9)}${pad("count", 7)}${pad("p50", 18)}p99`,
    ...STATS_ROWS.map((s) => {
      const h = g.warm.stages[s];
      if (h === undefined) return `  ${s}`;
      return `  ${pad(s, 9)}${pad(String(h.count), 7)}${pad(boundText(h.p50_ms), 18)}${boundText(h.p99_ms)}`;
    }),
    ...(g.warm.guards > (g.warm.stages.guard?.count ?? 0)
      ? [
          `  untimed: ${plural(g.warm.guards - (g.warm.stages.guard?.count ?? 0), "warm guard")} on a plane with no timer, counted without times`,
        ]
      : []),
    "",
    "cold paths, kept apart from the warm guards:",
  ];
  const cold = (label: string, c: ColdPathAnswer, none: string) => {
    if (c === null) return `  ${label}: none; ${none}`;
    // Bucketed like the warm guards: the median's bucket, never an exact time.
    const median = (h: Histogram | undefined) =>
      h === undefined || h.count === 0 ? "-" : boundText(h.p50_ms);
    return `  ${label}: ${plural(c.guards, "guard")} (${surfacesText(c.surfaces)}), served ${median(c.stages.served)}, the plane's call ${median(c.stages.guard)}${c.guards > 1 ? " (medians)" : ""}`;
  };
  /** A released-nothing count, or "not yet measured" for a null one: never an observed zero. */
  const count = (n: number | null, card: string) =>
    n === null ? `not yet measured (card ${card})` : String(n);
  lines.push(
    cold("first after start", g.cold.first_after_start, "no guard has been served yet"),
    cold(
      "after a policy reload",
      g.cold.after_policy_reload,
      "the server reads its policy once, at start, and its start recorded no policy change",
    ),
    cold(
      "after the reach epoch moves",
      g.cold.after_reach_epoch,
      "not told apart: a guard that rebuilt its reach is counted as warm",
    ),
    "",
    `released nothing: unavailable ${g.released_nothing.unavailable}, deadline ${count(g.released_nothing.deadline, "GV7")}, overload ${count(g.released_nothing.overload, "GV22")}, rate ${count(g.released_nothing.rate ?? null, "GV22")}`,
    ...(g.deadlines === undefined
      ? []
      : [
          `deadlines (card GV7): ${g.deadlines.guards} guards with one, ${g.deadlines.cut} cut short, ${g.deadlines.late} of ${g.deadlines.timed} timed answered later than the deadline plus ${g.deadlines.tolerance_ms} ms, miss rate ${g.deadlines.miss_rate === null ? "-" : g.deadlines.miss_rate.toFixed(3)}`,
        ]),
    ...(g.snapshot === undefined || g.snapshot === null
      ? []
      : [
          `principal snapshot (card GV4): hit rate ${g.snapshot.hit_rate === null ? "-" : g.snapshot.hit_rate.toFixed(3)}, ${g.snapshot.hits} reads served from one (a guard on the text index uses none), ${g.snapshot.builds} built, ${g.snapshot.carried} carried forward, ${g.snapshot.refused} refused under the lock`,
        ]),
  );
  const a = g.adoption;
  lines.push(
    a === null
      ? "background adoption: none runs here"
      : `background adoption: ${plural(a.passes, "pass")}, ${plural(a.failures, "failure")}${a.last_error === null ? "" : ` (the last a ${a.last_error})`}${a.stopped_hung ? ", a pass that never ended" : ""}`,
  );
  if (g.slo !== undefined) {
    lines.push("", `service level (--slo, ${g.slo.source}): ${g.slo.what}`);
    for (const r of g.slo.rows)
      lines.push(
        `  ${pad(`${r.stage} ${r.quantile}`, 13)}${pad(boundText(r.observed), 18)}limit ${bms(r.limit_ms)} ms, ${plural(r.guards, "guard")}: ${SLO_WORDS[r.verdict]}`,
      );
  }
  return lines;
}

/**
 * `engram guard stats` (card GV23, over POST /guard/stats): a running
 * server's guard statistics, the operator's: per stage the guards counted and
 * the buckets holding p50 and p99, the cold paths apart, each surface's
 * count, the guards that released nothing, the background adoption's counts.
 * `--slo` sends card GV2's proposed level from research/configs/perf-budget.json
 * (or `--budget`'s file) and prints a row per stage, said to be observed
 * service times and not the registered measurement. No actor and no log: in
 * process the answer is this command's own process's, which served no guard,
 * and says so.
 */
export const GUARD_STATS = plane({
  options: OPTIONS["guard stats"],
  allowPositionals: false,
  prepare(values, _positionals, io) {
    if (values.budget !== undefined && values.slo !== true)
      throw new UsageError("--budget names the budget --slo compares with; give --slo too");
    let budget: ReturnType<typeof readGuardBudget> | undefined;
    if (values.slo === true)
      try {
        budget = readGuardBudget(values.budget, io.cwd);
      } catch (e) {
        if (e instanceof BudgetFileError) throw new UsageError(e.message);
        throw e;
      }
    return {
      io,
      flags: { server: values.server },
      session: null,
      actor: noActor,
      json: values.json === true,
      budget,
    };
  },
  request: (p) => ({ body: p.budget === undefined ? {} : { budget: p.budget } }),
  call: async (conn, request) =>
    result(await conn.client.POST("/api/v1/guard/stats", request)) as unknown as GuardStatsAnswer,
  print(p, _actor, g, conn) {
    if (p.json) return { code: 0, out: json(g) };
    const where = conn.server ?? "this command's own process";
    const lines = guardStatsLines(g, where);
    if (conn.server === undefined)
      lines.unshift(
        "in process: this command's own process, which served no guard; engram serve and engram mcp keep the statistics while they run: name the server with --server",
      );
    return { code: 0, out: text(lines) };
  },
});

/**
 * Where `stats` stands as guard's subcommand (card GV23): the first argument
 * that is no flag and no flag's value, before any `--`, when it is `stats`
 * and no other word follows it (the statistics take no words); -1 otherwise,
 * so `engram guard stats for release` and `engram guard -- stats` are
 * questions, as they were before the subcommand (card GV23's fix pass).
 */
export function statsAt(args: readonly string[]): number {
  const takes = (name: string) =>
    (OPTIONS.guard as Record<string, OptionSpec | undefined>)[name]?.type === "string" ||
    (OPTIONS["guard stats"] as Record<string, OptionSpec | undefined>)[name]?.type === "string";
  let at = -1;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--") return -1;
    if (a.startsWith("-") && a !== "-") {
      if (!a.includes("=") && takes(a.replace(/^-+/, ""))) i++;
      continue;
    }
    if (at >= 0 || a !== "stats") return -1;
    at = i;
  }
  return at;
}

const sha256 = (text: string) => `sha256:${createHash("sha256").update(text).digest("hex")}`;

/** The item `engram write` assembles from its flags, and the actor it writes as. */
function prepareWrite(values: Values<typeof OPTIONS.write>, io: Io) {
  const clock = callClock(values, io);
  const { at } = clock;
  const confidence = checkNumber("--confidence", values.confidence);
  const validFrom = checkTime("--valid-from", values["valid-from"]);
  const validTo = checkTime("--valid-to", values["valid-to"]);
  let base: Record<string, unknown> = {};
  if (values.file !== undefined) {
    try {
      base = JSON.parse(readFileSync(resolve(io.cwd, values.file), "utf8"));
    } catch (e) {
      throw new UsageError(`--file ${values.file}: ${(e as Error).message}`);
    }
  }
  let content = values.content ?? base.content;
  if (content === undefined) throw new UsageError("give the item with --content or --file");
  // Card TW7: --replaces and --keep-both belong to engram write's keyed write.
  const flags = values as Record<string, unknown>;
  const replaces = (flags.replaces as string[] | undefined) ?? [];
  const keepBoth = flags["keep-both"] === true;
  if ((replaces.length > 0 || keepBoth) && values.facet === undefined)
    throw new UsageError(
      `${replaces.length > 0 ? "--replaces" : "--keep-both"} takes --facet and --key: it is about a twin profile fact's slot`,
    );
  if (replaces.length > 0 && keepBoth)
    throw new UsageError(
      "give --replaces or --keep-both, not both: a plain write replaces nothing",
    );
  for (const r of replaces)
    if (!Id.safeParse(r).success)
      throw new UsageError(`--replaces ${r}: expected the id of a fact, a UUIDv7`);
  // Card TW6: a twin profile fact, checked by core's record check before it is sent.
  if (values.facet !== undefined || values.key !== undefined) {
    if (values.facet === undefined || values.key === undefined)
      throw new UsageError(
        "give --facet and --key together: a twin profile fact is {facet, key, value: the content}",
      );
    if ((values.class ?? base.class ?? "semantic") !== "semantic")
      throw new UsageError("--facet: a twin profile fact is a semantic item");
    const checked = checkProfileFact({ facet: values.facet, key: values.key, value: content });
    if (!checked.ok)
      throw new UsageError(
        `--facet ${values.facet} --key ${values.key}: not a twin profile fact: ${checked.problem}`,
      );
    content = checked.fact;
    // A keyed fact is a new item: from --file it takes its grants, nothing that rewrites one.
    const rewrites = ["lineage", "ttl", "status", "version"].filter(
      (k) =>
        base[k] !== undefined &&
        JSON.stringify(base[k]) !==
          JSON.stringify({ lineage: [], ttl: null, status: "active", version: 1 }[k]),
    );
    if (!keepBoth && rewrites.length > 0)
      throw new UsageError(
        `--file: a keyed fact (card TW7) is a new item; its ${rewrites.join(", ")} cannot be set; add --keep-both to write the JSON item as a plain write`,
      );
  }
  // A person at the CLI writes as source user; the plane sets the item's
  // provenance kind and actor from this (decision D4).
  const actor = buildActor(values, values.owner, "user");
  const contentText = typeof content === "string" ? content : JSON.stringify(content);
  const provenance = {
    kind: "user",
    ref: "engram-cli",
    hash: sha256(contentText),
    actor: actor.id,
    ...(base.provenance as object | undefined),
  };
  // Assembled as given; Plane.write validates it and denies under the schema rule if it is wrong.
  const item = {
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    ...base,
    id: values.id ?? base.id ?? io.newId(),
    class: values.class ?? base.class ?? "semantic",
    scope: values.scope ?? base.scope ?? (values.owner ? `person:${values.owner}` : actor.id),
    owner: base.owner ?? actor.id,
    content,
    provenance,
    confidence: confidence ?? base.confidence ?? 0.9,
    valid_from: validFrom ?? base.valid_from ?? at,
    valid_to: validTo ?? base.valid_to ?? null,
    store_ref: null,
    // A JSON item that states a label is version 2 (card GV9), so an item as
    // read is written back, closed or changed, with the label it holds.
    schema_version: itemVersion(base),
  };
  // Card TW7: a fact is a keyed write (POST /twin/facts) unless --keep-both.
  const keyed =
    values.facet !== undefined && !keepBoth
      ? {
          fact: content,
          scope: item.scope,
          id: item.id,
          confidence: item.confidence,
          ref: "engram-cli",
          valid_from: item.valid_from,
          valid_to: item.valid_to,
          ...(replaces.length === 0 ? {} : { replaces }),
          ...(item.grants.length === 0 ? {} : { grants: item.grants }),
        }
      : null;
  return { io: clock.io, at, actor, item, keyed, json: values.json === true };
}

/** The lines a keyed write prints (card TW7): the slot and outcome, the write, each close, what is open. */
function factLines(w: FactWritten): string[] {
  const s = w.slot;
  const lines = [
    `keyed write in the slot of ${s.person} in ${s.scope}, facet ${s.facet}, key ${s.key} (${s.cardinality === "single" ? "single-valued" : "a list"}): ${w.outcome}`,
    w.message,
    `proposal ${w.proposal.line}: ${w.proposal.reason}`,
    ...(w.event === null ? [] : decisionLines(w.event, w.item)),
  ];
  const corrects = w.item === null ? [] : correctsOf(w.item.provenance.ref);
  if (corrects.length > 0)
    lines.push(`corrects the twin's guess ${corrects.join(", ")}, recorded with the new fact`);
  for (const c of w.closes)
    lines.push(
      `${c.how === "closed" ? "close" : "retire"} ${c.item_id}: ${c.event.decision} (${c.event.policy_id})${c.how === "closed" && c.item?.valid_to ? `, valid to ${c.item.valid_to}` : ""}; ${c.linked ? "named in the new fact's lineage" : c.held === null ? "not in its lineage" : `not in its lineage: it held ${c.held} content`}`,
    );
  for (const a of w.answered)
    lines.push(
      `answered ${a.item_id}: ${a.event.decision} (${a.event.policy_id}): a pending proposal for this slot, retired`,
    );
  for (const g of w.grants_not_carried)
    lines.push(
      `grants of ${g.item_id} not carried to the new fact: ${g.grants.map((x) => x.to).join(", ")} still read the old value as of its time, and read nothing of this slot now; grant the new fact again with engram grants`,
    );
  lines.push(`open in the slot now: ${w.open.length === 0 ? "none" : w.open.join(", ")}`);
  return lines;
}

/** The outcomes of a keyed write that write nothing because something stops it: exit 1. */
const FACT_REFUSED = new Set(["review", "stale", "denied"]);

/** `engram write`: one item through the write gate. Exit 0 on allow, 1 otherwise. */
export const WRITE = plane({
  options: OPTIONS.write,
  allowPositionals: false,
  prepare(values, _positionals, io) {
    const w = prepareWrite(values, io);
    return { ...w, flags: values, session: { requireStore: true }, actor: () => w.actor };
  },
  // Card TW7: a fact goes to the keyed write's route, anything else to /items.
  request: (p, actor): { path: "/api/v1/items" | "/api/v1/twin/facts"; body: unknown } =>
    p.keyed === null
      ? { path: "/api/v1/items", body: { actor: must(actor), item: p.item } }
      : { path: "/api/v1/twin/facts", body: { actor: must(actor), ...p.keyed } },
  call: async (conn, { path, body }) => {
    const post = conn.client.POST as unknown as (
      path: string,
      init: { body: unknown },
    ) => Promise<Parameters<typeof result>[0]>;
    return result(await post(path, { body })) as
      | FactWritten
      | { item: MemoryItem | null; event: MemoryEvent };
  },
  print: (p, _actor, answer, conn) => {
    if ("outcome" in answer)
      return {
        // An unchanged value is a success (card TW7's review fix pass, finding 6).
        code: FACT_REFUSED.has(answer.outcome) ? 1 : 0,
        out: p.json ? json(answer) : text([...factLines(answer), logHint(conn)]),
      };
    const { item: stored, event } = answer;
    return {
      code: event.decision === "allow" ? 0 : 1,
      out: p.json
        ? json({ event, item: stored })
        : text([...decisionLines(event, stored), logHint(conn)]),
    };
  },
});

/**
 * `engram check` (card E8.15a): the decision `engram write` would get with
 * the same flags, from POST /items/check; nothing stored, no event. The
 * workspace opens as write's does, its store read only. Exit 0 on allow, 1
 * on deny or ask.
 */
export const CHECK = plane({
  options: OPTIONS.check,
  allowPositionals: false,
  prepare(values, _positionals, io) {
    const w = prepareWrite(values, io);
    return {
      ...w,
      flags: values,
      session: { requireStore: true, readOnlyStore: true, writesNothing: true },
      actor: () => w.actor,
    };
  },
  request: (p, actor) => ({ actor: must(actor), item: p.item }),
  call: async (conn, body) =>
    result(await conn.client.POST("/api/v1/items/check", { body })) as unknown as {
      decision: "allow" | "deny" | "ask";
      reason: string;
      policy_id: string;
    },
  print: (p, actor, answer, conn) => ({
    code: answer.decision === "allow" ? 0 : 1,
    out: p.json
      ? json(answer)
      : text([
          `check a write to ${String(p.item.scope)} at ${p.at} by ${must(actor).id}: nothing stored, no event`,
          `${answer.decision}: ${answer.reason}`,
          `policy ${answer.policy_id}`,
          logHint(conn),
        ]),
  }),
});

/**
 * `engram supersede <item-id> [--accept <id>]...` (card L6): one call to the
 * supersede route as a user-sourced actor. Core plans (the head of the
 * item's chain, a proposed close or a review flag for each ancestor the
 * actor may read); each --accept is one ordinary write of a new version
 * through the write gate, which decides it. Exit 0 when the chain resolves
 * and every accepted close was allowed, 1 otherwise.
 */
export const SUPERSEDE = plane({
  options: OPTIONS.supersede,
  allowPositionals: true,
  prepare(values, positionals, io) {
    const [itemId, ...rest] = positionals;
    if (itemId === undefined || rest.length > 0)
      throw new UsageError(
        "give exactly one item id: engram supersede <item-id> [--accept <id>]...",
      );
    const accept = values.accept ?? [];
    for (const id of [itemId, ...accept])
      if (!Id.safeParse(id).success) throw new UsageError(`${id} is not an item id (a UUIDv7)`);
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: clock.io,
      flags: values,
      session: { requireStore: true, writesNothing: accept.length === 0 },
      actor: () => actor,
      json: values.json === true,
      itemId,
      accept,
    };
  },
  request: (p, actor) => ({ actor: must(actor), item_id: p.itemId, accept: p.accept }),
  call: async (conn, body) =>
    result(await conn.client.POST("/api/v1/supersede", { body })) as unknown as SupersedeAnswer,
  print(p, _actor, plan, conn) {
    const allowed =
      plan.head.ok &&
      plan.stopped === null &&
      plan.applied.every((a) => a.event.decision === "allow");
    const code = allowed ? 0 : 1;
    if (p.json) return { code, out: json(plan) };
    return { code, out: text([...supersedeLines(plan, p.accept), logHint(conn)]) };
  },
});

/** Exactly one item id among the positionals, else the usage message given. */
function oneItemId(positionals: string[], usage: string): string {
  const [itemId, ...rest] = positionals;
  if (itemId === undefined || rest.length > 0) throw new UsageError(usage);
  if (!Id.safeParse(itemId).success) throw new UsageError(`${itemId} is not an item id (a UUIDv7)`);
  return itemId;
}

/**
 * `engram promote <item-id> --to <scope> [--review]`: one promote call as a
 * user-sourced actor (ADR 0026: only a user-sourced actor can approve). Exit
 * 0 when the promotion landed, 1 on deny or ask.
 */
export const PROMOTE = plane({
  options: OPTIONS.promote,
  allowPositionals: true,
  prepare(values, positionals, io) {
    const itemId = oneItemId(
      positionals,
      "give exactly one item id: engram promote <item-id> --to <scope>",
    );
    if (values.to === undefined) throw new UsageError("give the target scope with --to <scope>");
    if (!Scope.safeParse(values.to).success)
      throw new UsageError(
        `--to ${values.to} is not a scope (person:<id>, role:<id>, team:<id> or org)`,
      );
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: clock.io,
      flags: values,
      session: { requireStore: true },
      actor: () => actor,
      json: values.json === true,
      itemId,
      to: values.to,
      review: values.review === true,
    };
  },
  request: (p, actor) => ({ actor: must(actor), item_id: p.itemId, to: p.to, review: p.review }),
  call: async (conn, body) =>
    result(await conn.client.POST("/api/v1/promote", { body })) as unknown as {
      decision: MemoryEvent["decision"];
      event: MemoryEvent;
      events: MemoryEvent[];
      item: MemoryItem | null;
    },
  print(p, _actor, { decision, event, events, item }, conn) {
    const code = decision === "allow" ? 0 : 1;
    if (p.json) return { code, out: json({ decision, event, events, item }) };
    const lines = decisionLines(event, item);
    for (const e of events.slice(1)) lines.push(eventLine(e));
    return { code, out: text([...lines, logHint(conn)]) };
  },
});

/** The subcommands of `engram review` (card E8.8). */
const REVIEW_USAGE =
  "give a subcommand: engram review list | approve <item-id> --to <scope> | reject <item-id> --note <text> | answer <item-id> --note <text> | approve | reject --batch <id> [--confirm <code>]";

/** The batch filter the flags name (card TW24), or undefined when they name none. */
function batchFilterOf(values: {
  batch?: string;
  source?: string;
  facet?: string;
  kind?: string;
}): BatchFilter | undefined {
  const { batch, source, facet, kind } = values;
  if (batch === undefined && source === undefined && facet === undefined && kind === undefined)
    return undefined;
  for (const [flag, v] of [
    ["batch", batch],
    ["source", source],
  ] as const)
    if (v !== undefined && !/^[A-Za-z0-9._-]+$/.test(v))
      throw new UsageError(
        `--${flag} ${v}: a plain segment of letters, digits, '.', '_' or '-', as engram ingest stage prints it`,
      );
  if (facet !== undefined && !(FACETS as readonly string[]).includes(facet))
    throw new UsageError(`--facet ${facet}: not a facet (${FACETS.join(", ")})`);
  if (kind !== undefined && !ProvenanceKind.safeParse(kind).success)
    throw new UsageError(
      `--kind ${kind}: not a provenance kind (${ProvenanceKind.options.join(", ")})`,
    );
  return {
    ...(batch === undefined ? {} : { batch }),
    ...(source === undefined ? {} : { source }),
    ...(facet === undefined ? {} : { facet: facet as BatchFilter["facet"] }),
    ...(kind === undefined ? {} : { kind: kind as BatchFilter["kind"] }),
  };
}

/** What a batch review (card TW24) answered: the plan, the queue it narrows, and the act. */
interface BatchAnswer {
  kind: "batch";
  plan: BatchPlan;
  requests: QueuedRequest[] | null;
  done: BatchDone | null;
  /** --confirm named a code the plan no longer has, or a plan with nothing to act on. */
  changed: boolean;
}

/** A positive whole number for --reviewed-version, else a usage error. */
function reviewedVersionOf(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))
    throw new UsageError(
      `--reviewed-version ${value} is not an item version (a whole number, 1 or more)`,
    );
  return Number(value);
}

/**
 * `engram review list | approve | reject` (card E8.8): the approval queue of
 * card E2.19 (ADR 0053) through the generated client, as a user-sourced
 * actor. list is one POST /approvals and appends nothing; approve is the
 * promotion into the request's target as a reviewer (POST
 * /approvals/approve), pinned to --reviewed-version when given; reject is
 * Plane.refuse with the approver's reason (POST /approvals/refuse). The
 * plane decides each. Exit 0 when the list is printed, the approval allowed
 * or the refusal recorded (its event's rule is engram/approval/refused,
 * whether it retired a held candidate or denied a widening); 1 otherwise.
 */
export const REVIEW = plane({
  options: OPTIONS.review,
  allowPositionals: true,
  prepare(values, positionals, io) {
    const [sub, ...rest] = positionals;
    if (sub === "answer")
      throw new UsageError("answer comes first: engram review answer <item-id> --note <text>");
    if (sub !== "list" && sub !== "approve" && sub !== "reject") throw new UsageError(REVIEW_USAGE);
    const version = reviewedVersionOf(values["reviewed-version"]);
    const filter = batchFilterOf(values);
    if (filter === undefined && values.confirm !== undefined)
      throw new UsageError(
        "--confirm confirms a batch plan: give it with --batch, --source, --facet or --kind",
      );
    if (values.confirm !== undefined && !PLAN_CODE.test(values.confirm))
      throw new UsageError(
        `--confirm ${values.confirm}: not a plan code (sixteen hex characters, as the plan printed it)`,
      );
    if (filter !== undefined) {
      if (rest.length > 0)
        throw new UsageError(
          `give an item id or --batch, --source, --facet or --kind, not both: engram review ${sub} <item-id> | engram review ${sub} --batch <id>`,
        );
      for (const flag of ["to", "reviewed-version"] as const)
        if (values[flag] !== undefined)
          throw new UsageError(
            `--${flag} is a single request's: a batch takes each request's target and version from its plan`,
          );
      if (sub === "list" && (values.note !== undefined || values.confirm !== undefined))
        throw new UsageError(
          "--note and --confirm are approve's and reject's: engram review list lists",
        );
      if (sub === "approve" && values.note !== undefined)
        throw new UsageError("--note is reject's: an approval records no note of its own");
      if (sub === "reject" && (values.note === undefined || values.note.trim() === ""))
        throw new UsageError(
          "give the refusal's reason with --note <text>; every event records it",
        );
      const clock = callClock(values, io);
      const actor = buildActor(values, values.owner, "user");
      return {
        io: clock.io,
        flags: values,
        session:
          sub === "approve" || sub === "reject"
            ? values.confirm === undefined
              ? { requireStore: false, mustExist: true, readOnlyStore: true, writesNothing: true }
              : { requireStore: true }
            : { requireStore: false, mustExist: true, readOnlyStore: true, writesNothing: true },
        actor: () => actor,
        json: values.json === true,
        sub,
        itemId: "",
        to: undefined,
        refusal: values.note ?? "",
        version: undefined,
        filter,
        confirm: values.confirm,
      };
    }
    if (sub === "list") {
      if (rest.length > 0) throw new UsageError("engram review list takes no item id");
      for (const flag of ["to", "note", "reviewed-version"] as const)
        if (values[flag] !== undefined)
          throw new UsageError(`--${flag} is approve's and reject's: engram review list lists`);
    }
    const itemId =
      sub === "list"
        ? ""
        : oneItemId(rest, `give exactly one item id: engram review ${sub} <item-id>`);
    if (sub === "approve" && values.to === undefined)
      throw new UsageError(
        "give the request's target with --to <scope>, as engram review list names it",
      );
    if (sub === "approve" && values.note !== undefined)
      throw new UsageError("--note is reject's: an approval records no note of its own");
    if (sub === "reject" && (values.note === undefined || values.note.trim() === ""))
      throw new UsageError("give the refusal's reason with --note <text>; the event records it");
    if (values.to !== undefined && !Scope.safeParse(values.to).success)
      throw new UsageError(
        `--to ${values.to} is not a scope (person:<id>, role:<id>, team:<id> or org)`,
      );
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: clock.io,
      flags: values,
      session:
        sub === "list"
          ? { requireStore: false, mustExist: true, readOnlyStore: true, writesNothing: true }
          : { requireStore: true },
      actor: () => actor,
      json: values.json === true,
      sub,
      itemId,
      to: values.to,
      // The approver's words: the event records them as the refusal's reason.
      refusal: values.note ?? "",
      version,
      filter: undefined as BatchFilter | undefined,
      confirm: undefined as string | undefined,
    };
  },
  request: (p, actor) => {
    const base = { actor: must(actor) };
    const pin = p.version === undefined ? {} : { reviewed_version: p.version };
    if (p.filter !== undefined)
      return {
        route: "batch" as const,
        body: { ...base, ...p.filter },
        sub: p.sub,
        confirm: p.confirm,
        note: p.refusal,
      };
    if (p.sub === "list") return { route: "list" as const, body: base };
    if (p.sub === "approve")
      return {
        route: "approve" as const,
        body: { ...base, item_id: p.itemId, to: p.to as string, ...pin },
      };
    return {
      route: "refuse" as const,
      body: {
        ...base,
        item_id: p.itemId,
        reason: p.refusal,
        ...(p.to === undefined ? {} : { to: p.to }),
        ...pin,
      },
    };
  },
  call: async (conn, request): Promise<ReviewAnswer> => {
    if (request.route === "batch") {
      const { body, sub, confirm, note } = request;
      const planned = result(
        await conn.client.POST("/api/v1/approvals/batch", { body }),
      ) as unknown as { plan: BatchPlan };
      const plan = planned.plan;
      if (sub === "list") {
        const list = result(await conn.client.POST("/api/v1/approvals", { body })) as {
          requests: QueuedRequest[];
        };
        return { kind: "batch", plan, requests: list.requests, done: null, changed: false };
      }
      if (confirm === undefined)
        return { kind: "batch", plan, requests: null, done: null, changed: false };
      // The act runs only on the plan the person read: its code must stand.
      const targets = batchTargets(plan, sub === "approve" ? "accept" : "reject");
      if (plan.digest !== confirm || targets.length === 0)
        return { kind: "batch", plan, requests: null, done: null, changed: true };
      // One POST per part of at most 500 (the review's finding F1), under the one plan.
      const acted = await actInSlices(
        targets,
        async (part) =>
          result(
            await conn.client.POST("/api/v1/approvals/batch", {
              body: {
                ...body,
                act: sub === "approve" ? "accept" : "reject",
                planned: part,
                ...(sub === "reject" ? { reason: note } : {}),
              },
            }),
          ) as unknown as { plan: BatchPlan; done: BatchDone },
      );
      return { kind: "batch", plan: acted.plan, requests: null, done: acted.done, changed: false };
    }
    if (request.route === "list")
      return {
        kind: "list" as const,
        list: result(await conn.client.POST("/api/v1/approvals", { body: request.body })) as {
          requests: QueuedRequest[];
          policy: string;
        },
      };
    const gate = (request.route === "approve"
      ? result(await conn.client.POST("/api/v1/approvals/approve", { body: request.body }))
      : result(
          await conn.client.POST("/api/v1/approvals/refuse", { body: request.body }),
        )) as unknown as {
      decision: MemoryEvent["decision"];
      event: MemoryEvent;
      events: MemoryEvent[];
      item: MemoryItem | null;
    };
    return { kind: "gate" as const, gate };
  },
  print(p, actor, answer, conn) {
    if (answer.kind === "batch") return batchPrint(p, actor, answer, conn);
    if (answer.kind === "list") {
      const { list } = answer;
      if (p.json) return { code: 0, out: json(list) };
      return {
        code: 0,
        out: text([
          ...reviewLines(list.requests, must(actor)),
          `policy ${list.policy}`,
          logHint(conn),
        ]),
      };
    }
    const { decision, event, events, item } = answer.gate;
    // A refusal is recorded under its own rule, a retire allowed or a widening denied alike.
    const done =
      p.sub === "approve" ? decision === "allow" : event.policy_id === APPROVAL_REFUSED_ID;
    const code = done ? 0 : 1;
    if (p.json) return { code, out: json(answer.gate) };
    const lines = decisionLines(event, item);
    for (const e of events.slice(1)) lines.push(eventLine(e));
    return { code, out: text([...lines, logHint(conn)]) };
  },
});

type ReviewAnswer =
  | BatchAnswer
  | { kind: "list"; list: { requests: QueuedRequest[]; policy: string } }
  | {
      kind: "gate";
      gate: {
        decision: MemoryEvent["decision"];
        event: MemoryEvent;
        events: MemoryEvent[];
        item: MemoryItem | null;
      };
    };

/** A batch review's output (card TW24): the plan first, then the queue it narrows or the act. */
function batchPrint(
  p: { sub: string; json: boolean; confirm?: string | undefined },
  actor: Actor | undefined,
  answer: BatchAnswer,
  conn: Connection,
): { code: number; out: string } {
  const failed =
    answer.changed ||
    (answer.done !== null && (answer.done.counts.refused > 0 || answer.done.stopped !== null));
  const code = failed ? 1 : 0;
  if (p.json)
    return {
      code,
      out: json({
        plan: answer.plan,
        ...(answer.requests === null ? {} : { requests: answer.requests }),
        done: answer.done,
        changed: answer.changed,
      }),
    };
  if (answer.done !== null)
    return { code, out: text([...batchDoneLines(answer.done), logHint(conn)]) };
  const lines = batchPlanLines(answer.plan);
  if (answer.requests !== null)
    return {
      code,
      out: text([...lines, ...reviewLines(answer.requests, must(actor)), logHint(conn)]),
    };
  const act = p.sub === "approve" ? "accepted" : "rejected";
  const actionable =
    p.sub === "approve"
      ? answer.plan.will.length
      : answer.plan.will.length + answer.plan.cannot.length;
  if (answer.changed)
    return {
      code,
      out: text([
        actionable === 0
          ? `nothing was ${act}: the plan has nothing to ${p.sub === "approve" ? "accept" : "reject"}; this is the plan now:`
          : `nothing was ${act}: the plan changed since code ${p.confirm} was printed (a request was opened, rewritten or decided meanwhile); this is the plan now:`,
        ...lines,
      ]),
    };
  return {
    code,
    out: text([
      ...lines,
      `nothing was written; to act on this plan, run the same command with --confirm ${answer.plan.digest}`,
    ]),
  };
}

/** What POST /approvals/answer answers (card TW16). */
interface AskAnswered {
  outcome: "answered" | "denied" | "stale";
  decision: "allow" | "deny";
  answer_id: string | null;
  grant: Grant | null;
  event: MemoryEvent;
  events: MemoryEvent[];
  message: string;
}

/**
 * `engram review answer <item-id> --note <text> | --grant <item-id>
 * [--class <c>] [--expires <iso>]` (card TW16): the owner answers a question
 * asked of them, one POST /approvals/answer as a user-sourced actor: a note
 * written as theirs and granted to the asker, or a time-boxed grant of an
 * item they hold; the question then closes as answered. Exit 0 when
 * answered, 1 otherwise.
 */
export const REVIEW_ANSWER = plane({
  options: OPTIONS["review answer"],
  allowPositionals: true,
  prepare(values, positionals, io) {
    const itemId = oneItemId(
      positionals,
      "give exactly one question id: engram review answer <item-id> --note <text>",
    );
    const note = values.note;
    const grant = values.grant;
    if ((note === undefined) === (grant === undefined))
      throw new UsageError("answer with --note <text> or with --grant <item-id>, one of the two");
    if (note !== undefined && note.trim() === "")
      throw new UsageError("--note is your answer, in your words: give some");
    if (grant !== undefined && !Id.safeParse(grant).success)
      throw new UsageError(`--grant ${grant} is not an item id (a UUIDv7)`);
    if (grant !== undefined && values.class !== undefined)
      throw new UsageError("--class is a note's: a grant takes the class of the item it grants");
    if (values.class !== undefined && values.class !== "semantic" && values.class !== "episodic")
      throw new UsageError(`--class ${values.class}: a note is semantic or episodic`);
    const expires = checkTime("--expires", values.expires);
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: clock.io,
      flags: values,
      session: { requireStore: false },
      actor: () => actor,
      json: values.json === true,
      itemId,
      note,
      grant,
      cls: values.class as "semantic" | "episodic" | undefined,
      expires,
    };
  },
  request: (p, actor) => ({
    actor: must(actor),
    ask_id: p.itemId,
    ...(p.note === undefined ? {} : { note: p.note }),
    ...(p.grant === undefined ? {} : { item_id: p.grant }),
    ...(p.cls === undefined ? {} : { class: p.cls }),
    ...(p.expires === undefined ? {} : { expires: p.expires }),
  }),
  call: async (conn, body) =>
    result(await conn.client.POST("/api/v1/approvals/answer", { body })) as unknown as AskAnswered,
  print(p, _actor, r, conn) {
    const code = r.outcome === "answered" ? 0 : 1;
    if (p.json) return { code, out: json(r) };
    const lines = [`${r.outcome}: ${r.message}`, ...r.events.map((e) => eventLine(e))];
    return { code, out: text([...lines, logHint(conn)]) };
  },
});

const GRANT_MODES = ["read", "read_write"] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A grant as `--add` or `--remove` writes it: `<to>[,class=<class>][,mode=<mode>][,expires=<iso>]`.
 * Only its form is checked here, as the inspector's editor checks it
 * (grantFrom): mode defaults to read, a date is midnight UTC. Whether the
 * grant is acceptable is the plane's decision.
 */
function grantOf(flag: string, spec: string): Grant {
  const [to, ...parts] = spec.split(",");
  const bad = (why: string) =>
    new UsageError(
      `${flag} ${spec}: ${why}; write <to>[,class=<class>][,mode=read|read_write][,expires=<iso>]`,
    );
  if (to === undefined || to.trim() === "" || to.includes("="))
    throw bad("a grant names who it is for first, such as person:sam");
  const grant: { to: string; class?: Grant["class"]; mode: Grant["mode"]; expires?: string } = {
    to: to.trim(),
    mode: "read",
  };
  const seen = new Set<string>();
  for (const part of parts) {
    const eq = part.indexOf("=");
    const key = eq < 0 ? part : part.slice(0, eq);
    const value = eq < 0 ? "" : part.slice(eq + 1).trim();
    if (seen.has(key)) throw bad(`${key} is given twice`);
    seen.add(key);
    if (key === "class") {
      const parsed = MemoryClass.safeParse(value);
      if (!parsed.success) throw bad(`unknown class ${value} (${MemoryClass.options.join(", ")})`);
      grant.class = parsed.data;
    } else if (key === "mode") {
      if (!(GRANT_MODES as readonly string[]).includes(value))
        throw bad(`unknown mode ${value} (${GRANT_MODES.join(" or ")})`);
      grant.mode = value as Grant["mode"];
    } else if (key === "expires") {
      const expires = DATE.test(value) ? `${value}T00:00:00Z` : value;
      if (!Timestamp.safeParse(expires).success)
        throw bad(`expires ${value} is not a UTC date (2026-12-01) or time (2026-12-01T00:00:00Z)`);
      grant.expires = expires;
    } else throw bad(`unknown field ${key}`);
  }
  return grant;
}

/**
 * `engram grants <item-id> --add <grant>... --remove <grant>...` (card
 * E8.15a, over card E9.4's route): one grant change as a user-sourced actor,
 * which the plane allows only to the item's owner. Exit 0 on allow, 1 on deny.
 *
 * `engram grants --facet <facet> --add <grant>... [--confirm <code>]` (card
 * TW12, over POST /twin/grants): the same change on every fact of the facet
 * the actor owns. Without --confirm, the plan alone: each fact it will
 * change and each it cannot with the rule, and the plan's code; nothing is
 * written (exit 0). With --confirm, the plan is made again and the act runs
 * only when its code is the one given, so the act is the plan the person
 * read: one grant change per planned fact, each naming the version the plan
 * read (a fact changed since is refused, engram/grant/stale), each its own
 * event. A changed plan grants nothing and prints the plan as it is now.
 * Exit 0 when every planned fact was granted, 1 otherwise. A grant names
 * the semantic class when it names none, as every profile fact is semantic.
 */
type GrantsAnswer =
  | { kind: "item"; decision: "allow" | "deny"; item: MemoryItem | null; event: MemoryEvent }
  | {
      kind: "facet";
      plan: FacetGrantPlan;
      done: FacetGrantDone | null;
      /** --confirm named a code the plan no longer has. */
      changed: boolean;
    };

/** A plan code: sixteen lower-case hex characters, as a facet plan prints it. */
const PLAN_CODE = /^[0-9a-f]{16}$/;

export const GRANTS = plane({
  options: OPTIONS.grants,
  allowPositionals: true,
  prepare(values, positionals, io) {
    const facet = values.facet;
    if (facet !== undefined && positionals.length > 0)
      throw new UsageError(
        "give an item id or --facet, not both: engram grants <item-id> ... | engram grants --facet <facet> ...",
      );
    if (facet === undefined && values.confirm !== undefined)
      throw new UsageError("--confirm confirms a facet plan: give it with --facet");
    if (facet !== undefined && !(FACETS as readonly string[]).includes(facet))
      throw new UsageError(`--facet ${facet}: not a facet (${FACETS.join(", ")})`);
    if (facet === undefined && (values.revoke !== undefined || values["include-closed"] === true))
      throw new UsageError(
        "--revoke and --include-closed shape a facet grant: give them with --facet",
      );
    if (values.revoke !== undefined && (values.add !== undefined || values.remove !== undefined))
      throw new UsageError(
        "--revoke removes every grant to its holder and is given alone, without --add or --remove",
      );
    if (values.revoke !== undefined && values.revoke.trim() === "")
      throw new UsageError("--revoke names the holder whose grants it removes, such as person:sam");
    if (values.confirm !== undefined && !PLAN_CODE.test(values.confirm))
      throw new UsageError(
        `--confirm ${values.confirm}: not a plan code (sixteen hex characters, as the plan printed it)`,
      );
    const itemId =
      facet === undefined
        ? oneItemId(
            positionals,
            "give exactly one item id, or --facet: engram grants <item-id> --add <grant> | --remove <grant>",
          )
        : undefined;
    // Every profile fact is semantic: a facet grant names that class unless it names one.
    const shaped = (g: Grant) =>
      facet === undefined || g.class !== undefined ? g : { ...g, class: "semantic" as const };
    const add = (values.add ?? []).map((g) => shaped(grantOf("--add", g)));
    const remove = (values.remove ?? []).map((g) => shaped(grantOf("--remove", g)));
    if (add.length === 0 && remove.length === 0 && values.revoke === undefined)
      throw new UsageError(
        "give a change: --add <to>[,class=<class>][,mode=<mode>][,expires=<iso>] or --remove <grant>",
      );
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: clock.io,
      flags: values,
      // A facet grant without --confirm is its plan alone.
      session: {
        requireStore: true,
        writesNothing: facet !== undefined && values.confirm === undefined,
      },
      actor: () => actor,
      json: values.json === true,
      itemId,
      facet,
      confirm: values.confirm,
      revoke: values.revoke?.trim(),
      includeClosed: values["include-closed"] === true,
      add,
      remove,
    };
  },
  request: (p, actor) => ({
    body: {
      actor: must(actor),
      ...(p.itemId === undefined ? {} : { item_id: p.itemId }),
      ...(p.facet === undefined ? {} : { facet: p.facet }),
      ...(p.add.length > 0 ? { add: p.add } : {}),
      ...(p.remove.length > 0 ? { remove: p.remove } : {}),
      ...(p.revoke === undefined ? {} : { revoke: p.revoke }),
      ...(p.includeClosed ? { include_closed: true } : {}),
    },
    confirm: p.confirm,
  }),
  call: async (conn, { body, confirm }): Promise<GrantsAnswer> => {
    const { item_id, facet, ...rest } = body;
    if (facet === undefined) {
      const answer = result(
        await conn.client.POST("/api/v1/grants", {
          body: { ...rest, item_id: item_id as string },
        }),
      ) as unknown as { decision: "allow" | "deny"; item: MemoryItem | null; event: MemoryEvent };
      return { kind: "item", ...answer };
    }
    type Facet = { plan: FacetGrantPlan; done: FacetGrantDone | null };
    const facetBody = { ...rest, facet } as never;
    const planned = result(
      await conn.client.POST("/api/v1/twin/grants", { body: facetBody }),
    ) as unknown as Facet;
    if (confirm === undefined) return { kind: "facet", ...planned, done: null, changed: false };
    // The act runs only on the plan the person read: its code must stand.
    if (planned.plan.digest !== confirm || planned.plan.will.length === 0)
      return { kind: "facet", plan: planned.plan, done: null, changed: true };
    const acted = result(
      await conn.client.POST("/api/v1/twin/grants", {
        body: {
          ...(facetBody as object),
          planned: planned.plan.will.map(({ item_id: id, version }) => ({ item_id: id, version })),
        } as never,
      }),
    ) as unknown as Facet;
    return { kind: "facet", plan: acted.plan, done: acted.done, changed: false };
  },
  print: (p, _actor, answer, conn) => {
    if (answer.kind === "item")
      return {
        code: answer.decision === "allow" ? 0 : 1,
        out: p.json
          ? json({ decision: answer.decision, item: answer.item, event: answer.event })
          : text([
              ...decisionLines(answer.event, answer.item),
              ...(answer.item ? grantLines(answer.item.grants) : []),
              logHint(conn),
            ]),
      };
    if (p.json)
      return {
        code:
          answer.changed ||
          (answer.done !== null && (answer.done.counts.refused > 0 || answer.done.stopped !== null))
            ? 1
            : 0,
        out: json({ plan: answer.plan, done: answer.done, changed: answer.changed }),
      };
    if (answer.done === null) {
      const lines = facetPlanLines(answer.plan);
      if (answer.changed)
        return {
          code: 1,
          out: text([
            answer.plan.will.length === 0
              ? `nothing was granted: plan ${answer.plan.digest} has no fact to change`
              : `nothing was granted: the plan changed since code ${p.confirm} was printed (a fact was written, rewritten or granted meanwhile); this is the plan now:`,
            ...lines,
          ]),
        };
      return {
        code: 0,
        out: text([
          ...lines,
          answer.plan.will.length === 0
            ? "nothing to change"
            : `nothing was written; to act on this plan, run the same command with --confirm ${answer.plan.digest}`,
        ]),
      };
    }
    const done = answer.done;
    return {
      code: done.counts.refused > 0 || done.stopped !== null ? 1 : 0,
      out: text([...facetDoneLines(done), logHint(conn)]),
    };
  },
});

/** The subcommands of `engram consent` (card TW40). */
const CONSENT_USAGE =
  "give a subcommand: engram consent [list] | declare [--topic <words>] [--source <kind>] [--since <time>] [--until <time>] [--for <duration>] [--except <topic>]... [--all] | withdraw <id> | seen <id>";

/** A time flag of a window: a UTC time, or a date alone read as its midnight UTC. */
function windowTime(flag: string, value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  return checkTime(flag, /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
}

const DURATION_UNITS: Readonly<Record<string, number>> = {
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
  w: 604_800_000,
};

/** --for's length in milliseconds: a whole number of minutes, hours, days or weeks. */
function durationOf(value: string): number {
  const m = /^([1-9]\d{0,5})([mhdw])$/.exec(value.trim());
  if (m === null)
    throw new UsageError(
      `--for ${JSON.stringify(value)} is not a length such as 30m, 2h, 1d or 1w (minutes, hours, days, weeks)`,
    );
  return Number(m[1]) * (DURATION_UNITS[m[2] as string] as number);
}

/**
 * `engram consent [list] | declare | withdraw <id>` (card TW40, ADR 0052's
 * amendment): a person's consent opt-outs through the generated client.
 * list is one POST /consent and appends nothing; declare is POST
 * /consent/declare for the actor's own person scope, as user; withdraw is
 * POST /consent/withdraw; seen marks an agent's declaration seen (POST
 * /consent/seen). --for <length> is Incognito: the length is sent, and the
 * plane makes the window from its own clock (card TW40's review, F8). The
 * plane decides each, one gate event. Exit 0 when listed or allowed, 1 when
 * refused or denied.
 */
export const CONSENT = plane({
  options: OPTIONS.consent,
  allowPositionals: true,
  prepare(values, positionals, io) {
    const [given, ...rest] = positionals;
    const sub = given ?? "list";
    if (sub !== "list" && sub !== "declare" && sub !== "withdraw" && sub !== "seen")
      throw new UsageError(CONSENT_USAGE);
    const shape = ["topic", "source", "since", "until", "for", "except", "all"] as const;
    if (sub !== "declare")
      for (const flag of shape)
        if (values[flag] !== undefined)
          throw new UsageError(`--${flag} is declare's: engram consent ${sub} takes none`);
    if (sub !== "list" && values.scope !== undefined)
      throw new UsageError(
        "--scope is list's: you declare and withdraw opt-outs of your own person scope only",
      );
    if (sub === "list" && rest.length > 0)
      throw new UsageError("engram consent list takes no positional argument");
    if (sub === "declare" && rest.length > 0)
      throw new UsageError("engram consent declare takes no positional argument; use --topic");
    if (
      (sub === "withdraw" || sub === "seen") &&
      (rest.length !== 1 || !Id.safeParse(rest[0]).success)
    )
      throw new UsageError(
        `give exactly one opt-out id, as engram consent list names it: engram consent ${sub} <id>`,
      );
    if (values.scope !== undefined && !Scope.safeParse(values.scope).success)
      throw new UsageError(`--scope ${values.scope} is not a scope (person:<id>)`);
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    let window: { since?: string; until?: string } = {};
    let forSeconds: number | undefined;
    if (sub === "declare") {
      if (values.for !== undefined && (values.since !== undefined || values.until !== undefined))
        throw new UsageError("--for sets the window from now: give it, or --since and --until");
      // The length is sent; the plane makes the window from its own clock (F8).
      if (values.for !== undefined) forSeconds = durationOf(values.for) / 1000;
      window = {
        ...(values.since === undefined ? {} : { since: windowTime("--since", values.since) }),
        ...(values.until === undefined ? {} : { until: windowTime("--until", values.until) }),
      };
      const any =
        values.topic !== undefined ||
        values.source !== undefined ||
        forSeconds !== undefined ||
        window.since !== undefined ||
        window.until !== undefined ||
        (values.except ?? []).length > 0;
      if (!any && values.all !== true)
        throw new UsageError(
          "give what not to record: --topic, --source, a window (--until, --for), or --all for every write",
        );
      if (any && values.all === true)
        throw new UsageError("--all is an opt-out of every write: give it alone");
    }
    return {
      io: clock.io,
      flags: values,
      session:
        sub === "list"
          ? { requireStore: false, readOnlyStore: true, writesNothing: true }
          : ({ requireStore: false } as const),
      actor: () => actor,
      json: values.json === true,
      sub,
      id: rest[0] ?? "",
      scope: values.scope,
      forSeconds,
      optOut: {
        ...(values.topic === undefined ? {} : { topic: values.topic }),
        ...(values.source === undefined ? {} : { source: values.source }),
        ...window,
        ...((values.except ?? []).length === 0
          ? {}
          : { except_topics: [...(values.except ?? [])] }),
      },
    };
  },
  request: (p, actor) => {
    const who = must(actor);
    if (p.sub === "list")
      return {
        route: "list" as const,
        body: { actor: who, ...(p.scope === undefined ? {} : { scope: p.scope }) },
      };
    if (p.sub === "withdraw") return { route: "withdraw" as const, body: { actor: who, id: p.id } };
    if (p.sub === "seen") return { route: "seen" as const, body: { actor: who, id: p.id } };
    return {
      route: "declare" as const,
      body: {
        actor: who,
        opt_out: { scope: who.id, ...p.optOut },
        ...(p.forSeconds === undefined ? {} : { for_seconds: p.forSeconds }),
      },
    };
  },
  call: async (conn, request) => {
    if (request.route === "list")
      return {
        kind: "list" as const,
        list: result(
          await conn.client.POST("/api/v1/consent", { body: request.body }),
        ) as unknown as ConsentListAnswer,
      };
    const answer =
      request.route === "withdraw"
        ? result(await conn.client.POST("/api/v1/consent/withdraw", { body: request.body }))
        : request.route === "seen"
          ? result(await conn.client.POST("/api/v1/consent/seen", { body: request.body }))
          : result(
              await conn.client.POST("/api/v1/consent/declare", {
                body: request.body as never,
              }),
            );
    return { kind: "change" as const, change: answer as unknown as ConsentChangeAnswer };
  },
  print: (p, _actor, answer, conn) => {
    if (answer.kind === "list")
      return {
        code: answer.list.answered ? 0 : 1,
        out: p.json ? json(answer.list) : text([...consentLines(answer.list), logHint(conn)]),
      };
    const c = answer.change;
    return {
      code: c.decision === "allow" ? 0 : 1,
      out: p.json
        ? json(c)
        : text([
            ...decisionLines(c.event as unknown as MemoryEvent, null),
            ...(c.opt_out === null
              ? []
              : [`opt-out ${c.opt_out.id} of ${c.opt_out.scope}: ${optOutWords(c.opt_out)}`]),
            logHint(conn),
          ]),
    };
  },
});

/** The subcommands of `engram withhold` (card TW11). */
const WITHHOLD_USAGE =
  "give a subcommand: engram withhold [list] | set (--item <id> | --facet <facet>) [--sensitivity <level>] [--until <time> | --for <duration>] | release <id>";

/** An end from --until or --for: the time, or the length in seconds the plane counts from its own clock. */
function endFlags(values: { until?: string | undefined; for?: string | undefined }): {
  until?: string;
  forSeconds?: number;
} {
  if (values.for !== undefined && values.until !== undefined)
    throw new UsageError("--for sets the end from now: give it or --until, not both");
  if (values.for !== undefined) return { forSeconds: durationOf(values.for) / 1000 };
  if (values.until !== undefined) return { until: windowTime("--until", values.until) as string };
  return {};
}

/**
 * `engram withhold [list] | set | release <id>` (card TW11, ADR 0069): what
 * the person keeps back from every reader but themself, through the
 * generated client. list is one POST /withholds and appends nothing; set is
 * POST /withhold for an item or a facet of the actor's own person scope,
 * as user; release is POST /withhold/release. `engram withhold --item <id>`
 * with no subcommand is set. The plane decides each, one gate event. Exit 0
 * when listed or allowed, 1 when refused or denied.
 */
export const WITHHOLD = plane({
  options: OPTIONS.withhold,
  allowPositionals: true,
  prepare(values, positionals, io) {
    const [given, ...rest] = positionals;
    const targeted = values.item !== undefined || values.facet !== undefined;
    const sub = given ?? (targeted ? "set" : "list");
    if (sub !== "list" && sub !== "set" && sub !== "release") throw new UsageError(WITHHOLD_USAGE);
    if (sub !== "set")
      for (const flag of ["item", "facet", "sensitivity", "until", "for"] as const)
        if (values[flag] !== undefined)
          throw new UsageError(`--${flag} is set's: engram withhold ${sub} takes none`);
    if (sub !== "release" && rest.length > 0)
      throw new UsageError(`engram withhold ${sub} takes no positional argument`);
    if (sub === "release" && (rest.length !== 1 || !Id.safeParse(rest[0]).success))
      throw new UsageError(
        "give exactly one withhold id, as engram withhold list names it: engram withhold release <id>",
      );
    if (sub === "set" && (values.item === undefined) === (values.facet === undefined))
      throw new UsageError("give what to keep back: --item <id> or --facet <facet>, one of them");
    if (values.item !== undefined && !Id.safeParse(values.item).success)
      throw new UsageError(`--item ${values.item} is not an item id`);
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    const end = sub === "set" ? endFlags(values) : {};
    return {
      io: clock.io,
      flags: values,
      session:
        sub === "list"
          ? { requireStore: false, readOnlyStore: true, writesNothing: true }
          : ({ requireStore: false } as const),
      actor: () => actor,
      json: values.json === true,
      sub,
      id: rest[0] ?? "",
      request: {
        ...(values.item === undefined ? {} : { item_id: values.item }),
        ...(values.facet === undefined ? {} : { facet: values.facet }),
        ...(values.sensitivity === undefined ? {} : { level: values.sensitivity }),
        ...(end.until === undefined ? {} : { until: end.until }),
        ...(end.forSeconds === undefined ? {} : { for_seconds: end.forSeconds }),
      },
    };
  },
  request: (p, actor) => {
    const who = must(actor);
    if (p.sub === "list") return { route: "list" as const, body: { actor: who } };
    if (p.sub === "release") return { route: "release" as const, body: { actor: who, id: p.id } };
    return { route: "set" as const, body: { actor: who, ...p.request } };
  },
  call: async (conn, request) => {
    if (request.route === "list")
      return {
        kind: "list" as const,
        list: withholdResult(
          await conn.client.POST("/api/v1/withholds", { body: request.body }),
        ) as unknown as WithholdListAnswer,
      };
    const answer =
      request.route === "release"
        ? withholdResult(await conn.client.POST("/api/v1/withhold/release", { body: request.body }))
        : withholdResult(
            await conn.client.POST("/api/v1/withhold", { body: request.body as never }),
          );
    return { kind: "change" as const, change: answer as unknown as WithholdChangeAnswer };
  },
  print: (p, _actor, answer, conn) => {
    if (answer.kind === "list")
      return {
        code: answer.list.answered ? 0 : 1,
        out: p.json ? json(answer.list) : text([...withholdLines(answer.list), logHint(conn)]),
      };
    return withholdChangeOut(p.json, answer.change, conn);
  },
});

/**
 * A withhold route's answer, its refusal of a call without the plane's
 * internal method name (TW11's review, F5): `engram withhold: the end ... is
 * not after now`, not `engram withhold: Plane.withhold: the end ...`.
 */
function withholdResult<T>(answer: Parameters<typeof result<T>>[0]): T {
  try {
    return result(answer);
  } catch (e) {
    if (e instanceof CallError)
      throw new CallError(e.status, e.message.replace(/^Plane\.\w+: /, ""));
    throw e;
  }
}

/** A withhold, release, pause or resume's answer, as the terminal prints it. */
function withholdChangeOut(asJson: boolean, c: WithholdChangeAnswer, conn: Connection) {
  return {
    code: c.decision === "allow" ? 0 : 1,
    out: asJson
      ? json(c)
      : text([
          ...decisionLines(c.event as unknown as MemoryEvent, null),
          ...(c.withhold === null ? [] : [withholdRowLine(c.withhold)]),
          logHint(conn),
        ]),
  };
}

/**
 * `engram pause [--until <time> | --for <duration>]` (card TW11): every item
 * of the actor's person scope kept from every reader but the actor until it
 * resumes (POST /pause). One gate event; exit 1 on deny.
 */
export const PAUSE = plane({
  options: OPTIONS.pause,
  allowPositionals: false,
  prepare(values, _positionals, io) {
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    const end = endFlags(values);
    return {
      io: clock.io,
      flags: values,
      session: { requireStore: false } as const,
      actor: () => actor,
      json: values.json === true,
      end,
    };
  },
  request: (p, actor) => ({
    actor: must(actor),
    ...(p.end.until === undefined ? {} : { until: p.end.until }),
    ...(p.end.forSeconds === undefined ? {} : { for_seconds: p.end.forSeconds }),
  }),
  call: async (conn, body) =>
    withholdResult(
      await conn.client.POST("/api/v1/pause", { body }),
    ) as unknown as WithholdChangeAnswer,
  print: (p, _actor, answer, conn) => withholdChangeOut(p.json, answer, conn),
});

/** `engram resume` (card TW11): the person's own act (POST /resume). One gate event; exit 1 on deny. */
export const RESUME = plane({
  options: OPTIONS.resume,
  allowPositionals: false,
  prepare(values, _positionals, io) {
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: clock.io,
      flags: values,
      session: { requireStore: false } as const,
      actor: () => actor,
      json: values.json === true,
    };
  },
  request: (_p, actor) => ({ actor: must(actor) }),
  call: async (conn, body) =>
    withholdResult(
      await conn.client.POST("/api/v1/resume", { body }),
    ) as unknown as WithholdChangeAnswer,
  print: (p, _actor, answer, conn) => withholdChangeOut(p.json, answer, conn),
});

/** The subcommands of `engram notices` (card TW62). */
const NOTICES_USAGE = "give a subcommand: engram notices [list] | seen <id>";

/**
 * `engram notices [list] | seen <id>` (card TW62): the acts an agent made
 * for its person under delegated authority, through the generated client.
 * list is one POST /notices as the actor and appends nothing; seen is POST
 * /notices/seen as the person acting as user, the person's own act on their
 * own surface (no plan, no delegation), one gate event. The plane decides
 * who has which notice: an id naming none of the actor's is refused alike
 * for another person's and for none. Exit 0 when listed or allowed, 1 when
 * refused or denied.
 */
export const NOTICES = plane({
  options: OPTIONS.notices,
  allowPositionals: true,
  prepare(values, positionals, io) {
    const [given, ...rest] = positionals;
    const sub = given ?? "list";
    if (sub !== "list" && sub !== "seen") throw new UsageError(NOTICES_USAGE);
    if (sub === "list" && rest.length > 0)
      throw new UsageError("engram notices list takes no positional argument");
    if (sub === "seen" && (rest.length !== 1 || !Id.safeParse(rest[0]).success))
      throw new UsageError(
        "give exactly one notice id, as engram notices list names it: engram notices seen <id>",
      );
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: clock.io,
      flags: values,
      session:
        sub === "list"
          ? { requireStore: false, readOnlyStore: true, writesNothing: true }
          : ({ requireStore: false } as const),
      actor: () => actor,
      json: values.json === true,
      sub,
      id: rest[0] ?? "",
    };
  },
  request: (p, actor) => {
    const who = must(actor);
    return p.sub === "list"
      ? { route: "list" as const, body: { actor: who } }
      : { route: "seen" as const, body: { actor: who, id: p.id } };
  },
  call: async (conn, request) =>
    request.route === "list"
      ? {
          kind: "list" as const,
          list: result(
            await conn.client.POST("/api/v1/notices", { body: request.body }),
          ) as unknown as NoticesAnswer,
        }
      : {
          kind: "seen" as const,
          seen: result(
            await conn.client.POST("/api/v1/notices/seen", { body: request.body }),
          ) as unknown as NoticeSeenAnswer,
        },
  print: (p, _actor, answer, conn) => {
    if (answer.kind === "list")
      return {
        code: answer.list.answered ? 0 : 1,
        out: p.json ? json(answer.list) : text([...noticesLines(answer.list), logHint(conn)]),
      };
    const c = answer.seen;
    return {
      code: c.decision === "allow" ? 0 : 1,
      out: p.json
        ? json(c)
        : text([
            ...decisionLines(c.event as unknown as MemoryEvent, null),
            ...(c.notice === null ? [] : [`seen: ${noticeLine(c.notice)}`]),
            logHint(conn),
          ]),
    };
  },
});

/**
 * `engram explain <readId>`: the explanations a read recorded. Or `engram
 * explain --absent <id> [query]` (card E2.17): why the item is not in the
 * read the query would make now, the first stage that kept it out; one
 * call, no sweep and no event. Exit 0 when answered, 1 when refused.
 */
export const EXPLAIN = plane({
  options: OPTIONS.explain,
  allowPositionals: true,
  prepare(values, positionals, io) {
    const absent = values.absent;
    // A read's --at is the time its validity windows are judged at, so only the absent form takes it.
    const validAt = checkTime("--at", values.at);
    if (absent === undefined && validAt !== undefined)
      throw new UsageError(
        "--at is the time a read judges validity windows at: engram explain takes it only with --absent",
      );
    if (absent === undefined && (values.root ?? values.store ?? values["import-valid-from"]))
      throw new UsageError(
        "--store, --root and --import-valid-from name the store a read searches: engram explain takes them only with --absent",
      );
    if (absent !== undefined && !Id.safeParse(absent).success)
      throw new UsageError(`--absent ${absent} is not an item id (a UUIDv7)`);
    // Card GV7: the guard's why-not.
    const guarded = values.guard === true;
    if (
      (guarded || values.k !== undefined || values.retrieval !== undefined) &&
      absent === undefined
    )
      throw new UsageError("--guard, --k and --retrieval explain a guard: give them with --absent");
    // Card GV10's review: the purpose of the read explained, as memory_why_not takes it.
    if (values.purpose !== undefined && absent === undefined)
      throw new UsageError("--purpose names why the read explained is made: give it with --absent");
    if (values.k !== undefined && !guarded)
      throw new UsageError("--k is the guard's cap: give it with --guard");
    const kText = values.k;
    if (
      kText !== undefined &&
      (!/^\d+$/.test(kText) || Number(kText) < 1 || Number(kText) > GUARD_K_MAX)
    )
      throw new UsageError(`--k ${kText} is not a whole number from 1 to ${GUARD_K_MAX}`);
    retrievalOf(values.retrieval, serverOf(io, values));
    const [readId, ...rest] = positionals;
    if (absent === undefined && (readId === undefined || rest.length > 0))
      throw new UsageError("give exactly one read id: engram explain <readId>");
    // Only the actor who made the read may explain it (decision D5). The
    // workspace needs no store: --owner here names the actor only.
    const actor = buildActor(values, values.owner);
    return {
      io,
      // With --absent, the store flags too: the store's own search does the match, as for the
      // read with the same flags, opened read-only and neither swept nor adopted.
      flags: {
        db: values.db,
        policy: values.policy,
        server: values.server,
        ...(absent === undefined
          ? {}
          : {
              store: values.store,
              root: values.root,
              owner: values.owner,
              "import-valid-from": values["import-valid-from"],
              ...(values.retrieval === undefined ? {} : { retrieval: values.retrieval }),
            }),
      },
      session: { requireStore: false, mustExist: true, readOnlyStore: true, writesNothing: true },
      actor: () => actor,
      json: values.json === true,
      readId: readId ?? "",
      absent,
      text: absent === undefined ? undefined : positionals.join(" ") || undefined,
      validAt,
      guard: guarded ? (kText === undefined ? {} : { k: Number(kText) }) : undefined,
      purpose: values.purpose,
    };
  },
  request: (p, actor) =>
    p.absent === undefined
      ? { route: "read" as const, readId: p.readId, body: { actor: must(actor) } }
      : {
          route: "absent" as const,
          body: {
            actor: must(actor),
            item_id: p.absent,
            ...(p.text === undefined ? {} : { text: p.text }),
            ...(p.validAt === undefined ? {} : { at: p.validAt }),
            ...(p.guard === undefined ? {} : { guard: p.guard }),
            ...(p.purpose === undefined ? {} : { purpose: p.purpose }),
          },
        },
  call: async (conn, request) =>
    request.route === "absent"
      ? {
          kind: "absent" as const,
          absence: result(
            await conn.client.POST("/api/v1/explain-absent", { body: request.body }),
          ) as unknown as AbsenceExplanation,
        }
      : await (async () => {
          const answer = result(
            await conn.client.POST("/api/v1/explain/{readId}", {
              params: { path: { readId: request.readId } },
              body: request.body,
            }),
          );
          return {
            kind: "read" as const,
            explanations: answer.explanations as unknown as Parameters<
              typeof explanationLines
            >[0][],
            // Card GV18: a rolled-up read names the rollup that holds its rows.
            rolledUp: answer.rolled_up ?? null,
          };
        })(),
  print(p, actor, answer, conn) {
    if (answer.kind === "absent") {
      const a = answer.absence;
      return {
        code: a.answered ? 0 : 1,
        out: p.json ? json(a) : text([...absenceLines(a, must(actor), p.text), logHint(conn)]),
      };
    }
    const { explanations, rolledUp } = answer;
    // A read never rolled up prints its array as before; a rolled-up read
    // (card GV18) prints the route's answer, so --json says where its rows went.
    if (p.json)
      return {
        code: 0,
        out: json(
          rolledUp === null
            ? explanations
            : { read_id: p.readId, explanations, rolled_up: rolledUp },
        ),
      };
    const lines = [`read ${p.readId}: ${plural(explanations.length, "explanation")}`];
    if (rolledUp !== null) lines.push("", rolledUpLine(rolledUp));
    for (const e of explanations)
      lines.push("", `${e.rank}. ${e.item_id}`, ...explanationLines(e).map((l) => `   ${l}`));
    return { code: 0, out: text(lines) };
  },
});

/**
 * `engram events [--after <seq>]` (card E8.15a): the inspector's timeline,
 * POST /events, the events the actor may see. The log must exist, as for
 * explain; nothing is appended. Exit 0.
 */
/**
 * A read's filtered count as a line says it: absent from a server under
 * --noninterference, which removes the count (card GV31), so nothing is said.
 */
export const filteredText = (filtered: number | undefined) =>
  typeof filtered === "number" ? `, ${filtered} filtered` : "";

export const EVENTS = plane({
  options: OPTIONS.events,
  allowPositionals: false,
  prepare(values, _positionals, io) {
    let after: number | undefined;
    if (values.after !== undefined) {
      if (!/^\d+$/.test(values.after) || !Number.isSafeInteger(Number(values.after)))
        throw new UsageError(
          `--after ${values.after} is not an event seq (a whole number, 0 or more)`,
        );
      after = Number(values.after);
    }
    const actor = buildActor(values, values.owner);
    return {
      io,
      flags: { db: values.db, policy: values.policy, server: values.server },
      session: { requireStore: false, mustExist: true, readOnlyStore: true, writesNothing: true },
      actor: () => actor,
      json: values.json === true,
      after,
      // Card GV31's fix pass: a cursor naming no seq.
      afterId: values["after-id"],
      attestations: values.attestations === true,
    };
  },
  request: (p, actor) => ({
    actor: must(actor),
    ...(p.after === undefined ? {} : { after: p.after }),
    ...(p.afterId === undefined ? {} : { after_id: p.afterId }),
    attestations: p.attestations,
  }),
  call: async (conn, { attestations, ...body }) => {
    const answer = result(await conn.client.POST("/api/v1/events", { body })) as unknown as {
      events: MemoryEvent[];
      attestations?: EventAttestation[];
    };
    if (!attestations) return answer;
    // Card TW4: whose act each was, for the same page (one entry per event the
    // actor may see, by seq; an event appended between the calls is not printed).
    const attested = result(
      await conn.client.POST("/api/v1/events/attestations", { body }),
    ) as unknown as { attestations: EventAttestation[] };
    return { ...answer, attestations: attested.attestations };
  },
  print: (p, actor, answer, conn) => ({
    code: 0,
    out: p.json
      ? json(answer)
      : text([
          ...eventsLines(answer.events, must(actor), p.after, answer.attestations),
          logHint(conn),
        ]),
  }),
});

/**
 * `engram retain --scope <scope>`: one retention sweep of a scope (ADR 0025)
 * as a user-sourced member of it, so expired items in a shared scope are
 * retired too (the sweep retires by ttl outside one's own person scope only
 * for a user-sourced actor). Exit 0 when the sweep ran, 1 when it was refused.
 */
export const RETAIN = plane({
  options: OPTIONS.retain,
  allowPositionals: false,
  prepare(values, _positionals, io) {
    if (values.scope === undefined) throw new UsageError("give the scope with --scope <scope>");
    const { at, io: callIo } = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: callIo,
      flags: values,
      session: { requireStore: false, readOnlyStore: true },
      actor: () => actor,
      json: values.json === true,
      at,
      scope: values.scope,
    };
  },
  request: (p, actor) => ({ actor: must(actor), scope: p.scope }),
  call: async (conn, body) =>
    result(await conn.client.POST("/api/v1/retain", { body })) as unknown as {
      decision: "allow" | "deny";
      events: MemoryEvent[];
      expired: string[];
      evicted: string[];
    },
  print: (p, actor, report, conn) => ({
    code: report.decision === "allow" ? 0 : 1,
    out: p.json
      ? json(report)
      : text([
          `retain ${p.scope} at ${p.at} as ${must(actor).id}: ${report.decision}, ${report.expired.length} expired, ${report.evicted.length} evicted`,
          ...report.events.map(eventLine),
          logHint(conn),
        ]),
  }),
});

/**
 * `engram lint --scope <scope>`: one lint call (card L1) as a member of the
 * scope: the policy's enabled deterministic lints, each finding a lint event
 * with its reason. Exit 0 when clean, 1 on any finding or when refused.
 */
export const LINT = plane({
  long: { name: "lint", doing: "running the lints over the scope" },
  options: OPTIONS.lint,
  allowPositionals: false,
  prepare(values, _positionals, io) {
    if (values.scope === undefined) throw new UsageError("give the scope with --scope <scope>");
    const { at, io: callIo } = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: callIo,
      flags: values,
      session: { requireStore: false, readOnlyStore: true },
      actor: () => actor,
      json: values.json === true,
      at,
      scope: values.scope,
    };
  },
  request: (p, actor) => ({ actor: must(actor), scope: p.scope }),
  call: async (conn, body) =>
    result(await conn.client.POST("/api/v1/lint", { body })) as unknown as {
      decision: "allow" | "deny";
      findings: LintFinding[];
      events: MemoryEvent[];
    },
  print: (p, actor, report, conn) => ({
    code: report.decision === "allow" && report.findings.length === 0 ? 0 : 1,
    out: p.json
      ? json(report)
      : text([
          `lint ${p.scope} at ${p.at} as ${must(actor).id}: ${report.decision}, ${plural(report.findings.length, "finding")}`,
          ...report.events.map(eventLine),
          logHint(conn),
        ]),
  }),
});

/**
 * `engram simulate [--workload <workload.json>] [--policy <baseline>] [--candidate <policy>]`:
 * one simulate call. The baseline is the workspace's policy; the candidate is
 * sent in the request, loaded here like --policy (a preset or a file), so
 * with --server the server's own policy is the baseline. Prints the
 * comparison, or the report with --json; exit 0.
 */
export const SIMULATE = plane({
  options: OPTIONS.simulate,
  allowPositionals: false,
  prepare(values, _positionals, io) {
    let workload: unknown = { id: "empty", actors: {}, steps: [] };
    if (values.workload !== undefined) {
      try {
        workload = JSON.parse(readFileSync(resolve(io.cwd, values.workload), "utf8"));
      } catch (e) {
        throw new UsageError(`--workload ${values.workload}: ${(e as Error).message}`);
      }
    }
    const candidate =
      values.candidate === undefined
        ? undefined
        : loadPolicy(values.candidate, io.cwd, "--candidate");
    return {
      io,
      flags: { db: values.db, policy: values.policy, server: values.server },
      session: null,
      actor: noActor,
      json: values.json === true,
      workload,
      candidate,
    };
  },
  request: (p) => ({
    workload: p.workload as never,
    ...(p.candidate ? { policy: p.candidate } : {}),
  }),
  // The report is typed by core's SimReport (card E8.9); the client's copy is its JSON Schema.
  call: async (conn, body) =>
    result(await conn.client.POST("/api/v1/simulate", { body })) as unknown as SimReport,
  print: (p, _actor, report) => ({
    code: 0,
    out: p.json ? json(report) : text(simulationLines(report)),
  }),
});

/**
 * `engram policy` (card E8.15a): GET /policy, the policy the workspace
 * decides with and its label, as YAML a policy file may hold, or --json. No
 * actor; the log is never opened. Exit 0.
 */
export const POLICY = plane({
  options: OPTIONS.policy,
  allowPositionals: false,
  prepare: (values, _positionals, io) => ({
    io,
    flags: { policy: values.policy, server: values.server },
    session: null,
    actor: noActor,
    json: values.json === true,
  }),
  request: () => undefined,
  call: async (conn) =>
    result(await conn.client.GET("/api/v1/policy")) as unknown as {
      policy: Record<string, unknown>;
      label: string;
    },
  print: (p, _actor, answer) => ({
    code: 0,
    out: p.json ? json(answer) : text(policyLines(answer.policy, answer.label)),
  }),
});

/**
 * `engram policy test <file>` (card E2.20): POST /policy/test. The suite is
 * read and checked here (core's parseCaseSuite, so a bad suite is a usage
 * error at its line), and sent with the policy the cases run against: --policy,
 * else the suite's own `policy` field (a preset, or a file relative to the
 * suite), loaded here as --policy is; with neither, the workspace's (medium
 * in process, the server's with --server). No actor; no log is opened. Exit
 * 0 when every case passed, 1 when one failed.
 */
export const POLICY_TEST = plane({
  options: OPTIONS["policy test"],
  allowPositionals: true,
  prepare(values, positionals, io) {
    const [file, ...extra] = positionals;
    if (file === undefined)
      throw new UsageError("policy test needs a suite file: policy test <file>");
    if (extra.length > 0)
      throw new UsageError(`policy test takes one suite file, not ${positionals.length}`);
    const path = resolve(io.cwd, file);
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch {
      throw new UsageError(`${file} is not a readable file`);
    }
    let suite: ReturnType<typeof parseCaseSuite>;
    try {
      suite = parseCaseSuite(text, file);
    } catch (e) {
      if (e instanceof CaseSuiteError)
        throw new UsageError(`the suite does not load:\n${e.message}`);
      throw e;
    }
    const named = suite.policy;
    const policy =
      values.policy !== undefined
        ? loadPolicy(values.policy, io.cwd)
        : named === undefined
          ? undefined
          : (PRESETS as readonly string[]).includes(named)
            ? loadPolicy(named, io.cwd)
            : loadPolicy(resolve(dirname(path), named), io.cwd, "the suite's policy");
    return {
      io,
      flags: { server: values.server },
      session: null,
      actor: noActor,
      json: values.json === true,
      suite,
      policy,
    };
  },
  request: (p) => ({ suite: p.suite, ...(p.policy ? { policy: p.policy } : {}) }),
  call: async (conn, body) =>
    result(
      await conn.client.POST("/api/v1/policy/test", { body: body as never }),
    ) as unknown as CaseReport,
  print: (p, _actor, report) => ({
    code: report.failed === 0 ? 0 : 1,
    out: p.json ? json(report) : text(caseReportLines(report)),
  }),
});

/**
 * `engram policy diff --candidate <policy> [--ceiling <policy>]` (card
 * E2.20): POST /policy/diff. The baseline is the workspace's policy
 * (--policy in process, the server's with --server); the candidate and the
 * ceiling are loaded here as --policy is and sent. Prints every change and
 * every widening, or the diff with --json. Exit 0 within the ceiling, 1 when
 * the candidate widens it.
 */
export const POLICY_DIFF = plane({
  options: OPTIONS["policy diff"],
  allowPositionals: false,
  prepare(values, _positionals, io) {
    if (values.candidate === undefined)
      throw new UsageError("policy diff needs --candidate <preset|path>");
    return {
      io,
      flags: { policy: values.policy, server: values.server },
      session: null,
      actor: noActor,
      json: values.json === true,
      candidate: loadPolicy(values.candidate, io.cwd, "--candidate"),
      ceiling:
        values.ceiling === undefined ? undefined : loadPolicy(values.ceiling, io.cwd, "--ceiling"),
    };
  },
  request: (p) => ({ candidate: p.candidate, ...(p.ceiling ? { ceiling: p.ceiling } : {}) }),
  call: async (conn, body) =>
    result(await conn.client.POST("/api/v1/policy/diff", { body })) as unknown as PolicyDiff,
  print: (p, _actor, diff) => ({
    code: diff.within ? 0 : 1,
    out: p.json ? json(diff) : text(policyDiffLines(diff)),
  }),
});

/**
 * --audit-scope as given (card GV32b): a scope, and this process's own, so
 * refused over a server, which names its own.
 */
export function auditScopeOf(
  given: string | undefined,
  server: string | undefined,
): string | undefined {
  if (given === undefined) return undefined;
  if (server !== undefined)
    throw new UsageError(
      "--audit-scope names this process's audit scope; over --server give it to engram serve",
    );
  if (!Scope.safeParse(given).success)
    throw new UsageError(`--audit-scope ${given} is not a scope`);
  return given;
}

/**
 * `engram policy history [--audit-scope <scope>]` (card GV32b): POST
 * /policy/history, the policy and membership changes the log recorded, as
 * the actor may see them (every one to a member of the audit scope, its own
 * membership changes to anyone else). It appends nothing: opened under
 * another --policy than the log last recorded it records no change, and its
 * notes give an auditor both sha256s. Exit 0.
 */
export const POLICY_HISTORY = plane({
  options: OPTIONS["policy history"],
  allowPositionals: false,
  prepare(values, _positionals, io) {
    auditScopeOf(values["audit-scope"], serverOf(io, values));
    const actor = buildActor(values, values.owner);
    return {
      io,
      flags: {
        db: values.db,
        policy: values.policy,
        server: values.server,
        "audit-scope": values["audit-scope"],
      },
      session: { requireStore: false, mustExist: true, readOnlyStore: true, writesNothing: true },
      actor: () => actor,
      json: values.json === true,
    };
  },
  request: (_p, actor) => ({ actor: must(actor) }),
  call: async (conn, body) =>
    result(await conn.client.POST("/api/v1/policy/history", { body })) as unknown as PolicyHistory,
  print: (p, actor, history, conn) => ({
    code: 0,
    out: p.json
      ? json(history)
      : text([...policyHistoryLines(history, must(actor).id), logHint(conn)]),
  }),
});

/**
 * `engram scopes` (card E8.15a, over card E8.14's route): the scopes the
 * actor can see, by membership or through a live grant, POST /scopes. It is
 * a read: one read event, and with a store the same sweep and adoption as
 * `engram read` first. Exit 0.
 */
export const SCOPES = plane({
  options: OPTIONS.scopes,
  allowPositionals: false,
  prepare: (values, _positionals, io) => ({
    io,
    flags: values,
    session: { requireStore: false, readOnlyStore: true },
    actor: () => buildActor(values, values.owner),
    json: values.json === true,
  }),
  request: (_p, actor) => ({ actor: must(actor) }),
  call: async (conn, body) =>
    result(await conn.client.POST("/api/v1/scopes", { body })) as unknown as {
      scopes: { scope: string; via: "membership" | "grant" }[];
      event: MemoryEvent;
      sync: StoreSync | null;
      policy: string;
    },
  print: (p, actor, answer, conn) => ({
    code: 0,
    out: p.json
      ? json(answer)
      : text([
          ...scopesLines(answer, must(actor)),
          ...(answer.sync ? syncLines(answer.sync) : []),
          logHint(conn),
        ]),
  }),
});

/**
 * `engram who-can-read <item-id>` or `engram who-can-read --scope <scope>`
 * (card E2.13): one call. The plane answers who can read the item or the
 * scope's items, each reader entry with the rule or grant that admits it;
 * it answers only an actor who may read the item or its scope, and names
 * grant holders to the item's owner only (decision item 53). Exit 0 when
 * answered, 1 when refused.
 */
export const WHO_CAN_READ = plane({
  options: OPTIONS["who-can-read"],
  allowPositionals: true,
  prepare(values, positionals, io) {
    const [itemId, ...rest] = positionals;
    if (rest.length > 0 || (itemId === undefined) === (values.scope === undefined))
      throw new UsageError(
        "give exactly one item id or --scope <scope>: engram who-can-read <item-id> | --scope <scope>",
      );
    if (itemId !== undefined && !Id.safeParse(itemId).success)
      throw new UsageError(`${itemId} is not an item id (a UUIDv7)`);
    if (values.scope !== undefined && !Scope.safeParse(values.scope).success)
      throw new UsageError(
        `--scope ${values.scope} is not a scope (person:<id>, role:<id>, team:<id> or org)`,
      );
    const { io: callIo } = callClock(values, io);
    const actor = buildActor(values, values.owner);
    return {
      io: callIo,
      flags: values,
      session: { requireStore: false, readOnlyStore: true, writesNothing: true },
      actor: () => actor,
      json: values.json === true,
      itemId,
      scope: values.scope,
    };
  },
  request: (p, actor) =>
    p.itemId !== undefined
      ? { route: "item" as const, body: { actor: must(actor), item_id: p.itemId } }
      : { route: "scope" as const, body: { actor: must(actor), scope: p.scope as string } },
  call: async (conn, request) =>
    (request.route === "item"
      ? result(await conn.client.POST("/api/v1/who-can-read/item", { body: request.body }))
      : result(
          await conn.client.POST("/api/v1/who-can-read/scope", { body: request.body }),
        )) as unknown as WhoCanReadAnswer,
  print: (p, actor, a, conn) => ({
    code: a.answered ? 0 : 1,
    out: p.json ? json(a) : text([...whoCanReadLines(a, must(actor)), logHint(conn)]),
  }),
});

/** The person a profile is asked of: person:<id>, a bare id read as one, the actor when absent. */
function personOf(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const person = value.includes(":") ? value : `person:${value}`;
  if (!person.startsWith("person:") || !Scope.safeParse(person).success)
    throw new UsageError(`--person ${value} is not a person scope: give person:<id>`);
  return person;
}

/** The answer of POST /twin/profile. */
interface TwinProfileAnswer {
  profile: TwinProfile;
  event: MemoryEvent;
  filtered: number;
  sync: StoreSync | null;
  policy: string;
  /** Card TW40's review, F6: the person's own unseen agent opt-outs of every write. */
  consent_notices?: number;
  /** Card TW62's second review: how many of those the person's agent marked seen. */
  notices_seen_by_agent?: number;
  /** Card TW62: the person's own unseen notices of their agent's acts, as engram notices lists them. */
  notices?: number;
}

/**
 * `engram twin profile` (card TW6): one call to POST /twin/profile as the
 * actor, the store swept and adopted as its owner first as for a read; the
 * profile by facet, confirmed apart from guessed, the rest by class, what the
 * budget left out named to the person alone.
 */
export const TWIN_PROFILE = plane({
  options: OPTIONS["twin profile"],
  allowPositionals: false,
  prepare(values, _positionals, io) {
    const validAt = checkTime("--at", values.at);
    const budget = checkNumber("--budget", values.budget);
    if (
      budget !== undefined &&
      (!Number.isInteger(budget) || budget < 1 || budget > PROFILE_BUDGET_MAX)
    )
      throw new UsageError(
        `--budget ${values.budget} is not a whole number of characters from 1 to ${PROFILE_BUDGET_MAX}`,
      );
    return {
      io,
      flags: values,
      session: { requireStore: false, readOnlyStore: true },
      actor: () => buildActor(values, values.owner),
      json: values.json === true,
      validAt,
      budget,
      person: personOf(values.person),
    };
  },
  request: (p, actor) => ({
    actor: must(actor),
    person: p.person ?? must(actor).id,
    ...(p.budget === undefined ? {} : { budget: p.budget }),
    ...(p.validAt === undefined ? {} : { at: p.validAt }),
  }),
  call: async (conn, body) =>
    result(
      await conn.client.POST("/api/v1/twin/profile", { body }),
    ) as unknown as TwinProfileAnswer,
  print(p, _actor, r, conn) {
    if (p.json) return { code: 0, out: json({ ...r, log: logLabel(conn) }) };
    const [head, counts, ...rest] = profileLines(r.profile);
    // Card TW40's review, F6: an agent's unseen opt-out of every write first.
    const notice = consentNotice({ notices: r.consent_notices ?? 0 });
    // Card TW62: the acts the person's agent made for them, not yet seen.
    const acts = profileNoticeLine(r.notices, r.notices_seen_by_agent);
    const lines = [
      ...(notice === null ? [] : [`notice: ${notice} (engram consent)`]),
      ...(acts === null ? [] : [acts]),
      `${head} under ${r.policy}`,
      ...(r.sync ? syncLines(r.sync) : []),
      counts ?? "",
      `  ${r.event.reason}`,
      ...rest,
      "",
      logHint(conn, r.profile.read_id),
    ];
    return { code: 0, out: text(lines) };
  },
});

/** The answer of POST /twin/ask. */
interface TwinAskAnswer {
  evidence: TwinEvidence;
  event: MemoryEvent;
  /** Card TW15's label and stamp on the evidence path (card TW17). */
  answer: RenderedTwinAnswer;
  sync: StoreSync | null;
  policy: string;
}

const contentLine = (c: TwinEvidence["items"][number]["content"]) =>
  typeof c === "string" ? c : JSON.stringify(c);

/**
 * How many items of evidence, and how each reached the asker (card TW13's
 * review): "1 item of evidence, shared with you by grant until <date>", or
 * per way when there are several ("3 items of evidence: 2 shared with you by
 * grant, the first ending <date>; 1 readable by your membership of its scope").
 */
function evidenceCount(e: TwinEvidence): string {
  const n = e.items.length;
  const granted = e.items.filter((i) => i.admitted_by === "grant");
  const ends = granted
    .map((i) => i.grant?.expires)
    .filter((x): x is string => x !== undefined)
    .sort();
  const byGrant =
    granted.length === 0
      ? []
      : [
          `${granted.length === n ? "" : `${granted.length} `}shared with you by grant${ends.length === 0 ? "" : granted.length === 1 ? ` until ${ends[0]}` : `, the first ending ${ends[0]}`}`,
        ];
  const members = n - granted.length;
  const byMembership =
    members === 0
      ? []
      : [`${members === n ? "" : `${members} `}readable by your membership of its scope`];
  const ways = [...byGrant, ...byMembership];
  return `${n} item${n === 1 ? "" : "s"} of evidence${ways.length === 1 ? `, ${ways[0]}` : `: ${ways.join("; ")}`}`;
}

/** A twin's answer as lines: the head, the disclosure or the refusal, the read's reason, then each item. */
export function evidenceLines(e: TwinEvidence, reason: string, policy: string): string[] {
  const head = `twin of ${e.person} asked as ${e.asker} under ${policy}: ${
    e.outcome === "refused" ? "refused" : evidenceCount(e)
  }`;
  const validAt = e.valid_at === e.at ? [] : [`  validity judged at ${e.valid_at}`];
  const items = e.items.flatMap((i) => [
    `  ${i.rank}. ${i.item_id} v${i.version} ${i.scope} ${i.class}, ${i.standing} (${i.kind})${i.fact === null ? "" : `, ${i.fact.facet}.${i.fact.key}`}`,
    `     ${i.admitted_by === "grant" ? `by ${i.grants_used.join(", ")}${i.grant?.expires === undefined ? "" : ` until ${i.grant.expires}`}` : "by membership"} (${i.policy_id}); valid from ${i.valid_from}${i.valid_to === null ? "" : ` to ${i.valid_to}`}; score ${i.score.total.toFixed(3)}`,
    `     ${contentLine(i.content)}`,
  ]);
  return [head, `  ${e.refusal ?? e.disclosure}`, `  ${reason}`, ...validAt, ...items];
}

/**
 * `engram twin ask <person> <question>` (card TW13): one call to POST
 * /twin/ask as the actor, the store swept and adopted as its owner first as
 * for a read; the evidence with each item's admitting rule, or the one
 * refusal (exit 1). In process the caller is the operator's own process; a
 * server under --insecure-loopback refuses it (403).
 */
export const TWIN_ASK = plane({
  options: OPTIONS["twin ask"],
  allowPositionals: true,
  prepare(values, positionals, io) {
    const [who, ...words] = positionals;
    const question = words.join(" ");
    if (who === undefined || question.trim() === "")
      throw new UsageError("give a person and a question: engram twin ask <person> <question>");
    // Card TW13's review: the twin reads as the asker, so a bare id would ask
    // as an actor named `sam` with no grants; refuse it before the log opens.
    if (typeof values.as === "string" && !values.as.includes(":"))
      throw new UsageError(
        `--as ${values.as} is not a principal id: the twin is read as the asker, so give person:${values.as}`,
      );
    const validAt = checkTime("--at", values.at);
    return {
      io,
      flags: values,
      session: { requireStore: false, readOnlyStore: true },
      actor: () => buildActor(values, values.owner),
      json: values.json === true,
      validAt,
      person: personOf(who) as string,
      question,
    };
  },
  request: (p, actor) => ({
    actor: must(actor),
    person: p.person,
    question: p.question,
    ...(p.validAt === undefined ? {} : { at: p.validAt }),
  }),
  call: async (conn, body) =>
    result(await conn.client.POST("/api/v1/twin/ask", { body })) as unknown as TwinAskAnswer,
  print(p, _actor, r, conn) {
    const code = r.evidence.outcome === "evidence" ? 0 : 1;
    // Card TW43: the label and stamp the route carries (card TW17), else card
    // TW15's, built by TW15's own function from the route's answer; an
    // answer whose label is not its own is refused, its content unprinted.
    let shown: ReturnType<typeof twinAnswerShown>;
    try {
      shown = twinAnswerShown(r as unknown as Parameters<typeof twinAnswerShown>[0]);
    } catch (e) {
      return {
        code: 1,
        out: "",
        err: `engram twin ask: ${e instanceof Error ? e.message : String(e)}\n`,
      };
    }
    const { label, stamp } = shown;
    if (p.json) return { code, out: json({ ...r, label, stamp, log: logLabel(conn) }) };
    const [head = "", ...rest] = evidenceLines(r.evidence, r.event.reason, r.policy);
    const lines = [
      head,
      `  ${label ?? ""}`,
      ...rest,
      ...(r.sync ? syncLines(r.sync) : []),
      "",
      logHint(conn, r.evidence.read_id),
    ];
    return { code, out: text(lines) };
  },
});

/**
 * `engram twin disclosures [--item <id>]` (card TW14, ADR 0063 decision 10):
 * one call to POST /twin/disclosures as the actor, the actor's own record of
 * what was told to whom, in @engram/view's words. Nothing is appended; the
 * store is not read. Exit 1 when not answered (not the actor's own person
 * context).
 */
export const TWIN_DISCLOSURES = plane({
  options: OPTIONS["twin disclosures"],
  allowPositionals: false,
  prepare(values, _positionals, io) {
    if (typeof values.as === "string" && !values.as.includes(":"))
      throw new UsageError(
        `--as ${values.as} is not a principal id: the record is the actor's own, so give person:${values.as}`,
      );
    return {
      io,
      flags: values,
      session: { requireStore: false, readOnlyStore: true, writesNothing: true },
      actor: () => buildActor(values, values.owner),
      json: values.json === true,
      item: typeof values.item === "string" ? values.item : undefined,
    };
  },
  request: (p, actor) => ({
    actor: must(actor),
    ...(p.item === undefined ? {} : { item_id: p.item }),
  }),
  call: async (conn, body) =>
    result(
      await conn.client.POST("/api/v1/twin/disclosures", { body }),
    ) as unknown as DisclosureRecord,
  print(p, _actor, r, conn) {
    const code = r.answered ? 0 : 1;
    if (p.json) return { code, out: json({ ...r, log: logLabel(conn) }) };
    return { code, out: text(disclosureLines(r)) };
  },
});

/** What POST /twin/answer/evidence answers (card TW17). */
interface TwinAnswerEvidenceAnswer extends TwinAskEvidence {
  prompt: { system: string; user: string } | null;
  asks: UnansweredAsk[] | null;
  /** Card TW18's fix pass: the asks whose answer awaits the actor's review. */
  awaiting_review?: AskAwaitingReview[] | null;
  policy: string;
}

/** A twin answers from its person's own context: a bare id is refused before the log opens. */
function answerActor(values: { as?: string | undefined }) {
  if (typeof values.as === "string" && !values.as.includes(":"))
    throw new UsageError(
      `--as ${values.as} is not a principal id: a twin answers from its person's own context, so give person:${values.as}`,
    );
}

/**
 * `engram twin answer <read-id> [<question>]` (card TW17): one call to POST
 * /twin/answer/evidence as the actor, the evidence a colleague's ask of the
 * actor's twin was given, each item still standing for them, and with the
 * question card TW15's answer contract and evidence block to compose under.
 * Appends nothing. Exit 1 when the read id is no ask of the actor's twin.
 */
export const TWIN_ANSWER_EVIDENCE = plane({
  options: OPTIONS["twin answer"],
  allowPositionals: true,
  prepare(values, positionals, io) {
    const [readId, ...words] = positionals;
    if (values.model !== undefined || values.check === true || values.supersedes !== undefined)
      throw new UsageError(
        "--model, --check and --supersedes go with --reply: engram twin answer <read-id> --reply <prose> --model <id>",
      );
    answerActor(values);
    const question = words.join(" ").trim();
    return {
      io,
      flags: values,
      session: { requireStore: false, readOnlyStore: true, writesNothing: true },
      actor: () => buildActor(values, values.owner),
      json: values.json === true,
      readId,
      question: question === "" ? undefined : question,
    };
  },
  request: (p, actor) => ({
    actor: must(actor),
    ...(p.readId === undefined ? {} : { read_id: p.readId }),
    ...(p.question === undefined ? {} : { question: p.question }),
  }),
  call: async (conn, body) =>
    result(
      await conn.client.POST("/api/v1/twin/answer/evidence", { body }),
    ) as unknown as TwinAnswerEvidenceAnswer,
  print(p, _actor, r, conn) {
    const code = r.answered ? 0 : 1;
    if (p.json) return { code, out: json({ ...r, log: logLabel(conn) }) };
    // No read id: the asks waiting for an answer (card TW17's review), never a
    // question; those whose answer awaits the actor's review apart (card
    // TW18's fix pass), each with the commands that decide it.
    if (r.asks !== null && r.asks !== undefined)
      return {
        code,
        out: text([
          r.reason,
          ...r.asks.map(
            (a) =>
              `  ${a.read_id}  ${a.asker} at ${a.at}, ${a.outcome === "refused" ? "refused" : `${a.item_count} item${a.item_count === 1 ? "" : "s"} returned`}`,
          ),
          "  the questions were never recorded: answer one when its colleague sends you the question,",
          "  engram twin answer <read-id> <question>",
          ...awaitingReviewLines(r.awaiting_review ?? []),
        ]),
      };
    if (!r.answered || r.evidence === null) return { code, out: text([r.reason]) };
    const lines = [
      r.reason,
      ...evidenceLines(r.evidence, `the ask ${p.readId}, as its asker was shown it`, r.policy),
      ...(r.prompt === null
        ? ["", "  give the colleague's question to see the answer contract to compose under"]
        : ["", "The answer contract:", r.prompt.system, "", r.prompt.user]),
      "",
      `  then: engram twin answer ${p.readId} --reply "<prose citing [<item_id>]>" --model <provider/model-id>`,
    ];
    return { code, out: text(lines) };
  },
});

/**
 * `engram twin answer <read-id> --reply <prose> --model <id> [--check]` (card
 * TW17): one call to POST /twin/answer as the actor: core's citation check,
 * card TW15's label and stamp, and the record of the answer given as model
 * content of the actor's own scope. Prints the text to give, its label first.
 * Exit 0 when given (prose or the refusal) or checked, 1 otherwise.
 */
export const TWIN_ANSWER = plane({
  options: OPTIONS["twin answer"],
  allowPositionals: true,
  prepare(values, positionals, io) {
    const [readId, ...words] = positionals;
    if (readId === undefined)
      throw new UsageError(
        "give the ask's read id and the prose: engram twin answer <read-id> [<question>] --reply <prose> --model <id>",
      );
    const question = words.join(" ").trim();
    if (typeof values.reply !== "string" || values.reply.trim() === "")
      throw new UsageError("--reply takes the answer's prose");
    if (typeof values.model !== "string" || values.model.trim() === "")
      throw new UsageError("--model names the model that wrote the prose, provider/model-id");
    answerActor(values);
    return {
      io,
      flags: values,
      // The record is one write through the gate, to the workspace's store (as engram write).
      session: { requireStore: values.check !== true, writesNothing: values.check === true },
      actor: () => buildActor(values, values.owner),
      json: values.json === true,
      readId,
      reply: values.reply,
      model: values.model,
      check: values.check === true,
      question: question === "" ? undefined : question,
      supersedes: typeof values.supersedes === "string" ? values.supersedes : undefined,
    };
  },
  request: (p, actor) => ({
    actor: must(actor),
    read_id: p.readId,
    reply: { answer: p.reply },
    model: p.model,
    ...(p.check ? { check: true } : {}),
    ...(p.question === undefined ? {} : { question: p.question }),
    ...(p.supersedes === undefined ? {} : { supersedes: p.supersedes }),
  }),
  call: async (conn, body) =>
    result(await conn.client.POST("/api/v1/twin/answer", { body })) as unknown as TwinAnswered & {
      policy: string;
    },
  print(p, _actor, r, conn) {
    const code = r.released || r.outcome === "checked" ? 0 : 1;
    if (p.json) return { code, out: json({ ...r, log: logLabel(conn) }) };
    const check = r.check;
    const lines = [
      `${r.outcome}: ${r.message}`,
      ...(check === null
        ? []
        : [
            `  cited ${check.cited_item_ids.length === 0 ? "nothing" : check.cited_item_ids.join(", ")}${check.recovered.length === 0 ? "" : `; recovered ${check.recovered.map((x) => `${x.written} as ${x.item_id} (${x.how})`).join(", ")}`}${check.uncited.length === 0 ? "" : `; removed ${check.uncited.map((x) => `${x.written} (${x.why})`).join(", ")}`}`,
          ]),
      ...(r.answer === null ? [] : ["", r.answer.text]),
      ...(r.event_id === null ? [] : ["", logHint(conn, r.event_id)]),
    ];
    return { code, out: text(lines) };
  },
});

/** What POST /twin/ask-person answers (card TW16). */
interface AskPersonAnswer {
  decision: "allow" | "deny";
  ask_id: string | null;
  expires_at: string | null;
  event: MemoryEvent;
  message: string;
  policy: string;
}

/**
 * `engram twin ask-person <person> <question>` (card TW16): one POST
 * /twin/ask-person as the actor; the question waits in the person's approval
 * queue. Exit 0 when sent, 1 when refused. In process the caller is the
 * operator's own process; a server under --insecure-loopback refuses it (403).
 */
export const TWIN_ASK_PERSON = plane({
  options: OPTIONS["twin ask-person"],
  allowPositionals: true,
  prepare(values, positionals, io) {
    const [who, ...words] = positionals;
    const question = words.join(" ");
    if (who === undefined || question.trim() === "")
      throw new UsageError(
        "give a person and a question: engram twin ask-person <person> <question>",
      );
    if (typeof values.as === "string" && !values.as.includes(":"))
      throw new UsageError(
        `--as ${values.as} is not a principal id: the person sees the question as yours, so give person:${values.as}`,
      );
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: clock.io,
      flags: values,
      session: { requireStore: false },
      actor: () => actor,
      json: values.json === true,
      person: personOf(who) as string,
      question,
    };
  },
  request: (p, actor) => ({ actor: must(actor), person: p.person, question: p.question }),
  call: async (conn, body) =>
    result(
      await conn.client.POST("/api/v1/twin/ask-person", { body }),
    ) as unknown as AskPersonAnswer,
  print(p, _actor, r, conn) {
    const code = r.decision === "allow" ? 0 : 1;
    if (p.json) return { code, out: json({ ...r, log: logLabel(conn) }) };
    const lines =
      r.decision === "allow"
        ? [`sent as question ${r.ask_id} under ${r.policy}: ${r.message}`]
        : [`not sent under ${r.policy}: ${r.event.reason} (${r.event.policy_id})`];
    return { code, out: text([...lines, logHint(conn)]) };
  },
});

/** One of the actor's questions, as POST /twin/asks gives it. */
interface AskStatusRow {
  ask_id: string;
  person: string;
  question: string | null;
  opened_at: string;
  expires_at: string | null;
  state: string;
  closed_at: string | null;
  answer: { item_id: string; expires: string | null } | null;
  reply: string | null;
}

/** `engram twin asks` (card TW16): the actor's own questions to others, each with its state. */
export const TWIN_ASKS = plane({
  options: OPTIONS["twin asks"],
  allowPositionals: false,
  prepare(values, _positionals, io) {
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: clock.io,
      flags: values,
      session: { requireStore: false, mustExist: true, readOnlyStore: true, writesNothing: true },
      actor: () => actor,
      json: values.json === true,
    };
  },
  request: (_p, actor) => ({ actor: must(actor) }),
  call: async (conn, body) =>
    result(await conn.client.POST("/api/v1/twin/asks", { body })) as unknown as {
      asks: AskStatusRow[];
      policy: string;
    },
  print(p, actor, r, conn) {
    if (p.json) return { code: 0, out: json(r) };
    const lines = [`questions ${must(actor).id} asked directly: ${r.asks.length}`];
    for (const a of r.asks) {
      lines.push(`  ${a.state} ${a.ask_id} to ${a.person} at ${a.opened_at}`);
      if (a.question !== null) lines.push(`    ${JSON.stringify(a.question)}`);
      if (a.answer !== null)
        lines.push(
          `    answered: read item ${a.answer.item_id} (granted until ${a.answer.expires ?? "no end"}): engram read --item ${a.answer.item_id}`,
        );
      if (a.reply !== null) lines.push(`    declined, their reply: ${JSON.stringify(a.reply)}`);
      if (a.state === "pending" && a.expires_at !== null)
        lines.push(`    waiting; expires ${a.expires_at}`);
    }
    return { code: 0, out: text([...lines, `policy ${r.policy}`, logHint(conn)]) };
  },
});

/**
 * A hold route's answer, its refusal of a call without core's internal
 * function name, as withholdResult does for card TW11: `engram twin: invalid
 * asker ...`, not `engram twin: markReviewFirst: invalid asker ...`.
 */
function holdResult<T>(answer: Parameters<typeof result<T>>[0]): T {
  try {
    return result(answer);
  } catch (e) {
    if (e instanceof CallError)
      throw new CallError(e.status, e.message.replace(/^(Plane\.)?[a-zA-Z]+: /, ""));
    throw e;
  }
}

const TWIN_HOLD_USAGE =
  "give a subcommand: engram twin hold [list] | mark (--facet <facet> | --asker <id> | --all) | unmark <mark-id>";

/** What POST /twin/hold/marks answers (card TW18). */
interface HoldMarksAnswer {
  answered: boolean;
  person: string;
  marks: ReviewMark[];
  policy: string;
}

/**
 * `engram twin hold [list] | mark (--facet <facet> | --asker <id> | --all) |
 * unmark <mark-id>` (card TW18, ADR 0053 as amended): the person's
 * review-first marks through the generated client, as a user-sourced actor.
 * list is one POST /twin/hold/marks and appends nothing; mark is POST
 * /twin/hold/mark, from then on holding every answer of the actor's twin it
 * covers for the actor's review; unmark is POST /twin/hold/unmark. `engram
 * twin hold --facet <facet>` with no subcommand is mark. The plane decides
 * each, one gate event. Exit 0 when listed or allowed (a mark already set
 * included), 1 when not answered or denied.
 */
export const TWIN_HOLD = plane({
  options: OPTIONS["twin hold"],
  allowPositionals: true,
  prepare(values, positionals, io) {
    const [given, ...rest] = positionals;
    const named = (["facet", "asker", "all"] as const).filter((k) => values[k] !== undefined);
    const sub = given ?? (named.length > 0 ? "mark" : "list");
    if (sub !== "list" && sub !== "mark" && sub !== "unmark") throw new UsageError(TWIN_HOLD_USAGE);
    if (sub !== "mark")
      for (const flag of named)
        throw new UsageError(`--${flag} is mark's: engram twin hold ${sub} takes none`);
    if (sub !== "unmark" && rest.length > 0)
      throw new UsageError(`engram twin hold ${sub} takes no positional argument`);
    if (sub === "unmark" && (rest.length !== 1 || !Id.safeParse(rest[0]).success))
      throw new UsageError(
        "give exactly one mark id, as engram twin hold list names it: engram twin hold unmark <mark-id>",
      );
    if (sub === "mark" && named.length !== 1)
      throw new UsageError(
        "give what to hold for you first: --facet <facet>, --asker <id> or --all, one of them",
      );
    if (values.facet !== undefined && !(FACETS as readonly string[]).includes(values.facet))
      throw new UsageError(`--facet ${values.facet} is not a facet (${FACETS.join(", ")})`);
    if (values.asker !== undefined && !values.asker.includes(":"))
      throw new UsageError(
        `--asker ${values.asker} is not a principal id: an asker is named as its asks name it, such as person:${values.asker}`,
      );
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: clock.io,
      flags: values,
      session:
        sub === "list"
          ? { requireStore: false, readOnlyStore: true, writesNothing: true }
          : ({ requireStore: false } as const),
      actor: () => actor,
      json: values.json === true,
      sub,
      id: rest[0] ?? "",
      target: {
        ...(values.facet === undefined ? {} : { facet: values.facet }),
        ...(values.asker === undefined ? {} : { asker: values.asker }),
        ...(values.all === true ? { all: true as const } : {}),
      },
    };
  },
  request: (p, actor) => {
    const who = must(actor);
    if (p.sub === "list") return { route: "list" as const, body: { actor: who } };
    if (p.sub === "unmark")
      return { route: "unmark" as const, body: { actor: who, mark_id: p.id } };
    return { route: "mark" as const, body: { actor: who, ...p.target } };
  },
  call: async (conn, request) => {
    if (request.route === "list")
      return {
        kind: "list" as const,
        list: holdResult(
          await conn.client.POST("/api/v1/twin/hold/marks", { body: request.body }),
        ) as unknown as HoldMarksAnswer,
      };
    const answer =
      request.route === "unmark"
        ? holdResult(await conn.client.POST("/api/v1/twin/hold/unmark", { body: request.body }))
        : holdResult(
            await conn.client.POST("/api/v1/twin/hold/mark", { body: request.body as never }),
          );
    return {
      kind: "change" as const,
      change: answer as unknown as MarkResult & { policy: string },
    };
  },
  print: (p, _actor, answer, conn) => {
    if (answer.kind === "list")
      return {
        code: answer.list.answered ? 0 : 1,
        out: p.json
          ? json(answer.list)
          : text([...holdMarkLines(answer.list), `policy ${answer.list.policy}`, logHint(conn)]),
      };
    const c = answer.change;
    const code = c.decision === "allow" ? 0 : 1;
    if (p.json) return { code, out: json(c) };
    return {
      code,
      out: text([
        ...(c.unchanged ? [`unchanged: ${c.message}`] : decisionLines(c.event, null)),
        ...(c.mark === null
          ? []
          : [
              `mark ${c.mark.id}: ${c.mark.target === "facet" ? `facet ${c.mark.facet}` : c.mark.target === "asker" ? `asker ${c.mark.asker}` : "every answer"}`,
            ]),
        ...(c.notice === null ? [] : [`notice ${c.notice} left for ${c.mark?.person ?? "you"}`]),
        logHint(conn),
      ]),
    };
  },
});

const TWIN_HELD_USAGE =
  "give a subcommand: engram twin held [list] | release <item-id> | edit <item-id> --answer <text> | decline <item-id> --note <text>";

/** The flags each twin held subcommand takes beyond the actor's (card TW18). */
const HELD_FLAGS = {
  list: [],
  release: ["reviewed-version"],
  edit: ["answer", "model", "reviewed-version"],
  decline: ["note", "reviewed-version"],
} as const;

/** What POST /twin/held/release and /twin/held/edit answer (card TW18). */
type HoldActAnswer = HoldActResult & { policy: string };

/**
 * `engram twin held [list] | release <item-id> | edit <item-id> --answer
 * <text> [--model <id>] | decline <item-id> --note <text>` (card TW18, ADR
 * 0053 as amended): the person's twin's answers held for their review,
 * through the generated client as a user-sourced actor. list is one POST
 * /twin/held and appends nothing; release is POST /twin/held/release, the
 * text then given to its asker; edit is POST /twin/held/edit, the person's
 * prose checked and still held; decline is POST /approvals/refuse into the
 * person's own scope, the note its reason. Each pinned to
 * --reviewed-version when given. The plane decides each. Exit 0 when listed,
 * released, edited or the refusal recorded; 1 otherwise.
 */
export const TWIN_HELD = plane({
  options: OPTIONS["twin held"],
  allowPositionals: true,
  prepare(values, positionals, io) {
    const [given, ...rest] = positionals;
    const sub = given ?? "list";
    if (sub !== "list" && sub !== "release" && sub !== "edit" && sub !== "decline")
      throw new UsageError(TWIN_HELD_USAGE);
    const takes: readonly string[] = HELD_FLAGS[sub];
    for (const flag of ["answer", "model", "note", "reviewed-version"] as const)
      if (values[flag] !== undefined && !takes.includes(flag))
        throw new UsageError(
          `--${flag} is ${flag === "reviewed-version" ? "a decision's" : flag === "note" ? "decline's" : "edit's"}: engram twin held ${sub} takes ${takes.length === 0 ? "none" : takes.map((f) => `--${f}`).join(", ")}`,
        );
    if (sub === "list" && rest.length > 0)
      throw new UsageError("engram twin held list takes no item id");
    const itemId =
      sub === "list"
        ? ""
        : oneItemId(rest, `give exactly one held answer's id: engram twin held ${sub} <item-id>`);
    if (sub === "edit" && (values.answer === undefined || values.answer.trim() === ""))
      throw new UsageError(
        "give the answer in your words with --answer <text>, each claim citing its item id as [<item_id>]",
      );
    if (values.model !== undefined && values.model.trim() === "")
      throw new UsageError("--model names the model that wrote the prose: give its id");
    if (sub === "decline" && (values.note === undefined || values.note.trim() === ""))
      throw new UsageError(
        "give the decline's reason with --note <text>; the event records it, and the asker is never shown it",
      );
    const version = reviewedVersionOf(values["reviewed-version"]);
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: clock.io,
      flags: values,
      session:
        sub === "list"
          ? { requireStore: false, readOnlyStore: true, writesNothing: true }
          : ({ requireStore: false } as const),
      actor: () => actor,
      json: values.json === true,
      sub,
      itemId,
      answer: values.answer ?? "",
      model: values.model,
      note: values.note ?? "",
      version,
    };
  },
  request: (p, actor) => {
    const who = must(actor);
    const pin = p.version === undefined ? {} : { reviewed_version: p.version };
    if (p.sub === "list") return { route: "list" as const, body: { actor: who } };
    if (p.sub === "release")
      return { route: "release" as const, body: { actor: who, item_id: p.itemId, ...pin } };
    if (p.sub === "edit")
      return {
        route: "edit" as const,
        body: {
          actor: who,
          item_id: p.itemId,
          reply: { answer: p.answer },
          ...(p.model === undefined ? {} : { model: p.model }),
          ...pin,
        },
      };
    // A held answer waits in its owner's own person scope: the decline is the refusal of that request.
    return {
      route: "decline" as const,
      body: {
        actor: who,
        item_id: p.itemId,
        reason: p.note,
        ...(Scope.safeParse(who.id).success ? { to: who.id } : {}),
        ...pin,
      },
    };
  },
  call: async (conn, request): Promise<HeldAnswerOut> => {
    if (request.route === "list")
      return {
        kind: "list",
        list: holdResult(
          await conn.client.POST("/api/v1/twin/held", { body: request.body }),
        ) as unknown as { answered: boolean; person: string; held: HeldAnswer[]; policy: string },
      };
    if (request.route === "decline")
      return {
        kind: "decline",
        gate: holdResult(
          await conn.client.POST("/api/v1/approvals/refuse", { body: request.body }),
        ) as unknown as {
          decision: MemoryEvent["decision"];
          event: MemoryEvent;
          events: MemoryEvent[];
        },
      };
    const act =
      request.route === "release"
        ? holdResult(await conn.client.POST("/api/v1/twin/held/release", { body: request.body }))
        : holdResult(await conn.client.POST("/api/v1/twin/held/edit", { body: request.body }));
    return { kind: "act", act: act as unknown as HoldActAnswer };
  },
  print(p, _actor, answer, conn) {
    if (answer.kind === "list") {
      const { list } = answer;
      const code = list.answered ? 0 : 1;
      if (p.json) return { code, out: json(list) };
      return {
        code,
        out: text([...heldAnswerLines(list), `policy ${list.policy}`, logHint(conn)]),
      };
    }
    if (answer.kind === "decline") {
      const { event, events } = answer.gate;
      // A refusal is recorded under its own rule; a denied one is any other.
      const code = event.policy_id === APPROVAL_REFUSED_ID ? 0 : 1;
      if (p.json) return { code, out: json(answer.gate) };
      const lines = decisionLines(event, null);
      for (const e of events.slice(1)) lines.push(eventLine(e));
      return { code, out: text([...lines, logHint(conn)]) };
    }
    const r = answer.act;
    const code = r.outcome === "denied" ? 1 : 0;
    if (p.json) return { code, out: json(r) };
    const shown = r.delivered ?? r.answer;
    const check = r.check;
    // Core's message opens with what happened: released, edited, or not released and why.
    const lines = [
      r.message,
      ...decisionLines(r.event, null),
      ...(check === null || check.uncited.length === 0
        ? []
        : [`removed uncited ${check.uncited.map((x) => `${x.written} (${x.why})`).join(", ")}`]),
      ...(r.notice === null ? [] : [`notice ${r.notice} left for the person`]),
      ...(shown === null
        ? []
        : [
            "",
            r.outcome === "released"
              ? "the text its asker is given:"
              : "the answer as it now waits:",
            ...printableLines(shown.text).map((l) => `  ${l}`),
          ]),
      "",
      logHint(conn),
    ];
    return { code, out: text(lines) };
  },
});

type HeldAnswerOut =
  | {
      kind: "list";
      list: { answered: boolean; person: string; held: HeldAnswer[]; policy: string };
    }
  | {
      kind: "decline";
      gate: { decision: MemoryEvent["decision"]; event: MemoryEvent; events: MemoryEvent[] };
    }
  | { kind: "act"; act: HoldActAnswer };

/**
 * `engram twin delivered` (card TW18): the answers held for a person's
 * review that the actor asked for, one POST /twin/delivered: a copy of each
 * released answer's text, or the one refusal. Appends nothing; exit 0. A
 * server under --insecure-loopback refuses it (403), the asker self-asserted.
 */
export const TWIN_DELIVERED = plane({
  options: OPTIONS["twin delivered"],
  allowPositionals: false,
  prepare(values, _positionals, io) {
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: clock.io,
      flags: values,
      session: { requireStore: false, mustExist: true, readOnlyStore: true, writesNothing: true },
      actor: () => actor,
      json: values.json === true,
    };
  },
  request: (_p, actor) => ({ actor: must(actor) }),
  call: async (conn, body) =>
    holdResult(await conn.client.POST("/api/v1/twin/delivered", { body })) as unknown as {
      deliveries: TwinDelivery[];
      policy: string;
    },
  print(p, actor, r, conn) {
    if (p.json) return { code: 0, out: json(r) };
    return {
      code: 0,
      out: text([
        ...deliveredLines(must(actor).id, r.deliveries),
        `policy ${r.policy}`,
        logHint(conn),
      ]),
    };
  },
});

/** `engram twin <subcommand>` (card TW6): profile, ask (card TW13), ask-person and asks (card TW16), disclosures (card TW14), interview (card TW9), and hold, held and delivered (card TW18); later twin cards add theirs. */
export async function twinCommand(args: string[], io: Io): Promise<number> {
  const [sub, ...rest] = args;
  if (sub === "profile") return runPlane(TWIN_PROFILE, rest, io);
  // Card TW16: a question sent to the person, and the asker's list.
  if (sub === "ask-person") return runPlane(TWIN_ASK_PERSON, rest, io);
  if (sub === "asks") return runPlane(TWIN_ASKS, rest, io);
  // Card TW8: the person confirms a guess.
  if (sub === "confirm") return runPlane(TWIN_CONFIRM, rest, io);
  // Card TW19: the person's voice profile.
  if (sub === "voice") return runPlane(TWIN_VOICE, rest, io);
  // Card TW13: a question to a person's twin, read as the actor.
  if (sub === "ask") return runPlane(TWIN_ASK, rest, io);
  // Card TW14: the actor's own record of what was told to whom.
  if (sub === "disclosures") return runPlane(TWIN_DISCLOSURES, rest, io);
  // Card TW17: the twin responder, an ask's evidence and an answer submitted.
  if (sub === "answer") {
    if (rest.some((a) => a === "--reply" || a.startsWith("--reply=")))
      return runPlane(TWIN_ANSWER, rest, io);
    return runPlane(TWIN_ANSWER_EVIDENCE, rest, io);
  }
  // Card TW9: the interview, typed by the person.
  if (sub === "interview") return (await import("./twin.ts")).twinInterviewCommand(rest, io);
  // Card TW18: the review-first marks, the held answers, and the asker's deliveries.
  if (sub === "hold") return runPlane(TWIN_HOLD, rest, io);
  if (sub === "held") return runPlane(TWIN_HELD, rest, io);
  if (sub === "delivered") return runPlane(TWIN_DELIVERED, rest, io);
  throw new UsageError(
    `engram twin takes profile, confirm, voice, ask, answer, ask-person, asks, disclosures, interview, hold, held or delivered, not ${JSON.stringify(sub ?? "")}`,
  );
}

/**
 * `engram twin confirm <item-id> [--check]` (card TW8, ADR 0063 decision 5):
 * the person states a guess as their own, one POST /twin/confirm as a
 * user-sourced actor (in process the CLI is the machine's user, ADR 0049's
 * limit; over --server the credential decides). The plane writes the
 * statement and retires the guess, or refuses with one deny event. --check is
 * POST /twin/confirm/check: the decision, nothing written. Exit 0 when
 * confirmed, held or unchanged (or a check that would allow), 1 otherwise.
 */
export const TWIN_CONFIRM = plane({
  options: OPTIONS["twin confirm"],
  allowPositionals: true,
  prepare(values, positionals, io) {
    const itemId = oneItemId(
      positionals,
      "give exactly one item id: engram twin confirm <item-id>",
    );
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: clock.io,
      flags: values,
      session:
        values.check === true
          ? { requireStore: false, readOnlyStore: true, writesNothing: true }
          : { requireStore: false },
      actor: () => actor,
      json: values.json === true,
      itemId,
      check: values.check === true,
    };
  },
  request: (p, actor) => ({ check: p.check, body: { actor: must(actor), item_id: p.itemId } }),
  call: async (conn, request) =>
    request.check
      ? {
          kind: "check" as const,
          check: result(
            await conn.client.POST("/api/v1/twin/confirm/check", { body: request.body }),
          ) as unknown as WriteCheckResult,
        }
      : {
          kind: "confirm" as const,
          confirmed: result(
            await conn.client.POST("/api/v1/twin/confirm", { body: request.body }),
          ) as unknown as Confirmed & { policy: string },
        },
  print: (p, _actor, answer, conn) => {
    if (answer.kind === "check") {
      const c = answer.check;
      return {
        code: c.decision === "allow" ? 0 : 1,
        out: p.json
          ? json(c)
          : text([
              `check: ${c.decision} (${c.policy_id}): ${nextStepOf(c.reason).reason}`,
              ...(nextStepOf(c.reason).next === null
                ? []
                : [`next step: ${nextStepOf(c.reason).next}`]),
              "nothing was written",
            ]),
      };
    }
    const c = answer.confirmed;
    return {
      code: c.outcome === "denied" ? 1 : 0,
      out: p.json
        ? json(c)
        : text([
            c.message,
            // Card TW8's review, finding 9: the words stated, beside the ids.
            ...(c.item === null ? [] : [`words: ${contentText(c.item)}`]),
            ...(c.event === null ? [] : decisionLines(c.event, c.item)),
            ...(c.retired === null
              ? []
              : [
                  `guess ${c.retired.item_id} ${c.retired.decision}: retired (${c.retired.policy_id})`,
                ]),
            ...(c.ended.length === 0 ? [] : [`the slot's facts ended: ${c.ended.join(", ")}`]),
            ...(c.link === null ? [] : [confirmLinkLine(c.link)]),
            logHint(conn),
          ]),
    };
  },
});

// ---------------------------------------------------------------------------
// Card TW19 (ADR 0070): `engram twin voice`, the person's own voice profile.

const VOICE_ACTS = ["show", "write", "lock", "unlock", "seen", "prompt", "label"] as const;
type VoiceAct = (typeof VOICE_ACTS)[number];
const VOICE_USAGE =
  "engram twin voice [show] | write --file <profile.json> [--sample <file>]... | lock | unlock | seen | prompt --intent <text> [--thread <file>] [--audience <a>] | label --draft <file> --to <id> --model <m> [--hide-label]";
/** Each act's own flags; any other act refuses them. */
const VOICE_FLAGS: Record<VoiceAct, readonly string[]> = {
  show: [],
  write: ["file", "sample"],
  lock: [],
  unlock: [],
  seen: [],
  prompt: ["intent", "thread", "audience"],
  label: ["draft", "to", "model", "hide-label"],
};

const voiceFile = (io: Io, flag: string, path: string): string => {
  try {
    return readFileSync(resolve(io.cwd, path), "utf8");
  } catch {
    throw new UsageError(`--${flag} ${path} is not a readable file`);
  }
};

interface VoiceLine {
  item_id: string;
  standing: string;
  status: string;
  kind: string;
  lines: string[];
  problems: { field: string; rule: string; why: string }[];
}
interface VoiceShown {
  answered: boolean;
  person: string;
  voice: VoiceLine | null;
  all: VoiceLine[];
  lock: TwinVoiceResponse["lock"];
  policy: string;
}
interface VoiceLockShown {
  decision: string;
  outcome: string;
  lock: VoiceShown["lock"];
  event: MemoryEvent | null;
  policy: string;
}

const lockWords = (l: VoiceShown["lock"]) =>
  `${voiceLockText(l)}${l.notice ? " (engram twin voice seen)" : ""}`;

/**
 * `engram twin voice [act]` (card TW19, ADR 0070): the person's voice
 * profile through the generated client, as a user-sourced actor (in process
 * the CLI is the machine's user, ADR 0049's limit; over --server the
 * credential decides). show is POST /twin/voice; write is
 * /twin/voice/write, the person's own voice, which replaces the one they
 * have; lock, unlock and seen are /twin/voice/lock and /twin/voice/seen;
 * prompt is /twin/voice/prompt, no model called; label is
 * /twin/voice/label. Confirming a learned voice is `engram twin confirm`.
 */
export const TWIN_VOICE: PlaneCommand<
  (typeof OPTIONS)["twin voice"],
  Prepared & { act: VoiceAct; body: Record<string, unknown> },
  { act: VoiceAct; body: Record<string, unknown> },
  { act: VoiceAct; data: Record<string, unknown> }
> = {
  options: OPTIONS["twin voice"],
  allowPositionals: true,
  prepare(values, positionals, io) {
    const [given, ...rest] = positionals;
    const act = (given ?? "show") as VoiceAct;
    if (!VOICE_ACTS.includes(act) || rest.length > 0) throw new UsageError(VOICE_USAGE);
    const named = Object.keys(VOICE_FLAGS).flatMap((a) => VOICE_FLAGS[a as VoiceAct]);
    for (const flag of named)
      if (
        (values as Record<string, unknown>)[flag] !== undefined &&
        !VOICE_FLAGS[act].includes(flag)
      )
        throw new UsageError(`--${flag} is not engram twin voice ${act}'s: ${VOICE_USAGE}`);
    const body: Record<string, unknown> = {};
    if (act === "write") {
      if (values.file === undefined) throw new UsageError("write takes --file <profile.json>");
      try {
        body.voice = JSON.parse(voiceFile(io, "file", values.file));
      } catch (e) {
        if (e instanceof UsageError) throw e;
        throw new UsageError(`--file ${values.file} is not JSON`);
      }
      const samples = (values.sample ?? []).map((f) => ({
        id: basename(f, extname(f)),
        text: voiceFile(io, "sample", f),
      }));
      if (samples.length > 0) body.samples = samples;
    }
    if (act === "lock" || act === "unlock") body.locked = act === "lock";
    if (act === "prompt") {
      if (values.intent === undefined) throw new UsageError("prompt takes --intent <text>");
      body.intent = values.intent;
      if (values.thread !== undefined) body.thread = voiceFile(io, "thread", values.thread);
      if (values.audience !== undefined) body.audience = values.audience;
    }
    if (act === "label") {
      if (values.draft === undefined || values.to === undefined || values.model === undefined)
        throw new UsageError("label takes --draft <file>, --to <id> and --model <provider/model>");
      body.draft = voiceFile(io, "draft", values.draft);
      body.audience = values.to;
      body.model = values.model;
      if (values["hide-label"] === true) body.hide_label = true;
    }
    const clock = callClock(values, io);
    const actor = buildActor(values, values.owner, "user");
    return {
      io: clock.io,
      flags: values,
      session: { requireStore: false },
      actor: () => actor,
      json: values.json === true,
      act,
      body,
    };
  },
  request: (p, actor) => ({ act: p.act, body: { actor: must(actor), ...p.body } }),
  call: async (conn, { act, body }) => {
    const path =
      act === "show"
        ? "/api/v1/twin/voice"
        : act === "write"
          ? "/api/v1/twin/voice/write"
          : act === "lock" || act === "unlock"
            ? "/api/v1/twin/voice/lock"
            : act === "seen"
              ? "/api/v1/twin/voice/seen"
              : act === "prompt"
                ? "/api/v1/twin/voice/prompt"
                : "/api/v1/twin/voice/label";
    const post = conn.client.POST as unknown as (
      path: string,
      init: { body: unknown },
    ) => Promise<Parameters<typeof result>[0]>;
    return { act, data: result(await post(path, { body })) as Record<string, unknown> };
  },
  print: (p, _actor, { act, data }, conn) => {
    if (p.json) {
      const refused =
        (data.event as MemoryEvent | null | undefined)?.decision === "deny" ||
        data.answered === false;
      return { code: refused ? 1 : 0, out: json(data) };
    }
    if (act === "show") {
      const v = data as unknown as VoiceShown;
      if (!v.answered)
        return {
          code: 1,
          out: text([`${v.person} reads only its own voice, from its own person context`]),
        };
      const lines = [
        v.voice === null
          ? `voice of ${v.person}: none that passes its check`
          : `voice of ${v.person}: ${v.voice.item_id}, ${v.voice.standing === "confirmed" ? "your own" : "a guess your agent learned; engram twin confirm makes it yours"}`,
        `lock: ${lockWords(v.lock)}`,
      ];
      for (const e of v.all) {
        lines.push(
          `${e.item_id} ${e.standing} ${e.status} (${e.kind})${e.problems.length === 0 ? "" : `: fails its check, never used: ${e.problems.map((x) => `${x.field} ${x.rule}`).join("; ")}`}`,
        );
        for (const l of e.lines) lines.push(`  ${l.replaceAll("\n", " / ")}`);
      }
      return { code: 0, out: text([...lines, `policy ${v.policy}`, logHint(conn)]) };
    }
    if (act === "write") {
      const w = data as {
        message: string;
        problems: { why: string }[];
        left_out: { id: string; reason: string }[];
        masked: number;
        item: MemoryItem | null;
        event: MemoryEvent | null;
      };
      return {
        code: w.event?.decision === "deny" ? 1 : 0,
        out: text([
          w.message,
          ...w.problems.map((x) => `problem: ${x.why}`),
          ...w.left_out.map((l) => `sample ${l.id} left out: ${l.reason.replaceAll("_", " ")}`),
          ...(w.masked === 0 ? [] : [`exemplars masked: ${w.masked}`]),
          ...(w.event === null ? [] : decisionLines(w.event, w.item)),
          logHint(conn),
        ]),
      };
    }
    if (act === "lock" || act === "unlock" || act === "seen") {
      const l = data as unknown as VoiceLockShown;
      return {
        code: l.decision === "deny" ? 1 : 0,
        out: text([
          l.event === null
            ? "unchanged: nothing was written"
            : `${l.event.decision} (${l.event.policy_id}): ${l.event.reason}`,
          `lock: ${lockWords(l.lock)}`,
          logHint(conn),
        ]),
      };
    }
    if (act === "prompt") {
      const q = data as {
        answered: boolean;
        reason: string;
        system: string | null;
        user: string | null;
      };
      return {
        code: q.answered ? 0 : 1,
        out: text(q.answered ? [q.reason, "", q.system ?? "", "", q.user ?? ""] : [q.reason]),
      };
    }
    const l = data as {
      answered: boolean;
      reason: string;
      answer: {
        text: string;
        stamp: {
          model: string | null;
          audience: string;
          labelled: boolean;
          style: StyleMarkShape;
        };
      } | null;
    };
    if (!l.answered || l.answer === null) return { code: 1, out: text([l.reason]) };
    const st = l.answer.stamp;
    return {
      code: 0,
      out: text([
        l.answer.text,
        "",
        `stamp: generated by ${st.model}, to ${st.audience}, ${st.labelled ? "labelled" : "label hidden by you, to yourself alone"}; ${styleMarkText(st.style)}`,
        // Card TW19's review: which features differ, and by how much.
        ...(styleGapsText(st.style) === null ? [] : [styleGapsText(st.style) as string]),
        ...(l.reason.includes("the label stays")
          ? [l.reason.slice(l.reason.indexOf("the label stays"))]
          : []),
      ]),
    };
  },
};

export function readCommand(args: string[], io: Io): Promise<number> {
  return runPlane(READ, args, io);
}
export function guardCommand(args: string[], io: Io): Promise<number> {
  // Card GV23: `engram guard stats` is the operator's statistics; any other words are a question.
  const at = statsAt(args);
  if (at >= 0) return runPlane(GUARD_STATS, [...args.slice(0, at), ...args.slice(at + 1)], io);
  return runPlane(GUARD, args, io);
}
export function writeCommand(args: string[], io: Io): Promise<number> {
  return runPlane(WRITE, args, io);
}
export function checkCommand(args: string[], io: Io): Promise<number> {
  return runPlane(CHECK, args, io);
}
export function promoteCommand(args: string[], io: Io): Promise<number> {
  return runPlane(PROMOTE, args, io);
}
/**
 * Where `answer` stands as the subcommand of `engram review` (card TW16): the
 * first argument that is no flag and no flag's value, wherever the flags
 * stand (the TUI's form puts the workspace's flags first); -1 when the
 * subcommand is another.
 */
function answerAt(args: readonly string[]): number {
  const takes = (name: string) => {
    const spec =
      (OPTIONS["review answer"] as Record<string, OptionSpec | undefined>)[name] ??
      (OPTIONS.review as Record<string, OptionSpec | undefined>)[name];
    return spec?.type === "string";
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--") return args[i + 1] === "answer" ? i + 1 : -1;
    if (a.startsWith("--")) {
      if (!a.includes("=") && takes(a.slice(2))) i++;
      continue;
    }
    if (a.startsWith("-") && a.length > 1) continue;
    return a === "answer" ? i : -1;
  }
  return -1;
}

export function reviewCommand(args: string[], io: Io): Promise<number> {
  // Card TW16: the owner answers a question asked of them.
  const at = answerAt(args);
  if (at >= 0) return runPlane(REVIEW_ANSWER, [...args.slice(0, at), ...args.slice(at + 1)], io);
  return runPlane(REVIEW, args, io);
}
export function supersedeCommand(args: string[], io: Io): Promise<number> {
  return runPlane(SUPERSEDE, args, io);
}
export function grantsCommand(args: string[], io: Io): Promise<number> {
  return runPlane(GRANTS, args, io);
}
export function consentCommand(args: string[], io: Io): Promise<number> {
  return runPlane(CONSENT, args, io);
}
export function withholdCommand(args: string[], io: Io): Promise<number> {
  return runPlane(WITHHOLD, args, io);
}
export function pauseCommand(args: string[], io: Io): Promise<number> {
  return runPlane(PAUSE, args, io);
}
export function resumeCommand(args: string[], io: Io): Promise<number> {
  return runPlane(RESUME, args, io);
}
export function noticesCommand(args: string[], io: Io): Promise<number> {
  return runPlane(NOTICES, args, io);
}
export function explainCommand(args: string[], io: Io): Promise<number> {
  return runPlane(EXPLAIN, args, io);
}
export function eventsCommand(args: string[], io: Io): Promise<number> {
  return runPlane(EVENTS, args, io);
}
export function retainCommand(args: string[], io: Io): Promise<number> {
  return runPlane(RETAIN, args, io);
}
export function lintCommand(args: string[], io: Io): Promise<number> {
  return runPlane(LINT, args, io);
}
export function simulateCommand(args: string[], io: Io): Promise<number> {
  return runPlane(SIMULATE, args, io);
}
export function policyCommand(args: string[], io: Io): Promise<number> {
  // Card E2.20: the subcommands; a bare `engram policy` shows the policy in force.
  const [sub, ...rest] = args;
  if (sub === "test") return runPlane(POLICY_TEST, rest, io);
  if (sub === "diff") return runPlane(POLICY_DIFF, rest, io);
  if (sub === "history") return runPlane(POLICY_HISTORY, rest, io);
  return runPlane(POLICY, args, io);
}
export function scopesCommand(args: string[], io: Io): Promise<number> {
  return runPlane(SCOPES, args, io);
}
export function exportCommand(args: string[], io: Io): Promise<number> {
  return runPlane(EXPORT, args, io);
}
export function whoCanReadCommand(args: string[], io: Io): Promise<number> {
  return runPlane(WHO_CAN_READ, args, io);
}

/**
 * `engram export [--out <file>] [--recipient <age1...>]... [--passphrase-file <file>]`:
 * one export call (card E9.8). The bundle (docs/bundle.md) is JSONL: a header
 * line, then one row per item core's bundleRows picks, each with its decision
 * events. Optionally encrypted with age and armored. To stdout, or to --out
 * with a one-line summary. Exit 0.
 *
 * With `--subject person:<id>` (card E9.16), a subject access export: the
 * actor is the subject (core's subjectRefusal; --as defaults to it), the
 * bundle goes to --out unchanged, so it imports as any bundle, and stdout
 * gets core's subject access report (subjectAccessOf): the bundle's counts,
 * the decisions on it, and the items derived from it in other scopes, named
 * where the subject may ask for them by id, counted otherwise. The closure
 * reads the log on this machine, so never with --server.
 *
 * Every row carries its portability class (card TW31), which core computes;
 * the summary line counts the rows per class. With `--portable` the bundle
 * keeps the provided and observed rows only, and the summary says what it
 * left out. A subject access export keeps every class, so --subject refuses
 * --portable.
 */
export const EXPORT = plane({
  long: { name: "export", doing: "gathering your items and their events" },
  options: OPTIONS.export,
  allowPositionals: false,
  prepare(values, _positionals, io) {
    const keys = {
      recipients: values.recipient ?? [],
      passphrase:
        values["passphrase-file"] === undefined
          ? undefined
          : readPassphrase(io.cwd, values["passphrase-file"]),
    };
    const subject = values.subject;
    const portable = values.portable === true;
    const explain = values.explain === true;
    if (explain && !portable)
      throw new UsageError("--explain lists what --portable leaves out: give --portable with it");
    if (subject !== undefined) {
      if (portable)
        throw new UsageError(
          "--subject with --portable: a subject access export keeps every class; export with --portable without --subject for a portable bundle",
        );
      if (values.out === undefined)
        throw new UsageError(
          "--subject needs --out <file>: the bundle goes to the file and the report to stdout",
        );
      if (serverOf(io, values) !== undefined)
        throw new UsageError(
          "--subject reads the log on this machine for the closure report: not with --server",
        );
    }
    // Export writes nothing: the actor names no source (decision D4).
    const actor = buildActor(
      subject !== undefined && values.as === undefined && values.owner === undefined
        ? { ...values, as: subject }
        : values.as === undefined
          ? values
          : { ...values, as: quotedId(values.as) },
      values.owner,
      undefined,
      // Card GV72: a person an older log names so takes their memory by that id.
      values.as === undefined ? undefined : quotedId(values.as),
    );
    const refusal = subject === undefined ? undefined : subjectRefusal(actor, subject);
    if (refusal !== undefined) throw new UsageError(refusal);
    return {
      io,
      flags: { db: values.db, policy: values.policy, server: values.server },
      session: { requireStore: false, mustExist: true, readOnlyStore: true },
      actor: () => actor,
      json: false,
      keys,
      out: values.out,
      subject,
      portable,
      explain,
    };
  },
  request: (p, actor) => ({
    actor: must(actor),
    ...(p.portable ? { portable: true } : {}),
    ...(p.explain ? { explain: true } : {}),
  }),
  call: async (conn, body) =>
    result(await conn.client.POST("/api/v1/export", { body })) as unknown as {
      rows: BundleRow[];
      left_out?: NotPortable[];
    } & Omit<BundleHeader, "rows">,
  // The bundle is the output: to stdout, or written to --out with a summary line.
  async print(p, actor, answer, conn) {
    const { rows, left_out, ...header } = answer;
    const bundle = await encryptBundle(bundleText(header, rows), p.keys);
    const events = rows.reduce((n, r) => n + r.events.length, 0);
    // Without --out the bundle is stdout, so what --explain lists goes to stderr.
    if (p.out === undefined)
      return { code: 0, out: bundle, ...(left_out ? { err: leftOutLines(left_out) } : {}) };
    writeFileSync(resolve(p.io.cwd, p.out), bundle, "utf8");
    const sealed =
      p.keys.passphrase !== undefined
        ? ", encrypted with a passphrase"
        : p.keys.recipients.length > 0
          ? `, encrypted to ${plural(p.keys.recipients.length, "recipient")}`
          : "";
    const line =
      `exported ${plural(rows.length, "item")} with ${plural(events, "event")} as ${must(actor).id} under ${header.policy} to ${p.out}${sealed}\n` +
      classLines(header) +
      (left_out ? leftOutLines(left_out) : "");
    if (p.subject === undefined || !conn.workspace) return { code: 0, out: line };
    const ws = conn.workspace;
    const report = subjectAccessOf(
      ws.open(true).db,
      ws.policy,
      must(actor),
      rows,
      header.exported_at,
    );
    return { code: 0, out: `${line}${subjectText(report)}` };
  },
});

/**
 * The rows per portability class a bundle's header counts, and for a portable
 * export what it left out (card TW31); nothing for a header without counts.
 */
export function classLines(header: Omit<BundleHeader, "rows">): string {
  const { classes, omitted } = header;
  if (classes === undefined || omitted === undefined) return "";
  const kept =
    header.portable === true ? PORTABILITY_CLASSES.filter(isPortable) : PORTABILITY_CLASSES;
  const lines = [`  by portability class: ${kept.map((c) => `${c} ${classes[c]}`).join(", ")}`];
  if (header.portable === true)
    lines.push(
      `  left out as not portable: ${PORTABILITY_CLASSES.filter((c) => !isPortable(c))
        .map((c) => `${c} ${omitted[c]}`)
        .join(
          ", ",
        )}${omitted.adopted > 0 ? " (--explain names the step that makes an adopted memory yours)" : ""}`,
    );
  return `${lines.join("\n")}\n`;
}

/** What `--portable --explain` lists: each row left out, its class, why, and the next step. */
export function leftOutLines(rows: readonly NotPortable[]): string {
  if (rows.length === 0) return "  left out: nothing\n";
  const lines = rows.flatMap((r) => [
    `  left out ${r.item_id} (${r.portability}): ${r.reason}`,
    ...(r.next === null ? [] : [`    next: ${r.next}`]),
  ]);
  return `${lines.join("\n")}\n`;
}

/**
 * A confirmation's link as `engram twin confirm` prints it: the statement's
 * event by its seq, or, from a server under --noninterference, which answers
 * none (card GV31), by its time.
 */
export function confirmLinkLine(link: {
  item_id: string;
  proposal_id: string;
  delegated?: boolean;
  seq?: number;
  confirmed_at: string;
}): string {
  const at = typeof link.seq === "number" ? `seq ${link.seq}` : `at ${link.confirmed_at}`;
  return `link: ${link.item_id} states ${link.proposal_id}${link.delegated ? ", delegated" : ""} (read from the statement's event, ${at})`;
}

/** The subject access report as `engram export --subject` prints it. */
export function subjectText(r: SubjectAccessReport): string {
  const counts = (m: Record<string, number>) =>
    Object.entries(m)
      .map(([k, n]) => `${k} ${n}`)
      .join(", ") || "none";
  const lines = [
    `subject access export for ${r.subject} at ${r.at} under ${r.policy.id} v${r.policy.version}`,
    `  scopes read: ${r.scopes.read.join(", ") || "none"}${r.scopes.not_read > 0 ? `; ${r.scopes.not_read} named but not readable at the person level` : ""}`,
    `  items: ${r.items.total} (${counts(r.items.by_status)}); by class: ${counts(r.items.by_class)}; by scope level: ${counts(r.items.by_level)}`,
    `  by portability class: ${PORTABILITY_CLASSES.map((c) => `${c} ${r.items.by_portability[c]}`).join(", ")}`,
    `  decisions on them: ${r.decisions.total}`,
  ];
  for (const [op, by] of Object.entries(r.decisions.by_op)) lines.push(`    ${op}: ${counts(by)}`);
  const d = r.derived;
  // A report made under --noninterference counts nothing out of the subject's
  // reach (card GV31): its count is then the named items, said to be no more.
  const total = (named: number, withheld: number | undefined) =>
    withheld === undefined
      ? `${named} named; those out of your reach are not counted`
      : `${named + withheld}`;
  lines.push(`derived items in other scopes: ${total(d.shown.length, d.withheld)}`);
  for (const x of d.shown)
    lines.push(
      `  ${x.id} (${x.portability})${x.from.length === 0 ? "" : ` from ${x.from.join(", ")}`}`,
    );
  if ((d.withheld ?? 0) > 0)
    lines.push(`  ${d.withheld} more out of your reach: counted, not named`);
  for (const [label, a] of [
    ["your own items in scopes not read", r.owned_elsewhere],
    ["items granted to you outside the bundle", r.granted],
  ] as const) {
    lines.push(`${label}: ${total(a.shown.length, a.withheld)}`);
    for (const id of a.shown) lines.push(`  ${id}`);
    if ((a.withheld ?? 0) > 0)
      lines.push(`  ${a.withheld} more out of your reach: counted, not named`);
  }
  lines.push(`your own events the bundle does not carry: ${r.own_events_elsewhere.total}`);
  for (const [op, by] of Object.entries(r.own_events_elsewhere.by_op))
    lines.push(`  ${op}: ${counts(by)}`);
  for (const n of r.notes) lines.push(`note: ${n}`);
  return `${lines.join("\n")}\n`;
}

/** One planned row of an import: where it came from, its source and the scope it goes to. */
export interface Planned {
  from: string;
  scope: string;
  lineage: readonly string[];
  source: ImportRow | ImportSource;
  /** What the parser changed about the row, reported beside its decision. */
  note: string | null;
}

/** What a row of the import did. */
export interface ImportedRow {
  from: string;
  to: string;
  kind: string;
  decision: MemoryEvent["decision"];
  status: MemoryItem["status"] | null;
  policy_id: string;
  reason: string;
  note: string | null;
}

/** An import's outcome, as `engram import --json` prints it. */
export interface ImportReport {
  importer: string;
  actor: string;
  source: "bundle" | "claude" | "ingest";
  rows: number;
  allowed: number;
  denied: number;
  lineage_dropped: number;
  id_map: Record<string, string>;
  decisions: ImportedRow[];
}

/** A file an import reads, refused over MAX_INPUT_BYTES before it is read. */
function readInput(file: string, flag: string, io: Io): Buffer {
  const path = resolve(io.cwd, file);
  try {
    const size = statSync(path).size;
    if (size > MAX_INPUT_BYTES)
      throw new UsageError(
        `${flag}${file} is ${size} bytes; engram import reads files of at most ${MAX_INPUT_BYTES} bytes (64 MiB): split the bundle, or export fewer scopes`,
      );
    return readFileSync(path);
  } catch (e) {
    if (e instanceof UsageError) throw e;
    throw new UsageError(`${flag}${file}: ${(e as Error).message}`);
  }
}

/** The rows of a pasted Claude memory list, each a semantic memory in `scope` as an import. */
function claudeRows(file: string, scope: string, confidence: number, at: string, io: Io) {
  const text = readInput(file, "--claude ", io).toString("utf8");
  return parseClaudeMemory(text, at).map(
    (e): Planned => ({
      from: `line ${e.line}`,
      scope,
      lineage: [],
      note: e.note,
      source: {
        class: "semantic",
        content: e.text,
        confidence,
        valid_from: e.valid_from ?? at,
        valid_to: null,
        ttl: null,
        status: "candidate",
        provenance: { kind: "import" },
        ref: `claude-memory:${e.section === null ? "" : `${e.section}:`}line-${e.line}`,
      },
    }),
  );
}

/** The rows of a bundle file, decrypted first when it is an age file. */
async function bundleRowsOf(
  file: string,
  values: { identity?: string[]; "passphrase-file"?: string; scope?: string },
  io: Io,
): Promise<Planned[]> {
  const bytes = readInput(file, "", io);
  const text = isEncrypted(bytes)
    ? await decryptBundle(
        bytes,
        (values.identity ?? []).flatMap((f) => readIdentities(io.cwd, f)),
        values["passphrase-file"] === undefined
          ? undefined
          : readPassphrase(io.cwd, values["passphrase-file"]),
      )
    : bytes.toString("utf8");
  return parseBundle(text).rows.map((row) => ({
    from: row.item.id,
    scope: values.scope ?? row.item.scope,
    lineage: row.item.lineage,
    source: row,
    note: null,
  }));
}

/**
 * `engram import <bundle> | --claude <file>`: every row one Plane.write (card
 * E9.8, decision item 55) by the dedicated import actor `import:<importer>`,
 * as core's importedWrite makes it: kind the least trusted of what the row
 * claims, import and the importer's source (user at the terminal; card
 * TW1), owned by the importer, status candidate (a retired row
 * retired), no grants, a new id; the gate decides each. Rows are written in
 * core's importOrder (each after the rows its lineage names), and a lineage
 * pointer is mapped to the new id of a row already allowed, else dropped and
 * counted. Prints the id map and each decision. Exit 0 when every row was
 * allowed, 1 when any was denied.
 */
export async function importCommand(args: string[], io: Io): Promise<number> {
  const { values, positionals } = parse(args, OPTIONS.import, true);
  const [file, ...rest] = positionals;
  if (rest.length > 0 || (file === undefined) === (values.claude === undefined))
    throw new UsageError(
      "give exactly one source: engram import <bundle.jsonl> or engram import --claude <memory.txt>",
    );
  if (values.scope !== undefined && !Scope.safeParse(values.scope).success)
    throw new UsageError(
      `--scope ${values.scope} is not a scope (person:<id>, role:<id>, team:<id> or org)`,
    );
  const confidence = checkNumber("--confidence", values.confidence);
  if (confidence !== undefined && values.claude === undefined)
    throw new UsageError("--confidence applies to --claude only; a bundle row keeps its own");
  const clock = callClock(values, io);
  // The importer writes nothing itself. Its import actor writes every row,
  // never with the user source engram write sets: core chooses each row's
  // source (importedWrite), the least trusted of the row's claim, import and
  // the importer's source (card TW1). The importer is the person at the
  // terminal, source user, as for engram write, so it lowers nothing; an
  // agent's import (the MCP tool) passes its own source, model.
  const importer = buildActor(values, values.owner);
  const importing: Importer = { ...importer, source: "user" };
  const planned = await planImport(
    {
      ...(file === undefined ? {} : { file }),
      ...(values.claude === undefined ? {} : { claude: values.claude }),
    },
    {
      scope: values.scope,
      confidence,
      identity: values.identity,
      "passphrase-file": values["passphrase-file"],
    },
    importer,
    clock.at,
    io,
  );
  const { conn } = session(clock.io, values, { requireStore: true }, () => importer);
  try {
    if (conn.workspace !== null)
      tell(io, conn.workspace.deps.db, "import", `writing ${plural(planned.length, "row")}`, false);
    const report = await importRows(
      conn.client,
      importing,
      planned,
      io.newId,
      values.claude === undefined ? "bundle" : "claude",
    );
    if (values.json) io.out(`${JSON.stringify(report, null, 2)}\n`);
    else
      io.out(
        `${[
          `import as ${report.actor} for ${importer.id}: ${plural(report.rows, "row")}, ${report.allowed} allowed, ${report.denied} denied${report.lineage_dropped > 0 ? `, ${plural(report.lineage_dropped, "lineage pointer")} dropped (to a version not imported)` : ""}`,
          ...report.decisions.map(
            (r) =>
              `  ${r.from} -> ${r.to}: ${r.decision}${r.status === null ? "" : ` as ${r.status}`}, kind ${r.kind}: ${r.reason} (${r.policy_id})${r.note === null ? "" : `; ${r.note}`}`,
          ),
          logHint(conn),
        ].join("\n")}\n`,
      );
    return report.denied === 0 ? 0 : 1;
  } finally {
    conn.close();
  }
}

/**
 * The rows an import will write (card E9.8): a bundle file's, decrypted
 * first when it is an age file, or a pasted Claude memory list's, each a
 * semantic memory in `values.scope`, else the importer's person scope. One
 * function for `engram import` and the import tool (card E8.20).
 */
export async function planImport(
  source: { file?: string; claude?: string },
  values: {
    scope?: string | undefined;
    confidence?: number | undefined;
    identity?: string[] | undefined;
    "passphrase-file"?: string | undefined;
  },
  importer: Actor,
  at: string,
  io: Io,
): Promise<Planned[]> {
  if (source.claude !== undefined) {
    const scope = values.scope ?? (Scope.safeParse(importer.id).success ? importer.id : undefined);
    if (scope === undefined)
      throw new UsageError(`${importer.id} is not a scope: give the target with --scope <scope>`);
    return claudeRows(source.claude, scope, values.confidence ?? 0.7, at, io);
  }
  return bundleRowsOf(source.file as string, values, io);
}

/**
 * Writes the planned rows (card E9.8, decision item 55), each one call of
 * POST /items by the import actor `import:<importer>` as core's importedWrite
 * makes it, in core's importOrder, each lineage pointer mapped to the new id
 * of a row already allowed, else dropped and counted. One function for
 * `engram import` and the import tool (card E8.20).
 */
export async function importRows(
  client: Connection["client"],
  importer: Importer,
  planned: readonly Planned[],
  newId: () => string,
  source: ImportReport["source"],
  send?: (actor: Actor, item: MemoryItem) => Promise<unknown>,
): Promise<ImportReport> {
  const ids = new Map<string, string>();
  const rows: ImportedRow[] = [];
  let dropped = 0;
  for (const p of importOrder([...planned])) {
    const lineage = mapLineage(p.lineage, ids);
    dropped += lineage.dropped;
    const to = newId();
    const { actor, item } = importedWrite(importer, p.source, {
      id: to,
      scope: p.scope,
      lineage: lineage.lineage,
    });
    // Card TW62: an agent's import as its person sends each row to its own route.
    const answer =
      send === undefined
        ? result(await client.POST("/api/v1/items", { body: { actor, item } }))
        : await send(actor, item);
    const { item: stored, event } = answer as unknown as {
      item: MemoryItem | null;
      event: MemoryEvent;
    };
    if (event.decision === "allow") ids.set(p.from, to);
    rows.push({
      from: p.from,
      to,
      kind: event.item?.provenance.kind ?? actor.source ?? item.provenance.kind,
      decision: event.decision,
      status: stored?.status ?? null,
      policy_id: event.policy_id,
      reason: event.reason,
      note: p.note,
    });
  }
  const allowed = rows.filter((r) => r.decision === "allow").length;
  return {
    importer: importer.id,
    actor: importActor(importer, "import").id,
    source,
    rows: rows.length,
    allowed,
    denied: rows.length - allowed,
    lineage_dropped: dropped,
    id_map: Object.fromEntries(ids),
    decisions: rows,
  };
}
