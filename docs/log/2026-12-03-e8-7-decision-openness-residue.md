---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0055-lint-findings-as-a-projection.md
  - packages/core/src/plane/findings.ts
supersedes: docs/log/2026-12-03-e8-7-decision-openness-over-whole-log.md
---

**What.** Openness stays judged over the whole log, and the ADR now states the residue exactly: a finding closing tells a member that one item it knows by id changed, left or stopped being found; for an item the read filter withholds, that fact alone.

**Why.** Review finding E8.7-6: the earlier text said a member's own read always shows as much, which is false for an item past its ttl.

**Result.** No code change; ADR 0055 decision 3 rewritten.

**Consequence.** Nothing else.
