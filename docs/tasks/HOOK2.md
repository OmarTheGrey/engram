# HOOK2 The shell check follows variables, globs, walks and computed commands to a protected path

Status: done on branch a5-hook2, awaiting review. Paths: packages/core/src/no-bypass.ts, packages/core/src/no-bypass/computed.ts, packages/core/src/no-bypass/paths.ts, packages/core/test/unit/no-bypass-hook2.test.ts, packages/core/test/property/no-bypass-reach.test.ts, packages/mcp/test/hook2.test.ts, docs/decisions/0014-no-bypass.md, docs/tasks/backlog.md, docs/log/2026-12-04-hook2-*.md.

From: the review of card E8.20 (2026-12-04). The lead wants an agent to run the whole platform through the MCP (cards E8.18 to E8.20, the lead's words of 2026-12-04: "i want you to overhaul the mcp to be extremely agent-native and have it so that engram is fully usable easily by any agent harness through the mcp"), so an agent can now create keys, written to `secrets/` beside the log and to `<home>/.engram-keys`. Card E8.20 adds those folders to the PreToolUse hook's protected list. The review probed the hook and found these shell commands allowed for both Claude Code and Codex, each reaching a protected path: `cat $HOME/.engram-keys/x`, `gc $env:USERPROFILE\.engram-keys\x`, `cat ~/.engram-k*/x`, `grep -r PRIVATE ~`, `find ~ -name '*.pem' -exec cat {} +`, `tar czf out.tgz ~` and `cat $(echo ...)`. Lane: product. Effort: M.

Goal: core's shell check (`shellBypass` in `packages/core/src/no-bypass.ts`) denies a command that reaches a store root or a protected path through (a) environment variables for the home folder and the common folders, (b) globs and wildcards, (c) a recursive or whole-tree operation on an ancestor of a protected path, and (d) command substitution, `eval`, a shell's script argument, here-strings and encoded PowerShell, failing closed on what it cannot judge; and states exactly what stays out of reach.

Why: a key or the log read through a shell bypasses the plane's read filter and hands the agent a credential (ADR 0014, decision D10; ADR 0022). Decisions live in core (AGENTS.md rule 1), so the hooks of both harnesses and the pi extension gain the same rules with no policy logic of their own.

Steps:

1. Tests first in core: each probe above denied under the hook's two checks and both shell readings; a benign command of each class allowed (the false-positive budget); a property test over generated paths and quoting styles.
2. Variables: `$HOME`, `${HOME}`, `$env:USERPROFILE`, `%USERPROFILE%`, `%HOMEDRIVE%%HOMEPATH%`, `$env:APPDATA`, `%APPDATA%`, `%LOCALAPPDATA%` and the others the check knows (and any the caller names, `BypassCheck.vars`), assignments made in the command itself, and an unknown variable read conservatively.
3. Globs: `~` expanded before a glob is matched, `**` as any depth, a glob that could name an ancestor of a protected path judged as that ancestor.
4. Walks: a whole-tree operation over a folder holding a protected path is a hit outside the project; more walkers (`7z`, `robocopy`, `xcopy`, `Compress-Archive`, `findstr /s`, `dir /s`); list-only walks decided and recorded.
5. Computed text: decoders and executors of computed text, undecodable encoded PowerShell, interpreter one-liners matched on their literals.
6. The amendment to ADR 0014, log entries, a backlog row for what is left.

Files: packages/core/src/no-bypass.ts, packages/core/src/no-bypass/paths.ts, packages/core/src/no-bypass/computed.ts (new), packages/core/test/unit/ (new test files), packages/mcp/test/ (a test that both harnesses deny the probes, no source change), docs/decisions/0014-no-bypass.md, docs/tasks/HOOK2.md, docs/tasks/backlog.md, docs/log/

Depends on: E8.17 (Codex's hook), E8.18 (merged). Card E8.20, built at the same time, adds the key folders to the hook's protected list in `packages/cli/src/hook.ts` and `packages/cli/src/secret-places.ts`; this card does not touch the CLI, so the two merge cleanly, and its tests name the key folders themselves.

Decision: an amendment to ADR 0014, dated 2026-12-04, "proposed by card HOOK2; for acceptance under the lead's delegation".

Acceptance: `ENGRAM_OFFLINE=1 pnpm exec vitest run packages/core/test/unit/no-bypass-hook2.test.ts packages/core/test/property/no-bypass-reach.test.ts packages/mcp/test/hook2.test.ts`

Guard: no registered condition, preset or config changes (the shell check is reached by no hypothesis's runner path); every MANIFEST row whose inputs reach `packages/core/src/no-bypass.ts` is rerun alone and its sha256 shown unchanged. The pi extension's `user_bash` and `tool_call` tests pass unchanged.

Out of scope: the CLI hook's protected list (card E8.20); a schema change (rule 5); a path assembled by a program at run time; a shell, interpreter or script file the command runs by name.
