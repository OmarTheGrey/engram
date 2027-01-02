// What the two cuts of the log share (cards GV18 and GV68): their options and
// reports, the rules they refuse under, and the run that makes one cut or, over
// a range longer than one file may hold, as many as it takes.
//
// Card GV68. A cut held its whole range in memory and wrote it as one string,
// so a rollup of about 400,000 read events threw `Invalid string length` and
// one of a million ended the process. A cut is now bounded by CUT_LIMITS, by
// events and by the characters of its file, and a longer range is cut in
// parts, each a cut like any other: its own number, boundary entry, signed
// checkpoint, file and transaction. A stop between two parts leaves a log that
// verifies and the parts made so far standing; a stop inside one rolls that
// part back, its file with it (the writer's `abort`, or the temporary name a
// crash leaves, as before the card); either way the next run goes on from
// where the last part ended. The log equals the one cut by hand at the same
// seqs.
//
// What is verified, and what it costs. A cut used to walk the whole chain
// before it and after it. Done for every part, a run's cost would grow with
// the square of the log's length. A run instead:
//   - walks the whole log once before its first part, under the signer's key
//     pinned and with every stored and held checkpoint, as before;
//   - keeps that walk (log/walk.ts ChainWalker) across its transactions. Each
//     later part first reads the entries appended since, and checks that they
//     link from the hash the walk ended at up to the head row; a cut another
//     process made meanwhile makes it walk the whole log again;
//   - before a part that is not the last commits, checks the rows it cut
//     against what that walk read. A rollup's are read again as it left them:
//     they must link between two hashes the walk computed, and its boundary
//     must commit to exactly the stubs there. A seal's are checked as they are
//     copied, against a digest the walk took of every row, whole;
//   - before the last part commits, walks the whole log again, every part's
//     boundary, stub and checkpoint included: a run of one part is so checked
//     exactly as before the card.
// So a run reads the log about three times whatever its number of parts. An
// erasure changes rows it is right to change, and so does another process's
// cut: when one was appended since the last part, the run walks the whole log
// again and takes its hashes and digests anew, so a row changed beside the
// erasure is met by that walk's checks.
//
// What a part's file and boundary hold is therefore what the run verified: a
// row changed by someone with database access after the walk, in a range still
// to be cut, stops the run before that part is signed, put back later or not.
// A row changed in a range already cut, or outside every part, is in no later
// file; it is found by the last walk, if it is still changed then. A rollup's
// explanation rows are in no chain entry, before the card or since: a file
// holds them as they stood when they were moved.
//
// The projection is compared with the events and saved (card GV19) once, with
// the last part.
import { createHash } from "node:crypto";
import type { Db } from "../db/db.ts";
import {
  appendCutEntry,
  keepsChain,
  type RollupBoundary,
  type SealBoundary,
  sealThrough,
} from "./chain.ts";
import type { CutCodec } from "./cut.ts";
import { compareProjection } from "./projection-verify.ts";
import {
  captureProjection,
  type ProjectionSnapshot,
  SNAPSHOT_MAX_CHARS,
  type SnapshotWritten,
  snapshotAtLeast,
  snapshotChars,
} from "./snapshot.ts";
import {
  type Checkpoint,
  type CheckpointSigner,
  type SignatureCheck,
  type StoredCheckpoint,
  storeCheckpoint,
  verifyWalker,
} from "./verify.ts";
import { type ChainWalker, type LastCut, RowsChanged, type VisitedEvent } from "./walk.ts";

/** A cut refused, with the rule that refused it; nothing was written. */
export class CutRefused extends Error {
  override readonly name = "CutRefused";
  readonly rule: string;
  constructor(rule: string, message: string) {
    super(message);
    this.rule = rule;
  }
}

/** The rules a cut refuses under. */
export const CUT_RULES = {
  chain: "engram/log/cut/chain",
  broken: "engram/log/cut/broken",
  size: "engram/log/cut/size",
  range: "engram/log/rollup/range",
  content: "engram/log/rollup/content",
  redaction: "engram/log/seal/redaction",
  unsealed: "engram/log/seal/unsealed",
} as const;

/** What bounds one cut's file (card GV68). */
export interface CutLimits {
  /** Read events a rollup moves, or chain entries a segment holds, in one file; at least 2. */
  events: number;
  /** Characters of the file's JSON, before compression; one read, or two chain entries, may pass it. */
  chars: number;
  /**
   * Characters one entry may hold as stored (a read event with its explanation
   * rows, or a chain entry with its event), which no split makes smaller: a
   * larger one is refused before anything is read.
   */
  alone: number;
}

/**
 * The bounds a cut keeps. A file's JSON is one string while it is written and
 * read, so `chars` is an eighth of the longest V8 allows (2^29 - 24). A part
 * of a seal holds at least two entries, since each part appends one and a run
 * must get ahead of them: two of `alone` characters, doubled at most by the
 * JSON's escapes, are half of that longest string. Measured (docs/log, card
 * GV68): on the scale test's log a rollup's file reaches `chars` at about
 * 30,000 read events. Beside one file, a cut's memory is the projection's: its
 * check rebuilds every item in memory (log/projection-verify.ts).
 */
export const CUT_LIMITS: Readonly<CutLimits> = {
  events: 50_000,
  chars: 2 ** 26,
  alone: 2 ** 26,
};

/** What a file's JSON holds beside its entries: its header, boundary and checkpoint, over-counted. */
export const CUT_FRAME_CHARS = 8192;

/** What every cut is given. */
export interface CutOptions {
  /** The checkpoint's time, a UTC timestamp. */
  at: string;
  /** Signs the cut's checkpoint (the CLI's Ed25519 key); its key is pinned for the verification first. */
  signer: CheckpointSigner;
  /** Checks a signature, so earlier checkpoints are verified under the signer's key first. */
  verify?: SignatureCheck;
  /** Checkpoints kept outside the log that it must extend. */
  held?: Checkpoint[];
  /** Writes the cut's file, inside the cut's transaction: a throw rolls the cut back. */
  write(name: string, bytes: Uint8Array): void;
  /**
   * Called after each cut's transaction commits, before the next begins (card
   * GV68): where a writer puts the file under its name, and how a caller knows
   * the cuts a run made before it failed.
   */
  committed?(cut: CutResult): void;
  /** The codec; zstd where Node offers it, else gzip. */
  codec?: CutCodec;
  /** The largest snapshot saved, in characters of JSON; SNAPSHOT_MAX_CHARS unless a test names less. */
  maxSnapshotChars?: number;
  /** Smaller bounds than CUT_LIMITS for each file (card GV68); a larger one is not taken. */
  limits?: Partial<CutLimits>;
}

/** What one cut did. */
export interface CutResult {
  kind: "rollup" | "seal";
  /** The cut's number; null when there was nothing to cut and nothing was written. */
  n: number | null;
  file: string | null;
  sha256: string | null;
  bytes: number;
  /** The file's JSON before compression, so bytes / raw_bytes is the compression ratio (GV18's review). */
  raw_bytes: number;
  codec: CutCodec | null;
  /** Read events moved (a rollup) or event entries held (a seal). */
  events: number;
  /** Explanation rows moved (a rollup). */
  explanations: number;
  /** Reads a rollup kept live, by why. */
  kept: { asks: number; granted: number; named: number };
  /** The seq range (a rollup) or chain positions (a seal) it covered. */
  from: number;
  through: number;
  checkpoint: StoredCheckpoint | null;
  /** The projection snapshot saved with the cut (card GV19); null when nothing was cut or none was saved. */
  snapshot: SnapshotWritten | null;
  /** Why a cut saved no snapshot (projectionAtCut); null when it saved one or nothing was cut. */
  snapshot_skipped: string | null;
}

/**
 * What a run of cuts did (card GV68). `cuts` is every cut it made, in order,
 * each with its own file; none when there was nothing to cut. The fields of a
 * CutResult beside it are the run's own: the range, the counts and the bytes
 * of all its cuts together, and the number, file, sha256, codec, checkpoint
 * and snapshot of the last, which seals the log as the run left it. A run of
 * one cut is that cut.
 */
export interface CutRun extends CutResult {
  cuts: CutResult[];
}

/** The snapshot_skipped of a run's cuts before its last. */
export const SAVED_WITH_LAST =
  "the projection is saved once, with the last file of the run (card GV68)";

/**
 * The projection a cut saves (card GV19), in the cut's transaction, or why it
 * saves none (the review of card GV19). The chain does not cover the
 * projection's tables, so they are first compared with a replay of every
 * event (compareProjection, log/projection-verify.ts): a projection edited by
 * hand is never saved, so no rebuild or open can restore the edit from a
 * snapshot. A payload above SNAPSHOT_MAX_CHARS is not saved either: it is
 * written as one JSON string. Work of the order of the log, as the cut's own
 * walk of the chain. A projection whose stored text alone is above the bound
 * is not read whole to find that out (card GV68).
 */
export function projectionAtCut(
  db: Db,
  maxChars: number = SNAPSHOT_MAX_CHARS,
): { payload: ProjectionSnapshot; skipped: null } | { payload: null; skipped: string } {
  const check = compareProjection(db);
  if (check.verdict !== "OK") {
    const f = check.first;
    return {
      payload: null,
      skipped: `the projection differs from the events (${f === null ? "unknown" : `${f.row}, ${f.column}`}), so it is not saved; engram log verify --projection names it and engram log rebuild --full repairs it`,
    };
  }
  const over = (chars: string) => ({
    payload: null,
    skipped: `the projection's snapshot would be ${chars} characters of JSON, above the ${maxChars} a snapshot holds, so it is not saved; an open or a rebuild of this log replays every event`,
  });
  const least = snapshotAtLeast(db);
  if (least > maxChars) return over(`at least ${least}`);
  const payload = captureProjection(db);
  const chars = snapshotChars(payload);
  if (chars > maxChars) return over(String(chars));
  return { payload, skipped: null };
}

/** The walk a run keeps, and the log it is of. */
export interface CutContext {
  log: string;
  walker: ChainWalker;
}

/** The verification every run starts with, under the signer's key pinned. */
function verifiedFirst(
  db: Db,
  kind: CutResult["kind"],
  options: CutOptions,
  visit: ((event: VisitedEvent) => void) | undefined,
): CutContext {
  const { report, walker } = verifyWalker(
    db,
    {
      pin: options.signer.key,
      ...(options.verify === undefined ? {} : { verify: options.verify }),
      ...(options.held === undefined ? {} : { held: options.held }),
    },
    {
      ...(kind === "rollup" ? { relinks: true } : { rereads: true }),
      ...(visit === undefined ? {} : { visit }),
    },
  );
  if (report.first_break !== null || report.log === null)
    throw new CutRefused(
      CUT_RULES.broken,
      `the log does not verify (${report.first_break?.check}: ${report.first_break?.detail}); nothing is cut`,
    );
  return { log: report.log, walker };
}

/**
 * The walk of a run at its next part: carried on over what was appended since,
 * or made again when that holds an erasure's manifest or another process's
 * cut, which change rows the walk has read.
 */
function carriedOn(
  db: Db,
  kind: CutResult["kind"],
  options: CutOptions,
  held: CutContext,
): CutContext {
  const { walker } = held;
  const rewrote = db
    .prepare(
      "SELECT pos FROM chain WHERE pos >= ? AND kind IN ('rollup', 'seal', 'manifest') LIMIT 1",
    )
    .get(walker.tree.size);
  if (rewrote !== undefined) return verifiedFirst(db, kind, options, undefined);
  walker.resume();
  if (walker.failure !== null)
    throw new CutRefused(
      CUT_RULES.broken,
      `the log no longer verifies (${walker.failure.check}: ${walker.failure.detail}); nothing more is cut`,
    );
  return held;
}

/** A part of a run: what it cut, and whether the range goes on after it. */
export interface CutPart {
  cut: CutResult;
  more: boolean;
}

/** The bytes of a SQLite file a cut reads in place; SQLite takes less where it was built for less. */
const MAPPED = 2 ** 32;

/**
 * Runs `fn`, a run of cuts, with a SQLite log's file read in place (card GV59g):
 * a cut goes over all of it, a page at a time, and a page read by a call of its
 * own takes more than twice as long. Only for the run: a mapped file whose disk
 * fails ends the process where a read would have said so, which leaves the log
 * as a crash does, whole and the part in hand undone.
 */
function readInPlace<T>(db: Db, fn: () => T): T {
  if (db.dialect !== "sqlite") return fn();
  db.exec(`PRAGMA mmap_size = ${MAPPED}`);
  try {
    return fn();
  } finally {
    db.exec("PRAGMA mmap_size = 0");
  }
}

/**
 * Makes cuts until `part` says the range is done, each in a transaction of
 * its own (see the module comment). `before` runs in the first transaction
 * ahead of any reading: it may refuse the run, and returns what the whole
 * walk shows each event to.
 */
export const cutRun = (
  db: Db,
  kind: CutResult["kind"],
  options: CutOptions,
  before: () => ((event: VisitedEvent) => void) | undefined,
  part: (context: CutContext, made: number) => CutPart,
): CutRun => readInPlace(db, () => cutsOf(db, kind, options, before, part));

function cutsOf(
  db: Db,
  kind: CutResult["kind"],
  options: CutOptions,
  before: () => ((event: VisitedEvent) => void) | undefined,
  part: (context: CutContext, made: number) => CutPart,
): CutRun {
  const cuts: CutResult[] = [];
  let context: CutContext | undefined;
  for (;;) {
    let r: CutPart;
    try {
      r = db.transaction(() => {
        if (context !== undefined) context = carriedOn(db, kind, options, context);
        else {
          if (!keepsChain(db))
            throw new CutRefused(
              CUT_RULES.chain,
              "a cut is made only on a handle that keeps the log's chain (the shared opener's)",
            );
          context = verifiedFirst(db, kind, options, before());
        }
        return part(context, cuts.length);
      });
    } catch (e) {
      if (e instanceof RowsChanged)
        throw new CutRefused(CUT_RULES.broken, `${e.message}; nothing more is cut`);
      throw e;
    }
    if (r.cut.n !== null) {
      cuts.push(r.cut);
      options.committed?.(r.cut);
    }
    if (!r.more) return together(cuts, r.cut);
  }
}

/** The run's report: `last`, a part that cut nothing, counts only when no part did. */
function together(cuts: CutResult[], last: CutResult): CutRun {
  const end = cuts.at(-1);
  if (end === undefined) return { ...last, cuts };
  const sum = (f: (c: CutResult) => number) => cuts.reduce((a, c) => a + f(c), 0);
  return {
    ...end,
    from: (cuts[0] as CutResult).from,
    events: sum((c) => c.events),
    explanations: sum((c) => c.explanations),
    bytes: sum((c) => c.bytes),
    raw_bytes: sum((c) => c.raw_bytes),
    kept: {
      asks: sum((c) => c.kept.asks),
      granted: sum((c) => c.kept.granted),
      named: sum((c) => c.kept.named),
    },
    cuts,
  };
}

/** The bounds of a run: CUT_LIMITS, or the smaller ones given. */
export function limitsOf(options: CutOptions): CutLimits {
  const given = options.limits ?? {};
  for (const [name, v] of Object.entries(given))
    if (v !== undefined && !(Number.isSafeInteger(v) && v >= (name === "events" ? 2 : 1)))
      throw new RangeError(
        `a cut's ${name} limit is a whole number of at least ${name === "events" ? 2 : 1}, not ${v}`,
      );
  return {
    events: Math.min(CUT_LIMITS.events, given.events ?? CUT_LIMITS.events),
    chars: Math.min(CUT_LIMITS.chars, given.chars ?? CUT_LIMITS.chars),
    alone: Math.min(CUT_LIMITS.alone, given.alone ?? CUT_LIMITS.alone),
  };
}

/**
 * Appends a cut's boundary, checks the chain after it (the whole log at a
 * run's last part, the entries since the walk at any other, whose range the
 * caller relinked), and stores the signed checkpoint of the tree that ends
 * with the boundary. A cut that would not verify is rolled back.
 */
export function sealCut(
  db: Db,
  context: CutContext,
  options: CutOptions,
  boundary: RollupBoundary | SealBoundary,
  last: boolean,
): { cut: LastCut; checkpoint: StoredCheckpoint } {
  appendCutEntry(db, boundary);
  const undone = (check: string, detail: string) =>
    new Error(`the cut does not verify (${check}: ${detail}); it is rolled back`);
  let walker = context.walker;
  if (last) {
    const whole = verifyWalker(db, {
      pin: options.signer.key,
      ...(options.verify === undefined ? {} : { verify: options.verify }),
      ...(options.held === undefined ? {} : { held: options.held }),
    });
    const b = whole.report.first_break;
    if (b !== null) throw undone(b.check, b.detail);
    walker = whole.walker;
  } else {
    walker.resume();
    if (walker.failure !== null) throw undone(walker.failure.check, walker.failure.detail);
  }
  const cut = walker.last;
  if (cut === null || cut.pos !== walker.tree.size - 1)
    throw undone("links", "its boundary is not the chain's last entry");
  const checkpoint = storeCheckpoint(
    db,
    context.log,
    { size: cut.point.size, root: cut.point.root, head: cut.hash },
    options.at,
    options.signer,
  );
  return { cut, checkpoint };
}

/** The refusal of a rollup whose range no longer links between the hashes the run verified (ChainWalker.relink). */
export const rangeChanged = (walker: ChainWalker): CutRefused =>
  new CutRefused(
    CUT_RULES.broken,
    `the entries just cut do not verify (${walker.failure?.check}: ${walker.failure?.detail}); the cut is rolled back`,
  );

/**
 * Where the last cut of `kind` in the log says the next begins, or undefined
 * when there is none. Not verified: what a run looks at before it has walked
 * the log.
 */
export function lastCutEnd(db: Db, kind: "rollup" | "seal"): number | undefined {
  const r = db
    .prepare("SELECT pos, data FROM chain WHERE kind = ? ORDER BY pos DESC LIMIT 1")
    .get(kind);
  if (r === undefined) return undefined;
  try {
    const b = JSON.parse(String(r.data)) as RollupBoundary | SealBoundary;
    const end = b.kind === "seal" ? sealThrough(b, Number(r.pos)) : b.through;
    return Number.isSafeInteger(end) ? end : undefined;
  } catch {
    return undefined;
  }
}

/** A cut file's name: the log's id, the kind, the number and the codec. */
export const cutFileName = (log: string, kind: "rollup" | "segment", n: number, codec: CutCodec) =>
  `${log.slice(0, 16)}-${kind}-${String(n).padStart(6, "0")}.json.${codec === "zstd" ? "zst" : "gz"}`;

export const sha256Hex = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
