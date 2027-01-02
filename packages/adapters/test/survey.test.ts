// Card GV59d3 (ADR 0077): what a store says of itself without its records
// being read (Adapter.survey), and what its stamps are worth on this machine's
// own file system. That its units read are its list and `matches` its search
// is every store's contract, in the conformance suite. Here the last part makes each kind of change to a file outside Engram
// and requires the stamp to show it or to be withheld; what ADR 0077 says a
// stamp cannot show is not claimed here.
import {
  chmodSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { tempFolder } from "../../../scripts/test/temp.ts";
import type { Adapter } from "../src/contract.ts";
import { createFilesAdapter } from "../src/files/index.ts";
import { createLettaAdapter } from "../src/letta/index.ts";
import { createMcpMemoryAdapter } from "../src/mcp-memory/index.ts";
import { joined, keepsChangeTimes, SETTLE_MS, Stamper, type StampSeams } from "../src/stamps.ts";
import { SETTLED } from "./conformance/registry.ts";

const dirs: string[] = [];
const fresh = () => {
  const dir = tempFolder("engram-survey-");
  dirs.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const settled = SETTLED;
const surveyed = async (adapter: Adapter) => {
  const s = await adapter.survey?.();
  if (s === undefined) throw new Error("no survey");
  const read = await s.read(s.units.map((u) => u.key));
  return { ...s, read, items: read.units.flatMap((u) => u.items) };
};

describe("what a survey says of the store it is of", () => {
  test("an adapter not asked for stamps offers no survey", async () => {
    expect(createFilesAdapter({ root: fresh(), owner: "omar" }).survey).toBeUndefined();
    expect(
      createMcpMemoryAdapter({ file: join(fresh(), "m.jsonl"), owner: "omar" }).survey,
    ).toBeUndefined();
    expect((await createLettaAdapter({ root: fresh() })).survey).toBeUndefined();
  });

  test("another owner, another option or another folder is another basis", async () => {
    const root = fresh();
    const basis = async (over: object) =>
      (await createFilesAdapter({ root, owner: "omar", check: "stamps", ...over }).survey?.())
        ?.basis;
    const all = await Promise.all([
      basis({}),
      basis({ owner: "sam" }),
      basis({ importValidFrom: "2026-01-01T00:00:00Z" }),
      basis({ importConfidence: 0.7 }),
      basis({ root: fresh() }),
    ]);
    expect(new Set(all).size).toBe(all.length);
    expect(await basis({})).toBe(all[0]);
  });

  test("a file that no longer reads is a unit with no record, no stamp and its reason", async () => {
    const root = fresh();
    const adapter = createFilesAdapter({
      root,
      owner: "omar",
      check: "stamps",
      stampSeams: settled,
    });
    writeFileSync(join(root, "good.md"), "A plain memory");
    writeFileSync(join(root, "bad.md"), "---\nname: [\n---\nbroken");
    const { read } = await surveyed(adapter);
    expect(read.units.map((u) => [u.key, u.items.length, u.stamp === null])).toEqual([
      ["bad.md", 0, true],
      ["good.md", 1, false],
    ]);
    await adapter.list("person:omar");
    expect(read.diagnostics).toEqual(adapter.diagnostics());
  });
});

describe("a small store is told by its files' bytes, which miss nothing", () => {
  const sized = async (root: string, over: StampSeams = {}) => {
    const adapter = createFilesAdapter({ root, owner: "omar", check: "stamps", stampSeams: over });
    return (await adapter.survey?.()) as NonNullable<
      Awaited<ReturnType<NonNullable<Adapter["survey"]>>>
    >;
  };

  test("the stamp is the bytes' alone: touched it stands, edited in any way it does not", async () => {
    const root = fresh();
    const path = join(root, "note.md");
    writeFileSync(path, "The build queue drains at noon.");
    const first = await sized(root);
    expect(first.certain).toBe(true);
    utimesSync(path, new Date(0), new Date(0));
    expect((await sized(root)).units).toEqual(first.units);
    // Just written, and its times put back: no clock is asked.
    const { atime, mtime } = statSync(path);
    writeFileSync(path, "The build queue drains at nine.");
    utimesSync(path, atime, mtime);
    expect((await sized(root)).units).not.toEqual(first.units);
    linkSync(path, join(root, "second.txt"));
    expect((await sized(root)).units).toEqual([{ key: "note.md", stamp: null }]);
  });

  test("past the number of files read before every read it is told by stats", async () => {
    const root = fresh();
    for (let i = 0; i < 4; i++) writeFileSync(join(root, `n${i}.md`), `note ${i}`);
    expect((await sized(root, { contentFiles: 4 })).certain).toBe(true);
    expect((await sized(root, { contentFiles: 3 })).certain).toBeUndefined();
  });
});

const believed = keepsChangeTimes(tmpdir());

describe.skipIf(!believed)("a file's stamp on this machine's file system", () => {
  /** A folder of one memory, its stamp as a read of it gives, and what the next survey says. */
  async function one() {
    const root = fresh();
    const path = join(root, "note.md");
    writeFileSync(path, "The build queue drains at noon.");
    const adapter = createFilesAdapter({
      root,
      owner: "omar",
      check: "stamps",
      stampSeams: settled,
    });
    const s = await surveyed(adapter);
    const good = s.read.units[0]?.stamp ?? null;
    expect(good).not.toBeNull();
    expect(s.units[0]?.stamp).toBe(good);
    // Clocks tick: what follows is not in the tick of what came before.
    await new Promise((done) => setTimeout(done, 40));
    const now = async () => {
      const units = (await adapter.survey?.())?.units ?? [];
      return units.find((u) => u.key === "note.md")?.stamp;
    };
    return { root, path, good, now };
  }

  test("an untouched file keeps it", async () => {
    const f = await one();
    readFileSync(f.path);
    readdirSync(f.root);
    expect(await f.now()).toBe(f.good);
  });

  test("an edit of the same size with the modification time put back shows", async () => {
    const f = await one();
    const { atime, mtime } = statSync(f.path);
    writeFileSync(f.path, "The build queue drains at nine.");
    utimesSync(f.path, atime, mtime);
    expect(statSync(f.path).size).toBe("The build queue drains at noon.".length);
    expect(await f.now()).not.toBe(f.good);
  });

  test("so does a file renamed over it, one swapped with another, and one gone and put back", async () => {
    const over = await one();
    const { atime, mtime } = statSync(over.path);
    writeFileSync(join(over.root, "new.tmp"), "The build queue drains at nine.");
    utimesSync(join(over.root, "new.tmp"), atime, mtime);
    renameSync(join(over.root, "new.tmp"), over.path);
    expect(await over.now()).not.toBe(over.good);

    const swap = await one();
    writeFileSync(join(swap.root, "other.md"), "The build queue drains at nine.");
    renameSync(swap.path, join(swap.root, "x.tmp"));
    renameSync(join(swap.root, "other.md"), swap.path);
    renameSync(join(swap.root, "x.tmp"), join(swap.root, "other.md"));
    expect(await swap.now()).not.toBe(swap.good);

    const back = await one();
    rmSync(back.path);
    expect(await back.now()).toBeUndefined();
    writeFileSync(back.path, "The build queue drains at noon.");
    expect(await back.now()).not.toBe(back.good);
  });

  test("a change of times or mode alone shows, so nothing is hidden behind one", async () => {
    const times = await one();
    utimesSync(times.path, new Date(0), new Date(0));
    expect(await times.now()).not.toBe(times.good);
    const mode = await one();
    chmodSync(mode.path, 0o444);
    expect(await mode.now()).not.toBe(mode.good);
    chmodSync(mode.path, 0o666);
  });

  test("a second name, a link or a folder in its place is a unit in doubt", async () => {
    const hard = await one();
    linkSync(hard.path, join(hard.root, "second.md"));
    expect(await hard.now()).toBeNull();
    const folder = await one();
    rmSync(folder.path);
    mkdirSync(folder.path);
    expect(await folder.now()).toBeNull();
    const link = await one();
    renameSync(link.path, join(link.root, "real.txt"));
    try {
      symlinkSync(join(link.root, "real.txt"), link.path, "file");
    } catch (e) {
      // Windows makes a symbolic link only for a user allowed to.
      if ((e as NodeJS.ErrnoException).code === "EPERM") return;
      throw e;
    }
    expect(await link.now()).toBeNull();
  });

  test("a file changed too recently is read, and believed only once it has settled", async () => {
    const root = fresh();
    const path = join(root, "note.md");
    writeFileSync(path, "fresh");
    let clock = Number(statSync(path, { bigint: true }).ctimeNs / 1_000_000n);
    const stamp = () => {
      const s = new Stamper(root, { now: () => clock });
      return s.good(path, s.of(path), s.now());
    };
    expect(stamp()).toBeNull();
    clock += SETTLE_MS - 1;
    expect(stamp()).toBeNull();
    clock += 2;
    expect(stamp()).not.toBeNull();
    // A clock put back before the change believes nothing.
    clock -= 60_000;
    expect(stamp()).toBeNull();
  });

  test("a file changed while it was read is not believed", () => {
    const root = fresh();
    const path = join(root, "note.md");
    writeFileSync(path, "one");
    const s = new Stamper(root, settled);
    const before = s.of(path);
    writeFileSync(path, "two, longer");
    expect(s.good(path, before, s.now())).toBeNull();
  });

  test("a file system not known, or one with no change time, is never believed", () => {
    const root = fresh();
    const path = join(root, "note.md");
    writeFileSync(path, "one");
    expect(new Stamper(root, { ...settled, trusted: () => false }).of(path)).toBeNull();
    const none = (p: string) => ({
      ...statSync(p, { bigint: true }),
      isFile: () => true,
      ctimeNs: 0n,
    });
    expect(new Stamper(root, { ...settled, lstat: none as never }).of(path)).toBeNull();
    // FAT and exFAT, should a driver give one: a time by steps of 10 ms or more.
    const stats = (ctimeNs: bigint) => () => ({ ...none(path), ctimeNs });
    const at = (ctimeNs: bigint) =>
      new Stamper(root, { ...settled, lstat: stats(ctimeNs) as never }).of(path);
    for (const step of [2_000_000_000n, 1_000_000_000n, 10_000_000n])
      expect(at(1_800_000_000_000_000_000n + step)).toBeNull();
    expect(at(1_800_000_000_123_456_700n)).not.toBeNull();
    expect(keepsChangeTimes(join(root, "nowhere", "at", "all"))).toBe(false);
  });
});

test("callers who ask while a look runs share the next one, which begins after they asked", async () => {
  let begun = 0;
  const waiting: (() => void)[] = [];
  const look = joined(async () => {
    const mine = ++begun;
    await new Promise<void>((done) => waiting.push(done));
    return mine;
  });
  const first = look();
  const rest = [look(), look(), look()];
  expect(begun).toBe(1);
  waiting.shift()?.();
  expect(await first).toBe(1);
  await new Promise((done) => setImmediate(done));
  expect(begun).toBe(2);
  waiting.shift()?.();
  expect(await Promise.all(rest)).toEqual([2, 2, 2]);
  const alone = look();
  expect(begun).toBe(3);
  waiting.shift()?.();
  expect(await alone).toBe(3);
});
