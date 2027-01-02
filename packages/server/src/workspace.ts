// The workspace a server, the CLI and the MCP server act on (card E8.1, ADR
// 0027): the event log, the policy and the store, opened from the same flags
// `engram serve` and every CLI command take. Moved here from packages/cli so
// the server owns what it serves and the CLI imports it (plan
// docs/tasks/gate-b-plan.md, PR 3 item 2). No policy decision is made here
// (AGENTS.md rule 1); the Plane makes them all.
//
// The log is opened on first use: `openWorkspace` loads the policy and builds
// the store at once, so a bad flag is reported before anything else, and
// `open()` opens and migrates the log, which a caller does before its first
// request when it wants the log's errors printed as they are (the CLI). A
// route whose Plane method has not landed (distill) never opens it, nor
// does simulate, which replays on scratch logs of its own (card E8.9).
//
// Every log `open()` opens keeps the hash chain (card E1.6, ADR 0038; the
// lead widened the card to this package in its review fix pass, E1.6-1):
// the CLI, serve, mcp, the hook and the pi package all open the log here, so
// every surface's events chain and a log they share verifies. Salts come from
// node:crypto, since core draws no randomness. `workspaceOf`, the bench
// seams' way in over a log they opened themselves, keeps no chain, so the
// registered runs and X15's query counts do not change.
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  CONTENT_FILES,
  createFilesAdapter,
  createMcpMemoryAdapter,
  deferLettaAdapter,
  NotMemfsRepositoryError,
  type StoreCheck,
  sealFilesAdapter,
  sealLettaAdapter,
} from "@engram/adapters";
import {
  type Actor,
  type Adapter,
  approvalsReady,
  type CommitBatch,
  catchUpTextIndex,
  checkLiveOperatorKey,
  createPlane,
  type Db,
  DEFAULT_AUDIT_SCOPE,
  type DigestKeyReport,
  type DigestKeyring,
  type Durability,
  type DurabilityReport,
  type DurabilityReported,
  digestKeyReport,
  durabilityReport,
  fillApprovals,
  fillOnOpen,
  holdsWrappedKeys,
  ingestRoot,
  type KeyProvider,
  keepChain,
  keepDigestKey,
  LeaseHeldError,
  type LeaseReport,
  leaseReport,
  leaseRow,
  liveOperatorKeys,
  loadPreset,
  MIGRATIONS,
  markSealingStore,
  migrate,
  missedEdits,
  type OperatorKeyReport,
  onApprovalsBehind,
  openPostgres,
  openProjection,
  openSqlite,
  operatorKeyReport,
  type Param,
  type Plane,
  type PlaneDeps,
  type Policy,
  type PolicyRecorded,
  type PostgresOptions,
  PRESETS,
  PROCESS_PRINCIPAL,
  type PresetName,
  parsePolicy,
  policySha256,
  type Row,
  recordPolicyNow,
  refusedWords,
  shredding,
  stampHandle,
  startTimelineFill,
  storeMarksTable,
  syncBeforeRead,
  type TextIndexState,
  type TimelineFill,
  takeWriterLease,
  textIndexState,
  useSealing,
  type WholeCheck,
  type WriterLease,
} from "@engram/core";
import { attested, attestingDb, backgroundAttestation, outsideRequest } from "./attest.ts";
import type { AudienceDirectory } from "./auth.ts";
import { type DbTarget, dbTarget, MEMORY_DB, redactSecrets, UsageError } from "./db-target.ts";
import { openKeyStore } from "./keys.ts";
import { loadOperatorKey, OPERATOR_KEY_ENV, operatorKeyPath } from "./operator-key.ts";

export * from "./db-target.ts";

/**
 * Opens the backend a target names, without migrating it. SQLite files are
 * opened as they are, so the caller decides whether one may be created;
 * Postgres connects to a database that must exist (the CLI never creates
 * one), and any error it raises names the target by its redacted label with
 * every secret of the URL scrubbed from the message.
 */
export function openDb(
  target: DbTarget,
  durability?: Durability,
  waits: Partial<Pick<PostgresOptions, "timeoutMs" | "reconnectMs">> = {},
): Db {
  // Card GV6: the durability mode, when named; full (nothing set) otherwise.
  const mode = durability === undefined ? {} : { durability };
  if (target.backend === "sqlite") return openSqlite(target.path, mode);
  try {
    return openPostgres(target.url, { ...mode, ...waits });
  } catch (e) {
    throw new Error(`${target.label}: ${redactSecrets((e as Error).message, target.url)}`);
  }
}

/**
 * Makes `db` a handle that keeps the event log's hash chain (card E1.6, ADR
 * 0038), with salts from node:crypto, beginning the chain on a log that has
 * none. `openWorkspace().open()` does it for every surface; a caller that
 * opens a log by `openLog` and writes to it does it too (`engram log checkpoint`).
 */
export function keepLogChain(db: Db): void {
  keepChain(db, { salt: () => randomBytes(32) });
}

/**
 * The log's digest keyring (card E2.16, its review's finding E2.16-2), made on
 * a log that has none with a key from node:crypto: the HMAC key adoption
 * notes are written under. One key per log, kept in the log, so every surface
 * and host over it agrees. `openWorkspace().open()` does it for every
 * surface; research runs open their logs elsewhere and keep no key. With ADR
 * 0051's key provider the key is held wrapped: the opener passes the operator
 * key (card OKP) when the policy shreds or the log already holds a wrapped key.
 */
export function keepLogDigestKey(db: Db, provider?: KeyProvider): DigestKeyring {
  return keepDigestKey(db, {
    newKey: () => randomBytes(32),
    ...(provider === undefined ? {} : { provider }),
  });
}

/**
 * What doctor says of a log's digest key, by SELECT queries only (a SQLite
 * file opened read-only): undefined when there is no Engram log to ask.
 * Never the key.
 */
export function inspectDigestKey(target: Inspected): DigestKeyReport | undefined {
  return asked(target, digestKeyReport);
}

/**
 * What doctor says of the operator key a log's keys are wrapped under (card
 * OKP), by SELECT queries only: undefined when there is no Engram log to ask.
 * Never a key.
 */
export function inspectOperatorKeys(target: Inspected): OperatorKeyReport | undefined {
  return asked(target, operatorKeyReport);
}

/**
 * What doctor says of a log's text index (card GV5): whether its tables
 * exist and whether every projected item has its row and no other row is
 * held, by SELECT queries only; undefined when there is no Engram log.
 */
export function inspectTextIndex(target: Inspected): TextIndexState | undefined {
  return asked(target, textIndexState);
}

/**
 * What doctor says of a log's store marks (card GV59d3): how many edits a
 * file's stamp had not shown when a recheck found them, by SELECT queries
 * only; undefined when there is no Engram log, or one with no marks' table yet.
 */
export function inspectMissedEdits(target: Inspected): number | undefined {
  return asked(target, (db) => (storeMarksTable(db) ? missedEdits(db) : undefined));
}

/**
 * What doctor says of a log's writer lease (card GV21): the backend and its
 * version, the lease's epoch and holder, and whether a live server holds it,
 * by SELECT queries only, creating nothing (no lock file); undefined when
 * there is no Engram log. A replica's URL is refused when it connects.
 */
export function inspectLease(target: Inspected): LeaseReport | undefined {
  const at = "target" in target ? target.target : target;
  const file = at.backend === "sqlite" && at.path !== MEMORY_DB ? at.path : undefined;
  return asked(target, (db) => leaseReport(db, file));
}

type ReadOnlyDb = Pick<Db, "dialect" | "prepare">;

/**
 * One reading of a log for every check `engram doctor` makes of it (card
 * GV59g): opened at the first question, once, and by SELECT queries only (a
 * SQLite file read-only, and not at all when it does not exist). Each check
 * used to open the log twice, which on Postgres is two connections. A log
 * that cannot be opened is asked once too, and every later question gets the
 * same error, so a server that does not answer is waited for once.
 */
export interface LogInspection {
  target: DbTarget;
  /** What the target holds; throws, naming the target, when it cannot be opened. */
  state(): LogState;
  /** `ask` of the log; undefined when there is no Engram log. */
  ask<T>(ask: (db: ReadOnlyDb) => T): T | undefined;
  /** The open Postgres connection, for what asks about a connection as such; undefined on SQLite. */
  connection(): Db | undefined;
  close(): void;
}

/** A log's target, opened for one question, or an inspection that stays open for many. */
export type Inspected = DbTarget | LogInspection;

function asked<T>(target: Inspected, ask: (db: ReadOnlyDb) => T): T | undefined {
  if ("target" in target) return target.ask(ask);
  const once = inspection(target);
  try {
    return once.ask(ask);
  } finally {
    once.close();
  }
}

/** A SQLite file read-only, as the part of a Db an inspection asks. */
const readOnlySqlite = (raw: DatabaseSync): ReadOnlyDb =>
  ({
    dialect: "sqlite",
    prepare: (sql) => {
      const s = raw.prepare(sql);
      return {
        run: () => {
          throw new Error("a read-only inspection reads only");
        },
        get: (...p: Param[]) => s.get(...p) as Row | undefined,
        all: (...p: Param[]) => s.all(...p) as Row[],
      };
    },
  }) as ReadOnlyDb;

export function inspection(target: DbTarget): LogInspection {
  type Opened = { state: LogState; db?: ReadOnlyDb; connection?: Db; close(): void };
  const look = (): Opened => {
    try {
      if (target.backend === "sqlite") {
        if (target.path === MEMORY_DB || !existsSync(target.path))
          return { state: { state: "absent" }, close: () => undefined };
        const raw = new DatabaseSync(target.path, { readOnly: true });
        try {
          return {
            state: inspectSqlite(raw),
            db: readOnlySqlite(raw),
            close: () => raw.close(),
          };
        } catch (e) {
          raw.close();
          throw e;
        }
      }
      const db = openDb(target);
      try {
        return { state: inspectPostgres(db), db, connection: db, close: () => db.close() };
      } catch (e) {
        db.close();
        throw e;
      }
    } catch (e) {
      throw named(target, e);
    }
  };
  let held: { opened: Opened } | { failed: unknown } | undefined;
  const opened = (): Opened => {
    if (held === undefined)
      try {
        held = { opened: look() };
      } catch (e) {
        held = { failed: e };
      }
    if ("failed" in held) throw held.failed;
    return held.opened;
  };
  return {
    target,
    state: () => opened().state,
    ask(ask) {
      const { state, db } = opened();
      return state.state !== "engram" || db === undefined ? undefined : ask(db);
    },
    connection: () => opened().connection,
    close() {
      if (held !== undefined && "opened" in held) held.opened.close();
      held = undefined;
    },
  };
}

/**
 * Card GV6: the durability a surface opening `target` with `durability`
 * (absent: full) would commit under, read back from such a connection
 * (db/durability.ts durabilityReport), creating nothing: a SQLite file is
 * opened read only (its `synchronous` is the connection's own setting, so
 * set on that connection as a surface sets it); undefined when the file does
 * not exist yet. Postgres is asked on a connection opened with the mode.
 */
export function inspectDurability(
  inspected: Inspected,
  durability?: Durability,
): DurabilityReport | undefined {
  const target = "target" in inspected ? inspected.target : inspected;
  if (target.backend === "sqlite" && target.path !== MEMORY_DB) {
    if (!existsSync(target.path)) return undefined;
    const db = openSqlite(target.path, { readOnly: true });
    try {
      if (durability === "normal") db.exec("PRAGMA synchronous = NORMAL");
      return durabilityReport(db);
    } finally {
      db.close();
    }
  }
  // A connection of its own only where the mode is set on one: full sets nothing (openDb).
  const held =
    "target" in inspected && durability !== "normal" ? inspected.connection() : undefined;
  if (held !== undefined) return durabilityReport(held);
  const db = openDb(target, durability);
  try {
    return durabilityReport(db);
  } finally {
    db.close();
  }
}

/** Whether an open database holds an event log: the migrations table exists. */
export function hasLog(db: Db): boolean {
  const sql =
    db.dialect === "postgres"
      ? "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = 'schema_migrations'"
      : "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'";
  return Number(db.prepare(sql).get()?.n) > 0;
}

/** What a target holds, found without changing it (`engram doctor`). */
export type LogState =
  | { state: "absent" }
  | { state: "foreign" }
  | { state: "engram"; pending: number[]; unknown: number[] };

/** The tables, the migrations table's columns and its rows, by read-only queries. */
interface Contents {
  tables: string[];
  columns(): string[];
  rows(): { id: number; name: string }[];
}

/** Classifies a database's contents against MIGRATIONS. */
function classify(c: Contents): LogState {
  if (c.tables.length === 0) return { state: "absent" };
  if (!c.tables.includes("schema_migrations")) return { state: "foreign" };
  const columns = c.columns();
  if (!columns.includes("id") || !columns.includes("name")) return { state: "foreign" };
  const rows = c.rows();
  const known = new Map(MIGRATIONS.map((m) => [m.id, m.name]));
  const unknown: number[] = [];
  for (const row of rows) {
    const name = known.get(Number(row.id));
    if (name === undefined) unknown.push(Number(row.id));
    else if (name !== row.name) return { state: "foreign" };
  }
  if (rows.length === 0 || unknown.length === rows.length) return { state: "foreign" };
  const done = new Set(rows.map((r) => Number(r.id)));
  const pending = MIGRATIONS.map((m) => m.id).filter((id) => !done.has(id));
  return { state: "engram", pending, unknown };
}

/** An error that names its target: `<label>: <message>`, the label added unless already there. */
function named(target: DbTarget, e: unknown): Error {
  const message = (e as Error).message;
  return new Error(message.startsWith(target.label) ? message : `${target.label}: ${message}`);
}

/** The contents of a SQLite file opened read-only. */
function inspectSqlite(db: DatabaseSync): LogState {
  return classify({
    tables: db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((r) => String(r.name)),
    columns: () =>
      db
        .prepare("SELECT name FROM pragma_table_info('schema_migrations')")
        .all()
        .map((r) => String(r.name)),
    rows: () =>
      db.prepare("SELECT id, name FROM schema_migrations").all() as {
        id: number;
        name: string;
      }[],
  });
}

/** An open Postgres Db's contents in its schema, by SELECT queries only. */
function inspectPostgres(db: Db): LogState {
  return classify({
    tables: db
      .prepare("SELECT tablename FROM pg_tables WHERE schemaname = current_schema()")
      .all()
      .map((r) => String(r.tablename)),
    columns: () =>
      db
        .prepare(
          "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'schema_migrations'",
        )
        .all()
        .map((r) => String(r.column_name)),
    rows: () =>
      db.prepare("SELECT id, name FROM schema_migrations").all() as {
        id: number;
        name: string;
      }[],
  });
}

/**
 * What a target holds, without creating or changing anything: a SQLite file
 * is opened read-only (and not at all when it does not exist), Postgres sees
 * SELECT queries only. Never migrates. An error names the target.
 */
export function inspectLog(target: Inspected): LogState {
  if ("target" in target) return target.state();
  const once = inspection(target);
  try {
    return once.state();
  } finally {
    once.close();
  }
}

/**
 * Why no command may use what a target holds, or undefined when it may: a
 * database that is not an Engram log, or a log newer than this Engram. One
 * rule for doctor, which reports it, and openLog, which refuses.
 */
export function logRefusal(target: DbTarget, state: LogState): string | undefined {
  if (state.state === "foreign")
    return `${target.label}: not an Engram log (it holds other tables); point --db elsewhere`;
  if (state.state === "engram" && state.unknown.length > 0)
    return `${target.label}: newer than this Engram (migration${
      state.unknown.length === 1 ? "" : "s"
    } ${state.unknown.join(", ")}); update Engram`;
  return undefined;
}

export interface Log {
  db: Db;
  target: DbTarget;
  /** The migrations this open applied; empty when the log was up to date. */
  applied: number[];
  /** How long they took, in milliseconds (card GV67). */
  migrate_ms: number;
}

/**
 * Opens and migrates the log. It first inspects the target as doctor does
 * and refuses a database that is not an Engram log or a log newer than this
 * Engram, so a write never turns another tool's database into a log;
 * `mustExist` also refuses a target with no log, on either backend.
 * `first` runs on the handle once the target is known to be a log this Engram
 * may use, before anything is migrated (card GV21: a server takes the writer
 * lease there). A log the inspection found current is not migrated (card
 * GV59c): that took the log's lock, and three exchanges with a Postgres
 * server, to find nothing to do.
 */
export function openLog(
  target: DbTarget,
  mustExist = false,
  durability?: Durability,
  first?: (db: Db) => void,
): Log {
  let current = false;
  const check = (state: LogState) => {
    if (mustExist && state.state === "absent") throw new Error(`no event log at ${target.label}`);
    const refusal = logRefusal(target, state);
    if (refusal !== undefined) throw new Error(refusal);
    current = state.state === "engram" && state.pending.length === 0;
  };
  if (target.backend === "sqlite" && target.path !== MEMORY_DB) {
    check(inspectLog(target));
    mkdirSync(dirname(target.path), { recursive: true });
  }
  const db = openDb(target, durability);
  try {
    if (target.backend === "postgres") {
      let state: LogState;
      try {
        state = inspectPostgres(db);
      } catch (e) {
        throw named(target, e);
      }
      check(state);
    }
    first?.(db);
    const from = performance.now();
    const applied = current ? [] : migrate(db);
    return { db, target, applied, migrate_ms: performance.now() - from };
  } catch (e) {
    db.close();
    throw e;
  }
}

/** A bundled preset by name, or a policy YAML file by path; `flag` names it in a usage error. */
export function loadPolicy(spec: string | undefined, cwd: string, flag = "--policy"): Policy {
  const name = spec ?? "medium";
  if ((PRESETS as readonly string[]).includes(name)) return loadPreset(name as PresetName);
  const path = resolve(cwd, name);
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new UsageError(
      `${flag} ${name} is neither a preset (${PRESETS.join(", ")}) nor a readable file`,
    );
  }
  return parsePolicy(text, name);
}

/**
 * Who adopts a store's own memories: its owner, with source import, whoever
 * reads (decision D8). Adoption records what the owner's store holds; the
 * reader's capacity governs only what the read returns.
 */
export function storeOwner(owner: string): Actor {
  const id = `person:${owner}`;
  return { id, level: "person", memberships: [id], source: "import" };
}

/** A store call in a workspace opened without a store; the server answers 503. */
export class NoStoreError extends Error {
  constructor() {
    super("no store is open in this workspace; start it with --root (and --owner)");
    this.name = "NoStoreError";
  }
}

/**
 * GET /health of a server that will not answer for its log again (card GV21):
 * 503 with the code its other routes answer, in words an operator can act on.
 */
export class LogEndedError extends Error {
  readonly code: "lease_lost" | "log_unavailable";
  constructor(code: "lease_lost" | "log_unavailable") {
    super(
      code === "lease_lost"
        ? "this server no longer writes its log: another server took the log's writer lease. Stop this one, and use the server that holds the log (engram doctor names it)"
        : "this server's connection to its log has closed for good; start it again",
    );
    this.name = "LogEndedError";
    this.code = code;
  }
}

/** The adapter of a workspace with no store: any call is refused, and names why. */
export const NO_STORE: Adapter = {
  name: "none",
  capabilities: {
    native_validity: false,
    native_history: false,
    native_search: false,
    native_graph: false,
    atomic_conditional_delete: false,
  },
  write: () => Promise.reject(new NoStoreError()),
  read: () => Promise.reject(new NoStoreError()),
  delete: () => Promise.reject(new NoStoreError()),
  list: () => Promise.reject(new NoStoreError()),
};

/** The store a workspace governs, and the scope its own memories are adopted into. */
export interface Store {
  name: string;
  root: string;
  /** The adapter the Plane is built on; never called outside the Plane (AGENTS.md rule 2). */
  adapter: Adapter;
  /** The person whose folder it is; its memories are adopted as `person:<owner>`. */
  owner: string;
  /** The scope the folder's own memories live in: `person:<owner>`. */
  scope: string;
}

export interface StoreFlags {
  store?: string;
  root?: string;
  owner?: string;
  importValidFrom?: string;
  /**
   * The surface never writes the store (read, explain, retain): a Letta store
   * then refuses a missing or empty --root instead of initialising a
   * repository there, and makes no setup commit. Default false.
   */
  readOnlyStore?: boolean;
  /**
   * How the store is asked what changed in it (card GV59d3, ADR 0077).
   * Absent here, `list`: it is listed whole before every read. openWorkspace
   * asks for `stamps` (storeCheckOf).
   */
  storeCheck?: StoreCheck;
}

/** The stores a workspace opens. */
export const WORKSPACE_STORES = ["files", "letta", "mcp-memory"] as const;

/**
 * The store the flags name: `files`, a Claude Code memory folder (card A3),
 * `letta`, a MemFS repository (card A2, ADR 0028): its top level, or an
 * empty or missing folder the adapter initialises, items under `engram/`,
 * or `mcp-memory`, the MCP reference memory server's knowledge-graph file
 * (card A6 of the second absorb plan): --root names the file itself, as the
 * server's MEMORY_FILE_PATH does, and a missing one is created by the first
 * write. Each needs --root and --owner (whose person scope a read adopts the
 * store's items into). The Letta repository is checked here for what the
 * file system can tell (a bad folder is a usage error at once) and opened by
 * git in the background; what only git can tell is the first store call's
 * error. Mem0 needs an embedding model wired at the surface and is not
 * opened here.
 */
export function openStore(flags: StoreFlags, resolvePath: (p: string) => string): Store {
  const name = flags.store ?? "files";
  if (!(WORKSPACE_STORES as readonly string[]).includes(name))
    throw new UsageError(
      `--store ${name} is not available in the CLI yet; it opens ${WORKSPACE_STORES.join(", ")} (mem0 needs an embedding model wired at the surface)`,
    );
  const folder =
    name === "letta" ? "<MemFS folder>" : name === "mcp-memory" ? "<memory.jsonl>" : "<folder>";
  if (flags.root === undefined) throw new UsageError(`the ${name} store needs --root ${folder}`);
  if (flags.owner === undefined) throw new UsageError(`the ${name} store needs --owner <id>`);
  const root = resolvePath(flags.root);
  const check = flags.storeCheck ?? "list";
  if (name === "letta") {
    if (flags.importValidFrom !== undefined)
      throw new UsageError("--import-valid-from applies to the files and mcp-memory stores only");
    let adapter: Adapter;
    try {
      adapter = deferLettaAdapter({ root, create: flags.readOnlyStore !== true, check });
    } catch (e) {
      if (e instanceof NotMemfsRepositoryError) throw new UsageError(e.message);
      throw e;
    }
    return { name, root, adapter, owner: flags.owner, scope: `person:${flags.owner}` };
  }
  if (name === "mcp-memory") {
    const adapter = createMcpMemoryAdapter({
      file: root,
      owner: flags.owner,
      importValidFrom: flags.importValidFrom,
      check,
    });
    return { name, root, adapter, owner: flags.owner, scope: `person:${flags.owner}` };
  }
  const adapter = createFilesAdapter({
    root,
    owner: flags.owner,
    importValidFrom: flags.importValidFrom,
    check,
  });
  return { name, root, adapter, owner: flags.owner, scope: `person:${flags.owner}` };
}

/** The operator's word that no file's stamp is to be believed: `off` reads every file before every read (card GV59d3). */
export const STORE_STAMPS_ENV = "ENGRAM_STORE_STAMPS";

/**
 * How the opener asks a store what changed in it: as the caller says, else by
 * its files' stamps, unless ENGRAM_STORE_STAMPS is `off`. The opener is the
 * product's surfaces' alone, as for the text index (card GV67): a benchmark
 * or a registered condition builds its store itself and lists it whole, and
 * condition C7's tools (engram mcp --tools c7) name `list`. So does a server
 * under responses.noninterference: a read whose time tells that a file of
 * another's store changed since the last one is what that option refuses.
 */
function storeCheckOf(o: Pick<WorkspaceOptions, "storeCheck" | "responses" | "env">): StoreCheck {
  const said = o.env[STORE_STAMPS_ENV];
  const byOperator =
    said === undefined || said === "" || said === "on"
      ? "stamps"
      : said === "off"
        ? "read"
        : undefined;
  if (byOperator !== undefined)
    return o.storeCheck ?? (o.responses?.noninterference === true ? "list" : byOperator);
  throw new UsageError(`${STORE_STAMPS_ENV} is ${JSON.stringify(said)}: give on or off`);
}

/**
 * How long a server lets a file go unread at most, whatever its stamp says
 * (ADR 0077): its background passes read again each part of the store whose
 * last reading would otherwise be older than this at the next pass.
 */
export const RECHECK_MS = 10 * 60_000;

/**
 * What a server serves (createApp): the Plane over one log, policy and store,
 * the store whose memories a read adopts first (null when there is none), and
 * the viewer `engram serve --as` named (null when none was).
 */
export interface Workspace {
  deps: PlaneDeps;
  plane: Plane;
  policy: Policy;
  store: Store | null;
  viewer: Actor | null;
  /**
   * The folder of every person's ingest source cache (card TW21, core's
   * `ingestRoot`): `<.engram>/ingest` beside the log; an offboarding deletes
   * the person's folder in it. Absent for a workspace over deps a caller
   * opened (`workspaceOf`), which has no cache.
   */
  ingestRoot?: string;
  /**
   * The store's adoption in the background (card GV1): present when the
   * workspace has a store and its opener was asked for the loop. POST /guard
   * runs no adoption of its own and states this loop's interval and the age
   * of its last pass; absent, it states none.
   */
  adoption?: BackgroundAdoption;
  /** WorkspaceOptions.say. */
  say?: (line: string) => void;
  /** How the served answers are shaped (card GV31); absent, every route answers as its table says. */
  responses?: ResponseOptions;
  /**
   * The durability mode the log's connection commits under (card GV6; stated
   * on GET /viewer since card GV53), read back from it when the opener
   * opened the log (durabilityReport) and again once its connection was made
   * again (cards GV21, GV58), never taken from the flag: with no
   * flag a Postgres database set to synchronous_commit off is normal, and an
   * in-memory log is memory. Absent until the log is open, and for a
   * workspace over deps a caller opened (`workspaceOf`), whose mode is its
   * caller's.
   */
  durability?: DurabilityReported | undefined;
  /**
   * Card GV32b: present when the opener records governance (served and CLI
   * workspaces): the audit scope policyHistory shows every change to, the
   * actor its records name, and the policy change the open recorded.
   */
  governance?: WorkspaceGovernance;
  /**
   * Card GV34: where a guard's audience ids resolve when this workspace's
   * app holds no credentials of its own (WorkspaceOptions.audienceKeys, or
   * audienceDirectory where a transport before the app holds them); absent,
   * an audience resolves only on a server with credentials.
   */
  audienceDirectory?: AudienceDirectory;
  /**
   * Card GV21: why this process will not answer for its log again until it is
   * started again: `lease_lost`, another server took the writer lease;
   * `log_unavailable`, the log's handle closed for good. Undefined while the
   * next call may be answered, a database that is away for now included, and
   * known without asking the log. GET /health answers by it. Absent for a
   * workspace over deps a caller opened (`workspaceOf`).
   */
  ended?(): "lease_lost" | "log_unavailable" | undefined;
}

/** What a governed workspace knows of its governance (card GV32b). */
export interface WorkspaceGovernance {
  /** The scope whose members are shown every policy and membership change. */
  auditScope: string;
  /** The actor who started the process (--as), else PROCESS_PRINCIPAL: who every record names. */
  recorder: string;
  /** Whether the open records the policy; false for a workspace that must write nothing (GovernanceOptions.record). */
  records: boolean;
  /** What the open recorded of the policy; undefined until the log is opened, and when `records` is false. */
  policy(): PolicyRecorded | undefined;
  /**
   * True once after the open recorded a policy change, then false: the guard
   * statistics take it to class the next guard (card GV23, coldNext).
   */
  takePolicyChange(): boolean;
}

/** What the opener is told to record governance with (card GV32b). */
export interface GovernanceOptions {
  /** The actor who started the process (--as), read when the log opens; absent or undefined, PROCESS_PRINCIPAL. */
  actor?: () => string | undefined;
  /** --audit-scope; default DEFAULT_AUDIT_SCOPE. */
  auditScope?: string;
  /** The time a recorded change is stamped with; default the real clock. */
  now?: () => string;
  /**
   * False for a workspace opened to list and append nothing (the CLI's
   * commands whose registry entry writes nothing): the open neither records a
   * policy change nor moves the policy head, so an audit read never changes
   * the evidence it reads. An event it appended all the same would still name
   * the policy's sha256; the next governed open that records does so then.
   */
  record?: false;
}

/**
 * The opener's option over answers (card GV31, ADR 0047's amendment):
 * `noninterference` (engram serve --noninterference) removes or redacts the
 * declared fields that can change without moving a decision
 * (disclosure.ts), and refuses a request naming a position of the log.
 * Absent from every registered run and preset, so without it every route's
 * bytes are as before.
 */
export interface ResponseOptions {
  noninterference?: boolean;
}

/**
 * How often the background adoption runs (card GV1; proposed, a decision
 * entry of 2026-12-13): a store's record written outside the plane reaches a
 * guard at most this long after it was written, plus one pass's time.
 */
export const ADOPTION_INTERVAL_MS = 60_000;

/**
 * The clock the background adoption runs on: `now` in milliseconds (a
 * monotonic clock; performance.now by default), and `every`, which calls
 * `run` each `ms` and returns what stops it. A test injects its own.
 */
export interface AdoptionClock {
  now(): number;
  every(ms: number, run: () => void): () => void;
}

/** What the background adoption is built with; every field has a default. */
export interface AdoptionOptions {
  /** Default ADOPTION_INTERVAL_MS. */
  interval_ms?: number;
  /** Default: performance.now, and an unref'd setInterval, so it never keeps a process alive. */
  clock?: AdoptionClock;
  /** The time each pass runs at, ISO 8601 (the server's clock); default the real one. */
  now?: () => string;
  /**
   * A pass that failed: the loop goes on, the age stays that of the last pass
   * that ended, and the failure is counted in `stats()` whether or not this is
   * given (card GV1's fix pass, finding 7). `engram serve` and `engram mcp`
   * print it and send it as a span when the decision export is on.
   */
  onError?: (e: unknown) => void;
  /**
   * What the store holds and the policy keeps out of the log, by count and
   * rule (core's refusedWords; card GV54, item 20): told after the first pass
   * that finds any, and again whenever it changes; undefined once nothing is
   * refused any more. `engram serve`, `engram mcp` and `engram gateway` print it.
   */
  onRefused?: (words: string | undefined) => void;
  /** How long `stop` waits for a running pass before giving up on it; default ADOPTION_STOP_TIMEOUT_MS. */
  stop_timeout_ms?: number;
}

/** How long `stop` waits for a running pass: a hung store never hangs a shutdown. */
export const ADOPTION_STOP_TIMEOUT_MS = 5_000;

/** What the loop has done, for the operator (a later stats command; card GV23). */
export interface AdoptionStats {
  /** Passes that ended. */
  passes: number;
  /** Passes that failed. */
  failures: number;
  /** The last failure's error as text (its class and message), the operator's alone; null when none failed. */
  last_error: string | null;
  /** Whether `stop` gave up waiting on a pass that never ended. */
  stopped_hung: boolean;
}

/**
 * The store's own memories adopted in the background (card GV1; ADR 0073,
 * decision 7), so no guard runs an adoption on its route: each pass is core's
 * syncBeforeRead as the store's owner, at the server's own clock (its sweep
 * of the owner's scope, then the adoption, decision D8), exactly what the
 * owner's own read runs first. One pass at a time; a pass asked for while one
 * runs joins it. Each pass is the server's own act (card GV1's fix pass,
 * finding 7; ADR 0066's amendment): its events are attested `server`,
 * `background`, as the store's owner, never as a requester, and the loop is
 * started outside any request's context, so a loop started from inside a
 * request credits nothing to that request's caller.
 */
export interface BackgroundAdoption {
  readonly interval_ms: number;
  /** Runs a pass now and then one each interval; resolves when the first pass has ended. Idempotent. */
  start(): Promise<void>;
  /** One pass now, as the interval runs it (a running pass is joined). */
  tick(): Promise<void>;
  /**
   * No pass after this (the interval is stopped at once); resolves when a
   * running pass has ended, or after `stop_timeout_ms` if it has not.
   */
  stop(): Promise<void>;
  /** What the loop has done: passes, failures, the last error. */
  stats(): AdoptionStats;
  /** The pass running now, if one is. */
  pending(): Promise<void> | undefined;
  /** Milliseconds since the last pass ended, on the loop's clock; null before any has. */
  age(): number | null;
}

/** The default clock: performance.now, and a setInterval that never holds the process open. */
const REAL_CLOCK: AdoptionClock = {
  now: () => performance.now(),
  every: (ms, run) => {
    const handle = setInterval(run, ms);
    handle.unref?.();
    return () => clearInterval(handle);
  },
};

/** Whether `e` is what the log answers once it was closed, by either of its drivers, and nothing else of it or of a store. */
const logClosed = (e: unknown) =>
  e instanceof Error &&
  /^(database is not open|statement has been finalized|postgres Db is closed: close\(\) was called)$/.test(
    e.message,
  );

/** The background adoption of `workspace`'s store (BackgroundAdoption), or undefined with no store. */
export function backgroundAdoption(
  workspace: Pick<Workspace, "deps" | "plane" | "store">,
  options: AdoptionOptions = {},
): BackgroundAdoption | undefined {
  const { store } = workspace;
  if (store === null) return undefined;
  const interval = options.interval_ms ?? ADOPTION_INTERVAL_MS;
  if (!Number.isInteger(interval) || interval < 1)
    throw new UsageError(
      `the adoption interval must be a whole number of milliseconds, not ${interval}`,
    );
  const clock = options.clock ?? REAL_CLOCK;
  const now = options.now ?? (() => new Date().toISOString());
  const stopTimeout = options.stop_timeout_ms ?? ADOPTION_STOP_TIMEOUT_MS;
  let running: Promise<void> | undefined;
  let last: number | undefined;
  let cancel: (() => void) | undefined;
  let stopped = false;
  const stats: AdoptionStats = { passes: 0, failures: 0, last_error: null, stopped_hung: false };
  const owner = storeOwner(store.owner);
  let refused: string | undefined;
  const pass = (): Promise<void> => {
    if (running !== undefined) return running;
    if (stopped) return Promise.resolve();
    // The server's own act, whatever context asked for the pass.
    running = attested(backgroundAttestation(owner.id), () =>
      syncBeforeRead(workspace.plane, {
        reader: owner,
        now: now(),
        store: { deps: workspace.deps, scope: store.scope, owner },
        check: { kind: "older", ms: Math.max(0, RECHECK_MS - interval) },
        idle: true,
      }),
    )
      .then(({ report }) => {
        stats.passes++;
        last = clock.now();
        const words = report.adoption === null ? undefined : refusedWords(report.adoption);
        if (words === refused) return;
        refused = words;
        options.onRefused?.(words);
      })
      .catch((e: unknown) => {
        stats.failures++;
        stats.last_error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
        // A pass the stop gave up on meets a closed log: that is the stop, and no failure to tell
        // of (card GV59e2: each session that ended during a long pass left the words on stderr).
        // Any other failure is told, a store's above all.
        if (!(stats.stopped_hung && logClosed(e))) options.onError?.(e);
      })
      .finally(() => {
        running = undefined;
      });
    return running;
  };
  return {
    interval_ms: interval,
    start: () =>
      // Outside any request: the interval's callbacks inherit no caller's context.
      outsideRequest(() => {
        if (cancel === undefined && !stopped)
          cancel = clock.every(interval, () => {
            void pass();
          });
        return pass();
      }),
    tick: () => outsideRequest(pass),
    stop: async () => {
      stopped = true;
      cancel?.();
      const pending = running;
      if (pending === undefined) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<"late">((done) => {
        timer = setTimeout(() => done("late"), stopTimeout);
        timer.unref?.();
      });
      const ended = await Promise.race([pending.then(() => "ended" as const), late]);
      if (timer !== undefined) clearTimeout(timer);
      if (ended === "late") stats.stopped_hung = true;
    },
    pending: () => running,
    stats: () => ({ ...stats }),
    age: () => (last === undefined ? null : Math.max(0, clock.now() - last)),
  };
}

/**
 * `deps` with planSeqs false and redactRetention true (card GV31), every property copied as it is
 * defined, so a getter (the opener's lazy log) stays a getter.
 */
function planningWithoutSeqs(deps: PlaneDeps): PlaneDeps {
  const copy = Object.defineProperties({}, Object.getOwnPropertyDescriptors(deps)) as PlaneDeps;
  copy.planSeqs = false;
  // Card GV31's fourth fix pass: every retention reason worded without ids, counts or seqs.
  copy.redactRetention = true;
  return copy;
}

/** A workspace over deps already open, such as a test's fake store and in-memory log. */
export function workspaceOf(
  deps: PlaneDeps,
  extra: {
    store?: Store | null;
    viewer?: Actor | null;
    ingestRoot?: string;
    /** Build the store's background adoption (card GV1), not started: the caller starts it. */
    adoption?: AdoptionOptions;
    /** How the served answers are shaped (card GV31). */
    responses?: ResponseOptions;
    /** Card GV32b: the governance a caller's governed deps record (deps.governance). */
    governance?: WorkspaceGovernance;
    /** Where a guard's audience ids resolve with no credentials (card GV34). */
    audienceDirectory?: AudienceDirectory;
  } = {},
): Workspace {
  // The log handle is used as given: a caller that serves this workspace and
  // wants its events attested passes `attestingDb(db)` (attest.ts, card
  // E8.12), as openWorkspace does. A library caller's handle is never
  // replaced, so its write queue (keyed by handle) is the one it shares with
  // its own Planes over the same log.
  // Card GV31: under responses.noninterference a person act's plan names its
  // row by id alone (PlaneDeps.planSeqs); the deps are copied with their
  // getters, so nothing is opened here.
  const shaped = extra.responses?.noninterference === true ? planningWithoutSeqs(deps) : deps;
  // Card GV32b: governed deps' handle is stamped as openWorkspace stamps its own.
  if (extra.governance !== undefined && deps.governance?.record === true)
    stampHandle(deps.db, policySha256(deps.policy));
  const workspace: Workspace = {
    deps: shaped,
    plane: createPlane(shaped),
    policy: deps.policy,
    store: extra.store ?? null,
    viewer: extra.viewer ?? null,
    ...(extra.ingestRoot === undefined ? {} : { ingestRoot: extra.ingestRoot }),
    ...(extra.responses === undefined ? {} : { responses: extra.responses }),
    ...(extra.governance === undefined ? {} : { governance: extra.governance }),
    ...(extra.audienceDirectory === undefined
      ? {}
      : { audienceDirectory: extra.audienceDirectory }),
  };
  const adoption =
    extra.adoption === undefined ? undefined : backgroundAdoption(workspace, extra.adoption);
  return adoption === undefined ? workspace : { ...workspace, adoption };
}

/** The line a one-shot command says before it reads every file of a large store (card GV59d3); undefined for a small one. */
export function wholeCheckWords({ units, why }: WholeCheck): string | undefined {
  if (units <= CONTENT_FILES) return undefined;
  const because =
    why === "due"
      ? ", as it does once a day"
      : why === "first"
        ? ", since nothing is remembered of it yet"
        : "";
  return `engram: reading every file of the store (${String(units).replace(/\B(?=(\d{3})+$)/g, ",")})${because}; this takes a while on a large store`;
}

export interface WorkspaceOptions extends StoreFlags {
  /**
   * Where a line for the person waiting goes, said before long work starts
   * and never after (card GV59d3: a whole check of a large store): a command's
   * stderr, which no answer uses. Absent, nothing is said.
   */
  say?: (line: string) => void;
  /** --db: a SQLite path, :memory: or a postgres:// URL; else ENGRAM_DB_URL, else the default. */
  db?: string;
  /** --policy: a preset name or a policy file. */
  policy?: string;
  /**
   * The operator key file (card OKP, operator-key.ts); else ENGRAM_OPERATOR_KEY.
   * Read only when the policy sets erasure.mode shred or the log holds a key
   * wrapped under an operator key.
   */
  operatorKey?: string;
  /** Open a store even when no store flag is given (read, write and promote need one). */
  requireStore?: boolean;
  viewer?: Actor | null;
  cwd: string;
  home: string;
  env: Readonly<Record<string, string | undefined>>;
  newId: () => string;
  /**
   * Adopt the store's own memories in the background (card GV1): with a
   * store open, the loop starts when the log is first opened, its first pass
   * at once and then one each interval, and `close` stops it. For a server
   * that runs a while (engram serve); a one-shot command leaves it out, and
   * its guard then states no adoption.
   */
  adoption?: AdoptionOptions;
  /** How the served answers are shaped (card GV31): engram serve --noninterference. */
  responses?: ResponseOptions;
  /**
   * How a guard finds its candidates (cards GV5 and GV67). `index`, the
   * default: the plane is built with `retrieval: { pipeline: "index" }`, so a
   * guard asks the plane's text index (packages/core/src/plane/text-index.ts)
   * and never the store, and a question in a sentence finds what it asks
   * about. `store` (`--retrieval store`): the store's own search, or with no
   * store the plane's own match, as before card GV67. Every other call is
   * alike under both. The opener is the product's surfaces' alone: a
   * registered condition or a benchmark builds its plane itself, through
   * `workspaceOf` or `createPlane`, whose default is still the store, and
   * condition C7's tools (engram mcp --tools c7), which hold no guard, name
   * `store`.
   */
  retrieval?: "index" | "store";
  /**
   * Card GV6: the durability mode the log commits under (db/durability.ts):
   * `normal` is SQLite's synchronous NORMAL, Postgres's synchronous_commit
   * off; absent, full, as before. Given only by `--durability` (engram serve,
   * engram mcp, engram guard); absent from every registered run.
   */
  durability?: Durability;
  /**
   * Card GV6: guards decided on one read snapshot and committed in a batch
   * (PlaneDeps.commit.batch, plane/batch.ts). Given only by `--guard-batch`
   * (engram serve, engram mcp, engram guard); absent from every registered run.
   */
  guardBatch?: CommitBatch;
  /**
   * Card GV34: a key file whose active keys' actors a guard's audience ids
   * resolve to, for a workspace that holds no credentials of its own (in
   * process, and engram serve under --insecure-loopback): `--audience-keys`
   * (engram guard, engram mcp, engram serve). It authenticates nothing. A
   * server with credentials resolves an audience from those instead.
   */
  audienceKeys?: string;
  /**
   * Card GV34: the directory itself, for a caller that authenticates its
   * sessions outside this workspace's app and holds the credentials there
   * (engram mcp --http, auth.ts audienceDirectory). Used in place of
   * `audienceKeys`, which such a caller refuses.
   */
  audienceDirectory?: AudienceDirectory;
  /**
   * Card GV19: false leaves the projection as it is at open, where the
   * opener otherwise rebuilds a cut log's lost or behind projection from its
   * snapshot (openProjection). `engram log rebuild` gives it, so its own
   * rebuild, with the chain walked whole, is the only one it makes.
   */
  projectionAtOpen?: false;
  /** What repeats a server's fill of the approval queue's tables (card GV59d2); an unref'd setInterval when absent. */
  fill?: Pick<AdoptionClock, "every">;
  /**
   * Card GV59d4 (ADR 0080): what this open does for the timeline's tables of a
   * log written before them. A command gives them a moment (absent); a process
   * that keeps the log open fills them behind its answers ("behind", what an
   * opener with background `adoption` does too); a hook leaves them ("leave").
   */
  timeline?: "behind" | "leave";
  /**
   * Card GV32b: record governance. The plane is built with `governance: {
   * record: true }`, so every event names the policy's sha256, and the open
   * records the policy (core's recordPolicyNow: one engram/policy/change
   * event when it differs from the log's policy head), unless its `record` is
   * false, for a command that writes nothing. Given by the CLI's
   * plane commands, engram serve and engram mcp; never by a research handle,
   * the log commands that must change no byte, or a library caller that does
   * not ask.
   */
  governance?: GovernanceOptions;
  /**
   * Card GV21: the log's writer lease, taken when the log is opened (db/lease.ts
   * in core): a served log has one writer. `engram serve` and `engram mcp
   * --http` give it; a second server on the same log is then refused at open
   * with the holder's name, and every transaction of this one is fenced by the
   * lease's epoch. `holder` names the surface and its process, never a
   * person; `at` is when it is taken and let go. On Postgres the lease is
   * looked at every `checkMs` (LEASE_CHECK_MS) from then on, and its lock taken
   * back when its session has gone; `onLost` is told once, in words an operator
   * can act on, when another server took it. Absent (every command, every
   * research handle), no lease is taken and the cross-handle lock of card E2.6
   * is the only one.
   */
  lease?: {
    holder: string;
    at: () => string;
    checkMs?: number;
    onLost?: (words: string) => void;
  };
}

/** Migration 16 fills the text index and migration 21 fills it again, by partition. */
const TEXT_INDEX_MIGRATIONS: ReadonlySet<number> = new Set([16, 21]);

/** The most of the approval queue's fill that a command does as it opens the log (card GV59d2); a page more may be under way. */
const FILL_MS = 150;
/** A server's: a page this often, and the events in it, so that neither the serving thread nor the log's lock is held long. */
const FILL_EVERY_MS = 40;
const SERVED_FILL_ROWS = 100;

/** The monotonic timer the opener injects (PlaneDeps.timer): core reads no clock. */
const TIMER = () => performance.now();

const holdsItems = (db: Db): boolean =>
  db.prepare("SELECT id FROM items LIMIT 1").get() !== undefined;

/**
 * Card GV67: why opening a log built its text index, once, and for how long:
 * `made`, the log was from before the index (the time is that of every
 * migration the open applied), or `behind`, the index lacked rows.
 */
export interface TextIndexBuilt {
  why: "made" | "behind";
  ms: number;
}

/** What a surface says of it; it names no count, which would be of the whole log. */
export function textIndexBuiltWords({ why, ms }: TextIndexBuilt): string {
  const took = `once (${(ms / 1000).toFixed(ms < 10_000 ? 2 : 0)} s)`;
  return why === "made"
    ? `this log was made before the text index, so it was built now, ${took}`
    : `the text index was behind this log, so it was built again, ${took}`;
}

/** A workspace on this machine: its log is opened on first use, or by `open`. */
export interface LocalWorkspace extends Workspace {
  target: DbTarget;
  /** `<policy id> v<version>`, as the CLI prints it. */
  policyLabel: string;
  /** Opens and migrates the log now; `mustExist` refuses a target with no log. */
  open(mustExist?: boolean): Log;
  /** Card GV67: the text index built when the log was opened, for the surface to say; undefined when it was not. */
  textIndexBuilt(): TextIndexBuilt | undefined;
  /**
   * The operator key provider the workspace loaded (card OKP): under shred at
   * once, otherwise when `open` finds a wrapped key in the log; undefined
   * when none was needed. Never the key.
   */
  keyProvider(): KeyProvider | undefined;
  /**
   * Card GV21: the writer lease this workspace took (its epoch and holder) and
   * whether it holds it still, as last looked at; undefined without one.
   */
  writerLease(): Pick<WriterLease, "epoch" | "holder" | "state"> | undefined;
  close(): void;
}

/**
 * Card GV21's second review: how often a server on Postgres looks at its writer
 * lease, one exchange on the lease's own connection. That connection sits idle,
 * so it can be cut alone (a load balancer, an administrator) with nothing else
 * to say so; for this long at most the log could be taken by a second server.
 */
export const LEASE_CHECK_MS = 10_000;

/**
 * The lease connection's waits: a look blocks the process, so a server that is
 * away costs it a second an attempt, and a connection gone silent ten, once.
 */
const LEASE_WAITS = { timeoutMs: 5_000, reconnectMs: 1_000 };

/** A store's sealing wrapper: over `inner`, sealing and opening with the keys of `db`'s plane. */
export type SealingWrapper = (inner: Adapter, db: Db) => Adapter;

/**
 * The sealing wrapper of a store the opener opens, by its name: the files
 * store's (card E9.13) and Letta's (card ERASE-RES); none for the MCP memory
 * file, which stays unsealed. The opener opens no Mem0 store, so Mem0's
 * wrapper is not here. Verify-receipt wraps the store it rereads with it too.
 */
export function sealingWrapperOf(name: string): SealingWrapper | undefined {
  if (name === "files") return sealFilesAdapter;
  if (name === "letta") return sealLettaAdapter;
  return undefined;
}

/**
 * The store `inner` with a person scope's content sealed under the plane's
 * keys by `wrap`, built on the log's handle when the plane first calls it,
 * since the opener opens the log on first use (card OKP). Marked as a
 * sealing store from the start, so an offboarding's report says what the
 * shred reaches in it.
 *
 * Every optional method `inner` has is here too (card GV71): one left out is
 * a method the plane takes the store not to have. The conditional delete is
 * given the digest the plane holds, of the opened record; `wrap` compares it
 * with the record it opens, and gives the store the digest of the sealed one
 * (packages/adapters/src/sealing.ts), so the digest passes through unchanged.
 *
 * Exported for its test, which builds the store with its seams.
 */
export function sealedOnFirstUse(inner: Adapter, db: () => Db, wrap: SealingWrapper): Adapter {
  let sealed: Adapter | undefined;
  const s = () => {
    sealed ??= wrap(inner, db());
    return sealed;
  };
  type Ref = Parameters<Adapter["read"]>[0];
  type Item = Parameters<Adapter["write"]>[0];
  return markSealingStore<Adapter>({
    name: inner.name,
    capabilities: inner.capabilities,
    write: (item) => s().write(item),
    read: (ref) => s().read(ref),
    delete: (ref) => s().delete(ref),
    ...(inner.deleteIf
      ? {
          deleteIf: async (ref: Ref, expected: string) => {
            const { deleteIf } = s();
            // Never an outcome made up here: a failed delete is recorded and tried again.
            if (deleteIf === undefined)
              throw new Error(`the sealing wrapper of ${inner.name} has no conditional delete`);
            return deleteIf(ref, expected);
          },
        }
      : {}),
    list: (scope) => s().list(scope),
    ...(inner.search
      ? {
          search: (query: string, scopes: readonly string[]) =>
            s().search?.(query, scopes) ?? Promise.resolve([]),
        }
      : {}),
    ...(inner.history ? { history: (ref: Ref) => s().history?.(ref) ?? Promise.resolve([]) } : {}),
    ...(inner.diagnostics ? { diagnostics: () => s().diagnostics?.() ?? [] } : {}),
    ...(inner.derivedFields
      ? { derivedFields: (item: Item) => s().derivedFields?.(item) ?? [] }
      : {}),
    ...(inner.survey ? { survey: async () => s().survey?.() } : {}),
    ...(inner.matches ? { matches: inner.matches } : {}),
  });
}

/** A reason the log's wrapped keys cannot be opened, with the variable to set. */
function keyHint(message: string): string {
  return `${message}; name the operator key file with ${OPERATOR_KEY_ENV} (engram operator-key create makes one)`;
}

/**
 * Loads the policy and builds the store (a UsageError names a bad flag), and
 * names the log without opening it. With no store flag and no
 * `requireStore`, the Plane has no store: reads, explain and the timeline
 * work from the log, and a write is refused by NO_STORE.
 */
export function openWorkspace(options: WorkspaceOptions): LocalWorkspace {
  const policy = loadPolicy(options.policy, options.cwd);
  // Every flag is checked before the store is built, so a usage error never
  // follows a store touched on disk (review finding I-1).
  const target = dbTarget(options.db, options);
  // --owner alone names an actor (explain, retain); a store needs --root or --store.
  const wantsStore =
    options.requireStore === true || options.store !== undefined || options.root !== undefined;
  const opened = wantsStore
    ? openStore({ ...options, storeCheck: storeCheckOf(options) }, (p) => resolve(options.cwd, p))
    : null;
  // Card GV34: the key file an audience resolves from, opened now, so a bad
  // file is a usage error before the log is touched.
  let audienceDirectory = options.audienceDirectory;
  if (audienceDirectory === undefined && options.audienceKeys !== undefined)
    try {
      const keys = openKeyStore(resolve(options.cwd, options.audienceKeys));
      audienceDirectory = { actorsOf: (ids, now) => keys.actors(ids, now) };
    } catch (e) {
      throw new UsageError(`--audience-keys: ${(e as Error).message}`);
    }
  // Card OKP: the operator key (operator-key.ts), from --operator-key or
  // ENGRAM_OPERATOR_KEY, never from inside the log's folder. Under shred it is
  // loaded now and required, so a shred policy with none fails closed here
  // with a reason, before the log is touched; otherwise only when the log
  // turns out to hold a key wrapped under an operator key (open, below).
  const shred = shredding(policy);
  const keyPath = operatorKeyPath(options.operatorKey, options.env, options.cwd);
  const place =
    target.backend === "sqlite" && target.path !== MEMORY_DB ? { logPath: target.path } : {};
  if (shred && keyPath === undefined)
    throw new UsageError(
      `the policy erases by crypto-shredding (erasure.mode shred), which needs the operator key: name its file with ${OPERATOR_KEY_ENV} (engram operator-key create makes one)`,
    );
  let provider: KeyProvider | undefined =
    shred && keyPath !== undefined ? loadOperatorKey(keyPath, place) : undefined;
  let log: Log | undefined;
  // Card GV21: the backend's own handle under the wrappers, asked only whether it has closed for good.
  let bare: Db | undefined;
  // Card GV53: the mode the log's connection reports, read once when it opens.
  let durability: DurabilityReported | undefined;
  // Card GV58: reads it back again once the log's handle has a new session.
  let restateDurability: (() => void) | undefined;
  // Card GV1: the store's background adoption, built below once the plane is.
  let adoption: BackgroundAdoption | undefined;
  // Card GV32b: governance, when the caller asks for it.
  const given = options.governance;
  const governance =
    given === undefined
      ? undefined
      : {
          recorder: () => given.actor?.() ?? PROCESS_PRINCIPAL,
          now: given.now ?? (() => new Date().toISOString()),
          auditScope: given.auditScope ?? DEFAULT_AUDIT_SCOPE,
          records: given.record !== false,
        };
  let recordedPolicy: PolicyRecorded | undefined;
  let pendingChange = false;
  let indexBuilt: TextIndexBuilt | undefined;
  let filling: (() => void) | undefined;
  let wanted: (() => void) | undefined;
  // Every user of the workspace gets the one attesting handle (attest.ts,
  // card E8.12), so the write queue, keyed by handle, stays one queue.
  // Card GV21: the writer lease, when this workspace serves the log.
  let lease: WriterLease | undefined;
  let looking: NodeJS.Timeout | undefined;
  /** Looks at the lease from time to time, until it is let go or another server's. */
  const watch = (held: WriterLease, db: Db) => {
    const look = () => {
      if (held.check() !== "lost") return;
      clearInterval(looking);
      looking = undefined;
      let by = "";
      try {
        const row = leaseRow(db);
        by = ` (${row?.holder ?? "another server"}, epoch ${row?.epoch ?? "unknown"}, since ${row?.taken_at ?? "an unknown time"})`;
      } catch {
        // the log cannot be read now; the words stand without the name
      }
      options.lease?.onLost?.(
        `lost the log's writer lease, epoch ${held.epoch}: another server took it${by}. This server commits nothing more and answers 503 lease_lost; stop it, and use the server that holds the log`,
      );
    };
    looking = setInterval(look, options.lease?.checkMs ?? LEASE_CHECK_MS);
    looking.unref();
  };
  const open = (mustExist = false) => {
    if (log === undefined) {
      const take = (db: Db) => {
        if (options.lease === undefined || lease !== undefined) return;
        try {
          lease = takeWriterLease(db, {
            holder: options.lease.holder,
            token: randomUUID(),
            at: options.lease.at(),
            ...(target.backend === "postgres"
              ? // The lease's lock on a direct connection of its own (docs/postgres.md).
                { connect: () => openDb(target, undefined, LEASE_WAITS) }
              : target.path === MEMORY_DB
                ? {}
                : { file: target.path }),
          });
          if (target.backend === "postgres") watch(lease, db);
        } catch (e) {
          throw e instanceof LeaseHeldError
            ? new Error(
                `${target.label}: ${e.message}; one server writes a log (stop it first, or serve another log)`,
              )
            : e;
        }
      };
      let raw: Log;
      try {
        // A log that has a lease table is leased before it is migrated, so a
        // server that is refused has changed nothing of the log another one,
        // perhaps an older Engram, is serving; one that has none is leased as
        // soon as its migrations made the table.
        raw = openLog(target, mustExist, options.durability, (db) => {
          if (leaseRow(db) !== undefined) take(db);
        });
      } catch (e) {
        // The log's handle is closed; the lock goes with its own connection.
        letGo();
        throw e;
      }
      try {
        take(raw.db);
      } catch (e) {
        raw.db.close();
        throw e;
      }
      // Every transaction of a served log's handle is fenced by its lease's epoch.
      const db = attestingDb(lease === undefined ? raw.db : lease.db);
      try {
        durability = durabilityReport(raw.db).mode;
        // Card GV58: a handle that connected again (card GV21) may have met a
        // server restarted with other settings, so the mode is read again, one
        // statement a new session; unstated while it cannot be read.
        const opened = raw.db;
        let session = opened.session?.();
        restateDurability = () => {
          if (opened.session?.() === session) return;
          try {
            durability = durabilityReport(opened).mode;
            session = opened.session?.();
          } catch {
            durability = undefined;
          }
        };
        // The handle the plane uses keeps the chain (E1.6-1).
        keepLogChain(db);
        // A log holding a wrapped key needs the operator key to open it (OKP),
        // whatever the policy: without it the plane could not open what was
        // sealed, and adoption would read a sealed store record as content.
        if (provider === undefined && holdsWrappedKeys(db)) {
          if (keyPath === undefined)
            throw new Error(
              keyHint(
                `${target.label} holds keys wrapped under operator key ${liveOperatorKeys(db).join(", ")}, which open its sealed content`,
              ),
            );
          provider = loadOperatorKey(keyPath, place);
        }
        if (provider !== undefined) {
          // A key rotated away from opens nothing here: refused with both ids.
          try {
            checkLiveOperatorKey(db, provider.kek);
          } catch (e) {
            throw new Error(
              `${(e as Error).message}; ${OPERATOR_KEY_ENV} names ${keyPath}, which holds ${provider.kek}`,
            );
          }
          // Under redaction the handle only opens what an earlier shred sealed.
          if (!shred) useSealing(db, provider, false);
        }
        // And the log's digest key, made here on a log that has none (E2.16-2).
        try {
          digest = keepLogDigestKey(db, provider);
        } catch (e) {
          throw provider === undefined ? new Error(keyHint((e as Error).message)) : e;
        }
        // Card GV19: on a cut log, a projection lost from its tables or behind
        // the log is rebuilt from the latest snapshot the chain vouches for and
        // the events after it, with this handle's keys attached; any other log
        // is left as it was (one read of the snapshot table).
        if (options.projectionAtOpen !== false) openProjection(db);
        // Card GV67: an index this open's migrations made, or one it finds
        // behind the log, built here once, and said by the surface.
        const old = raw.applied.length > 0 && !raw.applied.includes(1);
        if (old && raw.applied.some((id) => TEXT_INDEX_MIGRATIONS.has(id)) && holdsItems(db))
          indexBuilt = { why: "made", ms: raw.migrate_ms };
        if (options.retrieval !== "store" && options.projectionAtOpen !== false) {
          const from = performance.now();
          if (catchUpTextIndex(db)) indexBuilt = { why: "behind", ms: performance.now() - from };
        }
        // Card GV59d2: a log whose approval tables lack some of it, one from
        // before them or one a process of an older Engram has written to since,
        // is served at once, and they are filled beside the work: a command does
        // a little of it, a server the rest between its requests, whenever an
        // answer finds them behind. Until then the queue is read from the events.
        if (options.projectionAtOpen !== false) {
          const end = performance.now() + FILL_MS;
          if (options.lease === undefined && options.adoption === undefined) {
            try {
              fillApprovals(db, { more: () => performance.now() < end });
            } catch {
              // A full disk, a log another process holds, an event no reader takes: the
              // log opens all the same, and the queue is read from the events.
            }
          } else {
            wanted = onApprovalsBehind(db, () => fillBeside(db));
            approvalsReady(db);
          }
        }
        if (options.projectionAtOpen !== false && fillsBehind === undefined)
          try {
            fillOnOpen(db, TIMER);
          } catch {
            // A handle that may not write leaves them: what is asked is answered
            // the long way, and what is wrong with the log its own work meets.
          }
        // Card GV32b: the policy the log is opened under, recorded against its
        // head, outside any request's context (the process's own record).
        if (governance !== undefined) {
          const g = governance;
          if (g.records) {
            recordedPolicy = outsideRequest(() =>
              recordPolicyNow(db, {
                policy,
                recorder: g.recorder(),
                at: g.now(),
                newId: options.newId,
              }),
            );
            pendingChange = recordedPolicy.event !== null;
          }
          // Core's acts called with these deps, not through the plane, name it too.
          stampHandle(db, policySha256(policy));
        }
      } catch (e) {
        letGo();
        raw.db.close();
        throw e;
      }
      log = { ...raw, db };
      bare = raw.db;
      // Card GV1: the store's adoption, in the background from here on.
      if (adoption !== undefined) void adoption.start();
      if (fillsBehind === true) timelineFill = startTimelineFill(() => db, TIMER);
    }
    return log;
  };
  // Under shred the files and Letta stores keep a person scope's content
  // sealed too (cards E9.13 and ERASE-RES), on the handle the plane seals
  // with; with a key named and another mode, the wrapper only opens what an
  // earlier shred sealed there, so adoption never reads a sealed record as
  // content. The MCP memory file has no wrapper and stays unsealed.
  const wrap =
    opened !== null && (shred || keyPath !== undefined) ? sealingWrapperOf(opened.name) : undefined;
  const store =
    opened !== null && wrap !== undefined
      ? { ...opened, adapter: sealedOnFirstUse(opened.adapter, () => open().db, wrap) }
      : opened;
  let digest: DigestKeyring | undefined;
  /** Card GV59d4: true for an open that fills the timeline's tables behind its answers, false for one that leaves them. */
  const fillsBehind =
    options.timeline === "leave"
      ? false
      : options.timeline === "behind" || options.adoption !== undefined
        ? true
        : undefined;
  let timelineFill: TimelineFill | undefined;
  /** Lets the writer lease go (its lock, and the row's released_at); a failure is the next holder's to see. */
  function letGo(): void {
    const held = lease;
    lease = undefined;
    clearInterval(looking);
    looking = undefined;
    if (held === undefined || options.lease === undefined) return;
    try {
      held.release(options.lease.at());
    } catch {
      // the lock ends with the session anyway (a closed connection, an ended process)
    }
  }
  /**
   * Fills the approval queue's tables a page at a time between requests, each
   * short enough for the serving thread, until they are complete or the log is
   * closed. One that fails (a lease lost, a full disk) ends it: nothing reads
   * the tables until they are complete, and the next answer or open goes on.
   */
  function fillBeside(db: Db): void {
    if (filling !== undefined) return;
    // Outside the request whose answer found them behind: it is the server's own work.
    outsideRequest(() => {
      filling = (options.fill ?? REAL_CLOCK).every(FILL_EVERY_MS, () => {
        let done = true;
        try {
          const filled = fillApprovals(db, { pages: 1, rows: SERVED_FILL_ROWS });
          done = filled.done || filled.pages === 0;
        } catch {
          // as the comment above says
        }
        if (!done) return;
        filling?.();
        filling = undefined;
      });
    });
  }
  /** Closes the log, its lease first. */
  const closeLog = () => {
    wanted?.();
    filling?.();
    filling = undefined;
    timelineFill?.stop();
    letGo();
    log?.db.close();
  };
  const deps: PlaneDeps = {
    get db() {
      return open().db;
    },
    get digest() {
      open();
      return digest;
    },
    // Read without opening the log: undefined until open finds it is needed.
    get keyProvider() {
      return provider;
    },
    adapter: store?.adapter ?? NO_STORE,
    policy,
    newId: options.newId,
    // Card GV1: the guard's stage timings, on the process's monotonic clock.
    timer: TIMER,
    // Card GV31: under responses.noninterference a plan names its row by id alone.
    ...(options.responses?.noninterference === true
      ? { planSeqs: false, redactRetention: true }
      : {}),
    // Cards GV5 and GV67: a guard's candidates by the plane's text index, unless the store is asked for.
    ...(options.retrieval === "store" ? {} : { retrieval: { pipeline: "index" as const } }),
    // Card GV6: guards batched on a read snapshot, when asked.
    ...(options.guardBatch === undefined ? {} : { commit: { batch: options.guardBatch } }),
    // Card GV32b: every event names the policy's sha256, when governance is recorded.
    ...(governance === undefined ? {} : { governance: { record: true as const } }),
  };
  const plane = createPlane(deps);
  adoption =
    options.adoption === undefined
      ? undefined
      : backgroundAdoption({ deps, plane, store }, options.adoption);
  // Under shred createPlane has opened the log already: start the loop now.
  const logOpen = (): boolean => log !== undefined;
  if (adoption !== undefined && logOpen()) void adoption.start();
  return {
    deps,
    plane,
    policy,
    store,
    viewer: options.viewer ?? null,
    ...(adoption === undefined ? {} : { adoption }),
    ...(options.responses === undefined ? {} : { responses: options.responses }),
    ...(options.say === undefined ? {} : { say: options.say }),
    // Card GV53: the mode the log's connection commits under, which GET /viewer states.
    get durability() {
      restateDurability?.();
      return durability;
    },
    ...(governance === undefined
      ? {}
      : {
          governance: {
            auditScope: governance.auditScope,
            records: governance.records,
            get recorder() {
              return governance.recorder();
            },
            policy: () => recordedPolicy,
            takePolicyChange: () => {
              const was = pendingChange;
              pendingChange = false;
              return was;
            },
          },
        }),
    ...(audienceDirectory === undefined ? {} : { audienceDirectory }),
    // Card TW21: the source cache sits in the log's .engram folder (or the
    // home's), so the offboarding that erases the log's person erases it too.
    ingestRoot: ingestRoot(
      target.backend === "sqlite" && target.path !== MEMORY_DB ? resolve(target.path) : undefined,
      options.home,
    ),
    target,
    policyLabel: `${policy.id} v${policy.version}`,
    open,
    textIndexBuilt: () => indexBuilt,
    keyProvider: () => provider,
    ended: () =>
      lease?.state === "lost"
        ? "lease_lost"
        : bare?.ended?.() !== undefined
          ? "log_unavailable"
          : undefined,
    writerLease: () =>
      lease === undefined
        ? undefined
        : { epoch: lease.epoch, holder: lease.holder, state: lease.state },
    // A running background pass ends before the log it writes to is closed,
    // or after the bounded wait: a hung store never keeps the log open.
    close: () => {
      const running = adoption?.pending();
      const stopping = adoption?.stop();
      if (running === undefined || stopping === undefined) closeLog();
      else void stopping.finally(closeLog);
    },
  };
}
