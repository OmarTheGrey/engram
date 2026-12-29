// A complete in-memory adapter (testing convention, "Fakes, not mocks"). Every
// test above layer 1 that needs a store uses it unless it is about a real
// store. It passes the whole conformance suite.
import { type MemoryItem, recordDigest } from "@engram/core";
import { type Adapter, ForeignRefError, type StoreRef } from "../contract.ts";

export interface FakeAdapterOptions {
  name?: string;
  /** Offer search (term match over content). Default true. */
  search?: boolean;
  /** Offer history (every version per key). Default true. */
  history?: boolean;
  /**
   * Offer a conditional delete (card CDEL), atomic since the compare and the
   * removal run in one synchronous step. Default true; false is a store with
   * no conditional delete, whose purge falls back to a re-read.
   */
  deleteIf?: boolean;
  /**
   * Offer a survey (card GV59d3) over these stamps: each record is a unit
   * under its id, given a new stamp at every write and none once deleted. The
   * caller holds the map, so a test puts an old stamp back (an edit the stamp
   * does not show) or takes one away (a unit in doubt), and reads in `reads`
   * the keys each survey's read was asked for. Default: no survey.
   */
  survey?: FakeSurvey;
}

/** See FakeAdapterOptions.survey. */
export interface FakeSurvey {
  stamps: Map<string, string>;
  reads: string[][];
}

const matches = (content: MemoryItem["content"], query: string): boolean => {
  const text = (typeof content === "string" ? content : JSON.stringify(content)).toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((t) => text.includes(t));
};

export function createFakeAdapter(options: FakeAdapterOptions = {}): Adapter {
  const name = options.name ?? "fake";
  const withSearch = options.search ?? true;
  const withHistory = options.history ?? true;
  const withDeleteIf = options.deleteIf ?? true;
  const live = new Map<string, MemoryItem>();
  const versions = new Map<string, MemoryItem[]>();
  const { survey } = options;
  let stamped = 0;

  const keyOf = (ref: StoreRef) => {
    if (ref.adapter !== name) throw new ForeignRefError(name, ref);
    return ref.key;
  };

  const adapter: Adapter = {
    name,
    capabilities: {
      native_validity: false,
      native_history: withHistory,
      native_search: withSearch,
      native_graph: false,
      atomic_conditional_delete: withDeleteIf,
    },
    async write(item) {
      const ref: StoreRef = { adapter: name, key: item.id };
      const stored = structuredClone({ ...item, store_ref: ref }) as MemoryItem;
      live.set(ref.key, stored);
      survey?.stamps.set(ref.key, `s${++stamped}`);
      const past = versions.get(ref.key) ?? [];
      const last = past.at(-1);
      if (!last || JSON.stringify(last) !== JSON.stringify(stored)) past.push(stored);
      versions.set(ref.key, past);
      return ref;
    },
    async read(ref) {
      const item = live.get(keyOf(ref));
      return item ? structuredClone(item) : undefined;
    },
    async delete(ref) {
      const key = keyOf(ref);
      live.delete(key);
      survey?.stamps.delete(key);
    },
    async list(scope) {
      return [...live.values()].filter((i) => i.scope === scope).map((i) => structuredClone(i));
    },
  };

  if (withSearch) {
    adapter.search = async (query, scopeFilter) =>
      [...live.values()]
        .filter((i) => scopeFilter.includes(i.scope) && matches(i.content, query))
        .map((i) => structuredClone(i));
    adapter.matches = matches;
  }
  if (survey !== undefined) {
    adapter.survey = async () => ({
      basis: `fake/${name}`,
      units: [...live.keys()].map((key) => ({ key, stamp: survey.stamps.get(key) ?? null })),
      read: async (keys) => {
        survey.reads.push([...keys]);
        const units = keys.flatMap((key) => {
          const item = live.get(key);
          return item === undefined
            ? []
            : [{ key, stamp: survey.stamps.get(key) ?? null, items: [structuredClone(item)] }];
        });
        return { units, diagnostics: [] };
      },
    });
  }
  if (withDeleteIf) {
    adapter.deleteIf = async (ref, expected) => {
      const key = keyOf(ref);
      const item = live.get(key);
      if (!item) return "absent";
      if (recordDigest(item) !== expected) return "changed";
      live.delete(key);
      survey?.stamps.delete(key);
      return "deleted";
    };
  }
  if (withHistory) {
    adapter.history = async (ref) => structuredClone(versions.get(keyOf(ref)) ?? []);
  }
  return adapter;
}
