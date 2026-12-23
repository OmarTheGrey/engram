// GV9 review, round 3, blocking 1: a sealing store's record of a labelled
// item. The wrapper sealed the content only, so the item's sensitivity and
// category, and the schema version 2 that says it holds one, sat in clear in
// a store's records and its history after the shred. sealForStore now seals
// the label with the content in one envelope under associated data of its
// own; openFromStore opens it back. An unlabelled record is as before, byte
// for byte; a labelled record moved to another id, or under a shredded key,
// opens to nothing and is remembered for adoption to refuse; a label typed
// into the record in clear is not believed over the envelope's.
import { describe, expect, test } from "vitest";
import { recordDigest } from "../../../src/adapter.ts";
import { ensureDataKey, openDataKey, shredDataKeys } from "../../../src/crypto/keys.ts";
import {
  openFromStore,
  sealedContent,
  sealForStore,
  unopenedRecord,
  useSealing,
} from "../../../src/crypto/sealed.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import { id, item } from "../plane/helpers.ts";

const ALICE = "person:alice";
const AT = "2026-12-01T01:00:00.000Z";

const providers = new WeakMap<Db, ReturnType<typeof fakeKeyProvider>>();

function sealingDb(): Db {
  const db = openSqlite(":memory:");
  migrate(db);
  const provider = fakeKeyProvider();
  providers.set(db, provider);
  useSealing(db, provider, true);
  ensureDataKey(db, provider, ALICE, AT);
  return db;
}

const plain = (n: number, over: Partial<MemoryItem> = {}) =>
  item(n, {
    scope: ALICE,
    owner: ALICE,
    content: "a clinic visit on Tuesday",
    ...over,
  } as Partial<MemoryItem>);

const labelled = (n: number, over: Partial<MemoryItem> = {}) =>
  plain(n, {
    schema_version: 2,
    sensitivity: "sensitive",
    category: "cardiology",
    ...over,
  } as Partial<MemoryItem>);

describe("a sealing store's record of a labelled item (GV9 review, round 3)", () => {
  test("an unlabelled record is as before, byte for byte, and opens back", () => {
    const db = sealingDb();
    const it = plain(1);
    const stored = sealForStore(db, it);
    const key = openDataKey(db, providers.get(db) as ReturnType<typeof fakeKeyProvider>, ALICE);
    expect(key).toBeDefined();
    expect(stored).toEqual({ ...it, content: sealedContent(key as NonNullable<typeof key>, it) });
    expect(recordDigest(openFromStore(db, stored))).toBe(recordDigest(it));
  });

  test("a labelled record holds no label and names version 1; it opens back to the item", () => {
    const db = sealingDb();
    const it = labelled(2);
    const stored = sealForStore(db, it);
    const text = JSON.stringify(stored);
    expect(text).not.toContain("cardiology");
    expect(text).not.toContain("sensitive");
    expect(text).not.toContain("clinic");
    expect(stored.schema_version).toBe(1);
    expect("sensitivity" in stored || "category" in stored).toBe(false);
    expect(recordDigest(openFromStore(db, stored))).toBe(recordDigest(it));
    // A level alone, and a category alone, each round-trip.
    for (const one of [
      plain(3, { schema_version: 2, sensitivity: "private" } as Partial<MemoryItem>),
      plain(4, { schema_version: 2, category: "pay" } as Partial<MemoryItem>),
    ]) {
      const s = sealForStore(db, one);
      expect(s.schema_version).toBe(1);
      expect(recordDigest(openFromStore(db, s))).toBe(recordDigest(one));
    }
  });

  test("a labelled procedure keeps its shape: its body and tools come back", () => {
    const db = sealingDb();
    const it = labelled(5, {
      class: "procedural",
      content: { body: "check the clinic rota", tools: ["read"] },
    } as Partial<MemoryItem>);
    const stored = sealForStore(db, it);
    expect((stored.content as { tools: unknown[] }).tools).toEqual([]);
    expect(recordDigest(openFromStore(db, stored))).toBe(recordDigest(it));
  });

  test("a labelled record moved to another id opens to nothing, and adoption is told", () => {
    const db = sealingDb();
    const stored = { ...sealForStore(db, labelled(6)), id: id(7) } as MemoryItem;
    const back = openFromStore(db, stored);
    expect(back).toBe(stored);
    expect(unopenedRecord(db, stored)).toBe(true);
  });

  test("a label typed into the record in clear is not believed over the envelope's", () => {
    const db = sealingDb();
    const stored = {
      ...sealForStore(db, labelled(8)),
      sensitivity: "public",
      category: "pay",
    } as MemoryItem;
    const back = openFromStore(db, stored);
    expect([back.sensitivity, back.category, back.schema_version]).toEqual([
      "sensitive",
      "cardiology",
      2,
    ]);
  });

  test("under a shredded key a labelled record stays sealed, with no label, and adoption is told", () => {
    const db = sealingDb();
    const stored = sealForStore(db, labelled(9));
    shredDataKeys(db, ALICE, "2026-12-01T02:00:00.000Z");
    const back = openFromStore(db, stored);
    expect(back).toBe(stored);
    expect(JSON.stringify(back)).not.toContain("cardiology");
    expect(unopenedRecord(db, stored)).toBe(true);
  });
});
