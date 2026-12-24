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

import { openDataKey } from "../crypto/keys.ts";
import { sealingProvider, sealText, shredding } from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import { mayBeAsk } from "../plane/ask-mark.ts";
import { type MemoryEvent, type MemoryItem, PersonScope, type Policy } from "../schema.ts";
import {
  type AttestationRecord,
  appendCutEntry,
  CHAIN_SEED,
  chainCanonical,
  committedParts,
  LABEL_PARTS,
  leafHash,
  type ManifestEntry,
  manifestDigest,
  readAttestations,
  type SealBoundary,
} from "./chain.ts";
import {
  CUT_FILE_VERSION,
  encodeCutFile,
  fileCheckpoint,
  SEALED_LABEL,
  SEGMENT_FORMAT,
  type SegmentEntry,
  type SegmentFile,
} from "./cut.ts";
import { merkleRoot } from "./merkle.ts";
import { lintHead, redacted, redactedLintReason } from "./redact.ts";
import {
  CUT_RULES,
  type CutOptions,
  CutRefused,
  type CutResult,
  cutFileName,
  cutState,
  projectionAtCut,
  sealCut,
  sha256Hex,
  verifiedFirst,
} from "./rollup.ts";
import { snapshotDigest, storeSnapshot } from "./snapshot.ts";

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

/** Why `body`'s erasable parts may not go into a file as they are, or how they go; null: as stored. */
function sealedForFile(
  db: Db,
  body: MemoryEvent,
  personItems: () => readonly string[],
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
  const provenance: Record<string, unknown> = { ...item.provenance };
  const sealed: string[] = [];
  for (const part of PROVENANCE_PARTS) {
    if (provenance[part] === undefined) continue;
    provenance[part] = sealText(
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
        [SEALED_LABEL]: sealText(key, padLabel(plain), segmentAad(scope, String(body.id), "label")),
        provenance,
      } as unknown as MemoryItem,
    },
    sealed: [...sealed, SEALED_LABEL],
  };
}

/**
 * Seals a content segment from the previous segment to the head (see the
 * module comment). Returns a result with `n` null, having written nothing,
 * when no entry follows the last segment.
 */
export function sealSegment(
  db: Db,
  options: CutOptions & { policy: Pick<Policy, "erasure"> },
): CutResult {
  if (!shredding(options.policy))
    throw new CutRefused(
      CUT_RULES.redaction,
      "the log is under erasure.mode redact: a content segment copied out of it would keep what an erasure later rewrites in the log, so only a log under shred seals content (ADR 0072 decision 13, ADR 0073 decision 11); roll up read events instead (engram log rollup)",
    );
  return db.transaction(() => {
    const { log, walk } = verifiedFirst(db, options);
    const state = cutState(walk);
    const from = state.sealFrom;
    const size = walk.leaves.length;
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
    if (from >= size) return nothing;
    let persons: string[] | undefined;
    const personItems = () => {
      persons ??= db
        .prepare("SELECT id FROM items WHERE scope LIKE 'person:%' ORDER BY id")
        .all()
        .map((r) => String(r.id));
      return persons;
    };
    const events = new Map<number, string>();
    for (const r of db
      .prepare(
        "SELECT seq, body FROM events WHERE seq IN (SELECT seq FROM chain WHERE pos >= ? AND kind = 'event')",
      )
      .all(from))
      events.set(Number(r.seq), String(r.body));
    // The check of step 3, before anything is cut.
    const files = new Map<number, { text: string; sealed: string[] }>();
    for (const [seq, text] of events) {
      const body = JSON.parse(text) as MemoryEvent;
      const r = sealedForFile(db, body, personItems);
      if (typeof r === "string")
        throw new CutRefused(CUT_RULES.unsealed, `${r}; nothing is sealed`);
      files.set(
        seq,
        r === null ? { text, sealed: [] } : { text: JSON.stringify(r.body), sealed: r.sealed },
      );
    }
    const seqs = [...files.keys()].sort((a, b) => a - b);
    const saving = projectionAtCut(db, options.maxSnapshotChars);
    const n = state.seals.length + 1;
    const manifest: ManifestEntry[] = state.seals.map((c) => ({
      n: c.record.n,
      from: (c.record as SealBoundary).from,
      through: c.pos,
      size: c.point.size,
      root: c.point.root,
    }));
    const boundary: SealBoundary = {
      kind: "seal",
      n,
      from,
      events: seqs.length,
      seqs: seqs.length === 0 ? null : { from: seqs[0] as number, through: seqs.at(-1) as number },
      manifest: manifestDigest(manifest),
      bodies: merkleRoot(seqs.map((s) => leafHash((files.get(s) as { text: string }).text))),
      prev: state.prev,
      // Card GV19: the projection saved with the seal when it equals the
      // events; the boundary commits to its digest.
      ...(saving.payload === null ? {} : { projection: snapshotDigest(saving.payload) }),
    };
    appendCutEntry(db, boundary);
    const sealed = sealCut(db, log, options, state.prev?.size ?? null);
    const snapshot =
      saving.payload === null
        ? null
        : storeSnapshot(db, saving.payload, {
            kind: "seal",
            n,
            pos: sealed.pos,
            size: sealed.pos + 1,
            root: sealed.checkpoint.root,
            head: sealed.checkpoint.head,
            at: options.at,
          });
    const attestations = readAttestations(db);
    const entries: SegmentEntry[] = db
      .prepare("SELECT pos, kind, seq, data FROM chain WHERE pos >= ? ORDER BY pos")
      .all(from)
      .map((r) => {
        const seq = r.seq === null ? null : Number(r.seq);
        const f = seq === null ? undefined : files.get(seq);
        return {
          pos: Number(r.pos),
          kind: String(r.kind),
          seq,
          data: String(r.data),
          ...(f === undefined ? {} : { body: f.text }),
          ...(f === undefined || f.sealed.length === 0 ? {} : { sealed: f.sealed }),
        };
      });
    const doc: SegmentFile = {
      format: SEGMENT_FORMAT,
      version: CUT_FILE_VERSION,
      log,
      chain_version: 3,
      n,
      root: sealed.checkpoint.root,
      prev: state.prev,
      frontier: sealed.frontier(from),
      prev_hash: sealed.prevHash(from) ?? CHAIN_SEED,
      consistency: sealed.consistency,
      from,
      through: sealed.pos,
      seqs: boundary.seqs,
      entries,
      attestations: seqs.flatMap((s) => {
        const a = attestations.get(s);
        return a === undefined ? [] : [a as AttestationRecord];
      }),
      manifest,
      checkpoint: fileCheckpoint(sealed.checkpoint),
    };
    const { bytes, codec, raw } = encodeCutFile(doc, options.codec);
    const file = cutFileName(log, "segment", n, codec);
    const sha256 = sha256Hex(bytes);
    db.prepare(
      "INSERT INTO segments (n, from_pos, through_pos, events, first_seq, last_seq, size, root, file, sha256, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(
      n,
      from,
      sealed.pos,
      seqs.length,
      boundary.seqs?.from ?? null,
      boundary.seqs?.through ?? null,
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
      events: seqs.length,
      through: sealed.pos,
      checkpoint: sealed.checkpoint,
      snapshot,
      snapshot_skipped: saving.skipped,
    };
  });
}
