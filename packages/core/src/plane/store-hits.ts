// The store's own search, answered without reading the store again (card
// GV59d3, ADR 0077). A read over the files, Letta or MCP memory store matched
// its text by reading and parsing every file, moments after the adoption
// before it had done the same. The adapter gives its rule apart
// (Adapter.matches), and the pass over the store says of each record whether
// the plane holds the same words; so the rule runs over the plane's copy of
// those, and over the store's own record of any other: one the plane refused,
// or one changed since. The hits, and their order, are the ones the search
// gives (test/property/store-pass.test.ts).
//
// Work and what it tells. Only a record whose item the reader reaches by its
// own scopes is matched: any other was dropped after the search before, and is
// now never looked at, so what a reader may not see adds nothing here.
import type { PlaneDeps } from "../plane.ts";
import type { Reach } from "../projection-seam.ts";
import type { MemoryItem } from "../schema.ts";
import { logHead } from "./commit.ts";
import { DEFAULT_CHECKUP, passOver, type StoreView } from "./store-marks.ts";

/** One hit: what the store holds under the id, as far as a match needs it. */
export type StoreHit = Pick<MemoryItem, "id" | "content">;

/**
 * What `adapter.search(query, scopes)` finds among `inScope`, the items the
 * reader reaches in those scopes, in its order. `view` is the store as the
 * adoption before this read found it; without one, or with another store's,
 * the store is looked at here, at `at`, and what it learned is kept for the
 * next search (with no `at`, nothing is). A store that offers no marks is
 * searched.
 */
export async function storeHits(
  deps: PlaneDeps,
  reach: Reach,
  scopes: readonly string[],
  inScope: ReadonlySet<string>,
  query: string,
  view: StoreView | undefined,
  at: string | undefined,
): Promise<readonly StoreHit[]> {
  const { adapter } = deps;
  if (scopes.length === 0) return [];
  const { matches } = adapter;
  let seen = view?.adapter === adapter ? view : undefined;
  if (seen === undefined && matches !== undefined && adapter.survey !== undefined) {
    const pass = await passOver(
      deps,
      logHead(deps.db),
      at === undefined ? undefined : { at, check: DEFAULT_CHECKUP },
    );
    seen = pass?.view();
    await pass?.finish(() => false, true);
  }
  if (matches === undefined || seen === undefined)
    return (await adapter.search?.(query, [...scopes])) ?? [];
  const records = [...seen.records()].filter((r) => inScope.has(r.id));
  const apart = [...new Set(records.flatMap((r) => (r.unread === undefined ? [] : [r.unread])))];
  const read = new Map<string, MemoryItem>();
  for (const u of apart.length === 0 ? [] : await seen.read(apart))
    for (const i of u.items) if (!read.has(i.id)) read.set(i.id, i);
  const own = reach.contents(
    records.flatMap((r) => (r.item === undefined && r.unread === undefined ? [r.id] : [])),
  );
  const out: StoreHit[] = [];
  for (const r of records) {
    const item = r.item ?? (r.unread === undefined ? undefined : read.get(r.id));
    if (item !== undefined) {
      if (scopes.includes(item.scope) && matches(item.content, query)) out.push(item);
      continue;
    }
    const content = own.get(r.id);
    if (r.unread === undefined && content !== undefined && matches(content, query))
      out.push({ id: r.id, content });
  }
  return out;
}
