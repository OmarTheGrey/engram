---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0022-other-harnesses-through-mcp.md
  - docs/decisions/0001-pi-as-base.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0022 gains an amendment (AM15) naming ADR 0001's mapping row "Codex through MCP only": card E8.17's Codex hook supersedes it once accepted.

**Why.** Pair S5: the code ships `engram hook codex`, and card E8.17's amendment, still proposed, did not name ADR 0001.

**Result.** Until the lead accepts card E8.17's amendment (question 1), ADR 0001's row describes the state before it.

**Consequence.** Nothing new is decided.
