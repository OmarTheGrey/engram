// An offboarding over a workspace, with the statement of its receipt (card
// E9.14; card E8.20 moved it here from packages/cli/src/erase.ts so that
// `engram erase` and the route POST /erase run one sequence). What is erased
// and what a receipt holds are core's (offboard, erasureReceipt); this module
// only orders the calls, as the CLI always did:
//
//   1. with a receipt asked for, the chain verifies before anything is
//      erased (each checkpoint under the key it names, finding E9.14-6), and
//      the person's wrapped data keys' digests are read before the shred
//      deletes them;
//   2. the plane offboards (ADR 0010): a deny erases nothing and is returned;
//   3. the person's stores outside the log (card TW21, the twin plan's rule
//      10): the person's folder of this log's ingest source cache
//      (`<ingest root>/<ingestLogKey(the log's id)>/<personFolder>`), deleted
//      with every file in it and counted, the receipt and the report saying
//      so (deleted with the count, or not deleted);
//   4. the receipt's statement, then `place` (the CLI signs it and writes it
//      whole), then the reclaim (SQLite only), so a reclaim that fails leaves
//      the receipt standing (finding E914V-1).
//
// Once the plane has offboarded, the report is always returned (card GV69):
// a cache that cannot be read, a receipt that cannot be stated or put in
// place, and a reclaim that fails each leave their own words beside it, never
// an error in its stead. A receipt that failed is had from a later run, whose
// receipt names the offboardings before it.
//
// The signing is never here: the operator's private key stays with the
// caller, which signs the statement (core's signErasureReceipt). A route
// caller signs what the route answered; verify-receipt rereads the log and
// the store, so a false statement fails there.
import { existsSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  type Actor,
  type Delegation,
  type DeletionReport,
  erasureReceipt,
  failureWords,
  fillApprovals,
  fillTimeline,
  InvalidCallError,
  idProblem,
  ingestLogKey,
  logUnavailable,
  offboard,
  personFolder,
  type ReceiptStatement,
  readGenesis,
  reclaimSqlite,
  rememberStore,
  type SignatureCheck,
  verifyChain,
  wrappedKeyDigests,
} from "@engram/core";
import { NoStoreError, storeOwner, type Workspace } from "./workspace.ts";

/**
 * A store's identity as a receipt binds it: its kind and its canonical root
 * (the real path, case and links resolved), or undefined when the root does
 * not exist. Keyed under the log's digest key in the receipt, never written.
 */
export function storeIdentity(kind: string, root: string): string | undefined {
  try {
    return `${kind}:${realpathSync.native(root)}`;
  } catch {
    return undefined;
  }
}

/** A step's failure after the erasure committed: the words are of the step alone, and never the driver's own. */
const afterwards = (e: unknown, step: string) =>
  logUnavailable(e)
    ? `the connection to the log's database was lost before ${step}; the erasure stands`
    : failureWords(e);

/**
 * After the offboarding: the receipt first, then the reclaim, so a reclaim
 * that fails (a lock another connection holds, no room for VACUUM) leaves the
 * receipt standing and says so (finding E914V-1). The reclaim appends no
 * event, so the receipt's head is the same either way. A receipt that fails
 * is said as well, since the erasure and its report stand (card GV69).
 */
export function afterErasure(steps: {
  receipt?: () => void;
  reclaim?: () => { truncated: boolean };
}): { reclaimed?: { truncated: boolean }; reclaimError?: string; receiptError?: string } {
  const said: { receiptError?: string } = {};
  try {
    steps.receipt?.();
  } catch (e) {
    said.receiptError = afterwards(e, "the receipt was made");
  }
  if (steps.reclaim === undefined) return said;
  try {
    return { ...said, reclaimed: steps.reclaim() };
  } catch (e) {
    return { ...said, reclaimError: afterwards(e, "the reclaim finished") };
  }
}

export interface EraseOptions {
  /** The person scope to erase. */
  person: string;
  /** Each role scope the person holds and its successor. */
  roles: { scope: string; successor: string }[];
  /** Build the receipt's statement; the chain must verify first. */
  receipt: boolean;
  /** SQLite only: secure_delete, VACUUM and a truncating checkpoint after the receipt. */
  reclaim: boolean;
  /** The clock: the offboarding's time, then the receipt's. */
  now: () => string;
  /** Checks the stored checkpoints' signatures (./signature.ts). */
  verify: SignatureCheck;
  /** Called with the statement before the reclaim: the CLI signs it and writes it whole. */
  place?: (statement: ReceiptStatement) => void;
  /** What the surface knows of a delegated act and its plan (card GV50, item 4); none for the person's own. */
  delegation?: Delegation;
}

/**
 * What an offboarding deleted outside the log (card TW21): the files of the
 * person's ingest source cache, or why they could not be deleted (the
 * erasure in the log stands either way).
 */
export interface OutsideLog {
  ingest_cache_files: number;
  ingest_cache_error?: string;
}

/**
 * The folder of the ingest source cache that belongs to the log `db` (card
 * TW21's review, finding 2): `<root>/<ingestLogKey(genesis.log)>`, or
 * undefined for a log whose chain never began, to which no stage can have
 * tied a cache (stage refuses such a log).
 */
export function ingestCacheOf(
  root: string,
  db: Parameters<typeof readGenesis>[0],
): string | undefined {
  const genesis = readGenesis(db);
  return genesis === undefined ? undefined : join(root, ingestLogKey(genesis.log));
}

/**
 * Deletes the ingest source cache of the person whose scope is `person`
 * under a log's cache folder (`<logCache>/<personFolder(person)>`,
 * packages/ingest/src/cache.ts) with every file in it; the number of files
 * it held, 0 when there was none.
 */
export function eraseIngestCache(logCache: string, person: string): number {
  const folder = join(logCache, personFolder(person));
  if (!existsSync(folder)) return 0;
  let files = 0;
  const count = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true }))
      if (e.isDirectory()) count(join(dir, e.name));
      else files++;
  };
  count(folder);
  rmSync(folder, { recursive: true, force: true });
  return files;
}

export interface Erasure {
  report: DeletionReport;
  /** The person's stores outside the log, as deleted after the offboarding (card TW21). */
  outside_log?: OutsideLog;
  /** The receipt's statement, unsigned; null without a receipt, on a deny, or when it failed. */
  statement: ReceiptStatement | null;
  /** Why the receipt asked for was not made or not put in place; the erasure and its report stand (card GV69). */
  receiptError?: string;
  reclaimed?: { truncated: boolean };
  reclaimError?: string;
}

/**
 * Offboards `options.person` as `actor` over the workspace's log and store,
 * in the order the module comment gives. Refuses, before anything is erased,
 * a workspace with no store (NoStoreError), a reclaim off SQLite, a receipt
 * over a log with no digest key, and a receipt over a log that does not
 * verify (InvalidCallError, each naming why).
 */
export async function eraseWorkspace(
  workspace: Workspace,
  actor: Actor,
  options: EraseOptions,
): Promise<Erasure> {
  const { store, deps } = workspace;
  if (store === null) throw new NoStoreError();
  const { db } = deps;
  if (options.reclaim && db.dialect !== "sqlite")
    throw new InvalidCallError(
      "a reclaim applies to a SQLite log; a Postgres log's pages are the server's",
    );
  if (options.receipt) {
    if (deps.digest === undefined)
      throw new InvalidCallError(
        "a receipt binds the subject and the store under the log's digest key, and this workspace keeps none; nothing was erased",
      );
    // No receipt is issued over a log that does not verify: checked before
    // anything is erased. Each checkpoint counts under the key it names, so
    // one signed before the operator key was rotated is no refusal
    // (finding E9.14-6); the receipt's signature is the caller's.
    const chain = verifyChain(db, { verify: options.verify });
    if (chain.first_break !== null)
      throw new InvalidCallError(
        `the log does not verify (${chain.first_break.check}: ${chain.first_break.detail}); nothing was erased and no receipt is written`,
      );
  }
  // Read before the shred deletes them: the receipt holds their digests only.
  const wrapped = options.receipt ? wrappedKeyDigests(db, options.person) : [];
  const report = await offboard(
    deps,
    actor,
    { person: options.person, roles: options.roles },
    options.now(),
    options.delegation ?? {},
  );
  if (report.decision === "deny") return { report, statement: null };
  let outside: OutsideLog | undefined;
  try {
    const logCache =
      workspace.ingestRoot === undefined ? undefined : ingestCacheOf(workspace.ingestRoot, db);
    // A folder is named by an id's bytes, in which one that holds half of a
    // surrogate pair is its look-alike's (card GV72): no cache is theirs to take.
    if (logCache !== undefined && idProblem(options.person) === null)
      outside = { ingest_cache_files: eraseIngestCache(logCache, options.person) };
  } catch (e) {
    outside = {
      ingest_cache_files: 0,
      ingest_cache_error: afterwards(e, "the cache was found"),
    };
  }
  let statement: ReceiptStatement | null = null;
  const issue = () => {
    if (!options.receipt) return;
    const identity = storeIdentity(store.name, store.root);
    const made = erasureReceipt(db, {
      begin: (report.events[0] as DeletionReport["events"][number]).seq,
      report: (report.events.at(-1) as DeletionReport["events"][number]).seq,
      at: options.now(),
      policy: workspace.policy,
      digest: deps.digest as NonNullable<typeof deps.digest>,
      adapter: deps.adapter,
      ...(identity === undefined ? {} : { storeIdentity: identity }),
      wrapped,
      verify: options.verify,
      ...(outside === undefined
        ? {}
        : {
            outside: [
              {
                kind: "outside" as const,
                name: "ingest-cache" as const,
                files_deleted:
                  outside.ingest_cache_error === undefined ? outside.ingest_cache_files : null,
              },
            ],
          }),
    });
    options.place?.(made);
    statement = made;
  };
  const { receiptError } = afterErasure({ receipt: issue });
  // Card GV59d3: what the plane remembers of the store went with the erasure,
  // and is made again before the log's file is compacted. Made by the next
  // read instead, its rows would leave bytes there that the receipt's check
  // cannot vouch for. Without it that read makes them, so a failure is no error.
  if (options.reclaim)
    await rememberStore(deps, storeOwner(store.owner), store.scope, options.now()).catch(
      () => false,
    );
  // Cards GV59d2 and GV59d4: nor does what an older log's tables still lack wait
  // for the next to open it, whose filling would do the same.
  if (options.reclaim)
    for (const fill of [
      () => fillApprovals(db),
      () => fillTimeline(db, { alone: true, timer: deps.timer }),
    ])
      try {
        fill();
      } catch {
        // As above: whoever opens it next fills them, and answers are right meanwhile.
      }
  const { reclaimed, reclaimError } = afterErasure(
    options.reclaim ? { reclaim: () => reclaimSqlite(db) } : {},
  );
  return {
    report,
    statement,
    ...(outside === undefined ? {} : { outside_log: outside }),
    ...(reclaimed === undefined ? {} : { reclaimed }),
    ...(reclaimError === undefined ? {} : { reclaimError }),
    ...(receiptError === undefined ? {} : { receiptError }),
  };
}

/**
 * The deletion report as a surface shows it: the events by seq, id,
 * operation, decision and rule only; their bodies stay in the log.
 */
export function shownReport(report: DeletionReport, outside?: OutsideLog) {
  return {
    ...report,
    // Card TW21's review: the report's account of what lies outside the log
    // names the ingest cache when it could not be deleted.
    not_reached: [
      ...report.not_reached,
      ...(outside?.ingest_cache_error === undefined
        ? []
        : [`the person's ingest source cache (${outside.ingest_cache_error})`]),
    ],
    events: report.events.map((e) => ({
      seq: e.seq,
      id: e.id,
      op: e.op,
      decision: e.decision,
      policy_id: e.policy_id,
    })),
  };
}
