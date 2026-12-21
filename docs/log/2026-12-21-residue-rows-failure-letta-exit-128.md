---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: TW18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/adapters/src/letta/git.ts
  - packages/adapters/src/letta/index.ts
  - packages/adapters/test/letta/git-failure.test.ts
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json"
supersedes: none
---

**What.** On 2026-12-14 a rerun of `h3-erasure-residue` died in its postgres/letta run with `letta adapter: git commit failed (exit 128): no message`, under machine load.

**Why.** Git's own exit 128 always prints a `fatal:` line, and this one printed nothing. `runGit` (`packages/adapters/src/letta/git.ts`) spawns git with a 60-second timeout and reports a child killed by a signal as code 128 (`code ?? (signal ? 128 : 1)`), so the likeliest cause is a commit outlasting 60 seconds, killed by Node. The adapter supplies a fallback identity and retries a held `index.lock`.

**Result.** The rerun of 2026-12-21, alone, under the same kind of load, finished all eight runs in 19 minutes with exit 0.

**Consequence.** Changed in the same branch: `runGit` returns the signal and whether its 60-second timer fired, and both error messages go through `gitFailure`, which says `killed by SIGTERM after the 60-second limit`. Tested with a fake runner.
