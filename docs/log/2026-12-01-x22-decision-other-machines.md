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
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
supersedes: none
---

**What.** The cap counts what is under this machine's `.engram/runs`. A run on another machine counts here once its folder (at least its usage.jsonl and run.json) is copied under this root, for example `.engram/runs/<host>/<run>`; when runs go on two machines at once, the operator sets each machine's `ENGRAM_SPEND_CAP_USD` to its share of the cap, the cap divided by the machines, minus what the other has already spent.

**Why.** The runner cannot read a ledger it cannot see, and a shared network folder would add a dependency the card does not ask for. Under ADR 0054 no pilot runs as shards across machines, so the simple rule is enough.

**Result.** The walk reads nested folders, so a copied folder counts with no other step.

**Consequence.** Before resuming the programme on a second machine, the operator copies every earlier run folder to it first.
