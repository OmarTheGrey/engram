// `engram hook claude-code` (ADR 0022, plan decision 6): the Claude Code
// PreToolUse hook. It reads the hook's JSON from stdin, asks core whether the
// call is a bypass (packages/mcp/src/hook.ts), records a block through the
// client, and prints Claude Code's deny decision on stdout; it prints nothing
// for any other call. It exits 0 either way: the decision is in the JSON
// (Claude Code reads it on exit 0 only, and lets the call through on any exit
// but 0 and 2). Every failure after the flags are read is a deny printed on
// stdout with exit 0: input it cannot read or that is not a PreToolUse
// object (review finding R3-6), and any error while deciding.
//
// In time (card GV65). A harness gives a hook some seconds, and one that does
// not block on a hook that outlasts them lets the call through. So the call is
// decided first, from its own text and the disk, under core's budget
// (no-bypass/cost.ts), and the log is not opened for a call that goes on. A
// block is then recorded by a process of its own (`engram hook record`, no
// command of a person's), which this one waits for RECORD_MS at most: a log
// that is locked, slow or gone still blocks, and the reason says that the
// record was not seen made. That process is left to finish, and leaves a line
// for `engram doctor` (hook-notes.ts) when the log does not take the block.
// As a harness runs it the hook is watched by a process that loads nothing
// (hook-guard.ts): it starts this one as `engram hook decide`, which says a
// block once before it is recorded, and `engram hook late` to record a call
// this one could not decide in time.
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
//
// `engram hook codex` (card E8.17) is the same hook for Codex, with Codex's
// reading of the input (packages/mcp/src/hook.ts) and Codex's paths: Codex
// starts a hook in the session's folder and exports no project variable, so
// `--root` and a relative `--db` resolve against the hook's own cwd. The
// protected files are the log, the project's `.codex/config.toml` (the MCP
// server's launch identity) and `.codex/hooks.json` (this hook), and the
// Codex home's `config.toml` and `hooks.json` (`$CODEX_HOME`, else
// `~/.codex`, by core's location table: codexHomeOf, in ./harness-settings.ts), with any folder holding
// one strictly inside the project or the home. Its default actor is
// `agent:codex`. `engram hook install` is ./hook-install.ts.
import { join, resolve } from "node:path";
import { type Actor, type Bypass, ENGRAM_FILES } from "@engram/core";
import {
  type HookDeny,
  type HookHarness,
  harnessBypass,
  hookDeny,
  isEngramToolCall,
  isHarnessInput,
  type PreToolUseInput,
  recordBlock,
  recording,
  unrecorded,
} from "@engram/mcp";
import { parse } from "./commands.ts";
import { connect } from "./connect.ts";
import { codexHome, HARNESSES, HOOK_AGENT } from "./harness-settings.ts";
import { EARLY } from "./hook-guard.ts";
import { noteUnrecorded, unrecordedPath } from "./hook-notes.ts";
import { OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import { guardedPaths } from "./secret-places.ts";
import { buildActor, dbTarget, MEMORY_DB, UsageError } from "./setup.ts";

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

async function readAll(stream: NodeJS.ReadableStream): Promise<string> {
  // Joined before it is decoded: a letter may lie across two chunks.
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

/** How long a block waits to see its record made, in ms: with the decision, well inside a hook's 60 s. */
export const RECORD_MS = 5_000;

/** The flags that say where a block is recorded, as the hook was given them. */
type RecordFlags = Partial<
  Record<"db" | "policy" | "server" | "otlp" | "export-jsonl", string | undefined>
>;

/** Records a block over the workspace the flags name; the deny either way. */
async function recordHere(
  found: Bypass,
  actor: Actor,
  flags: RecordFlags,
  io: Io,
): Promise<HookDeny> {
  const failed = (why: string) => noteUnrecorded(io, found, actor.id, why);
  let conn: ReturnType<typeof connect>;
  try {
    conn = connect(
      io,
      flags,
      () => ({ db: flags.db, policy: flags.policy, requireStore: false }),
      (ws) => ws.open(),
    );
  } catch (e) {
    io.err(`engram hook: ${message(e)}\n`);
    failed(message(e));
    return hookDeny(unrecorded(found, message(e)));
  }
  try {
    return await recordBlock(found, { client: conn.client, actor, failed });
  } finally {
    conn.close();
  }
}

/** `engram hook record`: the process a block is recorded by; its deny on stdout, for the hook that waits. */
async function recordCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS.hook, false);
  if (io.stdin === undefined) throw new UsageError("engram hook record is run by engram hook");
  const { found, actor } = JSON.parse(await readAll(io.stdin)) as { found: Bypass; actor: Actor };
  io.out(JSON.stringify(await recordHere(found, actor, values, io)));
  return 0;
}

/** Records a block apart when the process can start another, waiting RECORD_MS at most, else here. */
async function record(found: Bypass, actor: Actor, flags: RecordFlags, io: Io): Promise<HookDeny> {
  if (io.apart === undefined) return recordHere(found, actor, flags, io);
  const args = ["db", "policy", "server", "otlp", "export-jsonl"].flatMap((name) => {
    const value = flags[name as keyof RecordFlags];
    return value === undefined ? [] : [`--${name}`, value];
  });
  const said = await io.apart(
    ["hook", "record", ...args],
    JSON.stringify({ found, actor }),
    io.cwd,
    RECORD_MS,
  );
  try {
    if (said === undefined) return hookDeny(recording(found, RECORD_MS));
    const answer: unknown = JSON.parse(said);
    if (isDeny(answer)) return answer;
  } catch {
    // Not an answer: said below.
  }
  const why = "the process that records it failed";
  noteUnrecorded(io, found, actor.id, why);
  return hookDeny(unrecorded(found, why));
}

/** Whether a recorder's answer is a deny: nothing else of it is ever printed. */
const isDeny = (value: unknown): value is HookDeny => {
  const said = (value as Partial<HookDeny> | null)?.hookSpecificOutput;
  return (
    said?.hookEventName === "PreToolUse" &&
    said.permissionDecision === "deny" &&
    typeof said.permissionDecisionReason === "string"
  );
};

/** What of a call a refusal that did not read it is recorded as: the command, or the tool's name. */
function callIn(text: string): string {
  try {
    const { tool_name, tool_input } = JSON.parse(text) as PreToolUseInput;
    return String(tool_input?.command || tool_name || "a tool call");
  } catch {
    return "a tool call";
  }
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function hookCommand(args: string[], io: Io): Promise<number> {
  if (args[0] === "install")
    return (await import("./hook-install.ts")).installCommand(args.slice(1), io);
  if (args[0] === "record") return recordCommand(args.slice(1), io);
  /** Run by the process that watches it: a block is said once before it is recorded, too. */
  const deciding = args[0] === "decide";
  const late = args[0] === "late";
  const { values, positionals } = parse(
    deciding || late ? args.slice(1) : args,
    OPTIONS.hook,
    true,
  );
  const [named, ...rest] = positionals;
  if (named === undefined || rest.length > 0 || !(HARNESSES as readonly string[]).includes(named))
    throw new UsageError(`give the harness: engram hook ${HARNESSES.join(" | ")} | install`);
  const harness = named as HookHarness;
  if (io.stdin === undefined) throw new UsageError("engram hook reads the hook's JSON on stdin");
  const print = (deny: ReturnType<typeof hookDeny>) => io.out(`${JSON.stringify(deny)}\n`);

  let input: PreToolUseInput;
  if (late) {
    const command = callIn(await readAll(io.stdin));
    const actor = buildActor({ as: values.as ?? HOOK_AGENT[harness] }, undefined, "model");
    const cwd = hookProject(harness, io);
    await recordHere({ command, store: ENGRAM_FILES, route: "unread" }, actor, values, {
      ...io,
      cwd,
    });
    return 0;
  }
  try {
    const parsed: unknown = JSON.parse(await readAll(io.stdin));
    // The Engram server's own tools are the governed path, whatever their arguments hold.
    if (isEngramToolCall(parsed)) return 0;
    if (!isHarnessInput(harness, parsed)) {
      print(hookDeny("engram: the hook input is not a PreToolUse object"));
      return 0;
    }
    input = parsed;
  } catch (e) {
    print(hookDeny(`engram: the hook input is not JSON: ${message(e)}`));
    return 0;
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
    if (found === undefined) return 0;
    if (deciding) io.out(`${EARLY}${JSON.stringify(hookDeny(recording(found, RECORD_MS)))}\n`);
    print(await record(found, actor, values, { ...io, cwd: project }));
    return 0;
  } catch (e) {
    print(hookDeny(`engram: the hook failed, so the call is refused: ${message(e)}`));
    io.err(`engram hook: ${message(e)}\n`);
    return 0;
  }
}
