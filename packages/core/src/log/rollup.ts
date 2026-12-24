// The read-event rollup (card GV18, ADR 0038's amendment of 2026-12-23;
// ADR 0072 decision 13 as ADR 0073 decision 11 refines it), under any
// erasure mode. At team scale reads outnumber writes, and a read event and
// its explanation rows hold no item content (ids, counts, scores and the
// rule), so no erasure ever rewrites them: they can leave the live tables
// under redaction too.
//
// What it moves. The read events of the next seq range (from where the last
// rollup ended to the head, or `through`), each with its explanation rows,
// into one compressed file (log/cut.ts) sealed by a signed checkpoint, and
// leaves in the events table a stub per event (log/chain.ts stubOf): the
// body with its reason swapped for a line naming the rollup and its chain
// leaf, every other field kept, its returned ids included. So the columns,
// the time, the rule and the read_counts table a budget, retention, the audit
// report's recount or the projection's rebuild reads (card GV3) are the same
// after it as before, and the chain still verifies across the range. The
// counts the reason itself records (returned of candidates, filtered and why)
// are not: they are read from the file.
//
// What it keeps live. A read whose reason names whom it asked (an ask of a
// twin, card TW13), and a read an explanation row of which shows a grant
// used: those are the owner's record of what was told to whom (card TW14,
// visible.ts readShownToOwner) and a twin's answer's evidence (card TW17),
// which read the reason and the rows. And a read whose reason says more than
// its counts (namesMore, GV18's review, finding 1): an export, a scope
// listing, a read judged at another validity time, a read by id, an agent's
// act for its person, which the dogfood report, the Knowledge lineage, the
// subject access report and the notices read from the stored reason. Every
// other read's reason and rows are then read from the file alone;
// Plane.explain answers none for it, and rolledUpRead names its file.
//
// What it refuses. A broken log (the chain verifies first, under the
// signer's key pinned, as `log checkpoint` requires); a range holding a
// moved event redaction would rewrite (one with an item or a lint's
// evidence; a read event never does, checked against log/redact.ts's parts);
// a handle that keeps no chain. Taken in one transaction, under the log's
// lock, so a cut during a write never splits an event from its attestation;
// the file is written inside it, so a write that fails leaves the log as it
// was, and the chain is walked again before the commit.
import { createHash } from "node:crypto";
import type { Db } from "../db/db.ts";
import { parseReadReason, readAskedOf, readByIdTarget, readValidAt } from "../plane/read-reason.ts";
import { clauseIn } from "../policy/person-acts.ts";
import type { MemoryEvent } from "../schema.ts";
import {
  appendCutEntry,
  chainCanonical,
  committedParts,
  keepsChain,
  leafHash,
  type RollupBoundary,
  readHead,
  stubMark,
  stubOf,
} from "./chain.ts";
import {
  CUT_FILE_VERSION,
  type CutCodec,
  encodeCutFile,
  explanationLeaf,
  fileCheckpoint,
  ROLLUP_FORMAT,
  type RollupFile,
} from "./cut.ts";
import { consistencyProof, frontierOf, merkleRoot } from "./merkle.ts";
import { compareProjection } from "./projection-verify.ts";
import {
  captureProjection,
  type ProjectionSnapshot,
  SNAPSHOT_MAX_CHARS,
  type SnapshotWritten,
  snapshotChars,
  snapshotDigest,
  storeSnapshot,
} from "./snapshot.ts";
import {
  type Checkpoint,
  type CheckpointSigner,
  type SignatureCheck,
  type StoredCheckpoint,
  storeCheckpoint,
  verifyChainWalk,
  walkChain,
} from "./verify.ts";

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
  range: "engram/log/rollup/range",
  content: "engram/log/rollup/content",
  redaction: "engram/log/seal/redaction",
  unsealed: "engram/log/seal/unsealed",
} as const;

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
  /** The codec; zstd where Node offers it, else gzip. */
  codec?: CutCodec;
  /** The largest snapshot saved, in characters of JSON; SNAPSHOT_MAX_CHARS unless a test names less. */
  maxSnapshotChars?: number;
}

/** What a cut did. */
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
 * The projection a cut saves (card GV19), in the cut's transaction, or why it
 * saves none (the review of card GV19). The chain does not cover the
 * projection's tables, so they are first compared with a replay of every
 * event (compareProjection, log/projection-verify.ts): a projection edited by
 * hand is never saved, so no rebuild or open can restore the edit from a
 * snapshot. A payload above SNAPSHOT_MAX_CHARS is not saved either: it is
 * written as one JSON string. Work of the order of the log, as the cut's own
 * walk of the chain.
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
  const payload = captureProjection(db);
  const chars = snapshotChars(payload);
  if (chars > maxChars)
    return {
      payload: null,
      skipped: `the projection's snapshot would be ${chars} characters of JSON, above the ${maxChars} a snapshot holds, so it is not saved; an open or a rebuild of this log replays every event`,
    };
  return { payload, skipped: null };
}

/** The previous cut's checkpoint and where the next rollup begins. */
export function cutState(walk: ReturnType<typeof walkChain>) {
  const rollups = walk.cuts.filter((c) => c.record.kind === "rollup");
  const seals = walk.cuts.filter((c) => c.record.kind === "seal");
  const lastRollup = rollups.at(-1)?.record as RollupBoundary | undefined;
  return {
    prev: walk.cuts.at(-1)?.point ?? null,
    rollups: rollups.length,
    seals,
    rollupFrom: lastRollup === undefined ? (walk.genesis?.start ?? 0) : lastRollup.through + 1,
    sealFrom: (seals.at(-1)?.pos ?? -1) + 1,
  };
}

/** The verification every cut runs first, under the signer's key pinned. */
export function verifiedFirst(db: Db, options: CutOptions) {
  if (!keepsChain(db))
    throw new CutRefused(
      CUT_RULES.chain,
      "a cut is made only on a handle that keeps the log's chain (the shared opener's)",
    );
  const { report, walk } = verifyChainWalk(db, {
    pin: options.signer.key,
    ...(options.verify === undefined ? {} : { verify: options.verify }),
    ...(options.held === undefined ? {} : { held: options.held }),
  });
  if (report.first_break !== null || report.log === null)
    throw new CutRefused(
      CUT_RULES.broken,
      `the log does not verify (${report.first_break?.check}: ${report.first_break?.detail}); nothing is cut`,
    );
  return { log: report.log, walk };
}

/**
 * After the boundary is appended: the chain walked again (a cut that would
 * not verify is rolled back), and the checkpoint of the tree that ends with
 * the boundary stored and signed.
 */
export function sealCut(db: Db, log: string, options: CutOptions, prevSize: number | null) {
  const w = walkChain(db);
  if (w.failure !== null)
    throw new Error(
      `the cut does not verify (${w.failure.check}: ${w.failure.detail}); it is rolled back`,
    );
  const pos = w.leaves.length - 1;
  const point = {
    size: pos + 1,
    root: merkleRoot(w.leaves),
    head: w.hashes[pos] as string,
  };
  const checkpoint = storeCheckpoint(db, log, point, options.at, options.signer);
  return {
    pos,
    checkpoint,
    frontier: (from: number) => frontierOf(w.leaves.slice(0, from)),
    prevHash: (from: number) => (from === 0 ? null : (w.hashes[from - 1] as string)),
    consistency: prevSize === null ? [] : consistencyProof(w.leaves, prevSize),
    leaves: w.leaves,
  };
}

/** A cut file's name: the log's id, the kind, the number and the codec. */
export const cutFileName = (log: string, kind: "rollup" | "segment", n: number, codec: CutCodec) =>
  `${log.slice(0, 16)}-${kind}-${String(n).padStart(6, "0")}.json.${codec === "zstd" ? "zst" : "gz"}`;

export const sha256Hex = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/**
 * Rolls up the read events of the next seq range (see the module comment).
 * Returns a result with `n` null, having written nothing, when the range
 * holds no read event to move.
 */
export function rollupReads(db: Db, options: CutOptions & { through?: number }): CutResult {
  return db.transaction(() => {
    const { log, walk } = verifiedFirst(db, options);
    const state = cutState(walk);
    const head = readHead(db);
    const from = state.rollupFrom;
    const last = head?.seq ?? -1;
    const through = options.through ?? last;
    const nothing: CutResult = {
      kind: "rollup",
      n: null,
      file: null,
      sha256: null,
      bytes: 0,
      raw_bytes: 0,
      codec: null,
      events: 0,
      explanations: 0,
      kept: { asks: 0, granted: 0, named: 0 },
      from,
      through,
      checkpoint: null,
      snapshot: null,
      snapshot_skipped: null,
    };
    // No event since the last rollup: nothing to do, and nothing refused.
    if (options.through === undefined && last < from) return nothing;
    if (!Number.isSafeInteger(through) || through < from || through > last)
      throw new CutRefused(
        CUT_RULES.range,
        through > last
          ? `seq ${through} is beyond the log's last chained event (${last}); nothing is rolled up`
          : `the next rollup begins at seq ${from}, after the last one; ${through < from ? `seq ${through} is before it, so ` : ""}there is nothing to roll up`,
      );
    const rows = db
      .prepare(
        "SELECT seq, body FROM events WHERE op = 'read' AND seq >= ? AND seq <= ? ORDER BY seq",
      )
      .all(from, through);
    const explain = db.prepare(
      "SELECT read_id, rank, item_id, body FROM explanations WHERE read_id = ? ORDER BY rank",
    );
    const entry = db.prepare("SELECT pos, data FROM chain WHERE kind = 'event' AND seq = ?");
    const kept = { asks: 0, granted: 0, named: 0 };
    const moved: {
      seq: number;
      pos: number;
      data: string;
      text: string;
      body: MemoryEvent;
      rows: RollupFile["explanations"];
    }[] = [];
    for (const r of rows) {
      const text = String(r.body);
      const body = JSON.parse(text) as MemoryEvent;
      const seq = Number(r.seq);
      if (stubMark(body) !== null) continue;
      // What redaction rewrites (log/redact.ts, the chain's committed parts):
      // a moved event must hold none of it.
      if (committedParts(body).size > 0 || body.item !== undefined)
        throw new CutRefused(
          CUT_RULES.content,
          `read event ${seq} holds a part an erasure would rewrite (an item or a lint's evidence); a rollup moves only events that hold none, so nothing is rolled up`,
        );
      if (readAskedOf(body) !== null) {
        kept.asks++;
        continue;
      }
      if (namesMore(body)) {
        kept.named++;
        continue;
      }
      const ex = explain.all(String(body.id)).map((x) => ({
        read_id: String(x.read_id),
        rank: Number(x.rank),
        item_id: String(x.item_id),
        body: String(x.body),
      }));
      if (
        ex.some((x) => {
          const g = (JSON.parse(x.body) as { grants_used?: unknown }).grants_used;
          return Array.isArray(g) && g.length > 0;
        })
      ) {
        kept.granted++;
        continue;
      }
      const c = entry.get(seq);
      if (!c) throw new Error(`read event ${seq} is not chained`);
      moved.push({ seq, pos: Number(c.pos), data: String(c.data), text, body, rows: ex });
    }
    nothing.kept = kept;
    if (moved.length === 0) return nothing;
    const n = state.rollups + 1;
    const leaves: string[] = [];
    const stubs: string[] = [];
    const explanations: RollupFile["explanations"] = [];
    const update = db.prepare("UPDATE events SET body = ? WHERE seq = ?");
    const drop = db.prepare("DELETE FROM explanations WHERE read_id = ?");
    for (const m of moved) {
      const leaf = walk.leaves[m.pos] as string;
      const stub = stubOf(m.body, n, leaf);
      leaves.push(leaf);
      stubs.push(leafHashOf(stub));
      explanations.push(...m.rows);
      update.run(JSON.stringify(stub), m.seq);
      drop.run(String(m.body.id));
    }
    const saving = projectionAtCut(db, options.maxSnapshotChars);
    const boundary: RollupBoundary = {
      kind: "rollup",
      n,
      from,
      through,
      events: moved.length,
      leaves: merkleRoot(leaves),
      stubs: merkleRoot(stubs),
      explanations: merkleRoot(explanations.map(explanationLeaf)),
      prev: state.prev,
      // Card GV19: the projection as it stands, which the stubs left as it
      // was, saved with the cut when it equals the events; the boundary
      // commits to its digest.
      ...(saving.payload === null ? {} : { projection: snapshotDigest(saving.payload) }),
    };
    appendCutEntry(db, boundary);
    const sealed = sealCut(db, log, options, state.prev?.size ?? null);
    const snapshot =
      saving.payload === null
        ? null
        : storeSnapshot(db, saving.payload, {
            kind: "rollup",
            n,
            pos: sealed.pos,
            size: sealed.pos + 1,
            root: sealed.checkpoint.root,
            head: sealed.checkpoint.head,
            at: options.at,
          });
    const doc: RollupFile = {
      format: ROLLUP_FORMAT,
      version: CUT_FILE_VERSION,
      log,
      chain_version: 3,
      n,
      range: { from, through },
      root: sealed.checkpoint.root,
      prev: state.prev,
      frontier: sealed.frontier(sealed.pos),
      prev_hash: sealed.prevHash(sealed.pos) as string,
      consistency: sealed.consistency,
      pos: sealed.pos,
      boundary: chainText(boundary),
      events: moved.map((m) => ({ seq: m.seq, pos: m.pos, data: m.data, body: m.text })),
      explanations,
      checkpoint: fileCheckpoint(sealed.checkpoint),
    };
    const { bytes, codec, raw } = encodeCutFile(doc, options.codec);
    const file = cutFileName(log, "rollup", n, codec);
    const sha256 = sha256Hex(bytes);
    db.prepare(
      "INSERT INTO rollups (n, from_seq, through_seq, events, explanations, pos, size, root, file, sha256, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(
      n,
      from,
      through,
      moved.length,
      explanations.length,
      sealed.pos,
      sealed.pos + 1,
      sealed.checkpoint.root,
      file,
      sha256,
      options.at,
    );
    options.write(file, bytes);
    return {
      ...nothing,
      n,
      file,
      sha256,
      bytes: bytes.length,
      raw_bytes: raw,
      codec,
      events: moved.length,
      explanations: explanations.length,
      checkpoint: sealed.checkpoint,
      snapshot,
      snapshot_skipped: saving.skipped,
    };
  });
}

/** Where a rolled-up read went: its rollup's number, file and sha256. */
export interface RolledUp {
  rollup: number;
  file: string;
  sha256: string;
}

/**
 * The rollup that holds `event`'s reason and explanation rows, or null when
 * it is not a rolled-up read's stub (GV18's review: an explain of a read
 * whose rows left the log says where they went, rather than answer nothing).
 * Says nothing to an actor by itself: the caller has checked the read is the
 * actor's own, as Plane.explain does.
 */
export function rolledUpRead(db: Db, event: Pick<MemoryEvent, "op" | "reason">): RolledUp | null {
  const mark = stubMark(event);
  if (mark === null) return null;
  const row = db.prepare("SELECT file, sha256 FROM rollups WHERE n = ?").get(mark.rollup);
  if (!row) return null;
  return { rollup: mark.rollup, file: String(row.file), sha256: String(row.sha256) };
}

/**
 * Whether a read event's reason says more than its counts, a guard's mark
 * and a narrowing (GV18's review, finding 1): a reason the read path did not
 * write (an export, card E9.8; a scope listing, card E8.14; an older format),
 * or one naming a validity time (readValidAt), a by-id target
 * (readByIdTarget) or an agent's act for its person (clauseIn, card TW62).
 * The dogfood report, the Knowledge lineage, the subject access report and
 * the person's notices read those from the stored reason, so such a read
 * stays live. What a moved read's reason held beyond that, its counts, is
 * read from its file; nothing reads them from an old read but an explain.
 */
export function namesMore(body: MemoryEvent): boolean {
  return (
    parseReadReason(body.reason) === null ||
    readValidAt(body) !== null ||
    readByIdTarget(body) !== null ||
    clauseIn(body.reason) !== null
  );
}

const chainText = (v: unknown) => chainCanonical(v);
const leafHashOf = (v: unknown) => leafHash(chainCanonical(v));
