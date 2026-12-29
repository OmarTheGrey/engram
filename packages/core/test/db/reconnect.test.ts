// Card GV21's acceptance test (ADR 0024's amendment of 2026-12-25), on
// embedded Postgres: the network a deployment brings, reproduced on loopback.
// The backend serving a connection is terminated in the middle of a call: the
// call fails closed (nothing of its transaction commits, a guard appends no
// event) and the next call succeeds on a new connection. Prepared statements
// are off but for a guard's reads (kept-plans.test.ts), so every statement works through a fresh connection per
// transaction, the way a pooler in transaction mode hands them out; and a
// replica, or any read-only session, is refused at open.
import { createFakeAdapter } from "@engram/adapters";
import { afterEach, describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { type Db, DbConnectionLostError, type Statement } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openPostgres, postgresWire } from "../../src/db/postgres.ts";
import { lastSeq } from "../../src/events.ts";
import { createPlane, GUARD_CONNECTION_LOST_ID } from "../../src/plane.ts";
import { loadPreset } from "../../src/policy/load.ts";
import type { MemoryItem } from "../../src/schema.ts";
import { freshSchema, openInSchema, postgresUrl } from "./backends.ts";
import { type PgProxy, pgProxy } from "./pg-proxy.ts";

const url = postgresUrl();
/**
 * What a handle here may take to connect again. A connection starts a process on
 * the server, which took over two seconds on a full machine; the tests hold what
 * a reconnection does and never how fast it is made.
 */
const AGAIN_MS = 20_000;
const AT = "2026-12-25T09:00:00Z";
const READER: Actor = {
  id: "person:reader",
  level: "team",
  memberships: ["team:ops"],
  source: "user",
};

const opened: Db[] = [];
const proxies: PgProxy[] = [];
afterEach(async () => {
  for (const db of opened.splice(0))
    try {
      db.close();
    } catch {
      // closed by the test
    }
  for (const p of proxies.splice(0)) await p.close();
});
const keep = (db: Db) => {
  opened.push(db);
  return db;
};

/** What `call` answers once the handle, given little time to connect again, has: each try before it is a lost connection. */
function again<T>(call: () => T): T {
  for (let i = 0; ; i++)
    try {
      return call();
    } catch (e) {
      if (!(e instanceof DbConnectionLostError) || i >= 50) throw e;
    }
}

const pidOf = (db: Db) => Number(db.prepare("SELECT pg_backend_pid() AS pid").get()?.pid);

function note(n: number, content: string): MemoryItem {
  return {
    id: `01970000-0000-7000-8000-${String(n).padStart(12, "0")}`,
    class: "semantic",
    scope: "team:ops",
    owner: READER.id,
    content,
    provenance: { kind: "user", ref: "gv21", hash: `sha256:${"0".repeat(64)}`, actor: READER.id },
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

/**
 * `db` with a trap: the first statement whose text contains `at` (once armed)
 * first terminates `db`'s own backend from `killer`, so the connection is lost
 * in the middle of the call that runs it.
 */
function trapped(db: Db, killer: Db, at: string) {
  let armed: number | undefined;
  const spring = (sql: string) => {
    if (armed === undefined || !sql.includes(at)) return;
    const pid = armed;
    armed = undefined;
    killer.prepare("SELECT pg_terminate_backend(?) AS ok").get(pid);
  };
  const wrapped: Db = {
    dialect: db.dialect,
    exec: (sql) => db.exec(sql),
    prepare(sql): Statement {
      const s = db.prepare(sql);
      return {
        run: (...p) => {
          spring(sql);
          return s.run(...p);
        },
        get: (...p) => {
          spring(sql);
          return s.get(...p);
        },
        all: (...p) => {
          spring(sql);
          return s.all(...p);
        },
      };
    },
    transaction: (fn, options) => db.transaction(fn, options),
    close: () => db.close(),
  };
  return {
    db: wrapped,
    arm: () => {
      armed = pidOf(db);
    },
  };
}

describe.skipIf(url === undefined)("reconnection on embedded Postgres", () => {
  const pg = url ?? "";

  test("the backend terminated in the middle of a call: the call fails closed, the next succeeds on a new connection", () => {
    const db = keep(openInSchema(pg, freshSchema()));
    const before = pidOf(db);
    expect(() => db.prepare("SELECT pg_terminate_backend(pg_backend_pid()) AS ok").get()).toThrow(
      DbConnectionLostError,
    );
    const after = pidOf(db);
    expect(after).not.toBe(before);
    expect(db.prepare("SELECT 1 AS one").get()).toEqual({ one: 1 });
  });

  test("lost inside a transaction: nothing of it commits, its later statements are refused, the next transaction commits", () => {
    const schema = freshSchema();
    const db = keep(openInSchema(pg, schema));
    db.exec("CREATE TABLE t (a INTEGER)");
    const insert = (a: number) => db.prepare("INSERT INTO t VALUES (?)").run(a);
    expect(() =>
      db.transaction(() => {
        insert(1);
        try {
          db.prepare("SELECT pg_terminate_backend(pg_backend_pid()) AS ok").get();
        } catch {
          // a body that swallows the loss and goes on is still refused
        }
        insert(2);
      }),
    ).toThrow(DbConnectionLostError);
    const rows = () => db.prepare("SELECT a FROM t ORDER BY a").all();
    expect(rows()).toEqual([]);
    db.transaction(() => insert(3));
    expect(rows()).toEqual([{ a: 3 }]);
  });

  test("a guard whose connection is lost fails closed: an empty context with its rule, no event, no partial transaction; the next guard is answered", async () => {
    const schema = freshSchema();
    const raw = keep(openInSchema(pg, schema));
    migrate(raw);
    const killer = keep(openInSchema(pg, schema));
    const trap = trapped(raw, killer, "FROM items WHERE id");
    let n = 0;
    const plane = createPlane({
      db: trap.db,
      adapter: createFakeAdapter(),
      policy: loadPreset("medium"),
      newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
      retrieval: { pipeline: "index" },
    });
    for (let i = 0; i < 3; i++)
      expect(
        (await plane.write(READER, note(i, `runbook ${i} for the pager`), AT)).event.decision,
      ).toBe("allow");
    const first = await plane.guard(READER, { question: "pager runbook", at: AT });
    expect(first.items.length).toBe(3);
    const seq = lastSeq(killer);
    trap.arm();
    // An empty context with its rule: nothing decided, recorded or committed.
    const lost = await plane.guard(READER, { question: "pager runbook", at: AT });
    expect(lost).toMatchObject({
      items: [],
      event: null,
      decision_id: null,
      policy_id: GUARD_CONNECTION_LOST_ID,
      complete: false,
      cut: { rule: GUARD_CONNECTION_LOST_ID, stage: "lock", fetched: 0, ranked: 0 },
    });
    expect(lastSeq(killer)).toBe(seq);
    const again = await plane.guard(READER, { question: "pager runbook", at: AT });
    expect(again.items.map((i) => i.id)).toEqual(first.items.map((i) => i.id));
    expect(lastSeq(killer)).toBe(seq + 1);
  });

  test("prepared statements are off: the session holds no named prepared statement after parameterised queries", () => {
    const db = keep(openInSchema(pg, freshSchema()));
    for (let i = 0; i < 5; i++)
      expect(db.prepare("SELECT ? AS n").get(i)).toEqual({ n: String(i) });
    db.transaction(() => {
      for (let i = 0; i < 3; i++) db.prepare("SELECT CAST(? AS INTEGER) AS n").get(i);
    });
    expect(Number(db.prepare("SELECT count(*) AS n FROM pg_prepared_statements").get()?.n)).toBe(0);
  });

  test("through a pooler in transaction mode (a fresh connection per transaction) every statement and the plane work", async () => {
    const schema = freshSchema();
    keep(openInSchema(pg, schema)).close();
    const db = keep(openPostgres(pg, { schema, pooler: "transaction" }));
    migrate(db);
    const pids = new Set<number>();
    for (let i = 0; i < 3; i++) db.transaction(() => pids.add(pidOf(db)));
    expect(pids.size).toBe(3);
    let n = 0;
    const plane = createPlane({
      db,
      adapter: createFakeAdapter(),
      policy: loadPreset("medium"),
      newId: () => `01990000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
      retrieval: { pipeline: "index" },
    });
    for (let i = 0; i < 3; i++)
      expect((await plane.write(READER, note(i, `deploy note ${i}`), AT)).event.decision).toBe(
        "allow",
      );
    const g = await plane.guard(READER, { question: "deploy note", at: AT });
    expect(g.items).toHaveLength(3);
    expect((await plane.read(READER, { text: "deploy", at: AT })).items).toHaveLength(3);
    expect(lastSeq(db)).toBe(4);
    expect(postgresWire(db)?.roundTrips).toBeGreaterThan(0);
  });

  test("a replica, or any read-only session, is refused at open: a log is read and written only at its head", () => {
    const admin = keep(openPostgres(pg));
    const role = `ro_${process.pid}_${Date.now()}`;
    admin.exec(
      `CREATE ROLE ${role} LOGIN PASSWORD 'ro'; ALTER ROLE ${role} SET default_transaction_read_only = on`,
    );
    try {
      const u = new URL(pg);
      u.username = role;
      u.password = "ro";
      expect(() => keep(openPostgres(u.toString()))).toThrow(/replica|read only/);
    } finally {
      admin.exec(`DROP ROLE ${role}`);
    }
  });

  let roles = 0;
  /** A login role of its own on the server, with a handle opened as it, for a test that changes what the role may do. */
  function asRole(options: Parameters<typeof openPostgres>[1] = {}) {
    const admin = keep(openPostgres(pg));
    const role = `gv21_${process.pid}_${process.env.VITEST_POOL_ID ?? "0"}_${++roles}`;
    admin.exec(`CREATE ROLE ${role} LOGIN PASSWORD 'gv21'`);
    const u = new URL(pg);
    u.username = role;
    u.password = "gv21";
    const db = keep(openPostgres(u.toString(), options));
    const cut = () => {
      const pid = pidOf(db);
      admin.prepare("SELECT pg_terminate_backend(?) AS ok").get(pid);
      // The backend is gone from the server before the next connection is tried.
      const alive = admin.prepare("SELECT count(*) AS n FROM pg_stat_activity WHERE pid = ?");
      for (let i = 0; i < 1000 && Number(alive.get(pid)?.n) > 0; i++);
    };
    return { admin, role, db, cut };
  }

  test("an outage longer than the statement timeout fails each call and never closes the Db: the first call after it is answered", () => {
    const { admin, role, db, cut } = asRole({ timeoutMs: 400 });
    cut();
    // The server refuses every connection of the role (53300), as one out of slots does.
    admin.exec(`ALTER ROLE ${role} CONNECTION LIMIT 0`);
    for (let i = 0; i < 3; i++)
      expect(() => db.prepare("SELECT 1 AS one").get()).toThrow(DbConnectionLostError);
    admin.exec(`ALTER ROLE ${role} CONNECTION LIMIT -1`);
    expect(again(() => db.prepare("SELECT 1 AS one").get())).toEqual({ one: 1 });
  });

  test("a connection made again to a replica, or a read-only session, is refused too: the head is asked for on every connection", () => {
    const { admin, role, db, cut } = asRole({ timeoutMs: 400 });
    cut();
    admin.exec(`ALTER ROLE ${role} SET default_transaction_read_only = on`);
    // The first call may be the one that hears of the loss; the next connects again.
    expect(() => db.prepare("SELECT 1 AS one").get()).toThrow(DbConnectionLostError);
    // One that ran out of time says so; the refusal is what a connection that was made answers.
    let refused = "";
    for (let i = 0; i < 50 && !/replica|read only/.test(refused); i++)
      try {
        db.prepare("SELECT 1 AS one").get();
        refused = "answered";
        break;
      } catch (e) {
        expect(e).toBeInstanceOf(DbConnectionLostError);
        refused = (e as Error).message;
      }
    expect(refused).toMatch(/replica|read only/);
    admin.exec(`ALTER ROLE ${role} RESET default_transaction_read_only`);
    expect(again(() => db.prepare("SELECT 1 AS one").get())).toEqual({ one: 1 });
  });

  test("a connection lost while the COMMIT was in flight says its outcome is unknown; one lost before it says nothing committed", () => {
    const db = keep(openInSchema(pg, freshSchema()));
    db.exec("CREATE TABLE t (a INTEGER)");
    const lost = (fn: () => void) => {
      try {
        db.transaction(fn);
      } catch (e) {
        return e as DbConnectionLostError;
      }
      throw new Error("the transaction committed");
    };
    // The held write that ends the backend is sent with the COMMIT.
    const during = lost(() => {
      db.prepare("INSERT INTO t SELECT 1 WHERE pg_terminate_backend(pg_backend_pid())").run();
    });
    expect(during).toBeInstanceOf(DbConnectionLostError);
    expect(during.in_doubt).toBe(true);
    expect(during.message).toMatch(/whether it committed is not known/);
    const before = lost(() => {
      db.prepare("SELECT pg_terminate_backend(pg_backend_pid()) AS ok").get();
    });
    expect(before).toBeInstanceOf(DbConnectionLostError);
    expect(before.in_doubt).toBe(false);
  });

  // Found while the health check was tested: a worker that heard of the loss
  // between two calls opened a new session for the next one, without the
  // setting, and nothing said so.
  test.each([
    ["in the middle of a call", 0],
    ["between two calls, the worker hearing of it before the next", 300],
  ])(
    "a session changed by a bare SET is never replaced: its connection lost %s closes the handle",
    async (_when, settle) => {
      const admin = keep(openPostgres(pg));
      const db = keep(openPostgres(pg));
      const setting = () =>
        db.prepare("SELECT current_setting('application_name') AS name").get()?.name;
      db.exec("SET application_name TO 'by hand'");
      expect(setting()).toBe("by hand");
      const pid = pidOf(db);
      admin.prepare("SELECT pg_terminate_backend(?) AS ok").get(pid);
      await new Promise((done) => setTimeout(done, settle));
      expect(setting).toThrow(/the Db is closed/);
      expect(setting).toThrow(/postgres Db is closed/);
      expect(db.ended?.()).toMatch(/connection to Postgres was lost/);
    },
  );

  test("a SET the server refused, or one inside a transaction as SET LOCAL, leaves the handle able to connect again", async () => {
    const admin = keep(openPostgres(pg));
    const db = keep(openPostgres(pg));
    expect(() => db.exec("SET no_such_setting TO 'x'")).toThrow(/no_such_setting/);
    db.transaction(() => db.exec("SET LOCAL application_name TO 'for now'"));
    admin.prepare("SELECT pg_terminate_backend(?) AS ok").get(pidOf(db));
    await new Promise((done) => setTimeout(done, 300));
    expect(db.prepare("SELECT 1 AS one").get()).toEqual({ one: 1 });
    expect(db.ended?.()).toBeUndefined();
  });

  test("a transaction begun by hand (a check's read-only snapshot) never goes on in a new session", () => {
    const db = keep(openInSchema(pg, freshSchema()));
    const killer = keep(openPostgres(pg));
    db.exec("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    killer.prepare("SELECT pg_terminate_backend(?) AS ok").get(pidOf(db));
    // Long enough for the worker to hear of it while no call is in flight.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    expect(() => db.prepare("SELECT 1 AS one").get()).toThrow(DbConnectionLostError);
    expect(() => db.prepare("SELECT 1 AS one").get()).toThrow(DbConnectionLostError);
    expect(() => db.exec("ROLLBACK")).toThrow(DbConnectionLostError);
    expect(db.prepare("SELECT 1 AS one").get()).toEqual({ one: 1 });
  });

  test("the writes a transaction holds are bounded: a long one is sent in batches, whole and in order", () => {
    const db = keep(openInSchema(pg, freshSchema()));
    db.exec("CREATE TABLE t (n BIGSERIAL, a INTEGER)");
    const before = postgresWire(db)?.roundTrips ?? 0;
    db.transaction(() => {
      const insert = db.prepare("INSERT INTO t (a) VALUES (?)");
      for (let a = 0; a < 1000; a++) insert.run(a);
    });
    const trips = (postgresWire(db)?.roundTrips ?? 0) - before;
    expect(trips).toBeGreaterThanOrEqual(4);
    expect(trips).toBeLessThanOrEqual(6);
    expect(
      db
        .prepare("SELECT a FROM t ORDER BY n")
        .all()
        .map((r) => r.a),
    ).toEqual(Array.from({ length: 1000 }, (_, a) => a));
  });

  // The review of card GV21: a network that goes silent (no FIN, no RST: a
  // dropped load balancer entry, a firewall, a failed host) is the likeliest
  // loss in a cloud deployment, and it closed the handle for good.
  test("a silent cut fails the call closed as a lost connection, never closes the Db, and the first call after it heals is answered", async () => {
    const proxy = await pgProxy(pg);
    proxies.push(proxy);
    const db = keep(
      openInSchema(proxy.url, freshSchema(), { timeoutMs: 1000, reconnectMs: AGAIN_MS }),
    );
    db.exec("CREATE TABLE t (a INTEGER)");
    const lost = (fn: () => void): DbConnectionLostError => {
      try {
        fn();
      } catch (e) {
        expect(e).toBeInstanceOf(DbConnectionLostError);
        return e as DbConnectionLostError;
      }
      throw new Error("the call answered");
    };
    proxy.silence();
    // A read has nothing in doubt; the next calls find no server and fail too.
    expect(lost(() => db.prepare("SELECT 1 AS one").get()).in_doubt).toBe(false);
    expect(
      lost(() => db.transaction(() => db.prepare("INSERT INTO t VALUES (1)").run())).in_doubt,
    ).toBe(false);
    proxy.heal();
    expect(db.prepare("SELECT 1 AS one").get()).toEqual({ one: 1 });
    // Inside a transaction: every later statement is refused, and nothing commits.
    lost(() =>
      db.transaction(() => {
        db.prepare("INSERT INTO t VALUES (2)").run();
        proxy.silence();
        try {
          db.prepare("SELECT 1 AS one").get();
        } catch {
          // swallowed: the transaction is refused all the same
        }
        proxy.heal();
        db.prepare("SELECT 1 AS one").get();
      }),
    );
    // At the COMMIT: no client can know whether the server applied it.
    const during = lost(() =>
      db.transaction(() => {
        db.prepare("INSERT INTO t VALUES (3)").run();
        proxy.silence();
      }),
    );
    expect(during.in_doubt).toBe(true);
    proxy.heal();
    expect(db.prepare("SELECT a FROM t").all()).toEqual([]);
    db.transaction(() => db.prepare("INSERT INTO t VALUES (4)").run());
    expect(db.prepare("SELECT a FROM t").all()).toEqual([{ a: 4 }]);
    // The read snapshot's connection too: it wrote nothing, so nothing is in doubt.
    proxy.silence();
    expect(lost(() => db.snapshot?.(() => db.prepare("SELECT a FROM t").all())).in_doubt).toBe(
      false,
    );
    proxy.heal();
    expect(db.snapshot?.(() => db.prepare("SELECT a FROM t").all())).toEqual([{ a: 4 }]);
  }, 120_000);

  // Met once in a full run: the driver asked each new connection for its array
  // types by itself, in a promise no one held, so a link given up on while it
  // waited for them ended the whole worker.
  test("a reconnection given up on at any moment of its start is a lost connection, never a failed worker", async () => {
    const proxy = await pgProxy(pg);
    proxies.push(proxy);
    const db = keep(openInSchema(proxy.url, freshSchema(), { timeoutMs: 400 }));
    const ask = (): unknown => {
      try {
        return db.prepare("SELECT 1 AS one").get();
      } catch (e) {
        return e;
      }
    };
    let late = 0;
    for (let ms = 10; ms <= 130; ms += 10) {
      proxy.down();
      expect(ask()).toBeInstanceOf(DbConnectionLostError);
      proxy.heal();
      // The start of a connection is several exchanges, so its time runs out
      // later and later in it as the delay shrinks.
      proxy.delay(ms);
      const r = ask();
      if (r instanceof Error) {
        late++;
        expect(r).toBeInstanceOf(DbConnectionLostError);
        expect(r.message, `at ${ms} ms`).not.toMatch(/worker failed/);
      }
      proxy.delay(0);
      expect(again(() => db.prepare("SELECT 1 AS one").get())).toEqual({ one: 1 });
    }
    expect(late).toBeGreaterThan(0);
  }, 120_000);

  test("a guard met by a silent cut answers the empty context, and the next one is answered", async () => {
    const proxy = await pgProxy(pg);
    proxies.push(proxy);
    const schema = freshSchema();
    const adapter = createFakeAdapter();
    let n = 0;
    const planeOver = (db: Db) =>
      createPlane({
        db,
        adapter,
        policy: loadPreset("medium"),
        newId: () => `019a0000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
        retrieval: { pipeline: "index" },
      });
    // Written through a handle with the usual time limit: the short one below is
    // for what follows the cut, and a full machine once spent it on this write.
    const setup = keep(openInSchema(pg, schema));
    migrate(setup);
    await planeOver(setup).write(READER, note(1, "the pager runbook"), AT);
    const plane = planeOver(
      keep(openInSchema(proxy.url, schema, { timeoutMs: 1000, reconnectMs: AGAIN_MS })),
    );
    proxy.silence();
    for (let i = 0; i < 2; i++)
      expect(await plane.guard(READER, { question: "pager runbook", at: AT })).toMatchObject({
        items: [],
        policy_id: GUARD_CONNECTION_LOST_ID,
      });
    proxy.heal();
    expect((await plane.guard(READER, { question: "pager runbook", at: AT })).items).toHaveLength(
      1,
    );
  }, 120_000);

  test("a silent first host does not keep a reconnection from the second", async () => {
    const proxy = await pgProxy(pg);
    proxies.push(proxy);
    const at = new URL(proxy.url);
    const second = new URL(pg);
    const db = keep(
      openPostgres(
        `postgres://${at.username}:${at.password}@${at.host},${second.host}${at.pathname}`,
        { timeoutMs: 1000, reconnectMs: AGAIN_MS },
      ),
    );
    expect(proxy.connections()).toBe(1);
    proxy.silence();
    const answered = () => {
      try {
        return db.prepare("SELECT 1 AS one").get()?.one === 1;
      } catch (e) {
        expect(e).toBeInstanceOf(DbConnectionLostError);
        return false;
      }
    };
    let calls = 1;
    while (!answered() && calls < 4) calls++;
    // The call that lost it, one that met the silent host, then the second host.
    expect(calls).toBeLessThanOrEqual(3);
  }, 120_000);

  // The second review of card GV21: the driver, given two hosts, keeps a failed
  // connection's error to itself while it has a host left, so an attempt the
  // server refused was never rejected and waited out the whole time to
  // reconnect; and an open with every host down named a timeout, a minute late.
  test("an outage is ridden out with backoff however many hosts the url names, and a host that refuses says so at once", async () => {
    const at = new URL(pg);
    const login = `postgres://${at.username}:${at.password}@`;
    for (const others of ["", "127.0.0.1:1,"]) {
      const proxy = await pgProxy(pg);
      proxies.push(proxy);
      const db = keep(openPostgres(`${login}${others}${new URL(proxy.url).host}${at.pathname}`));
      await proxy.downFor(1_500);
      // Long enough for the worker to hear of the loss, so the next call only waits the outage out.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
      expect(db.prepare("SELECT 1 AS one").get(), others).toEqual({ one: 1 });
    }
    expect(() =>
      openPostgres(`${login}127.0.0.1:1,127.0.0.1:2${at.pathname}`, {
        connectTimeoutMs: 20_000,
      }),
    ).toThrow(/ECONNREFUSED/);
  }, 120_000);

  test("a transaction's held writes are one exchange with the server however large, and bind every kind of value", async () => {
    const proxy = await pgProxy(pg);
    proxies.push(proxy);
    const db = keep(openInSchema(proxy.url, freshSchema()));
    db.exec(
      "CREATE TABLE v (n INTEGER, b BIGINT, r DOUBLE PRECISION, t TEXT, y BYTEA, f BOOLEAN, j JSONB, d TIMESTAMPTZ)",
    );
    const words = "x".repeat(40_000);
    proxy.delay(250);
    const before = proxy.turns();
    db.transaction(() => {
      const insert = db.prepare("INSERT INTO v (n, b, r, t, y) VALUES (?, ?, ?, ?, ?)");
      for (let n = 0; n < 200; n++)
        insert.run(n, 2n ** 60n + BigInt(n), n / 4, words, new Uint8Array([0, 92, 255, n]));
    });
    // The begin, then every insert with the COMMIT: about 8 MB in one exchange.
    expect(proxy.turns() - before).toBe(2);
    proxy.delay(0);
    expect(db.prepare("SELECT n, b, r, length(t) AS t, y FROM v WHERE n = ?").get(199)).toEqual({
      n: 199,
      b: 2n ** 60n + 199n,
      r: 49.75,
      t: 40_000,
      y: new Uint8Array([0, 92, 255, 199]),
    });
    db.prepare("INSERT INTO v (n, b, t, y, f, d) VALUES (?, ?, ?, ?, ?, ?)").run(
      -1,
      null,
      null,
      null,
      "true",
      "2026-12-25T09:00:00Z",
    );
    expect(
      db
        .prepare("SELECT b, t, y, f, d = CAST(? AS TIMESTAMPTZ) AS d FROM v WHERE n = ?")
        .get("2026-12-25T09:00:00Z", -1),
    ).toEqual({ b: null, t: null, y: null, f: 1, d: 1 });
    // A refused statement of a batch fails the transaction, and the next one runs.
    expect(() =>
      db.transaction(() => {
        db.prepare("INSERT INTO v (n) VALUES (?)").run("not a number");
        db.prepare("INSERT INTO v (n) VALUES (?)").run(1000);
      }),
    ).toThrow(/invalid input syntax/);
    expect(db.prepare("SELECT count(*) AS n FROM v WHERE n = ?").get(1000)).toEqual({ n: 0 });
  }, 120_000);

  test("a url naming several hosts tries them in turn", () => {
    const u = new URL(pg);
    // Port 1 answers nothing on loopback.
    const hosts = `127.0.0.1:1,${u.hostname}:${u.port}`;
    const db = keep(openPostgres(`postgres://${u.username}:${u.password}@${hosts}${u.pathname}`));
    expect(db.prepare("SELECT 1 AS one").get()).toEqual({ one: 1 });
  });
});
