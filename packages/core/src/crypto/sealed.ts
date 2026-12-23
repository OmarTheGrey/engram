// Sealed content (card E9.13, ADR 0051, decision 4): under `erasure.mode:
// shred`, a person scope's content is sealed under the scope's data key
// (keys.ts) wherever the plane writes it, so destroying the key at
// offboarding leaves every copy the redaction cannot rewrite (the database's
// free pages and write-ahead log, a copy of the log, a sealed store's files)
// unopenable.
//
// Where it is sealed. In the log's own tables, at the one place bodies are
// stored: appendEvent (events.ts) seals the event it stores, and the
// projection it updates from it, and the chain (ADR 0038) commits to that
// stored form; the event it returns to its caller is the plaintext one. An
// item's `content` in a person scope is sealed with the scope and the
// item's id as associated data; the evidence part of a lint event's reason
// about a person scope (the part after `<lint_id> (<severity>): `) with the
// scope and the event's id. A store is sealed by its wrapper (the files
// adapter's, packages/adapters/src/files/sealed.ts), through sealForStore
// and openFromStore below, which seal a labelled item's label with its
// content there (GV9 review, round 3); the log's bodies and projection keep
// the label in clear, for the read filter's index (ADR 0051's amendment of
// 2026-12-23). Explanation rows hold no content.
//
// Where it is opened. Every reader of a body in core parses it through
// openEvent or openItem (events.ts, items.ts and the plane's own queries), so
// the gate, the content guards, the lints, adoption and every read see
// plaintext, after the read matrix decides as before. The chain's verifier
// and the residue scan read the stored bytes as they are.
//
// The sealed form is a string, `engram:sealed:v1:<key version>:<envelope in
// base64url>` (seal.ts's envelope over the JSON of the content): a knowledge
// item's content becomes that string, a procedural item's becomes
// `{ body: <that string>, tools: [] }`. What says a stored body is sealed is
// a mark only the plane sets, never the content's own shape (review finding
// E9.13-1): a sealed item carries `_sealed: true` and a lint event with
// sealed evidence `_sealed_evidence: true`. appendEvent validates every
// event against the strict schema before it stores it, so no writer can set
// either; content that merely begins with the prefix is content, in any
// scope, and reads back as written. The marks are stored and chained with the
// rest of the body and stripped by every opener, so a reader never sees them.
//
// A handle seals only once useSealing names its key provider with sealing on
// (createPlane does so under shred; plane.ts), and a later plane on the same
// handle may not turn that off (E9.13-2). A body with no mark is returned as
// stored, which is today's behaviour for every log written without shred.
// Content under a shredded key opens to the redaction marker (ADR 0010's
// `[erased]`), as an erasure would have left it. A marked body that does not
// open (edited in the database, or read on a handle without the provider)
// opens to UNOPENABLE, never to plaintext, and never takes a read of any
// other item down; the chain reports the edit.
//
// Core draws no randomness and reads no clock: the seal is deterministic
// (seal.ts), every time comes from the event, and keys come from the
// injected provider.
import { InvalidCallError } from "../actor.ts";
import type { Db } from "../db/db.ts";
import { lintHead, REDACTED } from "../log/redact.ts";
import {
  type MemoryEvent,
  type MemoryItem,
  PersonScope,
  type Policy,
  UNLABELLED_VERSION,
} from "../schema.ts";
import {
  type DataKey,
  DataKeyError,
  DataKeyShreddedError,
  dataKeyState,
  ensureDataKey,
  type KeyProvider,
  openDataKey,
  openDataKeyVersion,
} from "./keys.ts";
import { open, SealError, seal } from "./seal.ts";

/** What every sealed string begins with. */
export const SEALED_PREFIX = "engram:sealed:v1:";

/** What a marked body that does not open reads as (E9.13-1): never plaintext, never an error. */
export const UNOPENABLE = "[sealed content that does not open]";

/** The mark the plane sets on a stored item whose content it sealed. */
const ITEM_MARK = "_sealed";
/** The mark the plane sets on a stored lint event whose evidence it sealed. */
const EVIDENCE_MARK = "_sealed_evidence";

/** A sealed body that does not open on a handle that holds its key provider: tampered, moved or malformed. */
export class SealedContentError extends Error {
  override readonly name = "SealedContentError";
}

interface Sealer {
  provider: KeyProvider;
  /** Whether bodies are sealed on write (erasure.mode shred), not only opened on read. */
  seal: boolean;
}

const sealers = new WeakMap<Db, Sealer>();

/** Unwrapped data keys per handle, by scope, version and wrapped bytes (openText). */
const unwrapped = new WeakMap<Db, Map<string, DataKey>>();

/**
 * Names the key provider `db` opens sealed bodies with, and whether it seals
 * what it stores (`seal`, under erasure.mode shred). On SQLite, sealing also
 * turns on `secure_delete` for this connection, so the cells an erasure frees
 * are zeroed (defence in depth, ADR 0051 decision 9; never the guarantee).
 */
export function useSealing(db: Db, provider: KeyProvider, sealing: boolean): void {
  // A handle's sealing never goes down, and never changes provider (review
  // finding E9.13-2): a later plane on the same handle with another erasure
  // mode or key provider would otherwise store a scope's content in
  // plaintext, or under keys the first plane cannot open, without a word.
  const prev = sealers.get(db);
  if (prev && prev.provider !== provider)
    throw new InvalidCallError(
      "this log handle opens sealed content with another key provider; a plane on it must use the same one (ADR 0051)",
    );
  if (prev?.seal && !sealing)
    throw new InvalidCallError(
      "this log handle already seals person scopes' content under erasure.mode shred; a plane with another erasure mode on it would store that content in plaintext: open a separate handle for it, or set erasure.mode shred",
    );
  sealers.set(db, { provider, seal: sealing || prev?.seal === true });
  if (sealing && db.dialect === "sqlite") db.exec("PRAGMA secure_delete = ON");
}

/** Whether `db` seals what it stores (useSealing with sealing on). */
export function sealsOnWrite(db: Db): boolean {
  return sealers.get(db)?.seal === true;
}

/** Whether `policy` erases by crypto-shredding (card E9.13); absent is ADR 0010's redaction. */
export const shredding = (policy: Pick<Policy, "erasure">): boolean =>
  policy.erasure?.mode === "shred";

/**
 * Sets a plane's handle up for its policy (createPlane, and an offboarding
 * called with bare deps): under shred, sealing
 * with the plane's key provider, which shred requires (InvalidCallError
 * without one, before anything is written); otherwise, with a provider, the
 * handle only opens what an earlier shred sealed; with none, nothing.
 */
export function prepareSealing(
  deps: {
    db: Db;
    policy: Pick<Policy, "erasure">;
    keyProvider?: KeyProvider;
  },
  /** Read the handle even when nothing is to be sealed: offboard does, since it uses the log anyway. */
  always = false,
): void {
  const shred = shredding(deps.policy);
  // Nothing to seal or open: the handle is not touched. A workspace's deps
  // open their log on the first read of `db` (packages/server's opener), and
  // a command that must not create a log (events, explain, export, policy,
  // simulate) must not have one made by createPlane. A redacting plane with
  // no provider on a handle that seals is still refused, by the offboarding
  // that would erase without shredding (it reads the handle anyway).
  const lazy = typeof Object.getOwnPropertyDescriptor(deps, "db")?.get === "function";
  if (!shred && !deps.keyProvider && lazy && !always) return;
  if (shred && !deps.keyProvider)
    throw new InvalidCallError(
      "erasure.mode shred needs a key provider (PlaneDeps.keyProvider, ADR 0051): a plane cannot seal a person scope's content without one",
    );
  // A handle that seals keeps sealing, whatever a later plane brings, with a
  // provider or without one (verification of the fix pass, V-1): a redacting
  // plane or offboarding on it would erase a sealed scope without shredding
  // its key, which no report could own up to.
  if (!shred && sealsOnWrite(deps.db))
    throw new InvalidCallError(
      "this log handle already seals person scopes' content under erasure.mode shred; a plane or offboarding with another erasure mode on it would erase sealed scopes without shredding their keys: give it erasure.mode shred and the key provider, or open a separate handle",
    );
  if (deps.keyProvider) useSealing(deps.db, deps.keyProvider, shred);
}

/**
 * Drops the unwrapped keys of `scope` this handle cached (verification V-3):
 * an offboarding calls it when it shreds the scope's key, so the key's bytes
 * leave the process heap. Another handle reads the key's row before its cache
 * and sees the shred at once.
 */
export function forgetDataKeys(db: Db, scope: string): void {
  const cache = unwrapped.get(db);
  if (!cache) return;
  for (const k of [...cache.keys()]) if (k.startsWith(`${scope}\u0000`)) cache.delete(k);
}

/** How many unwrapped keys of `scope` this handle holds in its cache (for tests). */
export function cachedDataKeys(db: Db, scope: string): number {
  const cache = unwrapped.get(db);
  return cache ? [...cache.keys()].filter((k) => k.startsWith(`${scope}\u0000`)).length : 0;
}

/** The key provider `db` was given, if any. */
export function sealingProvider(db: Db): KeyProvider | undefined {
  return sealers.get(db)?.provider;
}

const isPerson = (scope: unknown): scope is string => PersonScope.safeParse(scope).success;

/**
 * Whether an item of `scope` may be stored sealed on `db` (card GV5's
 * review): a person scope on a handle that holds a key provider, which seals
 * under shred or opens what an earlier shred sealed. Decided without a
 * statement, so it may say yes for a person item stored in the clear on such
 * a handle; a caller keeping no word of sealed content treats both alike.
 */
export const sealableOn = (db: Db, scope: string): boolean => sealers.has(db) && isPerson(scope);
const utf8 = (s: string) => new TextEncoder().encode(s);

/**
 * The associated data of an item's content: a tag, the scope, the item's id
 * and its version, NUL-separated (the version since the review, E9.13-5, so a
 * ciphertext cannot be moved between versions of one item either).
 */
export function contentAad(scope: string, itemId: string, version: number): Uint8Array {
  return utf8(`engram.content.v1\u0000${scope}\u0000${itemId}\u0000${version}`);
}

/** The associated data of a lint event's evidence: a tag, the scope and the event's id. */
export function evidenceAad(scope: string, eventId: string): Uint8Array {
  return utf8(`engram.lint-evidence.v1\u0000${scope}\u0000${eventId}`);
}

/** `text` sealed under `key`, as the sealed string. */
export function sealText(key: DataKey, text: string, aad: Uint8Array): string {
  const envelope = seal(key.key, utf8(text), { aad });
  return `${SEALED_PREFIX}${key.version}:${envelope.toString("base64url")}`;
}

/** Whether `value` is a sealed string. */
export function isSealed(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(SEALED_PREFIX);
}

/** The key version and envelope of a sealed string; throws SealedContentError when malformed. */
function parseSealed(text: string): { version: number; envelope: Buffer } {
  const rest = text.slice(SEALED_PREFIX.length);
  const colon = rest.indexOf(":");
  const version = Number(rest.slice(0, colon));
  if (colon < 1 || !Number.isInteger(version) || version < 1)
    throw new SealedContentError("a sealed string names no key version");
  return { version, envelope: Buffer.from(rest.slice(colon + 1), "base64url") };
}

/**
 * The plaintext of a sealed string, under `scope`'s key of the version it
 * names; null when that key was shredded. Throws SealedContentError when it
 * does not open, DataKeyError when the key is missing or does not unwrap.
 */
function openText(
  db: Db,
  provider: KeyProvider,
  scope: string,
  text: string,
  aad: Uint8Array,
): string | null {
  const { version, envelope } = parseSealed(text);
  // The key's row is read every time, so a shred on any handle is seen at
  // once; its unwrapped bytes are cached per handle by the wrapped bytes
  // they came from (review finding E9.13-8), one unwrap per key, not per body.
  const row = db
    .prepare("SELECT wrapped FROM data_keys WHERE scope = ? AND version = ?")
    .get(scope, version);
  if (row && (row.wrapped === null || row.wrapped === undefined)) return null;
  const cacheKey = `${scope}\u0000${version}\u0000${String(row?.wrapped)}`;
  let cache = unwrapped.get(db);
  if (!cache) {
    cache = new Map();
    unwrapped.set(db, cache);
  }
  let key = cache.get(cacheKey);
  if (!key) {
    try {
      key = openDataKeyVersion(db, provider, scope, version);
    } catch (e) {
      if (e instanceof DataKeyShreddedError) return null;
      throw e;
    }
    cache.set(cacheKey, key);
  }
  try {
    return open(key.key, envelope, { aad }).toString("utf8");
  } catch (e) {
    if (e instanceof SealError)
      throw new SealedContentError(
        `sealed content in ${scope} does not open under its key version ${version}: ${e.message}`,
      );
    throw e;
  }
}

/** The sealed string an item's content holds, or null when it is not sealed. */
export function sealedContentText(content: unknown): string | null {
  if (isSealed(content)) return content;
  if (typeof content === "object" && content !== null && !Array.isArray(content)) {
    const c = content as { body?: unknown; tools?: unknown };
    if (
      isSealed(c.body) &&
      Array.isArray(c.tools) &&
      c.tools.length === 0 &&
      Object.keys(c).length === 2
    )
      return c.body;
  }
  return null;
}

/** `item`'s content sealed under `key`, in the item's own shape. */
export function sealedContent(key: DataKey, item: MemoryItem): MemoryItem["content"] {
  const text = sealText(
    key,
    JSON.stringify(item.content),
    contentAad(item.scope, item.id, item.version),
  );
  return item.class === "procedural" ? { body: text, tools: [] } : text;
}

/** `item` with the content `content` in its own shape (a procedure keeps `{ body, tools }`). */
const withText = (item: MemoryItem, text: string): MemoryItem =>
  ({
    ...item,
    content: item.class === "procedural" ? { body: text, tools: [] } : text,
  }) as MemoryItem;

/**
 * A sealed item's content opened: its plaintext, `shredded` when its key was
 * shredded, or `failed` when it does not open (no provider on this handle, no
 * such key, an edited body, a record moved to another id, version or scope).
 * Never throws.
 */
function openContent(
  db: Db,
  item: MemoryItem,
): { item: MemoryItem } | { shredded: true } | { failed: true } {
  const text = sealedContentText(item.content);
  const s = sealers.get(db);
  if (text === null || !s || !isPerson(item.scope)) return { failed: true };
  try {
    const plain = openText(
      db,
      s.provider,
      item.scope,
      text,
      contentAad(item.scope, item.id, item.version),
    );
    if (plain === null) return { shredded: true };
    return { item: { ...item, content: JSON.parse(plain) } as MemoryItem };
  } catch {
    return { failed: true };
  }
}

/**
 * A stored item opened for core's readers (see the header): an unmarked item
 * as it is; a marked one without its mark, its content opened, the
 * redaction marker under a shredded key, UNOPENABLE when it does not open,
 * and as stored when an erasure has already redacted it.
 */
export function openItem(db: Db, item: MemoryItem): MemoryItem {
  const marked = item as MemoryItem & { [ITEM_MARK]?: unknown };
  if (marked?.[ITEM_MARK] !== true) return item;
  const { [ITEM_MARK]: _mark, ...rest } = marked;
  const bare = rest as MemoryItem;
  if (sealedContentText(bare.content) === null) return bare;
  const r = openContent(db, bare);
  if ("item" in r) return r.item;
  return withText(bare, "shredded" in r ? REDACTED : UNOPENABLE);
}

/**
 * A stored item's content as its writer gave it (card GV3, the projection's
 * keyed content digest): an unmarked item's content, a marked one's opened,
 * or undefined when it does not open to plaintext (shredded, no provider on
 * this handle, an edited body). Never the redaction marker or UNOPENABLE.
 */
export function plainContent(db: Db, item: MemoryItem): MemoryItem["content"] | undefined {
  const marked = item as MemoryItem & { [ITEM_MARK]?: unknown };
  if (marked?.[ITEM_MARK] !== true) return item.content;
  const { [ITEM_MARK]: _mark, ...rest } = marked;
  const bare = rest as MemoryItem;
  if (sealedContentText(bare.content) === null) return bare.content;
  const r = openContent(db, bare);
  return "item" in r ? r.item.content : undefined;
}

/** A stored event opened for core's readers: its item's content and its lint evidence, without the marks. */
export function openEvent(db: Db, event: MemoryEvent): MemoryEvent {
  let out = event;
  if (event.item) {
    const item = openItem(db, event.item);
    if (item !== event.item) out = { ...out, item };
  }
  const marked = event as MemoryEvent & { [EVIDENCE_MARK]?: unknown };
  if (marked[EVIDENCE_MARK] === true) {
    const { [EVIDENCE_MARK]: _mark, ...rest } = out as typeof marked;
    out = rest as MemoryEvent;
    const head = lintHead(event.reason) ?? "";
    const evidence = event.reason.slice(head.length);
    const s = sealers.get(db);
    if (isSealed(evidence)) {
      let plain: string | null | undefined;
      try {
        plain =
          s && isPerson(event.scope_to)
            ? openText(
                db,
                s.provider,
                event.scope_to,
                evidence,
                evidenceAad(event.scope_to, event.id),
              )
            : undefined;
      } catch {
        plain = undefined;
      }
      out = { ...out, reason: `${head}${plain === null ? REDACTED : (plain ?? UNOPENABLE)}` };
    }
  }
  return out;
}

/** A stored event body parsed and opened. */
export function parseEvent(db: Db, body: unknown): MemoryEvent {
  return openEvent(db, JSON.parse(String(body)) as MemoryEvent);
}

/** A stored item body parsed and opened. */
export function parseItem(db: Db, body: unknown): MemoryItem {
  return openItem(db, JSON.parse(String(body)) as MemoryItem);
}

/**
 * The event as appendEvent stores it: on a handle that seals, its item's
 * content in a person scope sealed under the scope's data key (made at the
 * event's time on first use), and the evidence of a lint event about a
 * person scope sealed too; otherwise the event itself. An item in a person
 * scope whose key was shredded is refused (DataKeyShreddedError): the write
 * gate refuses such a write first (plane/write.ts), so this is the last
 * line. Lint evidence about a shredded scope is stored as it is, since that
 * scope holds nothing left to erase.
 */
export function storedEvent(db: Db, event: MemoryEvent): MemoryEvent {
  const s = sealers.get(db);
  if (!s?.seal) return event;
  let out = event;
  if (event.item && isPerson(event.item.scope)) {
    const key = ensureDataKey(db, s.provider, event.item.scope, event.ts);
    out = {
      ...out,
      item: {
        ...event.item,
        content: sealedContent(key, event.item),
        [ITEM_MARK]: true,
      } as unknown as MemoryItem,
    };
  }
  // A finding's evidence only: a lint event with no head (a membership deny)
  // carries no evidence about content and is stored as written (E9.13-9).
  const head = event.op === "lint" ? lintHead(event.reason) : null;
  if (head !== null && isPerson(event.scope_to)) {
    const evidence = event.reason.slice(head.length);
    if (evidence !== "" && dataKeyState(db, event.scope_to).state !== "shredded") {
      const key = ensureDataKey(db, s.provider, event.scope_to, event.ts);
      out = {
        ...out,
        reason: `${head}${sealText(key, evidence, evidenceAad(event.scope_to, event.id))}`,
        [EVIDENCE_MARK]: true,
      } as MemoryEvent;
    }
  }
  return out;
}

/**
 * Makes `scope`'s data key at `at` if it has none, on a handle that seals:
 * the plane calls it before a store write of an item in a person scope, so a
 * sealing store's wrapper finds the key (sealForStore). Nothing otherwise.
 */
export function ensureScopeKey(db: Db, scope: string, at: string): void {
  const s = sealers.get(db);
  if (s?.seal && isPerson(scope)) ensureDataKey(db, s.provider, scope, at);
}

/**
 * The associated data of a store record's sealed content and label (GV9
 * review, round 3): a tag of its own, the scope, the item's id and its
 * version, so a labelled record's envelope opens under nothing else and an
 * unlabelled record's under nothing but contentAad.
 */
export function storeLabelAad(scope: string, itemId: string, version: number): Uint8Array {
  return utf8(`engram.store-label.v1\u0000${scope}\u0000${itemId}\u0000${version}`);
}

/** What a labelled store record's envelope holds besides its content (GV9 review, round 3). */
interface StoreLabel {
  content: MemoryItem["content"];
  schema_version: number;
  sensitivity?: MemoryItem["sensitivity"];
  category?: MemoryItem["category"];
}

/**
 * `item` as a sealing store keeps it: its content in a person scope sealed
 * under the scope's live data key, when `db` seals; otherwise `item`. A
 * labelled item's sensitivity and category are sealed with its content, in
 * one envelope under storeLabelAad, and its record names the lowest schema
 * version that holds what is left in clear (1), so neither the label nor the
 * version that would betray one is in the store's bytes (GV9 review, round
 * 3: a store keeps no index on the label, so the projection's reason for
 * leaving it unsealed in the log does not hold there). An unlabelled item's
 * record is as before, byte for byte. Throws DataKeyError when the scope has
 * no live key (the plane makes it before the store write: ensureScopeKey)
 * and DataKeyShreddedError when it was shredded.
 */
export function sealForStore(db: Db, item: MemoryItem): MemoryItem {
  const s = sealers.get(db);
  if (!s?.seal || !isPerson(item.scope)) return item;
  const key = openDataKey(db, s.provider, item.scope);
  if (!key)
    throw new DataKeyError(
      `${item.scope} has no data key yet; the plane makes it before a store write`,
    );
  const { sensitivity, category, ...bare } = item;
  if (sensitivity === undefined && category === undefined)
    return { ...item, content: sealedContent(key, item) } as MemoryItem;
  const label: StoreLabel = {
    content: item.content,
    schema_version: item.schema_version,
    ...(sensitivity === undefined ? {} : { sensitivity }),
    ...(category === undefined ? {} : { category }),
  };
  const text = sealText(
    key,
    JSON.stringify(label),
    storeLabelAad(item.scope, item.id, item.version),
  );
  return withText({ ...bare, schema_version: UNLABELLED_VERSION } as MemoryItem, text);
}

/**
 * A labelled store record opened (sealForStore): its content, label and
 * schema version back from the envelope; undefined when it is not one, its
 * key was shredded or it does not open. Never throws.
 */
function openStoreLabel(db: Db, item: MemoryItem): MemoryItem | undefined {
  const text = sealedContentText(item.content);
  const s = sealers.get(db);
  if (text === null || !s || !isPerson(item.scope)) return undefined;
  try {
    const plain = openText(
      db,
      s.provider,
      item.scope,
      text,
      storeLabelAad(item.scope, item.id, item.version),
    );
    if (plain === null) return undefined;
    const label = JSON.parse(plain) as StoreLabel;
    if (typeof label !== "object" || label === null || typeof label.schema_version !== "number")
      return undefined;
    const { sensitivity: _s, category: _c, ...bare } = item;
    return {
      ...bare,
      content: label.content,
      schema_version: label.schema_version,
      ...(label.sensitivity === undefined ? {} : { sensitivity: label.sensitivity }),
      ...(label.category === undefined ? {} : { category: label.category }),
    } as MemoryItem;
  } catch {
    return undefined;
  }
}

/**
 * The records a sealing store gave back sealed, per handle: what adoption
 * refuses as erased content (plane/write.ts). Keyed by scope, id and the
 * content as the store holds it, so a record whose plaintext merely begins
 * with the prefix, which the wrapper wrote sealed and opened, is not one.
 */
const unopened = new WeakMap<Db, Set<string>>();
const recordKey = (item: MemoryItem) =>
  `${item.scope}\u0000${item.id}\u0000${JSON.stringify(item.content)}`;

/**
 * A sealing store's record opened. Only a person scope's records are
 * opened, and only those whose content is in the sealed form, which the
 * wrapper writes every such record in; anything else is returned as the store
 * holds it. A record that does not open (its key shredded, the record moved
 * to another id, version or scope, or a file written by hand in the sealed
 * form) is returned as the store holds it and remembered, so adoption
 * refuses it as erased content and its plaintext, if any, reaches no one.
 */
export function openFromStore(db: Db, item: MemoryItem): MemoryItem {
  if (!isPerson(item?.scope) || sealedContentText(item.content) === null) return item;
  const r = openContent(db, item);
  if ("item" in r) return r.item;
  // Not an unlabelled record's envelope: a labelled one's, sealed with its
  // label (sealForStore), opens under its own associated data.
  if ("failed" in r) {
    const labelled = openStoreLabel(db, item);
    if (labelled) return labelled;
  }
  let set = unopened.get(db);
  if (!set) {
    set = new Set();
    unopened.set(db, set);
  }
  set.add(recordKey(item));
  return item;
}

/** Whether a sealing store gave `item` back sealed (openFromStore): adoption refuses it. */
export function unopenedRecord(db: Db, item: MemoryItem): boolean {
  return unopened.get(db)?.has(recordKey(item)) === true;
}

const SEALING_STORE = Symbol.for("engram.sealing-store");

/** Marks `adapter` as a store that keeps person-scope content sealed (an enumerable mark, so a spread copy keeps it). */
export function markSealingStore<T extends object>(adapter: T): T {
  Object.defineProperty(adapter, SEALING_STORE, { value: true, enumerable: true });
  return adapter;
}

/** Whether `adapter` keeps person-scope content sealed (markSealingStore). */
export function sealsStore(adapter: object): boolean {
  return (adapter as Record<symbol, unknown>)[SEALING_STORE] === true;
}

// Card TW40's review, finding F4: the words of a person's own consent
// opt-out (its topic and carve-outs, plane/consent.ts) are the person's
// content: what they asked not to be remembered. Under erasure.mode shred
// they are sealed under the person scope's data key, bound to the opt-out's
// id, so a copy of the row outlives no shred; otherwise they are stored as
// written, and the deletion report says what redaction cannot reach.

/** The associated data of a sealed opt-out field: a tag, the scope, the opt-out's id and the field. */
export function consentAad(scope: string, optOutId: string, field: string): Uint8Array {
  return utf8(`engram.consent.v1\u0000${scope}\u0000${optOutId}\u0000${field}`);
}

/**
 * `text` as a person scope's side table stores it: sealed under the scope's
 * live data key when `db` seals (making the key at `at` if the scope has
 * none), else `text`.
 */
export function sealField(
  db: Db,
  scope: string,
  at: string,
  text: string,
  aad: Uint8Array,
): string {
  const s = sealers.get(db);
  if (!s?.seal || !isPerson(scope)) return text;
  return sealText(ensureDataKey(db, s.provider, scope, at), text, aad);
}

/**
 * The plaintext of a side table's field: itself when not sealed; opened
 * under the scope's key otherwise, null when that key was shredded or the
 * handle has no key provider to open it with.
 */
export function openField(db: Db, scope: string, text: string, aad: Uint8Array): string | null {
  if (!isSealed(text)) return text;
  const provider = sealers.get(db)?.provider;
  if (provider === undefined) return null;
  return openText(db, provider, scope, text, aad);
}
