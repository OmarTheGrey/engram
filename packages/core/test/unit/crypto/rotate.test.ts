// Card OKP, ADR 0051 decision 9: rotating the operator key. Every live data
// key and every wrapped digest key is rewrapped under the new operator key in
// one transaction and the rotation is recorded as an event; afterwards the
// old key opens nothing the tables hold, and a provider still holding it may
// not wrap a new key beside them. On SQLite and on embedded Postgres; the
// fake provider's bytes are seeded and every time is passed in.
import { describe, expect, test } from "vitest";
import {
  digestKeyAad,
  keepDigestKey,
  readDigestKeyring,
  rotateDigestKey,
} from "../../../src/crypto/digest-key.ts";
import {
  DataKeyError,
  dataKeyAad,
  dataKeyState,
  ensureDataKey,
  liveOperatorKeys,
  openDataKey,
  ROTATE_OPERATOR_ID,
  retiredOperatorKeys,
  shredDataKeys,
} from "../../../src/crypto/keys.ts";
import {
  holdsWrappedKeys,
  OperatorKeyError,
  operatorKeyReport,
  rotateOperatorKey,
} from "../../../src/crypto/rotate.ts";
import { MIGRATIONS, migrate } from "../../../src/db/migrate.ts";
import { allEvents } from "../../../src/events.ts";
import { forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider, seededBytes } from "../../fakes/key-provider.ts";
import { id } from "../plane/helpers.ts";

const T0 = "2026-12-01T10:00:00.000Z";
const T1 = "2026-12-01T11:00:00.000Z";
const T2 = "2026-12-01T12:00:00.000Z";
const ALICE = "person:alice";
const BOB = "person:bob";
const CAROL = "person:carol";
const OPERATOR = "operator";

const source = (seed: string, provider?: ReturnType<typeof fakeKeyProvider>) => {
  const bytes = seededBytes(seed);
  return { newKey: () => bytes(32), ...(provider ? { provider } : {}) };
};

const record = (n: number, at = T2) => ({ actor: OPERATOR, at, id: id(n) });

forEachBackend((backend) => {
  const fresh = () => {
    const db = backend.open();
    migrate(db);
    return db;
  };
  const rows = (db: ReturnType<typeof fresh>, table: "data_keys" | "digest_keys") =>
    db
      .prepare(
        table === "data_keys"
          ? "SELECT scope AS name, version, kek, alg, wrapped FROM data_keys ORDER BY scope, version"
          : "SELECT id AS name, pos AS version, kek, alg, wrapped, key FROM digest_keys ORDER BY pos",
      )
      .all();

  /** A log under kek-1: alice and bob keyed, carol keyed and shredded, two wrapped digest keys. */
  const keyed = () => {
    const db = fresh();
    const old = fakeKeyProvider({ seed: "old", kek: "kek-1" });
    const alice = ensureDataKey(db, old, ALICE, T0);
    const bob = ensureDataKey(db, old, BOB, T0);
    ensureDataKey(db, old, CAROL, T0);
    shredDataKeys(db, CAROL, T1);
    keepDigestKey(db, source("digest", old));
    const ring = rotateDigestKey(db, source("digest-2", old));
    return { db, old, alice, bob, ring };
  };

  test("one rotation rewraps every live data key and every wrapped digest key, records an event, and the keys themselves do not change", () => {
    const { db, old, alice, bob, ring } = keyed();
    const next = fakeKeyProvider({ seed: "next", kek: "kek-2" });
    const before = allEvents(db).length;
    const done = rotateOperatorKey(db, old, next, record(1));
    expect(done.from).toBe("kek-1");
    expect(done.to).toBe("kek-2");
    expect(done.dataKeys).toEqual([
      { scope: ALICE, version: 1 },
      { scope: BOB, version: 1 },
    ]);
    expect(done.digestKeys).toEqual([ring.earlier[0]?.id, ring.current.id]);
    // The data keys open under the new operator key to the same bytes.
    expect(openDataKey(db, next, ALICE)?.key).toEqual(alice.key);
    expect(openDataKey(db, next, BOB)?.key).toEqual(bob.key);
    expect(dataKeyState(db, ALICE)).toMatchObject({ state: "live", kek: "kek-2" });
    // The shredded key stays a tombstone, under the key id it had.
    expect(dataKeyState(db, CAROL)).toMatchObject({ state: "shredded", version: 1 });
    expect(rows(db, "data_keys").find((r) => r.name === CAROL)).toMatchObject({
      kek: "kek-1",
      wrapped: null,
    });
    // The digest keyring opens under the new key to the same keys, in order.
    const again = readDigestKeyring(db, next);
    expect(again?.current).toEqual(ring.current);
    expect(again?.earlier).toEqual(ring.earlier);
    // One event, by the operator, naming both key ids and the counts; content-free.
    const events = allEvents(db);
    expect(events).toHaveLength(before + 1);
    const event = events.at(-1);
    expect(event).toMatchObject({
      id: id(1),
      ts: T2,
      op: "retire",
      item_id: null,
      actor: OPERATOR,
      scope_from: null,
      scope_to: null,
      decision: "allow",
      policy_id: ROTATE_OPERATOR_ID,
    });
    expect(event?.reason).toContain("operator key kek-1 retired");
    expect(event?.reason).toContain(
      "2 data keys and 2 digest keys rewrapped under operator key kek-2",
    );
    expect(done.event).toEqual(event);
  });

  test("after the rotation the old operator key opens nothing the tables hold, and the new one opens no copy taken before it", () => {
    const { db, old, alice, ring } = keyed();
    // A copy of the tables taken before the rotation (a backup, a free page, a dead tuple).
    const backup = rows(db, "data_keys").find((r) => r.name === ALICE)?.wrapped as string;
    const digestBackup = rows(db, "digest_keys").at(-1)?.wrapped as string;
    const next = fakeKeyProvider({ seed: "next", kek: "kek-2" });
    rotateOperatorKey(db, old, next, record(1));
    // Nothing the tables hold now opens under the old key.
    for (const r of rows(db, "data_keys")) {
      if (r.wrapped === null) continue;
      const aad = dataKeyAad(String(r.name), Number(r.version));
      expect(() => old.unwrap(Buffer.from(String(r.wrapped), "hex"), aad, "kek-1")).toThrow();
      expect(() => openDataKey(db, old, String(r.name))).toThrow(DataKeyError);
    }
    for (const r of rows(db, "digest_keys")) {
      const aad = digestKeyAad(String(r.name));
      expect(() => old.unwrap(Buffer.from(String(r.wrapped), "hex"), aad, "kek-1")).toThrow();
    }
    expect(() => readDigestKeyring(db, old)).toThrow();
    // The copies taken before it open with the old key, while it exists, and never with the new one.
    const aad = dataKeyAad(ALICE, 1);
    expect(old.unwrap(Buffer.from(backup, "hex"), aad, "kek-1")).toEqual(alice.key);
    expect(() => next.unwrap(Buffer.from(backup, "hex"), aad, "kek-1")).toThrow();
    expect(() =>
      next.unwrap(Buffer.from(digestBackup, "hex"), digestKeyAad(ring.current.id), "kek-2"),
    ).toThrow();
    // Destroying the old key leaves them unopenable for everyone.
    old.keks.delete("kek-1");
    expect(() => old.unwrap(Buffer.from(backup, "hex"), aad, "kek-1")).toThrow();
  });

  test("a provider still holding the old key may not wrap a new key beside the rotated ones", () => {
    const { db, old } = keyed();
    const next = fakeKeyProvider({ seed: "next", kek: "kek-2" });
    rotateOperatorKey(db, old, next, record(1));
    const count = () => Number(db.prepare("SELECT count(*) AS n FROM data_keys").get()?.n);
    const n = count();
    expect(() => ensureDataKey(db, old, "person:dave", T2)).toThrow(
      /wrapped under operator key kek-2, not kek-1/,
    );
    expect(count()).toBe(n);
    expect(() => rotateDigestKey(db, source("digest-3", old))).toThrow(
      /wrapped under operator key kek-2, not kek-1/,
    );
    // The current key wraps a new one as before.
    expect(ensureDataKey(db, next, "person:dave", T2).kek).toBe("kek-2");
    expect(rotateDigestKey(db, source("digest-3", next)).current.id).toMatch(/^[0-9a-f]{8}$/);
  });

  test("a rotation is refused, with nothing changed, for the same key, a live key under a third key, or a key the old provider cannot open", () => {
    const { db, old } = keyed();
    const snapshot = () => JSON.stringify([rows(db, "data_keys"), rows(db, "digest_keys")]);
    const events = () => allEvents(db).length;
    const before = snapshot();
    const n = events();
    const same = fakeKeyProvider({ seed: "other", kek: "kek-1" });
    expect(() => rotateOperatorKey(db, old, same, record(1))).toThrow(OperatorKeyError);
    expect(() => rotateOperatorKey(db, old, same, record(1))).toThrow(/new operator key/);
    // A provider whose key id is not the one the keys are under.
    const stranger = fakeKeyProvider({ seed: "stranger", kek: "kek-9" });
    const next = fakeKeyProvider({ seed: "next", kek: "kek-2" });
    // An actor no event could name faithfully (card GV72).
    for (const actor of ["person:ops\ud83d", "person:ops\u0000", "person:ops\ufffd"])
      expect(() => rotateOperatorKey(db, old, next, { ...record(1), actor })).toThrow(
        /give a principal/,
      );
    expect(() => rotateOperatorKey(db, stranger, next, record(1))).toThrow(
      /wrapped under operator key kek-1, not kek-9/,
    );
    // The right id with the wrong key: the first key's rewrap would succeed
    // only after its unwrap, which fails, so nothing is written.
    const forged = fakeKeyProvider({ seed: "forged", kek: "kek-1" });
    expect(() => rotateOperatorKey(db, forged, next, record(1))).toThrow(DataKeyError);
    expect(snapshot()).toBe(before);
    expect(events()).toBe(n);
  });

  test("a rotation that fails part way rolls back the keys it had rewrapped, and records nothing", () => {
    const { db, old } = keyed();
    // The last digest key's wrapped bytes edited: the data keys rewrap first, then this fails.
    const last = rows(db, "digest_keys").at(-1);
    const edited = `${String(last?.wrapped).slice(0, -2)}${String(last?.wrapped).endsWith("00") ? "01" : "00"}`;
    db.prepare("UPDATE digest_keys SET wrapped = ? WHERE id = ?").run(edited, String(last?.name));
    const before = JSON.stringify(rows(db, "data_keys"));
    const n = allEvents(db).length;
    const next = fakeKeyProvider({ seed: "next", kek: "kek-2" });
    expect(() => rotateOperatorKey(db, old, next, record(1))).toThrow(/digest key/);
    expect(JSON.stringify(rows(db, "data_keys"))).toBe(before);
    expect(dataKeyState(db, ALICE)).toMatchObject({ kek: "kek-1" });
    expect(allEvents(db)).toHaveLength(n);
  });

  test("a rotation that found no live key still retires the old key: a surface holding it wraps no new key (review OKP-1)", () => {
    // The review's case: the digest key held unwrapped, every data key shredded.
    const db = fresh();
    keepDigestKey(db, source("plain"));
    const old = fakeKeyProvider({ seed: "old", kek: "kek-1" });
    const next = fakeKeyProvider({ seed: "next", kek: "kek-2" });
    ensureDataKey(db, old, ALICE, T0);
    shredDataKeys(db, ALICE, T1);
    const done = rotateOperatorKey(db, old, next, record(1));
    expect(done.dataKeys).toEqual([]);
    expect(retiredOperatorKeys(db)).toEqual([{ kek: "kek-1", event: id(1) }]);
    const n = () => Number(db.prepare("SELECT count(*) AS n FROM data_keys").get()?.n);
    const before = n();
    expect(() => ensureDataKey(db, old, BOB, T2)).toThrow(
      new RegExp(`operator key kek-1 was retired by the rotation recorded as event ${id(1)}`),
    );
    expect(() => rotateDigestKey(db, source("digest-x", old))).toThrow(/kek-1 was retired/);
    expect(n()).toBe(before);
    expect(liveOperatorKeys(db)).toEqual([]);
    // The new key wraps as before; and the log cannot be rotated back to, or from, the retired key.
    expect(ensureDataKey(db, next, CAROL, T2).kek).toBe("kek-2");
    expect(() => rotateOperatorKey(db, next, old, record(2))).toThrow(/kek-1 was retired/);
    const third = fakeKeyProvider({ seed: "third", kek: "kek-3" });
    expect(() => rotateOperatorKey(db, old, third, record(3))).toThrow(OperatorKeyError);
  });

  test("a digest key held unwrapped stays unwrapped, and a log with nothing wrapped still records the rotation", () => {
    const db = fresh();
    keepDigestKey(db, source("plain"));
    const old = fakeKeyProvider({ seed: "old", kek: "kek-1" });
    const next = fakeKeyProvider({ seed: "next", kek: "kek-2" });
    expect(holdsWrappedKeys(db)).toBe(false);
    const done = rotateOperatorKey(db, old, next, record(1));
    expect(done.dataKeys).toEqual([]);
    expect(done.digestKeys).toEqual([]);
    expect(done.event.reason).toContain("0 data keys and 0 digest keys rewrapped");
    expect(rows(db, "digest_keys")[0]).toMatchObject({ kek: null, wrapped: null });
    expect(readDigestKeyring(db)?.current.key).toHaveLength(32);
  });

  test("the report says which operator keys the log's keys are under, by SELECT queries only, and never a key", () => {
    const { db, old } = keyed();
    keepDigestKey(db, source("ignored", old));
    expect(holdsWrappedKeys(db)).toBe(true);
    const report = operatorKeyReport(db);
    expect(report).toEqual({
      keks: ["kek-1"],
      liveDataKeys: 2,
      shreddedDataKeys: 1,
      wrappedDigestKeys: 2,
      plainDigestKeys: 0,
    });
    const next = fakeKeyProvider({ seed: "next", kek: "kek-2" });
    rotateOperatorKey(db, old, next, record(1));
    expect(operatorKeyReport(db).keks).toEqual(["kek-2"]);
    // Read-only: a handle whose run throws still answers.
    const readOnly = {
      dialect: db.dialect,
      prepare: (sql: string) => {
        if (!/^\s*SELECT/i.test(sql)) throw new Error(`not a SELECT: ${sql}`);
        return db.prepare(sql);
      },
    };
    expect(operatorKeyReport(readOnly).keks).toEqual(["kek-2"]);
  });

  test("a log from before the key tables reports none and holds no wrapped key", () => {
    const db = backend.open();
    migrate(
      db,
      MIGRATIONS.filter((m) => m.id < 7),
    );
    expect(holdsWrappedKeys(db)).toBe(false);
    expect(operatorKeyReport(db)).toEqual({
      keks: [],
      liveDataKeys: 0,
      shreddedDataKeys: 0,
      wrappedDigestKeys: 0,
      plainDigestKeys: 0,
    });
  });
});

describe("rotation's checks before the log is touched", () => {
  test("refuses an actor or a time that would not make a valid event", () => {
    const old = fakeKeyProvider({ seed: "old", kek: "kek-1" });
    const next = fakeKeyProvider({ seed: "next", kek: "kek-2" });
    const db = {
      dialect: "sqlite" as const,
      exec: () => {
        throw new Error("touched");
      },
      prepare: () => {
        throw new Error("touched");
      },
      transaction: () => {
        throw new Error("touched");
      },
      close: () => undefined,
    };
    expect(() => rotateOperatorKey(db, old, next, { actor: "", at: T2, id: id(1) })).toThrow(
      OperatorKeyError,
    );
    expect(() =>
      rotateOperatorKey(db, old, next, { actor: OPERATOR, at: "yesterday", id: id(1) }),
    ).toThrow(OperatorKeyError);
    expect(() => rotateOperatorKey(db, old, next, { actor: OPERATOR, at: T2, id: "x" })).toThrow(
      OperatorKeyError,
    );
  });
});
