// The snapshot at open (card GV19; ADR 0072 decisions 5, 7 and 13; ADR 0073
// decision 21; the plan's section 8, "Snapshots"). Each cut of the log (a
// read-event rollup, log/rollup.ts, or a content seal, log/segment.ts) saves
// the projection as it stands at the cut: every items row with every column
// card GV3 and card GV9 added, the grant index, the counts, the read counts,
// the head, card GV4's reach epoch and card GV5's text index rows. Opening a
// log whose projection is lost or behind, and rebuild() (events.ts), load the
// latest snapshot the chain vouches for and replay only the events after it,
// so the work grows with the tail, not with the log's whole history.
//
// What a snapshot is, and what the chain commits to. The chain does not
// cover the projection (log/projection-verify.ts), so a snapshot copied from
// the live tables would carry whatever someone with database access had
// written there, and a rebuild would put it back (the review of card GV19).
// So a cut first compares the projection with a replay of every event
// (compareProjection, in the cut's transaction, under the log's lock: work of
// the order of the log, as the cut's own walk of the chain), and saves a
// snapshot only when they are equal; otherwise, or above SNAPSHOT_MAX_CHARS,
// it saves none, its boundary names no projection, and its report says why
// (log/run.ts projectionAtCut). The boundary then carries the snapshot's
// digest (`projection`), so the chain commits to these bytes being the ones
// the cut saved, and the cut's check is what says they agreed with the
// events then. A content digest the cut's handle cannot open is not checked
// (verifyProjection's own limit), and is carried as stored. A snapshot is
// loaded only when every check holds (SnapshotCheck), each read by an index:
//   - file: its bytes match their sha256, decompress, and are a snapshot this
//     Engram reads, taken on a log of this backend;
//   - digest: its payload hashes to the digest its row records;
//   - boundary: the chain holds the cut's boundary at the row's position, in
//     canonical form, naming the cut's number and committing to that digest;
//   - anchor: the chain's hash at the boundary is the one the snapshot was
//     taken at, and links from the entry before it;
//   - checkpoint: the log stores the cut's checkpoint at that size, with that
//     root and that hash (log/run.ts sealCut); with `chain` the whole chain
//     is walked too and its root at the boundary recomputed (the CLI's
//     `engram log rebuild` does, without --fast);
//   - seq: the event the projection was taken after is still the log's, at
//     its seq, and chained before the boundary (a log cut back is refused);
//   - key: it was keyed under the digest key the rebuild keeps;
//   - tail: every chain entry after the boundary links from its hash, entry
//     by entry, each event entry recomputed from the event as stored, up to
//     the chain's head row, and no event is left unchained: the events the
//     load replays are the ones the chain holds.
// A snapshot that fails one is refused with that check and why, and the next
// older one is tried, then a full replay: never bytes other than those a cut
// saved after finding them equal to the events. Every check but the tail's
// reads a bounded number of rows; the tail's reads the entries and events
// after the boundary, which the load replays anyway.
//
// What it holds, and erasure. A snapshot holds what the projection holds, as
// stored: under shred a person scope's content sealed under its data key,
// never its plaintext; under redaction what the projection holds in the
// clear. An offboarding that erases deletes every snapshot in its
// transaction (plane/offboard.ts), as it deletes the erased items from the
// projection, and the residue check reads the table decompressed
// (residue.ts); the next cut writes a new one. At most SNAPSHOTS_KEPT are
// kept, the oldest deleted in the cut's transaction.
//
// Snapshots exist only on a cut log, and no registered run cuts (the plan's
// rule 7, the first case): every other log opens and rebuilds as before.
import { createHash } from "node:crypto";
import {
  gunzipSync,
  gzipSync,
  constants as Z,
  zstdCompressSync,
  zstdDecompressSync,
} from "node:zlib";
import { storedDigest } from "../crypto/digest-key.ts";
import type { Db, Row } from "../db/db.ts";
import { restoreTextRow, type TextRow, textRows } from "../plane/text-index.ts";
import type { MemoryEvent, MemoryItem } from "../schema.ts";
import {
  CHAIN_SEED,
  chainCanonical,
  chainLink,
  chainTables,
  cutDigest,
  eventRecord,
  leafHash,
  readHead,
  stubMark,
} from "./chain.ts";

export const SNAPSHOT_FORMAT = "engram.projection.snapshot";
/**
 * 2 since card GV10's fix pass: item_counts keyed by stated level and
 * category too (migration 21). A version 1 snapshot is refused at its file
 * check and the load falls back to a full replay; the next cut saves a 2.
 */
export const SNAPSHOT_VERSION = 2;
/** Snapshots kept at most: the latest, and one to fall back to. */
export const SNAPSHOTS_KEPT = 2;

/** The items columns a snapshot keeps, in this order (`id` first, `status` second). */
export const SNAPSHOT_ITEM_COLUMNS = [
  "id",
  "status",
  "body",
  "store_adapter",
  "store_key",
  "seq",
  "scope",
  "owner",
  "class",
  "valid_from",
  "valid_to",
  "ttl_expires",
  "content_digest",
  "retired_by",
  "sensitivity",
  "category",
] as const;

type Cell = string | number | null;

/** The projection as one cut saw it: what a snapshot's bytes hold, decompressed. */
export interface ProjectionSnapshot {
  format: typeof SNAPSHOT_FORMAT;
  version: typeof SNAPSHOT_VERSION;
  /** The backend it was taken on: a snapshot loads only on a log of the same. */
  dialect: Db["dialect"];
  /** The last event the projection covers (the head's seq), -1 for none. */
  seq: number;
  /** That event's id, empty for none. */
  event_id: string;
  /** Each items row, SNAPSHOT_ITEM_COLUMNS in order, by id. */
  items: Cell[][];
  /** item_grants: item id, position, holder, class, expiry. */
  grants: [string, number, string, string | null, string | null][];
  /** item_counts: scope, class, status, stated level and category ('' for none), n. */
  counts: [string, string, string, string, string, number][];
  /** read_counts: item id, n. */
  reads: [string, number][];
  /** projection_head: seq, event id, highest ts, withheld, items, digest key, unkeyed; null for none. */
  head: [number, string, string | null, number, number, string | null, number] | null;
  /** The reach epoch's seq; null when the log held no row. */
  epoch: number | null;
  /** The text index's rows: number (SQLite only), item id, scope, sealed. */
  text: [number | null, string, string, number][];
}

/** A snapshot's row, without its bytes. */
export interface SnapshotRow {
  n: number;
  cut: "rollup" | "seal";
  cut_n: number;
  /** The chain position of the cut's boundary. */
  pos: number;
  /** The checkpoint it is bound to: its size (pos + 1), root and the chain's hash at the boundary. */
  size: number;
  root: string;
  head: string;
  /** The last event the projection covers. */
  seq: number;
  /** The digest the boundary commits to. */
  digest: string;
  codec: SnapshotCodec;
  raw_bytes: number;
  bytes: number;
  items: number;
  sha256: string;
  at: string;
}

/** What a cut reports of the snapshot it wrote. */
export interface SnapshotWritten {
  n: number;
  seq: number;
  items: number;
  digest: string;
  codec: SnapshotCodec;
  bytes: number;
  raw_bytes: number;
  sha256: string;
}

/** Why a snapshot was not loaded (see the module comment). */
export type SnapshotCheck =
  | "file"
  | "digest"
  | "boundary"
  | "anchor"
  | "checkpoint"
  | "seq"
  | "key"
  | "tail";

export interface SnapshotRefusal {
  n: number;
  check: SnapshotCheck;
  detail: string;
}

export type SnapshotCodec = "zstd" | "gzip";

const hasZstd = (): boolean => typeof zstdCompressSync === "function";
const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
const GZIP_MAGIC = Buffer.from([0x1f, 0x8b]);
/** The zstd level a snapshot is written at, as a cut file's (log/cut.ts): fixed, so its bytes are deterministic. */
const ZSTD_LEVEL = 12;

const sha256Hex = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const txt = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

/** The digest a cut's boundary names of its snapshot. */
export const snapshotDigest = (payload: ProjectionSnapshot): string =>
  cutDigest("projection", payload);

/** The projection of `db` as it stands, in the caller's transaction (a cut's). */
export function captureProjection(db: Db): ProjectionSnapshot {
  const h = db
    .prepare(
      "SELECT seq, event_id, max_ts, withheld, items, digest_key, unkeyed FROM projection_head WHERE k = 0",
    )
    .get();
  const e = db.prepare("SELECT seq FROM reach_epoch WHERE k = 0").get();
  return {
    format: SNAPSHOT_FORMAT,
    version: SNAPSHOT_VERSION,
    dialect: db.dialect,
    seq: h === undefined ? -1 : Number(h.seq),
    event_id: h === undefined ? "" : String(h.event_id),
    items: db
      .prepare(`SELECT ${SNAPSHOT_ITEM_COLUMNS.join(", ")} FROM items ORDER BY id`)
      .all()
      .map((r) => SNAPSHOT_ITEM_COLUMNS.map((c) => (c === "seq" ? num(r[c]) : txt(r[c])))),
    grants: db
      .prepare("SELECT item_id, pos, holder, class, expires FROM item_grants ORDER BY item_id, pos")
      .all()
      .map((r) => [
        String(r.item_id),
        Number(r.pos),
        String(r.holder),
        txt(r.class),
        txt(r.expires),
      ]),
    counts: db
      .prepare(
        "SELECT scope, class, status, sensitivity, category, n FROM item_counts ORDER BY scope, class, status, sensitivity, category",
      )
      .all()
      .map((r) => [
        String(r.scope),
        String(r.class),
        String(r.status),
        String(r.sensitivity),
        String(r.category),
        Number(r.n),
      ]),
    reads: db
      .prepare("SELECT item_id, n FROM read_counts ORDER BY item_id")
      .all()
      .map((r) => [String(r.item_id), Number(r.n)]),
    head:
      h === undefined
        ? null
        : [
            Number(h.seq),
            String(h.event_id),
            txt(h.max_ts),
            Number(h.withheld),
            Number(h.items),
            txt(h.digest_key),
            Number(h.unkeyed ?? 0),
          ],
    epoch: e === undefined ? null : Number(e.seq),
    text: textRows(db).map((r) => [r.n, r.item_id, r.scope, r.sealed]),
  };
}

/**
 * The largest snapshot a cut saves, in characters of its JSON: a quarter of
 * V8's longest string (2^29 - 24 characters on 64-bit). The payload is
 * written and read as one JSON string, and its digest is taken over its
 * canonical form, another; above this a cut saves no snapshot and says why
 * (the review of card GV19), so a cut never fails on a large log, and the
 * log opens and rebuilds by a full replay, as before card GV19.
 */
export const SNAPSHOT_MAX_CHARS = 2 ** 27;

/**
 * The length of the payload's JSON, summed a row at a time so no string of
 * the whole is built: the frame (the payload with its five row tables empty,
 * so its head, epoch and ids counted as they are) and each row's own JSON
 * with one separator. Never under JSON.stringify(payload).length, and at
 * most five over it (one separator per table a row too many). Card GV19's
 * final review found the earlier fixed frame of 256 an underestimate (3041
 * against 3062); card GV53 counts the frame instead.
 */
export function snapshotChars(payload: ProjectionSnapshot): number {
  let n = JSON.stringify({
    ...payload,
    items: [],
    grants: [],
    counts: [],
    reads: [],
    text: [],
  }).length;
  const rows = [payload.items, payload.grants, payload.counts, payload.reads, payload.text];
  for (const table of rows) for (const r of table) n += JSON.stringify(r).length + 1;
  return n;
}

/**
 * The characters a snapshot of `db` holds at least, asked of the database
 * without reading a row into memory (card GV68): the items' stored bodies,
 * which its JSON holds escaped.
 */
export function snapshotAtLeast(db: Db): number {
  return Number(db.prepare("SELECT coalesce(sum(length(body)), 0) AS n FROM items").get()?.n ?? 0);
}

/** The snapshot's bytes: its JSON compressed (zstd where Node offers it, else gzip), as base64, and their sha256. */
export function encodeSnapshot(payload: ProjectionSnapshot, codec?: SnapshotCodec) {
  const text = JSON.stringify(payload);
  const input = Buffer.from(text, "utf8");
  const use: SnapshotCodec = codec ?? (hasZstd() ? "zstd" : "gzip");
  const bytes =
    use === "zstd"
      ? zstdCompressSync(input, {
          params: { [Z.ZSTD_c_compressionLevel]: ZSTD_LEVEL, [Z.ZSTD_c_checksumFlag]: 1 },
        })
      : gzipSync(input, { level: 9 });
  return {
    body: Buffer.from(bytes).toString("base64"),
    sha256: sha256Hex(bytes),
    bytes: bytes.length,
    raw_bytes: input.length,
    codec: use,
  };
}

/** A snapshot's payload from its compressed bytes; throws when they are not one. */
function decodeBytes(bytes: Buffer): ProjectionSnapshot {
  let text: string;
  if (bytes.subarray(0, 4).equals(ZSTD_MAGIC)) {
    if (!hasZstd()) throw new Error("the snapshot is zstd, which this Node does not offer");
    text = zstdDecompressSync(bytes).toString("utf8");
  } else if (bytes.subarray(0, 2).equals(GZIP_MAGIC)) text = gunzipSync(bytes).toString("utf8");
  else throw new Error("its bytes are neither zstd nor gzip");
  return JSON.parse(text) as ProjectionSnapshot;
}

/** A snapshot's payload from its row's base64 body (for tests and the residue check). */
export function decodeSnapshot(body: string): ProjectionSnapshot {
  return decodeBytes(Buffer.from(body, "base64"));
}

/** Whether `db` holds migration 20's table. */
export function snapshotTable(db: Db): boolean {
  const sql =
    db.dialect === "postgres"
      ? "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = current_schema() AND tablename = 'projection_snapshots'"
      : "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'projection_snapshots'";
  return Number(db.prepare(sql).get()?.n) > 0;
}

const ROW_COLUMNS =
  "n, cut, cut_n, pos, size, root, head, seq, digest, codec, raw_bytes, bytes, items, sha256, at";

function rowOf(r: Row): SnapshotRow {
  return {
    n: Number(r.n),
    cut: String(r.cut) as SnapshotRow["cut"],
    cut_n: Number(r.cut_n),
    pos: Number(r.pos),
    size: Number(r.size),
    root: String(r.root),
    head: String(r.head),
    seq: Number(r.seq),
    digest: String(r.digest),
    codec: String(r.codec) as SnapshotCodec,
    raw_bytes: Number(r.raw_bytes),
    bytes: Number(r.bytes),
    items: Number(r.items),
    sha256: String(r.sha256),
    at: String(r.at),
  };
}

/** The snapshots the log keeps, the latest first, without their bytes; none on a log without the table. */
export function snapshotRows(db: Db): SnapshotRow[] {
  if (!snapshotTable(db)) return [];
  return db
    .prepare(`SELECT ${ROW_COLUMNS} FROM projection_snapshots ORDER BY n DESC`)
    .all()
    .map(rowOf);
}

/**
 * Stores `payload` as the snapshot of the cut whose boundary is at chain
 * position `cut.pos`, sealed by the checkpoint of `cut.size`, `cut.root` and
 * `cut.head`, in the cut's transaction, and deletes those past
 * SNAPSHOTS_KEPT.
 */
export function storeSnapshot(
  db: Db,
  payload: ProjectionSnapshot,
  cut: {
    kind: "rollup" | "seal";
    n: number;
    pos: number;
    size: number;
    root: string;
    head: string;
    at: string;
  },
  codec?: SnapshotCodec,
): SnapshotWritten {
  const e = encodeSnapshot(payload, codec);
  const digest = snapshotDigest(payload);
  const n = Number(
    db.prepare("SELECT coalesce(max(n), 0) + 1 AS n FROM projection_snapshots").get()?.n ?? 1,
  );
  db.prepare(
    `INSERT INTO projection_snapshots (${ROW_COLUMNS}, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    n,
    cut.kind,
    cut.n,
    cut.pos,
    cut.size,
    cut.root,
    cut.head,
    payload.seq,
    digest,
    e.codec,
    e.raw_bytes,
    e.bytes,
    payload.items.length,
    e.sha256,
    cut.at,
    e.body,
  );
  db.prepare("DELETE FROM projection_snapshots WHERE n <= ?").run(n - SNAPSHOTS_KEPT);
  return {
    n,
    seq: payload.seq,
    items: payload.items.length,
    digest,
    codec: e.codec,
    bytes: e.bytes,
    raw_bytes: e.raw_bytes,
    sha256: e.sha256,
  };
}

/**
 * Deletes every snapshot (an offboarding that erases, in its transaction):
 * each holds the erased items as the projection held them. Returns how many.
 */
export function dropSnapshots(db: Db): number {
  // One statement: the plane's handles are migrated (migration 20), so no catalogue read.
  return Number(db.prepare("DELETE FROM projection_snapshots").run().changes ?? 0);
}

/** Chain entries (and their events) the tail check reads at a time. */
const PAGE = 500;

/**
 * Why the chain's entries after position `pos` do not link from `hash`, up
 * to the head row, with the events from `seq + 1` each chained in order; null
 * when they do. Reads only the entries and events after the boundary.
 */
function tailBreak(db: Db, pos: number, hash: string, seq: number): string | null {
  let prev = hash;
  let last = pos;
  let next = seq + 1;
  const page = db.prepare(
    `SELECT pos, kind, seq, data, hash FROM chain WHERE pos > ? ORDER BY pos LIMIT ${PAGE}`,
  );
  const events = db.prepare("SELECT seq, body FROM events WHERE seq >= ? AND seq <= ?");
  for (let after = pos; ; ) {
    const rows = page.all(after);
    const seqs = rows.filter((r) => r.kind === "event").map((r) => Number(r.seq));
    const bodies = new Map<number, string>();
    if (seqs.length > 0)
      for (const e of events.all(Math.min(...seqs), Math.max(...seqs)))
        bodies.set(Number(e.seq), String(e.body));
    for (const r of rows) {
      const p = Number(r.pos);
      if (p !== last + 1) return `chain position ${last + 1} is missing`;
      let leaf: string;
      if (r.kind === "event") {
        const s = Number(r.seq);
        if (s !== next)
          return `the entry at chain position ${p} chains seq ${s}, where seq ${next} comes next`;
        const text = bodies.get(s);
        if (text === undefined) return `event ${s} is chained but not in the log`;
        let body: MemoryEvent;
        let given: Record<string, string>;
        try {
          body = JSON.parse(text) as MemoryEvent;
          given = JSON.parse(String(r.data)) as Record<string, string>;
        } catch {
          return `event ${s} or its entry is not JSON`;
        }
        if (body.seq !== s) return `event ${s}'s body says seq ${String(body.seq)}: moved`;
        const mark = stubMark(body);
        leaf = mark === null ? leafHash(eventRecord(body, given)) : mark.leaf;
        next++;
      } else {
        const data = String(r.data);
        let parsed: unknown;
        try {
          parsed = JSON.parse(data);
        } catch {
          return `the ${String(r.kind)} entry at chain position ${p} is not JSON`;
        }
        if (chainCanonical(parsed) !== data)
          return `the ${String(r.kind)} entry at chain position ${p} is not in the chain's canonical form`;
        leaf = leafHash(data);
      }
      const h = chainLink(prev, leaf);
      if (h !== String(r.hash))
        return `the entry at chain position ${p} does not link from the snapshot's anchor: it, or one before it, was changed`;
      prev = h;
      last = p;
    }
    if (rows.length < PAGE) break;
    after = Number(rows[rows.length - 1]?.pos);
  }
  const head = readHead(db);
  if (head === undefined || head.size !== last + 1 || head.hash !== prev || head.seq !== next - 1)
    return "the chain's head row does not end the entries after the snapshot: its tail was cut, or the head was moved";
  const beyond = Number(
    db.prepare("SELECT coalesce(max(seq), -1) AS s FROM events").get()?.s ?? -1,
  );
  if (beyond > next - 1) return `event ${next} is not chained`;
  return null;
}

/** What a full walk of the chain says, for the checkpoint check with `chain` (log/verify.ts walkChain). */
export interface ChainWitness {
  failure: { check: string; detail: string } | null;
  cuts: readonly { pos: number; point: { size: number; root: string } }[];
}

/** The snapshot `row` (with its base64 body), checked; its payload, or why it is refused. */
function checkSnapshot(
  db: Db,
  row: SnapshotRow & { body: string },
  key: string | null,
  chain: ChainWitness | undefined,
): ProjectionSnapshot | SnapshotRefusal {
  const refuse = (check: SnapshotCheck, detail: string): SnapshotRefusal => ({
    n: row.n,
    check,
    detail,
  });
  const bytes = Buffer.from(row.body, "base64");
  if (sha256Hex(bytes) !== row.sha256)
    return refuse("file", "its bytes do not match their sha256: edited or damaged");
  let payload: ProjectionSnapshot;
  try {
    payload = decodeBytes(bytes);
  } catch (e) {
    return refuse("file", `its bytes do not decompress to a snapshot: ${(e as Error).message}`);
  }
  if (payload?.format !== SNAPSHOT_FORMAT || payload.version !== SNAPSHOT_VERSION)
    return refuse("file", "it is not a snapshot this Engram reads (format or version)");
  if (payload.dialect !== db.dialect)
    return refuse(
      "file",
      `it was taken on a ${payload.dialect} log, and this one is ${db.dialect}`,
    );
  if (snapshotDigest(payload) !== row.digest || payload.seq !== row.seq)
    return refuse("digest", "its payload does not match the digest its row records");
  if (!chainTables(db)) return refuse("boundary", "the log keeps no chain to vouch for it");
  const b = db.prepare("SELECT kind, data, hash FROM chain WHERE pos = ?").get(row.pos);
  if (b === undefined || String(b.kind) !== row.cut)
    return refuse("boundary", `the chain holds no ${row.cut} boundary at position ${row.pos}`);
  const data = String(b.data);
  let record: { n?: unknown; projection?: unknown };
  try {
    record = JSON.parse(data) as typeof record;
  } catch {
    return refuse("boundary", `the boundary at chain position ${row.pos} is not JSON`);
  }
  if (chainCanonical(record) !== data || record.n !== row.cut_n)
    return refuse(
      "boundary",
      `the boundary at chain position ${row.pos} is not ${row.cut} ${row.cut_n}'s`,
    );
  if (record.projection !== row.digest)
    return refuse(
      "boundary",
      `the ${row.cut} boundary at chain position ${row.pos} commits to another projection: the snapshot is not the one the chain vouches for`,
    );
  const before =
    row.pos === 0
      ? CHAIN_SEED
      : String(db.prepare("SELECT hash FROM chain WHERE pos = ?").get(row.pos - 1)?.hash ?? "");
  if (String(b.hash) !== row.head || chainLink(before, leafHash(data)) !== row.head)
    return refuse(
      "anchor",
      `the chain's hash at its boundary (position ${row.pos}) is not the one it was taken at, or does not link from the entry before it`,
    );
  const cp = db
    .prepare("SELECT n FROM chain_checkpoints WHERE size = ? AND root = ? AND head = ?")
    .get(row.size, row.root, row.head);
  if (row.size !== row.pos + 1 || cp === undefined)
    return refuse(
      "checkpoint",
      `the log stores no checkpoint at size ${row.size} with the root and hash it is bound to`,
    );
  if (chain !== undefined) {
    if (chain.failure !== null)
      return refuse(
        "checkpoint",
        `the chain does not verify (${chain.failure.check}: ${chain.failure.detail})`,
      );
    const c = chain.cuts.find((x) => x.pos === row.pos);
    if (c === undefined || c.point.root !== row.root || c.point.size !== row.size)
      return refuse(
        "checkpoint",
        `the chain's root at size ${row.size}, recomputed, is not the root it is bound to`,
      );
  }
  if (payload.seq >= 0) {
    const e = db.prepare("SELECT id FROM events WHERE seq = ?").get(payload.seq);
    const at = db
      .prepare("SELECT pos FROM chain WHERE seq = ? AND kind = 'event'")
      .get(payload.seq);
    if (e === undefined || String(e.id) !== payload.event_id)
      return refuse(
        "seq",
        `the event it was taken after (seq ${payload.seq}) is no longer the log's: the log was cut back`,
      );
    if (at === undefined || Number(at.pos) >= row.pos)
      return refuse("seq", `event ${payload.seq} is not chained before its boundary`);
  }
  const theirs = payload.head?.[5] ?? null;
  if (theirs !== key)
    return refuse(
      "key",
      `it was keyed under digest key ${theirs ?? "none"}, and the projection keeps ${key ?? "none"}`,
    );
  const broken = tailBreak(db, row.pos, row.head, payload.seq);
  if (broken !== null) return refuse("tail", broken);
  return payload;
}

/** The snapshot chosen for a load: its row and payload, or none; and every one refused on the way. */
export interface SnapshotChoice {
  chosen: { row: SnapshotRow; payload: ProjectionSnapshot } | null;
  refused: SnapshotRefusal[];
}

/**
 * The latest snapshot the chain vouches for under digest key `key` (see the
 * module comment), trying the next older one after a refusal; `chain`, a
 * full walk of the chain, adds its recomputed root to the checkpoint check.
 */
export function chooseSnapshot(db: Db, key: string | null, chain?: ChainWitness): SnapshotChoice {
  const refused: SnapshotRefusal[] = [];
  if (!snapshotTable(db)) return { chosen: null, refused };
  const rows = db
    .prepare(`SELECT ${ROW_COLUMNS}, body FROM projection_snapshots ORDER BY n DESC`)
    .all();
  for (const r of rows) {
    const row = { ...rowOf(r), body: String(r.body) };
    const checked = checkSnapshot(db, row, key, chain);
    if ("check" in checked) {
      refused.push(checked);
      continue;
    }
    const { body: _body, ...plain } = row;
    return { chosen: { row: plain, payload: checked }, refused };
  }
  return { chosen: null, refused };
}

/**
 * Writes a chosen snapshot's tables into an emptied projection, in the
 * caller's transaction (events.ts rebuild): the items with every column, the
 * grants, the counts, the read counts, the head and the reach epoch's seq
 * (its generation kept), and the text index's rows with their postings made
 * from the items as stored. A row whose digest the snapshot's handle could
 * not open and this one can is filled, as a full replay fills it.
 */
export function restoreProjection(db: Db, payload: ProjectionSnapshot): void {
  const cols = SNAPSHOT_ITEM_COLUMNS;
  const insert = db.prepare(
    `INSERT INTO items (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
  );
  const bodies = new Map<string, MemoryItem>();
  for (const r of payload.items) {
    insert.run(...r);
    bodies.set(String(r[0]), JSON.parse(String(r[2])) as MemoryItem);
  }
  const grant = db.prepare(
    "INSERT INTO item_grants (item_id, pos, holder, class, expires) VALUES (?, ?, ?, ?, ?)",
  );
  for (const g of payload.grants) grant.run(...g);
  const count = db.prepare(
    "INSERT INTO item_counts (scope, class, status, sensitivity, category, n) VALUES (?, ?, ?, ?, ?, ?)",
  );
  for (const c of payload.counts) count.run(...c);
  const read = db.prepare("INSERT INTO read_counts (item_id, n) VALUES (?, ?)");
  for (const r of payload.reads) read.run(...r);
  for (const [n, item_id, scope, sealed] of payload.text)
    restoreTextRow(db, { n, item_id, scope, sealed } satisfies TextRow, bodies.get(item_id));
  let head = payload.head;
  if (head !== null && head[6] > 0) {
    // Digests the cut's handle could not open, filled where this one can.
    const key = head[5];
    const set = db.prepare("UPDATE items SET content_digest = ? WHERE id = ?");
    let filled = 0;
    for (const r of db.prepare("SELECT id, body FROM items WHERE content_digest IS NULL").all()) {
      const digest = storedDigest(db, key, JSON.parse(String(r.body)) as MemoryItem);
      if (digest === null) continue;
      set.run(digest, String(r.id));
      filled++;
    }
    head = [head[0], head[1], head[2], head[3], head[4], head[5], head[6] - filled];
  }
  if (head !== null)
    db.prepare(
      "INSERT INTO projection_head (k, seq, event_id, max_ts, withheld, items, digest_key, unkeyed) VALUES (0, ?, ?, ?, ?, ?, ?, ?)",
    ).run(...head);
  // No epoch row at the cut: the row is left as it is, so its generation is
  // kept and never repeats an earlier value (a stale handle's key matching
  // again), and rebuild() recomputes its seq after the tail (fillReachEpoch).
  if (payload.epoch !== null)
    db.prepare(
      "INSERT INTO reach_epoch (k, seq) VALUES (0, ?) ON CONFLICT (k) DO UPDATE SET seq = excluded.seq",
    ).run(payload.epoch);
}
