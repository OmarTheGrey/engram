---
date: 2026-12-01
author: claude-agent
type: decision
card: RD2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0047-by-id-read-and-scope-list.md
  - packages/tag/src/tag.ts
  - docs/tasks/backlog.md
supersedes: none
---

**What.** The read's counts of items a grant names the reader on that the filter removes (an expired grant, another class) stay in what the reader is shown; only the out-of-reach count is withheld.

**Why.** ADR 0047 keeps them as decision D5's accepted disclosure for a text read, and `filtered` reaches the model in the memory tag (`filtered="N"`) in the registered conditions, so changing it would move registered prompts and cassette keys.

**Result.** The leak suite compares the expired grantee's read with a workspace holding the two items granted to her, which answers alike; a backlog row records what such a count tells her.

**Consequence.** If wrong, an expired grantee learns that items once granted to her still exist; changing it is a registered-behaviour change for the lead.
