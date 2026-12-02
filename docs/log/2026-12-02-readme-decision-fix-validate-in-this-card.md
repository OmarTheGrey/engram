---
date: 2026-12-02
author: claude-agent
type: decision
card: README
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/validate.ts
  - docs/tasks/README.md
supersedes: none
---

**What.** The finding README-1 bug is fixed in this card instead of a card of its own.

**Why.** The card's video must show a policy test in the TUI, which was impossible on main. The fix is small and touches no policy logic: it adds a table that names the subcommands' own parse and prepare.

**Result.** `SUBCOMMANDS` in validate.ts maps `policy test` to `POLICY_TEST` and `policy diff` to `POLICY_DIFF`, each checked on the words after both. A bare `policy` and every other command are checked as before.

**Consequence.** The PR touches the TUI, so the cli package's whole vitest project and the TUI e2e test are among its gates. If this is wrong, the fix would move to its own PR and the recording would wait on it.
