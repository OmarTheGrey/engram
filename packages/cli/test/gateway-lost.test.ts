// The gateway when its log goes away for real (card GV36 over card GV21): a
// database connection reset at the commit of a guard's read, and an `engram
// gateway` process killed where it stands. It lives here and not in the
// gateway's package because this project starts the embedded Postgres; what
// needs no server is in packages/gateway/test/log-lost.test.ts.
import { type ChildProcess, spawn } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createFakeAdapter } from "@engram/adapters";
import { type Db, loadPreset, type MemoryEvent, type MemoryItem, migrate } from "@engram/core";
import { createGateway, createUpstream } from "@engram/gateway";
import { attestingDb, createKey, openCredentials, workspaceOf } from "@engram/server";
import { afterEach, describe, expect, it } from "vitest";
import { freshSchema, openInSchema, postgresUrl } from "../../core/test/db/backends.ts";
import { type PgProxy, pgProxy } from "../../core/test/db/pg-proxy.ts";
import { fakeUpstream } from "../../gateway/test/fake-upstream.ts";
import { DANA } from "../../server/test/auth-helpers.ts";
import { id, itemFor, NOW } from "../../server/test/helpers.ts";
import { tempDir } from "./helpers.ts";

const url = postgresUrl();
const PORT = 7315;
const BASE = `http://127.0.0.1:${PORT}`;
const EXPIRES = "2027-06-01T00:00:00.000Z";

const opened: Db[] = [];
const proxies: PgProxy[] = [];
const children: ChildProcess[] = [];
afterEach(async () => {
  for (const c of children.splice(0)) c.kill("SIGKILL");
  for (const db of opened.splice(0))
    try {
      db.close();
    } catch {
      // its connection is lost
    }
  for (const p of proxies.splice(0)) await p.close();
});

const question = (key: string) =>
  new Request(`${BASE}/v1/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: "m",
      messages: [{ role: "user", content: "when is the release freeze" }],
    }),
  });

describe.skipIf(url === undefined)("a guard whose connection is lost at its commit", () => {
  it.each([true, false])(
    "the commit applied: %s; the caller is told the read may be on record, no memory goes out and no model is asked",
    async (applied) => {
      const proxy = await pgProxy(url as string);
      proxies.push(proxy);
      const schema = freshSchema();
      const direct = openInSchema(url as string, schema);
      migrate(direct);
      const raw = openInSchema(proxy.url, schema, { timeoutMs: 2_000 });
      opened.push(raw, direct);
      let n = 0;
      const workspace = workspaceOf({
        db: attestingDb(raw),
        adapter: createFakeAdapter(),
        policy: loadPreset("medium"),
        newId: () => id(++n),
        timer: () => performance.now(),
        retrieval: { pipeline: "index" },
      });
      const { event } = await workspace.plane.write(
        DANA,
        itemFor(2, { content: "the release freeze starts monday" }) as unknown as MemoryItem,
        NOW,
      );
      expect(event.decision).toBe("allow");
      const keys = join(await tempDir(), "keys.json");
      const { key } = createKey(keys, { actor: DANA, expires: EXPIRES, now: NOW });
      const creds = openCredentials({ keys }, (p) => p);
      if (creds === undefined) throw new Error("no credentials");
      const up = await fakeUpstream({ say: ["Hello."] });
      const gateway = createGateway(workspace, {
        mode: "annotate",
        port: PORT,
        now: () => NOW,
        deadline_ms: 60_000,
        admission: false,
        auth: { mode: "credentials", credentials: creds, resource: BASE },
        upstream: createUpstream({ url: up.url }),
      });
      const reads = () =>
        direct
          .prepare("SELECT body FROM events WHERE op = 'read' ORDER BY seq")
          .all()
          .map((r) => JSON.parse(String(r.body)) as MemoryEvent);

      // The guard's transaction names its asker, in the read event it appends.
      await proxy.cutAtCommit({ text: DANA.id, applied, after: "up" });
      const lost = await gateway.fetch(question(key));
      expect(proxy.cuts()).toBe(1);
      expect(lost.status).toBe(503);
      const text = await lost.text();
      expect(JSON.parse(text)).toMatchObject({
        error: {
          type: "server_error",
          code: "log_unavailable",
          message: expect.stringMatching(
            /lost during the guard, whose read may be on record: ask again; no memory was released and the model was not called/,
          ),
        },
      });
      expect(text).not.toMatch(/monday|ECONN|socket|postgres:/i);
      expect(up.seen).toEqual([]);
      // It may, or may not, be on record: both happen, so neither is said to be so.
      expect(reads()).toHaveLength(applied ? 1 : 0);

      // Asked again, as it says: answered, on a new connection.
      const again = await gateway.fetch(question(key));
      expect(again.status).toBe(200);
      expect(again.headers.get("x-engram-guard")).toBe("complete");
      expect(up.seen[0]?.body).toContain("starts monday");
      expect(reads()).toHaveLength(applied ? 2 : 1);
    },
    60_000,
  );
});

/** `engram gateway` as a process of its own on `db`; resolves once it holds the lease, rejects when it ends. */
function gatewayProcess(db: string, home: string, upstream: string) {
  const main = fileURLToPath(new URL("../src/main.ts", import.meta.url));
  const child = spawn(
    process.execPath,
    [
      ...[main, "gateway", "--upstream", upstream, "--db", db, "--port", "0"],
      ...["--insecure-loopback", "--as", DANA.id],
    ],
    {
      cwd: home,
      env: { ...process.env, HOME: home, USERPROFILE: home, ENGRAM_OFFLINE: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  children.push(child);
  return new Promise<{ child: ChildProcess; epoch: number }>((resolve, reject) => {
    let said = "";
    const hear = (d: unknown) => {
      said += String(d);
      const m = /holds the log's writer lease, epoch (\d+)/.exec(said);
      if (m) resolve({ child, epoch: Number(m[1]) });
    };
    child.stdout?.on("data", hear);
    child.stderr?.on("data", hear);
    child.once("exit", (code) => reject(new Error(`engram gateway exited ${code}: ${said}`)));
  });
}

describe("an engram gateway process that is killed", () => {
  it.each(["sqlite", "postgres"] as const)(
    "on %s: a second is refused while it runs, and the next holds the lease at once when it has ended",
    async (backend) => {
      if (backend === "postgres" && url === undefined) return;
      const home = await tempDir();
      const db =
        backend === "sqlite" ? join(home, "engram.db") : `${url}?search_path=${freshSchema()}`;
      if (backend === "postgres")
        opened.push(openInSchema(url as string, /search_path=(\w+)/.exec(db)?.[1] as string));
      const up = await fakeUpstream({ say: ["Hello."] });
      const first = await gatewayProcess(db, home, up.url);
      expect(first.epoch).toBe(1);
      await expect(gatewayProcess(db, home, up.url)).rejects.toThrow(
        new RegExp(`another server holds .*engram gateway pid ${first.child.pid}, epoch 1`),
      );
      const gone = new Promise((done) => first.child.once("exit", done));
      first.child.kill("SIGKILL");
      await gone;
      // docs/postgres.md: free "at once when its process ends", which the
      // database notices a moment later; a start refused then is tried again.
      let next: Awaited<ReturnType<typeof gatewayProcess>> | undefined;
      for (let i = 0; i < 5 && next === undefined; i++)
        next = await gatewayProcess(db, home, up.url).catch((e: Error) => {
          if (!/another server holds/.test(e.message)) throw e;
          return undefined;
        });
      expect(next?.epoch).toBe(2);
    },
    120_000,
  );
});
