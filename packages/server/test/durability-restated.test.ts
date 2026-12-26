// Card GV58 over card GV21's reconnection: a served log whose Postgres
// connection was lost may meet a server that now runs with other settings, so
// the mode GET /viewer states is read back again on the new session. The
// settings are the whole server's, so the server is this file's own.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openPostgres } from "@engram/core";
import { describe, expect, test } from "vitest";
import { useServerOfItsOwn } from "../../core/test/db/own-server.ts";
import { createApp } from "../src/app.ts";
import { openWorkspace } from "../src/workspace.ts";
import { BASE, dana, NOW, PORT } from "./helpers.ts";

describe("the durability a served log states after a reconnection", () => {
  const server = useServerOfItsOwn();

  test.skipIf(server.skip || Boolean(process.env.ENGRAM_PG_URL))(
    "is the new session's: a server that no longer syncs is unsynced, not full",
    async () => {
      const home = mkdtempSync(join(tmpdir(), "engram-durability-"));
      let ids = 0;
      const w = openWorkspace({
        db: server.url() ?? "",
        cwd: home,
        home,
        env: {},
        policy: "medium",
        newId: () => `019b0000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
      });
      const admin = openPostgres(server.url() ?? "");
      try {
        w.open();
        const app = createApp(w, { port: PORT, now: () => NOW });
        const stated = async () =>
          ((await (await app.request(`${BASE}/api/v1/viewer`)).json()) as { durability?: string })
            .durability;
        const read = () => w.plane.read(dana, { text: "anything", at: NOW });
        await read();
        expect(await stated()).toBe("full");

        admin.exec("ALTER SYSTEM SET fsync = off");
        admin.exec("SELECT pg_reload_conf()");
        const until = Date.now() + 20_000;
        while (admin.prepare("SELECT current_setting('fsync') AS v").get()?.v !== "off") {
          if (Date.now() > until) throw new Error("fsync is not off after 20 s");
          await new Promise((done) => setTimeout(done, 50));
        }
        admin
          .prepare(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND backend_type = 'client backend'",
          )
          .all();
        // The call in flight fails or is made again on a new session; the next is served.
        await read().catch(() => {});
        await read();
        expect(await stated()).toBe("unsynced");
      } finally {
        admin.close();
        w.close();
      }
    },
    120_000,
  );
});
