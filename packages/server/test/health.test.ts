// GET /health of a served log (card GV21): it asks the log nothing, and still
// never says ok of a log that this process will not serve again: its writer
// lease another server's, or its handle closed for good. A database that is
// away for a while is not that: the next call connects again.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Db, DbConnectionLostError, openSqlite } from "@engram/core";
import { afterEach, describe, expect, test } from "vitest";
import { freshSchema, openInSchema, postgresUrl } from "../../core/test/db/backends.ts";
import { createApp } from "../src/app.ts";
import { type LocalWorkspace, openWorkspace } from "../src/workspace.ts";
import { BASE, dana, NOW, PORT } from "./helpers.ts";

const url = postgresUrl();
let ids = 0;
const open: { close(): void }[] = [];
afterEach(() => {
  for (const o of open.splice(0).reverse()) o.close();
});
const keep = <T extends { close(): void }>(o: T): T => {
  open.push(o);
  return o;
};

function serve(db: string): LocalWorkspace {
  const home = mkdtempSync(join(tmpdir(), "engram-health-"));
  const w = keep(
    openWorkspace({
      db,
      cwd: home,
      home,
      env: {},
      policy: "medium",
      newId: () => `019b0000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
      lease: { holder: "engram serve pid 101", at: () => NOW },
    }),
  );
  w.open();
  return w;
}

const asked = async (w: LocalWorkspace, errors: unknown[] = []) => {
  const app = createApp(w, { port: PORT, now: () => NOW, onError: (e) => errors.push(e) });
  const r = await app.request(`${BASE}/api/v1/health`);
  return { status: r.status, body: await r.json() };
};
const read = (w: LocalWorkspace) => w.plane.read(dana, { text: "anything", at: NOW });
const code = (code: string, message: RegExp) => ({
  status: 503,
  body: { error: { code, message: expect.stringMatching(message) } },
});

describe("GET /health of a served log", () => {
  test("a server whose writer lease another took answers 503 lease_lost, and logs no error of its own for it", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "engram-health-log-")), "engram.db");
    const w = serve(file);
    expect(await asked(w)).toMatchObject({ status: 200, body: { status: "ok" } });
    // Another server's taking of the lease, as the row shows it.
    keep(openSqlite(file)).prepare("UPDATE writer_lease SET epoch = epoch + 1").run();
    await expect(read(w)).rejects.toThrow(/writer lease moved past/);
    const errors: unknown[] = [];
    expect(await asked(w, errors)).toMatchObject(code("lease_lost", /another server/));
    expect(errors).toEqual([]);
  });

  test.skipIf(url === undefined)(
    "a lost connection leaves health ok, since the next call connects again; a handle closed for good answers 503 log_unavailable",
    async () => {
      const schema = freshSchema();
      const admin: Db = keep(openInSchema(url as string, schema));
      const at = `${url}?search_path=${schema}`;
      const w = serve(at);
      const cut = () => {
        const pid = Number(w.deps.db.prepare("SELECT pg_backend_pid() AS pid").get()?.pid);
        admin.prepare("SELECT pg_terminate_backend(?) AS ok").get(pid);
        const left = admin.prepare("SELECT count(*) AS n FROM pg_stat_activity WHERE pid = ?");
        for (let i = 0; i < 2000 && Number(left.get(pid)?.n) > 0; i++);
      };
      cut();
      // Lost in this call, or heard of before it and connected again.
      await read(w).catch((e) => expect(e).toBeInstanceOf(DbConnectionLostError));
      expect((await asked(w)).status).toBe(200);
      expect((await read(w)).event.decision).toBe("allow");
      // A session setting made by hand: a new session would not carry it, so a loss closes the handle.
      w.deps.db.exec("SET application_name TO 'by hand'");
      cut();
      await expect(read(w)).rejects.toThrow(/the Db is closed/);
      expect(await asked(w)).toMatchObject(code("log_unavailable", /start it again/));
    },
    60_000,
  );
});
