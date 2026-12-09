---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tui/twin.test.ts
  - packages/cli/test/operator-key.test.ts
  - scripts/test/no-docker.test.ts
supersedes: none
---

**What.** On the rebased branch the CLI project failed three tests: two timed out at 30 seconds (`tui/twin.test.ts`, the profile screen's acts; `operator-key.test.ts`, doctor naming the key), and a third in `tui/twin.test.ts` found no retire folder because the first had stopped mid-way. Earlier, the scripts project's no-Docker scan failed once while another process wrote files.

**Why.** Three builders ran heavy gates on one machine at once (card TW17's pytest and installs were running), as the round 3 addendum warns.

**Result.** Each file passes alone: `tui/twin.test.ts` and `operator-key.test.ts` (17 tests), and the scripts project (655 tests). No code changed.

**Consequence.** None.
