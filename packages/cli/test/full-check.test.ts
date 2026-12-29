// Card GV59d3: `engram read` says on stderr, before it starts, that it will read
// every file of a large store, and says nothing over a small one; its answer on
// stdout is the same either way.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CONTENT_FILES } from "@engram/adapters";
import { describe, expect, it } from "vitest";
import { cli, tempDir } from "./helpers.ts";

const LINE =
  /^engram: reading every file of the store \([0-9,]+\).*; this takes a while on a large store\n$/;

async function store(files: number) {
  const dir = await tempDir();
  const root = join(dir, "memory");
  mkdirSync(root);
  for (let i = 0; i < files; i++) writeFileSync(join(root, `n${i}.md`), `Note ${i}.`);
  const flags = ["--root", root, "--owner", "dana", "--db", join(dir, "engram.db")];
  const as = ["--as", "person:dana", "--member", "person:dana", "--json"];
  return (...more: string[]) => cli(["read", "note", ...flags, ...as, ...more]);
}

describe("a whole check of a store", () => {
  it("is said on stderr over a large store, and only when one is made", async () => {
    const read = await store(CONTENT_FILES + 1);
    const first = await read();
    expect(first.code, first.err).toBe(0);
    expect(first.err).toMatch(LINE);
    expect(() => JSON.parse(first.out)).not.toThrow();
    const next = await read();
    expect(next.err).toBe("");
    const full = await read("--full-check");
    expect(full.err).toMatch(LINE);
    const ids = (out: string) => JSON.parse(out).items.map((i: { id: string }) => i.id);
    expect(ids(full.out)).toEqual(ids(next.out));
  }, 120_000);

  it("is not said over a small one", async () => {
    const read = await store(3);
    expect((await read()).err).toBe("");
    expect((await read("--full-check")).err).toBe("");
  });
});
