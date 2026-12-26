// The review of card GV21: a server whose writer lease another took changes
// nothing in the store, whichever call it was in (plane/store-change.ts). The
// calls themselves are tested where a real lease moves (test/db/
// single-writer.test.ts); here, that no code of core changes a store any other
// way, that the fence is asked first, and what a failure records.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { recordDigest } from "../../../src/adapter.ts";
import { type Db, DbConnectionLostError } from "../../../src/db/db.ts";
import { LeaseLostError } from "../../../src/db/lease.ts";
import { failureWords, logUnavailableWords } from "../../../src/db/unavailable.ts";
import {
  recordedFailure,
  storeDelete,
  storeDeleteIf,
  storeWrite,
} from "../../../src/plane/store-change.ts";
import type { MemoryItem } from "../../../src/schema.ts";

const SRC = fileURLToPath(new URL("../../../src/", import.meta.url));

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return path.endsWith(".ts") ? [path] : [];
  });

/** The lines of a source that change a store by an adapter's own method, comments aside. */
const changes = (text: string): string[] =>
  text
    .split("\n")
    .filter((line) => !/^\s*(?:\/\/|\*|\/\*)/.test(line))
    .filter((line) =>
      /\b(?:adapter|store)(?: as [^)]*\))?\??\.(?:write|delete|deleteIf)(?:\?\.|\.|\()/.test(line),
    );

const item = {
  id: "01970000-0000-7000-8000-000000000001",
  class: "semantic",
  scope: "team:ops",
  owner: "person:dana",
  content: "words",
  provenance: {
    kind: "user",
    ref: "gv21",
    hash: `sha256:${"0".repeat(64)}`,
    actor: "person:dana",
  },
  confidence: 0.9,
  valid_from: "2026-10-01T00:00:00Z",
  valid_to: null,
  ttl: null,
  grants: [],
  version: 1,
  lineage: [],
  status: "active",
  store_ref: null,
  schema_version: 1,
} as MemoryItem;

describe("a change of the store", () => {
  test("is made by plane/store-change.ts alone, so each asks the lease's fence first", () => {
    const found = sources(SRC).flatMap((path) =>
      changes(readFileSync(path, "utf8")).map(
        (line) => `${relative(SRC, path).split(sep).join("/")}: ${line.trim()}`,
      ),
    );
    expect(found.filter((f) => !f.startsWith("plane/store-change.ts"))).toEqual([]);
    // The scan sees what it must refuse.
    expect(found.length).toBeGreaterThanOrEqual(3);
    expect(changes("    ref = await adapter.write(toStore);")).toHaveLength(1);
    expect(changes("  const c = adapter.deleteIf?.bind(adapter);")).toHaveLength(1);
    expect(changes("  // adapter.write(back) as before")).toHaveLength(0);
  });

  test("is refused, the store untouched, when the fence refuses; and made when there is none", async () => {
    const adapter = createFakeAdapter();
    const ref = await storeWrite({ db: {} as Db, adapter }, item);
    const stored = (await adapter.read(ref)) as MemoryItem;
    const moved = new LeaseLostError("moved past epoch 1");
    const db = {
      fence: () => {
        throw moved;
      },
    } as unknown as Db;
    const deps = { db, adapter };
    await expect(storeWrite(deps, { ...item, content: "other" } as MemoryItem)).rejects.toBe(moved);
    await expect(storeDelete(deps, ref)).rejects.toBe(moved);
    const deleteIf = storeDeleteIf(deps);
    await expect(deleteIf?.(ref, recordDigest(stored))).rejects.toBe(moved);
    expect(await adapter.read(ref)).toEqual(stored);
    expect(await storeDeleteIf({ db: {} as Db, adapter })?.(ref, recordDigest(stored))).toBe(
      "deleted",
    );
  });
});

describe("a failure's record", () => {
  const recorded = (e: unknown, record: () => unknown = () => {}) => {
    let calls = 0;
    const out = recordedFailure(e, () => {
      calls++;
      record();
    });
    return { out, calls };
  };

  test("is made for the store's failure, which is thrown whether or not the record could be made", () => {
    const e = new Error("disk full");
    expect(recorded(e)).toEqual({ out: e, calls: 1 });
    const failing = recorded(e, () => {
      throw new DbConnectionLostError("postgres: gone");
    });
    expect(failing.out).toBe(e);
  });

  test("is not made when the log cannot answer: its own error is thrown untouched", () => {
    for (const e of [
      new DbConnectionLostError("postgres: gone", true),
      new DbConnectionLostError("postgres: gone"),
      new LeaseLostError("moved"),
    ])
      expect(recorded(e)).toEqual({ out: e, calls: 0 });
  });
});

describe("the words for a log that cannot answer", () => {
  test("say what is known of the step, never that the call committed nothing, and never the driver's", () => {
    const lost = new DbConnectionLostError("postgres: read ECONNRESET db.internal");
    const doubt = new DbConnectionLostError("postgres: read ECONNRESET db.internal", true);
    const moved = new LeaseLostError("epoch 1 of db.internal");
    for (const e of [lost, doubt, moved])
      for (const said of [logUnavailableWords(e), failureWords(e)]) {
        expect(said).not.toMatch(/db\.internal|ECONN|nothing of this call/);
      }
    expect(failureWords(lost)).toMatch(/it was not committed/);
    expect(failureWords(doubt)).toMatch(/whether it was is not known/);
    expect(failureWords(moved)).toMatch(/it was not committed/);
    // A whole call: with nothing named, what it may have recorded still stands.
    for (const e of [lost, moved])
      expect(logUnavailableWords(e)).toMatch(
        /if anything, stands, and nothing after it was committed/,
      );
    expect(logUnavailableWords(doubt)).toMatch(/earlier steps may have been/);
    expect(failureWords(new Error("disk full"))).toBe("disk full");
  });
});
