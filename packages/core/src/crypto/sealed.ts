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
// and openFromStore below. Explanation rows hold no content.
//
// Where it is opened. Every reader of a body in core parses it through
// openEvent or openItem (events.ts, items.ts and the plane's own queries), so
// the gate, the content guards, the lints, adoption and every read see
// plaintext, after the read matrix decides as before. The chain's verifier
// and the residue scan read the stored bytes as they are.
//
// The sealed form is a string, `engram:sealed:v1:<key version>:<envelope in
// base64url>` (seal.ts's envelope over the JSON of the content), so no item
// or event changes shape: a knowledge item's content becomes that string, a
// procedural item's becomes `{ body: <that string>, tools: [] }`.
//
// A handle seals only once useSealing names its key provider with sealing on
// (createPlane does so under shred; plane.ts). A handle with no provider
// reads bodies exactly as stored, which is today's behaviour for every log
// written without shred. Content under a shredded key opens to the
// redaction marker (ADR 0010's `[erased]`), as an erasure would have left it;
// one that does not authenticate is an error, never plaintext.
//
// Core draws no randomness and reads no clock: the seal is deterministic
// (seal.ts), every time comes from the event, and keys come from the
// injected provider.
import { InvalidCallError } from "../actor.ts";
import type { Db } from "../db/db.ts";
import { lintHead, REDACTED } from "../log/redact.ts";
import { type MemoryEvent, type MemoryItem, PersonScope, type Policy } from "../schema.ts";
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

/**
 * Names the key provider `db` opens sealed bodies with, and whether it seals
 * what it stores (`seal`, under erasure.mode shred). On SQLite, sealing also
 * turns on `secure_delete` for this connection, so the cells an erasure frees
 * are zeroed (defence in depth, ADR 0051 decision 9; never the guarantee).
 */
export function useSealing(db: Db, provider: KeyProvider, sealing: boolean): void {
  sealers.set(db, { provider, seal: sealing });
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
export function prepareSealing(deps: {
  db: Db;
  policy: Pick<Policy, "erasure">;
  keyProvider?: KeyProvider;
}): void {
  const shred = shredding(deps.policy);
  if (shred && !deps.keyProvider)
    throw new InvalidCallError(
      "erasure.mode shred needs a key provider (PlaneDeps.keyProvider, ADR 0051): a plane cannot seal a person scope's content without one",
    );
  if (deps.keyProvider) useSealing(deps.db, deps.keyProvider, shred);
}

/** The key provider `db` was given, if any. */
export function sealingProvider(db: Db): KeyProvider | undefined {
  return sealers.get(db)?.provider;
}

const isPerson = (scope: unknown): scope is string => PersonScope.safeParse(scope).success;

const utf8 = (s: string) => new TextEncoder().encode(s);

/** The associated data of an item's content: a tag, the scope and the item's id, NUL-separated. */
export function contentAad(scope: string, itemId: string): Uint8Array {
  return utf8(`engram.content.v1\u0000${scope}\u0000${itemId}`);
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
  let key: DataKey;
  try {
    key = openDataKeyVersion(db, provider, scope, version);
  } catch (e) {
    if (e instanceof DataKeyShreddedError) return null;
    throw e;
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
  const text = sealText(key, JSON.stringify(item.content), contentAad(item.scope, item.id));
  return item.class === "procedural" ? { body: text, tools: [] } : text;
}

/** What content under a shredded key opens to: what an erasure leaves (log/redact.ts). */
const erasedContent = (item: MemoryItem): MemoryItem["content"] =>
  item.class === "procedural" ? { body: REDACTED, tools: [] } : REDACTED;

/**
 * `item` with its content opened, when it is sealed and `db` holds a key
 * provider; otherwise `item` itself, with `shredded` set when its key was
 * shredded. `strict` (the log) throws when it does not open; lenient (a
 * store's record) gives the record back still sealed, which adoption refuses
 * as erased content.
 */
function openedItem(
  db: Db,
  item: MemoryItem,
  strict: boolean,
): { item: MemoryItem; shredded: boolean } {
  const text = sealedContentText(item?.content);
  const s = text === null ? undefined : sealers.get(db);
  if (text === null || !s) return { item, shredded: false };
  try {
    if (!isPerson(item.scope))
      throw new SealedContentError(`sealed content in ${item.scope}, which holds no data key`);
    const plain = openText(db, s.provider, item.scope, text, contentAad(item.scope, item.id));
    if (plain === null) return { item, shredded: true };
    return { item: { ...item, content: JSON.parse(plain) } as MemoryItem, shredded: false };
  } catch (e) {
    if (strict) throw e;
    return { item, shredded: false };
  }
}

/** A stored item opened for core's readers (see the header). */
export function openItem(db: Db, item: MemoryItem): MemoryItem {
  const r = openedItem(db, item, true);
  return r.shredded ? ({ ...item, content: erasedContent(item) } as MemoryItem) : r.item;
}

/** A stored event opened for core's readers: its item's content and its lint evidence. */
export function openEvent(db: Db, event: MemoryEvent): MemoryEvent {
  const s = sealers.get(db);
  if (!s) return event;
  let out = event;
  if (event.item) {
    const item = openItem(db, event.item);
    if (item !== event.item) out = { ...out, item };
  }
  if (event.op === "lint" && isPerson(event.scope_to) && typeof event.reason === "string") {
    const head = lintHead(event.reason) ?? "";
    const evidence = event.reason.slice(head.length);
    if (isSealed(evidence)) {
      const plain = openText(
        db,
        s.provider,
        event.scope_to,
        evidence,
        evidenceAad(event.scope_to, event.id),
      );
      out = { ...out, reason: `${head}${plain ?? REDACTED}` };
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
      item: { ...event.item, content: sealedContent(key, event.item) } as MemoryItem,
    };
  }
  if (event.op === "lint" && isPerson(event.scope_to) && typeof event.reason === "string") {
    const head = lintHead(event.reason) ?? "";
    const evidence = event.reason.slice(head.length);
    if (evidence !== "" && dataKeyState(db, event.scope_to).state !== "shredded") {
      const key = ensureDataKey(db, s.provider, event.scope_to, event.ts);
      out = {
        ...out,
        reason: `${head}${sealText(key, evidence, evidenceAad(event.scope_to, event.id))}`,
      };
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
 * `item` as a sealing store keeps it: its content in a person scope sealed
 * under the scope's live data key, when `db` seals; otherwise `item`. Throws
 * DataKeyError when the scope has no live key (the plane makes it before the
 * store write: ensureScopeKey) and DataKeyShreddedError when it was shredded.
 */
export function sealForStore(db: Db, item: MemoryItem): MemoryItem {
  const s = sealers.get(db);
  if (!s?.seal || !isPerson(item.scope)) return item;
  const key = openDataKey(db, s.provider, item.scope);
  if (!key)
    throw new DataKeyError(
      `${item.scope} has no data key yet; the plane makes it before a store write`,
    );
  return { ...item, content: sealedContent(key, item) } as MemoryItem;
}

/**
 * A sealing store's record opened: its content's plaintext, or the record
 * as the store holds it when it is not sealed, its key was shredded, or it
 * does not open (adoption then refuses it as erased content, plane/write.ts).
 */
export function openFromStore(db: Db, item: MemoryItem): MemoryItem {
  // Under a shredded key the record stays sealed: adoption must see that it
  // does not open, and it is not the plane's to turn into the marker.
  return openedItem(db, item, false).item;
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
