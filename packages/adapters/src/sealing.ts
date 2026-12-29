// What every sealing wrapper does (cards E9.13 and ERASE-RES, ADR 0051,
// decision 4): under `erasure.mode: shred`, a person scope's content goes
// into the store sealed under the scope's data key, and comes out opened,
// so the store's own bytes (its files, a database's pages, a git history)
// and any copy of them hold ciphertext that stops opening once the
// offboarding shreds the key. A labelled item's sensitivity and category are
// sealed with its content in one envelope, and its record names schema
// version 1 (sealForStore; GV9 review, round 3), since a store keeps no index
// on the label. What the store keeps besides them (an item's ids, times,
// provenance ref and hash) is as before.
//
// A wrapper does no cryptography of its own: core seals and opens
// (crypto/sealed.ts, sealForStore and openFromStore) with the key provider
// the plane's handle `db` was given, and seals only when that handle seals
// (createPlane under shred). The plane makes the scope's key before it
// writes to the store, so a write here never makes one. A record whose
// content does not open (its key shredded, or the record moved to another
// id or scope) is returned still sealed: the plane's adoption refuses it as
// erased content, and deletes it when it lies under an erased id, and its
// plaintext reaches no one.
//
// Search. A store searches what it holds, which is ciphertext, so each
// wrapper says how it searches opened content (`search` below): the files
// and Letta stores match terms over every record of the scopes searched,
// by their own rule; Mem0 ranks them by the injected embedder.
//
// Conditional delete (card CDEL, ADR 0059). The plane's expected digest is of
// the opened record, as the wrapper's read and list return it. The wrapper
// reads the sealed record, checks that it opens to the expected one, and
// passes the inner store's conditional delete the digest of the sealed
// record, so the inner store's compare, atomic where the inner store's is,
// judges the sealed bytes. Core's seal is deterministic (crypto/seal.ts, a
// synthetic IV over the key, the plaintext and its associated data): the
// same item rewritten under the same key seals to the same bytes and is the
// same record; any other rewrite, or one under another key version, seals to
// other bytes and is refused. The capability is the inner store's.
//
// A sealed store is readable only through the plane: another client of the
// store (Claude Code over the files folder, Letta's agent over its MemFS
// repository, Mem0's own search) sees ciphertext in a person scope.
import {
  type Adapter,
  type Db,
  type MemoryItem,
  markSealingStore,
  openFromStore,
  recordDigest,
  type StoreRef,
  sealForStore,
  unopenedRecord,
} from "@engram/core";

/** How a sealing wrapper searches: `opened` opens one of the store's records. */
export type SealedSearch = (
  query: string,
  scopeFilter: readonly string[],
  opened: (item: MemoryItem) => MemoryItem,
) => Promise<MemoryItem[]>;

/** `inner` with person-scope content sealed under the keys of `db`'s plane; `search`, when given, is its search. */
export function sealAdapter(inner: Adapter, db: Db, search?: SealedSearch): Adapter {
  const opened = (item: MemoryItem) => openFromStore(db, item);
  const history = inner.history?.bind(inner);
  const diagnostics = inner.diagnostics?.bind(inner);
  const derivedFields = inner.derivedFields?.bind(inner);
  const deleteIf = inner.deleteIf?.bind(inner);
  const survey = inner.survey?.bind(inner);
  const matches = inner.matches?.bind(inner);
  const adapter: Adapter = {
    name: inner.name,
    capabilities: inner.capabilities,
    write: (item) => inner.write(sealForStore(db, item)),
    read: async (ref) => {
      const record = await inner.read(ref);
      return record === undefined ? undefined : opened(record);
    },
    delete: (ref) => inner.delete(ref),
    ...(deleteIf
      ? {
          deleteIf: async (ref: StoreRef, expected: string) => {
            const record = await inner.read(ref);
            if (record === undefined) return "absent";
            if (recordDigest(opened(record)) !== expected) return "changed";
            return deleteIf(ref, recordDigest(record));
          },
        }
      : {}),
    list: async (scope) => (await inner.list(scope)).map(opened),
    ...(search
      ? {
          search: (query: string, scopeFilter: readonly string[]) =>
            search(query, scopeFilter, opened),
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
    // Card GV59d3: the inner store's own survey, its stamps of the sealed
    // files, each record it reads opened. A record that does not open is
    // returned sealed, as `list` returns it, and with no stamp: what opens
    // turns on a key, which no stamp tells.
    ...(survey
      ? {
          survey: async () => {
            const s = await survey();
            if (s === undefined) return undefined;
            return {
              basis: s.basis,
              units: s.units,
              read: async (keys: readonly string[]) => {
                const { units, diagnostics } = await s.read(keys);
                return {
                  diagnostics,
                  units: units.map((u) => {
                    const items = u.items.map(opened);
                    const doubt = items.some((i) => unopenedRecord(db, i));
                    return { ...u, items, ...(doubt ? { stamp: null } : {}) };
                  }),
                };
              },
            };
          },
        }
      : {}),
    // By the opened content, as each wrapper's search matches it.
    ...(matches ? { matches } : {}),
  };
  return markSealingStore(adapter);
}
