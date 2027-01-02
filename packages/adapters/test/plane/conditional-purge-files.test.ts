// Card CDEL, end to end on the files store: a record an offboarding found
// nowhere (its folder moved) is refused and purged by the next adoption, and
// the purge deletes it through the store's conditional delete. A person who
// rewrites the file with Claude Code's tools (no lock) after the store's
// compare keeps the edit, and the next adoption adopts it; with nothing in
// the way, the record goes.
import { readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type Adapter,
  adoptStoreItems,
  createPlane,
  itemById,
  type MemoryItem,
  migrate,
  offboard,
  openSqlite,
  type PlaneDeps,
  parsePolicy,
  type StoreRef,
} from "@engram/core";
import { afterAll, describe, expect, test } from "vitest";
import { tempFolder } from "../../../../scripts/test/temp.ts";
import { createFilesAdapter } from "../../src/files/index.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const PROFILE = resolve(HERE, "../../../pi-package/profiles/twin.yaml");
const AT = "2026-12-03T10:00:00Z";
const LATER = "2026-12-03T11:00:00Z";
const SECRET = "Dana's sister is Mira.";
const EDIT = "Dana moved to Porto, keep this.";
const PERSON = "person:dana";
const dana = {
  id: PERSON,
  level: "person" as const,
  memberships: [PERSON],
  source: "user" as const,
};
const hr = {
  id: "person:hr",
  level: "person" as const,
  memberships: ["person:hr", PERSON],
  source: "user" as const,
};
const ID = "01920000-0000-7000-8000-000000000001";

const dirs: string[] = [];
afterAll(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

async function setup() {
  const root = tempFolder("engram-cdel-plane-");
  dirs.push(root);
  let edit: (() => Promise<void>) | undefined;
  const adapter = createFilesAdapter({
    root,
    owner: "dana",
    beforeMoveAside: () => edit?.() ?? Promise.resolve(),
  });
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const policy = parsePolicy(await readFile(PROFILE, "utf8"), "twin.yaml");
  const deps: PlaneDeps = {
    db,
    adapter,
    policy,
    newId: () => `01920000-0000-7000-8000-${String(800_000 + ++n).padStart(12, "0")}`,
  };
  const item = {
    id: ID,
    class: "semantic",
    scope: PERSON,
    owner: PERSON,
    content: SECRET,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: PERSON },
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
  } as MemoryItem;
  expect((await createPlane(deps).write(dana, item, AT)).event.decision).toBe("allow");
  // The offboarding runs while the folder is moved: it finds the record nowhere.
  const moved: Adapter = Object.assign(Object.create(adapter) as Adapter, {
    read: async () => undefined,
    delete: async () => undefined,
    deleteIf: async () => "absent" as const,
  });
  const report = await offboard({ ...deps, adapter: moved }, hr, { person: PERSON, roles: [] }, AT);
  expect(report.erased.not_found_in_store.flatMap((r) => r.items)).toEqual([ID]);
  const ref: StoreRef = { adapter: adapter.name, key: `${ID}.md` };
  const path = join(root, ref.key);
  return {
    db,
    deps,
    adapter,
    ref,
    path,
    editAfterCompare: (fn: () => Promise<void>) => {
      edit = async () => {
        edit = undefined;
        await fn();
      };
    },
  };
}

describe("card CDEL: adoption's purge on the files store", () => {
  test("an edit made with a file tool after the store's compare survives the purge, and the next adoption adopts it", async () => {
    const env = await setup();
    expect((await env.adapter.read(env.ref))?.content).toBe(SECRET);
    env.editAfterCompare(async () => {
      const text = await readFile(env.path, "utf8");
      await writeFile(env.path, text.replaceAll(SECRET, EDIT));
    });
    const r = await adoptStoreItems(env.deps, dana, PERSON, LATER);
    expect(r).toMatchObject({ denied: 1, deferred: 1 });
    expect(r.denials[0]?.reason).toContain("the plane deletes the record from the store");
    expect((await env.adapter.read(env.ref))?.content).toBe(EDIT);
    const next = await adoptStoreItems(env.deps, dana, PERSON, LATER);
    expect(next).toMatchObject({ allowed: 1, denied: 0 });
    expect(itemById(env.db, ID)).toMatchObject({ content: EDIT, status: "active" });
  });

  test("with nothing in the way, the purge deletes the record", async () => {
    const env = await setup();
    const r = await adoptStoreItems(env.deps, dana, PERSON, LATER);
    expect(r).toMatchObject({ denied: 1, deferred: 0 });
    expect(await env.adapter.read(env.ref)).toBeUndefined();
    expect(itemById(env.db, ID)).toBeUndefined();
  });
});
