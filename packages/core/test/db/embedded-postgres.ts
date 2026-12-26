// A throwaway Postgres server for tests (no Docker; the lead's instruction of
// 2026-10-29, ADR 0024 amendment): embedded-postgres runs the real Postgres 17
// binaries for this platform on a free port, in a fresh temporary data
// directory that stop() deletes. Used by the core test projects' globalSetup
// (global-setup.ts) and reusable by any other package's tests.
import { mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

// embedded-postgres registers async-exit-hook when it is imported. The hook's
// `beforeExit` (and `exit`, `message`) listeners call process.exit(0) on the
// next tick, which overwrote vitest's exit code 1: from PR 2 until this fix a
// failing core or cli test exited 0 (docs/log/2026-10-29-exit-code-0-on-failing-tests.md).
// Our setup stops the server itself in its teardown, so those listeners are
// removed. The signal listeners (SIGINT, SIGTERM, SIGHUP, SIGBREAK) stay: they
// stop the server when a run is interrupted and exit 128 plus the signal,
// never 0. The server's folder stays then (card GV57, by reading the library):
// with `persistent: true` its own stop() deletes nothing, and ours is not run.
const NEVER_EXIT_ZERO = ["beforeExit", "exit", "message"] as const;

type EmbeddedPostgresClass = typeof import("embedded-postgres").default;
let loaded: Promise<EmbeddedPostgresClass> | undefined;

/** Imports embedded-postgres once, without the exit hooks that would hide a failing run. */
export function loadEmbeddedPostgres(): Promise<EmbeddedPostgresClass> {
  const emitter: NodeJS.EventEmitter = process;
  loaded ??= (async () => {
    const before = new Map(NEVER_EXIT_ZERO.map((e) => [e, new Set(emitter.listeners(e))]));
    const { default: EmbeddedPostgres } = await import("embedded-postgres");
    for (const event of NEVER_EXIT_ZERO) {
      for (const listener of emitter.listeners(event)) {
        if (!before.get(event)?.has(listener)) {
          emitter.removeListener(event, listener as (...args: unknown[]) => void);
        }
      }
    }
    return EmbeddedPostgres;
  })();
  return loaded;
}

export interface EmbeddedPostgresServer {
  /** postgres://engram:engram@127.0.0.1:<port>/postgres */
  url: string;
  /** Stops the server and deletes its data directory. */
  stop(): Promise<void>;
}

/**
 * Deletes a stopped server's folder. On Windows a child of the server may hold
 * it for a moment after the server is gone, so a refused removal is tried again
 * for up to about 14 seconds (card GV21); a folder still held then is an error.
 * The promise form, since rmSync gives up at the first refusal whatever its
 * maxRetries (Node 24 on Windows).
 */
export async function removeServerFolder(root: string): Promise<void> {
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

/**
 * Initialises and starts a server, on `port` or a free one. Rejects, with
 * Postgres's own output in the message, when the binaries cannot run here (no
 * binary for the platform, or initdb refusing to run as root or as an
 * administrator) or the server exits as it starts; its folder is deleted then.
 */
export async function startEmbeddedPostgres(
  options: { port?: number; tls?: { key: string; cert: string } } = {},
): Promise<EmbeddedPostgresServer> {
  const root = mkdtempSync(join(tmpdir(), "engram-pg-"));
  // Card GV21: a server that offers TLS under a certificate the test made.
  const tls: string[] = [];
  if (options.tls !== undefined)
    for (const what of ["cert", "key"] as const) {
      const file = join(root, `server.${what}`);
      writeFileSync(file, options.tls[what], { mode: 0o600 });
      tls.push("-c", `ssl_${what}_file=${file.replaceAll("\\", "/")}`);
    }
  if (tls.length > 0) tls.push("-c", "ssl=on");
  const port = options.port ?? (await freePort());
  const output: string[] = [];
  // What the server says until it is ready, for a start that fails.
  let starting = true;
  const EmbeddedPostgres = await loadEmbeddedPostgres();
  const pg = new EmbeddedPostgres({
    databaseDir: join(root, "data"),
    port,
    user: "engram",
    password: "engram",
    // stop() below deletes the folder; the library's own removal tries once.
    persistent: true,
    // Test files run in parallel, each with its own connections. Card GV55: the
    // server's log goes to a pipe this process reads only when its event loop
    // turns, which a synchronous run never lets it do; about 260 logged errors
    // filled it, and a server that waits to log an error does not answer. At
    // `log` it writes its own messages (the ready line start() waits for) and
    // the FATAL ones that end a session, but no failed statement's ERROR, which
    // the client is sent all the same.
    postgresFlags: ["-c", "max_connections=200", "-c", "log_min_messages=log", ...tls],
    // Card GV5: a UTF-8 database under the C locale on every platform. On
    // Windows initdb took the system's code page (WIN1252), so a log could
    // not hold a word outside it (Greek, CJK, a ligature) and Postgres
    // refused the write; the C locale orders text bytewise, as SQLite does.
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: (m) => {
      if (starting) output.push(m.trim());
    },
    onError: (e) => output.push(String(e)),
  });
  try {
    await pg.initialise();
    await pg.start();
    starting = false;
  } catch (e) {
    // Card GV57: no server is left to stop. initialise() fails before there is
    // one, and start() rejects, with no reason, only once it has exited; the
    // library's stop() would then wait for an exit that is past, for ever, so
    // it is told that there is no process.
    Reflect.set(pg, "process", undefined);
    const folder = await removeServerFolder(root).then(
      () => "deleted",
      (x) => `not deleted (${String(x)})`,
    );
    const why = e === undefined ? "the server exited as it started" : String(e);
    const said = output.join(" ").trim().slice(-2000);
    throw new Error(
      `embedded Postgres did not start: ${why}; it said: ${said || "nothing"}; its folder ${root} ${folder}`,
    );
  }
  return {
    url: `postgres://engram:engram@127.0.0.1:${port}/postgres`,
    async stop() {
      await pg.stop();
      await removeServerFolder(root);
    },
  };
}
