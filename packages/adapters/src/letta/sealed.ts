// The Letta adapter's sealing wrapper (card ERASE-RES, ADR 0051, decision 4,
// as card E9.13 built it for the files store; ../sealing.ts does the
// sealing). Under `erasure.mode: shred`, a person scope's content goes into
// the MemFS repository sealed under the scope's data key: the item file's
// body, its frontmatter's `description` and its line in engram/MEMORY.md
// (both made from the content's first line, so from the sealed string), and
// so every blob and commit git keeps of it. Once the offboarding shreds the
// key, every version in the repository's history, reachable or not, and in
// any clone of it, no longer opens. The commit messages name an item's id,
// class, scope and version, never its content, as before. A labelled item's
// sensitivity and category are sealed with its content (GV9 review, round 3).
// What the item file keeps besides them (ids, times, provenance ref and hash)
// is as before, in clear in every version git keeps.
//
// Letta's agent reads the files of the repository, so a sealed person scope
// is ciphertext to it: only the plane reads it.
//
// Search. The adapter matches every term of the query over the content's
// text (matchesLettaQuery), which ciphertext would never match, so the
// wrapper takes every record of the scopes searched (the empty query) and
// matches each opened item with the same rule. History is the adapter's
// own, each version opened under its own version's associated data.
import type { Adapter, Db } from "@engram/core";
import { sealAdapter } from "../sealing.ts";
import { matchesLettaQuery } from "./index.ts";

/** `inner` (a Letta adapter) with person-scope content sealed under the keys of `db`'s plane. */
export function sealLettaAdapter(inner: Adapter, db: Db): Adapter {
  const search = inner.search?.bind(inner);
  return sealAdapter(
    inner,
    db,
    search
      ? async (query, scopeFilter, opened) =>
          (await search("", scopeFilter)).map(opened).filter((i) => matchesLettaQuery(i, query))
      : undefined,
  );
}
