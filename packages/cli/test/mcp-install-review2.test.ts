// Card E8.19's second review (2026-12-04): each test fails without its fix.
// N1: VS Code's old .vscode/mcp.json is never needed, so one that does not
// parse, is a link, or holds no engram entry of the installer's is left as
// it is with a note. N2: Claude Code's settings files, read only to find a
// disable, are read through a link, and one that does not parse is a note;
// the local settings file written keeps its link refusal. N6: opencode
// --user says where its block went. Temporary homes and projects only.
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cli, tempDir } from "./helpers.ts";

const ENV = { USERNAME: "Dana" };
const place = async () => ({ dir: await tempDir(), home: await tempDir() });
const install = (args: string[], at: { dir: string; home: string }) =>
  cli(["mcp", "install", ...args], { cwd: at.dir, home: at.home, env: ENV });
const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));

describe("N1. an unrelated .vscode/mcp.json never refuses a VS Code install", () => {
  it("leaves a commented .vscode/mcp.json as it is, with a note", async () => {
    const p = await place();
    mkdirSync(join(p.dir, ".vscode"));
    const text =
      '{\n  // my servers\n  "servers": { "github": { "type": "http", "url": "https://x" } }\n}\n';
    writeFileSync(join(p.dir, ".vscode", "mcp.json"), text);
    const r = await install(["vscode", "--no-skill", "--no-rules"], p);
    expect(r.code, r.err).toBe(0);
    expect(readFileSync(join(p.dir, ".vscode", "mcp.json"), "utf8")).toBe(text);
    expect(json(join(p.dir, ".mcp.json")).mcpServers.engram).toBeDefined();
    expect(r.out).toContain(".vscode");
    expect(r.out).toContain("left as it is");
  });

  it("leaves a .vscode/mcp.json that is a link as it is, writing nothing through it", async () => {
    const p = await place();
    const outside = await tempDir();
    writeFileSync(join(outside, "mcp.json"), "{}");
    // The .vscode folder a junction, which needs no privilege on Windows.
    symlinkSync(outside, join(p.dir, ".vscode"), "junction");
    const r = await install(["vscode", "--no-skill", "--no-rules"], p);
    expect(r.code, r.err).toBe(0);
    expect(readFileSync(join(outside, "mcp.json"), "utf8")).toBe("{}");
    expect(json(join(p.dir, ".mcp.json")).mcpServers.engram).toBeDefined();
  });
});

describe("N2. Claude Code's settings files are read through links, and a bad one is a note", () => {
  it("reads a user settings.json that is a link (a dotfiles repository), and honours its disable", async (ctx) => {
    const p = await place();
    const dotfiles = await tempDir();
    writeFileSync(
      join(dotfiles, "settings.json"),
      JSON.stringify({ disabledMcpjsonServers: ["engram"] }),
    );
    mkdirSync(join(p.home, ".claude"));
    try {
      symlinkSync(
        join(dotfiles, "settings.json"),
        join(p.home, ".claude", "settings.json"),
        "file",
      );
    } catch {
      ctx.skip(); // Windows without the symlink privilege
    }
    const r = await install(["claude-code", "--no-skill", "--no-rules"], p);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("disabledMcpjsonServers");
    expect(json(join(p.dir, ".mcp.json")).mcpServers.engram).toBeDefined();
  });

  it("installs when the user's settings.json has comments, saying a disable there was not looked for", async () => {
    const p = await place();
    mkdirSync(join(p.home, ".claude"));
    writeFileSync(join(p.home, ".claude", "settings.json"), "{ // mine\n}");
    const r = await install(["claude-code", "--no-skill", "--no-rules"], p);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("could not be read as JSON");
    expect(json(join(p.dir, ".claude", "settings.local.json")).enabledMcpjsonServers).toEqual([
      "engram",
    ]);
  });

  it("still refuses to write a local settings file that is a link", async () => {
    const p = await place();
    const outside = await tempDir();
    writeFileSync(join(outside, "settings.local.json"), "{}");
    symlinkSync(outside, join(p.dir, ".claude"), "junction");
    const r = await install(["claude-code", "--no-skill", "--no-rules"], p);
    expect(r.code).toBe(1);
    expect(r.err).toContain("is a link");
    expect(readFileSync(join(outside, "settings.local.json"), "utf8")).toBe("{}");
  });
});

describe("N6. opencode --user says where its block goes", () => {
  it("into ~/.claude/CLAUDE.md, which Claude Code loads in every project, when opencode has no global AGENTS.md", async () => {
    const p = await place();
    mkdirSync(join(p.home, ".claude"));
    writeFileSync(join(p.home, ".claude", "CLAUDE.md"), "# mine\n");
    const r = await install(["opencode", "--user", "--no-skill"], p);
    expect(r.code, r.err).toBe(0);
    expect(readFileSync(join(p.home, ".claude", "CLAUDE.md"), "utf8")).toContain("engram:begin");
    expect(r.out).toContain("Claude Code loads that file in every project");
  });

  it("into ~/.config/opencode/AGENTS.md when it exists, with no note", async () => {
    const p = await place();
    mkdirSync(join(p.home, ".config", "opencode"), { recursive: true });
    writeFileSync(join(p.home, ".config", "opencode", "AGENTS.md"), "# agents\n");
    mkdirSync(join(p.home, ".claude"));
    writeFileSync(join(p.home, ".claude", "CLAUDE.md"), "# mine\n");
    const r = await install(["opencode", "--user", "--no-skill"], p);
    expect(r.code, r.err).toBe(0);
    expect(readFileSync(join(p.home, ".config", "opencode", "AGENTS.md"), "utf8")).toContain(
      "engram:begin",
    );
    expect(readFileSync(join(p.home, ".claude", "CLAUDE.md"), "utf8")).toBe("# mine\n");
    expect(r.out).not.toContain("Claude Code loads that file");
  });

  it("into a new ~/.config/opencode/AGENTS.md when neither exists, saying what that changes", async () => {
    const p = await place();
    const r = await install(["opencode", "--user", "--no-skill"], p);
    expect(r.code, r.err).toBe(0);
    expect(readFileSync(join(p.home, ".config", "opencode", "AGENTS.md"), "utf8")).toContain(
      "engram:begin",
    );
    expect(r.out).toContain("stops reading ~/.claude/CLAUDE.md");
  });
});
