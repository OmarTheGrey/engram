// A bounded, least recently used cache keyed by SQL text (card GV50, item 8):
// node:sqlite keeps one prepared StatementSync per text a handle has run, and
// the Postgres backend keeps the placeholder rewrite of each text, so the
// guard path stops compiling the same statement on every call. Each handle
// has its own cache, dropped at close (node:sqlite finalises every statement
// of a closed database). The counts are a test seam: the contract suite reads
// them through statementCacheStats, and nothing decides on them.

/** The most texts one handle keeps; a text past it evicts the least recently used. */
export const STATEMENT_CACHE_SIZE = 256;

/** What a handle's cache holds and how often it answered (the contract suite's seam). */
export interface StatementCacheStats {
  readonly capacity: number;
  readonly size: number;
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
}

export class StatementCache<V> {
  readonly #map = new Map<string, V>();
  #hits = 0;
  #misses = 0;
  #evictions = 0;
  readonly capacity: number;

  // No parameter property: node runs these files by stripping types only.
  constructor(capacity: number = STATEMENT_CACHE_SIZE) {
    if (!Number.isInteger(capacity) || capacity < 1)
      throw new Error(`a statement cache holds at least one text, not ${capacity}`);
    this.capacity = capacity;
  }

  /**
   * The value for `sql`, made by `make` on a miss and kept; a hit moves the
   * text to the most recently used end. A `make` that throws keeps nothing.
   */
  get(sql: string, make: () => V): V {
    const found = this.#map.get(sql);
    if (found !== undefined) {
      this.#hits++;
      this.#map.delete(sql);
      this.#map.set(sql, found);
      return found;
    }
    this.#misses++;
    const made = make();
    this.#map.set(sql, made);
    if (this.#map.size > this.capacity) {
      const oldest = this.#map.keys().next().value as string;
      this.#map.delete(oldest);
      this.#evictions++;
    }
    return made;
  }

  /** Drops every text (a handle's close). */
  clear(): void {
    this.#map.clear();
  }

  stats(): StatementCacheStats {
    return {
      capacity: this.capacity,
      size: this.#map.size,
      hits: this.#hits,
      misses: this.#misses,
      evictions: this.#evictions,
    };
  }
}

const caches = new WeakMap<object, StatementCache<unknown>>();

/** Registers `cache` as `db`'s (each backend at open). */
export function registerStatementCache(db: object, cache: StatementCache<unknown>): void {
  caches.set(db, cache);
}

/** The statement cache's counts of a handle a backend opened; undefined for any other Db (a test double). */
export function statementCacheStats(db: object): StatementCacheStats | undefined {
  return caches.get(db)?.stats();
}
