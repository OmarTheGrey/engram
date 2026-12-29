// Card ERASE-RES: the Letta adapter's sealing wrapper (ADR 0051, decision 4,
// as card E9.13 built it for the files store), and what Letta's git history
// keeps of an erased item under each erasure mode. The adapter contract
// holds through the wrapper (the conformance suite and its lexical recall,
// person-scope items sealed); a person scope's content is in the working
// tree, engram/MEMORY.md and every git object only sealed, and reads, lists,
// searches and gives its history as plaintext through the plane; offboarding
// under shred deletes the files and shreds the key, so every version git
// keeps no longer opens, and the report says so. Under redaction (the
// default) git keeps every version in plaintext, which the report names and
// the plane does not rewrite. A real MemFS repository; the key provider is
// the core tests' fake.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  type Actor,
  createPlane,
  type Db,
  dataKeyState,
  ensureScopeKey,
  type MemoryItem,
  migrate,
  offboard,
  openSqlite,
  type Policy,
  sealsStore,
  useSealing,
} from "@engram/core";
import { describe, expect, test } from "vitest";
import { fakeKeyProvider } from "../../../core/test/fakes/key-provider.ts";
import { createLettaAdapter } from "../../src/letta/index.ts";
import { sealLettaAdapter } from "../../src/letta/sealed.ts";
import { conformance, lexicalSearchRecall } from "../conformance/suite.ts";
import { freshLettaRepo, id } from "./helpers.ts";

const ALICE = "person:alice";
const alice: Actor = { id: ALICE, level: "person", memberships: [ALICE], source: "user" };
const at = (h: number) => `2026-12-01T${String(h).padStart(2, "0")}:00:00.000Z`;

const note = (n: number, content: string, version = 1): MemoryItem =>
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
    version,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  }) as MemoryItem;

const policy = (erasure?: "shred"): Policy =>
  ({
    id: "sealed-letta",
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
    ...(erasure ? { erasure: { mode: erasure } } : {}),
    schema_version: 1,
  }) as Policy;

/** A plane over a MemFS repository, sealed under shred, plain under redaction. */
async function setup(erasure?: "shred") {
  const root = await freshLettaRepo();
  const db: Db = openSqlite(":memory:");
  migrate(db);
  const inner = await createLettaAdapter({ root });
  const adapter = erasure ? sealLettaAdapter(inner, db) : inner;
  let n = 0;
  const deps = {
    db,
    adapter,
    policy: policy(erasure),
    newId: () => id(900_000 + ++n),
    ...(erasure ? { keyProvider: fakeKeyProvider() } : {}),
  };
  return { root, db, inner, adapter, deps, plane: createPlane(deps) };
}

/** Every object git keeps, reachable or not, decompressed, as the residue check reads it. */
const gitObjects = (root: string) =>
  execFileSync("git", ["cat-file", "--batch-all-objects", "--batch"], {
    cwd: root,
    maxBuffer: 1 << 30,
    windowsHide: true,
  }).toString("latin1");

/** The working tree's files outside .git, as text. */
function treeText(dir: string): string {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    if (name === ".git") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(treeText(path));
    else out.push(readFileSync(path, "latin1"));
  }
  return out.join("\n");
}

conformance("letta, sealed (erasure.mode shred)", async () => {
  const db = openSqlite(":memory:");
  migrate(db);
  useSealing(db, fakeKeyProvider(), true);
  const sealed = sealLettaAdapter(await createLettaAdapter({ root: await freshLettaRepo() }), db);
  return {
    ...sealed,
    write: (item: MemoryItem) => {
      ensureScopeKey(db, item.scope, at(0));
      return sealed.write(item);
    },
  };
});

conformance("letta, sealed, that say what changed", async () => {
  const db = openSqlite(":memory:");
  migrate(db);
  useSealing(db, fakeKeyProvider(), true);
  const sealed = sealLettaAdapter(
    await createLettaAdapter({ root: await freshLettaRepo(), check: "stamps" }),
    db,
  );
  return {
    ...sealed,
    write: (item: MemoryItem) => {
      ensureScopeKey(db, item.scope, at(0));
      return sealed.write(item);
    },
  };
});

lexicalSearchRecall("letta, sealed (erasure.mode shred)", async () => {
  const db = openSqlite(":memory:");
  migrate(db);
  useSealing(db, fakeKeyProvider(), true);
  const sealed = sealLettaAdapter(await createLettaAdapter({ root: await freshLettaRepo() }), db);
  return {
    ...sealed,
    write: (item: MemoryItem) => {
      ensureScopeKey(db, item.scope, at(0));
      return sealed.write(item);
    },
  };
});

describe("the Letta sealing wrapper", () => {
  test("marks the store as sealing, and keeps the adapter's history", async () => {
    const { adapter, inner } = await setup("shred");
    expect(sealsStore(adapter)).toBe(true);
    expect(sealsStore(inner)).toBe(false);
    expect(adapter.capabilities.native_history).toBe(true);
    expect(adapter.history).toBeTypeOf("function");
  });

  test("a person scope's content is in the tree, the index and git's objects only sealed, and reads, lists, searches and gives its history as plaintext", async () => {
    const { root, adapter, plane } = await setup("shred");
    const first = await plane.write(
      alice,
      note(1, "Alice parks on level three of the garage."),
      at(1),
    );
    expect(first.event.decision).toBe("allow");
    const second = await plane.write(
      alice,
      note(1, "Alice parks on level four of the garage now.", 2),
      at(2),
    );
    expect(second.event.decision).toBe("allow");
    for (const text of [treeText(root), gitObjects(root)]) {
      expect(text).not.toContain("garage");
      expect(text).toContain("engram:sealed:v1:");
    }
    const ref = second.item?.store_ref as NonNullable<MemoryItem["store_ref"]>;
    expect((await adapter.read(ref))?.content).toBe("Alice parks on level four of the garage now.");
    expect((await adapter.list(ALICE)).map((i) => i.content)).toEqual([
      "Alice parks on level four of the garage now.",
    ]);
    expect((await adapter.search?.("Garage FOUR", [ALICE]))?.map((i) => i.id)).toEqual([id(1)]);
    expect(await adapter.search?.("three", [ALICE])).toEqual([]);
    expect(await adapter.search?.("garage", [])).toEqual([]);
    expect((await adapter.history?.(ref))?.map((i) => i.content)).toEqual([
      "Alice parks on level three of the garage.",
      "Alice parks on level four of the garage now.",
    ]);
    expect((await plane.read(alice, { text: "garage", at: at(3) })).items.map((i) => i.id)).toEqual(
      [id(1)],
    );
  });

  test("offboarding under shred: every version git keeps no longer opens, and the report says the store's history holds them sealed", async () => {
    const { root, db, adapter, deps, plane } = await setup("shred");
    const w = await plane.write(alice, note(1, "Alice's locker combination is 31-7-22."), at(1));
    const ref = w.item?.store_ref as NonNullable<MemoryItem["store_ref"]>;
    const report = await offboard(deps, alice, { person: ALICE, roles: [] }, at(2));
    expect(report.shredded).toEqual({ versions: [1] });
    expect(dataKeyState(db, ALICE).state).toBe("shredded");
    expect(await adapter.list(ALICE)).toEqual([]);
    const reached = report.not_reached.join("\n");
    expect(reached).not.toContain("is not sealed by Engram");
    // One line about the history, not advice the next line withdraws (ERASE-RES-5).
    expect(reached).not.toContain("which may still hold the erased items; erase them there");
    expect(reached).toContain(
      `the store ${adapter.name}'s own history holds the erased items' versions with their content and label sealed under that key, so those no longer open, and their ids, times, provenance refs and hashes in clear, which only their erasure there reaches; the plane does not rewrite that history`,
    );
    // git still has the version, sealed, and it opens to nothing.
    expect(gitObjects(root)).not.toContain("31-7-22");
    const kept = (await adapter.history?.(ref)) ?? [];
    expect(kept).toHaveLength(1);
    expect(String(kept[0]?.content)).toMatch(/^engram:sealed:v1:/);
  });

  // GV9 review, round 3, blocking 1: the wrapper sealed the content only, so
  // a labelled item's sensitivity and category sat in clear in the item
  // file's frontmatter and in every git object, and outlived the shred,
  // while the report said the history was sealed. The label is sealed with
  // the content (with the schema version that would betray it), opened on
  // every read, and gone with the key.
  test("a labelled item's sensitivity and category are in the tree and git's objects only sealed, read back whole, and no longer open after the shred", async () => {
    const { root, adapter, deps, plane } = await setup("shred");
    const labelled = {
      ...note(1, "Alice's clinic visit is on Tuesday."),
      schema_version: 2,
      sensitivity: "sensitive",
      category: "cardiology",
    } as MemoryItem;
    const w = await plane.write(alice, labelled, at(1));
    expect(w.event.decision).toBe("allow");
    for (const text of [treeText(root), gitObjects(root)]) {
      expect(text).not.toContain("clinic");
      expect(text).not.toContain("cardiology");
      expect(text).not.toMatch(/sensitivity/);
      expect(text).not.toMatch(/schema_version: 2/);
    }
    const ref = w.item?.store_ref as NonNullable<MemoryItem["store_ref"]>;
    const back = await adapter.read(ref);
    expect([back?.content, back?.sensitivity, back?.category, back?.schema_version]).toEqual([
      "Alice's clinic visit is on Tuesday.",
      "sensitive",
      "cardiology",
      2,
    ]);
    expect((await adapter.list(ALICE)).map((i) => [i.sensitivity, i.category])).toEqual([
      ["sensitive", "cardiology"],
    ]);
    expect((await adapter.history?.(ref))?.map((i) => i.category)).toEqual(["cardiology"]);
    const read = await plane.read(alice, { text: "clinic", at: at(2) });
    expect(read.items.map((i) => [i.id, i.sensitivity, i.category])).toEqual([
      [id(1), "sensitive", "cardiology"],
    ]);

    const report = await offboard(deps, alice, { person: ALICE, roles: [] }, at(3));
    expect(report.shredded).toEqual({ versions: [1] });
    const objects = gitObjects(root);
    expect(objects).not.toContain("cardiology");
    expect(objects).not.toMatch(/sensitivity/);
    const kept = (await adapter.history?.(ref)) ?? [];
    expect(kept.map((i) => [i.sensitivity, i.category])).toEqual([[undefined, undefined]]);
    expect(String(kept[0]?.content)).toMatch(/^engram:sealed:v1:/);
    const unsealed = report.not_reached.find((s) => s.startsWith("under shred")) ?? "";
    expect(unsealed).toContain("sealed with the content in a sealing store");
    expect(unsealed).toContain("those in a store's own history only by their erasure there");
  });
});

describe("what Letta's git history keeps under redaction (the default)", () => {
  test("every version of an erased item stays in git's objects in plaintext: the report names the store's own history, and the plane does not rewrite it", async () => {
    const { root, adapter, deps, plane } = await setup();
    const w = await plane.write(alice, note(1, "Alice's locker combination is 31-7-22."), at(1));
    const ref = w.item?.store_ref as NonNullable<MemoryItem["store_ref"]>;
    const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, windowsHide: true })
      .toString()
      .trim();
    const report = await offboard(deps, alice, { person: ALICE, roles: [] }, at(2));
    expect(report.shredded).toBeUndefined();
    expect(await adapter.list(ALICE)).toEqual([]);
    expect(treeText(root)).not.toContain("31-7-22");
    // The erasure's delete is one more commit; the commit before it, and
    // its objects, hold the item as written.
    expect(gitObjects(root)).toContain("31-7-22");
    expect((await adapter.history?.(ref))?.map((i) => i.content)).toEqual([
      "Alice's locker combination is 31-7-22.",
    ]);
    expect(
      execFileSync("git", ["rev-list", "HEAD"], { cwd: root, windowsHide: true }).toString(),
    ).toContain(head);
    expect(report.not_reached.join("\n")).toContain(
      `the store ${adapter.name} keeps a history of its own, which may still hold the erased items; erase them there`,
    );
  });
});
