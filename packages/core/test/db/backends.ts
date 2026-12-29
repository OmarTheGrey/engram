// The backends every Db test runs on (ADR 0024): node:sqlite always, Postgres
// when the globalSetup (global-setup.ts) provided a server. A test file runs
// its suite once per backend with `forEachBackend` and opens its databases
// through the backend, never through openSqlite or openPostgres.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, inject } from "vitest";
import { sealingProvider } from "../../src/crypto/sealed.ts";
import { type Db, forwardPrefetch, forwardSnapshot } from "../../src/db/db.ts";
import { openPostgres, type PostgresOptions, postgresWire } from "../../src/db/postgres.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { keepsChain } from "../../src/log/chain.ts";

export interface Backend {
  name: "sqlite" | "postgres";
  /** Why this backend's runs are skipped, or undefined when they run. */
  skip: string | undefined;
  /** A fresh, empty database. */
  open(): Db;
  /** Two connections to one fresh, empty database. */
  pair(): [Db, Db];
  /** A property's run count on this backend: Postgres pays a round trip per statement. */
  runs(n: number): number;
}

// Every Db a backend hands out, until it is closed: forEachBackend closes
// what a test left open, failed or not, so a failing test leaks no connection.
const handedOut = new Set<Db>();
/** Each tracked handle's backend handle (card GV50, item 8: the statement cache's counts are the backend's). */
const inner = new WeakMap<Db, Db>();

/** The backend's own handle behind one a backend handed out, or `db` itself. */
export function backendDb(db: Db): Db {
  return inner.get(db) ?? db;
}

function tracked(db: Db): Db {
  handedOut.add(db);
  const handle: Db = {
    dialect: db.dialect,
    exec: (sql) => db.exec(sql),
    prepare: (sql) => db.prepare(sql),
    transaction: (fn, options) => db.transaction(fn, options),
    // Card GV6: the backend's read snapshot, through the tracking handle.
    ...forwardSnapshot(db),
    // Card GV21: the backend's prefetch, so every Postgres suite runs the
    // guard's round-trip path (plane/prefetch.ts).
    ...forwardPrefetch(db),
    close() {
      if (handedOut.delete(db)) db.close();
    },
  };
  inner.set(handle, db);
  return handle;
}

/** Closes every Db a backend handed out that the test did not close. */
export function closeLeftovers(): void {
  for (const db of [...handedOut]) {
    handedOut.delete(db);
    try {
      db.close();
    } catch {
      // a Db that already failed
    }
  }
}

export const sqliteBackend: Backend = {
  name: "sqlite",
  skip: undefined,
  open: () => tracked(openSqlite(":memory:")),
  pair() {
    const path = join(mkdtempSync(join(tmpdir(), "engram-db-")), "plane.sqlite");
    return [tracked(openSqlite(path)), tracked(openSqlite(path))];
  },
  runs: (n) => n,
};

/** The Postgres server's url, or undefined when the Postgres runs are skipped. */
export function postgresUrl(): string | undefined {
  const target = inject("engramPostgres");
  return target && "url" in target ? target.url : undefined;
}

let schemas = 0;

/**
 * A schema name no other test, worker or process uses on the server. The
 * global teardown drops every schema of this shape on a named server.
 */
export function freshSchema(): string {
  return `t${process.pid}_${process.env.VITEST_POOL_ID ?? "0"}_${schemas++}`;
}

/** A Postgres Db whose log lives in `schema` (created when absent), set through the connection's options. */
export function openInSchema(url: string, schema: string, options: PostgresOptions = {}): Db {
  const db = openPostgres(url, { ...options, schema });
  try {
    db.exec(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
  } catch (e) {
    db.close();
    throw e;
  }
  return db;
}

// Opening a Postgres Db starts a worker thread and a connection (about 130 ms
// here), which property tests opening a database per run cannot pay. open()
// therefore hands out a pooled connection in a new schema, and close() drops
// the schema, resets the session (ROLLBACK, RESET) and returns the connection
// to the pool, or closes it when the reset fails; the Db the test holds refuses
// statements after close(), as any closed Db does. The reset is DISCARD ALL but
// for its DEALLOCATE ALL: the plans a guard's reads keep (card GV59d5) stay, as
// on a served session, where DISCARD ALL made the handle give up naming them
// after its first test, for every test after it.
const idle: Db[] = [];
const RESET =
  "CLOSE ALL; SET SESSION AUTHORIZATION DEFAULT; RESET ALL; UNLISTEN *; SELECT pg_advisory_unlock_all(); DISCARD PLANS; DISCARD TEMP; DISCARD SEQUENCES";

// How the handles this file's tests have closed ran their guards' reads on
// Postgres (card GV59d5): how many reads ran by a plan the session kept, and
// how many handles had given up naming any.
const plansKept = { reads: 0, unnamed: 0 };

/**
 * Registers, for a file whose guards must run on Postgres as a served guard
 * does, that they did: by plans the session keeps, on every handle it opened.
 */
export function byKeptPlans(): void {
  afterAll(() => {
    if (postgresUrl() === undefined) return;
    expect(plansKept.reads, "reads run by a plan the session kept").toBeGreaterThan(0);
    expect(plansKept.unnamed, "handles that gave up naming their reads").toBe(0);
  });
}

function pooled(url: string): Db {
  const conn = idle.pop() ?? openPostgres(url);
  const before = postgresWire(conn)?.plansKept ?? 0;
  const schema = freshSchema();
  conn.exec(`CREATE SCHEMA ${schema}; SET search_path TO ${schema}`);
  let closed = false;
  const live = () => {
    if (closed) throw new Error("this Db is closed");
    return conn;
  };
  return {
    dialect: conn.dialect,
    exec: (sql) => live().exec(sql),
    prepare(sql) {
      live().prepare(sql);
      return {
        run: (...p) =>
          live()
            .prepare(sql)
            .run(...p),
        get: (...p) =>
          live()
            .prepare(sql)
            .get(...p),
        all: (...p) =>
          live()
            .prepare(sql)
            .all(...p),
      };
    },
    transaction: (fn, options) => live().transaction(fn, options),
    // Card GV6: the pooled connection's snapshot reads the schema this
    // handle's session SET names (postgres.ts copies the search path).
    snapshot: (fn) => {
      const conn = live();
      if (conn.snapshot === undefined) throw new Error("the pooled connection has no snapshot");
      return conn.snapshot(fn);
    },
    // Card GV21: the pooled connection's prefetch, through the pooled handle.
    prefetch: (reads) => live().prefetch?.(reads),
    close() {
      if (closed) return;
      closed = true;
      const wire = postgresWire(conn);
      plansKept.reads += (wire?.plansKept ?? 0) - before;
      if (wire?.unnamed === true) plansKept.unnamed++;
      try {
        conn.exec("ROLLBACK");
        conn.exec(`DROP SCHEMA ${schema} CASCADE`);
        conn.exec(RESET);
        idle.push(conn);
      } catch {
        try {
          conn.close();
        } catch {
          // already closed
        }
      }
    },
  };
}

function postgresBackend(): Backend {
  const target = inject("engramPostgres");
  const skip = target && "skip" in target ? target.skip : target ? undefined : "no globalSetup";
  const url = () => {
    const u = postgresUrl();
    if (!u) throw new Error(`Postgres runs are skipped: ${skip}`);
    return u;
  };
  return {
    name: "postgres",
    skip,
    open: () => tracked(pooled(url())),
    pair() {
      const schema = freshSchema();
      return [tracked(openInSchema(url(), schema)), tracked(openInSchema(url(), schema))];
    },
    runs: (n) => Math.max(10, Math.ceil(n / 5)),
  };
}

export const BACKENDS: Backend[] = [sqliteBackend, postgresBackend()];

/** The tables of `db`'s log (its schema on Postgres), and which table each foreign key's table references. */
function logTables(db: Db): { tables: string[]; references: [string, string][] } {
  const name = (r: Record<string, unknown>, k: string) => String(r[k]);
  if (db.dialect === "sqlite") {
    return {
      tables: db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        .all()
        .map((r) => name(r, "name")),
      references: db
        .prepare(
          `SELECT m.name AS child, f."table" AS parent FROM sqlite_master m, pragma_foreign_key_list(m.name) f WHERE m.type = 'table'`,
        )
        .all()
        .map((r) => [name(r, "child"), name(r, "parent")]),
    };
  }
  return {
    tables: db
      .prepare(
        "SELECT tablename AS name FROM pg_tables WHERE schemaname = current_schema() ORDER BY tablename",
      )
      .all()
      .map((r) => name(r, "name")),
    references: db
      .prepare(
        `SELECT ch.relname AS child, pa.relname AS parent FROM pg_constraint c
           JOIN pg_class ch ON ch.oid = c.conrelid JOIN pg_class pa ON pa.oid = c.confrelid
         WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace`,
      )
      .all()
      .map((r) => [name(r, "child"), name(r, "parent")]),
  };
}

/**
 * Empties a migrated log for the next run of a property, leaving it as a
 * freshly migrated one: every row of every table but `schema_migrations` is
 * deleted, a table before any table it references, in one transaction.
 * The tables are read from the catalogue once, when the emptier is made, so
 * a table a later migration adds is emptied too. A property that opens and
 * migrates a database per run pays, on Postgres, about 140 ms of DDL per run
 * (card FLAKE: 94 ms to migrate, 44 ms to drop the schema); emptying costs one
 * round trip.
 *
 * For a bare handle only: one that keeps no chain (keepChain), seals nothing
 * (useSealing) and backs no Plane. Their per-handle state lives beside the
 * Db, not in its tables, and survives the delete (a chain keeper then finds no
 * head row, a sealer keeps data keys whose rows are gone). A handle that keeps
 * the chain or seals is refused, when the emptier is made and each time it
 * runs; a Plane's handle is not detected, so pass none.
 */
export function logEmptier(db: Db): () => void {
  const refuse = () => {
    if (keepsChain(db)) throw new Error("logEmptier: this handle keeps the chain (keepChain)");
    if (sealingProvider(db)) throw new Error("logEmptier: this handle seals (useSealing)");
  };
  refuse();
  const { tables, references } = logTables(db);
  // Card GV5: an FTS5 table (the text index) is emptied through itself, by
  // its delete-all command, which leaves its shadow tables (FTS5's own, which
  // refuse a DELETE of their settings) as a fresh migration made them.
  const virtual =
    db.dialect === "sqlite"
      ? db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND sql LIKE 'CREATE VIRTUAL TABLE%'",
          )
          .all()
          .map((r) => String(r.name))
      : [];
  const shadow = (t: string) =>
    virtual.some((v) =>
      ["data", "idx", "docsize", "config", "content"].some((s) => t === `${v}_${s}`),
    );
  const left = new Set(tables.filter((t) => t !== "schema_migrations" && !shadow(t)));
  const order: string[] = [];
  while (left.size > 0) {
    // A table no remaining table references (itself aside) can go now.
    const free = [...left].filter(
      (t) => !references.some(([child, parent]) => parent === t && child !== t && left.has(child)),
    );
    if (free.length === 0) throw new Error(`a foreign key cycle among ${[...left].join(", ")}`);
    for (const t of free.sort()) {
      order.push(t);
      left.delete(t);
    }
  }
  const sql = order
    .map((t) =>
      virtual.includes(t) ? `INSERT INTO ${t} (${t}) VALUES ('delete-all');` : `DELETE FROM ${t};`,
    )
    .join("\n");
  return () => {
    refuse();
    db.transaction(() => db.exec(sql));
  };
}

/**
 * Registers `suite` once per backend, as a describe block named after it; a
 * skipped backend's block is skipped. Databases the suite leaves open are
 * closed after each test.
 */
export function forEachBackend(suite: (backend: Backend) => void): void {
  for (const backend of BACKENDS) {
    describe.skipIf(backend.skip !== undefined)(backend.name, () => {
      afterEach(closeLeftovers);
      suite(backend);
    });
  }
}
