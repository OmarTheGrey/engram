// What the PreToolUse hook decided before card GV59c, word for word: the
// decision half of packages/mcp/src/hook.ts and of packages/cli/src/hook.ts
// at 1eaaf4626, kept as the oracle of ../hook-short.test.ts. Only what it
// prints and where it reads the call from are changed: `decide` returns the
// deny it printed, or the bypass it went on to record, or nothing. Core's
// rules are imported, since that card changed none of them. Never edited to
// make a test pass: a later card that changes what the hook decides replaces
// this file and says so.
import { join, resolve } from "node:path";
import {
  type Actor,
  type Bypass,
  ENGRAM_FILES,
  shellBypass,
  toolBypass,
  wholeCall,
} from "@engram/core";
import { parse } from "../../src/commands.ts";
import { codexHome, HARNESSES, HOOK_AGENT } from "../../src/harness-settings.ts";
import { unrecordedPath } from "../../src/hook-notes.ts";
import { OPTIONS } from "../../src/registry.ts";
import type { Io } from "../../src/run.ts";
import { guardedPaths } from "../../src/secret-places.ts";
import { buildActor, dbTarget, MEMORY_DB, UsageError } from "../../src/setup.ts";

/** What the hook guards; relative tool paths resolve against the input's cwd, else `cwd`. */
export interface HookScope {
  /** Store roots no file tool or shell command may touch. */
  roots: readonly string[];
  /** Files that govern the session: the log, `.mcp.json`, `.claude/settings*.json`. */
  protect: readonly string[];
  cwd: string;
  /** The folder `~` names in a tool call; the process's home when absent. */
  home?: string;
  /**
   * The project folder and the home folder: a folder strictly inside one of
   * them that holds a protected file is guarded too, since `rm -rf` or `mv`
   * of it takes the file along (review finding R3-13).
   */
  below?: readonly string[];
  /**
   * The readings Codex's one shell tool is checked under (card HOOK2): POSIX
   * always, and PowerShell where Codex's shell is PowerShell, that is on
   * Windows, by default. A hit under any reading is a block.
   */
  readings?: readonly ("posix" | "powershell")[];
}

/** The readings of Codex's shell tool on this platform. */
export const codexReadings = (platform: string = process.platform): ("posix" | "powershell")[] =>
  platform === "win32" ? ["posix", "powershell"] : ["posix"];

/** What Claude Code sends a PreToolUse hook (the fields this hook reads). */
export interface PreToolUseInput {
  hook_event_name?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  cwd?: string;
}

/** A PreToolUse deny, as Claude Code reads it from the hook's stdout. */
export interface HookDeny {
  hookSpecificOutput: {
    hookEventName: "PreToolUse";
    permissionDecision: "deny";
    permissionDecisionReason: string;
  };
}

/** A deny with `reason`. */
export const hookDeny = (reason: string): HookDeny => ({
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: reason,
  },
});

/** Claude Code's tool names as the path check knows them: Glob searches a tree as find does. */
const TOOL_KIND: Record<string, string> = { glob: "find", grep: "grep", ls: "ls" };
/** Tools that run a shell command, by lower-case name (R3-1). */
const SHELLS = new Set(["bash", "powershell"]);

const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

/** Whether a parsed input has PreToolUse's shape (R3-6); anything else is denied. */
export function isHookInput(value: unknown): value is PreToolUseInput {
  if (!isObject(value)) return false;
  return (
    (value.tool_name === undefined || typeof value.tool_name === "string") &&
    (value.tool_input === undefined || isObject(value.tool_input)) &&
    (value.cwd === undefined || typeof value.cwd === "string")
  );
}

/**
 * What a call does, as a refusal that could not read it through names it: the
 * shell command, or the tool.
 */
const callOf = (input: PreToolUseInput): string =>
  typeof input.tool_input?.command === "string" && input.tool_input.command !== ""
    ? input.tool_input.command
    : input.tool_name || "a tool call";

/** Every check of a call under one budget (card GV65's review). */
const whole = (
  input: PreToolUseInput,
  scope: HookScope,
  checks: () => Bypass | undefined,
): Bypass | undefined =>
  wholeCall(
    { command: callOf(input), store: ENGRAM_FILES },
    { cwd: input.cwd ?? scope.cwd, roots: [...scope.roots, ...scope.protect] },
    checks,
  );

/** The bypass a PreToolUse call would be, if any. Core decides; nothing here is policy. */
export const hookBypass = (input: PreToolUseInput, scope: HookScope): Bypass | undefined =>
  whole(input, scope, () => claudeCodeBypass(input, scope));

function claudeCodeBypass(input: PreToolUseInput, scope: HookScope): Bypass | undefined {
  const tool = input.tool_name ?? "";
  if (tool.startsWith("mcp__engram__")) return undefined;
  const args = input.tool_input ?? {};
  const cwd = input.cwd ?? scope.cwd;
  const lower = tool.toLowerCase();
  const home = scope.home === undefined ? {} : { home: scope.home };
  const guarded = [
    { cwd, roots: scope.roots, rootStore: "files", ...home },
    {
      cwd,
      roots: scope.protect,
      rootStore: ENGRAM_FILES,
      ...home,
      ancestorsBelow: scope.below ?? [],
    },
  ];
  const { command, ...others } = args;
  const shell = SHELLS.has(lower) && typeof command === "string";
  for (const check of guarded) {
    if (shell) {
      const found = shellBypass(command, {
        ...check,
        shell: lower === "powershell" ? "powershell" : "posix",
      });
      if (found !== undefined) return found;
    }
    // The command is read above, as a shell reads it, and is no path of its own.
    const found = toolBypass(TOOL_KIND[lower] ?? lower, shell ? others : args, check);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** The harnesses a hook answers, each with its own reading of the input. */
export type HookHarness = "claude-code" | "codex";

/**
 * Whether a parsed input has Codex's PreToolUse shape (the copied input
 * schema): Claude Code's, with a null `tool_input` read as no arguments,
 * since the schema allows any value there, and `hook_event_name`, when given,
 * PreToolUse. Anything else is denied.
 */
export function isCodexHookInput(value: unknown): value is PreToolUseInput {
  if (!isObject(value)) return false;
  if (value.hook_event_name !== undefined && value.hook_event_name !== "PreToolUse") return false;
  return isHookInput(value.tool_input === null ? { ...value, tool_input: undefined } : value);
}

/** The file paths an apply_patch text names: its Add, Update and Delete headers and Move to lines. */
export function patchPaths(patch: string): string[] {
  const out: string[] = [];
  // Codex trims a line before it reads a header (codex-rs/apply-patch/src/streaming_parser.rs).
  // The space at a line's end is cut from what is read, never looked for in it: a pattern that did
  // tried every length of a long run of it (card GV65).
  for (const m of patch.matchAll(/^[ \t]*\*\*\* (?:(?:Add|Update|Delete) File|Move to): *(.+)$/gm))
    out.push((m[1] as string).trimEnd() || " ");
  return [...new Set(out)];
}

/** The bypass a Codex PreToolUse call would be, if any. Core decides; nothing here is policy. */
export const codexHookBypass = (input: PreToolUseInput, scope: HookScope): Bypass | undefined =>
  whole(input, scope, () => codexBypass(input, scope));

function codexBypass(input: PreToolUseInput, scope: HookScope): Bypass | undefined {
  const tool = input.tool_name ?? "";
  if (tool.startsWith("mcp__engram__")) return undefined;
  const args = input.tool_input ?? {};
  const cwd = input.cwd ?? scope.cwd;
  const lower = tool.toLowerCase();
  const home = scope.home === undefined ? {} : { home: scope.home };
  const guarded = [
    { cwd, roots: scope.roots, rootStore: "files", ...home },
    {
      cwd,
      roots: scope.protect,
      rootStore: ENGRAM_FILES,
      ...home,
      ancestorsBelow: scope.below ?? [],
    },
  ];
  const command = typeof args.command === "string" ? args.command : undefined;
  const { command: _read, ...others } = args;
  const shell = SHELLS.has(lower) && command !== undefined;
  const patched = (text: string, check: (typeof guarded)[number]) => {
    for (const file_path of patchPaths(text)) {
      const found = toolBypass("apply_patch", { file_path }, check);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  for (const check of guarded) {
    if (lower === "apply_patch" && command !== undefined) {
      const found = patched(command, check);
      if (found !== undefined) return found;
      continue;
    }
    if (shell) {
      for (const read of scope.readings ?? codexReadings()) {
        const found = shellBypass(command, { ...check, shell: read });
        if (found !== undefined) return found;
      }
      // A patch applied through the shell (`apply_patch <<'EOF'`) names its files in the text.
      const found = patched(command, check);
      if (found !== undefined) return found;
    }
    const found = toolBypass(TOOL_KIND[lower] ?? lower, shell ? others : args, check);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** Whether a parsed input is the harness's PreToolUse object. */
export const isHarnessInput = (harness: HookHarness, value: unknown): value is PreToolUseInput =>
  harness === "codex" ? isCodexHookInput(value) : isHookInput(value);

/** The bypass a call would be, read as the harness sends it. */
export function harnessBypass(
  harness: HookHarness,
  input: PreToolUseInput,
  scope: HookScope,
): Bypass | undefined {
  if (harness === "claude-code") return hookBypass(input, scope);
  const read = (input.tool_input as unknown) === null ? { ...input, tool_input: {} } : input;
  return codexHookBypass(read, scope);
}

/**
 * Whether a parsed input calls one of the Engram server's own tools, the
 * governed path, whatever its `tool_input` holds: Codex sends an MCP
 * argument that is not JSON as a string (card E8.17's review), and such a
 * call is skipped, not denied.
 */
export const isEngramToolCall = (value: unknown): boolean =>
  isObject(value) &&
  typeof value.tool_name === "string" &&
  value.tool_name.startsWith("mcp__engram__") &&
  (value.hook_event_name === undefined || value.hook_event_name === "PreToolUse");

/** The project a harness's hook runs for: Claude Code's CLAUDE_PROJECT_DIR, Codex's session folder. */
export const hookProject = (
  harness: HookHarness,
  io: Pick<Io, "cwd" | "env">,
  input: { cwd?: string } = {},
): string =>
  harness === "codex"
    ? resolve(io.cwd)
    : resolve(io.cwd, io.env.CLAUDE_PROJECT_DIR || input.cwd || ".");

/** The files that govern a harness's session, beside the log: its MCP launch and its hook. */
export function governingFiles(
  harness: HookHarness,
  project: string,
  io: Pick<Io, "cwd" | "home" | "env">,
): string[] {
  if (harness === "codex") {
    const home = codexHome(io);
    return [
      join(project, ".codex", "config.toml"),
      join(project, ".codex", "hooks.json"),
      join(home, "config.toml"),
      join(home, "hooks.json"),
    ];
  }
  return [
    join(project, ".mcp.json"),
    join(project, ".claude", "settings.json"),
    join(project, ".claude", "settings.local.json"),
    // User-level settings can switch every hook off (disableAllHooks, R3-14).
    join(io.home, ".claude", "settings.json"),
    join(io.home, ".claude", "settings.local.json"),
    join(io.home, ".claude.json"),
  ];
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What `engram hook <args>` did with `text` on its stdin, short of printing and recording. */
export function decide(
  args: string[],
  text: string,
  io: Pick<Io, "cwd" | "home" | "env">,
): { deny: HookDeny } | { found: Bypass; actor: Actor; project: string } | undefined {
  const { values, positionals } = parse(args, OPTIONS.hook, true);
  const [named, ...rest] = positionals;
  if (named === undefined || rest.length > 0 || !(HARNESSES as readonly string[]).includes(named))
    throw new UsageError(`give the harness: engram hook ${HARNESSES.join(" | ")} | install`);
  const harness = named as HookHarness;
  let input: PreToolUseInput;
  try {
    const parsed: unknown = JSON.parse(text);
    // The Engram server's own tools are the governed path, whatever their arguments hold.
    if (isEngramToolCall(parsed)) return undefined;
    if (!isHarnessInput(harness, parsed)) {
      return { deny: hookDeny("engram: the hook input is not a PreToolUse object") };
    }
    input = parsed;
  } catch (e) {
    return { deny: hookDeny(`engram: the hook input is not JSON: ${message(e)}`) };
  }

  try {
    const project = hookProject(harness, io, input);
    const roots = (values.root ?? []).map((r) => resolve(project, r));
    const target = dbTarget(values.db, { cwd: project, home: io.home, env: io.env });
    const sqliteFiles = (path: string) =>
      ["", "-wal", "-shm", "-journal", ".lease"].map((suffix) => `${path}${suffix}`);
    const log =
      target.backend === "sqlite" && target.path !== MEMORY_DB ? sqliteFiles(target.path) : [];
    const guarded = (values.protect ?? []).flatMap((f) => sqliteFiles(resolve(project, f)));
    // Card E8.20: the places Engram's own files lie (secret-places.ts, one
    // list with the MCP tools): the secrets and key folders, the tools'
    // output folders, the key file, and both harnesses' config files.
    const secrets = guardedPaths({
      home: io.home,
      project,
      log: target.backend === "sqlite" && target.path !== MEMORY_DB ? target.path : undefined,
      codexHome: codexHome(io),
    });
    const protect = [
      ...log,
      ...guarded,
      ...secrets,
      ...governingFiles(harness, project, io),
      unrecordedPath(io.home),
    ];
    const scope = { roots, protect, cwd: project, home: io.home, below: [project, io.home] };
    const actor = buildActor({ as: values.as ?? HOOK_AGENT[harness] }, undefined, "model");

    const found = harnessBypass(harness, input, scope);
    return found === undefined ? undefined : { found, actor, project };
  } catch (e) {
    return { deny: hookDeny(`engram: the hook failed, so the call is refused: ${message(e)}`) };
  }
}
