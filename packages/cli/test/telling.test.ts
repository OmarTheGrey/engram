// Card GV59d6: a command that goes over a long log says at once what it does,
// and then how far it is, on stderr alone; a short log's output is what it
// was. An MCP call says it as progress notifications when its client gave a
// token, before the answer, and never in the answer.
import { spawn } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { openSqlite, passOver } from "@engram/core";
import { LONG_WORK_EVENTS, longWork } from "@engram/server";
import { describe, expect, it } from "vitest";
import { cli, fixtureCopy, readArgs, tempDir } from "./helpers.ts";

/** The fixture's log, and the same made long by one event of a high seq, which no chain holds. */
async function logs() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const r = await cli(readArgs(db, await fixtureCopy()));
  expect(r.code, r.err).toBe(0);
  const lengthen = () => {
    const handle = openSqlite(db);
    try {
      const { body } = handle.prepare("SELECT body FROM events WHERE seq = 0").get() as {
        body: string;
      };
      const seq = LONG_WORK_EVENTS + 5;
      const event = { ...JSON.parse(body), seq, id: "01900000-0000-7000-8000-0000000fffff" };
      handle
        .prepare(
          "INSERT INTO events (seq, id, op, item_id, actor, scope_from, scope_to, decision, body) SELECT ?, ?, op, item_id, actor, scope_from, scope_to, decision, ? FROM events WHERE seq = 0",
        )
        .run(seq, event.id, JSON.stringify(event));
    } finally {
      handle.close();
    }
  };
  return { dir, db, lengthen };
}

describe("what a long work says (card GV59d6)", () => {
  it("is on stderr, over a long log alone, and changes no answer", async () => {
    const { db, lengthen } = await logs();
    const commands = [
      ["log", "verify", "--db", db],
      ["log", "verify", "--projection", "--db", db],
    ];
    for (const c of commands) expect((await cli(c)).err, c.join(" ")).toBe("");
    lengthen();
    for (const c of commands) {
      const r = await cli(c);
      const name = c.slice(0, c.indexOf("--db")).join(" ");
      expect(r.err).toMatch(
        new RegExp(`^engram ${name}: .+ \\(20,006 events\\); this takes a while`),
      );
      expect(r.out).not.toContain("this takes a while");
      const json = await cli([...c, "--json"]);
      expect(() => JSON.parse(json.out)).not.toThrow();
    }
  });

  it("names no count for a command that answers one actor", async () => {
    const { db, lengthen } = await logs();
    lengthen();
    const r = await cli(["export", "--as", "person:dana", "--db", db]);
    expect(r.err).toMatch(/^engram export: gathering your items and their events; this takes/m);
    expect(r.err).not.toMatch(/20,006|of \d/);
    expect(r.out).not.toContain("this takes a while");
  });

  it("says how far it is after a second, then ever less often, and nothing once ended", () => {
    const db = openSqlite(":memory:");
    db.exec("CREATE TABLE events (seq INTEGER PRIMARY KEY)");
    const lines: string[] = [];
    let now = 0;
    const work = { name: "engram log verify", doing: "checking", counts: true };
    const start = () =>
      longWork(
        db,
        (l) => lines.push(l),
        work,
        () => now,
      );
    start();
    expect(lines, "an empty log").toEqual([]);
    db.exec("INSERT INTO events (seq) VALUES (99999)");
    let asked = 0;
    const told = passOver(db, "entries checked", () => {
      asked++;
      return 100_000;
    });
    told(1);
    expect(asked, "a pass no one hears asks nothing").toBe(0);
    const end = start();
    expect(lines).toEqual([
      "engram log verify: checking (100,000 events); this takes a while on a long log",
    ]);
    for (now = 0; now <= 40_000; now += 250) told(now);
    expect(asked).toBe(1);
    expect(lines.slice(1)).toEqual(
      // At 1 s, then 2, 4, 8 and 10 s later.
      ["1,000", "3,000", "7,000", "15,000", "25,000", "35,000"].map(
        (n) => `engram log verify: ${n} of 100,000 entries checked`,
      ),
    );
    end();
    now = 90_000;
    told(now);
    expect(lines).toHaveLength(7);
    db.close();
  });

  it("is a progress notification of an MCP call that gave a token, before its answer", async () => {
    const { dir, db, lengthen } = await logs();
    lengthen();
    const main = join(import.meta.dirname, "../src/main.ts");
    const child = spawn(
      process.execPath,
      [main, "mcp", "--as", "person:dana", "--member", "person:dana", "--db", db],
      {
        cwd: dir,
        env: { ...process.env, HOME: dir, USERPROFILE: dir, NODE_NO_WARNINGS: "1" },
        stdio: ["pipe", "pipe", "ignore"],
      },
    );
    type Message = {
      id?: number;
      method?: string;
      params?: { progressToken?: unknown; progress?: number; message?: string };
      result?: { structuredContent?: { verdict?: string } };
    };
    const seen: Message[] = [];
    const waiting = new Map<number, () => void>();
    createInterface({ input: child.stdout }).on("line", (l) => {
      const m = JSON.parse(l) as Message;
      seen.push(m);
      if (m.id !== undefined) waiting.get(m.id)?.();
    });
    const send = (m: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
    const ask = (id: number, method: string, params: object) =>
      new Promise<void>((done) => {
        waiting.set(id, done);
        send({ id, method, params });
      });
    try {
      await ask(1, "initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "test", version: "0" },
      });
      send({ method: "notifications/initialized" });
      const verify = { name: "engram_log_verify", arguments: {} };
      await ask(2, "tools/call", { ...verify, _meta: { progressToken: "t-1" } });
      await ask(3, "tools/call", verify);
    } finally {
      child.kill();
    }
    const after = seen.slice(seen.findIndex((m) => m.id === 1) + 1);
    const answer = after.findIndex((m) => m.id === 2);
    const told = after.slice(0, answer);
    expect(told.map((m) => m.method)).toEqual(["notifications/progress", "notifications/progress"]);
    expect(told.map((m) => m.params?.progressToken)).toEqual(["t-1", "t-1"]);
    expect(told.map((m) => m.params?.progress)).toEqual([1, 2]);
    expect(told[0]?.params?.message).toBe("engram_log_verify: working");
    expect(told[1]?.params?.message).toContain("checking the hash chain (20,006 events)");
    // Without a token nothing is told, and no answer holds a word of it.
    expect(after.slice(answer + 1).map((m) => m.id)).toEqual([3]);
    for (const m of after.filter((x) => x.id !== undefined))
      expect(JSON.stringify(m.result)).not.toContain("takes a while");
    expect(after[answer]?.result?.structuredContent?.verdict).toBe("FAILED");
  }, 60_000);
});
