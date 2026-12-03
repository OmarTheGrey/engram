// Card CDEL: the Letta adapter's conditional delete beyond the conformance
// suite. Under the lock it moves the item file aside, judges the bytes it
// moved, and commits their removal with the index in one commit, as a
// delete does; a writer that ignores the lock (Letta's agent, a person) and
// rewrites the file after the compare keeps its file and no commit is made;
// a refused commit puts the moved file back; a tombstone a stopped process
// left is put back by the next instance's first locked call.
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type MemoryItem, recordDigest } from "@engram/core";
import { describe, expect, test } from "vitest";
import { type GitOptions, runGit } from "../../src/letta/git.ts";
import { createLettaAdapter } from "../../src/letta/index.ts";
import { commits, freshLettaRepo, gitOut, item, status, touched } from "./helpers.ts";

const engramDir = (root: string) => join(root, "engram");
const tombstones = async (root: string) =>
  (await readdir(engramDir(root))).filter((f) => /\.engram-(del|gone)$/.test(f));

describe("card CDEL: the Letta adapter's conditional delete", () => {
  test("an unchanged record goes in one commit of the file and the index, as a delete's", async () => {
    const root = await freshLettaRepo();
    const adapter = await createLettaAdapter({ root });
    const ref = await adapter.write(item(1));
    const before = await commits(root);
    const digest = recordDigest((await adapter.read(ref)) as MemoryItem);
    expect(await adapter.deleteIf(ref, digest)).toBe("deleted");
    const after = await commits(root);
    expect(after).toHaveLength(before.length + 1);
    expect(await touched(root, after.at(-1) as string)).toEqual(
      [ref.key, "engram/MEMORY.md"].sort(),
    );
    expect(await gitOut(root, "log", "-1", "--format=%s")).toBe(`engram: delete ${item(1).id}\n`);
    expect(await status(root)).toEqual([]);
    expect(await tombstones(root)).toEqual([]);
  });

  test("a writer that ignores the lock and rewrites the file after the compare keeps its file, and nothing is committed", async () => {
    const root = await freshLettaRepo();
    let edit: (() => Promise<void>) | undefined;
    const adapter = await createLettaAdapter({
      root,
      beforeMoveAside: () => edit?.() ?? Promise.resolve(),
    });
    const ref = await adapter.write(item(1));
    const digest = recordDigest((await adapter.read(ref)) as MemoryItem);
    const before = await commits(root);
    const path = join(root, ref.key);
    edit = async () => {
      const text = await readFile(path, "utf8");
      await writeFile(path, text.replaceAll("Fact number 1.", "Fact number 1, edited by Letta."));
    };
    expect(await adapter.deleteIf(ref, digest)).toBe("changed");
    expect((await adapter.read(ref))?.content).toBe("Fact number 1, edited by Letta.");
    expect(await commits(root)).toEqual(before);
    expect(await tombstones(root)).toEqual([]);
  });

  test("a refused commit puts the moved file back as it was and leaves no tombstone", async () => {
    const root = await freshLettaRepo();
    const adapter = await createLettaAdapter({ root });
    const ref = await adapter.write(item(1));
    const bytes = await readFile(join(root, ref.key));
    const digest = recordDigest((await adapter.read(ref)) as MemoryItem);
    const refusing = await createLettaAdapter({
      root,
      gitRunner: async (args, options) => {
        if (args.includes("commit"))
          return { code: 1, stdout: Buffer.alloc(0), stderr: "simulated commit failure" };
        const { runGit } = await import("../../src/letta/git.ts");
        return runGit(args, options);
      },
    });
    await expect(refusing.deleteIf(ref, digest)).rejects.toThrow(/simulated commit failure/);
    expect(await readFile(join(root, ref.key))).toEqual(bytes);
    expect(await tombstones(root)).toEqual([]);
    expect(await status(root)).toEqual([]);
  });

  test("a tombstone a stopped conditional delete left is put back by the next instance's first locked call", async () => {
    const root = await freshLettaRepo();
    const first = await createLettaAdapter({ root });
    const ref = await first.write(item(1));
    const path = join(root, ref.key);
    const bytes = await readFile(path);
    await rm(path);
    await writeFile(join(engramDir(root), `.${item(1).id}.md.4242.9.engram-del`), bytes);
    const next = await createLettaAdapter({ root });
    await next.write(item(2));
    expect((await next.read(ref))?.content).toBe("Fact number 1.");
    expect(await tombstones(root)).toEqual([]);
    expect(await status(root)).toEqual([]);
  });

  /** A repository with item 1, and the recreated text a staged writer puts at its path. */
  async function recreating() {
    const root = await freshLettaRepo();
    const first = await createLettaAdapter({ root });
    const ref = await first.write(item(1));
    const path = join(root, ref.key);
    const text = (await readFile(path, "utf8")).replaceAll(
      "Fact number 1.",
      "Written again by Letta's agent.",
    );
    const digest = recordDigest((await first.read(ref)) as MemoryItem);
    return { root, ref, path, text, digest };
  }
  const indexNames = async (root: string, n: number) =>
    (await readFile(join(engramDir(root), "MEMORY.md"), "utf8")).includes(`${item(n).id}.md`);

  test("a file recreated after the rename stands: changed, nothing committed, the index line kept (CDEL-2)", async () => {
    const env = await recreating();
    const adapter = await createLettaAdapter({
      root: env.root,
      afterMoveAside: () => writeFile(env.path, env.text),
    });
    const before = await commits(env.root);
    expect(await adapter.deleteIf(env.ref, env.digest)).toBe("changed");
    expect((await adapter.read(env.ref))?.content).toBe("Written again by Letta's agent.");
    expect(await commits(env.root)).toEqual(before);
    expect(await indexNames(env.root, 1)).toBe(true);
    expect(await tombstones(env.root)).toEqual([]);
  });

  test("a file recreated while the removal is committed stands: changed, and its index line is committed back (CDEL-2)", async () => {
    const env = await recreating();
    let armed = false;
    const adapter = await createLettaAdapter({
      root: env.root,
      afterMoveAside: async () => {
        armed = true;
      },
      // The writer lands once the commit has begun, after the check before it.
      gitRunner: async (args: readonly string[], options: GitOptions) => {
        if (armed && args.includes("cat-file")) {
          armed = false;
          await writeFile(env.path, env.text);
        }
        return runGit(args, options);
      },
    });
    expect(await adapter.deleteIf(env.ref, env.digest)).toBe("changed");
    expect((await adapter.read(env.ref))?.content).toBe("Written again by Letta's agent.");
    expect(await gitOut(env.root, "show", `HEAD:${env.ref.key}`)).toContain(
      "Written again by Letta's agent.",
    );
    expect(await indexNames(env.root, 1)).toBe(true);
    expect(await status(env.root)).toEqual([]);
    expect(await tombstones(env.root)).toEqual([]);
  });

  test("a refused commit never puts the moved file back over one recreated meanwhile (CDEL-2)", async () => {
    const env = await recreating();
    let armed = false;
    const adapter = await createLettaAdapter({
      root: env.root,
      afterMoveAside: async () => {
        armed = true;
      },
      gitRunner: async (args: readonly string[], options: GitOptions) => {
        if (armed && args.includes("cat-file")) {
          armed = false;
          await writeFile(env.path, env.text);
        }
        if (args.includes("commit"))
          return { code: 1, stdout: Buffer.alloc(0), stderr: "simulated commit failure" };
        return runGit(args, options);
      },
    });
    await expect(adapter.deleteIf(env.ref, env.digest)).rejects.toThrow(/simulated commit failure/);
    expect(await readFile(env.path, "utf8")).toBe(env.text);
    expect(await tombstones(env.root)).toEqual([]);
  });

  test("a tombstone judged gone is removed by recovery, never put back (CDEL-5)", async () => {
    const root = await freshLettaRepo();
    const first = await createLettaAdapter({ root });
    const ref = await first.write(item(1));
    const path = join(root, ref.key);
    const bytes = await readFile(path);
    await rm(path);
    await writeFile(join(engramDir(root), `.${item(1).id}.md.4242.10.engram-gone`), bytes);
    await first.write(item(2));
    expect(await first.read(ref)).toBeUndefined();
    expect(await tombstones(root)).toEqual([]);
  });

  test("a file recreated after git's commit returns stands: changed, and its index line is committed back (V-2)", async () => {
    const env = await recreating();
    let armed = false;
    const adapter = await createLettaAdapter({
      root: env.root,
      afterMoveAside: async () => {
        armed = true;
      },
      gitRunner: async (args: readonly string[], options: GitOptions) => {
        const r = await runGit(args, options);
        if (armed && args.includes("commit")) {
          armed = false;
          await writeFile(env.path, env.text);
        }
        return r;
      },
    });
    expect(await adapter.deleteIf(env.ref, env.digest)).toBe("changed");
    expect((await adapter.read(env.ref))?.content).toBe("Written again by Letta's agent.");
    expect(await indexNames(env.root, 1)).toBe(true);
    expect(await tombstones(env.root)).toEqual([]);
  });
});
