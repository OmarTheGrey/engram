// Card GV62 on the command line and over the local stores: what can put a
// label on an item (a JSON item, a bundle, a memory file), and that no command
// that makes a version of one drops it. One test per path, so a failing name
// is a path that dropped a label.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { currentItems, itemById, type MemoryItem, openSqlite } from "@engram/core";
import { describe, expect, it } from "vitest";
import { cli, tempDir, testId } from "./helpers.ts";

const ITEM = testId(6201);
const HIGH = { sensitivity: "sensitive", category: "health" } as const;

async function workspace() {
  const root = await tempDir();
  const dir = await tempDir();
  const log = join(dir, "engram.db");
  const dana = [
    ...["--root", root, "--owner", "dana", "--db", log, "--policy", "medium"],
    ...["--as", "person:dana", "--member", "person:dana", "--member", "team:x"],
  ];
  const held = (itemId = ITEM): MemoryItem => {
    const db = openSqlite(log, { readOnly: true });
    try {
      return itemById(db, itemId) as MemoryItem;
    } finally {
      db.close();
    }
  };
  const all = (): MemoryItem[] => {
    const db = openSqlite(log, { readOnly: true });
    try {
      return currentItems(db);
    } finally {
      db.close();
    }
  };
  const json = async (value: unknown) => {
    const file = join(await tempDir(), "item.json");
    writeFileSync(file, JSON.stringify(value));
    return file;
  };
  // The bundle commands read the log alone: they take no store.
  const flags = (command: string | undefined) =>
    command === "export" ? dana.slice(dana.indexOf("--db")) : dana;
  const run = async (...args: string[]) => {
    const r = await cli([...args, ...flags(args[0])]);
    return { ...r, said: `${args[0]}: ${r.out}${r.err}`.slice(0, 700) };
  };
  return { root, held, all, json, run };
}
type Workspace = Awaited<ReturnType<typeof workspace>>;
const label = (i: MemoryItem) => `${i?.sensitivity ?? "none"} ${i?.category ?? "none"}`;

/** The memory file of `itemId` in a files store. */
const fileOf = (root: string, itemId = ITEM) =>
  join(
    root,
    readdirSync(root, { recursive: true })
      .map(String)
      .find((f) => f.includes(itemId)) as string,
  );

/** A labelled item of dana's in her files store. */
async function labelled(w: Workspace) {
  const file = await w.json({ content: "tea at ten", valid_from: "2026-10-01T00:00:00Z", ...HIGH });
  const made = await w.run("write", "--id", ITEM, "--scope", "person:dana", "--file", file);
  expect(made.code, made.said).toBe(0);
  expect(label(w.held())).toBe("sensitive health");
}

describe("what can put a label on an item", () => {
  it("a memory file in Engram's own format that states one, new to the store, adopted at the next read", async () => {
    const from = await workspace();
    await labelled(from);
    const w = await workspace();
    const path = fileOf(from.root);
    writeFileSync(join(w.root, basename(path)), readFileSync(path));
    const r = await w.run("read");
    expect(r.code, r.said).toBe(0);
    expect(label(w.held())).toBe("sensitive health");
  });

  it("engram write --file, a JSON item that states one", async () => {
    const w = await workspace();
    const file = await w.json({ content: "tea at ten", ...HIGH });
    const r = await w.run("write", "--id", ITEM, "--scope", "person:dana", "--file", file);
    expect(r.code, r.said).toBe(0);
    expect(label(w.held())).toBe("sensitive health");
  });

  it("not a person's own Markdown header, whose fields are not Engram's", async () => {
    const w = await workspace();
    writeFileSync(
      join(w.root, "tea.md"),
      "---\nname: tea\ndescription: tea\ntype: project\nsensitivity: sensitive\ncategory: health\n---\n\nTea at ten.\n",
    );
    const r = await w.run("read");
    expect(r.code, r.said).toBe(0);
    const [made, ...more] = w.all();
    expect(more).toEqual([]);
    expect(JSON.stringify(made?.content)).toContain("Tea at ten");
    expect(label(made as MemoryItem)).toBe("none none");
  });

  it("engram write --file stores an unlabelled item at version 1, whatever version the file states, and a labelled one at 2", async () => {
    const stored = async (item: Record<string, unknown>) => {
      const w = await workspace();
      const file = await w.json({ content: "tea at ten", ...item });
      const r = await w.run("write", "--id", ITEM, "--scope", "person:dana", "--file", file);
      expect(r.code, r.said).toBe(0);
      const { store_ref: _r, ...held } = w.held();
      return { version: held.schema_version, item: JSON.stringify(held) };
    };
    const plain = await stored({});
    expect(plain.version).toBe(1);
    expect(plain.item).not.toMatch(/sensitivity|category/);
    for (const schema_version of [1, 2]) expect(await stored({ schema_version })).toEqual(plain);
    expect((await stored(HIGH)).version).toBe(2);
    expect((await stored({ ...HIGH, schema_version: 2 })).version).toBe(2);
  });

  it("engram import, a bundle whose row holds one", async () => {
    const w = await workspace();
    await labelled(w);
    const bundle = join(await tempDir(), "dana.jsonl");
    const out = await w.run("export", "--out", bundle);
    expect(out.code, out.said).toBe(0);
    const other = await workspace();
    const r = await other.run("import", bundle, "--json");
    expect(r.code, r.said).toBe(0);
    const made = /[0-9a-f]{8}-[0-9a-f-]{27}/g;
    const ids = [...new Set(r.out.match(made) ?? [])].filter((i) => i !== ITEM);
    expect(
      ids
        .map((i) => other.held(i))
        .filter(Boolean)
        .map(label),
    ).toContain("sensitive health");
  });
});

describe("a command that makes a version of an item keeps its label", () => {
  it("engram write --file, the next version with no label stated", async () => {
    const w = await workspace();
    await labelled(w);
    const { sensitivity: _s, category: _c, ...bare } = w.held();
    const file = await w.json({ ...bare, content: "tea at eleven", version: w.held().version + 1 });
    const r = await w.run("write", "--file", file);
    expect(r.code, r.said).toBe(0);
    expect([w.held().content, label(w.held())]).toEqual(["tea at eleven", "sensitive health"]);
  });

  it("engram write --file --valid-to, a close of the item as it was read", async () => {
    const w = await workspace();
    await labelled(w);
    const file = await w.json({ ...w.held(), version: w.held().version + 1 });
    const r = await w.run("write", "--file", file, "--valid-to", "2027-10-20T00:00:00Z");
    expect(r.code, r.said).toBe(0);
    expect(w.held().valid_to).not.toBeNull();
    expect(label(w.held())).toBe("sensitive health");
  });

  it("engram grants --add", async () => {
    const w = await workspace();
    await labelled(w);
    const version = w.held().version;
    const r = await w.run(
      "grants",
      ITEM,
      "--add",
      "person:sam,class=semantic,mode=read,expires=2027-01-01T00:00:00Z",
    );
    expect(r.code, r.said).toBe(0);
    expect([w.held().version, label(w.held())]).toEqual([version + 1, "sensitive health"]);
  });

  it("engram supersede --accept, the older item's close", async () => {
    const w = await workspace();
    await labelled(w);
    const newer = testId(6202);
    const file = await w.json({
      content: "tea at noon",
      lineage: [ITEM],
    });
    const made = await w.run("write", "--id", newer, "--scope", "person:dana", "--file", file);
    expect(made.code, made.said).toBe(0);
    const r = await w.run("supersede", newer, "--accept", ITEM);
    expect(r.code, r.said).toBe(0);
    expect(w.held().valid_to).not.toBeNull();
    expect(label(w.held())).toBe("sensitive health");
  });

  it("an edit of the memory file that takes the label out, adopted at the next read", async () => {
    const w = await workspace();
    await labelled(w);
    const path = fileOf(w.root);
    const text = readFileSync(path, "utf8");
    const plain = text
      .replace(/^.*(sensitivity|category)"?:.*\n/gm, "")
      .replace(/(schema_version"?: ?)2/, "$11");
    expect(plain).not.toBe(text);
    writeFileSync(path, plain);
    for (let i = 0; i < 2; i++) await w.run("read");
    expect(label(w.held())).toBe("sensitive health");
  });
});
