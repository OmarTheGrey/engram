---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/hook.ts
  - docs/decisions/0022-other-harnesses-through-mcp.md
supersedes: none
---

**What.** Over `--server`, the hook's bypass events may carry a non-model source.

**Why.** ADR 0022 says the hook records every block as source `model`; with `--server` it sends `ENGRAM_TOKEN`, whose source the server stamps, and it has no `modelSourced` check as `engram mcp` has.

**Result.** By reading, not run. Low severity: it mislabels a recorded block, it opens no write.

**Consequence.** A follow-up of card E8.17 (backlog, card ADRC section).
