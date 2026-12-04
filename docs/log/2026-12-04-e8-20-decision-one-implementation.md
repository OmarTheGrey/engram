---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/context.ts
  - packages/cli/src/tui/runner.ts
supersedes: none
---

**What.** A local tool runs its own CLI command through `run` with what it prints captured (`runCli`), with `--json` where the command has it, rather than calling the command's internals.

**Why.** The brief asks that each tool call the same function its command calls. Running the command as typed keeps its flags' checks, refusals and exit codes identical without refactoring a dozen command modules, as the TUI's runner already does for every action.

**Result.** Exit 2 and an error without JSON become a refusal naming the command's message; any other run that printed JSON is an answer whose verdict the exit code names (OK, FAILED, UNSIGNED; valid, invalid, unchecked).

**Consequence.** A change to a command's JSON changes its tool's structured answer; the tool tests pin the fields they use.
