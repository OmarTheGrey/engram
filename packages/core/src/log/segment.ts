// Content segments (card GV18, ADR 0038's amendment of 2026-12-23; ADR 0072
// decision 13 as ADR 0073 decision 11 refines it), under `erasure.mode:
// shred` only. A seal cuts the log at its head: the chain's entries from the
// previous segment's boundary (or the genesis) to the head, each event entry
// with its body and attestation, are copied into one compressed segment file
// (log/cut.ts) with a manifest of the segments before it, and a boundary
// entry closing them is chained, sealed by a signed checkpoint. The live
// database keeps every event (card GV19 loads a snapshot at open; an object
// store is backlog card GV20), and the seal saves the projection as a
// snapshot its boundary commits to (card GV19, log/snapshot.ts).
//
// Why shred only. A file copied out of the log is never rewritten, so what
// an erasure would later rewrite in the log must be unopenable in the file
// once the person's key is shredded. Under redaction nothing makes it so,
// and the seal is refused with its rule (engram/log/seal/redaction). Under
// shred, before anything is cut, each event's parts an erasure rewrites
// (log/redact.ts: an item's content, provenance ref, hash and session entry
// id; a lint's evidence) are checked, and the seal is refused
// (engram/log/seal/unsealed), naming the event, unless each is either
//   - already the redaction marker (an erasure redacted it);
//   - in a scope no offboarding erases (ADR 0010: a role or team scope is
//     handed over, not erased): an item outside every person scope that is
//     not a question asked of another person, or a lint whose evidence names
//     no item of a person scope;
//   - or sealed under its person scope's data key: the content as the log
//     stores it (crypto/sealed.ts, its `_sealed` mark) and the evidence
//     likewise (`_sealed_evidence`); the provenance ref, hash and session
//     entry id, which the log stores in plain, are sealed in the file by the
//     seal itself under the same key (associated data: a tag, the scope, the
//     event's id and the part), listed in the entry's `sealed`, and so is
//     the item's label (card GV9: sensitivity and category, each where
//     held), which the log also stores in plain, as one envelope padded to
//     one width (card GV52: SEALED_LABEL), so its length names no level. A
//     question a
//     person asked another person's twin (card TW16) is erased with the
//     asker but sealed under the asked person's key, so it is refused.
// The chain's leaf of an event commits to those parts by salted commitment,
// not their value, so a part sealed in the file leaves the leaf unchanged;
// the boundary's `bodies` root commits to the bodies as the file holds them.
//
// A long log (card GV68). One file holds at most CUT_LIMITS.events chain
// entries and CUT_LIMITS.chars characters, so a seal of more is made in as
// many segments as it takes, each in a transaction of its own (log/run.ts).
// A boundary is appended at the head, so every part but the last closes
// entries others already follow: its boundary names where it ends and the root
// of its entries' leaves (log/chain.ts SealBoundary), and its file carries the
// boundary and the tree before it, as a rollup's file does (log/cut.ts, file
// version 2). The last part, and a seal of one file, is as before the card,
// and holds the boundaries of the parts before it as entries. What may not be
// sealed is looked for in the whole range before the first part is cut.

import { openDataKey } from "../crypto/keys.ts";
import { sealingProvider, sealText, shredding } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import { mayBeAsk } from "../plane/ask-mark.ts";
import { type MemoryEvent, type MemoryItem, PersonScope, type Policy } from "../schema.ts";
import {
  type AttestationRecord,
  attestationsBetween,
  chainCanonical,
  committedParts,
  LABEL_PARTS,
  leafHash,
  manifestDigest,
  type SealBoundary,
} from "./chain.ts";
import {
  CUT_FILE_VERSION,
  encodeCutFile,
  fileCheckpoint,
  PART_FILE_VERSION,
  SEALED_LABEL,
  SEGMENT_FORMAT,
  type SegmentEntry,
  type SegmentFile,
} from "./cut.ts";
import { TreeBuilder } from "./merkle.ts";
import { lintHead, redacted, redactedLintReason } from "./redact.ts";
import {
  CUT_FRAME_CHARS,
  CUT_RULES,
  type CutContext,
  type CutLimits,
  type CutOptions,
  type CutPart,
  CutRefused,
  type CutResult,
  type CutRun,
  cutFileName,
  cutRun,
  lastCutEnd,
  limitsOf,
  projectionAtCut,
  rangeChanged,
  SAVED_WITH_LAST,
  sealCut,
  sha256Hex,
} from "./run.ts";
import { snapshotDigest, storeSnapshot } from "./snapshot.ts";
import { manifestOf } from "./walk.ts";

/** Chain entries a seal reads at a time, with their events and attestations. */
const PAGE = 500;

const utf8 = (s: string) => new TextEncoder().encode(s);

/** The associated data of a part a segment seals in its file. */
export const segmentAad = (scope: string, eventId: string, part: string) =>
  utf8(`engram.segment.v1\u0000${scope}\u0000${eventId}\u0000${part}`);

const PROVENANCE_PARTS = ["ref", "hash", "session_entry_id"] as const;

/**
 * Where a segment file holds a person scope's item's label (card GV52): one
 * envelope of `{sensitivity, category}` as the item held them, in place of
 * both parts, opened with segmentAad(scope, event id, "label"). The key is
 * no field of MemoryItem; a segment's verifier takes it out of a copy of the
 * body before the leaf (log/cut.ts), so the event's leaf is the one its log
 * entry chained, and the chain's own skeleton keeps it, so a log item that
 * holds it fails engram log verify. Defined in log/cut.ts.
 */
export { SEALED_LABEL };

/**
 * The width a label's JSON is padded to before it is sealed (card GV52), so
 * every sealed label has one length: a level of at most 9 characters and a
 * category of at most 64 (schema.ts) give at most 105 bytes.
 */
export const LABEL_SEAL_BYTES = 128;

/**
 * A label's JSON padded with spaces to LABEL_SEAL_BYTES UTF-8 bytes, the
 * width it is sealed at and the unit its length check counts (card GV52's
 * fix round 2: padEnd counted UTF-16 units, the same only while a label is
 * ASCII). The caller has checked it is no longer than that.
 */
export function padLabel(plain: string): string {
  return plain + " ".repeat(Math.max(0, LABEL_SEAL_BYTES - utf8(plain).length));
}

const isPersonScope = (scope: unknown) => PersonScope.safeParse(scope).success;

/**
 * Why `body`'s erasable parts may not go into a file as they are, or how they
 * go; null: as stored. `look` only asks whether they may: nothing is sealed
 * (card GV68, the look at a seal's whole range before its first part).
 */
function sealedForFile(
  db: Db,
  body: MemoryEvent,
  personItems: () => readonly string[],
  look = false,
): { body: MemoryEvent; sealed: string[] } | string | null {
  if (committedParts(body).size === 0) return null;
  if (body.op === "lint" && typeof body.reason === "string") {
    const marked = (body as unknown as Record<string, unknown>)._sealed_evidence === true;
    if (marked || redactedLintReason(body.reason) === body.reason) return null;
    const head = lintHead(body.reason);
    const evidence = head === null ? body.reason : body.reason.slice(head.length);
    const named = personItems().find((id) => evidence.includes(id));
    return named === undefined
      ? null
      : `lint event ${body.seq}'s evidence names item ${named} of a person scope in plain, which an erasure would rewrite and no data key seals`;
  }
  const item = body.item as MemoryItem | undefined;
  if (item === undefined || item === null) return null;
  if (chainCanonical(redacted(item)) === chainCanonical(item)) return null;
  const scope = item.scope;
  if (!isPersonScope(scope))
    return mayBeAsk(item)
      ? `event ${body.seq} holds a question in ${scope}, which an erasure would rewrite and no person scope's key seals`
      : null;
  if (mayBeAsk(item) && item.provenance.actor !== scope)
    return `event ${body.seq} holds a question ${item.provenance.actor} asked of ${scope}'s twin, which is erased with the asker but sealed under ${scope}'s key`;
  if ((item as unknown as Record<string, unknown>)._sealed !== true)
    return `event ${body.seq}'s content in ${scope} is not sealed under the scope's data key (written before shred was on)`;
  const provider = sealingProvider(db);
  if (provider === undefined)
    return `event ${body.seq}'s provenance in ${scope} must be sealed under the scope's data key, and this handle holds no key provider (open the log with the operator key)`;
  let key: ReturnType<typeof openDataKey>;
  try {
    key = openDataKey(db, provider, scope);
  } catch (e) {
    return `event ${body.seq}'s provenance in ${scope} cannot be sealed: ${(e as Error).message}`;
  }
  if (key === undefined) return `${scope} holds no data key to seal event ${body.seq}'s provenance`;
  const seal: typeof sealText = look ? () => "" : sealText;
  const provenance: Record<string, unknown> = { ...item.provenance };
  const sealed: string[] = [];
  for (const part of PROVENANCE_PARTS) {
    if (provenance[part] === undefined) continue;
    provenance[part] = seal(
      key,
      JSON.stringify(provenance[part]),
      segmentAad(scope, String(body.id), `provenance.${part}`),
    );
    sealed.push(`provenance.${part}`);
  }
  // The label (card GV9), which an erasure drops and the log holds in plain
  // (ADR 0051's amendment of 2026-12-23), is sealed in the file too, as one
  // envelope padded to LABEL_SEAL_BYTES (card GV52: two unpadded envelopes
  // told the level by their length, a four-value enum), in place of both
  // parts, under its own associated data.
  const {
    sensitivity: _level,
    category: _category,
    ...rest
  } = item as MemoryItem & Record<string, unknown>;
  const held = item as unknown as Record<string, unknown>;
  const label: Record<string, unknown> = {};
  for (const part of LABEL_PARTS) if (held[part] !== undefined) label[part] = held[part];
  if (Object.keys(label).length === 0)
    return { body: { ...body, item: { ...item, provenance } as MemoryItem }, sealed };
  const plain = JSON.stringify(label);
  if (utf8(plain).length > LABEL_SEAL_BYTES)
    return `event ${body.seq}'s label in ${scope} is longer than the ${LABEL_SEAL_BYTES} bytes a segment pads it to`;
  return {
    body: {
      ...body,
      item: {
        ...rest,
        [SEALED_LABEL]: seal(key, padLabel(plain), segmentAad(scope, String(body.id), "label")),
        provenance,
      } as unknown as MemoryItem,
    },
    sealed: [...sealed, SEALED_LABEL],
  };
}

/**
 * Seals the chain from the previous segment to the head (see the module
 * comment), in as many segments as it takes: the run's `cuts`. Returns a
 * result with `n` null and no cut, having written nothing, when no entry
 * follows the last segment.
 */
export function sealSegment(
  db: Db,
  options: CutOptions & { policy: Pick<Policy, "erasure"> },
): CutRun {
  if (!shredding(options.policy))
    throw new CutRefused(
      CUT_RULES.redaction,
      "the log is under erasure.mode redact: a content segment copied out of it would keep what an erasure later rewrites in the log, so only a log under shred seals content (ADR 0072 decision 13, ADR 0073 decision 11); roll up read events instead (engram log rollup)",
    );
  const limits = limitsOf(options);
  let unsealed: string | undefined;
  return cutRun(
    db,
    options,
    () => {
      const from = (lastCutEnd(db, "seal") ?? -1) + 1;
      const big = db
        .prepare(
          `SELECT c.pos FROM chain c LEFT JOIN events e ON e.seq = c.seq WHERE c.pos >= ?
             AND length(c.data) + coalesce(length(e.body), 0) > ? ORDER BY c.pos LIMIT 1`,
        )
        .get(from, limits.alone);
      if (big !== undefined)
        throw new CutRefused(
          CUT_RULES.size,
          `the entry at chain position ${Number(big.pos)} holds more than the ${limits.alone} characters one file can take of one entry, and a segment leaves no entry out, so nothing is sealed`,
        );
      const persons = personItems(db);
      return ({ pos, body }) => {
        if (unsealed !== undefined || pos < from) return;
        const r = sealedForFile(db, body, persons, true);
        if (typeof r === "string") unsealed = r;
      };
    },
    (context) => {
      if (unsealed !== undefined)
        throw new CutRefused(CUT_RULES.unsealed, `${unsealed}; nothing is sealed`);
      return sealPart(db, context, options, limits);
    },
  );
}

/** The ids of the items of every person scope, read when first asked. */
function personItems(db: Db): () => readonly string[] {
  let persons: string[] | undefined;
  return () => {
    persons ??= db
      .prepare("SELECT id FROM items WHERE scope LIKE 'person:%' ORDER BY id")
      .all()
      .map((r) => String(r.id));
    return persons;
  };
}

/** The chain's entries from position `from` on, each with its event's body and attestation row, a page at a time. */
function* entriesOf(db: Db, from: number) {
  const page = db.prepare(
    `SELECT pos, kind, seq, data FROM chain WHERE pos >= ? ORDER BY pos LIMIT ${PAGE}`,
  );
  const events = db.prepare("SELECT seq, body FROM events WHERE seq >= ? AND seq <= ?");
  for (let next = from; ; ) {
    const rows = page.all(next);
    // The entries chain the events' seqs in order, without a gap (the walk).
    const seqs = rows.flatMap((r) => (r.seq === null ? [] : [Number(r.seq)]));
    const [first, last] = [seqs[0], seqs.at(-1)];
    const bodies = new Map<number, string>();
    let attestations: ReadonlyMap<number, AttestationRecord> = new Map();
    if (first !== undefined && last !== undefined) {
      for (const r of events.all(first, last)) bodies.set(Number(r.seq), String(r.body));
      attestations = attestationsBetween(db, first, last);
    }
    for (const r of rows) {
      const seq = r.seq === null ? null : Number(r.seq);
      yield {
        pos: Number(r.pos),
        kind: String(r.kind),
        seq,
        data: String(r.data),
        body: seq === null ? undefined : bodies.get(seq),
        attestation: seq === null ? undefined : attestations.get(seq),
      };
    }
    if (rows.length < PAGE) return;
    next = Number(rows.at(-1)?.pos) + 1;
  }
}

/** One segment of the entries since the last: to the head, or as far as one file goes. */
function sealPart(db: Db, context: CutContext, options: CutOptions, limits: CutLimits): CutPart {
  const { log, walker } = context;
  const from = walker.sealFrom;
  const size = walker.tree.size;
  const nothing: CutResult = {
    kind: "seal",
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
    through: size - 1,
    checkpoint: null,
    snapshot: null,
    snapshot_skipped: null,
  };
  if (from >= size) return { cut: nothing, more: false };
  const persons = personItems(db);
  const entries: SegmentEntry[] = [];
  const attestations: AttestationRecord[] = [];
  const bodies = new TreeBuilder();
  let seqs = null as { from: number; through: number } | null;
  const n = walker.counts.seals + 1;
  const manifest = manifestOf(walker.cuts);
  let chars = CUT_FRAME_CHARS + JSON.stringify(manifest).length;
  let more = false;
  for (const e of entriesOf(db, from)) {
    const entry: SegmentEntry = { pos: e.pos, kind: e.kind, seq: e.seq, data: e.data };
    if (e.seq !== null) {
      if (e.body === undefined) throw new Error(`event ${e.seq} is chained but not in the log`);
      // The check of step 3, before this part is cut.
      const r = sealedForFile(db, JSON.parse(e.body) as MemoryEvent, persons);
      if (typeof r === "string")
        throw new CutRefused(CUT_RULES.unsealed, `${r}; nothing is sealed`);
      entry.body = r === null ? e.body : JSON.stringify(r.body);
      if (r !== null && r.sealed.length > 0) entry.sealed = r.sealed;
    }
    const row = e.attestation;
    const room =
      JSON.stringify(entry).length + 1 + (row === undefined ? 0 : JSON.stringify(row).length + 1);
    // No room for this one: the file ends before it, and the next begins with
    // it. A part appends a boundary the next must hold, so each holds two
    // entries at least, or a run of them would never reach the head.
    if (entries.length > 1 && (entries.length >= limits.events || chars + room > limits.chars)) {
      more = true;
      break;
    }
    chars += room;
    entries.push(entry);
    if (row !== undefined) attestations.push(row);
    if (e.seq !== null) {
      bodies.push(leafHash(entry.body as string));
      seqs = { from: seqs?.from ?? e.seq, through: e.seq };
    }
  }
  const events = seqs === null ? 0 : seqs.through - seqs.from + 1;
  const saving = more
    ? { payload: null, skipped: SAVED_WITH_LAST }
    : projectionAtCut(db, options.maxSnapshotChars);
  const prev = walker.cuts.at(-1)?.point ?? null;
  // A part that others follow names where it ends and what it holds, read
  // again between two hashes the run verified (log/run.ts).
  let part: { through: number; leaves: string } | undefined;
  if (more) {
    const through = (entries.at(-1) as SegmentEntry).pos;
    const linked = walker.relink(from, through, { start: walker.nextSegment });
    if (linked === null) throw rangeChanged(walker);
    walker.part(linked.held, linked.end);
    part = { through, leaves: linked.held.leaves as string };
  }
  const boundary: SealBoundary = {
    kind: "seal",
    n,
    from,
    ...(part === undefined ? {} : part),
    events,
    seqs,
    manifest: manifestDigest(manifest),
    bodies: bodies.root(),
    prev,
    // Card GV19: the projection saved with the seal when it equals the
    // events; the boundary commits to its digest.
    ...(saving.payload === null ? {} : { projection: snapshotDigest(saving.payload) }),
  };
  const { cut, checkpoint } = sealCut(db, context, options, boundary, !more);
  const snapshot =
    saving.payload === null
      ? null
      : storeSnapshot(db, saving.payload, {
          kind: "seal",
          n,
          pos: cut.pos,
          size: cut.point.size,
          root: checkpoint.root,
          head: checkpoint.head,
          at: options.at,
        });
  // The last part ends with its own boundary, after the version entry a log's
  // first cut appends.
  if (part === undefined)
    for (const e of entriesOf(db, size))
      entries.push({ pos: e.pos, kind: e.kind, seq: e.seq, data: e.data });
  const tree = part === undefined ? cut.start : cut.before;
  const through = part?.through ?? cut.pos;
  const doc: SegmentFile = {
    format: SEGMENT_FORMAT,
    version: part === undefined ? CUT_FILE_VERSION : PART_FILE_VERSION,
    log,
    chain_version: 3,
    n,
    root: checkpoint.root,
    prev,
    frontier: tree.frontier,
    prev_hash: tree.hash,
    consistency: cut.consistency,
    from,
    through,
    ...(part === undefined ? {} : { pos: cut.pos, boundary: chainCanonical(boundary) }),
    seqs,
    entries,
    attestations,
    manifest,
    checkpoint: fileCheckpoint(checkpoint),
  };
  const { bytes, codec, raw } = encodeCutFile(doc, options.codec);
  const file = cutFileName(log, "segment", n, codec);
  const sha256 = sha256Hex(bytes);
  db.prepare(
    "INSERT INTO segments (n, from_pos, through_pos, events, first_seq, last_seq, size, root, file, sha256, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    n,
    from,
    through,
    events,
    seqs?.from ?? null,
    seqs?.through ?? null,
    cut.point.size,
    checkpoint.root,
    file,
    sha256,
    options.at,
  );
  options.write(file, bytes);
  return {
    more,
    cut: {
      ...nothing,
      n,
      file,
      sha256,
      bytes: bytes.length,
      raw_bytes: raw,
      codec,
      events,
      through,
      checkpoint,
      snapshot,
      snapshot_skipped: saving.skipped,
    },
  };
}
