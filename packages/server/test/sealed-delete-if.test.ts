// Card GV71: the opener's sealing wrapper, built on first use, forwards the
// store's conditional delete (ADR 0059), so under erasure.mode shred an edit
// made outside Engram while adoption purges an erased record is kept, as it
// is without shredding. The store is a real files store; the edit is made
// through its own seams: once the delete holds the folder lock, which every
// delete passes, and between its compare and its removal.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFilesAdapter, sealFilesAdapter } from "@engram/adapters";
import {
  type Actor,
  type Adapter,
  adoptStoreItems,
  createPlane,
  loadPreset,
  type MemoryItem,
  offboard,
  type PlaneDeps,
  type StoreRef,
} from "@engram/core";
import { afterAll, describe, expect, test } from "vitest";
import { createOperatorKeyFile, OPERATOR_KEY_ENV } from "../src/operator-key.ts";
import {
  type LocalWorkspace,
  openStore,
  openWorkspace,
  sealedOnFirstUse,
} from "../src/workspace.ts";
import { id } from "./helpers.ts";

const AT = "2026-12-29T10:00:00.000Z";
const LATER = "2026-12-29T11:00:00.000Z";
const PERSON = "person:dana";
const DANA: Actor = { id: PERSON, level: "person", memberships: [PERSON], source: "user" };
const HR: Actor = {
  id: "person:hr",
  level: "person",
  memberships: ["person:hr", PERSON],
  source: "user",
};
const SECRET = "dana's locker code is 4812";
const EDIT = "Dana moved to Porto, keep this.";
const ID = id(971);

const dirs: string[] = [];
const open: LocalWorkspace[] = [];
const temp = (what: string) => {
  const dir = mkdtempSync(join(tmpdir(), `engram-gv71-${what}-`));
  dirs.push(dir);
  return dir;
};
afterAll(() => {
  for (const ws of open) ws.close();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A workspace the opener opens under erasure.mode shred, with its operator key and no real home. */
function shredWorkspace(store: "files" | "letta", root: string): LocalWorkspace {
  const policy = join(temp("policy"), "shred.yaml");
  writeFileSync(policy, JSON.stringify({ ...loadPreset("medium"), erasure: { mode: "shred" } }));
  let n = 0;
  const ws = openWorkspace({
    policy,
    store,
    root,
    owner: "dana",
    db: join(temp("log"), "engram.db"),
    cwd: temp("cwd"),
    home: temp("home"),
    env: { [OPERATOR_KEY_ENV]: createOperatorKeyFile(join(temp("keys"), "op.key")).path },
    newId: () => id(5000 + ++n),
  });
  open.push(ws);
  return ws;
}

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

/** Dana is erased while her folder is moved, and her sealed file comes back under the erased id. */
async function erasedWithAFileBack() {
  const root = temp("root");
  const ws = shredWorkspace("files", root);
  const seams: { locked?: () => void; compared?: () => void } = {};
  /** Runs a seam's edit once: the purge meets one outside writer. */
  const once = (name: keyof typeof seams) => async () => {
    const edit = seams[name];
    delete seams[name];
    edit?.();
  };
  const inner = createFilesAdapter({
    root,
    owner: "dana",
    lockSeams: { afterAcquire: once("locked") },
    beforeMoveAside: once("compared"),
  });
  const adapter = sealedOnFirstUse(inner, () => ws.deps.db, sealFilesAdapter);
  const { db, digest, keyProvider, policy, newId } = ws.deps;
  const deps = { db, digest, keyProvider, policy, newId, adapter } as PlaneDeps;
  expect((await createPlane(deps).write(DANA, item, AT)).event.decision).toBe("allow");
  const path = join(root, `${ID}.md`);
  expect(readFileSync(path, "utf8")).not.toContain(SECRET);
  const moved: Adapter = Object.assign(Object.create(adapter) as Adapter, {
    read: async () => undefined,
    delete: async () => undefined,
    deleteIf: async () => "absent" as const,
  });
  const report = await offboard({ ...deps, adapter: moved }, HR, { person: PERSON, roles: [] }, AT);
  expect(report.erased.not_found_in_store.flatMap((r) => r.items)).toEqual([ID]);
  const ref: StoreRef = { adapter: adapter.name, key: `${ID}.md` };
  /** The person rewrites the file by hand, in the clear, taking no lock. */
  const edit = async () => {
    const sealed = (await inner.read(ref))?.content as string;
    const text = readFileSync(path, "utf8");
    expect(text).toContain(sealed);
    return () => writeFileSync(path, text.replaceAll(sealed, EDIT));
  };
  return { deps, inner, ref, path, seams, edit };
}

describe("card GV71: a purge under erasure.mode shred, through the opener's wrapper", () => {
  for (const [seam, when] of [
    ["locked", "as the store's delete begins"],
    ["compared", "after the store's compare"],
  ] as const)
    test(`an outside edit made ${when} is kept`, async () => {
      const env = await erasedWithAFileBack();
      env.seams[seam] = await env.edit();
      const r = await adoptStoreItems(env.deps, DANA, PERSON, LATER);
      expect(r.denials[0]?.reason).toContain("the plane deletes the record from the store");
      expect(existsSync(env.path)).toBe(true);
      expect((await env.inner.read(env.ref))?.content).toBe(EDIT);
      expect(r).toMatchObject({ denied: 1, deferred: 1 });
      expect(env.seams[seam]).toBeUndefined();
      // The next adoption judges the edit, with an event of its own, and leaves the file to the person.
      const next = await adoptStoreItems(env.deps, DANA, PERSON, LATER);
      expect(next.denials.map((d) => d.policy_id)).toEqual(["engram/erasure/shredded"]);
      expect((await env.inner.read(env.ref))?.content).toBe(EDIT);
    });

  test("with no edit the sealed record goes", async () => {
    const env = await erasedWithAFileBack();
    const r = await adoptStoreItems(env.deps, DANA, PERSON, LATER);
    expect(r).toMatchObject({ denied: 1, deferred: 0 });
    expect(existsSync(env.path)).toBe(false);
  });
});

/** Every method `adapter` has, whatever it is named. */
const methods = (adapter: Adapter) =>
  Object.entries(adapter)
    .flatMap(([name, value]) => (typeof value === "function" ? [name] : []))
    .sort();

describe("card GV71: the opener's wrapper has every method its store has", () => {
  for (const store of ["files", "letta"] as const)
    test(`over the ${store} store`, () => {
      const root = temp(`${store}-root`);
      // Asked what changed in it, as the opener asks its store (card GV59d3).
      const flags = { store, root, owner: "dana", storeCheck: "stamps" as const };
      const plain = openStore(flags, (p) => p).adapter;
      expect(methods(plain)).toContain("deleteIf");
      expect(methods(shredWorkspace(store, root).deps.adapter)).toEqual(methods(plain));
    });
});
