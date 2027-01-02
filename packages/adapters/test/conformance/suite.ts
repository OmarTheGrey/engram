// The Adapter conformance suite (ADR 0013, testing layer 4). Every adapter is
// one entry in `registry.ts`, and `conformance.test.ts` runs
// `conformance(name, factory)` over each entry; the contract is the same for
// every store, and a failing case is never marked adapter-specific (AGENTS.md,
// "What not to do"). The corpus is the committed fixture
// fixtures/stores/conformance-corpus.json.
//
// The cases are plain data (`CASES`), so `meta.test.ts` can run them on
// deliberately broken adapters and require each to fail the cases it names.
//
// Every item an adapter returns, from read, list, search or history, is
// compared whole with what was written (plus the store_ref the write
// returned): a store that drops, nulls, truncates or re-encodes any field
// fails. Optional methods (search, history) are tested when the adapter has
// them; a capability flag that claims native search or history requires the
// method. The capability-honesty cases (card A5) hold each flag to what it
// promises: a store claiming native validity keeps every window it is given,
// hides nothing for being outside it and derives none of it, and a claim of
// native graph is refused while the contract has no method to show a graph.
// A store that says what changed in it (card GV59d3, ADR 0077, `survey`) says
// of its units exactly what `list` does of its records, in the same order, and
// its stamps move with every change; `matches` is its search's own rule.
// The conditional delete (card CDEL, ADR 0059) removes a record only while it
// is the expected one, by the digest of the item as read or listed, and never
// loses a version written while it runs.
import { readFileSync } from "node:fs";
import { MemoryItem, recordDigest } from "@engram/core";
import { beforeAll, describe, expect, test } from "vitest";
import type { Adapter, Capabilities, StoreRef } from "../../src/contract.ts";

/**
 * The fixture corpus (fixtures/stores/conformance-corpus.json): a base item,
 * the items written for round trips, scope filtering and recall (each a patch
 * over the base), and the search cases with their expected ids. Synthetic
 * content only.
 */
interface Corpus {
  base: unknown;
  items: Record<string, unknown>[];
  cases: {
    list_scope: { scope: string; expected_ids: string[] };
    scope_filter: { query: string; scopes: string[] };
    unique_phrase: { query: string; scopes: string[]; expected_id: string };
    non_active: { query: string; scopes: string[]; expected_id: string }[];
    lexical_recall: { query: string; scopes: string[]; expected_ids: string[] };
  };
}

const CORPUS_PATH = new URL("../../../../fixtures/stores/conformance-corpus.json", import.meta.url);
const RAW = JSON.parse(readFileSync(CORPUS_PATH, "utf8")) as Corpus;

/** A corpus patch as an item: `label` and `content_repeat` are fixture keys, not item fields. */
function fixtureItem(patch: Record<string, unknown>): { label: string; item: MemoryItem } {
  const { label, content_repeat: repeat, ...fields } = patch;
  const content = isRepeat(repeat) ? repeat.text.repeat(repeat.times) : undefined;
  const item = MemoryItem.parse({
    ...(RAW.base as object),
    ...fields,
    ...(content === undefined ? {} : { content }),
  });
  return { label: String(label), item };
}
const isRepeat = (v: unknown): v is { text: string; times: number } =>
  typeof v === "object" && v !== null && "text" in v && "times" in v;

/** Every fixture item is parsed by the core schema, so the corpus cannot drift from it. */
const BASE = MemoryItem.parse(RAW.base) as Extract<MemoryItem, { class: "episodic" | "semantic" }>;
const LABELLED = RAW.items.map(fixtureItem);
const CORPUS: MemoryItem[] = LABELLED.map((l) => l.item);
const CASES_DATA = RAW.cases;
const SCOPES = [...new Set(CORPUS.map((i) => i.scope))].sort();

const stored = (item: MemoryItem, ref: StoreRef): MemoryItem => ({ ...item, store_ref: ref });
const byId = (a: MemoryItem, b: MemoryItem) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Writes the whole corpus and returns each item as the adapter must give it back, by id. */
async function writeCorpus(adapter: Adapter): Promise<Written> {
  const written: Written = new Map();
  for (const item of CORPUS) written.set(item.id, stored(item, await adapter.write(item)));
  return written;
}

/** Writes the whole corpus at once, no write waiting for another, and returns the same. */
async function writeAtOnce(adapter: Adapter): Promise<Written> {
  const refs = await Promise.all(CORPUS.map((i) => adapter.write(i)));
  return new Map(CORPUS.map((item, n) => [item.id, stored(item, refs[n] as StoreRef)]));
}

/** Every hit must be exactly an item the corpus wrote, store_ref included. */
function expectWritten(hits: MemoryItem[], written: Map<string, MemoryItem>) {
  for (const hit of hits) expect(hit).toEqual(written.get(hit.id));
}

/** A call on a foreign ref must reject, never throw before returning a promise. */
async function expectRejected(call: () => Promise<unknown>) {
  let pending: Promise<unknown> | undefined;
  expect(() => {
    pending = call();
  }).not.toThrow();
  await expect(pending).rejects.toThrow();
}

const foreign = (adapter: Adapter, ref: StoreRef): StoreRef => ({
  ...ref,
  adapter: `${adapter.name}-other`,
});

/** What a store says of itself, every unit read (card GV59d3). */
async function surveyed(adapter: Adapter) {
  const s = await adapter.survey?.();
  if (s === undefined) throw new Error("the store offers a survey and gives none");
  const read = await s.read(s.units.map((u) => u.key));
  return { ...s, read, items: read.units.flatMap((u) => u.items) };
}

/** The corpus as a store holds it: each item as the adapter must give it back, by id. */
export type Written = Map<string, MemoryItem>;

/**
 * A fresh, empty store for each case. A store whose every write is slow may
 * also give one that holds the corpus already (card GV59t): `holding` writes it
 * once, by `write` through an adapter of its own.
 */
export interface Factory {
  (): Adapter | Promise<Adapter>;
  holding?: (write: Write) => Promise<Held>;
}
type Write = (adapter: Adapter) => Promise<Written>;
/** A store that holds the corpus: the adapter that wrote it, what it wrote, and a copy with an adapter opened on it. */
export interface Held {
  adapter: Adapter;
  written: Written;
  copy(): Promise<Adapter>;
}

/**
 * One conformance case: a group, a name, the optional method it needs, the
 * capability it holds the adapter to (it runs only on an adapter that claims
 * it), and its body.
 */
export interface ConformanceCase {
  group: string;
  name: string;
  needs?: "search" | "history" | "deleteIf" | "survey";
  claims?: keyof Capabilities;
  /**
   * Its store holds the corpus when it runs; `written` is what was written.
   * "itself": `adapter` is the one that wrote it, item after item. "at once":
   * the one that wrote every item at once. Both cases only read.
   */
  holds?: true | "itself" | "at once";
  run(adapter: Adapter, written: Written): Promise<void> | void;
}

/** A validity window closed long before any clock this suite runs on, and one not yet open. */
const PAST = { valid_from: "2001-01-01T00:00:00Z", valid_to: "2002-01-01T00:00:00Z" };
const FUTURE = { valid_from: "2999-01-01T00:00:00Z", valid_to: null };
/** The base item with an open window, then with that window closed (an invalidation). */
const OPEN: MemoryItem = { ...BASE, valid_to: null };
const CLOSED: MemoryItem = { ...BASE, valid_to: "2026-11-01T00:00:00Z" };
/** Two items outside their windows at any time this suite runs, found by one phrase. */
const OUTSIDE: MemoryItem[] = [
  {
    ...BASE,
    id: "01920000-0000-7000-8000-0000000a5001",
    content: "Windowed policy, long closed.",
    ...PAST,
  },
  {
    ...BASE,
    id: "01920000-0000-7000-8000-0000000a5002",
    content: "Windowed policy, not yet open.",
    ...FUTURE,
  },
];

export const CASES: ConformanceCase[] = [
  ...LABELLED.map(
    ({ label, item }): ConformanceCase => ({
      group: "write and read",
      name: `round-trips every field of ${label}`,
      async run(adapter) {
        const ref = await adapter.write(item);
        expect(await adapter.read(ref)).toEqual(stored(item, ref));
      },
    }),
  ),
  {
    group: "write and read",
    name: "write is idempotent per item id: same ref, one item",
    async run(adapter) {
      const first = await adapter.write(BASE);
      const second = await adapter.write(BASE);
      expect(second).toEqual(first);
      expect(await adapter.list(BASE.scope)).toEqual([stored(BASE, first)]);
    },
  },
  {
    group: "write and read",
    name: "concurrent writes of one item id leave one item under one ref",
    async run(adapter) {
      const refs = await Promise.all([1, 2, 3, 4].map(() => adapter.write(BASE)));
      for (const ref of refs) expect(ref).toEqual(refs[0]);
      expect(await adapter.list(BASE.scope)).toEqual([stored(BASE, refs[0] as StoreRef)]);
    },
  },
  {
    group: "write and read",
    name: "concurrent writes of different ids each keep their own item",
    holds: "at once",
    async run(adapter, written) {
      expect(written.size).toBe(CORPUS.length);
      for (const item of written.values())
        expect(await adapter.read(item.store_ref as StoreRef)).toEqual(item);
    },
  },
  {
    group: "write and read",
    name: "a later write under the same id replaces the whole item read back",
    async run(adapter) {
      const ref = await adapter.write(BASE);
      const next: MemoryItem = {
        ...BASE,
        version: 2,
        content: "Deploys moved to Wednesdays.",
        confidence: 0.7,
        grants: [],
        valid_to: null,
        ttl: null,
      };
      expect(await adapter.write(next)).toEqual(ref);
      expect(await adapter.read(ref)).toEqual(stored(next, ref));
      expect(await adapter.list(BASE.scope)).toEqual([stored(next, ref)]);
    },
  },
  {
    group: "write and read",
    name: "a rewrite that changes only the status is stored",
    async run(adapter) {
      const ref = await adapter.write(BASE);
      const retired: MemoryItem = { ...BASE, status: "retired" };
      await adapter.write(retired);
      expect(await adapter.read(ref)).toEqual(stored(retired, ref));
      expect(await adapter.list(BASE.scope)).toEqual([stored(retired, ref)]);
    },
  },
  {
    group: "write and read",
    name: "two item ids are two items under two refs",
    async run(adapter) {
      const [a, b] = CORPUS as [MemoryItem, MemoryItem];
      const refA = await adapter.write(a);
      const refB = await adapter.write(b);
      expect(refB).not.toEqual(refA);
      expect(await adapter.read(refA)).toEqual(stored(a, refA));
      expect(await adapter.read(refB)).toEqual(stored(b, refB));
    },
  },
  {
    group: "store_ref opacity",
    name: "a ref names this adapter and survives JSON serialisation",
    async run(adapter) {
      const ref = await adapter.write(BASE);
      expect(ref.adapter).toBe(adapter.name);
      expect(await adapter.read(JSON.parse(JSON.stringify(ref)))).toEqual(stored(BASE, ref));
    },
  },
  {
    group: "store_ref opacity",
    name: "read refuses a ref from another adapter with a rejected promise",
    async run(adapter) {
      const ref = await adapter.write(BASE);
      await expectRejected(() => adapter.read(foreign(adapter, ref)));
    },
  },
  {
    group: "store_ref opacity",
    name: "delete refuses a ref from another adapter and deletes nothing",
    async run(adapter) {
      const ref = await adapter.write(BASE);
      await expectRejected(() => adapter.delete(foreign(adapter, ref)));
      expect(await adapter.read(ref)).toEqual(stored(BASE, ref));
    },
  },
  {
    group: "store_ref opacity",
    name: "history refuses a ref from another adapter with a rejected promise",
    needs: "history",
    async run(adapter) {
      const ref = await adapter.write(BASE);
      const history = adapter.history as NonNullable<Adapter["history"]>;
      await expectRejected(() => history.call(adapter, foreign(adapter, ref)));
    },
  },
  {
    group: "delete",
    name: "a deleted item is gone from read and list, and its neighbour stays",
    holds: true,
    async run(adapter, written) {
      const gone = written.get(BASE.id) as MemoryItem;
      await adapter.delete(gone.store_ref as StoreRef);
      expect(await adapter.read(gone.store_ref as StoreRef)).toBeUndefined();
      const left = [...written.values()].filter((i) => i.scope === BASE.scope && i.id !== BASE.id);
      expect((await adapter.list(BASE.scope)).sort(byId)).toEqual(left.sort(byId));
    },
  },
  {
    group: "delete",
    name: "deleting twice is not an error",
    async run(adapter) {
      const ref = await adapter.write(BASE);
      await adapter.delete(ref);
      await expect(adapter.delete(ref)).resolves.toBeUndefined();
    },
  },
  {
    group: "conditional delete (when supported)",
    name: "a capability claiming an atomic conditional delete has a deleteIf method",
    run(adapter) {
      if (adapter.capabilities.atomic_conditional_delete)
        expect(adapter.deleteIf).toBeTypeOf("function");
    },
  },
  {
    group: "conditional delete (when supported)",
    name: "deletes the record while it is the expected one, and its neighbour stays",
    needs: "deleteIf",
    holds: true,
    async run(adapter, written) {
      const gone = written.get(BASE.id) as MemoryItem;
      const ref = gone.store_ref as StoreRef;
      const read = (await adapter.read(ref)) as MemoryItem;
      expect(await adapter.deleteIf?.(ref, recordDigest(read))).toBe("deleted");
      expect(await adapter.read(ref)).toBeUndefined();
      const left = [...written.values()].filter((i) => i.scope === BASE.scope && i.id !== BASE.id);
      expect((await adapter.list(BASE.scope)).sort(byId)).toEqual(left.sort(byId));
    },
  },
  {
    // The plane's purge passes the digest of the record as the store listed
    // it, so a list and a read of one record must digest alike.
    group: "conditional delete (when supported)",
    name: "deletes by the digest of the record as list returns it",
    needs: "deleteIf",
    async run(adapter) {
      const ref = await adapter.write(BASE);
      const listed = (await adapter.list(BASE.scope)).find((i) => i.id === BASE.id) as MemoryItem;
      expect(await adapter.deleteIf?.(ref, recordDigest(listed))).toBe("deleted");
      expect(await adapter.list(BASE.scope)).toEqual([]);
    },
  },
  {
    group: "conditional delete (when supported)",
    name: "keeps a record that is no longer the expected one, and says it changed",
    needs: "deleteIf",
    async run(adapter) {
      const ref = await adapter.write(BASE);
      const before = recordDigest((await adapter.read(ref)) as MemoryItem);
      const next: MemoryItem = { ...BASE, version: 2, content: "Deploys moved to Wednesdays." };
      await adapter.write(next);
      expect(await adapter.deleteIf?.(ref, before)).toBe("changed");
      expect(await adapter.read(ref)).toEqual(stored(next, ref));
    },
  },
  {
    group: "conditional delete (when supported)",
    name: "a ref holding no record is absent, not an error",
    needs: "deleteIf",
    async run(adapter) {
      const ref = await adapter.write(BASE);
      const digest = recordDigest((await adapter.read(ref)) as MemoryItem);
      await adapter.delete(ref);
      expect(await adapter.deleteIf?.(ref, digest)).toBe("absent");
    },
  },
  {
    group: "conditional delete (when supported)",
    name: "refuses a ref from another adapter with a rejected promise and deletes nothing",
    needs: "deleteIf",
    async run(adapter) {
      const ref = await adapter.write(BASE);
      const digest = recordDigest((await adapter.read(ref)) as MemoryItem);
      const deleteIf = adapter.deleteIf as NonNullable<Adapter["deleteIf"]>;
      await expectRejected(() => deleteIf.call(adapter, foreign(adapter, ref), digest));
      expect(await adapter.read(ref)).toEqual(stored(BASE, ref));
    },
  },
  {
    // Either the conditional delete runs first, and the write stores the new
    // version afterwards, or the write runs first, and the conditional delete
    // finds the record changed: the new version survives in both orders.
    group: "conditional delete (when supported)",
    name: "a conditional delete racing a write of a new version never loses that version",
    needs: "deleteIf",
    async run(adapter) {
      const deleteIf = adapter.deleteIf as NonNullable<Adapter["deleteIf"]>;
      for (const deleteFirst of [true, false]) {
        const ref = await adapter.write(BASE);
        const digest = recordDigest((await adapter.read(ref)) as MemoryItem);
        const next: MemoryItem = {
          ...BASE,
          version: 2,
          content: `Raced, delete first ${deleteFirst}.`,
        };
        const removing = () => deleteIf.call(adapter, ref, digest);
        const writing = () => adapter.write(next);
        await (deleteFirst
          ? Promise.all([removing(), writing()])
          : Promise.all([writing(), removing()]));
        const held = (await adapter.list(BASE.scope)).filter((i) => i.id === BASE.id);
        expect(held.map((i) => i.content)).toEqual([next.content]);
        await adapter.delete(held[0]?.store_ref as StoreRef);
      }
    },
  },
  {
    group: "list",
    name: "returns exactly the items in one scope",
    holds: true,
    async run(adapter) {
      const ids = (await adapter.list(CASES_DATA.list_scope.scope)).map((i) => i.id).sort();
      expect(ids).toEqual([...CASES_DATA.list_scope.expected_ids].sort());
    },
  },
  {
    group: "list",
    name: "every scope lists exactly its own items, every field intact",
    holds: "itself",
    async run(adapter, written) {
      for (const scope of SCOPES) {
        const expected = [...written.values()].filter((i) => i.scope === scope).sort(byId);
        expect((await adapter.list(scope)).sort(byId)).toEqual(expected);
      }
    },
  },
  {
    group: "list",
    name: "a prefix of a scope name lists nothing",
    holds: true,
    async run(adapter) {
      expect(await adapter.list("team:plat")).toEqual([]);
      expect(await adapter.list("team:")).toEqual([]);
    },
  },
  {
    group: "search (when supported)",
    name: "a capability claiming native search has a search method",
    run(adapter) {
      if (adapter.capabilities.native_search) expect(adapter.search).toBeTypeOf("function");
    },
  },
  {
    group: "search (when supported)",
    name: "never returns an item outside the scope filter, and every hit is the written item",
    needs: "search",
    holds: true,
    async run(adapter, written) {
      const { query, scopes } = CASES_DATA.scope_filter;
      const hits = (await adapter.search?.(query, scopes)) ?? [];
      for (const hit of hits) expect(scopes).toContain(hit.scope);
      expectWritten(hits, written);
    },
  },
  {
    group: "search (when supported)",
    name: "an empty scope filter returns nothing, never everything",
    needs: "search",
    holds: true,
    async run(adapter) {
      expect(await adapter.search?.(CASES_DATA.scope_filter.query, [])).toEqual([]);
    },
  },
  {
    group: "search (when supported)",
    name: "finds an item by a unique exact phrase inside the filter, every field intact",
    needs: "search",
    holds: true,
    async run(adapter, written) {
      const { query, scopes, expected_id } = CASES_DATA.unique_phrase;
      const hits = (await adapter.search?.(query, scopes)) ?? [];
      expect(hits.map((h) => h.id)).toContain(expected_id);
      expectWritten(hits, written);
    },
  },
  {
    // Search is the store's recall; status is the plane's read filter, so a
    // store that drops candidate or retired items hides them from the plane.
    group: "search (when supported)",
    name: "finds a candidate and a retired item, whatever their status",
    needs: "search",
    holds: true,
    async run(adapter, written) {
      for (const { query, scopes, expected_id } of CASES_DATA.non_active) {
        expect(written.get(expected_id)?.status).not.toBe("active");
        const hits = (await adapter.search?.(query, scopes)) ?? [];
        expect(hits.map((h) => h.id)).toContain(expected_id);
        expectWritten(hits, written);
      }
    },
  },
  {
    group: "search (when supported)",
    name: "does not return deleted items",
    needs: "search",
    async run(adapter) {
      const ref = await adapter.write(CORPUS[0] as MemoryItem);
      await adapter.delete(ref);
      expect(
        await adapter.search?.(CASES_DATA.scope_filter.query, CASES_DATA.scope_filter.scopes),
      ).toEqual([]);
    },
  },
  {
    group: "survey (when supported)",
    name: "every unit read gives every record of every scope, whole and in list's order",
    needs: "survey",
    async run(adapter) {
      expect((await surveyed(adapter)).items).toEqual([]);
      const written = await writeCorpus(adapter);
      const { items, units, read } = await surveyed(adapter);
      expectWritten(items, written);
      expect(items).toHaveLength(written.size);
      for (const scope of SCOPES)
        expect(items.filter((i) => i.scope === scope)).toEqual(await adapter.list(scope));
      expect(read.units.map((u) => u.key)).toEqual(units.map((u) => u.key));
      expect(read.diagnostics).toEqual([]);
    },
  },
  {
    group: "survey (when supported)",
    name: "a read of some units gives those alone, and leaves out one that is gone",
    needs: "survey",
    async run(adapter) {
      const first = await adapter.write(CORPUS[0] as MemoryItem);
      await adapter.write(CORPUS[1] as MemoryItem);
      const s = await adapter.survey?.();
      const every = await surveyed(adapter);
      const of = (id: string) => every.read.units.find((u) => u.items.some((i) => i.id === id));
      const [a, b] = [CORPUS[0], CORPUS[1]].map((i) => of((i as MemoryItem).id)?.key as string);
      if (a === b) return; // One unit holds every record: there is no part of it to ask for.
      const one = await s?.read([b as string]);
      expect(one?.units.map((u) => u.key)).toEqual([b]);
      await adapter.delete(first);
      const left = await s?.read([a as string, b as string]);
      expect(left?.units.flatMap((u) => u.items.map((i) => i.id))).toEqual([CORPUS[1]?.id]);
    },
  },
  {
    group: "survey (when supported)",
    name: "a stamp stands while nothing changed, and never through a write or a delete",
    needs: "survey",
    async run(adapter) {
      const refs: StoreRef[] = [];
      for (const i of CORPUS.slice(0, 3)) refs.push(await adapter.write(i));
      const first = await surveyed(adapter);
      const again = await surveyed(adapter);
      expect(again.units).toEqual(first.units);
      expect(again.basis).toBe(first.basis);
      // What a unit read is stamped with is what the survey said of it, or none.
      const said = new Map(first.units.map((u) => [u.key, u.stamp]));
      for (const u of first.read.units) expect([null, said.get(u.key)]).toContain(u.stamp);
      const holder = (s: typeof first, id: string) => {
        const read = s.read.units.find((u) => u.items.some((i) => i.id === id));
        return { read, stamp: s.units.find((u) => u.key === read?.key)?.stamp ?? null };
      };
      const rewritten = { ...CORPUS[1], confidence: 0.25 } as MemoryItem;
      const before = holder(first, rewritten.id).stamp;
      await adapter.write(rewritten);
      const after = await surveyed(adapter);
      const now = holder(after, rewritten.id);
      // Null is a unit in doubt, read every time: it hides nothing.
      if (before !== null) expect(now.stamp).not.toBe(before);
      expect(now.read?.items.map((i) => i.confidence)).toContain(0.25);
      await adapter.delete(refs[0] as StoreRef);
      const gone = await surveyed(adapter);
      expect(gone.items.map((i) => i.id)).not.toContain(CORPUS[0]?.id);
      expect(gone.units).not.toEqual(after.units);
    },
  },
  {
    group: "survey (when supported)",
    name: "matches is the search's own rule over one content",
    needs: "survey",
    async run(adapter) {
      if (!adapter.search) return;
      await writeCorpus(adapter);
      const { items } = await surveyed(adapter);
      const { scope_filter, unique_phrase, lexical_recall } = CASES_DATA;
      const queries = [scope_filter, unique_phrase, lexical_recall].map((c) => c.query);
      for (const query of [...queries, queries[0]?.toUpperCase() as string, "", "zz-in-no-item"])
        expect(
          items.filter((i) => adapter.matches?.(i.content, query)),
          JSON.stringify(query),
        ).toEqual(await adapter.search(query, SCOPES));
    },
  },
  {
    group: "history (when supported)",
    name: "a capability claiming native history has a history method",
    run(adapter) {
      if (adapter.capabilities.native_history) expect(adapter.history).toBeTypeOf("function");
    },
  },
  {
    group: "history (when supported)",
    name: "returns every distinct version written under a ref, oldest first, whole",
    needs: "history",
    async run(adapter) {
      const ref = await adapter.write(BASE);
      const next: MemoryItem = { ...BASE, version: 2, content: "v2" };
      await adapter.write(next);
      expect(await adapter.history?.(ref)).toEqual([stored(BASE, ref), stored(next, ref)]);
    },
  },
  {
    group: "history (when supported)",
    name: "rewriting identical content adds no version",
    needs: "history",
    async run(adapter) {
      const ref = await adapter.write(BASE);
      await adapter.write(BASE);
      expect(await adapter.history?.(ref)).toHaveLength(1);
    },
  },
  {
    group: "capability honesty",
    name: "a store claiming native validity stores a rewrite that only closes or reopens the window",
    claims: "native_validity",
    async run(adapter) {
      const ref = await adapter.write(OPEN);
      await adapter.write(CLOSED);
      expect(await adapter.read(ref)).toEqual(stored(CLOSED, ref));
      expect(await adapter.list(BASE.scope)).toEqual([stored(CLOSED, ref)]);
      await adapter.write(OPEN);
      expect(await adapter.read(ref)).toEqual(stored(OPEN, ref));
    },
  },
  {
    // The plane judges validity at the reader's time, as it judges status
    // (ADR 0005 and its RV5 amendment, the read's `valid_at`): a store that
    // drops what is outside its window at its own clock, as Mem0's read-time
    // expiry filter would if an adapter mapped `valid_to` to Mem0's
    // `expirationDate` (this one never does), hides it from the plane.
    group: "capability honesty",
    name: "a store claiming native validity hides nothing from list or search for being outside its window",
    claims: "native_validity",
    async run(adapter) {
      const refs = new Map<string, StoreRef>();
      for (const item of OUTSIDE) refs.set(item.id, await adapter.write(item));
      const expected = OUTSIDE.map((i) => stored(i, refs.get(i.id) as StoreRef)).sort(byId);
      expect((await adapter.list(BASE.scope)).sort(byId)).toEqual(expected);
      if (adapter.search) {
        const hits = await adapter.search("windowed policy", [BASE.scope]);
        expect(hits.sort(byId)).toEqual(expected);
      }
    },
  },
  {
    group: "capability honesty",
    name: "a store claiming native validity derives no window field from its own bookkeeping",
    claims: "native_validity",
    holds: true,
    async run(adapter, written) {
      for (const item of await adapter.list(BASE.scope)) {
        expect(item.valid_from).toBe(written.get(item.id)?.valid_from);
        const derived = adapter.derivedFields?.(item) ?? [];
        expect(derived).not.toContain("valid_from");
        expect(derived).not.toContain("valid_to");
      }
    },
  },
  {
    group: "capability honesty",
    name: "a store claiming native validity keeps each version's own window in history, oldest first",
    claims: "native_validity",
    needs: "history",
    async run(adapter) {
      const ref = await adapter.write(OPEN);
      await adapter.write(CLOSED);
      expect(await adapter.history?.(ref)).toEqual([stored(OPEN, ref), stored(CLOSED, ref)]);
    },
  },
  {
    // No contract method returns a node's neighbours (the absorb plan
    // dropped `neighbors?`: ADR 0031 ranks in core and ADR 0035 gives a
    // store's own retrieval no consumer), so no store can show a graph, and
    // a claim would pass an empty bar. A graph store first needs a contract
    // amendment.
    group: "capability honesty",
    name: "a claim of native graph is refused while the contract has no graph method",
    run(adapter) {
      expect(adapter.capabilities.native_graph, "native_graph claimed").toBe(false);
    },
  },
];

/**
 * Full recall on the fixture corpus, for lexical stores only. A semantic store
 * may legitimately rank or miss items, so this is not part of the contract;
 * adapters whose search is exact term matching opt in.
 */
export const LEXICAL_CASES: ConformanceCase[] = [
  {
    group: "lexical search recall",
    name: "finds every matching item inside the filter, every field intact",
    needs: "search",
    holds: true,
    async run(adapter, written) {
      const { query, scopes, expected_ids } = CASES_DATA.lexical_recall;
      const hits = (await adapter.search?.(query, scopes)) ?? [];
      expect(hits.map((h) => h.id).sort()).toEqual([...expected_ids].sort());
      expectWritten(hits, written);
    },
  },
];

/** Why the adapter skips this case: the method it needs, or the capability it does not claim. */
const lacks = (adapter: Adapter, c: ConformanceCase): string | undefined => {
  if (c.needs !== undefined && typeof adapter[c.needs] !== "function") return `no ${c.needs}`;
  if (c.claims !== undefined && !adapter.capabilities[c.claims]) return `claims no ${c.claims}`;
  return undefined;
};

/** How the corpus a case begins with is written. */
const writes = (c: ConformanceCase): Write => (c.holds === "at once" ? writeAtOnce : writeCorpus);

/** The store a case runs on, holding the corpus when the case says so. */
async function storeFor(c: ConformanceCase, factory: Factory) {
  if (c.holds && factory.holding !== undefined) {
    const held = await factory.holding(writes(c));
    return { adapter: c.holds === true ? await held.copy() : held.adapter, written: held.written };
  }
  const adapter = await factory();
  const skipped = lacks(adapter, c) !== undefined;
  const written: Written = c.holds && !skipped ? await writes(c)(adapter) : new Map();
  return { adapter, written };
}

export function conformance(name: string, factory: Factory): void {
  describe(`adapter conformance: ${name}`, () => {
    // The corpus a store holds for its cases is written before the first of them, and in no case's own time.
    if (factory.holding !== undefined)
      for (const write of [writeCorpus, writeAtOnce])
        beforeAll(async () => {
          await factory.holding?.(write);
        });
    const groups = [...new Set(CASES.map((c) => c.group))];
    for (const group of groups) {
      describe(group, () => {
        for (const c of CASES.filter((x) => x.group === group)) {
          test(c.name, async ({ skip }) => {
            const { adapter, written } = await storeFor(c, factory);
            const why = lacks(adapter, c);
            if (why) return skip(why);
            await c.run(adapter, written);
          });
        }
      });
    }
  });
}

export function lexicalSearchRecall(name: string, factory: Factory): void {
  for (const c of LEXICAL_CASES) {
    test(`lexical search recall: ${name} ${c.name}`, async () => {
      const { adapter, written } = await storeFor(c, factory);
      const why = lacks(adapter, c);
      if (why) throw new Error(`${name}: ${why}`);
      await c.run(adapter, written);
    });
  }
}

export interface CaseOutcome {
  case: string;
  outcome: "pass" | "fail" | "skip";
  error?: string;
  /** Why a skipped case did not run. */
  skipped?: string;
}

/**
 * Runs every case outside vitest's test registry, each on a fresh adapter, and
 * reports the outcome of each. Used by the meta-test on broken adapters.
 */
export async function runCases(
  factory: Factory,
  options: { lexical?: boolean } = {},
): Promise<CaseOutcome[]> {
  const outcomes: CaseOutcome[] = [];
  for (const c of [...CASES, ...(options.lexical ? LEXICAL_CASES : [])]) {
    const label = `${c.group}: ${c.name}`;
    const adapter = await factory();
    const why = lacks(adapter, c);
    if (why) {
      outcomes.push({ case: label, outcome: "skip", skipped: why });
      continue;
    }
    try {
      await c.run(adapter, c.holds ? await writes(c)(adapter) : new Map());
      outcomes.push({ case: label, outcome: "pass" });
    } catch (e) {
      outcomes.push({ case: label, outcome: "fail", error: (e as Error).message.split("\n")[0] });
    }
  }
  return outcomes;
}
