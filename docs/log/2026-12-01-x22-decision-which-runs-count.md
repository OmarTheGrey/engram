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
  - packages/runner/test/spend-cap.test.ts
supersedes: none
---

**What.** The sum reads every folder under `.engram/runs` with a ledger: its usage.jsonl, else a lint run's usage.json, never cassette folders. A merged folder whose ledger is exactly its present shards' counts once, through them. Under a cap, a fresh run first renames a paid ledger its folder holds to `spent-<k>.usage.jsonl`, which the sum reads. A run folder outside the root, an unreadable ledger, or a paid call of a model with no ratio refuses, exit 2.

**Why.** A replay spends nothing, so reading it costs nothing, while skipping folders by name could miss a live run; a folder outside the root would be invisible to later runs.

**Result.** Seven tests in spend-cap.test.ts.

**Consequence.** Deleting or moving a run folder out of `.engram/runs` removes its spend from the count: the operator keeps them.
