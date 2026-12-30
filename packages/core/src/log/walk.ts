// The walk of the chain (cards E1.6, E1.9 and GV18; log/verify.ts names its
// checks and judges its checkpoints), a page of rows at a time since card
// GV68: a log of a million events was read whole into memory before it. The
// chain, the events, their salts and their attestations are read in step, by
// position and seq, and what a check needs of the entries already passed is
// kept as a few hashes or a bit:
//   - the RFC 6962 tree as its frontier (log/merkle.ts), with the roots and
//     hashes at the sizes a checkpoint names, noted as they are passed;
//   - one bit an event for an event without its salt that no manifest has
//     named yet, one for an event a manifest named and one for an erase event
//     a manifest claimed. What a manifest says of an earlier event is read
//     back from the log by its seq;
//   - per open rollup and per segment, a count and the frontiers of its roots.
// So its memory is a page's rows (db/pages.ts: a number of them, and of their
// characters), the cuts and checkpoints of the log, and three bits an event. The order of the checks, and the break each names, are
// as before: a break of a later check found on the way is held until every
// check before it has passed.
//
// A run of several cuts (log/run.ts) keeps one walk across its transactions:
// `resume` reads the entries appended since, and a part's own entries are
// checked against what the walk read, one of two ways, with one hash kept
// every ANCHOR_EVERY entries:
//   - a rollup changes its rows, so `relink` reads them after it and checks
//     that they link between two chain hashes the walk computed. A read event
//     commits its whole body to its leaf, and the stub left for it is made from
//     the body the file holds, so the leaf alone says the body is the one
//     verified;
//   - a seal copies its rows as they stand, and much of what it copies is not
//     in a leaf: a leaf holds commitments to an item's content and provenance,
//     not the values, a digest of an attestation row, and for a rolled-up read
//     only what its stub's text names. So the walk also keeps a digest of every
//     row it read, whole, and `reread` gives the rows a part copies while it
//     checks them against it: what is copied is what was digested, in one read.
import { createHash, type Hash } from "node:crypto";
import type { Db, Row } from "../db/db.ts";
import { PAGE_ROWS, pageOf } from "../db/pages.ts";
import { rowsByKeySql, rowsBySeqSql } from "../db/values.ts";
import { ERASURE_ID } from "../events.ts";
import { passOver } from "../progress.ts";
import type { MemoryEvent, MemoryItem } from "../schema.ts";
import { keptAs } from "../text.ts";
import {
  ATTESTATION_KEY,
  type AttestationRecord,
  attestationMatches,
  attestationsBetween,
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
  type ManifestEntry,
  manifestDigest,
  type RollupBoundary,
  readHead,
  type SealBoundary,
  sealThrough,
  stubMark,
  type VersionRecord,
} from "./chain.ts";
import { CompactRange, consistencyFrom, type Frontier, TreeBuilder } from "./merkle.ts";
import { redacted, redactedLintReason } from "./redact.ts";

/** A walk a run of cuts keeps holds one hash every this many entries (WalkOptions). */
export const ANCHOR_EVERY = 1024;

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

/** What a chain report counts (log/verify.ts ChainReport). */
export interface WalkCounts {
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
}

/** A cut's boundary as the walk read it (card GV18). */
export interface ChainCut {
  pos: number;
  record: RollupBoundary | SealBoundary;
  /** The checkpoint the cut is sealed by: the tree up to and including its boundary. */
  point: CutPoint;
  /** The chain's hash at the boundary. */
  hash: string;
}

/** Where a tree stood before one of its entries: its frontier and the chain hash (CHAIN_SEED at size 0). */
export interface TreeAt {
  frontier: Frontier;
  hash: string;
}

/** What the last cut's file carries of the tree (log/cut.ts), taken as the walk passed its boundary. */
export interface LastCut extends ChainCut {
  /** The tree before the boundary. */
  before: TreeAt;
  /** A seal's: the tree before its first entry. */
  start: TreeAt;
  /** The consistency proof from the previous cut's checkpoint; empty for the first cut. */
  consistency: string[];
}

/** What the walk read: where the chain ends and its cuts, or where it broke (card GV18's cuts use it). */
export interface ChainWalk {
  failure: Break | null;
  genesis: Genesis | null;
  version: number | null;
  /** The entries read. */
  size: number;
  cuts: ChainCut[];
}

/** An event entry as a walk's visitor is shown it, after its link held. */
export interface VisitedEvent {
  seq: number;
  pos: number;
  body: MemoryEvent;
}

export interface WalkOptions {
  /** The sizes whose root and hash are kept (`marks`): the checkpoints'. */
  sizes?: Iterable<number>;
  /** Called with each event entry whose link held; what it finds is the caller's. */
  visit?: (event: VisitedEvent) => void;
  /** Keep the chain hashes `relink` starts from and ends at (a rollup's run). */
  relinks?: boolean;
  /** Keep the digests of the rows read that `reread` compares (a seal's run). */
  rereads?: boolean;
}

/** An entry a seal copies, as `reread` read it: its row, its event's body and attestation, and its leaf. */
export interface RereadEntry {
  pos: number;
  kind: string;
  seq: number | null;
  data: string;
  hash: string;
  body: string | undefined;
  attestation: AttestationRecord | undefined;
  leaf: string;
}

/** Rows a part was about to copy that are not the rows the run verified. */
export class RowsChanged extends Error {
  override readonly name = "RowsChanged";
}

const COLUMNS = ["id", "op", "item_id", "actor", "scope_from", "scope_to", "decision"] as const;

/** Whether a column holds what the body says, as the column keeps it: an older log's id may be cut or marked there (text.ts keptAs), and the body is what the chain commits to. */
const keeps = (column: unknown, said: unknown, dialect: Db["dialect"]): boolean =>
  column === said || (typeof said === "string" && column === keptAs(said, dialect));

/** A JSON object: not null, not an array. */
export const isRecord = (v: unknown): v is Record<string, unknown> =>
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
  // A part of a seal (card GV68) names where it ends and its entries' root,
  // both or neither.
  const part = "through" in v || "leaves" in v;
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
    (!part || (isCount(v.through) && isHex(v.leaves))) &&
    projectionShape(v, part ? 10 : 8)
  );
}

const samePoint = (a: CutPoint | null, b: CutPoint | null) =>
  a === null || b === null ? a === b : a.size === b.size && a.root === b.root;

/** One bit a number, grown as needed: what the walk keeps of an event it passed. */
class Bits {
  private bytes = new Uint8Array(1024);
  count = 0;

  has(i: number): boolean {
    return ((this.bytes[i >> 3] ?? 0) & (1 << (i & 7))) !== 0;
  }

  add(i: number): void {
    if (this.has(i)) return;
    if (i >> 3 >= this.bytes.length) {
      const grown = new Uint8Array(Math.max(2 * this.bytes.length, (i >> 3) + 1));
      grown.set(this.bytes);
      this.bytes = grown;
    }
    this.bytes[i >> 3] = (this.bytes[i >> 3] as number) | (1 << (i & 7));
    this.count++;
  }

  delete(i: number): void {
    if (!this.has(i)) return;
    this.bytes[i >> 3] = (this.bytes[i >> 3] as number) & ~(1 << (i & 7));
    this.count--;
  }

  /** The smallest number held, or null. */
  first(): number | null {
    if (this.count === 0) return null;
    const at = this.bytes.findIndex((b) => b !== 0);
    for (let bit = 0; bit < 8; bit++) if (this.has(at * 8 + bit)) return at * 8 + bit;
    return null;
  }
}

/** The stubs of one rollup the walk has passed, before its boundary. */
class Stubs {
  readonly leaves = new TreeBuilder();
  readonly forms = new TreeBuilder();
  first: { seq: number; pos: number } | undefined;
  last: { seq: number; pos: number } | undefined;

  push(seq: number, pos: number, leaf: string, body: MemoryEvent): void {
    this.first ??= { seq, pos };
    this.last = { seq, pos };
    this.leaves.push(leaf);
    this.forms.push(leafHash(chainCanonical(body)));
  }
}

/** The entries a segment holds, as the walk passes them: from `from` to `through`, or to its own boundary. */
export interface Held {
  from: number;
  through: number | null;
  events: number;
  first: number | null;
  last: number | null;
  /** Over the entries' leaves; kept for a part only (card GV68), whose boundary names it. */
  leaves: string | null;
  /** The tree before `from`. */
  start: TreeAt;
}

const EMPTY_TREE: TreeAt = { frontier: { size: 0, nodes: [] }, hash: CHAIN_SEED };

const noCounts = (): WalkCounts => ({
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
});

/** Thrown inside the walk at a broken link and caught by it: the failure, set. */
class Broken extends Error {
  readonly at: Break;
  constructor(at: Break) {
    super(at.detail);
    this.at = at;
  }
}

/**
 * The chain read from its genesis (run), and again from where it ended
 * (resume). Every method leaves `failure` set at the first broken link, after
 * which the walk is of no further use.
 */
export class ChainWalker {
  checks: Check[] = [];
  failure: Break | null = null;
  genesis: Genesis | null = null;
  version: number | null = null;
  readonly counts = noCounts();
  readonly cuts: ChainCut[] = [];
  /** The last cut, with what its file carries of the tree. */
  last: LastCut | null = null;
  /** The root and hash at each size asked for, once passed. */
  readonly marks = new Map<number, { root: string; hash: string }>();
  readonly tree = new TreeBuilder();
  /** The chain's hash at the last entry read. */
  hash = CHAIN_SEED;

  private readonly db: Db;
  private readonly sizes: ReadonlySet<number>;
  private readonly visit: WalkOptions["visit"];
  private readonly anchors: string[] | null;
  /** The digest of each block of ANCHOR_EVERY entries' rows, and of the one being read. */
  private readonly digests: string[] | null;
  private block: Hash = createHash("sha256");
  /** The chain position of the last row read, and the next seq an event entry must chain. */
  private pos = 0;
  private next = 0;
  private start = 0;
  /** Seqs less `start`: events without a salt no manifest has named, events one named, erase events one claimed. */
  private readonly unsalted = new Bits();
  private readonly named = new Bits();
  private readonly claimed = new Bits();
  /** Events a manifest named before they were chained, which redacts nothing. */
  private readonly early = new Set<number>();
  /** The breaks of later checks met on the way: the first of each, held until the checks before pass. */
  private commitment: { seq: number; pos: number; detail: string } | null = null;
  private attestation: { seq: number; pos: number; detail: string } | null = null;
  private uncovered: { seq: number; detail: string } | null = null;
  private attested = 0;
  private uncoveredCount = 0;
  private erased = 0;
  private readonly stubs = new Map<number, Stubs>();
  private readonly doneRollups = new Set<number>();
  private explained: string | null = null;
  /** Where the next rollup and segment must begin. */
  rollupFrom = 0;
  sealFrom = 0;
  /** Where each part of a seal in the log ends, read before the walk; the parts passed whose boundary is still to come. */
  private ends: number[] = [];
  private parts: Held[] = [];
  private held: Held = {
    from: 0,
    through: null,
    events: 0,
    first: null,
    last: null,
    leaves: null,
    start: EMPTY_TREE,
  };
  private heldLeaves: TreeBuilder | null = null;
  /** The segment whose boundary is being read. */
  private sealing: Held | null = null;
  private atCut: Frontier = { size: 0, nodes: [] };
  /** The leaves since the last cut; none are kept before the first, whose file proves nothing of an earlier tree. */
  private since: CompactRange | null = null;

  constructor(db: Db, options: WalkOptions = {}) {
    this.db = db;
    this.sizes = new Set(options.sizes ?? []);
    this.visit = options.visit;
    this.anchors = options.relinks === true ? [] : null;
    this.digests = options.rereads === true ? [] : null;
  }

  /** The tree before the entries the next segment holds. */
  get nextSegment(): TreeAt {
    return this.held.start;
  }

  /** The whole chain, from its genesis. */
  run(): this {
    return this.guarded(() => {
      this.begin();
      this.advance();
      this.finish();
    });
  }

  /**
   * The chain begun and none of its later entries read (card GV59d4): what
   * `page` goes on from and `resume` ends, for a caller that must answer
   * between two pages (log/verify.ts SteppedVerify). `run` is the three at once.
   */
  open(): this {
    return this.guarded(() => this.begin());
  }

  /** The next page of entries read; false when none is left, or a check has failed. */
  page(): boolean {
    if (this.failure !== null) return false;
    let read = false;
    this.guarded(() => {
      const rows = chainPage(this.db, this.pos + 1, Number.MAX_SAFE_INTEGER);
      read = rows.length > 0;
      if (read) this.readPage(rows);
    });
    return read && this.failure === null;
  }

  /** The entries appended since the walk ended, and the checks that end one. */
  resume(): this {
    return this.guarded(() => {
      this.checks = [
        { name: "tables", ok: true },
        { name: "genesis", ok: true },
      ];
      this.advance();
      this.finish();
    });
  }

  walked(): ChainWalk {
    return {
      failure: this.failure,
      genesis: this.genesis,
      version: this.version,
      size: this.tree.size,
      cuts: this.cuts,
    };
  }

  private guarded(fn: () => void): this {
    try {
      fn();
    } catch (e) {
      if (!(e instanceof Broken)) throw e;
      this.checks.push({ name: e.at.check, ok: false, detail: e.at.detail });
      this.failure = e.at;
    }
    return this;
  }

  private fail(
    check: string,
    detail: string,
    pos: number | null = null,
    seq: number | null = null,
  ): never {
    throw new Broken({ check, pos, seq, detail });
  }

  private begin(): void {
    const { db } = this;
    if (!chainTables(db))
      this.fail("tables", "the log has no chain tables: migration 5 was never applied");
    this.checks.push({ name: "tables", ok: true });
    const first = db
      .prepare("SELECT pos, kind, seq, data, hash FROM chain ORDER BY pos LIMIT 1")
      .get();
    if (first?.kind !== "genesis")
      this.fail(
        "genesis",
        "the chain has no genesis at position 0: it never began, or it was cut",
        0,
      );
    const row = first as Row;
    const g = parsed(row.data);
    if (!isRecord(g)) this.fail("genesis", "the genesis record is not a JSON object", 0);
    const genesis = g as unknown as Genesis;
    const genesisText = chainCanonical(genesis);
    if (
      genesisText !== String(row.data) ||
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
      this.fail(
        "genesis",
        `the genesis record is not one this chain writes: ${String(row.data)}`,
        0,
      );
    const leaf = leafHash(genesisText);
    const hash = chainLink(CHAIN_SEED, leaf);
    if (hash !== String(row.hash))
      this.fail("genesis", "the genesis's hash does not link from the chain's seed", 0);
    this.genesis = genesis;
    this.version = genesis.version;
    this.start = genesis.start;
    this.next = genesis.start;
    this.rollupFrom = genesis.start;
    this.pos = Number(row.pos);
    this.ends = this.partEnds();
    if (this.ends[0] !== undefined) this.heldLeaves = new TreeBuilder();
    this.digest(row, undefined, undefined);
    this.push(leaf, hash, null);
    this.checks.push({ name: "genesis", ok: true });
  }

  /**
   * Where the parts of the log's seals end (card GV68): a part's boundary is
   * chained after entries it does not hold, so the walk must know, as it
   * passes them, which it does. Only as far as the boundaries follow one
   * another: the walk names the one that does not.
   */
  private partEnds(): number[] {
    const out: number[] = [];
    let from = 0;
    for (const r of this.db
      .prepare("SELECT pos, data FROM chain WHERE kind = 'seal' ORDER BY pos")
      .all()) {
      const v = parsed(r.data);
      const pos = Number(r.pos);
      if (!isRecord(v) || !sealShape(v) || v.from !== from) break;
      const through = (v as unknown as SealBoundary).through;
      if (through === undefined) from = pos + 1;
      else {
        if (through < from || through >= pos) break;
        out.push(through);
        from = through + 1;
      }
    }
    return out;
  }

  /** One entry's rows taken into the digest of its block. */
  private digest(row: Row, stored: Row | undefined, attestation: AttestationRecord | undefined) {
    if (this.digests !== null) digestRows(this.block, row, stored, attestation);
  }

  /** One entry's leaf and hash taken into what the walk keeps of the tree. */
  private push(leaf: string, hash: string, seq: number | null): void {
    this.tree.push(leaf);
    this.since?.push(leaf);
    this.hash = hash;
    const size = this.tree.size;
    if (this.sizes.has(size)) this.marks.set(size, { root: this.tree.root(), hash });
    if (size % ANCHOR_EVERY === 0) {
      this.anchors?.push(hash);
      if (this.digests !== null) {
        this.digests.push(this.block.digest("hex"));
        this.block = createHash("sha256");
      }
    }
    if (seq !== null) {
      this.held.events++;
      this.held.first ??= seq;
      this.held.last = seq;
    }
    this.heldLeaves?.push(leaf);
    if (this.ends[0] === size - 1) {
      this.ends.shift();
      this.parts.push({
        ...this.held,
        through: size - 1,
        leaves: (this.heldLeaves as TreeBuilder).root(),
      });
      this.hold(this.ends.length > 0);
    }
  }

  /** The next segment's entries begin after the last one read. */
  private hold(part: boolean): void {
    this.held = {
      from: this.tree.size,
      through: null,
      events: 0,
      first: null,
      last: null,
      leaves: null,
      start: { frontier: this.tree.frontier(), hash: this.hash },
    };
    this.heldLeaves = part ? new TreeBuilder() : null;
  }

  /** Every entry after the last one read, a page at a time. */
  private advance(): void {
    const { db } = this;
    const told = passOver(db, "chain entries checked", () => readHead(db)?.size ?? 0);
    for (;;) {
      const rows = chainPage(db, this.pos + 1, Number.MAX_SAFE_INTEGER);
      if (rows.length === 0) return;
      this.readPage(rows);
      told(this.tree.size);
    }
  }

  private readPage(rows: Row[]): void {
    const { db } = this;
    const events = rows.filter((r) => r.kind === "event").length;
    const from = this.next;
    // The entries must chain these seqs, in order; a row of any other seq is not read.
    const stored = storedEvents(db, from, from + events - 1);
    const salts = new Map<number, string>();
    const attests = attestationsBetween(db, from, from + events - 1);
    if (events > 0)
      for (const r of db
        .prepare("SELECT seq, salt FROM chain_salts WHERE seq >= ? AND seq <= ?")
        .all(from, from + events - 1))
        salts.set(Number(r.seq), String(r.salt));
    const stubIds: string[] = [];
    for (const row of rows) {
      const i = this.tree.size;
      const pos = Number(row.pos);
      if (pos !== i) this.fail("links", `position ${i} is missing: the next entry is at ${pos}`, i);
      let leaf: string;
      let cut: RollupBoundary | SealBoundary | undefined;
      let stub = false;
      let seq: number | null = null;
      if (row.kind === "event") {
        seq = row.seq === null ? null : Number(row.seq);
        if (seq !== this.next)
          this.fail(
            "links",
            `the entry chains seq ${seq}, where seq ${this.next} comes next`,
            pos,
            seq,
          );
        const e = this.readEvent(row, stored.get(seq as number), pos, seq as number);
        leaf = e.leaf;
        stub = e.stub;
        this.checkLink(row, leaf, stub, pos);
        if (stub) stubIds.push(String(e.body.id));
        this.vouch(e, salts, attests, stored);
        this.visit?.({ seq: seq as number, pos, body: e.body });
        this.next++;
      } else {
        let record: string;
        if (row.kind === "manifest") record = this.readManifest(row, pos);
        else if (row.kind === "version") record = this.readVersion(row, pos);
        else if (row.kind === "rollup" || row.kind === "seal")
          ({ record, cut } = this.readBoundary(row, pos));
        else
          this.fail(
            "links",
            `an entry of kind ${String(row.kind)} is not one this chain writes`,
            pos,
          );
        leaf = leafHash(record as string);
        this.checkLink(row, leaf, false, pos);
      }
      const before: TreeAt | undefined =
        cut === undefined ? undefined : { frontier: this.tree.frontier(), hash: this.hash };
      const start = this.sealing?.start ?? EMPTY_TREE;
      this.digest(
        row,
        seq === null ? undefined : stored.get(seq),
        seq === null ? undefined : attests.get(seq),
      );
      this.push(leaf, String(row.hash), seq);
      this.pos = pos;
      if (cut !== undefined) this.passCut(cut, pos, before as TreeAt, start);
    }
    if (stubIds.length > 0 && this.explained === null) this.explained = explainedRead(db, stubIds);
  }

  private checkLink(row: Row, leaf: string, stub: boolean, pos: number): void {
    if (chainLink(this.hash, leaf) === String(row.hash)) return;
    this.fail(
      "links",
      stub
        ? "the stub's leaf does not recompute the entry: the stub was edited, or an entry before it was changed"
        : "the entry does not recompute: it, or one before it, was changed",
      pos,
      row.seq === null ? null : Number(row.seq),
    );
  }

  /** An event entry against its row: its leaf, its body and its entry's data. */
  private readEvent(row: Row, stored: Row | undefined, pos: number, seq: number) {
    if (stored === undefined)
      return this.fail("links", `event ${seq} is chained but not in the log: deleted`, pos, seq);
    const b = parsed(stored.body);
    if (!isRecord(b))
      return this.fail("links", `event ${seq}'s body is not a JSON object`, pos, seq);
    const body = b as unknown as MemoryEvent;
    if (body.seq !== seq)
      this.fail("links", `event ${seq}'s body says seq ${String(body.seq)}: moved`, pos, seq);
    for (const column of COLUMNS)
      if (!keeps(stored[column] ?? null, body[column] ?? null, this.db.dialect))
        this.fail(
          "links",
          `event ${seq}'s ${column} column (${String(stored[column])}) differs from its body (${String(body[column])})`,
          pos,
          seq,
        );
    const c = parsed(row.data);
    if (!isRecord(c) || !Object.values(c).every((v) => typeof v === "string"))
      return this.fail(
        "links",
        `event ${seq}'s commitments are not a JSON object of strings`,
        pos,
        seq,
      );
    const given = c as Record<string, string>;
    const { [ATTESTATION_KEY]: digest, ...commits } = given;
    if (digest !== undefined && (this.version as number) < 2)
      this.fail(
        "links",
        `event ${seq}'s entry carries an attestation digest under chain version ${this.version}, which chains none`,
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
      this.fail(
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
      // stub no boundary names fails at the end.
      if (this.doneRollups.has(mark.rollup))
        this.fail(
          "links",
          `event ${seq} is a stub of rollup ${mark.rollup}, whose boundary is chained before it: no rollup made it`,
          pos,
          seq,
        );
      this.stubsOf(mark.rollup).push(seq, pos, mark.leaf, body);
      this.counts.rolled_up++;
    }
    this.counts.events++;
    return {
      seq,
      pos,
      body,
      commits,
      digest,
      stub: mark !== null,
      leaf: mark === null ? leafHash(eventRecord(body, given)) : mark.leaf,
    };
  }

  private stubsOf(rollup: number): Stubs {
    const s = this.stubs.get(rollup) ?? new Stubs();
    this.stubs.set(rollup, s);
    return s;
  }

  /** The commitments and the attestation of an event entry: what breaks is held for `finish`. */
  private vouch(
    e: ReturnType<ChainWalker["readEvent"]>,
    salts: ReadonlyMap<number, string>,
    attests: ReadonlyMap<number, AttestationRecord>,
    stored: ReadonlyMap<number, Row>,
  ): void {
    const { seq, pos, body, commits, digest } = e;
    const bit = seq - this.start;
    const salt = salts.get(seq);
    const parts = Object.keys(commits);
    // Named before it was chained: no later manifest is the first to name it.
    if (this.early.delete(seq)) this.named.add(bit);
    if (parts.length === 0) {
      if (salt !== undefined)
        this.breaksCommitment(seq, pos, `event ${seq} commits to nothing, yet has a salt`);
    } else if (salt === undefined) this.unsalted.add(bit);
    else {
      const recomputed = commitments(body, Buffer.from(salt, "hex"));
      const edited = parts.find((part) => recomputed[part] !== commits[part]);
      if (edited !== undefined)
        this.breaksCommitment(
          seq,
          pos,
          `event ${seq}'s ${edited} does not match its commitment: edited`,
        );
    }
    const row = attests.get(seq);
    if ((this.version as number) >= 2) {
      if (digest !== undefined) this.attested++;
      const detail =
        digest === undefined
          ? row === undefined
            ? null
            : `event ${seq} has an attestation row, but was chained without one: the row was added after`
          : row === undefined
            ? `event ${seq} was chained with an attestation, and its row is gone: deleted`
            : attestationMatches(row, digest, body.actor, (id) => [keptAs(id, this.db.dialect)])
              ? null
              : `event ${seq}'s attestation row does not match the digest chained with it: edited`;
      if (detail !== null) this.attestation ??= { seq, pos, detail };
    } else if (row !== undefined && this.names(seq, row.event_id, String(stored.get(seq)?.id)))
      this.uncoveredCount++;
  }

  /** Whether a row nothing vouches for at least names the event at its seq (review of card E1.9, finding 8). */
  private names(seq: number, named: string, id: string | null): boolean {
    if (named === id) return true;
    if (this.uncovered === null || seq < this.uncovered.seq)
      this.uncovered = {
        seq,
        detail:
          id === null
            ? `an attestation row names seq ${seq}, which the log does not hold`
            : `the attestation row at seq ${seq} names event ${named}, which is not the event at that seq`,
      };
    return false;
  }

  /** The first event, by seq, whose commitments break; what a manifest says of an event replaces what was said without it. */
  private breaksCommitment(seq: number, pos: number, detail: string): void {
    if (this.commitment === null || seq <= this.commitment.seq)
      this.commitment = { seq, pos, detail };
  }

  private posOf(seq: number): number | null {
    const r = this.db.prepare("SELECT pos FROM chain WHERE kind = 'event' AND seq = ?").get(seq);
    return r === undefined ? null : Number(r.pos);
  }

  private readManifest(row: Row, pos: number): string {
    const { db } = this;
    const m = parsed(row.data);
    if (!isRecord(m) || m.kind !== "manifest" || !isSeqs(m.redacted) || !isSeqs(m.erase))
      this.fail(
        "links",
        "a manifest record is not one this chain writes: its redacted and erase fields must be lists of seqs",
        pos,
      );
    const manifest = m as unknown as Manifest;
    const record = chainCanonical(manifest);
    if (record !== String(row.data))
      this.fail("links", "a manifest record is not in the chain's canonical form", pos);
    if (manifest.redacted.length > 0 && manifest.erase.length === 0)
      this.fail(
        "links",
        `the manifest names ${manifest.redacted.length} redacted events but no erase event: a redaction no offboarding made`,
        pos,
      );
    // An offboarding appends its erase events and then its manifest in one
    // transaction, so its erase events are exactly the entries just before
    // it, and no other manifest names them (review E1.6-12, the lead's
    // rule): a forger must append a fresh, visible erase event.
    const k = manifest.erase.length;
    const before = db
      .prepare("SELECT kind, seq FROM chain WHERE pos >= ? AND pos < ? ORDER BY pos")
      .all(pos - k, pos)
      .map((r) => (r.kind === "event" ? Number(r.seq) : null));
    if (before.length !== k || manifest.erase.some((seq, t) => before[t] !== seq))
      this.fail(
        "links",
        `the manifest's erase events [${manifest.erase.join(", ")}] are not the entries chained just before it, as an offboarding appends them`,
        pos,
      );
    for (const seq of manifest.erase) {
      if (this.claimed.has(seq - this.start))
        this.fail(
          "links",
          `erase event ${seq} is named by an earlier manifest; each belongs to one`,
          pos,
          seq,
        );
      this.claimed.add(seq - this.start);
    }
    const erasedItems = new Set<string>();
    for (const [seq, erase] of eventsBySeq(db, manifest.erase)) {
      if (erase?.decision !== "allow" || erase.op !== "retire" || erase.policy_id !== ERASURE_ID)
        this.fail(
          "links",
          `the manifest names seq ${seq} as an erase event, which no erase event chained before it is`,
          pos,
          seq,
        );
      if (typeof erase?.item_id === "string") erasedItems.add(erase.item_id);
    }
    for (const seq of manifest.redacted) if (seq >= this.next) this.early.add(seq);
    const chained = manifest.redacted.filter((s) => s >= this.start && s < this.next);
    for (let at = 0; at < chained.length; at += PAGE_ROWS) {
      const some = chained.slice(at, at + PAGE_ROWS);
      const salted = new Set(
        db
          .prepare(rowsBySeqSql(db, "chain_salts", ["seq"]))
          .all(JSON.stringify(some))
          .map((r) => Number(r.seq)),
      );
      for (const [seq, event] of eventsBySeq(db, some)) {
        // An item event the manifest names must be about an item its erase
        // events erased; a lint event may be about another item, whose
        // evidence named an erased one, and is accepted beside an erase event.
        if (
          event?.item !== undefined &&
          event.item !== null &&
          !erasedItems.has(String(event.item_id))
        )
          this.fail(
            "links",
            `the manifest names event ${seq}, whose item ${String(event.item_id)} is not among the items its erase events erased`,
            pos,
            seq,
          );
        const bit = seq - this.start;
        if (this.named.has(bit) || event === undefined) continue;
        this.named.add(bit);
        this.unsalted.delete(bit);
        if (salted.has(seq))
          this.breaksCommitment(
            seq,
            this.posOf(seq) ?? pos,
            `event ${seq} was erased but its salt was kept`,
          );
        else if (!holdsMarker(event))
          this.breaksCommitment(
            seq,
            this.posOf(seq) ?? pos,
            `event ${seq} was erased, but its redacted parts no longer hold the redaction marker: rewritten after the erasure`,
          );
        else if (committedParts(event).size > 0) this.erased++;
      }
    }
    this.counts.manifests++;
    return record;
  }

  private readVersion(row: Row, pos: number): string {
    const v = parsed(row.data);
    if (!isRecord(v) || v.kind !== "version" || !Number.isSafeInteger(v.version))
      this.fail("links", "a version record is not one this chain writes", pos);
    const record = chainCanonical(v as unknown as VersionRecord);
    if (record !== String(row.data))
      this.fail("links", "a version record is not one this chain writes", pos);
    const to = (v as unknown as VersionRecord).version;
    if (to !== (this.version as number) + 1 || to > MAX_CHAIN_VERSION)
      this.fail(
        "links",
        `the version entry moves the chain to version ${to}, which is not the next version after ${this.version} (this verifier knows up to ${MAX_CHAIN_VERSION})`,
        pos,
      );
    this.version = to;
    return record;
  }

  /** A cut's boundary (card GV18, chain version 3) against what the walk passed before it. */
  private readBoundary(row: Row, pos: number) {
    const v = parsed(row.data);
    const kind = String(row.kind);
    if ((this.version as number) < CUT_VERSION)
      this.fail(
        "links",
        `a ${kind} boundary is chained under chain version ${this.version}, which has no cuts`,
        pos,
      );
    if (!isRecord(v) || !(kind === "rollup" ? rollupShape(v) : sealShape(v)))
      return this.fail("links", `a ${kind} boundary is not one this chain writes`, pos);
    const record = chainCanonical(v);
    if (record !== String(row.data))
      this.fail("links", `a ${kind} boundary is not in the chain's canonical form`, pos);
    const cut = v as unknown as RollupBoundary | SealBoundary;
    const lastCut = this.cuts.at(-1)?.point ?? null;
    if (!samePoint(cut.prev, lastCut))
      this.fail(
        "links",
        `${kind} ${cut.n} names the previous cut as ${cut.prev === null ? "none" : `size ${cut.prev.size}`}, where the chain's previous cut is ${lastCut === null ? "none" : `at size ${lastCut.size}`}: the chain of cut checkpoints is broken`,
        pos,
      );
    if (cut.kind === "rollup") this.checkRollup(cut, pos);
    else this.checkSeal(cut, pos);
    return { record, cut };
  }

  private checkRollup(b: RollupBoundary, pos: number): void {
    if (b.n !== this.counts.rollups + 1)
      this.fail(
        "links",
        `rollup ${b.n} is chained where rollup ${this.counts.rollups + 1} comes next`,
        pos,
      );
    if (b.from !== this.rollupFrom || b.through < b.from || b.through > this.next - 1)
      this.fail(
        "links",
        `rollup ${b.n} covers seqs ${b.from} to ${b.through}, where it must begin at seq ${this.rollupFrom} and end at a seq chained before it (${this.next - 1})`,
        pos,
      );
    const mine = this.stubs.get(b.n);
    this.stubs.delete(b.n);
    this.doneRollups.add(b.n);
    const outside =
      mine?.first !== undefined && mine.first.seq < b.from
        ? mine.first
        : mine?.last !== undefined && mine.last.seq > b.through
          ? mine.last
          : undefined;
    if (outside !== undefined)
      this.fail(
        "links",
        `event ${outside.seq} is a stub of rollup ${b.n}, which covers seqs ${b.from} to ${b.through}`,
        outside.pos,
        outside.seq,
      );
    const count = mine?.leaves.size ?? 0;
    if (count !== b.events || mine?.leaves.root() !== b.leaves || mine.forms.root() !== b.stubs)
      this.fail(
        "links",
        `rollup ${b.n} commits to ${b.events} stubs, and the events table holds ${count} that ${count === b.events ? "do not match it: a stub was edited, or a body put back" : "it names"}`,
        pos,
      );
    this.rollupFrom = b.through + 1;
    this.counts.rollups++;
  }

  private checkSeal(b: SealBoundary, pos: number): void {
    if (b.n !== this.counts.seals + 1)
      this.fail(
        "links",
        `seal ${b.n} is chained where seal ${this.counts.seals + 1} comes next`,
        pos,
      );
    // A part's entries ended before other entries were chained; a whole
    // seal's end at its boundary, and follow every part passed.
    const held =
      b.through === undefined
        ? this.parts.length === 0
          ? this.held
          : undefined
        : this.parts[0]?.through === b.through
          ? this.parts.shift()
          : undefined;
    const seqs =
      held === undefined || held.first === null
        ? null
        : { from: held.first, through: held.last as number };
    if (
      held === undefined ||
      b.from !== this.sealFrom ||
      held.from !== b.from ||
      b.events !== held.events ||
      chainCanonical(b.seqs) !== chainCanonical(seqs) ||
      (b.through !== undefined && b.leaves !== held.leaves) ||
      b.manifest !== manifestDigest(manifestOf(this.cuts))
    )
      this.fail(
        "links",
        `seal ${b.n} does not describe the entries from chain position ${this.sealFrom} to ${b.through ?? "it"} (${held?.events ?? 0} events) or the segments before it`,
        pos,
      );
    this.sealing = held as Held;
    this.sealFrom = sealThrough(b, pos) + 1;
    this.counts.seals++;
  }

  /** After a boundary's entry is in the tree: the cut's checkpoint, and what its file carries. */
  private passCut(
    record: RollupBoundary | SealBoundary,
    pos: number,
    before: TreeAt,
    start: TreeAt,
  ): void {
    const cut: ChainCut = {
      pos,
      record,
      point: { size: pos + 1, root: this.tree.root() },
      hash: this.hash,
    };
    const consistency = this.since === null ? [] : consistencyFrom(this.atCut, this.since);
    this.last = { ...cut, before, start, consistency };
    this.cuts.push(cut);
    this.atCut = this.tree.frontier();
    this.since = new CompactRange(pos + 1);
    if (record.kind === "seal" && record.through === undefined) this.hold(this.ends.length > 0);
    this.sealing = null;
  }

  /** The checks that end a walk, in their order. */
  private finish(): void {
    const { db, counts, start } = this;
    const last = this.next - 1;
    const stray = [...this.stubs.entries()][0];
    if (stray !== undefined) {
      const s = stray[1].first as { seq: number; pos: number };
      this.fail(
        "links",
        `event ${s.seq} is a stub of rollup ${stray[0]}, which no boundary chains: its body was swapped for a stub no rollup made`,
        s.pos,
        s.seq,
      );
    }
    // A rolled-up read's explanation rows went to its file with its body.
    if (this.explained !== null)
      this.fail(
        "links",
        `read ${this.explained} was rolled up, yet explanation rows of it are in the log: put back or never moved`,
      );
    counts.entries = this.tree.size;
    this.checks.push({ name: "links", ok: true });

    const head = readHead(db);
    if (!head) this.fail("anchor", "the head row (chain_head) is gone");
    if (head?.size !== counts.entries || head.hash !== this.hash || head.seq !== last)
      this.fail(
        "anchor",
        `the head row says ${head?.size} entries ending in seq ${head?.seq}, where the chain holds ${counts.entries} ending in seq ${last}: its tail was cut, or the head was moved`,
      );
    const beyond = db.prepare("SELECT min(seq) AS seq FROM events WHERE seq > ?").get(last)?.seq;
    if (beyond !== null && beyond !== undefined)
      this.fail(
        "anchor",
        `event ${Number(beyond)} is not chained: appended by a writer that does not keep the chain, or inserted`,
        null,
        Number(beyond),
      );
    counts.unchained = Number(
      db.prepare("SELECT count(*) AS n FROM events WHERE seq < ?").get(start)?.n ?? 0,
    );
    this.checks.push({ name: "anchor", ok: true });

    counts.erased = this.erased;
    const unsalted = this.unsalted.first();
    if (unsalted !== null) {
      const seq = unsalted + start;
      if (this.commitment === null || seq < this.commitment.seq)
        this.breaksCommitment(
          seq,
          this.posOf(seq) ?? 0,
          `event ${seq}'s salt is gone and no chained manifest names it: a redaction no offboarding made, or a deleted salt`,
        );
    }
    const c = this.commitment;
    if (c !== null) this.fail("commitments", c.detail, c.pos, c.seq);
    const salt = db
      .prepare("SELECT min(seq) AS seq FROM chain_salts WHERE seq < ? OR seq > ?")
      .get(start, last)?.seq;
    if (salt !== null && salt !== undefined)
      this.fail(
        "commitments",
        `a salt is stored for seq ${Number(salt)}, which the chain does not hold`,
        null,
        Number(salt),
      );
    this.checks.push({ name: "commitments", ok: true });

    // Counted from the entries, so a failed report counts them all too (review
    // of card E1.9, finding 6).
    counts.attested = this.attested;
    const a = this.attestation;
    if (a !== null) this.fail("attestations", a.detail, a.pos, a.seq);
    counts.attestations_uncovered = this.uncoveredOutside(start, last);
    if (this.uncovered !== null)
      this.fail("attestations", this.uncovered.detail, null, this.uncovered.seq);
    counts.attestations_uncovered += this.uncoveredCount;
    this.checks.push({ name: "attestations", ok: true });
  }

  /** The attestation rows of events the chain does not hold, each checked to name its event; how many hold. */
  private uncoveredOutside(start: number, last: number): number {
    let n = 0;
    for (const [from, to] of [
      [Number.MIN_SAFE_INTEGER, start - 1],
      [last + 1, Number.MAX_SAFE_INTEGER],
    ] as const) {
      for (let after = from; ; ) {
        const rows = [...attestationsBetween(this.db, after, to, PAGE_ROWS).values()];
        const ids = new Map(
          this.db
            .prepare(rowsBySeqSql(this.db, "events", ["seq", "id"]))
            .all(JSON.stringify(rows.map((r) => r.seq)))
            .map((r) => [Number(r.seq), String(r.id)]),
        );
        for (const r of rows) if (this.names(r.seq, r.event_id, ids.get(r.seq) ?? null)) n++;
        if (rows.length < PAGE_ROWS) break;
        after = (rows.at(-1) as { seq: number }).seq + 1;
      }
    }
    return n;
  }

  /**
   * Reads the entries from position `from` to `through` again, as rollup
   * `rollup` left them, and checks that they still link between two hashes
   * this walk computed when it passed them (card GV68). The stubs that name
   * the rollup are those its boundary must commit to when the walk resumes.
   * Returns whether they do.
   */
  relink(from: number, through: number, rollup: number): boolean {
    if (this.anchors === null) throw new Error("relink takes a walk that keeps its hashes");
    const anchors = this.anchors;
    const block = Math.floor(from / ANCHOR_EVERY);
    const until = Math.min((Math.floor(through / ANCHOR_EVERY) + 1) * ANCHOR_EVERY, this.tree.size);
    let hash = block === 0 ? CHAIN_SEED : (anchors[block - 1] as string);
    this.guarded(() => {
      for (let at = block * ANCHOR_EVERY; at < until; ) {
        const rows = chainPage(this.db, at, until);
        if (rows.length === 0) this.fail("links", `position ${at} is missing`, at);
        const stored = eventsOf(this.db, rows);
        const stubIds: string[] = [];
        for (const row of rows) {
          const pos = Number(row.pos);
          if (pos !== at) this.fail("links", `position ${at} is missing`, at);
          at++;
          let leaf: string;
          if (row.kind === "event") {
            const seq = Number(row.seq);
            const e = leafOf(row, stored.get(seq));
            if (e === undefined)
              return this.fail("links", `event ${seq} or its entry is gone or changed`, pos, seq);
            leaf = e.leaf;
            if (e.stub === rollup && pos >= from && pos <= through) {
              this.stubsOf(rollup).push(seq, pos, leaf, e.body);
              this.counts.rolled_up++;
              stubIds.push(String(e.body.id));
            }
          } else leaf = leafHash(String(row.data));
          hash = chainLink(hash, leaf);
          if (hash !== String(row.hash))
            this.fail(
              "links",
              "the entry does not recompute between two points this run verified: it was changed since",
              pos,
              row.seq === null ? null : Number(row.seq),
            );
        }
        if (stubIds.length > 0) this.explained ??= explainedRead(this.db, stubIds);
      }
      const trusted =
        until === this.tree.size ? this.hash : (anchors[until / ANCHOR_EVERY - 1] as string);
      if (hash !== trusted)
        this.fail(
          "links",
          `the entries to position ${until - 1} no longer end at the hash this run verified: the log was rewritten since`,
          until - 1,
        );
    });
    return this.failure === null;
  }

  /**
   * The entries from position `from` on, for a seal's part to copy, each with
   * its rows as they are read now. They are digested as they are given, a
   * block at a time from the block's start, and a block that is not the one
   * the walk digested throws RowsChanged. The caller stops where its part
   * ends and calls `finish`, which reads the rest of that block: until it
   * returns, the last block's rows are not checked.
   */
  reread(from: number): { next(): RereadEntry | undefined; finish(): void } {
    if (this.digests === null) throw new Error("reread takes a walk that keeps its digests");
    const { db } = this;
    const digests = this.digests;
    const size = this.tree.size;
    const first = Math.floor(from / ANCHOR_EVERY) * ANCHOR_EVERY;
    let at = first;
    let block = createHash("sha256");
    let rows: Row[] = [];
    let stored: ReadonlyMap<number, Row> = new Map();
    let attests: ReadonlyMap<number, AttestationRecord> = new Map();
    const changed = (): never => {
      const start = Math.floor(Math.max(at - 1, 0) / ANCHOR_EVERY) * ANCHOR_EVERY;
      throw new RowsChanged(
        `the rows at chain positions ${start} to ${Math.min(start + ANCHOR_EVERY, size) - 1} are not the ones this run verified: an event, its columns, its entry or its attestation was changed since`,
      );
    };
    const step = (): RereadEntry | undefined => {
      if (at >= size) return undefined;
      if (rows.length === 0) {
        rows = chainPage(db, at, size);
        stored = eventsOf(db, rows);
        const seqs = [...stored.keys()];
        attests =
          seqs.length === 0
            ? new Map()
            : attestationsBetween(db, seqs[0] as number, seqs.at(-1) as number);
      }
      const row = rows.shift();
      if (row === undefined || Number(row.pos) !== at) return changed();
      const seq = row.seq === null ? null : Number(row.seq);
      const event = seq === null ? undefined : stored.get(seq);
      const attestation = seq === null ? undefined : attests.get(seq);
      digestRows(block, row, event, attestation);
      at++;
      const whole = at % ANCHOR_EVERY === 0;
      if (whole || at === size) {
        const read = whole ? digests[at / ANCHOR_EVERY - 1] : this.block.copy().digest("hex");
        if (block.digest("hex") !== read) changed();
        block = createHash("sha256");
      }
      const leaf = seq === null ? leafHash(String(row.data)) : leafOf(row, event)?.leaf;
      if (leaf === undefined) return changed();
      return {
        pos: at - 1,
        kind: String(row.kind),
        seq,
        data: String(row.data),
        hash: String(row.hash),
        body: event === undefined ? undefined : String(event.body),
        attestation,
        leaf,
      };
    };
    return {
      next: () => {
        while (at < from) step();
        return step();
      },
      finish: () => {
        while (at < size && at % ANCHOR_EVERY !== 0) step();
      },
    };
  }

  /**
   * The seal's part `held` is about to be chained: its entries leave those
   * the next segment holds, and its boundary is met when the walk resumes.
   */
  part(held: Held, end: TreeAt): void {
    this.parts.push(held);
    const events = this.held.events - held.events;
    this.held = {
      ...this.held,
      from: (held.through as number) + 1,
      events,
      first: events === 0 ? null : held.last === null ? this.held.first : held.last + 1,
      last: events === 0 ? null : this.held.last,
      start: end,
    };
  }
}

/** One entry's rows, every column as text with its length, into a block's digest. */
function digestRows(
  block: Hash,
  row: Row,
  stored: Row | undefined,
  attestation: AttestationRecord | undefined,
): void {
  const field = (v: unknown) => {
    if (v === null || v === undefined) block.update("-;");
    else {
      const s = String(v);
      block.update(`${s.length}:`);
      block.update(s);
    }
  };
  for (const k of ["pos", "kind", "seq", "data", "hash"]) field(row[k]);
  field(stored?.seq);
  for (const k of COLUMNS) field(stored?.[k]);
  field(stored?.body);
  field(attestation === undefined ? undefined : chainCanonical(attestation));
}

/** An event entry's leaf from its rows, and the rollup its stub names; undefined when they are not one event's. */
function leafOf(
  row: Row,
  stored: Row | undefined,
): { leaf: string; body: MemoryEvent; stub: number | null } | undefined {
  const b = parsed(stored?.body);
  const given = parsed(row.data);
  if (!isRecord(b) || b.seq !== Number(row.seq) || !isRecord(given)) return undefined;
  const body = b as unknown as MemoryEvent;
  const mark = stubMark(body);
  return {
    body,
    stub: mark?.rollup ?? null,
    leaf: mark?.leaf ?? leafHash(eventRecord(body, given as Record<string, string>)),
  };
}

/** The chain's rows from position `from` to before `before`, a page of them, the size of each with its event's body. */
function chainPage(db: Db, from: number, before: number): Row[] {
  const sizes = db
    .prepare(
      `SELECT c.pos, octet_length(c.data)
         + coalesce((SELECT octet_length(e.body) FROM events e WHERE e.seq = c.seq), 0) AS n
       FROM chain c WHERE c.pos >= ? AND c.pos < ? ORDER BY c.pos LIMIT ${PAGE_ROWS}`,
    )
    .all(from, before);
  if (sizes.length === 0) return [];
  const last = sizes[pageOf(sizes.map((r) => Number(r.n))) - 1] as Row;
  return db
    .prepare(
      "SELECT pos, kind, seq, data, hash FROM chain WHERE pos >= ? AND pos <= ? ORDER BY pos",
    )
    .all(from, Number(last.pos));
}

/** The event rows a page of verified chain rows chains, whose seqs follow one another. */
function eventsOf(db: Db, rows: readonly Row[]): Map<number, Row> {
  const seqs = rows.filter((r) => r.kind === "event").map((r) => Number(r.seq));
  const first = seqs[0];
  return first === undefined ? new Map() : storedEvents(db, first, first + seqs.length - 1);
}

/** The manifest of the segments a list of cuts holds (log/chain.ts ManifestEntry). */
export function manifestOf(cuts: readonly ChainCut[]): ManifestEntry[] {
  return cuts.flatMap((c) =>
    c.record.kind !== "seal"
      ? []
      : [
          {
            n: c.record.n,
            from: c.record.from,
            through: sealThrough(c.record, c.pos),
            size: c.point.size,
            root: c.point.root,
          },
        ],
  );
}

/** The event rows of a seq range, by seq. */
function storedEvents(db: Db, from: number, through: number): Map<number, Row> {
  if (through < from) return new Map();
  return new Map(
    db
      .prepare(
        "SELECT seq, id, op, item_id, actor, scope_from, scope_to, decision, body FROM events WHERE seq >= ? AND seq <= ? ORDER BY seq",
      )
      .all(from, through)
      .map((r) => [Number(r.seq), r]),
  );
}

/** Each seq asked for with its event's body, in the order asked, a page at a time; undefined when it is not one. */
function* eventsBySeq(
  db: Db,
  seqs: readonly number[],
): Generator<[number, MemoryEvent | undefined]> {
  for (let at = 0; at < seqs.length; ) {
    const page = seqs.slice(at, at + PAGE_ROWS);
    const sizes = new Map(
      db
        .prepare(rowsBySeqSql(db, "events", ["seq", "octet_length(body) AS n"]))
        .all(JSON.stringify(page))
        .map((r) => [Number(r.seq), Number(r.n)]),
    );
    const some = page.slice(0, pageOf(page.map((seq) => sizes.get(seq) ?? 0)));
    at += some.length;
    const bodies = new Map(
      db
        .prepare(rowsBySeqSql(db, "events", ["seq", "body"]))
        .all(JSON.stringify(some))
        .map((r) => [Number(r.seq), String(r.body)]),
    );
    for (const seq of some) {
      const b = parsed(bodies.get(seq));
      yield [seq, isRecord(b) ? (b as unknown as MemoryEvent) : undefined];
    }
  }
}

/** The first of these reads that still has an explanation row in the log, or null. */
function explainedRead(db: Db, ids: readonly string[]): string | null {
  const r = db
    .prepare(
      `${rowsByKeySql(db, "explanations", { column: "read_id", type: "text" }, ["read_id"])} LIMIT 1`,
    )
    .get(JSON.stringify(ids));
  return r === undefined ? null : String(r.read_id);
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
