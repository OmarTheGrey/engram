// The second review of card GV21, through the opener `engram serve` opens its
// log with, on embedded Postgres: after a database restart (every session of
// the server ended), or a cut of the lease's idle connection alone, a healthy
// server holds its writer lease again and a second server is still refused, as
// `engram doctor` then says; a server another one deposed says so once.
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Db, DbConnectionLostError, LeaseLostError } from "@engram/core";
import { afterEach, describe, expect, test } from "vitest";
import { freshSchema, openInSchema, postgresUrl } from "../../core/test/db/backends.ts";
import {
  type DbTarget,
  inspectLease,
  type LocalWorkspace,
  openWorkspace,
} from "../src/workspace.ts";
import { NOW } from "./helpers.ts";

const url = postgresUrl();
const DANA = {
  id: "person:dana",
  level: "person" as const,
  memberships: ["person:dana"],
  source: "user" as const,
};
const item = (n: number) => ({
  id: `019a0000-0000-7000-8000-${String(n).padStart(12, "0")}`,
  class: "semantic" as const,
  scope: "person:dana",
  owner: "person:dana",
  content: `note ${n}`,
  provenance: {
    kind: "user" as const,
    ref: "gv21",
    hash: `sha256:${"0".repeat(64)}`,
    actor: "person:dana",
  },
  confidence: 0.9,
  valid_from: "2026-10-01T00:00:00.000Z",
  valid_to: null,
  ttl: null,
  grants: [],
  version: 1,
  lineage: [],
  status: "active" as const,
  store_ref: null,
  schema_version: 1 as const,
});

const servers: LocalWorkspace[] = [];
const handles: Db[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
  for (const db of handles.splice(0)) db.close();
});

/** One log on the server, the servers opened on it, and an administrator beside them. */
function deployment() {
  const schema = freshSchema();
  const admin = openInSchema(url as string, schema);
  handles.push(admin);
  const home = mkdtempSync(join(tmpdir(), "engram-gv21-"));
  mkdirSync(join(home, "store"), { recursive: true });
  const at = `${url}?search_path=${schema}`;
  let ids = 0;
  const said: string[] = [];
  const serve = (holder: string, checkMs?: number) => {
    const w = openWorkspace({
      db: at,
      cwd: home,
      home,
      env: {},
      policy: "medium",
      root: join(home, "store"),
      owner: "dana",
      newId: () => `019b0000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
      lease: {
        holder,
        at: () => NOW,
        ...(checkMs === undefined ? {} : { checkMs }),
        onLost: (words) => said.push(words),
      },
    });
    servers.push(w);
    w.open();
    return w;
  };
  const target: DbTarget = { backend: "postgres", url: at, label: "pg", source: "flag" } as never;
  /** Ends the sessions the query names, and waits until the server has let their locks go. */
  const end = (which: string) => {
    const pids = admin
      .prepare(`SELECT pid FROM pg_locks WHERE ${which}`)
      .all()
      .map((r) => Number(r.pid));
    for (const p of pids) admin.prepare("SELECT pg_terminate_backend(?) AS ok").get(p);
    const left = admin.prepare("SELECT count(*) AS n FROM pg_stat_activity WHERE pid = ?");
    for (const p of pids) for (let i = 0; i < 2000 && Number(left.get(p)?.n) > 0; i++);
    return pids.length;
  };
  const LEASE = `locktype = 'advisory' AND granted AND objsubid = 2
    AND classid = CAST(hashtext('engram.lease') AS oid)
    AND objid = CAST(hashtext('${schema}') AS oid)`;
  /** Ends every session of the server `w`: its log's and its lease's. */
  const restart = (w: LocalWorkspace) => {
    expect(end(LEASE)).toBe(1);
    const pid = Number(w.deps.db.prepare("SELECT pg_backend_pid() AS pid").get()?.pid);
    admin.prepare("SELECT pg_terminate_backend(?) AS ok").get(pid);
    const left = admin.prepare("SELECT count(*) AS n FROM pg_stat_activity WHERE pid = ?");
    for (let i = 0; i < 2000 && Number(left.get(pid)?.n) > 0; i++);
  };
  return { serve, target, restart, cutLease: () => end(LEASE), said };
}

/** Writes until one lands: the call in flight at a loss fails, the next connects again. */
async function writeSoon(w: LocalWorkspace, n: number) {
  try {
    return (await w.plane.write(DANA, item(n), NOW)).event.decision;
  } catch (e) {
    expect(e).toBeInstanceOf(DbConnectionLostError);
    return (await w.plane.write(DANA, item(n), NOW)).event.decision;
  }
}

/** Waits, letting timers run, until `yes` or the test's own limit. */
async function until(yes: () => boolean) {
  while (!yes()) await new Promise((done) => setTimeout(done, 20));
}

describe.skipIf(url === undefined)("a server's writer lease and its database's restarts", () => {
  test("every session of the server ended: the next call is answered, the lease held again under its epoch, a second server refused, and doctor says who holds it", async () => {
    const { serve, target, restart } = deployment();
    const a = serve("engram serve pid 101");
    expect(await writeSoon(a, 1)).toBe("allow");
    expect(() => serve("engram serve pid 202")).toThrow(/pid 101, epoch 1/);
    restart(a);
    expect(await writeSoon(a, 2)).toBe("allow");
    expect(a.writerLease()).toEqual({ epoch: 1, holder: "engram serve pid 101", state: "held" });
    expect(inspectLease(target)).toMatchObject({
      held: true,
      row: { epoch: 1, holder: "engram serve pid 101", released_at: null },
    });
    expect(() => serve("engram serve pid 202")).toThrow(/pid 101, epoch 1/);
    expect(await writeSoon(a, 3)).toBe("allow");
  }, 60_000);

  test("the lease's idle connection cut alone, and nothing asked of the server: its own check takes the lease back", async () => {
    const { serve, target, cutLease, said } = deployment();
    const a = serve("engram serve pid 101", 50);
    expect(cutLease()).toBe(1);
    await until(() => inspectLease(target)?.held === true);
    expect(a.writerLease()).toMatchObject({ epoch: 1, state: "held" });
    expect(() => serve("engram serve pid 202")).toThrow(/pid 101, epoch 1/);
    expect(await writeSoon(a, 1)).toBe("allow");
    expect(said).toEqual([]);
  }, 60_000);

  test("another server got in before the check: the first is told once, by its successor's name, and commits nothing more", async () => {
    const { serve, cutLease, said } = deployment();
    // Its first look comes after the second server is in: the timer turns only between calls.
    const a = serve("engram serve pid 101", 50);
    expect(cutLease()).toBe(1);
    const b = serve("engram serve pid 202");
    expect(b.writerLease()).toMatchObject({ epoch: 2, state: "held" });
    await until(() => said.length > 0);
    await new Promise((done) => setTimeout(done, 200));
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/epoch 1: another server took it \(engram serve pid 202, epoch 2/);
    expect(a.writerLease()).toMatchObject({ epoch: 1, state: "lost" });
    await expect(a.plane.write(DANA, item(1), NOW)).rejects.toThrow(LeaseLostError);
    expect(await writeSoon(b, 2)).toBe("allow");
  }, 60_000);
});
