// The Mem0 adapter's sealing wrapper (card ERASE-RES, ADR 0051, decision 4,
// as card E9.13 built it for the files store; ../sealing.ts does the
// sealing). Under `erasure.mode: shred`, a person scope's content goes into
// Mem0 sealed under the scope's data key: the memory text Mem0 stores and
// embeds, and the item that rides in its metadata. So Mem0's own files (its
// SQLite vector store, the `_entities.db` beside it, and their free pages
// and journals) hold that content only as ciphertext, which stops opening
// once the offboarding shreds the key. What the metadata keeps besides the
// content (ids, scope, times, provenance ref and hash) is as before.
//
// Search. Mem0 would embed and rank ciphertext, so its own search is not
// used for a sealed store: the wrapper lists the scopes searched, opens each
// record and ranks it by the cosine similarity of the injected embedder's
// vectors of the query and of the opened memory text, keeping Mem0's own
// defaults (at least 0.1, at most 20 items, best first; a tie keeps the
// listing's order). The vectors are computed per search and never stored, so
// no embedding of the plaintext reaches Mem0's files. Mem0's keyword (BM25)
// and entity boosts do not apply to sealed content, and the cost of a search
// grows with the scopes' size, one embedding per record.
//
// An empty scope filter admits nothing, as the adapter's own search.
import type { Adapter, Db, MemoryItem } from "@engram/core";
import type { Embedder } from "../embedder.ts";
import { sealAdapter } from "../sealing.ts";
import { memoryText } from "./index.ts";

export interface SealedMem0Options {
  /** The embedding model the adapter was made with. */
  embedder: Embedder;
  /** Most items a search returns. Default 20, as the adapter's. */
  searchTopK?: number;
  /** Lowest cosine similarity a search keeps, 0 to 1. Default 0.1, as the adapter's. */
  searchThreshold?: number;
}

const cosine = (a: readonly number[], b: readonly number[]): number => {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as number;
    const y = b[i] as number;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na === 0 || nb === 0 ? 0 : dot / (Math.sqrt(na) * Math.sqrt(nb));
};

/** `inner` (a Mem0 adapter) with person-scope content sealed under the keys of `db`'s plane. */
export function sealMem0Adapter(inner: Adapter, db: Db, options: SealedMem0Options): Adapter {
  const { embedder } = options;
  const topK = options.searchTopK ?? 20;
  const threshold = options.searchThreshold ?? 0.1;
  return sealAdapter(inner, db, async (query, scopeFilter, opened) => {
    const scopes = [...new Set(scopeFilter)];
    if (scopes.length === 0) return [];
    const items: MemoryItem[] = [];
    for (const scope of scopes) items.push(...(await inner.list(scope)).map(opened));
    if (items.length === 0) return [];
    const [q, vectors] = await Promise.all([
      embedder.embed(query),
      embedder.embedBatch(items.map(memoryText)),
    ]);
    return items
      .map((item, i) => ({ item, i, score: cosine(q, vectors[i] ?? []) }))
      .filter((s) => s.score >= threshold)
      .sort((a, b) => b.score - a.score || a.i - b.i)
      .slice(0, topK)
      .map((s) => s.item);
  });
}
