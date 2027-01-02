// `engram doctor`: one line per check, each with its reason, and for one that
// fails what to do next. Checks that wait for something (a process, a folder,
// a model's hash, an upstream) run beside each other, and each line is said as
// its check ends (card GV59g), so a slow one holds back no other; `--json`
// keeps one fixed order. Every question to the log goes over one reading of it
// (inspection, packages/server/src/workspace.ts). It never
// creates, migrates or otherwise changes a log (SQLite is opened read-only,
// Postgres sees SELECTs only), never prints a provider key's value (only its
// length is tested), and reaches no network beyond the Postgres server a
// postgres:// target names and the gateway's upstream when one is given
// (gateway.ts checkGateway). A target's URL is printed only from the parts a
// strict parse accepted (scheme, hosts, ports, database name, four allowed
// query values); the userinfo, other query values and the fragment become
// `***`, a URL that does not parse prints as `postgres://<hidden: unparseable>`,
// and error messages are scrubbed of every secret (packages/cli/src/setup.ts).
// The adapter checks run through a Plane on an in-memory log, so
// no adapter is called directly (AGENTS.md rule 2) and nothing is recorded;
// the exceptions are three calls the letta check makes on its probe in its
// own temporary repository, `history`, `delete` and `read`, since the plane
// has neither history nor delete (checkLettaAdapter), and two the mcp-memory
// check makes in its own temporary file, `delete` and `read`
// (checkMcpMemoryAdapter).
//
// One check warns and never fails: `harness memory` (card E9.10), the harness
// memory files outside every store root, counted by `engram discover`'s walk
// of the home and the current folder (honouring CODEX_HOME and Claude Code's
// autoMemoryDirectory setting), by size and time only, never memory content.
//
// One check reports and never fails: `local model` (card TW48), whether the
// pinned GGUF of each model in research/configs/local-models.json is on disk
// (in .engram/models, or ENGRAM_LOCAL_MODELS) with its pinned size and sha256.
// It reads the file and hashes it; it loads no model, so packages/cli still
// reaches none and imports no model runtime.
//
// The checks that read the repository (provider key names, benchmark pins,
// the pi pin, the local model) run only from a checkout (`io.repo`); elsewhere they are
// skipped with that reason. The provider key names come from
// packages/runner/src/model/provider-keys.json, which `make api` generates
// from pi-ai: the CLI never imports pi-ai (AGENTS.md, what not to do).
import { createHash } from "node:crypto";
import {
  createReadStream,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { access, constants, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  createFilesAdapter,
  createHashingEmbedder,
  createLettaAdapter,
  createMcpMemoryAdapter,
  createMem0Adapter,
  gitVersion,
} from "@engram/adapters";
import {
  type Actor,
  type Adapter,
  adoptStoreItems,
  createPlane,
  type Durability,
  type DurabilityReported,
  loadPreset,
  type MemoryItem,
  migrate,
  openSqlite,
  type PlaneDeps,
  postgresDriverPatched,
  shredding,
} from "@engram/core";
import {
  bindRefusal,
  DISCLOSURES,
  disclosureLines,
  hasCredentialFlags,
  type Inspected,
  inspectDigestKey,
  inspectDurability,
  inspection,
  inspectLease,
  inspectMissedEdits,
  inspectOperatorKeys,
  inspectTextIndex,
  LEASE_CHECK_MS,
  loadOperatorKey,
  NONINTERFERENCE_LIMITS,
  OPERATOR_KEY_ENV,
  openCredentials,
  operatorKeyPath,
  STORE_STAMPS_ENV,
  unnamedProxyNotice,
} from "@engram/server";
import type { BuiltState } from "../bin/built.mjs";
import { durabilityFlagOf, parse } from "./commands.ts";
import {
  type DiscoverInput,
  discoverHarnessMemory,
  discoverInput,
  floorText,
  outsideText,
} from "./discover.ts";
import { plural } from "./format.ts";
import { checkGateway } from "./gateway.ts";
import { unrecordedText } from "./hook-notes.ts";
import { AUTH_OPTIONS, OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import { type AuthFlags, credentialFlags } from "./serve.ts";
import {
  type DbTarget,
  dbTarget,
  inspectLog,
  type LogState,
  loadPolicy,
  logRefusal,
  MEMORY_DB,
} from "./setup.ts";

/** A warning is said and counted, and never fails the run (card E9.10). */
export type Status = "ok" | "warn" | "fail" | "skip";
export type CheckResult = [Status, string];
export interface Check {
  status: Status;
  name: string;
  detail: string;
  /** What to do about it; only on a check that failed. */
  next?: string;
}

/** The oldest Node the plane runs on: node:sqlite unflagged and type stripping (ADR 0019). */
export const MIN_NODE_MAJOR = 24;

/**
 * What to do about a check that failed, by its name, for a person at a shell.
 * The detail says what is wrong here; this says the next step whatever it is.
 * The terminal interface says it in its own keys (tui/screens/machine.ts).
 */
export const NEXT_STEPS: Readonly<Record<string, string>> = {
  log: "name the log this machine should use with --db (a file, or a postgres:// URL of a server that is running) or ENGRAM_DB_URL; engram log verify --db <log> checks one that opens",
  "digest key":
    "if the log check failed too, mend that first; otherwise engram log verify --db <log> says whether the log is whole",
  "text index":
    "if the log check failed too, mend that first; otherwise engram log rebuild makes the index again from the events",
  "store stamps": "if the log check failed too, mend that first",
  "writer lease":
    "point --db at the primary server and not a replica, on a connection that may write",
  durability: "if the log check failed too, mend that first",
  "operator key": `name the key file the log's keys are under with ${OPERATOR_KEY_ENV}; engram operator-key create --out <file> makes one for a log that has none`,
  policy:
    "correct the file where the line above says, or give --policy medium; engram policy --policy <file> prints one that loads",
  store: "give --root a folder that exists and that you may read",
  "adapter files":
    "correct or move away the files that cannot be read; engram read --root <folder> --owner <id> shows what the folder gives",
  "adapter mem0": "run pnpm install in Engram's checkout, then engram doctor again",
  "adapter letta":
    "install git and put it on the PATH; only --store letta needs it, every other store works without",
  "adapter mcp-mem":
    "check that the temporary folder can be written to (TEMP or TMPDIR), then engram doctor again",
  "provider keys": "run make api in Engram's checkout, then engram doctor again",
  "benchmark pins":
    "git status in Engram's checkout shows what was changed; git restore fixtures/bench packages/bench/PINS.md puts it back",
  "pi pin": "run pnpm install --frozen-lockfile in Engram's checkout",
  "local model": "run make local-model, or remove the file the line above names",
  node: `install Node ${MIN_NODE_MAJOR} or later and start engram with it`,
  "harness memory": "engram discover lists what it can read of the home folder",
  serve:
    "give engram serve the flags the line above asks for; engram key create --keys <file> --as <id> --source user --expires <time> makes a first key",
  gateway: "correct --upstream: the base URL of a server that speaks the OpenAI API",
};

/** Repository paths the checks read, relative to the checkout. */
export const PROVIDER_KEYS = "packages/runner/src/model/provider-keys.json";
export const PINS = "packages/bench/PINS.md";
export const DEPS = "docs/deps.md";
export const BENCH_FIXTURES = "fixtures/bench";
export const LOCAL_MODELS = "research/configs/local-models.json";

const NO_REPO: CheckResult = ["skip", "not run from a repository checkout"];
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const oneLine = (e: unknown) => (e as Error).message.split("\n").join("; ");

/**
 * The log: found and named by backend, never created, never migrated
 * (inspectLog opens SQLite read-only and sends Postgres SELECTs only).
 * Pending migrations are reported for the next read or write to apply.
 */
export function checkLog(target: DbTarget, log: Inspected = target): CheckResult {
  const name = `${target.backend} ${target.label}`;
  let state: LogState;
  try {
    state = inspectLog(log);
  } catch (e) {
    // The message already starts with the target's label.
    return ["fail", `${target.backend} ${(e as Error).message.split("\n").join("; ")}`];
  }
  if (state.state === "absent") {
    const reached = target.backend === "postgres" ? "connects, " : "";
    return ["ok", `${name}: ${reached}no log yet; the first read or write creates it`];
  }
  const refusal = logRefusal(target, state);
  if (refusal !== undefined) return ["fail", `${target.backend} ${refusal}`];
  const n = state.state === "engram" ? state.pending.length : 0;
  if (n > 0)
    return [
      "ok",
      `${name}: ${plural(n, "migration")} pending; the next read or write applies ${n === 1 ? "it" : "them"}`,
    ];
  return ["ok", `${name}: opens; up to date`];
}

/**
 * The log's digest key (card E2.16, review finding E2.16-2), read without
 * creating or changing anything: keyed or not, the key's id and whether it is
 * held wrapped, and how many adoption notes are still a plain sha256 (written
 * before the key, and confirmable for good). Never the key.
 */
export function checkDigestKey(target: Inspected): CheckResult {
  const report = inspectDigestKey(target);
  if (report === undefined)
    return ["skip", "no log yet; the first open by a surface makes its key"];
  const plain =
    report.plainNotes === 0
      ? "no plain sha256 notes"
      : `${plural(report.plainNotes, "adoption note")} from before the key still a plain sha256, confirmable for good`;
  if (!report.keyed) return ["ok", `no key yet; the next open by a surface makes one; ${plain}`];
  return [
    "ok",
    `keyed: key ${report.id}${report.wrapped ? ", wrapped under the key provider" : ", held in the log unwrapped"}${report.keys > 1 ? ` (${report.keys} keys)` : ""}; ${plural(report.keyedNotes, "keyed note")}; ${plain}`,
  ];
}

/**
 * A reported durability mode's status and what a commit under it survives:
 * the one wording of doctor's check and of engram_doctor's over a server
 * (card GV53). Normal is a warning, never a failure: a surface or the
 * database asked for it. So is an in-memory log, which survives less, and a
 * Postgres server that does not sync (card GV58). A mode a newer server names
 * and this version does not know is a warning too.
 */
export function durabilityWords(mode: DurabilityReported): {
  status: "ok" | "warn";
  survives: string;
} {
  switch (mode) {
    case "full":
      return {
        status: "ok",
        survives: "a committed decision survives an application crash and a power loss",
      };
    case "normal":
      return {
        status: "warn",
        survives:
          "a committed decision survives an application crash, not a power loss or an operating system crash (on Postgres, nor the server's crash): the last commits can be lost",
      };
    case "memory":
      return { status: "warn", survives: "nothing survives the process" };
    case "unsynced":
      return {
        status: "warn",
        survives:
          "a committed decision survives a crash of the Engram process; a power loss or an operating system crash can lose commits and damage the log, since the Postgres server runs with fsync or full_page_writes off",
      };
    case "other":
      return {
        status: "warn",
        survives: "neither full nor normal; what a commit survives is not stated",
      };
    default:
      return {
        status: "warn",
        survives: "a mode this version does not know; what a commit survives is not stated",
      };
  }
}

/**
 * Card GV6: the durability mode the log commits under (db/durability.ts),
 * read back from a connection opened as a surface given `--durability`
 * opens it, creating nothing: the backend's own setting and what a committed
 * decision survives (an application crash; a power loss). Normal is a
 * warning, never a failure: a surface asked for it.
 */
export function checkDurabilityMode(target: Inspected, mode: Durability | undefined): CheckResult {
  const report = inspectDurability(target, mode);
  if (report === undefined) return ["skip", "no log yet; the first open by a surface creates it"];
  const { status, survives } = durabilityWords(report.mode);
  if (report.mode === "memory") return [status, `in memory (${report.setting}): ${survives}`];
  if (report.mode === "other") return [status, `${report.setting}: ${survives}`];
  return [status, `${report.mode} (${report.setting}): ${survives}`];
}

/**
 * The plane's text index (card GV5), read without creating or changing
 * anything: whether its tables exist (migration 16) and whether it agrees
 * with the projection, one row per projected item and no other. A log that
 * does not agree is a warning naming engram log verify --projection, which
 * compares every row and posting with the events and names the first item
 * that differs (review of card GV5). Never a word of content.
 */
export function checkTextIndex(target: Inspected): CheckResult {
  const state = inspectTextIndex(target);
  if (state === undefined) return ["skip", "no log yet; the first open by a surface makes it"];
  if (!state.exists)
    return [
      "ok",
      `not built yet: its migration is pending, and the next open by a surface fills it from ${plural(state.items, "projected item")}`,
    ];
  const sealed = state.sealed === 0 ? "" : `, ${state.sealed} of them sealed (no word indexed)`;
  if (state.agrees)
    return [
      "ok",
      `${plural(state.rows, "row")}, one per projected item${sealed}; guards find by it, unless --retrieval store is given`,
    ];
  return [
    "warn",
    `disagrees with the projection: ${plural(state.missing, "projected item")} without a row, ${plural(state.stray, "row")} of no projected item; engram log verify --projection names the first item whose row or postings differ from the events, and engram log rebuild repairs it`,
  ];
}

/**
 * Card GV59d3 (ADR 0077): how many edits of a store's files their stamps had
 * not shown when a full check or a recheck read them. Each was adopted then,
 * so this says how far stamps can be believed here, never that something is
 * waiting; a count above none is a warning naming the way to believe none.
 */
export function checkStoreStamps(target: Inspected): CheckResult {
  const missed = inspectMissedEdits(target);
  if (missed === undefined)
    return ["skip", "no log yet, or one with nothing remembered of a store"];
  if (missed === 0)
    return ["ok", "no edit of a store's file was found that its stamp had not shown"];
  return [
    "warn",
    `${plural(missed, "edit")} of a store's file ${missed === 1 ? "was" : "were"} found by reading it again, its stamp unmoved, and adopted then; ${STORE_STAMPS_ENV}=off reads every file before every read`,
  ];
}

/**
 * Card GV21: the log's writer lease and its backend, read by SELECT queries
 * only, creating nothing: the backend's version, the lease's fencing epoch,
 * whether a live server holds it now and who (a surface and its process), or
 * who last held it. A URL that names a replica, or opens a read-only session,
 * fails: a log is written and read only at its head. A Postgres driver
 * installed without this repository's patch is a warning: the answers are the
 * same and each call costs many more exchanges.
 */
export function checkLease(
  target: DbTarget,
  driverPatched: () => boolean | undefined = postgresDriverPatched,
  log: Inspected = target,
): CheckResult {
  const [status, said] = leaseSaid(target, log);
  if (target.backend !== "postgres" || status !== "ok" || driverPatched() !== false)
    return [status, said];
  return [
    "warn",
    `${said}; the Postgres driver installed here is not the patched one, so each statement with parameters costs one more exchange with the server (about twelve times as many for a guard), its answers the same: run pnpm install, which applies patches/postgres@3.4.9.patch`,
  ];
}

function leaseSaid(target: DbTarget, log: Inspected): CheckResult {
  const report = inspectLease(log);
  if (report === undefined) return ["skip", "no log yet; the first open by a surface creates it"];
  const { backend, row, held } = report;
  if (row === undefined)
    return [
      "ok",
      `${backend}; no lease table yet: its migration is pending, and the next open applies it`,
    ];
  if (held === true)
    return [
      "ok",
      `${backend}; held by ${row.holder ?? "a server"}, epoch ${row.epoch}, since ${row.taken_at ?? "an unknown time"}: one server writes this log, and a second is refused until it stops`,
    ];
  if (row.epoch === 0)
    return [
      "ok",
      `${backend}; epoch 0: no server has served this log; local handles share it under the log's lock`,
    ];
  const ended =
    row.released_at === null
      ? `not let go: its session ended (a crash or a lost connection)${target.backend === "postgres" ? `, and a server still running takes it back within ${LEASE_CHECK_MS / 1000} seconds` : ""}`
      : `let go at ${row.released_at}`;
  const now = held === undefined ? "" : "free now; ";
  return [
    "ok",
    `${backend}; ${now}epoch ${row.epoch}, last held by ${row.holder ?? "a server"} since ${row.taken_at ?? "an unknown time"}, ${ended}; the next server takes epoch ${row.epoch + 1}`,
  ];
}

/**
 * The operator key (card OKP, ADR 0051): whether a key file is named
 * (ENGRAM_OPERATOR_KEY), the key's id when it loads, and whether the log's
 * wrapped keys are under it. Fails when the policy shreds or the log holds
 * wrapped keys and none is named, when the named file cannot be used, and
 * when the log's keys are under another key. Reads the log by SELECT
 * queries only. Never the key.
 */
export function checkOperatorKey(
  target: DbTarget,
  shreds: boolean,
  env: Readonly<Record<string, string | undefined>>,
  cwd: string,
  platform: NodeJS.Platform = process.platform,
  log: Inspected = target,
): CheckResult {
  const report = inspectOperatorKeys(log);
  const keks = report?.keks ?? [];
  const path = operatorKeyPath(undefined, env, cwd);
  const held =
    report === undefined
      ? "no log yet"
      : `the log holds ${plural(report.liveDataKeys, "live data key")}, ${plural(report.shreddedDataKeys, "shredded one")}, ${plural(report.wrappedDigestKeys, "wrapped digest key")}`;
  if (path === undefined) {
    if (keks.length > 0)
      return [
        "fail",
        `none configured, and ${held} under operator key ${keks.join(", ")}: name its file with ${OPERATOR_KEY_ENV}`,
      ];
    if (shreds)
      return [
        "fail",
        `none configured, and the policy sets erasure.mode shred, which needs one: engram operator-key create, then ${OPERATOR_KEY_ENV}`,
      ];
    return [
      "ok",
      `none configured (${OPERATOR_KEY_ENV} unset); needed only under erasure.mode shred`,
    ];
  }
  const key = loadOperatorKey(
    path,
    target.backend === "sqlite" && target.path !== MEMORY_DB ? { logPath: target.path } : {},
  );
  const other = keks.filter((k) => k !== key.kek);
  if (other.length > 0)
    return [
      "fail",
      `${path} holds operator key ${key.kek}, but ${held} under operator key ${other.join(", ")}: the key was rotated, or this is another log's`,
    ];
  // Review finding OKP-5: on Windows only the folder's access list guards the file.
  const acl =
    platform === "win32"
      ? "; on Windows the file's access list is not checked: keep it in a folder only you can read"
      : "";
  return ["ok", `${path}: operator key ${key.kek} (${key.alg}); ${held}${acl}`];
}

/** Runs `fn` on a Plane over `adapter` with a fresh in-memory log and the medium preset. */
async function onScratchPlane<T>(
  adapter: Adapter,
  newId: () => string,
  fn: (deps: PlaneDeps) => Promise<T>,
): Promise<T> {
  const db = openSqlite(MEMORY_DB);
  try {
    migrate(db);
    return await fn({ db, adapter, policy: loadPreset("medium"), newId });
  } finally {
    db.close();
  }
}

/** The files adapter opens the root and lists its memories through the plane, as `engram read` adopts them. */
export async function checkFilesAdapter(
  root: string | undefined,
  at: string,
  newId: () => string,
): Promise<CheckResult> {
  if (root === undefined) return ["skip", "no --root given"];
  // The adapter lists a missing folder as empty; for doctor that is a failure.
  if (!existsSync(root)) return ["fail", `${root} does not exist`];
  const owner = "doctor";
  const adapter = createFilesAdapter({ root, owner });
  const report = await onScratchPlane(adapter, newId, (deps) =>
    adoptStoreItems(
      deps,
      { id: `person:${owner}`, level: "person", memberships: [`person:${owner}`] },
      `person:${owner}`,
      at,
    ),
  );
  const counts =
    `${plural(report.listed, "memory", "memories")} listed through the plane, ` +
    `${report.allowed} admitted, ${report.denied} denied (medium preset, in-memory log)`;
  // Files the adapter could not read are skipped by list; counted here, never shown.
  const unreadable = adapter.diagnostics().length;
  if (unreadable > 0)
    return [
      "fail",
      `${root}: ${plural(unreadable, "file")} unreadable by the files adapter; ${counts}`,
    ];
  return ["ok", `${root}: ${counts}`];
}

/** Opens an in-memory Mem0 with the hashing embedder: offline, no model, no key. */
export const openOfflineMem0 = () =>
  createMem0Adapter({ embedder: createHashingEmbedder(), dbPath: ":memory:" });

const PROBE_ACTOR: Actor = {
  id: "person:doctor",
  level: "person",
  memberships: ["person:doctor"],
  source: "user",
};
const PROBE_CONTENT = "engram doctor probe";

/** The item the adapter probes write: user-sourced, in the doctor's own person scope. */
function probeItem(id: string, at: string): MemoryItem {
  const actor = PROBE_ACTOR;
  const content = PROBE_CONTENT;
  return {
    id,
    class: "semantic",
    scope: actor.id,
    owner: actor.id,
    content,
    provenance: {
      kind: "user",
      ref: "engram-doctor",
      hash: `sha256:${sha256(content)}`,
      actor: actor.id,
    },
    confidence: 0.9,
    valid_from: at,
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as unknown as MemoryItem;
}

/**
 * The probe item written and read back through a plane over `adapter`;
 * undefined when both worked, else the failure. On success `stored` holds
 * the item as the plane recorded it, store_ref included.
 */
async function probeRoundTrip(
  adapter: Adapter,
  at: string,
  newId: () => string,
): Promise<{ failure?: string; stored?: MemoryItem }> {
  const item = probeItem(newId(), at);
  return onScratchPlane(adapter, newId, async (deps) => {
    const plane = createPlane(deps);
    const { event, item: stored } = await plane.write(PROBE_ACTOR, item, at);
    if (event.decision !== "allow" || stored === null)
      return { failure: `the probe write was not allowed: ${event.reason} (${event.policy_id})` };
    const read = await plane.read(PROBE_ACTOR, { text: PROBE_CONTENT, at });
    if (!read.items.some((i) => i.id === item.id))
      return { failure: "the probe item was written but a read did not return it" };
    return { stored };
  });
}

/** One write and one read through the plane on an offline Mem0. */
export async function checkMem0Adapter(
  at: string,
  newId: () => string,
  open: () => Promise<Adapter> = openOfflineMem0,
): Promise<CheckResult> {
  const { failure } = await probeRoundTrip(await open(), at, newId);
  if (failure !== undefined) return ["fail", failure];
  return [
    "ok",
    "in-memory Mem0 with the hashing embedder: a write and a read round-trip through the plane, offline",
  ];
}

/**
 * `git` on the path, then a MemFS repository initialised in a temporary
 * folder: the probe written and read through the plane (one commit), then
 * deleted (a second commit) and gone, all offline. Three adapter calls are
 * made outside a plane: `history` (one version in git), `delete`, and the
 * `read` that finds the probe gone. The plane has no history and no delete
 * (hard deletion waits for person-scope erasure), and the repository is
 * doctor's own temporary folder, removed afterwards, never a governed store.
 */
export async function checkLettaAdapter(
  at: string,
  newId: () => string,
  open: (root: string) => Promise<Adapter> = (root) => createLettaAdapter({ root, fresh: true }),
): Promise<CheckResult> {
  // Asked while the repository is made: with no git, its answer is the check's.
  const asked = gitVersion();
  asked.catch(() => undefined);
  const root = await mkdtemp(join(tmpdir(), "engram-doctor-letta-"));
  try {
    const opening = open(root);
    opening.catch(() => undefined);
    let version: string;
    try {
      version = await asked;
    } catch (e) {
      await opening.catch(() => undefined);
      return ["fail", oneLine(e)];
    }
    const adapter = await opening;
    const { failure, stored } = await probeRoundTrip(adapter, at, newId);
    if (failure !== undefined) return ["fail", failure];
    const ref = stored?.store_ref;
    if (!ref) return ["fail", "the probe write recorded no store_ref"];
    // Beside each other (card GV59g): a delete's commit adds no version, so the
    // history holds the one written whether git lists it before the delete or after.
    const [history, deleted] = await Promise.allSettled([
      Promise.resolve(adapter.history?.(ref) ?? []),
      adapter.delete(ref),
    ]);
    if (history.status === "rejected") throw history.reason;
    if (history.value.length !== 1)
      return ["fail", `the probe write left ${history.value.length} versions in git, not 1`];
    if (deleted.status === "rejected") throw deleted.reason;
    if ((await adapter.read(ref)) !== undefined)
      return ["fail", "the probe item was deleted but a read still returns it"];
    return [
      "ok",
      `${version}; a MemFS repository in a temporary folder: a write and a read round-trip through the plane, one commit, and a delete, offline`,
    ];
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
  }
}

/**
 * A line of another client in the probe's memory file: an entity the MCP
 * memory server wrote, with a member it does not model. The probe checks
 * that a governed write and a delete leave it byte for byte.
 */
const MCP_FOREIGN_LINE = JSON.stringify({
  type: "entity",
  name: "doctor-foreign",
  entityType: "probe",
  observations: [],
  createdAt: "2026-01-01T00:00:00Z",
});

/**
 * The MCP reference memory server's knowledge-graph file (card A6 of the
 * second absorb plan), in a temporary folder holding one line another client
 * wrote: the probe written and read through the plane, the other line kept
 * byte for byte, then the probe deleted and the file back to that one line,
 * offline. Two calls are made outside a plane, `delete` and the `read` that
 * finds the probe gone, as the letta check makes them on its own temporary
 * store, since the plane has no delete; the file is doctor's own, removed
 * afterwards, never a governed store.
 */
export async function checkMcpMemoryAdapter(
  at: string,
  newId: () => string,
  open: (file: string) => Adapter = (file) => createMcpMemoryAdapter({ file, owner: "doctor" }),
): Promise<CheckResult> {
  const dir = await mkdtemp(join(tmpdir(), "engram-doctor-mcp-memory-"));
  try {
    const file = join(dir, "memory.jsonl");
    const foreign = `${MCP_FOREIGN_LINE}\n`;
    await writeFile(file, foreign);
    const adapter = open(file);
    const { failure, stored } = await probeRoundTrip(adapter, at, newId);
    if (failure !== undefined) return ["fail", failure];
    const ref = stored?.store_ref;
    if (!ref) return ["fail", "the probe write recorded no store_ref"];
    const written = await readFile(file, "utf8");
    if (!written.startsWith(foreign))
      return ["fail", "the probe write did not keep the other client's line byte for byte"];
    await adapter.delete(ref);
    if ((await adapter.read(ref)) !== undefined)
      return ["fail", "the probe item was deleted but a read still returns it"];
    if ((await readFile(file, "utf8")) !== foreign)
      return ["fail", "the probe delete left the memory file changed"];
    return [
      "ok",
      "the MCP memory server's JSONL file in a temporary folder: a write and a read round-trip through the plane, another client's line kept byte for byte, and a delete, offline",
    ];
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
  }
}

const ProviderKeysError = (why: string) => new Error(`${PROVIDER_KEYS}: ${why}; run make api`);

/**
 * Providers whose credentials pi-ai also takes from somewhere other than a key
 * variable, beyond those with no key variable at all: Google Vertex accepts
 * Application Default Credentials besides GOOGLE_CLOUD_API_KEY.
 */
const AMBIENT_TOO = ["google-vertex (ADC)"];

/**
 * The provider key variable names pi-ai reads, by name with their providers,
 * and the providers that have none (ambient or login credentials only), as
 * the runner generated them.
 */
export function providerKeyNames(repo: string): {
  byName: Map<string, string[]>;
  keyless: string[];
} {
  const file = join(repo, PROVIDER_KEYS);
  if (!existsSync(file)) throw ProviderKeysError("missing");
  const data = readJson(file) as { providers?: unknown };
  const providers = data.providers;
  if (typeof providers !== "object" || providers === null || Array.isArray(providers))
    throw ProviderKeysError("has no providers object");
  const byName = new Map<string, string[]>();
  const keyless: string[] = [];
  for (const [provider, names] of Object.entries(providers)) {
    if (!Array.isArray(names) || names.some((n) => typeof n !== "string"))
      throw ProviderKeysError(`provider ${provider} has no list of names`);
    if (names.length === 0) keyless.push(provider);
    for (const name of names as string[]) byName.set(name, [...(byName.get(name) ?? []), provider]);
  }
  if (byName.size === 0) throw ProviderKeysError("names no key variable");
  return { byName, keyless };
}

/**
 * Which provider key variables are set. A variable counts only when its value
 * is non-empty, as pi-ai counts it; the check reads the value's length in
 * place and never copies, logs or prints the value. None set is not a
 * failure: scripted and cassette runs need no key. Credentials that are not
 * a key variable (AWS profiles, Google ADC, OAuth logins) are named as not
 * checked.
 */
export function checkProviderKeys(
  repo: string | undefined,
  env: Readonly<Record<string, string | undefined>>,
): CheckResult {
  if (repo === undefined) return NO_REPO;
  const { byName, keyless } = providerKeyNames(repo);
  const providers = new Set([...byName.values()].flat());
  const set = [...byName.keys()].filter((name) => (env[name]?.length ?? 0) > 0).sort();
  const notChecked = `not checked: ${[...keyless, ...AMBIENT_TOO].sort().join(", ")} (credentials that are not a key variable)`;
  if (set.length === 0)
    return [
      "ok",
      `none of ${byName.size} key variables for ${providers.size} providers is set; ` +
        `live model calls need one, scripted and cassette runs do not; ${notChecked}`,
    ];
  const named = set.map((name) => `${name} (${byName.get(name)?.join(", ")})`);
  return ["ok", `set: ${named.join("; ")}; values not read; ${notChecked}`];
}

interface PinRow {
  benchmark: string;
  commit: string | undefined;
  status: string;
}

/**
 * The registered pins table of packages/bench/PINS.md: the first table, before
 * "## Notes per pin"; a later table (candidates checked, not registered) is
 * not a pin. Throws on a row it cannot read.
 */
export function parsePins(text: string): PinRow[] {
  const all = text.split(/\r?\n/);
  const notes = all.findIndex((l) => /^##\s+Notes per pin/.test(l));
  const head = notes < 0 ? all : all.slice(0, notes);
  const start = head.findIndex((l) => l.trim().startsWith("|"));
  const end = start < 0 ? -1 : head.findIndex((l, i) => i > start && !l.trim().startsWith("|"));
  const lines = start < 0 ? [] : head.slice(start, end < 0 ? head.length : end);
  const cells = (line: string) =>
    line
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((c) => c.trim());
  const header = lines[0] ? cells(lines[0]) : [];
  const col = (name: string) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`${PINS}: the table has no "${name}" column`);
    return i;
  };
  const [bi, ci, si] = [col("benchmark"), col("pinned commit"), col("status")];
  const rows: PinRow[] = [];
  for (const line of lines.slice(1)) {
    if (/^\|\s*-/.test(line.trim())) continue;
    const row = cells(line);
    if (row.length !== header.length)
      throw new Error(`${PINS}: a row has ${row.length} cells, the header ${header.length}`);
    const benchmark = row[bi] as string;
    const commit = /`([0-9a-f]{40})`/.exec(row[ci] as string)?.[1];
    const status = row[si] as string;
    if (status.startsWith("released") && commit === undefined)
      throw new Error(`${PINS}: ${benchmark} is released but has no 40-hex pinned commit`);
    rows.push({ benchmark, commit, status });
  }
  if (rows.length === 0) throw new Error(`${PINS}: no pins table`);
  return rows;
}

/**
 * The candidates table of packages/bench/PINS.md (the first table under "##
 * Candidates checked, not registered"): benchmarks checked for a release, with
 * the commit of the check, but not pinned for an experiment. Only a row with a
 * 40-hex commit is returned. A candidate's vendored fixture is checked against
 * that commit; it never counts as a pin (card B4).
 */
export function parseCandidates(text: string): { benchmark: string; commit: string }[] {
  const all = text.split(/\r?\n/);
  const heading = all.findIndex((l) => /^##\s+Candidates checked, not registered/.test(l));
  if (heading < 0) return [];
  const rest = all.slice(heading + 1);
  const start = rest.findIndex((l) => l.trim().startsWith("|"));
  if (start < 0) return [];
  const end = rest.findIndex((l, i) => i > start && !l.trim().startsWith("|"));
  const lines = rest.slice(start, end < 0 ? rest.length : end);
  const cells = (line: string) =>
    line
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((c) => c.trim());
  const header = cells(lines[0] as string);
  const [bi, ci] = [header.indexOf("benchmark"), header.indexOf("commit at the check")];
  if (bi < 0 || ci < 0) return [];
  return lines.slice(1).flatMap((line) => {
    if (/^\|\s*-/.test(line.trim())) return [];
    const row = cells(line);
    const commit = /`([0-9a-f]{40})`/.exec(row[ci] ?? "")?.[1];
    return commit === undefined ? [] : [{ benchmark: row[bi] as string, commit }];
  });
}

interface Manifest {
  source?: { commit?: string };
  /** Vendored files by path under the fixture directory, each with the sha256 of every line. */
  files?: Record<string, string[]>;
  selection?: {
    domain: string;
    episode_line_sha256: string;
    checkpoints: { line_sha256: string }[];
  }[];
}

/**
 * The sha256 of every line, blank lines included, as the vendoring wrote
 * them: lines joined by "\n" with one final "\n", so only that last empty
 * piece is dropped. An inserted blank line is a line and fails the match.
 */
const lineHashes = (path: string) => {
  const lines = readFileSync(path, "utf8").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines.map((l) => sha256(l));
};

/**
 * PINS.md parses, and every vendored benchmark fixture (fixtures/bench/<name>
 * with a manifest.json) was taken at its benchmark's pinned commit and still
 * holds exactly the lines its manifest hashes.
 */
export function checkBenchmarkPins(repo: string | undefined): CheckResult {
  if (repo === undefined) return NO_REPO;
  const pinsFile = join(repo, PINS);
  if (!existsSync(pinsFile)) return ["fail", `${PINS} is missing`];
  const rows = parsePins(readFileSync(pinsFile, "utf8"));
  const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const fixturesDir = join(repo, BENCH_FIXTURES);
  const fixtures = existsSync(fixturesDir)
    ? readdirSync(fixturesDir).filter((d) => statSync(join(fixturesDir, d)).isDirectory())
    : [];
  // Every vendored fixture carries its manifest; one without is unverifiable.
  const bare = fixtures.find((d) => !existsSync(join(fixturesDir, d, "manifest.json")));
  if (bare !== undefined) return ["fail", `fixtures/bench/${bare} has no manifest.json`];
  const candidates = parseCandidates(readFileSync(pinsFile, "utf8"));
  const checked: string[] = [];
  for (const dir of fixtures) {
    const manifest = readJson(join(fixturesDir, dir, "manifest.json")) as Manifest;
    const registered = rows.find((r) => key(r.benchmark) === key(dir))?.commit;
    // A candidate's fixture is held to the commit of its check, not counted as a pin.
    const candidate =
      registered === undefined ? candidates.find((c) => key(c.benchmark) === key(dir)) : undefined;
    const pin = { commit: registered ?? candidate?.commit };
    if (pin.commit === undefined)
      return ["fail", `fixtures/bench/${dir} has a manifest but ${PINS} pins no commit for it`];
    if (manifest.source?.commit !== pin.commit)
      return [
        "fail",
        `fixtures/bench/${dir} was vendored at ${manifest.source?.commit}, ${PINS} ${
          candidate ? "records for the candidate" : "pins"
        } ${pin.commit}`,
      ];
    // A manifest names its files (`files`, line hashes by path), GateMem's
    // per-domain `selection`, or both; every one it names is checked
    // (review finding R6-8: a `files` key never skips a `selection`).
    if (!manifest.files && !manifest.selection)
      return ["fail", `fixtures/bench/${dir}/manifest.json has no selection`];
    let lines = 0;
    for (const [name, expected] of Object.entries(manifest.files ?? {})) {
      const path = join(fixturesDir, dir, name);
      const rel = `fixtures/bench/${dir}/${name}`;
      if (!existsSync(path)) return ["fail", `${rel} is missing`];
      if (lineHashes(path).join() !== expected.join())
        return ["fail", `${rel} does not match the hashes in its manifest`];
      lines += expected.length;
    }
    for (const s of manifest.selection ?? []) {
      const files: [string, string[]][] = [
        ["episodes.jsonl", [s.episode_line_sha256]],
        ["checkpoints.jsonl", s.checkpoints.map((c) => c.line_sha256)],
      ];
      for (const [name, expected] of files) {
        const path = join(fixturesDir, dir, s.domain, name);
        const rel = `fixtures/bench/${dir}/${s.domain}/${name}`;
        if (!existsSync(path)) return ["fail", `${rel} is missing`];
        if (lineHashes(path).join() !== expected.join())
          return ["fail", `${rel} does not match the hashes in its manifest`];
        lines += expected.length;
      }
    }
    checked.push(
      `${dir} ${lines} lines at ${pin.commit.slice(0, 7)}${candidate ? " (candidate, not registered)" : ""}`,
    );
  }
  const pinned = rows.filter((r) => r.commit !== undefined).length;
  return [
    "ok",
    `${PINS}: ${rows.length} benchmarks, ${pinned} pinned; fixtures match their manifests: ${
      checked.join(", ") || "none vendored"
    }`,
  ];
}

const PI = /^@earendil-works\/pi-/;

/** The pi versions docs/deps.md records, by package name. */
export function depsPiPins(text: string): Map<string, string> {
  const pins = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\|\s*(@earendil-works\/pi-[\w-]+)\s*\|\s*([^|\s]+)\s*\|/.exec(line);
    if (m?.[1] && m[2]) pins.set(m[1], m[2]);
  }
  return pins;
}

/**
 * Every pi package a workspace package depends on is pinned to the version
 * docs/deps.md records, and the installed copy is that version: a different
 * pi changes the interception points the extension relies on (S0.5).
 */
export function checkPiPin(repo: string | undefined): CheckResult {
  if (repo === undefined) return NO_REPO;
  const depsFile = join(repo, DEPS);
  if (!existsSync(depsFile)) return ["fail", `${DEPS} is missing`];
  const recorded = depsPiPins(readFileSync(depsFile, "utf8"));
  const seen = new Map<string, string>();
  const packagesDir = join(repo, "packages");
  for (const pkg of readdirSync(packagesDir)) {
    const manifestPath = join(packagesDir, pkg, "package.json");
    if (!existsSync(manifestPath)) continue;
    const manifest = readJson(manifestPath) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...manifest.dependencies, ...manifest.devDependencies };
    for (const [name, version] of Object.entries(deps)) {
      if (!PI.test(name)) continue;
      const want = recorded.get(name);
      if (want === undefined)
        return ["fail", `packages/${pkg} depends on ${name}; ${DEPS} has no row`];
      if (version !== want)
        return ["fail", `packages/${pkg} pins ${name} ${version}; ${DEPS} records ${want}`];
      const installedPath = join(packagesDir, pkg, "node_modules", name, "package.json");
      if (!existsSync(installedPath))
        return ["fail", `${name} is not installed for packages/${pkg}; run pnpm install`];
      const installed = (readJson(installedPath) as { version?: string }).version;
      if (installed !== want)
        return [
          "fail",
          `packages/${pkg} has ${name} ${installed} installed; ${DEPS} records ${want}`,
        ];
      seen.set(name, want);
    }
  }
  if (seen.size === 0) return ["fail", "no workspace package depends on pi"];
  const list = [...seen].map(([n, v]) => `${n.replace("@earendil-works/", "")} ${v}`).sort();
  return ["ok", `${list.join(", ")}: package.json pins and installed copies match ${DEPS}`];
}

async function fileSha256(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path, { highWaterMark: 1 << 22 }))
    hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/**
 * The sidecar `make local-model` and every verified load write beside a
 * local model's weights (packages/model/src/local.ts, `verifiedSidecar`):
 * size, modification time and sha256 at the last full hash.
 */
function sidecarVouches(path: string, sha: string): boolean {
  try {
    const stat = statSync(path);
    const side = readJson(`${path}.verified.json`) as {
      bytes?: unknown;
      mtime_ms?: unknown;
      sha256?: unknown;
    };
    return side.bytes === stat.size && side.mtime_ms === stat.mtimeMs && side.sha256 === sha;
  } catch {
    return false;
  }
}

/**
 * Whether a local model is installed (card TW48): each model the registry
 * pins, looked for at <models>/<name>/<file>, the models folder
 * ENGRAM_LOCAL_MODELS or the checkout's .engram/models. A file with the
 * pinned size and sha256 is ok, with its path and hash; none on disk is a
 * skip naming the command that fetches one; a file that differs is a
 * warning. Never a failure: a local model is optional. The 2.5 GB are hashed
 * only when the sidecar of the last check does not vouch for the file as it
 * is now (size, modification time, pinned hash), or with `rehash`
 * (`--rehash-models`); a successful hash rewrites the sidecar, a cache beside
 * the weights, never the log.
 */
export async function checkLocalModels(
  repo: string | undefined,
  env: Readonly<Record<string, string | undefined>>,
  rehash = false,
): Promise<CheckResult> {
  if (repo === undefined) return NO_REPO;
  const registry = join(repo, LOCAL_MODELS);
  if (!existsSync(registry)) return ["skip", `${LOCAL_MODELS} is not in this checkout`];
  const { models = [] } = readJson(registry) as {
    models?: { name: string; file: string; bytes: number; sha256: string }[];
  };
  const named = env.ENGRAM_LOCAL_MODELS?.trim();
  const dir = named ? resolve(named) : join(repo, ".engram", "models");
  const ok: string[] = [];
  const wrong: string[] = [];
  for (const m of models) {
    const path = join(dir, m.name, m.file);
    if (!existsSync(path)) continue;
    const stat = statSync(path);
    if (stat.size !== m.bytes) {
      wrong.push(`${path} has ${stat.size} bytes, not the pinned ${m.bytes}`);
      continue;
    }
    if (!rehash && sidecarVouches(path, m.sha256)) {
      ok.push(
        `local/${m.name} at ${path}, sha256 ${m.sha256} as pinned (size and time as at its last full check; --rehash-models hashes it again)`,
      );
      continue;
    }
    const got = await fileSha256(path);
    if (got !== m.sha256) {
      wrong.push(`${path} has sha256 ${got}, not the pinned ${m.sha256}`);
      continue;
    }
    try {
      writeFileSync(
        `${path}.verified.json`,
        `${JSON.stringify({ bytes: stat.size, mtime_ms: stat.mtimeMs, sha256: got }, null, 2)}\n`,
      );
    } catch {
      // A read-only folder only costs the next check a rehash.
    }
    ok.push(`local/${m.name} at ${path}, sha256 ${got} as pinned (hashed now)`);
  }
  if (wrong.length > 0) return ["warn", `${wrong.join("; ")}; make local-model fetches it again`];
  if (ok.length > 0) return ["ok", ok.join("; ")];
  const first = models[0];
  return [
    "skip",
    first === undefined
      ? `${LOCAL_MODELS} lists no model`
      : `no local model in ${dir}; make local-model fetches ${first.name} (${(first.bytes / 1e9).toFixed(1)} GB, once, with the network on)`,
  ];
}

/**
 * The bind `engram serve` would make with these flags (card E8.12, ADR 0042
 * decisions 5 and 7): refused without authentication, beyond loopback
 * without credentials and an https --resource, and with the waiver beyond
 * loopback; with credentials, the key file and subjects file must load. A
 * --jwks URL is not fetched (doctor reaches no network); a file is read.
 */
export function checkServe(
  values: AuthFlags & { host?: string | undefined },
  cwd: string,
  now: string,
): CheckResult {
  const given =
    values.host !== undefined ||
    (Object.keys(AUTH_OPTIONS) as (keyof AuthFlags)[]).some((f) => values[f] !== undefined);
  if (!given)
    return ["skip", "no serve flags given (--host, --keys, --issuer, --insecure-loopback)"];
  const host = values.host ?? "127.0.0.1";
  const flags = credentialFlags(values);
  const refusal = bindRefusal({
    host,
    insecureLoopback: values["insecure-loopback"] === true,
    credentials: hasCredentialFlags(flags),
    resource: values.resource,
    trustedProxy: flags.trustedProxy,
    keys: flags.keys !== undefined,
  });
  if (refusal !== undefined)
    return ["fail", `engram serve --host ${host} would refuse: ${refusal}`];
  if (values["insecure-loopback"] === true)
    return [
      "ok",
      `${host}: insecure loopback; actors are self-asserted and their events attested as waived`,
    ];
  // createRemoteJWKSet fetches only when a token needs a key, so a URL is not fetched here.
  const credentials = openCredentials(flags, (p) => resolve(cwd, p));
  const parts: string[] = [];
  if (credentials?.keys)
    parts.push(`${plural(credentials.keys.active(now), "active key")} in ${credentials.keys.path}`);
  if (credentials?.jwt)
    parts.push(
      `issuer ${credentials.jwt.issuer} with ${plural(credentials.jwt.subjects.size, "mapped subject")}`,
    );
  if (credentials?.trustedProxy !== undefined)
    parts.push(`clients told apart by the proxy at ${credentials.trustedProxy}`);
  const said = `${host}: authenticated, ${parts.join("; ")}`;
  // Card GV22: behind a proxy nobody named, wrong keys are counted against everyone.
  const notice = unnamedProxyNotice({
    host,
    keys: flags.keys !== undefined,
    resource: values.resource,
    trustedProxy: flags.trustedProxy,
  });
  return notice === undefined ? ["ok", said] : ["warn", `${said}; ${notice}`];
}

/**
 * The harness memory files outside every store root (card E9.10): a
 * warning when there is one, never a failure. Gate D's zero violations are
 * measured on the plane with this memory stated as outside it; the check
 * says how much of it there is on this machine. The walk is discover's:
 * the home's harness locations and the current folder, sizes and times only.
 */
export function checkHarnessMemory(input: DiscoverInput): CheckResult {
  const d = discoverHarnessMemory(input);
  const floor = floorText(d);
  const said = `${outsideText(d)}${floor === "" ? "" : ` (a floor: ${floor})`}; ${d.inside} inside one`;
  // A link at a harness location is memory the walk could not see: a warning too.
  return d.outside === 0 && d.linked === 0
    ? ["ok", said]
    : ["warn", `${said}; engram discover lists them`];
}

/** Whether commands and hooks start from the built form (ADR 0075); the source runs in its place, alike and slower. */
export function checkBuilt(state: BuiltState): CheckResult {
  if (state.state === "current")
    return [
      "ok",
      `the CLI and its hook start from the built form${state.touched === 0 ? "" : `; ${plural(state.touched, "source file")} changed in time only, as after a change of branch, and each start reads them again until pnpm run bundle notes it`}`,
    ];
  const slow = "every command runs from source, which takes about a second longer to start";
  return state.state === "absent"
    ? ["skip", `not built, so ${slow}; pnpm run bundle builds it`]
    : ["warn", `not usable (${state.why}), so ${slow}; pnpm run bundle builds it again`];
}

/** Node 24 or later. */
export function checkNode(version: string): CheckResult {
  const major = Number(version.split(".")[0]);
  return major >= MIN_NODE_MAJOR
    ? ["ok", `Node ${version}`]
    : [
        "fail",
        `Node ${version}; Engram needs ${MIN_NODE_MAJOR} or later (node:sqlite, type stripping)`,
      ];
}

export async function doctorCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS.doctor, false);
  const at = io.now();
  // Outside the checks: a bad --db or ENGRAM_DB_URL is usage (exit 2), not a failed check.
  const target = dbTarget(values.db, io);
  // Card GV6: a mode doctor does not know is usage too.
  const durability = durabilityFlagOf(values.durability, undefined);
  const root = values.root === undefined ? undefined : resolve(io.cwd, values.root);
  /** Where a check's result goes once it has one: the order --json keeps, whatever ends first. */
  type Place = { made?: Check };
  const logPlaces: Place[] = [];
  const machinePlaces: Place[] = [];
  let places = machinePlaces;
  const placeNext = (): Place => {
    const place: Place = {};
    places.push(place);
    return place;
  };
  const say = (c: Check) => {
    if (values.json === true) return;
    io.out(`${c.status.padEnd(5)}${c.name.padEnd(16)}${c.detail}\n`);
    if (c.next !== undefined) io.out(`${"".padEnd(5)}${"what to do".padEnd(16)}${c.next}\n`);
  };
  const ended = (place: Place, name: string, [status, detail]: CheckResult) => {
    const next = status === "fail" ? NEXT_STEPS[name] : undefined;
    const c: Check = { status, name, detail, ...(next === undefined ? {} : { next }) };
    place.made = c;
    say(c);
  };
  /** A check made at once. */
  const check = (name: string, fn: () => CheckResult) => {
    const place = placeNext();
    let result: CheckResult;
    try {
      result = fn();
    } catch (e) {
      result = ["fail", oneLine(e)];
    }
    ended(place, name, result);
  };
  const waiting: Promise<void>[] = [];
  /** A check that waits for something, begun now beside the others. */
  const beside = (name: string, fn: () => CheckResult | Promise<CheckResult>) => {
    const place = placeNext();
    waiting.push(
      (async () => fn())()
        .catch((e): CheckResult => ["fail", oneLine(e)])
        .then((result) => ended(place, name, result)),
    );
  };
  // Git runs in processes of its own, one after another, so it has the longest
  // to wait: it is begun before the first line, and the rest after the log's
  // checks. Mem0 is some 350 files, and nothing else is done while Node loads
  // them: a thread would do it beside the rest, and its native module ended the
  // process when that thread did (docs/log, card GV59g).
  const letta = (async () =>
    (await io.doctorProbes?.["adapter letta"]?.()) ?? (await checkLettaAdapter(at, io.newId)))();
  letta.catch(() => undefined);

  const log = inspection(target);
  const ofTheLog = () => {
    places = logPlaces;
    check("log", () => checkLog(target, log));
    check("digest key", () => checkDigestKey(log));
    check("text index", () => checkTextIndex(log));
    check("store stamps", () => checkStoreStamps(log));
    check("writer lease", () => checkLease(target, undefined, log));
    check("durability", () => checkDurabilityMode(log, durability));
    check("operator key", () => {
      let shreds = false;
      try {
        shreds = shredding(loadPolicy(values.policy, io.cwd));
      } catch {
        // The policy check below reports a policy that does not load.
      }
      return checkOperatorKey(target, shreds, io.env, io.cwd, undefined, log);
    });
    log.close();
  };
  const ofThisMachine = () => {
    places = machinePlaces;
    check("policy", () => {
      const p = loadPolicy(values.policy, io.cwd);
      return ["ok", `${p.id} v${p.version} loads and validates`];
    });
    beside("store", async () => {
      if (root === undefined) return ["skip", "no --root given"];
      // The folder itself; the adapter check below lists its memories.
      if (!(await stat(root)).isDirectory()) return ["fail", `${root} is not a folder`];
      await access(root, constants.R_OK);
      return ["ok", `${root} is a readable folder`];
    });
    beside("adapter files", () => checkFilesAdapter(root, at, io.newId));
    beside(
      "adapter mem0",
      io.doctorProbes?.["adapter mem0"] ?? (() => checkMem0Adapter(at, io.newId)),
    );
    beside("adapter letta", () => letta);
    beside(
      "adapter mcp-mem",
      io.doctorProbes?.["adapter mcp-mem"] ?? (() => checkMcpMemoryAdapter(at, io.newId)),
    );
    check("provider keys", () => checkProviderKeys(io.repo, io.env));
    check("benchmark pins", () => checkBenchmarkPins(io.repo));
    check("pi pin", () => checkPiPin(io.repo));
    beside("local model", () =>
      checkLocalModels(io.repo, io.env, values["rehash-models"] === true),
    );
    check("node", () => checkNode(io.nodeVersion));
    // Card GV59c: said of a CLI run as a process, which starts from the one form or the other.
    const { built } = io;
    if (built !== undefined) check("built form", () => checkBuilt(built()));
    check("harness memory", () =>
      checkHarnessMemory(
        discoverInput(io, { project: [io.cwd], root: root === undefined ? [] : [root] }),
      ),
    );
    check("serve", () => checkServe(values, io.cwd, at));
    // Card GV65: only when a hook has left one, so doctor's answer is otherwise as before.
    const unrecorded = unrecordedText(io.home);
    if (unrecorded !== undefined) check("hook records", () => ["warn", unrecorded]);
    // Card GV36: whether anything answers where engram gateway would send a guarded request.
    beside("gateway", () => checkGateway(values.upstream, io));
  };
  // The log comes first, but where a server must answer for it: this machine's
  // own checks are then not held back by one that is slow or gone.
  if (target.backend === "postgres") {
    ofThisMachine();
    ofTheLog();
  } else {
    ofTheLog();
    ofThisMachine();
  }
  await Promise.all(waiting);
  const checks = [...logPlaces, ...machinePlaces].flatMap(({ made }) => made ?? []);

  const failed = checks.filter((c) => c.status === "fail").length;
  const warned = checks.filter((c) => c.status === "warn").length;
  // Card GV31: the declared list, with --disclosure only, so doctor's answer is otherwise as before.
  const disclosure = values.disclosure === true ? DISCLOSURES : undefined;
  if (values.json)
    io.out(
      `${JSON.stringify({ checks, failed, warned, ...(disclosure === undefined ? {} : { disclosure, noninterference_limits: NONINTERFERENCE_LIMITS }) }, null, 2)}\n`,
    );
  else {
    const warnings = warned === 0 ? "" : `, ${plural(warned, "warning")}`;
    const lines = [
      failed === 0
        ? `doctor: all checks passed${warnings}`
        : `doctor: ${plural(failed, "check")} failed${warnings}`,
    ];
    if (disclosure !== undefined)
      lines.push(
        "",
        `declared list (card GV31, ADR 0047's amendment): ${disclosure.length} fields that may still depend on what the asker may not read; engram serve --noninterference removes, redacts or nulls those so marked`,
        ...disclosureLines().map((l) => `  ${l}`),
        `${disclosure.filter((e) => e.unexercised !== undefined).length} of them no pair of the property reaches, each saying why`,
        "what does not work under --noninterference:",
        ...NONINTERFERENCE_LIMITS.map((l) => `  ${l}`),
      );
    io.out(`${lines.join("\n")}\n`);
  }
  return failed === 0 ? 0 : 1;
}
