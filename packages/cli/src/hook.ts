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
// (no-bypass/cost.ts), and the log is not opened for a call that goes on. As a
// harness runs it the hook is watched (hook-guard.ts) by a process that opens
// no log and, since card GV59c, first asks whether it can prove the call
// harmless (hook-short.ts). It starts this one as `engram hook decide`, which
// says a block before it opens the log to record it, so a log that is locked,
// slow or gone still blocks, and the reason says that the record was not seen
// made; and as `engram hook late` to record a call this one could not decide
// in time. The plane is loaded only to record. When the log does not take the
// block a line is left for `engram doctor` (hook-notes.ts).
//
// What it guards and by which paths is ./hook-scope.ts.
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
import type { Bypass } from "@engram/core";
import {
  ENGRAM_FILES,
  type HookDeny,
  type HookHarness,
  harnessBypass,
  hookDeny,
  isEngramToolCall,
  isHarnessInput,
  type PreToolUseInput,
  recording,
  unrecorded,
} from "@engram/mcp/hook-check";
import { UsageError } from "@engram/server/db-target";
import { HARNESSES, HOOK_AGENT } from "./harness-settings.ts";
import { EARLY, GOES_ON, LOST, RECORD_MS } from "./hook-guard.ts";
import { type Lost, noteUnrecorded } from "./hook-notes.ts";
import { HOOK_FLAGS, type HookIo, hookProject, hookScope } from "./hook-scope.ts";
import { parse } from "./parse.ts";
import type { Io } from "./run.ts";

export { governingFiles, hookProject } from "./hook-scope.ts";

async function readAll(stream: NodeJS.ReadableStream): Promise<string> {
  // Joined before it is decoded: a letter may lie across two chunks.
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

/** The flags that say where a block is recorded, as the hook was given them. */
type RecordFlags = Partial<
  Record<"db" | "policy" | "server" | "otlp" | "export-jsonl", string | undefined>
>;

/** Records a block as the principal `as` over the workspace the flags name; the deny either way. */
async function recordHere(
  found: Bypass,
  as: string,
  flags: RecordFlags,
  io: Io,
): Promise<HookDeny> {
  const failed = (why: string) => noteUnrecorded(io, found, as, why);
  // What the hook guards beside the log is no flag of the workspace a block is recorded in.
  const { db, policy, server, otlp, "export-jsonl": jsonl } = flags;
  const [{ buildActor }, { connect }, { recordBlock }] = await Promise.all([
    import("./setup.ts"),
    import("./connect.ts"),
    import("@engram/mcp/hook"),
  ]);
  const actor = buildActor({ as }, undefined, "model");
  let conn: ReturnType<typeof connect>;
  try {
    conn = connect(
      io,
      {
        ...(db === undefined ? {} : { db }),
        ...(policy === undefined ? {} : { policy }),
        ...(server === undefined ? {} : { server }),
        ...(otlp === undefined ? {} : { otlp }),
        ...(jsonl === undefined ? {} : { "export-jsonl": jsonl }),
      },
      // Card GV59d4: a hook leaves the timeline's tables to whoever keeps the log.
      () => ({ db, policy, requireStore: false, timeline: "leave" }),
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

/** Records a block, and says so: a failure of any kind is still the deny, and is left for doctor. */
async function record(found: Bypass, as: string, flags: RecordFlags, io: Io): Promise<HookDeny> {
  try {
    return await recordHere(found, as, flags, io);
  } catch (e) {
    io.err(`engram hook: ${message(e)}\n`);
    noteUnrecorded(io, found, as, message(e));
    return hookDeny(unrecorded(found, message(e)));
  }
}

/** Says a block before its record is made, and waits until it is said: opening a log may stop this process. */
async function sayFirst(found: Bypass, as: string, io: Io): Promise<void> {
  const why = "the process that records it failed";
  const lost: Lost = {
    store: found.store,
    ...(found.route === undefined ? {} : { route: found.route }),
    as,
    why,
    deny: hookDeny(unrecorded(found, why)),
  };
  const text = `${EARLY}${JSON.stringify(hookDeny(recording(found, RECORD_MS)))}\n${LOST}${JSON.stringify(lost)}\n`;
  if (io.stdout === undefined) io.out(text);
  else await new Promise<void>((done) => io.stdout?.write(text, () => done()));
}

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

/** What a harness's call on stdin comes to: nothing, a deny of what cannot be read, or a bypass to record and deny. */
export function decideCall(
  harness: HookHarness,
  values: Parameters<typeof hookScope>[1],
  text: string,
  io: HookIo,
): { deny: HookDeny } | { found: Bypass; project: string } | undefined {
  let input: PreToolUseInput;
  try {
    const parsed: unknown = JSON.parse(text);
    // The Engram server's own tools are the governed path, whatever their arguments hold.
    if (isEngramToolCall(parsed)) return undefined;
    if (!isHarnessInput(harness, parsed))
      return { deny: hookDeny("engram: the hook input is not a PreToolUse object") };
    input = parsed;
  } catch (e) {
    return { deny: hookDeny(`engram: the hook input is not JSON: ${message(e)}`) };
  }
  const { project, scope } = hookScope(harness, values, input, io);
  const found = harnessBypass(harness, input, scope);
  return found === undefined ? undefined : { found, project };
}

export async function hookCommand(args: string[], io: Io): Promise<number> {
  if (args[0] === "install")
    return (await import("./hook-install.ts")).installCommand(args.slice(1), io);
  /** Run by the process that watches it: a block is said once before it is recorded, too. */
  const deciding = args[0] === "decide";
  const late = args[0] === "late";
  const { values, positionals } = parse(deciding || late ? args.slice(1) : args, HOOK_FLAGS, true);
  const [named, ...rest] = positionals;
  if (named === undefined || rest.length > 0 || !(HARNESSES as readonly string[]).includes(named))
    throw new UsageError(`give the harness: engram hook ${HARNESSES.join(" | ")} | install`);
  const harness = named as HookHarness;
  const as = values.as ?? HOOK_AGENT[harness];
  if (io.stdin === undefined) throw new UsageError("engram hook reads the hook's JSON on stdin");
  const print = (deny: ReturnType<typeof hookDeny>) => io.out(`${JSON.stringify(deny)}\n`);

  if (late) {
    const command = callIn(await readAll(io.stdin));
    const cwd = hookProject(harness, io);
    await recordHere({ command, store: ENGRAM_FILES, route: "unread" }, as, values, { ...io, cwd });
    return 0;
  }
  try {
    const decided = decideCall(harness, values, await readAll(io.stdin), io);
    if (decided === undefined) {
      if (deciding) io.out(GOES_ON);
      return 0;
    }
    if ("deny" in decided) {
      print(decided.deny);
      return 0;
    }
    const { found, project } = decided;
    if (deciding) await sayFirst(found, as, io);
    // What the record's own opening says is for no harness: the answer has the reason.
    const quiet = deciding ? { err: () => undefined } : {};
    print(await record(found, as, values, { ...io, cwd: project, ...quiet }));
    return 0;
  } catch (e) {
    print(hookDeny(`engram: the hook failed, so the call is refused: ${message(e)}`));
    io.err(`engram hook: ${message(e)}\n`);
    return 0;
  }
}
