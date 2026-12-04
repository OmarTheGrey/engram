---
date: 2026-12-04
author: claude-agent
type: decision
card: HOOK2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/snippets.ts
  - packages/core/src/no-bypass.ts
supersedes: none
---

**What.** The installer writes `timeout: 60` for both harnesses, and the check refuses unread a command over 65,536 characters that names a protected anchor.

**Why.** Both harnesses default to 600 s and block a timed-out hook only under `onFailure: "block"`; 60 s is far above the check's cost (under 0.5 s at 1,000 heredoc lines) while short enough not to stall an agent. 64 KiB is past any command an agent types and far below where the reading slows.

**Result.** 16 TUI frame goldens, the Codex fixture and two installer tests carry the field.

**Consequence.** If 60 s is short on a loaded machine, a timeout blocks (fail closed) on current harness versions.
