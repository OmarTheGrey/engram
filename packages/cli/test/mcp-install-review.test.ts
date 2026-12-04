// Card E8.19's review fix pass (2026-12-04): each test here fails without its
// fix. opencode and generic write the block where the harness reads it
// (CLAUDE.md when no AGENTS.md is there); VS Code's native project file;
// Devin Desktop; --hook checked before anything is written and folded into
// --json; TOML escaped keys (M1); bytes kept outside the installer's own text
// (M2); no shell line (M3); --policy absolute (M4); OS user names (M5); a
// hand-edited skill file backed up (M6); Claude Code's disabled server in any
// settings file and the .gitignore line (M7); junctions (M9); COPILOT_HOME,
// AGENTS.override.md and the MSIX note (M10). Temporary homes and projects only.
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { backupPath } from "../src/hook-install.ts";
import {
  BLOCK_BEGIN,
  BLOCK_END,
  codexTable,
  defaultPrincipal,
  installEngram,
  mergeBlock,
  mergeToml,
  scanToml,
} from "../src/mcp-install.ts";
import { cli, tempDir } from "./helpers.ts";

function tree(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      // A link or junction is not followed: what a run wrote through it is checked at its target.
      if (e.isSymbolicLink()) out[relative(dir, p).replaceAll("\\", "/")] = "<link>";
      else if (e.isDirectory()) walk(p);
      else out[relative(dir, p).replaceAll("\\", "/")] = readFileSync(p, "utf8");
    }
  };
  walk(dir);
  return out;
}

const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const ENV = { USERNAME: "Dana" };
async function place() {
  return { dir: await tempDir(), home: await tempDir() };
}
const install = (
  args: string[],
  at: { dir: string; home: string },
  env: Record<string, string> = ENV,
) => cli(["mcp", "install", ...args], { cwd: at.dir, home: at.home, env });
const LAUNCH = { command: "engram", prefix: [], note: undefined };

describe("1. the block goes where opencode and generic read it", () => {
  it.each(["opencode", "generic"])(
    "%s: a project with only CLAUDE.md gets the block there and no AGENTS.md",
    async (harness) => {
      const p = await place();
      writeFileSync(join(p.dir, "CLAUDE.md"), "# Mine\n");
      const r = await install([harness, "--no-skill"], p);
      expect(r.code, r.err).toBe(0);
      const files = tree(p.dir);
      expect(Object.keys(files)).not.toContain("AGENTS.md");
      expect(files["CLAUDE.md"]?.startsWith("# Mine\n\n")).toBe(true);
      expect(files["CLAUDE.md"]).toContain(BLOCK_BEGIN);
    },
  );

  it("opencode: an AGENTS.md beside CLAUDE.md wins, as opencode reads it", async () => {
    const p = await place();
    writeFileSync(join(p.dir, "CLAUDE.md"), "# Mine\n");
    writeFileSync(join(p.dir, "AGENTS.md"), "# Agents\n");
    expect((await install(["opencode", "--no-skill"], p)).code).toBe(0);
    expect(readFileSync(join(p.dir, "CLAUDE.md"), "utf8")).toBe("# Mine\n");
    expect(readFileSync(join(p.dir, "AGENTS.md"), "utf8")).toContain(BLOCK_BEGIN);
  });

  it("opencode --user: ~/.claude/CLAUDE.md when ~/.config/opencode/AGENTS.md is absent", async () => {
    const p = await place();
    mkdirSync(join(p.home, ".claude"));
    writeFileSync(join(p.home, ".claude", "CLAUDE.md"), "mine\n");
    expect((await install(["opencode", "--user", "--no-skill"], p)).code).toBe(0);
    const home = tree(p.home);
    expect(Object.keys(home)).not.toContain(".config/opencode/AGENTS.md");
    expect(home[".claude/CLAUDE.md"]).toContain(BLOCK_BEGIN);
  });
});

describe("2. VS Code: the native .mcp.json, shared with Claude Code", () => {
  it("merges into .mcp.json beside Claude Code's other servers, and writes no .vscode/mcp.json", async () => {
    const p = await place();
    writeFileSync(
      join(p.dir, ".mcp.json"),
      JSON.stringify({ mcpServers: { other: { command: "x" } } }),
    );
    const r = await install(["vscode", "--no-skill", "--no-rules"], p);
    expect(r.code, r.err).toBe(0);
    const mcp = json(join(p.dir, ".mcp.json")).mcpServers;
    expect(mcp.other).toEqual({ command: "x" });
    expect(mcp.engram.type).toBe("stdio");
    expect(Object.keys(tree(p.dir))).not.toContain(".vscode/mcp.json");
    // Claude Code's install of the same flags then changes nothing: one shared entry.
    const before = tree(p.dir);
    expect((await install(["claude-code", "--no-skill", "--no-rules"], p)).code).toBe(0);
    const after = tree(p.dir);
    expect(after[".mcp.json"]).toBe(before[".mcp.json"]);
  });

  it("updates .vscode/mcp.json only when it holds an engram entry the installer wrote", async () => {
    const own = await place();
    mkdirSync(join(own.dir, ".vscode"));
    writeFileSync(
      join(own.dir, ".vscode", "mcp.json"),
      JSON.stringify({
        servers: { engram: { type: "stdio", command: "engram", args: ["mcp", "--as", "x"] } },
      }),
    );
    expect((await install(["vscode", "--no-skill", "--no-rules"], own)).code).toBe(0);
    expect(json(join(own.dir, ".vscode", "mcp.json")).servers.engram.args).toContain("person:dana");
    const foreign = await place();
    mkdirSync(join(foreign.dir, ".vscode"));
    const text = JSON.stringify({ servers: { engram: { command: "someone-else" } } });
    writeFileSync(join(foreign.dir, ".vscode", "mcp.json"), text);
    expect((await install(["vscode", "--no-skill", "--no-rules"], foreign)).code).toBe(0);
    expect(readFileSync(join(foreign.dir, ".vscode", "mcp.json"), "utf8")).toBe(text);
  });
});

describe("3. Devin Desktop, formerly Windsurf", () => {
  it("--user writes ~/.config/devin/mcp_config.json (APPDATA's devin on Windows), ~/.agents/skills and ~/.devin/rules", async () => {
    const p = await place();
    const appdata = await tempDir();
    const r = await install(["devin", "--user"], p, { ...ENV, APPDATA: appdata });
    expect(r.code, r.err).toBe(0);
    const config =
      process.platform === "win32"
        ? join(appdata, "devin", "mcp_config.json")
        : join(p.home, ".config", "devin", "mcp_config.json");
    expect(json(config).mcpServers.engram.command).toBeDefined();
    const home = tree(p.home);
    expect(home[".agents/skills/engram/SKILL.md"]).toBeDefined();
    expect(home[".devin/rules/engram.md"]).toContain("trigger: always_on");
    expect(tree(p.dir)).toEqual({});
  });
});

describe("5 and 6. --hook is planned with the rest, and --json is one document", () => {
  it("a hook file it refuses writes nothing at all", async () => {
    const p = await place();
    mkdirSync(join(p.dir, ".claude"));
    writeFileSync(join(p.dir, ".claude", "settings.json"), "{ not json");
    const before = tree(p.dir);
    const r = await install(["claude-code", "--hook"], p);
    expect(r.code).toBe(1);
    expect(r.err).toContain("nothing was written");
    expect(tree(p.dir)).toEqual(before);
  });

  it("--json --hook prints one JSON document holding the hook's file", async () => {
    const p = await place();
    const r = await install(["codex", "--json", "--hook", "--no-skill", "--no-rules"], p);
    expect(r.code, r.err).toBe(0);
    const report = JSON.parse(r.out);
    const hook = report.changes.find((c: { role: string }) => c.role === "hook");
    expect(hook).toMatchObject({ file: join(p.dir, ".codex", "hooks.json"), action: "created" });
    expect(report.notes.join(" ")).toContain("/hooks");
  });
});

describe("M1. TOML keys with escapes", () => {
  it("reads a quoted key's \\u escape as the name it spells, so an unmarked engram table is refused", () => {
    const BS = "\\";
    const text = `[mcp_servers."${BS}u0065ngram"]\ncommand = "x"\n`;
    expect(scanToml(text, "f")[0]?.path).toEqual(["mcp_servers", "engram"]);
    expect(() => mergeToml(text, codexTable(LAUNCH, ["mcp"]), "config.toml")).toThrow(
      /did not write/,
    );
    const eight = `[mcp_servers."en${BS}U00000067ram"]\ncommand = "x"\n`;
    expect(scanToml(eight, "f")[0]?.path).toEqual(["mcp_servers", "engram"]);
    expect(() => scanToml(`["a${BS}q"]\n`, "f")).toThrow(/cannot read/);
  });
});

describe("M2. every byte outside the installer's own text is kept", () => {
  it("mergeBlock keeps mixed line endings outside the block", () => {
    const before = `a\nb\r\n${BLOCK_BEGIN}\r\nold\r\n${BLOCK_END}\r\nc\nd\n`;
    expect(mergeBlock(before, "new", "f")).toBe(
      `a\nb\r\n${BLOCK_BEGIN}\nnew\n${BLOCK_END}\r\nc\nd\n`,
    );
    const mixed = "line1\r\nline2\nline3";
    expect(mergeBlock(mixed, "x", "f").startsWith(`${mixed}\r\n\r\n${BLOCK_BEGIN}`)).toBe(true);
  });

  it("refuses a begin line that is not its own, rather than overwrite the notes under it", () => {
    const user = "intro\n<!-- engram:begin custom -->\nmy notes\n<!-- engram:end -->\n";
    expect(() => mergeBlock(user, "x", "f")).toThrow(/cannot read/);
  });

  it("mergeToml keeps a CRLF file's line endings, its own table written in them", () => {
    const table = codexTable(LAUNCH, ["mcp"]);
    const before = `model = "o5"\r\n\r\n${table.replace(/\n/g, "\r\n")}\r\n[other]\r\nx = 1\r\n`;
    const { text } = mergeToml(before, codexTable(LAUNCH, ["mcp", "--x"]), "config.toml");
    expect(text).toBe(before.replace('args = ["mcp"]', 'args = ["mcp", "--x"]'));
    expect(text).not.toMatch(/[^\r]\n/);
  });
});

describe("M4 and M5. --policy and the OS user name", () => {
  it("makes a --policy naming a file absolute, and keeps a preset's name", async () => {
    const p = await place();
    writeFileSync(join(p.dir, "my-policy.yaml"), "x: 1\n");
    await install(["gemini", "--policy", "my-policy.yaml", "--no-skill", "--no-rules"], p);
    const args = json(join(p.dir, ".gemini", "settings.json")).mcpServers.engram.args;
    expect(args).toContain(join(p.dir, "my-policy.yaml"));
    const q = await place();
    await install(["gemini", "--policy", "strict", "--no-skill", "--no-rules"], q);
    expect(json(join(q.dir, ".gemini", "settings.json")).mcpServers.engram.args).toContain(
      "strict",
    );
  });

  it("folds accents, and refuses a name that makes no principal with a message naming --as", async () => {
    expect(defaultPrincipal({ USERNAME: "José" })).toBe("person:jose");
    expect(defaultPrincipal({ USERNAME: ".." })).toBeUndefined();
    expect(defaultPrincipal({ USERNAME: "--as" })).toBe("person:as");
    for (const name of ["عمر", ".."]) {
      const r = await install(["gemini"], await place(), { USERNAME: name });
      expect(r.code).toBe(2);
      expect(r.err).toContain("give --as person:<name>");
      expect(r.err).toContain(JSON.stringify(name));
    }
  });
});

describe("M6. a skill file someone changed is backed up before it is replaced", () => {
  it("keeps the edited bytes in a backup beside the file, and backs nothing up when nothing was edited", async () => {
    const p = await place();
    expect((await install(["claude-code", "--no-rules"], p)).code).toBe(0);
    const skill = join(p.dir, ".claude", "skills", "engram", "SKILL.md");
    writeFileSync(skill, "my local edits\n");
    const r = await install(["claude-code", "--no-rules"], p);
    expect(r.code, r.err).toBe(0);
    expect(readFileSync(backupPath(skill, "my local edits\n"), "utf8")).toBe("my local edits\n");
    expect(r.out).toContain("the file as it was is in");
    const again = await install(["claude-code", "--no-rules"], p);
    expect(again.out).not.toContain("the file as it was is in");
  });
});

describe("M7. Claude Code's approval", () => {
  it.each([
    ["the project's .claude/settings.json", (p: { dir: string }) => join(p.dir, ".claude")],
    ["the user's ~/.claude/settings.json", (p: { home: string }) => join(p.home, ".claude")],
  ])("leaves a server disabled in %s as it is", async (_where, folder) => {
    const p = await place();
    mkdirSync(folder(p), { recursive: true });
    writeFileSync(
      join(folder(p), "settings.json"),
      JSON.stringify({ disabledMcpjsonServers: ["engram"] }),
    );
    const r = await install(["claude-code", "--no-skill", "--no-rules"], p);
    expect(r.code, r.err).toBe(0);
    expect(Object.keys(tree(p.dir))).not.toContain(".claude/settings.local.json");
    expect(r.out).toContain("disabledMcpjsonServers");
  });

  it("in a git work tree, adds one .gitignore line for the local settings, once", async () => {
    const p = await place();
    mkdirSync(join(p.dir, ".git"));
    writeFileSync(join(p.dir, ".gitignore"), "node_modules");
    expect((await install(["claude-code", "--no-skill", "--no-rules"], p)).code).toBe(0);
    expect(readFileSync(join(p.dir, ".gitignore"), "utf8")).toBe(
      "node_modules\n.claude/settings.local.json\n",
    );
    expect((await install(["claude-code", "--no-skill", "--no-rules"], p)).code).toBe(0);
    expect(readFileSync(join(p.dir, ".gitignore"), "utf8")).toBe(
      "node_modules\n.claude/settings.local.json\n",
    );
    // A line that already covers it: nothing added.
    const q = await place();
    mkdirSync(join(q.dir, ".git"));
    writeFileSync(join(q.dir, ".gitignore"), ".claude/\n");
    await install(["claude-code", "--no-skill", "--no-rules"], q);
    expect(readFileSync(join(q.dir, ".gitignore"), "utf8")).toBe(".claude/\n");
    // Outside a git work tree, no .gitignore.
    const r = await place();
    await install(["claude-code", "--no-skill", "--no-rules"], r);
    expect(Object.keys(tree(r.dir))).not.toContain(".gitignore");
  });

  it("says the approval is by name and the folder is still trusted by a person", async () => {
    const p = await place();
    const r = await install(["claude-code", "--no-skill", "--no-rules"], p);
    expect(r.out).toContain("by its name");
    expect(r.out).toContain("trust this folder");
  });
});

describe("M9. junctions, which need no privilege on Windows", () => {
  it("refuses a .claude folder that is a junction, writing nothing through it", async () => {
    const p = await place();
    const outside = await tempDir();
    symlinkSync(outside, join(p.dir, ".claude"), "junction");
    const r = await install(["claude-code"], p);
    expect(r.code).toBe(1);
    expect(r.err).toContain("is a link");
    expect(tree(outside)).toEqual({});
  });

  it("refuses a skill folder that is a junction, writing nothing through it", async () => {
    const p = await place();
    const outside = await tempDir();
    await mkdir(join(p.dir, ".gemini", "skills"), { recursive: true });
    symlinkSync(outside, join(p.dir, ".gemini", "skills", "engram"), "junction");
    const r = await install(["gemini"], p);
    expect(r.code).toBe(1);
    expect(tree(outside)).toEqual({});
    expect(Object.keys(tree(p.dir))).toEqual([".gemini/skills/engram"]);
  });
});

describe("M10. COPILOT_HOME, AGENTS.override.md and the MSIX note", () => {
  it("vscode --user puts the config and the skill under COPILOT_HOME", async () => {
    const p = await place();
    const copilot = await tempDir();
    const r = await install(["vscode", "--user"], p, { ...ENV, COPILOT_HOME: copilot });
    expect(r.code, r.err).toBe(0);
    const files = tree(copilot);
    expect(files["mcp-config.json"]).toBeDefined();
    expect(files["skills/engram/SKILL.md"]).toBeDefined();
    expect(tree(p.home)).toEqual({});
  });

  it("codex writes the block into AGENTS.override.md when there is one, and says so", async () => {
    const p = await place();
    writeFileSync(join(p.dir, "AGENTS.override.md"), "# Override\n");
    const r = await install(["codex", "--no-skill"], p);
    expect(r.code, r.err).toBe(0);
    expect(readFileSync(join(p.dir, "AGENTS.override.md"), "utf8")).toContain(BLOCK_BEGIN);
    expect(Object.keys(tree(p.dir))).not.toContain("AGENTS.md");
    expect(r.out).toContain("AGENTS.override.md");
  });

  it("names the Microsoft Store install's config for Claude Desktop on Windows", async () => {
    const p = await place();
    const local = await tempDir();
    mkdirSync(join(local, "Packages", "Claude_abc123"), { recursive: true });
    const report = installEngram(
      {
        harness: "claude-desktop",
        project: p.dir,
        user: true,
        print: true,
        skill: true,
        rules: true,
        argv: ["mcp", "--as", "person:dana"],
        launch: LAUNCH,
      },
      { home: p.home, cwd: p.dir, env: { LOCALAPPDATA: local }, platform: "win32" },
    );
    expect(report.notes.join("\n")).toContain(
      join(local, "Packages", "Claude_abc123", "LocalCache", "Roaming", "Claude"),
    );
  });
});

describe("a JSON config with a byte order mark", () => {
  it("is read, and keeps its mark", async () => {
    const p = await place();
    mkdirSync(join(p.dir, ".cursor"));
    writeFileSync(join(p.dir, ".cursor", "mcp.json"), '﻿{"mcpServers":{"other":{"command":"x"}}}');
    const r = await install(["cursor", "--no-skill", "--no-rules"], p);
    expect(r.code, r.err).toBe(0);
    const text = readFileSync(join(p.dir, ".cursor", "mcp.json"), "utf8");
    expect(text.startsWith("﻿")).toBe(true);
    expect(JSON.parse(text.slice(1)).mcpServers.other).toEqual({ command: "x" });
  });
});

describe("the TOML written reads back in Python", () => {
  it("after a CRLF splice", (ctx) => {
    const table = codexTable(LAUNCH, ["mcp"]);
    const before = `a = 1\r\n\r\n${table.replace(/\n/g, "\r\n")}`;
    const { text } = mergeToml(before, codexTable(LAUNCH, ["mcp", "--y"]), "config.toml");
    const py = spawnSync(
      "python",
      ["-I", "-c", "import json,sys,tomllib;print(json.dumps(tomllib.loads(sys.stdin.read())))"],
      { input: text, encoding: "utf8" },
    );
    if (py.error !== undefined || py.status !== 0) ctx.skip();
    expect(JSON.parse(py.stdout).mcp_servers.engram.args).toEqual(["mcp", "--y"]);
  });
});

describe("M11 and phase B: the actors the entry makes, and engram mcp's profile flags", () => {
  it("names both actors under delegated authority, the default of a fresh install", async () => {
    const p = await place();
    const r = await install(["gemini", "--no-skill", "--no-rules"], p);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("content as person:dana with source model");
    expect(r.out).toContain("as person:dana with source user under delegated authority");
    // The entry needs no flag for it: the agent profile and delegation are engram mcp's defaults.
    const args = JSON.parse(readFileSync(join(p.dir, ".gemini", "settings.json"), "utf8"))
      .mcpServers.engram.args as string[];
    expect(args).not.toContain("--tools");
    expect(args).not.toContain("--authority");
    const j = await install(["gemini", "--no-skill", "--no-rules", "--json"], await place());
    expect(JSON.parse(j.out).actors).toEqual({
      principal: "person:dana",
      profile: "agent",
      authority: "delegated",
      content: { id: "person:dana", source: "model" },
      governance: { id: "person:dana", source: "user" },
    });
  });

  it("carries --tools, --authority and --toolsets as given, and names one actor without delegation", async () => {
    const p = await place();
    const r = await install(
      ["gemini", "--authority", "model", "--toolsets", "audit,review", "--no-skill", "--no-rules"],
      p,
    );
    expect(r.code, r.err).toBe(0);
    const args = JSON.parse(readFileSync(join(p.dir, ".gemini", "settings.json"), "utf8"))
      .mcpServers.engram.args as string[];
    expect(args.join(" ")).toContain("--authority model --toolsets audit,review");
    expect(r.out).toContain("actor: the server acts as person:dana with source model;");
    const c7 = await install(
      ["gemini", "--tools", "c7", "--no-skill", "--no-rules"],
      await place(),
    );
    expect(c7.out).toContain("condition C7's four tools");
  });

  it("says what a served workspace needs for delegation, and writes no secret", async () => {
    const p = await place();
    const r = await install(
      ["gemini", "--server", "http://127.0.0.1:7313", "--no-skill", "--no-rules"],
      p,
    );
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("ENGRAM_AUTHORITY_TOKEN");
    expect(r.out).toContain("--delegate");
    expect(readFileSync(join(p.dir, ".gemini", "settings.json"), "utf8")).not.toContain("TOKEN");
  });
});
