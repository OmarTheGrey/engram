// Found while writing the dogfood run book (2026-12-04): `engram mcp install
// claude-code --hook --server <url> --root <folder>` wrote a server entry that
// launched `engram mcp --root <folder> --server <url> --owner <id>`, which
// engram mcp refuses (a server has its own workspace), so the harness's
// Engram server never started. Over --server the entry now carries no
// workspace flag; --root goes to the hook alone, and a workspace flag neither
// can use is refused before anything is written. Temporary homes and projects only.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cli, tempDir } from "./helpers.ts";

const ENV = { USERNAME: "Dana" };
const SERVER = "http://127.0.0.1:7313";
async function place() {
  return { dir: await tempDir(), home: await tempDir() };
}
const install = (args: string[], at: { dir: string; home: string }) =>
  cli(["mcp", "install", ...args], { cwd: at.dir, home: at.home, env: ENV });
const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const entryArgs = (dir: string): string[] => json(join(dir, ".mcp.json")).mcpServers.engram.args;
const hookArgs = (dir: string): string[] =>
  json(join(dir, ".claude", "settings.json")).hooks.PreToolUse[0].hooks[0].args;

describe("an install over --server", () => {
  it("keeps --root out of the server entry and gives it to the hook", async () => {
    const p = await place();
    const root = join(p.home, "memory");
    const r = await install(
      [
        "claude-code",
        "--hook",
        "--no-skill",
        "--server",
        SERVER,
        "--as",
        "person:dana",
        "--root",
        root,
      ],
      p,
    );
    expect(r.code, r.err).toBe(0);
    const entry = entryArgs(p.dir);
    expect(entry).toContain("--server");
    expect(entry).not.toContain("--root");
    expect(entry).not.toContain("--owner");
    const hook = hookArgs(p.dir);
    expect(hook[hook.indexOf("--root") + 1]).toBe(root);
    expect(hook[hook.indexOf("--server") + 1]).toBe(SERVER);
  });

  it("writes an entry engram mcp accepts: its flags pass the server check", async () => {
    const p = await place();
    const r = await install(
      ["claude-code", "--hook", "--no-skill", "--server", SERVER, "--root", join(p.home, "m")],
      p,
    );
    expect(r.code, r.err).toBe(0);
    // The entry's own argv, its server swapped for a closed port: engram mcp
    // passes its flag checks and fails only to connect, never on the workspace.
    const argv = entryArgs(p.dir);
    const [, ...rest] = argv.slice(argv.indexOf("mcp"));
    rest[rest.indexOf("--server") + 1] = "http://127.0.0.1:9";
    const run = await cli(["mcp", ...rest], {
      cwd: p.dir,
      home: p.home,
      env: ENV,
    });
    expect(run.code).not.toBe(0);
    expect(run.err).not.toMatch(/name the workspace/);
  });

  it.each([
    [["--root", "m"], "--root"],
    [["--policy", "medium"], "--policy"],
    [["--db", "x.db"], "--db"],
  ])("refuses %j without --hook, writing nothing", async (flags, named) => {
    const p = await place();
    const r = await install(["claude-code", "--no-skill", "--server", SERVER, ...flags], p);
    expect(r.code).toBe(2);
    expect(r.err).toContain(named);
    expect(r.err).toContain("engram serve");
    expect(existsSync(join(p.dir, ".mcp.json"))).toBe(false);
  });

  it("refuses --db and --policy with --hook too: the hook takes the server's log", async () => {
    const p = await place();
    const r = await install(
      ["claude-code", "--hook", "--no-skill", "--server", SERVER, "--db", "x.db"],
      p,
    );
    expect(r.code).toBe(2);
    expect(r.err).toContain("--db");
    expect(existsSync(join(p.dir, ".mcp.json"))).toBe(false);
  });

  it("makes a relative --root absolute for the hook", async () => {
    const p = await place();
    const r = await install(
      ["claude-code", "--hook", "--no-skill", "--server", SERVER, "--root", "m"],
      p,
    );
    expect(r.code, r.err).toBe(0);
    const hook = hookArgs(p.dir);
    expect(hook[hook.indexOf("--root") + 1]).toBe(join(p.dir, "m"));
  });

  it("treats ENGRAM_SERVER_URL as --server and names it in the entry", async () => {
    const p = await place();
    const r = await cli(
      ["mcp", "install", "claude-code", "--hook", "--no-skill", "--root", join(p.home, "m")],
      { cwd: p.dir, home: p.home, env: { ...ENV, ENGRAM_SERVER_URL: SERVER } },
    );
    expect(r.code, r.err).toBe(0);
    const entry = entryArgs(p.dir);
    expect(entry[entry.indexOf("--server") + 1]).toBe(SERVER);
    expect(entry).not.toContain("--root");
    expect(hookArgs(p.dir)).toContain("--root");
  });

  it("offers --hook in the refusal only to a harness that has the hook", async () => {
    const p = await place();
    const cursor = await install(["cursor", "--no-skill", "--server", SERVER, "--root", "m"], p);
    expect(cursor.code).toBe(2);
    expect(cursor.err).not.toContain("--hook");
    const claude = await install(
      ["claude-code", "--no-skill", "--server", SERVER, "--root", "m"],
      p,
    );
    expect(claude.err).toContain("--hook");
  });

  it("in process, --root still reaches the entry with its owner", async () => {
    const p = await place();
    const root = join(p.home, "memory");
    const r = await install(
      ["claude-code", "--no-skill", "--as", "person:dana", "--root", root],
      p,
    );
    expect(r.code, r.err).toBe(0);
    const entry = entryArgs(p.dir);
    expect(entry[entry.indexOf("--root") + 1]).toBe(root);
    expect(entry[entry.indexOf("--owner") + 1]).toBe("dana");
  });

  it("says a loopback server without credentials needs no token", async () => {
    const p = await place();
    const r = await install(["claude-code", "--no-skill", "--server", SERVER], p);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("--insecure-loopback");
  });
});
