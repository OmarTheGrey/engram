---
date: 2026-12-02
author: claude-agent
type: change
card: README
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/validate.ts
  - packages/cli/test/tui/validate-policy.test.ts
supersedes: none
---

**What.** The TUI's form check now uses the subcommands' own checks, with three tests.

**Why.** Finding README-1.

**Result.** `pnpm exec vitest run packages/cli/test/tui/validate-policy.test.ts`: 3 passed. A policy test and a policy diff that the plain command runs (exit 0) now pass the check. Each run with its required input missing is refused with the plain command's own message and exit 2. A bare `policy` with an extra argument is still refused. Before the fix, the first two tests failed, which serves as the mutation check.

**Consequence.** Policy test and policy diff run from the palette, the policy screen and line mode.
