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
import type { Db, Row } from "../db/db.ts";
import { ERASURE_ID } from "../events.ts";
import { type MemoryEvent, type MemoryItem, Timestamp } from "../schema.ts";
import {
  ATTESTATION_KEY,
  attestationDigest,
  CHAIN_SEED,
  CHAIN_VERSION,
  CUT_VERSION,
  type CutPoint,
  chainCanonical,
  chainLink,
  chainTables,
  commitments,
  committedParts,
  eventRecord,
  type Genesis,
  LABEL_PARTS,
  leafHash,
  MAX_CHAIN_VERSION,
  type Manifest,
  manifestDigest,
  type RollupBoundary,
  readAttestations,
  readHead,
  type SealBoundary,
  stubMark,
  type VersionRecord,
} from "./chain.ts";
import { merkleRoot, rootsAt, TreeBuilder } from "./merkle.ts";
import { redacted, redactedLintReason } from "./redact.ts";

export type Verdict = "OK" | "FAILED" | "UNSIGNED";

/** The exit code of each verdict (world-model-mcp's): 0 OK, 1 FAILED, 3 UNSIGNED. */
export const VERDICT_EXIT: Readonly<Record<Verdict, number>> = { OK: 0, FAILED: 1, UNSIGNED: 3 };

export interface Check {
  name: string;
  ok: boolean;
  detail?: string;
}

/** Where the first broken link is. */
export interface Break {
  check: string;
  pos: number | null;
  seq: number | null;
  detail: string;
}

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
  counts: {
    /** Chain entries, the genesis included. */
    entries: number;
    /** Events chained. */
    events: number;
    /** Events appended before the chain began, which nothing vouches for. */
    unchained: number;
    /** Chained events an offboarding erased (no salt, in a manifest). */
    erased: number;
    manifests: number;
    checkpoints: number;
    /** Attestations chained, as a digest, with their events (version 2); counted from the entries, so in a failed report too. */
    attested: number;
    /** Attestation rows of events chained under version 1 or before the chain began: nothing vouches for them. */
    attestations_uncovered: number;
    /** Read events whose body a rollup moved to its file, leaving a stub (card GV18). */
    rolled_up: number;
    /** Rollup boundaries chained (card GV18). */
    rollups: number;
    /** Segment boundaries chained (card GV18). */
    seals: number;
  };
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

const COLUMNS = ["id", "op", "item_id", "actor", "scope_from", "scope_to", "decision"] as const;

/** A JSON object: not null, not an array. */
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** A list of seqs: non-negative integers. */
const isSeqs = (v: unknown): v is number[] =>
  Array.isArray(v) && v.every((x) => Number.isSafeInteger(x) && (x as number) >= 0);

function parsed(text: unknown): unknown {
  try {
    return JSON.parse(String(text));
  } catch {
    return undefined;
  }
}

interface Walk {
  checks: Check[];
  failure: Break | null;
  genesis: Genesis | null;
  version: number | null;
  leaves: string[];
  hashes: string[];
  counts: ChainReport["counts"];
  /** The cuts' boundaries, in chain order (card GV18). */
  cuts: ChainCut[];
}

/** A cut's boundary as the walk read it (card GV18). */
export interface ChainCut {
  pos: number;
  record: RollupBoundary | SealBoundary;
  /** The checkpoint the cut is sealed by: the tree up to and including its boundary. */
  point: CutPoint;
}

/** A rolled-up read event's stub as the walk read it. */
interface Stub {
  seq: number;
  pos: number;
  leaf: string;
  /** leafHash of the stub's canonical form, which the rollup's `stubs` root covers. */
  stub: string;
}

/** The rule a rollup or segment boundary must keep, or a reason it does not; `s` is the walk's state. */
const isCutPoint = (v: unknown): v is CutPoint | null =>
  v === null ||
  (isRecord(v) &&
    Number.isSafeInteger(v.size) &&
    typeof v.root === "string" &&
    /^[0-9a-f]{64}$/.test(v.root) &&
    Object.keys(v).length === 2);

const isHex = (v: unknown) => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
const isDigest = (v: unknown) => typeof v === "string" && /^sha256:[0-9a-f]{64}$/.test(v);
const isCount = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;

/**
 * A boundary's keys: "base" of them, or one more, the digest of the
 * projection snapshot saved with the cut (card GV19, log/snapshot.ts), which
 * a boundary card GV18 wrote before snapshots existed does not carry.
 */
const projectionShape = (v: Record<string, unknown>, base: number) =>
  "projection" in v
    ? isDigest(v.projection) && Object.keys(v).length === base + 1
    : Object.keys(v).length === base;

function rollupShape(v: Record<string, unknown>): boolean {
  return (
    v.kind === "rollup" &&
    Number.isSafeInteger(v.n) &&
    (v.n as number) >= 1 &&
    isCount(v.from) &&
    isCount(v.through) &&
    // A rollup moves at least one read event: one that moves none is never written.
    Number.isSafeInteger(v.events) &&
    (v.events as number) >= 1 &&
    isHex(v.leaves) &&
    isHex(v.stubs) &&
    isHex(v.explanations) &&
    isCutPoint(v.prev) &&
    projectionShape(v, 9)
  );
}

function sealShape(v: Record<string, unknown>): boolean {
  const seqs = v.seqs;
  return (
    v.kind === "seal" &&
    Number.isSafeInteger(v.n) &&
    (v.n as number) >= 1 &&
    isCount(v.from) &&
    isCount(v.events) &&
    (seqs === null ||
      (isRecord(seqs) &&
        isCount(seqs.from) &&
        isCount(seqs.through) &&
        Object.keys(seqs).length === 2)) &&
    isDigest(v.manifest) &&
    isHex(v.bodies) &&
    isCutPoint(v.prev) &&
    projectionShape(v, 8)
  );
}

const samePoint = (a: CutPoint | null, b: CutPoint | null) =>
  a === null || b === null ? a === b : a.size === b.size && a.root === b.root;

/** What the walk read: the chain's leaves, hashes and cuts, or where it broke (card GV18's cuts use it). */
export interface ChainWalk {
  failure: Break | null;
  genesis: Genesis | null;
  version: number | null;
  leaves: string[];
  hashes: string[];
  cuts: ChainCut[];
}

/** The chain walked up to `attestations`, as verifyChain walks it, without the checkpoints. */
export function walkChain(db: Db): ChainWalk {
  const w = walk(db);
  return {
    failure: w.failure,
    genesis: w.genesis,
    version: w.version,
    leaves: w.leaves,
    hashes: w.hashes,
    cuts: w.cuts,
  };
}

/** The checks up to `attestations`. */
function walk(db: Db): Walk {
  const checks: Check[] = [];
  const counts = {
    entries: 0,
    events: 0,
    unchained: 0,
    erased: 0,
    manifests: 0,
    checkpoints: 0,
    attested: 0,
    attestations_uncovered: 0,
    rolled_up: 0,
    rollups: 0,
    seals: 0,
  };
  const out: Walk = {
    checks,
    failure: null,
    genesis: null,
    version: null,
    leaves: [],
    hashes: [],
    counts,
    cuts: [],
  };
  const fail = (
    check: string,
    detail: string,
    pos: number | null = null,
    seq: number | null = null,
  ) => {
    checks.push({ name: check, ok: false, detail });
    out.failure = { check, pos, seq, detail };
    return out;
  };

  if (!chainTables(db))
    return fail("tables", "the log has no chain tables: migration 5 was never applied");
  checks.push({ name: "tables", ok: true });

  const rows = db.prepare("SELECT pos, kind, seq, data, hash FROM chain ORDER BY pos").all();
  const first = rows[0];
  if (first?.kind !== "genesis")
    return fail(
      "genesis",
      "the chain has no genesis at position 0: it never began, or it was cut",
      0,
    );
  const g = parsed(first.data);
  if (!isRecord(g)) return fail("genesis", "the genesis record is not a JSON object", 0);
  const genesis = g as unknown as Genesis;
  const genesisText = chainCanonical(genesis);
  if (
    genesisText !== String(first.data) ||
    genesis.kind !== "genesis" ||
    !Number.isSafeInteger(genesis.version) ||
    genesis.version < 1 ||
    // A chain begins at CHAIN_VERSION at most; CUT_VERSION is reached only by
    // a cut's version entry (card GV18).
    genesis.version > CHAIN_VERSION ||
    typeof genesis.log !== "string" ||
    !/^[0-9a-f]+$/.test(genesis.log) ||
    !Number.isSafeInteger(genesis.start) ||
    genesis.start < 0
  )
    return fail(
      "genesis",
      `the genesis record is not one this chain writes: ${String(first.data)}`,
      0,
    );
  const genesisLeaf = leafHash(genesisText);
  const genesisHash = chainLink(CHAIN_SEED, genesisLeaf);
  if (genesisHash !== String(first.hash))
    return fail("genesis", "the genesis's hash does not link from the chain's seed", 0);
  out.genesis = genesis;
  out.version = genesis.version;
  out.leaves.push(genesisLeaf);
  out.hashes.push(genesisHash);
  // The tree kept while walking, so a cut's root costs O(log n) (GV18's review).
  const tree = new TreeBuilder();
  tree.push(genesisLeaf);
  checks.push({ name: "genesis", ok: true });

  const events = new Map<number, Row>();
  for (const row of db
    .prepare(
      "SELECT seq, id, op, item_id, actor, scope_from, scope_to, decision, body FROM events ORDER BY seq",
    )
    .all())
    events.set(Number(row.seq), row);
  const bodies = new Map<number, MemoryEvent>();
  const given = new Map<number, Record<string, string>>();
  const entryPos = new Map<number, number>();
  /** seq to the position of the first manifest that names it. */
  const named = new Map<number, number>();
  /** By position, the seq of an event entry, null for any other entry. */
  const entrySeq: (number | null)[] = [null];
  /** Erase events a manifest already named: each belongs to one manifest only. */
  const usedErase = new Set<number>();
  /** Events chained under version 2, by seq, to the attestation digest their entry names (undefined: none). */
  const digests = new Map<number, string | undefined>();
  let version = genesis.version;
  let next = genesis.start;
  let prev = genesisHash;
  // Cuts (card GV18): stubs by the rollup they name, the seqs a boundary
  // claimed, and where the next rollup and segment must begin.
  const stubs = new Map<number, Stub[]>();
  const doneRollups = new Set<number>();
  const stubIds = new Set<string>();
  let rollupFrom = genesis.start;
  let sealFrom = 0;
  let lastCut: CutPoint | null = null;

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] as Row;
    const pos = Number(row.pos);
    if (pos !== i) return fail("links", `position ${i} is missing: the next entry is at ${pos}`, i);
    let record: string | undefined;
    /** Set instead of `record` for a stub, whose leaf it names. */
    let stubLeaf: string | undefined;
    let cut: RollupBoundary | SealBoundary | undefined;
    if (row.kind === "event") {
      const seq = row.seq === null ? null : Number(row.seq);
      if (seq !== next)
        return fail("links", `the entry chains seq ${seq}, where seq ${next} comes next`, pos, seq);
      const stored = events.get(seq);
      if (!stored)
        return fail("links", `event ${seq} is chained but not in the log: deleted`, pos, seq);
      const b = parsed(stored.body);
      if (!isRecord(b)) return fail("links", `event ${seq}'s body is not a JSON object`, pos, seq);
      const body = b as unknown as MemoryEvent;
      if (body.seq !== seq)
        return fail("links", `event ${seq}'s body says seq ${String(body.seq)}: moved`, pos, seq);
      for (const column of COLUMNS)
        if ((stored[column] ?? null) !== (body[column] ?? null))
          return fail(
            "links",
            `event ${seq}'s ${column} column (${String(stored[column])}) differs from its body (${String(body[column])})`,
            pos,
            seq,
          );
      const c = parsed(row.data);
      if (!isRecord(c) || !Object.values(c).every((v) => typeof v === "string"))
        return fail(
          "links",
          `event ${seq}'s commitments are not a JSON object of strings`,
          pos,
          seq,
        );
      const { [ATTESTATION_KEY]: digest, ...commits } = c as Record<string, string>;
      if (digest !== undefined && version < 2)
        return fail(
          "links",
          `event ${seq}'s entry carries an attestation digest under chain version ${version}, which chains none`,
          pos,
          seq,
        );
      // A label part (card GV9) is committed only where the item held it, and
      // an erasure drops it, so an entry may name one the body no longer
      // holds; the commitments check then requires a chained erasure.
      const bodyParts = new Set<string>(committedParts(body).keys());
      if (isRecord(body.item))
        for (const part of LABEL_PARTS) if (part in commits) bodyParts.add(part);
      const expected = [...bodyParts].sort().join(",");
      if (Object.keys(commits).sort().join(",") !== expected)
        return fail(
          "links",
          `event ${seq} commits to [${Object.keys(commits).sort().join(", ")}], where its body has [${expected}]`,
          pos,
          seq,
        );
      const mark = stubMark(body);
      if (mark !== null) {
        // A rolled-up read event (card GV18): its leaf is the one its stub
        // names, which the stored hash pins; the rollup's boundary, chained
        // after it (and so under chain version 3, which the cut moved the
        // chain to after the event), commits to the stub and the leaf, and a
        // stub no boundary names fails below.
        if (doneRollups.has(mark.rollup))
          return fail(
            "links",
            `event ${seq} is a stub of rollup ${mark.rollup}, whose boundary is chained before it: no rollup made it`,
            pos,
            seq,
          );
        stubLeaf = mark.leaf;
        const list = stubs.get(mark.rollup) ?? [];
        list.push({ seq, pos, leaf: mark.leaf, stub: leafHash(chainCanonical(body)) });
        stubs.set(mark.rollup, list);
        stubIds.add(String(body.id));
        counts.rolled_up++;
      } else record = eventRecord(body, c as Record<string, string>);
      if (version >= 2) digests.set(seq, digest);
      bodies.set(seq, body);
      given.set(seq, commits);
      entryPos.set(seq, pos);
      counts.events++;
      next++;
    } else if (row.kind === "manifest") {
      const m = parsed(row.data);
      if (!isRecord(m) || m.kind !== "manifest" || !isSeqs(m.redacted) || !isSeqs(m.erase))
        return fail(
          "links",
          "a manifest record is not one this chain writes: its redacted and erase fields must be lists of seqs",
          pos,
        );
      const manifest = m as unknown as Manifest;
      record = chainCanonical(manifest);
      if (record !== String(row.data))
        return fail("links", "a manifest record is not in the chain's canonical form", pos);
      if (manifest.redacted.length > 0 && manifest.erase.length === 0)
        return fail(
          "links",
          `the manifest names ${manifest.redacted.length} redacted events but no erase event: a redaction no offboarding made`,
          pos,
        );
      // An offboarding appends its erase events and then its manifest in one
      // transaction, so its erase events are exactly the entries just before
      // it, and no other manifest names them (review E1.6-12, the lead's
      // rule): a forger must append a fresh, visible erase event.
      const k = manifest.erase.length;
      for (let t = 0; t < k; t++)
        if (entrySeq[pos - k + t] !== manifest.erase[t])
          return fail(
            "links",
            `the manifest's erase events [${manifest.erase.join(", ")}] are not the entries chained just before it, as an offboarding appends them`,
            pos,
          );
      for (const seq of manifest.erase) {
        if (usedErase.has(seq))
          return fail(
            "links",
            `erase event ${seq} is named by an earlier manifest; each belongs to one`,
            pos,
            seq,
          );
        usedErase.add(seq);
      }
      const erasedItems = new Set<string>();
      for (const seq of manifest.erase) {
        const erase = bodies.get(seq);
        if (erase?.decision !== "allow" || erase.op !== "retire" || erase.policy_id !== ERASURE_ID)
          return fail(
            "links",
            `the manifest names seq ${seq} as an erase event, which no erase event chained before it is`,
            pos,
            seq,
          );
        if (typeof erase.item_id === "string") erasedItems.add(erase.item_id);
      }
      for (const seq of manifest.redacted) {
        const redactedEvent = bodies.get(seq);
        // An item event the manifest names must be about an item its erase
        // events erased; a lint event may be about another item, whose
        // evidence named an erased one, and is accepted beside an erase event.
        if (
          redactedEvent?.item !== undefined &&
          redactedEvent.item !== null &&
          !erasedItems.has(String(redactedEvent.item_id))
        )
          return fail(
            "links",
            `the manifest names event ${seq}, whose item ${String(redactedEvent.item_id)} is not among the items its erase events erased`,
            pos,
            seq,
          );
        if (!named.has(seq)) named.set(seq, pos);
      }
      counts.manifests++;
    } else if (row.kind === "version") {
      const v = parsed(row.data);
      if (!isRecord(v) || v.kind !== "version" || !Number.isSafeInteger(v.version))
        return fail("links", "a version record is not one this chain writes", pos);
      record = chainCanonical(v as unknown as VersionRecord);
      if (record !== String(row.data))
        return fail("links", "a version record is not one this chain writes", pos);
      const to = v.version as number;
      if (to !== version + 1 || to > MAX_CHAIN_VERSION)
        return fail(
          "links",
          `the version entry moves the chain to version ${to}, which is not the next version after ${version} (this verifier knows up to ${MAX_CHAIN_VERSION})`,
          pos,
        );
      version = to;
    } else if (row.kind === "rollup" || row.kind === "seal") {
      // A cut's boundary (card GV18, chain version 3).
      const v = parsed(row.data);
      const kind = String(row.kind);
      if (version < CUT_VERSION)
        return fail(
          "links",
          `a ${kind} boundary is chained under chain version ${version}, which has no cuts`,
          pos,
        );
      if (!isRecord(v) || !(kind === "rollup" ? rollupShape(v) : sealShape(v)))
        return fail("links", `a ${kind} boundary is not one this chain writes`, pos);
      record = chainCanonical(v);
      if (record !== String(row.data))
        return fail("links", `a ${kind} boundary is not in the chain's canonical form`, pos);
      cut = v as unknown as RollupBoundary | SealBoundary;
      if (!samePoint(cut.prev, lastCut))
        return fail(
          "links",
          `${kind} ${cut.n} names the previous cut as ${cut.prev === null ? "none" : `size ${cut.prev.size}`}, where the chain's previous cut is ${lastCut === null ? "none" : `at size ${lastCut.size}`}: the chain of cut checkpoints is broken`,
          pos,
        );
      if (cut.kind === "rollup") {
        const b = cut;
        if (b.n !== counts.rollups + 1)
          return fail(
            "links",
            `rollup ${b.n} is chained where rollup ${counts.rollups + 1} comes next`,
            pos,
          );
        if (b.from !== rollupFrom || b.through < b.from || b.through > next - 1)
          return fail(
            "links",
            `rollup ${b.n} covers seqs ${b.from} to ${b.through}, where it must begin at seq ${rollupFrom} and end at a seq chained before it (${next - 1})`,
            pos,
          );
        const mine = stubs.get(b.n) ?? [];
        stubs.delete(b.n);
        doneRollups.add(b.n);
        const outside = mine.find((s) => s.seq < b.from || s.seq > b.through);
        if (outside !== undefined)
          return fail(
            "links",
            `event ${outside.seq} is a stub of rollup ${b.n}, which covers seqs ${b.from} to ${b.through}`,
            outside.pos,
            outside.seq,
          );
        if (
          mine.length !== b.events ||
          merkleRoot(mine.map((s) => s.leaf)) !== b.leaves ||
          merkleRoot(mine.map((s) => s.stub)) !== b.stubs
        )
          return fail(
            "links",
            `rollup ${b.n} commits to ${b.events} stubs, and the events table holds ${mine.length} that ${mine.length === b.events ? "do not match it: a stub was edited, or a body put back" : "it names"}`,
            pos,
          );
        rollupFrom = b.through + 1;
        counts.rollups++;
      } else {
        const b = cut;
        if (b.n !== counts.seals + 1)
          return fail(
            "links",
            `seal ${b.n} is chained where seal ${counts.seals + 1} comes next`,
            pos,
          );
        const held = entrySeq.slice(sealFrom).filter((s): s is number => s !== null);
        const seqs =
          held.length === 0 ? null : { from: held[0] as number, through: held.at(-1) as number };
        const manifest = out.cuts
          .filter((c) => c.record.kind === "seal")
          .map((c) => ({
            n: c.record.n,
            from: (c.record as SealBoundary).from,
            through: c.pos,
            size: c.point.size,
            root: c.point.root,
          }));
        if (
          b.from !== sealFrom ||
          b.events !== held.length ||
          chainCanonical(b.seqs) !== chainCanonical(seqs) ||
          b.manifest !== manifestDigest(manifest)
        )
          return fail(
            "links",
            `seal ${b.n} does not describe the entries from chain position ${sealFrom} to it (${held.length} events) or the segments before it`,
            pos,
          );
        sealFrom = pos + 1;
        counts.seals++;
      }
    } else {
      return fail(
        "links",
        `an entry of kind ${String(row.kind)} is not one this chain writes`,
        pos,
      );
    }
    const leaf = stubLeaf ?? leafHash(record as string);
    const hash = chainLink(prev, leaf);
    if (hash !== String(row.hash))
      return fail(
        "links",
        stubLeaf === undefined
          ? "the entry does not recompute: it, or one before it, was changed"
          : "the stub's leaf does not recompute the entry: the stub was edited, or an entry before it was changed",
        pos,
        row.seq === null ? null : Number(row.seq),
      );
    entrySeq.push(row.kind === "event" ? Number(row.seq) : null);
    out.leaves.push(leaf);
    tree.push(leaf);
    out.hashes.push(hash);
    out.version = version;
    prev = hash;
    if (cut !== undefined) {
      lastCut = { size: pos + 1, root: tree.root() };
      out.cuts.push({ pos, record: cut, point: lastCut });
    }
  }
  const stray = [...stubs.entries()][0];
  if (stray !== undefined) {
    const s = stray[1][0] as Stub;
    return fail(
      "links",
      `event ${s.seq} is a stub of rollup ${stray[0]}, which no boundary chains: its body was swapped for a stub no rollup made`,
      s.pos,
      s.seq,
    );
  }
  if (stubIds.size > 0) {
    // A rolled-up read's explanation rows went to its file with its body.
    for (const r of db.prepare("SELECT DISTINCT read_id FROM explanations").all())
      if (stubIds.has(String(r.read_id)))
        return fail(
          "links",
          `read ${String(r.read_id)} was rolled up, yet explanation rows of it are in the log: put back or never moved`,
        );
  }
  counts.entries = rows.length;
  checks.push({ name: "links", ok: true });

  const head = readHead(db);
  const lastSeq = next - 1;
  if (!head) return fail("anchor", "the head row (chain_head) is gone");
  if (head.size !== rows.length || head.hash !== prev || head.seq !== lastSeq)
    return fail(
      "anchor",
      `the head row says ${head.size} entries ending in seq ${head.seq}, where the chain holds ${rows.length} ending in seq ${lastSeq}: its tail was cut, or the head was moved`,
    );
  const beyond = [...events.keys()].filter((s) => s > lastSeq).sort((a, b) => a - b);
  if (beyond.length > 0)
    return fail(
      "anchor",
      `event ${beyond[0]} is not chained: appended by a writer that does not keep the chain, or inserted`,
      null,
      beyond[0] ?? null,
    );
  counts.unchained = [...events.keys()].filter((s) => s < genesis.start).length;
  checks.push({ name: "anchor", ok: true });

  const salts = new Map<number, string>();
  for (const row of db.prepare("SELECT seq, salt FROM chain_salts").all())
    salts.set(Number(row.seq), String(row.salt));
  for (const [seq, body] of bodies) {
    const pos = entryPos.get(seq) ?? null;
    const commits = given.get(seq) ?? {};
    const parts = Object.keys(commits).length;
    const salt = salts.get(seq);
    const manifest = named.get(seq);
    if (manifest !== undefined && manifest > (pos ?? 0)) {
      if (salt !== undefined)
        return fail("commitments", `event ${seq} was erased but its salt was kept`, pos, seq);
      if (!holdsMarker(body))
        return fail(
          "commitments",
          `event ${seq} was erased, but its redacted parts no longer hold the redaction marker: rewritten after the erasure`,
          pos,
          seq,
        );
      if (parts > 0) counts.erased++;
      continue;
    }
    if (parts === 0) {
      if (salt !== undefined)
        return fail("commitments", `event ${seq} commits to nothing, yet has a salt`, pos, seq);
      continue;
    }
    if (salt === undefined)
      return fail(
        "commitments",
        `event ${seq}'s salt is gone and no chained manifest names it: a redaction no offboarding made, or a deleted salt`,
        pos,
        seq,
      );
    const recomputed = commitments(body, Buffer.from(salt, "hex"));
    for (const part of Object.keys(commits))
      if (recomputed[part] !== commits[part])
        return fail(
          "commitments",
          `event ${seq}'s ${part} does not match its commitment: edited`,
          pos,
          seq,
        );
  }
  for (const seq of salts.keys())
    if (!bodies.has(seq))
      return fail(
        "commitments",
        `a salt is stored for seq ${seq}, which the chain does not hold`,
        null,
        seq,
      );
  checks.push({ name: "commitments", ok: true });

  // Attestations (card E1.9): from version 2 each chained event has exactly
  // the row its entry's digest names.
  const attestationRows = readAttestations(db);
  // Counted from the entries, so a failed report counts them all too (review
  // of card E1.9, finding 6).
  counts.attested = [...digests.values()].filter((d) => d !== undefined).length;
  for (const [seq, digest] of digests) {
    const pos = entryPos.get(seq) ?? null;
    const row = attestationRows.get(seq);
    if (digest === undefined) {
      if (row !== undefined)
        return fail(
          "attestations",
          `event ${seq} has an attestation row, but was chained without one: the row was added after`,
          pos,
          seq,
        );
      continue;
    }
    if (row === undefined)
      return fail(
        "attestations",
        `event ${seq} was chained with an attestation, and its row is gone: deleted`,
        pos,
        seq,
      );
    if (attestationDigest(row) !== digest)
      return fail(
        "attestations",
        `event ${seq}'s attestation row does not match the digest chained with it: edited`,
        pos,
        seq,
      );
  }
  for (const seq of attestationRows.keys()) {
    if (digests.has(seq)) continue;
    if (!events.has(seq))
      return fail(
        "attestations",
        `an attestation row names seq ${seq}, which the log does not hold`,
        null,
        seq,
      );
    // Nothing vouches for an uncovered row, but it must at least name the
    // event at its seq (review of card E1.9, finding 8).
    const rowEvent = attestationRows.get(seq)?.event_id;
    if (rowEvent !== String(events.get(seq)?.id))
      return fail(
        "attestations",
        `the attestation row at seq ${seq} names event ${rowEvent}, which is not the event at that seq`,
        null,
        seq,
      );
    counts.attestations_uncovered++;
  }
  checks.push({ name: "attestations", ok: true });
  return out;
}

/** Whether an erased event's redacted parts hold the marker: redacting it again changes nothing. */
function holdsMarker(event: MemoryEvent): boolean {
  const it = event.item as unknown;
  if (it !== undefined && it !== null) {
    if (!isRecord(it) || !isRecord(it.provenance)) return false;
    if (chainCanonical(redacted(it as unknown as MemoryItem)) !== chainCanonical(it)) return false;
  }
  if (event.op === "lint")
    return typeof event.reason === "string" && redactedLintReason(event.reason) === event.reason;
  return true;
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
 * in order, stopping at the first broken link.
 */
export function verifyChain(db: Db, options: VerifyOptions = {}): ChainReport {
  return verifyChainWalk(db, options).report;
}

/** verifyChain's report and the walk it read (card GV18: a cut reads the leaves it verified). */
export function verifyChainWalk(
  db: Db,
  options: VerifyOptions = {},
): { report: ChainReport; walk: ChainWalk } {
  const w = walk(db);
  const report = judgeWalk(db, w, options);
  return {
    report,
    walk: {
      failure: report.first_break,
      genesis: w.genesis,
      version: w.version,
      leaves: w.leaves,
      hashes: w.hashes,
      cuts: w.cuts,
    },
  };
}

function judgeWalk(db: Db, w: Walk, options: VerifyOptions): ChainReport {
  const notes: string[] = [];
  const report: ChainReport = {
    verdict: "FAILED",
    checks: w.checks,
    first_break: w.failure,
    log: w.genesis?.log ?? null,
    version: w.version,
    counts: w.counts,
    head:
      w.failure === null
        ? { size: w.leaves.length, hash: w.hashes.at(-1) as string, root: merkleRoot(w.leaves) }
        : null,
    notes,
  };
  const fail = (check: string, detail: string) => {
    w.checks.push({ name: check, ok: false, detail });
    report.first_break = { check, pos: null, seq: null, detail };
    return report;
  };
  if (w.failure !== null || !w.genesis) return report;
  const log = w.genesis.log;
  const size = w.leaves.length;
  // Every stored and held checkpoint's root in one pass over the leaves (GV18's review),
  // where each was a merkleRoot over a slice; a size not asked for is computed alone.
  const stored = storedCheckpoints(db);
  const sizes = [...stored, ...(options.held ?? [])].flatMap((c) => {
    const n = typeof c.note === "string" ? parseNote(c.note) : null;
    return n === null ? [] : [n.size];
  });
  const roots = rootsAt(w.leaves, sizes);
  const rootAt = (n: number) => roots.get(n) ?? merkleRoot(w.leaves.slice(0, n));

  /** Whether a checkpoint at a size the chain holds recomputes, and whether its signature counts. */
  const judge = (c: Checkpoint, what: string): string | { signed: boolean; size: number } => {
    const f = typeof c.note === "string" ? parseNote(c.note) : null;
    if (!f) return `${what} is not a checkpoint note this log writes`;
    if (f.log !== log) return `${what} is of log ${f.log}, not this log (${log})`;
    if (f.size < 1 || f.size > size)
      return `${what} covers ${f.size} entries, but the chain holds ${size}: its tail was cut`;
    if (rootAt(f.size) !== f.root || w.hashes[f.size - 1] !== f.head)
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
