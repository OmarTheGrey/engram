---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/consistency.md
  - docs/architecture.md
supersedes: none
---

**What.** About forty sentences in the ADRs, `docs/architecture.md`, AGENTS.md, code comments and the backlog describe a state later records or merged cards overtook.

**Why.** Each later record states the change, or the sentence was conditional and its condition is met, so none is a contradiction; together they mislead a reader.

**Result.** Listed in `docs/decisions/consistency.md`, section "Stale wording", with twelve lines of `docs/architecture.md`.

**Consequence.** One documentation sweep card (backlog, card ADRC section).
