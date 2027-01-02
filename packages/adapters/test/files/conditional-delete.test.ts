// Card CDEL: the files adapter's conditional delete beyond the conformance
// suite. It compares under the folder lock, then moves the file aside by an
// atomic rename and judges exactly the bytes it moved, so a writer that
// ignores the lock (Claude Code's file tools, a person's editor) and rewrites
// the file after the compare keeps its file. A tombstone a stopped process
// left is put back, never over a newer file. Through the sealing wrapper the
// inner store compares the sealed bytes.
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type Db,
  ensureScopeKey,
  isNotDeletable,
  type MemoryItem,
  migrate,
  openSqlite,
  recordDigest,
  type StoreRef,
  useSealing,
} from "@engram/core";
import { afterAll, describe, expect, test } from "vitest";
import { tempFolder } from "../../../../scripts/test/temp.ts";
import { fakeKeyProvider } from "../../../core/test/fakes/key-provider.ts";
import { createFilesAdapter } from "../../src/files/index.ts";
import { sealFilesAdapter } from "../../src/files/sealed.ts";
import { restoreTombstone } from "../../src/fs-safe.ts";

const dirs: string[] = [];
const tempDir = async () => {
  const dir = tempFolder("engram-cdel-files-");
  dirs.push(dir);
  return dir;
};
afterAll(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

const ALICE = "person:alice";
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

const leftovers = async (root: string) =>
  (await readdir(root)).filter((f) => f.endsWith(".engram-del") || f.endsWith(".engram-tmp"));

describe("card CDEL: the files adapter's conditional delete", () => {
  test("a writer that ignores the lock and rewrites the file after the compare keeps its file", async () => {
    const root = await tempDir();
    let edit: (() => Promise<void>) | undefined;
    const adapter = createFilesAdapter({
      root,
      owner: "alice",
      beforeMoveAside: () => edit?.() ?? Promise.resolve(),
    });
    const ref = await adapter.write(note(1, "Alice's sister is Mira."));
    const digest = recordDigest((await adapter.read(ref)) as MemoryItem);
    const path = join(root, ref.key);
    // Claude Code's Write tool rewrites the file in place, taking no lock.
    edit = async () => {
      const text = await readFile(path, "utf8");
      await writeFile(path, text.replaceAll("Alice's sister is Mira.", "Alice moved to Porto."));
    };
    expect(await adapter.deleteIf(ref, digest)).toBe("changed");
    expect((await adapter.read(ref))?.content).toBe("Alice moved to Porto.");
    expect(await leftovers(root)).toEqual([]);
    // Unchanged since, it goes.
    edit = undefined;
    const now = recordDigest((await adapter.read(ref)) as MemoryItem);
    expect(await adapter.deleteIf(ref, now)).toBe("deleted");
    expect(await adapter.read(ref)).toBeUndefined();
    expect(await leftovers(root)).toEqual([]);
  });

  test("a memory Claude Code wrote is refused for good, as delete refuses it", async () => {
    const root = await tempDir();
    await writeFile(join(root, "feedback.md"), "---\nname: feedback\n---\nKeep answers short.\n");
    const adapter = createFilesAdapter({ root, owner: "alice" });
    const [record] = await adapter.list(ALICE);
    const ref = record?.store_ref as StoreRef;
    const refused = await adapter.deleteIf(ref, recordDigest(record as MemoryItem)).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(isNotDeletable(refused)).toBe(true);
    expect(await adapter.read(ref)).toEqual(record);
  });

  test("a tombstone a stopped conditional delete left is put back by the next instance's first locked call", async () => {
    const root = await tempDir();
    const first = createFilesAdapter({ root, owner: "alice" });
    const ref = await first.write(note(1, "Never judged."));
    const bytes = await readFile(join(root, ref.key));
    // The process stopped after moving the file aside, before judging it.
    await rm(join(root, ref.key));
    await writeFile(join(root, `.${ref.key}.4242.7.engram-del`), bytes);
    const next = createFilesAdapter({ root, owner: "alice" });
    await next.write(note(2, "Another item."));
    expect((await next.read(ref))?.content).toBe("Never judged.");
    expect(await leftovers(root)).toEqual([]);
  });

  test("a tombstone is never put back over a file written at its path since", async () => {
    const root = await tempDir();
    const path = join(root, "a.md");
    const tomb = join(root, ".a.md.4242.8.engram-del");
    await writeFile(tomb, "older");
    await writeFile(path, "newer");
    await restoreTombstone(tomb, path);
    expect(await readFile(path, "utf8")).toBe("newer");
    expect(await leftovers(root)).toEqual([]);
  });

  test("through the sealing wrapper: the inner store compares the sealed bytes, and a sealed record changed after the compare is kept", async () => {
    const root = await tempDir();
    const db: Db = openSqlite(":memory:");
    migrate(db);
    useSealing(db, fakeKeyProvider(), true);
    ensureScopeKey(db, ALICE, "2026-12-03T00:00:00.000Z");
    let edit: (() => Promise<void>) | undefined;
    const inner = createFilesAdapter({
      root,
      owner: "alice",
      beforeMoveAside: () => edit?.() ?? Promise.resolve(),
    });
    const seen: string[] = [];
    const spied = {
      ...inner,
      deleteIf: (r: StoreRef, expected: string) => {
        seen.push(expected);
        return inner.deleteIf(r, expected);
      },
    };
    const sealed = sealFilesAdapter(spied, db);
    const ref = await sealed.write(note(1, "Alice's sister is Mira."));
    const opened = (await sealed.read(ref)) as MemoryItem;
    expect(opened.content).toBe("Alice's sister is Mira.");
    const sealedRecord = (await inner.read(ref)) as MemoryItem;
    expect(sealedRecord.content).not.toBe("Alice's sister is Mira.");
    // The file's sealed body is edited by hand after the compare.
    edit = async () => {
      const path = join(root, ref.key);
      await writeFile(path, `${await readFile(path, "utf8")}x`);
    };
    expect(await sealed.deleteIf?.(ref, recordDigest(opened))).toBe("changed");
    expect(seen).toEqual([recordDigest(sealedRecord)]);
    expect(await inner.read(ref)).toBeDefined();
    // A digest of anything but the opened record is refused before the inner store is asked.
    edit = undefined;
    expect(await sealed.deleteIf?.(ref, recordDigest(sealedRecord))).toBe("changed");
    expect(seen).toHaveLength(1);
    // The record as it is now, opened, goes.
    await sealed.write(note(1, "Alice's sister is Mira."));
    const now = (await sealed.read(ref)) as MemoryItem;
    expect(await sealed.deleteIf?.(ref, recordDigest(now))).toBe("deleted");
    expect(await inner.read(ref)).toBeUndefined();
  });

  test("a writer that recreates the file after the rename keeps it, and the answer is changed", async () => {
    const root = await tempDir();
    let recreate: (() => Promise<void>) | undefined;
    const adapter = createFilesAdapter({
      root,
      owner: "alice",
      afterMoveAside: () => recreate?.() ?? Promise.resolve(),
    });
    const ref = await adapter.write(note(1, "Alice's sister is Mira."));
    const digest = recordDigest((await adapter.read(ref)) as MemoryItem);
    const path = join(root, ref.key);
    const text = await readFile(path, "utf8");
    recreate = async () => {
      await writeFile(
        path,
        text.replaceAll("Alice's sister is Mira.", "Written again by Claude Code."),
      );
    };
    expect(await adapter.deleteIf(ref, digest)).toBe("changed");
    expect((await adapter.read(ref))?.content).toBe("Written again by Claude Code.");
    expect(await leftovers(root)).toEqual([]);
  });

  test("a tombstone judged gone is removed by recovery, never put back (CDEL-5)", async () => {
    const root = await tempDir();
    const first = createFilesAdapter({ root, owner: "alice" });
    const ref = await first.write(note(1, "Judged, then the process stopped."));
    const bytes = await readFile(join(root, ref.key));
    await rm(join(root, ref.key));
    await writeFile(join(root, `.${ref.key}.4242.10.engram-gone`), bytes);
    const next = createFilesAdapter({ root, owner: "alice" });
    await next.write(note(2, "Another item."));
    expect(await next.read(ref)).toBeUndefined();
    expect(await leftovers(root)).toEqual([]);
  });

  test("a long-lived instance recovers a tombstone another process left after its first call (CDEL-6)", async () => {
    const root = await tempDir();
    const adapter = createFilesAdapter({ root, owner: "alice" });
    const ref = await adapter.write(note(1, "Moved aside by another process."));
    const bytes = await readFile(join(root, ref.key));
    await rm(join(root, ref.key));
    await writeFile(join(root, `.${ref.key}.4243.1.engram-del`), bytes);
    await adapter.write(note(2, "Another item."));
    expect((await adapter.read(ref))?.content).toBe("Moved aside by another process.");
    expect(await leftovers(root)).toEqual([]);
  });

  test("without hard links the put-back copies exclusively: never over a newer file, and back when the path is free (CDEL-7)", async () => {
    const root = await tempDir();
    const noLinks = {
      link: async () => {
        throw Object.assign(new Error("no hard links here"), { code: "EPERM" });
      },
    };
    const path = join(root, "a.md");
    const tomb = join(root, ".a.md.4242.11.engram-del");
    await writeFile(tomb, "older");
    await writeFile(path, "newer");
    await restoreTombstone(tomb, path, noLinks);
    expect(await readFile(path, "utf8")).toBe("newer");
    const free = join(root, "b.md");
    const tombB = join(root, ".b.md.4242.12.engram-del");
    await writeFile(tombB, "put back");
    await restoreTombstone(tombB, free, noLinks);
    expect(await readFile(free, "utf8")).toBe("put back");
    expect(await leftovers(root)).toEqual([]);
  });

  test("a stop between the judge and the removal is never put back: the judged file was marked gone (V-3)", async () => {
    const root = await tempDir();
    const adapter = createFilesAdapter({
      root,
      owner: "alice",
      afterMarkGone: async () => {
        throw new Error("the process stopped here");
      },
    });
    const ref = await adapter.write(note(1, "Judged, then the process stopped."));
    const digest = recordDigest((await adapter.read(ref)) as MemoryItem);
    await expect(adapter.deleteIf(ref, digest)).rejects.toThrow(/the process stopped here/);
    const next = createFilesAdapter({ root, owner: "alice" });
    await next.write(note(2, "Another item."));
    expect(await next.read(ref)).toBeUndefined();
    expect(await leftovers(root)).toEqual([]);
  });

  test("a removal of the judged file that fails is no failure of the delete: the record is gone (V-4)", async () => {
    const root = await tempDir();
    const adapter = createFilesAdapter({
      root,
      owner: "alice",
      // The gone file cannot be removed: a folder holding a file stands in its place.
      afterMarkGone: async (gone) => {
        await rm(gone);
        await mkdir(gone);
        await writeFile(join(gone, "held"), "x");
      },
    });
    const ref = await adapter.write(note(1, "Judged, its removal refused."));
    const digest = recordDigest((await adapter.read(ref)) as MemoryItem);
    expect(await adapter.deleteIf(ref, digest)).toBe("deleted");
    expect(await adapter.read(ref)).toBeUndefined();
    for (const f of await leftovers(root))
      await rm(join(root, f), { recursive: true, force: true });
  });
});
