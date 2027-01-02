// What engram doctor waits for and asks (card GV59g): a check that waits holds
// back no other, the log is opened once whatever is asked of it, and each
// check that fails says what to do next. Counted, never timed.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { createLettaAdapter } from "@engram/adapters";
import { digestKeyReport, openPostgres, openSqlite } from "@engram/core";
import { inspection } from "@engram/server";
import { afterAll, describe, expect, it } from "vitest";
import { type Check, checkLettaAdapter, NEXT_STEPS } from "../src/doctor.ts";
import { type Io, run } from "../src/run.ts";
import { parseDoctor } from "../src/tui/screens/machine.ts";
import { cli, NOW, REPO, readArgs, tempDir, testId } from "./helpers.ts";
import { freshDatabase, postgresTarget } from "./postgres.ts";

const work = mkdtempSync(join(tmpdir(), "engram-doctor-work-"));
afterAll(() => rmSync(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

const PROBES: NonNullable<Io["doctorProbes"]> = {
  "adapter mem0": async () => ["ok", "a fixture probe"],
  "adapter letta": async () => ["ok", "a fixture probe"],
  "adapter mcp-mem": async () => ["ok", "a fixture probe"],
};

/** An io whose lines are kept as they are said, and told of each. */
function heard(probes: Io["doctorProbes"], onLine: (line: string) => void = () => undefined) {
  const lines: string[] = [];
  const io: Io = {
    out: (s) => {
      for (const line of s.split("\n").filter(Boolean)) {
        lines.push(line);
        onLine(line);
      }
    },
    err: () => undefined,
    cwd: work,
    home: join(work, "home"),
    now: () => NOW,
    newId: () => testId(1),
    env: {},
    nodeVersion: process.versions.node,
    repo: REPO,
    ...(probes === undefined ? {} : { doctorProbes: probes }),
  };
  return { lines, io };
}

const named = (line: string) => line.slice(5, 21).trim();

describe("a check that waits", () => {
  it("holds back no other: its line comes when it ends, and --json keeps one order", async () => {
    mkdirSync(join(work, "home"), { recursive: true });
    let others: () => void = () => undefined;
    const said = new Promise<void>((done) => {
      others = done;
    });
    // Git's probe ends only once every other check has been said, so a doctor
    // that waited for it in its place would never end.
    const wanted = new Set(["log", "adapter mem0", "adapter mcp-mem", "node", "serve", "gateway"]);
    const { lines, io } = heard(
      {
        ...PROBES,
        "adapter letta": async () => {
          await said;
          return ["ok", "the last to end"];
        },
      },
      (line) => {
        wanted.delete(named(line));
        if (wanted.size === 0) others();
      },
    );
    const db = join(work, "none.db");
    expect(await run(["doctor", "--db", db], io)).toBe(0);
    expect(named(lines[0] as string)).toBe("log");
    expect(named(lines.at(-2) as string)).toBe("adapter letta");
    expect(lines.at(-1)).toMatch(/^doctor: all checks passed/);

    const order = async (probes: Io["doctorProbes"]) => {
      const { out } = await cli(["doctor", "--db", db, "--json"], { doctorProbes: probes });
      return (JSON.parse(out) as { checks: Check[] }).checks.map((c) => c.name);
    };
    const late = async () => {
      await new Promise((later) => setTimeout(later, 30));
      return ["ok", "late"] as ["ok", string];
    };
    const one = await order(PROBES);
    expect(await order({ ...PROBES, "adapter mem0": late })).toEqual(one);
    expect(new Set(lines.slice(0, -1).map(named))).toEqual(new Set(one));
  }, 60_000);
});

describe("a check that fails", () => {
  it("says what to do next, in text under its line and in --json, whatever check it is", async () => {
    const names = (
      JSON.parse((await cli(["doctor", "--json"], { doctorProbes: PROBES })).out) as {
        checks: Check[];
      }
    ).checks;
    for (const c of names) {
      expect(NEXT_STEPS[c.name], c.name).toMatch(/\w/);
      // Only a check that failed has something to do.
      if (c.status !== "fail") expect(c).not.toHaveProperty("next");
    }
    const broken: Io["doctorProbes"] = {
      ...PROBES,
      "adapter letta": async () => {
        throw new Error("no git here");
      },
    };
    const text = await cli(["doctor"], { doctorProbes: broken });
    expect(text.code).toBe(1);
    expect(text.out).toContain(
      `fail adapter letta   no git here\n     what to do      ${NEXT_STEPS["adapter letta"]}\n`,
    );
    // The terminal interface reads the checks' lines and says the rest itself.
    expect(parseDoctor(text.out).filter((c) => c.status === "fail")).toEqual([
      { status: "fail", name: "adapter letta", detail: "no git here" },
    ]);
    const json = JSON.parse((await cli(["doctor", "--json"], { doctorProbes: broken })).out) as {
      checks: Check[];
    };
    expect(json.checks.find((c) => c.name === "adapter letta")).toEqual({
      status: "fail",
      name: "adapter letta",
      detail: "no git here",
      next: NEXT_STEPS["adapter letta"],
    });
  });
});

describe("git's probe", () => {
  it("asks for the history and the delete beside each other, and fails on either", async () => {
    const order: string[] = [];
    let n = 0;
    const probe = (change: (a: Awaited<ReturnType<typeof createLettaAdapter>>) => object) =>
      checkLettaAdapter(
        NOW,
        () => testId(700 + ++n),
        async (root) => {
          const letta = await createLettaAdapter({ root, fresh: true });
          return Object.assign(Object.create(letta) as typeof letta, change(letta));
        },
      );
    const ok = await probe((letta) => ({
      history: async (ref: Parameters<NonNullable<typeof letta.history>>[0]) => {
        order.push("history asked");
        const found = await letta.history(ref);
        order.push("history told");
        return found;
      },
      delete: async (ref: Parameters<typeof letta.delete>[0]) => {
        order.push("delete asked");
        await letta.delete(ref);
      },
    }));
    expect(ok[0]).toBe("ok");
    expect(order).toEqual(["history asked", "delete asked", "history told"]);
    const two = await probe((letta) => ({
      history: async () => [...(await letta.list("person:doctor")), {}, {}],
    }));
    expect(two[1]).toMatch(/left \d versions in git, not 1/);
    await expect(
      probe(() => ({ delete: () => Promise.reject(new Error("locked")) })),
    ).rejects.toThrow("locked");
  }, 120_000);
});

describe("the log", () => {
  it("counts the adoption notes by the index of the items' events, and as a scan of every event does", async () => {
    const db = join(await tempDir(), "notes.db");
    await cli(readArgs(db));
    await cli(readArgs(db));
    const log = openSqlite(db);
    try {
      const asked: string[] = [];
      const report = digestKeyReport({
        dialect: "sqlite",
        prepare: (sql) => {
          asked.push(sql);
          return log.prepare(sql);
        },
      });
      const scan = (note: string) =>
        Number(
          log
            .prepare("SELECT count(*) AS n FROM events WHERE body LIKE ?")
            .get(`%; store item ${note}:%`)?.n,
        );
      expect(report.keyedNotes).toBe(scan("hmac-sha256"));
      expect(report.keyedNotes).toBeGreaterThan(0);
      expect(report.plainNotes).toBe(scan("sha256"));
      const notes = asked.filter((sql) => sql.includes("FROM events"));
      expect(notes).toHaveLength(1);
      const plan = log
        .prepare(`EXPLAIN QUERY PLAN ${notes[0]}`)
        .all("", "")
        .map((r) => String(r.detail));
      expect(plan).toEqual(["SEARCH events USING INDEX events_item (item_id>?)"]);
    } finally {
      log.close();
    }
  });

  it("is waited for once when its server does not answer, after this machine's own checks", async () => {
    // In a thread of its own, since a connection holds this one while it waits.
    const counted = new Int32Array(new SharedArrayBuffer(4));
    const server = new Worker(
      `const { parentPort, workerData } = require("node:worker_threads");
       const s = require("node:net").createServer((socket) => {
         Atomics.add(workerData, 0, 1);
         socket.on("error", () => undefined);
         socket.destroy();
       });
       s.listen(0, "127.0.0.1", () => parentPort.postMessage(s.address().port));`,
      { eval: true, workerData: counted },
    );
    const port = await new Promise<number>((up) => server.once("message", up));
    const connections = () => Atomics.load(counted, 0);
    const url = `postgres://engram:secret@127.0.0.1:${port}/engram`;
    try {
      const once = inspection({ backend: "postgres", url, label: "postgres://***" } as never);
      expect(() => once.state()).toThrow();
      const one = connections();
      expect(one).toBeGreaterThan(0);
      expect(() => once.ask(() => 1)).toThrow();
      expect(() => once.connection()).toThrow();
      once.close();
      expect(connections()).toBe(one);

      const { lines, io } = heard(PROBES);
      expect(await run(["doctor", "--db", url], io)).toBe(1);
      expect(connections()).toBe(2 * one);
      const failed = lines.filter((l) => l.startsWith("fail"));
      expect(failed.map(named)).toEqual([
        ...["log", "digest key", "text index", "store stamps", "writer lease", "durability"],
        "operator key",
      ]);
      expect(lines.findIndex((l) => named(l) === "node")).toBeLessThan(
        lines.findIndex((l) => named(l) === "log"),
      );
      expect(lines.join("\n")).not.toContain("secret");
    } finally {
      await server.terminate();
    }
  }, 120_000);
});

const pg = postgresTarget();

describe.skipIf(!("url" in pg))("a log on Postgres", () => {
  const admin = "url" in pg ? pg.url : "";
  it("is asked everything over one connection", async () => {
    const url = freshDatabase(admin, "doctorone");
    expect((await cli(readArgs(url))).code).toBe(0);
    const name = new URL(url).pathname.slice(1);
    const db = openPostgres(admin);
    const sessions = () =>
      Number(
        db.prepare("SELECT sessions FROM pg_stat_database WHERE datname = ?").get(name)?.sessions,
      );
    /** The count once it stands still: a session is counted a moment after it began. */
    const settled = async () => {
      for (let last = -1; ; ) {
        const now = sessions();
        if (now === last) return now;
        last = now;
        await new Promise((later) => setTimeout(later, 1_500));
      }
    };
    try {
      const before = await settled();
      const r = await cli(["doctor", "--db", url], { doctorProbes: PROBES });
      expect(r.out).toMatch(/^ok {3}log {13}postgres .*up to date$/m);
      expect(r.code, r.out).toBe(0);
      expect((await settled()) - before).toBe(1);
    } finally {
      db.close();
    }
  }, 120_000);
});
