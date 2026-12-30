// `engram erase` and `engram verify-receipt` (card E9.14): an offboarding
// (card E9.7, ADR 0010; under shred, ADR 0051) run on this machine, with a
// signed, content-free receipt of it on request, and the receipt's check
// against the log and the store. What a receipt holds and how it is checked
// are core's (packages/core/src/receipt.ts); here are the files, the
// operator's Ed25519 key (signing.ts, as for `log checkpoint` and `audit
// export`) and the printing.
//
// On this machine only, never --server: an offboarding has no route yet, and
// a verifier trusts no one's answer about the log and the store it rereads.
// Erase opens the workspace its flags name (the log must exist, a store is
// required) and offboards as a user-sourced actor; the plane decides, and a
// deny erases nothing. With --receipt it first checks, before anything is
// erased, that the chain verifies (each checkpoint under the key it names, so
// a rotated operator key is no refusal) and that the receipt's folder takes a
// file; it reads the person's wrapped data keys' digests before the offboarding
// shreds them, binds the store by its kind and canonical root (keyed under the
// log's digest key), and writes the receipt to a temporary file renamed into
// place. With --reclaim, on a SQLite log, it reclaims the log's slack
// (secure_delete, VACUUM, a truncating checkpoint), without which a receipt
// under redaction verifies unchecked (finding E9.14-5).
// Verify-receipt reads a SQLite log's file and write-ahead log, then opens the
// log read only, so no byte changes (finding E9.14-7); it opens the store with
// readOnlyStore, and a root that does not exist or does not open is named,
// never read as an empty store (E9.14-1). It appends nothing. Erase opens
// its workspace through the shared opener, so ENGRAM_OPERATOR_KEY gives it the
// operator key as on every surface (card OKP); verify-receipt, which opens
// the log read only, loads the same key file when the variable names one and
// the log holds a key wrapped under an operator key (or the policy shreds),
// refuses one the log's keys were rotated away from, and passes it to the
// verifier, so a digest key held wrapped checks the subject and the store's
// identity (finding E9.14-10). With no key named such a log answers unchecked
// there, as before.
//
// Once something is erased the report is printed, whatever fails after it
// (card GV69): a receipt that could not be made or put in place is said, exit
// 1, and a later run's receipt names the offboardings before it. When the log
// itself keeps the report from being made, the error says what is erased and
// that running erase again completes it.
//
// Exit codes: erase 0 erased, 1 denied, something left for another run
// (items a store failure kept, scopes not swept, records not put back), or an error; verify-receipt 0 valid,
// 1 invalid or an error, 3 unchecked (what it could not check is named);
// 2 is usage, for both.
import {
  accessSync,
  closeSync,
  constants,
  existsSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import {
  type Adapter,
  type Checkpoint,
  checkLiveOperatorKey,
  type DeletionReport,
  envelopeText,
  holdsWrappedKeys,
  idProblem,
  type KeyProvider,
  logUnavailable,
  logUnavailableWords,
  openSqlite,
  PersonScope,
  Principal,
  RECEIPT_EXIT,
  type ReceiptStatement,
  type ReceiptStore,
  type ReceiptVerification,
  Scope,
  scopeLevel,
  shredding,
  signErasureReceipt,
  useSealing,
  verifyErasureReceipt,
} from "@engram/core";
import {
  eraseWorkspace,
  loadOperatorKey,
  MEMORY_DB,
  OPERATOR_KEY_ENV,
  OperatorKeyFileError,
  type OutsideLog,
  openWorkspace,
  operatorKeyPath,
  sealingWrapperOf,
  shownReport,
  storeIdentity,
} from "@engram/server";
import { parse } from "./commands.ts";
import { OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import {
  buildActor,
  dbTarget,
  inspectLog,
  loadPolicy,
  logRefusal,
  openDb,
  quotedId,
  UsageError,
} from "./setup.ts";
import { checkpointSigner, publicKeyText, signatureCheck } from "./signing.ts";
import { openStore } from "./store.ts";
import { tell } from "./telling.ts";

const readText = (io: Io, flag: string, path: string) => {
  try {
    return readFileSync(resolve(io.cwd, path), "utf8");
  } catch {
    throw new UsageError(`${flag} ${path} is not a readable file`);
  }
};

/** `--handover <role:scope>=<successor>`, each role handed to its successor. */
function handovers(values: readonly string[]): { scope: string; successor: string }[] {
  return values.map((h) => {
    const at = h.indexOf("=");
    const scope = at < 0 ? h : h.slice(0, at);
    const successor = at < 0 ? "" : h.slice(at + 1);
    if (!Scope.safeParse(scope).success || scopeLevel(scope) !== "role")
      throw new UsageError(
        `--handover ${h}: ${scope} is not a role scope (role:<name>=<successor>)`,
      );
    if (!Principal.safeParse(successor).success)
      throw new UsageError(`--handover ${h}: ${JSON.stringify(successor)} is not a principal`);
    return { scope, successor };
  });
}

// The store's identity a receipt binds, and the order after an offboarding,
// are the server's (card E8.20: one sequence for this command and POST /erase).
export { afterErasure, storeIdentity } from "@engram/server";

/** A path as the file system names it: its real path when it exists, else its folder's real path and its name. */
function canonical(path: string): string {
  let real: string;
  try {
    real = realpathSync.native(path);
  } catch {
    try {
      real = join(realpathSync.native(dirname(path)), basename(path));
    } catch {
      real = path;
    }
  }
  // Windows and macOS name files case-insensitively by default.
  return process.platform === "win32" || process.platform === "darwin" ? real.toLowerCase() : real;
}

/**
 * The receipt's file and its temporary sibling, after checking, before
 * anything is erased, that the receipt can be put there (findings E9.14-2 and
 * E914V-1): its folder exists and takes a new file; it is not a directory, nor
 * an existing file that cannot be written; and it is none of the files the
 * erasure depends on (`forbidden`: the log, its write-ahead log and shared
 * memory, the operator's key), compared by real path. A usage error, with
 * nothing erased.
 */
export function receiptTarget(
  io: Pick<Io, "cwd">,
  path: string,
  forbidden: readonly { what: string; path: string }[] = [],
): { file: string; temp: string } {
  const file = resolve(io.cwd, path);
  const folder = dirname(file);
  const refuse = (why: string) => new UsageError(`--receipt ${path}: ${why}; nothing was erased`);
  if (!existsSync(folder) || !statSync(folder).isDirectory())
    throw refuse(`the folder ${folder} does not exist`);
  const mine = canonical(file);
  for (const f of forbidden)
    if (canonical(f.path) === mine)
      throw refuse(`it is ${f.what}, which a receipt must not replace`);
  if (existsSync(file)) {
    if (statSync(file).isDirectory()) throw refuse("it is a directory");
    try {
      accessSync(file, constants.W_OK);
      closeSync(openSync(file, "r+"));
    } catch {
      throw refuse("it exists and cannot be written");
    }
  }
  const temp = join(folder, `.${basename(file)}.${process.pid}.tmp`);
  try {
    writeFileSync(temp, "", { flag: "wx" });
    rmSync(temp);
  } catch {
    throw refuse(`the folder ${folder} does not take a new file`);
  }
  return { file, temp };
}

/**
 * Puts the receipt in place whole: written to `temp`, then renamed over
 * `file`. When the rename fails the signed receipt stays in `temp`, and the
 * error says where (finding E914V-1).
 */
export function placeReceipt(target: { file: string; temp: string }, text: string): void {
  writeFileSync(target.temp, text);
  try {
    renameSync(target.temp, target.file);
  } catch (e) {
    throw new Error(
      `the signed receipt is in ${target.temp}: it could not be renamed to ${target.file} (${e instanceof Error ? ((e as NodeJS.ErrnoException).code ?? e.name) : "an error"}); the erasure is done, so keep that file and move it into place: under shred it holds the digest of the data key, which no later receipt can`,
    );
  }
}

/** The receipt's summary, as both commands print it: counts, hashes and ids of keys only. */
export function receiptSummary(s: ReceiptStatement): string[] {
  const p = s.predicate;
  const r = p.results;
  const lines = [
    `subject ${p.subject}, erasure ${p.erasure_mode}, policy sha256 ${p.policy_sha256}, schema version ${p.schema_version}`,
    `log ${p.log.id}: head ${p.log.head.hash} at ${p.log.head.size} entries; offboarding at ${p.log.at}, seqs ${p.log.begin_seq} to ${p.log.report_seq}`,
    `erased ${r.items_erased}, kept back ${r.kept_back}, handed over ${r.handed_over}, not handed over ${r.not_handed_over}`,
    `store: ${Object.entries(r.store)
      .map(([k, n]) => `${k.replaceAll("_", " ")} ${n}`)
      .join(
        ", ",
      )}; swept ${r.swept.deleted} deleted, ${r.swept.refused} refused; content hashes kept ${r.content_hashes_kept}`,
    `manifest: ${p.manifest.redacted} redacted, ${p.manifest.erase} erase events, root ${p.manifest.merkle_root}`,
  ];
  for (const b of p.earlier ?? [])
    lines.push(
      `earlier offboarding at ${b.at}, seqs ${b.begin_seq} to ${b.report_seq ?? "no report of its own"}: erased ${b.results.items_erased}; store: ${Object.entries(
        b.results.store,
      )
        .map(([k, n]) => `${k.replaceAll("_", " ")} ${n}`)
        .join(", ")}`,
    );
  if (p.shred !== null)
    lines.push(
      `shred: ${p.shred.state}${p.shred.keys.length > 0 ? `, ${p.shred.keys.map((k) => `version ${k.version} under operator key ${k.kek}`).join(", ")}` : ""}`,
    );
  lines.push(
    `targets: ${p.targets
      .map((t) =>
        t.kind === "log"
          ? `log (${t.backend})`
          : t.kind === "outside"
            ? `${t.name} (outside the log: ${t.files_deleted === null ? "not deleted" : `${t.files_deleted} files deleted`})`
            : `${t.name}${t.sealed ? ", sealed" : ""}${t.native_history ? ", with a history of its own" : ""}`,
      )
      .join("; ")}`,
  );
  return lines;
}

/** What the receipt cannot prove, one line each. */
const limits = (s: ReceiptStatement) => [
  "cannot prove:",
  ...s.predicate.cannot_prove.map((c) => `  ${c.target}: ${c.what}`),
];

function erasedText(
  report: DeletionReport,
  receipt: string | undefined,
  s?: ReceiptStatement,
  outside?: OutsideLog,
) {
  const e = report.erased;
  const lines = [`engram erase: ${report.reason}`];
  for (const h of report.handover)
    lines.push(`  handed over ${h.scope} to ${h.successor}: ${h.items.length} items`);
  lines.push(
    `  erased ${e.items.length} items: ${e.store_refs.length} store records deleted, ${e.left_in_store.length} left in the store, ${e.not_found_in_store.length} not found, ${e.store_failures.length} store failures; ${e.events_redacted} events redacted, ${e.explanation_rows} explanation rows removed`,
  );
  // By name: the person deletes these in the store (card GV69).
  for (const l of e.left_in_store)
    lines.push(`    left in the store: ${l.ref.key} (item ${l.items.join(", ")}): ${l.error}`);
  for (const l of e.not_found_in_store)
    lines.push(`    not found in the store: ${l.ref.key} (item ${l.items.join(", ")})`);
  if (report.shredded !== undefined)
    lines.push(`  data key versions shredded: ${report.shredded.versions.join(", ") || "none"}`);
  if (report.unfinished !== undefined)
    lines.push(`  not finished: ${report.unfinished.join(", ")}; run engram erase again (exit 1)`);
  for (const n of report.not_reached) lines.push(`  not reached: ${n}`);
  // Card TW21: the person's stores outside the log.
  if (outside !== undefined)
    lines.push(
      outside.ingest_cache_error === undefined
        ? `  ingest source cache: ${outside.ingest_cache_files} files deleted`
        : `  ingest source cache: not deleted (${outside.ingest_cache_error}); delete it by hand`,
    );
  if (receipt !== undefined && s !== undefined)
    lines.push(`receipt: written to ${receipt}, signed`, ...receiptSummary(s).map((l) => `  ${l}`));
  return `${lines.join("\n")}\n`;
}

export async function eraseCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS.erase, false);
  if (values.person === undefined)
    throw new UsageError("give --person <person:id>, the scope to erase");
  // Card GV72: a person an older log names by an id no scope has is erased by
  // that id, written as JSON writes it; the plane takes it if its log holds it.
  const person = quotedId(values.person);
  const old = person.startsWith("person:") && idProblem(person) !== null;
  if (!old && !PersonScope.safeParse(person).success)
    throw new UsageError(`--person ${person} is not a person scope (person:<id>)`);
  const roles = handovers(values.handover ?? []);
  if (values.receipt !== undefined && values.key === undefined)
    throw new UsageError("give --key <private.pem>: a receipt is signed with the operator's key");
  if (values.key !== undefined && values.receipt === undefined)
    throw new UsageError("--key signs the receipt: give --receipt <file> with it");
  let signer: ReturnType<typeof checkpointSigner> | undefined;
  if (values.key !== undefined)
    try {
      signer = checkpointSigner(readText(io, "--key", values.key));
    } catch (e) {
      if (e instanceof UsageError) throw e;
      throw new UsageError(
        `--key ${values.key} is not an Ed25519 private key in PEM: ${(e as Error).message}`,
      );
    }
  const who = {
    ...values,
    ...(values.as === undefined ? {} : { as: quotedId(values.as) }),
    ...(values.member === undefined ? {} : { member: values.member.map(quotedId) }),
  };
  const actor = buildActor(who, values.owner, "user", old ? person : undefined);
  const ws = openWorkspace({
    ...(values.db === undefined ? {} : { db: values.db }),
    ...(values.policy === undefined ? {} : { policy: values.policy }),
    ...(values.store === undefined ? {} : { store: values.store }),
    ...(values.root === undefined ? {} : { root: values.root }),
    ...(values.owner === undefined ? {} : { owner: values.owner }),
    ...(values["import-valid-from"] === undefined
      ? {}
      : { importValidFrom: values["import-valid-from"] }),
    requireStore: true,
    cwd: io.cwd,
    home: io.home,
    env: io.env,
    newId: io.newId,
    // Card GV32b: an offboarding's events name the policy's sha256, and a
    // changed policy is recorded before it, as for every plane command.
    governance: { actor: () => actor.id, now: () => io.now() },
  });
  try {
    // Checked before the log is opened and anything erased: the receipt can be put in place.
    const target =
      values.receipt === undefined
        ? undefined
        : receiptTarget(io, values.receipt, [
            ...(ws.target.backend === "sqlite"
              ? [
                  { what: "the event log", path: ws.target.path },
                  { what: "the event log's write-ahead log", path: `${ws.target.path}-wal` },
                  { what: "the event log's shared memory", path: `${ws.target.path}-shm` },
                ]
              : []),
            ...(values.key === undefined
              ? []
              : [{ what: "the operator's key", path: resolve(io.cwd, values.key) }]),
          ]);
    const { db } = ws.open(true);
    if (values.reclaim && db.dialect !== "sqlite")
      throw new UsageError(
        "--reclaim applies to a SQLite log; a Postgres log's pages are the server's",
      );
    // The sequence POST /erase runs too (the server's eraseWorkspace): the
    // chain verified and the wrapped keys' digests read before the plane
    // offboards; then the statement, signed and placed here, then the reclaim.
    let statement = undefined as ReceiptStatement | undefined;
    tell(io, db, "erase", "checking the hash chain, then erasing");
    const erasure = await eraseWorkspace(ws, actor, {
      person,
      roles,
      receipt: signer !== undefined && target !== undefined,
      reclaim: values.reclaim === true,
      now: io.now,
      verify: signatureCheck,
      place: (s) => {
        // Written whole or not at all: a temporary file renamed into place.
        placeReceipt(
          target as { file: string; temp: string },
          envelopeText(signErasureReceipt(s, signer as ReturnType<typeof checkpointSigner>)),
        );
        statement = s;
      },
    }).catch((e: unknown) => {
      // The driver's words name the database; core's say what stands.
      throw logUnavailable(e) ? new Error(logUnavailableWords(e)) : e;
    });
    const { report, reclaimed, reclaimError, receiptError, outside_log } = erasure;
    if (report.decision === "deny") {
      io.out(
        values.json
          ? `${JSON.stringify({ decision: report.decision, reason: report.reason }, null, 2)}\n`
          : `engram erase: denied: ${report.reason}; nothing was erased\n`,
      );
      return 1;
    }
    if (values.json) {
      // The events by seq, rule and decision: their bodies stay in the log.
      io.out(
        `${JSON.stringify({ ...shownReport(report, outside_log), receipt: receiptError === undefined ? (values.receipt ?? null) : null, ...(receiptError === undefined ? {} : { receipt_error: receiptError }), ...(outside_log === undefined ? {} : { outside_log }), ...(reclaimed === undefined ? {} : { reclaimed }), ...(reclaimError === undefined ? {} : { reclaim_error: reclaimError }) }, null, 2)}\n`,
      );
    } else
      io.out(
        `${erasedText(report, values.receipt, statement, outside_log)}${
          receiptError === undefined
            ? ""
            : `receipt: not written (${receiptError}); the erasure and this report stand, and the receipt of another engram erase of ${person} names this offboarding\n`
        }${
          reclaimError !== undefined
            ? `the log was not reclaimed (${reclaimError}): the erasure${statement === undefined ? "" : " and its receipt"} stand, and verify-receipt answers unchecked at the log's bytes until it is; reclaim it when no other connection holds it\n`
            : reclaimed === undefined
              ? ""
              : reclaimed.truncated
                ? "log reclaimed: secure_delete, VACUUM and a truncating checkpoint\n"
                : "log reclaimed, but another connection kept the write-ahead log from being truncated: verify-receipt answers unchecked at the log's bytes until a truncating checkpoint runs with no other connection\n"
        }`,
      );
    // Card TW21's review: a person's cache the erasure could not delete fails the command.
    // Card GV69: and so does what the store failed to erase, sweep or put back.
    return report.unfinished === undefined &&
      reclaimError === undefined &&
      receiptError === undefined &&
      outside_log?.ingest_cache_error === undefined
      ? 0
      : 1;
  } finally {
    ws.close();
  }
}

/** A checkpoint kept outside the log (log checkpoint --out), as `log verify --checkpoint` reads it. */
function heldCheckpoint(io: Io, path: string): Checkpoint {
  const text = readText(io, "--checkpoint", path);
  try {
    const c = JSON.parse(text) as Checkpoint;
    if (typeof c.note !== "string") throw new Error("no note");
    return { note: c.note, key: c.key ?? null, signature: c.signature ?? null };
  } catch {
    throw new UsageError(
      `--checkpoint ${path} is not a checkpoint engram log checkpoint --out wrote`,
    );
  }
}

const STATUS = { ok: "ok", fail: "fail", unchecked: "unchecked" } as const;

/** The verification as `engram verify-receipt` prints it without --json. */
export function verificationText(v: ReceiptVerification): string {
  const lines = [`engram verify-receipt: ${v.verdict}`];
  for (const c of v.checks)
    lines.push(
      `  ${STATUS[c.status].padEnd(9)}  ${c.name}${c.detail === undefined ? "" : `: ${c.detail}`}`,
    );
  if (v.statement !== null) lines.push(...receiptSummary(v.statement), ...limits(v.statement));
  for (const n of v.notes) lines.push(`note: ${n}`);
  return `${lines.join("\n")}\n`;
}

export async function verifyReceiptCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS["verify-receipt"], false);
  if (values.receipt === undefined) throw new UsageError("give --receipt <file>");
  let envelope: unknown;
  const text = readText(io, "--receipt", values.receipt);
  try {
    envelope = JSON.parse(text);
  } catch {
    throw new UsageError(`--receipt ${values.receipt} is not JSON`);
  }
  const trusted = (values.key ?? []).map((k) => {
    try {
      return publicKeyText(readText(io, "--key", k));
    } catch (e) {
      if (e instanceof UsageError) throw e;
      throw new UsageError(`--key ${k} is not an Ed25519 PEM key: ${(e as Error).message}`);
    }
  });
  const held = (values.checkpoint ?? []).map((c) => heldCheckpoint(io, c));
  const policy = loadPolicy(values.policy, io.cwd);
  const stores: ReceiptStore[] = [];
  if (values.store !== undefined || values.root !== undefined) {
    const kind = values.store ?? "files";
    if (values.root === undefined) throw new UsageError(`the ${kind} store needs --root`);
    if (values.owner === undefined) throw new UsageError(`the ${kind} store needs --owner <id>`);
    const root = resolve(io.cwd, values.root);
    if (!existsSync(root))
      stores.push({
        name: kind,
        problem: "the store root given does not exist, so it is not reread",
      });
    else {
      let adapter: Adapter | undefined;
      try {
        adapter = openStore({ store: kind, root, owner: values.owner, readOnlyStore: true }, (p) =>
          resolve(io.cwd, p),
        ).adapter;
      } catch (e) {
        // A bad --store name is the flag's error; a root that does not open is unchecked.
        if (e instanceof UsageError && /--store/.test(e.message)) throw e;
      }
      const identity = storeIdentity(kind, root);
      stores.push(
        adapter === undefined
          ? { name: kind, problem: `the store root given does not open as a ${kind} store` }
          : { name: kind, adapter, ...(identity === undefined ? {} : { identity }) },
      );
    }
  }
  const target = dbTarget(values.db, io);
  const state = inspectLog(target);
  if (state.state === "absent") throw new Error(`no event log at ${target.label}`);
  const refusal = logRefusal(target, state);
  if (refusal !== undefined) throw new Error(refusal);
  // A SQLite log's own bytes, read before the log is opened: where a copy of a
  // shredded wrapped key would lie. A Postgres log's pages are the server's.
  const bytes =
    target.backend === "sqlite"
      ? [
          { name: "db-file", path: target.path },
          { name: "db-wal", path: `${target.path}-wal` },
        ]
          .filter((f) => existsSync(f.path))
          .map((f) => ({ name: f.name, bytes: new Uint8Array(readFileSync(f.path)) }))
      : [];
  // Read only: neither a journal mode nor the last connection's checkpoint
  // may change the bytes this verification read (finding E9.14-7).
  const db =
    target.backend === "sqlite" ? openSqlite(target.path, { readOnly: true }) : openDb(target);
  if (db.dialect === "postgres") db.exec("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY");
  try {
    // The operator key (card OKP), as the shared opener loads it: when the
    // variable names one and the log holds a wrapped key or the policy shreds.
    const keyPath = operatorKeyPath(undefined, io.env, io.cwd);
    let keyProvider: KeyProvider | undefined;
    if (keyPath !== undefined && (holdsWrappedKeys(db) || shredding(policy))) {
      try {
        keyProvider = loadOperatorKey(
          keyPath,
          target.backend === "sqlite" && target.path !== MEMORY_DB ? { logPath: target.path } : {},
        );
      } catch (e) {
        if (e instanceof OperatorKeyFileError) throw new UsageError(e.message);
        throw e;
      }
      try {
        checkLiveOperatorKey(db, keyProvider.kek);
      } catch (e) {
        throw new Error(
          `${(e as Error).message}; ${OPERATOR_KEY_ENV} names ${keyPath}, which holds ${keyProvider.kek}`,
        );
      }
    }
    // The store as the opener opens it under shred (or with the key named):
    // in its sealing wrapper, on this read-only handle, which opens what was
    // sealed when the key is loaded; read only, so nothing is sealed here.
    if (keyProvider !== undefined) useSealing(db, keyProvider, false);
    const reread =
      shredding(policy) || keyPath !== undefined
        ? stores.map((s) => {
            const wrap = s.adapter === undefined ? undefined : sealingWrapperOf(s.name);
            return wrap === undefined || s.adapter === undefined
              ? s
              : { ...s, adapter: wrap(s.adapter, db) };
          })
        : stores;
    tell(io, db, "verify-receipt", "checking the hash chain, then the receipt against the log");
    const v = await verifyErasureReceipt(db, envelope, {
      ...(keyProvider === undefined ? {} : { keyProvider }),
      policy,
      trusted,
      verify: signatureCheck,
      stores: reread,
      ...(held.length === 0 ? {} : { held }),
      ...(bytes.length === 0 ? {} : { bytes }),
    });
    io.out(values.json ? `${JSON.stringify(v, null, 2)}\n` : verificationText(v));
    return RECEIPT_EXIT[v.verdict];
  } finally {
    db.close();
  }
}
