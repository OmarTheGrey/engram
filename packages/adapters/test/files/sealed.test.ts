// Card E9.13: the files adapter's sealing wrapper (ADR 0051, decision 4). The
// adapter contract holds through it (the conformance suite, whose corpus
// has person-scope items too, so the harness makes their keys as the plane
// would); a person scope's content is in the folder only sealed, read, listed
// and searched as plaintext through the plane; content that merely begins
// with the sealed prefix is content, in a person scope and a team scope (the
// review's E9.13-1); offboarding under shred deletes the files and shreds the
// key,
// so a copy of a file taken before no longer opens; and a sealed record
// that does not open is refused by adoption as erased content. Over a real
// folder and an in-memory log; the key provider is the core tests' fake,
// seeded.
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type Actor,
  ADOPT_SEALED_ID,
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
  REDACTED,
  sealsStore,
  useSealing,
} from "@engram/core";
import { afterAll, describe, expect, test } from "vitest";
import { tempFolder } from "../../../../scripts/test/temp.ts";
import { fakeKeyProvider } from "../../../core/test/fakes/key-provider.ts";
import { createFilesAdapter } from "../../src/files/index.ts";
import { sealFilesAdapter } from "../../src/files/sealed.ts";
import { conformance } from "../conformance/suite.ts";

const dirs: string[] = [];
const tempDir = async () => {
  const dir = tempFolder("engram-sealed-files-");
  dirs.push(dir);
  return dir;
};
afterAll(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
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
    id: "sealed-files",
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

async function setup() {
  const root = await tempDir();
  const db: Db = openSqlite(":memory:");
  migrate(db);
  const adapter = sealFilesAdapter(createFilesAdapter({ root, owner: "x" }), db);
  let n = 0;
  const deps = {
    db,
    adapter,
    policy: policy(),
    newId: () => id(900_000 + ++n),
    keyProvider: fakeKeyProvider(),
  };
  return { root, db, adapter, deps, plane: createPlane(deps) };
}

const folderText = async (root: string) =>
  (
    await Promise.all(
      (
        await readdir(root)
      )
        .filter((f) => f.endsWith(".md"))
        .map((f) => readFile(join(root, f), "utf8")),
    )
  ).join("\n");

// The suite writes person-scope items too, which the wrapper seals: the plane
// makes a scope's key before its store write (ensureScopeKey), so here the
// harness does, as the plane would, and the suite sees the contract hold.
conformance("files, sealed (erasure.mode shred)", async () => {
  const db = openSqlite(":memory:");
  migrate(db);
  useSealing(db, fakeKeyProvider(), true);
  const sealed = sealFilesAdapter(createFilesAdapter({ root: await tempDir(), owner: "x" }), db);
  return {
    ...sealed,
    write: (item: MemoryItem) => {
      ensureScopeKey(db, item.scope, at(0));
      return sealed.write(item);
    },
  };
});

conformance("files, sealed, that say what changed", async () => {
  const db = openSqlite(":memory:");
  migrate(db);
  useSealing(db, fakeKeyProvider(), true);
  const sealed = sealFilesAdapter(
    createFilesAdapter({ root: await tempDir(), owner: "x", check: "stamps" }),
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

describe("the sealing wrapper", () => {
  test("marks the store as sealing, and a spread copy keeps the mark", async () => {
    const { adapter } = await setup();
    expect(sealsStore(adapter)).toBe(true);
    expect(sealsStore({ ...adapter })).toBe(true);
    expect(sealsStore(createFilesAdapter({ root: await tempDir(), owner: "x" }))).toBe(false);
  });

  test("a person scope's content is in the folder only sealed, and reads, lists and searches as plaintext", async () => {
    const { root, adapter, plane } = await setup();
    const w = await plane.write(alice, note(1, "Alice parks on level three of the garage."), at(1));
    expect(w.event.decision).toBe("allow");
    const text = await folderText(root);
    expect(text).not.toContain("garage");
    expect(text).toContain("engram:sealed:v1:");
    const ref = w.item?.store_ref;
    expect(ref).toBeTruthy();
    expect((await adapter.read(ref as NonNullable<typeof ref>))?.content).toBe(
      "Alice parks on level three of the garage.",
    );
    expect((await adapter.list(ALICE)).map((i) => i.content)).toEqual([
      "Alice parks on level three of the garage.",
    ]);
    expect((await adapter.search?.("Garage level", [ALICE]))?.map((i) => i.id)).toEqual([id(1)]);
    expect(await adapter.search?.("basement", [ALICE])).toEqual([]);
    const read = await plane.read(alice, { text: "garage", at: at(2) });
    expect(read.items.map((i) => i.id)).toEqual([id(1)]);
  });

  test("offboarding deletes the files and shreds the key: a copy of a file taken before no longer opens", async () => {
    const { root, db, adapter, deps, plane } = await setup();
    const w = await plane.write(alice, note(1, "Alice's locker combination is 31-7-22."), at(1));
    const file = (await readdir(root)).find((f) => f.endsWith(".md")) as string;
    const copy = await readFile(join(root, file), "utf8");
    const report = await offboard(deps, alice, { person: ALICE, roles: [] }, at(2));
    expect(report.shredded).toEqual({ versions: [1] });
    expect(report.not_reached.join("\n")).toContain(`the store ${adapter.name}'s records`);
    expect(report.not_reached.join("\n")).not.toContain("is not sealed by Engram");
    expect(dataKeyState(db, ALICE).state).toBe("shredded");
    expect((await readdir(root)).filter((f) => f.endsWith(".md"))).toEqual([]);
    // The backup copy put back: it lists, still sealed, and opens to nothing.
    await writeFile(join(root, file), copy);
    const ref = w.item?.store_ref as NonNullable<MemoryItem["store_ref"]>;
    const back = await adapter.read(ref);
    expect(back?.content).not.toContain("31-7-22");
    expect(String(back?.content)).toContain("engram:sealed:v1:");
    expect(back?.content).not.toBe(REDACTED);
  });

  // GV9 review, round 3, blocking 1: a labelled item's sensitivity and
  // category were in the file's frontmatter in clear under shred, so a copy
  // of the file outlived the erasure's shred with the label readable.
  test("a labelled item's sensitivity and category are in the folder only sealed, read back whole, and a copy taken before the shred no longer opens", async () => {
    const { root, adapter, deps, plane } = await setup();
    const labelled = {
      ...note(1, "Alice's clinic visit is on Tuesday."),
      schema_version: 2,
      sensitivity: "sensitive",
      category: "cardiology",
    } as MemoryItem;
    const w = await plane.write(alice, labelled, at(1));
    expect(w.event.decision).toBe("allow");
    const text = await folderText(root);
    expect(text).not.toContain("clinic");
    expect(text).not.toContain("cardiology");
    expect(text).not.toMatch(/sensitivity/);
    expect(text).not.toMatch(/schema_version: 2/);
    const ref = w.item?.store_ref as NonNullable<MemoryItem["store_ref"]>;
    const back = await adapter.read(ref);
    expect([back?.content, back?.sensitivity, back?.category, back?.schema_version]).toEqual([
      "Alice's clinic visit is on Tuesday.",
      "sensitive",
      "cardiology",
      2,
    ]);
    const read = await plane.read(alice, { text: "clinic", at: at(2) });
    expect(read.items.map((i) => [i.id, i.sensitivity, i.category])).toEqual([
      [id(1), "sensitive", "cardiology"],
    ]);
    const file = (await readdir(root)).find((f) => f.endsWith(".md")) as string;
    const copy = await readFile(join(root, file), "utf8");
    const report = await offboard(deps, alice, { person: ALICE, roles: [] }, at(3));
    expect(report.shredded).toEqual({ versions: [1] });
    await writeFile(join(root, file), copy);
    const after = await adapter.read(ref);
    expect([after?.sensitivity, after?.category]).toEqual([undefined, undefined]);
    expect(String(after?.content)).toMatch(/^engram:sealed:v1:/);
  });

  test("content that begins with the sealed prefix round-trips in a person scope and a team scope, and adoption takes it as content (E9.13-1)", async () => {
    const env = await setup();
    const { root, adapter, deps, plane } = env;
    const LOOKALIKE = "engram:sealed:v1:1:AAAA";
    const mine = await plane.write(alice, note(1, LOOKALIKE), at(1));
    expect(mine.event.decision).toBe("allow");
    const team = await plane.write(
      { ...alice, memberships: [ALICE, "team:core"] },
      { ...note(2, LOOKALIKE), scope: "team:core" } as MemoryItem,
      at(1),
    );
    expect(team.event.decision).toBe("allow");
    expect((await adapter.list(ALICE)).map((i) => i.content)).toEqual([LOOKALIKE]);
    expect((await adapter.list("team:core")).map((i) => i.content)).toEqual([LOOKALIKE]);
    // The team file holds the content as written; the person file holds it sealed.
    expect(await readFile(join(root, `${id(2)}.md`), "utf8")).toContain(LOOKALIKE);
    expect(await readFile(join(root, `${id(1)}.md`), "utf8")).not.toContain(LOOKALIKE);
    const adopted = await adoptStoreItems(deps, alice, ALICE, at(2));
    // A team record the plane never wrote, in the same folder: adopted as content.
    await createFilesAdapter({ root, owner: "x" }).write({
      ...note(5, LOOKALIKE),
      scope: "team:core",
    } as MemoryItem);
    await adoptStoreItems(
      deps,
      { ...alice, memberships: [ALICE, "team:core"] },
      "team:core",
      at(2),
    );
    const five = plane.events().filter((e) => e.item_id === id(5));
    expect(five.map((e) => e.decision)).toEqual(["allow"]);
    expect(five[0]?.item?.content).toBe(LOOKALIKE);
    expect(plane.events().some((e) => e.policy_id === ADOPT_SEALED_ID)).toBe(false);
    expect(adopted).toBeTruthy();
    expect((await plane.read(alice, { at: at(2) })).items.map((i) => i.content)).toEqual([
      LOOKALIKE,
    ]);
  });

  test("adoption refuses a sealed record that does not open, as erased content", async () => {
    const env = await setup();
    const { root, plane } = env;
    await plane.write(alice, note(1, "Alice's spare key is under the mat."), at(1));
    // The file copied under another id: its content is bound to the first id.
    const name = (await readdir(root)).find((f) => f.endsWith(".md")) as string;
    const moved = (await readFile(join(root, name), "utf8")).replaceAll(id(1), id(2));
    await writeFile(join(root, `${id(2)}.md`), moved);
    const { deps } = env;
    await adoptStoreItems(deps, alice, ALICE, at(2));
    const read = await plane.read(alice, { at: at(2) });
    expect(read.items.map((i) => i.id)).toEqual([id(1)]);
    const refusal = plane.events().find((e) => e.item_id === id(2));
    expect(refusal?.decision).toBe("deny");
    expect(refusal?.policy_id).toBe(ADOPT_SEALED_ID);
    expect(JSON.stringify(plane.events())).not.toContain(
      'spare key is under the mat","provenance"',
    );
  });
});

// Verification V-6: the promotion's store write makes the scope's key first,
// as the write path does. An item written before the log sealed (no key yet)
// and promoted in place, as its owner accepts it, reaches the sealing store
// sealed; without the key the wrapper would refuse the store write.
describe("a promotion through the sealing files store", () => {
  test("an owner's acceptance of a candidate written before sealing makes the key and stores it sealed", async () => {
    const root = await tempDir();
    const dir = await tempDir();
    const path = join(dir, "plane.sqlite");
    // First, a redacting plane on its own handle writes the candidate.
    const first = openSqlite(path);
    migrate(first);
    let n = 0;
    const before = createPlane({
      db: first,
      adapter: createFilesAdapter({ root, owner: "x" }),
      policy: { ...policy(), erasure: undefined } as Policy,
      newId: () => id(800_000 + ++n),
    });
    const w = await before.write(
      alice,
      { ...note(1, "a candidate note"), status: "candidate" } as MemoryItem,
      at(1),
    );
    expect(w.event.decision).toBe("allow");
    first.close();
    // Then a shred plane on a new handle, behind the sealing wrapper.
    const db = openSqlite(path);
    const adapter = sealFilesAdapter(createFilesAdapter({ root, owner: "x" }), db);
    const plane = createPlane({
      db,
      adapter,
      policy: policy(),
      newId: () => id(900_000 + ++n),
      keyProvider: fakeKeyProvider(),
    });
    expect(dataKeyState(db, ALICE).state).toBe("none");
    const p = await plane.promote(alice, id(1), ALICE, at(2), { review: true });
    expect(p.event.decision).toBe("allow");
    expect(dataKeyState(db, ALICE).state).toBe("live");
    expect(await readFile(join(root, `${id(1)}.md`), "utf8")).not.toContain("a candidate note");
    expect((await adapter.list(ALICE)).map((i) => i.content)).toEqual(["a candidate note"]);
    db.close();
  });
});
