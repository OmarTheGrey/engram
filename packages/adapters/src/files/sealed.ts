// The files adapter's sealing wrapper (card E9.13, ADR 0051, decision 4):
// under `erasure.mode: shred`, a person scope's content goes into the folder
// sealed under the scope's data key, and comes out opened, so the Markdown
// files, and any copy of them (a backup, a synced folder, a file the
// erasure could not delete), hold ciphertext that stops opening once the
// offboarding shreds the key. A labelled item's sensitivity and category are
// sealed with its content (GV9 review, round 3). What the store keeps besides
// them (the frontmatter's ids, times, provenance ref and hash) is as before. The
// sealing itself is ../sealing.ts, shared with the Mem0 and Letta wrappers
// (card ERASE-RES).
//
// Search. The folder searches by the terms of the content's text
// (matchesFilesQuery), which ciphertext would never match, so the wrapper
// lists the scopes searched in the folder's own order (the empty query
// matches every item) and matches each opened item with the same rule.
import type { Adapter, Db } from "@engram/core";
import { sealAdapter } from "../sealing.ts";
import { matchesFilesQuery } from "./index.ts";

/** `inner` (a files adapter) with person-scope content sealed under the keys of `db`'s plane. */
export function sealFilesAdapter(inner: Adapter, db: Db): Adapter {
  const search = inner.search?.bind(inner);
  return sealAdapter(
    inner,
    db,
    search
      ? async (query, scopeFilter, opened) =>
          (await search("", scopeFilter)).map(opened).filter((i) => matchesFilesQuery(i, query))
      : undefined,
  );
}
