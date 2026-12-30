// The files a cut of the log writes, and their verification (card GV18, ADR
// 0038's amendment of 2026-12-23). Two cuts write one: a rollup (log/
// rollup.ts) moves the bodies of a seq range's read events and their
// explanation rows out of the live tables into a rollup file; a seal (log/
// segment.ts) copies the chain from the previous segment to the head into a
// segment file. Each cut appends a boundary entry to the chain (log/chain.ts,
// chain version 3) and a checkpoint of the tree that ends with it, signed with
// the operator's key as `engram log checkpoint` signs (C2SP body, RFC 6962
// root), which the file carries.
//
// The format. One JSON document, compressed: zstd from Node's own zlib where
// it offers it (Node 24 does), else gzip with its header's operating system
// byte set to 255 (unknown) and no time, so the bytes depend only on the
// document; the reader tells the two apart by their magic numbers. The
// document is written with its keys in a fixed order, so a cut's compressed
// bytes are deterministic for its events, its time and its key (Ed25519
// signatures are deterministic). A header (the format, the file version,
// the log's id, the chain version, the cut's number and range, its
// checkpoint's root and the previous cut's checkpoint), then what the cut
// holds, then the checkpoint.
//
// Verification alone. A file carries the frontier of the tree before its
// first entry (log/merkle.ts: the roots of the perfect subtrees, RFC 9162's
// compact range) and the chain hash before it, so its own entries recompute
// the root and head its checkpoint signs with no other part of the log: a
// rollup's one entry is its boundary, whose record commits to the moved
// bodies' leaves, their stubs and their explanation rows; a segment's are
// every entry it holds, its boundary last, which commits to its bodies as
// the file holds them and to its manifest of the segments before it. A
// consistency proof (RFC 9162 section 2.1.4) from the previous cut's
// checkpoint to its own shows the later tree extends the earlier. Several
// segment files given together must follow one another: numbers one apart,
// each beginning where the one before ended, each named in its successor's
// manifest by the checkpoint it carries. Against a log, a file's boundary
// must be the chain's entry at its position and its checkpoint the chain's
// at that size.
//
// A part of a seal (card GV68, log/segment.ts) ends before entries the chain
// already holds, so its boundary is not its last entry: its file, version 2,
// carries the boundary and its position as a rollup's does, the frontier and
// hash are those before the boundary, and the boundary commits to the root of
// the leaves the file's entries recompute. Every other file is version 1,
// written and read as before the card. Files are read one at a time: what is
// kept of a file once checked is a few hashes.
import {
  gunzipSync,
  gzipSync,
  constants as Z,
  zstdCompressSync,
  zstdDecompressSync,
} from "node:zlib";
import { isSealed } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import { type MemoryEvent, type MemoryItem, PersonScope } from "../schema.ts";
import { keptForms } from "../text.ts";
import {
  ATTESTATION_KEY,
  type AttestationRecord,
  attestationMatches,
  CUT_VERSION,
  type CutPoint,
  chainCanonical,
  chainLink,
  eventRecord,
  LABEL_PARTS,
  leafHash,
  type ManifestEntry,
  manifestDigest,
  type RollupBoundary,
  type SealBoundary,
  stubMark,
  stubOf,
} from "./chain.ts";
import {
  extendFrontier,
  type Frontier,
  frontierRoot,
  merkleRoot,
  verifyConsistency,
  wellFormedFrontier,
} from "./merkle.ts";
import { redacted } from "./redact.ts";
import {
  type ChainReport,
  type ChainWalk,
  type Checkpoint,
  parseNote,
  type SignatureCheck,
  type VerifyOptions,
  verifyChainWalk,
} from "./verify.ts";

export const ROLLUP_FORMAT = "engram.log.rollup";
export const SEGMENT_FORMAT = "engram.log.segment";
/** The cut file format's version. */
export const CUT_FILE_VERSION = 1;
/** The version of the file of a seal's part that others follow (card GV68), which a reader before it does not know. */
export const PART_FILE_VERSION = 2;

/** How a cut file is compressed. */
export type CutCodec = "zstd" | "gzip";

/** The zstd level a cut is written at: a fixed level, so the bytes are deterministic. */
export const ZSTD_LEVEL = 12;

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
const GZIP_MAGIC = Buffer.from([0x1f, 0x8b]);

/** Whether this Node offers zstd (Node 24 does; earlier ones may not). */
export const hasZstd = (): boolean => typeof zstdCompressSync === "function";

/** `text` compressed: zstd at ZSTD_LEVEL with its content checksum, else gzip with a normalised header. */
export function compressCut(text: string, codec?: CutCodec) {
  return compressBytes(Buffer.from(text, "utf8"), codec);
}

function compressBytes(input: Buffer, codec: CutCodec = hasZstd() ? "zstd" : "gzip") {
  if (codec === "zstd") {
    const bytes = zstdCompressSync(input, {
      params: {
        [Z.ZSTD_c_compressionLevel]: ZSTD_LEVEL,
        [Z.ZSTD_c_checksumFlag]: 1,
      },
    });
    return { bytes, codec, raw: input.length };
  }
  const bytes = gzipSync(input, { level: 9 });
  // RFC 1952: bytes 4 to 7 are the time (zlib writes 0) and byte 9 the
  // operating system, which zlib sets from the platform it was built for.
  bytes[9] = 0xff;
  return { bytes, codec, raw: input.length };
}

/** A cut file that cannot be read: not compressed as a cut is, or not its JSON. */
export class CutFileError extends Error {
  override readonly name = "CutFileError";
}

/** The text of a cut file and its codec, by its magic number. */
export function decompressCut(bytes: Uint8Array): { text: string; codec: CutCodec } {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (b.subarray(0, 4).equals(ZSTD_MAGIC)) {
      if (!hasZstd()) throw new CutFileError("the file is zstd, which this Node does not offer");
      return { text: zstdDecompressSync(b).toString("utf8"), codec: "zstd" };
    }
    if (b.subarray(0, 2).equals(GZIP_MAGIC))
      return { text: gunzipSync(b).toString("utf8"), codec: "gzip" };
  } catch (e) {
    if (e instanceof CutFileError) throw e;
    throw new CutFileError(
      `the file does not decompress (${(e as Error).message}): truncated or edited`,
    );
  }
  throw new CutFileError("the file is neither zstd nor gzip: not a cut file");
}

/** A chain entry a segment holds; an event entry carries its body as the file holds it. */
export interface SegmentEntry {
  pos: number;
  kind: string;
  seq: number | null;
  /** The entry's data as the chain table holds it (commitments, a record). */
  data: string;
  /** An event's body as the file holds it (as stored, parts sealed in the file where `sealed` says). */
  body?: string;
  /** The parts of the body the segment sealed under the scope's data key (card GV18, step 3). */
  sealed?: string[];
}

/** What every cut file begins with. */
interface CutHeaderFields {
  version: number;
  log: string;
  chain_version: number;
  n: number;
  /** The checkpoint's root. */
  root: string;
  /** The previous cut's checkpoint, of either kind; null for the first. */
  prev: CutPoint | null;
  /** The frontier of the tree before the file's first entry. */
  frontier: Frontier;
  /** The chain hash before the file's first entry. */
  prev_hash: string;
  /** RFC 9162 consistency proof from `prev` to the checkpoint. */
  consistency: string[];
}

export interface RollupFile extends CutHeaderFields {
  format: typeof ROLLUP_FORMAT;
  range: { from: number; through: number };
  /** The boundary's chain position. */
  pos: number;
  /** The boundary's record, as chained. */
  boundary: string;
  events: { seq: number; pos: number; data: string; body: string }[];
  explanations: { read_id: string; rank: number; item_id: string; body: string }[];
  checkpoint: Checkpoint;
}

export interface SegmentFile extends CutHeaderFields {
  format: typeof SEGMENT_FORMAT;
  /** Its first chain position and its last: its boundary's, or in a part (card GV68) the last entry it holds. */
  from: number;
  through: number;
  /** A part's boundary (card GV68): its chain position and its record, as chained. */
  pos?: number;
  boundary?: string;
  seqs: { from: number; through: number } | null;
  entries: SegmentEntry[];
  attestations: AttestationRecord[];
  manifest: ManifestEntry[];
  checkpoint: Checkpoint;
}

/**
 * A file as given to the verifier. `bytes` is read once, when the file's turn
 * comes, so a getter that reads the file then keeps no other file's bytes in
 * memory (card GV68).
 */
export interface CutFile {
  name: string;
  readonly bytes: Uint8Array;
}

/** An explanation row a rollup moved, as its file holds it. */
type ExplanationRow = RollupFile["explanations"][number];

/** The leaf of an explanation row a rollup moved. */
export const explanationLeaf = (row: ExplanationRow): string => explanationTexts(row).leaf;

/**
 * An explanation row's leaf and its text in the file, its strings escaped once
 * for both (card GV59d6: a rollup writes ten of these a read): the leaf is
 * over the row in the chain's canonical form, its members by name, and the
 * file holds them as they were always written.
 */
export function explanationTexts(row: ExplanationRow): { leaf: string; text: string } {
  const read = JSON.stringify(row.read_id);
  const rank = chainCanonical(row.rank);
  const item = JSON.stringify(row.item_id);
  const body = JSON.stringify(row.body);
  return {
    leaf: leafHash(`{"body":${body},"item_id":${item},"rank":${rank},"read_id":${read}}`),
    text: `{"read_id":${read},"rank":${rank},"item_id":${item},"body":${body}}`,
  };
}

/** One file's verdict. */
export interface CutFileReport {
  file: string;
  kind: "rollup" | "seal" | null;
  n: number | null;
  ok: boolean;
  /** The first check that failed, and why; null when none did. */
  check: string | null;
  detail: string | null;
  /** Whether its checkpoint's signature verified under the pinned key. */
  signed: boolean;
  /** Its checkpoint's size and root, its log's id and codec, once read. */
  size: number | null;
  root: string | null;
  log: string | null;
  codec: CutCodec | null;
  /** The read events or chain entries it holds. */
  events: number | null;
  /** Set for a part of a seal that others follow (card GV68): it is never the last of its seal's files. */
  part?: true;
}

export interface CutsReport {
  ok: boolean;
  files: CutFileReport[];
  /** The first file that failed, with its check; null when every file held. */
  first_break: { file: string; check: string; detail: string } | null;
}

const HEX = /^[0-9a-f]{64}$/;
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const samePoint = (a: CutPoint | null, b: CutPoint | null) =>
  a === null || b === null ? a === b : a.size === b.size && a.root === b.root;

class Failed extends Error {
  readonly check: string;
  constructor(check: string, detail: string) {
    super(detail);
    this.check = check;
  }
}
const need = (ok: unknown, check: string, detail: string) => {
  if (!ok) throw new Failed(check, detail);
};

/** A checked file, with what the sequence and log checks read; never its document (card GV68). */
interface Read {
  report: CutFileReport;
  /** A segment's first and last position, and the segment before it as its manifest names it. */
  segment?: { from: number; through: number; before: ManifestEntry | undefined };
  /** The boundary's position and record text. */
  pos?: number;
  boundary?: string;
  head?: string;
}

/** The checkpoint: the note recomputes from the file's own entries; its signature counts under the pin. */
function checkCheckpoint(
  f: RollupFile | SegmentFile,
  pos: number,
  leaves: readonly string[],
  options: { verify?: SignatureCheck; pin?: string },
): { signed: boolean; head: string } {
  const cp = f.checkpoint;
  need(
    isRecord(cp) && typeof cp.note === "string",
    "checkpoint",
    "the file carries no checkpoint note",
  );
  const note = parseNote(cp.note);
  need(note !== null, "checkpoint", "the file's checkpoint is not a note this log writes");
  const n = note as NonNullable<typeof note>;
  need(n.log === f.log, "checkpoint", `the checkpoint is of log ${n.log}, the file of ${f.log}`);
  need(
    n.size === pos + 1,
    "checkpoint",
    `the checkpoint covers ${n.size} entries, where the file ends at chain position ${pos}`,
  );
  need(n.root === f.root, "checkpoint", "the header's root is not the checkpoint's");
  need(
    wellFormedFrontier(f.frontier) && f.frontier.size === pos + 1 - leaves.length,
    "checkpoint",
    "the file's frontier is not the tree before its first entry",
  );
  need(
    typeof f.prev_hash === "string" && HEX.test(f.prev_hash),
    "checkpoint",
    "the file carries no chain hash before its first entry",
  );
  const root = frontierRoot(extendFrontier(f.frontier, leaves));
  let head = f.prev_hash;
  for (const leaf of leaves) head = chainLink(head, leaf);
  need(
    root === n.root && head === n.head,
    "checkpoint",
    "the file's entries do not recompute the root and head its checkpoint signs: an entry was edited, deleted, reordered or added",
  );
  let signed = false;
  if (cp.signature !== null || cp.key !== null) {
    need(
      typeof cp.signature === "string" && typeof cp.key === "string",
      "signature",
      "the checkpoint's signature or key is missing",
    );
    if (options.pin !== undefined)
      need(
        cp.key === options.pin,
        "signature",
        "the checkpoint is signed by a key other than the pinned one: re-signed",
      );
    if (options.verify !== undefined) {
      need(
        options.verify(Buffer.from(cp.note, "utf8"), cp.signature as string, cp.key as string),
        "signature",
        "the checkpoint's signature does not verify",
      );
      signed = options.pin !== undefined;
    }
  } else if (options.pin !== undefined) throw new Failed("signature", "the checkpoint is unsigned");
  // The previous cut's checkpoint is a prefix of this one.
  need(
    f.prev === null
      ? f.consistency.length === 0
      : f.prev.size <= pos + 1 &&
          HEX.test(f.prev.root) &&
          verifyConsistency(f.prev.size, pos + 1, f.prev.root, n.root, f.consistency),
    "consistency",
    "the consistency proof does not show this checkpoint extends the previous cut's",
  );
  return { signed, head };
}

function header(f: Record<string, unknown>): void {
  need(
    f.version === CUT_FILE_VERSION ||
      (f.version === PART_FILE_VERSION && f.format === SEGMENT_FORMAT),
    "format",
    `file version ${String(f.version)} is unknown`,
  );
  need(
    typeof f.log === "string" && /^[0-9a-f]+$/.test(f.log),
    "format",
    "the file names no log id",
  );
  need(f.chain_version === CUT_VERSION, "format", "the file is of no chain version that cuts");
  need(Number.isSafeInteger(f.n) && (f.n as number) >= 1, "format", "the file has no cut number");
  need(typeof f.root === "string" && HEX.test(f.root), "format", "the header names no root");
  need(Array.isArray(f.consistency), "format", "the header carries no consistency proof");
}

function readRollup(f: RollupFile, options: CutVerifyOptions, report: CutFileReport): Read {
  need(
    Number.isSafeInteger(f.pos) && Array.isArray(f.events) && Array.isArray(f.explanations),
    "format",
    "the rollup file lacks its position, events or explanations",
  );
  const b = JSON.parse(f.boundary) as RollupBoundary;
  need(
    isRecord(b) && b.kind === "rollup" && chainCanonical(b) === f.boundary,
    "boundary",
    "the file's boundary is not a rollup's record in canonical form",
  );
  need(
    b.n === f.n &&
      b.from === f.range.from &&
      b.through === f.range.through &&
      samePoint(b.prev, f.prev),
    "boundary",
    "the header's number, range or previous cut differs from the boundary's",
  );
  const { signed, head } = checkCheckpoint(f, f.pos, [leafHash(f.boundary)], options);
  const leaves: string[] = [];
  const stubs: string[] = [];
  const ids = new Set<string>();
  let last = -1;
  for (const e of f.events) {
    const body = JSON.parse(e.body) as MemoryEvent;
    need(
      isRecord(body) && body.op === "read" && body.seq === e.seq,
      "events",
      `event ${e.seq} in the file is not the read event at its seq`,
    );
    need(
      e.seq > last && e.seq >= b.from && e.seq <= b.through,
      "events",
      `event ${e.seq} is out of order or outside seqs ${b.from} to ${b.through}`,
    );
    last = e.seq;
    const data = JSON.parse(e.data) as Record<string, string>;
    const leaf = leafHash(eventRecord(body, data));
    leaves.push(leaf);
    stubs.push(leafHash(chainCanonical(stubOf(body, b.n, leaf))));
    ids.add(String(body.id));
  }
  need(
    f.events.length === b.events && merkleRoot(leaves) === b.leaves,
    "events",
    `the file's ${f.events.length} read events do not recompute the ${b.events} leaves its boundary commits to: an event was edited, deleted, reordered or added`,
  );
  need(
    merkleRoot(stubs) === b.stubs,
    "events",
    "the stubs the file's events leave do not match its boundary",
  );
  for (const x of f.explanations)
    need(
      ids.has(x.read_id),
      "explanations",
      `an explanation row names read ${x.read_id}, which the file does not hold`,
    );
  need(
    merkleRoot(f.explanations.map(explanationLeaf)) === b.explanations,
    "explanations",
    "the file's explanation rows do not match its boundary: edited, deleted, reordered or added",
  );
  report.signed = signed;
  report.events = f.events.length;
  return { report, pos: f.pos, boundary: f.boundary, head };
}

/**
 * Where a segment file holds a person scope's item's label (card GV52,
 * log/segment.ts): one envelope in place of both parts, padded to one width.
 */
export const SEALED_LABEL = "_sealed_label";

/**
 * A person scope's item not yet erased must reach the file with what an
 * erasure rewrites sealed and listed (card GV52): its provenance ref and hash
 * (and session entry id where held) and, where its entry commits to a label,
 * the label's one envelope; its level or category in plain fails. The list's
 * own entries are checked to be sealed above, so a sealer that wrote a part in
 * plain and left it off the list fails here, by the part's name.
 */
function personPartsSealed(
  body: MemoryEvent,
  sealed: readonly string[],
  data: Readonly<Record<string, string>>,
  seq: number,
): void {
  const it = body.item as (MemoryItem & Record<string, unknown>) | undefined | null;
  if (!isRecord(it) || !PersonScope.safeParse(it.scope).success) return;
  if (chainCanonical(redacted(it)) === chainCanonical(it)) return;
  const provenance = (isRecord(it.provenance) ? it.provenance : {}) as Record<string, unknown>;
  for (const part of ["ref", "hash", "session_entry_id"]) {
    if (part === "session_entry_id" && provenance[part] === undefined) continue;
    need(
      sealed.includes(`provenance.${part}`) && isSealed(provenance[part]),
      "entries",
      `event ${seq}'s provenance.${part} in ${String(it.scope)} is not sealed in the file, where an erasure cannot reach it`,
    );
  }
  for (const part of LABEL_PARTS)
    need(
      it[part] === undefined,
      "entries",
      // Card GV53 (card GV52's final review): a part sealed on its own is
      // card GV18's layout, named so; anything else is plain.
      isSealed(it[part])
        ? `event ${seq}'s label (${part}) in ${String(it.scope)} is sealed on its own, in card GV18's layout, not in the label's one envelope (card GV52)`
        : `event ${seq}'s label (${part}) in ${String(it.scope)} is in plain in the file, where an erasure cannot reach it`,
    );
  if (LABEL_PARTS.some((part) => data[part] !== undefined))
    need(
      sealed.includes(SEALED_LABEL) && isSealed(it[SEALED_LABEL]),
      "entries",
      `event ${seq}'s label in ${String(it.scope)} is committed in its entry and not sealed in the file`,
    );
}

/**
 * `body` with its item's SEALED_LABEL taken out, on a copy, where its entry's
 * sealed list names it (and so, checked above, it is an envelope); `body`
 * itself otherwise, so the key on any other body moves the event's leaf
 * (card GV52's fix round 2, defence in depth beside the bodies' root).
 */
function withoutSealedLabel(body: MemoryEvent, sealed: readonly string[]): MemoryEvent {
  if (!sealed.includes(SEALED_LABEL) || !isRecord(body.item) || !(SEALED_LABEL in body.item))
    return body;
  const { [SEALED_LABEL]: _label, ...item } = body.item as unknown as Record<string, unknown>;
  return { ...body, item: item as unknown as MemoryItem };
}

function readSegment(f: SegmentFile, options: CutVerifyOptions, report: CutFileReport): Read {
  need(
    Array.isArray(f.entries) &&
      f.entries.length > 0 &&
      Array.isArray(f.manifest) &&
      Number.isSafeInteger(f.from) &&
      Number.isSafeInteger(f.through),
    "format",
    "the segment file lacks its entries, manifest or positions",
  );
  const leaves: string[] = [];
  const bodies: string[] = [];
  const seqs: number[] = [];
  need(Array.isArray(f.attestations), "format", "the segment file lacks its attestation rows");
  const rows = new Map(f.attestations.map((a) => [Number(a.seq), a]));
  need(
    rows.size === f.attestations.length,
    "attestations",
    "the file holds two attestation rows of one event",
  );
  let at = f.from;
  for (const e of f.entries) {
    need(
      e.pos === at,
      "entries",
      `the file's entry at position ${e.pos} is where position ${at} comes next: an entry was deleted, reordered or added`,
    );
    at++;
    if (e.kind === "event") {
      need(typeof e.body === "string", "entries", `event entry ${e.pos} carries no body`);
      const body = JSON.parse(e.body as string) as MemoryEvent;
      need(
        isRecord(body) && body.seq === e.seq,
        "entries",
        `event entry ${e.pos}'s body is not event ${e.seq}`,
      );
      for (const part of e.sealed ?? []) {
        const value = part
          .split(".")
          .reduce<unknown>((o, k) => (isRecord(o) ? o[k] : undefined), body.item);
        need(
          isSealed(value),
          "entries",
          `event ${e.seq}'s ${part} is marked sealed in the file and is not`,
        );
      }
      const data = JSON.parse(e.data) as Record<string, string>;
      personPartsSealed(body, e.sealed ?? [], data, e.seq as number);
      const mark = stubMark(body);
      // The label's envelope stands in the file for both label parts, which the
      // entry's commitments cover (card GV52): the leaf is the skeleton of the
      // body without it, as the log chained it. Taken out here alone, on a
      // copy, so a log item that holds the key is a change the chain sees.
      const chained = withoutSealedLabel(body, e.sealed ?? []);
      leaves.push(mark === null ? leafHash(eventRecord(chained, data)) : mark.leaf);
      bodies.push(leafHash(e.body as string));
      seqs.push(e.seq as number);
      // Its attestation row, which the entry's data digests (chain version 2).
      const row = rows.get(e.seq as number);
      need(
        (row === undefined) === (data[ATTESTATION_KEY] === undefined) &&
          (row === undefined ||
            attestationMatches(row, data[ATTESTATION_KEY] as string, body.actor, keptForms)),
        "attestations",
        `event ${e.seq}'s attestation row in the file is not the one its entry digests: edited, deleted or added`,
      );
      rows.delete(e.seq as number);
    } else leaves.push(leafHash(e.data));
  }
  need(
    rows.size === 0,
    "attestations",
    "the file holds an attestation row of no event it holds: added",
  );
  const last = f.entries.at(-1) as SegmentEntry;
  const part = f.version === PART_FILE_VERSION;
  need(
    last.pos === f.through &&
      (part
        ? typeof f.boundary === "string" &&
          Number.isSafeInteger(f.pos) &&
          (f.pos as number) > f.through
        : last.kind === "seal" && f.boundary === undefined && f.pos === undefined),
    "boundary",
    part
      ? "the file does not end where its part does, or carries no boundary after it"
      : "the file does not end with its seal boundary",
  );
  const record = part ? (f.boundary as string) : last.data;
  const pos = part ? (f.pos as number) : f.through;
  const b = JSON.parse(record) as SealBoundary;
  need(
    isRecord(b) &&
      b.kind === "seal" &&
      chainCanonical(b) === record &&
      b.through === (part ? f.through : undefined),
    "boundary",
    "the file's boundary is not a seal's record in canonical form, or not of the entries it holds",
  );
  const { signed, head } = checkCheckpoint(f, pos, part ? [leafHash(record)] : leaves, options);
  need(
    part ? merkleRoot(leaves) === b.leaves : b.leaves === undefined,
    "entries",
    "the file's entries do not recompute the root its boundary commits to: an entry was edited, deleted, reordered or added",
  );
  const span = seqs.length === 0 ? null : { from: seqs[0], through: seqs.at(-1) };
  need(
    b.n === f.n &&
      b.from === f.from &&
      b.events === seqs.length &&
      chainCanonical(b.seqs) === chainCanonical(span) &&
      chainCanonical(f.seqs) === chainCanonical(span) &&
      samePoint(b.prev, f.prev),
    "boundary",
    "the header's number, range, seqs or previous cut differs from the boundary's",
  );
  need(
    merkleRoot(bodies) === b.bodies,
    "entries",
    "the file's event bodies do not match its boundary: a body was edited",
  );
  need(
    b.manifest === manifestDigest(f.manifest),
    "manifest",
    "the file's manifest of the segments before it does not match its boundary: edited",
  );
  f.manifest.forEach((m, i) => {
    need(
      m.n === i + 1 && (i === 0 ? m.from === 0 : m.from === (f.manifest[i - 1]?.through ?? -2) + 1),
      "manifest",
      `the manifest's entry ${i + 1} does not follow the one before it`,
    );
  });
  need(
    f.n === f.manifest.length + 1 &&
      f.from === (f.manifest.length === 0 ? 0 : (f.manifest.at(-1)?.through ?? -2) + 1),
    "manifest",
    "the segment does not follow the last segment its manifest names",
  );
  report.signed = signed;
  report.events = seqs.length;
  if (part) report.part = true;
  return {
    report,
    pos,
    boundary: record,
    head,
    segment: { from: f.from, through: f.through, before: f.manifest.at(-1) },
  };
}

export interface CutVerifyOptions {
  verify?: SignatureCheck;
  pin?: string;
}

/** One file alone. */
function readFile(file: CutFile, options: CutVerifyOptions): Read {
  const report: CutFileReport = {
    file: file.name,
    kind: null,
    n: null,
    ok: false,
    check: null,
    detail: null,
    signed: false,
    size: null,
    root: null,
    log: null,
    codec: null,
    events: null,
  };
  try {
    let text: string;
    try {
      const d = decompressCut(file.bytes);
      text = d.text;
      report.codec = d.codec;
    } catch (e) {
      throw new Failed("file", (e as Error).message);
    }
    let doc: unknown;
    try {
      doc = JSON.parse(text);
    } catch {
      throw new Failed("file", "the file's document is not JSON: truncated or edited");
    }
    need(isRecord(doc), "format", "the file's document is not a JSON object");
    const d = doc as Record<string, unknown>;
    header(d);
    report.n = d.n as number;
    report.log = d.log as string;
    report.root = d.root as string;
    let read: Read;
    try {
      if (d.format === ROLLUP_FORMAT) {
        report.kind = "rollup";
        read = readRollup(d as unknown as RollupFile, options, report);
      } else if (d.format === SEGMENT_FORMAT) {
        report.kind = "seal";
        read = readSegment(d as unknown as SegmentFile, options, report);
      } else throw new Failed("format", `${String(d.format)} is not a cut file's format`);
    } catch (e) {
      if (e instanceof Failed) throw e;
      throw new Failed("format", `the file is not shaped as a cut file: ${(e as Error).message}`);
    }
    report.size = (read.pos as number) + 1;
    report.ok = true;
    return read;
  } catch (e) {
    if (!(e instanceof Failed)) throw e;
    report.check = e.check;
    report.detail = e.message;
    return { report };
  }
}

const fail = (r: Read, check: string, detail: string) => {
  r.report.ok = false;
  r.report.check = check;
  r.report.detail = detail;
};

/**
 * Verifies cut files: each alone, then the segments among them as a
 * sequence (in the order given), then, given a walk of the log, each against
 * the chain. Pure: it reads only what it is given, one file at a time (card
 * GV68), so many files take the memory of the largest.
 */
export function verifyCutFiles(
  files: readonly CutFile[],
  options: CutVerifyOptions & { walk?: ChainWalk } = {},
): CutsReport {
  const reads = files.map((f) => readFile(f, options));
  // The segments given, in order, must follow one another (a segment
  // dropped, swapped or replaced by an earlier one breaks it).
  let before: Read | undefined;
  for (const r of reads) {
    if (!r.report.ok || r.segment === undefined) continue;
    if (before?.segment !== undefined) {
      const f = r.report;
      const p = before.report;
      // The last segment its manifest names is the one before it (readSegment).
      const named = r.segment.before;
      if (f.log !== p.log)
        fail(r, "sequence", `segment ${f.n} is of another log than the one before it`);
      else if (f.n !== (p.n as number) + 1)
        fail(
          r,
          "sequence",
          (f.n as number) <= (p.n as number)
            ? `segment ${f.n} follows segment ${p.n}: swapped, or replaced by an earlier one`
            : `segment ${f.n} follows segment ${p.n}: segment ${(p.n as number) + 1} was dropped`,
        );
      else if (
        named === undefined ||
        named.size !== p.size ||
        named.root !== p.root ||
        named.from !== before.segment.from ||
        named.through !== before.segment.through
      )
        fail(
          r,
          "sequence",
          `segment ${p.n}'s file is not the segment ${p.n} that segment ${f.n}'s manifest names: replaced`,
        );
    }
    before = r;
  }
  const walk = options.walk;
  if (walk !== undefined)
    for (const r of reads) {
      if (!r.report.ok) continue;
      if (walk.failure !== null) {
        fail(r, "log", "the log's chain does not verify, so no file is checked against it");
        continue;
      }
      if (r.report.log !== walk.genesis?.log) {
        fail(r, "log", `the file is of log ${r.report.log}, not this log (${walk.genesis?.log})`);
        continue;
      }
      const cut = walk.cuts.find((c) => c.pos === r.pos);
      if (
        cut === undefined ||
        cut.record.kind !== r.report.kind ||
        cut.record.n !== r.report.n ||
        chainCanonical(cut.record) !== r.boundary
      ) {
        fail(
          r,
          "log",
          `the file's ${r.report.kind} ${r.report.n} is not the cut the log chains at position ${r.pos}: from another history, or replaced`,
        );
        continue;
      }
      if (cut.point.root !== r.report.root || cut.hash !== r.head)
        fail(r, "log", "the file's checkpoint is not the log's at its size: the log was rewritten");
    }
  const first = reads.find((r) => !r.report.ok);
  return {
    ok: first === undefined,
    files: reads.map((r) => r.report),
    first_break:
      first === undefined
        ? null
        : {
            file: first.report.file,
            check: first.report.check ?? "file",
            detail: first.report.detail ?? "",
          },
  };
}

/** A chain report with the cut files' check added (`engram log verify --segment`). */
export interface ChainCutsReport extends ChainReport {
  segments: CutsReport;
}

/**
 * The log's chain verified as verifyChain verifies it, and cut files beside
 * it: a check `segments` that fails, making the verdict FAILED, when a file
 * fails, naming it. With no log (`db` undefined), the files alone: FAILED on
 * a failure, OK when every file's checkpoint verified under the pinned key,
 * UNSIGNED otherwise.
 */
export function verifyWithCuts(
  db: Db | undefined,
  files: readonly CutFile[],
  options: VerifyOptions = {},
): ChainCutsReport {
  const opts = {
    ...(options.verify === undefined ? {} : { verify: options.verify }),
    ...(options.pin === undefined ? {} : { pin: options.pin }),
  };
  if (db === undefined) {
    const segments = verifyCutFiles(files, opts);
    const signed = segments.files.every((f) => f.signed);
    return {
      verdict: !segments.ok ? "FAILED" : signed && files.length > 0 ? "OK" : "UNSIGNED",
      checks: [
        segments.ok
          ? { name: "segments", ok: true }
          : {
              name: "segments",
              ok: false,
              detail: `${segments.first_break?.file}: ${segments.first_break?.check}: ${segments.first_break?.detail}`,
            },
      ],
      first_break: segments.first_break && {
        check: "segments",
        pos: null,
        seq: null,
        detail: `${segments.first_break.file}: ${segments.first_break.check}: ${segments.first_break.detail}`,
      },
      log: segments.files[0]?.log ?? null,
      version: null,
      counts: {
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
      },
      head: null,
      notes: [
        "the files were checked alone, with no log: each recomputes the checkpoint it carries, and the segments given follow one another; give the log to check them against its chain",
        ...(segments.files.findLast((f) => f.kind === "seal")?.part === true
          ? [
              "the last segment given is a part of a seal that other parts followed (card GV68), so later files of the same seal exist and are not among those given: only the log shows how many",
            ]
          : []),
        ...(signed
          ? []
          : [
              "no key was pinned, or a file's checkpoint is not signed under it, so the verdict is UNSIGNED",
            ]),
      ],
      segments,
    };
  }
  const { report, walk } = verifyChainWalk(db, options);
  const segments = verifyCutFiles(files, { ...opts, walk });
  if (segments.ok) report.checks.push({ name: "segments", ok: true });
  else {
    const b = segments.first_break as NonNullable<CutsReport["first_break"]>;
    const detail = `${b.file}: ${b.check}: ${b.detail}`;
    report.checks.push({ name: "segments", ok: false, detail });
    report.verdict = "FAILED";
    report.first_break ??= { check: "segments", pos: null, seq: null, detail };
  }
  return { ...report, segments };
}

/** The checkpoint a cut file carries. */
export const fileCheckpoint = (c: {
  note: string;
  key: string | null;
  signature: string | null;
}) => ({
  note: c.note,
  key: c.key,
  signature: c.signature,
});

/** Characters a JsonList gathers before it turns them into bytes. */
const LIST_TEXT = 2 ** 20;

/**
 * A JSON list taken a member's text at a time and kept as the bytes a file
 * holds (card GV59d6): a rollup's hundred thousand rows are then a few
 * buffers, not as many strings, while the rest of the cut runs beside them.
 */
export class JsonList {
  readonly #bytes: Buffer[] = [];
  #text = "";
  length = 0;

  push(text: string): void {
    this.#text += this.length === 0 ? text : `,${text}`;
    this.length++;
    if (this.#text.length >= LIST_TEXT) this.#settle();
  }

  #settle(): void {
    if (this.#text !== "") this.#bytes.push(Buffer.from(this.#text, "utf8"));
    this.#text = "";
  }

  /** The members' bytes, commas between them; the list keeps none after. */
  take(): Buffer[] {
    this.#settle();
    return this.#bytes.splice(0);
  }
}

/**
 * encodeCutFile of a rollup whose events and explanation rows are given as
 * their JSON texts (card GV59d6): the same bytes, each row written once.
 */
export function encodeRollupFile(
  doc: Omit<RollupFile, "events" | "explanations">,
  events: JsonList,
  explanations: JsonList,
  codec?: CutCodec,
) {
  // The members before and after the two lists, in the order a RollupFile is written.
  const { checkpoint, ...before } = doc;
  const head = JSON.stringify(before).slice(0, -1);
  const tail = JSON.stringify({ checkpoint }).slice(1);
  const input = Buffer.concat([
    Buffer.from(`${head},"events":[`, "utf8"),
    ...events.take(),
    Buffer.from('],"explanations":[', "utf8"),
    ...explanations.take(),
    Buffer.from(`],${tail}`, "utf8"),
  ]);
  return compressBytes(input, codec);
}

/** `doc` as a cut file's bytes. */
export function encodeCutFile(doc: RollupFile | SegmentFile, codec?: CutCodec) {
  return compressCut(JSON.stringify(doc), codec);
}
