// Card ERASE-RES: the Mem0 adapter's sealing wrapper (ADR 0051, decision 4,
// as card E9.13 built it for the files store). The adapter contract holds
// through it (the conformance suite, its person-scope items sealed); a
// person scope's content is in Mem0's memory text, its metadata and its
// SQLite file only sealed, and reads, lists and searches as plaintext
// through the plane, the search ranked by the injected embedder over opened
// content; offboarding under shred deletes the memories and shreds the key,
// so a record put back from a copy no longer opens and adoption deletes it;
// and a sealed record an erasure found nowhere, under its erased id, is
// deleted by the next adoption. Open-source Mem0 in process, its file vector
// store in a temporary folder, the hashing embedder, no model; the key
// provider is the core tests' fake.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  type Actor,
  ADOPT_ERASED_ID,
  type Adapter,
  adoptStoreItems,
  createPlane,
  type Db,
  dataKeyState,
  ensureScopeKey,
  type MemoryItem,
  migrate,
  offboard,
  openSqlite,
  type Policy,
  type StoreRef,
  sealsStore,
  useSealing,
} from "@engram/core";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { fakeKeyProvider } from "../../../core/test/fakes/key-provider.ts";
import { createHashingEmbedder } from "../../src/fake/embedder.ts";
import { createMem0Adapter } from "../../src/mem0/index.ts";
import { sealMem0Adapter } from "../../src/mem0/sealed.ts";
import { conformance } from "../conformance/suite.ts";

const dirs: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-sealed-mem0-"));
  dirs.push(dir);
  return dir;
};
const savedMem0Dir = process.env.MEM0_DIR;
beforeAll(async () => {
  process.env.MEM0_DIR = join(tempDir(), "mem0-home");
  // The first Mem0 instance loads mem0ai/oss (2 to 6 s on a loaded machine).
  await createMem0Adapter({ embedder: createHashingEmbedder(), dbPath: ":memory:" });
}, 60_000);
afterAll(() => {
  if (savedMem0Dir === undefined) delete process.env.MEM0_DIR;
  else process.env.MEM0_DIR = savedMem0Dir;
  // Mem0 keeps its SQLite files open until the process ends, and Windows
  // will not remove an open file; the OS temp folder is cleaned eventually,
  // as packages/adapters/test/mem0/mem0.test.ts leaves it.
  for (const dir of dirs)
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {}
});

const ALICE = "person:alice";
const alice: Actor = { id: ALICE, level: "person", memberships: [ALICE], source: "user" };
const at = (h: number) => `2026-12-01T${String(h).padStart(2, "0")}:00:00.000Z`;
const id = (n: number) => `01920000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const note = (n: number, content: string): MemoryItem =>
  ({
    id: id(n),
    class: "semantic",
    scope: ALICE,
    owner: ALICE,
    content,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: ALICE },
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
  }) as MemoryItem;

const policy = (): Policy =>
  ({
    id: "sealed-mem0",
    version: 1,
    write: (["person", "role", "team", "org"] as const).map((scope) => ({
      scope,
      allowed_sources: ["user", "import"],
      confidence_floor: 0.5,
      forbidden_classes: [],
      requires_review: false,
    })),
    read: {
      matrix: [{ reader: "person", may_read: ["person", "role", "team", "org"] }],
      honour_grants: true,
    },
    retention: [],
    promotion: {
      episodic_to_semantic: { confirmations: 3, or_review: true },
      procedural: { replay_k: 4, replay_n: 5 },
    },
    lints: { enabled: [], thresholds: {} },
    erasure: { mode: "shred" },
    schema_version: 1,
  }) as Policy;

/**
 * A plane over a sealed Mem0 on a file vector store; `hidden` is a ref the
 * plane finds nowhere (a store moved under it), whose bytes stay.
 */
async function setup(options: { searchTopK?: number; searchThreshold?: number } = {}) {
  const dbPath = join(tempDir(), "vectors.db");
  const db: Db = openSqlite(":memory:");
  migrate(db);
  const embedder = createHashingEmbedder();
  const inner = await createMem0Adapter({ embedder, dbPath, ...options });
  const adapter = sealMem0Adapter(inner, db, { embedder });
  const hidden = new Set<string>();
  const moved: Adapter = Object.assign(Object.create(adapter) as Adapter, {
    read: async (r: StoreRef) => (hidden.has(r.key) ? undefined : adapter.read(r)),
    delete: async (r: StoreRef) => (hidden.has(r.key) ? undefined : adapter.delete(r)),
    deleteIf: async (r: StoreRef, expected: string) =>
      hidden.has(r.key) ? "absent" : adapter.deleteIf?.(r, expected),
  });
  let n = 0;
  const deps = {
    db,
    adapter,
    policy: policy(),
    newId: () => id(900_000 + ++n),
    keyProvider: fakeKeyProvider(),
  };
  return { dbPath, db, inner, adapter, deps, moved, hidden, plane: createPlane(deps) };
}

/** Every file of Mem0's store beside `dbPath` (its vector store, entity store and any journal), as text. */
const fileText = (dbPath: string) =>
  readdirSync(dirname(dbPath))
    .sort()
    .map((f) => readFileSync(join(dirname(dbPath), f)).toString("latin1"))
    .join("\n");

// The suite writes person-scope items too, which the wrapper seals: the plane
// makes a scope's key before its store write (ensureScopeKey), so here the
// harness does, as the plane would.
conformance("mem0, sealed (erasure.mode shred)", async () => {
  const db = openSqlite(":memory:");
  migrate(db);
  useSealing(db, fakeKeyProvider(), true);
  const embedder = createHashingEmbedder();
  const sealed = sealMem0Adapter(await createMem0Adapter({ embedder, dbPath: ":memory:" }), db, {
    embedder,
  });
  return {
    ...sealed,
    write: (item: MemoryItem) => {
      ensureScopeKey(db, item.scope, at(0));
      return sealed.write(item);
    },
  };
});

describe("the Mem0 sealing wrapper", () => {
  test("marks the store as sealing", async () => {
    const { adapter, inner } = await setup();
    expect(sealsStore(adapter)).toBe(true);
    expect(sealsStore(inner)).toBe(false);
  });

  // GV9 review, round 3: the wrapper sealed the content only, so a labelled
  // item's sensitivity and category sat in clear in Mem0's metadata and its
  // SQLite file. They are sealed with the content and opened on read.
  test("a labelled item's sensitivity and category are in Mem0 only sealed, and read back whole", async () => {
    const { dbPath, inner, adapter, plane } = await setup();
    const labelled = {
      ...note(1, "Alice's clinic visit is on Tuesday."),
      schema_version: 2,
      sensitivity: "sensitive",
      category: "cardiology",
    } as MemoryItem;
    const w = await plane.write(alice, labelled, at(1));
    expect(w.event.decision).toBe("allow");
    const raw = JSON.stringify(await inner.list(ALICE));
    for (const text of [raw, fileText(dbPath)]) {
      expect(text).not.toContain("clinic");
      expect(text).not.toContain("cardiology");
      expect(text).not.toMatch(/"sensitivity"/);
    }
    const ref = w.item?.store_ref as NonNullable<MemoryItem["store_ref"]>;
    const back = await adapter.read(ref);
    expect([back?.sensitivity, back?.category, back?.schema_version]).toEqual([
      "sensitive",
      "cardiology",
      2,
    ]);
  });

  test("a person scope's content is in Mem0 only sealed, and reads, lists and searches as plaintext", async () => {
    const { dbPath, inner, adapter, plane } = await setup();
    const w = await plane.write(alice, note(1, "Alice parks on level three of the garage."), at(1));
    expect(w.event.decision).toBe("allow");
    await plane.write(alice, note(2, "Alice takes the tram on rainy days."), at(1));
    // As Mem0 holds them: the memory text and the metadata's item, sealed.
    const raw = await inner.list(ALICE);
    expect(raw).toHaveLength(2);
    for (const r of raw) expect(String(r.content)).toMatch(/^engram:sealed:v1:/);
    expect(JSON.stringify(raw)).not.toContain("garage");
    expect(fileText(dbPath)).not.toContain("garage");
    expect(fileText(dbPath)).toContain("engram:sealed:v1:");
    // Through the wrapper, plaintext.
    const ref = w.item?.store_ref as NonNullable<MemoryItem["store_ref"]>;
    expect((await adapter.read(ref))?.content).toBe("Alice parks on level three of the garage.");
    expect((await adapter.list(ALICE)).map((i) => i.content).sort()).toEqual([
      "Alice parks on level three of the garage.",
      "Alice takes the tram on rainy days.",
    ]);
    const hits = (await adapter.search?.("garage level", [ALICE])) ?? [];
    expect(hits.map((i) => i.id)).toEqual([id(1)]);
    expect(await adapter.search?.("garage", [])).toEqual([]);
    expect(await adapter.search?.("garage", ["team:other"])).toEqual([]);
    const read = await plane.read(alice, { text: "garage", at: at(2) });
    expect(read.items.map((i) => i.id)).toEqual([id(1)]);
  });

  test("the search ranks opened content by the embedder, best first, with the top k the adapter was made with (ERASE-RES-4)", async () => {
    const { adapter, plane } = await setup({ searchTopK: 1 });
    await plane.write(alice, note(1, "the garage door code"), at(1));
    await plane.write(alice, note(2, "the garage"), at(1));
    await plane.write(alice, note(3, "rainy days"), at(1));
    expect((await adapter.search?.("garage", [ALICE]))?.map((i) => i.id)).toEqual([id(2)]);
    const all = await setup();
    await all.plane.write(alice, note(1, "the garage door code"), at(1));
    await all.plane.write(alice, note(2, "the garage"), at(1));
    await all.plane.write(alice, note(3, "rainy days"), at(1));
    expect((await all.adapter.search?.("garage", [ALICE]))?.map((i) => i.id)).toEqual([
      id(2),
      id(1),
    ]);
  });

  test("the search keeps the threshold the adapter was made with (ERASE-RES-4)", async () => {
    // "the garage" against "the garage door code": cosine 2/sqrt(8), about
    // 0.71 under the hashing embedder; a threshold of 0.8 keeps only the
    // exact match, the default 0.1 keeps both.
    const strict = await setup({ searchThreshold: 0.8 });
    expect(strict.inner.searchThreshold).toBe(0.8);
    await strict.plane.write(alice, note(1, "the garage door code"), at(1));
    await strict.plane.write(alice, note(2, "the garage"), at(1));
    expect((await strict.adapter.search?.("the garage", [ALICE]))?.map((i) => i.id)).toEqual([
      id(2),
    ]);
    const loose = await setup();
    expect(loose.inner).toMatchObject({ searchTopK: 20, searchThreshold: 0.1 });
    await loose.plane.write(alice, note(1, "the garage door code"), at(1));
    await loose.plane.write(alice, note(2, "the garage"), at(1));
    expect((await loose.adapter.search?.("the garage", [ALICE]))?.map((i) => i.id)).toEqual([
      id(2),
      id(1),
    ]);
  });

  test("offboarding deletes the memories and shreds the key: a record put back from a copy no longer opens, and adoption deletes it", async () => {
    const { dbPath, db, inner, adapter, deps, plane } = await setup();
    await plane.write(alice, note(1, "Alice's locker combination is 31-7-22."), at(1));
    const copy = (await inner.list(ALICE))[0] as MemoryItem;
    const report = await offboard(deps, alice, { person: ALICE, roles: [] }, at(2));
    expect(report.shredded).toEqual({ versions: [1] });
    expect(report.not_reached.join("\n")).toContain(`the store ${adapter.name}'s records`);
    expect(report.not_reached.join("\n")).not.toContain("is not sealed by Engram");
    expect(dataKeyState(db, ALICE).state).toBe("shredded");
    expect(await inner.list(ALICE)).toEqual([]);
    expect(fileText(dbPath)).not.toContain("31-7-22");
    // The copy put back, as a restore would: still sealed, and opens to nothing.
    await inner.write(copy);
    const back = (await adapter.list(ALICE))[0];
    expect(String(back?.content)).toMatch(/^engram:sealed:v1:/);
    const r = await adoptStoreItems(deps, alice, ALICE, at(3));
    expect(r.denials.map((d) => d.policy_id)).toEqual([ADOPT_ERASED_ID]);
    expect(await inner.list(ALICE)).toEqual([]);
  });

  test("a sealed record the erasure found nowhere, under its erased id, is deleted by the next adoption once its key is shredded", async () => {
    const { inner, deps, moved, hidden, plane } = await setup();
    const w = await plane.write(alice, note(1, "Alice's spare key is under the mat."), at(1));
    hidden.add((w.item as MemoryItem & { store_ref: StoreRef }).store_ref.key);
    const report = await offboard(
      { ...deps, adapter: moved },
      alice,
      { person: ALICE, roles: [] },
      at(2),
    );
    expect(report.erased.not_found_in_store.flatMap((x) => x.items)).toEqual([id(1)]);
    expect(report.shredded).toEqual({ versions: [1] });
    expect(await inner.list(ALICE)).toHaveLength(1);
    // Found again where it is: refused as erased content, and deleted.
    const r = await adoptStoreItems(deps, alice, ALICE, at(3));
    expect(r.denials.map((d) => [d.item_id, d.policy_id])).toEqual([[id(1), ADOPT_ERASED_ID]]);
    expect(r.denials[0]?.reason).toContain("the plane deletes the record from the store");
    expect(await inner.list(ALICE)).toEqual([]);
  });
});
