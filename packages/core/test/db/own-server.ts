// Card GV57: a Postgres server for one test file, beside the run's shared one
// (global-setup.ts). DROP DATABASE waits for a checkpoint of the whole server
// and then until every process of the server, the checkpointer included, has
// closed the files of the dropped database; on the shared server that is every
// file every other test has written since the last checkpoint (a migrated log
// is about 120), and it took minutes. A file that makes and drops databases, as
// the latency harness's tests do, asks a server that holds only its own.
import { afterAll, beforeAll, inject } from "vitest";
import { startEmbeddedPostgres } from "./embedded-postgres.ts";
import type { PostgresTarget } from "./global-setup.ts";

export interface ServerOfItsOwn {
  url: string;
  stop(): Promise<void>;
}

/**
 * The server a file of its own asks: the one ENGRAM_PG_URL names, left as it is
 * when the file ends; else one started here. Undefined when the run skips
 * Postgres. Rejects when the server cannot start: the run's own did, so that is
 * a failure and not a machine without Postgres.
 */
export async function serverOfItsOwn(
  target: PostgresTarget,
  named: string | undefined,
  start: () => Promise<ServerOfItsOwn> = startEmbeddedPostgres,
): Promise<ServerOfItsOwn | undefined> {
  if ("skip" in target) return undefined;
  if (named) return { url: named, stop: async () => {} };
  return start();
}

/**
 * For a describe block: starts the server before its tests and stops it once
 * they have ended, passed or failed. A test that ran out of time and still
 * holds the thread delays that until it lets go, and a run killed outright
 * stops nothing. `url` is undefined when the run skips Postgres, which `skip`
 * says at collection time.
 */
export function useServerOfItsOwn(): { skip: boolean; url(): string | undefined } {
  const target = inject("engramPostgres");
  let server: ServerOfItsOwn | undefined;
  beforeAll(async () => {
    server = await serverOfItsOwn(target, process.env.ENGRAM_PG_URL);
  }, 180_000);
  afterAll(async () => {
    await server?.stop();
  }, 180_000);
  return { skip: "skip" in target, url: () => server?.url };
}
