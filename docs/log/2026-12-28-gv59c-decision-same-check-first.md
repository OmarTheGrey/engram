---
date: 2026-12-28
author: claude-orchestrator
type: decision
card: GV59
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/hook-short.ts
  - packages/core/src/no-bypass/local.ts
  - packages/cli/test/hook-compare.ts
supersedes: none
---

**What.** The hook's short path is the full check itself, run in the process the harness waits for, and it may answer only that it found nothing.

**Why.** A list of harmless commands would be a second policy that drifts from the first. A disk call in that process could not be ended, so it asks only of drives the process was read from, or of local mounts.

**Result.** On every recorded input, every text the hook's tests name and 10,000 generated calls, it let nothing go on that the hook before it stopped, and the full hook answered as before. It took over 95 in 100 of the calls that go on.

**Consequence.** macOS always takes the full hook, since nothing there says which mounts are local without asking them.
