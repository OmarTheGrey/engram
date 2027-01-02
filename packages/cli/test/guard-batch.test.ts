// Card GV6's surfaces in the CLI: `engram guard --guard-batch` and
// `--durability` in process (the guard is answered as without them, its read
// event committed, and the log commits under the mode named); each value is
// checked, a malformed one refused as usage, and both are refused with
// --server (the server opens its own log, engram serve --guard-batch
// --durability); engram mcp refuses --guard-batch beside condition C7's tools
// and both over --server; engram mcp install carries them into the entry.
// Card GV53: engram_doctor over a running engram serve states the mode that
// server's connection reports, by doctor's own status and words.
// Temporary homes only.

import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { openPostgres } from "@engram/core";
import { answerFields } from "@engram/mcp";
import { describe, expect, it } from "vitest";
import { serverOfItsOwn } from "../../core/test/db/own-server.ts";
import { checkDurabilityMode, durabilityWords } from "../src/doctor.ts";
import { cli, logEvents, readArgs, tempDir } from "./helpers.ts";
import { freshDatabase, postgresTarget } from "./postgres.ts";

/** A log holding the Claude Code memory fixture, adopted by dana's read. */
async function adopted() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const r = await cli(readArgs(db, undefined, "release"));
  expect(r.code, r.err).toBe(0);
  return { dir, db };
}

/** A free loopback port. */
const freePort = () =>
  new Promise<number>((done, fail) => {
    const probe = createServer();
    probe.once("error", fail);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => done(typeof address === "object" && address ? address.port : 0));
    });
  });

/** One JSON-RPC message of a streamable HTTP reply, JSON or a server-sent event, under the waiver. */
async function rpc(url: string, body: object, id?: string) {
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(id ? { "mcp-session-id": id } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  const data = text.includes("data:")
    ? (text.split("\n").find((l) => l.startsWith("data:")) ?? "").slice(5)
    : text;
  return {
    session: r.headers.get("mcp-session-id") ?? undefined,
    message: JSON.parse(data || "{}") as {
      result?: { isError?: boolean; structuredContent?: unknown };
      error?: unknown;
    },
  };
}

/** A session of the MCP server at `url`, retried until it listens. */
async function session(url: string): Promise<string> {
  let init: Awaited<ReturnType<typeof rpc>> | undefined;
  for (let i = 0; i < 200 && init === undefined; i++)
    init = await rpc(url, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "t", version: "0" },
      },
    }).catch(async () => {
      await new Promise((wait) => setTimeout(wait, 50));
      return undefined;
    });
  const id = init?.session;
  if (id === undefined) throw new Error(`no MCP session: ${JSON.stringify(init?.message)}`);
  await rpc(url, { jsonrpc: "2.0", method: "notifications/initialized" }, id).catch(
    () => undefined,
  );
  return id;
}
describe("engram guard --guard-batch and --durability (card GV6)", () => {
  it("answers as without them, its read event committed, on a log opened under the mode named", async () => {
    const { db } = await adopted();
    const plain = await cli(["guard", "release freeze", "--owner", "dana", "--db", db, "--json"]);
    expect(plain.code, plain.err).toBe(0);
    const before = logEvents(db).length;
    const g = await cli([
      "guard",
      "release freeze",
      "--guard-batch",
      "0,4",
      "--durability",
      "normal",
      "--owner",
      "dana",
      "--db",
      db,
      "--json",
    ]);
    expect(g.code, g.err).toBe(0);
    const got = JSON.parse(g.out) as { items: { id: string }[]; decision_id: string };
    expect(got.items.map((i) => i.id)).toEqual(
      (JSON.parse(plain.out) as { items: { id: string }[] }).items.map((i) => i.id),
    );
    const appended = logEvents(db).slice(before);
    expect(appended.map((e) => e.op)).toEqual(["read"]);
    expect(appended[0]?.id).toBe(got.decision_id);
    // The mode is the connection's own: the file itself is as it was.
    const target = { backend: "sqlite" as const, path: db, label: db, source: "flag" as const };
    expect(checkDurabilityMode(target, undefined)[0]).toBe("ok");
  });

  it("checks each value, and refuses both with --server", async () => {
    const { db } = await adopted();
    for (const value of ["off", "1.5", "5,0", "1,2,3", "2000"]) {
      const bad = await cli([
        "guard",
        "release",
        "--guard-batch",
        value,
        "--owner",
        "dana",
        "--db",
        db,
      ]);
      expect(bad.code, value).toBe(2);
      expect(bad.err).toMatch(
        /--guard-batch .*: give on, <max_wait_ms> or <max_wait_ms>,<max_size>/,
      );
    }
    const mode = await cli([
      "guard",
      "release",
      "--durability",
      "extra",
      "--owner",
      "dana",
      "--db",
      db,
    ]);
    expect(mode.code).toBe(2);
    expect(mode.err).toMatch(/the modes are full/);
    for (const flag of [
      ["--guard-batch", "on"],
      ["--durability", "normal"],
    ]) {
      const served = await cli([
        "guard",
        "release",
        ...flag,
        "--owner",
        "dana",
        "--server",
        "http://127.0.0.1:9",
      ]);
      expect(served.code, flag[0]).toBe(2);
      expect(served.err).toMatch(/over --server give it to engram serve/);
    }
  });
});

describe("engram mcp and engram mcp install with --guard-batch and --durability (card GV6)", () => {
  it("engram mcp refuses --guard-batch beside condition C7's tools, and both over --server", async () => {
    const c7 = await cli(["mcp", "--as", "person:dana", "--tools", "c7", "--guard-batch", "on"]);
    expect(c7.code).toBe(2);
    expect(c7.err).toMatch(/condition C7's tools/);
    for (const flag of [
      ["--guard-batch", "on"],
      ["--durability", "normal"],
    ]) {
      const served = await cli([
        "mcp",
        "--as",
        "person:dana",
        ...flag,
        "--server",
        "http://127.0.0.1:9",
      ]);
      expect(served.code, flag[0]).toBe(2);
      expect(served.err).toMatch(/over --server give it to engram serve/);
    }
  });

  it("engram_doctor states the session's own mode under engram mcp --durability normal (review of card GV6)", async () => {
    const { db } = await adopted();
    const port = await freePort();
    const stop = new AbortController();
    const running = cli(
      [
        ...["mcp", "--http", String(port), "--insecure-loopback", "--as", "person:dana"],
        ...["--member", "person:dana", "--db", db, "--durability", "normal"],
        ...["--toolsets", "machine"],
      ],
      { stop: stop.signal },
    );
    try {
      const url = `http://127.0.0.1:${port}/mcp`;
      const id = await session(url);
      const d = await rpc(
        url,
        {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "engram_doctor", arguments: {} },
        },
        id,
      );
      expect(d.message.result?.isError, JSON.stringify(d.message)).not.toBe(true);
      const checks = (
        (answerFields(d.message.result ?? {}) ?? { checks: [] }) as {
          checks: { name: string; status: string; detail: string }[];
        }
      ).checks;
      const durability = checks.find((c) => c.name === "durability");
      expect(durability?.status).toBe("warn");
      expect(durability?.detail ?? "").toMatch(/^normal \(synchronous=NORMAL/);
    } finally {
      stop.abort();
      const r = await running;
      expect(r.code, r.err).toBe(0);
    }
  }, 120_000);

  it("engram mcp install carries both into the entry", async () => {
    const dir = await tempDir();
    const home = await tempDir();
    const r = await cli(
      [
        "mcp",
        "install",
        "claude-code",
        "--no-skill",
        "--guard-batch",
        "2,16",
        "--durability",
        "normal",
        "--as",
        "person:dana",
      ],
      { cwd: dir, home, env: { USERNAME: "Dana" } },
    );
    expect(r.code, r.err).toBe(0);
    const args = (
      JSON.parse(readFileSync(join(dir, ".mcp.json"), "utf8")) as {
        mcpServers: { engram: { args: string[] } };
      }
    ).mcpServers.engram.args;
    expect(args[args.indexOf("--guard-batch") + 1]).toBe("2,16");
    expect(args[args.indexOf("--durability") + 1]).toBe("normal");
  });
});

/** A running `engram serve` with `flags`, and engram_doctor asked through a real `engram mcp --server`. */
async function doctorOver(flags: string[]) {
  const servePort = await freePort();
  const mcpPort = await freePort();
  const stopServe = new AbortController();
  const stopMcp = new AbortController();
  const server = `http://127.0.0.1:${servePort}`;
  const serving = cli(["serve", "--insecure-loopback", "--port", String(servePort), ...flags], {
    stop: stopServe.signal,
  });
  let running: ReturnType<typeof cli> | undefined;
  try {
    let viewer: { durability?: string } | undefined;
    for (let i = 0; i < 400 && viewer === undefined; i++)
      viewer = await fetch(`${server}/api/v1/viewer`)
        .then((r) => r.json() as Promise<{ durability?: string }>)
        .catch(async () => {
          await new Promise((wait) => setTimeout(wait, 50));
          return undefined;
        });
    running = cli(
      [
        ...["mcp", "--http", String(mcpPort), "--insecure-loopback", "--as", "person:dana"],
        ...["--member", "person:dana", "--server", server, "--toolsets", "machine"],
      ],
      { stop: stopMcp.signal },
    );
    const url = `http://127.0.0.1:${mcpPort}/mcp`;
    const id = await session(url);
    const d = await rpc(
      url,
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "engram_doctor", arguments: {} },
      },
      id,
    );
    const answer = answerFields(d.message.result ?? {}) as {
      warned: number;
      checks: { name: string; status: string; detail: string }[];
    };
    return {
      stated: viewer?.durability,
      warned: answer.warned,
      check: answer.checks.find((c) => c.name === "durability"),
    };
  } finally {
    stopMcp.abort();
    await running;
    stopServe.abort();
    await serving;
  }
}

describe("engram_doctor over a running engram serve (review of card GV53)", () => {
  it("warns of a server that commits under normal, naming what a commit does not survive, and passes full", async () => {
    const db = join(await tempDir(), "engram.db");
    const normal = await doctorOver(["--db", db, "--durability", "normal"]);
    expect(normal.stated).toBe("normal");
    expect(normal.check?.status).toBe("warn");
    expect(normal.check?.detail).toContain("commits under durability normal");
    expect(normal.check?.detail).toContain("not a power loss");
    expect(normal.warned).toBeGreaterThanOrEqual(1);
    const full = await doctorOver(["--db", db]);
    expect(full.stated).toBe("full");
    expect(full.check?.status).toBe("ok");
    expect(full.check?.detail).toContain("survives an application crash and a power loss");
  }, 120_000);

  it("warns of an in-memory log, stated as memory, never as full", async () => {
    const memory = await doctorOver(["--db", ":memory:"]);
    expect(memory.stated).toBe("memory");
    expect(memory.check?.status).toBe("warn");
    expect(memory.check?.detail).toContain("nothing survives the process");
    expect(memory.warned).toBeGreaterThanOrEqual(1);
  }, 120_000);

  const pg = postgresTarget();
  it.skipIf(!("url" in pg))(
    "on Postgres states what the connection reports, not what no flag asked for: a database set to synchronous_commit off is normal",
    async () => {
      const admin = "url" in pg ? pg.url : "";
      const url = freshDatabase(admin, "durability");
      expect((await doctorOver(["--db", url])).stated).toBe("full");
      const db = openPostgres(admin);
      try {
        db.exec(`ALTER DATABASE ${new URL(url).pathname.slice(1)} SET synchronous_commit = off`);
      } finally {
        db.close();
      }
      const off = await doctorOver(["--db", url]);
      expect(off.stated).toBe("normal");
      expect(off.check?.status).toBe("warn");
      expect(off.check?.detail).toContain("not a power loss");
    },
    120_000,
  );

  // Card GV58: a setting of the whole server, so on one of the test's own and
  // never on one the run was given.
  it.skipIf(!("url" in pg) || Boolean(process.env.ENGRAM_PG_URL))(
    "on a Postgres server that does not sync its files, doctor and engram_doctor warn, and neither says full",
    async () => {
      const own = await serverOfItsOwn(pg, undefined);
      if (own === undefined) throw new Error("no server");
      try {
        const db = openPostgres(own.url);
        try {
          db.exec("ALTER SYSTEM SET fsync = off");
          db.exec("SELECT pg_reload_conf()");
          const until = Date.now() + 20_000;
          while (db.prepare("SELECT current_setting('fsync') AS v").get()?.v !== "off") {
            if (Date.now() > until) throw new Error("fsync is not off after 20 s");
            await new Promise((wait) => setTimeout(wait, 50));
          }
        } finally {
          db.close();
        }
        const [status, detail] = checkDurabilityMode(
          { backend: "postgres", url: own.url, label: "own", source: "flag" },
          undefined,
        );
        expect(status).toBe("warn");
        expect(detail).toMatch(/^unsynced \(synchronous_commit=on, fsync=off\): /);
        expect(detail).toContain("a power loss or an operating system crash can lose commits");
        expect(detail).not.toMatch(/^full|survives an application crash and a power loss/);
        const served = await doctorOver(["--db", own.url]);
        expect(served.stated).toBe("unsynced");
        expect(served.check?.status).toBe("warn");
        expect(served.check?.detail).toContain("commits under durability unsynced");
        expect(served.check?.detail).toContain("can lose commits");
        expect(served.warned).toBeGreaterThanOrEqual(1);
      } finally {
        await own.stop();
      }
    },
    240_000,
  );

  it("a mode this version does not know is a warning, never an error (a newer server)", () => {
    expect(durabilityWords("later" as never)).toEqual({
      status: "warn",
      survives: "a mode this version does not know; what a commit survives is not stated",
    });
  });
});
