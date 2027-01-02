// Card E2.16 review (finding E2.16-2): the log's digest key, kept in a side
// table (migration 8) the way keepChain keeps the chain's genesis: read and
// inserted only if absent, in one transaction, with the random bytes drawn by
// the opener and injected, since core draws none. Wrapped under ADR 0051's
// key provider when one is given. On SQLite and on embedded Postgres.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import {
  DigestKeyError,
  digestKeyAad,
  digestKeyReport,
  keepDigestKey,
  readDigestKeyring,
  rotateDigestKey,
} from "../../../src/crypto/digest-key.ts";
import { MIGRATIONS, migrate } from "../../../src/db/migrate.ts";
import { allEvents } from "../../../src/events.ts";
import { adoptStoreItems, InvalidCallError, type PlaneDeps } from "../../../src/plane.ts";
import type { Policy } from "../../../src/schema.ts";
import { forEachBackend, sqliteBackend } from "../../db/backends.ts";
import { fakeKeyProvider, seededBytes } from "../../fakes/key-provider.ts";
import { AT, id, item, testPolicy } from "../plane/helpers.ts";

const LATER = "2026-10-26T12:00:00Z";
const owner = { id: "person:omar", level: "person" as const, memberships: ["person:omar"] };

/** Fresh 32-byte keys from a seed, as an opener's randomBytes(32) would give. */
const source = (seed: string) => {
  const bytes = seededBytes(seed);
  return { newKey: () => bytes(32) };
};

function importPolicy(): Policy {
  const base = testPolicy();
  return {
    ...base,
    write: base.write.map((r) => ({ ...r, allowed_sources: [...r.allowed_sources, "import"] })),
  };
}

test("migration 8 is the digest key table", () => {
  expect(MIGRATIONS.find((m) => m.id === 8)?.name).toBe(
    "the digest key of adoption notes (card E2.16)",
  );
});

test("the wrap's associated data names the key's id", () => {
  expect(Buffer.from(digestKeyAad("ab12cd34")).toString("utf8")).toBe(
    "engram.digest-key.v1\u0000ab12cd34",
  );
});

test("a concurrent first open converges on one key: a racer between the read and the insert waits and fails, and the first key stands", () => {
  // SQLite only, as keys.test.ts does it for data keys: the racer is the
  // other handle of one file, called from inside the first handle's
  // transaction, so it meets BEGIN IMMEDIATE's lock at once.
  const [a, b] = sqliteBackend.migratedPair();
  b.exec("PRAGMA busy_timeout = 50");
  const bytes = seededBytes("first");
  let racer: unknown;
  const made = keepDigestKey(a, {
    newKey() {
      try {
        keepDigestKey(b, source("racer"));
      } catch (e) {
        racer = e;
      }
      return bytes(32);
    },
  });
  expect(String(racer)).toMatch(/locked|busy/i);
  expect(readDigestKeyring(b)?.current.id).toBe(made.current.id);
  expect(Number(b.prepare("SELECT count(*) AS n FROM digest_keys").get()?.n)).toBe(1);
  a.close();
  b.close();
});

forEachBackend((backend) => {
  describe("the log's digest key (card E2.16)", () => {
    test("the first opener inserts a key; every later opener, on another handle, reads the same one", () => {
      const [a, b] = backend.migratedPair();
      expect(readDigestKeyring(a)).toBeUndefined();
      const first = keepDigestKey(a, source("one"));
      const second = keepDigestKey(b, source("two"));
      expect(second.current.id).toBe(first.current.id);
      expect(Buffer.from(second.current.key).equals(Buffer.from(first.current.key))).toBe(true);
      expect(first.current.id).toMatch(/^[0-9a-f]{8}$/);
      expect(readDigestKeyring(b)?.current.id).toBe(first.current.id);
    });

    test("under a key provider the table holds the key wrapped, never the key; without the provider it does not open", () => {
      const [a, b] = backend.migratedPair();
      const provider = fakeKeyProvider({ seed: "digest" });
      const ring = keepDigestKey(a, { ...source("one"), provider });
      const row = a.prepare("SELECT key, kek, alg, wrapped FROM digest_keys").get();
      expect(row?.key).toBeNull();
      expect(row?.kek).toBe("kek-1");
      expect(String(row?.wrapped)).not.toContain(Buffer.from(ring.current.key).toString("hex"));
      expect(readDigestKeyring(b, provider)?.current.key).toEqual(ring.current.key);
      expect(() => readDigestKeyring(b)).toThrow(DigestKeyError);
    });

    test("a rotation records new notes under the new key and keeps the earlier one for matching", () => {
      const [a] = backend.migratedPair();
      migrate(a);
      const first = keepDigestKey(a, source("one"));
      const rotated = rotateDigestKey(a, source("two"));
      expect(rotated.current.id).not.toBe(first.current.id);
      expect(rotated.earlier.map((k) => k.id)).toEqual([first.current.id]);
      expect(keepDigestKey(a, source("three")).current.id).toBe(rotated.current.id);
    });

    test("a key shorter than 32 bytes from the opener is refused", () => {
      const [a] = backend.migratedPair();
      migrate(a);
      expect(() => keepDigestKey(a, { newKey: () => new Uint8Array(8) })).toThrow(DigestKeyError);
    });
  });
});

describe("adoption under the log's key (card E2.16)", () => {
  async function seeded() {
    const [db] = sqliteBackend.migratedPair();
    migrate(db);
    const adapter = createFakeAdapter();
    await adapter.write(item(1, { scope: "person:omar" }));
    await adapter.write(item(2, { scope: "person:omar", class: "episodic", content: "pin 4821" }));
    let n = 0;
    const deps: PlaneDeps = {
      db,
      adapter,
      policy: importPolicy(),
      newId: () => id(900_000 + ++n),
    };
    return { db, deps };
  }

  test("notes name the key's id; a record denied under the plain note before the key is not gated again", async () => {
    const { db, deps } = await seeded();
    // Before the key: plain sha256 notes.
    await adoptStoreItems(deps, owner, "person:omar", AT);
    const plainDeny = allEvents(db).find((e) => e.decision === "deny");
    expect(plainDeny?.reason).toMatch(/; store item sha256:[0-9a-f]{64}$/);
    const ring = keepDigestKey(db, source("one"));
    const keyed = { ...deps, digest: ring };
    const count = allEvents(db).length;
    expect(await adoptStoreItems(keyed, owner, "person:omar", LATER)).toMatchObject({
      denied: 0,
      unchanged: 1,
      refused: 1,
    });
    expect(allEvents(db)).toHaveLength(count);
    expect(digestKeyReport(db)).toMatchObject({
      keyed: true,
      id: ring.current.id,
      wrapped: false,
      keys: 1,
      plainNotes: 2,
      keyedNotes: 0,
    });
  });

  test("a new record's note is hmac-sha256:<id>:<hex>, and after a rotation the earlier key's note still matches", async () => {
    const { db, deps } = await seeded();
    const ring = keepDigestKey(db, source("one"));
    await adoptStoreItems({ ...deps, digest: ring }, owner, "person:omar", AT);
    const deny = allEvents(db).find((e) => e.decision === "deny");
    expect(deny?.reason).toMatch(
      new RegExp(`; store item hmac-sha256:${ring.current.id}:[0-9a-f]{64}$`),
    );
    const rotated = rotateDigestKey(db, source("two"));
    const count = allEvents(db).length;
    await adoptStoreItems({ ...deps, digest: rotated }, owner, "person:omar", LATER);
    expect(allEvents(db)).toHaveLength(count);
  });

  test("an adoption with no key over a log that keeps one is refused before anything is appended", async () => {
    const { db, deps } = await seeded();
    keepDigestKey(db, source("one"));
    await expect(adoptStoreItems(deps, owner, "person:omar", AT)).rejects.toThrow(InvalidCallError);
    expect(allEvents(db)).toHaveLength(0);
  });

  test("a keyring with a key shorter than 16 bytes is refused at adoption, not only by createPlane (E2.16-6)", async () => {
    const { deps } = await seeded();
    const weak = { current: { id: "00000000", key: new Uint8Array(8) }, earlier: [] };
    await expect(
      adoptStoreItems({ ...deps, digest: weak }, owner, "person:omar", AT),
    ).rejects.toThrow(/at least 16 bytes/);
  });
});
