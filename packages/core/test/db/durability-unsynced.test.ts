// Card GV58: a Postgres server that does not sync its files (fsync off), or does
// not write whole pages (full_page_writes off), keeps no commit through a power
// loss whatever synchronous_commit says, and the durability read back from the
// connection says so. Both are the server's settings, never a connection's, so
// this file changes them on a server of its own.
import { afterEach, describe, expect, test } from "vitest";
import type { Db } from "../../src/db/db.ts";
import { type Durability, durabilityReport, SURVIVES } from "../../src/db/durability.ts";
import { openPostgres } from "../../src/db/postgres.ts";
import { useServerOfItsOwn } from "./own-server.ts";

describe("the durability of a Postgres server that does not sync", () => {
  const server = useServerOfItsOwn();
  // Never a server the run was given: these settings are for the whole of it.
  const named = Boolean(process.env.ENGRAM_PG_URL);

  /** Sets a server setting and waits until a new session reads it. */
  async function set(name: string, value: "on" | "off"): Promise<void> {
    const admin = openPostgres(server.url() ?? "");
    try {
      admin.exec(`ALTER SYSTEM SET ${name} = ${value}`);
      admin.exec("SELECT pg_reload_conf()");
      const until = Date.now() + 20_000;
      while (admin.prepare("SELECT current_setting(?) AS v").get(name)?.v !== value) {
        if (Date.now() > until) throw new Error(`${name} is not ${value} after 20 s`);
        await new Promise((done) => setTimeout(done, 50));
      }
    } finally {
      admin.close();
    }
  }
  const report = (durability?: Durability) => {
    const db: Db = openPostgres(server.url() ?? "", durability ? { durability } : {});
    try {
      return durabilityReport(db);
    } finally {
      db.close();
    }
  };

  afterEach(async () => {
    if (server.skip || named) return;
    await set("fsync", "on");
    await set("full_page_writes", "on");
  }, 60_000);

  test.skipIf(server.skip || named)(
    "a server that syncs is full or normal, as before, and its other settings are not named",
    () => {
      expect(report()).toEqual({
        backend: "postgres",
        mode: "full",
        setting: "synchronous_commit=on",
        survives: SURVIVES.postgres.full,
      });
      expect(report("normal")).toMatchObject({
        mode: "normal",
        setting: "synchronous_commit=off",
      });
    },
  );

  test.skipIf(server.skip || named)(
    "with fsync off no mode is full: a commit survives the process, not a power loss",
    async () => {
      await set("fsync", "off");
      expect(report()).toEqual({
        backend: "postgres",
        mode: "unsynced",
        setting: "synchronous_commit=on, fsync=off",
        survives: { application_crash: true, power_loss: false },
      });
      expect(report("normal")).toMatchObject({
        mode: "unsynced",
        setting: "synchronous_commit=off, fsync=off",
      });
    },
  );

  test.skipIf(server.skip || named)(
    "with full_page_writes off a power loss can damage the log, so it is not full either",
    async () => {
      await set("full_page_writes", "off");
      expect(report()).toEqual({
        backend: "postgres",
        mode: "unsynced",
        setting: "synchronous_commit=on, full_page_writes=off",
        survives: { application_crash: true, power_loss: false },
      });
      await set("fsync", "off");
      expect(report().setting).toBe("synchronous_commit=on, fsync=off, full_page_writes=off");
    },
  );
});
