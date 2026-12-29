// The Adapter contract (ADR 0013, docs/architecture.md "Interfaces"). The
// plane owns the metadata; the store owns the bytes. Only the plane calls an
// adapter (AGENTS.md rule 2), and a store's special needs stay behind this
// contract rather than branching in packages/core. It lives in core because
// the Plane calls it; packages/adapters implements it and re-exports it.
import { createHash } from "node:crypto";
import { canonicalJson } from "./model.ts";
import type { MemoryItem } from "./schema.ts";

/** Where an item's bytes live. Opaque to the plane: it stores and returns refs, never builds them. */
export interface StoreRef {
  adapter: string;
  key: string;
}

/** What the store does natively, so the plane uses it instead of duplicating it. */
export interface Capabilities {
  native_validity: boolean;
  native_history: boolean;
  native_search: boolean;
  native_graph: boolean;
  /**
   * `deleteIf` compares and removes in one step against every writer the
   * store serialises (card CDEL, ADR 0059): its own lock, the lock a co-writer
   * shares, or an atomic rename of the record aside. False when the store
   * offers no conditional delete, or offers one only as a compare and then a
   * delete with a window between them (Mem0, which has no conditional delete
   * of its own): a writer that changes the record inside that window loses
   * its change. Adoption's purge uses `deleteIf` either way.
   */
  atomic_conditional_delete: boolean;
}

/**
 * What a conditional delete did (Adapter.deleteIf): removed the record,
 * found a record under the ref that is not the expected one and kept it, or
 * found no record there.
 */
export type ConditionalDeleteOutcome = "deleted" | "changed" | "absent";

/**
 * The digest a conditional delete compares (card CDEL, ADR 0059): sha256 over
 * the canonical JSON (keys sorted at every depth) of the item as the
 * adapter's `read` returns it, store_ref included. Defined once, here, so the
 * plane and every adapter compute it alike; it hashes the item, never the
 * store's bytes, so two encodings of one item are one record to it.
 */
export function recordDigest(item: MemoryItem): string {
  return `sha256:${createHash("sha256").update(canonicalJson(item)).digest("hex")}`;
}

export interface Adapter {
  /** Matches `StoreRef.adapter` on every ref this adapter returns. */
  readonly name: string;
  readonly capabilities: Capabilities;
  /** Stores the item; writing the same item id again replaces it under the same ref. */
  write(item: MemoryItem): Promise<StoreRef>;
  /** The stored item with `store_ref` set, or undefined if the key is unknown. Throws on another adapter's ref. */
  read(ref: StoreRef): Promise<MemoryItem | undefined>;
  /**
   * Removes the item; deleting an unknown or already deleted ref is not an
   * error. A store that will never let the plane delete this item (a record
   * it did not write, such as a file the person keeps by hand) throws a
   * NotDeletableError; any other error is taken as transient.
   */
  delete(ref: StoreRef): Promise<void>;
  /**
   * Removes the record under `ref` only while it is still the record whose
   * `recordDigest` is `expected`, as `read` would return it now (card CDEL,
   * ADR 0059). "changed": the ref holds another record when the call returns
   * (the expected one kept, or removed while a newer one was written there);
   * "absent": there was none. The digest compared is of the record as `list`
   * returns it too: a store whose `list` and `read` give one record
   * differently never matches (the purge records that once).
   * Refuses a foreign ref, and throws a NotDeletableError where `delete`
   * would, both before comparing. `capabilities.atomic_conditional_delete`
   * says whether the compare and the removal are one step. A wrapper that
   * changes `delete` (a fault double, a sealing wrapper) must change
   * `deleteIf` alike, or drop it, or it bypasses its own change.
   */
  deleteIf?(ref: StoreRef, expected: string): Promise<ConditionalDeleteOutcome>;
  /** Every item stored in exactly this scope. */
  list(scope: string): Promise<MemoryItem[]>;
  /** Items matching `query`, never outside `scopeFilter`. */
  search?(query: string, scopeFilter: readonly string[]): Promise<MemoryItem[]>;
  /** Every distinct version written under `ref`, oldest first; rewriting identical content adds none. */
  history?(ref: StoreRef): Promise<MemoryItem[]>;
  /**
   * The entries the latest `list` or `search` skipped because the store
   * cannot read them, by key (a file whose frontmatter no longer parses).
   * Adoption names the reason when it retires what the plane held there.
   */
  diagnostics?(): StoreDiagnostic[];
  /**
   * The fields of an item the latest `list` returned that the store derived
   * from its own bookkeeping rather than stored with the item, such as a
   * file's modification time standing in for `valid_from`. Adoption ignores
   * them when it decides whether the store's item changed, so touching a
   * file is not a new version (ADR 0013 amendments, round 2).
   */
  derivedFields?(item: MemoryItem): readonly (keyof MemoryItem)[];
  /**
   * What the store holds now, told without reading its records (card GV59d3,
   * ADR 0077): every unit `list` would read, in `list`'s order, each with a
   * stamp that changes when its records may have. Undefined, now or as a
   * method, from a store that cannot say or was not asked to: the plane then
   * lists it whole, as before. A caller that asks while another survey runs
   * is answered by one that began after it asked. A wrapper that changes
   * `list` changes this alike, or drops it.
   */
  survey?(): Promise<StoreSurvey | undefined>;
  /**
   * `search`'s own rule over one record's content (card GV59d3): with
   * `survey`, `search(query, scopes)` is every record of those scopes this
   * accepts, in the survey's order. It reads nothing but its arguments.
   */
  matches?(content: MemoryItem["content"], query: string): boolean;
}

/**
 * The smallest part of a store it can stamp by itself, such as a file: it
 * holds no record, one, or many (the MCP memory file is one unit).
 */
export interface StoreUnit {
  /** Names the unit in this store, once. Opaque to the plane, which keeps it only as a keyed digest. */
  key: string;
  /**
   * Equal to an earlier stamp of the unit only when, as far as the store can
   * tell, its records are the ones they were (ADR 0077 names what a file
   * system cannot tell). Null: in doubt, so the unit is read. It holds
   * nothing a person wrote.
   */
  stamp: string | null;
}

/** A unit read whole: its records, and the stamp they are good for (null: read it again next time). */
export interface StoreUnitRead extends StoreUnit {
  items: readonly MemoryItem[];
}

/** What `Adapter.survey` answers. */
export interface StoreSurvey {
  /**
   * What the records depend on besides the stamps: the store's canonical
   * place, this machine, the adapter's options and the version of its reader.
   * Two surveys with another basis share no stamp. The plane keeps a keyed
   * digest of it only.
   */
  readonly basis: string;
  readonly units: readonly StoreUnit[];
  /**
   * The stamps are made from the units' own bytes: equal stamps are equal
   * records, with nothing a stamp could miss, so no unit is read again to
   * check it. Such a stamp would let its reader confirm a guess at what a unit
   * holds, so the plane keeps a keyed digest of it.
   */
  readonly certain?: true;
  /**
   * The records of the units under `keys`, of every scope, read now, in the
   * order asked for; a unit gone since is left out. A unit the store cannot
   * read has no records and no stamp, and `diagnostics` says why, as the
   * adapter's own `diagnostics` does after a `list`; given with the answer,
   * so another reader's call never changes what this one is told.
   */
  read(keys: readonly string[]): Promise<{
    units: readonly StoreUnitRead[];
    diagnostics: readonly StoreDiagnostic[];
  }>;
}

/** An entry the store skipped, by key, and why. */
export interface StoreDiagnostic {
  key: string;
  reason: string;
}

/**
 * The store refuses the plane's delete of this record on every attempt, not
 * just now: it holds a record the plane may read but not remove (the files
 * adapter's ReadOnlyItemError, a memory file Engram did not write). Erasure
 * (offboarding) still removes the item from the projection and the log and
 * reports the ref as left in the store for the person to delete; a transient
 * error keeps the item back until a rerun (ADR 0010, review of PR #41).
 */
export class NotDeletableError extends Error {
  /** Marks the refusal as permanent even across module copies, where instanceof fails. */
  readonly notDeletable = true as const;
}

/** Whether `e` is a permanent delete refusal (NotDeletableError). */
export function isNotDeletable(e: unknown): boolean {
  return (
    e instanceof NotDeletableError ||
    (typeof e === "object" && e !== null && (e as { notDeletable?: unknown }).notDeletable === true)
  );
}

export class ForeignRefError extends Error {
  constructor(adapter: string, ref: StoreRef) {
    super(`adapter ${adapter} cannot resolve a ref from adapter ${ref.adapter}`);
  }
}
