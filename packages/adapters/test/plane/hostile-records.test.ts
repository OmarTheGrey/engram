// Card GV72, ADR 0079: what anyone may leave in a store puts no scope out of
// service. Over every adapter the conformance suite runs on, a store that
// holds records whose owner no database keeps as it is, and one nested far too
// deep, beside sound ones: the sound ones are adopted and read by any member,
// each odd one is refused alone, once, or is one the store itself says it
// cannot read, and the next adoption finds nothing to do.
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Actor,
  type Adapter,
  adoptStoreItems,
  allEvents,
  createPlane,
  keepDigestKey,
  loadPreset,
  type MemoryItem,
  migrate,
  openSqlite,
  type PlaneDeps,
  TEXT_ID,
} from "@engram/core";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createFilesAdapter } from "../../src/files/index.ts";
import { createMcpMemoryAdapter } from "../../src/mcp-memory/index.ts";
import { ADAPTERS, cleanupAdapters, setupAdapters } from "../conformance/registry.ts";

const AT = "2026-12-29T12:00:00Z";
const id = (n: number) => `01920000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const SCOPE = "person:omar";
const OMAR: Actor = { id: SCOPE, level: "person", memberships: [SCOPE], source: "user" };
const nested = (levels: number) => {
  let v: unknown = "amber";
  for (let i = 0; i < levels; i++) v = { a: v };
  return v;
};
const item = (n: number, over: Record<string, unknown> = {}) =>
  ({
    id: id(n),
    class: "semantic",
    scope: SCOPE,
    owner: SCOPE,
    content: `amber ${n}`,
    provenance: { kind: "import", ref: "doc", hash: `sha256:${"0".repeat(64)}`, actor: SCOPE },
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
    ...over,
  }) as MemoryItem;
/** A store that keeps ids as UTF-8 gives half of a pair back as U+FFFD: refused as either. */
const ODD: Record<string, unknown>[] = [
  { owner: "person:a\ud83d" },
  { owner: "person:a\u0000b" },
  { owner: "person:a\ufffd" },
  { content: nested(65) },
  { content: nested(1000) },
];

const dirs: string[] = [];
const fresh = () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-hostile-records-"));
  dirs.push(dir);
  return dir;
};
beforeAll(setupAdapters, 60_000);
afterAll(() => {
  cleanupAdapters();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** Adopts the store twice and reads it: what a member is given, and what was refused. */
async function adopted(adapter: Adapter) {
  const db = openSqlite(":memory:");
  migrate(db);
  // With it, a store that says what changed in it is asked that alone (card GV59d3).
  const digest = keepDigestKey(db, { newKey: () => new Uint8Array(32).fill(7) });
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter,
    policy: loadPreset("medium"),
    digest,
    newId: () => id(900_000 + ++n),
  };
  const first = await adoptStoreItems(deps, OMAR, SCOPE, AT);
  const length = allEvents(db).length;
  const second = await adoptStoreItems(deps, OMAR, SCOPE, AT);
  expect(second).toMatchObject({ allowed: 0, denied: 0, retired: 0, deferred: 0 });
  expect(allEvents(db)).toHaveLength(length);
  const plane = createPlane(deps);
  const { items } = await plane.read(OMAR, { at: AT });
  // The store's own search, over the same records.
  const found = await plane.read(OMAR, { text: "amber", at: AT });
  expect(found.items.length).toBeLessThanOrEqual(items.length);
  const denials = first.denials.map((d) => [d.item_id, d.policy_id]);
  db.close();
  return { given: items.map((i) => i.id).sort(), denials };
}

describe("a store that holds records no database keeps as they are", () => {
  for (const { name, factory } of ADAPTERS)
    test(`${name}: each is refused alone, and the others are read`, async () => {
      const adapter = await factory();
      await adapter.write(item(1));
      for (const [i, over] of ODD.entries()) await adapter.write(item(i + 2, over));
      await adapter.write(item(50));
      const { given, denials } = await adopted(adapter);
      expect(given).toEqual([id(1), id(50)]);
      expect(denials.sort()).toEqual(ODD.map((_, i) => [id(i + 2), TEXT_ID]));
    }, 60_000);

  // Deeper than an item's own check goes: the adapter says it cannot read it.
  test("a memory file nested past the check is one the store cannot read", async () => {
    const root = fresh();
    const adapter = createFilesAdapter({ root, owner: "omar" });
    for (const n of [1, 2, 3]) await adapter.write(item(n, { content: { v: n } }));
    const path = join(root, `${id(2)}.md`);
    const text = readFileSync(path, "utf8");
    const at = text.lastIndexOf("---\n") + 4;
    writeFileSync(path, `${text.slice(0, at)}${'{"a":'.repeat(20_000)}1${"}".repeat(20_000)}`);
    expect(await adopted(adapter)).toEqual({ given: [id(1), id(3)], denials: [] });
    expect(adapter.diagnostics?.().map((d) => d.key)).toEqual([`${id(2)}.md`]);
  });

  test("a line of an MCP memory file nested past the check is one the store cannot read", async () => {
    const file = join(fresh(), "memory.jsonl");
    const adapter = createMcpMemoryAdapter({ file, owner: "omar" });
    await adapter.write(item(1));
    const deep = `${'{"a":'.repeat(20_000)}1${"}".repeat(20_000)}`;
    const { store_ref: _ref, content: _content, ...fields } = item(2);
    const engram = `${JSON.stringify(fields).slice(0, -1)},"content":${deep}}`;
    const line = JSON.stringify({
      type: "entity",
      name: `engram:${id(2)}`,
      entityType: "engram-memory",
      observations: ["amber note"],
    });
    const own = JSON.parse(readFileSync(file, "utf8").split("\n")[0] as string) as { name: string };
    const name = own.name.replace(id(1), id(2));
    appendFileSync(
      file,
      `\n${line.replace(`"engram:${id(2)}"`, JSON.stringify(name)).slice(0, -1)},"engram":${engram}}`,
    );
    const { given, denials } = await adopted(adapter);
    expect(given).toContain(id(1));
    expect(denials).toEqual([]);
    expect(adapter.diagnostics?.().map((d) => d.reason)).toEqual([
      expect.stringMatching(/does not hold a valid item: it is nested too deep/),
    ]);
    // The line is its writer's, and stays as it was through a write beside it.
    await adapter.write(item(3));
    expect(readFileSync(file, "utf8")).toContain(deep);
  });
});
