// Card GV21's acceptance test (ADR 0072 decision 14; db/lease.ts): one writer
// per served log, on SQLite and embedded Postgres. A second server opening the
// log is refused while the first holds the lease, with its reason, and opens
// after it ends; the lease ends with its holder's session (a killed process)
// and never by a timer alone; a writer whose epoch is behind the row's is
// refused at commit and commits nothing; and local handles without a server
// take no lease and keep card E2.6's cross-handle lock.

import { type ChildProcess, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createFakeAdapter } from "@engram/adapters";
import { afterEach, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import {
  LeaseHeldError,
  LeaseLostError,
  type LeaseOptions,
  leaseHeld,
  leaseRow,
  takeWriterLease,
} from "../../src/db/lease.ts";
import { migrate } from "../../src/db/migrate.ts";
import { postgresWire } from "../../src/db/postgres.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { allEvents, appendEvent, lastSeq } from "../../src/events.ts";
import { OFFBOARD_BEGIN_ID, offboard } from "../../src/plane/offboard.ts";
import { createPlane } from "../../src/plane.ts";
import { loadPreset } from "../../src/policy/load.ts";
import type { MemoryItem } from "../../src/schema.ts";
import {
  type Backend,
  forEachBackend,
  freshSchema,
  openInSchema,
  postgresUrl,
} from "./backends.ts";

const T1 = "2026-12-25T09:00:00Z";
const T2 = "2026-12-25T09:05:00Z";
const A_YEAR_ON = "2027-12-25T09:00:00Z";

const children: ChildProcess[] = [];
const opened: Db[] = [];
afterEach(() => {
  for (const c of children.splice(0)) c.kill("SIGKILL");
  for (const db of opened.splice(0))
    try {
      db.close();
    } catch {
      // closed by the test
    }
});
const keep = <T extends Db>(db: T): T => {
  opened.push(db);
  return db;
};

/** One fresh log on the backend: its handles, and what a lease on it needs. */
interface Log {
  open(): Db;
  lease(db: Db, holder: string, at: string): ReturnType<typeof takeWriterLease>;
  /** The argv of lease-holder.ts for this log. */
  holderArgs: string[];
}

function freshLog(backend: Backend): Log {
  if (backend.name === "sqlite") {
    const file = join(mkdtempSync(join(tmpdir(), "engram-gv21-")), "log.sqlite");
    const first = keep(openSqlite(file));
    migrate(first);
    return {
      open: () => keep(openSqlite(file)),
      lease: (db, holder, at) => takeWriterLease(db, { token: randomUUID(), holder, at, file }),
      holderArgs: ["sqlite", file],
    };
  }
  const url = postgresUrl() as string;
  const schema = freshSchema();
  const first = keep(openInSchema(url, schema));
  migrate(first);
  const connect: LeaseOptions["connect"] = () => keep(openInSchema(url, schema));
  return {
    open: () => keep(openInSchema(url, schema)),
    lease: (db, holder, at) => takeWriterLease(db, { token: randomUUID(), holder, at, connect }),
    holderArgs: ["postgres", url, schema],
  };
}

/** A read event by `actor` with id number `n`. */
function read(actor: string, n: number) {
  return {
    id: `01960000-0000-7000-8000-${String(n).padStart(12, "0")}`,
    ts: T1,
    op: "read" as const,
    item_id: null,
    actor,
    scope_from: null,
    scope_to: null,
    decision: "allow" as const,
    reason: "gv21",
    policy_id: "gv21/read",
    item_ids: [],
    schema_version: 1 as const,
  };
}

/** Starts lease-holder.ts on `log` and resolves with its epoch once it holds the lease. */
function holder(log: Log): Promise<{ child: ChildProcess; epoch: number }> {
  const script = fileURLToPath(new URL("./lease-holder.ts", import.meta.url));
  const child = spawn(process.execPath, [script, ...log.holderArgs], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(child);
  return new Promise((resolve, reject) => {
    let out = "";
    let err = "";
    child.stdout?.on("data", (d) => {
      out += String(d);
      const m = /held (\d+)/.exec(out);
      if (m) resolve({ child, epoch: Number(m[1]) });
    });
    child.stderr?.on("data", (d) => {
      err += String(d);
    });
    child.once("exit", (code) => reject(new Error(`lease-holder exited ${code}: ${err}`)));
  });
}

forEachBackend((backend) => {
  test("a second server is refused while the first holds the lease, with its reason, and takes it after the first lets go", () => {
    const log = freshLog(backend);
    const first = log.lease(log.open(), "engram serve pid 101", T1);
    expect(first.epoch).toBe(1);
    expect(() => log.lease(log.open(), "engram serve pid 202", T2)).toThrow(LeaseHeldError);
    expect(() => log.lease(log.open(), "engram serve pid 202", T2)).toThrow(
      /engram serve pid 101, epoch 1, since 2026-12-25T09:00:00Z/,
    );
    first.release(T2);
    const second = log.lease(log.open(), "engram serve pid 202", T2);
    expect(second.epoch).toBe(2);
    expect(leaseRow(second.db)).toMatchObject({
      epoch: 2,
      holder: "engram serve pid 202",
      taken_at: T2,
      released_at: null,
    });
    second.release(A_YEAR_ON);
  });

  test("the lease ends with its holder's session, never by a timer alone", async () => {
    const log = freshLog(backend);
    const { child, epoch } = await holder(log);
    expect(epoch).toBe(1);
    // A year on, the holder still holds it: no timer ends a lease.
    expect(() => log.lease(log.open(), "engram serve pid 202", A_YEAR_ON)).toThrow(LeaseHeldError);
    expect(
      leaseHeld(log.open(), log.holderArgs[0] === "sqlite" ? log.holderArgs[1] : undefined),
    ).toBe(true);
    // The holder crashes: its session ends, and the lease with it.
    const gone = new Promise((done) => child.once("exit", done));
    child.kill("SIGKILL");
    await gone;
    let next: ReturnType<typeof takeWriterLease> | undefined;
    for (let i = 0; i < 50 && next === undefined; i++) {
      try {
        next = log.lease(log.open(), "engram serve pid 202", A_YEAR_ON);
      } catch (e) {
        if (!(e instanceof LeaseHeldError)) throw e;
        // the server notices a killed client's socket a moment later
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    expect(next?.epoch).toBe(2);
    next?.release(A_YEAR_ON);
  }, 60_000);

  test("a writer whose epoch is behind the row's is refused at commit and commits nothing", () => {
    const log = freshLog(backend);
    const a = log.lease(log.open(), "engram serve pid 101", T1);
    appendEvent(a.db, read("person:a", 1));
    // The holder pauses; a failover hands the lease to another server.
    a.release(T2);
    const b = log.lease(log.open(), "engram serve pid 202", T2);
    // The paused holder wakes and writes through the handle it still has.
    expect(() => appendEvent(a.db, read("person:a", 2))).toThrow(LeaseLostError);
    expect(() => a.db.transaction(() => a.db.prepare("SELECT 1 AS one").get())).toThrow(
      /moved past epoch 1/,
    );
    expect(lastSeq(b.db)).toBe(0);
    // The new holder writes.
    appendEvent(b.db, read("person:b", 3));
    expect(allEvents(b.db).map((e) => e.actor)).toEqual(["person:a", "person:b"]);
    b.release(T2);
  });

  // The review of card GV21: the fence was asked for only at the commit, after
  // the store had been written, so a deposed server left its words there.
  test("a deposed server changes no record of the store: its writes, promotions and grant changes are refused before the store is touched", async () => {
    const log = freshLog(backend);
    const dana: Actor = {
      id: "person:dana",
      level: "person",
      memberships: ["person:dana", "team:ops"],
      source: "user",
    };
    const item = (id: string, scope: string, content: string, version = 1) =>
      ({
        id,
        class: "semantic",
        scope,
        owner: dana.id,
        content,
        provenance: { kind: "user", ref: "gv21", hash: `sha256:${"0".repeat(64)}`, actor: dana.id },
        confidence: 0.9,
        valid_from: "2026-10-01T00:00:00Z",
        valid_to: null,
        ttl: null,
        grants: [],
        version,
        lineage: [],
        status: "active",
        store_ref: null,
        schema_version: 1,
      }) as MemoryItem;
    const TEAM = "01970000-0000-7000-8000-000000000001";
    const OWN = "01970000-0000-7000-8000-000000000002";
    // One store root, as two servers of a failover share it, its changes counted.
    const store = createFakeAdapter();
    let changes = 0;
    const counted = {
      ...store,
      write: (i: MemoryItem) => {
        changes++;
        return store.write(i);
      },
      delete: (r: Parameters<typeof store.delete>[0]) => {
        changes++;
        return store.delete(r);
      },
      deleteIf: (...a: Parameters<NonNullable<typeof store.deleteIf>>) => {
        changes++;
        return (store as Required<typeof store>).deleteIf(...a);
      },
    };
    let n = 0;
    const planeOn = (db: Db) =>
      createPlane({
        db,
        adapter: counted,
        policy: loadPreset("medium"),
        newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
      });
    const a = log.lease(log.open(), "engram serve pid 101", T1);
    const old = planeOn(a.db);
    await old.write(dana, item(TEAM, "team:ops", "the committed words"), T1);
    await old.write(
      dana,
      {
        ...item(OWN, "person:dana", "a candidate, waiting for dana"),
        status: "candidate",
      } as MemoryItem,
      T1,
    );
    const held = async () => ({
      team: (await store.list("team:ops")).map((i) => i.content),
      own: (await store.list("person:dana")).map((i) => i.content),
    });
    const before = await held();
    const wrote = changes;
    // The holder pauses; a failover hands the lease to another server.
    a.release(T2);
    const b = log.lease(log.open(), "engram serve pid 202", T2);
    const events = allEvents(b.db).length;
    const calls = (p: ReturnType<typeof planeOn>, words: string, version: number) =>
      [
        ["write", () => p.write(dana, item(TEAM, "team:ops", words, version), T2)],
        ["promote", () => p.promote(dana, OWN, "person:dana", T2, { review: true })],
        [
          "changeGrants",
          () =>
            p.changeGrants(
              dana,
              TEAM,
              {
                add: [
                  {
                    to: "person:eve",
                    class: "semantic",
                    expires: "2027-01-01T00:00:00Z",
                    mode: "read",
                  },
                ],
              },
              T2,
            ),
        ],
      ] as const;
    for (const [name, call] of calls(old, "words of the deposed", 2)) {
      await expect(call(), name).rejects.toThrow(LeaseLostError);
      expect(changes, name).toBe(wrote);
      expect(await held(), name).toEqual(before);
    }
    expect(allEvents(b.db)).toHaveLength(events);
    // The new holder makes the same calls, each allowed and each a change of the store.
    for (const [name, call] of calls(planeOn(b.db), "the new server's words", 2)) {
      const was = changes;
      expect((await call()).event.decision, name).toBe("allow");
      expect(changes, name).toBeGreaterThan(was);
    }
    b.release(T2);
  });

  test("a server deposed in the middle of an offboarding deletes nothing more", async () => {
    const log = freshLog(backend);
    const dana: Actor = {
      id: "person:dana",
      level: "person",
      memberships: ["person:dana"],
      source: "user",
    };
    const store = createFakeAdapter();
    const a = log.lease(log.open(), "engram serve pid 101", T1);
    let b: ReturnType<typeof takeWriterLease> | undefined;
    let deleted = 0;
    let n = 0;
    const deps = {
      db: a.db,
      adapter: {
        ...store,
        // The erasure looks for the record just before it deletes it: the
        // lease moves then, after the offboarding began in the log.
        read: (r: Parameters<typeof store.read>[0]) => {
          if (b === undefined) {
            a.release(T2);
            b = log.lease(log.open(), "engram serve pid 202", T2);
          }
          return store.read(r);
        },
        delete: (r: Parameters<typeof store.delete>[0]) => {
          deleted++;
          return store.delete(r);
        },
        deleteIf: (...a: Parameters<NonNullable<typeof store.deleteIf>>) => {
          deleted++;
          return (store as Required<typeof store>).deleteIf(...a);
        },
      },
      policy: loadPreset("medium"),
      newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
    };
    await createPlane(deps).write(
      dana,
      {
        id: "01970000-0000-7000-8000-000000000001",
        class: "semantic",
        scope: "person:dana",
        owner: dana.id,
        content: "dana's words",
        provenance: { kind: "user", ref: "x", hash: `sha256:${"0".repeat(64)}`, actor: dana.id },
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
      } as MemoryItem,
      T1,
    );
    await expect(offboard(deps, dana, { person: "person:dana", roles: [] }, T2)).rejects.toThrow(
      LeaseLostError,
    );
    expect(b).toBeDefined();
    expect(deleted).toBe(0);
    expect(await store.list("person:dana")).toHaveLength(1);
    // Nothing is recorded as a failure of the store.
    expect(allEvents((b as ReturnType<typeof takeWriterLease>).db).map((e) => e.policy_id)).toEqual(
      [expect.stringMatching(/write/), OFFBOARD_BEGIN_ID],
    );
    b?.release(T2);
  });

  test.skipIf(backend.name !== "postgres")(
    "on Postgres the lease's session asks its peer for keepalives, so a failed host's lease ends within about a minute",
    () => {
      const url = postgresUrl() as string;
      const schema = freshSchema();
      const db = keep(openInSchema(url, schema));
      migrate(db);
      let own: Db | undefined;
      const lease = takeWriterLease(db, {
        token: randomUUID(),
        holder: "engram serve pid 101",
        at: T1,
        connect: () => {
          own = keep(openInSchema(url, schema));
          return own;
        },
      });
      const held = own as Db;
      expect(held.prepare("SHOW tcp_keepalives_idle").get()?.tcp_keepalives_idle).toBe("30");
      expect(held.prepare("SHOW tcp_keepalives_interval").get()?.tcp_keepalives_interval).toBe(
        "10",
      );
      lease.release(T2);
    },
  );

  test("a stale writer's bare write, outside any transaction, is refused too", () => {
    const log = freshLog(backend);
    const a = log.lease(log.open(), "engram serve pid 101", T1);
    const note = (n: number) =>
      a.db
        .prepare(
          "INSERT INTO governance_heads (kind, subject, digest, state, seq) VALUES ('policy', ?, 'd', '{}', 1)",
        )
        .run(`s${n}`).changes;
    expect(note(1)).toBe(1);
    a.release(T2);
    const b = log.lease(log.open(), "engram serve pid 202", T2);
    expect(() => note(2)).toThrow(LeaseLostError);
    expect(b.db.prepare("SELECT subject FROM governance_heads").all()).toEqual([{ subject: "s1" }]);
    b.release(T2);
  });

  test("a lease row that cannot be read is an error, never a log without a lease table", () => {
    const db = freshLog(backend).open();
    db.exec("ALTER TABLE writer_lease RENAME COLUMN holder TO holder_was");
    expect(() => leaseRow(db)).toThrow(/holder/);
    db.exec("DROP TABLE writer_lease");
    expect(leaseRow(db)).toBeUndefined();
  });

  test("local handles without a server take no lease and keep the cross-handle lock", () => {
    const log = freshLog(backend);
    const one = log.open();
    const two = log.open();
    for (let n = 0; n < 6; n++) appendEvent(n % 2 === 0 ? one : two, read(`person:${n % 2}`, n));
    expect(allEvents(one).map((e) => e.seq)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(leaseRow(one)).toMatchObject({ epoch: 0, holder: null });
    // The cross-handle lock: inside one handle's transaction the other waits
    // and, bounded, is refused (card E2.6, card GV7).
    one.transaction(() => {
      expect(() =>
        two.transaction(() => two.prepare("SELECT 1 AS one").get(), { waitMs: 20 }),
      ).toThrow();
    });
  });

  test("the lease is one row, whatever is written, so the check every transaction makes reads one row", () => {
    const db = freshLog(backend).open();
    const row = db.prepare("INSERT INTO writer_lease (k, epoch, token) VALUES (?, 1, 't')");
    row.run(0);
    expect(() => row.run(0)).toThrow();
    expect(() => row.run(1)).toThrow();
  });

  test.skipIf(backend.name !== "postgres")(
    "on Postgres the lease is this database's: the same schema name in another database holds none",
    () => {
      const url = postgresUrl() as string;
      const schema = freshSchema();
      const here = keep(openInSchema(url, schema));
      migrate(here);
      // Every server has template1, so none is made and dropped: a drop
      // checkpoints the server and waits for each of its sessions, which took
      // more than three minutes on a loaded machine.
      const u = new URL(url);
      u.pathname = "/template1";
      const there = keep(openInSchema(u.toString(), schema));
      try {
        migrate(there);
        const connect = () => keep(openInSchema(url, schema));
        const lease = takeWriterLease(here, {
          token: randomUUID(),
          holder: "engram serve pid 101",
          at: T1,
          connect,
        });
        expect(leaseHeld(here)).toBe(true);
        expect(leaseHeld(there)).toBe(false);
        lease.release(T2);
      } finally {
        there.exec(`DROP SCHEMA ${schema} CASCADE`);
      }
    },
  );

  test.skipIf(backend.name !== "postgres")(
    "on Postgres the lease's lock is on a connection of its own, a cut of it hands the lease on, and the fence costs no round trip",
    () => {
      const log = freshLog(backend);
      const raw = log.open();
      const a = log.lease(raw, "engram serve pid 101", T1);
      // A log's first event asks once whether it holds the approval queue's tables (card GV59d2).
      appendEvent(a.db, read("person:a", 7));
      const before = postgresWire(raw)?.roundTrips ?? 0;
      appendEvent(a.db, read("person:a", 1));
      const fencedTrips = (postgresWire(raw)?.roundTrips ?? 0) - before;
      const plain = log.open();
      const plainBefore = postgresWire(plain)?.roundTrips ?? 0;
      appendEvent(plain, read("person:p", 2));
      expect(fencedTrips).toBe((postgresWire(plain)?.roundTrips ?? 0) - plainBefore);
      // Cut the lease's own connection: its session lock goes with it.
      const killer = log.open();
      const pid = killer
        .prepare(
          `SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND granted AND objsubid = 2
             AND classid = CAST(hashtext('engram.lease') AS oid)
             AND objid = CAST(hashtext(coalesce(current_schema(), '')) AS oid)`,
        )
        .get()?.pid;
      expect(pid).toBeDefined();
      killer.prepare("SELECT pg_terminate_backend(?) AS ok").get(pid as number);
      let b: ReturnType<typeof takeWriterLease> | undefined;
      for (let i = 0; i < 50 && b === undefined; i++) {
        try {
          b = log.lease(log.open(), "engram serve pid 202", T2);
        } catch (e) {
          if (!(e instanceof LeaseHeldError)) throw e;
        }
      }
      expect(b?.epoch).toBe(2);
      expect(() => appendEvent(a.db, read("person:a", 3))).toThrow(LeaseLostError);
      expect(lastSeq(killer)).toBe(2);
      b?.release(T2);
    },
  );
});
