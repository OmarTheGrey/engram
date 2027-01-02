// Card CDEL: the mcp-memory adapter's conditional delete beyond the
// conformance suite. It compares and rewrites the file under the lock the
// MCP memory server takes, so a record the server or a person changed since
// the digest was taken is kept; an imported record (an observation the
// server wrote) is refused for good, as delete refuses it; and an item line a
// client added observations to keeps them, as a delete keeps them.
import { readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isNotDeletable, type MemoryItem, recordDigest, type StoreRef } from "@engram/core";
import { afterAll, describe, expect, test } from "vitest";
import { tempFolder } from "../../../../scripts/test/temp.ts";
import { createMcpMemoryAdapter } from "../../src/mcp-memory/index.ts";
import { addObservations, serverWrite } from "./server-format.ts";

const FIXTURE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../fixtures/stores/mcp-memory/memory.jsonl",
);
const dirs: string[] = [];
afterAll(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

async function workspace(): Promise<string> {
  const dir = tempFolder("engram-cdel-mcp-");
  dirs.push(dir);
  const file = join(dir, "memory.jsonl");
  await writeFile(file, await readFile(FIXTURE));
  return file;
}

const open = (file: string) =>
  createMcpMemoryAdapter({ file, owner: "dana", importValidFrom: "2026-11-01T00:00:00Z" });

const id = (n: number) => `01920000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const item = (n: number, content: string): MemoryItem =>
  ({
    id: id(n),
    class: "semantic",
    scope: "person:dana",
    owner: "person:dana",
    content,
    provenance: {
      kind: "user",
      ref: "doc/1",
      hash: `sha256:${"0".repeat(64)}`,
      actor: "person:dana",
    },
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

describe("card CDEL: the mcp-memory adapter's conditional delete", () => {
  test("a record the server rewrote since the digest was taken is kept", async () => {
    const file = await workspace();
    const adapter = open(file);
    const ref = await adapter.write(item(1, "Dana's sister is Mira."));
    const digest = recordDigest((await adapter.read(ref)) as MemoryItem);
    // Another Engram writer (or the plane on another handle) rewrites it.
    await open(file).write({ ...item(1, "Dana moved to Porto."), version: 2 } as MemoryItem);
    expect(await adapter.deleteIf(ref, digest)).toBe("changed");
    expect((await adapter.read(ref))?.content).toBe("Dana moved to Porto.");
  });

  test("an item line a client added observations to keeps them; only the item leaves", async () => {
    const file = await workspace();
    const adapter = open(file);
    const ref = await adapter.write(item(2, "fact number 2"));
    await serverWrite(file, (g) => addObservations(g, `engram:${id(2)}`, ["seen by a client"]));
    const digest = recordDigest((await adapter.read(ref)) as MemoryItem);
    expect(await adapter.deleteIf(ref, digest)).toBe("deleted");
    expect(await adapter.read(ref)).toBeUndefined();
    const text = await readFile(file, "utf8");
    expect(text).toContain("seen by a client");
    expect(text).not.toContain("fact number 2");
  });

  test("an imported record is refused for good, as delete refuses it", async () => {
    const file = await workspace();
    const adapter = open(file);
    const imported = (await adapter.list("person:dana")).find(
      (i) => !i.store_ref?.key.startsWith("item/"),
    ) as MemoryItem;
    expect(imported).toBeDefined();
    const before = await readFile(file);
    const refused = await adapter
      .deleteIf(imported.store_ref as StoreRef, recordDigest(imported))
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    expect(isNotDeletable(refused)).toBe(true);
    expect(await readFile(file)).toEqual(before);
  });

  test("a line copying the id whose item does not parse goes, as the plain delete takes it, and the answer is absent (CDEL-9)", async () => {
    const file = await workspace();
    const adapter = open(file);
    const copy = JSON.stringify({
      type: "entity",
      name: `engram:${id(3)}`,
      entityType: "engram",
      observations: [],
      engram: { id: id(3), content: "Dana's sister is Mira." },
    });
    await writeFile(
      file,
      `${(await readFile(file, "utf8")).trimEnd()}
${copy}
`,
    );
    const ref: StoreRef = { adapter: adapter.name, key: `item/${id(3)}` };
    expect(await adapter.read(ref)).toBeUndefined();
    expect(await adapter.deleteIf(ref, "sha256:none")).toBe("absent");
    expect(await readFile(file, "utf8")).not.toContain("Dana's sister is Mira.");
  });
});
