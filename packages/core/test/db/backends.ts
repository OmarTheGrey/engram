// The backends every Db test runs on (ADR 0024): node:sqlite always, Postgres
// when the globalSetup (global-setup.ts) provided a server. A test file runs
// its suite once per backend with `forEachBackend` and opens its databases
// through the backend, never through openSqlite or openPostgres.
import { copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, inject } from "vitest";
import { beforeFreshSource, currentTestFile } from "../../../../scripts/test/fresh.ts";
import { tempFolder } from "../../../../scripts/test/temp.ts";
import { sealingProvider } from "../../src/crypto/sealed.ts";
import { type Db, forwardPrefetch, forwardSnapshot } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openPostgres, type PostgresOptions, postgresWire } from "../../src/db/postgres.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { keepsChain } from "../../src/log/chain.ts";

export interface Backend {
  name: "sqlite" | "postgres";
  /** Why this backend's runs are skipped, or undefined when they run. */
  skip: string | undefined;
  /** A fresh, empty database: for a test of what is made in one, or of the migrations themselves. */
  open(): Db;
  /**
   * A fresh log: what `migrate(open())` leaves, and nothing else (card GV59t;
   * backends.test.ts compares the two). To be preferred: on Postgres, making
   * the tables and dropping them is most of what a short test costs.
   */
  migrated(): Db;
  /** Two connections to one fresh, empty database. */
  pair(): [Db, Db];
  /** Two connections to one fresh log, as `migrated` leaves it. */
  migratedPair(): [Db, Db];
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

/** Closes every Db a backend handed out that the test did not close: after each test of forEachBackend's, and after the file. */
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

/** One migrated log's file, made once a test file and copied for each log that lives in one. */
let sqliteTemplate: string | undefined;

/** The path of a fresh migrated log, in a folder of its own. */
export function migratedSqliteFile(name = "plane.sqlite"): string {
  if (sqliteTemplate === undefined) {
    const made = join(tempFolder("engram-db-"), "template.sqlite");
    const db = openSqlite(made);
    migrate(db);
    db.close();
    sqliteTemplate = made;
  }
  const path = join(tempFolder("engram-db-"), name);
  copyFileSync(sqliteTemplate, path);
  return path;
}

afterAll(closeLeftovers);

/**
 * ANALYZE, of the database a test was given. On Postgres a bare one reads every
 * schema of the server, which the run's workers share and which keeps the
 * migrated ones (card GV59t): the server cancelled one after its 30 seconds.
 */
export function analyse(db: Db): void {
  if (db.dialect === "sqlite") {
    db.exec("ANALYZE");
    return;
  }
  const tables = db
    .prepare("SELECT tablename FROM pg_tables WHERE schemaname = current_schema()")
    .all()
    .map((r) => `"${String(r.tablename)}"`);
  if (tables.length === 0) throw new Error("analyse: the schema holds no table");
  db.exec(`ANALYZE ${tables.join(", ")}`);
}

export const sqliteBackend: Backend = {
  name: "sqlite",
  skip: undefined,
  open: () => tracked(openSqlite(":memory:")),
  migrated() {
    const db = tracked(openSqlite(":memory:"));
    migrate(db);
    return db;
  },
  pair() {
    const path = join(tempFolder("engram-db-"), "plane.sqlite");
    return [tracked(openSqlite(path)), tracked(openSqlite(path))];
  },
  migratedPair() {
    // No sync at each commit, which no answer of a log depends on.
    const path = migratedSqliteFile();
    const handle = () => tracked(openSqlite(path, { durability: "normal" }));
    return [handle(), handle()];
  },
  runs: (n) => n,
};

/** The Postgres server's url, or undefined when the Postgres runs are skipped. */
export function postgresUrl(): string | undefined {
  const target = inject("engramPostgres");
  return target && "url" in target ? target.url : undefined;
}

/** A migrated schema, as it was when it was made. */
interface Log {
  schema: string;
  /** Empties it: every row of every table but schema_migrations. */
  empty: string;
  /** What the server's catalogue said of it then. */
  made: string;
  uses: number;
}
/**
 * What a worker keeps of the Postgres server from one test to the next, and
 * from one test file to the next: the connections no test holds, the migrated
 * schemas no test uses, and how many schemas it has named. On globalThis,
 * since a worker that runs several files evaluates this module once for each
 * (scripts/test/fresh.ts). Let go when the source's modules are evaluated afresh
 * too: a connection is an object of the module that opened it.
 */
interface Kept {
  idle: Db[];
  logs: Log[];
  schemas: number;
}
const KEPT = Symbol.for("engram.test.postgres");
const holder = globalThis as { [KEPT]?: Kept };
holder[KEPT] ??= { idle: [], logs: [], schemas: 0 };
const kept: Kept = holder[KEPT];
/** The connections a worker carries from one file to the next, of the server's two hundred. */
const CARRIED = 2;
const letGo = (most: number) => {
  for (const db of kept.idle.splice(most))
    try {
      db.close();
    } catch {
      // a connection that is lost already
    }
};
afterAll(() => letGo(CARRIED));
beforeFreshSource("postgres", () => {
  letGo(0);
  kept.logs.length = 0;
});

/**
 * A schema name no other test, worker or process uses on the server. The
 * global teardown drops every schema of this shape on a named server.
 */
export function freshSchema(): string {
  return `t${process.pid}_${process.env.VITEST_POOL_ID ?? "0"}_${kept.schemas++}`;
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

// What the server's catalogue says of a log: its relations, columns,
// constraints, functions and migrations, by the numbers the server gave them,
// and what it has learnt of their sizes. A schema of which it says something
// else than when it was made is not handed out again.
const CATALOGUE = `SELECT
    (SELECT md5(string_agg(concat_ws(',', oid, relname, relfilenode, relnatts, relchecks,
        relhastriggers, relpages, reltuples, reloptions::text, relacl::text), ';' ORDER BY oid))
       FROM pg_class WHERE relnamespace = current_schema()::regnamespace) AS relations,
    (SELECT md5(string_agg(concat_ws(',', attrelid, attname, atttypid, attnotnull, atthasdef,
        attcollation, attstattarget, attoptions::text), ';' ORDER BY attrelid, attnum))
       FROM pg_attribute WHERE attrelid IN
         (SELECT oid FROM pg_class WHERE relnamespace = current_schema()::regnamespace)) AS columns,
    (SELECT string_agg(oid::text, ',' ORDER BY oid) FROM pg_constraint
       WHERE connamespace = current_schema()::regnamespace) AS constraints,
    (SELECT count(*) FROM pg_proc
       WHERE pronamespace = current_schema()::regnamespace) AS functions,
    (SELECT string_agg(concat_ws(',', id, name), ';' ORDER BY id)
       FROM schema_migrations) AS migrations`;
const catalogue = (conn: Db) => JSON.stringify(conn.prepare(CATALOGUE).get());

/**
 * A schema is emptied this many times and then dropped: its tables keep the
 * space of the rows deleted until the server sweeps them.
 */
export const USES = 50;

/**
 * Runs `fn` with none of the schemas the worker has kept, and puts those back:
 * what a test says of the keeping itself then rests on no file before it.
 */
export function withNoneKept(fn: () => void): void {
  const before = kept.logs.splice(0);
  try {
    fn();
  } finally {
    kept.logs.push(...before);
  }
}

/** One of the worker's migrated schemas, or a new one; the connection's search path names it then. */
function takeLog(conn: Db): Log {
  const log = kept.logs.pop();
  if (log !== undefined) {
    conn.exec(`SET search_path TO ${log.schema}`);
    return log;
  }
  const schema = freshSchema();
  conn.exec(`CREATE SCHEMA ${schema}; SET search_path TO ${schema}`);
  migrate(conn);
  const empty = emptyingOrder(conn).map((table) => `DELETE FROM ${table};`);
  return { schema, empty: empty.join("\n"), made: catalogue(conn), uses: 0 };
}

/** Takes a schema back, emptied; one a test changed more than the rows of is dropped. */
function returnLog(conn: Db, log: Log): void {
  conn.exec(`SET search_path TO ${log.schema}`);
  if (++log.uses < USES && catalogue(conn) === log.made) {
    conn.exec(log.empty);
    kept.logs.push(log);
  } else conn.exec(`DROP SCHEMA ${log.schema} CASCADE`);
}

/** A pooled connection in a schema of its own: a new, empty one, or a migrated log's. */
function pooled(url: string, migrated: boolean): Db {
  const conn = kept.idle.pop() ?? openPostgres(url);
  const before = postgresWire(conn)?.plansKept ?? 0;
  const log = migrated ? takeLog(conn) : undefined;
  const schema = log?.schema ?? freshSchema();
  if (log === undefined) conn.exec(`CREATE SCHEMA ${schema}; SET search_path TO ${schema}`);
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
        conn.exec(RESET);
        if (log === undefined) conn.exec(`DROP SCHEMA ${schema} CASCADE`);
        else returnLog(conn, log);
        // One that gave up naming its reads would never name one for a later test.
        if (wire?.unnamed === true) conn.close();
        else kept.idle.push(conn);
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
    open: () => tracked(pooled(url(), false)),
    migrated: () => tracked(pooled(url(), true)),
    pair() {
      const schema = freshSchema();
      return [tracked(openInSchema(url(), schema)), tracked(openInSchema(url(), schema))];
    },
    migratedPair() {
      // Its connections outlive the test that closes them by nothing this
      // module sees, so its schema is not taken back.
      const conn = kept.idle.pop() ?? openPostgres(url());
      const { schema } = takeLog(conn);
      conn.exec(RESET);
      kept.idle.push(conn);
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
  // Card GV5: an FTS5 table (the text index) is emptied through itself, by
  // its delete-all command, which leaves its shadow tables (FTS5's own, which
  // refuse a DELETE of their settings) as a fresh migration made them.
  const virtual = virtualTables(db);
  const sql = emptyingOrder(db)
    .map((t) =>
      virtual.includes(t) ? `INSERT INTO ${t} (${t}) VALUES ('delete-all');` : `DELETE FROM ${t};`,
    )
    .join("\n");
  return () => {
    refuse();
    db.transaction(() => db.exec(sql));
  };
}

/** A SQLite log's FTS5 tables. */
function virtualTables(db: Db): string[] {
  if (db.dialect !== "sqlite") return [];
  return db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND sql LIKE 'CREATE VIRTUAL TABLE%'",
    )
    .all()
    .map((r) => String(r.name));
}

/** The tables of `db`'s log a fresh migration leaves empty, each before any table it references. */
function emptyingOrder(db: Db): string[] {
  const { tables, references } = logTables(db);
  const virtual = virtualTables(db);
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
  return order;
}

/**
 * A long test file shared out over workers (card GV59t): beside `<name>.test.ts`,
 * which holds every test, `<name>.postgres.test.ts` imports it and nothing else,
 * and runs its suites on Postgres; `<name>.test.ts` then runs the rest. A file
 * with no such companion runs on every backend.
 */
const [, FILE, PART] = /^(.*?)(?:\.(postgres[a-z-]*))?\.test\.ts$/.exec(currentTestFile()) ?? [];
const SHARED_OUT = FILE !== undefined && existsSync(`${FILE}.postgres.test.ts`);

/** The companion the tests run in now: `postgres`, or another that starts so; undefined in the file itself. */
export const filePart = (): string | undefined => PART;

/** For a suite outside forEachBackend in such a file: registers it in the file itself and in no companion. */
export const besideBackends = ((...suite: Parameters<typeof describe>) => {
  if (PART === undefined) describe(...suite);
}) as (name: string, suite: () => void) => void;

/**
 * Registers `suite` once per backend, as a describe block named after it; a
 * skipped backend's block is skipped. Databases the suite leaves open are
 * closed after each test.
 */
export function forEachBackend(suite: (backend: Backend) => void): void {
  const here = BACKENDS.filter(
    (b) => !SHARED_OUT || (b.name === "postgres") === (PART !== undefined),
  );
  for (const backend of here) {
    describe.skipIf(backend.skip !== undefined)(backend.name, () => {
      afterEach(closeLeftovers);
      suite(backend);
    });
  }
}
