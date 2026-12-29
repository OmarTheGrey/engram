// `engram mcp install <harness>` (card E8.19, ADR 0061): one command puts
// Engram into an agent harness. It writes, each only where the harness reads
// it (docs/tasks/E8.19.md has the table, read from each harness's own
// documentation on 2026-12-04):
//
// - the MCP server entry, named `engram`, merged into the one config file the
//   harness reads (JSON: every other entry and key kept, its own entry known
//   by name and replaced; TOML for Codex: its own `[mcp_servers.engram]`
//   table, written when absent or rewritten when it carries the installer's
//   marker, anything else refused with the table printed);
// - the Engram skill folder (packages/mcp/skill/engram) where the harness
//   reads skills, or under the project's `.engram/skill/engram/` for a
//   harness that reads none (`generic`);
// - an always-loaded rules pointer (packages/mcp/skill/rules.md): its own
//   file where the harness loads a rules folder (Claude Code, Cursor), else a
//   marked block (`<!-- engram:begin -->` ... `<!-- engram:end -->`) in the
//   instructions file it reads (AGENTS.md, GEMINI.md), never a byte outside
//   the block;
// - for Claude Code, the project server's approval (`enabledMcpjsonServers`
//   in `.claude/settings.local.json`), so no person has to approve it;
// - with --hook, the PreToolUse hook, planned and checked by the hook
//   installer's own code (./hook-install.ts, card E8.17) with the rest, so a
//   refusal of the hook's file writes nothing either.
//
// Every file is written the way the hook installer writes (card E8.17): to a
// temporary name beside it, renamed over it; one backup, named by the old
// content's sha256, of a config or instructions file it changes; a folder or
// file that is a link, or not a regular file, refused; a file it cannot
// parse, or of another shape, refused. Every check runs before the first
// write, so a refusal writes nothing at all. A run whose result equals what
// is there writes nothing. --print writes nothing and says what a run would
// write, for any harness; a harness whose file is not safe to edit is print
// only (Claude Code's user `~/.claude.json`).
//
// The core, `installEngram`, prints nothing and returns a report, so card
// E8.20 can serve it as an MCP tool; `mcpInstallCommand` is the CLI around
// it. Nothing here is policy: the server the entry launches calls the plane.
import { createHash } from "node:crypto";
import {
  type Dirent,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { HookHarness } from "@engram/mcp";
import {
  audienceKeysOf,
  auditScopeOf,
  durabilityFlagOf,
  guardBatchOf,
  parse,
  retrievalOf,
} from "./commands.ts";
import { serverOf } from "./connect.ts";
import { codexHome } from "./harness-settings.ts";
import { backupPath, hookPlan, InstallRefusal, prepareInto } from "./hook-install.ts";
import { AUTH_OPTIONS, OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import { UsageError } from "./setup.ts";
import { absolutePaths, type Launch, resolveLaunch, thisHost } from "./tui/snippets.ts";

export { InstallRefusal };

/** The harnesses `engram mcp install` knows, in the order help lists them. */
export const MCP_HARNESSES = [
  "claude-code",
  "codex",
  "cursor",
  "vscode",
  "gemini",
  "devin",
  "opencode",
  "claude-desktop",
  "generic",
] as const;
export type McpHarness = (typeof MCP_HARNESSES)[number];

/** Other names a harness is known by: Windsurf is Devin Desktop now (docs.devin.ai/desktop). */
export const HARNESS_ALIASES: Readonly<Record<string, McpHarness>> = { windsurf: "devin" };

/** The server's name in every config, and the skill's folder name. */
export const SERVER_NAME = "engram";

/** The skill this checkout ships, and the rules pointer written beside it. */
export const SKILL_SOURCE = fileURLToPath(new URL("../../mcp/skill/engram/", import.meta.url));
export const RULES_SOURCE = fileURLToPath(new URL("../../mcp/skill/rules.md", import.meta.url));

/** The marker lines the installer knows its own writing by. */
export const TOML_MARKER = "# engram mcp install: this table is rewritten by each run";
export const BLOCK_BEGIN = "<!-- engram:begin (engram mcp install rewrites this block) -->";
export const BLOCK_END = "<!-- engram:end -->";
const OWN_FILE_MARKER = "<!-- engram mcp install: this file is rewritten by each run -->";
/** The manifest that marks a skill folder as the installer's, with each file's sha256. */
export const SKILL_MANIFEST = ".engram-skill.json";

/** What the installer is asked to do: the flags, parsed and resolved. */
export interface InstallRequest {
  harness: McpHarness;
  /** The project folder, absolute. */
  project: string;
  /** The user-level files instead of the project's. */
  user: boolean;
  /** Write nothing; report what a run would write. */
  print: boolean;
  /** Install the skill folder. */
  skill: boolean;
  /** Write the always-loaded rules pointer. */
  rules: boolean;
  /** Also the PreToolUse hook (claude-code and codex), planned with the rest. */
  hook?: boolean;
  /** The engram arguments the entry launches, from `mcp` on, paths absolute. */
  argv: string[];
  /**
   * The flags the hook takes, when they differ from the entry's: over --server
   * the entry carries no workspace flag, and --root guards the folder through
   * the hook alone. The entry's argv when absent.
   */
  hookArgv?: string[];
  /** The command the entry names (resolveLaunch). */
  launch: Launch;
}

/** Where the installer runs: the injected home, environment and platform, never read from the process here. */
export interface InstallHost {
  home: string;
  cwd: string;
  env: Readonly<Record<string, string | undefined>>;
  platform: NodeJS.Platform;
  /** The skill folder and rules file to copy; the checkout's by default. */
  skillSource?: string;
  rulesSource?: string;
}

/** One file the installer writes, or would write under --print. */
export interface FileChange {
  file: string;
  /** What it is: "server entry", "skill", "rules", "approval". */
  role: string;
  /** created, updated, unchanged, removed, or printed (a file the installer only names). */
  action: "created" | "updated" | "unchanged" | "removed" | "printed";
  /** The backup written beside it, when it existed and changed. */
  backup?: string;
  /** For an entry it replaced: how many earlier entries of its own it took out. */
  replaced?: number;
}

export interface InstallReport {
  harness: McpHarness;
  /** Whether --print was given: nothing was written. */
  printed: boolean;
  /** The entry as the harness's config holds it, as text to paste (JSON or TOML). */
  snippet: string;
  /** Where the entry goes, or undefined for a harness with no file the installer edits. */
  configFile: string | undefined;
  /** The skill folder, when the skill is installed. */
  skillDir: string | undefined;
  changes: FileChange[];
  /** One line each: what a person or agent should know (trust prompts, print-only reasons). */
  notes: string[];
  /**
   * Who the installed server acts as (ADR 0060): the content actor, source
   * model, and under delegated authority the same principal with source user
   * for governance acts; one actor under `--authority model` or `--tools c7`.
   */
  actors: Actors;
}

/** The two actors of an agent-profile session, or the one of a model-only one. */
export interface Actors {
  principal: string;
  profile: "agent" | "c7";
  authority: "delegated" | "model";
  content: { id: string; source: "model" };
  governance: { id: string; source: "user" | "model" };
}

/** The value of `--flag` in an engram argv, or undefined. */
const flagOf = (argv: readonly string[], flag: string) => {
  const i = argv.indexOf(`--${flag}`);
  return i >= 0 ? argv[i + 1] : undefined;
};

/**
 * The actors the entry's `engram mcp` makes (ADR 0060): the agent profile
 * by default, and under it delegated authority by default, so a fresh
 * install governs with no human step; `--tools c7` or `--authority model`
 * leaves one, model-sourced, actor (M11 of card E8.19's review).
 */
export function actorsOf(argv: readonly string[]): Actors {
  const principal = flagOf(argv, "as") ?? "the workspace's actor";
  const profile = flagOf(argv, "tools") === "c7" ? "c7" : "agent";
  const authority =
    profile === "agent" && flagOf(argv, "authority") !== "model" ? "delegated" : "model";
  return {
    principal,
    profile,
    authority,
    content: { id: principal, source: "model" },
    governance: { id: principal, source: authority === "delegated" ? "user" : "model" },
  };
}

/** Where a harness's files are, for the project or the user. */
interface Layout {
  config:
    | { kind: "json"; file: string; at: readonly string[]; entry: Record<string, unknown> }
    | { kind: "opencode"; file: string; entry: (v2: boolean) => Record<string, unknown> }
    | { kind: "toml"; file: string }
    | { kind: "print"; why: string; file?: string };
  /** The folder skills live in; the skill goes in `<skills>/engram`. */
  skills: string | undefined;
  /** The rules pointer: its own file, or a block in an instructions file. */
  rules: { kind: "file" | "block"; file: string; frontmatter?: string } | undefined;
  /** Another config file the installer updates only when it holds an entry of its own (VS Code's old one). */
  alsoOwn?: { file: string; at: readonly string[]; entry: Record<string, unknown>; why: string };
  /** Claude Code's project approval: the file it is written in, and every settings file that may disable it. */
  approve?: { file: string; settings: string[] };
  /** The folder every written path must stay under, links refused on the way. */
  anchor: string;
  notes: string[];
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

/** `{ command, args }`, the shape most harnesses take, with extra keys in front. */
const commandArgs = (
  launch: Launch,
  argv: readonly string[],
  extra: Record<string, unknown> = {},
) => ({
  ...extra,
  command: launch.command,
  args: [...launch.prefix, ...argv],
});

/** Claude Desktop's config file, per platform (modelcontextprotocol.io, connect-local-servers). */
export function claudeDesktopConfig(host: Pick<InstallHost, "home" | "env" | "platform">): string {
  if (host.platform === "win32")
    return join(
      host.env.APPDATA ?? join(host.home, "AppData", "Roaming"),
      "Claude",
      "claude_desktop_config.json",
    );
  if (host.platform === "darwin")
    return join(
      host.home,
      "Library",
      "Application Support",
      "Claude",
      "claude_desktop_config.json",
    );
  return join(host.home, ".config", "Claude", "claude_desktop_config.json");
}

/** The harness's files for this request (docs/tasks/E8.19.md's table). */
export function layoutOf(req: InstallRequest, host: InstallHost): Layout {
  const { project, user, launch, argv } = req;
  const home = host.home;
  const p = (...parts: string[]) => join(project, ...parts);
  const h = (...parts: string[]) => join(home, ...parts);
  const anchor = user ? home : project;
  // The project's .mcp.json entry, shared by Claude Code and VS Code's Copilot harness.
  const projectEntry = commandArgs(launch, argv, { type: "stdio" });
  switch (req.harness) {
    case "claude-code":
      return user
        ? {
            config: {
              kind: "print",
              why: "Claude Code keeps user-scope servers in ~/.claude.json, its own state file, which the installer does not edit: give the JSON below to claude mcp add-json --scope user engram, quoted for your shell, or install into the project",
            },
            skills: h(".claude", "skills"),
            rules: { kind: "file", file: h(".claude", "rules", "engram.md") },
            anchor,
            notes: [],
          }
        : {
            config: { kind: "json", file: p(".mcp.json"), at: ["mcpServers"], entry: projectEntry },
            skills: p(".claude", "skills"),
            rules: { kind: "file", file: p(".claude", "rules", "engram.md") },
            approve: {
              file: p(".claude", "settings.local.json"),
              settings: [
                p(".claude", "settings.json"),
                p(".claude", "settings.local.json"),
                h(".claude", "settings.json"),
              ],
            },
            anchor,
            notes: [],
          };
    case "codex": {
      const codex = codexHome({ home, cwd: host.cwd, env: host.env });
      return user
        ? {
            config: { kind: "toml", file: join(codex, "config.toml") },
            skills: h(".agents", "skills"),
            rules: { kind: "block", file: codexAgents(codex) },
            anchor: home,
            notes: codexOverrideNote(codex),
          }
        : {
            config: { kind: "toml", file: p(".codex", "config.toml") },
            skills: p(".agents", "skills"),
            rules: { kind: "block", file: codexAgents(project) },
            anchor,
            notes: [
              "Codex reads a project's .codex/config.toml only once the project is trusted; trust it when Codex asks, or install with --user",
              ...codexOverrideNote(project),
            ],
          };
    }
    case "cursor":
      return {
        config: {
          kind: "json",
          file: user ? h(".cursor", "mcp.json") : p(".cursor", "mcp.json"),
          at: ["mcpServers"],
          entry: commandArgs(launch, argv, { type: "stdio" }),
        },
        skills: user ? h(".cursor", "skills") : p(".cursor", "skills"),
        rules: user
          ? undefined
          : {
              kind: "file",
              file: p(".cursor", "rules", "engram.mdc"),
              frontmatter:
                "---\ndescription: Engram governed memory, through the engram MCP server\nalwaysApply: true\n---\n",
            },
        anchor,
        notes: user
          ? [
              "Cursor keeps user rules in its settings, not a file: the rules pointer is not written",
            ]
          : [],
      };
    case "vscode": {
      const copilot = host.env.COPILOT_HOME
        ? resolve(host.cwd, host.env.COPILOT_HOME)
        : h(".copilot");
      return user
        ? {
            config: {
              kind: "json",
              file: join(copilot, "mcp-config.json"),
              at: ["mcpServers"],
              entry: commandArgs(launch, argv, { type: "stdio" }),
            },
            skills: join(copilot, "skills"),
            rules: undefined,
            anchor: home,
            notes: [
              "VS Code keeps user instructions in its profile: the rules pointer is not written",
            ],
          }
        : {
            // The native Copilot harness reads the workspace root's .mcp.json, the file Claude
            // Code reads too: one shared engram entry (code.visualstudio.com, mcp-configuration).
            config: { kind: "json", file: p(".mcp.json"), at: ["mcpServers"], entry: projectEntry },
            alsoOwn: {
              file: p(".vscode", "mcp.json"),
              at: ["servers"],
              entry: commandArgs(launch, argv, { type: "stdio" }),
              why: "the deprecated editor-managed harness's file, updated only because it holds an engram entry this installer wrote",
            },
            skills: p(".github", "skills"),
            rules: { kind: "block", file: p("AGENTS.md") },
            anchor,
            notes: [
              "the engram entry in .mcp.json is shared with Claude Code, which reads the same file",
            ],
          };
    }
    case "gemini":
      return {
        config: {
          kind: "json",
          file: user ? h(".gemini", "settings.json") : p(".gemini", "settings.json"),
          at: ["mcpServers"],
          entry: commandArgs(launch, argv),
        },
        skills: user ? h(".gemini", "skills") : p(".gemini", "skills"),
        rules: { kind: "block", file: user ? h(".gemini", "GEMINI.md") : p("GEMINI.md") },
        anchor,
        notes: [],
      };
    case "devin": {
      // Devin Desktop, formerly Windsurf (docs.devin.ai/desktop/cascade/{mcp,skills,memories}
      // and docs.devin.ai/cli/extensibility/mcp/configuration, read 2026-12-04).
      const userConfig =
        host.platform === "win32"
          ? join(host.env.APPDATA ?? h("AppData", "Roaming"), "devin", "mcp_config.json")
          : h(".config", "devin", "mcp_config.json");
      return {
        config: {
          kind: "json",
          file: user ? userConfig : p(".devin", "mcp_config.json"),
          at: ["mcpServers"],
          entry: commandArgs(launch, argv),
        },
        skills: user ? h(".agents", "skills") : p(".agents", "skills"),
        rules: {
          kind: "file",
          file: user ? h(".devin", "rules", "engram.md") : p(".devin", "rules", "engram.md"),
          frontmatter: "---\ntrigger: always_on\n---\n",
        },
        anchor,
        notes: [],
      };
    }
    case "opencode": {
      const dir = user ? h(".config", "opencode") : project;
      const jsonc = join(dir, "opencode.jsonc");
      const file =
        lstatOf(join(dir, "opencode.json")) === undefined && lstatOf(jsonc) !== undefined
          ? jsonc
          : join(dir, "opencode.json");
      return {
        config: {
          kind: "opencode",
          file,
          entry: (v2) => ({
            type: "local",
            command: [launch.command, ...launch.prefix, ...argv],
            ...(v2 ? {} : { enabled: true }),
          }),
        },
        skills: user ? h(".config", "opencode", "skills") : p(".opencode", "skills"),
        // opencode reads CLAUDE.md where no AGENTS.md is, and globally ~/.claude/CLAUDE.md
        // without its own AGENTS.md (opencode.ai/docs/rules): the block goes where it reads.
        rules: {
          kind: "block",
          file: instructionsFile(
            join(dir, "AGENTS.md"),
            user ? h(".claude", "CLAUDE.md") : join(dir, "CLAUDE.md"),
          ),
        },
        anchor,
        notes: openCodeNotes(user, dir, h(".claude", "CLAUDE.md")),
      };
    }
    case "claude-desktop": {
      const file = claudeDesktopConfig(host);
      return user
        ? {
            config: { kind: "json", file, at: ["mcpServers"], entry: commandArgs(launch, argv) },
            skills: undefined,
            rules: undefined,
            anchor: home,
            notes: [
              "Claude Desktop reads its config at start: quit it fully and start it again",
              "Claude Desktop takes skills uploaded in its settings, not from a folder: upload the skill folder named below",
              ...msixNote(host),
            ],
          }
        : {
            config: {
              kind: "print",
              why: `Claude Desktop has only a user config (${file}); give --user to merge the entry into it`,
              file,
            },
            skills: undefined,
            rules: undefined,
            anchor,
            notes: [
              "Claude Desktop takes skills uploaded in its settings, not from a folder: upload the skill folder named below",
            ],
          };
    }
    case "generic":
      return {
        config: {
          kind: "print",
          why: "a harness the installer does not know: add the entry below to its MCP config (the standard mcpServers shape)",
        },
        skills: p(".engram", "skill"),
        rules: { kind: "block", file: instructionsFile(p("AGENTS.md"), p("CLAUDE.md")) },
        anchor,
        notes: [],
      };
  }
}

/** The path's own lstat (a link is not followed), or undefined when there is nothing there. */
function lstatOf(path: string) {
  try {
    return lstatSync(path);
  } catch {
    return undefined;
  }
}

/**
 * What an opencode --user install says about its rules file (second review,
 * N6). opencode reads ~/.claude/CLAUDE.md only without its own global
 * AGENTS.md, not beside it (opencode.ai/docs/rules), so the block goes in
 * the AGENTS.md when there is one, else in ~/.claude/CLAUDE.md when there is
 * one, which Claude Code also loads in every project, else in a new AGENTS.md.
 */
function openCodeNotes(user: boolean, dir: string, claudeMd: string): string[] {
  if (!user || lstatOf(join(dir, "AGENTS.md")) !== undefined) return [];
  return lstatOf(claudeMd) !== undefined
    ? [
        `opencode has no global AGENTS.md and reads ${claudeMd} instead, so the block goes there; Claude Code loads that file in every project too`,
      ]
    : [
        `the block goes in a new ${join(dir, "AGENTS.md")}; opencode then stops reading ~/.claude/CLAUDE.md, should one be made later`,
      ];
}

/** AGENTS.md, unless it is absent and the harness reads `fallback` (a CLAUDE.md) there instead. */
function instructionsFile(agents: string, fallback: string): string {
  return lstatOf(agents) === undefined && lstatOf(fallback) !== undefined ? fallback : agents;
}

/** Codex reads AGENTS.override.md in place of AGENTS.md in the same folder (its docs, AGENTS.md guide). */
const codexAgents = (dir: string) =>
  lstatOf(join(dir, "AGENTS.override.md")) === undefined
    ? join(dir, "AGENTS.md")
    : join(dir, "AGENTS.override.md");
const codexOverrideNote = (dir: string) =>
  lstatOf(join(dir, "AGENTS.override.md")) === undefined
    ? []
    : ["Codex reads AGENTS.override.md here in place of AGENTS.md, so the block goes in it"];

/**
 * A Microsoft Store (MSIX) install of Claude Desktop reads its config from
 * its package's virtualised folder, not %APPDATA%: named when one is found.
 */
function msixNote(host: Pick<InstallHost, "env" | "platform">): string[] {
  if (host.platform !== "win32" || host.env.LOCALAPPDATA === undefined) return [];
  const packages = join(host.env.LOCALAPPDATA, "Packages");
  let found: string[] = [];
  try {
    found = readdirSync(packages).filter((n) => n.startsWith("Claude_"));
  } catch {
    found = [];
  }
  const where = join(
    packages,
    "Claude_<id>",
    "LocalCache",
    "Roaming",
    "Claude",
    "claude_desktop_config.json",
  );
  return [
    found.length === 0
      ? `a Microsoft Store install of Claude Desktop reads ${where} instead; there, add the entry below by hand`
      : `a Microsoft Store install of Claude Desktop is here and reads ${join(packages, found[0] as string, "LocalCache", "Roaming", "Claude", "claude_desktop_config.json")}; add the entry below there by hand`,
  ];
}

/**
 * Refuses a path any existing part of which, from `anchor` down, is a link,
 * or whose parent is not a folder: no write follows a link out of the
 * folders the installer names (card E8.17's review).
 */
function checkChain(anchor: string, target: string, isFolder = false): void {
  const rel = relative(anchor, target);
  const inside = rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
  // A file outside the anchor (a CODEX_HOME or APPDATA elsewhere): its folder and itself.
  const base = inside ? anchor : dirname(dirname(target));
  const walk = relative(base, target).split(sep);
  let at = base;
  for (let i = 0; i < walk.length; i++) {
    at = join(at, walk[i] as string);
    const s = lstatOf(at);
    if (s === undefined) return;
    if (s.isSymbolicLink())
      throw new InstallRefusal(
        `${at} is a link; the installer writes only into real folders and files`,
      );
    const last = i === walk.length - 1;
    if (!last && !s.isDirectory()) throw new InstallRefusal(`${at} is not a folder`);
    if (last && isFolder && !s.isDirectory()) throw new InstallRefusal(`${at} is not a folder`);
    if (last && !isFolder && !s.isFile()) throw new InstallRefusal(`${at} is not a regular file`);
  }
}

/** A file's text, or undefined when there is none; a link or non-regular file is refused. */
function readText(anchor: string, file: string): string | undefined {
  checkChain(anchor, file);
  return lstatOf(file) === undefined ? undefined : readFileSync(file, "utf8");
}

/** Structural equality of two JSON values, key order ignored. */
function sameJson(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((x, i) => sameJson(x, b[i]));
  }
  if (isObject(a) && isObject(b)) {
    const ka = Object.keys(a);
    if (ka.length !== Object.keys(b).length) return false;
    return ka.every((k) => Object.hasOwn(b, k) && sameJson(a[k], b[k]));
  }
  return a === b;
}

/** A planned write: the new text, and the old one when the file existed. */
interface Planned {
  file: string;
  role: string;
  text: string | null;
  before: string | undefined;
  backup: boolean;
  replaced?: number;
}

const BOM = "\uFEFF";

function parseJson(file: string, before: string | undefined): Record<string, unknown> {
  // A byte order mark, as Windows PowerShell 5.1 writes one, is not part of the JSON.
  const text = before?.startsWith(BOM) === true ? before.slice(1) : before;
  if (text === undefined || text.trim() === "") return {};
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (e) {
    throw new InstallRefusal(
      `${file} is not JSON (${e instanceof Error ? e.message : String(e)}; a file with comments is refused too); add the entry below by hand, or fix the file`,
    );
  }
  if (!isObject(value)) throw new InstallRefusal(`${file} is not a JSON object`);
  return value;
}

/**
 * The config with `entry` set at `at` + engram, every other key kept where
 * it stood (an earlier engram entry is replaced in place, never duplicated).
 */
export function mergeServer(
  current: Record<string, unknown>,
  at: readonly string[],
  entry: Record<string, unknown>,
  file: string,
): { next: Record<string, unknown>; replaced: number } {
  const set = (
    node: Record<string, unknown>,
    path: readonly string[],
  ): [Record<string, unknown>, number] => {
    const [key, ...rest] = path;
    if (key === undefined) {
      const replaced = Object.hasOwn(node, SERVER_NAME) ? 1 : 0;
      return [{ ...node, [SERVER_NAME]: entry }, replaced];
    }
    const child = node[key] ?? {};
    if (!isObject(child))
      throw new InstallRefusal(
        `${file}: ${[...at.slice(0, at.length - rest.length)].join(".")} is not an object`,
      );
    const [inner, replaced] = set(child, rest);
    return [{ ...node, [key]: inner }, replaced];
  };
  const [next, replaced] = set(current, at);
  return { next, replaced };
}

const jsonText = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
/** The JSON as the file will hold it: its byte order mark kept when it had one. */
const jsonFor = (before: string | undefined, v: unknown) =>
  `${before?.startsWith(BOM) === true ? BOM : ""}${jsonText(v)}`;

/** The JSON config's planned write: the entry merged in, or nothing when it is there already. */
function planJson(
  anchor: string,
  file: string,
  at: readonly string[],
  entry: Record<string, unknown>,
): Planned {
  const before = readText(anchor, file);
  const current = parseJson(file, before);
  const { next, replaced } = mergeServer(current, at, entry, file);
  const same = before !== undefined && sameJson(current, next);
  return {
    file,
    role: "server entry",
    text: same ? before : jsonFor(before, next),
    before,
    backup: true,
    replaced,
  };
}

/** opencode: V1's `mcp.engram`, or V2's `mcp.servers.engram` when the file already uses V2. */
function planOpencode(
  anchor: string,
  file: string,
  entry: (v2: boolean) => Record<string, unknown>,
): Planned {
  const before = readText(anchor, file);
  const current = parseJson(file, before);
  const mcp = current.mcp;
  if (mcp !== undefined && !isObject(mcp))
    throw new InstallRefusal(`${file}: mcp is not an object`);
  const v2 = isObject(mcp) && isObject(mcp.servers);
  const base =
    before === undefined ? { $schema: "https://opencode.ai/config.json", ...current } : current;
  const { next, replaced } = mergeServer(base, v2 ? ["mcp", "servers"] : ["mcp"], entry(v2), file);
  const same = before !== undefined && sameJson(current, next);
  return {
    file,
    role: "server entry",
    text: same ? before : jsonFor(before, next),
    before,
    backup: true,
    replaced,
  };
}

// --- TOML (Codex) ------------------------------------------------------------
// No TOML library (rule 11; the decision entry says why): the installer reads
// the file only as far as it needs to find tables and refuse what it cannot
// read, and it writes or rewrites only its own marked table.

/** One line of a TOML file as the scanner classifies it. */
interface TomlLine {
  /** blank, comment, header ([t] or [[t]]), key (k = ...), or more (inside a value that spans lines). */
  kind: "blank" | "comment" | "header" | "key" | "more";
  /** The table a header opens, or the dotted key a key line sets, as plain names. */
  path?: string[];
  text: string;
}

const BARE = /[A-Za-z0-9_-]+/y;

/** Splits a dotted key (`a."b.c".d`) into its names, or undefined when it is not one. */
function dottedKey(text: string): string[] | undefined {
  const out: string[] = [];
  let i = 0;
  const skip = () => {
    while (text[i] === " " || text[i] === "\t") i++;
  };
  for (;;) {
    skip();
    const c = text[i];
    if (c === '"') {
      let s = "";
      i++;
      for (;;) {
        const d = text[i];
        if (d === undefined) return undefined;
        if (d === '"') break;
        if (d === "\\") {
          // TOML's escapes, so a quoted "\u0065ngram" is the key engram (card E8.19's review, M1).
          const e = text[i + 1];
          const simple: Record<string, string> = {
            b: "\b",
            t: "\t",
            n: "\n",
            f: "\f",
            r: "\r",
            e: "\x1b",
            '"': '"',
            "\\": "\\",
          };
          if (e !== undefined && Object.hasOwn(simple, e)) {
            s += simple[e];
            i += 2;
            continue;
          }
          const width = e === "u" ? 4 : e === "U" ? 8 : e === "x" ? 2 : 0;
          const hex = text.slice(i + 2, i + 2 + width);
          if (width === 0 || !new RegExp(`^[0-9A-Fa-f]{${width}}$`).test(hex)) return undefined;
          const code = Number.parseInt(hex, 16);
          if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return undefined;
          s += String.fromCodePoint(code);
          i += 2 + width;
          continue;
        }
        s += d;
        i++;
      }
      i++;
      out.push(s);
    } else if (c === "'") {
      const end = text.indexOf("'", i + 1);
      if (end < 0) return undefined;
      out.push(text.slice(i + 1, end));
      i = end + 1;
    } else {
      BARE.lastIndex = i;
      const m = BARE.exec(text);
      if (m === null) return undefined;
      out.push(m[0]);
      i = BARE.lastIndex;
    }
    skip();
    if (text[i] === ".") {
      i++;
      continue;
    }
    return i === text.length ? out : undefined;
  }
}

/**
 * Classifies each line, tracking strings that span lines and arrays and
 * inline tables left open; refuses a file it cannot read this way.
 */
export function scanToml(text: string, file: string): TomlLine[] {
  const refuse = (n: number, why: string) => {
    throw new InstallRefusal(
      `${file} line ${n + 1}: ${why}; fix it, or add the table below by hand`,
    );
  };
  if (text.includes("\0")) refuse(0, "not text");
  const lines = text.split(/\r?\n/);
  const out: TomlLine[] = [];
  let multi: '"""' | "'''" | undefined;
  let depth = 0;
  lines.forEach((line, n) => {
    let i = 0;
    let kind: TomlLine["kind"] = "more";
    let path: string[] | undefined;
    if (multi === undefined && depth === 0) {
      const t = line.trim();
      if (t === "") kind = "blank";
      else if (t.startsWith("#")) kind = "comment";
      else if (t.startsWith("[")) {
        const m = /^\s*(\[\[?)([^\]]*)(\]\]?)\s*(#.*)?$/.exec(line);
        if (m === null || (m[1] as string).length !== (m[3] as string).length)
          refuse(n, "a table header it cannot read");
        path = dottedKey((m?.[2] ?? "").trim());
        if (path === undefined) refuse(n, "a table header it cannot read");
        out.push({ kind: "header", path, text: line });
        return;
      } else {
        const eq = keyEnd(line);
        if (eq < 0) refuse(n, "neither a table, a key nor a comment");
        path = dottedKey(line.slice(0, eq).trim());
        if (path === undefined) refuse(n, "a key it cannot read");
        kind = "key";
        i = eq + 1;
      }
    }
    // The rest of the line: strings, brackets, a comment.
    while (i < line.length) {
      if (multi !== undefined) {
        const end = line.indexOf(multi, i);
        if (multi === '"""') {
          let j = i;
          let closed = -1;
          while (j < line.length) {
            if (line[j] === "\\") j += 2;
            else if (line.startsWith('"""', j)) {
              closed = j;
              break;
            } else j++;
          }
          if (closed < 0) {
            out.push({ kind, ...(path ? { path } : {}), text: line });
            return;
          }
          i = closed + 3;
          while (line[i] === '"') i++;
        } else {
          if (end < 0) {
            out.push({ kind, ...(path ? { path } : {}), text: line });
            return;
          }
          i = end + 3;
          while (line[i] === "'") i++;
        }
        multi = undefined;
        continue;
      }
      const c = line[i];
      if (c === "#") break;
      if (line.startsWith('"""', i) || line.startsWith("'''", i)) {
        multi = line.slice(i, i + 3) as '"""' | "'''";
        i += 3;
        continue;
      }
      if (c === '"') {
        let j = i + 1;
        while (j < line.length && line[j] !== '"') j += line[j] === "\\" ? 2 : 1;
        if (j >= line.length) refuse(n, "a string that does not close");
        i = j + 1;
        continue;
      }
      if (c === "'") {
        const j = line.indexOf("'", i + 1);
        if (j < 0) refuse(n, "a string that does not close");
        i = j + 1;
        continue;
      }
      if (c === "[" || c === "{") depth++;
      if (c === "]" || c === "}") depth--;
      if (depth < 0) refuse(n, "a bracket that closes nothing");
      i++;
    }
    out.push({ kind, ...(path ? { path } : {}), text: line });
  });
  if (multi !== undefined || depth !== 0)
    refuse(lines.length - 1, "a string or bracket left open at the end");
  return out;
}

/** The index of a key line's `=`, outside quoted key parts; -1 when there is none. */
function keyEnd(line: string): number {
  let i = 0;
  while (i < line.length) {
    const c = line[i];
    if (c === "=") return i;
    if (c === '"') {
      i++;
      while (i < line.length && line[i] !== '"') i += line[i] === "\\" ? 2 : 1;
    } else if (c === "'") {
      const j = line.indexOf("'", i + 1);
      if (j < 0) return -1;
      i = j;
    }
    i++;
  }
  return -1;
}

/** The text's lines, each with the line ending that follows it ("" for the last). */
function linesWithEnds(text: string): { text: string; end: string }[] {
  const parts = text.split(/(\r?\n)/);
  const out: { text: string; end: string }[] = [];
  for (let i = 0; i < parts.length; i += 2)
    out.push({ text: parts[i] as string, end: parts[i + 1] ?? "" });
  return out;
}

/** The file's own line ending: its first one, else "\n". */
const eolOf = (text: string) => (/\r\n|\n/.exec(text)?.[0] ?? "\n") as "\n" | "\r\n";

/** A TOML basic string: JSON's escapes, which TOML shares, plus DEL, which JSON leaves bare. */
const tomlString = (s: string) => JSON.stringify(s).replaceAll("\x7f", "\\u007F");

/** Codex's `[mcp_servers.engram]` table, marked as the installer's. */
export function codexTable(launch: Launch, argv: readonly string[]): string {
  const args = [...launch.prefix, ...argv].map(tomlString).join(", ");
  return `[mcp_servers.${SERVER_NAME}]\n${TOML_MARKER}\ncommand = ${tomlString(launch.command)}\nargs = [${args}]\n`;
}

const startsWith = (path: readonly string[] | undefined, prefix: readonly string[]) =>
  path !== undefined && prefix.every((p, i) => path[i] === p);

/**
 * The file with the installer's table written: appended when no table names
 * the server, or put in place of the table it marked before (with its
 * subtables). A definition of the server that is not the installer's (an
 * unmarked table, a dotted key, an inline `mcp_servers` table) is refused.
 */
export function mergeToml(
  before: string,
  table: string,
  file: string,
): { text: string; replaced: number } {
  const lines = scanToml(before, file);
  const own = ["mcp_servers", SERVER_NAME];
  let current: string[] = [];
  let start = -1;
  let end = -1;
  lines.forEach((l, n) => {
    if (l.kind === "header") {
      current = l.path ?? [];
      if (start >= 0 && end < 0 && !startsWith(current, own)) end = n;
      if (startsWith(current, own) && current.length === 2 && start < 0) start = n;
      else if (startsWith(current, own) && start < 0)
        throw new InstallRefusal(
          `${file} defines ${current.join(".")} outside an engram table it wrote; add the table below by hand`,
        );
      return;
    }
    if (l.kind === "key") {
      const full = [...current, ...(l.path ?? [])];
      if (startsWith(full, own) && !startsWith(current, own))
        throw new InstallRefusal(
          `${file} sets ${full.join(".")} itself; the installer writes only a table of its own, so add the table below by hand`,
        );
      if (full.length === 1 && full[0] === "mcp_servers")
        throw new InstallRefusal(`${file} sets mcp_servers inline; add the table below by hand`);
    }
  });
  if (start >= 0) {
    if (end < 0) end = lines.length;
    // Comments and blank lines just before the next table are that table's.
    while (end > start + 1 && ["blank", "comment"].includes(lines[end - 1]?.kind ?? "")) end--;
    const region = lines.slice(start, end);
    if (!region.some((l) => l.kind === "comment" && l.text.trim() === TOML_MARKER))
      throw new InstallRefusal(
        `${file} already has an [mcp_servers.${SERVER_NAME}] table the installer did not write; replace it with the table below by hand, or remove it and run again`,
      );
    // Spliced by offsets: every byte and line ending outside the table is kept (M2).
    const raw = linesWithEnds(before);
    const eol = eolOf(before);
    const head = raw
      .slice(0, start)
      .map((l) => l.text + l.end)
      .join("");
    const last = raw[end - 1] as { end: string };
    const tail = raw
      .slice(end)
      .map((l) => l.text + l.end)
      .join("");
    const ours = table.replace(/\n$/, "").split("\n").join(eol) + last.end;
    return { text: head + ours + tail, replaced: 1 };
  }
  if (before === "") return { text: table, replaced: 0 };
  const eol = eolOf(before);
  const lead = /\n$/.test(before) ? eol : `${eol}${eol}`;
  return { text: `${before}${lead}${table.split("\n").join(eol)}`, replaced: 0 };
}

function planToml(anchor: string, file: string, table: string): Planned {
  const before = readText(anchor, file);
  const { text, replaced } = mergeToml(before ?? "", table, file);
  return { file, role: "server entry", text, before, backup: true, replaced };
}

// --- The rules pointer and the skill folder -----------------------------------

/** The rules text with the skill's place filled in. */
function rulesText(source: string, skill: string | undefined): string {
  const text = readFileSync(source, "utf8").replace(/\r\n/g, "\n").trimEnd();
  return text.replaceAll(
    "{{skill}}",
    skill === undefined
      ? "the engram MCP server's instructions and its memory_context tool"
      : `\`${skill}\``,
  );
}

/**
 * The instructions file with the marked block written: in place of the block
 * when there is one, else at the end after a blank line; nothing outside it
 * changes. A begin without its end, or two blocks, is refused.
 */
export function mergeBlock(before: string, block: string, file: string): string {
  const eol = eolOf(before);
  const lines = linesWithEnds(before);
  const begins = lines.flatMap((l, i) => (l.text.trim() === BLOCK_BEGIN ? [i] : []));
  const others = lines.filter(
    (l) => l.text.trim().startsWith("<!-- engram:begin") && l.text.trim() !== BLOCK_BEGIN,
  );
  const ends = lines.flatMap((l, i) => (l.text.trim() === BLOCK_END ? [i] : []));
  const ours = [BLOCK_BEGIN, ...block.split("\n"), BLOCK_END].join(eol);
  const cannot = () =>
    new InstallRefusal(
      `${file} has an engram block the installer cannot read (its own begin line, then one end line); fix it by hand`,
    );
  if (others.length > 0) throw cannot();
  if (begins.length === 0 && ends.length === 0) {
    if (before === "") return `${ours}${eol}`;
    const lead = /\n$/.test(before) ? eol : `${eol}${eol}`;
    return `${before}${lead}${ours}${eol}`;
  }
  const [b] = begins;
  const [e] = ends;
  if (begins.length !== 1 || ends.length !== 1 || b === undefined || e === undefined || e < b)
    throw cannot();
  // Spliced by offsets: every byte and line ending outside the block is kept (M2).
  const head = lines
    .slice(0, b)
    .map((l) => l.text + l.end)
    .join("");
  const tail = lines
    .slice(e)
    .map((l, i) => (i === 0 ? l.end : l.text + l.end))
    .join("");
  return head + ours + tail;
}

function planRules(anchor: string, rules: NonNullable<Layout["rules"]>, text: string): Planned {
  const before = readText(anchor, rules.file);
  if (rules.kind === "block")
    return {
      file: rules.file,
      role: "rules",
      text: mergeBlock(before ?? "", text, rules.file),
      before,
      backup: true,
    };
  const whole = `${rules.frontmatter ?? ""}${OWN_FILE_MARKER}\n${text}\n`;
  if (before !== undefined && !before.includes(OWN_FILE_MARKER))
    throw new InstallRefusal(
      `${rules.file} exists and the installer did not write it; move it aside, or run with --no-rules`,
    );
  return { file: rules.file, role: "rules", text: whole, before, backup: false };
}

/** Every file under `dir`, relative with forward slashes, in a fixed order. */
function filesOf(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string, prefix: string) => {
    const entries = readdirSync(d, { withFileTypes: true }).sort((a: Dirent, b: Dirent) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    for (const e of entries) {
      const rel = prefix === "" ? e.name : `${prefix}/${e.name}`;
      if (e.isDirectory()) walk(join(d, e.name), rel);
      else if (e.isFile()) out.push(rel);
    }
  };
  walk(dir, "");
  return out;
}

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * The skill folder's planned writes: each file of the source whose bytes
 * differ, the manifest, and the removal of a file an earlier run wrote that
 * the source no longer has. A folder named engram that the installer did not
 * write (no manifest, not empty) is refused.
 */
function planSkill(anchor: string, skills: string, source: string): Planned[] {
  const dir = join(skills, SERVER_NAME);
  checkChain(anchor, dir, true);
  const files = filesOf(source).filter((f) => f !== SKILL_MANIFEST);
  const manifestFile = join(dir, SKILL_MANIFEST);
  const held = lstatOf(dir) === undefined ? [] : filesOf(dir);
  let earlier: Record<string, string> = {};
  if (held.length > 0) {
    if (!held.includes(SKILL_MANIFEST))
      throw new InstallRefusal(
        `${dir} holds a skill the installer did not write; move it aside, or run with --no-skill`,
      );
    try {
      const parsed = JSON.parse(readText(anchor, manifestFile) ?? "{}") as { files?: unknown };
      if (isObject(parsed.files)) earlier = parsed.files as Record<string, string>;
    } catch {
      throw new InstallRefusal(
        `${manifestFile} is not JSON; move the folder aside, or run with --no-skill`,
      );
    }
  }
  // A file whose bytes are not what the manifest says the installer wrote was changed by
  // someone: it is backed up beside itself before it is replaced or removed (M6).
  const changedByHand = (rel: string, before: string | undefined) =>
    before !== undefined && earlier[rel] !== sha(before);
  const out: Planned[] = [];
  const hashes: Record<string, string> = {};
  for (const rel of files) {
    const text = readFileSync(join(source, ...rel.split("/")), "utf8");
    hashes[rel] = sha(text);
    const file = join(dir, ...rel.split("/"));
    const before = readText(anchor, file);
    out.push({ file, role: "skill", text, before, backup: changedByHand(rel, before) });
  }
  for (const rel of Object.keys(earlier).sort())
    if (!files.includes(rel) && held.includes(rel)) {
      const file = join(dir, ...rel.split("/"));
      const before = readText(anchor, file);
      out.push({ file, role: "skill", text: null, before, backup: changedByHand(rel, before) });
    }
  const manifest = jsonText({ installedBy: "engram mcp install (card E8.19)", files: hashes });
  out.push({
    file: manifestFile,
    role: "skill",
    text: manifest,
    before: readText(anchor, manifestFile),
    backup: false,
  });
  return out;
}

/**
 * Claude Code's approval of the project's engram server, by name
 * (`enabledMcpjsonServers` in `.claude/settings.local.json`), so Claude Code
 * does not ask for it in a folder it trusts. A server the person disabled in
 * any of Claude Code's settings files is left as it is (M7).
 */
function planApproval(
  anchor: string,
  approve: NonNullable<Layout["approve"]>,
  notes: string[],
): Planned | string {
  // The settings files are only read here, to find a disable: a link is followed (a dotfiles
  // repository links them), and one that does not parse is a note, not a refusal (card
  // E8.19's second review, N2). The file written below keeps the link refusal.
  const unread: string[] = [];
  for (const settings of approve.settings) {
    let held: Record<string, unknown>;
    try {
      held = parseJson(settings, readFileSync(settings, "utf8"));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") continue;
      unread.push(settings);
      continue;
    }
    const disabled = held.disabledMcpjsonServers;
    if (Array.isArray(disabled) && disabled.includes(SERVER_NAME))
      return `${settings} lists engram in disabledMcpjsonServers; the installer leaves that choice as it is`;
  }
  if (unread.length > 0)
    notes.push(
      ...unread.map(
        (f) =>
          `${f} could not be read as JSON, so a disable there was not looked for; the server is approved by name in the local settings`,
      ),
    );
  const file = approve.file;
  const before = readText(anchor, file);
  const current = parseJson(file, before);
  const enabled = current.enabledMcpjsonServers ?? [];
  if (!Array.isArray(enabled))
    throw new InstallRefusal(`${file}: enabledMcpjsonServers is not a list`);
  if (enabled.includes(SERVER_NAME))
    return { file, role: "approval", text: before ?? "", before, backup: true };
  const next = { ...current, enabledMcpjsonServers: [...enabled, SERVER_NAME] };
  return { file, role: "approval", text: jsonFor(before, next), before, backup: true };
}

/** The lines of a .gitignore that already keep the local settings file out of git. */
const COVERS = new Set([
  ".claude/settings.local.json",
  "/.claude/settings.local.json",
  "**/.claude/settings.local.json",
  "settings.local.json",
  "**/settings.local.json",
  ".claude",
  ".claude/",
  "/.claude",
  "/.claude/",
  "**/.claude",
  "**/.claude/",
]);

/** Whether `dir` is inside a git work tree: a .git folder or file there or above it. */
function inGitRepo(dir: string): boolean {
  let at = resolve(dir);
  for (;;) {
    if (lstatOf(join(at, ".git")) !== undefined) return true;
    const up = dirname(at);
    if (up === at) return false;
    at = up;
  }
}

/**
 * In a git work tree, the project's .gitignore gains one line keeping
 * `.claude/settings.local.json` out of git, unless a line already does (M7):
 * Claude Code keeps the file it writes itself out of git, not one written for it.
 */
function planGitignore(anchor: string, project: string): Planned | undefined {
  if (!inGitRepo(project)) return undefined;
  const file = join(project, ".gitignore");
  const before = readText(anchor, file);
  const lines = (before ?? "").split(/\r?\n/).map((l) => l.trim());
  if (lines.some((l) => COVERS.has(l))) return undefined;
  const eol = eolOf(before ?? "");
  const lead = before === undefined || before === "" || /\n$/.test(before) ? "" : eol;
  const text = `${before ?? ""}${lead}.claude/settings.local.json${eol}`;
  return { file, role: "gitignore", text, before, backup: false };
}

/**
 * The hook's file and text, planned and checked by the hook installer's own
 * code with every other file (card E8.19's review), so its refusal writes
 * nothing and its result is part of the one report.
 */
function planHook(req: InstallRequest, host: InstallHost, anchor: string): Planned {
  const harness = req.harness as HookHarness;
  const values: Record<string, string | boolean | string[]> = { project: req.project };
  if (req.user) values.user = true;
  const carried = new Set(["as", "root", "db", "policy", "server", "otlp", "export-jsonl"]);
  const from = req.hookArgv ?? req.argv;
  for (let i = 1; i < from.length; i++) {
    const a = from[i] as string;
    const value = from[i + 1];
    if (!a.startsWith("--") || !carried.has(a.slice(2)) || value === undefined) continue;
    const flag = a.slice(2);
    if (flag === "root") values.root = [...((values.root as string[] | undefined) ?? []), value];
    else values[flag] = value;
    i++;
  }
  const { file, entry } = hookPlan(harness, values, host, req.launch);
  checkChain(anchor, file);
  const prepared = prepareInto(harness, file, entry);
  return {
    file,
    role: "hook",
    text: prepared.text ?? prepared.before ?? "",
    before: prepared.before,
    backup: true,
    replaced: prepared.replaced,
  };
}

/** Writes one planned file: its folder, one backup of a file it changes, a temporary name renamed over it. */
function apply(p: Planned): FileChange {
  let backup: string | undefined;
  const keep = () => {
    if (p.before === undefined || !p.backup) return;
    backup = backupPath(p.file, p.before);
    if (lstatOf(backup) === undefined)
      writeFileSync(backup, p.before, { encoding: "utf8", flag: "wx" });
  };
  if (p.text === null) {
    if (p.before === undefined) return { file: p.file, role: p.role, action: "unchanged" };
    keep();
    rmSync(p.file);
    return { file: p.file, role: p.role, action: "removed", ...(backup ? { backup } : {}) };
  }
  if (p.before === p.text) return { file: p.file, role: p.role, action: "unchanged" };
  keep();
  mkdirSync(dirname(p.file), { recursive: true });
  const temp = `${p.file}.engram-${process.pid}.tmp`;
  writeFileSync(temp, p.text, { encoding: "utf8", flag: "wx" });
  try {
    renameSync(temp, p.file);
  } catch (e) {
    rmSync(temp, { force: true });
    throw e;
  }
  return {
    file: p.file,
    role: p.role,
    action: p.before === undefined ? "created" : "updated",
    ...(backup === undefined ? {} : { backup }),
    ...(p.replaced === undefined || p.replaced === 0 ? {} : { replaced: p.replaced }),
  };
}

/** What a planned write would do, for --print. */
const actionOf = (p: Planned): FileChange["action"] =>
  p.text === null
    ? p.before === undefined
      ? "unchanged"
      : "removed"
    : p.before === p.text
      ? "unchanged"
      : p.before === undefined
        ? "created"
        : "updated";

/**
 * The entry as text to paste: JSON under its key, or Codex's table. Only the
 * JSON, never a shell line: quoting differs per shell (M3).
 */
function snippetOf(req: InstallRequest, layout: Layout): string {
  const { launch, argv } = req;
  const c = layout.config;
  if (c.kind === "toml" || req.harness === "codex") return codexTable(launch, argv);
  if (c.kind === "json") {
    let v: Record<string, unknown> = { [SERVER_NAME]: c.entry };
    for (const key of [...c.at].reverse()) v = { [key]: v };
    return jsonText(v);
  }
  if (c.kind === "opencode") return jsonText({ mcp: { [SERVER_NAME]: c.entry(false) } });
  return jsonText({ mcpServers: { [SERVER_NAME]: commandArgs(launch, argv) } });
}

/** The entry as text to paste, from the request alone: no file is read. */
export function snippetFor(req: InstallRequest, host: InstallHost): string {
  return snippetOf(req, layoutOf(req, host));
}

/**
 * Installs Engram into one harness, or with `print` says what it would
 * write. Every check runs before the first write, the hook's included; a
 * refusal throws InstallRefusal and writes nothing. Prints nothing.
 */
export function installEngram(req: InstallRequest, host: InstallHost): InstallReport {
  const layout = layoutOf(req, host);
  const notes = [...layout.notes];
  // Over a server, delegation needs a user-sourced key made with --delegate in the harness's
  // environment (ADR 0060); the installer writes no secret (card E8.20 may create it).
  if (flagOf(req.argv, "server") !== undefined && actorsOf(req.argv).authority === "delegated")
    notes.push(
      "over --server: a loopback server started with --insecure-loopback needs nothing more (the entry marks its delegated acts itself); a server with credentials needs ENGRAM_TOKEN (a model-sourced key of the principal) and ENGRAM_AUTHORITY_TOKEN (a key made by engram key create --source user --delegate) in the harness's environment, and without the second, governance falls back to the model's",
    );
  const plans: Planned[] = [];
  const c = layout.config;
  let configFile: string | undefined;
  if (c.kind === "print") {
    notes.unshift(c.why);
    configFile = c.file;
  } else {
    configFile = c.file;
    if (c.kind === "json") plans.push(planJson(layout.anchor, c.file, c.at, c.entry));
    else if (c.kind === "opencode") plans.push(planOpencode(layout.anchor, c.file, c.entry));
    else plans.push(planToml(layout.anchor, c.file, codexTable(req.launch, req.argv)));
  }
  // VS Code's deprecated .vscode/mcp.json: updated only when it holds an entry this installer wrote.
  const also = layout.alsoOwn;
  if (also !== undefined) {
    // Never needed: a file that is a link, does not parse (comments) or holds no engram entry
    // of the installer's is left as it is, with a note, never a refusal (second review, N1).
    try {
      const held = readText(layout.anchor, also.file);
      const current = held === undefined ? undefined : parseJson(also.file, held);
      const servers = current?.[also.at[0] as string];
      const engram = isObject(servers) ? servers[SERVER_NAME] : undefined;
      if (isOwnEntry(engram)) {
        plans.push(planJson(layout.anchor, also.file, also.at, also.entry));
        notes.push(`${also.file}: ${also.why}`);
      }
    } catch (e) {
      if (!(e instanceof InstallRefusal)) throw e;
      notes.push(
        `${also.file} is left as it is (${e.message}); VS Code reads the entry from .mcp.json`,
      );
    }
  }
  let skillDir: string | undefined;
  if (req.skill && layout.skills !== undefined) {
    skillDir = join(layout.skills, SERVER_NAME);
    plans.push(...planSkill(layout.anchor, layout.skills, host.skillSource ?? SKILL_SOURCE));
  } else if (req.skill && req.harness === "claude-desktop")
    notes.push(`the skill to upload: ${host.skillSource ?? SKILL_SOURCE}`);
  if (req.rules && layout.rules !== undefined) {
    const shown =
      skillDir === undefined
        ? undefined
        : req.user
          ? skillDir
          : relative(req.project, join(skillDir, "SKILL.md")).replaceAll("\\", "/");
    plans.push(
      planRules(layout.anchor, layout.rules, rulesText(host.rulesSource ?? RULES_SOURCE, shown)),
    );
  }
  if (layout.approve !== undefined) {
    const a = planApproval(layout.anchor, layout.approve, notes);
    if (typeof a === "string") notes.push(a);
    else {
      plans.push(a);
      notes.push(
        "Claude Code approves the project's engram server by its name through enabledMcpjsonServers; it still asks once whether to trust this folder",
      );
      const ignore = planGitignore(layout.anchor, req.project);
      if (ignore !== undefined) plans.push(ignore);
    }
  }
  if (req.hook === true) {
    plans.push(planHook(req, host, layout.anchor));
    if (req.harness === "codex")
      notes.push(
        "Codex runs a hook only once you trust it, at the project or the user level alike, and again after each change to the entry: review it in /hooks",
      );
  }
  const snippet = snippetOf(req, layout);
  const printedEntry =
    c.kind === "print" && c.file !== undefined
      ? [{ file: c.file, role: "server entry", action: "printed" as const }]
      : [];
  if (req.print) {
    const changes: FileChange[] = [
      ...printedEntry,
      ...plans.map((p) => ({
        file: p.file,
        role: p.role,
        action: actionOf(p),
        // The backup a run would write first (card E8.20: engram_install's plan names it).
        ...(p.backup && p.before !== undefined && p.text !== p.before
          ? { backup: backupPath(p.file, p.before) }
          : {}),
      })),
    ];
    return {
      harness: req.harness,
      printed: true,
      snippet,
      configFile,
      skillDir,
      changes,
      notes,
      actors: actorsOf(req.argv),
    };
  }
  // Backups must not land on a link either: checked before the first write.
  for (const p of plans)
    if (p.backup && p.before !== undefined && p.text !== p.before) {
      const b = lstatOf(backupPath(p.file, p.before));
      if (b !== undefined && (b.isSymbolicLink() || !b.isFile()))
        throw new InstallRefusal(
          `${backupPath(p.file, p.before)} is a link or not a regular file; move it aside`,
        );
    }
  const changes = [...printedEntry, ...plans.map(apply)];
  return {
    harness: req.harness,
    printed: false,
    snippet,
    configFile,
    skillDir,
    changes,
    notes,
    actors: actorsOf(req.argv),
  };
}

/** Whether a config's engram entry is one this installer wrote: it launches `engram mcp`, engram.mjs mcp or, from before card GV59c, main.ts mcp. */
function isOwnEntry(entry: unknown): boolean {
  if (!isObject(entry)) return false;
  const words = [entry.command, ...(Array.isArray(entry.args) ? entry.args : [])].filter(
    (w): w is string => typeof w === "string",
  );
  const at = words.findIndex((w) =>
    /(?:^|[\\/])(?:engram(?:\.exe|\.cmd|\.mjs)?|main\.ts)$/.test(w),
  );
  return at >= 0 && words[at + 1] === "mcp";
}

// --- The command ---------------------------------------------------------------

/** The flags of `engram mcp` the entry carries, in its own spelling: everything but the transport and credentials. */
// --stats-reader (card GV23) is the credentialed --http transport's, so never carried;
// so is --guard-admission (card GV22), which applies to --http alone.
const NOT_CARRIED = new Set<string>([
  "http",
  "json",
  "stats-reader",
  "guard-admission",
  ...Object.keys(AUTH_OPTIONS),
]);
export const CARRIED = Object.keys(OPTIONS.mcp).filter((f) => !NOT_CARRIED.has(f));
/** The flags only an in-process entry takes: a server names its own log, policy, store and exports. */
const IN_PROCESS_ONLY: readonly string[] = [
  "db",
  "root",
  "store",
  "policy",
  "import-valid-from",
  "otlp",
  "export-jsonl",
  // Card GV5: a server is built with its own retrieval (engram serve --retrieval).
  "retrieval",
  // Card GV6: and opens its own log with its own durability and batch.
  "durability",
  "guard-batch",
  // Card GV32b: and names its own audit scope.
  "audit-scope",
  // Card GV34: and resolves an audience from its own credentials.
  "audience-keys",
];

/** The OS user name the default principal is made from: USER, USERNAME, then LOGNAME. */
const osName = (env: Readonly<Record<string, string | undefined>>) =>
  (env.USER || env.USERNAME || env.LOGNAME || "").trim();

/**
 * The principal an install acts as when no --as is given: the OS user's
 * person, accents folded (José is jose), other characters made dashes; a
 * name that leaves no letter or digit to start with makes none (M5).
 */
export function defaultPrincipal(
  env: Readonly<Record<string, string | undefined>>,
): string | undefined {
  const name = osName(env).normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const clean = name.replace(/[^a-z0-9._-]+/g, "-").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
  return clean === "" ? undefined : `person:${clean}`;
}

/** The request a command line asks for, its argv resolved; the actor and whether it was a default. */
export function requestOf(
  args: string[],
  io: Pick<Io, "cwd" | "env">,
  launch?: Launch,
): { req: InstallRequest; actor: string; defaulted: boolean; json: boolean } {
  const { values, positionals } = parse(args, OPTIONS["mcp install"], true);
  const [named, ...rest] = positionals;
  const harness =
    named === undefined
      ? undefined
      : (HARNESS_ALIASES[named] ??
        ((MCP_HARNESSES as readonly string[]).includes(named) ? (named as McpHarness) : undefined));
  if (harness === undefined || rest.length > 0)
    throw new UsageError(
      `give the harness: engram mcp install ${MCP_HARNESSES.join(" | ")} (windsurf is devin)`,
    );
  const v = values as Record<string, string | boolean | string[] | undefined>;
  if (v.hook === true && harness !== "claude-code" && harness !== "codex")
    throw new UsageError(
      `--hook applies to claude-code and codex, the harnesses with a PreToolUse hook; ${harness} has none`,
    );
  if (harness === "generic" && v.user === true)
    throw new UsageError("generic has no user files: install into a project, or give --print");
  const project = resolve(io.cwd, (v.project as string | undefined) ?? ".");
  let actor = v.as as string | undefined;
  const defaulted = actor === undefined;
  if (actor === undefined) {
    actor = defaultPrincipal(io.env);
    if (actor === undefined) {
      const name = osName(io.env);
      throw new UsageError(
        name === ""
          ? "give --as person:<name>: no user name in USER, USERNAME or LOGNAME to make the default principal from"
          : `give --as person:<name>: the OS user name ${JSON.stringify(name)} makes no principal (a principal's name takes the letters a to z, digits, dots, dashes and underscores)`,
      );
    }
  }
  // Over --server the server has its own workspace, and engram mcp refuses a
  // workspace flag beside it (connect.ts): the entry carries none, --root goes
  // to the hook alone, and a flag neither can use is refused here, before
  // anything is written (found by the dogfood run book's rehearsal, 2026-12-04).
  // A server named by ENGRAM_SERVER_URL alone is the one engram mcp would call
  // from this shell, so the entry names it with --server and stays served even
  // where the harness does not pass the variable on.
  const server = serverOf(io, { server: v.server as string | undefined });
  const served = server !== undefined;
  if (served) {
    v.server = server;
    const hooked = harness === "claude-code" || harness === "codex";
    const given = IN_PROCESS_ONLY.filter((f) => v[f] !== undefined);
    const refused = given.filter((f) => !(f === "root" && v.hook === true));
    if (refused.length > 0)
      throw new UsageError(
        `${refused.map((f) => `--${f}`).join(", ")} name the workspace, which the server at ${server} has its own of: give them to engram serve${refused.includes("root") && hooked ? "; with --hook, --root guards that folder from the harness's file tools" : ""}`,
      );
  }
  // Card GV5: a value engram mcp would refuse is refused here, before anything is written.
  retrievalOf(v.retrieval as string | undefined, undefined);
  durabilityFlagOf(v.durability as string | undefined, undefined);
  guardBatchOf(v["guard-batch"] as string | undefined, undefined);
  auditScopeOf(v["audit-scope"] as string | undefined, undefined);
  audienceKeysOf(
    v["audience-keys"] as string | undefined,
    undefined,
    v.tools as string | undefined,
  );
  const argv = ["mcp", "--as", actor];
  const members = (v.member as string[] | undefined) ?? (defaulted ? [actor] : []);
  for (const m of members) argv.push("--member", m);
  const hookOnly: string[] = [];
  for (const flag of CARRIED) {
    if (flag === "as" || flag === "member") continue;
    const value = v[flag];
    const into = served && IN_PROCESS_ONLY.includes(flag) ? hookOnly : argv;
    if (value === true) into.push(`--${flag}`);
    else if (typeof value === "string") into.push(`--${flag}`, value);
    else if (Array.isArray(value)) for (const one of value) into.push(`--${flag}`, one);
  }
  // A store folder needs its owner (engram mcp refuses --root without --owner): a person
  // actor owns their own folder, so no person has to add it by hand (card E8.19's decision).
  if (!served && v.root !== undefined && v.owner === undefined) {
    const person = /^person:(.+)$/.exec(actor)?.[1];
    if (person === undefined)
      throw new UsageError(
        `--root needs --owner <id>: the store folder's owner (${actor} is not a person)`,
      );
    argv.push("--owner", person);
  }
  const words = absolutePaths(argv, project);
  const hookWords =
    hookOnly.length > 0 ? absolutePaths([...argv, ...hookOnly], project) : undefined;
  // A --policy naming a file is made absolute too; a preset's name is kept (M4).
  const at = words.indexOf("--policy");
  const policy = at >= 0 ? words[at + 1] : undefined;
  if (policy !== undefined && !isAbsolute(policy) && lstatOf(resolve(project, policy))?.isFile())
    words[at + 1] = resolve(project, policy);
  return {
    req: {
      harness,
      project,
      user: v.user === true,
      print: v.print === true,
      skill: v["no-skill"] !== true,
      rules: v["no-rules"] !== true,
      hook: v.hook === true,
      argv: words,
      ...(hookWords === undefined ? {} : { hookArgv: hookWords }),
      launch: launch ?? resolveLaunch(thisHost(io.env)),
    },
    actor,
    defaulted,
    json: v.json === true,
  };
}

/** The report as lines a person or an agent reads. */
export function describeReport(report: InstallReport, actor: string, defaulted: boolean): string {
  const out: string[] = [];
  if (report.printed) out.push(`print only: nothing was written (${report.harness})`);
  for (const ch of report.changes) {
    const what =
      ch.action === "printed"
        ? `the entry is not written: add it to ${ch.file}`
        : `${ch.action}${ch.replaced ? ` (its earlier engram entry replaced)` : ""}${ch.backup ? `; the file as it was is in ${ch.backup}` : ""}`;
    if (ch.role === "skill" && ch.action === "unchanged") continue;
    out.push(`${ch.role}: ${ch.file} ${what}`);
  }
  const skills = report.changes.filter((c) => c.role === "skill");
  if (skills.length > 0 && skills.every((c) => c.action === "unchanged"))
    out.push(`skill: ${report.skillDir} unchanged`);
  const a = report.actors;
  const from = defaulted ? " (from the OS user name; give --as to choose another)" : "";
  if (a.authority === "delegated")
    out.push(
      `actors: content as ${actor} with source model; governance acts (approvals, grants, promotion, resolves, retention, procedures) as ${actor} with source user under delegated authority, attested as delegated${from}`,
    );
  else
    out.push(
      `actor: the server acts as ${actor} with source model${a.profile === "c7" ? " (condition C7's four tools)" : "; governance acts are the model's, which the plane denies where it reserves them to a person"}${from}`,
    );
  for (const n of report.notes) out.push(`note: ${n}`);
  const written = report.changes.some((c) => c.role === "server entry" && c.action !== "printed");
  if (report.printed || !written) out.push("", report.snippet.trimEnd());
  return `${out.join("\n")}\n`;
}

export async function mcpInstallCommand(args: string[], io: Io, launch?: Launch): Promise<number> {
  const { req, actor, defaulted, json } = requestOf(args, io, launch);
  if (launch === undefined && req.launch.note !== undefined && !json)
    io.out(`${req.launch.note}\n`);
  const host: InstallHost = { home: io.home, cwd: io.cwd, env: io.env, platform: process.platform };
  let report: InstallReport;
  try {
    report = installEngram(req, host);
  } catch (e) {
    if (!(e instanceof InstallRefusal)) throw e;
    io.err(`engram mcp install: ${e.message}; nothing was written\n`);
    // The entry to paste by hand, as --print gives it.
    io.err(snippetFor(req, host));
    return 1;
  }
  io.out(json ? jsonText({ ...report, actor }) : describeReport(report, actor, defaulted));
  return 0;
}
