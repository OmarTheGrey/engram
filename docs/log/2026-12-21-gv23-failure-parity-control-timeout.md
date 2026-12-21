---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV23
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/parity.test.ts
supersedes: none
---

**What.** The focused re-review found the parity suite's two positive control tests timing out at the default 30 seconds, in the combined run and again when run alone on a busy machine. The fix pass had counted them among the failures load explained.

**Why.** Each control runs every probe of every command, as the per-actor tests beside them do, and card GV23 added two guard stats probes and a setup that guards with every probe actor. The per-actor tests already had 120 seconds; the controls kept the default.

**Result.** The controls now take the same 120 second timeout, with a comment saying why. With a longer timeout both passed in about 126 seconds, no leak.

**Consequence.** A test that runs `probeAll` takes the raised timeout.
