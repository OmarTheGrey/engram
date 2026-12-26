// Card GV57: which server a test file asks when it must not share the run's
// (own-server.ts), and what becomes of a server it started.
import { existsSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { dirname } from "node:path";
import { describe, expect, test } from "vitest";
import { openPostgres } from "../../src/db/postgres.ts";
import { postgresUrl } from "./backends.ts";
import { startEmbeddedPostgres } from "./embedded-postgres.ts";
import { type ServerOfItsOwn, serverOfItsOwn } from "./own-server.ts";

const setting = (url: string, name: string): string => {
  const db = openPostgres(url);
  try {
    return String(Object.values(db.prepare(`SHOW ${name}`).get() ?? {})[0]);
  } finally {
    db.close();
  }
};

/** A start that counts its calls and answers a server which counts its stops. */
function fakeStart() {
  const seen = { starts: 0, stops: 0 };
  const start = async (): Promise<ServerOfItsOwn> => {
    seen.starts++;
    return {
      url: "postgres://its-own/postgres",
      stop: async () => {
        seen.stops++;
      },
    };
  };
  return { seen, start };
}

describe("which server a file of its own asks", () => {
  test("one it starts, when the run started its own", async () => {
    const { seen, start } = fakeStart();
    const s = await serverOfItsOwn({ url: "postgres://shared/postgres" }, undefined, start);
    expect(s?.url).toBe("postgres://its-own/postgres");
    await s?.stop();
    expect(seen).toEqual({ starts: 1, stops: 1 });
  });

  test("the one ENGRAM_PG_URL names, which it neither starts nor stops", async () => {
    const { seen, start } = fakeStart();
    const named = "postgres://named/postgres";
    const s = await serverOfItsOwn({ url: named }, named, start);
    expect(s?.url).toBe(named);
    await s?.stop();
    expect(seen).toEqual({ starts: 0, stops: 0 });
  });

  test("none, when the run skips Postgres (ENGRAM_PG=skip, or no server can start here)", async () => {
    const { seen, start } = fakeStart();
    expect(await serverOfItsOwn({ skip: "ENGRAM_PG=skip is set" }, undefined, start)).toBe(
      undefined,
    );
    expect(seen.starts).toBe(0);
  });

  test("a server that cannot start is an error, never a skip", async () => {
    const start = async () => {
      throw new Error("embedded Postgres did not start: no room");
    };
    await expect(
      serverOfItsOwn({ url: "postgres://shared/postgres" }, undefined, start),
    ).rejects.toThrow("did not start: no room");
  });
});

const url = postgresUrl();

/** Holds one port on both of the machine's loopback addresses, so that no server can listen on it. */
async function heldPort(): Promise<{ port: number; free(): Promise<void> }> {
  const listen = (host: string, port: number) =>
    new Promise<Server>((resolve, reject) => {
      const s = createServer();
      s.once("error", reject);
      s.listen(port, host, () => resolve(s));
    });
  const v4 = await listen("127.0.0.1", 0);
  const port = (v4.address() as { port: number }).port;
  const held = [v4];
  // A machine without IPv6 has no second address to hold.
  await listen("::1", port).then(
    (s) => held.push(s),
    () => {},
  );
  return {
    port,
    free: async () => {
      for (const s of held) await new Promise((done) => s.close(done));
    },
  };
}

describe.skipIf(url === undefined || Boolean(process.env.ENGRAM_PG_URL))(
  "on this machine's embedded servers",
  () => {
    test("a server that exits as it starts is reported at once, in its own words, and leaves no folder", async () => {
      const { port, free } = await heldPort();
      let failed: unknown;
      try {
        // Raced, since the defect this covers was a start that never settled.
        failed = await Promise.race([
          startEmbeddedPostgres({ port }).then(
            async (s) => {
              await s.stop();
              return "it started";
            },
            (e: unknown) => e,
          ),
          new Promise((done) => setTimeout(() => done("no answer in 90 s"), 90_000).unref()),
        ]);
      } finally {
        await free();
      }
      expect(failed).toBeInstanceOf(Error);
      expect(String(failed)).toMatch(/embedded Postgres did not start: .*could not bind/s);
      expect(String(failed)).not.toContain("undefined");
      expect(String(failed)).toContain(String(port));
      // It names the folder it deleted.
      const root = /its folder (\S+)/.exec(String(failed))?.[1] ?? "";
      expect(root).toContain("engram-pg-");
      expect(existsSync(root)).toBe(false);
    }, 120_000);

    test("a server of its own syncs its files, and its folder is gone once it stops", async () => {
      const s = await serverOfItsOwn({ url: url ?? "" }, undefined);
      let data = "";
      try {
        expect(s?.url).not.toBe(url);
        expect(setting(s?.url ?? "", "fsync")).toBe("on");
        expect(setting(s?.url ?? "", "synchronous_commit")).toBe("on");
        data = setting(s?.url ?? "", "data_directory");
        expect(existsSync(data)).toBe(true);
      } finally {
        await s?.stop();
      }
      expect(existsSync(dirname(data))).toBe(false);
    }, 180_000);
  },
);
