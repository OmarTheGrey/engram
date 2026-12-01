---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/pi-package/prompts/engram.md
  - docs/decisions/0021-twin-scopes-and-grants.md
supersedes: none
---

**What.** Twin bootstrapping from an interview has no prompt template.

**Why.** ADR 0021 says it is a prompt template in the pi package; `packages/pi-package/prompts/` holds only `engram.md`.

**Result.** No roadmap card covers it.

**Consequence.** The Twin lane, or an ADR 0021 amendment (backlog, card ADRC section).
