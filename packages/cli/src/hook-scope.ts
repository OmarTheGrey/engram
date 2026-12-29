// What a PreToolUse hook guards, from its flags and the harness's folder: one
// answer for the process that decides a call (hook.ts) and for the one that
// may find it harmless first (hook-short.ts), since card GV59c. Nothing is
// read here, and nothing heavy is loaded.
//
// Paths (review finding R3-10): `--root` and a relative `--db` resolve
// against $CLAUDE_PROJECT_DIR, else the input's `cwd`, else the hook's own
// cwd, as Claude Code resolves the project. The protected files (R3-2) are
// the log the hook writes to (with SQLite's -wal, -shm and -journal files and its .lease lock file),
// the project's `.mcp.json`, `.claude/settings.json` and
// `.claude/settings.local.json`, and the user's `~/.claude/settings.json`,
// `~/.claude/settings.local.json` and `~/.claude.json` (R3-14), together with
// any folder holding one of them strictly inside the project or the home
// folder (`rm -rf .claude`, `rm -rf ~/.engram`: R3-13). With `--server` the
// hook cannot see the log the server writes (card RV5, finding RV-SRF-9):
// `--db` names the server's workspace and is refused, so the default path was
// protected instead of the real one. `--protect <file>` names it (and any
// other file to guard), with the same SQLite companions; docs/dogfood.md has
// members pass the log `engram serve --db` names.
// Card E8.20 adds the places Engram's own files lie (secret-places.ts, the
// list the MCP tools refuse too): `secrets/`, `exports/`, `audit/` and
// keys.json in the workspace's .engram folder, <home>/.engram-keys, and both
// harnesses' config files. Its limit (finding E8.20-5), narrowed by card
// HOOK2 (ADR 0014's amendment of 2026-12-04): core's shell check reads the
// variables it knows ($HOME, USERPROFILE, $PWD after a cd), globs, a
// recursive read or an archive of an ancestor (`grep -r ~`, `find ~ -exec`),
// a link made to one, and computed or decoded text that becomes a command or
// a path. A script or program run by name, a path a program builds at run
// time and a link a program run by name makes stay out of reach: the check
// guards against accidental reach and a naive bypass, not an adversarial
// agent, whose shell runs as the same OS user, so the keys' owner-only files
// stop other OS users, not the agent.
import { join, resolve } from "node:path";
import type { HookHarness, HookScope } from "@engram/mcp/hook-check";
import { dbTarget, MEMORY_DB } from "@engram/server/db-target";
import { codexHome } from "./harness-settings.ts";
import { unrecordedPath } from "./hook-notes.ts";
import type { Io } from "./run.ts";
import { guardedPaths } from "./secret-places.ts";

/** What of an Io a hook's scope is read from. */
export type HookIo = Pick<Io, "cwd" | "home" | "env">;

/** `engram hook <harness>`'s flags as they are parsed: its registry entry's, without the words of a form (test/registry.test.ts holds the two equal). */
export const HOOK_FLAGS = {
  db: { type: "string" },
  policy: { type: "string" },
  root: { type: "string", multiple: true },
  protect: { type: "string", multiple: true },
  as: { type: "string" },
  otlp: { type: "string" },
  "export-jsonl": { type: "string" },
  server: { type: "string" },
} as const;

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

/** The project a call runs in and all that is guarded there. */
export function hookScope(
  harness: HookHarness,
  values: {
    root?: string[] | undefined;
    protect?: string[] | undefined;
    db?: string | undefined;
  },
  input: { cwd?: string },
  io: HookIo,
): { project: string; scope: HookScope } {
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
  return {
    project,
    scope: { roots, protect, cwd: project, home: io.home, below: [project, io.home] },
  };
}
