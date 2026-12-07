---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/parity.test.ts
supersedes: none
---

**What.** In a full run of the CLI project, "expired-grantee (person:eve) through the tui" timed out at 30,011 ms.

**Why.** Each of those tests runs every probe of every command for one actor through the TUI; card TW8 adds two probes per canary id (`twin confirm` and its `--check`), and the machine was running other cards' suites at once. Alone it passes in well under the limit.

**Result.** The per-actor probe tests take a 120 s timeout; nothing else changed.

**Consequence.** The next command with probes per id does not trip it.
