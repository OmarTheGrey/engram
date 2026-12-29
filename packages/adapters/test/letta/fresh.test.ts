// The Letta adapter in a folder that is its caller's own (card GV59c's review;
// LettaAdapterOptions.fresh, engram doctor's probe): it asks git less and
// leaves the same repository, but for the layout's commit, which is the first
// item's. And who commits is asked again when git could not say.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runGit } from "../../src/letta/git.ts";
import { createLettaAdapter, type LettaAdapterOptions } from "../../src/letta/index.ts";
import { commits, gitOut, item, tempDir } from "./helpers.ts";

/** An adapter whose git calls after its opening are kept. */
async function counting(options: LettaAdapterOptions) {
  const calls: string[] = [];
  const adapter = await createLettaAdapter({
    ...options,
    gitRunner: (args, o) => {
      calls.push(args.find((a) => !a.startsWith("-") && !a.includes("=")) as string);
      return runGit(args, o);
    },
  });
  return { adapter, calls };
}

/** Every file of HEAD with its content, and of the working tree. */
async function held(root: string) {
  const names = (await gitOut(root, "ls-tree", "-r", "--name-only", "HEAD"))
    .split("\n")
    .filter(Boolean);
  const head = await Promise.all(names.map((n) => gitOut(root, "show", `HEAD:${n}`)));
  const tree = await Promise.all(names.map((n) => readFile(join(root, n), "utf8")));
  const engram = (await readdir(join(root, "engram"))).sort();
  return { names, head, tree, engram, status: await gitOut(root, "status", "--porcelain") };
}

describe("a folder of the caller's own", () => {
  it("holds, after each call, what any other repository would, with a third of the calls to git", async () => {
    const roots = { fresh: await tempDir(), other: await tempDir() };
    const fresh = await counting({ root: roots.fresh, fresh: true });
    const other = await counting({ root: roots.other });
    const same = async () => expect(await held(roots.fresh)).toEqual(await held(roots.other));
    const both = async <T>(call: (a: typeof fresh.adapter) => Promise<T>) => {
      const [a, b] = [await call(fresh.adapter), await call(other.adapter)];
      expect(a).toEqual(b);
      return a;
    };
    const ref = await both((a) => a.write(item(1)));
    await same();
    expect((await both((a) => a.history?.(ref) ?? Promise.resolve([]))).length).toBe(1);
    await both((a) => a.write(item(1, { version: 2, content: "Changed." })));
    await both((a) => a.write(item(2)));
    await same();
    expect((await both((a) => a.history?.(ref) ?? Promise.resolve([]))).length).toBe(2);
    await both((a) => a.write(item(2)));
    await both((a) => a.delete(ref));
    expect(await both((a) => a.read(ref))).toBeUndefined();
    await same();
    // The layout's own commit is the one fewer.
    expect((await commits(roots.fresh)).length).toBe((await commits(roots.other)).length - 1);
    const said = async (root: string) =>
      (await gitOut(root, "log", "--reverse", "--format=%an <%ae> %s")).split("\n").filter(Boolean);
    expect(await said(roots.fresh)).toEqual((await said(roots.other)).slice(1));
    // HEAD is never read for a write, since it holds what this adapter put there.
    const writes = fresh.calls.filter((c) => c !== "log" && c !== "config");
    expect(writes).toEqual([
      ...["add", "commit"],
      ...["cat-file"], // the first history
      "commit",
      ...["add", "commit"],
      ...["cat-file"], // the second
      "commit",
    ]);
  }, 120_000);

  it("is refused when it is not empty", async () => {
    const root = await tempDir();
    await writeFile(join(root, "a.md"), "x");
    await expect(createLettaAdapter({ root, fresh: true })).rejects.toThrow("not the empty folder");
    const bare = await tempDir();
    await mkdir(join(bare, ".git"));
    await expect(createLettaAdapter({ root: bare, fresh: true })).rejects.toThrow("not the empty");
  });
});

describe("the history of an item", () => {
  it("takes two calls, and none is a failure where nothing was committed", async () => {
    const root = await tempDir();
    await gitOut(root, "init", "--quiet");
    const { adapter, calls } = await counting({ root, create: false });
    expect(await adapter.history?.({ adapter: "letta", key: `engram/${item(1).id}.md` })).toEqual(
      [],
    );
    expect(calls).toEqual(["log", "rev-parse"]);
    const written = await counting({ root });
    const ref = await written.adapter.write(item(1));
    written.calls.length = 0;
    expect(await written.adapter.history?.(ref)).toHaveLength(1);
    expect(written.calls).toEqual(["log", "cat-file"]);
  }, 60_000);
});

describe("who commits", () => {
  it("is asked again after git failed to say, and once when it said", async () => {
    const root = await tempDir();
    let asked = 0;
    let failing: "rejects" | "fails" | undefined = "rejects";
    const adapter = await createLettaAdapter({
      root,
      gitRunner: (args, o) => {
        if (args[0] !== "config") return runGit(args, o);
        asked++;
        if (failing === "rejects") return Promise.reject(new Error("too many open files"));
        if (failing === "fails")
          return Promise.resolve({ code: 128, stdout: Buffer.alloc(0), stderr: "locked" });
        return runGit(args, o);
      },
    }).catch((e: Error) => e);
    // The layout's commit needs it, so the opening fails and says so; the next one asks again.
    expect((adapter as Error).message).toContain("too many open files");
    const again = await createLettaAdapter({
      root,
      gitRunner: (args, o) => {
        if (args[0] !== "config") return runGit(args, o);
        asked++;
        if (failing === "fails")
          return Promise.resolve({ code: 128, stdout: Buffer.alloc(0), stderr: "locked" });
        if (failing === "rejects") return Promise.reject(new Error("too many open files"));
        return runGit(args, o);
      },
      create: false,
    });
    await expect(again.write(item(1))).rejects.toThrow("too many open files");
    expect(await again.read({ adapter: "letta", key: `engram/${item(1).id}.md` })).toBeUndefined();
    failing = "fails";
    await again.write(item(1));
    asked = 0;
    failing = undefined;
    await again.write(item(2));
    expect(asked).toBe(1);
    await again.write(item(3));
    expect(asked).toBe(1);
  }, 120_000);
});
