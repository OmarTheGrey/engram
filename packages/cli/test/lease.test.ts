// Card GV21 (ADR 0072 decision 14; ADR 0024's amendment of 2026-12-25): one
// writer per served log, at the CLI. `engram serve` takes the log's writer
// lease when it opens the log and says so; a second `engram serve` on the same
// log is refused with the holder's name and opens after the first stops, with
// the next epoch; local commands beside the server take no lease and keep the
// log's cross-handle lock; `engram doctor` (and so the MCP tool
// engram_doctor) reports the lease, its epoch, its holder and the backend.
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { checkLease } from "../src/doctor.ts";
import { run } from "../src/run.ts";
import { cli, HOME, NOW, tempDir, testId } from "./helpers.ts";

const LATER = "2026-12-25T10:00:00.000Z";

/** `engram serve` in process on `db`, its output collected, and its stop. */
function serving(db: string, now = NOW, more: string[] = []) {
  const stop = new AbortController();
  const lines: string[] = [];
  let n = 0;
  const running = run(["serve", "--insecure-loopback", "--port", "0", "--db", db, ...more], {
    out: (s) => lines.push(s),
    err: (s) => lines.push(s),
    cwd: HOME,
    home: HOME,
    now: () => now,
    newId: () => testId(910_000 + ++n),
    env: {},
    nodeVersion: process.versions.node,
    repo: undefined,
    stop: stop.signal,
  });
  return {
    lines,
    running,
    stop: () => stop.abort(),
    async up(): Promise<string> {
      for (let i = 0; i < 400; i++) {
        const url = /listening on (\S+)/.exec(lines.join(""))?.[1];
        if (url !== undefined) return url;
        // A refused start ends the run before it listens.
        if (await Promise.race([running.then(() => true), wait(25).then(() => false)]))
          throw new Error(`engram serve ended: ${lines.join("")}`);
      }
      throw new Error(`engram serve did not listen: ${lines.join("")}`);
    },
  };
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const target = (path: string) => ({
  backend: "sqlite" as const,
  path,
  label: path,
  source: "flag" as const,
});

/** Every event of the log, and the policy it last recorded, as stored. */
function recordOf(db: string): { events: string[]; policy: unknown } {
  const conn = new DatabaseSync(db, { readOnly: true });
  try {
    return {
      events: conn
        .prepare("SELECT body FROM events ORDER BY seq")
        .all()
        .map((r) => String(r.body)),
      policy: conn.prepare("SELECT digest FROM governance_heads WHERE kind = 'policy'").get()
        ?.digest,
    };
  } finally {
    conn.close();
  }
}

describe("engram serve's writer lease (card GV21)", () => {
  // Card GV32b: opening a served log records a policy that differs from the
  // log's own. A server refused its lease must not have said so first.
  it("a second server under another policy is refused before it records that policy, and records it once it holds the lease", async () => {
    const db = join(await tempDir(), "engram.db");
    const first = serving(db);
    await first.up();
    const before = recordOf(db);
    expect(before.policy).toMatch(/^[0-9a-f]{64}$/);
    const second = serving(db, LATER, ["--policy", "strict"]);
    expect(await second.running).not.toBe(0);
    expect(second.lines.join("")).toMatch(/another server holds this log's writer lease/);
    expect(recordOf(db)).toEqual(before);
    first.stop();
    expect(await first.running).toBe(0);
    const third = serving(db, LATER, ["--policy", "strict"]);
    await third.up();
    const after = recordOf(db);
    expect(after.policy).not.toBe(before.policy);
    expect(after.events).toHaveLength(before.events.length + 1);
    expect(after.events.at(-1)).toContain("engram/policy/change");
    third.stop();
    expect(await third.running).toBe(0);
  });

  it("is taken at open, refuses a second server with the holder's name, and passes to the next server with the next epoch", async () => {
    const db = join(await tempDir(), "engram.db");
    expect(checkLease(target(db))[0]).toBe("skip");
    const first = serving(db);
    await first.up();
    expect(first.lines.join("")).toContain(
      "engram serve: holds the log's writer lease, epoch 1; a second server on this log is refused until this one stops",
    );
    const [held, said] = checkLease(target(db));
    expect(held).toBe("ok");
    expect(said).toMatch(
      new RegExp(
        `^SQLite \\d+\\.\\d+\\.\\d+; held by engram serve pid ${process.pid}, epoch 1, since ${NOW}: one server writes this log`,
      ),
    );

    // A second server on the same log is refused at open, naming the holder.
    const second = serving(db, LATER);
    const refused = await second.running;
    expect(refused).not.toBe(0);
    expect(second.lines.join("")).toMatch(
      new RegExp(
        `another server holds this log's writer lease: engram serve pid ${process.pid}, epoch 1, since ${NOW}; one server writes a log`,
      ),
    );

    // A local command beside the server takes no lease and writes under the log's lock.
    const written = await cli([
      "write",
      "--db",
      db,
      "--root",
      await tempDir(),
      "--owner",
      "dana",
      "--id",
      "01920000-0000-7000-8000-00000000d021",
      "--content",
      "The pager rotation moves to Fridays.",
    ]);
    expect(written.code, written.err).toBe(0);

    first.stop();
    expect(await first.running).toBe(0);
    const [, free] = checkLease(target(db));
    expect(free).toMatch(
      new RegExp(
        `free now; epoch 1, last held by engram serve pid ${process.pid} since ${NOW}, let go at ${NOW}; the next server takes epoch 2`,
      ),
    );

    const third = serving(db, LATER);
    await third.up();
    expect(third.lines.join("")).toContain("holds the log's writer lease, epoch 2");
    third.stop();
    expect(await third.running).toBe(0);
  }, 60_000);

  // The review of card GV21: a newer Engram's server used to migrate the log
  // before it asked for the lease, under a server still running on it.
  it("is asked for before the log is migrated, so a refused server changes nothing of it", async () => {
    const db = join(await tempDir(), "engram.db");
    const first = serving(db);
    await first.up();
    // The log as an older Engram left it: its last migration not recorded.
    const { DatabaseSync } = await import("node:sqlite");
    const raw = new DatabaseSync(db);
    const last = Number(raw.prepare("SELECT max(id) AS n FROM schema_migrations").get()?.n);
    raw.prepare("DELETE FROM schema_migrations WHERE id = ?").run(last);
    const left = raw.prepare("SELECT max(id) AS n FROM schema_migrations").get()?.n;
    const second = serving(db, LATER);
    expect(await second.running).not.toBe(0);
    expect(second.lines.join("")).toMatch(/another server holds this log's writer lease/);
    expect(raw.prepare("SELECT max(id) AS n FROM schema_migrations").get()?.n).toBe(left);
    raw.close();
    first.stop();
    expect(await first.running).toBe(0);
  }, 60_000);

  it("is one of engram doctor's checks, read only: a log no server has served is at epoch 0 and creates no lock file", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const written = await cli([
      "write",
      "--db",
      db,
      "--root",
      await tempDir(),
      "--owner",
      "dana",
      "--id",
      "01920000-0000-7000-8000-00000000d022",
      "--content",
      "Deploys freeze on the last Friday.",
    ]);
    expect(written.code, written.err).toBe(0);
    const r = await cli(["doctor", "--db", db, "--json"], {
      doctorProbes: {
        "adapter mem0": async () => ["ok", "a fixture probe"],
        "adapter letta": async () => ["ok", "a fixture probe"],
        "adapter mcp-mem": async () => ["ok", "a fixture probe"],
      },
    });
    const checks = (
      JSON.parse(r.out) as { checks: { name: string; status: string; detail: string }[] }
    ).checks;
    const lease = checks.find((c) => c.name === "writer lease");
    expect(lease?.status).toBe("ok");
    expect(lease?.detail).toMatch(
      /^SQLite \d+\.\d+\.\d+; epoch 0: no server has served this log; local handles share it under the log's lock$/,
    );
    const { existsSync } = await import("node:fs");
    expect(existsSync(`${db}.lease`)).toBe(false);
  });
});
