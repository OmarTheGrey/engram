// `engram mcp install <harness>` (card E8.19): the MCP entry, the skill and
// the rules pointer, each merged idempotently into the files the harness
// reads. Every home and project here is a temporary folder: no test reaches
// a real ~/.claude, ~/.codex or ~/.engram. Each harness: a fresh install, a
// second run writing nothing, other entries kept, a changed flag replacing
// its own entry, one backup, the refusals (link, not JSON or TOML, wrong
// shape, a foreign table), --print writing nothing, --no-skill and
// --no-rules, and the skill folder and the instructions block idempotent.
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { cp, mkdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { backupPath } from "../src/hook-install.ts";
import {
  BLOCK_BEGIN,
  BLOCK_END,
  CARRIED,
  claudeDesktopConfig,
  codexTable,
  defaultPrincipal,
  type InstallRequest,
  installEngram,
  MCP_HARNESSES,
  mergeBlock,
  mergeToml,
  SKILL_MANIFEST,
  SKILL_SOURCE,
  TOML_MARKER,
} from "../src/mcp-install.ts";
import { OPTIONS } from "../src/registry.ts";
import { absolutePaths } from "../src/tui/snippets.ts";
import { cli, REPO, tempDir } from "./helpers.ts";

/** Every file under `dir` with its bytes, by relative path: what a run may change. */
function tree(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out[relative(dir, p).replaceAll("\\", "/")] = readFileSync(p, "utf8");
    }
  };
  walk(dir);
  return out;
}

const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const ENV = { USERNAME: "Dana" };
const SKILL_FILES = Object.keys(tree(SKILL_SOURCE)).sort();

/** A project and a home, both empty temporary folders. */
async function place() {
  return { dir: await tempDir(), home: await tempDir() };
}

const install = (
  args: string[],
  at: { dir: string; home: string },
  env: Record<string, string> = ENV,
) => cli(["mcp", "install", ...args], { cwd: at.dir, home: at.home, env });

/**
 * The JSON harnesses: the file the entry goes in (project, then user), the
 * key path to the entry, and the skill and rules files a project install
 * writes.
 */
const JSON_HARNESSES = [
  {
    harness: "claude-code",
    file: ".mcp.json",
    at: ["mcpServers", "engram"],
    skill: ".claude/skills/engram",
    rules: ".claude/rules/engram.md",
  },
  {
    harness: "cursor",
    file: ".cursor/mcp.json",
    at: ["mcpServers", "engram"],
    skill: ".cursor/skills/engram",
    rules: ".cursor/rules/engram.mdc",
  },
  {
    harness: "vscode",
    // The native Copilot harness's project file, shared with Claude Code (card E8.19's review, 2).
    file: ".mcp.json",
    at: ["mcpServers", "engram"],
    skill: ".github/skills/engram",
    rules: "AGENTS.md",
  },
  {
    harness: "gemini",
    file: ".gemini/settings.json",
    at: ["mcpServers", "engram"],
    skill: ".gemini/skills/engram",
    rules: "GEMINI.md",
  },
  {
    harness: "devin",
    file: ".devin/mcp_config.json",
    at: ["mcpServers", "engram"],
    skill: ".agents/skills/engram",
    rules: ".devin/rules/engram.md",
  },
  {
    harness: "opencode",
    file: "opencode.json",
    at: ["mcp", "engram"],
    skill: ".opencode/skills/engram",
    rules: "AGENTS.md",
  },
] as const;

const entryAt = (file: string, at: readonly string[]) =>
  at.reduce<unknown>((v, k) => (v as Record<string, unknown>)[k], json(file)) as Record<
    string,
    unknown
  >;

/** The engram words of an entry, whatever its shape (args, or opencode's command array). */
const wordsOf = (entry: Record<string, unknown>) =>
  (Array.isArray(entry.args) ? entry.args : (entry.command as string[])) as string[];

describe.each(JSON_HARNESSES)(
  "engram mcp install $harness",
  ({ harness, file, at, skill, rules }) => {
    it("installs the entry, the skill and the rules; a second run writes nothing", async () => {
      const p = await place();
      await mkdir(join(p.dir, "memory"));
      const first = await install([harness, "--root", "memory"], p);
      expect(first.code, first.err).toBe(0);
      expect(first.out).toContain("created");
      expect(first.out).toContain("person:dana");
      const entry = entryAt(join(p.dir, file), at);
      const words = wordsOf(entry);
      const mcp = words.indexOf("mcp");
      expect(words.slice(mcp, mcp + 5)).toEqual([
        "mcp",
        "--as",
        "person:dana",
        "--member",
        "person:dana",
      ]);
      // Paths are written absolute: the harness starts the server elsewhere.
      expect(words).toContain(join(p.dir, "memory"));
      const files = tree(p.dir);
      for (const f of SKILL_FILES)
        expect(files[`${skill}/${f}`], f).toBe(readFileSync(join(SKILL_SOURCE, f), "utf8"));
      expect(files[`${skill}/${SKILL_MANIFEST}`]).toBeDefined();
      expect(files[rules]).toContain("memory_context");
      expect(files[rules]).toContain(`${skill}/SKILL.md`);
      expect(tree(p.home)).toEqual({});

      const second = await install([harness, "--root", "memory"], p);
      expect(second.code, second.err).toBe(0);
      expect(second.out).not.toContain("created");
      expect(second.out).not.toContain("updated");
      expect(tree(p.dir)).toEqual(files);
    });

    it("keeps the file's other servers and keys, replaces its own entry on a changed flag, and backs the file up once", async () => {
      const p = await place();
      const path = join(p.dir, file);
      mkdirSync(join(path, ".."), { recursive: true });
      const other = { command: "other-server", args: ["--x"] };
      const holder: Record<string, unknown> = { theme: "dark" };
      let node = holder;
      for (const k of at.slice(0, -1)) {
        node[k] = {};
        node = node[k] as Record<string, unknown>;
      }
      node.other = other;
      const before = `${JSON.stringify(holder, null, 4)}\n`;
      writeFileSync(path, before);
      expect((await install([harness, "--no-skill", "--no-rules"], p)).code).toBe(0);
      expect(json(path).theme).toBe("dark");
      expect(entryAt(path, [...at.slice(0, -1), "other"])).toEqual(other);
      expect(readFileSync(backupPath(path, before), "utf8")).toBe(before);
      const once = readFileSync(path, "utf8");

      const changed = await install(
        [harness, "--no-skill", "--no-rules", "--as", "person:omar"],
        p,
      );
      expect(changed.code, changed.err).toBe(0);
      expect(changed.out).toContain("earlier engram entry replaced");
      const container = entryAt(path, at.slice(0, -1));
      expect(Object.keys(container).filter((k) => k === "engram")).toHaveLength(1);
      expect(wordsOf(entryAt(path, at))).toContain("person:omar");
      expect(entryAt(path, [...at.slice(0, -1), "other"])).toEqual(other);
      // One backup per content: the first file's, and the second's.
      expect(readFileSync(backupPath(path, once), "utf8")).toBe(once);
    });

    it.each([
      ["not JSON", "{ nope"],
      ["not an object", "[]"],
      ["of another shape", JSON.stringify(Object.fromEntries([[at[0], []]]))],
    ])("refuses a config file that is %s, writing nothing", async (_what, text) => {
      const p = await place();
      const path = join(p.dir, file);
      mkdirSync(join(path, ".."), { recursive: true });
      writeFileSync(path, text);
      const before = tree(p.dir);
      const r = await install([harness], p);
      expect(r.code).toBe(1);
      expect(r.err).toContain("nothing was written");
      // The entry to paste by hand is printed.
      expect(r.err).toContain('"engram"');
      expect(tree(p.dir)).toEqual(before);
    });

    it("refuses a config file that is a link, writing nothing through it", async (ctx) => {
      const p = await place();
      const elsewhere = join(await tempDir(), "real.json");
      writeFileSync(elsewhere, "{}");
      const path = join(p.dir, file);
      mkdirSync(join(path, ".."), { recursive: true });
      try {
        symlinkSync(elsewhere, path, "file");
      } catch {
        ctx.skip(); // Windows without the symlink privilege
      }
      const r = await install([harness], p);
      expect(r.code).toBe(1);
      expect(r.err).toContain("is a link");
      expect(readFileSync(elsewhere, "utf8")).toBe("{}");
    });

    it("--print writes nothing and prints the entry", async () => {
      const p = await place();
      const r = await install([harness, "--print"], p);
      expect(r.code, r.err).toBe(0);
      expect(r.out).toContain("nothing was written");
      expect(r.out).toContain('"engram"');
      expect(tree(p.dir)).toEqual({});
      expect(tree(p.home)).toEqual({});
    });
  },
);

describe("the user level", () => {
  it.each([
    ["cursor", ".cursor/mcp.json", ".cursor/skills/engram/SKILL.md"],
    ["gemini", ".gemini/settings.json", ".gemini/skills/engram/SKILL.md"],
    ["opencode", ".config/opencode/opencode.json", ".config/opencode/skills/engram/SKILL.md"],
    ["vscode", ".copilot/mcp-config.json", ".copilot/skills/engram/SKILL.md"],
    ["codex", ".codex/config.toml", ".agents/skills/engram/SKILL.md"],
  ])(
    "%s --user writes %s under the home and nothing in the project",
    async (harness, file, skill) => {
      const p = await place();
      const r = await install([harness, "--user"], p);
      expect(r.code, r.err).toBe(0);
      const home = tree(p.home);
      expect(home[file], JSON.stringify(Object.keys(home))).toBeDefined();
      expect(home[skill]).toBeDefined();
      expect(tree(p.dir)).toEqual({});
    },
  );

  it("claude-code --user prints the JSON for claude mcp add-json, no shell line, and installs the skill and rules under the home", async () => {
    const p = await place();
    const r = await install(["claude-code", "--user"], p);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("claude mcp add-json --scope user engram");
    // Only the JSON is printed: no line quoted for one shell (M3).
    expect(r.out).not.toMatch(/claude mcp add-json[^\n]*'\{/);
    expect(r.out).toContain('"mcpServers"');
    const home = tree(p.home);
    expect(Object.keys(home)).not.toContain(".claude.json");
    expect(home[".claude/skills/engram/SKILL.md"]).toBeDefined();
    expect(home[".claude/rules/engram.md"]).toContain(join(p.home, ".claude", "skills", "engram"));
  });

  it("claude-desktop merges only with --user, into its platform's config", async () => {
    const p = await place();
    const printed = await install(["claude-desktop"], p);
    expect(printed.code, printed.err).toBe(0);
    expect(printed.out).toContain("give --user");
    expect(tree(p.home)).toEqual({});
    expect(tree(p.dir)).toEqual({});
    const appdata = await tempDir();
    const r = await install(["claude-desktop", "--user"], p, { ...ENV, APPDATA: appdata });
    expect(r.code, r.err).toBe(0);
    const file = claudeDesktopConfig({
      home: p.home,
      env: { APPDATA: appdata },
      platform: process.platform,
    });
    expect(json(file).mcpServers.engram.args).toContain("person:dana");
    expect(r.out).toContain("upload the skill folder");
  });

  it("names Claude Desktop's config per platform", () => {
    const env = { APPDATA: "C:\\Users\\d\\AppData\\Roaming" };
    expect(claudeDesktopConfig({ home: "/h", env, platform: "win32" })).toBe(
      join("C:\\Users\\d\\AppData\\Roaming", "Claude", "claude_desktop_config.json"),
    );
    expect(claudeDesktopConfig({ home: "/h", env: {}, platform: "darwin" })).toBe(
      join("/h", "Library", "Application Support", "Claude", "claude_desktop_config.json"),
    );
    expect(claudeDesktopConfig({ home: "/h", env: {}, platform: "linux" })).toBe(
      join("/h", ".config", "Claude", "claude_desktop_config.json"),
    );
  });
});

describe("engram mcp install claude-code: the project server's approval", () => {
  it("adds engram to enabledMcpjsonServers in .claude/settings.local.json, once, keeping the rest", async () => {
    const p = await place();
    await mkdir(join(p.dir, ".claude"));
    const local = join(p.dir, ".claude", "settings.local.json");
    writeFileSync(
      local,
      JSON.stringify({ permissions: { allow: ["Bash(ls)"] }, enabledMcpjsonServers: ["x"] }),
    );
    expect((await install(["claude-code", "--no-skill", "--no-rules"], p)).code).toBe(0);
    expect(json(local)).toEqual({
      permissions: { allow: ["Bash(ls)"] },
      enabledMcpjsonServers: ["x", "engram"],
    });
    const now = tree(p.dir);
    await install(["claude-code", "--no-skill", "--no-rules"], p);
    expect(tree(p.dir)).toEqual(now);
  });

  it("leaves a server the person disabled as it is, and says so", async () => {
    const p = await place();
    await mkdir(join(p.dir, ".claude"));
    const local = join(p.dir, ".claude", "settings.local.json");
    const text = JSON.stringify({ disabledMcpjsonServers: ["engram"] });
    writeFileSync(local, text);
    const r = await install(["claude-code", "--no-skill"], p);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("disabledMcpjsonServers");
    expect(readFileSync(local, "utf8")).toBe(text);
  });
});

describe("engram mcp install codex: its own TOML table", () => {
  it("writes [mcp_servers.engram] into .codex/config.toml, marked, and a second run writes nothing", async () => {
    const p = await place();
    const r = await install(["codex", "--root", "memory"], p);
    expect(r.code, r.err).toBe(0);
    const file = join(p.dir, ".codex", "config.toml");
    const text = readFileSync(file, "utf8");
    expect(text).toContain("[mcp_servers.engram]");
    expect(text).toContain(TOML_MARKER);
    expect(r.out).toContain("trusted");
    const files = tree(p.dir);
    expect(files[".agents/skills/engram/SKILL.md"]).toBeDefined();
    expect(files["AGENTS.md"]).toContain(BLOCK_BEGIN);
    const again = await install(["codex", "--root", "memory"], p);
    expect(again.code).toBe(0);
    expect(tree(p.dir)).toEqual(files);
  });

  it("keeps every other table and comment, and rewrites only its own marked table on a changed flag", async () => {
    const p = await place();
    await mkdir(join(p.dir, ".codex"));
    const file = join(p.dir, ".codex", "config.toml");
    const user = [
      "# my settings",
      'model = "o5"',
      "",
      "[mcp_servers.other]",
      'command = "other"',
      'args = ["a",',
      '  "b ] }"]',
      "",
      "[profiles.x]",
      'note = """',
      "[mcp_servers.engram]",
      '"""',
      "",
    ].join("\n");
    writeFileSync(file, user);
    expect((await install(["codex", "--no-skill", "--no-rules"], p)).code).toBe(0);
    const once = readFileSync(file, "utf8");
    expect(once.startsWith(user.trimEnd())).toBe(true);
    const changed = await install(["codex", "--no-skill", "--no-rules", "--as", "person:omar"], p);
    expect(changed.code, changed.err).toBe(0);
    const twice = readFileSync(file, "utf8");
    expect(twice.startsWith(user.trimEnd())).toBe(true);
    // Its own table once, and the same words inside the person's multi-line string, untouched.
    expect(twice.split("[mcp_servers.engram]\n")).toHaveLength(3);
    expect(twice.split(TOML_MARKER)).toHaveLength(2);
    expect(twice).toContain('"person:omar"');
    expect(twice).not.toContain('"person:dana"');
    expect(readFileSync(backupPath(file, once), "utf8")).toBe(once);
  });

  it("refuses the fixture's unmarked [mcp_servers.engram], writing nothing and printing the table", async () => {
    const p = await place();
    await mkdir(join(p.dir, ".codex"));
    const fixture = readFileSync(join(REPO, "fixtures", "harness", "codex", "config.toml"), "utf8");
    writeFileSync(join(p.dir, ".codex", "config.toml"), fixture);
    const before = tree(p.dir);
    const r = await install(["codex"], p);
    expect(r.code).toBe(1);
    expect(r.err).toContain("did not write");
    expect(r.err).toContain("[mcp_servers.engram]");
    expect(tree(p.dir)).toEqual(before);
  });

  it.each([
    ["a dotted key", 'mcp_servers.engram.command = "x"\n'],
    ["a key under [mcp_servers]", '[mcp_servers]\nengram = { command = "x" }\n'],
    ["an inline mcp_servers", 'mcp_servers = { engram = { command = "x" } }\n'],
    ["a subtable alone", '[mcp_servers.engram.env]\nA = "b"\n'],
    ["a string that does not close", 'model = "o5\n'],
    ["an array left open", "a = [1,\n"],
    ["a line it cannot read", "this is not toml\n"],
  ])("refuses %s, writing nothing", async (_what, text) => {
    const p = await place();
    await mkdir(join(p.dir, ".codex"));
    writeFileSync(join(p.dir, ".codex", "config.toml"), text);
    const before = tree(p.dir);
    const r = await install(["codex"], p);
    expect(r.code).toBe(1);
    expect(r.err).toContain("nothing was written");
    expect(tree(p.dir)).toEqual(before);
  });

  it("writes TOML that Python's tomllib reads back as the entry", (ctx) => {
    const launch = {
      command: "C:\\Program Files\\nodejs\\node.exe",
      prefix: ["C:\\e\\main.ts"],
      note: undefined,
    };
    const argv = ["mcp", "--as", 'person:o"neil', "--root", "C:\\mem\\x\x7f"];
    const user = 'a = 1\n[t]\nb = """x\n"""\n';
    const { text } = mergeToml(user, codexTable(launch, argv), "config.toml");
    const py = spawnSync(
      "python",
      ["-I", "-c", "import json,sys,tomllib;print(json.dumps(tomllib.loads(sys.stdin.read())))"],
      { input: text, encoding: "utf8" },
    );
    if (py.error !== undefined || py.status !== 0) ctx.skip();
    const parsed = JSON.parse(py.stdout);
    expect(parsed.mcp_servers.engram).toEqual({
      command: launch.command,
      args: [...launch.prefix, ...argv],
    });
    expect(parsed.a).toBe(1);
    expect(parsed.t.b).toBe("x\n");
  });
});

describe("the skill folder and the instructions block", () => {
  it("refuses a skill folder named engram that the installer did not write", async () => {
    const p = await place();
    mkdirSync(join(p.dir, ".claude", "skills", "engram"), { recursive: true });
    writeFileSync(join(p.dir, ".claude", "skills", "engram", "SKILL.md"), "mine");
    const before = tree(p.dir);
    const r = await install(["claude-code"], p);
    expect(r.code).toBe(1);
    expect(r.err).toContain("did not write");
    expect(tree(p.dir)).toEqual(before);
  });

  it("removes a file an earlier run wrote that the skill no longer has, and rewrites a changed one", async () => {
    const p = await place();
    expect((await install(["claude-code", "--no-rules"], p)).code).toBe(0);
    const dir = join(p.dir, ".claude", "skills", "engram");
    const manifest = json(join(dir, SKILL_MANIFEST));
    manifest.files["references/old.md"] = "x";
    writeFileSync(join(dir, SKILL_MANIFEST), JSON.stringify(manifest));
    writeFileSync(join(dir, "references", "old.md"), "stale");
    writeFileSync(join(dir, "SKILL.md"), "edited");
    const r = await install(["claude-code", "--no-rules"], p);
    expect(r.code, r.err).toBe(0);
    const files = tree(dir);
    expect(files["references/old.md"]).toBeUndefined();
    expect(files["SKILL.md"]).toBe(readFileSync(join(SKILL_SOURCE, "SKILL.md"), "utf8"));
  });

  it("writes the block once at the end of AGENTS.md, rewrites only inside it, and keeps every other byte", async () => {
    const p = await place();
    const agents = join(p.dir, "AGENTS.md");
    const user = "# Project\r\n\r\nOur rules.\r\n";
    writeFileSync(agents, user);
    expect((await install(["codex", "--no-skill"], p)).code).toBe(0);
    const once = readFileSync(agents, "utf8");
    expect(once.startsWith("# Project\r\n\r\nOur rules.\r\n\r\n")).toBe(true);
    expect(once.split(BLOCK_BEGIN)).toHaveLength(2);
    // The person adds a line after the block; a rewrite keeps it.
    writeFileSync(agents, `${once}More rules.\r\n`);
    expect((await install(["codex"], p)).code).toBe(0);
    const twice = readFileSync(agents, "utf8");
    expect(twice.startsWith("# Project\r\n\r\nOur rules.\r\n\r\n")).toBe(true);
    expect(twice.endsWith(`${BLOCK_END}\r\nMore rules.\r\n`)).toBe(true);
    expect(twice).toContain(".agents/skills/engram/SKILL.md");
    expect(twice.split(BLOCK_BEGIN)).toHaveLength(2);
  });

  it("refuses an AGENTS.md whose block has no end, writing nothing", async () => {
    const p = await place();
    writeFileSync(join(p.dir, "AGENTS.md"), `${BLOCK_BEGIN}\nhalf\n`);
    const before = tree(p.dir);
    const r = await install(["codex"], p);
    expect(r.code).toBe(1);
    expect(tree(p.dir)).toEqual(before);
  });

  it("refuses a rules file of its name that it did not write", async () => {
    const p = await place();
    mkdirSync(join(p.dir, ".claude", "rules"), { recursive: true });
    writeFileSync(join(p.dir, ".claude", "rules", "engram.md"), "mine");
    const r = await install(["claude-code"], p);
    expect(r.code).toBe(1);
    expect(r.err).toContain("--no-rules");
  });

  it("--no-skill and --no-rules leave both out", async () => {
    const p = await place();
    expect((await install(["gemini", "--no-skill", "--no-rules"], p)).code).toBe(0);
    expect(Object.keys(tree(p.dir))).toEqual([".gemini/settings.json"]);
  });

  it("mergeBlock appends to an empty file and replaces a block in place", () => {
    expect(mergeBlock("", "x", "f")).toBe(`${BLOCK_BEGIN}\nx\n${BLOCK_END}\n`);
    const held = `a\n${BLOCK_BEGIN}\nold\n${BLOCK_END}\nb\n`;
    expect(mergeBlock(held, "new", "f")).toBe(`a\n${BLOCK_BEGIN}\nnew\n${BLOCK_END}\nb\n`);
  });
});

describe("the harnesses with no file the installer edits", () => {
  it("windsurf is devin: Devin Desktop's own MCP config, skills and an always-on rule", async () => {
    const p = await place();
    const r = await install(["windsurf"], p);
    expect(r.code, r.err).toBe(0);
    const files = tree(p.dir);
    expect(JSON.parse(files[".devin/mcp_config.json"] as string).mcpServers.engram.args).toContain(
      "person:dana",
    );
    expect(files[".agents/skills/engram/SKILL.md"]).toBeDefined();
    expect(files[".devin/rules/engram.md"]?.startsWith("---\ntrigger: always_on\n---\n")).toBe(
      true,
    );
    expect(Object.keys(files)).not.toContain("AGENTS.md");
    const again = await install(["devin"], p);
    expect(again.code).toBe(0);
    expect(tree(p.dir)).toEqual(files);
  });

  it("generic prints the standard mcpServers entry and puts the skill under .engram/skill", async () => {
    const p = await place();
    const r = await install(["generic"], p);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('"mcpServers"');
    const files = tree(p.dir);
    expect(files[".engram/skill/engram/SKILL.md"]).toBeDefined();
    expect(files["AGENTS.md"]).toContain(".engram/skill/engram/SKILL.md");
    expect((await install(["generic", "--user"], p)).code).toBe(2);
  });

  it("--print writes nothing for every harness", async () => {
    for (const harness of MCP_HARNESSES) {
      const p = await place();
      const r = await install(
        [harness, "--print", ...(harness === "generic" ? [] : ["--user"])],
        p,
      );
      expect(r.code, `${harness}: ${r.err}`).toBe(0);
      expect(tree(p.dir), harness).toEqual({});
      expect(tree(p.home), harness).toEqual({});
    }
  });
});

describe("the identity and the flags", () => {
  it("defaults to person:<OS user name>, and refuses without one", async () => {
    expect(defaultPrincipal({ USER: "Dana Smith" })).toBe("person:dana-smith");
    expect(defaultPrincipal({ USERNAME: "omar" })).toBe("person:omar");
    expect(defaultPrincipal({})).toBeUndefined();
    const p = await place();
    const r = await install(["gemini"], p, {});
    expect(r.code).toBe(2);
    expect(r.err).toContain("--as");
  });

  it("carries --as, --member and the workspace flags, paths absolute, and no --member it was not given", async () => {
    const p = await place();
    const r = await install(
      [
        "gemini",
        "--as",
        "agent:bot",
        "--level",
        "team",
        "--db",
        "log.db",
        "--supersede",
        "--no-skill",
        "--no-rules",
      ],
      p,
    );
    expect(r.code, r.err).toBe(0);
    const words = wordsOf(
      entryAt(join(p.dir, ".gemini", "settings.json"), ["mcpServers", "engram"]),
    );
    const mcp = words.indexOf("mcp");
    expect(words.slice(mcp)).toEqual([
      "mcp",
      "--as",
      "agent:bot",
      // In the order of engram mcp's own flags.
      "--db",
      join(p.dir, "log.db"),
      "--level",
      "team",
      "--supersede",
    ]);
  });

  it("writes a relative --audience-keys absolute, in the printed entry and the written one (card GV34)", async () => {
    const p = await place();
    const args = ["claude-code", "--no-skill", "--no-rules", "--db", "mem.db"];
    const keys = ["--audience-keys", join("held", "keys.json")];
    // A user install, launched from any folder: the review's own command.
    const printed = await install([...args, ...keys, "--user", "--print"], p);
    expect(printed.code, printed.err).toBe(0);
    expect(printed.out).toContain(JSON.stringify(join(p.dir, "held", "keys.json")));
    const written = await install([...args, ...keys], p);
    expect(written.code, written.err).toBe(0);
    const words = wordsOf(entryAt(join(p.dir, ".mcp.json"), ["mcpServers", "engram"]));
    expect(words[words.indexOf("--audience-keys") + 1]).toBe(join(p.dir, "held", "keys.json"));
  });

  it("every flag of engram mcp and engram hook that names a file is written absolute", () => {
    const base = join(REPO, "somewhere");
    for (const command of ["mcp", "mcp install", "hook", "hook install"] as const)
      for (const [flag, o] of Object.entries(OPTIONS[command])) {
        // The installers' own --project is resolved before an entry is made.
        if ((o as { control?: string }).control !== "file" || flag === "project") continue;
        expect(absolutePaths([`--${flag}`, "x.json"], base), `${command} --${flag}`).toEqual([
          `--${flag}`,
          join(base, "x.json"),
        ]);
      }
    // A URL stays one.
    for (const flag of ["--db", "--jwks"])
      expect(absolutePaths([flag, "https://issuer.example/jwks"], base)).toEqual([
        flag,
        "https://issuer.example/jwks",
      ]);
  });

  it("parses every flag of engram mcp it carries, and nothing of mcp's it does not", () => {
    const own = ["project", "user", "print", "no-skill", "no-rules", "hook", "json"];
    expect(Object.keys(OPTIONS["mcp install"]).sort()).toEqual([...CARRIED, ...own].sort());
    expect(CARRIED).not.toContain("http");
    expect(CARRIED).not.toContain("keys");
    expect(CARRIED).not.toContain("json");
  });

  it("gives a store folder its owner from a person actor, and refuses --root without one otherwise", async () => {
    const p = await place();
    const r = await install(["gemini", "--root", "memory", "--no-skill", "--no-rules"], p);
    expect(r.code, r.err).toBe(0);
    const words = wordsOf(
      entryAt(join(p.dir, ".gemini", "settings.json"), ["mcpServers", "engram"]),
    );
    expect(words.slice(-2)).toEqual(["--owner", "dana"]);
    const bot = await install(["gemini", "--as", "agent:bot", "--root", "memory"], await place());
    expect(bot.code).toBe(2);
    expect(bot.err).toContain("--owner");
  });

  it("refuses an unknown harness, and --hook where there is no hook", async () => {
    const p = await place();
    expect((await install(["notepad"], p)).code).toBe(2);
    const r = await install(["cursor", "--hook"], p);
    expect(r.code).toBe(2);
    expect(r.err).toContain("--hook");
  });

  it("--json prints the report as JSON", async () => {
    const p = await place();
    const r = await install(["cursor", "--json", "--no-skill"], p);
    expect(r.code, r.err).toBe(0);
    const report = JSON.parse(r.out);
    expect(report.actor).toBe("person:dana");
    expect(report.changes.map((c: { role: string }) => c.role).sort()).toEqual([
      "rules",
      "server entry",
    ]);
  });
});

describe("--hook", () => {
  it.each([
    ["claude-code", ".claude/settings.json"],
    ["codex", ".codex/hooks.json"],
  ])("%s --hook also installs the hook through the hook installer", async (harness, file) => {
    const p = await place();
    await mkdir(join(p.dir, "memory"));
    const r = await install([harness, "--hook", "--root", "memory", "--no-skill", "--no-rules"], p);
    expect(r.code, r.err).toBe(0);
    const hooks = json(join(p.dir, file)).hooks.PreToolUse;
    expect(hooks).toHaveLength(1);
    // The hook's own words: `hook <harness>`, the actor, and the store root, absolute.
    const handler = hooks[0].hooks[0];
    const words = (
      Array.isArray(handler.args) ? handler.args.join(" ") : (handler.command as string)
    ).replaceAll("'", "");
    expect(words).toContain(`hook ${harness} --root ${join(p.dir, "memory")}`);
    expect(words).toContain("--as person:dana");
    expect(handler.onFailure).toBe("block");
    const now = tree(p.dir);
    expect(
      (await install([harness, "--hook", "--root", "memory", "--no-skill", "--no-rules"], p)).code,
    ).toBe(0);
    expect(tree(p.dir)).toEqual(now);
  });
});

describe("installEngram, the core E8.20 calls", () => {
  it("prints nothing, returns the report, and writes nothing under print", async () => {
    const p = await place();
    const req: InstallRequest = {
      harness: "cursor",
      project: p.dir,
      user: false,
      print: true,
      skill: true,
      rules: true,
      argv: ["mcp", "--as", "person:dana"],
      launch: { command: "engram", prefix: [], note: undefined },
    };
    const report = installEngram(req, {
      home: p.home,
      cwd: p.dir,
      env: {},
      platform: process.platform,
    });
    expect(report.printed).toBe(true);
    expect(report.configFile).toBe(join(p.dir, ".cursor", "mcp.json"));
    expect(report.changes.every((c) => c.action === "created")).toBe(true);
    expect(JSON.parse(report.snippet)).toEqual({
      mcpServers: {
        engram: { type: "stdio", command: "engram", args: ["mcp", "--as", "person:dana"] },
      },
    });
    expect(tree(p.dir)).toEqual({});
  });

  it("copies the fixture project's .mcp.json shape for claude-code", async () => {
    const p = await place();
    await cp(
      join(REPO, "fixtures", "harness", "claude-code", ".mcp.json"),
      join(p.dir, ".mcp.json"),
    );
    const r = await install(["claude-code", "--as", "person:dana", "--no-skill", "--no-rules"], p);
    expect(r.code, r.err).toBe(0);
    // Its own entry, by name, replaced in place: still one server.
    expect(Object.keys(json(join(p.dir, ".mcp.json")).mcpServers)).toEqual(["engram"]);
  });
});
