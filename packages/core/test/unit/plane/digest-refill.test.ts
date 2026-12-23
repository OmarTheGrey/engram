// Card GV3's review, finding 3: a log whose digest key is held wrapped,
// migrated to the indexed projection on a handle that cannot open the key
// (the workspace opener migrates before it attaches the operator key), holds
// a null content digest on every row, and before the fix kept them for good:
// every later write to such a scope read and hashed every body of it. A
// handle that opens the key fills them: all of them when it keeps the key
// (keepDigestKey, as the opener does), and a batch with each append it makes.
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { keepDigestKey } from "../../../src/crypto/digest-key.ts";
import { useSealing } from "../../../src/crypto/sealed.ts";
import type { Db } from "../../../src/db/db.ts";
import { MIGRATIONS, migrate } from "../../../src/db/migrate.ts";
import { createPlane } from "../../../src/plane.ts";
import { loadPreset } from "../../../src/policy/load.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import { expectedSideState, sideState } from "../../helpers/projection.ts";

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const uuid = (n: number) => `01950000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const N = 50;

function item(n: number): MemoryItem {
  return {
    id: uuid(n),
    class: "semantic",
    scope: DANA.id,
    owner: DANA.id,
    content: `note ${n} on the release`,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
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
}

const nulls = (db: Db) =>
  Number(db.prepare("SELECT count(*) AS n FROM items WHERE content_digest IS NULL").get()?.n);

/**
 * A log of N items under a wrapped digest key, as migration 13 left it, then
 * migrated to 14 on a handle with no key provider: what the opener made.
 */
async function migratedUnopened(backend: Backend) {
  const provider = fakeKeyProvider({ seed: "gv3-refill" });
  const source = backend.open();
  migrate(source);
  const ring = keepDigestKey(source, { newKey: () => new Uint8Array(32).fill(9), provider });
  let n = 0;
  const plane = createPlane({
    db: source,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => uuid(1000 + ++n),
    digest: ring,
    keyProvider: provider,
  });
  for (let i = 0; i < N; i++) await plane.write(DANA, item(i), "2026-11-01T09:00:00Z");
  const old = backend.open();
  migrate(
    old,
    MIGRATIONS.filter((m) => m.id < 14),
  );
  const copy = (sql: string, rows: Record<string, unknown>[]) => {
    const s = old.prepare(sql);
    for (const r of rows) s.run(...(Object.values(r) as (string | number | null)[]));
  };
  copy(
    "INSERT INTO events (seq, id, op, item_id, actor, scope_from, scope_to, decision, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    source
      .prepare(
        "SELECT seq, id, op, item_id, actor, scope_from, scope_to, decision, body FROM events ORDER BY seq",
      )
      .all(),
  );
  copy(
    "INSERT INTO items (id, status, body, store_adapter, store_key, seq) VALUES (?, ?, ?, ?, ?, ?)",
    source.prepare("SELECT id, status, body, store_adapter, store_key, seq FROM items").all(),
  );
  copy(
    "INSERT INTO digest_keys (pos, id, key, kek, alg, wrapped) VALUES (?, ?, ?, ?, ?, ?)",
    source.prepare("SELECT pos, id, key, kek, alg, wrapped FROM digest_keys ORDER BY pos").all(),
  );
  source.close();
  // Migration 14 and every later one (card GV4 added 15, the reach epoch;
  // card GV5 16, the text index; card GV9 17, the label's columns).
  expect(migrate(old)).toEqual(MIGRATIONS.filter((m) => m.id >= 14).map((m) => m.id));
  return { old, provider, key: ring.current.id };
}

forEachBackend((backend: Backend) => {
  test("a handle that keeps the wrapped key fills every digest a migration without it left null", async () => {
    const { old, provider, key } = await migratedUnopened(backend);
    expect(nulls(old)).toBe(N);
    expect(sideState(old).head?.unkeyed).toBe(N);
    // What the opener does next: the operator key attached, the key kept.
    useSealing(old, provider, false);
    keepDigestKey(old, { newKey: () => new Uint8Array(32).fill(1), provider });
    expect(nulls(old)).toBe(0);
    expect(sideState(old)).toEqual(expectedSideState(old, key));
    expect(sideState(old).head?.unkeyed).toBe(0);
    old.close();
  });

  test("a handle that opens the key fills the missing digests a batch with each append", async () => {
    const { old, provider, key } = await migratedUnopened(backend);
    let n = 0;
    const plane = createPlane({
      db: old,
      adapter: createFakeAdapter(),
      policy: loadPreset("medium"),
      newId: () => uuid(5000 + ++n),
      keyProvider: provider,
    });
    expect(nulls(old)).toBe(N);
    await plane.write(DANA, item(N + 1), "2026-11-02T09:00:00Z");
    expect(nulls(old)).toBe(0);
    expect(sideState(old)).toEqual(expectedSideState(old, key));
    old.close();
  });

  test("a handle that cannot open the key leaves the digests null and its appends read none of them again", async () => {
    const { old, key } = await migratedUnopened(backend);
    let n = 0;
    const plane = createPlane({
      db: old,
      adapter: createFakeAdapter(),
      policy: loadPreset("medium"),
      newId: () => uuid(7000 + ++n),
    });
    await plane.read(DANA, { at: "2026-11-02T09:00:00Z" });
    expect(nulls(old)).toBe(N);
    expect(sideState(old)).toEqual(expectedSideState(old, key));
    old.close();
  });
});
