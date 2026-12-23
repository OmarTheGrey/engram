// The Mem0 adapter's sealing wrapper (card ERASE-RES, ADR 0051, decision 4,
// as card E9.13 built it for the files store; ../sealing.ts does the
// sealing). Under `erasure.mode: shred`, a person scope's content goes into
// Mem0 sealed under the scope's data key: the memory text Mem0 stores and
// embeds, and the item that rides in its metadata. So Mem0's own files (its
// SQLite vector store, the `_entities.db` beside it, and their free pages
// and journals) hold that content only as ciphertext, which stops opening
// once the offboarding shreds the key. A labelled item's sensitivity and
// category are sealed with its content (GV9 review, round 3). What the metadata
// keeps besides them (ids, scope, times, provenance ref and hash) is as before.
//
// Search. Mem0 would embed and rank ciphertext, so its own search is not
// used for a sealed store: the wrapper lists the scopes searched, opens each
// record and ranks it by the cosine similarity of the injected embedder's
// vectors of the query and of the opened memory text, with the top k and
// threshold the adapter was made with (Mem0's own defaults, 20 and 0.1,
// unless it was given others; best first, a tie keeping the listing's order;
// review finding ERASE-RES-4). The vectors are computed per search and never stored, so
// no embedding of the plaintext reaches Mem0's files. Mem0's keyword (BM25)
// and entity boosts do not apply to sealed content, and the cost of a search
// grows with the scopes' size, one embedding per record.
//
// An empty scope filter admits nothing, as the adapter's own search.
import type { Adapter, Db, MemoryItem } from "@engram/core";
import type { Embedder } from "../embedder.ts";
import { sealAdapter } from "../sealing.ts";
import { type Mem0Adapter, memoryText } from "./index.ts";

export interface SealedMem0Options {
  /** The embedding model the adapter was made with. */
  embedder: Embedder;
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
export function sealMem0Adapter(inner: Mem0Adapter, db: Db, options: SealedMem0Options): Adapter {
  const { embedder } = options;
  const topK = inner.searchTopK;
  const threshold = inner.searchThreshold;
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
