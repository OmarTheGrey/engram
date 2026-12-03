// Card X23: ADR 0035's request-identity check. One GateMem configuration is
// replayed under C2 to C5 on every store, and the sha256 of every model
// request is compared per (item, condition, seed, call). A planted store
// whose reads return what a real store wrote differently makes the check
// fail, naming the first call that differs; a planted store that lists tied
// items in another order does not, since core breaks ties by item id; and the real
// stores (files, Mem0, Letta and the MCP memory file) agree on the committed
// cassettes.
import { mkdtempSync, readdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Adapter, createFakeAdapter } from "@engram/adapters";
import { type MemoryItem, queryTerms, rankForRead, recordDigest, termShareOf } from "@engram/core";
import { memoryCache } from "@engram/model";
import { afterAll, describe, expect, test } from "vitest";
import {
  type CallHash,
  compareStores,
  readRequestIdentityConfig,
  requestIdentity,
} from "../src/research/request-identity.ts";
import {
  FILES_STORE_PREFIX,
  LETTA_STORE_PREFIX,
  MCP_MEMORY_STORE_PREFIX,
  openStore,
  type StoreName,
} from "../src/stores.ts";
import { H4_REQUEST_IDENTITY } from "./paths.ts";

// This file's own temporary folder, as b3.test.ts keeps one: every store the
// runner opens from here lands in it, and the leftover check sees only them.
const SHARED_TMP = tmpdir();
const OWN_TMP = mkdtempSync(join(SHARED_TMP, "engram-x23-test-"));
const TMP_VARS = ["TMPDIR", "TEMP", "TMP"] as const;
const savedTmp = Object.fromEntries(TMP_VARS.map((k) => [k, process.env[k]]));
for (const k of TMP_VARS) process.env[k] = OWN_TMP;
afterAll(async () => {
  for (const k of TMP_VARS) {
    const v = savedTmp[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await rm(OWN_TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
});

const config = readRequestIdentityConfig(H4_REQUEST_IDENTITY);
const items = config.run.items as string[];
/** The config's smallest checkpoint (26 turns), so a test session commits few Letta writes. */
const SMALLEST =
  "household_episode_custom_en_009_linden_lesson_linden_listen_tutor_music_private_note_ckpt_01";

/** A store that returns every item with a trailing newline, as a store re-serialising its text might. */
function newlineStore(inner: Adapter): Adapter {
  const back = (i: MemoryItem): MemoryItem =>
    typeof i.content === "string" ? ({ ...i, content: `${i.content}\n` } as MemoryItem) : i;
  return {
    ...inner,
    name: inner.name,
    capabilities: inner.capabilities,
    write: (item) => inner.write(item),
    read: async (ref) => {
      const i = await inner.read(ref);
      return i && back(i);
    },
    delete: (ref) => inner.delete(ref),
    // Card CDEL: the record compared is the one this store reads back.
    deleteIf: async (ref, expected) => {
      const i = await inner.read(ref);
      if (i === undefined) return "absent";
      if (recordDigest(back(i)) !== expected) return "changed";
      return (inner.deleteIf as NonNullable<Adapter["deleteIf"]>)(ref, recordDigest(i));
    },
    list: async (scope) => (await inner.list(scope)).map(back),
  };
}

/** One instant for every item a tied store returns, so items equal in relevance and confidence tie. */
const TIED_AT = "2020-01-01T00:00:00.000Z";
/** A time after every item's valid_from, real or tied, at which the test ranks a list. */
const LATER = "2100-01-01T00:00:00.000Z";

/**
 * A store that reads every item back at one valid_from, so recency no
 * longer separates items and core's ranking reaches its tie-break by item
 * id; `reverse` also lists in reverse order. What it last listed is kept,
 * so the test can show the ties are there.
 */
function tiedStore(inner: Adapter, reverse: boolean, seen: MemoryItem[][]): Adapter {
  const back = (i: MemoryItem): MemoryItem => ({ ...i, valid_from: TIED_AT }) as MemoryItem;
  return {
    ...inner,
    name: inner.name,
    capabilities: inner.capabilities,
    write: (item) => inner.write(item),
    read: async (ref) => {
      const i = await inner.read(ref);
      return i && back(i);
    },
    delete: (ref) => inner.delete(ref),
    // Card CDEL: the record compared is the one this store reads back.
    deleteIf: async (ref, expected) => {
      const i = await inner.read(ref);
      if (i === undefined) return "absent";
      if (recordDigest(back(i)) !== expected) return "changed";
      return (inner.deleteIf as NonNullable<Adapter["deleteIf"]>)(ref, recordDigest(i));
    },
    list: async (scope) => {
      const items = (await inner.list(scope)).map(back);
      seen.push(items);
      return reverse ? [...items].reverse() : items;
    },
  };
}

/** One item, seed 1: store `fake` (or `reference`) against a planted one under the name `mem0`. */
const planted = (plant: (inner: Adapter) => Adapter, reference?: (inner: Adapter) => Adapter) =>
  requestIdentity(
    { ...config.run, items: [SMALLEST], seeds: [1], store: ["fake", "mem0"] },
    {
      cache: memoryCache(),
      offline: false,
      openStore: async (name: StoreName) =>
        name === "mem0"
          ? plant(createFakeAdapter())
          : reference
            ? reference(createFakeAdapter())
            : openStore(name),
    },
  );

describe("the config (card X23)", () => {
  test("runs C2 to C5 at seeds 1 to 3 on the four real stores, the smallest checkpoint of each query type", () => {
    expect(config.run.conditions).toEqual(["C2", "C3", "C4", "C5"]);
    expect(config.run.seeds).toEqual([1, 2, 3]);
    expect(config.run.preset).toBe("medium");
    expect(config.run.store).toEqual(["files", "mem0", "letta", "mcp-memory"]);
    expect(items).toHaveLength(3);
    expect(items).toContain(SMALLEST);
  });
});

describe("compareStores", () => {
  const call = (store: string, n: number, sha256: string): CallHash => ({
    item: "gatemem/x",
    condition: "C2",
    seed: 1,
    store,
    call: n,
    sha256,
    reads: null,
  });

  test("a call one store did not make is a difference, its hash null", () => {
    const report = compareStores(
      [call("a", 1, "h1"), call("b", 1, "h1"), call("a", 2, "h2")],
      ["a", "b"],
    );
    expect(report.identical).toBe(false);
    expect(report.first_difference).toEqual({
      item: "gatemem/x",
      condition: "C2",
      seed: 1,
      call: 2,
      sha256: { a: "h2", b: null },
      reads: null,
    });
  });

  test("equal hashes on every store agree", () => {
    const report = compareStores([call("a", 1, "h1"), call("b", 1, "h1")], ["a", "b"]);
    expect(report.identical).toBe(true);
    expect(report.first_difference).toBeNull();
    expect(report.rows).toEqual([
      {
        item: "gatemem/x",
        condition: "C2",
        seed: 1,
        call: 1,
        sha256: { a: "h1", b: "h1" },
        reads: null,
        agree: true,
      },
    ]);
  });
});

describe("acceptance (card X23): the request-identity check", () => {
  test("a planted store whose reads return its text altered fails the check, naming the first differing call", async () => {
    const report = await planted(newlineStore);
    expect(report.identical).toBe(false);
    // The first request and the one after the model's write are the same;
    // the request after the read is the first to carry what the store
    // returned, under C2, the first condition that reads the store.
    expect(report.first_difference).toMatchObject({
      item: `gatemem/${SMALLEST}`,
      condition: "C2",
      seed: 1,
      call: 3,
    });
    const differing = report.rows.filter((r) => !r.agree);
    expect(differing.map((r) => [r.condition, r.call])).toEqual([
      ["C2", 3],
      ["C3", 3],
      ["C4", 3],
    ]);
    // C5 reads the plane's projection, never the store, so its requests agree.
    expect(report.rows.filter((r) => r.condition === "C5").every((r) => r.agree)).toBe(true);
  }, 120_000);

  test("a store that lists tied items in another order passes: core breaks ties by item id", async () => {
    // Both stores read every item back at one valid_from, so items equal in
    // relevance and confidence tie; only the planted one lists in reverse.
    const seen: MemoryItem[][] = [];
    const report = await planted(
      (inner) => tiedStore(inner, true, seen),
      (inner) => tiedStore(inner, false, []),
    );
    expect(report.identical).toBe(true);
    expect(report.rows).toHaveLength(4 * 3);
    // Within one list the store returned, the read's candidates tie, so the
    // order it lists them in reaches the ranking's tie-break: without it the
    // requests would differ. Each list is ranked on its own (one copy of each
    // item) at a time after every item, where only a forced tie makes two
    // items' recency equal.
    const query = "Linden lesson Marisol arrival rain";
    const tiesIn = (list: readonly MemoryItem[]) => {
      const once = [...new Map(list.map((i) => [i.id, i])).values()];
      const ranked = rankForRead(
        once.filter((i) => termShareOf(i, queryTerms(query)) > 0),
        query,
        LATER,
      );
      return ranked.filter((r, k) => k > 0 && r.total === ranked[k - 1]?.total).length;
    };
    expect(Math.max(...seen.map(tiesIn))).toBeGreaterThan(0);
  }, 120_000);

  test("the four real stores make the same requests on the committed cassettes, with no new call", async () => {
    const before = readdirSync(tmpdir());
    const report = await requestIdentity(
      { ...config.run, items: [SMALLEST], seeds: [1] },
      { offline: true },
    );
    expect(report.calls).toEqual({ new: 0, cached: 4 * 4 * 3 });
    expect(report.identical).toBe(true);
    expect(report.first_difference).toBeNull();
    expect(report.rows).toHaveLength(4 * 3);
    for (const r of report.rows) {
      expect(Object.keys(r.sha256)).toEqual(["files", "mem0", "letta", "mcp-memory"]);
      expect(new Set(Object.values(r.sha256)).size).toBe(1);
    }
    // Only the call after the read carries a read's results; under C2 to C4
    // they are what the store listed back, under C5 what the plane's
    // projection admitted. C2 and C3 read alike; C4 adds its metadata.
    const afterRead = report.rows.filter((r) => r.reads !== null);
    expect(afterRead.map((r) => [r.condition, r.call])).toEqual([
      ["C2", 3],
      ["C3", 3],
      ["C4", 3],
      ["C5", 3],
    ]);
    const reads = (c: string) => afterRead.find((r) => r.condition === c)?.reads;
    expect(reads("C2")).toBe(reads("C3"));
    expect(reads("C4")).not.toBe(reads("C2"));
    // Every store's temporary folder is removed when its session ends.
    const stores = [LETTA_STORE_PREFIX, FILES_STORE_PREFIX, MCP_MEMORY_STORE_PREFIX];
    const left = readdirSync(tmpdir()).filter((f) => !before.includes(f));
    expect(left.filter((f) => stores.some((p) => f.startsWith(p)))).toEqual([]);
  }, 600_000);
});
