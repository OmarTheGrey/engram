# ADR XXXX: Installing Engram into any harness, and the skill

Status: proposed, 2026-12-04
Deciders: drafted by card E8.19; for acceptance under the lead's delegation

## Context

The lead asked on 2026-12-04: "i want you to overhaul the mcp to be extremely agent-native and have it so that engram is fully usable easily by any agent harness through the mcp, then create a robust skill for using engram to be given to any harness with the mcp to use the project flawlessly with no human input needed", and amended it the same day: "no i dont want the mcp to leave anything to the user everything should be available to do via the agent using engram to use the platform fully without exceptions". Card E8.18 makes the server agent-native (its own ADR); this ADR is card E8.19's: how Engram gets into a harness, and what the agent is taught.

It builds on ADR 0022 (other harnesses through MCP, and its amendment of 2026-11-28 for the Codex hook), ADR 0004 decision D4 and ADR 0042 (the server's actor is fixed at launch, source `model`), ADR 0015 decision D13 (condition C7's four definitions), ADR 0026 and ADR 0049 (the review rules the plane still enforces under delegation), ADR 0037 (nothing is copied here: the idempotent-installer idea is obsidian-second-brain's, MIT, already recorded for card E8.17). It contradicts none of them.

## Decision

1. **One command, nine harnesses.** `engram mcp install <harness>` for claude-code, codex, cursor, vscode, gemini, windsurf, opencode, claude-desktop and generic. Where each harness reads its MCP config, its skills and its always-loaded instructions was read from each harness's own documentation on 2026-12-04; the table, with its URLs, is in `docs/tasks/E8.19.md`. The project's files by default, `--user` for the user's.

2. **What is edited and what is only printed.** The installer edits a file only where the harness documents it and the file is the harness's configuration, not its state. Printed only: Claude Code's user scope (`~/.claude.json` is Claude Code's own state file; the `claude mcp add-json --scope user` line is printed), Windsurf's MCP config (its place is in flux between `~/.codeium/windsurf/mcp_config.json` and Devin Desktop's `.devin/mcp_config.json`), Claude Desktop without `--user` (it has no project file), and `generic` (an unknown harness: the standard `mcpServers` entry). `--print` prints for any harness and writes nothing.

3. **How a file is edited.** As the hook installer of card E8.17: one entry named `engram`, merged into the file with every other key kept, known by its name and replaced in place, never duplicated; a temporary name renamed over the file; one backup named by the old content's sha256; a link, a non-regular file, an unparseable file or a file of another shape refused; every check before the first write, so a refusal writes nothing; a run that changes nothing writes nothing. JSON with comments (JSONC) is refused with the entry printed, since rewriting it would drop the comments.

4. **TOML without a library.** Codex's config is TOML. The installer writes its own `[mcp_servers.engram]` table, marked by a comment line, only when no table names the server, and rewrites it only when it carries the marker. Any other definition (an unmarked table, a dotted key, an inline `mcp_servers`) is refused with the table printed. A small scanner classifies lines (headers, keys, comments, strings and arrays that span lines) and refuses a file it cannot read; no TOML library is added (rule 11), since only the installer's own table is ever written. A test reads the result back with Python's `tomllib`.

5. **The skill and its place.** The skill is `packages/mcp/skill/engram/` (`SKILL.md` and `references/`), copied to the folder the harness reads: `.claude/skills/` (Claude Code), `.agents/skills/` (Codex), `.cursor/skills/`, `.github/skills/` (VS Code; `~/.copilot/skills/` for the user), `.gemini/skills/`, `.windsurf/skills/`, `.opencode/skills/`, and the project's `.engram/skill/` for `generic`. Claude Desktop takes skills uploaded in its settings, so the folder's path is printed. The folder is the installer's: a manifest of its files' hashes marks it, a folder of that name without one is refused, and a file an earlier run wrote that the skill no longer has is removed.

6. **The rules pointer.** A skill loads when its description matches the task, and not every harness shows a server's instructions to the model, so the five rules that matter most are also written where the harness always loads instructions: its own file where it loads a rules folder (`.claude/rules/engram.md`, `.cursor/rules/engram.mdc` with `alwaysApply: true`), else a marked block (`<!-- engram:begin ... -->` to `<!-- engram:end -->`) in `AGENTS.md` or `GEMINI.md`, never a byte outside it. `--no-rules` leaves it out; `--no-skill` leaves out the skill.

7. **The identity default.** `--as` when given; otherwise `person:<the OS user name>` (from USER, USERNAME or LOGNAME, lowercased, other characters replaced), with `--member` that scope written out, and the report says it was a default. A `--root` without `--owner` gets the person's name as owner, since `engram mcp` refuses a files store without one. The server keeps source `model` (ADR 0004 D4); the entry names no credential.

8. **No human step left.** For Claude Code the installer also adds `engram` to `enabledMcpjsonServers` in `.claude/settings.local.json` (Claude Code's own setting for approving a project server), unless the person listed it in `disabledMcpjsonServers`. It does not mark a Codex project or a Gemini folder trusted: trust covers the whole project, not this server, so the report says where that trust is given. With `--hook` on claude-code or codex it runs the hook installer itself (card E8.17), no code duplicated. Under delegated authority (card E8.18), a workspace in process needs nothing more; for a served workspace, keys are card E8.20's.

9. **A core E8.20 can serve.** `installEngram(request, host)` prints nothing and returns a report (each file, its action, its backup, the entry as text, notes); the command is a thin wrapper. Card E8.20 serves it as an MCP tool.

10. **Executable examples.** Every example tool call in the skill is an `engram-call` block (tool, arguments, expected outcome class); card E8.19's phase B runs each through the MCP client against a scratch workspace, so an example that stops working fails the build, and generates `references/tools.md` from the agent profile's tool list.

## Consequences

- Any harness that reads `mcpServers`, `servers`, opencode's `mcp` or Codex's `[mcp_servers]` is one command from a governed memory, and its agent from a skill that teaches every operation.
- Harness documentation moves (Cursor's pages now redirect to Grok Build's, VS Code marks its editor-managed harness deprecated, opencode has a V2 config). The table records the date; the installer's per-harness layout is one function to change.
- The installer can change the server's launch identity, which the hook guards against a model editing `.mcp.json` directly. Served as a tool (card E8.20), it must not let the agent name another principal than the session's own (`docs/log/2026-12-04-e8-19-finding-install-tool-identity.md`).
- Nothing registered moves: the c7 profile, packages/tag and packages/pi-extension are untouched, and no MANIFEST row reads the installer.
