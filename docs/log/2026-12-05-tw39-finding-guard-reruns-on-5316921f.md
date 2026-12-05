---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW39
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/configs/x1-h1-gatemem.json
  - research/configs/x1-h1-mem-inv.json
  - research/configs/b3-gatemem-plane.json
  - packages/runner/src/journal.ts
supersedes: none
---

**What.** After the fix pass, the guard was rerun on the branch rebased onto main at 5316921f (TW48, #259). The commit was 981b9981.

**Why.** The first reruns predate two rebases.

**Result.**
- Each row regenerated to its sha256: `h1-gate-mutation-audit` 842da604..., `h1-policy-cases` 4421fd16..., `h1-c4-walk` 479f2419..., `h1-consent-gate` 3b0a06f4..., `h1-leakage` 01343083....
- `make run` replayed `x1-h1-gatemem` (C3 and C4 among its conditions, 56 cassette calls), `x1-h1-mem-inv` (49) and `b3-gatemem-plane` (18), each with 0 new calls.
- The same runs in a worktree of main itself wrote byte-identical `results`, `events`, `usage` and `summary` files. Only `run.json`'s fingerprint differs, because it hashes the absolute data path.
- `make bench BENCH=gatemem`: 0 new judge calls, predictions sha256 9f24b09c... on both.
- The profile and prompt pins, retaken on main at 5316921f, are unchanged.

**Consequence.** None.
