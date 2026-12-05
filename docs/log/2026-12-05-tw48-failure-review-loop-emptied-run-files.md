---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW48
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/runner/scripts/run.ts
supersedes: none
---

**What.** The review's first Vulkan loop ran `make run CONFIG=research/configs/rn1-gatemem-probe.json ... LIVE=1` in this worktree, so it wrote into `.engram/runs/rn1-gatemem-probe-live` and left its `results.jsonl`, `events.jsonl` and `usage.jsonl` empty.

**Why.** Every live run of one config writes the same output folder; the reruns shared it with this card's own recordings.

**Result.** The cassettes under the folder's `local/` tree are intact; only the run files were emptied. Nothing was rerecorded for it, and none of these files is committed (`.engram/` is ignored).

**Consequence.** A repeated live proof should name its own `--out` and `--cassettes`, as `make local-model-demo` does with a temporary folder.
