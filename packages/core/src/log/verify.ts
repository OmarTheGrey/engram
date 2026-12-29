// The chain's verifier and its checkpoints (card E1.6, ADR 0038; the writer
// is log/chain.ts). `verifyChain` runs ordered, named checks, each needing
// the one before it to hold, and stops at the first broken link, which it
// names by chain position and seq:
//
//   tables       migration 5's tables are there
//   genesis      position 0 is a genesis that links from CHAIN_SEED
//   links        every later entry, in position order: event entries cover
//                the seqs from the genesis's start without a gap, each event
//                row matches its own body, its record recomputes from the
//                body and its stored commitments, and its hash links to the
//                one before; a manifest recomputes, its erase events are
//                exactly the entries chained just before it and named by no
//                other manifest (E1.6-12), it names an erase event whenever it
//                names a redacted event, and names only item events whose item
//                one of its erase events erased (review fix pass, E1.6-3)
//   anchor       the head row holds the entry count, the last hash and the
//                last chained seq, and no event lies beyond it (a truncated
//                tail, or an event a writer appended outside the chain)
//   commitments  an event with its salt recomputes every commitment from its
//                body; one without verifies as erased only when a manifest
//                chained after it names it and its redacted parts hold the
//                marker; an event a manifest names keeps no salt
//   attestations from chain version 2 (card E1.9), each event chained under
//                it has exactly the attestation row its entry's digest names,
//                or none when its entry names none; a row of an event chained
//                under version 1, or before the chain began, is counted as
//                uncovered, and a row naming no event in the log fails
//   checkpoints  each stored checkpoint's root (RFC 6962, log/merkle.ts) and
//                head recompute at its size, and its signature verifies
//   held         each checkpoint the operator kept outside the log does too
//
// The walk reads every chain version (log/chain.ts): the genesis's version,
// raised by each version entry to exactly the next one this verifier knows.
// From version 3 (card GV18, ADR 0038's amendment of 2026-12-23) it reads
// cuts: a rolled-up read event's stub supplies the leaf its entry hashes,
// and the rollup's boundary, chained after it, must commit to exactly the
// stubs that name it (their count, leaves and canonical forms) over a seq
// range that begins where the last rollup ended; a segment's boundary must
// describe the entries since the last segment and the segments before it;
// each boundary names the previous cut's checkpoint (size and root), so the
// cut checkpoints form one chain. The files a cut wrote are verified by
// log/cut.ts, alone or against this walk.
//
// A row that is not what this chain writes (a null body, a manifest whose
// lists are not lists of seqs) fails the check that reads it; it never
// throws (E1.6-6).
//
// The walk itself, its cuts and stubs included, is log/walk.ts since card
// GV68: it reads the log a page at a time and holds no list of its entries.
//
// The verdict (the lead's rule of the review fix pass, E1.6-4, narrowed by
// card E1.6c after finding RDV-2): FAILED when a check fails; OK only when a
// checkpoint held outside the log (`held`, the CLI's --checkpoint), signed and
// verified under the pinned public key, covers the whole chain; UNSIGNED for
// anything less: no checkpoint, no key pinned, no signature check given, no
// signature that counts, entries after the latest signed checkpoint, or a
// signed checkpoint stored in the log at the head with none held outside it.
// A stored checkpoint never makes OK: someone with database access can cut
// the tail back to one, drop the later ones and reset the head row, and the
// log then verifies with every check holding; only a held checkpoint beyond
// the cut detects it. What the design cannot detect: without a checkpoint
// held outside the database, anyone with database access can cut the tail or
// rewrite the whole chain (E1.6-7); the verdict is then UNSIGNED, never OK.
// The events after the latest held checkpoint are as unprotected, and are
// UNSIGNED too. The verifier cannot tell a checkpoint kept outside from one
// copied out of the log: OK is only as good as where the held checkpoint
// came from (the latest one, kept where no one with database access can
// write), and a stored one copied out after a cut makes OK (E1.6c-1). A caller that needs only "the chain is intact" reads
// `first_break` (null when every check held), not the verdict. Signing and
// signature checks are injected (the CLI holds the Ed25519 key), so core
// holds no key.
//
// Ported in part from world-model-mcp (https://github.com/SaravananJaichandar/world-model-mcp,
// commit c46462dbf816f6b5b95b3fd021629d513c4d23e9, world_model_server/etch_verify.py,
// MIT): ordered named checks where each pass needs the previous one, the first
// failure ending the walk, an UNSIGNED verdict of its own with exit code 3,
// key pinning, and the note on what is not covered by a signature. Its OK
// (at least one epoch signed) is narrowed here as above. The head and count
// anchor is an idea from octopus-blackboard and Compartment, as the research
// reports them (docs/research/absorb/19-github-scout.md); the checkpoint body
// is C2SP tlog-checkpoint's (origin, size, base64 root, extension lines).
import type { Db } from "../db/db.ts";
import { consistently } from "../items.ts";
import { Timestamp } from "../schema.ts";
import { CHAIN_VERSION, chainTables, readHead } from "./chain.ts";
import {
  type Break,
  type ChainWalk,
  ChainWalker,
  type Check,
  type WalkCounts,
  type WalkOptions,
} from "./walk.ts";

export type { Break, ChainCut, ChainWalk, Check } from "./walk.ts";

export type Verdict = "OK" | "FAILED" | "UNSIGNED";

/** The exit code of each verdict (world-model-mcp's): 0 OK, 1 FAILED, 3 UNSIGNED. */
export const VERDICT_EXIT: Readonly<Record<Verdict, number>> = { OK: 0, FAILED: 1, UNSIGNED: 3 };

export interface ChainReport {
  verdict: Verdict;
  checks: Check[];
  /**
   * The first check that failed, with its chain position and event seq; null
   * when none did: the chain is intact. What a caller that needs only that
   * reads (an erasure's precheck, a receipt, an audit report), never `verdict`.
   */
  first_break: Break | null;
  /** The log's id, from its genesis; null when there is none. */
  log: string | null;
  /** The chain's version at the last entry the walk reached (1 to 3); null when it reached no genesis. */
  version: number | null;
  counts: WalkCounts;
  /** The head the walk reached: entry count, chain hash and RFC 6962 root. */
  head: { size: number; hash: string; root: string } | null;
  notes: string[];
}

/** Signs a checkpoint's note; injected at the boundary (the CLI's Ed25519 key). */
export interface CheckpointSigner {
  /** The public key the signature verifies under, as text (the CLI: base64 SPKI). */
  key: string;
  /** The signature over `message`, base64. */
  sign(message: Uint8Array): string;
}

/** Checks a signature over `message` under the public key `key`; injected. */
export type SignatureCheck = (message: Uint8Array, signature: string, key: string) => boolean;

/** A checkpoint as it is stored and as the operator keeps it outside the log. */
export interface Checkpoint {
  /** The C2SP tlog-checkpoint body: origin, size, base64 root, then `head` and `time` lines. */
  note: string;
  key: string | null;
  signature: string | null;
}

export interface StoredCheckpoint extends Checkpoint {
  n: number;
  log: string;
  size: number;
  root: string;
  head: string;
  at: string;
}

export interface VerifyOptions {
  /** Checks signatures; without it a signature cannot be checked and the verdict is at best UNSIGNED. */
  verify?: SignatureCheck;
  /** The operator's public key, pinned: a checkpoint signed under any other fails; without it the verdict is at best UNSIGNED. */
  pin?: string;
  /**
   * Checkpoints the operator kept outside the log; the log must extend each.
   * Only one of these, signed under `pin`, can make the verdict OK (card E1.6c).
   */
  held?: Checkpoint[];
}

const b64 = (hex: string) => Buffer.from(hex, "hex").toString("base64");

/** The hex of a canonical standard base64 encoding of 32 bytes, or null (C2SP: decoders reject anything else). */
function hash32(text: string): string | null {
  const bytes = Buffer.from(text, "base64");
  if (bytes.length !== 32 || bytes.toString("base64") !== text) return null;
  return bytes.toString("hex");
}

/** The C2SP tlog-checkpoint body of a checkpoint. */
export function checkpointNote(log: string, size: number, root: string, head: string, at: string) {
  return `engram.log/${log}\n${size}\n${b64(root)}\nhead ${b64(head)}\ntime ${at}\n`;
}

/**
 * The fields of a checkpoint note, or null when it is not one: a decimal size
 * with no leading zero, and each hash 32 bytes in canonical base64, as C2SP's
 * tlog-checkpoint requires of a decoder (E1.6-10).
 */
export function parseNote(
  note: string,
): { log: string; size: number; root: string; head: string; at: string } | null {
  const m =
    /^engram\.log\/([0-9a-f]+)\n(0|[1-9][0-9]*)\n([A-Za-z0-9+/=]+)\nhead ([A-Za-z0-9+/=]+)\ntime (\S+)\n$/.exec(
      note,
    );
  if (!m) return null;
  const [, log, size, root, head, at] = m as unknown as string[];
  const r = hash32(root as string);
  const h = hash32(head as string);
  if (r === null || h === null || !Number.isSafeInteger(Number(size))) return null;
  return { log: log as string, size: Number(size), root: r, head: h, at: at as string };
}

/**
 * The chain walked up to `attestations`, as verifyChain walks it, without the
 * checkpoints, in one consistent read of the log.
 */
export function walkChain(db: Db): ChainWalk {
  return consistently(db, () => new ChainWalker(db).run().walked());
}

function storedCheckpoints(db: Db): StoredCheckpoint[] {
  return db
    .prepare(
      "SELECT n, size, root, head, at, note, key, signature FROM chain_checkpoints ORDER BY n",
    )
    .all()
    .map((r) => ({
      n: Number(r.n),
      log: parseNote(String(r.note))?.log ?? "",
      size: Number(r.size),
      root: String(r.root),
      head: String(r.head),
      at: String(r.at),
      note: String(r.note),
      key: r.key === null ? null : String(r.key),
      signature: r.signature === null ? null : String(r.signature),
    }));
}

/** What the operator cannot get from the database alone. */
const LIMIT =
  "without a signed checkpoint held outside the database at the head (log checkpoint --out, then --checkpoint), anyone with database access can cut the tail or rewrite the whole chain, a cut back to a checkpoint stored in the log included, and the verdict is then UNSIGNED, never OK";

/**
 * What to do next on a log no checkpoint kept outside vouches for at the head
 * (card E1.6c's review, E1.6c-2): never sign a new checkpoint at the head
 * alone, which would vouch for a cut or rewritten log as it is now.
 */
const NEXT =
  "give the latest checkpoint you kept outside the log (--checkpoint); before signing a new one, give that one to log checkpoint --checkpoint too, which refuses a log cut or rewritten behind it: a checkpoint signed at the head alone vouches for the log as it is now, cut or not";

/** Why a signed checkpoint stored in the log is not enough (card E1.6c, finding RDV-2). */
const CUT = `so the verdict is UNSIGNED: a tail cut back to a checkpoint stored in the log cannot be detected without one kept outside it; ${NEXT}`;

/**
 * Verifies the log's chain, its anchor, its commitments and its checkpoints,
 * in order, stopping at the first broken link. Read a page at a time (card
 * GV68, log/walk.ts) in one consistent read of the log, so an append by
 * another process meanwhile is not seen and is never taken for a break.
 */
export function verifyChain(db: Db, options: VerifyOptions = {}): ChainReport {
  return verifyChainWalk(db, options).report;
}

/** verifyChain's report and the walk it read (card GV18: a cut's files are checked against its cuts). */
export function verifyChainWalk(
  db: Db,
  options: VerifyOptions = {},
  walking: Pick<WalkOptions, "visit"> = {},
): { report: ChainReport; walk: ChainWalk } {
  return consistently(db, () => {
    const { report, walker } = verifyWalker(db, options, walking);
    return { report, walk: walker.walked() };
  });
}

/**
 * The same in the caller's transaction, with the walk itself, which a run of
 * cuts keeps (card GV68, log/run.ts).
 */
export function verifyWalker(
  db: Db,
  options: VerifyOptions,
  walking: Pick<WalkOptions, "visit" | "relinks" | "rereads"> = {},
): { report: ChainReport; walker: ChainWalker } {
  // The sizes the checkpoints name are known before the walk, which keeps the
  // root and hash at each as it passes it.
  const stored = chainTables(db) ? storedCheckpoints(db) : [];
  const sizes = checkpointSizes([...stored, ...(options.held ?? [])]);
  const walker = new ChainWalker(db, { ...walking, sizes }).run();
  return { report: judgeWalk(walker, stored, options), walker };
}

/** How far a stepped verification has read: the entries read, of those the chain held when it was asked. */
export interface VerifyProgress {
  read: number;
  of: number;
}

/**
 * A whole verification taken in steps (card GV59d4), for a surface that must
 * answer while it runs: `step` reads pages until it is told to stop, and
 * `finish`, in the caller's transaction, reads what was appended since, runs
 * the checks that end a walk and judges the checkpoints. Every check of
 * verifyChain runs over every entry; what differs is that the pages are read
 * one after another and not in one consistent read. So a break is never told
 * from here: an erasure or a cut that rewrites rows between two pages looks
 * like one, and a checkpoint stored meanwhile has a size the walk may have
 * passed. `finish` then answers null and the caller verifies the log whole.
 * A row changed after its page was read is not seen, as one changed after
 * verifyChain ended is not: a signed statement, a receipt, a checkpoint and a
 * cut take verifyChain or verifyWalker, never this. It holds no event's body.
 */
export class SteppedVerify {
  readonly #db: Db;
  readonly #options: VerifyOptions;
  readonly #walker: ChainWalker;

  constructor(db: Db, options: VerifyOptions = {}) {
    this.#db = db;
    this.#options = options;
    const stored = chainTables(db) ? storedCheckpoints(db) : [];
    const sizes = checkpointSizes([...stored, ...(options.held ?? [])]);
    this.#walker = new ChainWalker(db, { sizes }).open();
  }

  /** Reads at least one page, then more until `enough`; whether nothing is left to read. */
  step(enough: () => boolean): VerifyProgress & { done: boolean } {
    let more = this.#walker.page();
    while (more && !enough()) more = this.#walker.page();
    const read = this.#walker.tree.size;
    const of = Math.max(read, chainTables(this.#db) ? (readHead(this.#db)?.size ?? 0) : 0);
    return { read, of, done: !more };
  }

  /** The report over the log as the caller's transaction reads it, or null when only a whole verification can say. */
  finish(): ChainReport | null {
    if (this.#walker.failure !== null) return null;
    this.#walker.resume();
    const report = judgeWalk(this.#walker, storedCheckpoints(this.#db), this.#options);
    return report.first_break === null ? report : null;
  }
}

/** The sizes `checkpoints` name, which a walk keeps the root and hash of as it passes them. */
function checkpointSizes(checkpoints: readonly Checkpoint[]): number[] {
  return checkpoints.flatMap((c) => {
    const n = typeof c.note === "string" ? parseNote(c.note) : null;
    return n === null ? [] : [n.size];
  });
}

function judgeWalk(
  w: ChainWalker,
  stored: readonly StoredCheckpoint[],
  options: VerifyOptions,
): ChainReport {
  const notes: string[] = [];
  const size = w.tree.size;
  const report: ChainReport = {
    verdict: "FAILED",
    checks: w.checks,
    first_break: w.failure,
    log: w.genesis?.log ?? null,
    version: w.version,
    counts: w.counts,
    head: w.failure === null ? { size, hash: w.hash, root: w.tree.root() } : null,
    notes,
  };
  const fail = (check: string, detail: string) => {
    w.checks.push({ name: check, ok: false, detail });
    report.first_break = { check, pos: null, seq: null, detail };
    return report;
  };
  if (w.failure !== null || !w.genesis) return report;
  const log = w.genesis.log;

  /** Whether a checkpoint at a size the chain holds recomputes, and whether its signature counts. */
  const judge = (c: Checkpoint, what: string): string | { signed: boolean; size: number } => {
    const f = typeof c.note === "string" ? parseNote(c.note) : null;
    if (!f) return `${what} is not a checkpoint note this log writes`;
    if (f.log !== log) return `${what} is of log ${f.log}, not this log (${log})`;
    if (f.size < 1 || f.size > size)
      return `${what} covers ${f.size} entries, but the chain holds ${size}: its tail was cut`;
    const at = w.marks.get(f.size);
    if (at?.root !== f.root || at.hash !== f.head)
      return `${what} at size ${f.size} does not match the chain at that size: the log was rewritten`;
    if (typeof c.signature !== "string" || typeof c.key !== "string")
      return { signed: false, size: f.size };
    if (options.pin !== undefined && c.key !== options.pin)
      return `${what} is signed by a key other than the pinned one`;
    if (!options.verify) return { signed: false, size: f.size };
    if (!options.verify(Buffer.from(c.note, "utf8"), c.signature, c.key))
      return `${what}'s signature does not verify`;
    return { signed: true, size: f.size };
  };

  report.counts.checkpoints = stored.length;
  const judged: { signed: boolean; size: number; held: boolean }[] = [];
  for (const c of stored) {
    const f = parseNote(c.note);
    if (!f || f.size !== c.size || f.root !== c.root || f.head !== c.head || f.at !== c.at)
      return fail("checkpoints", `checkpoint ${c.n}'s columns differ from its note`);
    const j = judge(c, `checkpoint ${c.n}`);
    if (typeof j === "string") return fail("checkpoints", j);
    judged.push({ ...j, held: false });
  }
  w.checks.push({ name: "checkpoints", ok: true });
  for (const [i, c] of (options.held ?? []).entries()) {
    const j = judge(c, `the held checkpoint ${i + 1}`);
    if (typeof j === "string") return fail("held", j);
    judged.push({ ...j, held: true });
  }
  if ((options.held ?? []).length > 0) w.checks.push({ name: "held", ok: true });

  // OK only when a checkpoint held outside the log, signed under the pinned
  // key, covers the whole chain (card E1.6c): a stored one can be cut back to.
  const latest = (sizes: number[]) => (sizes.length > 0 ? Math.max(...sizes) : 0);
  const latestSigned = latest(judged.filter((j) => j.signed).map((j) => j.size));
  const latestHeld = latest(judged.filter((j) => j.signed && j.held).map((j) => j.size));
  const pinned = options.pin !== undefined && options.verify !== undefined;
  report.verdict = pinned && latestHeld === size ? "OK" : "UNSIGNED";
  if (judged.length === 0) notes.push(`no checkpoint: nothing signs this log's head; ${LIMIT}`);
  if (options.verify === undefined)
    notes.push("no signature check was given, so no signature counts and the verdict is UNSIGNED");
  else if (options.pin === undefined)
    notes.push(
      "no public key is pinned (--key), so the verdict is UNSIGNED: a signature proves only that the holder of the key a checkpoint names signed it, and a rewriter can be that holder",
    );
  if (judged.length > 0 && latestSigned === 0)
    notes.push("no checkpoint carries a signature that counts, so the verdict is UNSIGNED");
  if (latestSigned > 0 && latestSigned < size)
    notes.push(
      `${size - latestSigned} chain entries after the latest signed checkpoint are covered by no signature, so the verdict is UNSIGNED; to cover them, sign a new checkpoint with the latest one you kept outside the log given to log checkpoint --checkpoint, which refuses a log cut or rewritten behind it, never one at the head alone`,
    );
  const cut = latestSigned === size && latestHeld < size;
  if (cut)
    notes.push(
      latestHeld === 0
        ? `a signed checkpoint stored in the log covers the head, but no signed checkpoint kept outside the log was given, ${CUT}`
        : `a signed checkpoint stored in the log covers the head, but ${size - latestHeld} chain entries after the latest checkpoint kept outside the log are covered by no checkpoint kept outside the log, ${CUT}`,
    );
  if (w.counts.unchained > 0)
    notes.push(
      `${w.counts.unchained} events before seq ${w.genesis.start} were appended before the chain began; nothing vouches for them`,
    );
  const uncovered = w.counts.attestations_uncovered;
  if (uncovered > 0)
    notes.push(
      `${uncovered === 1 ? "1 attestation row belongs" : `${uncovered} attestation rows belong`} to events chained under chain version 1 or before the chain began; nothing vouches for ${uncovered === 1 ? "it" : "them"}`,
    );
  if (w.version !== null && w.version < CHAIN_VERSION)
    notes.push(
      `the chain is at version ${w.version}, which chains no attestation; the next event a writer that keeps the chain appends moves it to version ${CHAIN_VERSION}`,
    );
  if (w.counts.rollups > 0 || w.counts.seals > 0)
    notes.push(
      `the log was cut (chain version 3): ${w.counts.rolled_up} read events rolled up in ${w.counts.rollups} rollups and ${w.counts.seals} segments sealed; the chain vouches for each stub and boundary, and a rollup's or segment's own file is checked with --segment`,
    );
  if (judged.length > 0 && (options.held ?? []).length === 0 && !cut) notes.push(LIMIT);
  notes.push(
    "the chain vouches for the log only: an erasure verified here may still have left content in a store (card E1.5, finding E1.5-1); the deletion report and the dogfood report are where that shows",
  );
  return report;
}

/**
 * Writes a checkpoint of the head at time `at`, signed by `signer` when one
 * is given, inside one transaction. Refuses (throws) unless the whole log
 * verifies under `options` first: the chain, every stored checkpoint, every
 * held one and the pinned key (review fix pass, E1.6-2; C2SP: a log never
 * signs a checkpoint inconsistent with one it signed before). A signer whose
 * key is not the pinned one is refused.
 */
export function writeCheckpoint(
  db: Db,
  at: string,
  signer?: CheckpointSigner,
  options: VerifyOptions = {},
): StoredCheckpoint {
  if (!Timestamp.safeParse(at).success) throw new Error(`checkpoint: ${at} is not a UTC timestamp`);
  if (signer && options.pin !== undefined && signer.key !== options.pin)
    throw new Error("checkpoint: the signer's key is not the pinned one; no checkpoint is written");
  return db.transaction(() => {
    const r = verifyChain(db, options);
    if (r.first_break !== null || r.head === null || r.log === null)
      throw new Error(
        `checkpoint: the log does not verify (${r.first_break?.check}: ${r.first_break?.detail}); no checkpoint is written`,
      );
    const { size, root, hash: head } = r.head;
    return storeCheckpoint(db, r.log, { size, root, head }, at, signer);
  });
}

/**
 * Signs and stores a checkpoint of `point`, in the caller's transaction,
 * with no verification of its own: writeCheckpoint verifies first, and a cut
 * (card GV18) verifies before and after it appends its boundary.
 */
export function storeCheckpoint(
  db: Db,
  log: string,
  point: { size: number; root: string; head: string },
  at: string,
  signer?: CheckpointSigner,
): StoredCheckpoint {
  const { size, root, head } = point;
  const note = checkpointNote(log, size, root, head, at);
  const signature = signer ? signer.sign(Buffer.from(note, "utf8")) : null;
  const key = signer ? signer.key : null;
  const n = Number(
    db.prepare("SELECT coalesce(max(n) + 1, 0) AS n FROM chain_checkpoints").get()?.n ?? 0,
  );
  db.prepare(
    "INSERT INTO chain_checkpoints (n, size, root, head, at, note, key, signature) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(n, size, root, head, at, note, key, signature);
  return { n, log, size, root, head, at, note, key, signature };
}
