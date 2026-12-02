---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/asks.ts
supersedes: none
---

**What.** Settled, for E9.14-3: the confirmation names the person scope, its items, versions and store records, and its content in earlier events, then the handovers and the receipt, and asks for the person typed.

**Why.** The user types what is erased; the dialog states what the command does, never a policy decision.

**Result.** A command line without `--person` (the CLI refuses it) shows `the person scope` and asks for those words.

**Consequence.** Nothing.
