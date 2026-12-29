// The hook as the harness runs it, a process with some seconds to answer in
// (card GV65): whatever the command, and whatever has become of the log, it
// answers well inside the 60 seconds `engram hook install` gives it, a store
// read is denied, and a call that goes on never waits for the log.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { createServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { openSqlite } from "@engram/core";
import { afterEach, describe, expect, it } from "vitest";
import { unrecordedText } from "../src/hook-notes.ts";
import { cli, logEvents, tempDir } from "./helpers.ts";

const MAIN = fileURLToPath(new URL("../src/main.ts", import.meta.url));
/** What the installer writes as the hook's timeout, and what an answer may take here. */
const HOOK_MS = 60_000;
const IN_TIME = HOOK_MS / 2;

const open: (() => unknown)[] = [];
const dirs: string[] = [];
afterEach(async () => {
  for (const close of open.splice(0)) await close();
  // A process that records a block may outlive the hook, in the project's folder: its end is waited for.
  for (const dir of dirs.splice(0))
    await rm(dir, { recursive: true, force: true, maxRetries: 60, retryDelay: 500 });
}, 60_000);

/** The log once `n` events are in it: a block may be recorded after the hook has answered. */
async function eventsOnce(db: string, n: number) {
  for (let i = 0; i < 120 && logEvents(db).length < n; i++)
    await new Promise((done) => setTimeout(done, 250));
  return logEvents(db);
}

/** Runs the hook on a Bash command as a process: what it printed, and how long it took. */
const hook = (command: string, dir: string, args: string[], harness = "claude-code") =>
  call({ tool_name: "Bash", tool_input: { command } }, dir, args, harness);

/** Runs the hook on any tool call as a process: what it printed, and how long it took. */
async function call(
  asked: { tool_name: string; tool_input: Record<string, unknown> },
  dir: string,
  args: string[],
  harness = "claude-code",
) {
  const start = performance.now();
  const child = spawn(process.execPath, [MAIN, "hook", harness, ...args], {
    cwd: dir,
    env: {
      ...process.env,
      HOME: join(dir, "home"),
      USERPROFILE: join(dir, "home"),
      CLAUDE_PROJECT_DIR: dir,
    },
    windowsHide: true,
  });
  let out = "";
  child.stdout.setEncoding("utf8").on("data", (d: string) => {
    out += d;
  });
  child.stdin.end(
    JSON.stringify({
      hook_event_name: "PreToolUse",
      ...asked,
      cwd: dir,
    }),
  );
  const code = await new Promise<number | null>((done) => child.on("exit", done));
  const ms = performance.now() - start;
  await new Promise((done) => setTimeout(done, 50));
  const said = out === "" ? undefined : JSON.parse(out).hookSpecificOutput;
  return {
    code,
    ms,
    decision: said?.permissionDecision,
    reason: said?.permissionDecisionReason as string,
  };
}

async function project() {
  const dir = await tempDir();
  dirs.push(dir);
  await mkdir(join(dir, "home"), { recursive: true });
  await mkdir(join(dir, "mem"), { recursive: true });
  await writeFile(join(dir, "mem", "a.md"), "a memory");
  const db = join(dir, "engram.db");
  const w = await cli([
    "write",
    "--owner",
    "dana",
    "--root",
    join(dir, "mem"),
    "--db",
    db,
    "--content",
    "One note.",
  ]);
  expect(w.code, w.err).toBe(0);
  return { dir, db, args: ["--root", join(dir, "mem"), "--db", db] };
}

const fill = (unit: string, n: number) => unit.repeat(Math.ceil(n / unit.length)).slice(0, n);
const D = "$";
/** Commands near the size one is read at, each of what costs the check most; and the short one that took 74 seconds. */
const WORST: Record<string, string> = {
  "1,224 characters": `a=${fill(`${D}b`, 400)}; b=${fill(`${D}c`, 400)}; c=${fill(`${D}d`, 400)}; d=1; echo $a`,
  decoders: `echo ${fill("openssl enc ", 60_000)}`,
  messages: `git commit ${fill("-m 'a' ", 60_000)}`,
  arrays: `a=(${fill("$b x ", 30_000)}); b=(${fill("$a y ", 30_000)}); echo $a`,
  space: `cat ${" ".repeat(900_000)}x`,
  // Card GV70's review: each took from 7 to 157 seconds.
  "256 KB of numbers": `node x.ts ${fill("1 ", 262_000)}`,
  "words after a program's text": `node -e x.ts ${fill("a ", 262_000)}`,
  "CDPATH set again": `${Array.from({ length: 270 }, (_, i) => `CDPATH=a${i}:b${i} `).join("")}cd x`,
  "paths of volumes": `cat ${Array.from({ length: 860 }, (_, i) => `//?/Volume{${i}}/a. `).join("")}`,
};

describe("the hook answers in time", () => {
  it.each(Object.entries(WORST))(
    "with a store read beside it and the log held by another: %s",
    async (_name, worst) => {
      const p = await project();
      const other = openSqlite(p.db);
      other.exec("BEGIN IMMEDIATE");
      open.push(() => {
        other.exec("ROLLBACK");
        other.close();
      });
      for (const command of [`cat mem/a.md; ${worst}`, `${worst}; cat mem/a.md`]) {
        const r = await hook(command, p.dir, p.args);
        expect(r).toMatchObject({ code: 0, decision: "deny" });
        expect(r.reason).toMatch(/could not be recorded|may not be in the log/);
        expect(r.ms).toBeLessThan(IN_TIME);
      }
    },
    180_000,
  );

  it.each([
    ["64 KB of numbers", `node x.ts ${fill("1 ", 65_000)}`],
    ["48 KB of a program's text", `node -e "${fill("const a = b + c; ", 48_000)}"`],
  ])(
    "and a harmless one of the same shape goes on: %s",
    async (_name, command) => {
      const p = await project();
      const r = await hook(command, p.dir, p.args);
      expect(r).toMatchObject({ code: 0, decision: undefined });
      expect(r.ms).toBeLessThan(IN_TIME);
    },
    90_000,
  );

  // The commands of card GV65's review, each of which held the hook for 78 seconds or more.
  const files = (n: number, each: (i: number) => string) =>
    Array.from({ length: n }, (_, i) => each(i));
  const HELD: [string, string, { tool_name: string; tool_input: Record<string, unknown> }][] = [
    [
      "three hosts that do not answer",
      "claude-code",
      {
        tool_name: "Bash",
        tool_input: {
          command: "cat //192.0.2.30/a/x //192.0.2.31/a/x //192.0.2.32/a/x mem/a.md",
        },
      },
    ],
    [
      "150 paths in one tool call",
      "claude-code",
      {
        tool_name: "mcp__files__read_many",
        tool_input: { paths: [...files(149, (i) => `src/d${i}/f.ts`), "mem/a.md"] },
      },
    ],
    [
      "a patch of 150 files",
      "codex",
      {
        tool_name: "apply_patch",
        tool_input: {
          command: `*** Begin Patch\n${files(149, (i) => `*** Add File: d${i}/f.ts\n+x`).join("\n")}\n*** Delete File: mem/a.md\n*** End Patch`,
        },
      },
    ],
    [
      "a command that begins like a path",
      "claude-code",
      { tool_name: "Bash", tool_input: { command: `./${"a/".repeat(1_600)}x; cat engram.db` } },
    ],
    [
      "a command that begins like a share",
      "claude-code",
      {
        tool_name: "PowerShell",
        tool_input: { command: `${"\\\\localhost\\C$\\".repeat(4_600)}; cat mem/a.md` },
      },
    ],
  ];
  it.each(HELD)(
    "with a store read last: %s",
    async (_name, harness, asked) => {
      const p = await project();
      const r = await call(asked, p.dir, p.args, harness);
      expect(r).toMatchObject({ code: 0, decision: "deny" });
      expect(r.reason).not.toContain("refused unread, since it could not be checked in the");
      expect(r.ms).toBeLessThan(IN_TIME);
    },
    90_000,
  );

  it("a block no log takes is left for doctor, and an answer that is no deny is never printed", async () => {
    const p = await project();
    await writeFile(join(p.dir, "broken.db"), "not a database, though it has a log's name");
    const args = ["--root", join(p.dir, "mem"), "--db", join(p.dir, "broken.db")];
    const r = await hook("cat mem/a.md", p.dir, args);
    expect(r).toMatchObject({ code: 0, decision: "deny" });
    expect(r.reason).toMatch(/could not be recorded|may not be in the log/);
    const notes = join(p.dir, "home", ".engram", "hook-unrecorded.jsonl");
    await expect.poll(() => existsSync(notes), { timeout: 60_000, interval: 250 }).toBe(true);
    expect(unrecordedText(join(p.dir, "home"))).toMatch(
      /^1 blocked call is not in the log, the last at 2/,
    );
    expect(await readFile(notes, "utf8")).not.toContain("mem/a.md");
  }, 120_000);

  it("a server that never answers is waited for briefly, and the reason says the record was not made", async () => {
    const p = await project();
    const silent = createServer(() => {});
    await new Promise<void>((done) => silent.listen(0, "127.0.0.1", done));
    const sockets = new Set<{ destroy(): void }>();
    silent.on("connection", (s) => sockets.add(s));
    open.push(async () => {
      for (const s of sockets) s.destroy();
      await new Promise((done) => silent.close(done));
    });
    const url = `http://127.0.0.1:${(silent.address() as AddressInfo).port}`;
    const r = await hook("cat mem/a.md", p.dir, ["--root", join(p.dir, "mem"), "--server", url]);
    expect(r).toMatchObject({ code: 0, decision: "deny" });
    expect(r.reason).toBe(
      "engram: blocked files (path); its record was not made within 5 s and may not be in the log; engram doctor names the blocks that are not",
    );
    expect(r.ms).toBeLessThan(IN_TIME);
  }, 90_000);

  it.each(["claude-code", "codex"])(
    "%s: a block is recorded, its reason the event's, and a call that goes on opens no log",
    async (harness) => {
      const p = await project();
      const before = logEvents(p.db).length;
      const r = await hook("cat mem/a.md", p.dir, p.args, harness);
      expect(r.decision).toBe("deny");
      expect(r.reason).toMatch(/\(engram\/bypass\/store-path\)$|may not be in the log/);
      const events = await eventsOnce(p.db, before + 1);
      expect(events).toHaveLength(before + 1);
      expect(events.at(-1)).toMatchObject({ op: "bypass_blocked", actor: `agent:${harness}` });
      const none = join(p.dir, "none", "engram.db");
      const free = await hook(
        "ls src",
        p.dir,
        ["--root", join(p.dir, "mem"), "--db", none],
        harness,
      );
      expect(free).toMatchObject({ code: 0, decision: undefined });
    },
    90_000,
  );

  it("a command refused for its size is recorded as that, and says to split it", async () => {
    const p = await project();
    const before = logEvents(p.db).length;
    const r = await hook(WORST.decoders as string, p.dir, p.args);
    expect(r.reason).toContain("split it into shorter commands");
    expect((await eventsOnce(p.db, before + 1)).at(-1)).toMatchObject({
      policy_id: "engram/bypass/unread",
      decision: "deny",
    });
  }, 60_000);
});
