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
//      10): the ingest source cache's folder of the person, deleted with
//      every file in it and counted;
//   4. the receipt's statement, then `place` (the CLI signs it and writes it
//      whole), then the reclaim (SQLite only), so a reclaim that fails leaves
//      the receipt standing (finding E914V-1).
//
// The signing is never here: the operator's private key stays with the
// caller, which signs the statement (core's signErasureReceipt). A route
// caller signs what the route answered; verify-receipt rereads the log and
// the store, so a false statement fails there.
import { existsSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  type Actor,
  type DeletionReport,
  erasureReceipt,
  InvalidCallError,
  offboard,
  personFolder,
  type ReceiptStatement,
  reclaimSqlite,
  type SignatureCheck,
  verifyChain,
  wrappedKeyDigests,
} from "@engram/core";
import { NoStoreError, type Workspace } from "./workspace.ts";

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

/**
 * After the offboarding: the receipt first, then the reclaim, so a reclaim
 * that fails (a lock another connection holds, no room for VACUUM) leaves the
 * receipt standing and says so (finding E914V-1). The reclaim appends no
 * event, so the receipt's head is the same either way.
 */
export function afterErasure(steps: {
  receipt?: () => void;
  reclaim?: () => { truncated: boolean };
}): { reclaimed?: { truncated: boolean }; reclaimError?: string } {
  steps.receipt?.();
  if (steps.reclaim === undefined) return {};
  try {
    return { reclaimed: steps.reclaim() };
  } catch (e) {
    return { reclaimError: e instanceof Error ? e.message : String(e) };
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
 * Deletes the ingest source cache of the person whose scope is `person`
 * (`<root>/<personFolder(person)>`, packages/ingest/src/cache.ts) with
 * every file in it; the number of files it held, 0 when there was none.
 */
export function eraseIngestCache(root: string, person: string): number {
  const folder = join(root, personFolder(person));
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
  /** The receipt's statement, unsigned; null without a receipt or on a deny. */
  statement: ReceiptStatement | null;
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
  );
  if (report.decision === "deny") return { report, statement: null };
  let outside: OutsideLog | undefined;
  if (workspace.ingestRoot !== undefined) {
    try {
      outside = { ingest_cache_files: eraseIngestCache(workspace.ingestRoot, options.person) };
    } catch (e) {
      outside = {
        ingest_cache_files: 0,
        ingest_cache_error: e instanceof Error ? e.message : String(e),
      };
    }
  }
  let statement: ReceiptStatement | null = null;
  const issue = () => {
    if (!options.receipt) return;
    const identity = storeIdentity(store.name, store.root);
    statement = erasureReceipt(db, {
      begin: (report.events[0] as DeletionReport["events"][number]).seq,
      report: (report.events.at(-1) as DeletionReport["events"][number]).seq,
      at: options.now(),
      policy: workspace.policy,
      digest: deps.digest as NonNullable<typeof deps.digest>,
      adapter: deps.adapter,
      ...(identity === undefined ? {} : { storeIdentity: identity }),
      wrapped,
      verify: options.verify,
    });
    options.place?.(statement);
  };
  const { reclaimed, reclaimError } = afterErasure({
    receipt: issue,
    ...(options.reclaim ? { reclaim: () => reclaimSqlite(db) } : {}),
  });
  return {
    report,
    statement,
    ...(outside === undefined ? {} : { outside_log: outside }),
    ...(reclaimed === undefined ? {} : { reclaimed }),
    ...(reclaimError === undefined ? {} : { reclaimError }),
  };
}

/**
 * The deletion report as a surface shows it: the events by seq, id,
 * operation, decision and rule only; their bodies stay in the log.
 */
export function shownReport(report: DeletionReport) {
  return {
    ...report,
    events: report.events.map((e) => ({
      seq: e.seq,
      id: e.id,
      op: e.op,
      decision: e.decision,
      policy_id: e.policy_id,
    })),
  };
}
