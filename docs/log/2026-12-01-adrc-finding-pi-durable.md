---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/runner/src/run.ts
  - docs/decisions/0001-pi-as-base.md
  - docs/roadmap.md
supersedes: none
---

**What.** Pi Durable and the inspector's live session view are not built.

**Why.** ADR 0001 says Pi Durable is adopted behind `ENGRAM_RUNNER=durable` and the inspector uses pi's RPC mode for a live view; card RN2 has not started and the flag is only a comment.

**Result.** AGENTS.md's "Pi Durable behind a flag" describes a plan, not code.

**Consequence.** Card RN2, or an ADR 0001 amendment (backlog, card ADRC section).
