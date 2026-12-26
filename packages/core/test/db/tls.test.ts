// TLS as docs/postgres.md says to name it (card GV21's second review, which
// found the run book's own words refused by the server): on a server of its own
// with a self-signed certificate, `sslmode=require` encrypts and accepts any
// certificate, `sslmode=verify-full` refuses one no trusted CA signed and opens
// once NODE_EXTRA_CA_CERTS names it, and a url that names `sslrootcert`, which
// the driver would send to the server as a setting, is refused with what works.
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { DbConnectionLostError } from "../../src/db/db.ts";
import { openPostgres } from "../../src/db/postgres.ts";
import { postgresUrl } from "./backends.ts";
import { type EmbeddedPostgresServer, startEmbeddedPostgres } from "./embedded-postgres.ts";
import { selfSigned } from "./self-signed.ts";

const SSL = "SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()";

describe.skipIf(postgresUrl() === undefined)("Postgres over TLS", () => {
  const pem = selfSigned();
  let server: EmbeddedPostgresServer | undefined;
  let folder = "";
  beforeAll(async () => {
    server = await startEmbeddedPostgres({ tls: pem });
    folder = mkdtempSync(join(tmpdir(), "engram-tls-"));
    writeFileSync(join(folder, "ca.pem"), pem.cert);
  }, 120_000);
  afterAll(async () => {
    await server?.stop();
    if (folder !== "") rmSync(folder, { recursive: true, force: true });
  }, 60_000);
  const at = (query: string) => `${server?.url}?${query}`;

  test("sslmode=require encrypts, whatever the certificate; the handle works over it and connects again after a loss", () => {
    const db = openPostgres(at("sslmode=require"));
    try {
      expect(db.prepare(SSL).get()).toEqual({ ssl: 1 });
      db.exec("CREATE TABLE t (a INTEGER, s TEXT)");
      db.transaction(() => {
        const insert = db.prepare("INSERT INTO t VALUES (?, ?)");
        for (let a = 0; a < 40; a++) insert.run(a, "x".repeat(5_000));
      });
      expect(db.prepare("SELECT count(*) AS n, sum(length(s)) AS bytes FROM t").get()).toEqual({
        n: 40,
        bytes: 200_000,
      });
      expect(() => db.prepare("SELECT pg_terminate_backend(pg_backend_pid()) AS ok").get()).toThrow(
        DbConnectionLostError,
      );
      expect(db.prepare(SSL).get()).toEqual({ ssl: 1 });
    } finally {
      db.close();
    }
  }, 60_000);

  test("sslmode=verify-full refuses a certificate no trusted CA signed, and opens when NODE_EXTRA_CA_CERTS names it", async () => {
    expect(() => openPostgres(at("sslmode=verify-full"))).toThrow(/self-signed certificate/);
    // Node reads NODE_EXTRA_CA_CERTS when it starts, so in a process of its own.
    const child = join(folder, "child.mjs");
    const source = new URL("../../src/db/postgres.ts", import.meta.url).href;
    writeFileSync(
      child,
      `import { openPostgres } from ${JSON.stringify(source)};
const db = openPostgres(process.argv[2]);
console.log(JSON.stringify(db.prepare(${JSON.stringify(SSL)}).get()));
db.close();
`,
    );
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ["--no-warnings", child, at("sslmode=verify-full")],
      { env: { ...process.env, NODE_EXTRA_CA_CERTS: join(folder, "ca.pem") } },
    );
    expect(JSON.parse(stdout)).toEqual({ ssl: 1 });
  }, 60_000);

  test("sslrootcert in the url is refused before anything connects, naming what works", () => {
    for (const value of [join(folder, "ca.pem"), "system"])
      expect(() =>
        openPostgres(at(`sslmode=verify-full&sslrootcert=${encodeURIComponent(value)}`)),
      ).toThrow(/sslrootcert.*sslmode=verify-full.*NODE_EXTRA_CA_CERTS/);
  });
});
