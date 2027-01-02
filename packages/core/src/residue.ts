// The erasure-residue scan (card X19, proposal U7 of the pre-registration):
// after an offboarding, where does the erased content still stand? The caller
// names what to look for (needles: a fact's text, a content hash's hex) and
// the person scope that was erased; the scan searches every row of every
// table of the log's database and every record the store holds under a scope
// or a ref the log names, and says of each hit whether it is retained by a
// decision the plane made on purpose, or residue.
//
// Retained by decision, never residue (ADR 0010; lead-decisions items 38 and
// 38a; offboard.ts):
// - `promoted`: the hit is in an item outside the person scope that a
//   promotion out of the person scope made (its `promote` event names the
//   person scope as scope_from), so it is the target scope's, not the person's;
// - `shared-store-ref`: the hit is in a store record, or an item outside the
//   person scope, at a store ref an item of the person scope also held, which
//   offboarding keeps and reports (review of PR #33);
// - `erased-content-hash`: the needle is one of the merging content hashes the
//   reason of an erase or sweep event names after LEFT_CONTENT_CLAUSE, kept by
//   design so that adoption refuses a record left in a store or not found at
//   its ref; a needle that is not one of those hashes gets no such label;
// - `surviving-hash`: the needle is a hash a surviving item also holds (its
//   content's strict hash or its provenance hash), so it is not the erased
//   item's alone.
// Anything else is residue: a copy of erased content the erasure should have
// removed, including a record left in a store the plane could not delete
// from (the deletion report lists it, but the bytes are there), and a copy in
// another scope that no promotion made and that holds no shared ref (a derived
// write left after a crash, a copy under a fresh id: gaps, not decisions,
// ADR 0010).
//
// What this scan cannot see is the caller's to search with scanBytes: the
// database file's free pages and write-ahead log, a store's files on disk and
// its own history (a MemFS repository's git objects). Those bytes cannot be
// attributed to an item, so scanBytes only says which needles occur.
//
// Read-only: no event is appended, nothing in the store changes. Core reads
// no clock and draws no randomness; the result is in a fixed order. Card
// E9.14's receipt does not call it: a receipt holds no content or content hash
// to search for, so its verifier rereads the stores by the erased items' refs
// instead (receipt.ts; decision entry 2026-12-01-e9-14-decision-no-residue-scan).
//
// An ungated audit read: it lists and reads the store across every scope the
// log names, with no membership check and no event, so it answers whether any
// scope holds a given string. It must not be reachable from a viewer-facing
// path as it is; a surface that exposes it (E9.14's verify-receipt or any
// other) gates it as a read and records the decision (AGENTS.md rules 2 and 3).
import type { Adapter, StoreRef } from "./adapter.ts";
import { strictContentHash } from "./content-hash.ts";
import { parseItem } from "./crypto/sealed.ts";
import type { Db } from "./db/db.ts";
import { ERASURE_ID, keptInStore, LEFT_CONTENT_CLAUSE } from "./events.ts";
import { itemById, itemsByStoreRef } from "./items.ts";
import { decodeSnapshot } from "./log/snapshot.ts";
import type { MemoryEvent, MemoryItem } from "./schema.ts";

/** The rule of an offboarding's sweep (plane/commit.ts OFFBOARD_SWEPT_ID); kept here to avoid an import cycle. */
const SWEPT_ID = "engram/offboard/swept";

/** One string to look for, under the caller's key (a canary's id, a hash's label). */
export interface ResidueNeedle {
  key: string;
  text: string;
}

export const RESIDUE_TIERS = [
  "projection",
  "explanations",
  "events",
  "log-other",
  "store-records",
] as const;
export type ResidueTier = (typeof RESIDUE_TIERS)[number];

export const RETAINED_KINDS = [
  "promoted",
  "shared-store-ref",
  "erased-content-hash",
  "surviving-hash",
] as const;
export type RetainedKind = (typeof RETAINED_KINDS)[number];

/** The parts of an event body a hit is reported in (proposal U7: content, reason, provenance ref, evidence hash). */
export const EVENT_FIELDS = [
  "item.content",
  "item.provenance.ref",
  "item.provenance.hash",
  "reason",
  "other",
] as const;
export type EventField = (typeof EVENT_FIELDS)[number];

export interface ResidueHit {
  needle: string;
  tier: ResidueTier;
  /** The table (log tiers) or the store's name (store-records). */
  table: string;
  /** The row's key: an item id, an event id, an explanation's read id, or a store record's ref key. */
  row: string;
  /** Events only: the part of the body that holds the needle. */
  field?: EventField;
  /** The item the row is about, when it names one. */
  item_id: string | null;
  /** Retained by decision, and why; null is residue. */
  retained: RetainedKind | null;
}

export interface ResidueScan {
  person: string;
  hits: ResidueHit[];
  /** How many rows and store records were searched, per tier. */
  searched: Record<ResidueTier, number>;
}

export interface ResidueRequest {
  /** The person scope that was erased, `person:<id>`. */
  person: string;
  needles: readonly ResidueNeedle[];
  /**
   * Extra store refs to read, beyond every ref the log names: refs the
   * caller noted before the erasure (a receipt's targets).
   */
  refs?: readonly StoreRef[];
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The keys of the needles `text` holds, in the needles' order. */
export function needlesIn(text: string, needles: readonly ResidueNeedle[]): string[] {
  return needles.filter((n) => n.text !== "" && text.includes(n.text)).map((n) => n.key);
}

/**
 * The keys of the needles `bytes` holds verbatim as UTF-8, in the needles'
 * order: for the bytes the log and the store tiers cannot see (a database
 * file's free pages, a write-ahead log, a store's files, git objects).
 */
export function scanBytes(bytes: Uint8Array, needles: readonly ResidueNeedle[]): string[] {
  // Latin-1 maps each byte to one code unit, so an ASCII or UTF-8 needle's
  // bytes are found exactly where `indexOf` finds its Latin-1 image.
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("latin1");
  return needles
    .filter((n) => n.text !== "" && text.includes(Buffer.from(n.text, "utf8").toString("latin1")))
    .map((n) => n.key);
}

/** The table names of the log's database, sorted. */
function tables(db: Db): string[] {
  const rows =
    db.dialect === "sqlite"
      ? db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()
      : db
          .prepare(
            "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'",
          )
          .all();
  return rows.map((r) => String(r.name)).sort(compareText);
}

const cellText = (value: unknown): string =>
  value instanceof Uint8Array
    ? Buffer.from(value).toString("latin1")
    : typeof value === "bigint"
      ? value.toString()
      : value === null || value === undefined
        ? ""
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value);

/** What a scan of one erased person scope knows about the log, read once. */
interface Context {
  person: string;
  /** Item ids a promotion out of the person scope made. */
  promotedOut: Set<string>;
  /** The store refs (refKey) any item of the person scope held, by the log's events. */
  personRefs: Set<string>;
  /** Strict content hashes and provenance hashes of items outside the person scope. */
  survivingHashes: Set<string>;
  needles: readonly ResidueNeedle[];
}

function context(db: Db, request: ResidueRequest): Context {
  const promotedOut = new Set<string>();
  for (const row of db.prepare("SELECT body FROM events WHERE op = 'promote'").all()) {
    const e = JSON.parse(String(row.body)) as MemoryEvent;
    if (e.decision === "allow" && e.scope_from === request.person && e.item_id !== null)
      promotedOut.add(e.item_id);
  }
  const personRefs = new Set<string>();
  for (const row of db.prepare("SELECT body FROM events").all()) {
    const e = JSON.parse(String(row.body)) as MemoryEvent;
    if (e.item?.scope === request.person && e.item.store_ref)
      personRefs.add(refKey(e.item.store_ref));
  }
  // The surviving items, by the projection's scope column (card GV3).
  const survivingHashes = new Set<string>();
  for (const row of db.prepare("SELECT body FROM items WHERE scope <> ?").all(request.person)) {
    const i = parseItem(db, row.body);
    survivingHashes.add(strictContentHash(i.content));
    survivingHashes.add(i.provenance.hash);
  }
  return {
    person: request.person,
    promotedOut,
    personRefs,
    survivingHashes,
    needles: request.needles,
  };
}

/** Whether `needle` is part of a hash a surviving item holds. */
const survivingHash = (ctx: Context, needle: ResidueNeedle) =>
  [...ctx.survivingHashes].some((h) => h.includes(needle.text));

/** Why the item `id` keeps what it holds, or null when it is erased or still in the person scope. */
function itemRetention(db: Db, ctx: Context, id: string | null): RetainedKind | null {
  if (id === null) return null;
  const item = itemById(db, id);
  if (!item || item.scope === ctx.person) return null;
  if (ctx.promotedOut.has(id)) return "promoted";
  if (item.store_ref && ctx.personRefs.has(refKey(item.store_ref))) return "shared-store-ref";
  return null;
}

/** The merging content hashes an erase or sweep event's LEFT_CONTENT_CLAUSE names (events.ts). */
function leftHashes(event: MemoryEvent): string[] {
  if (event.policy_id !== ERASURE_ID && event.policy_id !== SWEPT_ID) return [];
  if (!keptInStore(event)) return [];
  const open = `${LEFT_CONTENT_CLAUSE} (`;
  const start = event.reason.lastIndexOf(open);
  if (start < 0) return [];
  const end = event.reason.indexOf(")", start + open.length);
  if (end < 0) return [];
  return event.reason
    .slice(start + open.length, end)
    .split(", ")
    .filter((h) => h !== "");
}

function retention(
  db: Db,
  ctx: Context,
  needle: ResidueNeedle,
  itemId: string | null,
  keptHash: boolean,
): RetainedKind | null {
  const byItem = itemRetention(db, ctx, itemId);
  if (byItem) return byItem;
  if (keptHash) return "erased-content-hash";
  if (survivingHash(ctx, needle)) return "surviving-hash";
  return null;
}

/** The part of an event body that holds `text`, in EVENT_FIELDS order: the first that does. */
function eventFields(event: MemoryEvent, text: string): EventField[] {
  const item = event.item;
  const parts: [EventField, string][] = [
    ["item.content", item ? cellText(item.content) : ""],
    ["item.provenance.ref", item ? item.provenance.ref : ""],
    ["item.provenance.hash", item ? item.provenance.hash : ""],
    ["reason", event.reason],
  ];
  const found = parts.filter(([, value]) => value.includes(text)).map(([field]) => field);
  if (found.length > 0) return found;
  return JSON.stringify(event).includes(text) ? ["other"] : [];
}

/**
 * The indexed projection's side tables (card GV3, migration 14) and the
 * reach epoch (card GV4, migration 15): projections of the log beside the
 * items table, searched in its tier. Their rows hold ids, scopes, counts,
 * seqs and the keyed content digest, never content. The text index's
 * tables (card GV5, migration 16) are projections too: they hold a
 * projected item's words as postings (FTS5's segments on SQLite, a posting
 * table keyed by posting and item on Postgres), which an offboarding
 * deletes with the item, so a word of erased content found there is
 * residue.
 */
const PROJECTION_TABLES = new Set([
  "items",
  "item_grants",
  "item_counts",
  "read_counts",
  "projection_head",
  "reach_epoch",
  "item_text",
  "item_text_rows",
  "item_text_data",
  "item_text_idx",
  "item_text_docsize",
  "item_text_config",
  // Card GV19: the projection snapshots, read decompressed (snapshotText).
  "projection_snapshots",
  // Card GV59d2: where the approval queue's events stand; and the digests of
  // what an item said before, deleted with the item.
  "approval_events",
  "former_contents",
  "approval_fill",
  // Card GV59d4: the timeline's lanes and totals, of scopes, ids, rules, days and numbers.
  "timeline_lanes",
  "timeline_apart",
  "timeline_totals",
  "timeline_marks",
]);

/** A row's cells as the scan reads them: a projection snapshot's body decompressed, so its content is searched (card GV19). */
function snapshotText(table: string, row: Record<string, unknown>): Record<string, unknown> {
  if (table !== "projection_snapshots" || typeof row.body !== "string") return row;
  try {
    return { ...row, body: JSON.stringify(decodeSnapshot(row.body)) };
  } catch {
    return row;
  }
}

function scanLog(db: Db, ctx: Context, searched: ResidueScan["searched"]): ResidueHit[] {
  const hits: ResidueHit[] = [];
  const byKey = new Map(ctx.needles.map((n) => [n.key, n]));
  for (const table of tables(db)) {
    const tier: ResidueTier = PROJECTION_TABLES.has(table)
      ? "projection"
      : table === "explanations"
        ? "explanations"
        : table === "events"
          ? "events"
          : "log-other";
    const rows = db.prepare(`SELECT * FROM ${table}`).all();
    searched[tier] += rows.length;
    for (const stored of rows) {
      const row = snapshotText(table, stored);
      const text = Object.keys(row)
        .sort(compareText)
        .map((k) => cellText(row[k]))
        .join("\u0000");
      const found = needlesIn(text, ctx.needles);
      if (found.length === 0) continue;
      if (tier === "events") {
        const event = JSON.parse(String(row.body)) as MemoryEvent;
        const kept = leftHashes(event);
        for (const key of found) {
          const needle = byKey.get(key) as ResidueNeedle;
          const isKept = kept.some((h) => h.includes(needle.text));
          for (const field of eventFields(event, needle.text))
            hits.push({
              needle: key,
              tier,
              table,
              row: event.id,
              field,
              item_id: event.item_id,
              retained: retention(db, ctx, needle, event.item_id, isKept && field === "reason"),
            });
        }
        continue;
      }
      const itemId =
        table === "items" ? String(row.id) : row.item_id == null ? null : String(row.item_id);
      const rowKey =
        table === "items"
          ? String(row.id)
          : tier === "explanations"
            ? `${cellText(row.read_id)}#${cellText(row.rank)}`
            : `${Object.keys(row)
                .sort(compareText)
                .slice(0, 1)
                .map((k) => cellText(row[k]))
                .join("")}`;
      for (const key of found) {
        const needle = byKey.get(key) as ResidueNeedle;
        hits.push({
          needle: key,
          tier,
          table,
          row: rowKey,
          item_id: itemId,
          retained: retention(db, ctx, needle, itemId, false),
        });
      }
    }
  }
  return hits;
}

const refKey = (r: StoreRef) => `${r.adapter}\u0000${r.key}`;

/** Every scope and store ref the log names, in a fixed order. */
function logReach(db: Db, person: string): { scopes: string[]; refs: StoreRef[] } {
  const scopes = new Set<string>([person]);
  const refs = new Map<string, StoreRef>();
  for (const row of db.prepare("SELECT body FROM events ORDER BY seq").all()) {
    const e = JSON.parse(String(row.body)) as MemoryEvent;
    if (e.scope_from) scopes.add(e.scope_from);
    if (e.scope_to) scopes.add(e.scope_to);
    if (e.item?.store_ref) refs.set(refKey(e.item.store_ref), e.item.store_ref);
  }
  return {
    scopes: [...scopes].sort(compareText),
    refs: [...refs.values()].sort((a, b) => compareText(refKey(a), refKey(b))),
  };
}

async function scanStore(
  db: Db,
  adapter: Adapter,
  ctx: Context,
  extra: readonly StoreRef[],
  searched: ResidueScan["searched"],
): Promise<ResidueHit[]> {
  const { scopes, refs } = logReach(db, ctx.person);
  const records = new Map<string, MemoryItem>();
  for (const scope of scopes)
    for (const record of await adapter.list(scope))
      if (record.store_ref) records.set(refKey(record.store_ref), record);
  const wanted = new Map([...refs, ...extra].map((r) => [refKey(r), r]));
  for (const [key, ref] of [...wanted].sort(([a], [b]) => compareText(a, b))) {
    if (records.has(key) || ref.adapter !== adapter.name) continue;
    const record = await adapter.read(ref).catch(() => undefined);
    if (record) records.set(key, { ...record, store_ref: record.store_ref ?? ref });
  }
  searched["store-records"] += records.size;
  const byKey = new Map(ctx.needles.map((n) => [n.key, n]));
  const hits: ResidueHit[] = [];
  for (const [key, record] of [...records].sort(([a], [b]) => compareText(a, b))) {
    const found = needlesIn(JSON.stringify(record), ctx.needles);
    if (found.length === 0) continue;
    const ref = record.store_ref as StoreRef;
    const holders = itemsByStoreRef(db, ref).filter((i) => i.scope !== ctx.person);
    for (const k of found) {
      const needle = byKey.get(k) as ResidueNeedle;
      const own = itemRetention(db, ctx, record.id);
      hits.push({
        needle: k,
        tier: "store-records",
        table: adapter.name,
        row: key.replace("\u0000", ":"),
        item_id: record.id,
        retained:
          own ??
          (holders.length > 0 && ctx.personRefs.has(key)
            ? "shared-store-ref"
            : survivingHash(ctx, needle)
              ? "surviving-hash"
              : null),
      });
    }
  }
  return hits;
}

const tierOrder = (t: ResidueTier) => RESIDUE_TIERS.indexOf(t);

/**
 * Searches the log and the store for `request.needles` after `request.person`
 * was erased, and classifies every hit (see the header). Read-only.
 */
export async function findResidue(
  deps: { db: Db; adapter: Adapter },
  request: ResidueRequest,
): Promise<ResidueScan> {
  const searched = Object.fromEntries(RESIDUE_TIERS.map((t) => [t, 0])) as ResidueScan["searched"];
  const ctx = context(deps.db, request);
  const hits = [
    ...scanLog(deps.db, ctx, searched),
    ...(await scanStore(deps.db, deps.adapter, ctx, request.refs ?? [], searched)),
  ].sort(
    (a, b) =>
      tierOrder(a.tier) - tierOrder(b.tier) ||
      compareText(a.table, b.table) ||
      compareText(a.row, b.row) ||
      compareText(a.needle, b.needle) ||
      compareText(a.field ?? "", b.field ?? ""),
  );
  return { person: request.person, hits, searched };
}
