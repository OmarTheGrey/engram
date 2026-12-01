---
date: 2026-12-01
author: claude-agent
type: decision
card: X22
chapter: design
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/spend-cap.ts
supersedes: docs/log/2026-12-01-x22-decision-other-machines.md
---

**What.** A live run on another machine counts here once its spend ledgers (the `.jsonl` files of that machine's spend root) are copied under this machine's spend root, in a subfolder; the sum walks subfolders. When two machines run at once, each machine's `ENGRAM_SPEND_CAP_USD` is its share of the cap, minus what the other has already recorded.

**Why.** The spend root replaces the runs root as the record (the decision on the shared spend root); a file per host and run folder never collides with a copy.

**Result.** The test "a ledger copied in from another machine, in a subfolder, counts".

**Consequence.** The operator copies the other machine's spend root before resuming the programme here.
