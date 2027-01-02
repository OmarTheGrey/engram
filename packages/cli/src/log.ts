// `engram log verify` and `engram log checkpoint` (card E1.6, ADR 0038): the
// event log's hash chain, read and anchored on this machine; from chain
// version 2 (card E1.9) it holds each served event's attestation too. Neither goes
// through the client: the chain is the log's own tables, and a server named
// by --server is not asked (a verifier trusts no one's answer about the log
// it checks). The verdicts and exit codes are core's (log/verify.ts): 0 OK,
// 1 FAILED, 3 UNSIGNED; 2 is bad usage, as for every command.
//
// Key custody is the operator's: --key names a PEM file they hold. A
// checkpoint signed with it proves the holder of the key saw that head, not
// that the log is true; a checkpoint kept outside the log (--out, then
// --checkpoint) is what detects a rewrite by someone with database access,
// and pinning the public key (verify --key) is what stops a rewriter signing
// a new history with a key of their own. OK needs both a pinned key and a
// checkpoint kept outside the log (--checkpoint), signed under it, covering
// the whole chain (review fix pass, E1.6-4, narrowed by card E1.6c): a
// checkpoint stored in the log does not count, since anyone with database
// access can cut the tail back to one, drop the later ones and reset the
// head row (finding RDV-2). Without a checkpoint held outside the database,
// anyone with database access can cut the tail or rewrite the whole chain,
// and the verdict is then UNSIGNED, never OK (E1.6-7); the events after the
// latest checkpoint kept outside are as unprotected. `log checkpoint` signs
// only after everything verifies under the signer's own key and the held
// checkpoints given (E1.6-2).
import { createHash } from "node:crypto";
import {
  closeSync,
  existsSync,
  fsyncSync,
  linkSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import {
  type ChainCutsReport,
  type ChainReport,
  type Checkpoint,
  CUT_LIMITS,
  type CutFile,
  type CutLimits,
  CutRefused,
  type CutResult,
  type CutRun,
  checkLiveOperatorKey,
  type Db,
  fillTimeline,
  holdsWrappedKeys,
  type KeyProvider,
  openSqlite,
  PROJECTION_EXIT,
  type ProjectionReport,
  type RebuildReport,
  rebuild,
  rollupReads,
  SAVED_WITH_LAST,
  sealingProvider,
  sealSegment,
  shredding,
  snapshotRows,
  useSealing,
  VERDICT_EXIT,
  verifyChain,
  verifyProjection,
  verifyWithCuts,
  walkChain,
  writeCheckpoint,
} from "@engram/core";
import {
  keepLogChain,
  loadOperatorKey,
  MEMORY_DB,
  OPERATOR_KEY_ENV,
  OperatorKeyFileError,
  openWorkspace,
  operatorKeyPath,
} from "@engram/server";
import { parse } from "./commands.ts";
import { OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import { dbTarget, inspectLog, logRefusal, openDb, openLog, UsageError } from "./setup.ts";
import { checkpointSigner, publicKeyText, signatureCheck } from "./signing.ts";
import { tell } from "./telling.ts";

const readText = (io: Io, flag: string, path: string) => {
  try {
    return readFileSync(resolve(io.cwd, path), "utf8");
  } catch {
    throw new UsageError(`${flag} ${path} is not a readable file`);
  }
};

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

/** The operator's public key, pinned, from --key. */
function pinnedKey(io: Io, key: string): string {
  try {
    return publicKeyText(readText(io, "--key", key));
  } catch (e) {
    if (e instanceof UsageError) throw e;
    throw new UsageError(`--key ${key} is not an Ed25519 PEM key: ${(e as Error).message}`);
  }
}

function report(r: ChainReport): string {
  const lines = [`engram log verify: ${r.verdict}`];
  for (const c of r.checks)
    lines.push(`  ${c.ok ? "ok  " : "fail"}  ${c.name}${c.ok ? "" : `: ${c.detail}`}`);
  if (r.first_break)
    lines.push(
      `first broken link: ${r.first_break.check}${r.first_break.pos === null ? "" : `, chain position ${r.first_break.pos}`}${r.first_break.seq === null ? "" : `, event seq ${r.first_break.seq}`}`,
    );
  const c = r.counts;
  lines.push(
    `log ${r.log ?? "(none)"}: ${c.entries} chain entries, ${c.events} events chained, ${c.unchained} unchained, ${c.erased} erased, ${c.manifests} manifests, ${c.checkpoints} checkpoints`,
  );
  // What the chain covers beyond the event bodies (card E1.9): from version 2,
  // each served event's attestation.
  lines.push(
    `chain version ${r.version ?? "(none)"}: ${c.attested} attestations chained, ${c.attestations_uncovered} not covered`,
  );
  // Card GV18: the cuts, only on a log that was cut, so a log never cut prints as before.
  if (c.rollups > 0 || c.seals > 0)
    lines.push(
      `cuts: ${c.rollups} rollups (${c.rolled_up} read events rolled up), ${c.seals} segments sealed`,
    );
  if (r.head) lines.push(`head ${r.head.hash} root ${r.head.root} size ${r.head.size}`);
  for (const n of r.notes) lines.push(`note: ${n}`);
  return `${lines.join("\n")}\n`;
}

function projectionText(r: ProjectionReport): string {
  const lines = [`engram log verify --projection: ${r.verdict}`];
  lines.push(
    `  rows compared: ${Object.entries(r.rows)
      .map(([t, n]) => `${t} ${n}`)
      .join(", ")}`,
  );
  if (r.first)
    lines.push(
      `first difference: ${r.first.row}, ${r.first.column}: stored ${r.first.stored}, rebuilt from the events ${r.first.rebuilt}`,
    );
  for (const n of r.notes) lines.push(`note: ${n}`);
  return `${lines.join("\n")}\n`;
}

/**
 * --projection (review of card GV3, finding 5): the projection rebuilt from
 * the events into a temporary copy in memory (card GV49: no file of it) and
 * compared with the stored one in one read-only snapshot of the log,
 * holding no write lock (card GV49's fix pass), read
 * only. The operator key, when the variable names one and the log holds a
 * wrapped key, opens its digest key, so keyed digests are checked too.
 */
function verifyProjectionCommand(db: Db, io: Io, json: boolean): number {
  const keyPath = operatorKeyPath(undefined, io.env, io.cwd);
  if (keyPath !== undefined && holdsWrappedKeys(db)) {
    let provider: KeyProvider;
    try {
      provider = loadOperatorKey(keyPath, {});
    } catch (e) {
      if (e instanceof OperatorKeyFileError) throw new UsageError(e.message);
      throw e;
    }
    try {
      checkLiveOperatorKey(db, provider.kek);
    } catch (e) {
      throw new Error(
        `${(e as Error).message}; ${OPERATOR_KEY_ENV} names ${keyPath}, which holds ${provider.kek}`,
      );
    }
    useSealing(db, provider, false);
  }
  tell(io, db, "log verify --projection", "rebuilding the projection from the events to compare");
  const r = verifyProjection(db);
  io.out(json ? `${JSON.stringify(r, null, 2)}\n` : projectionText(r));
  return PROJECTION_EXIT[r.verdict];
}

async function verifyCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS["log verify"], false);
  if ((values.segment ?? []).length > 0) {
    if (values.projection === true)
      throw new UsageError("--projection checks the projection; it takes no --segment");
    return verifyWithSegments(
      values,
      io,
      values.key === undefined ? undefined : pinnedKey(io, values.key),
      (values.checkpoint ?? []).map((p) => heldCheckpoint(io, p)),
    );
  }
  const target = dbTarget(values.db, io);
  const state = inspectLog(target);
  if (state.state === "absent") throw new Error(`no event log at ${target.label}`);
  const refusal = logRefusal(target, state);
  if (refusal !== undefined) throw new Error(refusal);
  if (values.projection === true) {
    if (values.key !== undefined || (values.checkpoint ?? []).length > 0)
      throw new UsageError(
        "--projection checks the projection, not the chain: it takes no --key or --checkpoint",
      );
    // Read only: the copy is rebuilt in memory; nothing of the log is written.
    const db =
      target.backend === "sqlite" && target.path !== MEMORY_DB
        ? openSqlite(target.path, { readOnly: true })
        : openDb(target);
    try {
      return verifyProjectionCommand(db, io, values.json === true);
    } finally {
      db.close();
    }
  }
  const pin = values.key === undefined ? undefined : pinnedKey(io, values.key);
  const held = (values.checkpoint ?? []).map((p) => heldCheckpoint(io, p));
  // Read only: no migration, no chain begun, nothing written.
  const db = openDb(target);
  try {
    tell(io, db, "log verify", "checking the hash chain");
    const r = verifyChain(db, {
      verify: signatureCheck,
      held,
      ...(pin === undefined ? {} : { pin }),
    });
    io.out(values.json ? `${JSON.stringify(r, null, 2)}\n` : report(r));
    return VERDICT_EXIT[r.verdict];
  } finally {
    db.close();
  }
}

async function checkpointCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS["log checkpoint"], false);
  const target = dbTarget(values.db, io);
  let signer: ReturnType<typeof checkpointSigner> | undefined;
  if (values.key !== undefined) {
    try {
      signer = checkpointSigner(readText(io, "--key", values.key));
    } catch (e) {
      if (e instanceof UsageError) throw e;
      throw new UsageError(
        `--key ${values.key} is not an Ed25519 private key in PEM: ${(e as Error).message}`,
      );
    }
  }
  const held = (values.checkpoint ?? []).map((p) => heldCheckpoint(io, p));
  const log = openLog(target, true);
  try {
    keepLogChain(log.db);
    tell(io, log.db, "log checkpoint", "checking the hash chain before it is signed");
    // Nothing is signed unless the whole log verifies first: the chain, every
    // stored checkpoint, every held one, and, when signing, every signature
    // under the signer's own key, pinned (review fix pass, E1.6-2).
    const cp = writeCheckpoint(log.db, io.now(), signer, {
      verify: signatureCheck,
      held,
      ...(signer === undefined ? {} : { pin: signer.key }),
    });
    const kept = { note: cp.note, key: cp.key, signature: cp.signature };
    if (values.out !== undefined)
      writeFileSync(resolve(io.cwd, values.out), `${JSON.stringify(kept, null, 2)}\n`);
    if (values.json) io.out(`${JSON.stringify(cp, null, 2)}\n`);
    else
      io.out(
        `engram log checkpoint: checkpoint ${cp.n} of ${target.label} at size ${cp.size}, ${cp.signature ? "signed" : "unsigned (no --key)"}${values.out === undefined ? "" : `, kept in ${values.out}`}\n${cp.note}`,
      );
    return 0;
  } finally {
    log.db.close();
  }
}

/**
 * A cut file for --segment: a usage error when it cannot be read, and its
 * bytes read when the verifier comes to it, so many files are never in memory
 * at once (card GV68).
 */
function cutFile(io: Io, path: string): CutFile {
  const file = resolve(io.cwd, path);
  const unreadable = () => new UsageError(`--segment ${path} is not a readable file`);
  try {
    if (!statSync(file).isFile()) throw unreadable();
    closeSync(openSync(file, "r"));
  } catch {
    throw unreadable();
  }
  return {
    name: path,
    get bytes() {
      try {
        return readFileSync(file);
      } catch {
        throw unreadable();
      }
    },
  };
}

function cutsText(r: ChainCutsReport): string {
  const lines = [report(r).trimEnd()];
  for (const f of r.segments.files)
    lines.push(
      `segment file ${f.file}: ${f.ok ? "ok" : `FAILED at ${f.check}: ${f.detail}`}${f.kind === null ? "" : ` (${f.kind} ${f.n}, ${f.events} ${f.kind === "rollup" ? "read events" : "events"}, size ${f.size}, ${f.signed ? "signed under the pinned key" : "no signature that counts"}, ${f.codec})`}`,
    );
  return `${lines.join("\n")}\n`;
}

/**
 * --segment (card GV18): cut files checked beside the chain, or alone when
 * there is no log at the target.
 */
async function verifyWithSegments(
  values: Record<string, unknown>,
  io: Io,
  pin: string | undefined,
  held: Checkpoint[],
): Promise<number> {
  const files = ((values.segment as string[] | undefined) ?? []).map((p) => cutFile(io, p));
  const options = { verify: signatureCheck, held, ...(pin === undefined ? {} : { pin }) };
  const target = dbTarget(values.db as string | undefined, io);
  const state = inspectLog(target);
  let r: ChainCutsReport;
  if (state.state === "absent") r = verifyWithCuts(undefined, files, options);
  else {
    const refusal = logRefusal(target, state);
    if (refusal !== undefined) throw new Error(refusal);
    const db = openDb(target);
    try {
      tell(io, db, "log verify", "checking the hash chain and the cut files");
      r = verifyWithCuts(db, files, options);
    } finally {
      db.close();
    }
  }
  io.out(values.json ? `${JSON.stringify(r, null, 2)}\n` : cutsText(r));
  return VERDICT_EXIT[r.verdict];
}

/** The operator's private key for a cut: required, since a cut's checkpoint is always signed. */
function cutSigner(io: Io, key: string | undefined, command: string) {
  if (key === undefined)
    throw new UsageError(
      `engram log ${command} needs --key <private.pem>: a cut is sealed by a signed checkpoint`,
    );
  try {
    return checkpointSigner(readText(io, "--key", key));
  } catch (e) {
    if (e instanceof UsageError) throw e;
    throw new UsageError(
      `--key ${key} is not an Ed25519 private key in PEM: ${(e as Error).message}`,
    );
  }
}

/** The folder a cut's file goes to: an existing folder, the file a new one in it. */
function cutFolder(io: Io, out: string | undefined, command: string): string {
  if (out === undefined)
    throw new UsageError(`engram log ${command} needs --out <folder>, where its file is written`);
  const folder = resolve(io.cwd, out);
  try {
    if (!statSync(folder).isDirectory()) throw new Error("not a folder");
  } catch {
    throw new UsageError(`--out ${out} is not an existing folder`);
  }
  return folder;
}

/**
 * A cut's file (GV18's review): written, synced, as a temporary file inside
 * the cut's transaction and renamed to its name only after the commit, so a
 * commit that fails leaves no file under the name the next cut (which takes
 * the same number) writes. A name already taken in the folder is refused by
 * name, and the cut rolled back. `remove` is node's rmSync but in a test,
 * which makes the temporary name's removal fail (GV18's third review).
 *
 * Card GV68's review: a write may put fewer bytes than it was given and say
 * so only in what it returns, and a rollup's rows leave the log in the same
 * transaction, so the whole file is written, then read back from the disk and
 * its sha256 compared before the cut may commit. `put` is node's writeSync but
 * in a test.
 */
export function cutWriter(
  folder: string,
  remove: (path: string) => void = (path) => rmSync(path, { force: true }),
  put: (fd: number, bytes: Uint8Array, at: number) => number = (fd, bytes, at) =>
    writeSync(fd, bytes, at, bytes.length - at),
) {
  let pending: { tmp: string; path: string } | undefined;
  return {
    write(name: string, bytes: Uint8Array) {
      const path = join(folder, name);
      if (existsSync(path))
        throw new Error(
          `${path} exists already: a cut of this number has a file in --out (a log restored from a backup, or another log's cut); nothing is cut, give another --out`,
        );
      const tmp = join(folder, `.${name}.${process.pid}.partial`);
      const fd = openSync(tmp, "wx");
      // From here a throw rolls the cut back, and abort() takes the file away.
      pending = { tmp, path };
      try {
        for (let at = 0; at < bytes.length; ) {
          const n = put(fd, bytes, at);
          if (n <= 0) throw new Error(`${tmp} took ${at} of ${bytes.length} bytes; nothing is cut`);
          at += n;
        }
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
      if (sha256(readFileSync(tmp)) !== sha256(bytes))
        throw new Error(
          `${tmp} does not read back as it was written (${statSync(tmp).size} of ${bytes.length} bytes, or other bytes): the disk is full or failing; nothing is cut`,
        );
    },
    /**
     * After the commit: the file under its name, never over a file another
     * process put there meanwhile (GV18's second review: on Windows a rename
     * replaces its target, so a check before it races). A hard link fails on
     * an existing name in one step; a file system without hard links falls
     * back to a rename after a check. Returns a line for the operator when
     * the file is under its name but its temporary name could not be removed
     * (GV18's third review: EBUSY under an antivirus scan on Windows), so the
     * commit, already made, is never reported as a failure.
     */
    commit(): string | undefined {
      if (pending === undefined) return undefined;
      const { tmp, path } = pending;
      pending = undefined;
      const kept = (why: string) =>
        new CutFileKept(
          tmp,
          `the cut is committed but its file could not be put under its name: ${tmp} holds it; rename it to ${path} (${why})`,
        );
      try {
        linkSync(tmp, path);
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        if (code === "EEXIST") throw kept(`${path} exists already`);
        if (code !== "EPERM" && code !== "ENOTSUP" && code !== "ENOSYS" && code !== "EXDEV")
          throw kept((e as Error).message);
        if (existsSync(path)) throw kept(`${path} exists already`);
        try {
          renameSync(tmp, path);
        } catch (r) {
          throw kept((r as Error).message);
        }
        return undefined;
      }
      try {
        remove(tmp);
      } catch (e) {
        return `the cut's file is under ${path}, but its temporary name ${tmp} could not be removed (${(e as Error).message}): delete ${tmp}, the same bytes`;
      }
      return undefined;
    },
    /** After a rollback: the temporary file removed. */
    abort() {
      if (pending !== undefined) remove(pending.tmp);
      pending = undefined;
    },
  };
}

/** A committed cut whose file is still under its temporary name `tmp`. */
class CutFileKept extends Error {
  readonly tmp: string;
  constructor(tmp: string, message: string) {
    super(message);
    this.tmp = tmp;
  }
}

/**
 * The cut files a crash left under their temporary names in `folder` (GV18's
 * second review): a crash between a cut's commit and the rename to its name,
 * or before a cut's rollback removed it. Each named with what to do; the
 * file's own verification tells which, so nothing here guesses. GV18's third
 * review: where the final name holds a file too (a crash between the link
 * and the removal, on POSIX), the line says so rather than asking for a
 * rename onto it; and a temporary name of a process still running other than
 * `self` may be a cut in progress (two logs sharing one --out folder), said so.
 */
export function leftoverCuts(folder: string, self: number = process.pid): string[] {
  return readdirSync(folder).flatMap((f) => {
    const m = /^\.(.+)\.(\d+)\.partial$/.exec(f);
    if (m === null) return [];
    const tmp = join(folder, f);
    const name = join(folder, m[1] as string);
    const pid = Number(m[2]);
    const check = `engram log verify --segment ${tmp} tells whether the log holds that cut`;
    const what = existsSync(name)
      ? `${name} holds a file too: ${check}, and the same check on ${name} whether that file is it; keep the cut under ${name} and delete the other`
      : `${check}: if so, rename it to ${name}, else delete it`;
    if (pid !== self && running(pid))
      return [
        `${tmp} may be a cut in progress by process ${pid} (another log writing to this --out folder); leave it while that process runs, and if it is still there after: ${what}`,
      ];
    return [`${tmp} is a cut's file left under its temporary name by a crash; ${what}`];
  });
}

/** Whether a process of this id runs now (signal 0 checks without sending). */
function running(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}
/** The reads a rollup kept live, by why, between `open` and `close`; empty when it kept none. */
function keptText(k: CutResult["kept"], open: string, close: string): string {
  const parts = [
    k.asks > 0 ? `${k.asks} ${k.asks === 1 ? "ask" : "asks"} of a twin` : "",
    k.granted > 0 ? `${k.granted} ${k.granted === 1 ? "read" : "reads"} through a grant` : "",
    k.named > 0
      ? `${k.named} ${k.named === 1 ? "read" : "reads"} whose reason names more than counts (an export, a scope listing, a validity time, a by-id target, an agent's act)`
      : "",
  ].filter((p) => p !== "");
  return parts.length === 0 ? "" : `${open}${parts.join(", ")}${close}`;
}

/** The file's size before compression and the ratio, as the operator reads them (GV18's review). */
function ratioText(r: CutResult): string {
  const ratio = r.bytes === 0 ? 0 : r.raw_bytes / r.bytes;
  return `from ${r.raw_bytes} bytes of JSON, ${ratio.toFixed(1)} to 1`;
}

/** What one cut did, less its command's name and its checkpoint's note. */
function cutLine(r: CutResult, label?: string): string {
  const of = label === undefined ? "" : ` of ${label}`;
  const what =
    r.kind === "rollup"
      ? `rollup ${r.n}${of}: ${r.events} read events and ${r.explanations} explanation rows of seqs ${r.from} to ${r.through} moved${keptText(r.kept, ", ", " kept live")}`
      : `segment ${r.n}${of}: chain positions ${r.from} to ${r.through}, ${r.events} events`;
  // Card GV19: the projection saved with the cut, which an open or a rebuild
  // loads, or why none was (its review: a projection that differs from the
  // events is never saved).
  const s = r.snapshot;
  const snapshot =
    s === null
      ? r.snapshot_skipped === null || r.snapshot_skipped === SAVED_WITH_LAST
        ? ""
        : `; no projection snapshot saved: ${r.snapshot_skipped}`
      : `; projection snapshot ${s.n} saved (${s.items} items through seq ${s.seq}, ${s.bytes} bytes ${s.codec}), checked against the events, its digest in the boundary`;
  return `${what}; file ${r.file} (${r.bytes} bytes, ${r.codec}, ${ratioText(r)}, sha256 ${r.sha256}), sealed by checkpoint ${r.checkpoint?.n} at size ${r.checkpoint?.size}, signed${snapshot}`;
}

/** A run's cuts as the operator reads them: one as before card GV68, several as a total, each file and the last checkpoint. */
function cutText(command: string, r: CutRun, label: string): string {
  if (r.n === null)
    return r.kind === "rollup"
      ? `engram log rollup: nothing to roll up in seqs ${r.from} to ${r.through} of ${label}${keptText(r.kept, " (", " are kept live)")}; nothing written\n`
      : `engram log seal: nothing follows the last segment of ${label}; nothing written\n`;
  const note = r.checkpoint?.note ?? "";
  if (r.cuts.length === 1) return `engram log ${command}: ${cutLine(r, label)}\n${note}`;
  const total =
    r.kind === "rollup"
      ? `${r.events} read events and ${r.explanations} explanation rows of seqs ${r.from} to ${r.through} of ${label} moved into ${r.cuts.length} files${keptText(r.kept, ", ", " kept live")}`
      : `chain positions ${r.from} to ${r.through} of ${label}, ${r.events} events, copied into ${r.cuts.length} files`;
  return [
    `engram log ${command}: ${total} (${r.bytes} bytes, ${ratioText(r)}), each sealed by its own checkpoint`,
    ...r.cuts.map((c) => `  ${cutLine(c)}`),
    note,
  ].join("\n");
}

/** --entries: a smaller file than the default bound (card GV68). */
function cutLimit(given: unknown): Partial<CutLimits> | undefined {
  if (given === undefined) return undefined;
  const events = Number(given);
  if (!Number.isSafeInteger(events) || events < 2 || events > CUT_LIMITS.events)
    throw new UsageError(
      `--entries ${String(given)} is not a whole number from 2 to ${CUT_LIMITS.events}`,
    );
  return { events };
}

/** `engram log rollup` and `engram log seal` (cards GV18 and GV68). */
async function cutCommand(command: "rollup" | "seal", args: string[], io: Io): Promise<number> {
  const values = (
    command === "rollup"
      ? parse(args, OPTIONS["log rollup"], false)
      : parse(args, OPTIONS["log seal"], false)
  ).values as Record<string, unknown>;
  const signer = cutSigner(io, values.key as string | undefined, command);
  const folder = cutFolder(io, values.out as string | undefined, command);
  const held = ((values.checkpoint as string[] | undefined) ?? []).map((p) =>
    heldCheckpoint(io, p),
  );
  let through: number | undefined;
  if (values.through !== undefined) {
    through = Number(values.through);
    if (!Number.isSafeInteger(through) || through < 0)
      throw new UsageError(`--through ${String(values.through)} is not a seq`);
  }
  const limits = cutLimit(values.entries);
  const ws = openWorkspace({
    ...(values.db === undefined ? {} : { db: values.db as string }),
    ...(values.policy === undefined ? {} : { policy: values.policy as string }),
    cwd: io.cwd,
    home: io.home,
    env: io.env,
    newId: io.newId,
  });
  const { db } = ws.open(true);
  try {
    // Under shred the seal seals provenance in its file with the scope's key.
    const provider = ws.deps.keyProvider;
    if (provider !== undefined && sealingProvider(db) === undefined)
      useSealing(db, provider, shredding(ws.policy));
    tell(io, db, `log ${command}`, "checking the hash chain, then cutting the log");
    const writer = cutWriter(folder);
    for (const line of leftoverCuts(folder)) io.err(`engram log ${command}: ${line}\n`);
    const made: CutResult[] = [];
    const options = {
      at: io.now(),
      signer,
      verify: signatureCheck,
      held,
      ...(limits === undefined ? {} : { limits }),
      write: (name: string, bytes: Uint8Array) => writer.write(name, bytes),
      // Each file reaches its name once its own transaction has committed, so
      // a run stopped later leaves the files before it under theirs.
      // Each is said as it commits, when more than one is made: a long run is
      // followed, and one that is killed has named what it left.
      committed: (cut: CutResult) => {
        try {
          const note = writer.commit();
          made.push(cut);
          if (note !== undefined) io.err(`engram log ${command}: ${note}\n`);
        } catch (e) {
          made.push(e instanceof CutFileKept ? { ...cut, file: basename(e.tmp) } : cut);
          throw e;
        }
        if (made.length > 1 || cut.snapshot_skipped === SAVED_WITH_LAST)
          io.err(`engram log ${command}: ${cutLine(cut)}\n`);
      },
    };
    let r: CutRun;
    try {
      r =
        command === "rollup"
          ? rollupReads(db, { ...options, ...(through === undefined ? {} : { through }) })
          : sealSegment(db, { ...options, policy: ws.policy });
    } catch (e) {
      writer.abort();
      const refused = e instanceof CutRefused;
      if (made.length > 0) {
        io.err(
          `engram log ${command}: stopped after ${made.length === 1 ? "1 file" : `${made.length} files`}, each its own cut of the log, which stand: ${made.map((c) => c.file).join(", ")}; the next run goes on after them\n`,
        );
        if (values.json)
          io.out(
            `${JSON.stringify({ kind: command, error: (e as Error).message, ...(refused ? { rule: e.rule } : {}), cuts: made }, null, 2)}\n`,
          );
      }
      if (refused) {
        io.err(`engram log ${command}: refused (${e.rule}): ${e.message}\n`);
        return 1;
      }
      throw e;
    }
    io.out(values.json ? `${JSON.stringify(r, null, 2)}\n` : cutText(command, r, ws.target.label));
    return 0;
  } finally {
    db.close();
  }
}

/** A rebuild's report as the operator reads it (card GV19). */
function rebuildText(r: RebuildReport, label: string, walked: boolean): string {
  const from =
    r.snapshot === null
      ? `from every event (${r.replayed})`
      : `from snapshot ${r.snapshot.n} (${r.snapshot.cut} ${r.snapshot.cut_n}, through seq ${r.snapshot.seq}) and the ${r.replayed} ${r.replayed === 1 ? "event" : "events"} after it`;
  const lines = [
    `engram log rebuild: the projection of ${label} rebuilt in place ${from}; generation ${r.generation ?? "none (an empty log)"}`,
  ];
  for (const x of r.refused) lines.push(`  refused: snapshot ${x.n} (${x.check}): ${x.detail}`);
  if (r.snapshot !== null)
    lines.push(
      walked
        ? "  the chain was walked whole and the snapshot's root recomputed"
        : "  --fast: the snapshot's boundary, anchor, checkpoint and the entries after it were checked; the chain before it was not walked",
    );
  return `${lines.join("\n")}\n`;
}

/**
 * `engram log rebuild` (card GV19, closing card GV52's row 41): the
 * projection rebuilt in place, under the log's lock, from the latest
 * snapshot the chain vouches for and the events after it, or with --full
 * from every event. Without --fast the chain is walked whole first, so a
 * snapshot loads only when its root recomputes too. The repair of what
 * `engram log verify --projection` names; the reach epoch's generation
 * moves, so every handle's principal snapshots meet it.
 */
async function rebuildCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS["log rebuild"], false);
  if (values.full === true && values.fast === true)
    throw new UsageError("--full replays every event and loads no snapshot: it takes no --fast");
  const ws = openWorkspace({
    ...(values.db === undefined ? {} : { db: values.db }),
    ...(values.policy === undefined ? {} : { policy: values.policy }),
    cwd: io.cwd,
    home: io.home,
    env: io.env,
    newId: io.newId,
    // Opened as it is: this command's rebuild is the only one it makes, so
    // the chain walk it promises covers every snapshot it loads.
    projectionAtOpen: false,
  });
  const { db } = ws.open(true);
  try {
    const snapshots = values.full !== true;
    tell(io, db, "log rebuild", "rebuilding the projection from the log");
    const walk = snapshots && values.fast !== true && snapshotRows(db).length > 0;
    const r = rebuild(db, { snapshots, ...(walk ? { chain: walkChain(db) } : {}) });
    try {
      fillTimeline(db, { alone: true, timer: () => performance.now() });
    } catch {
      // Card GV59d4: the rebuild stands; whoever opens the log next fills them,
      // and a page of the log is as right and slower until then.
    }
    io.out(
      values.json === true
        ? `${JSON.stringify({ ...r, walked: walk }, null, 2)}\n`
        : rebuildText(r, ws.target.label, walk),
    );
    return 0;
  } finally {
    db.close();
  }
}

export async function logCommand(args: string[], io: Io): Promise<number> {
  const [sub, ...rest] = args;
  if (sub === "verify") return verifyCommand(rest, io);
  if (sub === "checkpoint") return checkpointCommand(rest, io);
  if (sub === "rollup" || sub === "seal") return cutCommand(sub, rest, io);
  if (sub === "rebuild") return rebuildCommand(rest, io);
  throw new UsageError(
    `engram log takes verify, checkpoint, rollup, seal or rebuild, not ${JSON.stringify(sub ?? "")}`,
  );
}
