// The files adapter's sealing wrapper (card E9.13, ADR 0051, decision 4):
// under `erasure.mode: shred`, a person scope's content goes into the folder
// sealed under the scope's data key, and comes out opened, so the Markdown
// files, and any copy of them (a backup, a synced folder, a file the
// erasure could not delete), hold ciphertext that stops opening once the
// offboarding shreds the key. What the store keeps besides the content (the
// frontmatter's ids, times, provenance ref and hash) is as before.
//
// The wrapper does no cryptography of its own: core seals and opens
// (crypto/sealed.ts, sealForStore and openFromStore) with the key provider
// the plane's handle `db` was given, and seals only when that handle seals
// (createPlane under shred). The plane makes the scope's key before it
// writes to the store, so a write here never makes one. A record whose
// content does not open (its key shredded, or the record moved to another
// id or scope) is returned still sealed: the plane's adoption refuses it as
// erased content (engram/adopt/sealed), and its plaintext reaches no one.
//
// Search. The folder searches by the terms of the content's text
// (matchesFilesQuery), which ciphertext would never match, so the wrapper
// lists the scopes searched in the folder's own order (the empty query
// matches every item) and matches each opened item with the same rule.
//
// Only the files adapter is wrapped: the guarantee is stated per store.
// Mem0 and Letta keep copies of their own (Mem0's extracted facts and
// embeddings, Letta's git history), which a wrapper over their adapter
// would not reach, and the offboarding report says so for any store the
// plane writes unsealed.
import {
  type Adapter,
  type Db,
  type MemoryItem,
  markSealingStore,
  openFromStore,
  sealForStore,
} from "@engram/core";
import { matchesFilesQuery } from "./index.ts";

/** `inner` (a files adapter) with person-scope content sealed under the keys of `db`'s plane. */
export function sealFilesAdapter(inner: Adapter, db: Db): Adapter {
  const opened = (item: MemoryItem) => openFromStore(db, item);
  const search = inner.search?.bind(inner);
  const history = inner.history?.bind(inner);
  const diagnostics = inner.diagnostics?.bind(inner);
  const derivedFields = inner.derivedFields?.bind(inner);
  const adapter: Adapter = {
    name: inner.name,
    capabilities: inner.capabilities,
    write: (item) => inner.write(sealForStore(db, item)),
    read: async (ref) => {
      const record = await inner.read(ref);
      return record === undefined ? undefined : opened(record);
    },
    delete: (ref) => inner.delete(ref),
    list: async (scope) => (await inner.list(scope)).map(opened),
    ...(search
      ? {
          search: async (query: string, scopeFilter: readonly string[]) =>
            (await search("", scopeFilter)).map(opened).filter((i) => matchesFilesQuery(i, query)),
        }
      : {}),
    ...(history
      ? {
          history: async (ref: MemoryItem["store_ref"] & object) =>
            (await history(ref)).map(opened),
        }
      : {}),
    ...(diagnostics ? { diagnostics } : {}),
    ...(derivedFields ? { derivedFields } : {}),
  };
  return markSealingStore(adapter);
}
