// The write path (card E2.3, docs/architecture.md "Write path"): check the
// call (actor and time), validate the item against the schema, set its
// provenance from the actor's harness-set source, evaluate the write gate
// against the policy and the projected item of the same id, and only on allow
// call the adapter, record the store_ref and append the event carrying the
// stored item. A denial appends one event with its reason and policy_id and
// never reaches the adapter. A store failure after an allow appends one deny
// event naming it and rethrows, so a store write never happens without an
// event (decision D6). Adoption (`adoptWrite`, plane/adopt.ts, decision D8)
// records an allowed item at the store_ref the store already holds it under
// instead of writing it, and marks every event's reason as an adoption from
// that store; that ref goes through the same checks as one the adapter
// returns, and a ref that cannot be recorded leaves the store-failure event.
// Adoption sets the item's provenance and grants by `adoptedItem`, never
// raising trust or widening grants, and may retire a holder of its ref the
// store no longer lists (card RV4).
//
// Across db handles (card E2.6, commit.ts): the decision is checked again in
// the transaction that commits it. If the item changed, or an offboarding
// began erasing its person scope, since the decision, the write is refused
// (engram/write/conflict) and the store is put back as the log has it. A
// write the gate allows is also refused by the plane into a person scope an
// offboarding is erasing (engram/offboard/erasing), and under an id an
// offboarding erased or swept out of the store (engram/write/erased; card
// E1.7).
//
// After a landing write, in the transaction that commits it, the budget
// check of the written scope and class runs (card E2.4, ADR 0025): so no
// write sequence leaves a scope over a recency or utility budget, and a
// manual rule's overage is asked about once per write that leaves it over.
//
// Under `erasure.mode: shred` (card E9.13, ADR 0051), a write the gate
// allows into a person scope whose data key an offboarding shredded is
// refused (engram/erasure/shredded): the scope stays empty until the person
// is added again. The store write of a person scope's item is preceded by
// making its data key, so a sealing store's wrapper finds it. Adoption
// refuses a record whose content is sealed and does not open
// (engram/adopt/sealed): erased content.
import { z } from "zod";
import { type Actor, checkCall } from "../actor.ts";
import type { StoreRef } from "../adapter.ts";
import { contentHash, wordsContentHash } from "../content-hash.ts";
import { hashDigest, projectionKey } from "../crypto/digest-key.ts";
import { DataKeyShreddedError, dataKeyState } from "../crypto/keys.ts";
import {
  ensureScopeKey,
  parseEvent,
  parseItem,
  shredding,
  unopenedRecord,
} from "../crypto/sealed.ts";
import type { Db } from "../db/db.ts";
import { appendEvent, erases, storedHead } from "../events.ts";
import { itemById, itemsByStoreRef } from "../items.ts";
import type { PlaneDeps, WriteCheckResult, WriteResult } from "../plane.ts";
import type { DeclaredLookup } from "../policy/consent.ts";
import {
  evaluateWrite,
  HeldGrants,
  holderText,
  readableScope,
  SCHEMA_ID,
  STORE_FAILURE_ID,
  scopeLevel,
  WRITE_MEMBERSHIP_ID,
  type WriteDecision,
} from "../policy/evaluate.ts";
import { keptLabel } from "../policy/label.ts";
import { canReach, leastTrusted } from "../policy/promotion.ts";
import { ITEM_TTL_ID } from "../policy/retention.ts";
import { unattestedFloor } from "../policy/trust.ts";
import { projectionOverride } from "../projection-seam.ts";
import {
  Id,
  itemVersion,
  LABELLED_VERSION,
  type MemoryEvent,
  MemoryItem,
  POLICY_HASH_VERSION,
  type Policy,
  ProvenanceKind,
  Scope,
} from "../schema.ts";
import { storable, TEXT_ID } from "../text.ts";
import { compareTimestamps } from "../time.ts";
import { HOLD_WRITE_ID, isHeldAnswer } from "./answer-record.ts";
import { ASK_WRITE_ID, isAsk } from "./ask-mark.ts";
import {
  ADOPT_WITHDRAWN_ID,
  type Basis,
  canonical,
  ERASING_ID,
  erasingReason,
  erasureBegunSince,
  erasureOpen,
  lastRemoval,
  logHead,
  type MarksOf,
  memoMarks,
  ownBytes,
  removedAncestor,
  settle,
  staleness,
  touchedSince,
  WRITE_CONFLICT_ID,
} from "./commit.ts";
import { declaredLookup } from "./consent.ts";
import { inWriteQueue } from "./queue.ts";
import { budgetRefusal, enforceBudget } from "./retention.ts";
import { recordedFailure, storeWrite } from "./store-change.ts";
import { type TextFinding, textFindings, textReason, withinStack } from "./text-gate.ts";
import { unlessHeld, widenedRefusal } from "./withheld.ts";

export { checkCall, WRITE_CONFLICT_ID };
/** The rule of a write refused because its id belongs to an item an offboarding erased (card E2.6). */
export const WRITE_ERASED_ID = "engram/write/erased";
/** The rule of a write refused under erasure.mode shred: its person scope's data key was shredded (card E9.13). */
export const SHREDDED_SCOPE_ID = "engram/erasure/shredded";
/** The rule of an adoption refused: the record's content is sealed and does not open (card E9.13). */
export const ADOPT_SEALED_ID = "engram/adopt/sealed";

type Kind = MemoryItem["provenance"]["kind"];
/** The least trusted kind of all, which no floor can lower (card TW61). */
const leastTrustedKind = (): Kind => leastTrusted(ProvenanceKind.options);

const StoreRefShape = z.object({ adapter: z.string().min(1), key: z.string().min(1) });

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;

/** The valid value of `key` on an unvalidated item, or null. */
const validOrNull = (value: unknown, key: string, schema: typeof Id | typeof Scope) => {
  const parsed = schema.safeParse(field(value, key));
  return parsed.success ? parsed.data : null;
};

/**
 * The normalised content hash of every retired item in `scope`, mapped to
 * that item's id (the lowest id when several share it): what the
 * retired-content rule compares a write against (ADR 0025). Only an item an
 * allowed retire or evict event retired counts: one written with status
 * `retired` was retired by nobody, and counting it would let any member
 * plant a block on content (review finding P4-3; ADR 0010: items are
 * retired by event). Nor does expiry by the item's own ttl
 * (`engram/retention/item-ttl`), which its writer chose (P4-13); expiry by a
 * rule's ttl and budget eviction count. Nor does a source a promotion
 * superseded (`<policy>/promotion/superseded`), whose content lives on in
 * its new version (review finding P5-6); and content an active item in the
 * scope still holds is not retired at all (P5-6).
 *
 * Card GV3: looked up by the projection's index on the scope and the keyed
 * content digest (migration 14, crypto/digest-key.ts), one content at a
 * time, as the gate asks (`get`), never by reading the projection whole: the
 * rows of the scope holding the digest, and those whose digest this handle
 * could not compute, whose bodies are hashed instead. The rule of the event
 * that last changed each item is the projection's `retired_by` column. The
 * whole map is computed only when something enumerates it (a Cedar export).
 * `except` (a promotion's own item) answers as when the map's entry for a
 * content is that item: absent.
 */
export function retiredContent(
  db: Db,
  scope: string,
  except?: string,
): ReadonlyMap<string, string> {
  const o = projectionOverride(db)?.retired;
  if (o) {
    const all = o(db, scope);
    return except === undefined ? all : new Map([...all].filter(([, id]) => id !== except));
  }
  return new RetiredContent(db, scope, except);
}

/** Expiry by the item's own ttl, or a promotion's superseded source, is no evidence of removal. */
const removes = (policyId: string | null): boolean =>
  policyId !== null && policyId !== ITEM_TTL_ID && !policyId.endsWith("/promotion/superseded");

/** retiredContent's map, each content looked up by index when asked (card GV3). */
class RetiredContent implements ReadonlyMap<string, string> {
  readonly #db: Db;
  readonly #scope: string;
  readonly #except: string | undefined;
  readonly #asked = new Map<string, string | undefined>();
  #all: Map<string, string> | undefined;

  constructor(db: Db, scope: string, except: string | undefined) {
    this.#db = db;
    this.#scope = scope;
    this.#except = except;
  }

  get(hash: string): string | undefined {
    if (this.#asked.has(hash)) return this.#asked.get(hash);
    const found = this.#lookup(hash);
    const out = found === this.#except ? undefined : found;
    this.#asked.set(hash, out);
    return out;
  }

  has(hash: string): boolean {
    return this.get(hash) !== undefined;
  }

  /** The lowest id of an item of the scope retired by removal holding the content, unless an active item holds it. */
  #lookup(hash: string): string | undefined {
    const db = this.#db;
    const keyId = storedHead(db)?.key ?? null;
    const key = keyId === null ? undefined : projectionKey(db, keyId);
    // A key this handle cannot open: every row of the scope is hashed.
    const byDigest = keyId === null || key !== undefined;
    const digests = byDigest
      ? [...new Set([hashDigest(key, hash), hashDigest(undefined, hash)])]
      : [];
    // By the digest index (scope, content_digest), twice: the rows holding
    // the digest, and those holding none yet (review of card GV3, finding 2:
    // an `OR` of the two walked the whole scope).
    const rows = (
      byDigest
        ? db
            .prepare(
              `SELECT id, status, retired_by, content_digest, NULL AS body FROM items
                 WHERE scope = ? AND content_digest IN (${digests.map(() => "?").join(", ")})
               UNION ALL
               SELECT id, status, retired_by, content_digest, body FROM items
                 WHERE scope = ? AND content_digest IS NULL
               ORDER BY id`,
            )
            .all(this.#scope, ...digests, this.#scope)
        : db
            .prepare(
              "SELECT id, status, retired_by, content_digest, body FROM items WHERE scope = ? ORDER BY id",
            )
            .all(this.#scope)
    ).filter((r) => r.status === "active" || r.status === "retired");
    const holding = rows.filter((r) =>
      r.body === null || r.body === undefined
        ? digests.includes(String(r.content_digest))
        : contentHash(parseItem(db, r.body).content) === hash,
    );
    if (holding.some((r) => r.status === "active")) return undefined;
    const first = holding.find(
      (r) =>
        r.status === "retired" &&
        removes(r.retired_by === null || r.retired_by === undefined ? null : String(r.retired_by)),
    );
    return first === undefined ? undefined : String(first.id);
  }

  /** The whole map, computed from the projection once something enumerates it. */
  #map(): Map<string, string> {
    if (this.#all) return this.#all;
    const out = new Map<string, string>();
    const live = new Set<string>();
    const retired: { id: string; hash: string }[] = [];
    const rows = this.#db
      .prepare(
        "SELECT id, status, retired_by, body FROM items WHERE scope = ? AND status IN ('active', 'retired') ORDER BY id",
      )
      .all(this.#scope);
    for (const r of rows) {
      const hash = contentHash(parseItem(this.#db, r.body).content);
      if (r.status === "active") live.add(hash);
      else if (
        removes(r.retired_by === null || r.retired_by === undefined ? null : String(r.retired_by))
      )
        retired.push({ id: String(r.id), hash });
    }
    for (const { id, hash } of retired) if (!live.has(hash) && !out.has(hash)) out.set(hash, id);
    // A content whose lowest retired item is `except` is absent, as in the
    // map a promotion filtered before the card.
    for (const [hash, id] of out) if (id === this.#except) out.delete(hash);
    this.#all = out;
    return out;
  }

  get size(): number {
    return this.#map().size;
  }
  entries(): MapIterator<[string, string]> {
    return this.#map().entries();
  }
  keys(): MapIterator<string> {
    return this.#map().keys();
  }
  values(): MapIterator<string> {
    return this.#map().values();
  }
  forEach(fn: (value: string, key: string, map: ReadonlyMap<string, string>) => void): void {
    for (const [k, v] of this.#map()) fn(v, k, this);
  }
  [Symbol.iterator](): MapIterator<[string, string]> {
    return this.#map()[Symbol.iterator]();
  }
}

/**
 * The item with the provenance the plane sets (decision D4, ADR 0004): with
 * a harness-set source, its kind and the writing actor replace what the
 * caller claimed; without one, the caller's provenance stands, unless the
 * policy's trust.unattested_floor is on (card E2.11, ADR 0040): then the
 * item is recorded at the least trusted kind, as the actor's, before the
 * gate, a promotion's confirmations or the retired-content rule read it.
 */
export function withPlaneProvenance(
  actor: Actor,
  item: MemoryItem,
  policy?: Policy,
  existing?: MemoryItem,
): [MemoryItem, string] {
  if (!actor.source)
    return (
      (policy && unattestedFloor(policy, actor, item)) ?? [
        item,
        "provenance as claimed by the caller",
      ]
    );
  // The import cap (card E2.15, card E9.8's finding): an `import`-sourced
  // write records the least trusted of the kind the item claims, the kind
  // the plane holds for its id and `import`, so a credential held at
  // `import` never raises a row, or an agent's item, above what it claims.
  if (actor.source === "import") {
    const kind = leastTrusted([
      item.provenance.kind,
      ...(existing ? [existing.provenance.kind] : []),
      "import",
    ]);
    if (kind !== "import") {
      const provenance = { ...item.provenance, kind, actor: actor.id };
      return [
        { ...item, provenance } as MemoryItem,
        `provenance set by the plane: source import, capped at kind ${kind}, the least trusted of the item's claim${existing ? ", the plane's item of that id" : ""} and import; actor ${actor.id}`,
      ];
    }
  }
  const provenance = { ...item.provenance, kind: actor.source, actor: actor.id };
  // An import actor whose source is less trusted than the row's ceiling, the
  // least trusted of its claim and `import`, took it from its importer (card
  // TW1, importedWrite): the reason says so. The `import` cap alone (a served
  // import key, an item claiming user) keeps its reason (review of TW1).
  const ceiling = leastTrusted([item.provenance.kind, "import"]);
  const lowered =
    actor.id.startsWith("import:") &&
    actor.source !== ceiling &&
    leastTrusted([actor.source, ceiling]) === actor.source;
  return [
    { ...item, provenance } as MemoryItem,
    lowered
      ? `provenance set by the plane: source ${actor.source}, the importer's, less trusted than ${ceiling}, actor ${actor.id}`
      : `provenance set by the plane: source ${actor.source}, actor ${actor.id}`,
  ];
}

/**
 * A close (card E2.15, card L6's finding): a rewrite of `existing` that
 * ends its validity window earlier (a valid_to where it had none, or one
 * before the one it had) and changes nothing else but the version, the store
 * ref, the provenance the caller sends and the label, which says who reads
 * the words and not whose they are (card GV62). A reopen, or any later end, makes
 * the item valid again where it was not: it is recorded at the writer's own
 * provenance, as any rewrite (the orchestrator's decision on review finding 7). It changes no content, so the item keeps
 * the provenance it has: who the content came from stays as it was, and the
 * closer is the event's actor. Returns the item to record and the note for
 * the event's reason, or null when `input` is not a close or the plane's
 * provenance (`recorded`) already equals the item's.
 */
export function keptOnClose(
  input: MemoryItem,
  recorded: MemoryItem,
  existing: MemoryItem | undefined,
): [MemoryItem, string] | null {
  if (!existing || input.valid_to === null) return null;
  if (existing.valid_to !== null && compareTimestamps(input.valid_to, existing.valid_to) >= 0)
    return null;
  const strip = ({
    valid_to: _t,
    version: _v,
    store_ref: _r,
    provenance: _p,
    sensitivity: _l,
    category: _c,
    schema_version: _s,
    ...rest
  }: MemoryItem) => rest;
  if (canonical(strip(input)) !== canonical(strip(existing))) return null;
  if (canonical(recorded.provenance) === canonical(existing.provenance)) return null;
  const p = existing.provenance;
  return [
    { ...recorded, provenance: p } as MemoryItem,
    `provenance kept as item ${existing.id} holds it (kind ${p.kind}, actor ${p.actor}): a close changes only valid_to, not who the content came from; the gate judged the close at the closer's own provenance, ${recorded.provenance.kind} by ${recorded.provenance.actor}`,
  ];
}

/**
 * Who first said a content (card TW61, ADR 0004's amendment of 2026-12-05 and
 * its review fix pass): the earliest allowed version, by log sequence, that
 * held these words, on the item or on an item its lineage names, with its
 * kind, item, version, sequence number, provenance actor and model.
 */
export interface ContentFloor {
  kind: Kind;
  item: string;
  version: number;
  seq: number;
  actor: string;
  model?: string;
}

/** How a withdrawal names the adoption it withdraws (commit.ts, `withdrawsClause`). */
const WITHDRAWS = /withdraws the adoption at event (\S+?)(?= |$|;|\))/;

/**
 * The first allowed version of item `id` holding the words `key`, or null.
 * Only write and promote events are read, since only they bring words to an
 * item (an update, retire or eviction carries the words already there), and
 * the read stops at the first match. A version an adoption recorded and a
 * later withdrawal took back (`engram/adopt/withdrawn`, card E2.6) never
 * stood: the withdrawals are found by their rule id in the stored body
 * before any body is opened.
 */
function firstHolding(db: Db, id: string, key: string): ContentFloor | null {
  const rows = db
    .prepare(
      "SELECT seq, id, body FROM events WHERE item_id = ? AND decision = 'allow' AND op IN ('write', 'promote') ORDER BY seq",
    )
    .all(id);
  const withdrawn = new Set<string>();
  for (const row of rows) {
    const body = String(row.body);
    if (!body.includes(ADOPT_WITHDRAWN_ID)) continue;
    const e = JSON.parse(body) as MemoryEvent;
    const named = e.policy_id === ADOPT_WITHDRAWN_ID ? WITHDRAWS.exec(e.reason)?.[1] : undefined;
    if (named !== undefined) withdrawn.add(named);
  }
  for (const row of rows) {
    if (withdrawn.has(String(row.id))) continue;
    const it = parseEvent(db, row.body).item;
    if (!it || it.id !== id || wordsContentHash(it.content) !== key) continue;
    return {
      kind: it.provenance.kind,
      item: id,
      version: it.version,
      seq: Number(row.seq),
      actor: it.provenance.actor,
      ...(it.provenance.model === undefined ? {} : { model: it.provenance.model }),
    };
  }
  return null;
}

/**
 * The floor of `content` for a write of item `id` (card TW61 and its review
 * fix pass): the first allowed version, by log sequence, that held these
 * words (the words form, `wordsContentHash`: case, width, spacing and
 * punctuation aside), on the item itself or on an item its lineage names,
 * followed transitively through each named item's lineage as the projection
 * holds it, as `heldUntrusted` follows lineage; or null when none held them.
 * An item the lineage names is read only when `canRead` admits it:
 * the kind recorded tells the writer whether that item held these words, so
 * an item the writer may not read, for its scope, a withhold or its clearance
 * (card GV62), is never consulted. A lineage entry that
 * names no item (a document's path, a ref) is passed over.
 */
export function contentFloor(
  db: Db,
  id: string,
  content: MemoryItem["content"],
  lineage: readonly string[] = [],
  canRead: (named: MemoryItem) => boolean = () => true,
): ContentFloor | null {
  const key = wordsContentHash(content);
  let floor = firstHolding(db, id, key);
  const seen = new Set<string>([id]);
  const queue = [...lineage];
  for (let a = queue.shift(); a !== undefined; a = queue.shift()) {
    if (seen.has(a)) continue;
    seen.add(a);
    const named = itemById(db, a);
    if (!named || !canRead(named)) continue;
    queue.push(...named.lineage);
    const first = firstHolding(db, a, key);
    if (first && (floor === null || first.seq < floor.seq)) floor = first;
  }
  return floor;
}

const MODEL_KINDS: ReadonlySet<Kind> = new Set(["model", "compaction"]);

/**
 * The item as the plane records it under `floor` (card TW61): the kind is the
 * less trusted of the kind the write path set and the kind of the version
 * that first held these words. When that lowers it, the provenance names the
 * actor of that version, keeps the writer's ref, and names the model that
 * wrote the words (that version's, else the writer's) only for a model or
 * compaction kind; the note says whose words they were first and that only
 * the person's confirmation (card TW8) can make them hers, naming no content
 * and no way round the rule (the confirm act is the person's, on a surface
 * that is theirs, and no agent's). A write that submits words the plane already
 * holds states nothing new (ADR 0063, decision 5). Never raises.
 */
export function withContentFloor(
  item: MemoryItem,
  note: string,
  floor: ContentFloor | null | undefined,
): [MemoryItem, string] {
  if (!floor) return [item, note];
  const was = item.provenance.kind;
  const kind = leastTrusted([was, floor.kind]);
  if (kind === was) return [item, note];
  const { model: _m, ...rest } = item.provenance;
  const model = MODEL_KINDS.has(kind) ? (floor.model ?? item.provenance.model) : undefined;
  const provenance = {
    ...rest,
    kind,
    actor: floor.actor,
    ...(model === undefined ? {} : { model }),
  };
  const where =
    floor.item === item.id
      ? `on this item as ${floor.kind} content by version ${floor.version}`
      : `on an item this item's lineage names as ${floor.kind} content by version ${floor.version} of item ${floor.item}`;
  return [
    { ...item, provenance } as MemoryItem,
    `${note}; provenance kind ${kind} kept: these words were first recorded ${where} (actor ${floor.actor}), and a write that submits words the plane already holds states nothing new, so it is recorded at that kind, not at ${was} (card TW61, ADR 0004); next: saving these words again cannot make them the writer's own; only a confirmation (card TW8), the person's or an agent's for them on a plan (card TW62), makes them the person's; to state the fact oneself, write it in one's own words`,
  ];
}

/** The rule of a grant refused on an item that held untrusted content (card E2.15, finding E14-F3). */
export const GRANT_HELD_UNTRUSTED_ID = "engram/grant/held-untrusted";

/** The kinds that never carry a grant (policy/evaluate.ts, grantProblem; ADR 0021, decision D4). */
const UNTRUSTED_KINDS: ReadonlySet<Kind> = new Set(["model", "compaction", "external"]);

/**
 * The untrusted kind an allowed version of item `id` held, or of any item
 * the lineage of one of its versions names, followed transitively (a
 * promotion's source and a supersession's predecessor alike), or null: as
 * the oracle's replay carries the taint (dogfood.ts). An id never written
 * holds nothing of its own.
 */
export function heldUntrusted(db: Db, id: string, seen: Set<string> = new Set()): Kind | null {
  if (seen.has(id)) return null;
  seen.add(id);
  const rows = db
    .prepare("SELECT body FROM events WHERE item_id = ? AND decision = 'allow' ORDER BY seq")
    .all(id);
  const named = new Set<string>();
  for (const row of rows) {
    const it = parseEvent(db, row.body).item;
    if (!it || it.id !== id) continue;
    if (UNTRUSTED_KINDS.has(it.provenance.kind)) return it.provenance.kind;
    for (const l of it.lineage) named.add(l);
  }
  for (const l of named) {
    const up = heldUntrusted(db, l, seen);
    if (up) return up;
  }
  return null;
}

/**
 * Why the plane refuses the grants of `item` (finding E14-F3, ADR 0021's
 * decision D4): it adds a grant `existing` (the projected version, none for
 * a new item) lacks, or changes its class while carrying grants, and an
 * allowed version of the item, or of an item its lineage names (now or in an
 * earlier version), held model, compaction or external content. A rewrite
 * in the owner's own words, the agent's words saved again, or a successor
 * superseding the agent's item makes the item user-sourced; a grant on it
 * would still hand the agent's words, or what was built on them, to the
 * grantee as the owner's consent. The refusal holds for the id for good, and
 * nothing overrides it; a copy under a new id with no lineage starts clean.
 */
export function heldUntrustedRefusal(
  db: Db,
  existing: MemoryItem | undefined,
  item: Pick<MemoryItem, "id" | "class" | "grants" | "lineage">,
): { reason: string; policy_id: string } | null {
  const had = new HeldGrants(existing?.grants);
  const adds = item.grants.some((g) => !had.has(g));
  const reclasses =
    existing !== undefined && existing.class !== item.class && item.grants.length > 0;
  if (!adds && !reclasses) return null;
  const seen = new Set<string>();
  const kind =
    (existing ? heldUntrusted(db, existing.id, seen) : null) ??
    item.lineage.reduce<Kind | null>((k, l) => k ?? heldUntrusted(db, l, seen), null);
  if (kind === null) return null;
  return {
    reason: `item ${item.id}, an earlier version of it, or an item its lineage names held ${kind} content: no grant is added to an item that ever held model, compaction or external content, or that was built on one, since a grant is its owner's consent to what it says (ADR 0021, decision D4; finding E14-F3); write the memory as a new item, with no lineage to that content, instead`,
    policy_id: GRANT_HELD_UNTRUSTED_ID,
  };
}

/**
 * The item as adoption records it (card RV4): adoption never raises trust,
 * and never widens what an item's grants admit.
 *
 * - Provenance. A record whose content and provenance are as the plane
 *   holds them for its id keeps the plane's provenance: the store holds what
 *   the plane wrote. Any other record (new to the plane, or edited in the
 *   store) is recorded as the adopter's, of the least trusted kind among
 *   what the record claims, what the plane holds for its id, and `import`
 *   (ADR 0004). So an agent's `model` item stays `model`, and a record
 *   edited by hand is `import` at most, never more trusted than it was.
 * - Grants. A grant is kept only when the plane's item of that id carries
 *   the same grant (sameGrant): one an allowed event recorded and nothing
 *   removed since. A grant the plane never recorded for that id, in a record
 *   dropped into the store or edited there, is dropped, and the reason names
 *   each grantee. The plane narrows, never widens (RV-ADP-4).
 * - `sameContent`: the kinds of the scope's items of the same content that
 *   are retired, or that this adoption retires because the store no longer
 *   lists them (review fix passes of PR #58, I-5 and N-2). A record new to
 *   the plane takes the least trusted of those too, so agent content
 *   re-filed under a new id, its claimed kind edited, keeps the kind the
 *   plane held it at, in the same adoption or a later one.
 */
export function adoptedItem(
  actor: Actor,
  item: MemoryItem,
  known: MemoryItem | undefined,
  sameContent: readonly Kind[] = [],
): [MemoryItem, string] {
  const had = new HeldGrants(known?.grants);
  const kept = known ? item.grants.filter((g) => had.has(g)) : [];
  const keeps = new Set(kept);
  const dropped = item.grants.filter((g) => !keeps.has(g));
  const asHeld =
    known !== undefined &&
    canonical(item.content) === canonical(known.content) &&
    canonical(item.provenance) === canonical(known.provenance);
  const also = known ? [] : sameContent;
  const kind = leastTrusted([
    item.provenance.kind,
    ...(known ? [known.provenance.kind] : []),
    ...also,
    "import",
  ]);
  const provenance = asHeld ? known.provenance : { ...item.provenance, kind, actor: actor.id };
  const provenanceNote = asHeld
    ? `provenance kept as the plane holds it for item ${item.id}: kind ${provenance.kind}, actor ${provenance.actor}`
    : `provenance set by adoption: kind ${kind}, the least trusted of the record's claim${known ? ", the plane's item of that id" : ""}${also.length > 0 ? ", an item of the same content the scope no longer holds" : ""} and import; actor ${actor.id}`;
  const grantNote =
    dropped.length === 0
      ? ""
      : `; adoption dropped ${dropped.map((g) => `the grant to ${holderText(g.to)}`).join(", ")}, which the plane never recorded for item ${item.id} (${known ? "its item there does not carry it" : "it holds no item of that id"}); the plane narrows, never widens`;
  return [{ ...item, provenance, grants: kept } as MemoryItem, `${provenanceNote}${grantNote}`];
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Why the ref an adapter returned cannot be recorded for `item`, or null. It
 * must be a well-formed ref of this adapter, and no unrelated item may hold
 * it: only the item itself and the versions its lineage reaches share a ref
 * (decision D1, finding R5-14). A holder in `vacated` is one adoption
 * retires in the same transaction: the store no longer lists it, and lists
 * `item` at its ref instead (card RV4).
 */
export function refProblem(
  deps: PlaneDeps,
  item: MemoryItem,
  ref: StoreRef,
  adopted: boolean,
  vacated: ReadonlySet<string> = new Set(),
): string | null {
  if (!StoreRefShape.safeParse(ref).success || !storable(ref.adapter) || !storable(ref.key))
    return `the store returned a malformed ref ${JSON.stringify(ref)}`;
  if (ref.adapter !== deps.adapter.name)
    return `the store ${deps.adapter.name} returned a ref of adapter ${ref.adapter}`;
  const other = refHolders(deps, item, ref).find((h) => !vacated.has(h.id));
  // The adapter contract gives two item ids two refs (the conformance suite's
  // "two item ids are two items under two refs"), so only a non-conforming
  // store gets here. After a write the plane cannot undo it and names what it
  // left behind (finding N4); adoption wrote nothing.
  if (!other) return null;
  const held = `item ${other.id} already holds ref ${ref.adapter}/${ref.key}; two item ids get two refs under the adapter contract, so this store breaks it`;
  return adopted
    ? `the store lists item ${item.id} at a ref ${held}; nothing was written`
    : `the store returned a ref ${held}: the bytes it wrote for item ${item.id} at that ref ` +
        `are orphaned, never projected, and may have replaced item ${other.id}'s record in the store`;
}

/**
 * The projected items, of any status, that hold `ref` and are neither `item`
 * itself nor a version its lineage reaches (decision D1).
 */
export function refHolders(deps: PlaneDeps, item: MemoryItem, ref: StoreRef): MemoryItem[] {
  // Most refs are their own item's alone: then what its lineage names, which
  // may be kept from the writer, is not looked at (card GV73).
  const others = itemsByStoreRef(deps.db, ref).filter((h) => h.id !== item.id);
  if (others.length === 0) return [];
  const related = new Set([item.id]);
  const queue = [...item.lineage];
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    if (related.has(id)) continue;
    related.add(id);
    queue.push(...(itemById(deps.db, id)?.lineage ?? []));
  }
  return others.filter((h) => !related.has(h.id));
}

/** What adoption (plane/adopt.ts) adds to a gated write. */
export interface Adoption {
  /** The ref the store already holds the item under; it is recorded, never written. */
  ref: StoreRef;
  /** Prefixed to every event's reason, such as `adopted from store files: `. */
  prefix: string;
  /** Appended to every event's reason, such as the item's hash. */
  suffix: string;
  /**
   * The log's head when the store was listed (commit.ts `logHead`). An item
   * the log changed after it, or whose person scope an offboarding began
   * erasing after it, is not adopted from that listing (card E2.6): the
   * listing may predate that change, or show a store write in flight, so the
   * next adoption reads the store again.
   */
  listed: number;
  /**
   * A refusal decided under the log's lock, before the gate: the reason and
   * rule of a deny event, or null to let the gate decide. Adoption refuses a
   * record holding content an offboarding erased (recheck of PR #41), and
   * any other record under an erased id whose record the erasure deleted
   * (card E2.6).
   */
  refuse?: (item: MemoryItem) => { reason: string; policy_id: string; purge?: boolean } | null;
  /**
   * Whether the store has vacated `holder`, an unrelated projected item at
   * the ref the store lists the adopted record under: the store no longer
   * lists `holder` at all, so it re-keyed the record (a moved files folder
   * gives a file a new id). When every unrelated holder is vacated, the ref
   * is recordable, and each one still active is retired through `retract` in
   * the transaction that records the adoption (card RV4). Without it, any
   * unrelated holder fails closed (refProblem).
   */
  vacated?: (holder: MemoryItem) => boolean;
  /** Appends the retirement of a vacated holder, `by` the item the store now lists at its ref. */
  retract?: (holder: MemoryItem, by: MemoryItem) => void;
  /**
   * The kinds of the scope's retired items of `item`'s content, and of those
   * this adoption retires because the store no longer lists them
   * (adoptedItem's `sameContent`).
   */
  sameContent?: (item: MemoryItem) => readonly Kind[];
}

/** What the gate decides about a write, before anything is committed. */
type Decided =
  | {
      /** Refused for its shape (the schema) or its text (text-gate.ts), so there may be no item to speak of. */
      kind: "schema";
      item_id: string | null;
      scope_to: string | null;
      reason: string;
      policy_id: typeof SCHEMA_ID | typeof TEXT_ID;
    }
  | {
      /** Refused by the plane after the gate allowed: the scope is being erased, or the id was. */
      kind: "refused";
      item: MemoryItem;
      reason: string;
      policy_id: string;
      provenanceNote: string;
    }
  | {
      kind: "evaluated";
      item: MemoryItem;
      decision: ReturnType<typeof evaluateWrite>;
      provenanceNote: string;
      /** What the decision rested on, for the check under the lock (commit.ts). */
      basis: Basis;
      /** The item id was new at the decision: its lineage is checked again at the commit (V4-1). */
      isNew: boolean;
    };

/**
 * Why the plane refuses a write the gate allowed, or null (card E2.6): the
 * item, as written or as projected, is in a person scope an offboarding is
 * erasing; or, for a write that is not an adoption, its id belongs to an
 * item an offboarding erased, or whose record an offboarding's sweep took
 * out of the store, and the projection no longer holds. Such an id is never
 * used again; a new memory takes a new id. The reason names the erased scope
 * only to a member of it (finding N3); anyone else is refused as a write under
 * a held id it cannot access is, under the membership rule (card RD2), so
 * the answer never tells it the id was an offboarded person's.
 */
function planeRefusal(
  db: Db,
  actor: Actor,
  item: MemoryItem,
  existing: MemoryItem | undefined,
  adopting: boolean,
  marksOf?: MarksOf,
  holdAct = false,
): { reason: string; policy_id: string } | null {
  const scopes = [...new Set([item.scope, ...(existing ? [existing.scope] : [])])];
  const erasing = scopes.find((s) => erasureOpen(db, s, marksOf));
  if (erasing) return { reason: erasingReason(erasing), policy_id: ERASING_ID };
  // Card TW16: a question asked of a person is answered or declined, never
  // rewritten, by its owner or anyone (adoption of a record under its id
  // included). Only the gate's allow reaches here, so the writer is a member
  // of its scope; the log is asked only for an item that carries the ask's ref.
  if (existing !== undefined && isAsk(db, existing))
    return {
      reason: `item ${existing.id} is a question asked of ${existing.owner} (card TW16): its owner answers it with a note or a grant, or declines it; it is never rewritten`,
      policy_id: ASK_WRITE_ID,
    };
  // Card TW18: a twin's answer held for its owner's review is released,
  // edited or declined through its own path (plane/hold.ts), never
  // rewritten by any other write, adoption of a record under its id included.
  if (existing !== undefined && !holdAct && isHeldAnswer(db, existing))
    return {
      reason: `item ${existing.id} is a twin's answer held for ${existing.owner}'s review (card TW18): its owner releases, edits or declines it; it is never rewritten otherwise`,
      policy_id: HOLD_WRITE_ID,
    };
  if (adopting || existing) return null;
  // A new item under an id an offboarding took out of the store, erased or
  // swept, is refused: adoption refuses and deletes a record under such an id
  // (adopt.ts erasedRefusal), so a write committed under it would lose its
  // record to that purge (card E1.7, finding E1.5-8). A new item whose
  // lineage names such an id carries content traced to erased content
  // (verification pass 3 of PR #50, V3-1).
  const own = lastRemoval(db, item.id);
  const ancestor = own ? null : removedAncestor(db, item);
  const gone = own ?? (ancestor ? lastRemoval(db, ancestor) : null);
  if (!gone) return null;
  const member = gone.scope_from !== null && actor.memberships.includes(gone.scope_from);
  if (!member)
    return {
      reason: ancestor
        ? `${actor.id} cannot write item ${item.id}: its lineage names an item you cannot access`
        : `${actor.id} cannot write item ${item.id}: the item id is held by an item you cannot access`,
      policy_id: WRITE_MEMBERSHIP_ID,
    };
  return { reason: removedReason(actor, item.id, gone, ancestor), policy_id: WRITE_ERASED_ID };
}

/**
 * Why the plane refuses a write the gate allowed under crypto-shredding
 * (card E9.13, ADR 0051), or null. A record a sealing store's wrapper gave
 * back still sealed (openFromStore remembers it: its key shredded, or the
 * record moved to another scope, id or version, where it does not open) is
 * erased content (decision 8); it is told by the wrapper's failure to open
 * it, never by the content's shape (review finding E9.13-1). Under shred, a write into a person scope whose
 * data key was shredded is refused (decision 5): an offboarded person scope
 * stays empty until the person is added again, which a later card builds.
 * Neither applies without a provider and shred: today's behaviour.
 */
function shredRefusal(
  deps: PlaneDeps,
  item: MemoryItem,
  adopting: boolean,
): { reason: string; policy_id: string } | null {
  if (adopting && unopenedRecord(deps.db, item))
    return {
      reason: `the record of item ${item.id} holds sealed content that does not open in ${item.scope}: its data key was shredded, or the record was moved; adoption treats it as erased content (ADR 0051, decision 8)`,
      policy_id: ADOPT_SEALED_ID,
    };
  if (!shredding(deps.policy) || scopeLevel(item.scope) !== "person") return null;
  const key = dataKeyState(deps.db, item.scope);
  if (key.state !== "shredded") return null;
  return {
    reason: `${item.scope} was offboarded and its data key (version ${key.version}) shredded: under erasure.mode shred an offboarded person scope stays empty until the person is added again (ADR 0051, decision 5)`,
    policy_id: SHREDDED_SCOPE_ID,
  };
}

/**
 * Why a new item under `id`, or naming `ancestor` in its lineage, is refused,
 * to `actor`, a member of the scope the id lived in (a non-member gets the
 * held id's refusal, planeRefusal): `gone` is the event that took the id out
 * (commit.ts lastRemoval). It names the person scope whose offboarding took
 * it out only to a member of that scope: a sweep of a lineage record lies in
 * the scope the record was in, a team scope say, not in the offboarded
 * person scope (card E1.7's review).
 */
function removedReason(
  actor: Actor,
  id: string,
  gone: MemoryEvent,
  ancestor: string | null,
): string {
  const scope = gone.scope_from as string;
  const person = offboardedScope(gone);
  const who =
    person !== null && actor.memberships.includes(person)
      ? `an offboarding of ${person}`
      : "an offboarding";
  if (ancestor)
    return `item ${id} names in its lineage item ${ancestor}, which ${who} took out; content traced to it is not written again`;
  if (erases(gone))
    return `item id ${id} belonged to an item erased with ${scope} at an offboarding; an erased id is never used again, so a new memory takes a new id`;
  return `item id ${id} was swept out of the store of ${scope} by ${who} (${gone.policy_id}); an id taken out of the store is never used again, so a new memory takes a new id`;
}

/**
 * The person scope whose offboarding appended `gone`: its own scope when that
 * is a person scope (an erasure, or a sweep of the person scope), else the
 * one a lineage sweep's reason names (offboard.ts, "an offboarding of <person>
 * took out"), or null.
 */
function offboardedScope(gone: MemoryEvent): string | null {
  if (gone.scope_from !== null && scopeLevel(gone.scope_from) === "person") return gone.scope_from;
  return /an offboarding of (person:\S+?) took out/.exec(gone.reason)?.[1] ?? null;
}

/** The write gate's judgement of one parsed item, before any refusal that needs the log. */
export interface WriteJudgement {
  /** The item as the plane would record it: its provenance set, capped or floored. */
  item: MemoryItem;
  /** How the plane set the provenance, as the event's reason carries it. */
  provenanceNote: string;
  decision: WriteDecision;
}

/**
 * The write gate's decision on a parsed item, pure: the provenance the plane
 * sets (withPlaneProvenance, or `adopted` for an adoption, which comes with
 * its own), the policy evaluated against the projected item of the same id
 * and the retired content of its scope, and the import cap's second
 * judgement. Shared by the plane's write path (decideWrite) and the policy
 * case runner (policy/cases.ts, card E2.20, review E2.20-5), so a case is
 * judged exactly as the plane judges the write before any refusal that
 * reads the log (planeRefusal, the held-untrusted rule, the budget).
 * `floor` is the floor of the item's content on its id (contentFloor, card
 * TW61), which the caller reads from the log: the kind is lowered to it
 * before the gate runs, so the gate judges the write at the kind recorded.
 */
export function judgeWrite(
  policy: Policy,
  actor: Actor,
  input: MemoryItem,
  existing: MemoryItem | undefined,
  retired: ReadonlyMap<string, string>,
  at: string,
  adopted?: [MemoryItem, string],
  floor?: ContentFloor | null,
  declared?: DeclaredLookup,
): WriteJudgement {
  const adopting = adopted !== undefined;
  let [item, provenanceNote] = withContentFloor(
    ...(adopted ?? withPlaneProvenance(actor, input, policy, existing)),
    floor,
  );
  // Card TW40: the opt-outs the person declared, read only when consent judges the write.
  const options = declared === undefined ? undefined : { declared };
  let decision = evaluateWrite(policy, actor, item, existing, retired, at, options);
  // The import cap only lowers the kind recorded (card E2.15): a write the
  // gate refuses at the attested `import` stays refused, so a rule that
  // admits the lower kind and not `import` admits nothing more.
  if (
    !adopting &&
    actor.source === "import" &&
    item.provenance.kind !== "import" &&
    decision.decision === "allow"
  ) {
    const attested: MemoryItem = {
      ...input,
      provenance: { ...input.provenance, kind: "import", actor: actor.id },
    } as MemoryItem;
    const plain = evaluateWrite(policy, actor, attested, existing, retired, at, options);
    if (plain.decision === "deny") {
      item = attested;
      provenanceNote = `provenance set by the plane: source import, actor ${actor.id}`;
      decision = plain;
    }
  }
  // An opaque refusal (the id is held by an item the writer may not read)
  // tells nothing of that item: the provenance note is the one a write under
  // a free id gets, so the import cap's mention of the plane's item and its
  // kind is not appended (card RD2, review RD2-2).
  if (
    existing !== undefined &&
    decision.decision === "deny" &&
    decision.policy_id === WRITE_MEMBERSHIP_ID &&
    !readableScope(policy, actor, existing.scope)
  )
    provenanceNote = withPlaneProvenance(actor, input, policy, undefined)[1];
  // Card TW9's review: a new version that does not carry a live grant its
  // earlier version had says so, with how many and why, naming no grantee and
  // no content: a grant was its owner's consent to what the item said, so a
  // reader it admitted reads this version no longer. Only on a write the gate
  // allows, by the item's owner itself, of an item the plane holds, dropping
  // a grant unexpired at the write's time; any other write's reason is
  // unchanged.
  if (
    !adopting &&
    existing !== undefined &&
    decision.decision === "allow" &&
    actor.id === existing.owner
  ) {
    const carries = new HeldGrants(item.grants);
    const dropped = existing.grants.filter(
      (g) =>
        (g.expires === undefined || g.expires === null || compareTimestamps(g.expires, at) > 0) &&
        !carries.has(g),
    );
    if (dropped.length > 0)
      provenanceNote = `${provenanceNote}; this version does not carry ${dropped.length === 1 ? "the 1 live grant" : `${dropped.length} live grants`} of version ${existing.version}: a grant was consent to what the item said, so it admits no read of this version`;
  }
  return { item, provenanceNote, decision };
}

/**
 * Whether the version the plane holds under `input`'s own id carries every
 * one of `findings` (card GV72): an older log may hold an item whose owner or
 * content the gate refuses now, and its members still close it, correct it and
 * take a grant off it. Only the same words in the same item, where it lies,
 * are kept: never a new id, a copy, another field or another scope, whose
 * readers never had them. A writer who may not read that item is
 * refused as if it were not there, so the answer tells nothing of it; adoption
 * compares the store's record with the plane's own.
 */
function carried(
  deps: PlaneDeps,
  actor: Actor,
  input: unknown,
  findings: readonly TextFinding[],
  at: string,
  adopting: boolean,
): boolean {
  const id = validOrNull(input, "id", Id);
  const held = id === null ? undefined : itemById(deps.db, id);
  if (held === undefined || held.scope !== validOrNull(input, "scope", Scope)) return false;
  if (
    !adopting &&
    (!readableScope(deps.policy, actor, held.scope) ||
      unlessHeld(deps.db, actor, held, at, deps.policy) === undefined)
  )
    return false;
  return findings.every((f) => f.carriedBy(held));
}

/**
 * The gate's decision on a write, pure: the call is checked (throwing
 * InvalidCallError), the item validated, its provenance set and the policy
 * evaluated against the projected item of the same id; an allowed write is
 * then refused when the plane must refuse it (planeRefusal). Nothing is
 * written and no event appended; `gatedWrite` commits this decision and
 * `checkWrite` only reports it (decision D12).
 */
function decideWrite(
  deps: PlaneDeps,
  actor: Actor,
  input: MemoryItem,
  at: string,
  adopting = false,
  sameContent: (item: MemoryItem) => readonly Kind[] = () => [],
  recordAs?: RecordAs,
  holdAct = false,
): Decided {
  checkCall(actor, at, "write");
  const unfit = (reason: string, policy_id: typeof SCHEMA_ID | typeof TEXT_ID): Decided => ({
    kind: "schema",
    item_id: validOrNull(input, "id", Id),
    scope_to: validOrNull(input, "scope", Scope),
    reason,
    policy_id,
  });
  // Card GV72: ids no two of which a database makes one, and content no reader
  // of the log stops in, unless the version the plane holds carries it already.
  const findings = textFindings(input, adopting);
  if (findings.length > 0 && !carried(deps, actor, input, findings, at, adopting))
    return unfit(textReason(findings), TEXT_ID);
  const parsed = withinStack(() => MemoryItem.safeParse(input), undefined);
  if (parsed === undefined) return unfit(textReason(findings), TEXT_ID);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((i) => `${i.path.join(".") || "item"}: ${i.message}`)
      .join("; ");
    return unfit(`the item fails the schema: ${problems}`, SCHEMA_ID);
  }
  // The head first: a change appended after it, even before the projection is
  // read below, then counts as a change since the decision (commit.ts).
  const head = logHead(deps.db);
  const existing = itemById(deps.db, parsed.data.id);
  // Adoption records the store's record without raising its trust or
  // widening its grants (card RV4); every other write takes the plane's
  // provenance from its harness-set source (judgeWrite).
  const retired = retiredContent(deps.db, parsed.data.scope);
  // Card TW61: words the plane already holds for this id, or for an item its
  // lineage names, keep the kind of the version that first held them. Read
  // only for a writer who may read the item's scope (any other is refused
  // opaquely by the gate, and its reason must tell nothing of the item's
  // history), and not when the kind the write would record is already the
  // least trusted, which no floor can lower.
  // Card TW11's review (F3): an item a withhold keeps from the writer is out
  // of its reach, so a write under its id is judged as one by a writer who
  // is not a member of its scope: the opaque refusal of an id held by an
  // item the writer may not read (card RD2), never a word of the item. A
  // free id is not an answer here, since a write under it would land over
  // the person's item.
  const heldBack =
    !adopting &&
    existing !== undefined &&
    unlessHeld(deps.db, actor, existing, at, deps.policy) === undefined;
  const judgeAs: Actor =
    heldBack && existing !== undefined
      ? { ...actor, memberships: actor.memberships.filter((m) => m !== existing.scope) }
      : actor;
  // An item another's write may draw on: one its writer may read now, by its
  // scope or a live grant, that no withhold or clearance keeps from it. What is
  // drawn from any other would tell the writer that it exists and what it
  // holds (card GV62).
  const readable = (named: MemoryItem): boolean =>
    unlessHeld(deps.db, actor, named, at, deps.policy) !== undefined &&
    canReach(deps.policy, actor, named, at);
  // Card GV62: a version keeps the label it does not state (policy/label.ts).
  // An item held back is compared with nothing: its write is refused opaquely.
  const data = existing === undefined || heldBack ? parsed.data : keptLabel(existing, parsed.data);
  const capped = adopting ? adoptedItem(actor, data, existing, sameContent(data)) : undefined;
  const lineage = [...data.lineage, ...(existing?.lineage ?? [])];
  const canRead = (scope: string) => readableScope(deps.policy, judgeAs, scope);
  const provisional = (capped ?? withPlaneProvenance(actor, data, deps.policy, existing))[0]
    .provenance.kind;
  const floor =
    (existing ? canRead(existing.scope) : lineage.length > 0) && provisional !== leastTrustedKind()
      ? contentFloor(
          deps.db,
          data.id,
          data.content,
          lineage,
          (named) => canRead(named.scope) && readable(named),
        )
      : null;
  // One read of each scope's marks serves the declared opt-outs' lookup and
  // the erasure check below (card TW40, plane/consent.ts).
  const marksOf = memoMarks(deps.db);
  const consent = declaredLookup(deps.db, marksOf);
  const judgedWrite = judgeWrite(
    deps.policy,
    judgeAs,
    data,
    existing,
    retired,
    at,
    capped,
    floor,
    consent.lookup,
  );
  const { item, decision } = judgedWrite;
  const labelNote =
    decision.decision === "allow" && data !== parsed.data
      ? "; the label kept: this version does not state all of what the one it replaces does (card GV62)"
      : "";
  const provenanceNote = `${judgedWrite.provenanceNote}${labelNote}`;
  if (decision.decision === "allow") {
    // A landing that trust.protect_trusted keeps from evicting a more trusted
    // item is refused too (card E2.11; plane/retention.ts budgetRefusal).
    // Adoption keeps only grants the plane holds (adoptedItem), so it adds none.
    const refused =
      planeRefusal(deps.db, actor, item, existing, adopting, marksOf, holdAct) ??
      shredRefusal(deps, item, adopting) ??
      // Card GV50, item 2: a version of a withheld item in another scope
      // would take it out of its withhold; only a release lets it go.
      widenedRefusal(deps.db, existing, item.scope, at, "version") ??
      (adopting ? null : heldUntrustedRefusal(deps.db, existing, item)) ??
      budgetRefusal(deps, actor, item, decision.status ?? item.status, at);
    if (refused) return { kind: "refused", item, ...refused, provenanceNote };
  }
  // A close keeps the item's provenance (card E2.15); the gate above judged
  // it at the closer's own, so no trust rule is relaxed by it.
  // A close the gate lands with another status (a review rule's candidate,
  // an injection screen's hold) is a new candidate, recorded at the
  // closer's own provenance, as the oracle reads it (isClose).
  const kept =
    !adopting && decision.decision === "allow" && decision.status === existing?.status
      ? keptOnClose(data, item, existing)
      : null;
  const scopes = [...new Set([item.scope, ...(existing ? [existing.scope] : [])])];
  // A planned write's own record of the allowed item (card E8.7, plannedWrite).
  const judged = kept ? kept[0] : item;
  const recorded =
    !adopting && decision.decision === "allow" && recordAs
      ? recordAs(judged, kept ? `${kept[1]}${labelNote}` : provenanceNote)
      : null;
  // What a close or a planned write keeps is floored too (card TW61), so no
  // path records the content above the least trusted kind recorded for it. A
  // denied write records nothing, and its reason stays as the gate gave it
  // (the import cap's second judgement puts back the attested `import`).
  const [final, finalNote] = withContentFloor(
    recorded ? recorded[0] : judged,
    recorded ? recorded[1] : kept ? `${kept[1]}${labelNote}` : provenanceNote,
    decision.decision === "allow" ? floor : null,
  );
  return {
    kind: "evaluated",
    item: final,
    decision,
    provenanceNote: finalNote,
    basis: {
      head,
      items: [item.id],
      scopes,
      ...(consent.consulted.size > 0 ? { consent: [...consent.consulted] } : {}),
    },
    isNew: existing === undefined,
  };
}

/** The decision, reason and rule a write would get now, without committing it (decision D12). */
export function checkWrite(
  deps: PlaneDeps,
  actor: Actor,
  input: MemoryItem,
  at: string,
  /** Card TW18: judge it as the hold's own edit or release of a held answer. */
  holdAct = false,
): WriteCheckResult {
  const decided = decideWrite(deps, actor, input, at, false, () => [], undefined, holdAct);
  if (decided.kind === "schema")
    return { decision: "deny", reason: decided.reason, policy_id: decided.policy_id };
  if (decided.kind === "refused")
    return {
      decision: "deny",
      reason: `${decided.reason}; ${decided.provenanceNote}`,
      policy_id: decided.policy_id,
    };
  const { decision, provenanceNote } = decided;
  return {
    decision: decision.decision,
    reason: `${decision.reason}; ${provenanceNote}`,
    policy_id: decision.policy_id,
  };
}

const writeBase = (actor: Actor, at: string) => ({
  ts: at,
  op: "write" as const,
  actor: actor.id,
  scope_from: null,
  schema_version: 1 as const,
});

/**
 * Appends the event of a decision that writes nothing: a schema denial, a
 * plane refusal or a gate denial. Returns null for an allowed decision.
 */
function appendRefusal(
  deps: PlaneDeps,
  actor: Actor,
  decided: Decided,
  at: string,
  mark: (reason: string) => string,
): WriteResult | null {
  const { db, newId } = deps;
  const base = writeBase(actor, at);
  if (decided.kind === "schema") {
    const event = appendEvent(db, {
      ...base,
      id: newId(),
      item_id: decided.item_id,
      scope_to: decided.scope_to,
      decision: "deny",
      reason: mark(decided.reason),
      policy_id: decided.policy_id,
    });
    return { item: null, event, retention: [] };
  }
  if (decided.kind === "refused") {
    const event = appendEvent(db, {
      ...base,
      id: newId(),
      item_id: decided.item.id,
      scope_to: decided.item.scope,
      decision: "deny",
      reason: mark(`${decided.reason}; ${decided.provenanceNote}`),
      policy_id: decided.policy_id,
    });
    return { item: null, event, retention: [] };
  }
  const { item, decision, provenanceNote } = decided;
  // The evaluator gives a status exactly when it allows.
  if (decision.status !== null) return null;
  const event = appendEvent(db, {
    ...base,
    id: newId(),
    item_id: item.id,
    scope_to: item.scope,
    decision: decision.decision,
    reason: mark(`${decision.reason}; ${provenanceNote}`),
    policy_id: decision.policy_id,
  });
  return { item: null, event, retention: [] };
}

async function decideAndWrite(
  deps: PlaneDeps,
  actor: Actor,
  input: MemoryItem,
  at: string,
  recordAs?: RecordAs,
  recheck?: Recheck,
  planned: Pick<PlannedWrite, "eventId" | "holdAct"> = {},
): Promise<WriteResult> {
  const { db, newId } = deps;
  const decided = decideWrite(
    deps,
    actor,
    input,
    at,
    false,
    () => [],
    recordAs,
    planned.holdAct === true,
  );
  const refused = appendRefusal(deps, actor, decided, at, (r) => r);
  if (refused || decided.kind !== "evaluated") return refused as WriteResult;

  const { item, decision, provenanceNote, basis, isNew } = decided;
  const common = {
    ...writeBase(actor, at),
    item_id: item.id,
    scope_to: item.scope,
    decision: decision.decision,
    reason: `${decision.reason}; ${provenanceNote}`,
    policy_id: decision.policy_id,
  };
  // The store gets the item as it will stand, with the gate's status; the
  // caller's store_ref is never trusted, the adapter's is recorded.
  const toStore: MemoryItem = { ...item, status: decision.status, store_ref: null } as MemoryItem;
  const failed = (problem: string) =>
    appendEvent(db, {
      ...common,
      id: newId(),
      decision: "deny",
      policy_id: STORE_FAILURE_ID,
      reason: `the gate allowed the write (${decision.policy_id}) but the store failed: ${problem}; ${provenanceNote}`,
    });
  let ref: StoreRef;
  let outcome:
    | { stale: string; policy_id: string }
    | { stored: MemoryItem; event: WriteResult["event"]; retention: WriteResult["retention"] };
  try {
    // Under shred, the scope's data key exists before the store sees the
    // item, so a sealing store seals it (card E9.13); nothing otherwise. A
    // key another handle shredded since the decision is that scope's
    // refusal, not a store failure (review finding E9.13-9).
    try {
      ensureScopeKey(db, toStore.scope, at);
    } catch (e) {
      if (!(e instanceof DataKeyShreddedError)) throw e;
      const event = appendEvent(db, {
        ...common,
        id: newId(),
        decision: "deny",
        policy_id: SHREDDED_SCOPE_ID,
        reason: `the gate allowed the write (${decision.policy_id}) but ${toStore.scope}'s data key (version ${e.version}) was shredded after the decision: under erasure.mode shred an offboarded person scope stays empty until the person is added again (ADR 0051, decision 5); nothing was written to the store; ${provenanceNote}`,
      });
      return { item: null, event, retention: [] };
    }
    ref = await storeWrite(deps, toStore);
    // Under the log's lock: the decision must still stand (commit.ts), the
    // ref must be recordable, and the budget check of the written scope and
    // class runs in the same transaction, so no write, on this handle or
    // another, lands between the write and its evictions. The item just
    // written is never its own victim (review finding P4-1).
    outcome = db.transaction(() => {
      const stale = staleness(db, basis, ownBytes(deps, { ...toStore, store_ref: ref }));
      if (stale) return { stale, policy_id: WRITE_CONFLICT_ID };
      // A planned write's own check of what it read beyond its item (card
      // TW7: the facts of a keyed write's slot), under the same lock.
      const moved = recheck?.() ?? null;
      if (moved) return moved;
      // A new item whose lineage names an id an offboarding took out after
      // the decision carries content traced to erased content: refused here
      // as at the decision (verification pass 4 of PR #50, V4-1).
      const ancestor = isNew ? removedAncestor(db, item) : null;
      if (ancestor)
        return {
          stale: `its lineage names item ${ancestor}, which an offboarding took out after the decision`,
          policy_id: WRITE_ERASED_ID,
        };
      // So is a new item whose own id an offboarding took out after the
      // decision, by a sweep whose delete failed (no counted change; card E1.7).
      if (isNew && lastRemoval(db, item.id))
        return {
          stale: `its id ${item.id} was taken out of the store by an offboarding after the decision`,
          policy_id: WRITE_ERASED_ID,
        };
      // Another handle may have filled the scope since the decision.
      const roomless = budgetRefusal(deps, actor, toStore, toStore.status, at);
      if (roomless) return { stale: roomless.reason, policy_id: roomless.policy_id };
      const problem = refProblem(deps, item, ref, false);
      if (problem) throw new Error(problem);
      const stored = { ...toStore, store_ref: ref };
      const event = appendEvent(db, { ...common, id: planned.eventId ?? newId(), item: stored });
      const retention = enforceBudget(deps, actor, stored.scope, stored.class, at, stored.id);
      // The answer is the item as it stands after the slot, read before the
      // commit: nothing is read after it, so a connection lost then loses no
      // answer of a write that landed (card GV21's third review).
      return { stored: itemById(db, stored.id) ?? stored, event, retention };
    });
  } catch (e) {
    throw recordedFailure(e, () => failed(errorText(e)));
  }
  if ("stale" in outcome) {
    const why = outcome.stale;
    const refusedUnder = outcome.policy_id;
    try {
      const stale = {
        wrote: { ...toStore, store_ref: ref },
        head: basis.head,
        actor: actor.id,
        at,
      };
      const event = await settle(deps, item.id, ref, stale, (note) =>
        appendEvent(db, {
          ...common,
          id: newId(),
          decision: "deny",
          policy_id: refusedUnder,
          reason: `the gate allowed the write (${decision.policy_id}) but ${why}, before it was committed; the decision no longer stands, so the write is refused and the store is put back as the log has it; ${provenanceNote}${note}`,
        }),
      );
      return { item: null, event, retention: [] };
    } catch (e) {
      throw recordedFailure(e, () =>
        failed(
          `the write was refused (${refusedUnder}: ${why}) and the store could not be put back: ${errorText(e)}`,
        ),
      );
    }
  }
  const { stored, event, retention } = outcome;
  return { item: stored, event, retention };
}

/**
 * Plane.write. Writes over one db handle run one at a time, in call order:
 * each decides against the projection the previous one left, so two
 * concurrent writes of one id cannot both pass the membership, owner and
 * version checks against a projection that no longer holds by the time they
 * land (finding N2 of the second review). A write that fails does not stall
 * the queue. Reads are not queued: a read takes the projection under the
 * log's lock. A writer on another handle sharing the same log is ordered by
 * the log's lock instead: the write's decision is checked again in the
 * transaction that commits it, and a stale one is refused (card E2.6,
 * commit.ts). The queue is plane/queue.ts, shared with Plane.retain and any
 * other call that changes items.
 */
export function gatedWrite(
  deps: PlaneDeps,
  actor: Actor,
  input: MemoryItem,
  at: string,
): Promise<WriteResult> {
  return inWriteQueue(deps.db, () => decideAndWrite(deps, actor, atItemVersion(input), at));
}

/**
 * Card GV32b (card GV32's final review): no item field is of schema version
 * 3, so an item a caller gives above version 2 is written, to the store and
 * the log, at the lowest version that holds it (itemVersion); at 1 or 2 the
 * caller's version is kept (card GV9). A value the schema refuses is left for
 * the gate's schema rule to refuse.
 */
function atItemVersion(input: MemoryItem): MemoryItem {
  const given = (input as { schema_version?: unknown } | null)?.schema_version;
  if (typeof given !== "number" || given <= LABELLED_VERSION || given > POLICY_HASH_VERSION)
    return input;
  return { ...input, schema_version: itemVersion(input) };
}

/**
 * How a planned write records the item the gate allowed: the item to store
 * and the note the event's reason carries, from the item as the gate judged
 * it (its provenance set by the plane) and the note the write would carry
 * without it (card TW7: a keyed write adds its slot's words to that note).
 */
export type RecordAs = (judged: MemoryItem, note: string) => [MemoryItem, string];

/**
 * What a planned write checks again in the transaction that commits it,
 * beyond its own item (card TW7): why its plan no longer stands, with the
 * rule to refuse under, or null. A stale answer is settled as a stale
 * decision is: the store put back, one deny event.
 */
export type Recheck = () => { stale: string; policy_id: string } | null;

/** A write a plan builds inside the queue slot: who it is judged as, the item, and how it is recorded. */
export interface PlannedWrite {
  actor: Actor;
  item: MemoryItem;
  recordAs?: RecordAs;
  recheck?: Recheck;
  /**
   * The id the allowed write's event takes, named in advance (card TW18: a
   * release's stamp names its own event); a fresh id when absent. Used only
   * for the allowed event, so a refusal takes a fresh one.
   */
  eventId?: string;
  /** The write is card TW18's own edit or release of a held answer, the one path that rewrites one. */
  holdAct?: boolean;
}

/** A plan's refusal: one deny event, nothing written. */
export interface PlannedRefusal {
  item_id: string;
  /** The scope the event names; null names none (a refusal that must tell its maker nothing, card TW8). */
  scope_to: string | null;
  reason: string;
  policy_id: string;
}

/**
 * A write whose item is built inside its write-queue slot (card E8.7,
 * resolving a lint finding): `plan` reads the projection as the slot finds
 * it, after every write queued before it has landed, and returns the write,
 * or a refusal recorded as one deny event by `actor`, so a version built on a
 * projection that has since changed never lands (as ADR 0053 asks again in
 * the commit's transaction). The write is then decided and committed exactly
 * as Plane.write's, with the commit's own staleness check across handles.
 * `plan` may throw to refuse with no event.
 */
export function plannedWrite(
  deps: PlaneDeps,
  actor: Actor,
  at: string,
  plan: () => PlannedWrite | PlannedRefusal,
): Promise<WriteResult> {
  checkCall(actor, at, "write");
  return inWriteQueue(deps.db, async () => {
    const planned = plan();
    if ("policy_id" in planned) {
      const event = appendEvent(deps.db, {
        ...writeBase(actor, at),
        id: deps.newId(),
        item_id: planned.item_id,
        scope_to: planned.scope_to,
        decision: "deny",
        reason: planned.reason,
        policy_id: planned.policy_id,
      });
      return { item: null, event, retention: [] };
    }
    return decideAndWrite(
      deps,
      planned.actor,
      planned.item,
      at,
      planned.recordAs,
      planned.recheck,
      {
        ...(planned.eventId === undefined ? {} : { eventId: planned.eventId }),
        ...(planned.holdAct === true ? { holdAct: true } : {}),
      },
    );
  });
}

/**
 * Adoption's write (plane/adopt.ts, decision D8): the store already holds the
 * item, so nothing is written to it, and the whole decision and its commit
 * run in one transaction, under the log's lock, in the write queue: no
 * writer on any handle lands between them. Returns null, appending nothing,
 * when the listing is older than a change the log holds for the item
 * (`adoption.listed`); the next adoption reads the store again.
 */
export function adoptWrite(
  deps: PlaneDeps,
  actor: Actor,
  input: MemoryItem,
  at: string,
  adoption: Adoption,
): Promise<WriteResult | null> {
  const { db, newId } = deps;
  const mark = (reason: string) => `${adoption.prefix}${reason}${adoption.suffix}`;
  const commit = (): WriteResult | null | { error: Error } => {
    const listedId = validOrNull(input, "id", Id);
    const listedScope = validOrNull(input, "scope", Scope);
    if (listedId !== null && touchedSince(db, listedId, adoption.listed)) return null;
    if (listedScope !== null && erasureBegunSince(db, listedScope, adoption.listed)) return null;
    const decided = decideWrite(deps, actor, input, at, true, adoption.sameContent);
    // A record refused for its text may be one an offboarding erased and left
    // in the store before card GV72: that refusal, and its purge, come first.
    const judged =
      decided.kind !== "schema" ? decided.item : decided.policy_id === TEXT_ID ? input : undefined;
    if (judged !== undefined && listedId !== null && listedScope !== null) {
      const refusal = adoption.refuse?.(judged) ?? null;
      if (refusal) {
        const event = appendEvent(db, {
          ...writeBase(actor, at),
          id: newId(),
          item_id: listedId,
          scope_to: listedScope,
          decision: "deny",
          reason: mark(refusal.reason),
          policy_id: refusal.policy_id,
        });
        return { item: null, event, retention: [] };
      }
    }
    const refused = appendRefusal(deps, actor, decided, at, mark);
    if (refused || decided.kind !== "evaluated") return refused;
    const { item, decision, provenanceNote } = decided;
    const common = {
      ...writeBase(actor, at),
      item_id: item.id,
      scope_to: item.scope,
      reason: mark(`${decision.reason}; ${provenanceNote}`),
    };
    // Unrelated holders of the ref that the store no longer lists were
    // re-keyed by the store: they are retired here, before the adoption is
    // recorded, so the ref is recordable (card RV4). A holder the log changed
    // since the listing leaves this record to the next adoption.
    const holders = refHolders(deps, item, adoption.ref);
    const vacated = adoption.vacated;
    const vacating = holders.length > 0 && vacated !== undefined && holders.every(vacated);
    if (vacating && holders.some((h) => touchedSince(db, h.id, adoption.listed))) return null;
    const problem = refProblem(
      deps,
      item,
      adoption.ref,
      true,
      new Set(vacating ? holders.map((h) => h.id) : []),
    );
    if (problem) {
      appendEvent(db, {
        ...common,
        id: newId(),
        decision: "deny",
        policy_id: STORE_FAILURE_ID,
        reason: mark(
          `the gate allowed the write (${decision.policy_id}) but the store's ref cannot be recorded: ${problem}; ${provenanceNote}`,
        ),
      });
      return { error: new Error(problem) };
    }
    const stored = {
      ...item,
      status: decision.status,
      store_ref: adoption.ref,
    } as MemoryItem;
    if (vacating)
      for (const h of holders) if (h.status !== "retired") adoption.retract?.(h, stored);
    const event = appendEvent(db, {
      ...common,
      id: newId(),
      decision: "allow",
      policy_id: decision.policy_id,
      item: stored,
    });
    const retention = enforceBudget(deps, actor, stored.scope, stored.class, at, stored.id);
    return { item: itemById(db, stored.id) ?? stored, event, retention };
  };
  return inWriteQueue(db, () => {
    // The store-failure event is committed; the error is thrown after, as a
    // write's is (decision D6).
    const out = db.transaction(commit);
    if (out && "error" in out) throw out.error;
    return out;
  });
}
