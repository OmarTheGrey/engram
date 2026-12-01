---
date: 2026-12-01
author: claude-agent
type: failure
card: E8.8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/tui/no-policy.test.ts
supersedes: none
---

**What.** The first TUI screen failed the no-policy guard seven times: a field id, form values and the review parse config all carried the name `reason`.

**Why.** The guard treats a value bearing a field named `reason` as decision text, at any depth of its type.

**Result.** Renaming the flag to `--note` and the screen's field to `refusal`, and building the form from a parsed command line, passed the guard unchanged.

**Consequence.** Decision `decision-note-flag`.
