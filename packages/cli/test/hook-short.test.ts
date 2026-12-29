// The hook's short path (card GV59c, src/hook-short.ts) against the hook as it
// decided before that card (./oracle/hook-at-1eaaf4626.ts), in its companion files on every recorded
// input, on every text the hook's own tests name and on 10,000 generated calls
// of both harnesses and both shells, what the short path lets go on the oracle
// lets go on, and the full hook answers as the oracle does. The short path has
// one more property here: it asks the disk of nothing that may not answer.
// The generated calls are in hook-calls-1.test.ts to hook-calls-4.test.ts.
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { recordBlock } from "@engram/mcp";
import { describe, expect, it } from "vitest";
import { UnknownOptionError } from "../src/commands.ts";
import { connect } from "../src/connect.ts";
import { HOOK_FLAGS } from "../src/hook-scope.ts";
import { callOn, harmless } from "../src/hook-short.ts";
import { parse } from "../src/parse.ts";
import { uuidv7 } from "../src/uuid.ts";
import { cli, logEvents } from "./helpers.ts";
import { type Call, generated } from "./hook-calls.ts";
import { before, compare, dir, may, place, SEED } from "./hook-compare.ts";
import { decide } from "./oracle/hook-at-1eaaf4626.ts";

describe("the hook's short path against the hook before it", () => {
  it("is caught when it forgets a store root, a protected file or the folder a call runs in", () => {
    const without = (flag: string) => (c: Call) => {
      const at = c.args.indexOf(flag);
      const args = at < 0 ? c.args : c.args.toSpliced(at, 2);
      return harmless(args, c.text, c, may);
    };
    expect(compare(generated(place, 1_000, SEED), without("--root")).n.wrong).toBeGreaterThan(0);
    expect(compare(generated(place, 1_000, SEED), without("--protect")).n.wrong).toBeGreaterThan(0);
    const elsewhere = (c: Call) =>
      harmless(c.args, c.text, { ...c, home: place.other, cwd: place.other }, may);
    expect(compare(generated(place, 1_000, SEED), elsewhere).n.wrong).toBeGreaterThan(0);
  }, 300_000);

  it("leaves to the full hook what it may not ask the disk, too much to read, and what is no call", () => {
    const call = (command: string, more: string[] = []) =>
      harmless(
        ["hook", "claude-code", "--root", place.store, ...more],
        JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd: place.project }),
        { cwd: place.project, home: place.home, env: {} },
        may,
      );
    expect(call("ls src")).toBe(true);
    // Every path another drive or an unknown mount.
    const never = (command: string) =>
      harmless(
        ["hook", "claude-code"],
        JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd: place.project }),
        { cwd: place.project, home: place.home, env: {} },
        () => false,
      );
    expect(never("ls src")).toBe(false);
    if (process.platform === "win32") {
      expect(call("cat Q:/x/y")).toBe(false);
      expect(call("ls src", ["--protect", "Q:\\x"])).toBe(false);
    }
    expect(call(`echo ${"a b ".repeat(60_000)}`)).toBe(false);
    expect(call("ls src", ["--nosuch"])).toBe(false);
    expect(call("ls src", ["--db", "mysql://x"])).toBe(false);
    for (const args of [["hook"], ["hook", "claude-code", "codex"], ["hook", "cursor"]])
      expect(harmless(args, "{}", { cwd: dir, home: dir, env: {} }, may)).toBe(false);
    for (const text of ["", "{", "[]", "3"])
      expect(harmless(["hook", "codex"], text, { cwd: dir, home: dir, env: {} }, may)).toBe(false);
  });

  it("refuses a wrong flag as the full hook does, whoever reads it", () => {
    expect(() => parse(["claude-code", "--rot", "x"], HOOK_FLAGS, true)).toThrow(
      UnknownOptionError,
    );
  });
});

describe("the whole hook, its answer and its record", () => {
  it("says and records of a block what it did before", async () => {
    const db = join(dir, "log", "e.db");
    const blocks: Call[] = [];
    for (const g of generated(place, 400, SEED + 9)) {
      if (g.args.includes("--db")) continue;
      const { ENGRAM_DB_URL: _none, ...env } = g.env;
      const c = { ...g, args: [...g.args, "--db", db], env };
      const was = before(c);
      if (was !== undefined && "found" in was) blocks.push(c);
    }
    expect(blocks.length).toBeGreaterThan(30);
    const otherDb = join(dir, "log", "other.db");
    const io = { cwd: dir, home: place.home, env: {}, now: () => new Date().toISOString() };
    const other = connect(
      {
        ...io,
        out: () => {},
        err: () => {},
        newId: uuidv7,
        nodeVersion: "24.0.0",
        repo: undefined,
      },
      { db: otherDb },
      () => ({ db: otherDb }),
      (ws) => ws.open(),
    );
    for (const c of blocks.slice(0, 40)) {
      const was = decide(c.args.slice(1), c.text, c);
      if (was === undefined || !("found" in was)) throw new Error("a block no more");
      const stdin = new PassThrough();
      stdin.end(c.text);
      const r = await cli(c.args, { stdin, cwd: c.cwd, home: c.home, env: c.env });
      // What the same block comes to when it is recorded as before, in a log of its own.
      const expected = await recordBlock(was.found, { client: other.client, actor: was.actor });
      expect(r.code).toBe(0);
      expect(JSON.parse(r.out)).toEqual(expected);
    }
    other.close();
    const events = (log: string) =>
      logEvents(log).map((e) => ({ ...(e as unknown as Record<string, unknown>), id: "", ts: "" }));
    expect(events(db)).toEqual(events(otherDb));
    // An empty --as is no principal, so its blocks were in no log before this card either.
    expect(events(db).length).toBeGreaterThan(30);
    expect(events(db)[0]).toMatchObject({ op: "bypass_blocked", decision: "deny" });
  }, 300_000);
});

describe("the call on stdin", () => {
  const text = async (s: NodeJS.ReadableStream) => {
    const chunks: Buffer[] = [];
    for await (const c of s) chunks.push(Buffer.from(c));
    return Buffer.concat(chunks).toString("utf8");
  };

  it("is read whole, and handed on whole", async () => {
    const stdin = new PassThrough();
    stdin.write("é".slice(0));
    stdin.end("b");
    const call = await callOn(stdin);
    expect(call.text).toBe("éb");
    expect(await text(call.again())).toBe("éb");
  });

  it("is the full hook's when it is late or long, with nothing of it lost", async () => {
    const late = new PassThrough();
    late.write("first ");
    const call = await callOn(late, 20);
    expect(call.text).toBeUndefined();
    const all = text(call.again());
    late.end("last");
    expect(await all).toBe("first last");
    const long = new PassThrough();
    long.end("x".repeat(300_000));
    const l = await callOn(long);
    expect(l.text).toBeUndefined();
    expect(await text(l.again())).toHaveLength(300_000);
  });
});
