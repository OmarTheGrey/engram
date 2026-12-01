// Card E9.13's review fix pass (review-e9-13, findings E9.13-1 to -11): what
// the independent review found, each as the scenario it staged. A sealed body
// is told from content by a mark only the plane sets, never by the content's
// own prefix, and a body that does not open never takes a read down; a later
// plane on one handle cannot turn sealing off; the defence in depth, the
// chain over sealed events and the key cache are pinned.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { dataKeyState, type KeyProvider, shredDataKeys } from "../../../src/crypto/keys.ts";
import {
  cachedDataKeys,
  SEALED_PREFIX,
  storedEvent,
  UNOPENABLE,
  useSealing,
} from "../../../src/crypto/sealed.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { allEvents, currentItems } from "../../../src/events.ts";
import { keepChain } from "../../../src/log/chain.ts";
import { verifyChain } from "../../../src/log/verify.ts";
import { SHREDDED_SCOPE_ID } from "../../../src/plane/write.ts";
import {
  type Actor,
  createPlane,
  InvalidCallError,
  offboard,
  type PlaneDeps,
} from "../../../src/plane.ts";
import { notBuiltOptions } from "../../../src/policy/options.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../../../src/schema.ts";
import { forEachBackend } from "../../db/backends.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import { seededKeeper } from "../../helpers/chain.ts";
import { id, item, testPolicy } from "../plane/helpers.ts";

const ALICE = "person:alice";
const BOB = "person:bob";
const at = (h: number) => `2026-12-01T${String(h).padStart(2, "0")}:00:00.000Z`;
const member = (who: string, source: Actor["source"] = "user"): Actor => ({
  id: who,
  level: "person",
  memberships: [who, "team:core"],
  source,
});
const alice = member(ALICE);
const bob = member(BOB);
const reviewer: Actor = {
  id: "person:rev",
  level: "person",
  memberships: ["person:rev", ALICE, BOB, "team:core"],
  source: "user",
};

const shredPolicy = (over: Partial<Policy> = {}): Policy =>
  ({ ...testPolicy(over), erasure: { mode: "shred" } }) as Policy;

function planeOn(db: Db, policy: Policy, provider: KeyProvider | null = fakeKeyProvider()) {
  migrate(db);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy,
    newId: () => id(900_000 + ++n),
    ...(provider ? { keyProvider: provider } : {}),
  };
  return { deps, plane: createPlane(deps) };
}

const note = (n: number, scope: string, content: MemoryItem["content"], over = {}) =>
  item(n, {
    scope,
    owner: scope.startsWith("person:") ? scope : ALICE,
    content,
    ...over,
  } as Partial<MemoryItem>);

const LOOKALIKE = "engram:sealed:v1:1:AAAA";

describe("E9.13-1: content that looks sealed is content, and a body that does not open takes no read down", () => {
  forEachBackend((backend) => {
    test("under shred, a team item and a person item whose content begins with the sealed prefix are written, read and offboarded as written", async () => {
      const db = backend.open();
      const { deps, plane } = planeOn(db, shredPolicy());
      const team = await plane.write(alice, note(1, "team:core", LOOKALIKE), at(1));
      expect(team.event.decision).toBe("allow");
      const proc = await plane.write(
        alice,
        note(2, "team:core", { body: LOOKALIKE, tools: [] }, { class: "procedural" }),
        at(1),
      );
      expect(proc.event.decision).not.toBe(undefined);
      const mine = await plane.write(alice, note(3, ALICE, LOOKALIKE), at(1));
      expect(mine.event.decision).toBe("allow");
      const byId = new Map(currentItems(db).map((i) => [i.id, i.content]));
      expect(byId.get(id(1))).toBe(LOOKALIKE);
      expect(byId.get(id(3))).toBe(LOOKALIKE);
      expect(allEvents(db).find((e) => e.item_id === id(1))?.item?.content).toBe(LOOKALIKE);
      const read = await plane.read(alice, { at: at(2) });
      expect(read.items.map((i) => i.content)).toContain(LOOKALIKE);
      // The person item is stored sealed all the same: its plaintext is the prefix.
      const stored = String(db.prepare("SELECT body FROM items WHERE id = ?").get(id(3))?.body);
      expect(stored).not.toContain("AAAA");
      const report = await offboard(deps, alice, { person: ALICE, roles: [] }, at(3));
      expect(report.decision).toBe("allow");
      expect(report.erased.items).toEqual([id(3)]);
      expect(currentItems(db).find((i) => i.id === id(1))?.content).toBe(LOOKALIKE);
    });

    test("a promotion into a team of a person item whose content looks sealed keeps every reader working", async () => {
      const db = backend.open();
      const { plane } = planeOn(db, shredPolicy());
      await plane.write(alice, note(1, ALICE, LOOKALIKE), at(1));
      const p = await plane.promote(reviewer, id(1), "team:core", at(2), { review: true });
      expect(p.event.decision).toBe("allow");
      const promoted = currentItems(db).find((i) => i.id === p.event.item_id);
      expect(promoted?.content).toBe(LOOKALIKE);
      expect((await plane.read(bob, { at: at(3) })).items.map((i) => i.content)).toContain(
        LOOKALIKE,
      );
    });
  });

  test("on a redacting handle with a provider, a person item holding a copy of a real sealed body reads as written", async () => {
    // A real sealed string, made on another log.
    const other = planeOn(openSqlite(":memory:"), shredPolicy());
    await other.plane.write(alice, note(1, ALICE, "a real secret"), at(1));
    const blob = JSON.parse(
      String(other.deps.db.prepare("SELECT body FROM items WHERE id = ?").get(id(1))?.body),
    ).content as string;
    expect(String(blob).startsWith(SEALED_PREFIX)).toBe(true);
    const db = openSqlite(":memory:");
    const { deps, plane } = planeOn(db, testPolicy());
    expect((await plane.write(alice, note(2, ALICE, blob), at(1))).event.decision).toBe("allow");
    expect(currentItems(db).find((i) => i.id === id(2))?.content).toBe(blob);
    expect((await plane.read(alice, { at: at(2) })).items.map((i) => i.content)).toEqual([blob]);
    expect((await offboard(deps, alice, { person: ALICE, roles: [] }, at(3))).decision).toBe(
      "allow",
    );
  });

  test("a sealed body tampered with in the database opens to a marker; every other item still reads", async () => {
    const db = openSqlite(":memory:");
    const { plane } = planeOn(db, shredPolicy());
    await plane.write(alice, note(1, ALICE, "first"), at(1));
    await plane.write(alice, note(2, ALICE, "second"), at(1));
    for (const [table, column] of [
      ["items", "id"],
      ["events", "item_id"],
    ]) {
      const rows = db.prepare(`SELECT rowid, body FROM ${table} WHERE ${column} = ?`).all(id(1));
      for (const r of rows) {
        const body = String(r.body).replace(
          /(engram:sealed:v1:1:)(.)/,
          (_m, p, c) => `${p}${c === "A" ? "B" : "A"}`,
        );
        db.prepare(`UPDATE ${table} SET body = ? WHERE rowid = ?`).run(body, Number(r.rowid));
      }
    }
    const items = new Map(currentItems(db).map((i) => [i.id, i.content]));
    expect(items.get(id(1))).toBe(UNOPENABLE);
    expect(items.get(id(2))).toBe("second");
    expect((await plane.read(alice, { at: at(2) })).items.map((i) => i.content).sort()).toEqual(
      [UNOPENABLE, "second"].sort(),
    );
    expect(allEvents(db).filter((e) => e.item_id === id(2))[0]?.item?.content).toBe("second");
  });
});

describe("E9.13-2: a later plane on the same handle cannot turn sealing off", () => {
  test("a redacting plane over a handle a shred plane seals is refused with the reason, and later writes stay sealed", async () => {
    const db = openSqlite(":memory:");
    const provider = fakeKeyProvider();
    const { plane } = planeOn(db, shredPolicy(), provider);
    await plane.write(alice, note(1, ALICE, "BEFORE"), at(1));
    expect(() => planeOn(db, testPolicy(), provider)).toThrow(InvalidCallError);
    expect(() => planeOn(db, testPolicy(), provider)).toThrow(/already seals/);
    expect(() => planeOn(db, shredPolicy(), fakeKeyProvider({ seed: "other" }))).toThrow(
      /another key provider/,
    );
    await plane.write(alice, note(2, ALICE, "AFTER"), at(2));
    const stored = db
      .prepare("SELECT body FROM events")
      .all()
      .map((r) => String(r.body))
      .join("\n");
    expect(stored).not.toContain("AFTER");
    expect(stored).not.toContain("BEFORE");
  });

  test("the same provider and mode again, as createPlane then offboard do, is accepted", () => {
    const db = openSqlite(":memory:");
    const provider = fakeKeyProvider();
    planeOn(db, shredPolicy(), provider);
    expect(() => planeOn(db, shredPolicy(), provider)).not.toThrow();
  });
});

describe("E9.13-3: the defence in depth on SQLite", () => {
  test("after a shredding offboarding on a file log, neither the database file nor its WAL holds the wrapped key", async () => {
    const dir = mkdtempSync(join(tmpdir(), "engram-e913-"));
    const path = join(dir, "plane.sqlite");
    const db = openSqlite(path);
    const { deps, plane } = planeOn(db, shredPolicy());
    await plane.write(alice, note(1, ALICE, "x"), at(1));
    // The sealing handle zeroes what it frees; a handle that does not seal keeps
    // SQLite's default.
    expect(Number(db.prepare("PRAGMA secure_delete").get()?.secure_delete)).toBe(1);
    const plain = openSqlite(join(dir, "other.sqlite"));
    planeOn(plain, testPolicy());
    expect(Number(plain.prepare("PRAGMA secure_delete").get()?.secure_delete)).toBe(0);
    plain.close();
    const wrapped = String(db.prepare("SELECT wrapped FROM data_keys").get()?.wrapped);
    expect(wrapped.length).toBeGreaterThan(64);
    const report = await offboard(deps, alice, { person: ALICE, roles: [] }, at(2));
    expect(report.shredded).toEqual({ versions: [1] });
    const bytes = (p: string) => {
      try {
        return readFileSync(p).toString("latin1");
      } catch {
        return "";
      }
    };
    expect(bytes(path)).not.toContain(wrapped);
    expect(bytes(`${path}-wal`)).not.toContain(wrapped);
    db.close();
  });

  test("a checkpoint another reader blocks is reported in not_reached (E9.13-4)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "engram-e913-"));
    const path = join(dir, "plane.sqlite");
    const db = openSqlite(path);
    const { deps, plane } = planeOn(db, shredPolicy());
    await plane.write(alice, note(1, ALICE, "x"), at(1));
    const reader = openSqlite(path);
    reader.exec("BEGIN");
    reader.prepare("SELECT count(*) FROM events").get();
    db.exec("PRAGMA busy_timeout = 20");
    const report = await offboard(deps, alice, { person: ALICE, roles: [] }, at(2));
    expect(report.not_reached.join("\n")).toContain("write-ahead log could not be truncated");
    reader.exec("ROLLBACK");
    reader.close();
    db.close();
  });
});

describe("E9.13-10: the chain commits to the sealed form", () => {
  forEachBackend((backend) => {
    test("a log with live sealed events verifies before and after another person's offboarding", async () => {
      const db = backend.open();
      migrate(db);
      keepChain(db, seededKeeper(21));
      const { deps, plane } = planeOn(db, shredPolicy());
      await plane.write(alice, note(1, ALICE, "alice's"), at(1));
      await plane.write(bob, note(2, BOB, "bob's"), at(1));
      expect(verifyChain(db).first_break).toBeNull();
      await offboard(deps, alice, { person: ALICE, roles: [] }, at(2));
      const after = verifyChain(db);
      expect(after.first_break).toBeNull();
      // Bob's sealed write is live, chained and checked as stored.
      expect(
        String(db.prepare("SELECT body FROM events WHERE item_id = ?").get(id(2))?.body),
      ).toContain(SEALED_PREFIX);
    });
  });
});

describe("E9.13-11: lint evidence and the shredded scope", () => {
  test("a lint finding about a shredded scope is stored as it is, without a throw", () => {
    const db = openSqlite(":memory:");
    migrate(db);
    const provider = fakeKeyProvider();
    useSealing(db, provider, true);
    db.prepare(
      "INSERT INTO data_keys (scope, version, kek, alg, wrapped, created_at, shredded_at) VALUES (?, 1, 'kek-1', 'aes-256-gcm', NULL, ?, ?)",
    ).run(ALICE, at(1), at(1));
    expect(dataKeyState(db, ALICE).state).toBe("shredded");
    const event = {
      id: id(5),
      seq: 0,
      ts: at(2),
      op: "lint",
      item_id: null,
      actor: ALICE,
      scope_from: null,
      scope_to: ALICE,
      decision: "allow",
      reason: "duplicate (warn): two items say the same",
      policy_id: "test/lint/duplicate",
      schema_version: 1,
    } as unknown as MemoryEvent;
    expect(storedEvent(db, event)).toBe(event);
  });

  test("a lint deny with no lint head is not evidence, and is never sealed", async () => {
    const db = openSqlite(":memory:");
    const { plane } = planeOn(
      db,
      shredPolicy({ lints: { enabled: ["duplicate"], thresholds: {} } }),
    );
    await plane.write(alice, note(1, ALICE, "x"), at(1));
    await plane.lint(bob, at(2), ALICE);
    const denies = db
      .prepare("SELECT body FROM events WHERE op = 'lint'")
      .all()
      .map((r) => JSON.parse(String(r.body)) as MemoryEvent);
    expect(denies.some((e) => e.decision === "deny")).toBe(true);
    for (const e of denies.filter((x) => x.decision === "deny"))
      expect(e.reason).not.toContain(SEALED_PREFIX);
  });
});

describe("E9.13-8: an unwrapped data key is cached per handle", () => {
  test("reading many sealed bodies unwraps the key once; a shred stops it opening", async () => {
    const base = fakeKeyProvider();
    let unwraps = 0;
    const provider: KeyProvider = {
      kek: base.kek,
      alg: base.alg,
      newDataKey: () => base.newDataKey(),
      wrap: (k, a) => base.wrap(k, a),
      unwrap: (w, a, k) => {
        unwraps++;
        return base.unwrap(w, a, k);
      },
    };
    const db = openSqlite(":memory:");
    const { plane } = planeOn(db, shredPolicy(), provider);
    for (let n = 1; n <= 10; n++) await plane.write(alice, note(n, ALICE, `fact ${n}`), at(1));
    unwraps = 0;
    for (let i = 0; i < 3; i++) expect(allEvents(db).filter((e) => e.item).length).toBe(10);
    expect(unwraps).toBeLessThanOrEqual(1);
    shredDataKeys(db, ALICE, at(2));
    expect(currentItems(db).every((i) => i.content === "[erased]")).toBe(true);
  });
});

describe("E9.13-9: smaller fixes", () => {
  test("a scope shredded between the decision and the key is refused as shredded, not as a store failure", async () => {
    const real = openSqlite(":memory:");
    // A fake around the real handle: the first read of the scope's latest key
    // (the gate's) sees none, as a decision made before another process
    // shredded it would; every later read sees the table as it is.
    let hidden = false;
    const LATEST =
      "SELECT version, kek, alg, wrapped, created_at, shredded_at FROM data_keys WHERE scope = ? ORDER BY version DESC LIMIT 1";
    const db: Db = {
      dialect: real.dialect,
      exec: (sql) => real.exec(sql),
      transaction: (fn) => real.transaction(fn),
      close: () => real.close(),
      prepare(sql) {
        const s = real.prepare(sql);
        if (sql !== LATEST) return s;
        return {
          run: (...p) => s.run(...p),
          all: (...p) => s.all(...p),
          get: (...p) => {
            if (hidden) {
              hidden = false;
              return undefined;
            }
            return s.get(...p);
          },
        };
      },
    };
    const { plane, deps } = planeOn(db, shredPolicy());
    await plane.write(alice, note(1, ALICE, "x"), at(1));
    await offboard(deps, alice, { person: ALICE, roles: [] }, at(2));
    hidden = true;
    const w = await plane.write(alice, note(2, ALICE, "y"), at(3));
    expect(w.event.decision).toBe("deny");
    expect(w.event.policy_id).toBe(SHREDDED_SCOPE_ID);
  });

  test("notBuiltOptions still refuses an option a table names, now that the shared table is empty", () => {
    const policy = { ...testPolicy(), erasure: { mode: "shred" } } as Policy;
    expect(notBuiltOptions(policy)).toEqual([]);
    const [o, ...rest] = notBuiltOptions(policy, [{ path: ["erasure", "mode"], card: "X0" }]);
    expect(rest).toEqual([]);
    expect(o?.path).toEqual(["erasure", "mode"]);
    expect(o?.message).toContain("card X0");
  });
});

// The verification of the fix pass (verify-e9-13, V-1, V-3, V-6).
describe("verification: a sealing handle stays sealing, its cache forgets, and the guards hold", () => {
  test("V-1: a redacting plane or offboarding without a provider on a sealing handle is refused, and the key stays", async () => {
    const db = openSqlite(":memory:");
    const { plane, deps } = planeOn(db, shredPolicy());
    await plane.write(alice, note(1, ALICE, "x"), at(1));
    expect(() => planeOn(db, testPolicy(), null)).toThrow(/already seals/);
    const before = allEvents(db).length;
    await expect(
      offboard(
        { ...deps, policy: testPolicy(), keyProvider: undefined } as PlaneDeps,
        alice,
        { person: ALICE, roles: [] },
        at(2),
      ),
    ).rejects.toThrow(InvalidCallError);
    expect(allEvents(db).length).toBe(before);
    expect(dataKeyState(db, ALICE).state).toBe("live");
  });

  test("V-3: an offboarding's shred drops the scope's unwrapped key from the handle's cache", async () => {
    const db = openSqlite(":memory:");
    const { plane, deps } = planeOn(db, shredPolicy());
    await plane.write(alice, note(1, ALICE, "x"), at(1));
    await plane.write(bob, note(2, BOB, "y"), at(1));
    currentItems(db);
    expect(cachedDataKeys(db, ALICE)).toBe(1);
    expect(cachedDataKeys(db, BOB)).toBe(1);
    await offboard(deps, alice, { person: ALICE, roles: [] }, at(2));
    expect(cachedDataKeys(db, ALICE)).toBe(0);
    expect(cachedDataKeys(db, BOB)).toBe(1);
  });

  test("V-6: offboard refuses shred without a key provider before anything is written", async () => {
    const db = openSqlite(":memory:");
    migrate(db);
    let n = 0;
    const deps: PlaneDeps = {
      db,
      adapter: createFakeAdapter(),
      policy: shredPolicy(),
      newId: () => id(900_000 + ++n),
    };
    await expect(offboard(deps, alice, { person: ALICE, roles: [] }, at(1))).rejects.toThrow(
      /needs a key provider/,
    );
    expect(allEvents(db)).toEqual([]);
  });
});

// The coordinator's finding after merging PC1: createPlane read a workspace's
// lazy `db`, so a command that must not create a log made one.
describe("createPlane leaves a lazily opened log alone when there is nothing to seal", () => {
  const lazyDeps = (db: Db, policy: Policy, keyProvider?: KeyProvider) => {
    let reads = 0;
    let n = 0;
    const deps = {
      get db() {
        reads++;
        return db;
      },
      adapter: createFakeAdapter(),
      policy,
      newId: () => id(900_000 + ++n),
      ...(keyProvider ? { keyProvider } : {}),
    } as PlaneDeps;
    return { deps, reads: () => reads };
  };

  test("a plane with no key provider and no shred never reads `db` at construction", () => {
    const db = openSqlite(":memory:");
    migrate(db);
    const { deps, reads } = lazyDeps(db, testPolicy());
    createPlane(deps);
    expect(reads()).toBe(0);
  });

  test("an offboarding through such deps still refuses to erase a sealed scope without shredding", async () => {
    const db = openSqlite(":memory:");
    const { plane } = planeOn(db, shredPolicy());
    await plane.write(alice, note(1, ALICE, "x"), at(1));
    const { deps } = lazyDeps(db, testPolicy());
    createPlane(deps);
    await expect(offboard(deps, alice, { person: ALICE, roles: [] }, at(2))).rejects.toThrow(
      /already seals/,
    );
    expect(dataKeyState(db, ALICE).state).toBe("live");
  });
});
