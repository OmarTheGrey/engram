---
date: 2026-12-02
author: claude-agent
type: finding
card: README
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/validate.ts
  - packages/cli/test/tui/validate-policy.test.ts
supersedes: none
---

**What.** Recording the video found that the terminal interface refused every `policy test` and `policy diff` before the call (finding README-1).

**Why.** The video's script runs a policy test from the palette, as a person would.

**Result.** The form showed `Unexpected argument 'test'. This command does not take positional arguments` with a valid suite, though `engram policy test suite.yaml --policy policy.yaml` passes 22 of 22 cases from the shell. `refusalOf` in `packages/cli/src/tui/validate.ts` picked the parse and prepare by the command's first word, so both subcommands of card E2.20 were checked as a bare `engram policy` (no positionals, no `--candidate`). Line mode uses the same check, so it refused them too. The new test failed for that reason before the fix: `expected 'Unknown option \'--candidate\'' to be undefined`.

**Consequence.** Fixed in this card (decision entry `fix-validate-in-this-card`).
